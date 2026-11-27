import { useState } from "react";
import { Check, Copy, ShieldCheck, X } from "lucide-react";
import { useI18n } from "../i18n/i18n-context";

type SecretModalProps = {
  secret: string;
  onClose: () => void;
};

export function SecretModal({ secret, onClose }: SecretModalProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  async function copySecret() {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      setError("");
    } catch {
      setError(t("secretModal.copyError"));
    }
  }

  return (
    <div className="modal-backdrop">
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="secret-modal-title"
      >
        <div className="modal-header">
          <div>
            <span className="eyebrow">{t("secretModal.eyebrow")}</span>
            <h2 id="secret-modal-title">{t("secretModal.title")}</h2>
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label={t("common.close")}
            data-tooltip={t("common.close")}
          >
            <X size={19} />
          </button>
        </div>

        <div className="secret-notice">
          <ShieldCheck size={19} />
          {t("secretModal.notice")}
        </div>

        <code className="secret-value">{secret}</code>

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}

        <div className="modal-actions">
          <button className="button button-secondary" onClick={onClose}>
            {t("secretModal.close")}
          </button>
          <button
            className="button button-primary"
            onClick={() => void copySecret()}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
            {copied ? t("secretModal.copied") : t("secretModal.copy")}
          </button>
        </div>
      </section>
    </div>
  );
}
