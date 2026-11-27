import { afterEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import { createDatabase, tenantRateLimits, tenants } from "@relayops/db";

import { buildApp } from "./app.js";
import { env } from "./config.js";

describe("Tenant API rate limit", () => {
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

  function auth(apiKey: string) {
    return { authorization: `Bearer ${apiKey}` };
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

  it("shares the 120-request quota across tenant API keys", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "Rate Limit Tenant");
    const otherTenant = await createTenant(context, "Independent Tenant");

    const secondKeyResponse = await context.app.inject({
      method: "POST",
      url: "/v1/tenants/me/api-keys",
      headers: auth(tenant.apiKey),
      payload: { name: "Secondary Rate Limit Key" },
    });

    expect(secondKeyResponse.statusCode).toBe(201);

    const secondApiKey = secondKeyResponse.json<{
      data: { apiKey: string };
    }>().data.apiKey;

    for (let index = 0; index < 118; index += 1) {
      const response = await context.app.inject({
        method: "GET",
        url: "/v1/tenants/me",
        headers: auth(tenant.apiKey),
      });

      expect(response.statusCode).toBe(200);
    }

    const request120 = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me",
      headers: auth(secondApiKey),
    });

    expect(request120.statusCode).toBe(200);

    const request121 = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me",
      headers: auth(secondApiKey),
    });

    expect(request121.statusCode).toBe(429);
    expect(request121.headers["retry-after"]).toMatch(/^\d+$/);
    expect(Number(request121.headers["retry-after"])).toBeGreaterThanOrEqual(1);
    expect(Number(request121.headers["retry-after"])).toBeLessThanOrEqual(60);
    expect(request121.json()).toMatchObject({
      error: { code: "RATE_LIMIT_EXCEEDED" },
    });

    const otherTenantResponse = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me",
      headers: auth(otherTenant.apiKey),
    });

    expect(otherTenantResponse.statusCode).toBe(200);

    const [tenantLimit] = await context.database.db
      .select()
      .from(tenantRateLimits)
      .where(eq(tenantRateLimits.tenantId, tenant.id));

    expect(tenantLimit?.requestCount).toBe(121);

    const [otherTenantLimit] = await context.database.db
      .select()
      .from(tenantRateLimits)
      .where(eq(tenantRateLimits.tenantId, otherTenant.id));

    expect(otherTenantLimit?.requestCount).toBe(1);
  });

  it("does not consume quota for invalid API keys", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "Invalid Key Rate Limit Tenant");

    const invalidResponse = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me",
      headers: auth("ro_live_invalid"),
    });

    expect(invalidResponse.statusCode).toBe(401);

    const validResponse = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me",
      headers: auth(tenant.apiKey),
    });

    expect(validResponse.statusCode).toBe(200);

    const [rateLimit] = await context.database.db
      .select()
      .from(tenantRateLimits)
      .where(eq(tenantRateLimits.tenantId, tenant.id));

    expect(rateLimit?.requestCount).toBe(1);
  });

  it("resets the quota when the minute window changes", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "Window Reset Tenant");

    const firstResponse = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me",
      headers: auth(tenant.apiKey),
    });

    expect(firstResponse.statusCode).toBe(200);

    await context.database.db
      .update(tenantRateLimits)
      .set({
        windowStartedAt: new Date(0),
        requestCount: 120,
      })
      .where(eq(tenantRateLimits.tenantId, tenant.id));

    const nextWindowResponse = await context.app.inject({
      method: "GET",
      url: "/v1/tenants/me",
      headers: auth(tenant.apiKey),
    });

    expect(nextWindowResponse.statusCode).toBe(200);

    const [rateLimit] = await context.database.db
      .select()
      .from(tenantRateLimits)
      .where(eq(tenantRateLimits.tenantId, tenant.id));

    expect(rateLimit?.requestCount).toBe(1);
  });

  it("enforces the quota atomically under concurrent requests", async () => {
    const context = createContext();
    const tenant = await createTenant(context, "Concurrent Rate Limit Tenant");

    const responses = await Promise.all(
      Array.from({ length: 130 }, () =>
        context.app.inject({
          method: "GET",
          url: "/v1/tenants/me",
          headers: auth(tenant.apiKey),
        }),
      ),
    );

    const successfulRequests = responses.filter(
      (response) => response.statusCode === 200,
    );
    const rateLimitedRequests = responses.filter(
      (response) => response.statusCode === 429,
    );

    expect(successfulRequests).toHaveLength(120);
    expect(rateLimitedRequests).toHaveLength(10);

    const [rateLimit] = await context.database.db
      .select()
      .from(tenantRateLimits)
      .where(eq(tenantRateLimits.tenantId, tenant.id));

    expect(rateLimit?.requestCount).toBe(121);
  });
});
