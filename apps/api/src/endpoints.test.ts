import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { lookup } from "node:dns/promises";

import { createDatabase, endpoints, tenants } from "@relayops/db";
import { buildApp } from "./app.js";
import { env } from "./config.js";
import { decryptEndpointSecret } from "@relayops/security";

vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(),
}));

const lookupMock = vi.mocked(lookup) as unknown as {
  mockResolvedValue(value: Array<{ address: string; family: number }>): void;
  mockRejectedValue(reason: unknown): void;
};

describe("Endpoint API", () => {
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
      data: { id: string; apiKey: string };
    }>().data;

    context.tenantIds.push(tenant.id);

    return tenant;
  }

  beforeEach(() => {
    vi.resetAllMocks();

    lookupMock.mockResolvedValue([
      {
        address: "93.184.216.34",
        family: 4,
      },
    ]);
  });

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

  it("returns 503 when endpoint creation encounters temporary DNS failure", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "DNS Unavailable Tenant");

    lookupMock.mockRejectedValue(
      Object.assign(new Error("Temporary DNS failure"), {
        code: "EAI_AGAIN",
      }),
    );

    const response = await context.app.inject({
      method: "POST",
      url: "/v1/endpoints",
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
      payload: {
        name: "DNS Failure Receiver",
        url: "https://example.com/webhook",
      },
    });

    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe("DNS_UNAVAILABLE");
  });

  it("does not update an endpoint when DNS is temporarily unavailable", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "DNS Update Tenant");

    const created = await context.app.inject({
      method: "POST",
      url: "/v1/endpoints",
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
      payload: {
        name: "Existing Receiver",
        url: "https://1.1.1.1/webhook",
      },
    });

    expect(created.statusCode).toBe(201);

    const endpointId = created.json<{ data: { id: string } }>().data.id;

    lookupMock.mockRejectedValue(
      Object.assign(new Error("Temporary DNS failure"), {
        code: "ETIMEDOUT",
      }),
    );

    const response = await context.app.inject({
      method: "PATCH",
      url: `/v1/endpoints/${endpointId}`,
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
      payload: {
        url: "https://example.com/new-webhook",
      },
    });

    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe("DNS_UNAVAILABLE");

    const [stored] = await context.database.db
      .select()
      .from(endpoints)
      .where(eq(endpoints.id, endpointId));

    expect(stored?.url).toBe("https://1.1.1.1/webhook");
  });

  it("creates an endpoint and returns its secret only once", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "Endpoint Test Tenant");

    const response = await context.app.inject({
      method: "POST",
      url: "/v1/endpoints",
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
      payload: {
        name: "Production Receiver",
        url: "https://1.1.1.1/webhooks",
      },
    });

    expect(response.statusCode).toBe(201);

    const body = response.json<{
      data: {
        id: string;
        secret: string;
        status: string;
      };
    }>();

    expect(body.data.secret).toMatch(/^whsec_/);
    expect(body.data.status).toBe("active");

    const [stored] = await context.database.db
      .select()
      .from(endpoints)
      .where(eq(endpoints.id, body.data.id));

    expect(stored).toBeDefined();
    expect(stored?.secretCiphertext).not.toBe(body.data.secret);

    expect(
      decryptEndpointSecret(
        stored!.secretCiphertext,
        env.ENDPOINT_ENCRYPTION_KEY,
      ),
    ).toBe(body.data.secret);
  });

  it("does not expose endpoint secrets in the list response", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "Endpoint List Tenant");

    await context.app.inject({
      method: "POST",
      url: "/v1/endpoints",
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
      payload: {
        name: "List Test Receiver",
        url: "https://1.1.1.1/webhooks",
      },
    });

    const response = await context.app.inject({
      method: "GET",
      url: "/v1/endpoints",
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
    });

    expect(response.statusCode).toBe(200);

    const serialized = response.body;

    expect(serialized).not.toContain("secretCiphertext");
    expect(serialized).not.toContain("whsec_");
    expect(response.json().data).toHaveLength(1);
  });

  it("rejects localhost endpoint URLs", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "SSRF Test Tenant");

    const response = await context.app.inject({
      method: "POST",
      url: "/v1/endpoints",
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
      payload: {
        name: "Local Receiver",
        url: "http://127.0.0.1:8080/webhook",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_ENDPOINT_URL");
  });

  it("does not allow one tenant to disable another tenant's endpoint", async () => {
    const context = createContext();

    const owner = await createTenant(context, "Endpoint Owner");
    const otherTenant = await createTenant(context, "Other Tenant");

    const created = await context.app.inject({
      method: "POST",
      url: "/v1/endpoints",
      headers: {
        authorization: `Bearer ${owner.apiKey}`,
      },
      payload: {
        name: "Private Receiver",
        url: "https://1.1.1.1/webhooks",
      },
    });

    const endpointId = created.json().data.id;

    const response = await context.app.inject({
      method: "PATCH",
      url: `/v1/endpoints/${endpointId}/disable`,
      headers: {
        authorization: `Bearer ${otherTenant.apiKey}`,
      },
    });

    expect(response.statusCode).toBe(404);

    const [stored] = await context.database.db
      .select()
      .from(endpoints)
      .where(eq(endpoints.id, endpointId));

    expect(stored?.status).toBe("active");
  });

  it("disables an endpoint belonging to the authenticated tenant", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "Disable Test Tenant");

    const created = await context.app.inject({
      method: "POST",
      url: "/v1/endpoints",
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
      payload: {
        name: "Disable Receiver",
        url: "https://1.1.1.1/webhooks",
      },
    });

    const endpointId = created.json().data.id;

    const response = await context.app.inject({
      method: "PATCH",
      url: `/v1/endpoints/${endpointId}/disable`,
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.status).toBe("disabled");
  });

  it("updates an endpoint URL without rotating its secret", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "URL Update Tenant");

    const created = await context.app.inject({
      method: "POST",
      url: "/v1/endpoints",
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
      payload: {
        name: "URL Update Receiver",
        url: "https://1.1.1.1/webhook",
      },
    });

    expect(created.statusCode).toBe(201);

    const endpointId = created.json<{ data: { id: string } }>().data.id;

    const [before] = await context.database.db
      .select()
      .from(endpoints)
      .where(eq(endpoints.id, endpointId));

    expect(before).toBeDefined();

    const response = await context.app.inject({
      method: "PATCH",
      url: `/v1/endpoints/${endpointId}`,
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
      payload: {
        url: "https://8.8.8.8/webhook",
      },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      data: {
        id: string;
        url: string;
      };
    }>();

    expect(body.data.id).toBe(endpointId);
    expect(body.data.url).toBe("https://8.8.8.8/webhook");

    const [after] = await context.database.db
      .select()
      .from(endpoints)
      .where(eq(endpoints.id, endpointId));

    expect(after).toBeDefined();
    expect(after?.url).toBe("https://8.8.8.8/webhook");
    expect(after?.secretCiphertext).toBe(before?.secretCiphertext);
    expect(after?.name).toBe(before?.name);
    expect(after?.status).toBe(before?.status);
    expect(after?.maxAttempts).toBe(before?.maxAttempts);
  });

  it("does not allow one tenant to update another tenant's endpoint", async () => {
    const context = createContext();

    const owner = await createTenant(context, "URL Owner Tenant");
    const otherTenant = await createTenant(context, "URL Other Tenant");

    const created = await context.app.inject({
      method: "POST",
      url: "/v1/endpoints",
      headers: {
        authorization: `Bearer ${owner.apiKey}`,
      },
      payload: {
        name: "Private URL Receiver",
        url: "https://1.1.1.1/webhook",
      },
    });

    expect(created.statusCode).toBe(201);

    const endpointId = created.json<{ data: { id: string } }>().data.id;

    const response = await context.app.inject({
      method: "PATCH",
      url: `/v1/endpoints/${endpointId}`,
      headers: {
        authorization: `Bearer ${otherTenant.apiKey}`,
      },
      payload: {
        url: "https://8.8.8.8/webhook",
      },
    });

    expect(response.statusCode).toBe(404);

    const [stored] = await context.database.db
      .select()
      .from(endpoints)
      .where(eq(endpoints.id, endpointId));

    expect(stored?.url).toBe("https://1.1.1.1/webhook");
  });

  it("updates an endpoint name without changing its URL or secret", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "Name Update Tenant");

    const created = await context.app.inject({
      method: "POST",
      url: "/v1/endpoints",
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
      payload: {
        name: "Original Receiver",
        url: "https://1.1.1.1/webhook",
      },
    });

    expect(created.statusCode).toBe(201);

    const endpointId = created.json<{ data: { id: string } }>().data.id;

    const [before] = await context.database.db
      .select()
      .from(endpoints)
      .where(eq(endpoints.id, endpointId));

    const response = await context.app.inject({
      method: "PATCH",
      url: `/v1/endpoints/${endpointId}`,
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
      payload: {
        name: "Updated Receiver",
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.name).toBe("Updated Receiver");

    const [after] = await context.database.db
      .select()
      .from(endpoints)
      .where(eq(endpoints.id, endpointId));

    expect(after?.name).toBe("Updated Receiver");
    expect(after?.url).toBe(before?.url);
    expect(after?.secretCiphertext).toBe(before?.secretCiphertext);
  });

  it("enables a disabled endpoint belonging to the authenticated tenant", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "Enable Test Tenant");

    const created = await context.app.inject({
      method: "POST",
      url: "/v1/endpoints",
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
      payload: {
        name: "Enable Receiver",
        url: "https://1.1.1.1/webhook",
      },
    });

    const endpointId = created.json<{ data: { id: string } }>().data.id;

    await context.app.inject({
      method: "PATCH",
      url: `/v1/endpoints/${endpointId}/disable`,
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
    });

    const response = await context.app.inject({
      method: "PATCH",
      url: `/v1/endpoints/${endpointId}/enable`,
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.status).toBe("active");

    const [stored] = await context.database.db
      .select()
      .from(endpoints)
      .where(eq(endpoints.id, endpointId));

    expect(stored?.status).toBe("active");
  });

  it("does not allow one tenant to enable another tenant endpoint", async () => {
    const context = createContext();

    const owner = await createTenant(context, "Enable Owner Tenant");
    const otherTenant = await createTenant(context, "Enable Other Tenant");

    const created = await context.app.inject({
      method: "POST",
      url: "/v1/endpoints",
      headers: {
        authorization: `Bearer ${owner.apiKey}`,
      },
      payload: {
        name: "Private Enable Receiver",
        url: "https://1.1.1.1/webhook",
      },
    });

    const endpointId = created.json<{ data: { id: string } }>().data.id;

    await context.app.inject({
      method: "PATCH",
      url: `/v1/endpoints/${endpointId}/disable`,
      headers: {
        authorization: `Bearer ${owner.apiKey}`,
      },
    });

    const response = await context.app.inject({
      method: "PATCH",
      url: `/v1/endpoints/${endpointId}/enable`,
      headers: {
        authorization: `Bearer ${otherTenant.apiKey}`,
      },
    });

    expect(response.statusCode).toBe(404);

    const [stored] = await context.database.db
      .select()
      .from(endpoints)
      .where(eq(endpoints.id, endpointId));

    expect(stored?.status).toBe("disabled");
  });
});
