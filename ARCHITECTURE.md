# RelayOps Architecture

## 1. Overview

RelayOps is a multi-tenant webhook delivery platform.

The system accepts tenant-scoped events through an HTTP API, persists events and delivery jobs in PostgreSQL, and processes those jobs asynchronously through an independent worker process.

The main architectural boundaries are:

- **Web application:** Dashboard and developer-facing interface.
- **API:** Authentication, tenant-scoped operations, event ingestion and read APIs.
- **Worker:** Delivery claiming, webhook execution, retry handling and attempt persistence.
- **PostgreSQL:** Shared persistent storage and coordination layer.
- **Security package:** Endpoint secret encryption/decryption and IP address validation.

## 2. System Architecture

```mermaid
flowchart TB
    User["User / Browser"]
    Web["Web Application<br/>React + TypeScript"]
    API["API Process - Fastify - Health and OpenAPI"]
    Worker["Worker Process"]
    DB[("PostgreSQL")]
    Target["Tenant Webhook Endpoint"]
    WorkerMetrics["Worker Metrics Server"]

    User --> Web
    Web -->|"HTTP /api (development proxy)"| API

    API <-->|"SQL / Drizzle ORM"| DB
    Worker <-->|"SQL / Drizzle ORM"| DB

    Worker -->|"Signed HTTP POST"| Target

    Worker -.-> WorkerMetrics
```

The API and worker are independent Node.js processes. They communicate through PostgreSQL rather than direct process-to-process calls.

The development Vite server listens on `127.0.0.1:5173` and proxies `/api` requests to the API at `127.0.0.1:3000`, removing the `/api` prefix.

The Docker Compose configuration provisions PostgreSQL. API and worker processes are started separately.

## 3. Runtime Components

### Web Application

- React and TypeScript.
- TanStack Query for server-state management.
- Zod schemas for validating API responses.
- Internationalization provider for localized UI.
- Development API requests use the Vite `/api` proxy.

### API

- Fastify HTTP server.
- Tenant-scoped API key authentication.
- Request validation using Zod.
- Event ingestion and idempotency handling.
- Endpoint and delivery management.
- Dashboard metrics and health endpoints.
- OpenAPI 3.1 document exposed at `GET /openapi.json`.

The API closes its PostgreSQL client through Fastify's `onClose` lifecycle hook.

### Worker

The worker runs independently from the API.

Its responsibilities include:

1. Claiming eligible deliveries from PostgreSQL.
2. Recovering deliveries whose processing leases have expired.
3. Decrypting endpoint secrets.
4. Sending signed HTTP webhook requests.
5. Persisting attempt outcomes.
6. Scheduling retries or moving exhausted deliveries to the dead-letter state.

The worker processes claimed batches with configured concurrency.

### PostgreSQL

PostgreSQL is the shared persistence and coordination layer.

It stores tenant data, API keys, events, endpoints, deliveries, delivery attempts and rate-limit state.

The API and worker each create their own database connection pool through `@relayops/db`.

The current database client configuration uses a maximum pool size of 10 connections per process.

This is a per-process limit, not a shared application-wide cap. API and Worker have separate pools. Worker concurrency does not mean one database connection is held for every in-flight webhook: the claim transaction completes before outbound HTTP requests, and results are persisted in a separate transaction afterward.

## 4. Event Ingestion Flow

```mermaid
sequenceDiagram
    participant Client
    participant API
    participant DB as PostgreSQL

    Client->>API: POST /v1/events
    API->>API: Authenticate tenant
    API->>API: Validate payload and Idempotency-Key
    API->>API: Calculate request hash

    API->>DB: Begin transaction
    API->>DB: Insert event with tenant-scoped idempotency key

    alt Existing key with same payload
        DB-->>API: Existing event
        API->>DB: End transaction
        API-->>Client: 200 duplicate
    else Existing key with different payload
        DB-->>API: Existing event with different hash
        API->>DB: End transaction
        API-->>Client: 409 conflict
    else New event
        DB-->>API: New event ID
        API->>DB: Select active tenant endpoints
        API->>DB: Insert delivery records
        API->>DB: Commit transaction
        API-->>Client: 202 accepted
    end
```

Event creation and delivery record creation happen in one database transaction.

Idempotency is scoped by tenant and `Idempotency-Key`. Reusing a key with the same request payload returns the existing event. Reusing it with a different payload returns `409 IDEMPOTENCY_KEY_REUSED`.

A newly accepted event creates one delivery record for each active endpoint belonging to that tenant.

## 5. Delivery Processing Flow

The worker commits the claim transaction before sending HTTP requests. It does not hold a database connection while waiting for a receiver response. After the request completes, the result is saved in a separate transaction.

```mermaid
flowchart TD
    Start["Worker polling loop"]
    Claim["Claim eligible deliveries"]
    Empty{"Batch empty?"}
    Wait["Wait for poll interval"]
    Process["Process claimed deliveries concurrently"]
    Secret["Decrypt endpoint secret"]
    Validate["Resolve and validate endpoint IP"]
    Sign["Generate HMAC-SHA256 signature"]
    Send["Send HTTP POST"]
    Persist["Persist attempt result"]
    Stop{"Shutdown requested?"}

    Start --> Claim
    Claim --> Empty
    Empty -->|Yes| Wait
    Wait --> Stop
    Stop -->|No| Claim
    Stop -->|Yes| End["Stop worker"]
    Empty -->|No| Process
    Process --> Secret
    Secret --> Validate
    Validate --> Sign
    Sign --> Send
    Send --> Persist
    Persist --> Stop
```

The worker claims deliveries inside a PostgreSQL transaction.

Claiming uses row-level locking with `FOR UPDATE SKIP LOCKED`, allowing multiple workers to claim separate jobs without processing the same eligible row concurrently.

Each claimed delivery receives:

- A new lease token.
- An incremented attempt number.
- A lease expiration timestamp.
- A corresponding `started` delivery-attempt record.

The worker loads the event and endpoint data for each claimed delivery, decrypts the endpoint secret, and performs the HTTP request.

## 6. Webhook Security

### Endpoint Validation

Before connecting to an endpoint, the worker:

- Accepts only HTTP and HTTPS URLs.
- Rejects URL credentials and fragments.
- Blocks localhost and local/internal hostname suffixes.
- Resolves hostnames with a timeout.
- Rejects private or reserved IP addresses.
- Pins the validated IP address for the outgoing connection.

The HTTP request does not follow redirects.

### HMAC Signature

The worker signs the request body using HMAC-SHA256.

The signed message is:

`timestamp + "." + requestBody`

The request includes:

- `X-RelayOps-Delivery`
- `X-RelayOps-Event`
- `X-RelayOps-Event-Type`
- `X-RelayOps-Timestamp`
- `X-RelayOps-Signature`

The signature header uses the format:

`t=<timestamp>,v1=<hex-signature>`

### Response Limits

- Maximum HTTP response body read: 64 KiB.
- Maximum response body persisted per attempt: 8 KiB.
- Maximum persisted error message length: 2,000 characters.

## 7. Retry and Failure Handling

```mermaid
flowchart TD
    Result["Webhook attempt result"]
    Success{"HTTP 2xx?"}
    Retryable{"Retryable failure?"}
    Attempts{"Attempts remaining?"}
    Retry["Set delivery to pending<br/>Schedule exponential backoff + jitter"]
    Dead["Set delivery to dead_letter"]
    Done["Set delivery to succeeded"]

    Result --> Success
    Success -->|Yes| Done
    Success -->|No| Retryable
    Retryable -->|No| Dead
    Retryable -->|Yes| Attempts
    Attempts -->|Yes| Retry
    Attempts -->|No| Dead
```

HTTP `408`, `425`, `429` and `5xx` responses are retryable.

Retryable transport and DNS errors are also eligible for retry. Non-retryable errors, including blocked SSRF targets and endpoint secret decryption failures, are not retried.

Retry delays use exponential backoff with jitter and are capped at one hour.

When the maximum attempt count is exhausted, the delivery enters `dead_letter`.

### Delivery Guarantee and Worker Defaults

RelayOps provides at-least-once delivery, not exactly-once delivery. A receiver may accept a webhook while the worker fails before persisting the result. After lease expiration, the delivery may be sent again. Consumers should use the stable `X-RelayOps-Delivery` header as an idempotency key. Manual replay reuses the existing delivery record, so its ID and header value do not change. A receiver that permanently deduplicates this header may skip a replay as already processed. Receiver-side idempotency logic must account for manual replays; RelayOps does not generate a new delivery ID for replay.

| Setting                   |   Default | Behavior                                         |
| ------------------------- | --------: | ------------------------------------------------ |
| Worker concurrency        |        10 | Maximum deliveries claimed per batch             |
| Poll interval             |  1,000 ms | Delay when no work is available                  |
| Lease duration            | 30,000 ms | Must exceed request timeout by at least 5,000 ms |
| HTTP request timeout      | 10,000 ms | Per delivery request                             |
| Endpoint maximum attempts |         8 | Set at creation; copied to new deliveries        |
| Retry base delay          |  1,000 ms | Exponential backoff base                         |
| Retry delay cap           |    1 hour | Jitter factor: 0.5–1.5                           |

When an event is ingested, the endpoint maximum attempts value is copied into each new delivery. Editing endpoint settings does not change existing deliveries. Each delivery retains its own limit, and manual replay increases that delivery maximum by the replay budget.

The default lease is 20 seconds longer than the HTTP timeout. The worker processes each claimed batch concurrently but waits for every delivery in that batch before starting the next polling cycle. There is no per-endpoint concurrency limit.

## 8. Lease Expiration and Fencing

A delivery in `processing` state is associated with a lease token and expiration timestamp.

If a worker stops before completing the attempt, another worker can reclaim the delivery after its lease expires.

During recovery:

1. The previous started attempt is marked failed.
2. Its error code is recorded as `LEASE_EXPIRED`.
3. If the maximum attempt count has been reached, the delivery is moved to `dead_letter`.
4. Otherwise, a new lease token and attempt are created.

Before persisting a result, the worker verifies the delivery's current state, lease token, attempt number and lease expiration.

This fencing check prevents a stale worker from overwriting the result of a newer attempt.

Delivery state and attempt history are updated transactionally.

## 9. Observability and Health

### API

`GET /health` checks PostgreSQL connectivity.

- `200`: API is healthy and the database is reachable.
- `503`: Database connectivity is unavailable.

The OpenAPI document is available at `GET /openapi.json`.

### Worker

The worker exposes a separate HTTP metrics server.

| Endpoint   | Purpose                      |
| ---------- | ---------------------------- |
| `/health`  | Worker metrics server health |
| `/ready`   | Worker readiness             |
| `/metrics` | Prometheus metrics           |

The worker also emits structured JSON logs containing timestamps, severity, service identity and contextual fields.

## 10. Graceful Shutdown

### API

On `SIGINT` or `SIGTERM`, the API closes through Fastify's application lifecycle. Its database client is closed by the `onClose` hook.

### Worker

On `SIGINT` or `SIGTERM`:

1. The worker marks itself as not ready.
2. It stops accepting new batches after the active batch completes.
3. It closes the metrics server.
4. It closes the PostgreSQL client.

## 11. Local Development

Docker Compose provisions the PostgreSQL service.

The API and worker are started as independent workspace applications. The web application runs through Vite and proxies development API requests to the local API process.

The root workspace uses pnpm.

Common commands:

```bash
pnpm install
docker compose up -d postgres
pnpm --filter @relayops/api dev
pnpm --filter @relayops/worker dev
pnpm --filter web dev
```

Run workspace checks with:

```bash
pnpm typecheck
pnpm test
pnpm build
```

## 12. Architectural Boundaries

- PostgreSQL is the shared coordination mechanism between API and worker.
- Event ingestion and initial delivery creation are atomic.
- Delivery execution is asynchronous and independently scalable.
- Tenant ownership is enforced by tenant-scoped API operations and database relationships.
- Delivery attempts are tracked separately from delivery state.
- Endpoint secrets are encrypted at rest and decrypted by the worker when needed.
- Delivery outcomes are protected by lease-token fencing.
- API and worker have independent lifecycle and observability endpoints.

## 13. Known Limitations

### Data Retention

No automated retention or cleanup policy for events, deliveries or delivery attempts is currently implemented. Records are not automatically purged based on age or retention periods.

### Record Deletion

Tenant deletion cascades to its API keys, endpoints, events and rate-limit state. However, the endpoint foreign key uses RESTRICT, so tenant deletion can be blocked while deliveries still reference its endpoints. Event deletion cascades to associated deliveries, and delivery deletion cascades to delivery attempts.

Endpoint deletion is restricted while associated deliveries exist. This preserves the endpoint relationship until dependent delivery records are removed.

### Rate Limiting

The API enforces a fixed-window limit of 120 authenticated requests per minute per tenant. All API keys belonging to the same tenant share the same quota. Invalid or unauthenticated requests do not consume this quota. The public tenant creation endpoint is outside this authenticated rate-limiting flow.

Rate-limit state is stored in PostgreSQL. The current implementation does not provide a configurable limit or a distributed rate-limiting service independent of the database.

### PostgreSQL Dependency and Deployment

PostgreSQL stores application data and queue state. Both the API and Worker depend on it, so neither can process work normally while PostgreSQL is unavailable.

The current version is intended for local development and demos, not direct public-internet deployment. `POST /v1/tenants` is unauthenticated and creates a tenant with its initial API key. It is outside the authenticated rate-limiting flow and needs additional protection before public deployment.

### Circuit Breaker

The worker does not currently implement a circuit breaker for webhook destinations. Retry handling is based on individual delivery attempt outcomes and the configured retry policy.

### Endpoint Encryption Key Rotation

Endpoint secrets use AES-256-GCM encryption with the v1 ciphertext format. The worker currently supports only secret key version 1 and uses a single ENDPOINT_ENCRYPTION_KEY configuration value.

There is no multi-key keyring or automated re-encryption workflow. Replacing the encryption key without migrating existing ciphertexts can make previously stored endpoint secrets undecryptable.

## 14. Architectural Decisions

### PostgreSQL as the Queue

- **Decision:** Use PostgreSQL for durable queue state and worker coordination.
- **Why:** The API already stores events and deliveries in PostgreSQL. Keeping the queue there lets event ingestion and delivery creation happen in one transaction, without syncing a second system.
- **Alternatives:** Redis-backed queues or Kafka.
- **Trade-offs:** Fewer infrastructure dependencies and no cross-system consistency boundary, at the cost of queue throughput competing with application database workloads.

### Row Locking, Leases, and Fencing

- **Decision:** Claim jobs with `FOR UPDATE SKIP LOCKED` and protect processing with expiring leases and lease-token fencing.
- **Why:** Workers can claim different rows without waiting for each other. If a worker stops, the expired lease allows another worker to pick up the delivery.
- **Alternatives:** A single worker, application-level locks, or a dedicated queue broker.
- **Trade-offs:** Recovery and fencing add complexity. They prevent stale workers from persisting outdated results, but cannot prevent duplicate external HTTP side effects.

### Tenant-Scoped Composite Foreign Keys

- **Decision:** Reference events and endpoints through composite foreign keys containing `tenantId` and the related record ID.
- **Why:** The database checks that a delivery and its event and endpoint belong to the same tenant.
- **Alternatives:** Application-only ownership checks or single-column foreign keys.
- **Trade-offs:** More explicit schema constraints and indexes, in exchange for database-enforced tenant relationship integrity.

### Retry Jitter

- **Decision:** Apply randomized jitter to exponential retry delays.
- **Why:** Without jitter, deliveries that fail together can also retry together and create another traffic spike.
- **Alternatives:** Fixed delays or deterministic exponential backoff.
- **Trade-offs:** Retry timing is less predictable, but synchronized retry spikes are reduced.

## Related Documentation

- [English README](./README.md)
- [Turkish README](./README.tr.md)
- [English Architecture](./ARCHITECTURE.md)
- [Turkish Architecture](./ARCHITECTURE.tr.md)
- [English Demo Guide](./docs/DEMO.md)
- [Turkish Demo Guide](./docs/DEMO.tr.md)

### API Keys Instead of User Accounts

- **Decision:** Authenticate dashboard and API requests with tenant-scoped API keys. There are no user accounts, passwords or roles.
- **Why:** This keeps the scope focused on webhook delivery and tenant isolation. Keys can be independently labeled and revoked, allowing separate credentials for different operators or integrations.
- **Alternatives:** Email/password accounts with user roles, or a separate dashboard login with API keys reserved for ingestion.
- **Trade-offs:** Lost keys cannot be recovered; another active key must be used to create a replacement. The last active key and the key used for the current request cannot be revoked. There is no per-user audit trail or read-only role.
