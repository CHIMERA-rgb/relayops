import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  Radio,
  RefreshCw,
} from "lucide-react";
import type { Event as RelayEvent } from "../lib/api-client";
import { EventTable } from "./event-table";
import { useI18n } from "../i18n/i18n-context";

interface EventsViewProps {
  events: RelayEvent[];
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error: Error | null;
  hasMore: boolean;
  hasPrevious: boolean;
  onRefresh: () => void;
  onNext: () => void;
  onPrevious: () => void;
}

export function EventsView({
  events,
  isLoading,
  isFetching,
  isError,
  error,
  hasMore,
  hasPrevious,
  onRefresh,
  onNext,
  onPrevious,
}: EventsViewProps) {
  const { t } = useI18n();

  return (
    <section className="content-panel">
      <div className="panel-heading">
        <div>
          <h2>{t("events.title")}</h2>
          <p>{t("events.description")}</p>
        </div>
        <div className="heading-actions">
          <span className="count-label">
            {events.length} {t("events.records")}
          </span>
          <button
            className="button button-secondary"
            onClick={onRefresh}
            disabled={isFetching}
          >
            <RefreshCw size={15} className={isFetching ? "spin" : ""} />
            {t("events.refresh")}
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="loading-state">
          <LoaderCircle className="spin" />
          {t("events.loading")}
        </div>
      ) : isError ? (
        <div className="page-error event-error" role="alert">
          <AlertCircle size={22} />
          <div>
            <strong>{t("events.loadError")}</strong>
            <p>{error?.message ?? t("events.unexpectedError")}</p>
          </div>
          <button className="button button-secondary" onClick={onRefresh}>
            {t("common.retry")}
          </button>
        </div>
      ) : events.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <Radio size={25} />
          </div>
          <h3>{t("events.emptyTitle")}</h3>
          <p>{t("events.emptyDescription")}</p>
        </div>
      ) : (
        <>
          <EventTable events={events} />
          <div className="event-pagination">
            <span>
              {hasPrevious ? t("events.previousPage") : t("events.firstPage")}
            </span>
            <div className="heading-actions">
              <button
                className="button button-secondary"
                onClick={onPrevious}
                disabled={!hasPrevious || isFetching}
              >
                <ChevronLeft size={16} />
                {t("events.previous")}
              </button>
              <button
                className="button button-secondary"
                onClick={onNext}
                disabled={!hasMore || isFetching}
              >
                {t("events.next")}
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
