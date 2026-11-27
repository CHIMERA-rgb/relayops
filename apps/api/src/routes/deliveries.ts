import { and, desc, eq, lt, or, sql } from "drizzle-orm";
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

interface DeliveryRoutesOptions {
  db: Database;
}

const deliveryStatuses = [
  "pending",
  "processing",
  "succeeded",
  "dead_letter",
] as const;

export const listDeliveriesQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    cursor: z.string().min(1).max(512).optional(),
    status: z.enum(deliveryStatuses).optional(),
    endpointId: z.string().uuid().optional(),
    eventId: z.string().uuid().optional(),
  })
  .strict();

const deliveryCursorSchema = z
  .object({
    createdAt: z
      .string()
      .min(1)
      .max(64)
      .refine((value) => Number.isFinite(Date.parse(value))),
    id: z.string().uuid(),
  })
  .strict();

const deliveryIdSchema = z.string().uuid();

const REPLAY_ATTEMPT_BUDGET = 8;

type DeliveryCursor = z.infer<typeof deliveryCursorSchema>;

function encodeCursor(cursor: DeliveryCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

function decodeCursor(value: string): DeliveryCursor | null {
  try {
    const decoded = Buffer.from(value, "base64url").toString("utf8");
    const parsed = deliveryCursorSchema.safeParse(JSON.parse(decoded));

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const deliveryRoutes: FastifyPluginAsync<DeliveryRoutesOptions> = async (
  app,
  { db },
) => {
  app.addHook("preHandler", createApiKeyAuthenticator(db));

  app.get("/", async (request, reply) => {
    const queryResult = listDeliveriesQuerySchema.safeParse(request.query);

    if (!queryResult.success) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid delivery list parameters",
          details: queryResult.error.issues,
        },
      });
    }

    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(401).send({
        error: {
          code: "UNAUTHORIZED",
          message: "Tenant authentication failed",
        },
      });
    }

    const {
      limit,
      cursor: cursorValue,
      status,
      endpointId,
      eventId,
    } = queryResult.data;

    const cursor = cursorValue ? decodeCursor(cursorValue) : null;

    if (cursorValue && !cursor) {
      return reply.status(400).send({
        error: {
          code: "INVALID_CURSOR",
          message: "The delivery cursor is invalid",
        },
      });
    }

    const conditions = [eq(deliveries.tenantId, tenantId)];

    if (status) {
      conditions.push(eq(deliveries.status, status));
    }

    if (endpointId) {
      conditions.push(eq(deliveries.endpointId, endpointId));
    }

    if (eventId) {
      conditions.push(eq(deliveries.eventId, eventId));
    }

    if (cursor) {
      conditions.push(
        or(
          sql`${deliveries.createdAt} < ${cursor.createdAt}::timestamptz`,
          and(
            sql`${deliveries.createdAt} = ${cursor.createdAt}::timestamptz`,
            lt(deliveries.id, cursor.id),
          ),
        )!,
      );
    }

    const rows = await db
      .select({
        id: deliveries.id,
        status: deliveries.status,
        attemptCount: deliveries.attemptCount,
        maxAttempts: deliveries.maxAttempts,
        availableAt: deliveries.availableAt,
        lastAttemptAt: deliveries.lastAttemptAt,
        deliveredAt: deliveries.deliveredAt,
        lastHttpStatus: deliveries.lastHttpStatus,
        lastErrorCode: deliveries.lastErrorCode,
        lastErrorMessage: deliveries.lastErrorMessage,
        createdAt: deliveries.createdAt,
        updatedAt: deliveries.updatedAt,
        eventId: events.id,
        eventType: events.eventType,
        endpointId: endpoints.id,
        endpointName: endpoints.name,
        endpointUrl: endpoints.url,
        endpointStatus: endpoints.status,
        cursorCreatedAt: sql<string>`${deliveries.createdAt}::text`,
      })
      .from(deliveries)
      .innerJoin(
        events,
        and(eq(events.id, deliveries.eventId), eq(events.tenantId, tenantId)),
      )
      .innerJoin(
        endpoints,
        and(
          eq(endpoints.id, deliveries.endpointId),
          eq(endpoints.tenantId, tenantId),
        ),
      )
      .where(and(...conditions))
      .orderBy(desc(deliveries.createdAt), desc(deliveries.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const lastDelivery = page.at(-1);

    const items = page.map(
      ({ cursorCreatedAt: _cursorCreatedAt, ...delivery }) => delivery,
    );

    return reply.status(200).send({
      data: {
        items,
        pagination: {
          limit,
          hasMore,
          nextCursor:
            hasMore && lastDelivery
              ? encodeCursor({
                  createdAt: lastDelivery.cursorCreatedAt,
                  id: lastDelivery.id,
                })
              : null,
        },
      },
    });
  });

  app.get("/:deliveryId", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(401).send({
        error: {
          code: "UNAUTHORIZED",
          message: "Tenant authentication failed",
        },
      });
    }

    const parsedId = deliveryIdSchema.safeParse(
      (request.params as { deliveryId?: unknown }).deliveryId,
    );

    if (!parsedId.success) {
      return reply.status(400).send({
        error: {
          code: "INVALID_DELIVERY_ID",
          message: "Delivery ID is invalid",
        },
      });
    }

    const [delivery] = await db
      .select({
        id: deliveries.id,
        status: deliveries.status,
        attemptCount: deliveries.attemptCount,
        maxAttempts: deliveries.maxAttempts,
        availableAt: deliveries.availableAt,
        lastAttemptAt: deliveries.lastAttemptAt,
        deliveredAt: deliveries.deliveredAt,
        lastHttpStatus: deliveries.lastHttpStatus,
        lastErrorCode: deliveries.lastErrorCode,
        lastErrorMessage: deliveries.lastErrorMessage,
        createdAt: deliveries.createdAt,
        updatedAt: deliveries.updatedAt,
        event: {
          id: events.id,
          type: events.eventType,
          payload: events.payload,
          createdAt: events.createdAt,
        },
        endpoint: {
          id: endpoints.id,
          name: endpoints.name,
          url: endpoints.url,
          status: endpoints.status,
        },
      })
      .from(deliveries)
      .innerJoin(
        events,
        and(eq(events.id, deliveries.eventId), eq(events.tenantId, tenantId)),
      )
      .innerJoin(
        endpoints,
        and(
          eq(endpoints.id, deliveries.endpointId),
          eq(endpoints.tenantId, tenantId),
        ),
      )
      .where(
        and(
          eq(deliveries.id, parsedId.data),
          eq(deliveries.tenantId, tenantId),
        ),
      )
      .limit(1);

    if (!delivery) {
      return reply.status(404).send({
        error: {
          code: "DELIVERY_NOT_FOUND",
          message: "Delivery was not found",
        },
      });
    }

    const attempts = await db
      .select({
        id: deliveryAttempts.id,
        attemptNumber: deliveryAttempts.attemptNumber,
        status: deliveryAttempts.status,
        startedAt: deliveryAttempts.startedAt,
        finishedAt: deliveryAttempts.finishedAt,
        durationMs: deliveryAttempts.durationMs,
        httpStatus: deliveryAttempts.httpStatus,
        errorCode: deliveryAttempts.errorCode,
        errorMessage: deliveryAttempts.errorMessage,
      })
      .from(deliveryAttempts)
      .where(eq(deliveryAttempts.deliveryId, delivery.id))
      .orderBy(desc(deliveryAttempts.attemptNumber));

    return reply.status(200).send({
      data: {
        ...delivery,
        attempts,
      },
    });
  });

  app.post("/:deliveryId/replay", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(401).send({
        error: {
          code: "UNAUTHORIZED",
          message: "Tenant authentication failed",
        },
      });
    }

    const parsedId = deliveryIdSchema.safeParse(
      (request.params as { deliveryId?: unknown }).deliveryId,
    );

    if (!parsedId.success) {
      return reply.status(400).send({
        error: {
          code: "INVALID_DELIVERY_ID",
          message: "Delivery ID is invalid",
        },
      });
    }

    const now = new Date();

    const result = await db.transaction(async (tx) => {
      const [delivery] = await tx
        .select({
          id: deliveries.id,
          status: deliveries.status,
          endpointId: deliveries.endpointId,
        })
        .from(deliveries)
        .where(
          and(
            eq(deliveries.id, parsedId.data),
            eq(deliveries.tenantId, tenantId),
          ),
        )
        .for("update")
        .limit(1);

      if (!delivery) {
        return { kind: "not_found" as const };
      }

      if (delivery.status !== "dead_letter") {
        return { kind: "not_replayable" as const };
      }

      const [endpoint] = await tx
        .select({
          id: endpoints.id,
          status: endpoints.status,
        })
        .from(endpoints)
        .where(
          and(
            eq(endpoints.id, delivery.endpointId),
            eq(endpoints.tenantId, tenantId),
          ),
        )
        .for("share")
        .limit(1);

      if (!endpoint) {
        return { kind: "endpoint_not_found" as const };
      }

      if (endpoint.status !== "active") {
        return { kind: "endpoint_disabled" as const };
      }

      const [updated] = await tx
        .update(deliveries)
        .set({
          status: "pending",
          maxAttempts: sql`${deliveries.maxAttempts} + ${REPLAY_ATTEMPT_BUDGET}`,
          availableAt: now,
          leaseToken: null,
          leaseExpiresAt: null,
          deliveredAt: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(deliveries.id, delivery.id),
            eq(deliveries.tenantId, tenantId),
            eq(deliveries.status, "dead_letter"),
          ),
        )
        .returning({
          id: deliveries.id,
          status: deliveries.status,
          attemptCount: deliveries.attemptCount,
          maxAttempts: deliveries.maxAttempts,
          availableAt: deliveries.availableAt,
        });

      if (!updated) {
        throw new Error("Replay update failed");
      }

      return { kind: "replayed" as const, delivery: updated };
    });

    if (result.kind === "not_found") {
      return reply.status(404).send({
        error: {
          code: "DELIVERY_NOT_FOUND",
          message: "Delivery was not found",
        },
      });
    }

    if (result.kind === "not_replayable") {
      return reply.status(409).send({
        error: {
          code: "DELIVERY_NOT_REPLAYABLE",
          message: "Only dead-letter deliveries can be replayed",
        },
      });
    }

    if (result.kind === "endpoint_not_found") {
      return reply.status(404).send({
        error: {
          code: "ENDPOINT_NOT_FOUND",
          message: "Delivery endpoint was not found",
        },
      });
    }

    if (result.kind === "endpoint_disabled") {
      return reply.status(409).send({
        error: {
          code: "ENDPOINT_DISABLED",
          message: "Disabled endpoints cannot receive replayed deliveries",
        },
      });
    }

    return reply.status(202).send({
      data: result.delivery,
    });
  });
};
