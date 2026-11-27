import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { endpoints } from "./endpoints.js";
import { events } from "./events.js";

export const deliveryStatusEnum = pgEnum("delivery_status", [
  "pending",
  "processing",
  "succeeded",
  "dead_letter",
]);

export const deliveries = pgTable(
  "deliveries",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    tenantId: uuid("tenant_id").notNull(),

    eventId: uuid("event_id").notNull(),

    endpointId: uuid("endpoint_id").notNull(),

    status: deliveryStatusEnum("status").notNull().default("pending"),

    attemptCount: integer("attempt_count").notNull().default(0),

    // Snapshot of endpoint configuration at delivery creation.
    maxAttempts: integer("max_attempts").notNull(),

    availableAt: timestamp("available_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),

    leaseToken: uuid("lease_token"),

    leaseExpiresAt: timestamp("lease_expires_at", {
      withTimezone: true,
    }),

    lastAttemptAt: timestamp("last_attempt_at", {
      withTimezone: true,
    }),

    deliveredAt: timestamp("delivered_at", {
      withTimezone: true,
    }),

    lastHttpStatus: integer("last_http_status"),

    lastErrorCode: text("last_error_code"),

    lastErrorMessage: text("last_error_message"),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),

    updatedAt: timestamp("updated_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    foreignKey({
      name: "deliveries_tenant_event_fk",
      columns: [table.tenantId, table.eventId],
      foreignColumns: [events.tenantId, events.id],
    }).onDelete("cascade"),

    foreignKey({
      name: "deliveries_tenant_endpoint_fk",
      columns: [table.tenantId, table.endpointId],
      foreignColumns: [endpoints.tenantId, endpoints.id],
    }).onDelete("restrict"),

    uniqueIndex("deliveries_event_endpoint_unique").on(
      table.eventId,
      table.endpointId,
    ),

    index("deliveries_tenant_created_at_idx").on(
      table.tenantId,
      table.createdAt,
    ),

    index("deliveries_pending_available_idx")
      .on(table.availableAt, table.createdAt)
      .where(sql`${table.status} = 'pending'`),

    index("deliveries_processing_lease_idx")
      .on(table.leaseExpiresAt)
      .where(sql`${table.status} = 'processing'`),

    check(
      "deliveries_attempt_count_non_negative",
      sql`${table.attemptCount} >= 0`,
    ),

    check("deliveries_max_attempts_positive", sql`${table.maxAttempts} > 0`),

    check(
      "deliveries_attempt_count_within_limit",
      sql`${table.attemptCount} <= ${table.maxAttempts}`,
    ),

    check(
      "deliveries_lease_consistency",
      sql`(
        (${table.status} = 'processing')
        AND (${table.leaseToken} IS NOT NULL)
        AND (${table.leaseExpiresAt} IS NOT NULL)
      ) OR (
        (${table.status} <> 'processing')
        AND (${table.leaseToken} IS NULL)
        AND (${table.leaseExpiresAt} IS NULL)
      )`,
    ),
  ],
);
