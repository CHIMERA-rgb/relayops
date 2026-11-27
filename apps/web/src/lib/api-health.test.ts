import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { API_HEALTH_TIMEOUT_MS, fetchApiHealth } from "./api-health";

describe("API health status", () => {
  let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

  beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("maps HTTP 200 to connected", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));

    await expect(fetchApiHealth(new AbortController().signal)).resolves.toBe(
      "connected",
    );
  });

  it("maps HTTP 503 to degraded", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }));

    await expect(fetchApiHealth(new AbortController().signal)).resolves.toBe(
      "degraded",
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/health",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("maps unexpected HTTP statuses to unreachable", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 500 }));

    await expect(fetchApiHealth(new AbortController().signal)).resolves.toBe(
      "unreachable",
    );
  });

  it("returns unreachable and aborts the request after five seconds", async () => {
    vi.useFakeTimers();

    let requestSignal: AbortSignal | undefined;
    fetchMock.mockImplementation((_input, init) => {
      requestSignal = init?.signal as AbortSignal;
      return new Promise<Response>(() => {});
    });

    const pendingCheck = fetchApiHealth(new AbortController().signal);

    await vi.advanceTimersByTimeAsync(API_HEALTH_TIMEOUT_MS);

    await expect(pendingCheck).resolves.toBe("unreachable");
    expect(requestSignal?.aborted).toBe(true);
  });

  it("preserves caller-initiated aborts instead of treating them as timeouts", async () => {
    const controller = new AbortController();

    fetchMock.mockImplementation(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true },
          );
        }),
    );

    const pendingCheck = fetchApiHealth(controller.signal);
    controller.abort();

    await expect(pendingCheck).rejects.toMatchObject({ name: "AbortError" });
  });
});
