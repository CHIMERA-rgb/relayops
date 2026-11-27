import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

import { deliveries } from "./deliveries.js";

export const deliveryAttemptStatusEnum = pgEnum("delivery_attempt_status", [
  "started",
  "succeeded",
  "failed",
]);

export const deliveryAttempts = pgTable(
  "delivery_attempts",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    deliveryId: uuid("delivery_id")
      .notNull()
      .references(() => deliveries.id, { onDelete: "cascade" }),

    attemptNumber: integer("attempt_number").notNull(),

    status: deliveryAttemptStatusEnum("status").notNull(),

    startedAt: timestamp("started_at", {
      withTimezone: true,
    }).notNull(),

    finishedAt: timestamp("finished_at", {
      withTimezone: true,
    }),

    durationMs: integer("duration_ms"),

    httpStatus: integer("http_status"),

    errorCode: text("error_code"),

    errorMessage: text("error_message"),

    responseBody: text("response_body"),
  },
  (table) => [
    uniqueIndex("delivery_attempts_delivery_number_unique").on(
      table.deliveryId,
      table.attemptNumber,
    ),

    index("delivery_attempts_delivery_started_idx").on(
      table.deliveryId,
      table.startedAt,
    ),

    check("delivery_attempts_number_positive", sql`${table.attemptNumber} > 0`),

    check(
      "delivery_attempts_duration_non_negative",
      sql`${table.durationMs} IS NULL OR ${table.durationMs} >= 0`,
    ),

    check(
      "delivery_attempts_completion_consistency",
      sql`(
        (${table.status} = 'started' AND ${table.finishedAt} IS NULL)
        OR
        (${table.status} <> 'started' AND ${table.finishedAt} IS NOT NULL)
      )`,
    ),
  ],
);
