import { createHash } from "node:crypto";
import { and, desc, eq, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { FastifyPluginAsync } from "fastify";

import { deliveries, endpoints, events, type Database } from "@relayops/db";

import { createApiKeyAuthenticator } from "../plugins/api-key-auth.js";

interface EventRoutesOptions {
  db: Database;
}

export const ingestEventSchema = z
  .object({
    type: z.string().trim().min(1).max(200),
    payload: z.record(z.string(), z.unknown()),
  })
  .strict();

export const listEventsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(25),
    cursor: z.string().min(1).max(512).optional(),
  })
  .strict();

const eventCursorSchema = z
  .object({
    createdAt: z
      .string()
      .min(1)
      .max(64)
      .refine((value) => Number.isFinite(Date.parse(value))),
    id: z.string().uuid(),
  })
  .strict();

type EventCursor = z.infer<typeof eventCursorSchema>;

function encodeCursor(cursor: EventCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

function decodeCursor(value: string): EventCursor | null {
  try {
    const decoded = Buffer.from(value, "base64url").toString("utf8");
    const parsed = eventCursorSchema.safeParse(JSON.parse(decoded));

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }

  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(",")}]`;
  }

  const record = value as Record<string, unknown>;

  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalize(record[key])}`)
    .join(",")}}`;
}

function createRequestHash(eventType: string, payload: unknown): string {
  return createHash("sha256")
    .update(eventType)
    .update("\0")
    .update(canonicalize(payload))
    .digest("hex");
}

export const eventRoutes: FastifyPluginAsync<EventRoutesOptions> = async (
  app,
  { db },
) => {
  app.addHook("preHandler", createApiKeyAuthenticator(db));

  app.get("/", async (request, reply) => {
    const queryResult = listEventsQuerySchema.safeParse(request.query);

    if (!queryResult.success) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid event list parameters",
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

    const { limit, cursor: cursorValue } = queryResult.data;
    const cursor = cursorValue ? decodeCursor(cursorValue) : null;

    if (cursorValue && !cursor) {
      return reply.status(400).send({
        error: {
          code: "INVALID_CURSOR",
          message: "The event cursor is invalid",
        },
      });
    }

    const conditions = [eq(events.tenantId, tenantId)];

    if (cursor) {
      conditions.push(
        or(
          sql`${events.createdAt} < ${cursor.createdAt}::timestamptz`,
          and(
            sql`${events.createdAt} = ${cursor.createdAt}::timestamptz`,
            lt(events.id, cursor.id),
          ),
        )!,
      );
    }

    const rows = await db
      .select({
        id: events.id,
        type: events.eventType,
        payload: events.payload,
        createdAt: events.createdAt,
        cursorCreatedAt: sql<string>`${events.createdAt}::text`,
      })
      .from(events)
      .where(and(...conditions))
      .orderBy(desc(events.createdAt), desc(events.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const lastEvent = page.at(-1);

    const items = page.map(
      ({ cursorCreatedAt: _cursorCreatedAt, ...event }) => event,
    );

    return reply.status(200).send({
      data: {
        items,
        pagination: {
          limit,
          hasMore,
          nextCursor:
            hasMore && lastEvent
              ? encodeCursor({
                  createdAt: lastEvent.cursorCreatedAt,
                  id: lastEvent.id,
                })
              : null,
        },
      },
    });
  });

  app.post("/", async (request, reply) => {
    const parsed = ingestEventSchema.safeParse(request.body);

    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid event data",
          details: parsed.error.issues,
        },
      });
    }

    const idempotencyHeader = request.headers["idempotency-key"];
    const idempotencyResult = z
      .string()
      .trim()
      .min(1)
      .max(200)
      .safeParse(idempotencyHeader);

    if (!idempotencyResult.success) {
      return reply.status(400).send({
        error: {
          code: "INVALID_IDEMPOTENCY_KEY",
          message: "A valid Idempotency-Key header is required",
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

    const { type, payload } = parsed.data;
    const idempotencyKey = idempotencyResult.data;
    const requestHash = createRequestHash(type, payload);

    const result = await db.transaction(async (tx) => {
      const [insertedEvent] = await tx
        .insert(events)
        .values({
          tenantId,
          idempotencyKey,
          eventType: type,
          payload,
          requestHash,
        })
        .onConflictDoNothing({
          target: [events.tenantId, events.idempotencyKey],
        })
        .returning({
          id: events.id,
        });

      if (!insertedEvent) {
        const [existingEvent] = await tx
          .select({
            id: events.id,
            requestHash: events.requestHash,
          })
          .from(events)
          .where(
            and(
              eq(events.tenantId, tenantId),
              eq(events.idempotencyKey, idempotencyKey),
            ),
          )
          .limit(1);

        if (!existingEvent) {
          throw new Error("Idempotency record could not be retrieved");
        }

        return {
          kind:
            existingEvent.requestHash === requestHash
              ? ("duplicate" as const)
              : ("conflict" as const),
          eventId: existingEvent.id,
          deliveryCount: 0,
        };
      }

      const activeEndpoints = await tx
        .select({
          id: endpoints.id,
          maxAttempts: endpoints.maxAttempts,
        })
        .from(endpoints)
        .where(
          and(eq(endpoints.tenantId, tenantId), eq(endpoints.status, "active")),
        );

      if (activeEndpoints.length > 0) {
        await tx.insert(deliveries).values(
          activeEndpoints.map((endpoint) => ({
            tenantId,
            eventId: insertedEvent.id,
            endpointId: endpoint.id,
            maxAttempts: endpoint.maxAttempts,
          })),
        );
      }

      return {
        kind: "created" as const,
        eventId: insertedEvent.id,
        deliveryCount: activeEndpoints.length,
      };
    });

    if (result.kind === "conflict") {
      return reply.status(409).send({
        error: {
          code: "IDEMPOTENCY_KEY_REUSED",
          message:
            "This idempotency key was already used with a different payload",
        },
      });
    }

    if (result.kind === "duplicate") {
      return reply.status(200).send({
        data: {
          eventId: result.eventId,
          status: "accepted",
          duplicate: true,
        },
      });
    }

    return reply.status(202).send({
      data: {
        eventId: result.eventId,
        status: "accepted",
        duplicate: false,
        deliveriesCreated: result.deliveryCount,
      },
    });
  });
};
