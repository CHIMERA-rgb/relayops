import { resolve } from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: resolve(process.cwd(), "../../.env") });

const nodeEnvSchema = z.enum(["development", "test", "production"]);
const nodeEnv = nodeEnvSchema
  .default("development")
  .parse(process.env.NODE_ENV);

const databaseUrl =
  nodeEnv === "test" ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL;

const envSchema = z
  .object({
    NODE_ENV: nodeEnvSchema.default("development"),
    DATABASE_URL: z.string().url(),
    ENDPOINT_ENCRYPTION_KEY: z.string().length(44),

    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(10),

    WORKER_POLL_INTERVAL_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(60_000)
      .default(1_000),

    WORKER_LEASE_DURATION_MS: z.coerce
      .number()
      .int()
      .min(5_000)
      .max(300_000)
      .default(30_000),

    WORKER_REQUEST_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1_000)
      .max(120_000)
      .default(10_000),

    WORKER_METRICS_HOST: z.string().min(1).default("127.0.0.1"),

    WORKER_METRICS_PORT: z.coerce
      .number()
      .int()
      .min(1)
      .max(65_535)
      .default(9_464),
  })
  .superRefine((config, ctx) => {
    if (
      config.NODE_ENV === "test" &&
      (() => {
        const testDatabaseUrl = new URL(config.DATABASE_URL);

        return (
          testDatabaseUrl.protocol !== "postgres:" ||
          testDatabaseUrl.hostname !== "127.0.0.1" ||
          testDatabaseUrl.pathname !== "/relayops_test"
        );
      })()
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_URL"],
        message: "Tests must use the relayops_test database",
      });
    }

    if (
      config.WORKER_LEASE_DURATION_MS <
      config.WORKER_REQUEST_TIMEOUT_MS + 5_000
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["WORKER_LEASE_DURATION_MS"],
        message:
          "Lease duration must exceed request timeout by at least 5000ms",
      });
    }
  });

export const env = envSchema.parse({
  ...process.env,
  DATABASE_URL: databaseUrl,
});
