import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import { createDatabase, tenantApiKeys, tenants } from "@relayops/db";
import { buildApp } from "./app.js";
import { env } from "./config.js";

describe("Tenant Settings API", () => {
  const contexts: Array<{
    app: ReturnType<typeof buildApp>;
    database: ReturnType<typeof createDatabase>;
    tenantIds: string[];
  }> = [];

  function createContext() {
    const database = createDatabase(env.DATABASE_URL);
    const app = buildApp(database);

    const context = {
      app,
      database,
      tenantIds: [] as string[],
    };

    contexts.push(context);
    return context;
  }

  async function createTenant(
    context: ReturnType<typeof createContext>,
    name: string,
  ) {
    const response = await context.app.inject({
      method: "POST",
      url: "/v1/tenants",
      payload: { name },
    });

    expect(response.statusCode).toBe(201);

    const tenant = response.json<{
      data: {
        id: string;
        name: string;
        apiKey: string;
      };
    }>().data;

    context.tenantIds.push(tenant.id);

    return tenant;
  }

  function auth(apiKey: string) {
    return {
      authorization: `Bearer ${apiKey}`,
    };
  }

  afterEach(async () => {
    for (const context of contexts) {
      for (const tenantId of context.tenantIds) {
        await context.database.db
          .delete(tenants)
          .where(eq(tenants.id, tenantId));
      }

      await context.app.close();
    }

    contexts.length = 0;
  });

  it("requires authentication for tenant settings", async () => {
    const context = createContext();

    const profileResponse = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me",
    });

    const keysResponse = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me/api-keys",
    });

    const createKeyResponse = await context.app.inject({
      method: "POST",
      url: "/v1/tenants/me/api-keys",
      payload: { name: "Unauthenticated Key" },
    });

    const revokeKeyResponse = await context.app.inject({
      method: "DELETE",
      url: "/v1/tenants/me/api-keys/00000000-0000-4000-8000-000000000001",
    });

    expect(profileResponse.statusCode).toBe(401);
    expect(keysResponse.statusCode).toBe(401);
    expect(createKeyResponse.statusCode).toBe(401);
    expect(revokeKeyResponse.statusCode).toBe(401);
  });

  it("rejects malformed and unknown API keys", async () => {
    const context = createContext();

    const malformedResponse = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me",
      headers: {
        authorization: "Bearer ro_live_invalid",
      },
    });

    const unknownApiKey = `ro_live_${randomBytes(32).toString("base64url")}`;

    const unknownResponse = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me",
      headers: auth(unknownApiKey),
    });

    expect(malformedResponse.statusCode).toBe(401);
    expect(malformedResponse.json()).toMatchObject({
      error: { code: "INVALID_API_KEY" },
    });

    expect(unknownResponse.statusCode).toBe(401);
    expect(unknownResponse.json()).toMatchObject({
      error: { code: "INVALID_API_KEY" },
    });
  });

  it("returns the authenticated tenant profile", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "Settings Tenant");

    const response = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me",
      headers: auth(tenant.apiKey),
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      data: {
        id: string;
        name: string;
        createdAt: string;
        updatedAt: string;
      };
    }>();

    expect(body.data.id).toBe(tenant.id);
    expect(body.data.name).toBe("Settings Tenant");
    expect(body.data.createdAt).toBeDefined();
    expect(body.data.updatedAt).toBeDefined();
  });

  it("updates the tenant name and persists the change", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "Original Tenant");

    const updateResponse = await context.app.inject({
      method: "PATCH",
      url: "/v1/tenants/me",
      headers: auth(tenant.apiKey),
      payload: {
        name: "  Updated Tenant  ",
      },
    });

    expect(updateResponse.statusCode).toBe(200);

    const updated = updateResponse.json<{
      data: { id: string; name: string };
    }>().data;

    expect(updated.id).toBe(tenant.id);
    expect(updated.name).toBe("Updated Tenant");

    const profileResponse = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me",
      headers: auth(tenant.apiKey),
    });

    expect(profileResponse.statusCode).toBe(200);
    expect(profileResponse.json<{ data: { name: string } }>().data.name).toBe(
      "Updated Tenant",
    );

    const [stored] = await context.database.db
      .select()
      .from(tenants)
      .where(eq(tenants.id, tenant.id));

    expect(stored?.name).toBe("Updated Tenant");
  });

  it.each([
    ["too short", { name: " " }],
    ["too long", { name: "a".repeat(121) }],
    ["missing name", {}],
    ["unexpected property", { name: "Valid Name", extra: true }],
  ])("rejects invalid tenant updates: %s", async (_case, payload) => {
    const context = createContext();
    const tenant = await createTenant(context, "Stable Tenant");

    const response = await context.app.inject({
      method: "PATCH",
      url: "/v1/tenants/me",
      headers: auth(tenant.apiKey),
      payload,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "VALIDATION_ERROR",
    );

    const [stored] = await context.database.db
      .select()
      .from(tenants)
      .where(eq(tenants.id, tenant.id));

    expect(stored?.name).toBe("Stable Tenant");
  });

  it("creates API keys and stores only their hashes", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "Key Creation Tenant");

    const response = await context.app.inject({
      method: "POST",
      url: "/v1/tenants/me/api-keys",
      headers: auth(tenant.apiKey),
      payload: { name: "Integration Key" },
    });

    expect(response.statusCode).toBe(201);

    const body = response.json<{
      data: {
        id: string;
        name: string;
        keyPrefix: string;
        apiKey: string;
      };
    }>();

    expect(body.data.name).toBe("Integration Key");
    expect(body.data.apiKey).toMatch(/^ro_live_[A-Za-z0-9_-]{43}$/);
    expect(body.data.keyPrefix).toBe(body.data.apiKey.slice(0, 16));

    const [stored] = await context.database.db
      .select()
      .from(tenantApiKeys)
      .where(eq(tenantApiKeys.id, body.data.id));

    expect(stored).toBeDefined();
    expect(stored?.tenantId).toBe(tenant.id);
    expect(stored?.keyHash).not.toBe(body.data.apiKey);
    expect(stored?.keyHash).toHaveLength(64);

    const authenticatedResponse = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me",
      headers: auth(body.data.apiKey),
    });

    expect(authenticatedResponse.statusCode).toBe(200);
    expect(authenticatedResponse.json<{ data: { id: string } }>().data.id).toBe(
      tenant.id,
    );
  });

  it("authenticates a valid key when another active key shares its prefix", async () => {
    const context = createContext();
    const decoyTenant = await createTenant(context, "Prefix Collision Decoy");
    const targetTenant = await createTenant(context, "Prefix Collision Target");

    await context.database.db
      .update(tenantApiKeys)
      .set({ keyPrefix: targetTenant.apiKey.slice(0, 16) })
      .where(eq(tenantApiKeys.tenantId, decoyTenant.id));

    const response = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me",
      headers: auth(targetTenant.apiKey),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json<{ data: { id: string } }>().data.id).toBe(
      targetTenant.id,
    );
  });

  it("rejects invalid API key creation payloads", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "Key Validation Tenant");

    const invalidPayloads = [
      {},
      { name: "" },
      { name: "a".repeat(81) },
      { name: "Valid Key", extra: true },
    ];

    for (const payload of invalidPayloads) {
      const response = await context.app.inject({
        method: "POST",
        url: "/v1/tenants/me/api-keys",
        headers: auth(tenant.apiKey),
        payload,
      });

      expect(response.statusCode).toBe(400);
      expect(response.json<{ error: { code: string } }>().error.code).toBe(
        "VALIDATION_ERROR",
      );
    }
  });

  it("lists only safe API key metadata for the authenticated tenant", async () => {
    const context = createContext();
    const tenantA = await createTenant(context, "Key List Tenant A");
    const tenantB = await createTenant(context, "Key List Tenant B");

    const createResponse = await context.app.inject({
      method: "POST",
      url: "/v1/tenants/me/api-keys",
      headers: auth(tenantA.apiKey),
      payload: { name: "Secondary Key" },
    });

    expect(createResponse.statusCode).toBe(201);

    const createdKey = createResponse.json<{
      data: { id: string; apiKey: string };
    }>().data;

    const response = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me/api-keys",
      headers: auth(tenantA.apiKey),
    });

    expect(response.statusCode).toBe(200);

    const keys = response.json<{
      data: Array<{
        id: string;
        name: string;
        keyPrefix: string;
        isCurrent: boolean;
        revokedAt: string | null;
      }>;
    }>().data;

    expect(keys).toHaveLength(2);

    const currentKey = keys.find((key) => key.isCurrent);
    const secondaryKey = keys.find((key) => key.id === createdKey.id);

    expect(currentKey).toBeDefined();
    expect(currentKey?.name).toBe("Default API key");
    expect(secondaryKey?.name).toBe("Secondary Key");
    expect(secondaryKey?.isCurrent).toBe(false);

    const serialized = JSON.stringify(response.json());

    expect(serialized).not.toContain(tenantA.apiKey);
    expect(serialized).not.toContain(createdKey.apiKey);
    expect(serialized).not.toContain("keyHash");
    expect(serialized).not.toContain("apiKey");

    const tenantBResponse = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me/api-keys",
      headers: auth(tenantB.apiKey),
    });

    expect(tenantBResponse.statusCode).toBe(200);

    const tenantBKeys = tenantBResponse.json<{
      data: Array<{ name: string }>;
    }>().data;

    expect(tenantBKeys).toHaveLength(1);
    expect(tenantBKeys[0]?.name).toBe("Default API key");
  });

  it("prevents revoking the API key used by the current request", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "Self Revoke Tenant");

    const listResponse = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me/api-keys",
      headers: auth(tenant.apiKey),
    });

    const currentKeyId = listResponse
      .json<{
        data: Array<{ id: string; isCurrent: boolean }>;
      }>()
      .data.find((key) => key.isCurrent)?.id;

    expect(currentKeyId).toBeDefined();

    const response = await context.app.inject({
      method: "DELETE",
      url: `/v1/tenants/me/api-keys/${currentKeyId}`,
      headers: auth(tenant.apiKey),
    });

    expect(response.statusCode).toBe(409);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "API_KEY_IN_USE",
    );

    const [stored] = await context.database.db
      .select()
      .from(tenantApiKeys)
      .where(eq(tenantApiKeys.id, currentKeyId!));

    expect(stored?.revokedAt).toBeNull();
  });

  it("does not allow revoking another tenant's API key", async () => {
    const context = createContext();
    const tenantA = await createTenant(context, "Key Owner Tenant");
    const tenantB = await createTenant(context, "Key Request Tenant");

    const listResponse = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me/api-keys",
      headers: auth(tenantA.apiKey),
    });

    const foreignKeyId = listResponse
      .json<{
        data: Array<{ id: string; isCurrent: boolean }>;
      }>()
      .data.find((key) => key.isCurrent)?.id;

    expect(foreignKeyId).toBeDefined();

    const response = await context.app.inject({
      method: "DELETE",
      url: `/v1/tenants/me/api-keys/${foreignKeyId}`,
      headers: auth(tenantB.apiKey),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "API_KEY_NOT_FOUND",
    );

    const [stored] = await context.database.db
      .select()
      .from(tenantApiKeys)
      .where(eq(tenantApiKeys.id, foreignKeyId!));

    expect(stored?.tenantId).toBe(tenantA.id);
    expect(stored?.revokedAt).toBeNull();
  });

  it("revokes a secondary key and rejects its subsequent use", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "Key Revocation Tenant");

    const createResponse = await context.app.inject({
      method: "POST",
      url: "/v1/tenants/me/api-keys",
      headers: auth(tenant.apiKey),
      payload: { name: "Temporary Key" },
    });

    expect(createResponse.statusCode).toBe(201);

    const createdKey = createResponse.json<{
      data: { id: string; apiKey: string };
    }>().data;

    const revokeResponse = await context.app.inject({
      method: "DELETE",
      url: `/v1/tenants/me/api-keys/${createdKey.id}`,
      headers: auth(tenant.apiKey),
    });

    expect(revokeResponse.statusCode).toBe(200);
    expect(
      revokeResponse.json<{ data: { id: string; revoked: boolean } }>().data,
    ).toEqual({
      id: createdKey.id,
      revoked: true,
    });

    const [stored] = await context.database.db
      .select()
      .from(tenantApiKeys)
      .where(eq(tenantApiKeys.id, createdKey.id));

    expect(stored?.revokedAt).toBeInstanceOf(Date);

    const authenticationResponse = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me",
      headers: auth(createdKey.apiKey),
    });

    expect(authenticationResponse.statusCode).toBe(401);
    expect(
      authenticationResponse.json<{ error: { code: string } }>().error.code,
    ).toBe("INVALID_API_KEY");

    const repeatedRevokeResponse = await context.app.inject({
      method: "DELETE",
      url: `/v1/tenants/me/api-keys/${createdKey.id}`,
      headers: auth(tenant.apiKey),
    });

    expect(repeatedRevokeResponse.statusCode).toBe(409);
    expect(
      repeatedRevokeResponse.json<{ error: { code: string } }>().error.code,
    ).toBe("API_KEY_ALREADY_REVOKED");
  });

  it("rejects malformed API key IDs", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "Invalid Key ID Tenant");

    const response = await context.app.inject({
      method: "DELETE",
      url: "/v1/tenants/me/api-keys/not-a-uuid",
      headers: auth(tenant.apiKey),
    });

    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "INVALID_API_KEY_ID",
    );
  });

  it("allows revoking another active API key while retaining the current key", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "API Key Revocation Tenant");

    const createResponse = await context.app.inject({
      method: "POST",
      url: "/v1/tenants/me/api-keys",
      headers: auth(tenant.apiKey),
      payload: { name: "Backup Key" },
    });

    expect(createResponse.statusCode).toBe(201);

    const backupKey = createResponse.json<{
      data: { id: string; apiKey: string };
    }>().data;

    const revokeResponse = await context.app.inject({
      method: "DELETE",
      url: `/v1/tenants/me/api-keys/${backupKey.id}`,
      headers: auth(tenant.apiKey),
    });

    expect(revokeResponse.statusCode).toBe(200);
    expect(revokeResponse.json().data).toMatchObject({
      id: backupKey.id,
      revoked: true,
    });

    const storedKeys = await context.database.db
      .select()
      .from(tenantApiKeys)
      .where(eq(tenantApiKeys.tenantId, tenant.id));

    expect(storedKeys).toHaveLength(2);
    expect(storedKeys.filter((key) => key.revokedAt === null)).toHaveLength(1);
    expect(
      storedKeys.find((key) => key.id === backupKey.id)?.revokedAt,
    ).not.toBeNull();
  });
});
