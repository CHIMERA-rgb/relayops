import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  CircleX,
  Radio,
  Timer,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "../i18n/i18n-context";
import { formatPercentage } from "../lib/formatters";
import type {
  DashboardPeriod,
  DashboardMetrics as DashboardMetricsData,
} from "../lib/api-client";
import { MetricCard } from "./metric-card";
import { AnalyticsChart } from "./analytics-chart";

interface DashboardMetricsProps {
  period: DashboardPeriod;
  onPeriodChange: (period: DashboardPeriod) => void;
  metrics: DashboardMetricsData | undefined;
  isLoading: boolean;
  isFetching: boolean;
  dataUpdatedAt: number;
  isError: boolean;
  error: Error | null;
  onRetry: () => void;
}

export function DashboardMetrics({
  period,
  onPeriodChange,
  metrics,
  isLoading,
  isFetching,
  dataUpdatedAt,
  isError,
  error,
  onRetry,
}: DashboardMetricsProps) {
  const { locale, t } = useI18n();

  const hasMetrics = metrics !== undefined;
  const [currentTime, setCurrentTime] = useState(0);

  useEffect(() => {
    if (!hasMetrics || dataUpdatedAt <= 0) return;

    const staleDelay = Math.max(0, dataUpdatedAt + 45_000 - Date.now()) + 1;

    const timeoutId = window.setTimeout(() => {
      setCurrentTime(Date.now());
    }, staleDelay);

    return () => window.clearTimeout(timeoutId);
  }, [dataUpdatedAt, hasMetrics]);

  const isStale =
    isError ||
    (hasMetrics &&
      dataUpdatedAt > 0 &&
      currentTime > 0 &&
      currentTime - dataUpdatedAt > 45_000);

  const syncStatus = isStale
    ? "stale"
    : isFetching || isLoading
      ? "syncing"
      : "live";

  const value = (number: number | undefined) =>
    isLoading ? "—" : (number ?? 0);

  return (
    <div className="dashboard-metrics">
      <div className="dashboard-metrics-heading">
        <div>
          <span className="eyebrow">{t("dashboard.performanceEyebrow")}</span>
          <h2>{t("dashboard.operationalMetrics")}</h2>
          <p>{t("dashboard.metricsDescription")}</p>
        </div>

        <label className="field dashboard-period">
          <span>{t("dashboard.reportingPeriod")}</span>
          <select
            value={period}
            onChange={(event) =>
              onPeriodChange(event.target.value as DashboardPeriod)
            }
          >
            <option value="24h">{t("dashboard.last24Hours")}</option>
            <option value="7d">{t("dashboard.last7Days")}</option>
            <option value="30d">{t("dashboard.last30Days")}</option>
          </select>
        </label>
      </div>

      {isError && !hasMetrics ? (
        <div className="page-error" role="alert">
          <AlertCircle size={22} />
          <div>
            <strong>{t("dashboard.metricsLoadError")}</strong>
            <p>{error?.message ?? t("events.unexpectedError")}</p>
          </div>
          <button className="button button-secondary" onClick={onRetry}>
            {t("common.retry")}
          </button>
        </div>
      ) : (
        <>
          <section className="metrics-grid">
            <MetricCard
              label={t("dashboard.eventsCreated")}
              value={value(metrics?.events.created)}
              detail={t("dashboard.eventsCreatedDetail")}
              icon={Radio}
            />
            <MetricCard
              label={t("dashboard.successRate")}
              value={
                isLoading
                  ? "—"
                  : formatPercentage(
                      metrics?.deliveries.successRate ?? 0,
                      locale,
                    )
              }
              detail={t("dashboard.successRateDetail")}
              icon={CheckCircle2}
            />
            <MetricCard
              label={t("dashboard.successfulDeliveries")}
              value={value(metrics?.deliveries.succeeded)}
              detail={t("dashboard.successfulDeliveriesDetail")}
              icon={Check}
            />
            <MetricCard
              label={t("dashboard.failedDeliveries")}
              value={value(metrics?.deliveries.deadLetter)}
              detail={t("dashboard.failedDeliveriesDetail")}
              icon={CircleX}
            />
          </section>

          <section className="analytics-section">
            <div className="analytics-section-heading">
              <div>
                <h3>{t("dashboard.latencyHeading")}</h3>
                <p>{t("dashboard.latencyDescription")}</p>
              </div>
            </div>
            <div className="analytics-latency-grid">
              <article className="analytics-latency-card">
                <span>{t("dashboard.latencyP50")}</span>
                <strong>
                  {isLoading || metrics?.analytics.latency.p50Ms == null
                    ? "—"
                    : `${new Intl.NumberFormat(locale === "tr" ? "tr-TR" : "en-US", { maximumFractionDigits: 1 }).format(metrics.analytics.latency.p50Ms)} ms`}
                </strong>
                <small>{t("dashboard.latencyP50Detail")}</small>
              </article>
              <article className="analytics-latency-card">
                <span>{t("dashboard.latencyP95")}</span>
                <strong>
                  {isLoading || metrics?.analytics.latency.p95Ms == null
                    ? "—"
                    : `${new Intl.NumberFormat(locale === "tr" ? "tr-TR" : "en-US", { maximumFractionDigits: 1 }).format(metrics.analytics.latency.p95Ms)} ms`}
                </strong>
                <small>{t("dashboard.latencyP95Detail")}</small>
              </article>
              <article className="analytics-latency-card">
                <span>{t("dashboard.latencySamples")}</span>
                <strong>{value(metrics?.analytics.latency.sampleCount)}</strong>
                <small>{t("dashboard.latencySamplesDetail")}</small>
              </article>
            </div>
            <div className="analytics-section-heading analytics-trends-heading">
              <div>
                <h3>{t("dashboard.trendsHeading")}</h3>
                <p>{t("dashboard.trendsDescription")}</p>
              </div>
            </div>
            <div className="analytics-chart-grid">
              <AnalyticsChart
                title={t("dashboard.eventsTrend")}
                points={metrics?.analytics.timeSeries.events ?? []}
                locale={locale}
                tone="events"
              />
              <AnalyticsChart
                title={t("dashboard.succeededAttemptsTrend")}
                points={metrics?.analytics.timeSeries.attempts.succeeded ?? []}
                locale={locale}
                tone="succeeded"
              />
              <AnalyticsChart
                title={t("dashboard.failedAttemptsTrend")}
                points={metrics?.analytics.timeSeries.attempts.failed ?? []}
                locale={locale}
                tone="failed"
              />
              <AnalyticsChart
                title={t("dashboard.retriesTrend")}
                points={metrics?.analytics.timeSeries.retries ?? []}
                locale={locale}
                tone="retries"
              />
            </div>
          </section>

          <section className="queue-panel">
            <div className="queue-panel-heading">
              <div>
                <h3>{t("dashboard.liveDeliveryQueue")}</h3>
                <p>{t("dashboard.queueCurrentState")}</p>
              </div>
              <span
                className={`live-indicator live-indicator--${syncStatus}`}
                role="status"
                aria-live="polite"
              >
                <span className="status-dot" />
                {t(`dashboard.${syncStatus}`)}
              </span>
            </div>

            <div className="queue-metrics">
              <div className="queue-metric">
                <div className="queue-metric-icon pending">
                  <Timer size={19} />
                </div>
                <div>
                  <span>{t("status.pending")}</span>
                  <strong>{value(metrics?.queue.pending)}</strong>
                </div>
              </div>

              <div className="queue-metric">
                <div className="queue-metric-icon processing">
                  <Activity size={19} />
                </div>
                <div>
                  <span>{t("status.processing")}</span>
                  <strong>{value(metrics?.queue.processing)}</strong>
                </div>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
