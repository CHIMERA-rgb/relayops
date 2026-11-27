import { performance } from "node:perf_hooks";

import type { Database } from "@relayops/db";
import type { decryptEndpointSecret } from "@relayops/security";

import { DeliveryHttpError } from "./http-delivery.js";
import type { DeliveryRequest, DeliveryResponse } from "./http-delivery.js";
import type { AttemptPersistenceResult, AttemptResult } from "./processor.js";
import type { ClaimedDelivery, ClaimDeliveriesResult } from "./queue.js";
import type { WorkerMetrics } from "./metrics.js";

export interface WorkerConfig {
  concurrency: number;
  pollIntervalMs: number;
  leaseDurationMs: number;
  requestTimeoutMs: number;
  endpointEncryptionKey: string;
}

export interface WorkerLogger {
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

export interface WorkerDependencies {
  db: Database;
  config: WorkerConfig;

  claimDeliveries: (
    db: Database,
    batchSize: number,
    leaseDurationMs: number,
  ) => Promise<ClaimDeliveriesResult>;

  recordAttemptResult: (
    db: Database,
    result: AttemptResult,
  ) => Promise<AttemptPersistenceResult>;

  decryptEndpointSecret: typeof decryptEndpointSecret;
  deliverHttp: (input: DeliveryRequest) => Promise<DeliveryResponse>;

  logger: WorkerLogger;
  sleep: (milliseconds: number) => Promise<void>;
  shouldStop: () => boolean;

  metrics?: WorkerMetrics;
}

function getErrorCode(error: unknown): string {
  if (error instanceof DeliveryHttpError) {
    return error.code;
  }

  return error instanceof Error ? error.name : "UNKNOWN_ERROR";
}

async function processDelivery(
  delivery: ClaimedDelivery,
  dependencies: WorkerDependencies,
): Promise<void> {
  const {
    db,
    config,
    decryptEndpointSecret,
    deliverHttp,
    recordAttemptResult,
    logger,
    metrics,
  } = dependencies;

  if (!delivery.leaseToken) {
    logger.error("Claimed delivery has no lease token", {
      deliveryId: delivery.id,
    });

    return;
  }

  const attempt: Pick<
    AttemptResult,
    "deliveryId" | "attemptNumber" | "leaseToken"
  > = {
    deliveryId: delivery.id,
    attemptNumber: delivery.attemptCount,
    leaseToken: delivery.leaseToken,
  };

  let result: AttemptResult;

  try {
    if (delivery.secretKeyVersion !== 1) {
      throw new DeliveryHttpError(
        "Unsupported endpoint secret key version",
        "UNSUPPORTED_SECRET_VERSION",
        false,
      );
    }

    let secret: string;

    try {
      secret = await decryptEndpointSecret(
        delivery.secretCiphertext,
        config.endpointEncryptionKey,
      );
    } catch {
      throw new DeliveryHttpError(
        "Endpoint secret could not be decrypted",
        "SECRET_DECRYPTION_FAILED",
        false,
      );
    }

    const body = JSON.stringify({
      id: delivery.eventId,
      type: delivery.eventType,
      createdAt: delivery.eventCreatedAt.toISOString(),
      data: delivery.eventPayload,
    });

    const startedAt = performance.now();

    let response: DeliveryResponse;

    try {
      response = await deliverHttp({
        url: delivery.endpointUrl,
        body,
        secret,
        deliveryId: delivery.id,
        eventId: delivery.eventId,
        eventType: delivery.eventType,
        timeoutMs: config.requestTimeoutMs,
      });
    } finally {
      metrics?.observeDeliveryDuration((performance.now() - startedAt) / 1_000);
    }

    result = { ...attempt, response };
  } catch (error) {
    result = { ...attempt, error };
  }

  try {
    const persistence = await recordAttemptResult(db, result);

    if (!persistence.recorded) {
      logger.warn(
        "Delivery result ignored because its lease is no longer valid",
        {
          deliveryId: delivery.id,
          attemptNumber: delivery.attemptCount,
        },
      );

      return;
    }

    const response = result.response;

    if (persistence.outcome === "succeeded") {
      metrics?.recordAttemptOutcome("succeeded");

      logger.info("Webhook delivery succeeded", {
        deliveryId: delivery.id,
        attemptNumber: delivery.attemptCount,
        statusCode: response?.statusCode,
        durationMs: response?.durationMs,
      });

      return;
    }

    metrics?.recordAttemptOutcome("failed");

    if (persistence.outcome === "retry_scheduled") {
      metrics?.recordRetryScheduled();
    } else {
      metrics?.recordDeadLettered();
    }

    logger.warn("Webhook delivery attempt failed", {
      deliveryId: delivery.id,
      attemptNumber: delivery.attemptCount,
      statusCode: response?.statusCode,
      errorCode: response
        ? `HTTP_${response.statusCode}`
        : getErrorCode(result.error),
      outcome: persistence.outcome,
    });
  } catch (error) {
    metrics?.recordPersistenceError();

    logger.error("Failed to persist delivery result", {
      deliveryId: delivery.id,
      attemptNumber: delivery.attemptCount,
      errorCode: getErrorCode(error),
    });
  }
}

export async function runWorker(
  dependencies: WorkerDependencies,
): Promise<void> {
  const { db, config, claimDeliveries, logger, sleep, shouldStop, metrics } =
    dependencies;

  metrics?.setWorkerUp(true);
  metrics?.setReady(false);

  logger.info("Worker started", {
    concurrency: config.concurrency,
    pollIntervalMs: config.pollIntervalMs,
    leaseDurationMs: config.leaseDurationMs,
    requestTimeoutMs: config.requestTimeoutMs,
  });

  try {
    while (!shouldStop()) {
      try {
        const batch = await claimDeliveries(
          db,
          config.concurrency,
          config.leaseDurationMs,
        );

        metrics?.setReady(!shouldStop());

        if (batch.expiredLeaseCount > 0) {
          metrics?.recordLeaseLoss(batch.expiredLeaseCount);

          logger.warn("Expired delivery leases recovered", {
            count: batch.expiredLeaseCount,
          });
        }

        if (batch.deadLetteredCount > 0) {
          metrics?.recordDeadLettered(batch.deadLetteredCount);

          logger.warn("Deliveries moved to dead letter", {
            count: batch.deadLetteredCount,
          });
        }

        if (batch.deliveries.length > 0) {
          logger.info("Claimed deliveries", {
            count: batch.deliveries.length,
          });

          for (const delivery of batch.deliveries) {
            metrics?.observeQueueWait(delivery.queueWaitMs);
          }

          await Promise.all(
            batch.deliveries.map(async (delivery) => {
              metrics?.deliveryStarted();

              try {
                await processDelivery(delivery, dependencies);
              } finally {
                metrics?.deliveryFinished();
              }
            }),
          );

          continue;
        }
      } catch (error) {
        metrics?.setReady(false);
        metrics?.recordPollingError();

        logger.error("Worker polling cycle failed", {
          errorCode: getErrorCode(error),
        });
      }

      if (!shouldStop()) {
        await sleep(config.pollIntervalMs);
      }
    }

    logger.info("Worker stopped accepting new deliveries");
  } finally {
    metrics?.setReady(false);
    metrics?.setWorkerUp(false);
  }
}
