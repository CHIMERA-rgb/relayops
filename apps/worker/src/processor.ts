import { and, eq, gt, sql } from "drizzle-orm";
import { deliveryAttempts, deliveries, type Database } from "@relayops/db";
import { DeliveryHttpError, type DeliveryResponse } from "./http-delivery.js";

const MAX_STORED_RESPONSE_BODY_BYTES = 8 * 1024;

export interface AttemptResult {
  deliveryId: string;
  attemptNumber: number;
  leaseToken: string;
  response?: DeliveryResponse;
  error?: unknown;
}

export type AttemptPersistenceResult =
  | { recorded: false }
  | {
      recorded: true;
      outcome: "succeeded" | "retry_scheduled" | "dead_letter";
    };

interface ErrorDetails {
  code: string;
  message: string;
  retryable: boolean;
}

function sanitizeResponseBody(responseBody: string | undefined): string | null {
  if (responseBody === undefined) return null;

  const sanitized = responseBody.replace(/\u0000/g, "");

  if (Buffer.byteLength(sanitized, "utf8") <= MAX_STORED_RESPONSE_BODY_BYTES) {
    return sanitized;
  }

  const chunks: string[] = [];
  let size = 0;

  for (const character of sanitized) {
    const characterSize = Buffer.byteLength(character, "utf8");

    if (size + characterSize > MAX_STORED_RESPONSE_BODY_BYTES) break;

    chunks.push(character);
    size += characterSize;
  }

  return chunks.join("");
}

function getErrorDetails(error: unknown): ErrorDetails {
  if (error instanceof DeliveryHttpError) {
    return {
      code: error.code,
      message: error.message,
      retryable: error.retryable,
    };
  }

  if (error instanceof Error) {
    return {
      code: "INTERNAL_ERROR",
      message: error.message,
      retryable: true,
    };
  }

  return {
    code: "UNKNOWN_ERROR",
    message: "An unknown delivery error occurred",
    retryable: true,
  };
}

function isRetryableStatus(statusCode: number): boolean {
  return (
    statusCode === 408 ||
    statusCode === 425 ||
    statusCode === 429 ||
    statusCode >= 500
  );
}

function calculateRetryDelay(attemptNumber: number): number {
  const base = 1_000;
  const maximum = 60 * 60 * 1_000;

  const exponential = Math.min(
    maximum,
    base * 2 ** Math.min(attemptNumber - 1, 16),
  );

  const jitter = 0.5 + Math.random();

  return Math.min(maximum, Math.floor(exponential * jitter));
}

export async function recordAttemptResult(
  db: Database,
  result: AttemptResult,
): Promise<AttemptPersistenceResult> {
  return db.transaction(async (tx) => {
    const [delivery] = await tx
      .select({
        id: deliveries.id,
        attemptCount: deliveries.attemptCount,
        maxAttempts: deliveries.maxAttempts,
      })
      .from(deliveries)
      .where(
        and(
          eq(deliveries.id, result.deliveryId),
          eq(deliveries.status, "processing"),
          eq(deliveries.leaseToken, result.leaseToken),
          eq(deliveries.attemptCount, result.attemptNumber),
        ),
      )
      .for("update")
      .limit(1);

    if (!delivery) return { recorded: false };

    const response = result.response;
    const succeeded =
      response !== undefined &&
      response.statusCode >= 200 &&
      response.statusCode < 300;

    const errorDetails: ErrorDetails =
      result.error !== undefined
        ? getErrorDetails(result.error)
        : response
          ? {
              code: `HTTP_${response.statusCode}`,
              message: `Endpoint returned HTTP ${response.statusCode}`,
              retryable: isRetryableStatus(response.statusCode),
            }
          : {
              code: "UNKNOWN_ERROR",
              message: "Delivery produced no response",
              retryable: true,
            };

    const shouldRetry =
      !succeeded &&
      errorDetails.retryable &&
      delivery.attemptCount < delivery.maxAttempts;

    const retryDelayMs = shouldRetry
      ? calculateRetryDelay(result.attemptNumber)
      : null;

    const nextStatus = succeeded
      ? "succeeded"
      : shouldRetry
        ? "pending"
        : "dead_letter";

    const errorCode = succeeded ? null : errorDetails.code;
    const errorMessage = succeeded
      ? null
      : errorDetails.message.slice(0, 2_000);

    const [updatedDelivery] = await tx
      .update(deliveries)
      .set({
        status: nextStatus,
        availableAt: shouldRetry
          ? sql`clock_timestamp() + (${retryDelayMs} * interval '1 millisecond')`
          : sql`clock_timestamp()`,
        leaseToken: null,
        leaseExpiresAt: null,
        deliveredAt: succeeded ? sql`clock_timestamp()` : null,
        lastHttpStatus: response?.statusCode ?? null,
        lastErrorCode: errorCode,
        lastErrorMessage: errorMessage,
        updatedAt: sql`clock_timestamp()`,
      })
      .where(
        and(
          eq(deliveries.id, result.deliveryId),
          eq(deliveries.status, "processing"),
          eq(deliveries.leaseToken, result.leaseToken),
          gt(deliveries.leaseExpiresAt, sql`clock_timestamp()`),
          eq(deliveries.attemptCount, result.attemptNumber),
        ),
      )
      .returning({ id: deliveries.id });

    if (!updatedDelivery) return { recorded: false };

    const [updatedAttempt] = await tx
      .update(deliveryAttempts)
      .set({
        status: succeeded ? "succeeded" : "failed",
        finishedAt: sql`clock_timestamp()`,
        durationMs: response?.durationMs ?? null,
        httpStatus: response?.statusCode ?? null,
        errorCode,
        errorMessage,
        responseBody: sanitizeResponseBody(response?.responseBody),
      })
      .where(
        and(
          eq(deliveryAttempts.deliveryId, result.deliveryId),
          eq(deliveryAttempts.attemptNumber, result.attemptNumber),
          eq(deliveryAttempts.status, "started"),
        ),
      )
      .returning({ id: deliveryAttempts.id });

    if (!updatedAttempt) {
      throw new Error(
        `Started attempt not found for delivery ${result.deliveryId}, attempt ${result.attemptNumber}`,
      );
    }

    return {
      recorded: true,
      outcome: nextStatus === "pending" ? "retry_scheduled" : nextStatus,
    };
  });
}
