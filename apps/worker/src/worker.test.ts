import { describe, expect, it, vi } from "vitest";
import type { Database } from "@relayops/db";

import type { DeliveryResponse } from "./http-delivery.js";
import type { ClaimedDelivery, ClaimDeliveriesResult } from "./queue.js";
import type { AttemptPersistenceResult } from "./processor.js";
import { WorkerMetrics } from "./metrics.js";
import { runWorker, type WorkerDependencies } from "./worker.js";

function createBatch(
  deliveries: ClaimedDelivery[] = [],
): ClaimDeliveriesResult {
  return {
    deliveries,
    deadLetteredCount: 0,
    expiredLeaseCount: 0,
  };
}

function createDependencies() {
  return {
    db: {} as Database,

    config: {
      concurrency: 5,
      pollIntervalMs: 1_000,
      leaseDurationMs: 30_000,
      requestTimeoutMs: 10_000,
      endpointEncryptionKey: "test-encryption-key",
    },

    claimDeliveries: vi.fn(async () => createBatch()),

    recordAttemptResult: vi.fn(async (): Promise<AttemptPersistenceResult> => ({
      recorded: true,
      outcome: "succeeded",
    })),

    decryptEndpointSecret: vi.fn(() => "decrypted-secret"),

    deliverHttp: vi.fn(async () => ({
      statusCode: 200,
      responseBody: '{"ok":true}',
      durationMs: 125,
    })),

    logger: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    },

    sleep: vi.fn(async () => {}),
    shouldStop: vi.fn().mockReturnValue(true),
    metrics: new WorkerMetrics(),
  } satisfies WorkerDependencies;
}

function createDelivery(): ClaimedDelivery {
  return {
    id: "delivery-1",
    attemptCount: 1,
    leaseToken: "lease-token",
    leaseExpiresAt: new Date(Date.now() + 30_000),
    queueWaitMs: 250,
    eventId: "event-1",
    eventType: "invoice.created",
    eventPayload: { invoiceId: "invoice-1" },
    eventCreatedAt: new Date("2026-01-01T00:00:00.000Z"),
    endpointId: "endpoint-1",
    endpointUrl: "https://example.com/webhook",
    secretCiphertext: "encrypted-secret",
    secretKeyVersion: 1,
  };
}

describe("runWorker", () => {
  it("waits after an empty batch and stops cleanly", async () => {
    const dependencies = createDependencies();

    dependencies.shouldStop
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);

    await runWorker(dependencies);

    expect(dependencies.claimDeliveries).toHaveBeenCalledTimes(1);
    expect(dependencies.sleep).toHaveBeenCalledWith(1_000);

    expect(dependencies.logger.info).toHaveBeenCalledWith(
      "Worker stopped accepting new deliveries",
    );
  });

  it("processes claimed deliveries and persists successful responses", async () => {
    const dependencies = createDependencies();
    const delivery = createDelivery();

    dependencies.claimDeliveries.mockResolvedValueOnce(createBatch([delivery]));

    dependencies.shouldStop
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);

    await runWorker(dependencies);

    expect(dependencies.decryptEndpointSecret).toHaveBeenCalledWith(
      "encrypted-secret",
      "test-encryption-key",
    );

    expect(dependencies.deliverHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "https://example.com/webhook",
        secret: "decrypted-secret",
        deliveryId: "delivery-1",
        eventId: "event-1",
        eventType: "invoice.created",
        timeoutMs: 10_000,
      }),
    );

    expect(dependencies.recordAttemptResult).toHaveBeenCalledWith(
      dependencies.db,
      expect.objectContaining({
        deliveryId: "delivery-1",
        attemptNumber: 1,
        leaseToken: "lease-token",
        response: expect.objectContaining({
          statusCode: 200,
        }),
      }),
    );

    expect(dependencies.logger.info).toHaveBeenCalledWith(
      "Webhook delivery succeeded",
      expect.objectContaining({
        deliveryId: "delivery-1",
        attemptNumber: 1,
        statusCode: 200,
      }),
    );

    expect(dependencies.sleep).not.toHaveBeenCalled();
  });

  it("finishes the active batch before stopping", async () => {
    const dependencies = createDependencies();
    const delivery = createDelivery();

    let stopRequested = false;
    let resolveDelivery!: (response: DeliveryResponse) => void;
    let markDeliveryStarted!: () => void;

    const deliveryStarted = new Promise<void>((resolve) => {
      markDeliveryStarted = resolve;
    });

    dependencies.shouldStop.mockImplementation(() => stopRequested);

    dependencies.claimDeliveries.mockResolvedValueOnce(createBatch([delivery]));

    dependencies.deliverHttp.mockImplementationOnce(
      () =>
        new Promise<DeliveryResponse>((resolve) => {
          resolveDelivery = resolve;
          markDeliveryStarted();
        }),
    );

    const workerPromise = runWorker(dependencies);

    await deliveryStarted;
    stopRequested = true;

    resolveDelivery({
      statusCode: 200,
      responseBody: '{"ok":true}',
      durationMs: 125,
    });

    await workerPromise;

    expect(dependencies.recordAttemptResult).toHaveBeenCalledWith(
      dependencies.db,
      expect.objectContaining({
        deliveryId: delivery.id,
        leaseToken: delivery.leaseToken,
        response: expect.objectContaining({ statusCode: 200 }),
      }),
    );

    expect(dependencies.claimDeliveries).toHaveBeenCalledTimes(1);
    expect(dependencies.sleep).not.toHaveBeenCalled();

    expect(dependencies.logger.info).toHaveBeenCalledWith(
      "Worker stopped accepting new deliveries",
    );
  });

  it("does not send a delivery without a lease token", async () => {
    const dependencies = createDependencies();

    dependencies.claimDeliveries.mockResolvedValueOnce(
      createBatch([
        {
          ...createDelivery(),
          leaseToken: null,
        },
      ]),
    );

    dependencies.shouldStop
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);

    await runWorker(dependencies);

    expect(dependencies.decryptEndpointSecret).not.toHaveBeenCalled();
    expect(dependencies.deliverHttp).not.toHaveBeenCalled();
    expect(dependencies.recordAttemptResult).not.toHaveBeenCalled();

    expect(dependencies.logger.error).toHaveBeenCalledWith(
      "Claimed delivery has no lease token",
      { deliveryId: "delivery-1" },
    );
  });

  it("logs when a result is rejected because its lease is invalid", async () => {
    const dependencies = createDependencies();

    dependencies.claimDeliveries.mockResolvedValueOnce(
      createBatch([createDelivery()]),
    );

    dependencies.recordAttemptResult.mockResolvedValueOnce({
      recorded: false,
    });

    dependencies.shouldStop
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);

    await runWorker(dependencies);

    expect(dependencies.logger.warn).toHaveBeenCalledWith(
      "Delivery result ignored because its lease is no longer valid",
      {
        deliveryId: "delivery-1",
        attemptNumber: 1,
      },
    );

    expect(dependencies.logger.info).not.toHaveBeenCalledWith(
      "Webhook delivery succeeded",
      expect.anything(),
    );

    expect(dependencies.metrics.isReady()).toBe(false);
  });

  it("does not expose persistence error messages in logs", async () => {
    const dependencies = createDependencies();

    dependencies.claimDeliveries.mockResolvedValueOnce(
      createBatch([createDelivery()]),
    );

    dependencies.recordAttemptResult.mockRejectedValueOnce(
      new Error("sensitive database connection details"),
    );

    dependencies.shouldStop
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);

    await runWorker(dependencies);

    expect(dependencies.logger.error).toHaveBeenCalledWith(
      "Failed to persist delivery result",
      {
        deliveryId: "delivery-1",
        attemptNumber: 1,
        errorCode: "Error",
      },
    );

    const loggedContexts = dependencies.logger.error.mock.calls.map(
      ([, context]) => JSON.stringify(context),
    );

    expect(loggedContexts.join(" ")).not.toContain(
      "sensitive database connection details",
    );
  });

  it("becomes ready after a successful poll and not ready after a polling failure", async () => {
    const dependencies = createDependencies();

    let stopRequested = false;
    let sleepCount = 0;

    dependencies.shouldStop.mockImplementation(() => stopRequested);

    dependencies.claimDeliveries
      .mockRejectedValueOnce(new Error("database unavailable"))
      .mockResolvedValueOnce(createBatch());

    dependencies.sleep.mockImplementation(async () => {
      sleepCount += 1;

      if (sleepCount === 1) {
        expect(dependencies.metrics.isReady()).toBe(false);
        return;
      }

      expect(dependencies.metrics.isReady()).toBe(true);
      stopRequested = true;
    });

    await runWorker(dependencies);

    expect(dependencies.claimDeliveries).toHaveBeenCalledTimes(2);
    expect(sleepCount).toBe(2);
    expect(dependencies.metrics.isReady()).toBe(false);
  });

  it("does not become ready when shutdown is requested during polling", async () => {
    const dependencies = createDependencies();

    dependencies.shouldStop
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
      .mockReturnValueOnce(true);

    dependencies.claimDeliveries.mockResolvedValueOnce(createBatch());

    await runWorker(dependencies);

    expect(dependencies.metrics.isReady()).toBe(false);
    expect(dependencies.sleep).not.toHaveBeenCalled();
    expect(await dependencies.metrics.render()).toContain(
      "relayops_worker_up 0",
    );
  });
});
