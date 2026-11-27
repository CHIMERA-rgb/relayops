import { and, eq, isNull, sql } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";

import { tenantApiKeys, tenantRateLimits, type Database } from "@relayops/db";

import { hashApiKey } from "../security/api-key.js";

const API_KEY_PATTERN = /^ro_live_[A-Za-z0-9_-]{43}$/;
const RATE_LIMIT_PER_MINUTE = 120;

const currentMinute = sql`
  to_timestamp(floor(extract(epoch FROM now()) / 60) * 60)
`;

export function createApiKeyAuthenticator(db: Database) {
  return async function authenticateApiKey(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const authorization = request.headers.authorization;

    if (!authorization?.startsWith("Bearer ")) {
      reply.status(401).send({
        error: {
          code: "UNAUTHORIZED",
          message: "A valid API key is required",
        },
      });
      return;
    }

    const token = authorization.slice(7);

    if (!API_KEY_PATTERN.test(token)) {
      reply.status(401).send({
        error: {
          code: "INVALID_API_KEY",
          message: "The API key is invalid or revoked",
        },
      });
      return;
    }

    const prefix = token.slice(0, 16);

    const candidates = await db
      .select({
        id: tenantApiKeys.id,
        tenantId: tenantApiKeys.tenantId,
        keyHash: tenantApiKeys.keyHash,
      })
      .from(tenantApiKeys)
      .where(
        and(
          eq(tenantApiKeys.keyPrefix, prefix),
          isNull(tenantApiKeys.revokedAt),
        ),
      );

    const actualHash = Buffer.from(hashApiKey(token), "hex");
    let authenticatedCandidate: (typeof candidates)[number] | undefined;

    for (const candidate of candidates) {
      const expectedHash = Buffer.from(candidate.keyHash, "hex");

      const hashesMatch =
        actualHash.length === expectedHash.length &&
        timingSafeEqual(actualHash, expectedHash);

      if (hashesMatch) {
        authenticatedCandidate = candidate;
      }
    }

    if (!authenticatedCandidate) {
      reply.status(401).send({
        error: {
          code: "INVALID_API_KEY",
          message: "The API key is invalid or revoked",
        },
      });
      return;
    }

    request.tenantId = authenticatedCandidate.tenantId;
    request.apiKeyId = authenticatedCandidate.id;

    const [rateLimit] = await db
      .insert(tenantRateLimits)
      .values({
        tenantId: authenticatedCandidate.tenantId,
        windowStartedAt: currentMinute,
        requestCount: 1,
      })
      .onConflictDoUpdate({
        target: tenantRateLimits.tenantId,
        set: {
          windowStartedAt: currentMinute,
          requestCount: sql`
            CASE
              WHEN ${tenantRateLimits.windowStartedAt} = ${currentMinute}
                THEN LEAST(
                  ${tenantRateLimits.requestCount} + 1,
                  ${RATE_LIMIT_PER_MINUTE + 1}
                )
              ELSE 1
            END
          `,
        },
      })
      .returning({
        requestCount: tenantRateLimits.requestCount,
        resetInSeconds: sql<number>`
          ceil(
            extract(
              epoch FROM (
                ${tenantRateLimits.windowStartedAt}
                + make_interval(mins => 1)
                - now()
              )
            )
          )
        `,
      });

    await db
      .update(tenantApiKeys)
      .set({ lastUsedAt: sql`now()` })
      .where(
        and(
          eq(tenantApiKeys.id, authenticatedCandidate.id),
          sql`
            (
              ${tenantApiKeys.lastUsedAt} IS NULL
              OR ${tenantApiKeys.lastUsedAt} < now() - make_interval(mins => 5)
            )
          `,
        ),
      );

    if (!rateLimit) {
      throw new Error("Rate limit upsert returned no row");
    }

    if (rateLimit.requestCount > RATE_LIMIT_PER_MINUTE) {
      const retryAfter = Math.max(
        1,
        Math.ceil(Number(rateLimit.resetInSeconds)),
      );

      return reply
        .header("Retry-After", String(retryAfter))
        .status(429)
        .send({
          error: {
            code: "RATE_LIMIT_EXCEEDED",
            message: "Tenant request limit exceeded",
          },
        });
    }
  };
}
