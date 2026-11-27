import {
  Activity,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Eye,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import { useI18n } from "../i18n/i18n-context";
import { formatDate } from "../lib/formatters";
import type { Delivery, DeliveryStatus, Endpoint } from "../lib/api-client";
import { DeliveryStatusBadge } from "./status-badges";

export type DeliveryFilter = "all" | DeliveryStatus;

interface DeliveriesViewProps {
  deliveries: Delivery[];
  endpoints: Endpoint[];
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error: Error | null;
  statusFilter: DeliveryFilter;
  endpointFilter: string;
  onStatusChange: (value: DeliveryFilter) => void;
  onEndpointChange: (value: string) => void;
  hasMore: boolean;
  hasPrevious: boolean;
  onRefresh: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSelect: (id: string) => void;
}

export function DeliveriesView({
  deliveries,
  endpoints,
  isLoading,
  isFetching,
  isError,
  error,
  statusFilter,
  endpointFilter,
  onStatusChange,
  onEndpointChange,
  hasMore,
  hasPrevious,
  onRefresh,
  onNext,
  onPrevious,
  onSelect,
}: DeliveriesViewProps) {
  const { locale, t } = useI18n();

  return (
    <section className="content-panel">
      <div className="panel-heading">
        <div>
          <h2>{t("deliveries.title")}</h2>
          <p>{t("deliveries.description")}</p>
        </div>
        <div className="heading-actions">
          <span className="count-label">
            {deliveries.length} {t("deliveries.records")}
          </span>
          <button
            className="button button-secondary"
            onClick={onRefresh}
            disabled={isFetching}
          >
            <RefreshCw size={15} className={isFetching ? "spin" : ""} />
            {t("deliveries.refresh")}
          </button>
        </div>
      </div>

      <div className="delivery-toolbar">
        <label className="field delivery-filter">
          <span>{t("deliveries.filterStatus")}</span>
          <select
            value={statusFilter}
            onChange={(event) =>
              onStatusChange(event.target.value as DeliveryFilter)
            }
          >
            <option value="all">{t("deliveries.allStatuses")}</option>
            <option value="pending">{t("status.pending")}</option>
            <option value="processing">{t("status.processing")}</option>
            <option value="succeeded">{t("status.succeeded")}</option>
            <option value="dead_letter">{t("status.deadLetter")}</option>
          </select>
        </label>

        <label className="field delivery-filter">
          <span>{t("tables.endpoint")}</span>
          <select
            value={endpointFilter}
            onChange={(event) => onEndpointChange(event.target.value)}
          >
            <option value="all">{t("deliveries.allEndpoints")}</option>
            {endpoints.map((endpoint) => (
              <option key={endpoint.id} value={endpoint.id}>
                {endpoint.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {isLoading ? (
        <div className="loading-state">
          <LoaderCircle className="spin" />
          {t("deliveries.loading")}
        </div>
      ) : isError ? (
        <div className="page-error event-error" role="alert">
          <AlertCircle size={22} />
          <div>
            <strong>{t("deliveries.loadError")}</strong>
            <p>{error?.message ?? t("deliveries.unexpectedError")}</p>
          </div>
          <button className="button button-secondary" onClick={onRefresh}>
            {t("common.retry")}
          </button>
        </div>
      ) : deliveries.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <Activity size={25} />
          </div>
          <h3>{t("deliveries.emptyTitle")}</h3>
          <p>{t("deliveries.emptyDescription")}</p>
        </div>
      ) : (
        <>
          <div className="table-wrapper">
            <table className="data-table delivery-table">
              <thead>
                <tr>
                  <th>{t("tables.status").toUpperCase()}</th>
                  <th>{t("tables.event").toUpperCase()}</th>
                  <th>{t("tables.endpoint").toUpperCase()}</th>
                  <th>{t("deliveries.attempts")}</th>
                  <th>{t("tables.http")}</th>
                  <th>{t("tables.created").toUpperCase()}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {deliveries.map((delivery) => (
                  <tr key={delivery.id}>
                    <td>
                      <DeliveryStatusBadge status={delivery.status} />
                    </td>
                    <td>
                      <div className="delivery-primary">
                        <strong>{delivery.eventType}</strong>
                        <div className="copyable-value">
                          <code data-tooltip={delivery.eventId}>
                            {delivery.eventId.slice(0, 8)}…
                          </code>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="delivery-primary">
                        <strong>{delivery.endpointName}</strong>
                        <div className="copyable-value">
                          <span data-tooltip={delivery.endpointUrl}>
                            {delivery.endpointUrl}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="delivery-attempt-count">
                      {delivery.attemptCount} / {delivery.maxAttempts}
                    </td>
                    <td>{delivery.lastHttpStatus ?? "—"}</td>
                    <td className="date-cell">
                      {formatDate(delivery.createdAt, locale)}
                    </td>
                    <td>
                      <button
                        className="text-action"
                        onClick={() => onSelect(delivery.id)}
                      >
                        <Eye size={15} />
                        {t("deliveries.details")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="event-pagination">
            <span>
              {hasPrevious
                ? t("deliveries.previousPage")
                : t("deliveries.firstPage")}
            </span>
            <div className="heading-actions">
              <button
                className="button button-secondary"
                onClick={onPrevious}
                disabled={!hasPrevious || isFetching}
              >
                <ChevronLeft size={16} />
                {t("deliveries.previous")}
              </button>
              <button
                className="button button-secondary"
                onClick={onNext}
                disabled={!hasMore || isFetching}
              >
                {t("deliveries.next")}
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
