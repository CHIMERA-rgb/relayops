import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

import {
  createDatabase,
  deliveryAttempts,
  deliveries,
  endpoints,
  events,
  tenants,
} from "@relayops/db";

import { env } from "./config.js";
import { recordAttemptResult } from "./processor.js";

describe("recordAttemptResult", () => {
  const contexts: Array<{
    database: ReturnType<typeof createDatabase>;
    tenantId: string;
  }> = [];

  afterEach(async () => {
    for (const context of contexts) {
      await context.database.db
        .delete(deliveries)
        .where(eq(deliveries.tenantId, context.tenantId));

      await context.database.db
        .delete(tenants)
        .where(eq(tenants.id, context.tenantId));

      await context.database.client.end({ timeout: 5 });
    }

    contexts.length = 0;
  });

  async function createFixture(options?: {
    attemptCount?: number;
    maxAttempts?: number;
    leaseExpired?: boolean;
  }) {
    const database = createDatabase(env.DATABASE_URL);

    const [tenant] = await database.db
      .insert(tenants)
      .values({ name: `Processor Test ${randomUUID()}` })
      .returning({ id: tenants.id });

    if (!tenant) {
      throw new Error("Tenant fixture creation failed");
    }

    contexts.push({
      database,
      tenantId: tenant.id,
    });

    const [endpoint] = await database.db
      .insert(endpoints)
      .values({
        tenantId: tenant.id,
        name: "Processor Test Endpoint",
        url: "https://example.com/webhook",
        secretCiphertext: "test-secret-ciphertext",
        secretKeyVersion: 1,
      })
      .returning({ id: endpoints.id });

    const [event] = await database.db
      .insert(events)
      .values({
        tenantId: tenant.id,
        idempotencyKey: randomUUID(),
        eventType: "processor.test",
        payload: { test: true },
        requestHash: randomUUID(),
      })
      .returning({ id: events.id });

    if (!endpoint || !event) {
      throw new Error("Endpoint or event fixture creation failed");
    }

    const attemptCount = options?.attemptCount ?? 1;
    const leaseToken = randomUUID();

    const [delivery] = await database.db
      .insert(deliveries)
      .values({
        tenantId: tenant.id,
        endpointId: endpoint.id,
        eventId: event.id,
        status: "processing",
        attemptCount,
        maxAttempts: options?.maxAttempts ?? 3,
        availableAt: new Date(Date.now() - 1_000),
        leaseToken,
        leaseExpiresAt: options?.leaseExpired
          ? new Date(Date.now() - 10_000)
          : new Date(Date.now() + 60_000),
      })
      .returning({ id: deliveries.id });

    if (!delivery) {
      throw new Error("Delivery fixture creation failed");
    }

    await database.db.insert(deliveryAttempts).values({
      deliveryId: delivery.id,
      attemptNumber: attemptCount,
      status: "started",
      startedAt: new Date(Date.now() - 500),
    });

    return {
      database,
      deliveryId: delivery.id,
      leaseToken,
      attemptNumber: attemptCount,
    };
  }

  it("marks a delivery as succeeded for an HTTP 2xx response", async () => {
    const fixture = await createFixture();

    const recorded = await recordAttemptResult(fixture.database.db, {
      deliveryId: fixture.deliveryId,
      attemptNumber: fixture.attemptNumber,
      leaseToken: fixture.leaseToken,
      response: {
        statusCode: 200,
        responseBody: '{"ok":true}',
        durationMs: 125,
      },
    });

    expect(recorded).toEqual({
      recorded: true,
      outcome: "succeeded",
    });

    const [delivery] = await fixture.database.db
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, fixture.deliveryId));

    expect(delivery).toMatchObject({
      status: "succeeded",
      attemptCount: 1,
      leaseToken: null,
      leaseExpiresAt: null,
      lastHttpStatus: 200,
      lastErrorCode: null,
      deliveredAt: expect.any(Date),
    });

    const [attempt] = await fixture.database.db
      .select()
      .from(deliveryAttempts)
      .where(eq(deliveryAttempts.deliveryId, fixture.deliveryId));

    expect(attempt).toMatchObject({
      status: "succeeded",
      httpStatus: 200,
      durationMs: 125,
      responseBody: '{"ok":true}',
      errorCode: null,
      finishedAt: expect.any(Date),
    });
  });

  it("removes NUL characters before persisting a successful response", async () => {
    const fixture = await createFixture();

    const recorded = await recordAttemptResult(fixture.database.db, {
      deliveryId: fixture.deliveryId,
      attemptNumber: fixture.attemptNumber,
      leaseToken: fixture.leaseToken,
      response: {
        statusCode: 200,
        responseBody: "before\u0000after",
        durationMs: 125,
      },
    });

    expect(recorded).toEqual({
      recorded: true,
      outcome: "succeeded",
    });

    const [delivery] = await fixture.database.db
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, fixture.deliveryId));

    const [attempt] = await fixture.database.db
      .select()
      .from(deliveryAttempts)
      .where(eq(deliveryAttempts.deliveryId, fixture.deliveryId));

    expect(delivery?.status).toBe("succeeded");
    expect(attempt?.responseBody).toBe("beforeafter");
  });

  it("limits persisted response bodies to 8 KiB without changing delivery status", async () => {
    const fixture = await createFixture();
    const responseBody = "a".repeat(16 * 1024);

    const recorded = await recordAttemptResult(fixture.database.db, {
      deliveryId: fixture.deliveryId,
      attemptNumber: fixture.attemptNumber,
      leaseToken: fixture.leaseToken,
      response: {
        statusCode: 200,
        responseBody,
        durationMs: 125,
      },
    });

    expect(recorded).toEqual({
      recorded: true,
      outcome: "succeeded",
    });

    const [delivery] = await fixture.database.db
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, fixture.deliveryId));

    const [attempt] = await fixture.database.db
      .select()
      .from(deliveryAttempts)
      .where(eq(deliveryAttempts.deliveryId, fixture.deliveryId));

    expect(delivery?.status).toBe("succeeded");
    expect(attempt?.status).toBe("succeeded");
    expect(attempt?.responseBody).toHaveLength(8 * 1024);
    expect(Buffer.byteLength(attempt?.responseBody ?? "", "utf8")).toBe(
      8 * 1024,
    );
  });

  it("schedules a retry for a retryable HTTP 5xx response", async () => {
    const fixture = await createFixture({
      attemptCount: 1,
      maxAttempts: 3,
    });

    const recorded = await recordAttemptResult(fixture.database.db, {
      deliveryId: fixture.deliveryId,
      attemptNumber: fixture.attemptNumber,
      leaseToken: fixture.leaseToken,
      response: {
        statusCode: 503,
        responseBody: "Service unavailable",
        durationMs: 80,
      },
    });

    expect(recorded).toEqual({
      recorded: true,
      outcome: "retry_scheduled",
    });

    const [delivery] = await fixture.database.db
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, fixture.deliveryId));

    expect(delivery).toMatchObject({
      status: "pending",
      attemptCount: 1,
      leaseToken: null,
      leaseExpiresAt: null,
      lastHttpStatus: 503,
      lastErrorCode: "HTTP_503",
      deliveredAt: null,
    });

    expect(delivery?.availableAt.getTime()).toBeGreaterThan(Date.now());

    const [attempt] = await fixture.database.db
      .select()
      .from(deliveryAttempts)
      .where(eq(deliveryAttempts.deliveryId, fixture.deliveryId));

    expect(attempt).toMatchObject({
      status: "failed",
      httpStatus: 503,
      errorCode: "HTTP_503",
      errorMessage: "Endpoint returned HTTP 503",
    });
  });

  it("caps retry delay at one hour after applying jitter", async () => {
    const fixture = await createFixture({
      attemptCount: 17,
      maxAttempts: 20,
    });

    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(1);
    const startedAt = Date.now();

    try {
      const recorded = await recordAttemptResult(fixture.database.db, {
        deliveryId: fixture.deliveryId,
        attemptNumber: fixture.attemptNumber,
        leaseToken: fixture.leaseToken,
        response: {
          statusCode: 503,
          responseBody: "Service unavailable",
          durationMs: 80,
        },
      });

      expect(recorded).toEqual({
        recorded: true,
        outcome: "retry_scheduled",
      });

      const [delivery] = await fixture.database.db
        .select()
        .from(deliveries)
        .where(eq(deliveries.id, fixture.deliveryId));

      expect(delivery?.availableAt.getTime()).toBeGreaterThanOrEqual(
        startedAt + 60 * 60 * 1_000 - 1_000,
      );

      expect(delivery?.availableAt.getTime()).toBeLessThanOrEqual(
        startedAt + 60 * 60 * 1_000 + 1_000,
      );
    } finally {
      randomSpy.mockRestore();
    }
  });

  it("moves a delivery to dead letter when attempts are exhausted", async () => {
    const fixture = await createFixture({
      attemptCount: 3,
      maxAttempts: 3,
    });

    const recorded = await recordAttemptResult(fixture.database.db, {
      deliveryId: fixture.deliveryId,
      attemptNumber: fixture.attemptNumber,
      leaseToken: fixture.leaseToken,
      response: {
        statusCode: 503,
        responseBody: "Service unavailable",
        durationMs: 90,
      },
    });

    expect(recorded).toEqual({
      recorded: true,
      outcome: "dead_letter",
    });

    const [delivery] = await fixture.database.db
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, fixture.deliveryId));

    expect(delivery).toMatchObject({
      status: "dead_letter",
      attemptCount: 3,
      leaseToken: null,
      leaseExpiresAt: null,
      lastHttpStatus: 503,
      lastErrorCode: "HTTP_503",
      deliveredAt: null,
    });
  });

  it("rolls back the delivery update when its started attempt is missing", async () => {
    const fixture = await createFixture();

    await fixture.database.db
      .delete(deliveryAttempts)
      .where(eq(deliveryAttempts.deliveryId, fixture.deliveryId));

    await expect(
      recordAttemptResult(fixture.database.db, {
        deliveryId: fixture.deliveryId,
        attemptNumber: fixture.attemptNumber,
        leaseToken: fixture.leaseToken,
        response: {
          statusCode: 200,
          responseBody: '{"ok":true}',
          durationMs: 125,
        },
      }),
    ).rejects.toThrow(
      `Started attempt not found for delivery ${fixture.deliveryId}, attempt ${fixture.attemptNumber}`,
    );

    const [delivery] = await fixture.database.db
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, fixture.deliveryId));

    expect(delivery).toMatchObject({
      status: "processing",
      attemptCount: fixture.attemptNumber,
      leaseToken: fixture.leaseToken,
      lastHttpStatus: null,
      lastErrorCode: null,
      deliveredAt: null,
    });

    expect(delivery?.leaseExpiresAt).toBeInstanceOf(Date);

    const attempts = await fixture.database.db
      .select()
      .from(deliveryAttempts)
      .where(eq(deliveryAttempts.deliveryId, fixture.deliveryId));

    expect(attempts).toHaveLength(0);
  });

  it("ignores a result with an invalid lease token", async () => {
    const fixture = await createFixture();

    const recorded = await recordAttemptResult(fixture.database.db, {
      deliveryId: fixture.deliveryId,
      attemptNumber: fixture.attemptNumber,
      leaseToken: randomUUID(),
      response: {
        statusCode: 200,
        responseBody: '{"ok":true}',
        durationMs: 100,
      },
    });

    expect(recorded).toEqual({
      recorded: false,
    });

    const [delivery] = await fixture.database.db
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, fixture.deliveryId));

    expect(delivery).toMatchObject({
      status: "processing",
      leaseToken: fixture.leaseToken,
      attemptCount: 1,
    });

    const [attempt] = await fixture.database.db
      .select()
      .from(deliveryAttempts)
      .where(eq(deliveryAttempts.deliveryId, fixture.deliveryId));

    expect(attempt).toMatchObject({
      status: "started",
      finishedAt: null,
    });
  });

  it("ignores a result after its lease has expired", async () => {
    const fixture = await createFixture({
      leaseExpired: true,
    });

    const recorded = await recordAttemptResult(fixture.database.db, {
      deliveryId: fixture.deliveryId,
      attemptNumber: fixture.attemptNumber,
      leaseToken: fixture.leaseToken,
      response: {
        statusCode: 200,
        responseBody: '{"ok":true}',
        durationMs: 100,
      },
    });

    expect(recorded).toEqual({
      recorded: false,
    });

    const [delivery] = await fixture.database.db
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, fixture.deliveryId));

    expect(delivery).toMatchObject({
      status: "processing",
      leaseToken: fixture.leaseToken,
    });
  });

  it("rejects a result when its lease expires while waiting for the row lock", async () => {
    const fixture = await createFixture();
    const blockerDatabase = createDatabase(env.DATABASE_URL);

    let releaseLock!: () => void;
    let signalLockAcquired!: () => void;

    const lockReleased = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    const lockAcquired = new Promise<void>((resolve) => {
      signalLockAcquired = resolve;
    });

    await fixture.database.db
      .update(deliveries)
      .set({ leaseExpiresAt: new Date(Date.now() + 500) })
      .where(eq(deliveries.id, fixture.deliveryId));

    const blockerTransaction = blockerDatabase.db.transaction(async (tx) => {
      await tx
        .select({ id: deliveries.id })
        .from(deliveries)
        .where(eq(deliveries.id, fixture.deliveryId))
        .for("update");

      signalLockAcquired();
      await lockReleased;
    });

    try {
      await lockAcquired;

      const resultPromise = recordAttemptResult(fixture.database.db, {
        deliveryId: fixture.deliveryId,
        attemptNumber: fixture.attemptNumber,
        leaseToken: fixture.leaseToken,
        response: {
          statusCode: 200,
          responseBody: '{"ok":true}',
          durationMs: 100,
        },
      });

      await new Promise((resolve) => setTimeout(resolve, 700));

      releaseLock();
      await blockerTransaction;

      expect(await resultPromise).toEqual({
        recorded: false,
      });

      const [delivery] = await fixture.database.db
        .select()
        .from(deliveries)
        .where(eq(deliveries.id, fixture.deliveryId));

      expect(delivery).toMatchObject({
        status: "processing",
        leaseToken: fixture.leaseToken,
        attemptCount: fixture.attemptNumber,
      });

      const [attempt] = await fixture.database.db
        .select()
        .from(deliveryAttempts)
        .where(eq(deliveryAttempts.deliveryId, fixture.deliveryId));

      expect(attempt).toMatchObject({
        status: "started",
        finishedAt: null,
      });
    } finally {
      releaseLock();
      await blockerTransaction;
      await blockerDatabase.client.end({ timeout: 5 });
    }
  });
});
