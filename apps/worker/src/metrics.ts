import { Counter, Gauge, Histogram, Registry } from "@prometheus-io/client";

export type DeliveryOutcome = "succeeded" | "failed";

export class WorkerMetrics {
  readonly registry: Registry;

  private readonly deliveryAttempts: Counter<"outcome">;
  private readonly retriesScheduled: Counter;
  private readonly deadLettered: Counter;
  private readonly pollingErrors: Counter;
  private readonly leaseLosses: Counter;
  private readonly persistenceErrors: Counter;

  private readonly activeDeliveries: Gauge;
  private readonly workerUp: Gauge;

  private readonly deliveryDuration: Histogram;
  private readonly queueWait: Histogram;

  private activeDeliveryCount = 0;
  private ready = false;

  constructor() {
    this.registry = new Registry();

    const registers = [this.registry];

    this.deliveryAttempts = new Counter({
      name: "relayops_worker_delivery_attempts_total",
      help: "Total number of persisted delivery attempts by outcome",
      labelNames: ["outcome"] as const,
      registers,
    });

    this.retriesScheduled = new Counter({
      name: "relayops_worker_retries_scheduled_total",
      help: "Total number of successfully scheduled delivery retries",
      registers,
    });

    this.deadLettered = new Counter({
      name: "relayops_worker_dead_lettered_total",
      help: "Total number of deliveries moved to dead letter",
      registers,
    });

    this.pollingErrors = new Counter({
      name: "relayops_worker_poll_errors_total",
      help: "Total number of failed worker polling cycles",
      registers,
    });

    this.leaseLosses = new Counter({
      name: "relayops_worker_lease_losses_total",
      help: "Total number of detected delivery lease losses",
      registers,
    });

    this.persistenceErrors = new Counter({
      name: "relayops_worker_persistence_errors_total",
      help: "Total number of failed delivery result persistence operations",
      registers,
    });

    this.activeDeliveries = new Gauge({
      name: "relayops_worker_active_deliveries",
      help: "Number of deliveries currently being processed",
      registers,
    });

    this.workerUp = new Gauge({
      name: "relayops_worker_up",
      help: "Whether the worker processing loop is running",
      registers,
    });

    this.deliveryDuration = new Histogram({
      name: "relayops_worker_delivery_duration_seconds",
      help: "HTTP webhook request duration in seconds",
      buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30],
      registers,
    });

    this.queueWait = new Histogram({
      name: "relayops_worker_queue_wait_seconds",
      help: "Time deliveries spent waiting before being claimed",
      buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60, 300],
      registers,
    });

    this.activeDeliveries.set(0);
    this.workerUp.set(0);
  }

  setWorkerUp(up: boolean): void {
    this.workerUp.set(up ? 1 : 0);
  }

  setReady(ready: boolean): void {
    this.ready = ready;
  }

  isReady(): boolean {
    return this.ready;
  }

  deliveryStarted(): void {
    this.activeDeliveryCount += 1;
    this.activeDeliveries.set(this.activeDeliveryCount);
  }

  deliveryFinished(): void {
    this.activeDeliveryCount = Math.max(0, this.activeDeliveryCount - 1);
    this.activeDeliveries.set(this.activeDeliveryCount);
  }

  observeQueueWait(milliseconds: number): void {
    this.queueWait.observe(Math.max(0, milliseconds) / 1_000);
  }

  observeDeliveryDuration(seconds: number): void {
    this.deliveryDuration.observe(Math.max(0, seconds));
  }

  recordAttemptOutcome(outcome: DeliveryOutcome): void {
    this.deliveryAttempts.inc({ outcome });
  }

  recordRetryScheduled(): void {
    this.retriesScheduled.inc();
  }

  recordDeadLettered(count = 1): void {
    if (count > 0) {
      this.deadLettered.inc(count);
    }
  }

  recordPollingError(): void {
    this.pollingErrors.inc();
  }

  recordLeaseLoss(count = 1): void {
    if (count > 0) {
      this.leaseLosses.inc(count);
    }
  }

  recordPersistenceError(): void {
    this.persistenceErrors.inc();
  }

  render(): Promise<string> {
    return this.registry.metrics();
  }
}
