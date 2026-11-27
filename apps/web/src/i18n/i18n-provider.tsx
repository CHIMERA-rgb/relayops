import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  dictionaries,
  LOCALE_STORAGE_KEY,
  type Locale,
  type TranslationKey,
} from "./messages";
import { I18nContext } from "./i18n-context";

function isLocale(value: string | null): value is Locale {
  return value === "en" || value === "tr";
}

function getInitialLocale(): Locale {
  if (typeof window !== "undefined") {
    try {
      const storedLocale = window.localStorage.getItem(LOCALE_STORAGE_KEY);

      if (isLocale(storedLocale)) {
        return storedLocale;
      }
    } catch {
      // Browser storage may be unavailable.
    }
  }

  if (typeof navigator !== "undefined") {
    const browserLocales = navigator.languages.length
      ? navigator.languages
      : [navigator.language];

    if (
      browserLocales.some((language) => language.toLowerCase().startsWith("tr"))
    ) {
      return "tr";
    }
  }

  return "en";
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(getInitialLocale);

  const setLocale = useCallback((nextLocale: Locale) => {
    setLocaleState(nextLocale);
  }, []);

  const t = useCallback(
    (key: TranslationKey) => dictionaries[locale][key],
    [locale],
  );

  useEffect(() => {
    document.documentElement.lang = locale;

    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // The application remains usable when browser storage is unavailable.
    }
  }, [locale]);

  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      if (event.key === LOCALE_STORAGE_KEY && isLocale(event.newValue)) {
        setLocaleState(event.newValue);
      }
    }

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const value = useMemo(
    () => ({ locale, setLocale, t }),
    [locale, setLocale, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
