export const API_KEY_STORAGE_KEY = "relayops.api-key";

type AuthListener = () => void;

const listeners = new Set<AuthListener>();

let currentApiKey = window.sessionStorage.getItem(API_KEY_STORAGE_KEY);
let sessionRevision = 0;

export function getApiKeySnapshot(): string | null {
  return currentApiKey;
}

export function getSessionRevision(): number {
  return sessionRevision;
}

export function subscribeAuth(listener: AuthListener): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function setSessionApiKey(apiKey: string | null): void {
  if (currentApiKey === apiKey) {
    return;
  }

  if (apiKey === null) {
    window.sessionStorage.removeItem(API_KEY_STORAGE_KEY);
  } else {
    window.sessionStorage.setItem(API_KEY_STORAGE_KEY, apiKey);
  }

  currentApiKey = apiKey;
  sessionRevision += 1;

  for (const listener of listeners) {
    listener();
  }
}

export function isCurrentApiKey(apiKey: string): boolean {
  return currentApiKey === apiKey;
}

export function notifyUnauthorized(apiKey: string): void {
  if (isCurrentApiKey(apiKey)) {
    setSessionApiKey(null);
  }
}
