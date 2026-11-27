import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Settings,
  Webhook,
} from "lucide-react";
import { formatDate } from "../lib/formatters";
import { getApiKeys, getTenant } from "../lib/api-client";
import type { Page } from "../lib/types";
import { useI18n } from "../i18n/i18n-context";
import { BrandMark } from "./brand-mark";

interface SidebarProps {
  apiKey: string;
  page: Page;
  onNavigate: (page: Page) => void;
  onLogout: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  focusMode: boolean;
}

interface WorkspacePopoverPosition {
  top: number;
  left: number;
}

export function Sidebar({
  apiKey,
  page,
  onNavigate,
  onLogout,
  isCollapsed,
  onToggleCollapse,
  focusMode,
}: SidebarProps) {
  const { locale, t } = useI18n();
  const [isWorkspaceOpen, setIsWorkspaceOpen] = useState(false);
  const [popoverPosition, setPopoverPosition] =
    useState<WorkspacePopoverPosition | null>(null);
  const [isSessionOpen, setIsSessionOpen] = useState(false);
  const [sessionPopoverPosition, setSessionPopoverPosition] =
    useState<WorkspacePopoverPosition | null>(null);
  const workspaceButtonRef = useRef<HTMLButtonElement>(null);
  const workspacePopoverRef = useRef<HTMLDivElement>(null);
  const sessionButtonRef = useRef<HTMLButtonElement>(null);
  const sessionPopoverRef = useRef<HTMLDivElement>(null);

  const tenantQuery = useQuery({
    queryKey: ["tenant"],
    queryFn: ({ signal }) => getTenant(apiKey, signal),
  });

  const apiKeysQuery = useQuery({
    queryKey: ["api-keys"],
    queryFn: ({ signal }) => getApiKeys(apiKey, signal),
  });
  const currentApiKey = apiKeysQuery.data?.find((key) => key.isCurrent);

  useEffect(() => {
    if (!isWorkspaceOpen) return;

    const updatePosition = () => {
      const trigger = workspaceButtonRef.current;
      if (!trigger) return;

      const rect = trigger.getBoundingClientRect();
      const panelWidth = Math.min(320, window.innerWidth - 24);
      setPopoverPosition({
        top: Math.min(
          Math.max(rect.top, 12),
          Math.max(12, window.innerHeight - 300),
        ),
        left: Math.min(
          Math.max(rect.right + 12, 12),
          window.innerWidth - panelWidth - 12,
        ),
      });
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        !workspaceButtonRef.current?.contains(target) &&
        !workspacePopoverRef.current?.contains(target)
      ) {
        setIsWorkspaceOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setIsWorkspaceOpen(false);
      workspaceButtonRef.current?.focus();
    };

    updatePosition();
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isWorkspaceOpen]);

  useEffect(() => {
    if (!isSessionOpen) return;

    const updatePosition = () => {
      const trigger = sessionButtonRef.current;
      if (!trigger) return;

      const rect = trigger.getBoundingClientRect();
      const panelWidth = Math.min(280, window.innerWidth - 24);
      const panelHeight = 190;

      setSessionPopoverPosition({
        top: Math.max(
          12,
          Math.min(
            rect.top - panelHeight - 12,
            window.innerHeight - panelHeight - 12,
          ),
        ),
        left: Math.min(
          Math.max(rect.right + 12, 12),
          window.innerWidth - panelWidth - 12,
        ),
      });
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;

      if (
        !sessionButtonRef.current?.contains(target) &&
        !sessionPopoverRef.current?.contains(target)
      ) {
        setIsSessionOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setIsSessionOpen(false);
      sessionButtonRef.current?.focus();
    };

    updatePosition();
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isSessionOpen]);

  return (
    <>
      <aside className={`sidebar${isCollapsed ? " is-collapsed" : ""}`}>
        <div className="brand sidebar-brand">
          <BrandMark />
          <span>
            relay<span className="brand-accent">ops</span>
          </span>
          <button
            type="button"
            className="sidebar-toggle"
            onClick={() => {
              setIsWorkspaceOpen(false);
              setIsSessionOpen(false);
              onToggleCollapse();
            }}
            aria-label={t(isCollapsed ? "sidebar.expand" : "sidebar.collapse")}
            aria-pressed={!isCollapsed}
            data-tooltip={t(
              isCollapsed ? "sidebar.expand" : "sidebar.collapse",
            )}
          >
            {isCollapsed ? (
              <PanelLeftOpen size={17} />
            ) : (
              <PanelLeftClose size={17} />
            )}
          </button>
        </div>
        <button
          ref={workspaceButtonRef}
          type="button"
          className="workspace-switch"
          data-tooltip={t("sidebar.workspaceTooltip")}
          aria-label={t("sidebar.workspaceDetails")}
          aria-haspopup="dialog"
          aria-expanded={isWorkspaceOpen}
          aria-controls="workspace-popover"
          onClick={() => {
            setIsSessionOpen(false);
            setIsWorkspaceOpen((current) => !current);
          }}
        >
          <span className="workspace-avatar">
            {(tenantQuery.data?.name.trim().charAt(0) || "R").toUpperCase()}
          </span>
          <span className="workspace-copy">
            <strong>{tenantQuery.data?.name ?? t("sidebar.workspace")}</strong>
            <span>{t("sidebar.workspaceDetails")}</span>
          </span>
          <ChevronDown size={15} className={isWorkspaceOpen ? "is-open" : ""} />
        </button>
        <div className="nav-section">
          <span className="nav-label">{t("sidebar.workspaceSection")}</span>
          <button
            className={`nav-item ${page === "overview" ? "selected" : ""}`}
            data-page="overview"
            onClick={() => onNavigate("overview")}
            aria-label={t("sidebar.overview")}
            data-tooltip={t("sidebar.overview")}
          >
            <LayoutDashboard size={18} />
            <span>{t("sidebar.overview")}</span>
          </button>
          <button
            className={`nav-item ${page === "endpoints" ? "selected" : ""}`}
            data-page="endpoints"
            onClick={() => onNavigate("endpoints")}
            aria-label={t("sidebar.endpoints")}
            data-tooltip={t("sidebar.endpoints")}
          >
            <Webhook size={18} />
            <span>{t("sidebar.endpoints")}</span>
          </button>
          <button
            className={`nav-item ${page === "events" ? "selected" : ""}`}
            data-page="events"
            onClick={() => onNavigate("events")}
            aria-label={t("sidebar.events")}
            data-tooltip={t("sidebar.events")}
          >
            <Radio size={18} />
            <span>{t("sidebar.events")}</span>
          </button>
          <button
            className={`nav-item ${page === "deliveries" ? "selected" : ""}`}
            data-page="deliveries"
            onClick={() => onNavigate("deliveries")}
            aria-label={t("sidebar.deliveries")}
            data-tooltip={t("sidebar.deliveries")}
          >
            <span className="delivery-icon">
              <Activity size={18} />
              <svg
                className="delivery-icon-signal"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path
                  d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"
                  pathLength="100"
                />
              </svg>
            </span>
            <span>{t("sidebar.deliveries")}</span>
          </button>
        </div>
        <div className="nav-section">
          <span className="nav-label">{t("sidebar.management")}</span>
          <button
            className={`nav-item ${page === "settings" ? "selected" : ""}`}
            data-page="settings"
            onClick={() => onNavigate("settings")}
            aria-label={t("sidebar.settings")}
            data-tooltip={t("sidebar.settings")}
          >
            <Settings size={18} />
            <span>{t("sidebar.settings")}</span>
          </button>
          <button
            className={`nav-item ${page === "documentation" ? "selected" : ""}`}
            data-page="documentation"
            onClick={() => onNavigate("documentation")}
            aria-label={t("sidebar.documentation")}
            data-tooltip={t("sidebar.documentation")}
          >
            <span className="documentation-icon">
              <svg
                className="documentation-book"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 4.5C6.4 3.8 9.7 4.7 12 6.8C14.3 4.7 17.6 3.8 21 4.5V19.2C17.5 18.5 14.2 19.2 12 21C9.8 19.2 6.5 18.5 3 19.2V4.5Z" />
                <path d="M12 6.8V21" />
                <path d="M5.5 7.2C7.5 7.1 9.5 7.7 10.5 8.6V17.8C9 16.9 7.3 16.5 5.5 16.7V7.2Z" />
                <path d="M18.5 7.2C16.5 7.1 14.5 7.7 13.5 8.6V17.8C15 16.9 16.7 16.5 18.5 16.7V7.2Z" />
                <path d="M4 20.5C7 19.9 9.8 20.5 12 22C14.2 20.5 17 19.9 20 20.5" />
              </svg>
              <svg
                className="documentation-page-flip"
                viewBox="0 0 24 24"
                fill="currentColor"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path
                  className="documentation-page-sheet"
                  fillOpacity="1"
                  d="M12 6.8C14.3 4.7 17.6 3.8 21 4.5V19.2C17.5 18.5 14.2 19.2 12 21V6.8Z"
                />
              </svg>
            </span>
            <span>{t("sidebar.documentation")}</span>
          </button>
        </div>
        <div className="sidebar-bottom">
          <button
            ref={sessionButtonRef}
            type="button"
            className="user-profile session-trigger"
            data-tooltip={t("sidebar.localSession")}
            aria-label={t("sidebar.localSession")}
            aria-haspopup="dialog"
            aria-expanded={isSessionOpen}
            aria-controls="session-popover"
            onClick={() => {
              setIsWorkspaceOpen(false);
              setIsSessionOpen((current) => !current);
            }}
          >
            <span className="user-avatar">API</span>
            <span className="workspace-copy">
              <strong>{t("sidebar.localSession")}</strong>
              <span>{currentApiKey?.name ?? t("sidebar.sessionActive")}</span>
            </span>
            <ChevronDown size={15} className={isSessionOpen ? "is-open" : ""} />
          </button>
        </div>
      </aside>
      {isWorkspaceOpen &&
        popoverPosition &&
        createPortal(
          <div
            ref={workspacePopoverRef}
            id="workspace-popover"
            className={`workspace-popover${focusMode ? " focus-mode" : ""}`}
            role="dialog"
            aria-labelledby="workspace-popover-title"
            style={popoverPosition}
          >
            <div
              className="workspace-popover__heading"
              id="workspace-popover-title"
            >
              {t("sidebar.workspaceDetails")}
            </div>
            {tenantQuery.isPending ? (
              <p className="workspace-popover__status">{t("common.loading")}</p>
            ) : tenantQuery.isError ? (
              <div className="workspace-popover__error">
                <p>{t("sidebar.workspaceLoadError")}</p>
                <button
                  type="button"
                  onClick={() => void tenantQuery.refetch()}
                >
                  {t("common.retry")}
                </button>
              </div>
            ) : tenantQuery.data ? (
              <>
                <div className="workspace-popover__identity">
                  <span className="workspace-popover__avatar">
                    {(
                      tenantQuery.data.name.trim().charAt(0) || "R"
                    ).toUpperCase()}
                  </span>
                  <strong>{tenantQuery.data.name}</strong>
                </div>
                <dl className="workspace-popover__details">
                  <div>
                    <dt>{t("sidebar.workspaceCreated")}</dt>
                    <dd>{formatDate(tenantQuery.data.createdAt, locale)}</dd>
                  </div>
                  <div>
                    <dt>{t("sidebar.workspaceId")}</dt>
                    <dd>
                      <code>{tenantQuery.data.id}</code>
                    </dd>
                  </div>
                </dl>
              </>
            ) : null}
          </div>,
          document.body,
        )}
      {isSessionOpen &&
        sessionPopoverPosition &&
        createPortal(
          <div
            ref={sessionPopoverRef}
            id="session-popover"
            className={`session-popover${focusMode ? " focus-mode" : ""}`}
            role="dialog"
            aria-labelledby="session-popover-title"
            style={sessionPopoverPosition}
          >
            <div
              className="workspace-popover__heading"
              id="session-popover-title"
            >
              {t("sidebar.sessionTitle")}
            </div>
            <div className="session-popover__status">
              <span className="status-dot online" />
              <span>{t("sidebar.sessionActive")}</span>
            </div>
            <p className="session-popover__description">
              {currentApiKey
                ? `${currentApiKey.name} · ${currentApiKey.keyPrefix}••••`
                : t("sidebar.sessionDescription")}
            </p>
            <button
              type="button"
              className="session-popover__logout"
              onClick={onLogout}
            >
              <LogOut size={15} />
              <span>{t("sidebar.logout")}</span>
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
