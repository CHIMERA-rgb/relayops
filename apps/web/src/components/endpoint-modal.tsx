import { useState, type FormEvent } from "react";
import { AlertCircle, LoaderCircle, Plus, X } from "lucide-react";
import { useI18n } from "../i18n/i18n-context";

type EndpointModalProps = {
  onClose: () => void;
  onCreate: (input: { name: string; url: string; maxAttempts: number }) => void;
  pending: boolean;
  error: string;
};

export function EndpointModal({
  onClose,
  onCreate,
  pending,
  error,
}: EndpointModalProps) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [maxAttempts, setMaxAttempts] = useState(8);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onCreate({ name: name.trim(), url: url.trim(), maxAttempts });
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) onClose();
      }}
    >
      <section
        className="modal endpoint-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="endpoint-modal-title"
      >
        <div className="modal-header">
          <div>
            <span className="eyebrow">{t("endpointModal.eyebrow")}</span>
            <h2 id="endpoint-modal-title">{t("endpointModal.title")}</h2>
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label={t("common.close")}
            data-tooltip={t("common.close")}
            disabled={pending}
          >
            <X size={19} />
          </button>
        </div>

        <form onSubmit={submit} className="modal-form">
          <label className="field">
            <span>{t("endpointModal.name")}</span>
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("endpointModal.namePlaceholder")}
              minLength={2}
              maxLength={120}
              required
            />
          </label>

          <label className="field">
            <span>{t("endpointModal.url")}</span>
            <input
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://api.example.com/webhooks"
              maxLength={2048}
              required
            />
            <small>{t("endpointModal.urlHint")}</small>
          </label>

          <label className="field">
            <span>{t("endpointModal.maxAttempts")}</span>
            <input
              type="number"
              min={1}
              max={20}
              value={maxAttempts}
              onChange={(event) => setMaxAttempts(Number(event.target.value))}
              required
            />
          </label>

          {error && (
            <div className="form-error" role="alert">
              <AlertCircle size={16} />
              {error}
            </div>
          )}

          <div className="modal-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={onClose}
              disabled={pending}
            >
              {t("endpointModal.cancel")}
            </button>
            <button
              className="button button-primary"
              disabled={
                pending ||
                name.trim().length < 2 ||
                !url.trim() ||
                !Number.isInteger(maxAttempts) ||
                maxAttempts < 1 ||
                maxAttempts > 20
              }
            >
              {pending ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <Plus size={16} />
              )}
              {t("endpointModal.create")}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
