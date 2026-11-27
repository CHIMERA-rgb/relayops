import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { tenants } from "./tenants.js";

export const events = pgTable(
  "events",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),

    idempotencyKey: text("idempotency_key").notNull(),

    eventType: text("event_type").notNull(),

    payload: jsonb("payload").notNull(),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),

    requestHash: text("request_hash").notNull(),
  },
  (table) => [
    uniqueIndex("events_tenant_idempotency_key_unique").on(
      table.tenantId,
      table.idempotencyKey,
    ),

    uniqueIndex("events_tenant_id_id_unique").on(table.tenantId, table.id),

    index("events_tenant_created_at_idx").on(table.tenantId, table.createdAt),
  ],
);
