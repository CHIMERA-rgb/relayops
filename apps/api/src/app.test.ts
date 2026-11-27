import { afterEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import {
  createDatabase,
  deliveries,
  deliveryAttempts,
  endpoints,
  events,
  tenantApiKeys,
  tenants,
} from "@relayops/db";

import { buildApp } from "./app.js";
import { env } from "./config.js";

interface TestContext {
  app: ReturnType<typeof buildApp>;
  database: ReturnType<typeof createDatabase>;
  tenantIds: string[];
}

describe("RelayOps API", () => {
  const contexts: TestContext[] = [];

  afterEach(async () => {
    for (const context of contexts) {
      for (const tenantId of context.tenantIds) {
        await context.database.db
          .delete(deliveries)
          .where(eq(deliveries.tenantId, tenantId));

        await context.database.db
          .delete(tenants)
          .where(eq(tenants.id, tenantId));
      }

      await context.app.close();
    }

    contexts.length = 0;
  });

  function createTestContext(): TestContext {
    const database = createDatabase(env.DATABASE_URL);
    const app = buildApp(database);

    const context: TestContext = {
      app,
      database,
      tenantIds: [],
    };

    contexts.push(context);

    return context;
  }

  async function createReplayFixture(
    database: ReturnType<typeof createDatabase>,
    tenantId: string,
    options: {
      suffix: string;
      status: "pending" | "dead_letter";
      endpointStatus?: "active" | "disabled";
    },
  ) {
    const [endpoint] = await database.db
      .insert(endpoints)
      .values({
        tenantId,
        name: `Replay ${options.suffix}`,
        url: `https://example.com/${options.suffix}`,
        secretCiphertext: "test-encrypted-secret",
        secretKeyVersion: 1,
        status: options.endpointStatus ?? "active",
      })
      .returning({ id: endpoints.id });

    const [event] = await database.db
      .insert(events)
      .values({
        tenantId,
        idempotencyKey: `replay-${options.suffix}`,
        eventType: "test.replay",
        payload: { suffix: options.suffix },
        requestHash: `replay-hash-${options.suffix}`,
      })
      .returning({ id: events.id });

    if (!endpoint || !event) {
      throw new Error("Replay fixture creation failed");
    }

    const isDeadLetter = options.status === "dead_letter";

    const [delivery] = await database.db
      .insert(deliveries)
      .values({
        tenantId,
        endpointId: endpoint.id,
        eventId: event.id,
        status: options.status,
        attemptCount: isDeadLetter ? 8 : 0,
        maxAttempts: 8,
        availableAt: new Date(Date.now() + 60 * 60 * 1000),
        lastAttemptAt: isDeadLetter ? new Date() : null,
        lastErrorCode: isDeadLetter ? "HTTP_ERROR" : null,
        lastErrorMessage: isDeadLetter ? "Receiver returned HTTP 500" : null,
      })
      .returning({ id: deliveries.id });

    if (!delivery) {
      throw new Error("Replay delivery creation failed");
    }

    if (isDeadLetter) {
      const finishedAt = new Date();

      await database.db.insert(deliveryAttempts).values([
        {
          deliveryId: delivery.id,
          attemptNumber: 7,
          status: "failed",
          startedAt: new Date(finishedAt.getTime() - 2_000),
          finishedAt: new Date(finishedAt.getTime() - 1_900),
          durationMs: 100,
          httpStatus: 500,
          errorCode: "HTTP_ERROR",
        },
        {
          deliveryId: delivery.id,
          attemptNumber: 8,
          status: "failed",
          startedAt: new Date(finishedAt.getTime() - 1_000),
          finishedAt,
          durationMs: 200,
          httpStatus: 500,
          errorCode: "HTTP_ERROR",
        },
      ]);
    }

    return {
      deliveryId: delivery.id,
      endpointId: endpoint.id,
    };
  }

  it("serves the OpenAPI contract without authentication", async () => {
    const { app } = createTestContext();
    const response = await app.inject({ method: "GET", url: "/openapi.json" });
    expect(response.statusCode).toBe(200);
    const document = response.json();
    expect(document.openapi).toBe("3.1.0");
    expect(document.paths["/health"].get.security).toEqual([]);
    expect(document.paths["/v1/tenants"].post.security).toEqual([]);
    expect(document.security).toEqual([{ bearerAuth: [] }]);
    expect(document.paths["/v1/events"].post.parameters).toContainEqual(
      expect.objectContaining({ name: "Idempotency-Key", required: true }),
    );
    expect(document.components.schemas.UpdateEndpoint.anyOf).toEqual([
      { required: ["name"] },
      { required: ["url"] },
    ]);
    const schemas = document.components.schemas;
    const references: string[] = [];
    const collectReferences = (value: unknown): void => {
      if (Array.isArray(value)) {
        value.forEach(collectReferences);
        return;
      }
      if (value === null || typeof value !== "object") return;
      const record = value as Record<string, unknown>;
      if (typeof record.$ref === "string") references.push(record.$ref);
      Object.values(record).forEach(collectReferences);
    };
    collectReferences(document);
    for (const reference of references) {
      expect(reference.startsWith("#/")).toBe(true);
      const resolved = reference
        .slice(2)
        .split("/")
        .map((segment) => segment.replace(/~1/g, "/").replace(/~0/g, "~"))
        .reduce<unknown>(
          (current, segment) =>
            current !== null && typeof current === "object"
              ? (current as Record<string, unknown>)[segment]
              : undefined,
          document,
        );
      expect(
        resolved,
        `Unresolved OpenAPI reference: ${reference}`,
      ).toBeDefined();
    }
    expect(schemas.CreateTenant.properties.name).toMatchObject({
      type: "string",
      minLength: 2,
      maxLength: 120,
    });
    expect(schemas.CreateApiKey.properties.name).toMatchObject({
      type: "string",
      minLength: 1,
      maxLength: 80,
    });
    expect(schemas.IngestEvent.properties.type).toMatchObject({
      type: "string",
      minLength: 1,
      maxLength: 200,
    });
    expect(schemas.CreateEndpoint.properties.name).toMatchObject({
      type: "string",
      minLength: 1,
      maxLength: 120,
    });
    expect(schemas.CreateEndpoint.properties.url).toMatchObject({
      type: "string",
      minLength: 1,
      maxLength: 2048,
    });
    expect(schemas.CreateEndpoint.properties.maxAttempts).toMatchObject({
      type: "integer",
      minimum: 1,
      maximum: 20,
      default: 8,
    });
    expect(schemas.CreateEndpoint.required).toEqual(["name", "url"]);
    expect(schemas.UpdateEndpoint.anyOf).toEqual([
      { required: ["name"] },
      { required: ["url"] },
    ]);
    for (const schema of [
      schemas.CreateTenant,
      schemas.CreateApiKey,
      schemas.IngestEvent,
      schemas.CreateEndpoint,
      schemas.UpdateEndpoint,
    ]) {
      expect(schema.additionalProperties).toBe(false);
    }

    expect(schemas.IngestEvent.required).toEqual(["type", "payload"]);
    expect(schemas.IngestEvent.properties.payload.type).toBe("object");
    for (const schema of [
      schemas.ListEventsQuery,
      schemas.ListDeliveriesQuery,
      schemas.DashboardMetricsQuery,
    ])
      expect(schema.additionalProperties).toBe(false);
    expect(schemas.ListEventsQuery.required ?? []).not.toContain("limit");
    expect(schemas.ListDeliveriesQuery.required ?? []).not.toContain("limit");
    expect(schemas.DashboardMetricsQuery.required ?? []).not.toContain(
      "period",
    );
    expect(schemas.ApiKeyMetadata.properties).not.toHaveProperty("apiKey");
    expect(schemas.ApiKeyMetadata.properties).not.toHaveProperty("keyHash");
    expect(schemas.ApiKeyCreated.properties).toHaveProperty("apiKey");
    expect(schemas.Endpoint.properties).not.toHaveProperty("secret");
    expect(schemas.EndpointCreated.properties).toHaveProperty("secret");
    expect(schemas.TenantCreated.properties).toHaveProperty("apiKey");
    expect(schemas.TenantCreated.properties).not.toHaveProperty("updatedAt");

    const responses = document.paths;
    expect(
      responses["/v1/deliveries"].get.responses["200"].content[
        "application/json"
      ].schema.properties.data.properties.items.items.$ref,
    ).toBe("#/components/schemas/DeliveryItem");
    expect(
      responses["/v1/deliveries/{deliveryId}"].get.responses["200"].content[
        "application/json"
      ].schema.properties.data.$ref,
    ).toBe("#/components/schemas/DeliveryDetail");
    expect(
      responses["/v1/deliveries/{deliveryId}/replay"].post.responses["202"]
        .content["application/json"].schema.properties.data.$ref,
    ).toBe("#/components/schemas/DeliveryReplay");
    expect(
      responses["/v1/dashboard/metrics"].get.responses["200"].content[
        "application/json"
      ].schema.properties.data.$ref,
    ).toBe("#/components/schemas/DashboardMetrics");
    expect(schemas.DeliveryAttempt.properties.finishedAt.type).toEqual([
      "string",
      "null",
    ]);
    expect(
      schemas.DashboardMetrics.properties.analytics.properties.latency
        .properties.p95Ms.type,
    ).toEqual(["number", "null"]);
    expect(schemas.DeliveryAttempt.properties.status.enum).toEqual([
      "started",
      "succeeded",
      "failed",
    ]);

    const example = (path: string, method: string, code: string) =>
      document.paths[path][method].responses[code].content["application/json"]
        .example;

    expect(example("/health", "get", "200").status).toBe("ok");
    expect(example("/health", "get", "503").status).toBe("unavailable");

    const tenantExample = example("/v1/tenants", "post", "201");
    expect(tenantExample.data.apiKey).toContain("EXAMPLE_ONLY_NOT_VALID");

    const apiKeyExample = example("/v1/tenants/me/api-keys", "post", "201");
    expect(apiKeyExample.data.apiKey).toContain("EXAMPLE_ONLY_NOT_VALID");

    expect(example("/v1/events", "post", "202").data.deliveriesCreated).toBe(1);

    const endpointExample = example("/v1/endpoints", "post", "201");
    expect(endpointExample.data.secret).toContain("EXAMPLE_ONLY_NOT_VALID");
    const paths = document.paths as Record<
      string,
      Record<
        string,
        {
          responses: Record<
            string,
            {
              headers?: Record<string, { schema: { pattern?: string } }>;
              content?: Record<
                string,
                { example?: { error?: { code?: string } } }
              >;
            }
          >;
        }
      >
    >;
    const eventCursor = document.paths["/v1/events"].get.parameters.find(
      (parameter: { name: string }) => parameter.name === "cursor",
    );
    expect(eventCursor.schema).toMatchObject({
      type: "string",
      minLength: 1,
      maxLength: 512,
    });
    const deliveryCursor = document.paths["/v1/deliveries"].get.parameters.find(
      (parameter: { name: string }) => parameter.name === "cursor",
    );
    expect(deliveryCursor.schema).toMatchObject({
      type: "string",
      minLength: 1,
      maxLength: 512,
    });
    const eventLimit = document.paths["/v1/events"].get.parameters.find(
      (parameter: { name: string }) => parameter.name === "limit",
    );
    expect(eventLimit.schema).toMatchObject({
      type: "integer",
      minimum: 1,
      maximum: 100,
      default: 25,
    });
    const deliveryParams = document.paths["/v1/deliveries"].get.parameters;
    expect(
      deliveryParams.find(
        (parameter: { name: string }) => parameter.name === "limit",
      ).schema,
    ).toMatchObject({ type: "integer", minimum: 1, maximum: 100, default: 25 });
    expect(
      deliveryParams.find(
        (parameter: { name: string }) => parameter.name === "status",
      ).schema.enum,
    ).toEqual(["pending", "processing", "succeeded", "dead_letter"]);
    for (const name of ["endpointId", "eventId"])
      expect(
        deliveryParams.find(
          (parameter: { name: string }) => parameter.name === name,
        ).schema,
      ).toMatchObject({ type: "string", format: "uuid" });
    const period = document.paths["/v1/dashboard/metrics"].get.parameters.find(
      (parameter: { name: string }) => parameter.name === "period",
    );
    expect(period.schema).toMatchObject({
      type: "string",
      enum: ["24h", "7d", "30d"],
      default: "24h",
    });

    const publicOps = ["GET /health", "POST /v1/tenants"];
    for (const [path, item] of Object.entries(paths)) {
      for (const [method, op] of Object.entries(item)) {
        if (!["get", "post", "patch", "delete"].includes(method)) continue;
        const key = method.toUpperCase() + " " + path;
        expect(op.responses.default).toBeDefined();
        expect(
          op.responses.default!.content!["application/json"]!.example!.error!
            .code,
        ).toBe("INTERNAL_SERVER_ERROR");
        const response429 = op.responses["429"];
        if (publicOps.includes(key)) expect(response429).toBeUndefined();
        else {
          expect(response429).toBeDefined();
          expect(response429!.headers!["Retry-After"]!.schema.pattern).toBe(
            "^(?:[1-9]|[1-5][0-9]|60)$",
          );
          expect(
            response429!.content!["application/json"]!.example!.error!.code,
          ).toBe("RATE_LIMIT_EXCEEDED");
        }
      }
    }
  });

  it("returns healthy status when PostgreSQL is connected", async () => {
    const { app } = createTestContext();

    const response = await app.inject({
      method: "GET",
      url: "/health",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: "ok",
      service: "relayops-api",
      dependencies: {
        database: "connected",
      },
    });
  });

  it("creates a tenant and returns its API key only once", async () => {
    const { app, database, tenantIds } = createTestContext();

    const response = await app.inject({
      method: "POST",
      url: "/v1/tenants",
      payload: {
        name: "Integration Test Tenant",
      },
    });

    expect(response.statusCode).toBe(201);

    const body = response.json<{
      data: {
        id: string;
        apiKey: string;
      };
    }>();

    tenantIds.push(body.data.id);

    expect(body.data.apiKey).toMatch(/^ro_live_[A-Za-z0-9_-]{43}$/);

    const storedKeys = await database.db.query.tenantApiKeys.findMany({
      where: (keys, { eq }) => eq(keys.tenantId, body.data.id),
    });

    expect(storedKeys).toHaveLength(1);
    expect(storedKeys[0]?.keyHash).not.toBe(body.data.apiKey);
    expect(storedKeys[0]?.keyPrefix).toBe(body.data.apiKey.slice(0, 16));
  });

  it("ingests events idempotently and creates deliveries", async () => {
    const { app, database, tenantIds } = createTestContext();

    const tenantResponse = await app.inject({
      method: "POST",
      url: "/v1/tenants",
      payload: {
        name: "Event Integration Tenant",
      },
    });

    expect(tenantResponse.statusCode).toBe(201);

    const tenant = tenantResponse.json<{
      data: {
        id: string;
        apiKey: string;
      };
    }>().data;

    tenantIds.push(tenant.id);

    await database.db.insert(endpoints).values({
      tenantId: tenant.id,
      name: "Test receiver",
      url: "https://example.com/webhooks",
      secretCiphertext: "test-encrypted-secret",
      secretKeyVersion: 1,
    });

    const headers = {
      authorization: `Bearer ${tenant.apiKey}`,
      "idempotency-key": "order-created-001",
    };

    const firstResponse = await app.inject({
      method: "POST",
      url: "/v1/events",
      headers,
      payload: {
        type: "order.created",
        payload: {
          orderId: "order_001",
          amount: 100,
        },
      },
    });

    expect(firstResponse.statusCode).toBe(202);

    const firstBody = firstResponse.json<{
      data: {
        eventId: string;
        duplicate: boolean;
        deliveriesCreated: number;
      };
    }>();

    expect(firstBody.data.duplicate).toBe(false);
    expect(firstBody.data.deliveriesCreated).toBe(1);

    const duplicateResponse = await app.inject({
      method: "POST",
      url: "/v1/events",
      headers,
      payload: {
        type: "order.created",
        payload: {
          amount: 100,
          orderId: "order_001",
        },
      },
    });

    expect(duplicateResponse.statusCode).toBe(200);
    expect(duplicateResponse.json().data.duplicate).toBe(true);

    const conflictResponse = await app.inject({
      method: "POST",
      url: "/v1/events",
      headers,
      payload: {
        type: "order.created",
        payload: {
          orderId: "order_001",
          amount: 200,
        },
      },
    });

    expect(conflictResponse.statusCode).toBe(409);

    const storedDeliveries = await database.db
      .select()
      .from(deliveries)
      .where(eq(deliveries.eventId, firstBody.data.eventId));

    expect(storedDeliveries).toHaveLength(1);
  });

  it("handles concurrent requests with the same idempotency key and payload", async () => {
    const { app, database, tenantIds } = createTestContext();

    const tenantResponse = await app.inject({
      method: "POST",
      url: "/v1/tenants",
      payload: { name: "Concurrent Duplicate Tenant" },
    });

    expect(tenantResponse.statusCode).toBe(201);

    const tenant = tenantResponse.json<{
      data: { id: string; apiKey: string };
    }>().data;

    tenantIds.push(tenant.id);

    await database.db.insert(endpoints).values({
      tenantId: tenant.id,
      name: "Concurrent receiver",
      url: "https://example.com/webhooks",
      secretCiphertext: "test-encrypted-secret",
      secretKeyVersion: 1,
    });

    const headers = {
      authorization: `Bearer ${tenant.apiKey}`,
      "idempotency-key": "concurrent-same-payload",
    };

    const payload = {
      type: "order.created",
      payload: { orderId: "order_concurrent", amount: 100 },
    };

    const responses = await Promise.all([
      app.inject({ method: "POST", url: "/v1/events", headers, payload }),
      app.inject({ method: "POST", url: "/v1/events", headers, payload }),
    ]);

    expect(responses.map((response) => response.statusCode).sort()).toEqual([
      200, 202,
    ]);

    const bodies = responses.map(
      (response) =>
        response.json<{
          data: { eventId: string; duplicate: boolean };
        }>().data,
    );

    expect(new Set(bodies.map((body) => body.eventId)).size).toBe(1);
    expect(bodies.map((body) => body.duplicate).sort()).toEqual([false, true]);

    const storedEvents = await database.db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.tenantId, tenant.id));

    const storedDeliveries = await database.db
      .select({ id: deliveries.id })
      .from(deliveries)
      .where(eq(deliveries.tenantId, tenant.id));

    expect(storedEvents).toHaveLength(1);
    expect(storedDeliveries).toHaveLength(1);
  });

  it("rejects concurrent requests with the same idempotency key and different payloads", async () => {
    const { app, database, tenantIds } = createTestContext();

    const tenantResponse = await app.inject({
      method: "POST",
      url: "/v1/tenants",
      payload: { name: "Concurrent Conflict Tenant" },
    });

    expect(tenantResponse.statusCode).toBe(201);

    const tenant = tenantResponse.json<{
      data: { id: string; apiKey: string };
    }>().data;

    tenantIds.push(tenant.id);

    await database.db.insert(endpoints).values({
      tenantId: tenant.id,
      name: "Concurrent receiver",
      url: "https://example.com/webhooks",
      secretCiphertext: "test-encrypted-secret",
      secretKeyVersion: 1,
    });

    const headers = {
      authorization: `Bearer ${tenant.apiKey}`,
      "idempotency-key": "concurrent-different-payloads",
    };

    const responses = await Promise.all([
      app.inject({
        method: "POST",
        url: "/v1/events",
        headers,
        payload: {
          type: "order.created",
          payload: { orderId: "order_concurrent", amount: 100 },
        },
      }),
      app.inject({
        method: "POST",
        url: "/v1/events",
        headers,
        payload: {
          type: "order.created",
          payload: { orderId: "order_concurrent", amount: 200 },
        },
      }),
    ]);

    expect(responses.map((response) => response.statusCode).sort()).toEqual([
      202, 409,
    ]);

    const storedEvents = await database.db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.tenantId, tenant.id));

    const storedDeliveries = await database.db
      .select({ id: deliveries.id })
      .from(deliveries)
      .where(eq(deliveries.tenantId, tenant.id));

    expect(storedEvents).toHaveLength(1);
    expect(storedDeliveries).toHaveLength(1);
  });

  it("lists events with tenant isolation and cursor pagination", async () => {
    const { app, tenantIds } = createTestContext();

    const createTenant = async (name: string) => {
      const response = await app.inject({
        method: "POST",
        url: "/v1/tenants",
        payload: { name },
      });

      expect(response.statusCode).toBe(201);

      const tenant = response.json<{
        data: { id: string; apiKey: string };
      }>().data;

      tenantIds.push(tenant.id);

      return tenant;
    };

    const tenantA = await createTenant("Events Tenant A");
    const tenantB = await createTenant("Events Tenant B");

    const ingest = async (
      apiKey: string,
      idempotencyKey: string,
      type: string,
    ) => {
      const response = await app.inject({
        method: "POST",
        url: "/v1/events",
        headers: {
          authorization: `Bearer ${apiKey}`,
          "idempotency-key": idempotencyKey,
        },
        payload: {
          type,
          payload: { source: idempotencyKey },
        },
      });

      expect(response.statusCode).toBe(202);
    };

    await ingest(tenantA.apiKey, "tenant-a-001", "order.created");
    await ingest(tenantA.apiKey, "tenant-a-002", "invoice.paid");
    await ingest(tenantA.apiKey, "tenant-a-003", "customer.created");
    await ingest(tenantB.apiKey, "tenant-b-001", "private.event");

    const firstPageResponse = await app.inject({
      method: "GET",
      url: "/v1/events?limit=2",
      headers: {
        authorization: `Bearer ${tenantA.apiKey}`,
      },
    });

    expect(firstPageResponse.statusCode).toBe(200);

    const firstPage = firstPageResponse.json<{
      data: {
        items: Array<{ id: string; type: string }>;
        pagination: {
          limit: number;
          hasMore: boolean;
          nextCursor: string | null;
        };
      };
    }>().data;

    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.pagination).toMatchObject({
      limit: 2,
      hasMore: true,
    });
    expect(firstPage.pagination.nextCursor).toBeTruthy();

    const secondPageResponse = await app.inject({
      method: "GET",
      url: `/v1/events?limit=2&cursor=${encodeURIComponent(
        firstPage.pagination.nextCursor!,
      )}`,
      headers: {
        authorization: `Bearer ${tenantA.apiKey}`,
      },
    });

    expect(secondPageResponse.statusCode).toBe(200);

    const secondPage = secondPageResponse.json<{
      data: {
        items: Array<{ id: string; type: string }>;
        pagination: {
          hasMore: boolean;
          nextCursor: string | null;
        };
      };
    }>().data;

    expect(secondPage.items).toHaveLength(1);
    expect(secondPage.pagination.hasMore).toBe(false);
    expect(secondPage.pagination.nextCursor).toBeNull();

    const allIds = [
      ...firstPage.items.map((event) => event.id),
      ...secondPage.items.map((event) => event.id),
    ];

    expect(new Set(allIds).size).toBe(3);

    const allTypes = [
      ...firstPage.items.map((event) => event.type),
      ...secondPage.items.map((event) => event.type),
    ];

    expect(allTypes).not.toContain("private.event");
  });

  it("returns an empty event list for a tenant without events", async () => {
    const { app, tenantIds } = createTestContext();

    const tenantResponse = await app.inject({
      method: "POST",
      url: "/v1/tenants",
      payload: {
        name: "Empty Events Tenant",
      },
    });

    expect(tenantResponse.statusCode).toBe(201);

    const tenant = tenantResponse.json<{
      data: { id: string; apiKey: string };
    }>().data;

    tenantIds.push(tenant.id);

    const response = await app.inject({
      method: "GET",
      url: "/v1/events",
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      data: {
        items: [],
        pagination: {
          limit: 25,
          hasMore: false,
          nextCursor: null,
        },
      },
    });
  });

  it("rejects invalid event list parameters and cursors", async () => {
    const { app, tenantIds } = createTestContext();

    const tenantResponse = await app.inject({
      method: "POST",
      url: "/v1/tenants",
      payload: {
        name: "Invalid Cursor Tenant",
      },
    });

    expect(tenantResponse.statusCode).toBe(201);

    const tenant = tenantResponse.json<{
      data: { id: string; apiKey: string };
    }>().data;

    tenantIds.push(tenant.id);

    const headers = {
      authorization: `Bearer ${tenant.apiKey}`,
    };

    const invalidLimit = await app.inject({
      method: "GET",
      url: "/v1/events?limit=101",
      headers,
    });

    expect(invalidLimit.statusCode).toBe(400);

    const invalidCursor = await app.inject({
      method: "GET",
      url: "/v1/events?cursor=not-a-valid-cursor",
      headers,
    });

    expect(invalidCursor.statusCode).toBe(400);
    expect(invalidCursor.json()).toMatchObject({
      error: {
        code: "INVALID_CURSOR",
      },
    });
  });

  it("rejects event ingestion without a valid API key", async () => {
    const { app } = createTestContext();

    const response = await app.inject({
      method: "POST",
      url: "/v1/events",
      headers: {
        "idempotency-key": "unauthorized-event",
      },
      payload: {
        type: "order.created",
        payload: {},
      },
    });

    expect(response.statusCode).toBe(401);
  });

  it("lists deliveries with tenant isolation, filters and cursor pagination", async () => {
    const { app, database, tenantIds } = createTestContext();

    const createTenant = async (name: string) => {
      const response = await app.inject({
        method: "POST",
        url: "/v1/tenants",
        payload: { name },
      });

      expect(response.statusCode).toBe(201);

      const tenant = response.json<{
        data: { id: string; apiKey: string };
      }>().data;

      tenantIds.push(tenant.id);

      return tenant;
    };

    const tenantA = await createTenant("Deliveries Tenant A");
    const tenantB = await createTenant("Deliveries Tenant B");

    const createDelivery = async (
      tenantId: string,
      options: {
        status: "pending" | "succeeded" | "dead_letter";
        suffix: string;
      },
    ) => {
      const [endpoint] = await database.db
        .insert(endpoints)
        .values({
          tenantId,
          name: `Endpoint ${options.suffix}`,
          url: `https://example.com/${options.suffix}`,
          secretCiphertext: "test-encrypted-secret",
          secretKeyVersion: 1,
        })
        .returning({ id: endpoints.id });

      const [event] = await database.db
        .insert(events)
        .values({
          tenantId,
          idempotencyKey: `delivery-${options.suffix}`,
          eventType: `test.${options.suffix}`,
          payload: { suffix: options.suffix },
          requestHash: `hash-${options.suffix}`,
        })
        .returning({ id: events.id });

      if (!endpoint || !event) {
        throw new Error("Test fixture creation failed");
      }

      const attemptCount =
        options.status === "pending"
          ? 0
          : options.status === "succeeded"
            ? 1
            : 8;

      const [delivery] = await database.db
        .insert(deliveries)
        .values({
          tenantId,
          endpointId: endpoint.id,
          eventId: event.id,
          status: options.status,
          attemptCount,
          maxAttempts: 8,
          availableAt: new Date(Date.now() + 60 * 60 * 1000),
          lastHttpStatus: options.status === "succeeded" ? 200 : null,
          deliveredAt: options.status === "succeeded" ? new Date() : null,
        })
        .returning({ id: deliveries.id });

      if (!delivery) {
        throw new Error("Test delivery creation failed");
      }

      return {
        deliveryId: delivery.id,
        endpointId: endpoint.id,
        eventId: event.id,
      };
    };

    const first = await createDelivery(tenantA.id, {
      status: "succeeded",
      suffix: "a-001",
    });

    await createDelivery(tenantA.id, {
      status: "pending",
      suffix: "a-002",
    });

    await createDelivery(tenantA.id, {
      status: "dead_letter",
      suffix: "a-003",
    });

    await createDelivery(tenantB.id, {
      status: "succeeded",
      suffix: "b-001",
    });

    const headers = {
      authorization: `Bearer ${tenantA.apiKey}`,
    };

    const firstPageResponse = await app.inject({
      method: "GET",
      url: "/v1/deliveries?limit=2",
      headers,
    });

    expect(firstPageResponse.statusCode).toBe(200);

    const firstPage = firstPageResponse.json<{
      data: {
        items: Array<{
          id: string;
          status: string;
          eventId: string;
          endpointId: string;
        }>;
        pagination: {
          limit: number;
          hasMore: boolean;
          nextCursor: string | null;
        };
      };
    }>().data;

    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.pagination).toMatchObject({
      limit: 2,
      hasMore: true,
    });
    expect(firstPage.pagination.nextCursor).toBeTruthy();

    const secondPageResponse = await app.inject({
      method: "GET",
      url: `/v1/deliveries?limit=2&cursor=${encodeURIComponent(
        firstPage.pagination.nextCursor!,
      )}`,
      headers,
    });

    expect(secondPageResponse.statusCode).toBe(200);

    const secondPage = secondPageResponse.json<{
      data: {
        items: Array<{ id: string }>;
        pagination: {
          hasMore: boolean;
          nextCursor: string | null;
        };
      };
    }>().data;

    expect(secondPage.items).toHaveLength(1);
    expect(secondPage.pagination).toMatchObject({
      hasMore: false,
      nextCursor: null,
    });

    const allIds = [
      ...firstPage.items.map((item) => item.id),
      ...secondPage.items.map((item) => item.id),
    ];

    expect(new Set(allIds).size).toBe(3);

    const pendingResponse = await app.inject({
      method: "GET",
      url: "/v1/deliveries?status=pending",
      headers,
    });

    expect(pendingResponse.statusCode).toBe(200);

    const pendingItems = pendingResponse.json<{
      data: { items: Array<{ status: string }> };
    }>().data.items;

    expect(pendingItems).toHaveLength(1);
    expect(pendingItems[0]?.status).toBe("pending");

    const endpointResponse = await app.inject({
      method: "GET",
      url: `/v1/deliveries?endpointId=${first.endpointId}`,
      headers,
    });

    expect(endpointResponse.statusCode).toBe(200);
    expect(
      endpointResponse
        .json<{
          data: { items: Array<{ id: string }> };
        }>()
        .data.items.map((item) => item.id),
    ).toContain(first.deliveryId);

    const eventResponse = await app.inject({
      method: "GET",
      url: `/v1/deliveries?eventId=${first.eventId}`,
      headers,
    });

    expect(eventResponse.statusCode).toBe(200);
    expect(
      eventResponse
        .json<{
          data: { items: Array<{ id: string }> };
        }>()
        .data.items.map((item) => item.id),
    ).toEqual([first.deliveryId]);

    const serializedResponse = JSON.stringify(firstPageResponse.json());

    expect(serializedResponse).not.toContain("secretCiphertext");
    expect(serializedResponse).not.toContain("test-encrypted-secret");
    expect(serializedResponse).not.toContain("secretKeyVersion");
  });

  it("returns delivery details and ordered attempt history without endpoint secrets", async () => {
    const { app, database, tenantIds } = createTestContext();

    const tenantResponse = await app.inject({
      method: "POST",
      url: "/v1/tenants",
      payload: {
        name: "Delivery Detail Tenant",
      },
    });

    expect(tenantResponse.statusCode).toBe(201);

    const tenant = tenantResponse.json<{
      data: { id: string; apiKey: string };
    }>().data;

    tenantIds.push(tenant.id);

    const [endpoint] = await database.db
      .insert(endpoints)
      .values({
        tenantId: tenant.id,
        name: "Detail receiver",
        url: "https://example.com/detail",
        secretCiphertext: "sensitive-ciphertext-value",
        secretKeyVersion: 1,
      })
      .returning({ id: endpoints.id });

    const [event] = await database.db
      .insert(events)
      .values({
        tenantId: tenant.id,
        idempotencyKey: "delivery-detail-event",
        eventType: "order.created",
        payload: { orderId: "order_001" },
        requestHash: "delivery-detail-hash",
      })
      .returning({ id: events.id });

    if (!endpoint || !event) {
      throw new Error("Test fixture creation failed");
    }

    const [delivery] = await database.db
      .insert(deliveries)
      .values({
        tenantId: tenant.id,
        endpointId: endpoint.id,
        eventId: event.id,
        status: "succeeded",
        attemptCount: 2,
        maxAttempts: 8,
        lastHttpStatus: 200,
        deliveredAt: new Date(),
      })
      .returning({ id: deliveries.id });

    if (!delivery) {
      throw new Error("Test delivery creation failed");
    }

    const firstStartedAt = new Date(Date.now() - 2_000);
    const firstFinishedAt = new Date(Date.now() - 1_900);
    const secondStartedAt = new Date(Date.now() - 1_000);
    const secondFinishedAt = new Date(Date.now() - 800);

    await database.db.insert(deliveryAttempts).values([
      {
        deliveryId: delivery.id,
        attemptNumber: 1,
        status: "failed",
        startedAt: firstStartedAt,
        finishedAt: firstFinishedAt,
        durationMs: 100,
        httpStatus: 500,
        errorCode: "HTTP_ERROR",
        errorMessage: "Receiver returned HTTP 500",
      },
      {
        deliveryId: delivery.id,
        attemptNumber: 2,
        status: "succeeded",
        startedAt: secondStartedAt,
        finishedAt: secondFinishedAt,
        durationMs: 200,
        httpStatus: 200,
      },
    ]);

    const response = await app.inject({
      method: "GET",
      url: `/v1/deliveries/${delivery.id}`,
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      data: {
        id: string;
        status: string;
        event: {
          id: string;
          type: string;
          payload: { orderId: string };
        };
        endpoint: {
          id: string;
          name: string;
          url: string;
        };
        attempts: Array<{
          attemptNumber: number;
          status: string;
          httpStatus: number | null;
        }>;
      };
    }>().data;

    expect(body).toMatchObject({
      id: delivery.id,
      status: "succeeded",
      event: {
        id: event.id,
        type: "order.created",
        payload: {
          orderId: "order_001",
        },
      },
      endpoint: {
        id: endpoint.id,
        name: "Detail receiver",
        url: "https://example.com/detail",
      },
    });

    expect(body.attempts).toHaveLength(2);
    expect(body.attempts.map((attempt) => attempt.attemptNumber)).toEqual([
      2, 1,
    ]);
    expect(body.attempts[0]).toMatchObject({
      status: "succeeded",
      httpStatus: 200,
    });
    expect(body.attempts[1]).toMatchObject({
      status: "failed",
      httpStatus: 500,
    });

    const serializedResponse = JSON.stringify(response.json());

    expect(serializedResponse).not.toContain("secretCiphertext");
    expect(serializedResponse).not.toContain("sensitive-ciphertext-value");
    expect(serializedResponse).not.toContain("secretKeyVersion");
  });

  it("rejects invalid delivery parameters and hides deliveries from other tenants", async () => {
    const { app, database, tenantIds } = createTestContext();

    const createTenant = async (name: string) => {
      const response = await app.inject({
        method: "POST",
        url: "/v1/tenants",
        payload: { name },
      });

      expect(response.statusCode).toBe(201);

      const tenant = response.json<{
        data: { id: string; apiKey: string };
      }>().data;

      tenantIds.push(tenant.id);

      return tenant;
    };

    const tenantA = await createTenant("Delivery Owner Tenant");
    const tenantB = await createTenant("Delivery Foreign Tenant");

    const [endpoint] = await database.db
      .insert(endpoints)
      .values({
        tenantId: tenantA.id,
        name: "Private endpoint",
        url: "https://example.com/private",
        secretCiphertext: "private-secret",
        secretKeyVersion: 1,
      })
      .returning({ id: endpoints.id });

    const [event] = await database.db
      .insert(events)
      .values({
        tenantId: tenantA.id,
        idempotencyKey: "private-delivery-event",
        eventType: "private.event",
        payload: {},
        requestHash: "private-hash",
      })
      .returning({ id: events.id });

    if (!endpoint || !event) {
      throw new Error("Test fixture creation failed");
    }

    const [delivery] = await database.db
      .insert(deliveries)
      .values({
        tenantId: tenantA.id,
        endpointId: endpoint.id,
        eventId: event.id,
        status: "pending",
        attemptCount: 0,
        maxAttempts: 8,
        availableAt: new Date(Date.now() + 60 * 60 * 1000),
      })
      .returning({ id: deliveries.id });

    if (!delivery) {
      throw new Error("Test delivery creation failed");
    }

    const headers = {
      authorization: `Bearer ${tenantB.apiKey}`,
    };

    const foreignDetail = await app.inject({
      method: "GET",
      url: `/v1/deliveries/${delivery.id}`,
      headers,
    });

    expect(foreignDetail.statusCode).toBe(404);
    expect(foreignDetail.json()).toMatchObject({
      error: {
        code: "DELIVERY_NOT_FOUND",
      },
    });

    const invalidId = await app.inject({
      method: "GET",
      url: "/v1/deliveries/not-a-uuid",
      headers,
    });

    expect(invalidId.statusCode).toBe(400);
    expect(invalidId.json()).toMatchObject({
      error: {
        code: "INVALID_DELIVERY_ID",
      },
    });

    const invalidLimit = await app.inject({
      method: "GET",
      url: "/v1/deliveries?limit=101",
      headers,
    });

    expect(invalidLimit.statusCode).toBe(400);

    const invalidStatus = await app.inject({
      method: "GET",
      url: "/v1/deliveries?status=unknown",
      headers,
    });

    expect(invalidStatus.statusCode).toBe(400);

    const invalidCursor = await app.inject({
      method: "GET",
      url: "/v1/deliveries?cursor=invalid",
      headers,
    });

    expect(invalidCursor.statusCode).toBe(400);
    expect(invalidCursor.json()).toMatchObject({
      error: {
        code: "INVALID_CURSOR",
      },
    });

    const invalidEndpointId = await app.inject({
      method: "GET",
      url: "/v1/deliveries?endpointId=invalid",
      headers,
    });

    expect(invalidEndpointId.statusCode).toBe(400);
  });

  it("rejects empty JSON replay bodies without mutating the delivery", async () => {
    const { app, database, tenantIds } = createTestContext();

    const tenantResponse = await app.inject({
      method: "POST",
      url: "/v1/tenants",
      payload: { name: "Empty Replay Body Tenant" },
    });

    expect(tenantResponse.statusCode).toBe(201);

    const tenant = tenantResponse.json<{
      data: { id: string; apiKey: string };
    }>().data;

    tenantIds.push(tenant.id);

    const fixture = await createReplayFixture(database, tenant.id, {
      suffix: "empty-body",
      status: "dead_letter",
    });

    const response = await app.inject({
      method: "POST",
      url: `/v1/deliveries/${fixture.deliveryId}/replay`,
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
        "content-type": "application/json",
      },
      payload: "",
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: {
        code: "INVALID_REQUEST_BODY",
        message: "Request body must not be empty",
      },
    });

    const [delivery] = await database.db
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, fixture.deliveryId));

    expect(delivery).toMatchObject({
      status: "dead_letter",
      attemptCount: 8,
      maxAttempts: 8,
    });
  });

  it("replays dead-letter deliveries while preserving attempt history", async () => {
    const { app, database, tenantIds } = createTestContext();

    const tenantResponse = await app.inject({
      method: "POST",
      url: "/v1/tenants",
      payload: { name: "Replay Integration Tenant" },
    });

    expect(tenantResponse.statusCode).toBe(201);

    const tenant = tenantResponse.json<{
      data: { id: string; apiKey: string };
    }>().data;

    tenantIds.push(tenant.id);

    const headers = {
      authorization: `Bearer ${tenant.apiKey}`,
    };

    const fixture = await createReplayFixture(database, tenant.id, {
      suffix: "success",
      status: "dead_letter",
    });

    const response = await app.inject({
      method: "POST",
      url: `/v1/deliveries/${fixture.deliveryId}/replay`,
      headers,
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toMatchObject({
      data: {
        id: fixture.deliveryId,
        status: "pending",
        attemptCount: 8,
        maxAttempts: 16,
      },
    });

    const [delivery] = await database.db
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, fixture.deliveryId));

    expect(delivery).toMatchObject({
      status: "pending",
      attemptCount: 8,
      maxAttempts: 16,
      leaseToken: null,
      leaseExpiresAt: null,
      deliveredAt: null,
      lastErrorCode: "HTTP_ERROR",
      lastErrorMessage: "Receiver returned HTTP 500",
    });

    expect(delivery?.availableAt.getTime()).toBeLessThanOrEqual(
      Date.now() + 1_000,
    );

    const attempts = await database.db
      .select()
      .from(deliveryAttempts)
      .where(eq(deliveryAttempts.deliveryId, fixture.deliveryId));

    expect(attempts).toHaveLength(2);
    expect(attempts.map((attempt) => attempt.attemptNumber).sort()).toEqual([
      7, 8,
    ]);

    const pending = await createReplayFixture(database, tenant.id, {
      suffix: "pending",
      status: "pending",
    });

    const pendingResponse = await app.inject({
      method: "POST",
      url: `/v1/deliveries/${pending.deliveryId}/replay`,
      headers,
    });

    expect(pendingResponse.statusCode).toBe(409);
    expect(pendingResponse.json()).toMatchObject({
      error: { code: "DELIVERY_NOT_REPLAYABLE" },
    });

    const disabled = await createReplayFixture(database, tenant.id, {
      suffix: "disabled",
      status: "dead_letter",
      endpointStatus: "disabled",
    });

    const disabledResponse = await app.inject({
      method: "POST",
      url: `/v1/deliveries/${disabled.deliveryId}/replay`,
      headers,
    });

    expect(disabledResponse.statusCode).toBe(409);
    expect(disabledResponse.json()).toMatchObject({
      error: { code: "ENDPOINT_DISABLED" },
    });

    const invalidId = await app.inject({
      method: "POST",
      url: "/v1/deliveries/not-a-uuid/replay",
      headers,
    });

    expect(invalidId.statusCode).toBe(400);
    expect(invalidId.json()).toMatchObject({
      error: { code: "INVALID_DELIVERY_ID" },
    });
  });

  it("serializes concurrent replays and enforces tenant isolation", async () => {
    const { app, database, tenantIds } = createTestContext();

    const createTenant = async (name: string) => {
      const response = await app.inject({
        method: "POST",
        url: "/v1/tenants",
        payload: { name },
      });

      expect(response.statusCode).toBe(201);

      const tenant = response.json<{
        data: { id: string; apiKey: string };
      }>().data;

      tenantIds.push(tenant.id);

      return tenant;
    };

    const owner = await createTenant("Replay Owner Tenant");
    const foreign = await createTenant("Replay Foreign Tenant");

    const fixture = await createReplayFixture(database, owner.id, {
      suffix: "concurrent",
      status: "dead_letter",
    });

    const foreignResponse = await app.inject({
      method: "POST",
      url: `/v1/deliveries/${fixture.deliveryId}/replay`,
      headers: {
        authorization: `Bearer ${foreign.apiKey}`,
      },
    });

    expect(foreignResponse.statusCode).toBe(404);
    expect(foreignResponse.json()).toMatchObject({
      error: { code: "DELIVERY_NOT_FOUND" },
    });

    const headers = {
      authorization: `Bearer ${owner.apiKey}`,
    };

    const responses = await Promise.all([
      app.inject({
        method: "POST",
        url: `/v1/deliveries/${fixture.deliveryId}/replay`,
        headers,
      }),
      app.inject({
        method: "POST",
        url: `/v1/deliveries/${fixture.deliveryId}/replay`,
        headers,
      }),
    ]);

    expect(responses.map((response) => response.statusCode).sort()).toEqual([
      202, 409,
    ]);

    const [delivery] = await database.db
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, fixture.deliveryId));

    expect(delivery).toMatchObject({
      status: "pending",
      attemptCount: 8,
      maxAttempts: 16,
    });
  });

  it("requires authentication and validates dashboard metric periods", async () => {
    const { app, tenantIds } = createTestContext();

    const tenantResponse = await app.inject({
      method: "POST",
      url: "/v1/tenants",
      payload: {
        name: "Dashboard Auth Tenant",
      },
    });

    expect(tenantResponse.statusCode).toBe(201);

    const tenant = tenantResponse.json<{
      data: { id: string; apiKey: string };
    }>().data;

    tenantIds.push(tenant.id);

    const unauthorizedResponse = await app.inject({
      method: "GET",
      url: "/v1/dashboard/metrics",
    });

    expect(unauthorizedResponse.statusCode).toBe(401);

    const invalidPeriodResponse = await app.inject({
      method: "GET",
      url: "/v1/dashboard/metrics?period=90d",
      headers: {
        authorization: `Bearer ${tenant.apiKey}`,
      },
    });

    expect(invalidPeriodResponse.statusCode).toBe(400);
    expect(invalidPeriodResponse.json()).toMatchObject({
      error: {
        code: "VALIDATION_ERROR",
      },
    });
  });

  it("returns tenant-scoped dashboard aggregates for the selected period", async () => {
    const { app, database, tenantIds } = createTestContext();

    const createTenant = async (name: string) => {
      const response = await app.inject({
        method: "POST",
        url: "/v1/tenants",
        payload: { name },
      });

      expect(response.statusCode).toBe(201);

      const tenant = response.json<{
        data: { id: string; apiKey: string };
      }>().data;

      tenantIds.push(tenant.id);

      return tenant;
    };

    const owner = await createTenant("Dashboard Owner Tenant");
    const foreign = await createTenant("Dashboard Foreign Tenant");

    const now = new Date();

    const [activeEndpoint] = await database.db
      .insert(endpoints)
      .values({
        tenantId: owner.id,
        name: "Dashboard Active Endpoint",
        url: "https://example.com/dashboard-active",
        secretCiphertext: "test-encrypted-secret",
        secretKeyVersion: 1,
        status: "active",
      })
      .returning({ id: endpoints.id });

    const [disabledEndpoint] = await database.db
      .insert(endpoints)
      .values({
        tenantId: owner.id,
        name: "Dashboard Disabled Endpoint",
        url: "https://example.com/dashboard-disabled",
        secretCiphertext: "test-encrypted-secret",
        secretKeyVersion: 1,
        status: "disabled",
      })
      .returning({ id: endpoints.id });

    const [foreignEndpoint] = await database.db
      .insert(endpoints)
      .values({
        tenantId: foreign.id,
        name: "Foreign Dashboard Endpoint",
        url: "https://example.com/dashboard-foreign",
        secretCiphertext: "test-encrypted-secret",
        secretKeyVersion: 1,
        status: "active",
      })
      .returning({ id: endpoints.id });

    if (!activeEndpoint || !disabledEndpoint || !foreignEndpoint) {
      throw new Error("Dashboard endpoint fixture creation failed");
    }

    const [recentEvent] = await database.db
      .insert(events)
      .values({
        tenantId: owner.id,
        idempotencyKey: "dashboard-recent-event",
        eventType: "dashboard.recent",
        payload: { source: "dashboard-test" },
        requestHash: "dashboard-recent-hash",
        createdAt: now,
      })
      .returning({ id: events.id });

    const [oldEvent] = await database.db
      .insert(events)
      .values({
        tenantId: owner.id,
        idempotencyKey: "dashboard-old-event",
        eventType: "dashboard.old",
        payload: { source: "dashboard-test" },
        requestHash: "dashboard-old-hash",
        createdAt: new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000),
      })
      .returning({ id: events.id });

    const [foreignEvent] = await database.db
      .insert(events)
      .values({
        tenantId: foreign.id,
        idempotencyKey: "dashboard-foreign-event",
        eventType: "dashboard.foreign",
        payload: { source: "dashboard-test" },
        requestHash: "dashboard-foreign-hash",
        createdAt: now,
      })
      .returning({ id: events.id });

    if (!recentEvent || !oldEvent || !foreignEvent) {
      throw new Error("Dashboard event fixture creation failed");
    }

    const deliveryFixtures = [
      {
        tenantId: owner.id,
        endpointId: activeEndpoint.id,
        eventId: recentEvent.id,
        status: "succeeded" as const,
        attemptCount: 1,
      },
      {
        tenantId: owner.id,
        endpointId: disabledEndpoint.id,
        eventId: recentEvent.id,
        status: "dead_letter" as const,
        attemptCount: 8,
      },
      {
        tenantId: owner.id,
        endpointId: activeEndpoint.id,
        eventId: oldEvent.id,
        status: "pending" as const,
        attemptCount: 0,
      },
      {
        tenantId: owner.id,
        endpointId: disabledEndpoint.id,
        eventId: oldEvent.id,
        status: "processing" as const,
        attemptCount: 1,
        leaseToken: "a1b2c3d4-e5f6-4789-a012-3456789abcde",
        leaseExpiresAt: new Date(now.getTime() + 60_000),
      },
      {
        tenantId: foreign.id,
        endpointId: foreignEndpoint.id,
        eventId: foreignEvent.id,
        status: "succeeded" as const,
        attemptCount: 1,
      },
    ];

    const insertedDeliveries = await database.db
      .insert(deliveries)
      .values(
        deliveryFixtures.map((fixture) => ({
          ...fixture,
          maxAttempts: 8,
          availableAt: now,
          createdAt: now,
        })),
      )
      .returning({
        id: deliveries.id,
        eventId: deliveries.eventId,
        endpointId: deliveries.endpointId,
      });

    const getDeliveryId = (eventId: string, endpointId: string): string => {
      const delivery = insertedDeliveries.find(
        (item) => item.eventId === eventId && item.endpointId === endpointId,
      );
      if (!delivery) {
        throw new Error(
          `Dashboard delivery not found for event ${eventId} and endpoint ${endpointId}`,
        );
      }
      return delivery.id;
    };

    await database.db.insert(deliveryAttempts).values([
      {
        deliveryId: getDeliveryId(recentEvent.id, activeEndpoint.id),
        attemptNumber: 1,
        status: "failed",
        startedAt: new Date(now.getTime() - 12 * 60_000),
        finishedAt: new Date(now.getTime() - 12 * 60_000 + 1_000),
        durationMs: 1_000,
        errorCode: "HTTP_ERROR",
      },
      {
        deliveryId: getDeliveryId(recentEvent.id, activeEndpoint.id),
        attemptNumber: 2,
        status: "succeeded",
        startedAt: new Date(now.getTime() - 10 * 60_000),
        finishedAt: new Date(now.getTime() - 10 * 60_000 + 300),
        durationMs: 300,
      },
      {
        deliveryId: getDeliveryId(recentEvent.id, disabledEndpoint.id),
        attemptNumber: 1,
        status: "failed",
        startedAt: new Date(now.getTime() - 8 * 60_000),
        finishedAt: new Date(now.getTime() - 8 * 60_000 + 500),
        durationMs: 500,
        errorCode: "HTTP_ERROR",
      },
      {
        deliveryId: getDeliveryId(foreignEvent.id, foreignEndpoint.id),
        attemptNumber: 1,
        status: "succeeded",
        startedAt: new Date(now.getTime() - 6 * 60_000),
        finishedAt: new Date(now.getTime() - 6 * 60_000 + 50),
        durationMs: 50,
      },
    ]);

    const response = await app.inject({
      method: "GET",
      url: "/v1/dashboard/metrics?period=24h",
      headers: {
        authorization: `Bearer ${owner.apiKey}`,
      },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body).toMatchObject({
      data: {
        period: "24h",
        endpoints: { total: 2, active: 1, disabled: 1 },
        events: { created: 1 },
        deliveries: { succeeded: 1, deadLetter: 1, successRate: 50 },
        queue: { pending: 1, processing: 1 },
        analytics: { latency: { p50Ms: 500, p95Ms: 950, sampleCount: 3 } },
      },
    });

    expect(body.data.generatedAt).toBeDefined();

    const analytics = body.data.analytics;

    expect(analytics.timeSeries.events).toHaveLength(24);
    expect(
      analytics.timeSeries.events.reduce(
        (sum: number, point: { count: number }) => sum + point.count,
        0,
      ),
    ).toBe(1);
    expect(
      analytics.timeSeries.attempts.succeeded.reduce(
        (sum: number, point: { count: number }) => sum + point.count,
        0,
      ),
    ).toBe(1);
    expect(
      analytics.timeSeries.attempts.failed.reduce(
        (sum: number, point: { count: number }) => sum + point.count,
        0,
      ),
    ).toBe(2);
    expect(
      analytics.timeSeries.retries.reduce(
        (sum: number, point: { count: number }) => sum + point.count,
        0,
      ),
    ).toBe(1);
  });
});
