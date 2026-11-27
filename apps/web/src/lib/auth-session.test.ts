import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("auth-session", () => {
  const storage = new Map<string, string>();

  const getItem = vi.fn((key: string) => storage.get(key) ?? null);
  const setItem = vi.fn((key: string, value: string) => {
    storage.set(key, value);
  });
  const removeItem = vi.fn((key: string) => {
    storage.delete(key);
  });

  const sessionStorage = { getItem, setItem, removeItem };

  beforeEach(() => {
    storage.clear();
    vi.clearAllMocks();
    vi.resetModules();

    vi.stubGlobal("window", { sessionStorage });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("restores the API key from session storage", async () => {
    storage.set("relayops.api-key", "ro_live_existing");

    const auth = await import("./auth-session");

    expect(auth.getApiKeySnapshot()).toBe("ro_live_existing");
  });

  it("persists a new API key and notifies subscribers", async () => {
    const auth = await import("./auth-session");
    const listener = vi.fn();

    auth.subscribeAuth(listener);
    auth.setSessionApiKey("ro_live_new");

    expect(setItem).toHaveBeenCalledWith("relayops.api-key", "ro_live_new");
    expect(auth.getApiKeySnapshot()).toBe("ro_live_new");
    expect(listener).toHaveBeenCalledOnce();
  });

  it("does not notify subscribers when the API key is unchanged", async () => {
    const auth = await import("./auth-session");
    const listener = vi.fn();

    auth.subscribeAuth(listener);
    auth.setSessionApiKey("ro_live_same");
    listener.mockClear();

    auth.setSessionApiKey("ro_live_same");

    expect(listener).not.toHaveBeenCalled();
    expect(setItem).toHaveBeenCalledOnce();
  });

  it("clears the API key on logout", async () => {
    storage.set("relayops.api-key", "ro_live_existing");

    const auth = await import("./auth-session");
    const listener = vi.fn();

    auth.subscribeAuth(listener);
    auth.setSessionApiKey(null);

    expect(removeItem).toHaveBeenCalledWith("relayops.api-key");
    expect(auth.getApiKeySnapshot()).toBeNull();
    expect(listener).toHaveBeenCalledOnce();
  });

  it("ignores unauthorized responses from an outdated session", async () => {
    const auth = await import("./auth-session");
    const listener = vi.fn();

    auth.setSessionApiKey("ro_live_new");
    auth.subscribeAuth(listener);

    auth.notifyUnauthorized("ro_live_old");

    expect(auth.getApiKeySnapshot()).toBe("ro_live_new");
    expect(listener).not.toHaveBeenCalled();
  });

  it("clears the current session after an unauthorized response", async () => {
    const auth = await import("./auth-session");
    const listener = vi.fn();

    auth.setSessionApiKey("ro_live_current");
    auth.subscribeAuth(listener);

    auth.notifyUnauthorized("ro_live_current");

    expect(auth.getApiKeySnapshot()).toBeNull();
    expect(removeItem).toHaveBeenCalledWith("relayops.api-key");
    expect(listener).toHaveBeenCalledOnce();
  });

  it("stops notifying an unsubscribed listener", async () => {
    const auth = await import("./auth-session");
    const listener = vi.fn();

    const unsubscribe = auth.subscribeAuth(listener);
    unsubscribe();

    auth.setSessionApiKey("ro_live_new");

    expect(listener).not.toHaveBeenCalled();
  });
});
