import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Check,
  Copy,
  KeyRound,
  LoaderCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useI18n } from "../i18n/i18n-context";
import type { Locale } from "../i18n/messages";
import {
  createApiKey,
  getApiKeys,
  getTenant,
  revokeApiKey,
  updateTenant,
} from "../lib/api-client";

function dateLabel(
  value: string | null,
  locale: Locale,
  t: ReturnType<typeof useI18n>["t"],
): string {
  if (!value) return t("common.neverUsed");
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? t("common.invalidDate")
    : date.toLocaleString(locale === "tr" ? "tr-TR" : "en-US", {
        dateStyle: "medium",
        timeStyle: "short",
      });
}

export function SettingsView({ apiKey }: { apiKey: string }) {
  const { locale, setLocale, t } = useI18n();
  const queryClient = useQueryClient();
  const [tenantName, setTenantName] = useState<string | null>(null);
  const [newKeyName, setNewKeyName] = useState("");
  const [createdKey, setCreatedKey] = useState("");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">(
    "idle",
  );

  const tenantQuery = useQuery({
    queryKey: ["tenant"],
    queryFn: ({ signal }) => getTenant(apiKey, signal),
  });

  const keysQuery = useQuery({
    queryKey: ["api-keys"],
    queryFn: ({ signal }) => getApiKeys(apiKey, signal),
  });

  const tenantMutation = useMutation({
    mutationFn: (name: string) => updateTenant(apiKey, { name }),
    onSuccess: (tenant) => {
      queryClient.setQueryData(["tenant"], tenant);
      setTenantName(null);
    },
  });

  const createMutation = useMutation({
    mutationFn: (name: string) => createApiKey(apiKey, { name }),
    onSuccess: async (result) => {
      setCreatedKey(result.apiKey);
      setNewKeyName("");
      setCopyState("idle");
      await queryClient.invalidateQueries({ queryKey: ["api-keys"] });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (keyId: string) => revokeApiKey(apiKey, keyId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["api-keys"] }),
  });

  const currentName = tenantName ?? tenantQuery.data?.name ?? "";
  const activeKeys =
    keysQuery.data?.filter((key) => !key.revokedAt).length ?? 0;
  const revokedKeys =
    keysQuery.data?.filter((key) => Boolean(key.revokedAt)).length ?? 0;
  const latestKey =
    [...(keysQuery.data ?? [])].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    )[0] ?? null;
  const loading = tenantQuery.isLoading || keysQuery.isLoading;
  const error = tenantQuery.error ?? keysQuery.error;

  async function copyKey() {
    try {
      await navigator.clipboard.writeText(createdKey);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  }

  if (loading) {
    return (
      <div className="loading-state">
        <LoaderCircle className="spin" /> {t("settings.loading")}
      </div>
    );
  }

  if (error) {
    return (
      <div className="page-error" role="alert">
        <AlertCircle size={22} />
        <div>
          <strong>{t("settings.loadError")}</strong>
          <p>{error.message}</p>
        </div>
        <button
          className="button button-secondary"
          onClick={() => {
            void tenantQuery.refetch();
            void keysQuery.refetch();
          }}
        >
          {t("common.retry")}
        </button>
      </div>
    );
  }

  return (
    <div className="settings-layout">
      <div className="settings-overview-grid">
        <div className="settings-primary-column">
          <section className="content-panel settings-panel">
            <div className="panel-heading">
              <div>
                <h2>{t("common.language")}</h2>
                <p>{t("settings.languageDescription")}</p>
              </div>
            </div>
            <label className="settings-field">
              <span>{t("common.language")}</span>
              <select
                className="settings-input"
                value={locale}
                onChange={(event) => setLocale(event.target.value as Locale)}
              >
                <option value="en">{t("common.english")}</option>
                <option value="tr">{t("common.turkish")}</option>
              </select>
            </label>
          </section>

          <section className="content-panel settings-panel">
            <div className="panel-heading">
              <div>
                <h2>{t("settings.workspace")}</h2>
                <p>{t("settings.workspaceDescription")}</p>
              </div>
              <ShieldCheck size={20} />
            </div>
            <form
              className="settings-form"
              onSubmit={(event) => {
                event.preventDefault();
                tenantMutation.mutate(currentName.trim());
              }}
            >
              <label className="settings-field">
                <span>{t("settings.workspaceName")}</span>
                <input
                  className="settings-input"
                  value={currentName}
                  maxLength={120}
                  minLength={2}
                  required
                  onChange={(event) => setTenantName(event.target.value)}
                />
              </label>
              {tenantMutation.isError && (
                <p className="inline-error">{tenantMutation.error.message}</p>
              )}
              <div className="settings-form-footer">
                <span className="settings-muted">
                  {t("settings.created")}:{" "}
                  {dateLabel(tenantQuery.data?.createdAt ?? null, locale, t)}
                </span>
                <button
                  className="button button-primary"
                  type="submit"
                  disabled={
                    tenantMutation.isPending ||
                    currentName.trim().length < 2 ||
                    currentName.trim() === tenantQuery.data?.name
                  }
                >
                  {tenantMutation.isPending ? (
                    <LoaderCircle size={15} className="spin" />
                  ) : null}
                  {t("common.save")}
                </button>
              </div>
            </form>
          </section>
        </div>
        <aside className="settings-summary-column">
          <section className="content-panel settings-panel settings-summary-panel">
            <div className="panel-heading">
              <div>
                <h2>{t("settings.workspaceOverview")}</h2>
              </div>
              <ShieldCheck size={20} />
            </div>
            <div className="settings-summary-workspace">
              <strong>{tenantQuery.data?.name ?? "—"}</strong>
              <span className="settings-muted">
                {t("settings.created")}:{" "}
                {dateLabel(tenantQuery.data?.createdAt ?? null, locale, t)}
              </span>
              <span className="settings-muted">
                {t("settings.workspaceUpdated")}:{" "}
                {dateLabel(tenantQuery.data?.updatedAt ?? null, locale, t)}
              </span>
            </div>
          </section>

          <section className="content-panel settings-panel settings-summary-panel">
            <div className="panel-heading">
              <div>
                <h2>{t("settings.apiKeySummary")}</h2>
              </div>
              <KeyRound size={20} />
            </div>
            <div className="settings-summary-stats">
              <div className="settings-summary-stat">
                <strong>{activeKeys}</strong>
                <span>{t("settings.activeKeys")}</span>
              </div>
              <div className="settings-summary-stat">
                <strong>{revokedKeys}</strong>
                <span>{t("settings.revokedKeys")}</span>
              </div>
            </div>
            <div className="settings-summary-latest">
              <span className="settings-muted">{t("settings.latestKey")}</span>
              <strong>{latestKey?.name ?? t("settings.noKeysCreated")}</strong>
              {latestKey && (
                <span className="settings-muted">
                  {dateLabel(latestKey.createdAt, locale, t)}
                </span>
              )}
            </div>
          </section>
        </aside>
      </div>

      <section className="content-panel settings-panel">
        <div className="panel-heading">
          <div>
            <h2>{t("settings.apiKeys")}</h2>
            <p>{t("settings.apiKeysDescription")}</p>
          </div>
          <KeyRound size={20} />
        </div>
        <form
          className="settings-key-form"
          onSubmit={(event) => {
            event.preventDefault();
            createMutation.mutate(newKeyName.trim());
          }}
        >
          <label className="settings-field">
            <span>{t("settings.newKeyName")}</span>
            <input
              className="settings-input"
              placeholder={t("settings.exampleKeyName")}
              value={newKeyName}
              maxLength={80}
              minLength={1}
              required
              onChange={(event) => setNewKeyName(event.target.value)}
            />
          </label>
          <button
            className="button button-primary"
            type="submit"
            disabled={createMutation.isPending || !newKeyName.trim()}
          >
            {createMutation.isPending ? (
              <LoaderCircle size={15} className="spin" />
            ) : (
              <Plus size={16} />
            )}
            {t("settings.createKey")}
          </button>
        </form>

        {createMutation.isError && (
          <p className="inline-error">{createMutation.error.message}</p>
        )}
        {revokeMutation.isError && (
          <p className="inline-error">{revokeMutation.error.message}</p>
        )}

        <div className="settings-key-list">
          {(keysQuery.data ?? []).map((key) => (
            <article className="settings-key-row" key={key.id}>
              <div className="settings-key-main">
                <div className="settings-key-title">
                  <strong>{key.name}</strong>
                  {key.isCurrent && (
                    <span className="settings-tag current">
                      {t("settings.currentSession")}
                    </span>
                  )}
                  {key.revokedAt && (
                    <span className="settings-tag revoked">
                      {t("settings.revoked")}
                    </span>
                  )}
                </div>
                <code>{key.keyPrefix}••••••••</code>
                <span className="settings-muted">
                  {t("settings.created")}: {dateLabel(key.createdAt, locale, t)}
                </span>
                <span className="settings-muted">
                  {t("settings.lastUsed")}:{" "}
                  {dateLabel(key.lastUsedAt, locale, t)}
                </span>
              </div>
              {!key.revokedAt && !key.isCurrent && (
                <button
                  className="button button-danger"
                  type="button"
                  disabled={revokeMutation.isPending || activeKeys <= 1}
                  onClick={() => {
                    if (
                      window.confirm(
                        `${t("settings.revokeConfirm")} "${key.name}"? ${t("settings.irreversible")}`,
                      )
                    ) {
                      revokeMutation.mutate(key.id);
                    }
                  }}
                >
                  <Trash2 size={15} /> {t("settings.revoke")}
                </button>
              )}
            </article>
          ))}
          {keysQuery.data?.length === 0 && (
            <p className="settings-muted">{t("settings.noKeys")}</p>
          )}
        </div>

        <div className="settings-footer">
          <span>
            {activeKeys} {t("settings.activeKeys")}
          </span>
          <button
            className="link-button"
            onClick={() => void keysQuery.refetch()}
            disabled={keysQuery.isFetching}
          >
            <RefreshCw
              size={14}
              className={keysQuery.isFetching ? "spin" : ""}
            />{" "}
            {t("settings.refreshList")}
          </button>
        </div>
      </section>

      {createdKey && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setCreatedKey("");
          }}
        >
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-key-title"
          >
            <div className="modal-header">
              <div>
                <span className="eyebrow">{t("settings.apiKey")}</span>
                <h2 id="new-key-title">{t("settings.keyCreated")}</h2>
              </div>
            </div>
            <div className="secret-notice">
              <AlertCircle size={17} />
              {t("settings.keyShownOnce")}
            </div>
            <code className="secret-value">{createdKey}</code>
            <div className="modal-actions">
              <button
                className="button button-secondary"
                onClick={() => setCreatedKey("")}
              >
                {t("common.close")}
              </button>
              <button
                className="button button-primary"
                onClick={() => void copyKey()}
              >
                {copyState === "copied" ? (
                  <Check size={15} />
                ) : (
                  <Copy size={15} />
                )}
                {copyState === "copied"
                  ? t("common.copied")
                  : t("settings.copyKey")}
              </button>
            </div>
            {copyState === "error" && (
              <p className="inline-error">{t("settings.copyError")}</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
