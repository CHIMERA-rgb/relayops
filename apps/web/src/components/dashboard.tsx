import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertCircle,
  ArrowUp,
  ArrowUpRight,
  LoaderCircle,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Webhook,
} from "lucide-react";
import { formatDate } from "../lib/formatters";
import type { Page } from "../lib/types";
import {
  createEndpoint,
  disableEndpoint,
  enableEndpoint,
  getDashboardMetrics,
  getEndpoints,
  getEvents,
  getTenant,
  getDeliveries,
  getDelivery,
  replayDelivery,
  updateEndpoint,
  type DashboardPeriod,
  type Endpoint,
  type Delivery,
  type DeliveryDetail,
} from "../lib/api-client";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { PageHelpPanel } from "./page-help-panel";
import { MetricCard } from "./metric-card";
import { DashboardMetrics } from "./dashboard-metrics";
import { RecentDeliveries } from "./recent-deliveries";
import { EndpointTable } from "./endpoint-table";
import { EventsView } from "./events-view";
import { DeliveriesView, type DeliveryFilter } from "./deliveries-view";
import { DeliveryDetailModal } from "./delivery-detail-modal";
import { EndpointModal } from "./endpoint-modal";
import { EndpointUrlModal } from "./endpoint-url-modal";
import { SecretModal } from "./secret-modal";
import { DocumentationView } from "./documentation-view";
import { SettingsView } from "./settings-view";
import {
  EmptyState,
  EndpointToolbar,
  FilteredEmptyState,
  type EndpointFilter,
} from "./endpoint-list-controls";

import { useI18n } from "../i18n/i18n-context";
import type { TranslationKey } from "../i18n/messages";

const EMPTY_ENDPOINTS: Endpoint[] = [];
const EMPTY_DELIVERIES: Delivery[] = [];

const PAGE_CONTENT: Record<
  Page,
  {
    title: TranslationKey;
    heading: TranslationKey;
    description: TranslationKey;
  }
> = {
  overview: {
    title: "dashboard.overview",
    heading: "dashboard.overview",
    description: "dashboard.overviewDescription",
  },
  endpoints: {
    title: "dashboard.endpoints",
    heading: "dashboard.endpointManagement",
    description: "dashboard.endpointManagementDescription",
  },
  events: {
    title: "dashboard.events",
    heading: "dashboard.eventRecords",
    description: "dashboard.eventRecordsDescription",
  },
  deliveries: {
    title: "dashboard.deliveries",
    heading: "dashboard.webhookDeliveries",
    description: "dashboard.webhookDeliveriesDescription",
  },
  documentation: {
    title: "dashboard.documentation",
    heading: "dashboard.apiDocumentation",
    description: "dashboard.apiDocumentationDescription",
  },
  settings: {
    title: "dashboard.settings",
    heading: "dashboard.workspaceSettings",
    description: "dashboard.workspaceSettingsDescription",
  },
};

export function Dashboard({
  apiKey,
  onLogout,
}: {
  apiKey: string;
  onLogout: () => void;
}) {
  const { locale, t } = useI18n();
  const queryClient = useQueryClient();
  const tenantQuery = useQuery({
    queryKey: ["tenant"],
    queryFn: ({ signal }) => getTenant(apiKey, signal),
  });

  // Navigation and dashboard state

  const [page, setPage] = useState<Page>("overview");
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [focusMode, setFocusMode] = useState(
    () => window.sessionStorage.getItem("relayops.focus-mode") === "true",
  );

  useEffect(() => {
    window.sessionStorage.setItem("relayops.focus-mode", String(focusMode));
  }, [focusMode]);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [pendingDocsAnchor, setPendingDocsAnchor] = useState<string | null>(
    null,
  );
  const [isTopbarHidden, setIsTopbarHidden] = useState(false);
  const [isDocsBackToTopVisible, setIsDocsBackToTopVisible] = useState(false);
  const mainAreaRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isHelpOpen) return;

    const element = mainAreaRef.current;
    if (!element) return;

    setIsDocsBackToTopVisible(
      page === "documentation" && element.scrollTop > 480,
    );
    let lastScrollTop = element.scrollTop;
    let direction = 0;
    let accumulatedDistance = 0;

    const handleScroll = () => {
      const currentScrollTop = Math.max(0, element.scrollTop);
      setIsDocsBackToTopVisible(
        page === "documentation" && currentScrollTop > 480,
      );
      if (currentScrollTop <= 12) {
        setIsTopbarHidden(false);
        direction = 0;
        accumulatedDistance = 0;
        lastScrollTop = currentScrollTop;
        return;
      }

      const delta = currentScrollTop - lastScrollTop;
      lastScrollTop = currentScrollTop;
      if (Math.abs(delta) < 1) return;

      const nextDirection = Math.sign(delta);
      if (nextDirection !== direction) {
        direction = nextDirection;
        accumulatedDistance = 0;
      }
      accumulatedDistance += Math.abs(delta);

      if (accumulatedDistance >= 12) {
        if (direction < 0 || currentScrollTop > 72) {
          setIsTopbarHidden(direction > 0);
        }
        accumulatedDistance = 0;
      }
    };

    element.addEventListener("scroll", handleScroll, { passive: true });
    return () => element.removeEventListener("scroll", handleScroll);
  }, [isHelpOpen, page]);

  useEffect(() => {
    if (page !== "documentation" || !pendingDocsAnchor) return;

    const frame = window.requestAnimationFrame(() => {
      document.getElementById(pendingDocsAnchor)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
      setPendingDocsAnchor(null);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [page, pendingDocsAnchor]);
  const [dashboardPeriod, setDashboardPeriod] =
    useState<DashboardPeriod>("24h");

  // Endpoint state

  const [showCreate, setShowCreate] = useState(false);
  const [createdSecret, setCreatedSecret] = useState("");
  const [editingEndpoint, setEditingEndpoint] = useState<Endpoint | null>(null);

  const [endpointSearch, setEndpointSearch] = useState("");
  const [endpointFilter, setEndpointFilter] = useState<EndpointFilter>("all");

  // Event pagination

  const [cursorHistory, setCursorHistory] = useState<string[]>([]);

  // Delivery state

  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string | null>(
    null,
  );
  const [deliveryCursorHistory, setDeliveryCursorHistory] = useState<string[]>(
    [],
  );
  const [deliveryStatusFilter, setDeliveryStatusFilter] =
    useState<DeliveryFilter>("all");
  const [deliveryEndpointFilter, setDeliveryEndpointFilter] = useState("all");

  // Queries

  const endpointsQuery = useQuery({
    queryKey: ["endpoints"],
    queryFn: ({ signal }) => getEndpoints(apiKey, signal),
    enabled:
      page === "overview" || page === "endpoints" || page === "deliveries",
  });

  const dashboardMetricsQuery = useQuery({
    queryKey: ["dashboard-metrics", dashboardPeriod],
    queryFn: ({ signal }) =>
      getDashboardMetrics(apiKey, dashboardPeriod, signal),
    enabled: page === "overview",
    refetchInterval: page === "overview" ? 15_000 : false,
  });

  const currentCursor = cursorHistory.at(-1);

  const eventsQuery = useQuery({
    queryKey: ["events", currentCursor ?? null],
    queryFn: ({ signal }) =>
      getEvents(
        apiKey,
        {
          limit: 25,
          ...(currentCursor ? { cursor: currentCursor } : {}),
        },
        signal,
      ),
    enabled: page === "events",
  });

  const currentDeliveryCursor = deliveryCursorHistory.at(-1);

  const deliveriesQuery = useQuery({
    queryKey: [
      "deliveries",
      currentDeliveryCursor ?? null,
      deliveryStatusFilter,
      deliveryEndpointFilter,
    ],
    queryFn: ({ signal }) =>
      getDeliveries(
        apiKey,
        {
          limit: 25,
          ...(currentDeliveryCursor ? { cursor: currentDeliveryCursor } : {}),
          ...(deliveryStatusFilter !== "all"
            ? { status: deliveryStatusFilter }
            : {}),
          ...(deliveryEndpointFilter !== "all"
            ? { endpointId: deliveryEndpointFilter }
            : {}),
        },
        signal,
      ),
    enabled: page === "deliveries",
  });

  const recentDeliveriesQuery = useQuery({
    queryKey: ["deliveries", "recent"],
    queryFn: ({ signal }) => getDeliveries(apiKey, { limit: 5 }, signal),
    enabled: page === "overview",
    refetchInterval: page === "overview" ? 15_000 : false,
  });

  const deliveryDetailQuery = useQuery({
    queryKey: ["delivery", selectedDeliveryId],
    queryFn: ({ signal }) => {
      if (!selectedDeliveryId) {
        throw new Error(t("dashboard.deliveryIdMissing"));
      }

      return getDelivery(apiKey, selectedDeliveryId, signal);
    },
    enabled: selectedDeliveryId !== null,
  });

  // Query data

  const endpoints = endpointsQuery.data ?? EMPTY_ENDPOINTS;
  const events = eventsQuery.data?.items ?? [];
  const deliveries = deliveriesQuery.data?.items ?? EMPTY_DELIVERIES;
  const recentDeliveries =
    recentDeliveriesQuery.data?.items ?? EMPTY_DELIVERIES;

  const eventPagination = eventsQuery.data?.pagination;
  const deliveryPagination = deliveriesQuery.data?.pagination;
  const dashboardMetrics = dashboardMetricsQuery.data;

  // Derived endpoint state

  const activeCount = endpoints.filter(
    (endpoint) => endpoint.status === "active",
  ).length;

  const disabledCount = endpoints.length - activeCount;

  const filteredEndpoints = useMemo(() => {
    const normalizedSearch = endpointSearch
      .trim()
      .toLocaleLowerCase(locale === "tr" ? "tr-TR" : "en-US");

    return endpoints.filter((endpoint) => {
      const matchesSearch =
        normalizedSearch.length === 0 ||
        endpoint.name.toLocaleLowerCase("tr-TR").includes(normalizedSearch) ||
        endpoint.url.toLocaleLowerCase("tr-TR").includes(normalizedSearch);

      const matchesFilter =
        endpointFilter === "all" || endpoint.status === endpointFilter;

      return matchesSearch && matchesFilter;
    });
  }, [endpoints, endpointSearch, endpointFilter, locale]);

  // Cache invalidation

  async function invalidateEndpointData() {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["endpoints"],
      }),
      queryClient.invalidateQueries({
        queryKey: ["dashboard-metrics"],
      }),
    ]);
  }

  // Mutations

  const createMutation = useMutation({
    mutationFn: (input: { name: string; url: string; maxAttempts: number }) =>
      createEndpoint(apiKey, input),

    onSuccess: async (endpoint) => {
      await invalidateEndpointData();

      setShowCreate(false);
      setCreatedSecret(endpoint.secret);
    },
  });

  const disableMutation = useMutation({
    mutationFn: (endpointId: string) => disableEndpoint(apiKey, endpointId),
    onSuccess: invalidateEndpointData,
  });

  const enableMutation = useMutation({
    mutationFn: (endpointId: string) => enableEndpoint(apiKey, endpointId),
    onSuccess: invalidateEndpointData,
  });

  const updateMutation = useMutation({
    mutationFn: ({
      endpointId,
      name,
      url,
    }: {
      endpointId: string;
      name: string;
      url: string;
    }) => updateEndpoint(apiKey, endpointId, { name, url }),

    onSuccess: async () => {
      await invalidateEndpointData();
      setEditingEndpoint(null);
    },
  });

  const replayMutation = useMutation({
    mutationFn: (deliveryId: string) => replayDelivery(apiKey, deliveryId),

    onSuccess: async (_, deliveryId) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["delivery", deliveryId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["deliveries"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["dashboard-metrics"],
        }),
      ]);
    },
  });

  // Endpoint actions

  function handleDisable(endpoint: Endpoint) {
    const confirmed = window.confirm(
      `"${endpoint.name}" endpointini devre dışı bırakmak istediğine emin misin?\n\nBu işlem yeni teslimatların bu endpoint'e gönderilmesini durdurur.`,
    );

    if (confirmed) {
      disableMutation.mutate(endpoint.id);
    }
  }

  function handleEnable(endpoint: Endpoint) {
    const confirmed = window.confirm(
      `"${endpoint.name}" endpointini yeniden etkinleştirmek istiyor musun?\n\nEndpoint yeniden teslimat kabul edebilir hale gelecek.`,
    );

    if (confirmed) {
      enableMutation.mutate(endpoint.id);
    }
  }

  function handleEdit(endpoint: Endpoint) {
    updateMutation.reset();
    setEditingEndpoint(endpoint);
  }

  function closeEditModal() {
    if (updateMutation.isPending) return;

    setEditingEndpoint(null);
    updateMutation.reset();
  }

  // Delivery actions

  function handleReplay(delivery: DeliveryDetail) {
    if (
      delivery.status !== "dead_letter" ||
      delivery.endpoint.status !== "active" ||
      replayMutation.isPending
    ) {
      return;
    }

    const confirmed = window.confirm(
      "Bu teslimat yeniden kuyruğa alınacak ve 8 yeni deneme hakkı tanımlanacak.\n\nDevam etmek istiyor musun?",
    );

    if (confirmed) {
      replayMutation.mutate(delivery.id);
    }
  }

  function openDeliveryDetail(deliveryId: string) {
    replayMutation.reset();
    setSelectedDeliveryId(deliveryId);
  }

  function closeDeliveryDetail() {
    if (replayMutation.isPending) return;

    setSelectedDeliveryId(null);
    replayMutation.reset();
  }

  // Modal actions

  function openCreateModal() {
    createMutation.reset();
    setShowCreate(true);
  }

  function closeCreateModal() {
    if (createMutation.isPending) return;

    setShowCreate(false);
    createMutation.reset();
  }

  // Endpoint filters

  function clearEndpointFilters() {
    setEndpointSearch("");
    setEndpointFilter("all");
  }

  // Event pagination

  function goToNextEventsPage() {
    const nextCursor = eventPagination?.nextCursor;

    if (!nextCursor || eventsQuery.isFetching) return;

    setCursorHistory((history) => [...history, nextCursor]);
  }

  function goToPreviousEventsPage() {
    if (cursorHistory.length === 0 || eventsQuery.isFetching) return;

    setCursorHistory((history) => history.slice(0, -1));
  }

  // Delivery filters and pagination

  function changeDeliveryStatus(value: DeliveryFilter) {
    setDeliveryStatusFilter(value);
    setDeliveryCursorHistory([]);
  }

  function changeDeliveryEndpoint(value: string) {
    setDeliveryEndpointFilter(value);
    setDeliveryCursorHistory([]);
  }

  function goToNextDeliveriesPage() {
    const nextCursor = deliveryPagination?.nextCursor;

    if (!nextCursor || deliveriesQuery.isFetching) return;

    setDeliveryCursorHistory((history) => [...history, nextCursor]);
  }

  function goToPreviousDeliveriesPage() {
    if (deliveryCursorHistory.length === 0 || deliveriesQuery.isFetching) {
      return;
    }

    setDeliveryCursorHistory((history) => history.slice(0, -1));
  }

  // Page refresh

  const isPageFetching =
    page === "documentation" || page === "settings"
      ? false
      : page === "events"
        ? eventsQuery.isFetching
        : page === "deliveries"
          ? deliveriesQuery.isFetching
          : page === "overview"
            ? endpointsQuery.isFetching ||
              dashboardMetricsQuery.isFetching ||
              recentDeliveriesQuery.isFetching
            : endpointsQuery.isFetching;

  function refreshCurrentPage() {
    switch (page) {
      case "documentation":
        return;

      case "settings":
        void Promise.all([
          queryClient.invalidateQueries({ queryKey: ["tenant"] }),
          queryClient.invalidateQueries({ queryKey: ["api-keys"] }),
        ]);
        return;

      case "events":
        void eventsQuery.refetch();
        return;

      case "deliveries":
        void deliveriesQuery.refetch();
        return;

      case "overview":
        void Promise.all([
          endpointsQuery.refetch(),
          dashboardMetricsQuery.refetch(),
          recentDeliveriesQuery.refetch(),
        ]);
        return;

      case "endpoints":
        void endpointsQuery.refetch();
        return;
    }
  }

  // Render

  const pageContent = PAGE_CONTENT[page];

  useEffect(() => {
    document.title = `${t(pageContent.title)} · RelayOps`;

    return () => {
      document.title = "RelayOps";
    };
  }, [locale, pageContent.title, t]);

  return (
    <div
      className={`app-shell${focusMode ? " focus-mode" : ""}${isSidebarCollapsed ? " sidebar-collapsed" : ""}`}
    >
      <Sidebar
        apiKey={apiKey}
        page={page}
        onNavigate={(nextPage) => {
          setPage(nextPage);
          setIsHelpOpen(false);
        }}
        onLogout={onLogout}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((current) => !current)}
        focusMode={focusMode}
      />

      <main
        ref={mainAreaRef}
        className={`main-area${isHelpOpen ? " help-open" : ""}`}
      >
        <Topbar
          className={isTopbarHidden ? "is-hidden" : undefined}
          focusMode={focusMode}
          onToggleFocusMode={() => setFocusMode((current) => !current)}
          isHelpOpen={isHelpOpen}
          avatarLabel={
            tenantQuery.data?.name.trim().charAt(0).toUpperCase() || "R"
          }
          onOpenHelp={() => setIsHelpOpen((current) => !current)}
        />
        {isHelpOpen ? (
          <PageHelpPanel
            page={page}
            title={pageContent.title}
            onClose={() => setIsHelpOpen(false)}
            onNavigateToDocs={(anchor) => {
              setPendingDocsAnchor(anchor);
              setPage("documentation");
              setIsHelpOpen(false);
            }}
          />
        ) : null}

        <div className="page-content">
          <div key={page} className="page-transition">
            <div className="page-heading">
              <div>
                <span className="eyebrow">{t("dashboard.eyebrow")}</span>
                <h1>{t(pageContent.heading)}</h1>
                <p>{t(pageContent.description)}</p>
              </div>

              <div className="heading-actions">
                {page !== "documentation" &&
                  page !== "settings" &&
                  page !== "deliveries" &&
                  page !== "events" && (
                    <button
                      className="button button-secondary"
                      onClick={refreshCurrentPage}
                      disabled={isPageFetching}
                    >
                      <RefreshCw
                        size={16}
                        className={isPageFetching ? "spin" : ""}
                      />
                      {t("dashboard.refresh")}
                    </button>
                  )}

                {(page === "overview" || page === "endpoints") && (
                  <button
                    className="button button-primary"
                    onClick={openCreateModal}
                  >
                    <Plus size={17} />
                    {t("dashboard.newEndpoint")}
                  </button>
                )}
              </div>
            </div>

            {page === "settings" ? (
              <SettingsView apiKey={apiKey} />
            ) : page === "documentation" ? (
              <DocumentationView activeAnchor={pendingDocsAnchor} />
            ) : page === "events" ? (
              <EventsView
                events={events}
                isLoading={eventsQuery.isLoading}
                isFetching={eventsQuery.isFetching}
                isError={eventsQuery.isError}
                error={
                  eventsQuery.error instanceof Error ? eventsQuery.error : null
                }
                hasMore={eventPagination?.hasMore ?? false}
                hasPrevious={cursorHistory.length > 0}
                onRefresh={() => void eventsQuery.refetch()}
                onNext={goToNextEventsPage}
                onPrevious={goToPreviousEventsPage}
              />
            ) : page === "deliveries" ? (
              <DeliveriesView
                deliveries={deliveries}
                endpoints={endpoints}
                isLoading={deliveriesQuery.isLoading}
                isFetching={deliveriesQuery.isFetching}
                isError={deliveriesQuery.isError}
                error={
                  deliveriesQuery.error instanceof Error
                    ? deliveriesQuery.error
                    : null
                }
                statusFilter={deliveryStatusFilter}
                endpointFilter={deliveryEndpointFilter}
                onStatusChange={changeDeliveryStatus}
                onEndpointChange={changeDeliveryEndpoint}
                hasMore={deliveryPagination?.hasMore ?? false}
                hasPrevious={deliveryCursorHistory.length > 0}
                onRefresh={() => void deliveriesQuery.refetch()}
                onNext={goToNextDeliveriesPage}
                onPrevious={goToPreviousDeliveriesPage}
                onSelect={openDeliveryDetail}
              />
            ) : (page === "overview" || page === "endpoints") &&
              endpointsQuery.isError ? (
              <div className="page-error" role="alert">
                <AlertCircle size={22} />

                <div>
                  <strong>{t("dashboard.endpointLoadError")}</strong>
                  <p>{endpointsQuery.error.message}</p>
                </div>

                <button
                  className="button button-secondary"
                  onClick={() => void endpointsQuery.refetch()}
                >
                  {t("common.retry")}
                </button>
              </div>
            ) : (
              <>
                {page === "overview" && (
                  <DashboardMetrics
                    period={dashboardPeriod}
                    onPeriodChange={setDashboardPeriod}
                    metrics={dashboardMetrics}
                    isLoading={dashboardMetricsQuery.isLoading}
                    isFetching={dashboardMetricsQuery.isFetching}
                    dataUpdatedAt={dashboardMetricsQuery.dataUpdatedAt}
                    isError={dashboardMetricsQuery.isError}
                    error={
                      dashboardMetricsQuery.error instanceof Error
                        ? dashboardMetricsQuery.error
                        : null
                    }
                    onRetry={() => void dashboardMetricsQuery.refetch()}
                  />
                )}

                {page === "overview" && (
                  <RecentDeliveries
                    deliveries={recentDeliveries}
                    isLoading={recentDeliveriesQuery.isLoading}
                    isError={recentDeliveriesQuery.isError}
                    error={
                      recentDeliveriesQuery.error instanceof Error
                        ? recentDeliveriesQuery.error
                        : null
                    }
                    onRetry={() => void recentDeliveriesQuery.refetch()}
                    onViewAll={() => setPage("deliveries")}
                    onSelect={openDeliveryDetail}
                  />
                )}

                {page === "endpoints" && (
                  <section className="metrics-grid">
                    <MetricCard
                      label={t("dashboard.totalEndpoints")}
                      value={endpoints.length}
                      detail={t("dashboard.definedDestinations")}
                      icon={Webhook}
                    />

                    <MetricCard
                      label={t("dashboard.activeEndpoints")}
                      value={activeCount}
                      detail={t("dashboard.readyDestinations")}
                      icon={Activity}
                    />

                    <MetricCard
                      label={t("dashboard.disabled")}
                      value={disabledCount}
                      detail={t("dashboard.inactiveDestinations")}
                      icon={Server}
                    />
                  </section>
                )}

                <section className="content-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>
                        {page === "overview"
                          ? t("dashboard.endpoints")
                          : t("dashboard.allEndpoints")}
                      </h2>

                      <p>
                        {page === "overview"
                          ? t("dashboard.recentDestinations")
                          : t("dashboard.registeredDestinations").replace(
                              "{count}",
                              String(endpoints.length),
                            )}
                      </p>
                    </div>

                    {page === "overview" ? (
                      <button
                        className="link-button"
                        onClick={() => setPage("endpoints")}
                      >
                        {t("dashboard.viewAll")}
                        <ArrowUpRight size={15} />
                      </button>
                    ) : (
                      <span className="count-label">
                        {filteredEndpoints.length} / {endpoints.length}{" "}
                        {t("dashboard.records")}
                      </span>
                    )}
                  </div>

                  {page === "endpoints" && !endpointsQuery.isLoading && (
                    <EndpointToolbar
                      search={endpointSearch}
                      onSearchChange={setEndpointSearch}
                      filter={endpointFilter}
                      onFilterChange={setEndpointFilter}
                      counts={{
                        all: endpoints.length,
                        active: activeCount,
                        disabled: disabledCount,
                      }}
                    />
                  )}

                  {endpointsQuery.isLoading ? (
                    <div className="loading-state">
                      <LoaderCircle className="spin" />
                      {t("dashboard.loadingData")}
                    </div>
                  ) : endpoints.length === 0 ? (
                    <EmptyState onCreate={openCreateModal} />
                  ) : filteredEndpoints.length === 0 && page === "endpoints" ? (
                    <FilteredEmptyState
                      search={endpointSearch.trim()}
                      onClear={clearEndpointFilters}
                    />
                  ) : (
                    <EndpointTable
                      endpoints={
                        page === "overview"
                          ? endpoints.slice(0, 5)
                          : filteredEndpoints
                      }
                      onDisable={handleDisable}
                      onEnable={handleEnable}
                      onEdit={handleEdit}
                      disablingId={
                        disableMutation.isPending
                          ? disableMutation.variables
                          : undefined
                      }
                      enablingId={
                        enableMutation.isPending
                          ? enableMutation.variables
                          : undefined
                      }
                      editingId={
                        updateMutation.isPending
                          ? updateMutation.variables?.endpointId
                          : undefined
                      }
                    />
                  )}

                  {disableMutation.isError && (
                    <div className="inline-error" role="alert">
                      <AlertCircle size={15} />
                      {disableMutation.error.message}
                    </div>
                  )}

                  {enableMutation.isError && (
                    <div className="inline-error" role="alert">
                      <AlertCircle size={15} />
                      {enableMutation.error.message}
                    </div>
                  )}

                  {updateMutation.isError && (
                    <div className="inline-error" role="alert">
                      <AlertCircle size={15} />
                      {updateMutation.error.message}
                    </div>
                  )}
                </section>

                <div className="bottom-note">
                  <div>
                    <ShieldCheck size={16} />
                    {t("dashboard.apiDataNotice")}
                  </div>

                  <span>
                    {t("dashboard.lastChecked")}{" "}
                    {endpointsQuery.dataUpdatedAt
                      ? formatDate(
                          new Date(endpointsQuery.dataUpdatedAt).toISOString(),
                          locale,
                        )
                      : "—"}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      </main>

      {page === "documentation" && isDocsBackToTopVisible && !isHelpOpen && (
        <button
          className="docs-back-to-top"
          type="button"
          aria-label={t("dashboard.backToTop")}
          data-tooltip={t("dashboard.backToTop")}
          onClick={() => {
            const element = mainAreaRef.current;
            if (!element) return;
            element.scrollTo({
              top: 0,
              behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
                .matches
                ? "auto"
                : "smooth",
            });
          }}
        >
          <ArrowUp size={19} aria-hidden="true" />
        </button>
      )}

      {/* Endpoint oluşturma */}

      {showCreate && (
        <EndpointModal
          onClose={closeCreateModal}
          onCreate={(input) => createMutation.mutate(input)}
          pending={createMutation.isPending}
          error={createMutation.error?.message ?? ""}
        />
      )}

      {/* Endpoint düzenleme */}

      {editingEndpoint && (
        <EndpointUrlModal
          endpoint={editingEndpoint}
          onClose={closeEditModal}
          onSave={(input) =>
            updateMutation.mutate({
              endpointId: editingEndpoint.id,
              ...input,
            })
          }
          pending={updateMutation.isPending}
          error={updateMutation.error?.message ?? ""}
        />
      )}

      {/* Yeni endpoint signing secret */}

      {createdSecret && (
        <SecretModal
          secret={createdSecret}
          onClose={() => setCreatedSecret("")}
        />
      )}

      {/* Teslimat detayları */}

      {selectedDeliveryId && (
        <DeliveryDetailModal
          delivery={deliveryDetailQuery.data}
          isLoading={deliveryDetailQuery.isLoading}
          isError={deliveryDetailQuery.isError}
          error={
            deliveryDetailQuery.error instanceof Error
              ? deliveryDetailQuery.error
              : null
          }
          onClose={closeDeliveryDetail}
          onRetry={() => void deliveryDetailQuery.refetch()}
          onReplay={handleReplay}
          isReplaying={replayMutation.isPending}
          replayError={
            replayMutation.isError ? replayMutation.error.message : null
          }
        />
      )}
    </div>
  );
}
