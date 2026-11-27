import Fastify from "fastify";
import { ZodError } from "zod";

import type { DatabaseConnection } from "@relayops/db";

import { dashboardRoutes } from "./routes/dashboard.js";
import { endpointRoutes } from "./routes/endpoints.js";
import { eventRoutes } from "./routes/events.js";
import { deliveryRoutes } from "./routes/deliveries.js";
import { healthRoutes } from "./routes/health.js";
import { tenantRoutes } from "./routes/tenants.js";
import { openApiDocument } from "./openapi.js";

export function buildApp(database: DatabaseConnection) {
  const app = Fastify({
    logger: {
      level: process.env.NODE_ENV === "production" ? "info" : "debug",
      redact: {
        paths: ["req.headers.authorization", "req.headers.cookie"],
        censor: "[REDACTED]",
      },
    },
  });

  app.get("/openapi.json", async () => openApiDocument);

  app.decorateRequest("tenantId", null);
  app.decorateRequest("apiKeyId", null);

  app.register(healthRoutes, {
    db: database.db,
  });

  app.register(tenantRoutes, {
    prefix: "/v1/tenants",
    db: database.db,
  });

  app.register(eventRoutes, {
    prefix: "/v1/events",
    db: database.db,
  });

  app.register(endpointRoutes, {
    prefix: "/v1/endpoints",
    db: database.db,
  });

  app.register(deliveryRoutes, {
    prefix: "/v1/deliveries",
    db: database.db,
  });

  app.register(dashboardRoutes, {
    prefix: "/v1/dashboard",
    db: database.db,
  });

  app.addHook("onClose", async () => {
    await database.client.end({ timeout: 5 });
  });

  app.setErrorHandler((error, request, reply) => {
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "FST_ERR_CTP_EMPTY_JSON_BODY"
    ) {
      return reply.status(400).send({
        error: {
          code: "INVALID_REQUEST_BODY",
          message: "Request body must not be empty",
        },
      });
    }

    if (error instanceof ZodError) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          details: error.issues,
        },
      });
    }

    request.log.error(error);

    return reply.status(500).send({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred",
      },
    });
  });

  return app;
}
