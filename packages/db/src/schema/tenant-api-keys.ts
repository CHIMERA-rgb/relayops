import {
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { tenants } from "./tenants.js";

export const tenantApiKeys = pgTable(
  "tenant_api_keys",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),

    name: text("name").notNull(),

    keyPrefix: text("key_prefix").notNull(),

    keyHash: text("key_hash").notNull(),

    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),

    lastUsedAt: timestamp("last_used_at", {
      withTimezone: true,
    }),

    revokedAt: timestamp("revoked_at", {
      withTimezone: true,
    }),
  },
  (table) => [
    uniqueIndex("tenant_api_keys_key_hash_unique").on(table.keyHash),

    index("tenant_api_keys_prefix_idx").on(table.keyPrefix),

    index("tenant_api_keys_tenant_created_idx").on(
      table.tenantId,
      table.createdAt,
    ),
  ],
);
