import { Fragment, useState } from "react";
import { Radio } from "lucide-react";
import { useI18n } from "../i18n/i18n-context";
import { formatDate, formatJson } from "../lib/formatters";
import type { Event as RelayEvent } from "../lib/api-client";

interface EventTableProps {
  events: RelayEvent[];
}

export function EventTable({ events }: EventTableProps) {
  const { locale, t } = useI18n();
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);

  return (
    <div className="table-wrapper">
      <table className="data-table event-table">
        <thead>
          <tr>
            <th>{t("tables.eventType").toUpperCase()}</th>
            <th>{t("tables.eventId").toUpperCase()}</th>
            <th>{t("tables.created").toUpperCase()}</th>
            <th>{t("tables.payload").toUpperCase()}</th>
          </tr>
        </thead>
        <tbody>
          {events.map((event) => {
            const isExpanded = expandedEventId === event.id;
            const payloadId = `event-payload-${event.id}`;

            return (
              <Fragment key={event.id}>
                <tr>
                  <td>
                    <div className="event-type">
                      <div className="endpoint-icon">
                        <Radio size={16} />
                      </div>
                      <strong>{event.type}</strong>
                    </div>
                  </td>
                  <td>
                    <code className="event-id">{event.id}</code>
                  </td>
                  <td className="date-cell">
                    {formatDate(event.createdAt, locale)}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="event-payload-toggle"
                      aria-expanded={isExpanded}
                      aria-controls={payloadId}
                      onClick={() =>
                        setExpandedEventId(isExpanded ? null : event.id)
                      }
                    >
                      {t("tables.viewPayload")}
                    </button>
                  </td>
                </tr>
                {isExpanded && (
                  <tr className="event-payload-row">
                    <td colSpan={4}>
                      <div className="event-payload-content" id={payloadId}>
                        <pre>{formatJson(event.payload)}</pre>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
