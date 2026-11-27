import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AuthScreen } from "./components/auth-screen";
import { Dashboard } from "./components/dashboard";
import { TooltipLayer } from "./components/tooltip-layer";
import {
  getApiKeySnapshot,
  setSessionApiKey,
  subscribeAuth,
} from "./lib/auth-session";

export default function App() {
  const queryClient = useQueryClient();

  useEffect(() => {
    function handleSelectAll(event: KeyboardEvent) {
      if (
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== "a" ||
        event.altKey ||
        event.defaultPrevented ||
        event.isComposing
      ) {
        return;
      }

      const target = event.target instanceof Element ? event.target : null;

      if (
        target?.closest(
          'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]',
        )
      ) {
        return;
      }

      const isVisible = (element: HTMLElement) =>
        element.getClientRects().length > 0 &&
        getComputedStyle(element).visibility !== "hidden";

      const activeDialog = Array.from(
        document.querySelectorAll<HTMLElement>(
          '.modal-backdrop [role="dialog"][aria-modal="true"]',
        ),
      ).find(isVisible);

      const activePopover = Array.from(
        document.querySelectorAll<HTMLElement>(
          ".workspace-popover, .session-popover",
        ),
      ).find(isVisible);

      const scope =
        target?.closest<HTMLElement>(
          '.modal-backdrop [role="dialog"][aria-modal="true"], .workspace-popover, .session-popover',
        ) ??
        activeDialog ??
        activePopover ??
        document.querySelector<HTMLElement>(".page-content, .auth-page");

      if (!scope) return;

      const selection = window.getSelection();
      if (!selection) return;

      event.preventDefault();

      const range = document.createRange();
      range.selectNodeContents(scope);

      selection.removeAllRanges();
      selection.addRange(range);
    }

    document.addEventListener("keydown", handleSelectAll);

    return () => {
      document.removeEventListener("keydown", handleSelectAll);
    };
  }, []);

  const subscribe = useCallback(
    (onStoreChange: () => void) =>
      subscribeAuth(() => {
        queryClient.clear();
        onStoreChange();
      }),
    [queryClient],
  );

  const apiKey = useSyncExternalStore(
    subscribe,
    getApiKeySnapshot,
    getApiKeySnapshot,
  );

  const authenticate = useCallback((key: string) => {
    setSessionApiKey(key);
  }, []);

  const logout = useCallback(() => {
    setSessionApiKey(null);
  }, []);

  return apiKey ? (
    <>
      <Dashboard apiKey={apiKey} onLogout={logout} />
      <TooltipLayer />
    </>
  ) : (
    <AuthScreen onAuthenticated={authenticate} />
  );
}
