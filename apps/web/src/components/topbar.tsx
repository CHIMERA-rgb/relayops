import { CircleHelp, Moon, Sun } from "lucide-react";
import { useI18n } from "../i18n/i18n-context";
import { ApiStatusIndicator } from "./api-status-indicator";

interface TopbarProps {
  focusMode: boolean;
  onToggleFocusMode: () => void;
  onOpenHelp: () => void;
  isHelpOpen: boolean;
  avatarLabel: string;
  className?: string;
}

export function Topbar({
  focusMode,
  onToggleFocusMode,
  onOpenHelp,
  isHelpOpen,
  avatarLabel,
  className,
}: TopbarProps) {
  const { t } = useI18n();

  return (
    <header className={`topbar${className ? ` ${className}` : ""}`}>
      <div className="topbar-leading">
        <ApiStatusIndicator />
      </div>
      <div className="topbar-actions">
        <span className="environment-badge">
          <span className="status-dot online" />
          {t("topbar.development")}
        </span>
        <button
          type="button"
          className={`icon-button theme-swap-button${focusMode ? " active" : ""}`}
          data-tooltip={
            isHelpOpen
              ? undefined
              : t(
                  focusMode
                    ? "topbar.disableFocusMode"
                    : "topbar.enableFocusMode",
                )
          }
          aria-label={t(
            focusMode ? "topbar.disableFocusMode" : "topbar.enableFocusMode",
          )}
          aria-pressed={focusMode}
          onClick={onToggleFocusMode}
        >
          {focusMode ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <button
          type="button"
          className={`icon-button${isHelpOpen ? " active" : ""}`}
          data-help-trigger
          data-tooltip={isHelpOpen ? undefined : t("topbar.help")}
          aria-label={t("topbar.help")}
          aria-expanded={isHelpOpen}
          aria-controls="page-help-panel"
          onClick={onOpenHelp}
        >
          <CircleHelp size={18} />
        </button>
        <div className="topbar-avatar" aria-label="Workspace avatar">
          {avatarLabel}
        </div>
      </div>
    </header>
  );
}
