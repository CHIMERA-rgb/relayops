export type ApiHealthStatus = "connected" | "degraded" | "unreachable";

export const API_HEALTH_TIMEOUT_MS = 5_000;

export async function fetchApiHealth(
  signal: AbortSignal,
  timeoutMs = API_HEALTH_TIMEOUT_MS,
): Promise<ApiHealthStatus> {
  const requestController = new AbortController();
  const abortFromCaller = () => requestController.abort(signal.reason);

  if (signal.aborted) {
    abortFromCaller();
  } else {
    signal.addEventListener("abort", abortFromCaller, { once: true });
  }

  let didTimeout = false;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeoutId = setTimeout(() => {
      didTimeout = true;
      requestController.abort();
      reject(new Error("API health check timed out"));
    }, timeoutMs);
  });

  try {
    const response = await Promise.race([
      fetch("/api/health", {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        credentials: "same-origin",
        signal: requestController.signal,
      }),
      timeoutPromise,
    ]);

    if (response.status === 200) return "connected";
    if (response.status === 503) return "degraded";
    return "unreachable";
  } catch (error) {
    if (didTimeout) return "unreachable";
    throw error;
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
    signal.removeEventListener("abort", abortFromCaller);
  }
}
