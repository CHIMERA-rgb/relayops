import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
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
import { claimDeliveries } from "./queue.js";
import { recordAttemptResult } from "./processor.js";

describe("claimDeliveries", () => {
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
    status?: "pending" | "processing";
    attemptCount?: number;
    maxAttempts?: number;
    leaseExpired?: boolean;
  }) {
    const database = createDatabase(env.DATABASE_URL);

    const [tenant] = await database.db
      .insert(tenants)
      .values({ name: `Worker Test ${randomUUID()}` })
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
        name: "Worker Test Endpoint",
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
        eventType: "worker.test",
        payload: { test: true },
        requestHash: randomUUID(),
      })
      .returning({ id: events.id });

    if (!endpoint || !event) {
      throw new Error("Endpoint or event fixture creation failed");
    }

    const attemptCount = options?.attemptCount ?? 0;
    const status = options?.status ?? "pending";

    const leaseToken = status === "processing" ? randomUUID() : null;

    const [delivery] = await database.db
      .insert(deliveries)
      .values({
        tenantId: tenant.id,
        endpointId: endpoint.id,
        eventId: event.id,
        status,
        attemptCount,
        maxAttempts: options?.maxAttempts ?? 3,
        availableAt: new Date(Date.now() - 1_000),
        leaseToken,
        leaseExpiresAt:
          status === "processing"
            ? options?.leaseExpired
              ? new Date(Date.now() - 10_000)
              : new Date(Date.now() + 60_000)
            : null,
      })
      .returning({ id: deliveries.id });

    if (!delivery) {
      throw new Error("Delivery fixture creation failed");
    }

    if (status === "processing") {
      await database.db.insert(deliveryAttempts).values({
        deliveryId: delivery.id,
        attemptNumber: attemptCount,
        status: "started",
        startedAt: new Date(Date.now() - 20_000),
      });
    }

    return {
      database,
      deliveryId: delivery.id,
    };
  }

  it("claims an available pending delivery and creates an attempt", async () => {
    const { database, deliveryId } = await createFixture();

    const claimed = await claimDeliveries(database.db, 5, 30_000);

    expect(claimed.deliveries).toHaveLength(1);
    expect(claimed.deadLetteredCount).toBe(0);
    expect(claimed.expiredLeaseCount).toBe(0);

    const claimedDelivery = claimed.deliveries[0];

    expect(claimedDelivery).toMatchObject({
      id: deliveryId,
      attemptCount: 1,
      eventType: "worker.test",
    });

    expect(claimedDelivery?.leaseToken).toEqual(expect.any(String));
    expect(claimedDelivery?.queueWaitMs).toEqual(expect.any(Number));

    const [delivery] = await database.db
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, deliveryId));

    expect(delivery).toMatchObject({
      status: "processing",
      attemptCount: 1,
    });

    expect(delivery?.leaseToken).toBe(claimedDelivery?.leaseToken);
    expect(delivery?.leaseExpiresAt?.getTime()).toBeGreaterThan(Date.now());

    const attempts = await database.db
      .select()
      .from(deliveryAttempts)
      .where(eq(deliveryAttempts.deliveryId, deliveryId));

    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({
      attemptNumber: 1,
      status: "started",
      finishedAt: null,
    });
  });

  it("recovers a crashed worker lease and rejects its late result", async () => {
    const { database, deliveryId } = await createFixture();
    const firstClaim = await claimDeliveries(database.db, 5, 30_000);
    expect(firstClaim.deliveries).toHaveLength(1);
    const firstAttempt = firstClaim.deliveries[0];
    if (!firstAttempt?.leaseToken) throw new Error("Missing first lease token");

    await database.db
      .update(deliveries)
      .set({ leaseExpiresAt: new Date(Date.now() - 10_000) })
      .where(eq(deliveries.id, deliveryId));

    const recovered = await claimDeliveries(database.db, 5, 30_000);
    expect(recovered.deliveries).toHaveLength(1);
    expect(recovered.expiredLeaseCount).toBe(1);

    const secondAttempt = recovered.deliveries[0];
    if (!secondAttempt?.leaseToken)
      throw new Error("Missing recovery lease token");
    expect(secondAttempt.attemptCount).toBe(2);
    expect(secondAttempt.leaseToken).not.toBe(firstAttempt.leaseToken);

    const staleResult = await recordAttemptResult(database.db, {
      deliveryId,
      attemptNumber: firstAttempt.attemptCount,
      leaseToken: firstAttempt.leaseToken,
      response: {
        statusCode: 200,
        responseBody: JSON.stringify({ ok: true }),
        durationMs: 125,
      },
    });
    expect(staleResult).toEqual({ recorded: false });

    const attempts = await database.db
      .select()
      .from(deliveryAttempts)
      .where(eq(deliveryAttempts.deliveryId, deliveryId));
    expect(attempts).toHaveLength(2);
    expect(attempts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          attemptNumber: 1,
          status: "failed",
          errorCode: "LEASE_EXPIRED",
        }),
        expect.objectContaining({
          attemptNumber: 2,
          status: "started",
          finishedAt: null,
        }),
      ]),
    );

    const [delivery] = await database.db
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, deliveryId));
    expect(delivery).toMatchObject({
      status: "processing",
      attemptCount: 2,
      leaseToken: secondAttempt.leaseToken,
    });
  });

  it("recovers an expired lease and starts the next attempt", async () => {
    const { database, deliveryId } = await createFixture({
      status: "processing",
      attemptCount: 1,
      maxAttempts: 3,
      leaseExpired: true,
    });

    const claimed = await claimDeliveries(database.db, 5, 30_000);

    expect(claimed.deliveries).toHaveLength(1);
    expect(claimed.expiredLeaseCount).toBe(1);
    expect(claimed.deadLetteredCount).toBe(0);

    expect(claimed.deliveries[0]).toMatchObject({
      id: deliveryId,
      attemptCount: 2,
    });

    const attempts = await database.db
      .select()
      .from(deliveryAttempts)
      .where(eq(deliveryAttempts.deliveryId, deliveryId));

    expect(attempts).toHaveLength(2);

    expect(attempts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          attemptNumber: 1,
          status: "failed",
          errorCode: "LEASE_EXPIRED",
        }),
        expect.objectContaining({
          attemptNumber: 2,
          status: "started",
          finishedAt: null,
        }),
      ]),
    );
  });

  it("moves an expired delivery to dead letter when attempts are exhausted", async () => {
    const { database, deliveryId } = await createFixture({
      status: "processing",
      attemptCount: 1,
      maxAttempts: 1,
      leaseExpired: true,
    });

    const claimed = await claimDeliveries(database.db, 5, 30_000);

    expect(claimed.deliveries).toHaveLength(0);
    expect(claimed.expiredLeaseCount).toBe(1);
    expect(claimed.deadLetteredCount).toBe(1);

    const [delivery] = await database.db
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, deliveryId));

    expect(delivery).toMatchObject({
      status: "dead_letter",
      attemptCount: 1,
      leaseToken: null,
      leaseExpiresAt: null,
      lastErrorCode: "MAX_ATTEMPTS_EXHAUSTED",
    });

    const [attempt] = await database.db
      .select()
      .from(deliveryAttempts)
      .where(eq(deliveryAttempts.deliveryId, deliveryId));

    expect(attempt).toMatchObject({
      attemptNumber: 1,
      status: "failed",
      errorCode: "LEASE_EXPIRED",
    });

    expect(attempt?.finishedAt).toBeInstanceOf(Date);
  });

  it("claims a delivery only once across concurrent worker connections", async () => {
    const { database, deliveryId } = await createFixture();
    const secondDatabase = createDatabase(env.DATABASE_URL);

    try {
      const [firstBatch, secondBatch] = await Promise.all([
        claimDeliveries(database.db, 5, 30_000),
        claimDeliveries(secondDatabase.db, 5, 30_000),
      ]);

      const claimed = [...firstBatch.deliveries, ...secondBatch.deliveries];

      expect(claimed).toHaveLength(1);
      expect(claimed[0]?.id).toBe(deliveryId);

      const attempts = await database.db
        .select()
        .from(deliveryAttempts)
        .where(eq(deliveryAttempts.deliveryId, deliveryId));

      expect(attempts).toHaveLength(1);
      expect(attempts[0]).toMatchObject({
        attemptNumber: 1,
        status: "started",
        finishedAt: null,
      });
    } finally {
      await secondDatabase.client.end({ timeout: 5 });
    }
  });
});
