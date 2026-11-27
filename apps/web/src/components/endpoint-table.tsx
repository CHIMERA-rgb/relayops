import { Globe, LoaderCircle, Pencil, Power } from "lucide-react";
import { useI18n } from "../i18n/i18n-context";
import { formatDate } from "../lib/formatters";
import type { Endpoint } from "../lib/api-client";

interface EndpointTableProps {
  endpoints: Endpoint[];
  onDisable: (endpoint: Endpoint) => void;
  onEnable: (endpoint: Endpoint) => void;
  onEdit: (endpoint: Endpoint) => void;
  disablingId: string | undefined;
  enablingId: string | undefined;
  editingId: string | undefined;
}

export function EndpointTable({
  endpoints,
  onDisable,
  onEnable,
  onEdit,
  disablingId,
  enablingId,
  editingId,
}: EndpointTableProps) {
  const { locale, t } = useI18n();

  const isBusy =
    disablingId !== undefined ||
    enablingId !== undefined ||
    editingId !== undefined;

  return (
    <div className="table-wrapper">
      <table className="data-table">
        <thead>
          <tr>
            <th>{t("tables.endpoint").toUpperCase()}</th>
            <th>{t("tables.status").toUpperCase()}</th>
            <th className="endpoint-attempts-cell">
              {t("tables.maxAttempts").toUpperCase()}
            </th>
            <th>{t("tables.created").toUpperCase()}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {endpoints.map((endpoint) => {
            const isDisabling = disablingId === endpoint.id;
            const isEnabling = enablingId === endpoint.id;
            const isEditing = editingId === endpoint.id;

            return (
              <tr key={endpoint.id}>
                <td>
                  <div className="endpoint-name">
                    <div className="endpoint-icon">
                      <Globe size={17} />
                    </div>
                    <div>
                      <strong>{endpoint.name}</strong>
                      <div className="copyable-value">
                        <span>{endpoint.url}</span>
                      </div>
                    </div>
                  </div>
                </td>

                <td className="endpoint-status-cell">
                  <span
                    className={`status-badge endpoint-status-badge ${
                      endpoint.status === "active"
                        ? "status-active"
                        : "status-disabled"
                    }`}
                  >
                    <span className="status-dot" />
                    {endpoint.status === "active"
                      ? t("endpoints.active")
                      : t("endpoints.disabled")}
                  </span>
                </td>

                <td className="endpoint-attempts-cell">
                  {endpoint.maxAttempts}
                </td>

                <td className="date-cell">
                  {formatDate(endpoint.createdAt, locale)}
                </td>

                <td className="table-actions">
                  <div className="table-action-group">
                    <button
                      className="text-action"
                      disabled={isBusy}
                      onClick={() => onEdit(endpoint)}
                    >
                      {isEditing ? (
                        <LoaderCircle size={14} className="spin" />
                      ) : (
                        <Pencil size={14} />
                      )}
                      {t("tables.edit")}
                    </button>

                    {endpoint.status === "active" ? (
                      <button
                        className="text-action"
                        disabled={isBusy}
                        onClick={() => onDisable(endpoint)}
                      >
                        {isDisabling ? (
                          <>
                            <LoaderCircle size={14} className="spin" />
                            {t("tables.processing")}
                          </>
                        ) : (
                          t("tables.disable")
                        )}
                      </button>
                    ) : (
                      <button
                        className="text-action"
                        disabled={isBusy}
                        onClick={() => onEnable(endpoint)}
                      >
                        {isEnabling ? (
                          <>
                            <LoaderCircle size={14} className="spin" />
                            {t("tables.processing")}
                          </>
                        ) : (
                          <>
                            <Power size={14} />
                            {t("tables.enable")}
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
