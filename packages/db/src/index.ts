import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import * as schema from "./schema/index.js";

export function createDatabase(connectionString: string) {
  const client = postgres(connectionString, {
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
  });

  const db = drizzle({
    client,
    schema,
  });

  return { db, client };
}

export type Database = ReturnType<typeof createDatabase>["db"];
export type DatabaseConnection = ReturnType<typeof createDatabase>;

export async function pingDatabase(db: Database): Promise<void> {
  await db.execute(sql`select 1`);
}

export * from "./schema/index.js";
