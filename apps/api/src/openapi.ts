import { z } from "zod";

import { ingestEventSchema, listEventsQuerySchema } from "./routes/events.js";
import {
  createEndpointSchema,
  updateEndpointSchema,
} from "./routes/endpoints.js";
import {
  createTenantSchema,
  updateTenantSchema,
  createApiKeySchema,
} from "./routes/tenants.js";
import { listDeliveriesQuerySchema } from "./routes/deliveries.js";
import { metricsQuerySchema } from "./routes/dashboard.js";

const jsonSchema = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { io: "input" });

const errorResponse = {
  description: "API error",
  content: {
    "application/json": {
      schema: {
        type: "object",
        required: ["error"],
        properties: {
          error: {
            type: "object",
            required: ["code", "message"],
            properties: {
              code: { type: "string" },
              message: { type: "string" },
              details: { type: "array", items: { type: "object" } },
            },
          },
        },
      },
    },
  },
};

const internalServerErrorResponse = {
  ...errorResponse,
  description: "Unexpected server error (HTTP 500)",
  content: {
    "application/json": {
      ...errorResponse.content["application/json"],
      example: {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "An unexpected error occurred",
        },
      },
    },
  },
};

const rateLimitResponse = {
  ...errorResponse,
  description: "Tenant request limit exceeded",
  headers: {
    "Retry-After": {
      description: "Seconds until the tenant rate-limit window resets",
      schema: { type: "string", pattern: "^(?:[1-9]|[1-5][0-9]|60)$" },
    },
  },
  content: {
    "application/json": {
      ...errorResponse.content["application/json"],
      example: {
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message: "Tenant request limit exceeded",
        },
      },
    },
  },
};

const jsonBody = (schema: unknown) => ({
  required: true,
  content: { "application/json": { schema } },
});

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

const jsonResponse = (
  description: string,
  schema: unknown,
  example?: unknown,
) => ({
  description,
  content: {
    "application/json": {
      schema,
      ...(example === undefined ? {} : { example }),
    },
  },
});

const dataResponse = (description: string, data: unknown, example?: unknown) =>
  jsonResponse(
    description,
    {
      type: "object",
      required: ["data"],
      properties: { data },
    },
    example,
  );

const bearer = [{ bearerAuth: [] }];

export const openApiDocument = {
  openapi: "3.1.0",
  info: {
    title: "RelayOps API",
    version: "1.0.0",
    description:
      "HTTP API for event ingestion, webhook endpoint management, delivery tracking and analytics.",
  },
  servers: [{ url: "/", description: "RelayOps API" }],
  tags: [
    { name: "Health" },
    { name: "Tenants" },
    { name: "Events" },
    { name: "Endpoints" },
    { name: "Deliveries" },
    { name: "Dashboard" },
  ],
  security: bearer,
  paths: {
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Check API and database health",
        security: [],
        responses: {
          "200": jsonResponse("Dependencies are healthy", ref("HealthStatus"), {
            status: "ok",
            service: "relayops-api",
            dependencies: { database: "connected" },
            timestamp: "2026-01-01T12:00:00.000Z",
          }),
          "503": jsonResponse(
            "A dependency is unavailable",
            ref("HealthStatus"),
            {
              status: "unavailable",
              service: "relayops-api",
              dependencies: { database: "disconnected" },
              timestamp: "2026-01-01T12:00:00.000Z",
            },
          ),
        },
      },
    },
    "/v1/tenants": {
      post: {
        tags: ["Tenants"],
        summary: "Create a tenant and its initial API key",
        security: [],
        requestBody: jsonBody(jsonSchema(createTenantSchema)),
        responses: {
          "201": dataResponse(
            "Tenant created. The API key is returned only once.",
            ref("TenantCreated"),
            {
              data: {
                id: "00000000-0000-4000-8000-000000000001",
                name: "Example Workspace",
                createdAt: "2026-01-01T12:00:00.000Z",
                apiKey: "ro_live_EXAMPLE_ONLY_NOT_VALID",
              },
            },
          ),
          "400": errorResponse,
        },
      },
    },
    "/v1/tenants/me": {
      get: {
        tags: ["Tenants"],
        summary: "Get the authenticated tenant",
        responses: {
          "200": dataResponse("Tenant details", ref("Tenant")),
          "401": errorResponse,
          "404": errorResponse,
          "429": rateLimitResponse,
        },
      },
      patch: {
        tags: ["Tenants"],
        summary: "Update the authenticated tenant",
        requestBody: jsonBody(jsonSchema(updateTenantSchema)),
        responses: {
          "200": dataResponse("Tenant updated", ref("Tenant")),
          "400": errorResponse,
          "401": errorResponse,
          "404": errorResponse,
          "429": rateLimitResponse,
        },
      },
    },
    "/v1/tenants/me/api-keys": {
      get: {
        tags: ["Tenants"],
        summary: "List API keys without exposing their secrets",
        responses: {
          "200": dataResponse("API key metadata", {
            type: "array",
            items: ref("ApiKeyMetadata"),
          }),
          "401": errorResponse,
          "429": rateLimitResponse,
        },
      },
      post: {
        tags: ["Tenants"],
        summary: "Create an API key",
        requestBody: jsonBody(jsonSchema(createApiKeySchema)),
        responses: {
          "201": dataResponse(
            "API key created. The secret is returned only once.",
            ref("ApiKeyCreated"),
            {
              data: {
                id: "00000000-0000-4000-8000-000000000002",
                name: "Production key",
                keyPrefix: "ro_live_abcd",
                createdAt: "2026-01-01T12:00:00.000Z",
                apiKey: "ro_live_EXAMPLE_ONLY_NOT_VALID",
              },
            },
          ),
          "400": errorResponse,
          "401": errorResponse,
          "429": rateLimitResponse,
        },
      },
    },
    "/v1/tenants/me/api-keys/{keyId}": {
      delete: {
        tags: ["Tenants"],
        summary: "Revoke an API key",
        parameters: [
          {
            name: "keyId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": dataResponse("API key revoked", ref("ApiKeyRevoked")),
          "400": errorResponse,
          "401": errorResponse,
          "404": errorResponse,
          "409": errorResponse,
          "429": rateLimitResponse,
        },
      },
    },
    "/v1/events": {
      get: {
        tags: ["Events"],
        summary: "List events",
        parameters: [
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 100, default: 25 },
          },
          {
            name: "cursor",
            in: "query",
            schema: { type: "string", minLength: 1, maxLength: 512 },
          },
        ],
        responses: {
          "200": dataResponse("Paginated event list", ref("EventList")),
          "400": errorResponse,
          "401": errorResponse,
          "429": rateLimitResponse,
        },
      },
      post: {
        tags: ["Events"],
        summary: "Ingest an event",
        description:
          "Requires Idempotency-Key. Reusing a key with the same payload returns the existing event; a different payload returns 409.",
        parameters: [
          {
            name: "Idempotency-Key",
            in: "header",
            required: true,
            schema: { type: "string", minLength: 1, maxLength: 200 },
          },
        ],
        requestBody: jsonBody(jsonSchema(ingestEventSchema)),
        responses: {
          "202": dataResponse("Event accepted", ref("EventAccepted"), {
            data: {
              eventId: "00000000-0000-4000-8000-000000000003",
              status: "accepted",
              duplicate: false,
              deliveriesCreated: 1,
            },
          }),
          "200": dataResponse("Duplicate event accepted", ref("EventAccepted")),
          "400": errorResponse,
          "401": errorResponse,
          "409": errorResponse,
          "429": rateLimitResponse,
        },
      },
    },
    "/v1/endpoints": {
      get: {
        tags: ["Endpoints"],
        summary: "List webhook endpoints",
        responses: {
          "200": dataResponse("Endpoint list. Secrets are never included.", {
            type: "array",
            items: ref("Endpoint"),
          }),
          "401": errorResponse,
          "429": rateLimitResponse,
        },
      },
      post: {
        tags: ["Endpoints"],
        summary: "Create a webhook endpoint",
        requestBody: jsonBody(jsonSchema(createEndpointSchema)),
        responses: {
          "201": dataResponse(
            "Endpoint created. Its signing secret is returned only once.",
            ref("EndpointCreated"),
            {
              data: {
                id: "00000000-0000-4000-8000-000000000004",
                name: "Example webhook",
                url: "https://example.com/webhooks/relayops",
                status: "active",
                maxAttempts: 8,
                createdAt: "2026-01-01T12:00:00.000Z",
                secret: "whsec_EXAMPLE_ONLY_NOT_VALID",
              },
            },
          ),
          "400": errorResponse,
          "401": errorResponse,
          "503": errorResponse,
          "429": rateLimitResponse,
        },
      },
    },
    "/v1/endpoints/{endpointId}": {
      patch: {
        tags: ["Endpoints"],
        summary: "Update a webhook endpoint",
        description: "At least one of name or url must be provided.",
        parameters: [
          {
            name: "endpointId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        requestBody: jsonBody({
          ...jsonSchema(updateEndpointSchema),
          anyOf: [{ required: ["name"] }, { required: ["url"] }],
        }),
        responses: {
          "200": dataResponse("Endpoint updated", ref("EndpointUpdated")),
          "401": errorResponse,
          "400": errorResponse,
          "404": errorResponse,
          "503": errorResponse,
          "429": rateLimitResponse,
        },
      },
    },
    "/v1/endpoints/{endpointId}/disable": {
      patch: {
        tags: ["Endpoints"],
        summary: "Disable an endpoint",
        parameters: [
          {
            name: "endpointId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": dataResponse("Endpoint disabled", ref("EndpointStatus")),
          "400": errorResponse,
          "401": errorResponse,
          "404": errorResponse,
          "429": rateLimitResponse,
        },
      },
    },
    "/v1/endpoints/{endpointId}/enable": {
      patch: {
        tags: ["Endpoints"],
        summary: "Enable an endpoint",
        parameters: [
          {
            name: "endpointId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": dataResponse("Endpoint enabled", ref("EndpointStatus")),
          "400": errorResponse,
          "401": errorResponse,
          "404": errorResponse,
          "429": rateLimitResponse,
        },
      },
    },
    "/v1/deliveries": {
      get: {
        tags: ["Deliveries"],
        summary: "List deliveries",
        parameters: [
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 100, default: 25 },
          },
          {
            name: "cursor",
            in: "query",
            schema: { type: "string", minLength: 1, maxLength: 512 },
          },
          {
            name: "status",
            in: "query",
            schema: {
              type: "string",
              enum: ["pending", "processing", "succeeded", "dead_letter"],
            },
          },
          {
            name: "endpointId",
            in: "query",
            schema: { type: "string", format: "uuid" },
          },
          {
            name: "eventId",
            in: "query",
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": dataResponse("Paginated delivery list", {
            type: "object",
            required: ["items", "pagination"],
            properties: {
              items: { type: "array", items: ref("DeliveryItem") },
              pagination: {
                type: "object",
                required: ["limit", "hasMore", "nextCursor"],
                properties: {
                  limit: { type: "integer" },
                  hasMore: { type: "boolean" },
                  nextCursor: { type: ["string", "null"] },
                },
              },
            },
          }),
          "400": errorResponse,
          "401": errorResponse,
          "429": rateLimitResponse,
        },
      },
    },
    "/v1/deliveries/{deliveryId}": {
      get: {
        tags: ["Deliveries"],
        summary: "Get delivery details and attempt history",
        parameters: [
          {
            name: "deliveryId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "200": dataResponse(
            "Delivery, event, endpoint metadata and attempts",
            ref("DeliveryDetail"),
          ),
          "400": errorResponse,
          "401": errorResponse,
          "429": rateLimitResponse,
          "404": errorResponse,
        },
      },
    },
    "/v1/deliveries/{deliveryId}/replay": {
      post: {
        tags: ["Deliveries"],
        summary: "Replay a dead-letter delivery",
        parameters: [
          {
            name: "deliveryId",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          "202": dataResponse("Replay accepted", ref("DeliveryReplay")),
          "400": errorResponse,
          "401": errorResponse,
          "429": rateLimitResponse,
          "404": errorResponse,
          "409": errorResponse,
        },
      },
    },
    "/v1/dashboard/metrics": {
      get: {
        tags: ["Dashboard"],
        summary: "Get dashboard metrics and analytics",
        parameters: [
          {
            name: "period",
            in: "query",
            schema: {
              type: "string",
              enum: ["24h", "7d", "30d"],
              default: "24h",
            },
          },
        ],
        responses: {
          "200": dataResponse(
            "Dashboard counters, time series and latency percentiles",
            ref("DashboardMetrics"),
          ),
          "400": errorResponse,
          "401": errorResponse,
          "429": rateLimitResponse,
        },
      },
    },
  },
  components: {
    schemas: {
      HealthStatus: {
        type: "object",
        required: ["status", "service", "dependencies", "timestamp"],
        properties: {
          status: { type: "string", enum: ["ok", "unavailable"] },
          service: { type: "string", const: "relayops-api" },
          dependencies: {
            type: "object",
            required: ["database"],
            properties: {
              database: { type: "string", enum: ["connected", "disconnected"] },
            },
          },
          timestamp: { type: "string", format: "date-time" },
        },
      },
      Tenant: {
        type: "object",
        required: ["id", "name", "createdAt", "updatedAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      TenantCreated: {
        type: "object",
        required: ["id", "name", "createdAt", "apiKey"],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
          apiKey: { type: "string", description: "One-time secret." },
        },
      },
      ApiKeyMetadata: {
        type: "object",
        required: [
          "id",
          "name",
          "keyPrefix",
          "createdAt",
          "lastUsedAt",
          "revokedAt",
          "isCurrent",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          keyPrefix: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
          lastUsedAt: { type: ["string", "null"], format: "date-time" },
          revokedAt: { type: ["string", "null"], format: "date-time" },
          isCurrent: { type: "boolean" },
        },
      },
      ApiKeyCreated: {
        type: "object",
        required: ["id", "name", "keyPrefix", "createdAt", "apiKey"],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          keyPrefix: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
          apiKey: {
            type: "string",
            description:
              "One-time secret. Store it securely; it cannot be retrieved again.",
          },
        },
      },
      ApiKeyRevoked: {
        type: "object",
        required: ["id", "revoked"],
        properties: {
          id: { type: "string", format: "uuid" },
          revoked: { type: "boolean", const: true },
        },
      },
      EventItem: {
        type: "object",
        required: ["id", "type", "payload", "createdAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          type: { type: "string" },
          payload: { type: "object", additionalProperties: true },
          createdAt: { type: "string", format: "date-time" },
        },
      },
      EventList: {
        type: "object",
        required: ["items", "pagination"],
        properties: {
          items: { type: "array", items: ref("EventItem") },
          pagination: {
            type: "object",
            required: ["limit", "hasMore", "nextCursor"],
            properties: {
              limit: { type: "integer" },
              hasMore: { type: "boolean" },
              nextCursor: { type: ["string", "null"] },
            },
          },
        },
      },
      EventAccepted: {
        type: "object",
        required: ["eventId", "status", "duplicate"],
        properties: {
          eventId: { type: "string", format: "uuid" },
          status: { type: "string", const: "accepted" },
          duplicate: { type: "boolean" },
          deliveriesCreated: { type: "integer" },
        },
      },
      Endpoint: {
        type: "object",
        required: [
          "id",
          "name",
          "url",
          "status",
          "maxAttempts",
          "createdAt",
          "updatedAt",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          url: { type: "string", format: "uri" },
          status: { type: "string", enum: ["active", "disabled"] },
          maxAttempts: { type: "integer" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      EndpointCreated: {
        type: "object",
        required: [
          "id",
          "name",
          "url",
          "status",
          "maxAttempts",
          "createdAt",
          "secret",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          url: { type: "string", format: "uri" },
          status: { type: "string", enum: ["active", "disabled"] },
          maxAttempts: { type: "integer" },
          createdAt: { type: "string", format: "date-time" },
          secret: {
            type: "string",
            description:
              "One-time signing secret. It cannot be retrieved again.",
          },
        },
      },
      EndpointUpdated: {
        type: "object",
        required: [
          "id",
          "name",
          "url",
          "status",
          "maxAttempts",
          "createdAt",
          "updatedAt",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          url: { type: "string", format: "uri" },
          status: { type: "string", enum: ["active", "disabled"] },
          maxAttempts: { type: "integer" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      EndpointStatus: {
        type: "object",
        required: ["id", "status", "updatedAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          status: { type: "string", enum: ["active", "disabled"] },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      DeliveryItem: {
        type: "object",
        required: [
          "id",
          "status",
          "attemptCount",
          "maxAttempts",
          "availableAt",
          "lastAttemptAt",
          "deliveredAt",
          "lastHttpStatus",
          "lastErrorCode",
          "lastErrorMessage",
          "createdAt",
          "updatedAt",
          "eventId",
          "eventType",
          "endpointId",
          "endpointName",
          "endpointUrl",
          "endpointStatus",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          status: {
            type: "string",
            enum: ["pending", "processing", "succeeded", "dead_letter"],
          },
          attemptCount: { type: "integer" },
          maxAttempts: { type: "integer" },
          availableAt: { type: "string", format: "date-time" },
          lastAttemptAt: { type: ["string", "null"], format: "date-time" },
          deliveredAt: { type: ["string", "null"], format: "date-time" },
          lastHttpStatus: { type: ["integer", "null"] },
          lastErrorCode: { type: ["string", "null"] },
          lastErrorMessage: { type: ["string", "null"] },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          eventId: { type: "string", format: "uuid" },
          eventType: { type: "string" },
          endpointId: { type: "string", format: "uuid" },
          endpointName: { type: "string" },
          endpointUrl: { type: "string", format: "uri" },
          endpointStatus: { type: "string", enum: ["active", "disabled"] },
        },
      },
      DeliveryAttempt: {
        type: "object",
        required: [
          "id",
          "attemptNumber",
          "status",
          "startedAt",
          "finishedAt",
          "durationMs",
          "httpStatus",
          "errorCode",
          "errorMessage",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          attemptNumber: { type: "integer" },
          status: { type: "string", enum: ["started", "succeeded", "failed"] },
          startedAt: { type: "string", format: "date-time" },
          finishedAt: { type: ["string", "null"], format: "date-time" },
          durationMs: { type: ["integer", "null"] },
          httpStatus: { type: ["integer", "null"] },
          errorCode: { type: ["string", "null"] },
          errorMessage: { type: ["string", "null"] },
        },
      },
      DeliveryDetail: {
        type: "object",
        required: [
          "id",
          "status",
          "attemptCount",
          "maxAttempts",
          "availableAt",
          "lastAttemptAt",
          "deliveredAt",
          "lastHttpStatus",
          "lastErrorCode",
          "lastErrorMessage",
          "createdAt",
          "updatedAt",
          "event",
          "endpoint",
          "attempts",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          status: {
            type: "string",
            enum: ["pending", "processing", "succeeded", "dead_letter"],
          },
          attemptCount: { type: "integer" },
          maxAttempts: { type: "integer" },
          availableAt: { type: "string", format: "date-time" },
          lastAttemptAt: { type: ["string", "null"], format: "date-time" },
          deliveredAt: { type: ["string", "null"], format: "date-time" },
          lastHttpStatus: { type: ["integer", "null"] },
          lastErrorCode: { type: ["string", "null"] },
          lastErrorMessage: { type: ["string", "null"] },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          event: {
            type: "object",
            required: ["id", "type", "payload", "createdAt"],
            properties: {
              id: { type: "string", format: "uuid" },
              type: { type: "string" },
              payload: { type: "object", additionalProperties: true },
              createdAt: { type: "string", format: "date-time" },
            },
          },
          endpoint: {
            type: "object",
            required: ["id", "name", "url", "status"],
            properties: {
              id: { type: "string", format: "uuid" },
              name: { type: "string" },
              url: { type: "string", format: "uri" },
              status: { type: "string", enum: ["active", "disabled"] },
            },
          },
          attempts: { type: "array", items: ref("DeliveryAttempt") },
        },
      },
      DeliveryReplay: {
        type: "object",
        required: [
          "id",
          "status",
          "attemptCount",
          "maxAttempts",
          "availableAt",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          status: {
            type: "string",
            enum: ["pending", "processing", "succeeded", "dead_letter"],
          },
          attemptCount: { type: "integer" },
          maxAttempts: { type: "integer" },
          availableAt: { type: "string", format: "date-time" },
        },
      },
      DashboardMetrics: {
        type: "object",
        required: [
          "period",
          "generatedAt",
          "endpoints",
          "events",
          "deliveries",
          "queue",
          "analytics",
        ],
        properties: {
          period: { type: "string", enum: ["24h", "7d", "30d"] },
          generatedAt: { type: "string", format: "date-time" },
          endpoints: {
            type: "object",
            required: ["total", "active", "disabled"],
            properties: {
              total: { type: "integer" },
              active: { type: "integer" },
              disabled: { type: "integer" },
            },
          },
          events: {
            type: "object",
            required: ["created"],
            properties: { created: { type: "integer" } },
          },
          deliveries: {
            type: "object",
            required: ["succeeded", "deadLetter", "successRate"],
            properties: {
              succeeded: { type: "integer" },
              deadLetter: { type: "integer" },
              successRate: {
                type: "number",
                description:
                  "Success percentage among resolved deliveries: succeeded / (succeeded + deadLetter) * 100. Pending and processing deliveries are excluded. Returns 0 when there are no resolved deliveries.",
              },
            },
          },
          queue: {
            type: "object",
            required: ["pending", "processing"],
            properties: {
              pending: { type: "integer" },
              processing: { type: "integer" },
            },
          },
          analytics: {
            type: "object",
            required: ["timeSeries", "latency"],
            properties: {
              timeSeries: {
                type: "object",
                required: ["events", "attempts", "retries"],
                properties: {
                  events: { type: "array", items: ref("TimeSeriesPoint") },
                  attempts: {
                    type: "object",
                    required: ["succeeded", "failed"],
                    properties: {
                      succeeded: {
                        type: "array",
                        items: ref("TimeSeriesPoint"),
                      },
                      failed: { type: "array", items: ref("TimeSeriesPoint") },
                    },
                  },
                  retries: { type: "array", items: ref("TimeSeriesPoint") },
                },
              },
              latency: {
                type: "object",
                required: ["p50Ms", "p95Ms", "sampleCount"],
                properties: {
                  p50Ms: { type: ["number", "null"] },
                  p95Ms: { type: ["number", "null"] },
                  sampleCount: { type: "integer" },
                },
              },
            },
          },
        },
      },
      TimeSeriesPoint: {
        type: "object",
        required: ["timestamp", "count"],
        properties: {
          timestamp: { type: "string", format: "date-time" },
          count: { type: "integer" },
        },
      },
      IngestEvent: jsonSchema(ingestEventSchema),
      ListEventsQuery: jsonSchema(listEventsQuerySchema),
      CreateEndpoint: jsonSchema(createEndpointSchema),
      UpdateEndpoint: {
        ...jsonSchema(updateEndpointSchema),
        anyOf: [{ required: ["name"] }, { required: ["url"] }],
      },
      CreateTenant: jsonSchema(createTenantSchema),
      CreateApiKey: jsonSchema(createApiKeySchema),
      ListDeliveriesQuery: jsonSchema(listDeliveriesQuerySchema),
      DashboardMetricsQuery: jsonSchema(metricsQuerySchema),
    },
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "API key",
        description: "Use your RelayOps API key as a Bearer token.",
      },
    },
  },
};

const operationPaths = Object.values(openApiDocument.paths) as unknown as Array<
  Record<string, { responses: Record<string, unknown> }>
>;
const httpMethods = new Set([
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
  "trace",
]);

for (const pathItem of operationPaths) {
  for (const [method, operation] of Object.entries(pathItem)) {
    if (!httpMethods.has(method)) continue;
    operation.responses.default = internalServerErrorResponse;
  }
}
