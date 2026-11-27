import type { DeliveryStatus } from "../lib/api-client";
import { useI18n } from "../i18n/i18n-context";

export function DeliveryStatusBadge({ status }: { status: DeliveryStatus }) {
  const { t } = useI18n();
  const labels: Record<DeliveryStatus, string> = {
    pending: t("status.pending"),
    processing: t("status.processing"),
    succeeded: t("status.succeeded"),
    dead_letter: t("status.deadLetter"),
  };

  return (
    <span className={`status-badge delivery-status-${status}`}>
      <span className="status-dot" />
      {labels[status]}
    </span>
  );
}

export function AttemptStatusBadge({ status }: { status: string }) {
  const { t } = useI18n();
  const labels: Record<string, string> = {
    started: t("status.started"),
    succeeded: t("status.succeeded"),
    failed: t("status.failed"),
  };

  return (
    <span className={`status-badge attempt-status-${status}`}>
      <span className="status-dot" />
      {labels[status] ?? status}
    </span>
  );
}
