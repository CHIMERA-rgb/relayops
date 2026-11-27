import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Copy } from "lucide-react";
import { useI18n } from "../i18n/i18n-context";

interface CopyButtonProps {
  value: string;
  label?: string;
  className?: string;
  showLabel?: boolean;
}

export function CopyButton({
  value,
  label,
  className,
  showLabel = false,
}: CopyButtonProps) {
  const { t } = useI18n();
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");
  const timeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  const feedback =
    status === "copied"
      ? t("common.copied")
      : status === "error"
        ? t("common.copyFailed")
        : "";

  async function handleCopy() {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
    }

    try {
      await navigator.clipboard.writeText(value);
      setStatus("copied");
    } catch {
      setStatus("error");
    }

    timeoutRef.current = window.setTimeout(() => {
      setStatus("idle");
      timeoutRef.current = null;
    }, 2000);
  }

  return (
    <span className="copy-control">
      <button
        type="button"
        className={(
          "copy-button " +
          (showLabel ? "copy-button-with-label " : "") +
          (className ?? "")
        ).trim()}
        onClick={() => void handleCopy()}
        aria-label={label ?? t("common.copy")}
        title={feedback || label || t("common.copy")}
      >
        {status === "copied" ? (
          <Check size={14} />
        ) : status === "error" ? (
          <AlertCircle size={14} />
        ) : (
          <Copy size={14} />
        )}
        {showLabel && <span>{label ?? t("common.copy")}</span>}
      </button>
      {feedback && (
        <span
          className={"copy-feedback copy-feedback-" + status}
          role="status"
          aria-live="polite"
        >
          {feedback}
        </span>
      )}
    </span>
  );
}
