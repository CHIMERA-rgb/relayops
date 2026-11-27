import { createHmac } from "node:crypto";
import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { isIP } from "node:net";
import { request as httpsRequest } from "node:https";
import { isPublicIp } from "@relayops/security/ip-address";

const MAX_RESPONSE_BYTES = 64 * 1024;

export interface DeliveryRequest {
  url: string;
  body: string;
  secret: string;
  deliveryId: string;
  eventId: string;
  eventType: string;
  timeoutMs: number;
}

export interface DeliveryResponse {
  statusCode: number;
  responseBody: string;
  durationMs: number;
}

export class DeliveryHttpError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly retryable: boolean,
  ) {
    super(message);
    this.name = "DeliveryHttpError";
  }
}

function getNetworkErrorMessage(error: Error): string {
  const code =
    "code" in error && typeof error.code === "string" ? error.code : null;

  return code ? `${error.message} (${code})` : error.message;
}

async function resolveWithTimeout(
  hostname: string,
  timeoutMs: number,
): Promise<LookupAddress[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      lookup(hostname, { all: true, verbatim: true }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new DeliveryHttpError(
              "Endpoint DNS resolution timed out",
              "DNS_TIMEOUT",
              true,
            ),
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

async function resolvePublicAddress(
  hostname: string,
  timeoutMs: number,
): Promise<LookupAddress> {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const policyHostname = normalized.replace(/\.$/, "");

  if (
    policyHostname === "localhost" ||
    policyHostname === "localhost.localdomain" ||
    policyHostname.endsWith(".localhost") ||
    policyHostname.endsWith(".local") ||
    policyHostname.endsWith(".internal")
  ) {
    throw new DeliveryHttpError(
      "Local endpoint host is blocked",
      "SSRF_BLOCKED",
      false,
    );
  }

  const ipFamily = isIP(policyHostname);

  if (ipFamily !== 0) {
    if (!isPublicIp(policyHostname)) {
      throw new DeliveryHttpError(
        "Private endpoint IP is blocked",
        "SSRF_BLOCKED",
        false,
      );
    }

    return {
      address: policyHostname,
      family: ipFamily,
    };
  }

  let addresses: LookupAddress[];

  try {
    addresses = await resolveWithTimeout(normalized, timeoutMs);
  } catch (error) {
    if (error instanceof DeliveryHttpError) {
      throw error;
    }

    throw new DeliveryHttpError(
      "Endpoint DNS resolution failed",
      "DNS_ERROR",
      true,
    );
  }

  if (
    addresses.length === 0 ||
    addresses.some(({ address }) => !isPublicIp(address))
  ) {
    throw new DeliveryHttpError(
      "Endpoint resolves to a private or reserved IP",
      "SSRF_BLOCKED",
      false,
    );
  }

  const selected = addresses[0];

  if (!selected) {
    throw new DeliveryHttpError("Endpoint has no usable IP", "DNS_ERROR", true);
  }

  return selected;
}

export async function deliverHttp(
  input: DeliveryRequest,
): Promise<DeliveryResponse> {
  if (!Number.isFinite(input.timeoutMs) || input.timeoutMs <= 0) {
    throw new DeliveryHttpError(
      "Invalid request timeout",
      "INVALID_TIMEOUT",
      false,
    );
  }

  let url: URL;

  try {
    url = new URL(input.url);
  } catch {
    throw new DeliveryHttpError("Invalid endpoint URL", "INVALID_URL", false);
  }

  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.hash
  ) {
    throw new DeliveryHttpError("Invalid endpoint URL", "INVALID_URL", false);
  }

  const startedAt = Date.now();

  const resolved = await resolvePublicAddress(url.hostname, input.timeoutMs);

  const remainingMs = input.timeoutMs - (Date.now() - startedAt);

  if (remainingMs <= 0) {
    throw new DeliveryHttpError("Request timed out", "REQUEST_TIMEOUT", true);
  }

  const timestamp = Math.floor(Date.now() / 1000).toString();

  const signature = createHmac("sha256", input.secret)
    .update(timestamp)
    .update(".")
    .update(input.body)
    .digest("hex");

  const transport = url.protocol === "https:" ? httpsRequest : httpRequest;

  const pinnedAddress: LookupAddress = {
    address: resolved.address,
    family: resolved.family,
  };

  return new Promise<DeliveryResponse>((resolve, reject) => {
    let settled = false;
    let deadlineTimer: ReturnType<typeof setTimeout> | undefined;

    const clearDeadline = () => {
      if (deadlineTimer !== undefined) {
        clearTimeout(deadlineTimer);
        deadlineTimer = undefined;
      }
    };

    const finishError = (error: DeliveryHttpError) => {
      if (settled) {
        return;
      }

      settled = true;
      clearDeadline();
      reject(error);
    };

    const req = transport(
      url,
      {
        agent: false,
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(input.body),
          "user-agent": "RelayOps-Webhook/0.1",
          "x-relayops-delivery": input.deliveryId,
          "x-relayops-event": input.eventId,
          "x-relayops-event-type": input.eventType,
          "x-relayops-timestamp": timestamp,
          "x-relayops-signature": `t=${timestamp},v1=${signature}`,
        },
        lookup: (_hostname, options, callback) => {
          if (
            typeof options === "object" &&
            options !== null &&
            "all" in options &&
            options.all
          ) {
            callback(null, [pinnedAddress]);
            return;
          }

          callback(null, pinnedAddress.address, pinnedAddress.family);
        },
      },
      (response) => {
        const chunks: Buffer[] = [];
        let size = 0;

        response.on("data", (chunk: Buffer | string) => {
          if (settled) {
            return;
          }

          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          const remaining = MAX_RESPONSE_BYTES - size;

          if (buffer.length > remaining) {
            if (remaining > 0) {
              chunks.push(buffer.subarray(0, remaining));
            }

            const statusCode = response.statusCode ?? 0;
            const responseBody = Buffer.concat(chunks).toString("utf8");

            settled = true;
            clearDeadline();

            resolve({
              statusCode,
              responseBody,
              durationMs: Date.now() - startedAt,
            });

            response.destroy();
            return;
          }

          size += buffer.length;
          chunks.push(buffer);
        });

        response.on("end", () => {
          if (settled) {
            return;
          }

          const statusCode = response.statusCode ?? 0;
          const responseBody = Buffer.concat(chunks).toString("utf8");

          settled = true;
          clearDeadline();

          resolve({
            statusCode,
            responseBody,
            durationMs: Date.now() - startedAt,
          });
        });

        response.on("aborted", () => {
          finishError(
            new DeliveryHttpError(
              "Endpoint terminated the response before completion",
              "RESPONSE_ABORTED",
              true,
            ),
          );
        });

        response.on("error", (error) => {
          finishError(
            new DeliveryHttpError(
              getNetworkErrorMessage(error),
              "RESPONSE_ERROR",
              true,
            ),
          );
        });
      },
    );

    deadlineTimer = setTimeout(() => {
      finishError(
        new DeliveryHttpError(
          "Request exceeded its total time limit",
          "REQUEST_TIMEOUT",
          true,
        ),
      );

      req.destroy();
    }, remainingMs);

    req.on("error", (error) => {
      finishError(
        new DeliveryHttpError(
          getNetworkErrorMessage(error),
          "NETWORK_ERROR",
          true,
        ),
      );
    });

    req.end(input.body);
  });
}
