import {
  getApiKeySnapshot,
  getSessionRevision,
  isCurrentApiKey,
  notifyUnauthorized,
} from "./auth-session";
import { z } from "zod";

const endpointSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  url: z.string().url(),
  status: z.enum(["active", "disabled"]),
  maxAttempts: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
});

const createdEndpointSchema = endpointSchema.extend({
  secret: z.string().min(1),
});

const tenantSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  createdAt: z.string(),
  apiKey: z.string().min(1),
});

const eventSchema = z.object({
  id: z.string().uuid(),
  type: z.string(),
  payload: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});

const eventListResponseSchema = z.object({
  data: z.object({
    items: z.array(eventSchema),
    pagination: z.object({
      limit: z.number().int(),
      hasMore: z.boolean(),
      nextCursor: z.string().nullable(),
    }),
  }),
});

const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

const endpointsResponseSchema = z.object({
  data: z.array(endpointSchema),
});

const endpointResponseSchema = z.object({
  data: createdEndpointSchema,
});

const tenantResponseSchema = z.object({
  data: tenantSchema,
});

// -----------------------------------------------------------------------------
// Dashboard
// -----------------------------------------------------------------------------

const dashboardPeriodSchema = z.enum(["24h", "7d", "30d"]);

const dashboardMetricsResponseSchema = z.object({
  data: z.object({
    period: dashboardPeriodSchema,
    generatedAt: z.string(),
    endpoints: z.object({
      total: z.number().int(),
      active: z.number().int(),
      disabled: z.number().int(),
    }),
    events: z.object({
      created: z.number().int(),
    }),
    deliveries: z.object({
      succeeded: z.number().int(),
      deadLetter: z.number().int(),
      successRate: z.number().min(0).max(100),
    }),
    queue: z.object({
      pending: z.number().int(),
      processing: z.number().int(),
    }),
    analytics: z.object({
      timeSeries: z.object({
        events: z.array(
          z.object({
            timestamp: z.string().datetime(),
            count: z.number().int().nonnegative(),
          }),
        ),
        attempts: z.object({
          succeeded: z.array(
            z.object({
              timestamp: z.string().datetime(),
              count: z.number().int().nonnegative(),
            }),
          ),
          failed: z.array(
            z.object({
              timestamp: z.string().datetime(),
              count: z.number().int().nonnegative(),
            }),
          ),
        }),
        retries: z.array(
          z.object({
            timestamp: z.string().datetime(),
            count: z.number().int().nonnegative(),
          }),
        ),
      }),
      latency: z.object({
        p50Ms: z.number().nullable(),
        p95Ms: z.number().nullable(),
        sampleCount: z.number().int().nonnegative(),
      }),
    }),
  }),
});

// -----------------------------------------------------------------------------
// Deliveries
// -----------------------------------------------------------------------------

const deliveryStatusSchema = z.enum([
  "pending",
  "processing",
  "succeeded",
  "dead_letter",
]);

const attemptStatusSchema = z.enum(["started", "succeeded", "failed"]);

const deliveryBaseSchema = z.object({
  id: z.string().uuid(),
  eventId: z.string().uuid(),
  endpointId: z.string().uuid(),
  status: deliveryStatusSchema,
  attemptCount: z.number().int(),
  maxAttempts: z.number().int(),
  availableAt: z.string(),
  lastAttemptAt: z.string().nullable(),
  deliveredAt: z.string().nullable(),
  lastHttpStatus: z.number().int().nullable(),
  lastErrorCode: z.string().nullable(),
  lastErrorMessage: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const deliveryListItemSchema = deliveryBaseSchema.extend({
  eventType: z.string(),
  endpointName: z.string(),
  endpointUrl: z.string().url(),
  endpointStatus: z.enum(["active", "disabled"]),
});

const deliveryPaginationSchema = z.object({
  limit: z.number().int(),
  hasMore: z.boolean(),
  nextCursor: z.string().nullable(),
});

const deliveriesResponseSchema = z.object({
  data: z.object({
    items: z.array(deliveryListItemSchema),
    pagination: deliveryPaginationSchema,
  }),
});

const deliveryAttemptSchema = z.object({
  id: z.string().uuid(),
  attemptNumber: z.number().int(),
  status: attemptStatusSchema,
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  durationMs: z.number().int().nullable(),
  httpStatus: z.number().int().nullable(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
});

// Detail response does not expose eventId or endpointId at the root.
// Their IDs are available through event.id and endpoint.id.
const deliveryDetailSchema = deliveryBaseSchema
  .omit({
    eventId: true,
    endpointId: true,
  })
  .extend({
    event: z.object({
      id: z.string().uuid(),
      type: z.string(),
      payload: z.record(z.string(), z.unknown()),
      createdAt: z.string(),
    }),
    endpoint: z.object({
      id: z.string().uuid(),
      name: z.string(),
      url: z.string().url(),
      status: z.enum(["active", "disabled"]),
    }),
    attempts: z.array(deliveryAttemptSchema),
  });

const deliveryResponseSchema = z.object({
  data: deliveryDetailSchema,
});

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export type Endpoint = z.infer<typeof endpointSchema>;
export type CreatedEndpoint = z.infer<typeof createdEndpointSchema>;
export type Event = z.infer<typeof eventSchema>;

export type EventListResponse = z.infer<typeof eventListResponseSchema>["data"];

export type DashboardPeriod = z.infer<typeof dashboardPeriodSchema>;

export type DashboardMetrics = z.infer<
  typeof dashboardMetricsResponseSchema
>["data"];

export type DeliveryStatus = z.infer<typeof deliveryStatusSchema>;
export type DeliveryAttemptStatus = z.infer<typeof attemptStatusSchema>;
export type Delivery = z.infer<typeof deliveryListItemSchema>;
export type DeliveryDetail = z.infer<typeof deliveryDetailSchema>;

export type DeliveryAttempt = z.infer<typeof deliveryAttemptSchema>;

export type DeliveryListResponse = z.infer<
  typeof deliveriesResponseSchema
>["data"];

// -----------------------------------------------------------------------------
// API Error
// -----------------------------------------------------------------------------

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string | undefined;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

// -----------------------------------------------------------------------------
// HTTP Client
// -----------------------------------------------------------------------------

async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  options: RequestInit = {},
  apiKey?: string,
  sessionPolicy: "required" | "initial" = "required",
): Promise<T> {
  const initialSessionRevision = getSessionRevision();
  const isSessionValid = () => {
    if (!apiKey) return true;
    if (sessionPolicy === "initial") {
      return (
        getApiKeySnapshot() === null &&
        getSessionRevision() === initialSessionRevision
      );
    }
    return isCurrentApiKey(apiKey);
  };

  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");

  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  if (apiKey) {
    headers.set("Authorization", `Bearer ${apiKey}`);
  }

  if (apiKey && !isSessionValid()) {
    throw new DOMException("Oturum değişti.", "AbortError");
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  if (apiKey && !isSessionValid()) {
    throw new DOMException("Oturum değişti.", "AbortError");
  }

  const payload: unknown = await response.json().catch(() => null);

  if (apiKey && !isSessionValid()) {
    throw new DOMException("Oturum değişti.", "AbortError");
  }

  if (!response.ok) {
    const parsedError = errorResponseSchema.safeParse(payload);

    const apiError = new ApiError(
      parsedError.success
        ? parsedError.data.error.message
        : `İstek başarısız oldu (${response.status}).`,
      response.status,
      parsedError.success ? parsedError.data.error.code : undefined,
    );

    if (response.status === 401 && apiKey) {
      notifyUnauthorized(apiKey);
    }

    throw apiError;
  }

  const parsed = schema.safeParse(payload);

  if (!parsed.success) {
    throw new Error("Sunucudan beklenmeyen bir yanıt alındı.");
  }

  return parsed.data;
}

// -----------------------------------------------------------------------------
// Tenants
// -----------------------------------------------------------------------------

export function createTenant(name: string) {
  return request("/api/v1/tenants", tenantResponseSchema, {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

// -----------------------------------------------------------------------------
// Dashboard
// -----------------------------------------------------------------------------

export async function getDashboardMetrics(
  apiKey: string,
  period: DashboardPeriod = "24h",
  signal?: AbortSignal,
): Promise<DashboardMetrics> {
  const params = new URLSearchParams({ period });

  const response = await request(
    `/api/v1/dashboard/metrics?${params.toString()}`,
    dashboardMetricsResponseSchema,
    { signal },
    apiKey,
  );

  return response.data;
}

// -----------------------------------------------------------------------------
// Endpoints
// -----------------------------------------------------------------------------

export async function getEndpoints(
  apiKey: string,
  signal?: AbortSignal,
): Promise<Endpoint[]> {
  const response = await request(
    "/api/v1/endpoints",
    endpointsResponseSchema,
    { signal },
    apiKey,
  );

  return response.data;
}

export async function createEndpoint(
  apiKey: string,
  input: { name: string; url: string; maxAttempts: number },
): Promise<CreatedEndpoint> {
  const response = await request(
    "/api/v1/endpoints",
    endpointResponseSchema,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    apiKey,
  );

  return response.data;
}

export async function disableEndpoint(
  apiKey: string,
  endpointId: string,
): Promise<{ id: string; status: "disabled"; updatedAt: string }> {
  const schema = z.object({
    data: z.object({
      id: z.string().uuid(),
      status: z.literal("disabled"),
      updatedAt: z.string(),
    }),
  });

  const response = await request(
    `/api/v1/endpoints/${endpointId}/disable`,
    schema,
    { method: "PATCH" },
    apiKey,
  );

  return response.data;
}

export async function enableEndpoint(
  apiKey: string,
  endpointId: string,
): Promise<{ id: string; status: "active"; updatedAt: string }> {
  const schema = z.object({
    data: z.object({
      id: z.string().uuid(),
      status: z.literal("active"),
      updatedAt: z.string(),
    }),
  });

  const response = await request(
    `/api/v1/endpoints/${endpointId}/enable`,
    schema,
    { method: "PATCH" },
    apiKey,
  );

  return response.data;
}

export async function updateEndpoint(
  apiKey: string,
  endpointId: string,
  input: { name: string; url: string },
): Promise<Endpoint> {
  const response = await request(
    `/api/v1/endpoints/${endpointId}`,
    z.object({
      data: endpointSchema,
    }),
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
    apiKey,
  );

  return response.data;
}

// -----------------------------------------------------------------------------
// Events
// -----------------------------------------------------------------------------

export async function getEvents(
  apiKey: string,
  options: { limit?: number; cursor?: string } = {},
  signal?: AbortSignal,
): Promise<EventListResponse> {
  const params = new URLSearchParams({
    limit: String(options.limit ?? 25),
  });

  if (options.cursor) {
    params.set("cursor", options.cursor);
  }

  const response = await request(
    `/api/v1/events?${params.toString()}`,
    eventListResponseSchema,
    { signal },
    apiKey,
  );

  return response.data;
}

// -----------------------------------------------------------------------------
// Deliveries
// -----------------------------------------------------------------------------

export async function getDeliveries(
  apiKey: string,
  options: {
    limit?: number;
    cursor?: string;
    status?: DeliveryStatus;
    endpointId?: string;
    eventId?: string;
  } = {},
  signal?: AbortSignal,
): Promise<DeliveryListResponse> {
  const params = new URLSearchParams({
    limit: String(options.limit ?? 25),
  });

  if (options.cursor) {
    params.set("cursor", options.cursor);
  }

  if (options.status) {
    params.set("status", options.status);
  }

  if (options.endpointId) {
    params.set("endpointId", options.endpointId);
  }

  if (options.eventId) {
    params.set("eventId", options.eventId);
  }

  const response = await request(
    `/api/v1/deliveries?${params.toString()}`,
    deliveriesResponseSchema,
    { signal },
    apiKey,
  );

  return response.data;
}

export async function getDelivery(
  apiKey: string,
  deliveryId: string,
  signal?: AbortSignal,
): Promise<DeliveryDetail> {
  const response = await request(
    `/api/v1/deliveries/${deliveryId}`,
    deliveryResponseSchema,
    { signal },
    apiKey,
  );

  return response.data;
}

// -----------------------------------------------------------------------------
// Delivery Replay
// -----------------------------------------------------------------------------

export async function replayDelivery(
  apiKey: string,
  deliveryId: string,
): Promise<{
  id: string;
  status: "pending";
  attemptCount: number;
  maxAttempts: number;
  availableAt: string;
}> {
  const response = await request(
    `/api/v1/deliveries/${deliveryId}/replay`,
    z.object({
      data: z.object({
        id: z.string().uuid(),
        status: z.literal("pending"),
        attemptCount: z.number().int(),
        maxAttempts: z.number().int(),
        availableAt: z.string(),
      }),
    }),
    { method: "POST" },
    apiKey,
  );

  return response.data;
}

// -----------------------------------------------------------------------------
// Settings
// -----------------------------------------------------------------------------

const tenantDetailsSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const tenantDetailsResponseSchema = z.object({
  data: tenantDetailsSchema,
});

const apiKeySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  keyPrefix: z.string(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  isCurrent: z.boolean(),
});

const apiKeysResponseSchema = z.object({
  data: z.array(apiKeySchema),
});

const createdApiKeyResponseSchema = z.object({
  data: z.object({
    id: z.string().uuid(),
    name: z.string(),
    keyPrefix: z.string(),
    createdAt: z.string(),
    apiKey: z.string().min(1),
  }),
});

export type TenantDetails = z.infer<typeof tenantDetailsSchema>;
export type TenantApiKey = z.infer<typeof apiKeySchema>;
export type CreatedTenantApiKey = z.infer<
  typeof createdApiKeyResponseSchema
>["data"];

export async function getTenant(
  apiKey: string,
  signal?: AbortSignal,
): Promise<TenantDetails> {
  const response = await request(
    "/api/v1/tenants/me",
    tenantDetailsResponseSchema,
    { signal },
    apiKey,
  );
  return response.data;
}

export async function authenticateTenant(
  apiKey: string,
): Promise<TenantDetails> {
  const response = await request(
    "/api/v1/tenants/me",
    tenantDetailsResponseSchema,
    {},
    apiKey,
    "initial",
  );

  return response.data;
}

export async function updateTenant(
  apiKey: string,
  input: { name: string },
): Promise<TenantDetails> {
  const response = await request(
    "/api/v1/tenants/me",
    tenantDetailsResponseSchema,
    { method: "PATCH", body: JSON.stringify(input) },
    apiKey,
  );
  return response.data;
}

export async function getApiKeys(
  apiKey: string,
  signal?: AbortSignal,
): Promise<TenantApiKey[]> {
  const response = await request(
    "/api/v1/tenants/me/api-keys",
    apiKeysResponseSchema,
    { signal },
    apiKey,
  );
  return response.data;
}

export async function createApiKey(
  apiKey: string,
  input: { name: string },
): Promise<CreatedTenantApiKey> {
  const response = await request(
    "/api/v1/tenants/me/api-keys",
    createdApiKeyResponseSchema,
    { method: "POST", body: JSON.stringify(input) },
    apiKey,
  );
  return response.data;
}

export async function revokeApiKey(
  apiKey: string,
  keyId: string,
): Promise<{ id: string; revoked: true }> {
  const response = await request(
    `/api/v1/tenants/me/api-keys/${keyId}`,
    z.object({
      data: z.object({
        id: z.string().uuid(),
        revoked: z.literal(true),
      }),
    }),
    { method: "DELETE" },
    apiKey,
  );
  return response.data;
}
