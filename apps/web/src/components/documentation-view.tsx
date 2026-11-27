import { useState, type ReactNode } from "react";
import { useI18n } from "../i18n/i18n-context";
import {
  Activity,
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Code2,
  KeyRound,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  Webhook,
} from "lucide-react";

function CodeBlock({
  children,
  language = "json",
}: {
  children: string;
  language?: string;
}) {
  return (
    <div className="docs-code">
      <div className="docs-code-header">
        <span>{language}</span>
        <Code2 size={14} />
      </div>
      <pre>
        <code>{children.trim()}</code>
      </pre>
    </div>
  );
}

function Method({
  method,
  path,
  description,
}: {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  description: string;
}) {
  return (
    <div className="docs-method">
      <div className={`docs-method-badge ${method.toLowerCase()}`}>
        {method}
      </div>
      <code>{path}</code>
      <span>{description}</span>
    </div>
  );
}

function DocsSection({
  id,
  number,
  title,
  description,
  children,
}: {
  id: string;
  number: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="docs-section" id={id}>
      <div className="docs-section-heading">
        <span className="docs-section-number">{number}</span>
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
      </div>
      <div className="docs-section-content">{children}</div>
    </section>
  );
}

function DocsCallout({
  children,
  variant = "info",
}: {
  children: ReactNode;
  variant?: "info" | "success" | "warning";
}) {
  const Icon =
    variant === "success"
      ? CheckCircle2
      : variant === "warning"
        ? AlertCircle
        : ShieldCheck;

  return (
    <div className={`docs-callout ${variant}`}>
      <Icon size={17} />
      <div>{children}</div>
    </div>
  );
}

export function DocumentationView({
  activeAnchor,
}: {
  activeAnchor: string | null;
}) {
  const { t } = useI18n();
  const [activeSection, setActiveSection] = useState(activeAnchor ?? "");
  const [previousActiveAnchor, setPreviousActiveAnchor] =
    useState(activeAnchor);

  if (activeAnchor !== previousActiveAnchor) {
    setPreviousActiveAnchor(activeAnchor);
    if (activeAnchor) setActiveSection(activeAnchor);
  }
  const sections = [
    { id: "getting-started", label: t("docs.006"), icon: Activity },
    { id: "authentication", label: t("docs.029"), icon: KeyRound },
    { id: "tenant-settings", label: t("docs.041"), icon: ShieldCheck },
    { id: "events", label: t("docs.063"), icon: Radio },
    { id: "endpoints", label: t("docs.090"), icon: Webhook },
    { id: "deliveries", label: t("docs.128"), icon: Server },
    { id: "dashboard", label: t("docs.171"), icon: BarChart3 },
    { id: "pagination", label: t("docs.200"), icon: RefreshCw },
    { id: "errors", label: t("docs.212"), icon: AlertCircle },
  ];

  return (
    <div className="docs-layout">
      <aside className="docs-sidebar">
        <div className="docs-sidebar-title">{t("docs.001")}</div>

        <nav>
          {sections.map(({ id, label, icon: Icon }) => (
            <a
              href={`#${id}`}
              key={id}
              onClick={() => setActiveSection(id)}
              className={activeSection === id ? "active" : undefined}
              aria-current={activeSection === id ? "location" : undefined}
            >
              <Icon size={16} />
              <span>{label}</span>
            </a>
          ))}
        </nav>
      </aside>

      <div className="docs-main">
        <div className="docs-hero">
          <div className="docs-hero-icon">
            <Code2 size={24} />
          </div>

          <div className="docs-hero-content">
            <span className="eyebrow">{t("docs.003")}</span>
            <h2>{t("docs.004")}</h2>
            <p>{t("docs.005") + " "}</p>

            <div className="docs-hero-meta">
              <span>
                <span className="status-dot online" />
                API v1
              </span>
              <span>JSON</span>
              <span>REST</span>
            </div>
            <a
              className="docs-openapi-link"
              href="/api/openapi.json"
              target="_blank"
              rel="noreferrer"
            >
              {t("docs.250")}
            </a>
          </div>
        </div>

        <DocsSection
          id="getting-started"
          number="01"
          title={t("docs.006")}
          description={t("docs.007")}
        >
          <p className="docs-paragraph">{t("docs.008") + " "}</p>

          <div className="docs-info-grid">
            <div className="docs-info-card">
              <span>{t("docs.009")}</span>
              <code>/v1</code>
            </div>
            <div className="docs-info-card">
              <span>{t("docs.010")}</span>
              <code>application/json</code>
            </div>
            <div className="docs-info-card">
              <span>{t("docs.011")}</span>
              <code>Bearer Token</code>
            </div>
          </div>

          <DocsCallout>
            <p>
              {t("docs.012") + " "}
              <code>/api/v1</code> {t("docs.013")}{" "}
              <code>http://127.0.0.1:3000/v1</code> {t("docs.014") + " "}
              <code>/v1</code> {t("docs.015") + " "}
            </p>
          </DocsCallout>

          <h3>{t("docs.016")}</h3>

          <Method method="GET" path="/health" description={t("docs.017")} />

          <p className="docs-paragraph">
            {t("docs.018") + " "}
            <code>200 OK</code>
            {t("docs.019")} <code>503 Service Unavailable</code>{" "}
            {t("docs.020") + " "}
          </p>

          <h3>{t("docs.021")}</h3>

          <CodeBlock>
            {`{
  "status": "ok",
  "service": "relayops-api",
  "dependencies": {
    "database": "connected"
  },
  "timestamp": "2026-11-08T12:00:00.000Z"
}`}
          </CodeBlock>

          <h3>{t("docs.022")}</h3>

          <CodeBlock>
            {`{
  "status": "unavailable",
  "service": "relayops-api",
  "dependencies": {
    "database": "disconnected"
  },
  "timestamp": "2026-11-08T12:00:00.000Z"
}`}
          </CodeBlock>

          <h3>{t("docs.023")}</h3>

          <Method
            method="POST"
            path="/v1/tenants"
            description={t("docs.024")}
          />

          <p className="docs-paragraph">
            {t("docs.025") + " "}
            <code>name</code> {t("docs.026") + " "}
          </p>

          <CodeBlock language="bash">
            {`curl -X POST http://127.0.0.1:3000/v1/tenants \\
  -H "Content-Type: application/json" \\
  -d '{
    "name": "My Application"
  }'`}
          </CodeBlock>

          <h3>{t("docs.027")}</h3>

          <CodeBlock>
            {`{
  "data": {
    "id": "tenant-uuid",
    "name": "My Application",
    "createdAt": "2026-11-08T12:00:00.000Z",
    "apiKey": "ro_live_your_api_key"
  }
}`}
          </CodeBlock>

          <DocsCallout variant="warning">
            <p>{t("docs.028") + " "}</p>
          </DocsCallout>
        </DocsSection>

        <DocsSection
          id="authentication"
          number="02"
          title={t("docs.029")}
          description={t("docs.030")}
        >
          <p className="docs-paragraph">{t("docs.031") + " "}</p>

          <CodeBlock language="http">
            {`Authorization: Bearer ro_live_your_api_key`}
          </CodeBlock>

          <h3>{t("docs.032")}</h3>

          <p className="docs-paragraph">
            {t("docs.033") + " "}
            <code>ro_live_</code> {t("docs.034") + " "}
          </p>

          <h3>{t("docs.035")}</h3>

          <CodeBlock language="bash">
            {`curl http://127.0.0.1:3000/v1/endpoints \\
  -H "Authorization: Bearer ro_live_your_api_key"`}
          </CodeBlock>

          <DocsCallout variant="warning">
            <p>{t("docs.037") + " "}</p>
          </DocsCallout>

          <h3>{t("docs.038")}</h3>

          <div className="docs-error-list">
            <div>
              <code>401 UNAUTHORIZED</code>
              <span>{t("docs.039") + " "}</span>
            </div>
            <div>
              <code>401 INVALID_API_KEY</code>
              <span>{t("docs.040") + " "}</span>
            </div>
          </div>

          <h3>{t("docs.253")}</h3>
          <p className="docs-paragraph">{t("docs.254") + " "}</p>
          <DocsCallout>
            <p>{t("docs.255") + " "}</p>
          </DocsCallout>
        </DocsSection>

        <DocsSection
          id="tenant-settings"
          number="03"
          title={t("docs.041")}
          description={t("docs.042")}
        >
          <h3>{t("docs.043")}</h3>
          <Method
            method="GET"
            path="/v1/tenants/me"
            description={t("docs.044")}
          />

          <CodeBlock>
            {`{
  "data": {
    "id": "tenant-uuid",
    "name": "My Application",
    "createdAt": "2026-11-09T12:00:00.000Z",
    "updatedAt": "2026-11-09T12:00:00.000Z"
  }
}`}
          </CodeBlock>

          <h3>{t("docs.045")}</h3>
          <Method
            method="PATCH"
            path="/v1/tenants/me"
            description={t("docs.046")}
          />
          <p className="docs-paragraph">{t("docs.047") + " "}</p>

          <CodeBlock>
            {`{
  "name": "Updated Application"
}`}
          </CodeBlock>

          <h3>{t("docs.048")}</h3>
          <Method
            method="GET"
            path="/v1/tenants/me/api-keys"
            description={t("docs.049")}
          />
          <p className="docs-paragraph">{t("docs.050") + " "}</p>

          <CodeBlock>
            {`{
  "data": [
    {
      "id": "api-key-uuid",
      "name": "Production",
      "keyPrefix": "ro_live_",
      "createdAt": "2026-11-09T12:00:00.000Z",
      "lastUsedAt": null,
      "revokedAt": null,
      "isCurrent": true
    }
  ]
}`}
          </CodeBlock>

          <h3>{t("docs.051")}</h3>
          <Method
            method="POST"
            path="/v1/tenants/me/api-keys"
            description={t("docs.052")}
          />
          <p className="docs-paragraph">{t("docs.053") + " "}</p>

          <CodeBlock>
            {`{
  "name": "Production"
}`}
          </CodeBlock>

          <CodeBlock>
            {`{
  "data": {
    "id": "api-key-uuid",
    "name": "Production",
    "keyPrefix": "ro_live_",
    "createdAt": "2026-11-09T12:00:00.000Z",
    "apiKey": "ro_live_generated_token"
  }
}`}
          </CodeBlock>

          <DocsCallout variant="warning">
            <p>{t("docs.054") + " "}</p>
          </DocsCallout>

          <h3>{t("docs.055")}</h3>
          <Method
            method="DELETE"
            path="/v1/tenants/me/api-keys/:keyId"
            description={t("docs.056")}
          />

          <CodeBlock>
            {`{
  "data": {
    "id": "api-key-uuid",
    "revoked": true
  }
}`}
          </CodeBlock>

          <div className="docs-error-list">
            <div>
              <code>400 INVALID_API_KEY_ID</code>
              <span>{t("docs.057")}</span>
            </div>
            <div>
              <code>404 API_KEY_NOT_FOUND</code>
              <span>{t("docs.058")}</span>
            </div>
            <div>
              <code>409 API_KEY_IN_USE</code>
              <span>{t("docs.059") + " "}</span>
            </div>
            <div>
              <code>409 API_KEY_ALREADY_REVOKED</code>
              <span>{t("docs.060")}</span>
            </div>
            <div>
              <code>409 LAST_ACTIVE_API_KEY</code>
              <span>{t("docs.061")}</span>
            </div>
          </div>

          <DocsCallout variant="warning">
            <p>{t("docs.062") + " "}</p>
          </DocsCallout>
        </DocsSection>

        <DocsSection
          id="events"
          number="04"
          title={t("docs.063")}
          description={t("docs.064")}
        >
          <Method method="POST" path="/v1/events" description={t("docs.065")} />

          <p className="docs-paragraph">
            {t("docs.066") + " "}
            <code>type</code> {t("docs.067")} <code>payload</code>{" "}
            {t("docs.068")} <code>Idempotency-Key</code> {t("docs.069") + " "}
          </p>

          <h3>{t("docs.070")}</h3>

          <CodeBlock>
            {`{
  "type": "order.created",
  "payload": {
    "orderId": "ord_12345",
    "amount": 249.90,
    "currency": "TRY"
  }
}`}
          </CodeBlock>

          <h3>{t("docs.071")}</h3>

          <div className="docs-parameter-list">
            <div>
              <code>type</code>
              <span>{t("docs.072")}</span>
            </div>
            <div>
              <code>payload</code>
              <span>{t("docs.073")}</span>
            </div>
            <div>
              <code>Idempotency-Key</code>
              <span>{t("docs.074")}</span>
            </div>
          </div>

          <h3>{t("docs.036")}</h3>

          <CodeBlock language="bash">
            {`curl -X POST http://127.0.0.1:3000/v1/events \\
  -H "Authorization: Bearer ro_live_your_api_key" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: order-created-12345" \\
  -d '{
    "type": "order.created",
    "payload": {
      "orderId": "ord_12345",
      "amount": 249.90,
      "currency": "TRY"
    }
  }'`}
          </CodeBlock>

          <h3>{t("docs.075")}</h3>

          <CodeBlock>
            {`{
  "data": {
    "eventId": "event-uuid",
    "status": "accepted",
    "duplicate": false,
    "deliveriesCreated": 2
  }
}`}
          </CodeBlock>

          <h3>{t("docs.076")}</h3>

          <CodeBlock>
            {`{
  "data": {
    "eventId": "event-uuid",
    "status": "accepted",
    "duplicate": true
  }
}`}
          </CodeBlock>

          <div className="docs-response-grid">
            <div>
              <span className="docs-status-code accepted">202</span>
              <strong>Accepted</strong>
              <p>{t("docs.077") + " "}</p>
            </div>
            <div>
              <span className="docs-status-code success">200</span>
              <strong>{t("docs.078")}</strong>
              <p>{t("docs.079")}</p>
            </div>
            <div>
              <span className="docs-status-code conflict">409</span>
              <strong>{t("docs.080")}</strong>
              <p>{t("docs.081")}</p>
            </div>
          </div>

          <DocsCallout variant="success">
            <p>
              {t("docs.082") + " "}
              <code>Idempotency-Key</code> {t("docs.083")}{" "}
              <code>409 IDEMPOTENCY_KEY_REUSED</code> {t("docs.084") + " "}
            </p>
          </DocsCallout>

          <h3>{t("docs.085")}</h3>

          <Method method="GET" path="/v1/events" description={t("docs.086")} />

          <p className="docs-paragraph">
            {t("docs.087") + " "}
            <code>limit</code> {t("docs.251")} <code>cursor</code>{" "}
            {t("docs.088") + " "}
          </p>

          <CodeBlock language="bash">
            {`curl "http://127.0.0.1:3000/v1/events?limit=25" \\
  -H "Authorization: Bearer ro_live_your_api_key"`}
          </CodeBlock>

          <h3>{t("docs.089")}</h3>

          <CodeBlock>
            {`{
  "data": {
    "items": [
      {
        "id": "event-uuid",
        "type": "order.created",
        "payload": {
          "orderId": "ord_12345"
        },
        "createdAt": "2026-11-08T12:00:00.000Z"
      }
    ],
    "pagination": {
      "limit": 25,
      "hasMore": false,
      "nextCursor": null
    }
  }
}`}
          </CodeBlock>
        </DocsSection>

        <DocsSection
          id="endpoints"
          number="05"
          title={t("docs.090")}
          description={t("docs.091")}
        >
          <h3>{t("docs.092")}</h3>

          <Method
            method="POST"
            path="/v1/endpoints"
            description={t("docs.093")}
          />

          <p className="docs-paragraph">
            <code>name</code> {t("docs.251")} <code>url</code>{" "}
            {t("docs.094") + " "}
            <code>maxAttempts</code> {t("docs.095") + " "}
          </p>

          <div className="docs-parameter-list">
            <div>
              <code>name</code>
              <span>{t("docs.096") + " "}</span>
            </div>
            <div>
              <code>url</code>
              <span>{t("docs.097")}</span>
            </div>
            <div>
              <code>maxAttempts</code>
              <span>{t("docs.098")}</span>
            </div>
          </div>

          <CodeBlock>
            {`{
  "name": "Order Service",
  "url": "https://example.com/webhooks/orders",
  "maxAttempts": 8
}`}
          </CodeBlock>

          <h3>{t("docs.036")}</h3>

          <CodeBlock language="bash">
            {`curl -X POST http://127.0.0.1:3000/v1/endpoints \\
  -H "Authorization: Bearer ro_live_your_api_key" \\
  -H "Content-Type: application/json" \\
  -d '{
    "name": "Order Service",
    "url": "https://example.com/webhooks/orders",
    "maxAttempts": 8
  }'`}
          </CodeBlock>

          <h3>{t("docs.027")}</h3>

          <CodeBlock>
            {`{
  "data": {
    "id": "endpoint-uuid",
    "name": "Order Service",
    "url": "https://example.com/webhooks/orders",
    "status": "active",
    "maxAttempts": 8,
    "createdAt": "2026-11-08T12:00:00.000Z",
    "secret": "generated-signing-secret"
  }
}`}
          </CodeBlock>

          <DocsCallout variant="warning">
            <p>{t("docs.099") + " "}</p>
          </DocsCallout>

          <h3>{t("docs.100")}</h3>

          <p className="docs-paragraph">{t("docs.101") + " "}</p>

          <div className="docs-parameter-list">
            <div>
              <code>Protocol</code>
              <span>{t("docs.102")}</span>
            </div>
            <div>
              <code>Credentials</code>
              <span>{t("docs.103")}</span>
            </div>
            <div>
              <code>Fragment</code>
              <span>{t("docs.104")}</span>
            </div>
            <div>
              <code>Local hosts</code>
              <span>{t("docs.105") + " "}</span>
            </div>
            <div>
              <code>IP addresses</code>
              <span>{t("docs.106")}</span>
            </div>
            <div>
              <code>DNS resolution</code>
              <span>{t("docs.107") + " "}</span>
            </div>
          </div>

          <DocsCallout variant="warning">
            <p>
              {t("docs.108")} <code>400 INVALID_ENDPOINT_URL</code>
              {t("docs.109") + " "}
              <code>503 DNS_UNAVAILABLE</code> {t("docs.084") + " "}
            </p>
          </DocsCallout>

          <h3>{t("docs.110")}</h3>

          <Method
            method="GET"
            path="/v1/endpoints"
            description={t("docs.111")}
          />

          <CodeBlock language="bash">
            {`curl http://127.0.0.1:3000/v1/endpoints \\
  -H "Authorization: Bearer ro_live_your_api_key"`}
          </CodeBlock>

          <h3>{t("docs.112")}</h3>

          <CodeBlock>
            {`{
  "data": [
    {
      "id": "endpoint-uuid",
      "name": "Order Service",
      "url": "https://example.com/webhooks/orders",
      "status": "active",
      "maxAttempts": 8,
      "createdAt": "2026-11-09T12:00:00.000Z",
      "updatedAt": "2026-11-09T12:00:00.000Z"
    }
  ]
}`}
          </CodeBlock>

          <DocsCallout>
            <p>{t("docs.113") + " "}</p>
          </DocsCallout>

          <h3>{t("docs.114")}</h3>

          <Method
            method="PATCH"
            path="/v1/endpoints/:endpointId"
            description={t("docs.115")}
          />

          <CodeBlock>
            {`{
  "name": "Updated Order Service",
  "url": "https://example.com/webhooks/v2/orders"
}`}
          </CodeBlock>

          <p className="docs-paragraph">
            {t("docs.116") + " "}
            <code>name</code> {t("docs.252")} <code>url</code>{" "}
            {t("docs.117") + " "}
          </p>

          <h3>{t("docs.036")}</h3>

          <CodeBlock language="bash">
            {`curl -X PATCH http://127.0.0.1:3000/v1/endpoints/endpoint-uuid \
  -H "Authorization: Bearer ro_live_your_api_key" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Updated Order Service",
    "url": "https://example.com/webhooks/v2/orders"
  }'`}
          </CodeBlock>

          <h3>{t("docs.118")}</h3>

          <CodeBlock>
            {`{
  "data": {
    "id": "endpoint-uuid",
    "name": "Updated Order Service",
    "url": "https://example.com/webhooks/v2/orders",
    "status": "active",
    "maxAttempts": 8,
    "createdAt": "2026-11-09T12:00:00.000Z",
    "updatedAt": "2026-11-09T12:05:00.000Z"
  }
}`}
          </CodeBlock>

          <DocsCallout>
            <p>{t("docs.119") + " "}</p>
          </DocsCallout>

          <h3>{t("docs.120")}</h3>

          <Method
            method="PATCH"
            path="/v1/endpoints/:endpointId/disable"
            description={t("docs.121")}
          />

          <Method
            method="PATCH"
            path="/v1/endpoints/:endpointId/enable"
            description={t("docs.122")}
          />

          <h3>{t("docs.123")}</h3>

          <CodeBlock>
            {`{
  "data": {
    "id": "endpoint-uuid",
    "status": "disabled",
    "updatedAt": "2026-11-09T12:00:00.000Z"
  }
}`}
          </CodeBlock>

          <p className="docs-paragraph">
            <code>/disable</code> {t("docs.124") + " "}
            <code>disabled</code>,<code>/enable</code> {t("docs.125") + " "}
            <code>active</code> {t("docs.126") + " "}
          </p>

          <DocsCallout>
            <p>{t("docs.127") + " "}</p>
          </DocsCallout>
        </DocsSection>

        <DocsSection
          id="deliveries"
          number="06"
          title={t("docs.128")}
          description={t("docs.129")}
        >
          <h3>{t("docs.130")}</h3>

          <Method
            method="GET"
            path="/v1/deliveries"
            description={t("docs.131")}
          />

          <p className="docs-paragraph">{t("docs.132") + " "}</p>

          <div className="docs-parameter-list">
            <div>
              <code>limit</code>
              <span>{t("docs.133") + " "}</span>
            </div>
            <div>
              <code>cursor</code>
              <span>{t("docs.134") + " "}</span>
            </div>
            <div>
              <code>status</code>
              <span>{t("docs.135")}</span>
            </div>
            <div>
              <code>endpointId</code>
              <span>{t("docs.136")}</span>
            </div>
            <div>
              <code>eventId</code>
              <span>{t("docs.137")}</span>
            </div>
          </div>

          <h3>{t("docs.036")}</h3>

          <CodeBlock language="bash">
            {`curl "http://127.0.0.1:3000/v1/deliveries?status=dead_letter&limit=25" \
  -H "Authorization: Bearer ro_live_your_api_key"`}
          </CodeBlock>

          <h3>{t("docs.021")}</h3>

          <CodeBlock>
            {`{
  "data": {
    "items": [
      {
        "id": "delivery-uuid",
        "status": "dead_letter",
        "attemptCount": 8,
        "maxAttempts": 8,
        "availableAt": "2026-11-09T12:00:00.000Z",
        "lastAttemptAt": "2026-11-09T11:59:00.000Z",
        "deliveredAt": null,
        "lastHttpStatus": 500,
        "lastErrorCode": "HTTP_500",
        "lastErrorMessage": "Endpoint returned HTTP 500",
        "createdAt": "2026-11-09T11:00:00.000Z",
        "updatedAt": "2026-11-09T11:59:00.000Z",
        "eventId": "event-uuid",
        "eventType": "order.created",
        "endpointId": "endpoint-uuid",
        "endpointName": "Order Service",
        "endpointUrl": "https://example.com/webhooks/orders",
        "endpointStatus": "active"
      }
    ],
    "pagination": {
      "limit": 25,
      "hasMore": true,
      "nextCursor": "eyJjcmVhdGVkQXQiOiIyMDI2LTExLTA5VDEyOjAwOjAwLjAwMFoiLCJpZCI6ImRlbGl2ZXJ5LXV1aWQifQ"
    }
  }
}`}
          </CodeBlock>

          <DocsCallout>
            <p>
              {t("docs.138") + " "}
              <code>nextCursor</code> {t("docs.139") + " "}
              <code>cursor</code> {t("docs.140")} <code>hasMore</code>{" "}
              {t("docs.141") + " "}
              <code>nextCursor</code> {t("docs.142") + " "}
            </p>
          </DocsCallout>

          <h3>{t("docs.143")}</h3>

          <Method
            method="GET"
            path="/v1/deliveries/:deliveryId"
            description={t("docs.144")}
          />

          <p className="docs-paragraph">{t("docs.145") + " "}</p>

          <h3>{t("docs.021")}</h3>

          <CodeBlock>
            {`{
  "data": {
    "id": "delivery-uuid",
    "status": "succeeded",
    "attemptCount": 2,
    "maxAttempts": 8,
    "availableAt": "2026-11-09T12:00:00.000Z",
    "lastAttemptAt": "2026-11-09T12:00:00.000Z",
    "deliveredAt": "2026-11-09T12:00:01.000Z",
    "lastHttpStatus": 200,
    "lastErrorCode": null,
    "lastErrorMessage": null,
    "createdAt": "2026-11-09T11:58:00.000Z",
    "updatedAt": "2026-11-09T12:00:01.000Z",
    "event": {
      "id": "event-uuid",
      "type": "order.created",
      "payload": {
        "orderId": "ord_12345"
      },
      "createdAt": "2026-11-09T11:58:00.000Z"
    },
    "endpoint": {
      "id": "endpoint-uuid",
      "name": "Order Service",
      "url": "https://example.com/webhooks/orders",
      "status": "active"
    },
    "attempts": [
      {
        "id": "attempt-uuid-2",
        "attemptNumber": 2,
        "status": "succeeded",
        "startedAt": "2026-11-09T12:00:00.000Z",
        "finishedAt": "2026-11-09T12:00:01.000Z",
        "durationMs": 200,
        "httpStatus": 200,
        "errorCode": null,
        "errorMessage": null
      },
      {
        "id": "attempt-uuid-1",
        "attemptNumber": 1,
        "status": "failed",
        "startedAt": "2026-11-09T11:59:00.000Z",
        "finishedAt": "2026-11-09T11:59:01.000Z",
        "durationMs": 1000,
        "httpStatus": 500,
        "errorCode": "HTTP_500",
        "errorMessage": "Endpoint returned HTTP 500"
      }
    ]
  }
}`}
          </CodeBlock>

          <h3>{t("docs.146")}</h3>

          <p className="docs-paragraph">{t("docs.147") + " "}</p>

          <p className="docs-paragraph">{t("docs.148") + " "}</p>

          <DocsCallout>
            <p>
              {t("docs.149") + " "}
              <code>LEASE_EXPIRED</code> {t("docs.152") + " "}
              <code>dead_letter</code> {t("docs.153") + " "}
            </p>
          </DocsCallout>

          <h3>{t("docs.154")}</h3>

          <Method
            method="POST"
            path="/v1/deliveries/:deliveryId/replay"
            description={t("docs.155")}
          />

          <CodeBlock language="bash">
            {`curl -X POST \
  http://127.0.0.1:3000/v1/deliveries/DELIVERY_UUID/replay \
  -H "Authorization: Bearer ro_live_your_api_key"`}
          </CodeBlock>

          <h3>{t("docs.156")}</h3>

          <CodeBlock>
            {`{
  "data": {
    "id": "delivery-uuid",
    "status": "pending",
    "attemptCount": 8,
    "maxAttempts": 16,
    "availableAt": "2026-11-09T12:00:00.000Z"
  }
}`}
          </CodeBlock>

          <DocsCallout variant="warning">
            <p>
              {t("docs.150") + " "}
              <code>dead_letter</code> {t("docs.157") + " "}
              <code>attemptCount</code> {t("docs.158") + " "}
              <code>maxAttempts</code> {t("docs.159") + " "}
            </p>
          </DocsCallout>

          <h3>{t("docs.160")}</h3>

          <div className="docs-parameter-list">
            <div>
              <code>400 INVALID_DELIVERY_ID</code>
              <span>{t("docs.161")}</span>
            </div>
            <div>
              <code>404 DELIVERY_NOT_FOUND</code>
              <span>{t("docs.162") + " "}</span>
            </div>
            <div>
              <code>404 ENDPOINT_NOT_FOUND</code>
              <span>{t("docs.163")}</span>
            </div>
            <div>
              <code>409 DELIVERY_NOT_REPLAYABLE</code>
              <span>{t("docs.164")}</span>
            </div>
            <div>
              <code>409 ENDPOINT_DISABLED</code>
              <span>{t("docs.165")}</span>
            </div>
          </div>

          <h3>{t("docs.166")}</h3>

          <div className="docs-status-list">
            <div>
              <span className="docs-status-dot pending" />
              <code>pending</code>
              <span>{t("docs.167")}</span>
            </div>
            <div>
              <span className="docs-status-dot processing" />
              <code>processing</code>
              <span>{t("docs.168")}</span>
            </div>
            <div>
              <span className="docs-status-dot succeeded" />
              <code>succeeded</code>
              <span>{t("docs.169")}</span>
            </div>
            <div>
              <span className="docs-status-dot dead-letter" />
              <code>dead_letter</code>
              <span>{t("docs.170") + " "}</span>
            </div>
          </div>
        </DocsSection>

        <DocsSection
          id="dashboard"
          number="07"
          title={t("docs.171")}
          description={t("docs.172")}
        >
          <Method
            method="GET"
            path="/v1/dashboard/metrics"
            description={t("docs.173")}
          />

          <p className="docs-paragraph">{t("docs.174") + " "}</p>

          <h3>{t("docs.175")}</h3>

          <div className="docs-parameter-list">
            <div>
              <code>period</code>
              <span>
                {t("docs.176") + " "}
                <code>24h</code>, <code>7d</code> {t("docs.251")}{" "}
                <code>30d</code>
                {t("docs.177") + " "}
                <code>24h</code>.
              </span>
            </div>
          </div>

          <h3>{t("docs.036")}</h3>

          <CodeBlock language="bash">
            {`curl "http://127.0.0.1:3000/v1/dashboard/metrics?period=7d" \\
  -H "Authorization: Bearer ro_live_your_api_key"`}
          </CodeBlock>

          <h3>{t("docs.021")}</h3>

          <CodeBlock>
            {`{
  "data": {
    "period": "7d",
    "generatedAt": "2026-11-08T12:00:00.000Z",
    "endpoints": {
      "total": 12,
      "active": 10,
      "disabled": 2
    },
    "events": {
      "created": 1450
    },
    "deliveries": {
      "succeeded": 1380,
      "deadLetter": 20,
      "successRate": 98.57
    },
    "queue": {
      "pending": 35,
      "processing": 5
    },
    "analytics": {
      "timeSeries": {
        "events": [
          { "timestamp": "2026-11-02T00:00:00.000Z", "count": 210 }
        ],
        "attempts": {
          "succeeded": [
            { "timestamp": "2026-11-02T00:00:00.000Z", "count": 198 }
          ],
          "failed": [
            { "timestamp": "2026-11-02T00:00:00.000Z", "count": 12 }
          ]
        },
        "retries": [
          { "timestamp": "2026-11-02T00:00:00.000Z", "count": 8 }
        ]
      },
      "latency": {
        "p50Ms": 184.5,
        "p95Ms": 920.2,
        "sampleCount": 1380
      }
    }
  }
}`}
          </CodeBlock>

          <h3>{t("docs.178")}</h3>

          <div className="docs-parameter-list">
            <div>
              <code>period</code>
              <span>{t("docs.179")}</span>
            </div>
            <div>
              <code>generatedAt</code>
              <span>{t("docs.180")}</span>
            </div>
            <div>
              <code>endpoints.total</code>
              <span>{t("docs.181")}</span>
            </div>
            <div>
              <code>endpoints.active</code>
              <span>{t("docs.182")}</span>
            </div>
            <div>
              <code>endpoints.disabled</code>
              <span>{t("docs.183")}</span>
            </div>
            <div>
              <code>events.created</code>
              <span>{t("docs.184")}</span>
            </div>
            <div>
              <code>deliveries.succeeded</code>
              <span>{t("docs.185") + " "}</span>
            </div>
            <div>
              <code>deliveries.deadLetter</code>
              <span>{t("docs.186") + " "}</span>
            </div>
            <div>
              <code>deliveries.successRate</code>
              <span>{t("docs.187") + " "}</span>
            </div>
            <div>
              <code>queue.pending</code>
              <span>{t("docs.188")}</span>
            </div>
            <div>
              <code>queue.processing</code>
              <span>{t("docs.189")}</span>
            </div>
            <div>
              <code>analytics.timeSeries.events</code>
              <span>{t("docs.242")}</span>
            </div>
            <div>
              <code>analytics.timeSeries.attempts.succeeded</code>
              <span>{t("docs.243")}</span>
            </div>
            <div>
              <code>analytics.timeSeries.attempts.failed</code>
              <span>{t("docs.244")}</span>
            </div>
            <div>
              <code>analytics.timeSeries.retries</code>
              <span>{t("docs.245")}</span>
            </div>
            <div>
              <code>analytics.latency.p50Ms</code>
              <span>{t("docs.246")}</span>
            </div>
            <div>
              <code>analytics.latency.p95Ms</code>
              <span>{t("docs.247")}</span>
            </div>
            <div>
              <code>analytics.latency.sampleCount</code>
              <span>{t("docs.248")}</span>
            </div>
          </div>

          <DocsCallout>
            <p>
              <code>endpoints</code>
              {t("docs.190") + " "}
              <code>events.created</code> {t("docs.251")}{" "}
              <code>deliveries.succeeded</code> {t("docs.251")}{" "}
              <code>deliveries.deadLetter</code> {t("docs.191") + " "}
              <code>queue.pending</code> {t("docs.251")}{" "}
              <code>queue.processing</code> {t("docs.192") + " "}
            </p>
          </DocsCallout>

          <DocsCallout>
            <p>{t("docs.249")}</p>
          </DocsCallout>

          <h3>{t("docs.193")}</h3>

          <div className="docs-parameter-list">
            <div>
              <code>24h</code>
              <span>{t("docs.194")}</span>
            </div>
            <div>
              <code>7d</code>
              <span>{t("docs.195")}</span>
            </div>
            <div>
              <code>30d</code>
              <span>{t("docs.196")}</span>
            </div>
          </div>

          <h3>{t("docs.197")}</h3>

          <CodeBlock>
            {`{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid dashboard metrics query",
    "details": [
      {
        "code": "invalid_value",
        "values": ["24h", "7d", "30d"],
        "path": ["period"],
        "message": "Invalid option: expected one of \\"24h\\"|\\"7d\\"|\\"30d\\""
      }
    ]
  }
}`}
          </CodeBlock>

          <DocsCallout variant="warning">
            <p>
              <code>period</code> {t("docs.198") + " "}
              <code>400 VALIDATION_ERROR</code> {t("docs.199") + " "}
            </p>
          </DocsCallout>
        </DocsSection>

        <DocsSection
          id="pagination"
          number="08"
          title={t("docs.200")}
          description={t("docs.201")}
        >
          <p className="docs-paragraph">
            {t("docs.202") + " "}
            <code>cursor</code> {t("docs.203")} <code>nextCursor</code>{" "}
            {t("docs.204") + " "}
          </p>

          <h3>{t("docs.205")}</h3>

          <div className="docs-parameter-list">
            <div>
              <code>limit</code>
              <span>{t("docs.206")}</span>
            </div>
            <div>
              <code>cursor</code>
              <span>{t("docs.207")}</span>
            </div>
          </div>

          <h3>{t("docs.035")}</h3>

          <CodeBlock language="bash">
            {`curl "http://127.0.0.1:3000/v1/deliveries?limit=25" \\
  -H "Authorization: Bearer ro_live_your_api_key"`}
          </CodeBlock>

          <h3>{t("docs.208")}</h3>

          <CodeBlock>
            {`{
  "data": {
    "items": [],
    "pagination": {
      "limit": 25,
      "hasMore": true,
      "nextCursor": "opaque-cursor-value"
    }
  }
}`}
          </CodeBlock>

          <h3>{t("docs.209")}</h3>

          <CodeBlock language="bash">
            {`curl "http://127.0.0.1:3000/v1/deliveries?limit=25&cursor=opaque-cursor-value" \\
  -H "Authorization: Bearer ro_live_your_api_key"`}
          </CodeBlock>

          <DocsCallout>
            <p>
              {t("docs.210") + " "}
              <code>hasMore</code> {t("docs.211")}{" "}
              <code>400 INVALID_CURSOR</code> {t("docs.084") + " "}
            </p>
          </DocsCallout>
        </DocsSection>

        <DocsSection
          id="errors"
          number="09"
          title={t("docs.212")}
          description={t("docs.213")}
        >
          <p className="docs-paragraph">
            {t("docs.214") + " "}
            <code> error.code</code> {t("docs.251")} <code>error.message</code>{" "}
            {t("docs.215") + " "}
            <code>details</code> {t("docs.216") + " "}
          </p>

          <div className="docs-error-list">
            <div>
              <code>400 VALIDATION_ERROR</code>
              <span>{t("docs.217")}</span>
            </div>
            <div>
              <code>400 INVALID_IDEMPOTENCY_KEY</code>
              <span>{t("docs.218")}</span>
            </div>
            <div>
              <code>400 INVALID_CURSOR</code>
              <span>{t("docs.219")}</span>
            </div>
            <div>
              <code>400 INVALID_ENDPOINT_ID</code>
              <span>{t("docs.220")}</span>
            </div>
            <div>
              <code>400 INVALID_DELIVERY_ID</code>
              <span>{t("docs.161")}</span>
            </div>
            <div>
              <code>400 INVALID_ENDPOINT_URL</code>
              <span>{t("docs.221") + " "}</span>
            </div>
            <div>
              <code>400 INVALID_API_KEY_ID</code>
              <span>{t("docs.057")}</span>
            </div>
            <div>
              <code>401 UNAUTHORIZED</code>
              <span>{t("docs.039") + " "}</span>
            </div>
            <div>
              <code>401 INVALID_API_KEY</code>
              <span>{t("docs.040") + " "}</span>
            </div>
            <div>
              <code>404 ENDPOINT_NOT_FOUND</code>
              <span>{t("docs.222")}</span>
            </div>
            <div>
              <code>404 DELIVERY_NOT_FOUND</code>
              <span>{t("docs.223")}</span>
            </div>
            <div>
              <code>404 TENANT_NOT_FOUND</code>
              <span>{t("docs.224")}</span>
            </div>
            <div>
              <code>404 API_KEY_NOT_FOUND</code>
              <span>{t("docs.058")}</span>
            </div>
            <div>
              <code>409 IDEMPOTENCY_KEY_REUSED</code>
              <span>{t("docs.225")}</span>
            </div>
            <div>
              <code>409 DELIVERY_NOT_REPLAYABLE</code>
              <span>{t("docs.226")}</span>
            </div>
            <div>
              <code>409 ENDPOINT_DISABLED</code>
              <span>{t("docs.227")}</span>
            </div>
            <div>
              <code>409 API_KEY_IN_USE</code>
              <span>{t("docs.151") + " "}</span>
            </div>
            <div>
              <code>409 API_KEY_ALREADY_REVOKED</code>
              <span>{t("docs.060")}</span>
            </div>
            <div>
              <code>409 LAST_ACTIVE_API_KEY</code>
              <span>{t("docs.061")}</span>
            </div>
            <div>
              <code>503 DNS_UNAVAILABLE</code>
              <span>{t("docs.228") + " "}</span>
            </div>
            <div>
              <code>500 INTERNAL_SERVER_ERROR</code>
              <span>{t("docs.229")}</span>
            </div>
          </div>

          <h3>{t("docs.230")}</h3>

          <CodeBlock>
            {`{
  "error": {
    "code": "IDEMPOTENCY_KEY_REUSED",
    "message": "This idempotency key was already used with a different payload"
  }
}`}
          </CodeBlock>

          <h3>{t("docs.231")}</h3>

          <CodeBlock>
            {`{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": []
  }
}`}
          </CodeBlock>

          <h3>{t("docs.232")}</h3>

          <div className="docs-response-grid">
            <div>
              <span className="docs-status-code success">2xx</span>
              <strong>{t("docs.233")}</strong>
              <p>{t("docs.234")}</p>
            </div>
            <div>
              <span className="docs-status-code conflict">4xx</span>
              <strong>{t("docs.235")}</strong>
              <p>{t("docs.236")}</p>
            </div>
            <div>
              <span className="docs-status-code conflict">5xx</span>
              <strong>{t("docs.237")}</strong>
              <p>{t("docs.238")}</p>
            </div>
          </div>

          <DocsCallout variant="success">
            <p>
              {t("docs.239") + " "}
              <code>409</code> {t("docs.240") + " "}
            </p>
          </DocsCallout>
        </DocsSection>

        <div className="docs-footer">
          <div>
            <strong>RelayOps API v1</strong>
            <span>{t("docs.241")}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
