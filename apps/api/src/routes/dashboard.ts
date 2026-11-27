import {
  and,
  count,
  eq,
  gte,
  gt,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import type { FastifyPluginAsync } from "fastify";

import {
  deliveries,
  deliveryAttempts,
  endpoints,
  events,
  type Database,
} from "@relayops/db";
import { createApiKeyAuthenticator } from "../plugins/api-key-auth.js";

interface DashboardRoutesOptions {
  db: Database;
}

export const metricsQuerySchema = z
  .object({
    period: z.enum(["24h", "7d", "30d"]).default("24h"),
  })
  .strict();

const periodDurations = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
} as const;

const seriesConfig = {
  "24h": { bucketSeconds: 3600, bucketCount: 24 },
  "7d": { bucketSeconds: 86400, bucketCount: 7 },
  "30d": { bucketSeconds: 86400, bucketCount: 30 },
} as const;

export const dashboardRoutes: FastifyPluginAsync<
  DashboardRoutesOptions
> = async (app, { db }) => {
  app.addHook("preHandler", createApiKeyAuthenticator(db));

  app.get("/metrics", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(401).send({
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication required",
        },
      });
    }

    const parsed = metricsQuerySchema.safeParse(request.query);

    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid dashboard metrics query",
          details: parsed.error.issues,
        },
      });
    }

    const { period } = parsed.data;
    const now = new Date();
    const since = new Date(now.getTime() - periodDurations[period]);

    const { bucketSeconds, bucketCount } = seriesConfig[period];
    const bucketMs = bucketSeconds * 1000;
    const lastBucket = Math.floor(now.getTime() / bucketMs) * bucketMs;
    const firstBucket = lastBucket - (bucketCount - 1) * bucketMs;
    const seriesSince = new Date(firstBucket);

    const eventBucket = sql<Date>`
      to_timestamp(
        floor(extract(epoch FROM ${events.createdAt}) / ${bucketSeconds})
        * ${bucketSeconds}
      )
    `;

    const attemptBucket = sql<Date>`
      to_timestamp(
        floor(extract(epoch FROM ${deliveryAttempts.finishedAt}) / ${bucketSeconds})
        * ${bucketSeconds}
      )
    `;

    const retryBucket = sql<Date>`
      to_timestamp(
        floor(extract(epoch FROM ${deliveryAttempts.startedAt}) / ${bucketSeconds})
        * ${bucketSeconds}
      )
    `;

    const [
      endpointRows,
      eventRows,
      periodDeliveryRows,
      queueRows,
      eventSeriesRows,
      attemptSeriesRows,
      retrySeriesRows,
      latencyRows,
    ] = await Promise.all([
      db
        .select({
          status: endpoints.status,
          total: count(),
        })
        .from(endpoints)
        .where(eq(endpoints.tenantId, tenantId))
        .groupBy(endpoints.status),

      db
        .select({
          total: count(),
        })
        .from(events)
        .where(
          and(eq(events.tenantId, tenantId), gte(events.createdAt, since)),
        ),

      db
        .select({
          status: deliveries.status,
          total: count(),
        })
        .from(deliveries)
        .where(
          and(
            eq(deliveries.tenantId, tenantId),
            gte(deliveries.createdAt, since),
          ),
        )
        .groupBy(deliveries.status),

      db
        .select({
          status: deliveries.status,
          total: count(),
        })
        .from(deliveries)
        .where(eq(deliveries.tenantId, tenantId))
        .groupBy(deliveries.status),

      db
        .select({
          bucket: eventBucket,
          total: count(),
        })
        .from(events)
        .where(
          and(
            eq(events.tenantId, tenantId),
            gte(events.createdAt, seriesSince),
          ),
        )
        .groupBy(sql.raw("1"))
        .orderBy(sql.raw("1")),

      db
        .select({
          bucket: attemptBucket,
          status: deliveryAttempts.status,
          total: count(),
        })
        .from(deliveryAttempts)
        .innerJoin(deliveries, eq(deliveryAttempts.deliveryId, deliveries.id))
        .where(
          and(
            eq(deliveries.tenantId, tenantId),
            gte(deliveryAttempts.finishedAt, seriesSince),
            inArray(deliveryAttempts.status, ["succeeded", "failed"]),
            or(
              isNull(deliveryAttempts.errorCode),
              ne(deliveryAttempts.errorCode, "LEASE_EXPIRED"),
            ),
          ),
        )
        .groupBy(sql.raw("1"), deliveryAttempts.status)
        .orderBy(sql.raw("1")),

      db
        .select({
          bucket: retryBucket,
          total: count(),
        })
        .from(deliveryAttempts)
        .innerJoin(deliveries, eq(deliveryAttempts.deliveryId, deliveries.id))
        .where(
          and(
            eq(deliveries.tenantId, tenantId),
            gte(deliveryAttempts.startedAt, seriesSince),
            gt(deliveryAttempts.attemptNumber, 1),
          ),
        )
        .groupBy(sql.raw("1"))
        .orderBy(sql.raw("1")),

      db
        .select({
          p50Ms: sql<number | null>`
              percentile_cont(0.50) WITHIN GROUP (
                ORDER BY extract(
                  epoch FROM (
                    ${deliveryAttempts.finishedAt}
                    - ${deliveryAttempts.startedAt}
                  )
                ) * 1000
              )::double precision
            `,
          p95Ms: sql<number | null>`
              percentile_cont(0.95) WITHIN GROUP (
                ORDER BY extract(
                  epoch FROM (
                    ${deliveryAttempts.finishedAt}
                    - ${deliveryAttempts.startedAt}
                  )
                ) * 1000
              )::double precision
            `,
          sampleCount: count(),
        })
        .from(deliveryAttempts)
        .innerJoin(deliveries, eq(deliveryAttempts.deliveryId, deliveries.id))
        .where(
          and(
            eq(deliveries.tenantId, tenantId),
            gte(deliveryAttempts.finishedAt, since),
            inArray(deliveryAttempts.status, ["succeeded", "failed"]),
            or(
              isNull(deliveryAttempts.errorCode),
              ne(deliveryAttempts.errorCode, "LEASE_EXPIRED"),
            ),
          ),
        ),
    ]);

    const endpointCounts = new Map(
      endpointRows.map((row) => [row.status, row.total]),
    );

    const periodDeliveryCounts = new Map(
      periodDeliveryRows.map((row) => [row.status, row.total]),
    );

    const queueCounts = new Map(
      queueRows.map((row) => [row.status, row.total]),
    );

    const succeeded = periodDeliveryCounts.get("succeeded") ?? 0;
    const deadLetter = periodDeliveryCounts.get("dead_letter") ?? 0;
    const resolved = succeeded + deadLetter;

    const eventBuckets = new Map(
      eventSeriesRows.map((row) => [new Date(row.bucket).getTime(), row.total]),
    );

    const succeededAttemptBuckets = new Map<number, number>();
    const failedAttemptBuckets = new Map<number, number>();

    for (const row of attemptSeriesRows) {
      const timestamp = new Date(row.bucket).getTime();
      const target =
        row.status === "succeeded"
          ? succeededAttemptBuckets
          : failedAttemptBuckets;

      target.set(timestamp, row.total);
    }

    const retryBuckets = new Map(
      retrySeriesRows.map((row) => [new Date(row.bucket).getTime(), row.total]),
    );

    const timestamps = Array.from(
      { length: bucketCount },
      (_, index) => firstBucket + index * bucketMs,
    );

    const timeSeries = {
      events: timestamps.map((timestamp) => ({
        timestamp: new Date(timestamp).toISOString(),
        count: eventBuckets.get(timestamp) ?? 0,
      })),
      attempts: {
        succeeded: timestamps.map((timestamp) => ({
          timestamp: new Date(timestamp).toISOString(),
          count: succeededAttemptBuckets.get(timestamp) ?? 0,
        })),
        failed: timestamps.map((timestamp) => ({
          timestamp: new Date(timestamp).toISOString(),
          count: failedAttemptBuckets.get(timestamp) ?? 0,
        })),
      },
      retries: timestamps.map((timestamp) => ({
        timestamp: new Date(timestamp).toISOString(),
        count: retryBuckets.get(timestamp) ?? 0,
      })),
    };

    const latency = latencyRows[0];

    return reply.send({
      data: {
        period,
        generatedAt: now.toISOString(),
        endpoints: {
          total:
            (endpointCounts.get("active") ?? 0) +
            (endpointCounts.get("disabled") ?? 0),
          active: endpointCounts.get("active") ?? 0,
          disabled: endpointCounts.get("disabled") ?? 0,
        },
        events: {
          created: eventRows[0]?.total ?? 0,
        },
        deliveries: {
          succeeded,
          deadLetter,
          successRate:
            resolved === 0
              ? 0
              : Number(((succeeded / resolved) * 100).toFixed(2)),
        },
        queue: {
          pending: queueCounts.get("pending") ?? 0,
          processing: queueCounts.get("processing") ?? 0,
        },
        analytics: {
          timeSeries,
          latency: {
            p50Ms: latency?.p50Ms ?? null,
            p95Ms: latency?.p95Ms ?? null,
            sampleCount: latency?.sampleCount ?? 0,
          },
        },
      },
    });
  });
};
