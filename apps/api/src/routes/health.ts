import type { FastifyPluginAsync } from "fastify";
import { pingDatabase, type Database } from "@relayops/db";

interface HealthRoutesOptions {
  db: Database;
}

export const healthRoutes: FastifyPluginAsync<HealthRoutesOptions> = async (
  app,
  { db },
) => {
  app.get("/health", async (_request, reply) => {
    try {
      await pingDatabase(db);

      return {
        status: "ok",
        service: "relayops-api",
        dependencies: {
          database: "connected",
        },
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      app.log.error({ err: error }, "Database health check failed");

      return reply.status(503).send({
        status: "unavailable",
        service: "relayops-api",
        dependencies: {
          database: "disconnected",
        },
        timestamp: new Date().toISOString(),
      });
    }
  });
};
