import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("api-client authentication", () => {
  const storage = new Map<string, string>();

  const sessionStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      storage.set(key, value);
    },
    removeItem: (key: string) => {
      storage.delete(key);
    },
  };

  beforeEach(() => {
    storage.clear();
    vi.resetModules();
    vi.stubGlobal("window", { sessionStorage });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("sends the active API key as a bearer token", async () => {
    const apiKey = "ro_live_current";
    const auth = await import("./auth-session");
    const { getEndpoints } = await import("./api-client");

    auth.setSessionApiKey(apiKey);

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(getEndpoints(apiKey)).resolves.toEqual([]);

    const requestInit = fetchMock.mock.calls[0]?.[1];
    expect(new Headers(requestInit?.headers).get("Authorization")).toBe(
      `Bearer ${apiKey}`,
    );
  });

  it("allows the initial authentication request before a session exists", async () => {
    const apiKey = "ro_live_initial";
    const auth = await import("./auth-session");
    const { authenticateTenant } = await import("./api-client");
    const tenant = {
      id: "cfd73952-c2c0-42eb-b1f8-87ca624c5b7e",
      name: "acme",
      createdAt: "2026-11-07T20:32:02.828Z",
      updatedAt: "2026-11-07T20:32:02.828Z",
    };

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ data: tenant }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(authenticateTenant(apiKey)).resolves.toEqual(tenant);
    expect(auth.getApiKeySnapshot()).toBeNull();

    const requestInit = fetchMock.mock.calls[0]?.[1];
    expect(new Headers(requestInit?.headers).get("Authorization")).toBe(
      `Bearer ${apiKey}`,
    );
  });

  it("discards initial authentication if another session starts while it is pending", async () => {
    const initialApiKey = "ro_live_initial";
    const newerApiKey = "ro_live_newer";
    const auth = await import("./auth-session");
    const { authenticateTenant } = await import("./api-client");

    let resolveFetch!: (response: Response) => void;
    const pendingResponse = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockReturnValue(pendingResponse),
    );

    const request = authenticateTenant(initialApiKey);
    auth.setSessionApiKey(newerApiKey);

    resolveFetch(
      new Response(
        JSON.stringify({
          data: {
            id: "cfd73952-c2c0-42eb-b1f8-87ca624c5b7e",
            name: "acme",
            createdAt: "2026-11-07T20:32:02.828Z",
            updatedAt: "2026-11-07T20:32:02.828Z",
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(auth.getApiKeySnapshot()).toBe(newerApiKey);
  });

  it("clears the active session after a 401 response", async () => {
    const apiKey = "ro_live_current";
    const auth = await import("./auth-session");
    const { getEndpoints } = await import("./api-client");

    auth.setSessionApiKey(apiKey);

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              code: "UNAUTHORIZED",
              message: "Invalid API key",
            },
          }),
          {
            status: 401,
            headers: { "Content-Type": "application/json" },
          },
        ),
      ),
    );

    await expect(getEndpoints(apiKey)).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
      code: "UNAUTHORIZED",
    });
    expect(auth.getApiKeySnapshot()).toBeNull();
  });

  it("does not clear a newer session when an outdated request returns 401", async () => {
    const oldApiKey = "ro_live_old";
    const newApiKey = "ro_live_new";
    const auth = await import("./auth-session");
    const { getEndpoints } = await import("./api-client");

    auth.setSessionApiKey(oldApiKey);

    let resolveFetch!: (response: Response) => void;
    const pendingResponse = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockReturnValue(pendingResponse),
    );

    const request = getEndpoints(oldApiKey);
    auth.setSessionApiKey(newApiKey);

    resolveFetch(
      new Response(
        JSON.stringify({
          error: {
            code: "UNAUTHORIZED",
            message: "Invalid API key",
          },
        }),
        {
          status: 401,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(auth.getApiKeySnapshot()).toBe(newApiKey);
  });

  it("discards a successful response from an outdated session", async () => {
    const oldApiKey = "ro_live_old";
    const newApiKey = "ro_live_new";
    const auth = await import("./auth-session");
    const { getEndpoints } = await import("./api-client");

    auth.setSessionApiKey(oldApiKey);

    let resolveFetch!: (response: Response) => void;
    const pendingResponse = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });

    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockReturnValue(pendingResponse),
    );

    const request = getEndpoints(oldApiKey);
    auth.setSessionApiKey(newApiKey);

    resolveFetch(
      new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(auth.getApiKeySnapshot()).toBe(newApiKey);
  });
});
