import { useEffect, useRef } from "react";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Building2,
  FileText,
  Filter,
  KeyRound,
  List,
  PackageCheck,
  RefreshCw,
  ToggleRight,
  Webhook,
  X,
  type LucideIcon,
} from "lucide-react";
import type { Page } from "../lib/types";
import { useI18n } from "../i18n/i18n-context";
import type { TranslationKey } from "../i18n/messages";

interface HelpSection {
  title: TranslationKey;
  body: TranslationKey;
  icon: LucideIcon;
}

interface PageHelpContent {
  intro: TranslationKey;
  sections: readonly HelpSection[];
  documentationAnchor: string;
  documentationLink: TranslationKey;
}

const PAGE_HELP: Record<Page, PageHelpContent> = {
  overview: {
    intro: "help.overview.intro",
    sections: [
      {
        title: "help.overview.metricsTitle",
        body: "help.overview.metricsBody",
        icon: BarChart3,
      },
      {
        title: "help.overview.activityTitle",
        body: "help.overview.activityBody",
        icon: Activity,
      },
    ],
    documentationAnchor: "dashboard",
    documentationLink: "help.documentationLink.overview",
  },
  endpoints: {
    intro: "help.endpoints.intro",
    sections: [
      {
        title: "help.endpoints.configurationTitle",
        body: "help.endpoints.configurationBody",
        icon: ToggleRight,
      },
      {
        title: "help.endpoints.statusTitle",
        body: "help.endpoints.statusBody",
        icon: Webhook,
      },
    ],
    documentationAnchor: "endpoints",
    documentationLink: "help.documentationLink.endpoints",
  },
  events: {
    intro: "help.events.intro",
    sections: [
      {
        title: "help.events.recordsTitle",
        body: "help.events.recordsBody",
        icon: List,
      },
      {
        title: "help.events.navigationTitle",
        body: "help.events.navigationBody",
        icon: RefreshCw,
      },
    ],
    documentationAnchor: "events",
    documentationLink: "help.documentationLink.events",
  },
  deliveries: {
    intro: "help.deliveries.intro",
    sections: [
      {
        title: "help.deliveries.filtersTitle",
        body: "help.deliveries.filtersBody",
        icon: Filter,
      },
      {
        title: "help.deliveries.detailsTitle",
        body: "help.deliveries.detailsBody",
        icon: PackageCheck,
      },
    ],
    documentationAnchor: "deliveries",
    documentationLink: "help.documentationLink.deliveries",
  },
  documentation: {
    intro: "help.documentation.intro",
    sections: [
      {
        title: "help.documentation.guidesTitle",
        body: "help.documentation.guidesBody",
        icon: BookOpen,
      },
      {
        title: "help.documentation.navigationTitle",
        body: "help.documentation.navigationBody",
        icon: FileText,
      },
    ],
    documentationAnchor: "getting-started",
    documentationLink: "help.documentationLink.documentation",
  },
  settings: {
    intro: "help.settings.intro",
    sections: [
      {
        title: "help.settings.workspaceTitle",
        body: "help.settings.workspaceBody",
        icon: Building2,
      },
      {
        title: "help.settings.keysTitle",
        body: "help.settings.keysBody",
        icon: KeyRound,
      },
    ],
    documentationAnchor: "tenant-settings",
    documentationLink: "help.documentationLink.settings",
  },
};

interface PageHelpPanelProps {
  page: Page;
  title: TranslationKey;
  onClose: () => void;
  onNavigateToDocs: (anchor: string) => void;
}

export function PageHelpPanel({
  page,
  title,
  onClose,
  onNavigateToDocs,
}: PageHelpPanelProps) {
  const { t } = useI18n();
  const content = PAGE_HELP[page];
  const panelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest("[data-help-trigger]")) return;
      if (!panelRef.current?.contains(event.target)) onClose();
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [onClose]);

  return (
    <aside
      ref={panelRef}
      id="page-help-panel"
      className="page-help-panel"
      role="complementary"
      aria-labelledby="page-help-title"
    >
      <div className="page-help-header">
        <h2 id="page-help-title">{t(title)}</h2>
        <button
          type="button"
          className="icon-button page-help-close"
          onClick={onClose}
          aria-label={t("help.close")}
          data-tooltip={t("help.close")}
        >
          <X size={18} />
        </button>
      </div>

      <div className="page-help-content">
        <p className="page-help-intro">{t(content.intro)}</p>
        <div className="page-help-sections">
          {content.sections.map((section) => {
            const Icon = section.icon;

            return (
              <div className="page-help-section" key={section.title}>
                <span className="page-help-section-icon" aria-hidden="true">
                  <Icon size={15} />
                </span>
                <div className="page-help-section-copy">
                  <h3>{t(section.title)}</h3>
                  <p>{t(section.body)}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <footer className="page-help-footer">
        <button
          type="button"
          className="page-help-documentation-link"
          onClick={() => onNavigateToDocs(content.documentationAnchor)}
        >
          <span>{t(content.documentationLink)}</span>
          <ArrowUpRight size={15} aria-hidden="true" />
        </button>
      </footer>
    </aside>
  );
}
