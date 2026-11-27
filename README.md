# RelayOps

**A multi-tenant webhook delivery platform built for reliable event delivery.**

RelayOps accepts application events through an authenticated API, routes them to configured webhook endpoints, and processes deliveries asynchronously.

It provides idempotent event ingestion, signed webhook requests, retry handling, dead-letter management, replay, and an operational dashboard.

## Why RelayOps?

Webhook delivery becomes difficult when endpoints become unavailable, requests time out, events are submitted more than once, or multiple tenants share infrastructure.

RelayOps addresses these operational concerns with an explicit delivery lifecycle and tenant-scoped data access.

## Core Capabilities

- **Multi-tenant API:** Tenant-scoped resources and API-key authentication.
- **Idempotent ingestion:** Idempotency keys prevent duplicate event ingestion.
- **Asynchronous delivery:** API and Worker run independently and coordinate through PostgreSQL.
- **Reliable queue processing:** Row-level locking, leases, and fencing protect concurrent workers.
- **Retry and dead-letter handling:** Retryable failures use exponential backoff with jitter; exhausted deliveries enter the Dead Letter Queue (DLQ).
- **Replay:** Dead-letter deliveries can be replayed while preserving previous attempt history.
- **Signed webhooks:** HMAC-SHA256 signatures allow receivers to verify request authenticity.
- **Endpoint protection:** URL validation and resolved-IP checks mitigate SSRF risks.
- **Operational dashboard:** Inspect events, endpoints, deliveries, attempts, and delivery health.
- **Bilingual interface:** English and Turkish localization.

## Architecture at a Glance

```text
Client
  |
  v
Fastify API -------- PostgreSQL -------- Worker
  |                    ^                   |
  |                    |                   v
  +-- Dashboard        +------------ Webhook endpoint
```

The API handles authentication, validation, tenant-scoped operations, and event ingestion.

The Worker independently claims pending deliveries, signs requests, handles retries, and records delivery outcomes.

## Technology Stack

- React
- TypeScript
- Fastify
- PostgreSQL
- Drizzle ORM
- Zod
- Vitest
- pnpm Workspaces

## Local Development

### Requirements

- Node.js >=22 and <27
- pnpm `12.17.0`
- Docker and Docker Compose
- PostgreSQL 17

### Installation

```bash
git clone <repository-url>
cd relayops
pnpm install
cp .env.example .env
```

Generate an encryption key:

```bash
openssl rand -base64 32
```

Set the generated value as `ENDPOINT_ENCRYPTION_KEY` in the root `.env` file.

**The API and Worker must use the same encryption key.**

Build the workspace packages:

```bash
pnpm build
```

Start PostgreSQL:

```bash
docker compose up -d postgres
```

Apply database migrations using your configured database connection:

```bash
set -a
source .env
set +a
pnpm --filter @relayops/db db:migrate
```

### Start the Applications

Run each application in a separate terminal:

**API**

```bash
pnpm --filter @relayops/api dev
```

**Worker**

```bash
pnpm --filter @relayops/worker dev
```

**Web**

```bash
pnpm --filter web dev
```

The API defaults to `http://127.0.0.1:3000`.

The Web development server prints its local URL in the terminal.

### Available Commands

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm lint
pnpm format:check
```

## Demo

The following preview shows RelayOps delivery attempts, retry handling, and eventual successful webhook delivery.

![RelayOps delivery attempts and successful webhook delivery](docs/assets/relayops-deliveries-demo.gif)

The demo walkthrough covers:

1. Authenticated event ingestion.
2. Successful webhook delivery.
3. Retry handling after HTTP 500 responses.
4. Dead Letter Queue transition.
5. Replay of failed deliveries.
6. Preservation of delivery attempt history.

See [docs/DEMO.md](docs/DEMO.md) for the full walkthrough.

[Watch the full product demo](https://github.com/CHIMERA-rgb/relayops/releases/tag/demo-2026-11-27)

## Security

- Tenant-scoped API resource access.
- API-key authentication.
- AES-256-GCM encryption for endpoint secrets.
- HMAC-SHA256 webhook signatures.
- Endpoint URL and resolved-IP validation to mitigate SSRF.
- Redirects are not followed during webhook delivery.

API keys are shown only once when created. Store them securely: lost keys cannot be recovered or displayed again. A replacement must be created using another active API key.

## Current Limitations

- No configurable event-retention policy.
- No circuit-breaker implementation.
- Endpoint encryption uses a single configured key; automated key rotation is not implemented.
- The authenticated tenant rate limit is fixed rather than user-configurable.

## Project Status

RelayOps demonstrates production-oriented engineering concepts through asynchronous processing, multi-tenant API design, webhook security, retry semantics, operational observability, and an end-to-end delivery workflow.

## Related Documentation

- [English README](README.md)
- [Turkish README](README.tr.md)
- [English Architecture](ARCHITECTURE.md)
- [Turkish Architecture](ARCHITECTURE.tr.md)
- [English Demo Guide](docs/DEMO.md)
- [Turkish Demo Guide](docs/DEMO.tr.md)

## Clean Setup Verification

A clean working-tree copy was used to validate the local setup and demo workflow.

Verified:

- Dependency installation with `pnpm install --frozen-lockfile`.
- Environment configuration based on `.env.example`.
- Workspace build with `pnpm build`.
- PostgreSQL startup and database migrations.
- API, worker, web application, and webhook receiver startup.
- API health check and web-to-API proxy health check.
- Successful webhook delivery.
- Failed delivery retries and transition to the dead-letter queue (DLQ).
- Replay of a dead-lettered delivery and subsequent successful delivery.

The validation used an isolated local environment with separate ports and a separate PostgreSQL volume. The demo workspace and endpoint were created manually through the UI because no seed script is currently provided.

**Scope:** This was a validation of a copy of the current working tree, not a fresh Git clone. The copy included uncommitted local changes. Therefore, this result does not verify that the latest project state can be reproduced from a Git repository using `git clone` alone.
