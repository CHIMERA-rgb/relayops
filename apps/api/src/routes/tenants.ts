import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { FastifyPluginAsync } from "fastify";

import { tenantApiKeys, tenants, type Database } from "@relayops/db";

import { createApiKeyAuthenticator } from "../plugins/api-key-auth.js";
import { generateApiKey } from "../security/api-key.js";

interface TenantRoutesOptions {
  db: Database;
}

export const createTenantSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
  })
  .strict();

export const updateTenantSchema = createTenantSchema;

export const createApiKeySchema = z
  .object({
    name: z.string().trim().min(1).max(80),
  })
  .strict();

export const tenantRoutes: FastifyPluginAsync<TenantRoutesOptions> = async (
  app,
  { db },
) => {
  const authenticate = createApiKeyAuthenticator(db);

  app.post("/", async (request, reply) => {
    const parsed = createTenantSchema.safeParse(request.body);

    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid tenant data",
          details: parsed.error.issues,
        },
      });
    }

    const generatedKey = generateApiKey();

    const result = await db.transaction(async (tx) => {
      const [tenant] = await tx
        .insert(tenants)
        .values({ name: parsed.data.name })
        .returning({
          id: tenants.id,
          name: tenants.name,
          createdAt: tenants.createdAt,
        });

      if (!tenant) {
        throw new Error("Tenant creation failed");
      }

      await tx.insert(tenantApiKeys).values({
        tenantId: tenant.id,
        name: "Default API key",
        keyPrefix: generatedKey.prefix,
        keyHash: generatedKey.hash,
      });

      return tenant;
    });

    return reply.status(201).send({
      data: {
        ...result,
        apiKey: generatedKey.token,
      },
    });
  });

  app.get("/me", { preHandler: authenticate }, async (request, reply) => {
    if (!request.tenantId) {
      return reply.status(401).send({
        error: { code: "UNAUTHORIZED", message: "Authentication required" },
      });
    }

    const [tenant] = await db
      .select({
        id: tenants.id,
        name: tenants.name,
        createdAt: tenants.createdAt,
        updatedAt: tenants.updatedAt,
      })
      .from(tenants)
      .where(eq(tenants.id, request.tenantId))
      .limit(1);

    if (!tenant) {
      return reply.status(404).send({
        error: { code: "TENANT_NOT_FOUND", message: "Tenant was not found" },
      });
    }

    return reply.send({ data: tenant });
  });

  app.patch("/me", { preHandler: authenticate }, async (request, reply) => {
    if (!request.tenantId) {
      return reply.status(401).send({
        error: { code: "UNAUTHORIZED", message: "Authentication required" },
      });
    }

    const parsed = updateTenantSchema.safeParse(request.body);

    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid tenant data",
          details: parsed.error.issues,
        },
      });
    }

    const [tenant] = await db
      .update(tenants)
      .set({ name: parsed.data.name, updatedAt: new Date() })
      .where(eq(tenants.id, request.tenantId))
      .returning({
        id: tenants.id,
        name: tenants.name,
        createdAt: tenants.createdAt,
        updatedAt: tenants.updatedAt,
      });

    if (!tenant) {
      return reply.status(404).send({
        error: { code: "TENANT_NOT_FOUND", message: "Tenant was not found" },
      });
    }

    return reply.send({ data: tenant });
  });

  app.get(
    "/me/api-keys",
    { preHandler: authenticate },
    async (request, reply) => {
      if (!request.tenantId) {
        return reply.status(401).send({
          error: { code: "UNAUTHORIZED", message: "Authentication required" },
        });
      }

      const keys = await db
        .select({
          id: tenantApiKeys.id,
          name: tenantApiKeys.name,
          keyPrefix: tenantApiKeys.keyPrefix,
          createdAt: tenantApiKeys.createdAt,
          lastUsedAt: tenantApiKeys.lastUsedAt,
          revokedAt: tenantApiKeys.revokedAt,
        })
        .from(tenantApiKeys)
        .where(eq(tenantApiKeys.tenantId, request.tenantId))
        .orderBy(desc(tenantApiKeys.createdAt));

      return reply.send({
        data: keys.map((key) => ({
          ...key,
          isCurrent: key.id === request.apiKeyId,
        })),
      });
    },
  );

  app.post(
    "/me/api-keys",
    { preHandler: authenticate },
    async (request, reply) => {
      if (!request.tenantId) {
        return reply.status(401).send({
          error: { code: "UNAUTHORIZED", message: "Authentication required" },
        });
      }

      const parsed = createApiKeySchema.safeParse(request.body);

      if (!parsed.success) {
        return reply.status(400).send({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid API key data",
            details: parsed.error.issues,
          },
        });
      }

      const generatedKey = generateApiKey();
      const [key] = await db
        .insert(tenantApiKeys)
        .values({
          tenantId: request.tenantId,
          name: parsed.data.name,
          keyPrefix: generatedKey.prefix,
          keyHash: generatedKey.hash,
        })
        .returning({
          id: tenantApiKeys.id,
          name: tenantApiKeys.name,
          keyPrefix: tenantApiKeys.keyPrefix,
          createdAt: tenantApiKeys.createdAt,
        });

      if (!key) {
        throw new Error("API key creation failed");
      }

      return reply.status(201).send({
        data: { ...key, apiKey: generatedKey.token },
      });
    },
  );

  app.delete(
    "/me/api-keys/:keyId",
    { preHandler: authenticate },
    async (request, reply) => {
      if (!request.tenantId || !request.apiKeyId) {
        return reply.status(401).send({
          error: { code: "UNAUTHORIZED", message: "Authentication required" },
        });
      }

      const params = z
        .object({ keyId: z.string().uuid() })
        .safeParse(request.params);

      if (!params.success) {
        return reply.status(400).send({
          error: {
            code: "INVALID_API_KEY_ID",
            message: "API key ID is invalid",
          },
        });
      }

      if (params.data.keyId === request.apiKeyId) {
        return reply.status(409).send({
          error: {
            code: "API_KEY_IN_USE",
            message: "The current API key cannot revoke itself",
          },
        });
      }

      const result = await db.transaction(async (tx) => {
        await tx
          .select({ id: tenants.id })
          .from(tenants)
          .where(eq(tenants.id, request.tenantId!))
          .for("update");

        const [target] = await tx
          .select({ id: tenantApiKeys.id, revokedAt: tenantApiKeys.revokedAt })
          .from(tenantApiKeys)
          .where(
            and(
              eq(tenantApiKeys.id, params.data.keyId),
              eq(tenantApiKeys.tenantId, request.tenantId!),
            ),
          )
          .limit(1);

        if (!target) return "NOT_FOUND" as const;
        if (target.revokedAt) return "ALREADY_REVOKED" as const;

        const activeKeys = await tx
          .select({ id: tenantApiKeys.id })
          .from(tenantApiKeys)
          .where(
            and(
              eq(tenantApiKeys.tenantId, request.tenantId!),
              isNull(tenantApiKeys.revokedAt),
            ),
          );

        if (activeKeys.length <= 1) return "LAST_KEY" as const;

        await tx
          .update(tenantApiKeys)
          .set({ revokedAt: new Date() })
          .where(eq(tenantApiKeys.id, target.id));

        return "REVOKED" as const;
      });

      if (result === "NOT_FOUND") {
        return reply.status(404).send({
          error: {
            code: "API_KEY_NOT_FOUND",
            message: "API key was not found",
          },
        });
      }

      if (result === "ALREADY_REVOKED") {
        return reply.status(409).send({
          error: {
            code: "API_KEY_ALREADY_REVOKED",
            message: "API key has already been revoked",
          },
        });
      }

      if (result === "LAST_KEY") {
        return reply.status(409).send({
          error: {
            code: "LAST_ACTIVE_API_KEY",
            message: "The last active API key cannot be revoked",
          },
        });
      }

      return reply.send({ data: { id: params.data.keyId, revoked: true } });
    },
  );
};
