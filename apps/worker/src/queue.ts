import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import {
  deliveryAttempts,
  deliveries,
  endpoints,
  events,
  type Database,
} from "@relayops/db";

export interface ClaimedDelivery {
  id: string;
  attemptCount: number;
  leaseToken: string | null;
  leaseExpiresAt: Date | null;
  eventId: string;
  eventType: string;
  eventPayload: unknown;
  eventCreatedAt: Date;
  endpointId: string;
  endpointUrl: string;
  secretCiphertext: string;
  secretKeyVersion: number;
  queueWaitMs: number;
}

export interface ClaimDeliveriesResult {
  deliveries: ClaimedDelivery[];
  deadLetteredCount: number;
  expiredLeaseCount: number;
}

export async function claimDeliveries(
  db: Database,
  batchSize: number,
  leaseDurationMs: number,
): Promise<ClaimDeliveriesResult> {
  return db.transaction(async (tx) => {
    const candidates = await tx
      .select({
        id: deliveries.id,
        status: deliveries.status,
        attemptCount: deliveries.attemptCount,
        maxAttempts: deliveries.maxAttempts,
        queueWaitMs: sql<number>`
          GREATEST(
            0,
            FLOOR(
              EXTRACT(
                EPOCH FROM (
                  clock_timestamp() -
                  CASE
                    WHEN ${deliveries.status} = 'processing'
                    THEN ${deliveries.leaseExpiresAt}
                    ELSE ${deliveries.availableAt}
                  END
                )
              ) * 1000
            )::int
          )
        `,
      })
      .from(deliveries)
      .where(
        or(
          and(
            eq(deliveries.status, "pending"),
            sql`${deliveries.availableAt} <= clock_timestamp()`,
          ),
          and(
            eq(deliveries.status, "processing"),
            isNotNull(deliveries.leaseExpiresAt),
            sql`${deliveries.leaseExpiresAt} <= clock_timestamp()`,
          ),
        ),
      )
      .orderBy(asc(deliveries.availableAt), asc(deliveries.createdAt))
      .limit(batchSize)
      .for("update", { skipLocked: true });

    const claimedIds: string[] = [];
    const queueWaitById = new Map<string, number>();

    let expiredLeaseCount = 0;
    let deadLetteredCount = 0;

    for (const candidate of candidates) {
      queueWaitById.set(candidate.id, candidate.queueWaitMs);

      if (candidate.status === "processing") {
        await tx
          .update(deliveryAttempts)
          .set({
            status: "failed",
            finishedAt: sql`clock_timestamp()`,
            durationMs: sql<number>`
              GREATEST(
                0,
                FLOOR(
                  EXTRACT(
                    EPOCH FROM (
                      clock_timestamp() - ${deliveryAttempts.startedAt}
                    )
                  ) * 1000
                )::int
              )
            `,
            errorCode: "LEASE_EXPIRED",
            errorMessage: "Worker lease expired before the attempt completed",
          })
          .where(
            and(
              eq(deliveryAttempts.deliveryId, candidate.id),
              eq(deliveryAttempts.attemptNumber, candidate.attemptCount),
              eq(deliveryAttempts.status, "started"),
            ),
          );

        expiredLeaseCount += 1;
      }

      if (candidate.attemptCount >= candidate.maxAttempts) {
        const [deadLettered] = await tx
          .update(deliveries)
          .set({
            status: "dead_letter",
            lastErrorCode: "MAX_ATTEMPTS_EXHAUSTED",
            leaseToken: null,
            leaseExpiresAt: null,
            updatedAt: sql`clock_timestamp()`,
          })
          .where(
            and(
              eq(deliveries.id, candidate.id),
              eq(deliveries.status, candidate.status),
            ),
          )
          .returning({ id: deliveries.id });

        if (deadLettered) {
          deadLetteredCount += 1;
        }

        continue;
      }

      const leaseToken = randomUUID();
      const attemptNumber = candidate.attemptCount + 1;

      const [claimed] = await tx
        .update(deliveries)
        .set({
          status: "processing",
          attemptCount: attemptNumber,
          leaseToken,
          leaseExpiresAt: sql`
            clock_timestamp() + (${leaseDurationMs} * interval '1 millisecond')
          `,
          lastAttemptAt: sql`clock_timestamp()`,
          updatedAt: sql`clock_timestamp()`,
        })
        .where(
          and(
            eq(deliveries.id, candidate.id),
            eq(deliveries.status, candidate.status),
          ),
        )
        .returning({ id: deliveries.id });

      if (!claimed) {
        continue;
      }

      await tx.insert(deliveryAttempts).values({
        deliveryId: candidate.id,
        attemptNumber,
        status: "started",
        startedAt: sql`clock_timestamp()`,
      });

      claimedIds.push(candidate.id);
    }

    const deliveriesToProcess =
      claimedIds.length === 0
        ? []
        : await tx
            .select({
              id: deliveries.id,
              attemptCount: deliveries.attemptCount,
              leaseToken: deliveries.leaseToken,
              leaseExpiresAt: deliveries.leaseExpiresAt,
              eventId: events.id,
              eventType: events.eventType,
              eventPayload: events.payload,
              eventCreatedAt: events.createdAt,
              endpointId: endpoints.id,
              endpointUrl: endpoints.url,
              secretCiphertext: endpoints.secretCiphertext,
              secretKeyVersion: endpoints.secretKeyVersion,
            })
            .from(deliveries)
            .innerJoin(events, eq(deliveries.eventId, events.id))
            .innerJoin(endpoints, eq(deliveries.endpointId, endpoints.id))
            .where(inArray(deliveries.id, claimedIds));

    return {
      deliveries: deliveriesToProcess.map((delivery) => ({
        ...delivery,
        queueWaitMs: queueWaitById.get(delivery.id) ?? 0,
      })),
      deadLetteredCount,
      expiredLeaseCount,
    };
  });
}
