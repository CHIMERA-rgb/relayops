import type { Locale } from "../i18n/messages";

function getIntlLocale(locale: Locale): string {
  return locale === "tr" ? "tr-TR" : "en-US";
}

export function formatDate(value: string, locale: Locale): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return locale === "tr" ? "Geçersiz tarih" : "Invalid date";
  }

  return new Intl.DateTimeFormat(getIntlLocale(locale), {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatDuration(value: number | null, locale: Locale): string {
  if (value === null) return "—";

  if (value < 1000) {
    return `${new Intl.NumberFormat(getIntlLocale(locale), {
      maximumFractionDigits: 2,
    }).format(value)} ms`;
  }

  const seconds = new Intl.NumberFormat(getIntlLocale(locale), {
    maximumFractionDigits: 2,
  }).format(value / 1000);

  return `${seconds} ${locale === "tr" ? "sn" : "s"}`;
}

export function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export function formatPercentage(value: number, locale: Locale): string {
  return `${new Intl.NumberFormat(getIntlLocale(locale), {
    maximumFractionDigits: 1,
  }).format(value)}%`;
}
