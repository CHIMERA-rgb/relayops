import { resolve } from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: resolve(process.cwd(), "../../.env") });

const nodeEnvSchema = z.enum(["development", "test", "production"]);
const nodeEnv = nodeEnvSchema
  .default("development")
  .parse(process.env.NODE_ENV);

const databaseUrl =
  nodeEnv === "test"
    ? process.env.TEST_DATABASE_URL
    : (process.env.DATABASE_URL ??
      "postgres://relayops:relayops_local_dev@127.0.0.1:5432/relayops");

const envSchema = z
  .object({
    NODE_ENV: nodeEnvSchema.default("development"),
    HOST: z.string().default("127.0.0.1"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: z.string().url(),
    ENDPOINT_ENCRYPTION_KEY: z
      .string()
      .min(1, "ENDPOINT_ENCRYPTION_KEY is required"),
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
  });

export const env = envSchema.parse({
  ...process.env,
  DATABASE_URL: databaseUrl,
});
