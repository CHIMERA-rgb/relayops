import { Plus, Search, Webhook, X } from "lucide-react";
import { useI18n } from "../i18n/i18n-context";

export type EndpointFilter = "all" | "active" | "disabled";

type EmptyStateProps = {
  onCreate: () => void;
};

export function EmptyState({ onCreate }: EmptyStateProps) {
  const { t } = useI18n();

  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Webhook size={25} />
      </div>
      <h3>{t("endpoints.emptyTitle")}</h3>
      <p>{t("endpoints.emptyDescription")}</p>
      <button className="button button-primary" onClick={onCreate}>
        <Plus size={16} />
        {t("endpoints.createFirst")}
      </button>
    </div>
  );
}

type FilteredEmptyStateProps = {
  search: string;
  onClear: () => void;
};

export function FilteredEmptyState({
  search,
  onClear,
}: FilteredEmptyStateProps) {
  const { t } = useI18n();

  return (
    <div className="empty-state filtered-empty">
      <div className="empty-icon">
        <Search size={23} />
      </div>
      <h3>{t("endpoints.noResults")}</h3>
      <p>
        {search
          ? t("endpoints.searchNoMatch").replace("{search}", search)
          : t("endpoints.filterNoMatch")}
      </p>
      <button className="button button-secondary" onClick={onClear}>
        {t("endpoints.clearFilters")}
      </button>
    </div>
  );
}

type EndpointToolbarProps = {
  search: string;
  onSearchChange: (value: string) => void;
  filter: EndpointFilter;
  onFilterChange: (value: EndpointFilter) => void;
  counts: { all: number; active: number; disabled: number };
};

export function EndpointToolbar({
  search,
  onSearchChange,
  filter,
  onFilterChange,
  counts,
}: EndpointToolbarProps) {
  const { t } = useI18n();

  const filters: { value: EndpointFilter; label: string; count: number }[] = [
    { value: "all", label: t("endpoints.all"), count: counts.all },
    { value: "active", label: t("endpoints.active"), count: counts.active },
    {
      value: "disabled",
      label: t("endpoints.disabled"),
      count: counts.disabled,
    },
  ];

  return (
    <div className="endpoint-toolbar">
      <label className="endpoint-search">
        <Search size={17} />
        <input
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={t("endpoints.searchPlaceholder")}
          aria-label={t("endpoints.searchLabel")}
        />
        {search && (
          <button
            type="button"
            className="search-clear"
            onClick={() => onSearchChange("")}
            aria-label={t("endpoints.clearSearch")}
            data-tooltip={t("endpoints.clearSearch")}
          >
            <X size={15} />
          </button>
        )}
      </label>

      <div
        className="endpoint-filters"
        aria-label={t("endpoints.statusFilter")}
      >
        {filters.map((item) => (
          <button
            key={item.value}
            type="button"
            className={`endpoint-filter endpoint-filter-${item.value} ${filter === item.value ? "selected" : ""}`}
            onClick={() => onFilterChange(item.value)}
            aria-pressed={filter === item.value}
          >
            {item.label}
            <span>{item.count}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
