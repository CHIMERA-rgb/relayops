import {
  AlertCircle,
  Clock,
  ExternalLink,
  LoaderCircle,
  Radio,
  RefreshCw,
  X,
} from "lucide-react";
import { useI18n } from "../i18n/i18n-context";
import { formatDate, formatDuration, formatJson } from "../lib/formatters";
import type { DeliveryDetail } from "../lib/api-client";
import { AttemptStatusBadge, DeliveryStatusBadge } from "./status-badges";
import { CopyButton } from "./copy-button";

interface DeliveryDetailModalProps {
  delivery: DeliveryDetail | undefined;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  onClose: () => void;
  onRetry: () => void;
  onReplay: (delivery: DeliveryDetail) => void;
  isReplaying: boolean;
  replayError: string | null;
}

export function DeliveryDetailModal({
  delivery,
  isLoading,
  isError,
  error,
  onClose,
  onRetry,
  onReplay,
  isReplaying,
  replayError,
}: DeliveryDetailModalProps) {
  const { locale, t } = useI18n();

  const canReplay =
    delivery?.status === "dead_letter" && delivery.endpoint.status === "active";

  const isRetryInProgress =
    delivery?.status === "pending" || delivery?.status === "processing";

  const nextEligibleTime = (() => {
    if (!delivery) return "—";

    switch (delivery.status) {
      case "pending":
        return formatDate(delivery.availableAt, locale);
      case "processing":
        return t("deliveryDetail.processing");
      case "succeeded":
        return t("deliveryDetail.completed");
      case "dead_letter":
        return t("deliveryDetail.retryLimitExhausted");
    }
  })();

  const deliveryExport = delivery
    ? {
        delivery: {
          id: delivery.id,
          status: delivery.status,
          attemptCount: delivery.attemptCount,
          maxAttempts: delivery.maxAttempts,
          availableAt: delivery.availableAt,
          lastAttemptAt: delivery.lastAttemptAt,
          deliveredAt: delivery.deliveredAt,
          lastHttpStatus: delivery.lastHttpStatus,
          lastErrorCode: delivery.lastErrorCode,
          lastErrorMessage: delivery.lastErrorMessage,
          createdAt: delivery.createdAt,
          updatedAt: delivery.updatedAt,
        },
        event: {
          id: delivery.event.id,
          type: delivery.event.type,
          payload: delivery.event.payload,
          createdAt: delivery.event.createdAt,
        },
        endpoint: {
          id: delivery.endpoint.id,
          name: delivery.endpoint.name,
          url: delivery.endpoint.url,
          status: delivery.endpoint.status,
        },
        attempts: delivery.attempts.map((attempt) => ({
          id: attempt.id,
          attemptNumber: attempt.attemptNumber,
          status: attempt.status,
          startedAt: attempt.startedAt,
          finishedAt: attempt.finishedAt,
          durationMs: attempt.durationMs,
          httpStatus: attempt.httpStatus,
          errorCode: attempt.errorCode,
          errorMessage: attempt.errorMessage,
        })),
      }
    : null;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isReplaying) onClose();
      }}
    >
      <section
        className="modal delivery-detail-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delivery-detail-title"
      >
        <div className="modal-header">
          <div>
            <span className="eyebrow">{t("deliveryDetail.inspection")}</span>
            <h2 id="delivery-detail-title">{t("deliveryDetail.title")}</h2>
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label={t("deliveryDetail.close")}
            disabled={isReplaying}
          >
            <X size={19} />
          </button>
        </div>

        {isLoading ? (
          <div className="loading-state">
            <LoaderCircle className="spin" />
            {t("deliveryDetail.loading")}
          </div>
        ) : isError || !delivery ? (
          <div className="page-error" role="alert">
            <AlertCircle size={22} />
            <div>
              <strong>{t("deliveryDetail.loadError")}</strong>
              <p>{error?.message ?? t("deliveryDetail.notFound")}</p>
            </div>
            <button className="button button-secondary" onClick={onRetry}>
              {t("common.retry")}
            </button>
          </div>
        ) : (
          <div className="delivery-detail-content">
            <div className="delivery-detail-heading">
              <div>
                <DeliveryStatusBadge status={delivery.status} />
                <h3>{delivery.event.type}</h3>
                <div className="copyable-value">
                  <code>{delivery.id}</code>
                  <CopyButton value={delivery.id} />
                </div>
              </div>
              <div className="delivery-detail-attempts">
                <span>{t("deliveryDetail.attempts")}</span>
                <strong>
                  {delivery.attemptCount} / {delivery.maxAttempts}
                </strong>
              </div>
            </div>

            <div className="delivery-detail-grid">
              <div className="delivery-info-card">
                <span>{t("tables.endpoint").toUpperCase()}</span>
                <strong>{delivery.endpoint.name}</strong>
                <div className="copyable-value">
                  <a
                    href={delivery.endpoint.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {delivery.endpoint.url}
                    <ExternalLink size={12} />
                  </a>
                  <CopyButton value={delivery.endpoint.url} />
                </div>
                <small>
                  {t("deliveryDetail.statusLabel")}
                  {delivery.endpoint.status === "active"
                    ? t("endpoints.active")
                    : t("endpoints.disabled")}
                </small>
              </div>

              <div className="delivery-info-card">
                <span>{t("deliveryDetail.timeline")}</span>
                <strong>{t("deliveryDetail.created")}</strong>
                <small>{formatDate(delivery.createdAt, locale)}</small>

                <strong>{t("deliveryDetail.lastAttempt")}</strong>
                <small>
                  {delivery.lastAttemptAt
                    ? formatDate(delivery.lastAttemptAt, locale)
                    : t("deliveryDetail.notAttempted")}
                </small>

                <strong>{t("deliveryDetail.nextEligible")}</strong>
                <small>{nextEligibleTime}</small>
              </div>
            </div>

            {(delivery.lastErrorMessage ||
              delivery.lastErrorCode ||
              delivery.lastHttpStatus !== null) && (
              <div className="delivery-error-card">
                <div className="delivery-section-title">
                  <AlertCircle size={16} />
                  <h3>
                    {isRetryInProgress
                      ? t("deliveryDetail.previousAttemptError")
                      : delivery.status === "dead_letter"
                        ? t("deliveryDetail.lastDeliveryError")
                        : t("deliveryDetail.lastDeliveryResult")}
                  </h3>
                  {delivery.lastHttpStatus !== null && (
                    <CopyButton value={`HTTP ${delivery.lastHttpStatus}`} />
                  )}
                </div>

                {isRetryInProgress && (
                  <p className="delivery-error-context">
                    {delivery.status === "pending"
                      ? t("deliveryDetail.pendingContext")
                      : t("deliveryDetail.processingContext")}
                  </p>
                )}

                <div className="delivery-error-meta">
                  {delivery.lastHttpStatus !== null && (
                    <div className="copyable-value delivery-error-status">
                      <span>HTTP {delivery.lastHttpStatus}</span>
                    </div>
                  )}
                  {delivery.lastErrorCode &&
                    delivery.lastErrorCode
                      .replace(/[\s_-]/g, "")
                      .toUpperCase() !== `HTTP${delivery.lastHttpStatus}` && (
                      <div className="copyable-value">
                        <code>{delivery.lastErrorCode}</code>
                        <CopyButton value={delivery.lastErrorCode} />
                      </div>
                    )}
                </div>
                {delivery.lastErrorMessage && (
                  <div className="copyable-value">
                    <span>{delivery.lastErrorMessage}</span>
                    <CopyButton value={delivery.lastErrorMessage} />
                  </div>
                )}
              </div>
            )}

            <div className="delivery-detail-section">
              <div className="delivery-section-title">
                <Radio size={16} />
                <h3>{t("deliveryDetail.eventPayload")}</h3>
              </div>
              <div className="delivery-payload-copy">
                <CopyButton value={formatJson(delivery.event.payload)} />
              </div>
              <pre className="delivery-json">
                {formatJson(delivery.event.payload)}
              </pre>
            </div>

            <div className="delivery-detail-section">
              <div className="delivery-section-title">
                <Clock size={16} />
                <h3>{t("deliveryDetail.attemptHistory")}</h3>
                <span className="count-label">
                  {delivery.attempts.length} {t("deliveryDetail.records")}
                </span>
              </div>

              {delivery.attempts.length === 0 ? (
                <div className="delivery-no-attempts">
                  {t("deliveryDetail.noAttempts")}
                </div>
              ) : (
                <div className="table-wrapper">
                  <table className="data-table attempt-table">
                    <thead>
                      <tr>
                        <th>{t("deliveryDetail.attempt")}</th>
                        <th>{t("tables.status").toUpperCase()}</th>
                        <th>HTTP</th>
                        <th>{t("deliveryDetail.duration")}</th>
                        <th>{t("deliveryDetail.started")}</th>
                        <th>{t("deliveryDetail.error")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {delivery.attempts.map((attempt) => (
                        <tr key={attempt.id}>
                          <td>#{attempt.attemptNumber}</td>
                          <td>
                            <AttemptStatusBadge status={attempt.status} />
                          </td>
                          <td>{attempt.httpStatus ?? "—"}</td>
                          <td>{formatDuration(attempt.durationMs, locale)}</td>
                          <td className="date-cell">
                            {formatDate(attempt.startedAt, locale)}
                          </td>
                          <td>
                            <div className="copyable-value">
                              <span
                                className="attempt-error"
                                data-tooltip={attempt.errorMessage ?? undefined}
                              >
                                {attempt.errorCode ??
                                  attempt.errorMessage ??
                                  "—"}
                              </span>
                              {(attempt.errorCode || attempt.errorMessage) && (
                                <CopyButton
                                  value={
                                    attempt.errorCode ??
                                    attempt.errorMessage ??
                                    ""
                                  }
                                />
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="modal-actions">
          {deliveryExport && (
            <CopyButton
              value={JSON.stringify(deliveryExport, null, 2)}
              label={t("common.copyJson")}
              showLabel
            />
          )}
          {canReplay && delivery && (
            <button
              className="button button-primary"
              onClick={() => onReplay(delivery)}
              disabled={isReplaying}
            >
              {isReplaying ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <RefreshCw size={16} />
              )}
              {isReplaying
                ? t("deliveryDetail.queueing")
                : t("deliveryDetail.replay")}
            </button>
          )}
        </div>

        {replayError && (
          <div className="inline-error" role="alert">
            <AlertCircle size={15} />
            {replayError}
          </div>
        )}

        {delivery?.status === "dead_letter" &&
          delivery.endpoint.status !== "active" && (
            <div className="inline-error" role="status">
              <AlertCircle size={15} />
              {t("deliveryDetail.cannotReplayDisabled")}
            </div>
          )}
      </section>
    </div>
  );
}
