import { ArrowUpRight, Clock3, RefreshCw } from "lucide-react";
import { useI18n } from "../i18n/i18n-context";
import type { Delivery } from "../lib/api-client";
import { DeliveryStatusBadge } from "./status-badges";

interface RecentDeliveriesProps {
  deliveries: Delivery[];
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  onRetry: () => void;
  onViewAll: () => void;
  onSelect: (deliveryId: string) => void;
}

function formatRelativeTime(value: string, locale: string): string {
  const timestamp = new Date(value).getTime();

  if (!Number.isFinite(timestamp)) {
    return locale === "tr" ? "Geçersiz tarih" : "Invalid date";
  }

  const seconds = Math.round((timestamp - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat(
    locale === "tr" ? "tr-TR" : "en-US",
    { numeric: "auto" },
  );

  const units: Array<[number, Intl.RelativeTimeFormatUnit]> = [
    [60, "second"],
    [60, "minute"],
    [24, "hour"],
    [7, "day"],
    [4.345, "week"],
    [12, "month"],
    [Number.POSITIVE_INFINITY, "year"],
  ];

  let valueToFormat = seconds;
  let unit: Intl.RelativeTimeFormatUnit = "second";

  for (const [threshold, nextUnit] of units) {
    if (Math.abs(valueToFormat) < threshold) {
      unit = nextUnit;
      break;
    }

    valueToFormat /= threshold;
    unit = nextUnit;
  }

  return formatter.format(Math.round(valueToFormat), unit);
}

export function RecentDeliveries({
  deliveries,
  isLoading,
  isError,
  error,
  onRetry,
  onViewAll,
  onSelect,
}: RecentDeliveriesProps) {
  const { locale, t } = useI18n();

  return (
    <section className="recent-deliveries content-panel">
      <div className="panel-heading">
        <div>
          <h2>{t("dashboard.recentDeliveries")}</h2>
          <p>{t("dashboard.recentDeliveriesDescription")}</p>
        </div>

        <button className="link-button" onClick={onViewAll}>
          {t("dashboard.viewAll")}
          <ArrowUpRight size={15} />
        </button>
      </div>

      {isLoading ? (
        <div className="loading-state">
          <RefreshCw size={18} className="spin" />
          <span>{t("dashboard.recentDeliveriesLoading")}</span>
        </div>
      ) : isError && deliveries.length === 0 ? (
        <div className="recent-deliveries-error" role="alert">
          <div>
            <strong>{t("dashboard.recentDeliveriesError")}</strong>
            <p>{error?.message ?? t("events.unexpectedError")}</p>
          </div>
          <button className="button button-secondary" onClick={onRetry}>
            {t("common.retry")}
          </button>
        </div>
      ) : deliveries.length === 0 ? (
        <div className="recent-deliveries-empty">
          <Clock3 size={20} />
          <span>{t("dashboard.recentDeliveriesEmpty")}</span>
        </div>
      ) : (
        <div className="recent-deliveries-list">
          {deliveries.map((delivery) => (
            <button
              className="recent-delivery-row"
              key={delivery.id}
              onClick={() => onSelect(delivery.id)}
              type="button"
            >
              <div className="recent-delivery-main">
                <strong>{delivery.endpointName}</strong>
                <span>{delivery.eventType}</span>
              </div>

              <div className="recent-delivery-meta">
                <span className="recent-delivery-status-slot">
                  <DeliveryStatusBadge status={delivery.status} />
                </span>
                <span
                  className="recent-delivery-http"
                  aria-hidden={delivery.lastHttpStatus === null}
                >
                  {delivery.lastHttpStatus !== null
                    ? `HTTP ${delivery.lastHttpStatus}`
                    : ""}
                </span>
                <time dateTime={delivery.lastAttemptAt ?? delivery.createdAt}>
                  {formatRelativeTime(
                    delivery.lastAttemptAt ?? delivery.createdAt,
                    locale,
                  )}
                </time>
                <ArrowUpRight size={15} className="recent-delivery-arrow" />
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
