import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Check, LoaderCircle, X } from "lucide-react";
import type { Endpoint } from "../lib/api-client";
import { useI18n } from "../i18n/i18n-context";

type EndpointUrlModalProps = {
  endpoint: Endpoint;
  onClose: () => void;
  onSave: (input: { name: string; url: string }) => void;
  pending: boolean;
  error: string;
};

export function EndpointUrlModal({
  endpoint,
  onClose,
  onSave,
  pending,
  error,
}: EndpointUrlModalProps) {
  const { t } = useI18n();
  const [name, setName] = useState(endpoint.name);
  const [url, setUrl] = useState(endpoint.url);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const normalizedName = name.trim();
  const normalizedUrl = url.trim();

  const hasChanges =
    normalizedName !== endpoint.name || normalizedUrl !== endpoint.url;

  const isValid =
    normalizedName.length > 0 &&
    normalizedName.length <= 120 &&
    normalizedUrl.length > 0 &&
    normalizedUrl.length <= 2048;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pending || !hasChanges || !isValid) {
      return;
    }

    onSave({
      name: normalizedName,
      url: normalizedUrl,
    });
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) {
          onClose();
        }
      }}
    >
      <section
        className="modal endpoint-url-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="endpoint-url-modal-title"
      >
        <div className="modal-header">
          <div>
            <span className="eyebrow">{t("endpointUrlModal.eyebrow")}</span>
            <h2 id="endpoint-url-modal-title">{t("endpointUrlModal.title")}</h2>
          </div>

          <button
            type="button"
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
              type="text"
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("endpointUrlModal.namePlaceholder")}
              minLength={1}
              maxLength={120}
              required
              disabled={pending}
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
              disabled={pending}
            />
            <small>{t("endpointUrlModal.urlHint")}</small>
          </label>

          <label className="field">
            <span>{t("endpointUrlModal.maxAttempts")}</span>
            <input
              type="number"
              value={endpoint.maxAttempts}
              readOnly
              aria-readonly="true"
            />
            <small>{t("endpointUrlModal.maxAttemptsHint")}</small>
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
              {t("endpointUrlModal.cancel")}
            </button>

            <button
              type="submit"
              className="button button-primary"
              disabled={pending || !hasChanges || !isValid}
            >
              {pending ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <Check size={16} />
              )}
              {t("endpointUrlModal.save")}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
