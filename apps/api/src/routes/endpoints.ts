import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { FastifyPluginAsync } from "fastify";

import { endpoints, type Database } from "@relayops/db";
import { createApiKeyAuthenticator } from "../plugins/api-key-auth.js";
import { env } from "../config.js";
import {
  encryptEndpointSecret,
  generateEndpointSecret,
} from "@relayops/security";
import {
  EndpointDnsUnavailableError,
  validateEndpointUrl,
} from "../security/endpoint-url.js";

interface EndpointRoutesOptions {
  db: Database;
}

export const createEndpointSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    url: z.string().trim().min(1).max(2048),
    maxAttempts: z.number().int().min(1).max(20).default(8),
  })
  .strict();

export const updateEndpointSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    url: z.string().trim().min(1).max(2048).optional(),
  })
  .strict()
  .refine((data) => data.name !== undefined || data.url !== undefined, {
    message: "At least one endpoint field must be provided",
  });

const endpointIdSchema = z.string().uuid();

function getEndpointUrlError(error: unknown) {
  if (error instanceof EndpointDnsUnavailableError) {
    return {
      statusCode: 503,
      error: {
        code: "DNS_UNAVAILABLE",
        message: error.message,
      },
    } as const;
  }

  return {
    statusCode: 400,
    error: {
      code: "INVALID_ENDPOINT_URL",
      message:
        error instanceof Error ? error.message : "Endpoint URL is not allowed",
    },
  } as const;
}

export const endpointRoutes: FastifyPluginAsync<EndpointRoutesOptions> = async (
  app,
  { db },
) => {
  app.addHook("preHandler", createApiKeyAuthenticator(db));

  app.post("/", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(401).send({
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication required",
        },
      });
    }

    const parsed = createEndpointSchema.safeParse(request.body);

    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid endpoint data",
          details: parsed.error.issues,
        },
      });
    }

    let validatedUrl: URL;

    try {
      validatedUrl = await validateEndpointUrl(parsed.data.url);
    } catch (error) {
      const result = getEndpointUrlError(error);
      return reply.status(result.statusCode).send({
        error: result.error,
      });
    }

    const secret = generateEndpointSecret();
    const secretCiphertext = encryptEndpointSecret(
      secret,
      env.ENDPOINT_ENCRYPTION_KEY,
    );

    const [created] = await db
      .insert(endpoints)
      .values({
        tenantId,
        name: parsed.data.name,
        url: validatedUrl.toString(),
        secretCiphertext,
        secretKeyVersion: 1,
        maxAttempts: parsed.data.maxAttempts,
      })
      .returning({
        id: endpoints.id,
        name: endpoints.name,
        url: endpoints.url,
        status: endpoints.status,
        maxAttempts: endpoints.maxAttempts,
        createdAt: endpoints.createdAt,
      });

    if (!created) {
      throw new Error("Endpoint creation failed");
    }

    return reply.status(201).send({
      data: {
        ...created,
        secret,
      },
    });
  });

  app.get("/", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(401).send({
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication required",
        },
      });
    }

    const rows = await db
      .select({
        id: endpoints.id,
        name: endpoints.name,
        url: endpoints.url,
        status: endpoints.status,
        maxAttempts: endpoints.maxAttempts,
        createdAt: endpoints.createdAt,
        updatedAt: endpoints.updatedAt,
      })
      .from(endpoints)
      .where(eq(endpoints.tenantId, tenantId))
      .orderBy(desc(endpoints.createdAt));

    return reply.send({ data: rows });
  });

  app.patch("/:endpointId", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(401).send({
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication required",
        },
      });
    }

    const parsedId = endpointIdSchema.safeParse(
      (request.params as { endpointId?: unknown }).endpointId,
    );

    if (!parsedId.success) {
      return reply.status(400).send({
        error: {
          code: "INVALID_ENDPOINT_ID",
          message: "Endpoint ID is invalid",
        },
      });
    }

    const parsedBody = updateEndpointSchema.safeParse(request.body);

    if (!parsedBody.success) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid endpoint data",
          details: parsedBody.error.issues,
        },
      });
    }

    let validatedUrl: URL | undefined;

    if (parsedBody.data.url !== undefined) {
      try {
        validatedUrl = await validateEndpointUrl(parsedBody.data.url);
      } catch (error) {
        const result = getEndpointUrlError(error);
        return reply.status(result.statusCode).send({
          error: result.error,
        });
      }
    }

    const [updated] = await db
      .update(endpoints)
      .set({
        ...(parsedBody.data.name !== undefined
          ? { name: parsedBody.data.name }
          : {}),
        ...(validatedUrl ? { url: validatedUrl.toString() } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(eq(endpoints.id, parsedId.data), eq(endpoints.tenantId, tenantId)),
      )
      .returning({
        id: endpoints.id,
        name: endpoints.name,
        url: endpoints.url,
        status: endpoints.status,
        maxAttempts: endpoints.maxAttempts,
        createdAt: endpoints.createdAt,
        updatedAt: endpoints.updatedAt,
      });

    if (!updated) {
      return reply.status(404).send({
        error: {
          code: "ENDPOINT_NOT_FOUND",
          message: "Endpoint was not found",
        },
      });
    }

    return reply.send({ data: updated });
  });

  app.patch("/:endpointId/disable", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(401).send({
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication required",
        },
      });
    }

    const parsedId = endpointIdSchema.safeParse(
      (request.params as { endpointId?: unknown }).endpointId,
    );

    if (!parsedId.success) {
      return reply.status(400).send({
        error: {
          code: "INVALID_ENDPOINT_ID",
          message: "Endpoint ID is invalid",
        },
      });
    }

    const [updated] = await db
      .update(endpoints)
      .set({
        status: "disabled",
        updatedAt: new Date(),
      })
      .where(
        and(eq(endpoints.id, parsedId.data), eq(endpoints.tenantId, tenantId)),
      )
      .returning({
        id: endpoints.id,
        status: endpoints.status,
        updatedAt: endpoints.updatedAt,
      });

    if (!updated) {
      return reply.status(404).send({
        error: {
          code: "ENDPOINT_NOT_FOUND",
          message: "Endpoint was not found",
        },
      });
    }

    return reply.send({ data: updated });
  });
  app.patch("/:endpointId/enable", async (request, reply) => {
    const tenantId = request.tenantId;

    if (!tenantId) {
      return reply.status(401).send({
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication required",
        },
      });
    }

    const parsedId = endpointIdSchema.safeParse(
      (request.params as { endpointId?: unknown }).endpointId,
    );

    if (!parsedId.success) {
      return reply.status(400).send({
        error: {
          code: "INVALID_ENDPOINT_ID",
          message: "Endpoint ID is invalid",
        },
      });
    }

    const [updated] = await db
      .update(endpoints)
      .set({
        status: "active",
        updatedAt: new Date(),
      })
      .where(
        and(eq(endpoints.id, parsedId.data), eq(endpoints.tenantId, tenantId)),
      )
      .returning({
        id: endpoints.id,
        status: endpoints.status,
        updatedAt: endpoints.updatedAt,
      });

    if (!updated) {
      return reply.status(404).send({
        error: {
          code: "ENDPOINT_NOT_FOUND",
          message: "Endpoint was not found",
        },
      });
    }

    return reply.send({ data: updated });
  });
};
