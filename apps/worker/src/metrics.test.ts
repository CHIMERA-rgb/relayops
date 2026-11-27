import { describe, expect, it } from "vitest";

import { WorkerMetrics } from "./metrics.js";

describe("WorkerMetrics", () => {
  it("creates an isolated registry with the expected metrics", async () => {
    const metrics = new WorkerMetrics();
    const output = await metrics.render();

    expect(output).toContain("relayops_worker_delivery_attempts_total");
    expect(output).toContain("relayops_worker_retries_scheduled_total");
    expect(output).toContain("relayops_worker_dead_lettered_total");
    expect(output).toContain("relayops_worker_poll_errors_total");
    expect(output).toContain("relayops_worker_lease_losses_total");
    expect(output).toContain("relayops_worker_persistence_errors_total");
    expect(output).toContain("relayops_worker_active_deliveries");
    expect(output).toContain("relayops_worker_up");
    expect(output).toContain("relayops_worker_delivery_duration_seconds");
    expect(output).toContain("relayops_worker_queue_wait_seconds");
  });

  it("tracks persisted delivery outcomes and transitions", async () => {
    const metrics = new WorkerMetrics();

    metrics.recordAttemptOutcome("succeeded");
    metrics.recordAttemptOutcome("failed");
    metrics.recordRetryScheduled();
    metrics.recordDeadLettered(2);
    metrics.recordPollingError();
    metrics.recordLeaseLoss(3);
    metrics.recordPersistenceError();

    const output = await metrics.render();

    expect(output).toContain(
      'relayops_worker_delivery_attempts_total{outcome="succeeded"} 1',
    );
    expect(output).toContain(
      'relayops_worker_delivery_attempts_total{outcome="failed"} 1',
    );
    expect(output).toContain("relayops_worker_retries_scheduled_total 1");
    expect(output).toContain("relayops_worker_dead_lettered_total 2");
    expect(output).toContain("relayops_worker_poll_errors_total 1");
    expect(output).toContain("relayops_worker_lease_losses_total 3");
    expect(output).toContain("relayops_worker_persistence_errors_total 1");
  });

  it("tracks active deliveries without allowing negative values", async () => {
    const metrics = new WorkerMetrics();

    metrics.deliveryStarted();
    metrics.deliveryStarted();

    expect(await metrics.render()).toContain(
      "relayops_worker_active_deliveries 2",
    );

    metrics.deliveryFinished();

    expect(await metrics.render()).toContain(
      "relayops_worker_active_deliveries 1",
    );

    metrics.deliveryFinished();
    metrics.deliveryFinished();

    expect(await metrics.render()).toContain(
      "relayops_worker_active_deliveries 0",
    );
  });

  it("tracks worker lifecycle and readiness independently", async () => {
    const metrics = new WorkerMetrics();

    expect(metrics.isReady()).toBe(false);

    metrics.setWorkerUp(true);
    metrics.setReady(true);

    expect(metrics.isReady()).toBe(true);

    metrics.setReady(false);

    expect(metrics.isReady()).toBe(false);

    const output = await metrics.render();

    expect(output).toContain("relayops_worker_up 1");
  });
});
