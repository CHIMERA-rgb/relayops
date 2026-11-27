import { afterEach, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";

import {
  closeMetricsServer,
  createMetricsServer,
  listenMetricsServer,
} from "./metrics-server.js";

import { WorkerMetrics } from "./metrics.js";

describe("metrics server", () => {
  const servers: ReturnType<typeof createMetricsServer>[] = [];

  afterEach(async () => {
    await Promise.all(servers.map((server) => closeMetricsServer(server)));

    servers.length = 0;
  });

  async function startServer(metrics: WorkerMetrics) {
    const server = createMetricsServer(metrics);

    servers.push(server);

    await listenMetricsServer(server, "127.0.0.1", 0);

    const address = server.address() as AddressInfo;

    return `http://127.0.0.1:${address.port}`;
  }

  it("serves liveness independently of worker readiness", async () => {
    const metrics = new WorkerMetrics();
    const baseUrl = await startServer(metrics);

    const health = await fetch(`${baseUrl}/health`);
    const readiness = await fetch(`${baseUrl}/ready`);

    expect(health.status).toBe(200);
    expect(await health.text()).toBe("ok");

    expect(readiness.status).toBe(503);
    expect(await readiness.text()).toBe("not ready");
  });

  it("returns ready only when the worker accepts work", async () => {
    const metrics = new WorkerMetrics();
    const baseUrl = await startServer(metrics);

    metrics.setReady(true);

    const response = await fetch(`${baseUrl}/ready`);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("ready");

    metrics.setReady(false);

    const shutdownResponse = await fetch(`${baseUrl}/ready`);

    expect(shutdownResponse.status).toBe(503);
  });

  it("exposes Prometheus metrics", async () => {
    const metrics = new WorkerMetrics();
    const baseUrl = await startServer(metrics);

    metrics.recordPollingError();

    const response = await fetch(`${baseUrl}/metrics`);
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/plain");
    expect(body).toContain("relayops_worker_poll_errors_total 1");
  });

  it("returns 404 for unknown routes", async () => {
    const metrics = new WorkerMetrics();
    const baseUrl = await startServer(metrics);

    const response = await fetch(`${baseUrl}/unknown`);

    expect(response.status).toBe(404);
    expect(await response.text()).toBe("Not found");
  });

  it("rejects non-GET methods", async () => {
    const metrics = new WorkerMetrics();
    const baseUrl = await startServer(metrics);

    const response = await fetch(`${baseUrl}/health`, {
      method: "POST",
    });

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET");
  });
});
