import { createDatabase } from "@relayops/db";
import { decryptEndpointSecret } from "@relayops/security";

import { env } from "./config.js";
import { deliverHttp } from "./http-delivery.js";
import { WorkerMetrics } from "./metrics.js";
import {
  closeMetricsServer,
  createMetricsServer,
  listenMetricsServer,
} from "./metrics-server.js";
import { recordAttemptResult } from "./processor.js";
import { claimDeliveries } from "./queue.js";
import { runWorker, type WorkerLogger } from "./worker.js";

const { db, client } = createDatabase(env.DATABASE_URL);

const metrics = new WorkerMetrics();
const metricsServer = createMetricsServer(metrics);

let shuttingDown = false;

const logger: WorkerLogger = {
  info(message, context = {}) {
    console.log(
      JSON.stringify({
        level: "info",
        time: new Date().toISOString(),
        service: "relayops-worker",
        message,
        ...context,
      }),
    );
  },

  warn(message, context = {}) {
    console.warn(
      JSON.stringify({
        level: "warn",
        time: new Date().toISOString(),
        service: "relayops-worker",
        message,
        ...context,
      }),
    );
  },

  error(message, context = {}) {
    console.error(
      JSON.stringify({
        level: "error",
        time: new Date().toISOString(),
        service: "relayops-worker",
        message,
        ...context,
      }),
    );
  },
};

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function handleShutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  metrics.setReady(false);

  logger.info(`${signal} received; shutting down after active batch`);
}

const handleSigint = () => handleShutdown("SIGINT");
const handleSigterm = () => handleShutdown("SIGTERM");

process.once("SIGINT", handleSigint);
process.once("SIGTERM", handleSigterm);

try {
  await listenMetricsServer(
    metricsServer,
    env.WORKER_METRICS_HOST,
    env.WORKER_METRICS_PORT,
  );

  logger.info("Worker metrics server listening", {
    host: env.WORKER_METRICS_HOST,
    port: env.WORKER_METRICS_PORT,
  });

  await runWorker({
    db,
    config: {
      concurrency: env.WORKER_CONCURRENCY,
      pollIntervalMs: env.WORKER_POLL_INTERVAL_MS,
      leaseDurationMs: env.WORKER_LEASE_DURATION_MS,
      requestTimeoutMs: env.WORKER_REQUEST_TIMEOUT_MS,
      endpointEncryptionKey: env.ENDPOINT_ENCRYPTION_KEY,
    },
    claimDeliveries,
    recordAttemptResult,
    decryptEndpointSecret,
    deliverHttp,
    logger,
    sleep,
    shouldStop: () => shuttingDown,
    metrics,
  });
} catch (error) {
  logger.error("Worker terminated unexpectedly", {
    errorCode: error instanceof Error ? error.name : "UNKNOWN_ERROR",
  });

  process.exitCode = 1;
} finally {
  metrics.setReady(false);
  metrics.setWorkerUp(false);

  process.off("SIGINT", handleSigint);
  process.off("SIGTERM", handleSigterm);

  try {
    await closeMetricsServer(metricsServer);
  } catch (error) {
    logger.error("Failed to close metrics server", {
      errorCode: error instanceof Error ? error.name : "UNKNOWN_ERROR",
    });

    process.exitCode = 1;
  }

  await client.end({ timeout: 5 });
}
