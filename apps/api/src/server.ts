import { createDatabase } from "@relayops/db";

import { buildApp } from "./app.js";
import { env } from "./config.js";

const database = createDatabase(env.DATABASE_URL);
const app = buildApp(database);

try {
  await app.listen({
    port: env.PORT,
    host: env.HOST,
  });
} catch (error) {
  app.log.error(error);
  await app.close().catch(() => undefined);
  process.exitCode = 1;
}

const shutdown = async (signal: NodeJS.Signals) => {
  app.log.info({ signal }, "Shutting down API");

  try {
    await app.close();
    process.exitCode = 0;
  } catch (error) {
    app.log.error(error);
    process.exitCode = 1;
  }
};

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
