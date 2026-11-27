import { check, pgTable, timestamp, integer, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

import { tenants } from "./tenants.js";

export const tenantRateLimits = pgTable(
  "tenant_rate_limits",
  {
    tenantId: uuid("tenant_id")
      .primaryKey()
      .references(() => tenants.id, { onDelete: "cascade" }),

    windowStartedAt: timestamp("window_started_at", {
      withTimezone: true,
    }).notNull(),

    requestCount: integer("request_count").notNull().default(0),
  },
  (table) => [
    check(
      "tenant_rate_limits_request_count_non_negative",
      sql`${table.requestCount} >= 0`,
    ),
  ],
);
