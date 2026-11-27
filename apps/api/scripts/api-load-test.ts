import { performance } from "node:perf_hooks";
import { eq } from "drizzle-orm";

import {
  createDatabase,
  endpoints,
  tenantApiKeys,
  tenants,
} from "@relayops/db";

import { buildApp } from "../src/app.js";
import { env } from "../src/config.js";
import { generateApiKey } from "../src/security/api-key.js";

const REQUEST_COUNT = 500;
const CONCURRENCY = 10;
const TENANT_COUNT = 5;
const HOST = "127.0.0.1";

function assertTestDatabase(): void {
  const url = new URL(env.DATABASE_URL);

  if (
    env.NODE_ENV !== "test" ||
    url.protocol !== "postgres:" ||
    url.hostname !== HOST ||
    url.pathname !== "/relayops_test"
  ) {
    throw new Error("Benchmark requires the local relayops_test database");
  }
}

function percentile(values: number[], ratio: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.max(0, Math.ceil(sorted.length * ratio) - 1);

  return sorted[index] ?? 0;
}

async function main(): Promise<void> {
  assertTestDatabase();

  const database = createDatabase(env.DATABASE_URL);
  const app = buildApp(database);

  const benchmarkTenants: Array<{ id: string; token: string }> = [];

  try {
    for (let index = 0; index < TENANT_COUNT; index++) {
      const [tenant] = await database.db
        .insert(tenants)
        .values({ name: `Benchmark ${Date.now()} ${index + 1}` })
        .returning({ id: tenants.id });

      if (!tenant) {
        throw new Error(`Benchmark tenant ${index + 1} creation failed`);
      }

      const apiKey = generateApiKey();
      await database.db.insert(tenantApiKeys).values({
        tenantId: tenant.id,
        name: "Temporary benchmark key",
        keyPrefix: apiKey.prefix,
        keyHash: apiKey.hash,
      });

      const existingEndpoints = await database.db
        .select({ id: endpoints.id })
        .from(endpoints)
        .where(eq(endpoints.tenantId, tenant.id))
        .limit(1);

      if (existingEndpoints.length > 0) {
        throw new Error("Benchmark tenant must not have endpoints");
      }

      benchmarkTenants.push({ id: tenant.id, token: apiKey.token });
    }

    await app.listen({ host: HOST, port: 0 });

    const address = app.server.address();

    if (!address || typeof address === "string") {
      throw new Error("Could not determine benchmark server address");
    }

    const baseUrl = `http://${HOST}:${address.port}`;
    const latencies: number[] = [];
    const statusCounts: Record<string, number> = {};
    const errorSamples: string[] = [];

    let nextRequest = 0;
    let failures = 0;

    const benchmarkStartedAt = performance.now();

    const worker = async (): Promise<void> => {
      while (true) {
        const index = nextRequest++;

        if (index >= REQUEST_COUNT) {
          return;
        }

        const benchmarkTenant =
          benchmarkTenants[index % benchmarkTenants.length];

        if (!benchmarkTenant) {
          throw new Error("Benchmark tenant allocation failed");
        }

        const requestStartedAt = performance.now();

        try {
          const response = await fetch(`${baseUrl}/v1/events`, {
            method: "POST",
            headers: {
              authorization: `Bearer ${benchmarkTenant.token}`,
              "content-type": "application/json",
              "idempotency-key": `benchmark-${crypto.randomUUID()}`,
            },
            body: JSON.stringify({
              type: "benchmark.event",
              payload: { sequence: index },
            }),
            signal: AbortSignal.timeout(10_000),
          });

          await response.text();

          latencies.push(performance.now() - requestStartedAt);

          const status = String(response.status);
          statusCounts[status] = (statusCounts[status] ?? 0) + 1;

          if (response.status !== 202) {
            failures++;

            if (errorSamples.length < 5) {
              errorSamples.push(`Request ${index}: HTTP ${response.status}`);
            }
          }
        } catch (error) {
          failures++;
          latencies.push(performance.now() - requestStartedAt);

          if (errorSamples.length < 5) {
            errorSamples.push(
              error instanceof Error ? error.message : "Unknown request error",
            );
          }
        }
      }
    };

    await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

    const elapsedMs = performance.now() - benchmarkStartedAt;
    const elapsedSeconds = elapsedMs / 1000;

    console.log(
      JSON.stringify(
        {
          target: "POST /v1/events",
          database: "127.0.0.1/relayops_test",
          requests: REQUEST_COUNT,
          concurrency: CONCURRENCY,
          elapsedMs: Number(elapsedMs.toFixed(2)),
          throughputRps: Number((REQUEST_COUNT / elapsedSeconds).toFixed(2)),
          latencyMs: {
            p50: Number(percentile(latencies, 0.5).toFixed(2)),
            p95: Number(percentile(latencies, 0.95).toFixed(2)),
            p99: Number(percentile(latencies, 0.99).toFixed(2)),
            max: Number(Math.max(...latencies).toFixed(2)),
          },
          statusCounts,
          failures,
          errorRatePercent: Number(
            ((failures / REQUEST_COUNT) * 100).toFixed(2),
          ),
          errorSamples,
        },
        null,
        2,
      ),
    );

    if (failures > 0) {
      process.exitCode = 1;
    }
  } finally {
    try {
      for (const tenant of benchmarkTenants) {
        await database.db.delete(tenants).where(eq(tenants.id, tenant.id));
      }
    } finally {
      await app.close();
    }
  }
}

main().catch((error: unknown) => {
  console.error("API benchmark failed:", error);
  process.exitCode = 1;
});
