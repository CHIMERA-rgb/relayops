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
import { sql } from "drizzle-orm";

import { tenants } from "./tenants.js";

export const endpointStatusEnum = pgEnum("endpoint_status", [
  "active",
  "disabled",
]);

export const endpoints = pgTable(
  "endpoints",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),

    name: text("name").notNull(),

    url: text("url").notNull(),

    // Must contain application-encrypted secret material.
    secretCiphertext: text("secret_ciphertext").notNull(),

    secretKeyVersion: integer("secret_key_version").notNull(),

    status: endpointStatusEnum("status").notNull().default("active"),

    maxAttempts: integer("max_attempts").notNull().default(8),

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
    uniqueIndex("endpoints_tenant_id_id_unique").on(table.tenantId, table.id),

    index("endpoints_tenant_status_idx").on(table.tenantId, table.status),

    check("endpoints_max_attempts_positive", sql`${table.maxAttempts} > 0`),

    check(
      "endpoints_secret_key_version_positive",
      sql`${table.secretKeyVersion} > 0`,
    ),
  ],
);
