import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useI18n } from "../i18n/i18n-context";
import {
  API_HEALTH_TIMEOUT_MS,
  fetchApiHealth,
  type ApiHealthStatus,
} from "../lib/api-health";

export type ApiStatus = "checking" | ApiHealthStatus;

interface HealthCheckResult {
  status: ApiStatus;
  checkedAt: Date | null;
  latencyMs: number | null;
}

const POLL_INTERVAL_MS = 30_000;

export function ApiStatusIndicator({
  onStatusChange,
}: {
  onStatusChange?: (status: ApiStatus) => void;
}) {
  const { locale, t } = useI18n();
  const [result, setResult] = useState<HealthCheckResult>({
    status: "checking",
    checkedAt: null,
    latencyMs: null,
  });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const requestControllerRef = useRef<AbortController | null>(null);
  const requestSequenceRef = useRef(0);

  const checkHealth = useCallback(async () => {
    if (document.visibilityState !== "visible") return;

    requestControllerRef.current?.abort();
    const controller = new AbortController();
    requestControllerRef.current = controller;
    const requestSequence = ++requestSequenceRef.current;
    const startedAt = performance.now();

    setIsRefreshing(true);
    setResult((current) => ({ ...current, status: "checking" }));

    try {
      const status = await fetchApiHealth(
        controller.signal,
        API_HEALTH_TIMEOUT_MS,
      );

      if (requestSequence !== requestSequenceRef.current) return;

      setResult({
        status,
        checkedAt: new Date(),
        latencyMs: Math.round(performance.now() - startedAt),
      });
      onStatusChange?.(status);
    } catch {
      if (controller.signal.aborted) return;
      if (requestSequence === requestSequenceRef.current) {
        setResult({
          status: "unreachable",
          checkedAt: new Date(),
          latencyMs: Math.round(performance.now() - startedAt),
        });
        onStatusChange?.("unreachable");
      }
    } finally {
      if (requestSequence === requestSequenceRef.current) {
        requestControllerRef.current = null;
        setIsRefreshing(false);
      }
    }
  }, [onStatusChange]);

  useEffect(() => {
    const initialCheckId = window.setTimeout(() => {
      void checkHealth();
    }, 0);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") void checkHealth();
    }, POLL_INTERVAL_MS);

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        void checkHealth();
      } else {
        requestControllerRef.current?.abort();
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.clearTimeout(initialCheckId);
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      requestSequenceRef.current += 1;
      requestControllerRef.current?.abort();
      requestControllerRef.current = null;
    };
  }, [checkHealth]);

  const statusLabels: Record<ApiStatus, string> = {
    checking: t("apiStatus.checking"),
    connected: t("apiStatus.connected"),
    degraded: t("apiStatus.degraded"),
    unreachable: t("apiStatus.unreachable"),
  };

  const dateFormatter = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "medium",
  });
  const numberFormatter = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
  });
  const lastCheckLabel = result.checkedAt
    ? dateFormatter.format(result.checkedAt)
    : t("apiStatus.notAvailable");
  const latencyLabel =
    result.latencyMs === null
      ? t("apiStatus.notAvailable")
      : `${numberFormatter.format(result.latencyMs)} ${t("apiStatus.milliseconds")}`;

  const accessibleLabel = t("apiStatus.ariaLabel")
    .replace("{status}", statusLabels[result.status])
    .replace("{lastCheck}", lastCheckLabel)
    .replace("{latency}", latencyLabel);

  const ariaLiveLabel = t("apiStatus.ariaLive").replace(
    "{status}",
    statusLabels[result.status],
  );

  return (
    <div className={`api-status api-status-${result.status}`}>
      <button
        type="button"
        className="api-status-trigger"
        onClick={() => void checkHealth()}
        aria-label={accessibleLabel}
        aria-busy={isRefreshing}
        data-tooltip={`${t("apiStatus.lastCheck")}: ${lastCheckLabel}\n${t("apiStatus.latency")}: ${latencyLabel}\n${t("apiStatus.refreshHint")}`}
      >
        <span className="api-status-dot" aria-hidden="true" />
        <span className="api-status-label">{statusLabels[result.status]}</span>
        <RefreshCw
          size={12}
          aria-hidden="true"
          className={`api-status-refresh${isRefreshing ? " is-spinning" : ""}`}
        />
      </button>
      <span className="sr-only" aria-live="polite">
        {ariaLiveLabel}
      </span>
    </div>
  );
}
