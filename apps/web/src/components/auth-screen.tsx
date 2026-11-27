import { useCallback, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  LoaderCircle,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { ApiError, authenticateTenant, createTenant } from "../lib/api-client";
import { useI18n } from "../i18n/i18n-context";
import { BrandMark } from "./brand-mark";
import { AuthParticleNetwork } from "./auth-particle-network";
import { ApiStatusIndicator, type ApiStatus } from "./api-status-indicator";

export function AuthScreen({
  onAuthenticated,
}: {
  onAuthenticated: (key: string) => void;
}) {
  const { locale, setLocale, t } = useI18n();
  const [mode, setMode] = useState<"connect" | "create">("connect");
  const [apiKey, setApiKey] = useState("");
  const [tenantName, setTenantName] = useState("");
  const [error, setError] = useState("");
  const [apiStatus, setApiStatus] = useState<ApiStatus>("checking");
  const [showApiKey, setShowApiKey] = useState(false);
  const [createdApiKey, setCreatedApiKey] = useState<string | null>(null);
  const [keyCopied, setKeyCopied] = useState(false);
  const [savedKeyConfirmed, setSavedKeyConfirmed] = useState(false);

  const handleApiStatusChange = useCallback((status: ApiStatus) => {
    setApiStatus(status);
  }, []);

  const connectMutation = useMutation({
    mutationFn: (key: string) => authenticateTenant(key),
    onSuccess: (_, key) => onAuthenticated(key),
    onError: (cause) => {
      if (
        cause instanceof ApiError &&
        (cause.status === 401 ||
          cause.code === "INVALID_API_KEY" ||
          cause.code === "UNAUTHORIZED")
      ) {
        setError(t("auth.keyInvalid"));
        return;
      }

      if (cause instanceof ApiError && cause.status === 503) {
        setError(t("auth.apiDegraded"));
        return;
      }

      setError(t("auth.operationFailed"));
    },
  });

  const createMutation = useMutation({
    mutationFn: createTenant,
    onSuccess: ({ data }) => {
      setCreatedApiKey(data.apiKey);
      setKeyCopied(false);
      setSavedKeyConfirmed(false);
      setError("");
    },
    onError: (cause) => {
      setError(
        cause instanceof ApiError && cause.status === 503
          ? t("auth.apiDegraded")
          : t("auth.operationFailed"),
      );
    },
  });

  const isPending = connectMutation.isPending || createMutation.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (apiStatus === "unreachable") {
      setError(t("auth.apiUnavailable"));
      return;
    }

    if (mode === "create") {
      const name = tenantName.trim();
      if (name.length < 2) return;
      createMutation.mutate(name);
      return;
    }

    const key = apiKey.trim();
    if (!/^ro_live_[A-Za-z0-9_-]{43}$/.test(key)) {
      setError(t("auth.keyInvalid"));
      return;
    }

    connectMutation.mutate(key);
  }

  return (
    <main className="auth-page">
      <AuthParticleNetwork />

      <header className="auth-topbar">
        <div className="auth-topbar-brand">
          <BrandMark size={38} />
          <div className="auth-brand-copy">
            <span className="auth-wordmark">
              relay<span>ops</span>
            </span>
            <span className="auth-tagline">{t("auth.tagline")}</span>
          </div>
        </div>

        <div className="auth-topbar-actions">
          <span className="auth-product-badge">
            <span className="auth-status-dot" />
            {t("auth.productBadge")}
          </span>
          <div className="auth-language-switch" aria-label={t("auth.language")}>
            <button
              type="button"
              className={locale === "en" ? "active" : ""}
              aria-pressed={locale === "en"}
              onClick={() => setLocale("en")}
            >
              EN
            </button>
            <button
              type="button"
              className={locale === "tr" ? "active" : ""}
              aria-pressed={locale === "tr"}
              onClick={() => setLocale("tr")}
            >
              TR
            </button>
          </div>
        </div>
      </header>

      <div className="auth-layout">
        <section className="auth-intro">
          <div className="auth-intro-copy">
            <span className="auth-eyebrow">
              <span className="auth-eyebrow-line" />
              {t("auth.eyebrow")}
            </span>
            <h1>{t("auth.heroTitle")}</h1>
            <p className="auth-hero-description">{t("auth.heroDescription")}</p>
          </div>

          <div className="auth-pillars">
            <article className="auth-pillar">
              <span className="auth-pillar-icon">
                <ShieldCheck size={18} />
              </span>
              <div>
                <h2>{t("auth.secureTitle")}</h2>
                <p>{t("auth.secureDescription")}</p>
              </div>
            </article>
            <article className="auth-pillar">
              <span className="auth-pillar-icon">
                <Zap size={18} />
              </span>
              <div>
                <h2>{t("auth.resilientTitle")}</h2>
                <p>{t("auth.resilientDescription")}</p>
              </div>
            </article>
            <article className="auth-pillar">
              <span className="auth-pillar-icon">
                <CheckCircle2 size={18} />
              </span>
              <div>
                <h2>{t("auth.observableTitle")}</h2>
                <p>{t("auth.observableDescription")}</p>
              </div>
            </article>
          </div>

          <div className="auth-flow">
            <div className="auth-flow-heading">
              <span>{t("auth.flowTitle")}</span>
            </div>
            <div className="auth-flow-steps">
              {[
                t("auth.flowEvent"),
                t("auth.flowQueue"),
                t("auth.flowWorker"),
                t("auth.flowEndpoint"),
              ].map((step, index) => (
                <div className="auth-flow-step" key={step}>
                  <span className="auth-flow-node">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span>{step}</span>
                  {index < 3 && (
                    <ArrowRight className="auth-flow-arrow" size={14} />
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="auth-panel">
          <ApiStatusIndicator onStatusChange={handleApiStatusChange} />
          {apiStatus === "unreachable" && (
            <p className="auth-api-status-hint">{t("auth.apiUnavailable")}</p>
          )}
          {apiStatus === "degraded" && (
            <p className="auth-api-status-hint">{t("auth.apiDegraded")}</p>
          )}
          <div className="auth-card">
            <div className="auth-card-heading">
              <h2>{t("auth.heading")}</h2>
              <p>{t("auth.description")}</p>
            </div>

            {createdApiKey ? (
              <div className="auth-created-key">
                <h3>{t("auth.createdKeyTitle")}</h3>
                <p>{t("auth.createdKeyHint")}</p>
                <input
                  className="auth-created-key-input"
                  value={createdApiKey}
                  readOnly
                  autoComplete="off"
                  aria-label={t("auth.tenantApiKey")}
                  onFocus={(event) => event.currentTarget.select()}
                />
                <button
                  type="button"
                  className="button button-secondary auth-copy-key"
                  onClick={() => {
                    void navigator.clipboard.writeText(createdApiKey).then(
                      () => setKeyCopied(true),
                      () => {
                        setKeyCopied(false);
                        setError(t("auth.copyFailed"));
                      },
                    );
                  }}
                >
                  {keyCopied ? <Check size={16} /> : <Copy size={16} />}
                  {keyCopied ? t("auth.keyCopied") : t("auth.copyKey")}
                </button>
                <label className="auth-key-confirm">
                  <input
                    type="checkbox"
                    checked={savedKeyConfirmed}
                    onChange={(event) =>
                      setSavedKeyConfirmed(event.target.checked)
                    }
                  />
                  <span>{t("auth.keySavedConfirmation")}</span>
                </label>
                <button
                  type="button"
                  className="button button-primary auth-submit"
                  disabled={!savedKeyConfirmed}
                  onClick={() => onAuthenticated(createdApiKey)}
                >
                  <Check size={17} />
                  {t("auth.continueToWorkspace")}
                </button>
                {error && (
                  <div className="form-error" role="alert">
                    {error}
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="auth-tabs">
                  <button
                    type="button"
                    className={
                      mode === "connect" ? "auth-tab active" : "auth-tab"
                    }
                    onClick={() => {
                      setMode("connect");
                      setError("");
                    }}
                  >
                    {t("auth.connectTab")}
                  </button>
                  <button
                    type="button"
                    className={
                      mode === "create" ? "auth-tab active" : "auth-tab"
                    }
                    onClick={() => {
                      setMode("create");
                      setError("");
                    }}
                  >
                    {t("auth.createTab")}
                  </button>
                </div>

                <form className="auth-form" onSubmit={submit}>
                  {mode === "connect" ? (
                    <label className="field">
                      <span>{t("auth.tenantApiKey")}</span>
                      <div className="auth-key-input-wrap">
                        <input
                          type={showApiKey ? "text" : "password"}
                          value={apiKey}
                          onChange={(event) =>
                            setApiKey(event.target.value.trim())
                          }
                          placeholder="ro_live_..."
                          autoComplete="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          required
                        />
                        <button
                          type="button"
                          className="auth-key-visibility"
                          aria-label={
                            showApiKey ? t("auth.hideKey") : t("auth.showKey")
                          }
                          aria-pressed={showApiKey}
                          onClick={() => setShowApiKey((visible) => !visible)}
                        >
                          {showApiKey ? (
                            <EyeOff size={17} />
                          ) : (
                            <Eye size={17} />
                          )}
                        </button>
                      </div>
                      <small>{t("auth.existingKeyHint")}</small>
                    </label>
                  ) : (
                    <label className="field">
                      <span>{t("auth.workspaceName")}</span>
                      <input
                        value={tenantName}
                        onChange={(event) => setTenantName(event.target.value)}
                        placeholder={t("auth.workspacePlaceholder")}
                        minLength={2}
                        maxLength={120}
                        autoFocus
                        required
                      />
                      <small>{t("auth.createHint")}</small>
                    </label>
                  )}

                  {error && (
                    <div className="form-error" role="alert" aria-live="polite">
                      <AlertCircle size={16} />
                      {error}
                    </div>
                  )}

                  <button
                    className="button button-primary auth-submit"
                    type="submit"
                    disabled={
                      isPending ||
                      (mode === "connect" ? !apiKey.trim() : !tenantName.trim())
                    }
                  >
                    {isPending ? (
                      <LoaderCircle size={17} className="spin" />
                    ) : (
                      <Zap size={17} />
                    )}
                    {mode === "create"
                      ? t("auth.createWorkspace")
                      : t("auth.connect")}
                  </button>
                </form>

                <div className="auth-footer">
                  <ShieldCheck size={15} />
                  {t("auth.sessionNotice")}
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      <footer className="auth-bottom">
        <div className="auth-capabilities">
          <span>{t("auth.capabilityTenant")}</span>
          <span>{t("auth.capabilityHmac")}</span>
          <span>{t("auth.capabilityRetry")}</span>
          <span>{t("auth.capabilityDlq")}</span>
        </div>
        <span className="auth-version">
          RELAYOPS <span>•</span> {t("auth.environment")}
        </span>
      </footer>
    </main>
  );
}
