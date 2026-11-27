import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { isPublicIp } from "@relayops/security/ip-address";

const DNS_TIMEOUT_MS = 5_000;

const BLOCKED_HOSTNAMES = new Set(["localhost", "localhost.localdomain"]);

export class EndpointDnsUnavailableError extends Error {
  constructor() {
    super("Endpoint DNS resolution is temporarily unavailable");
    this.name = "EndpointDnsUnavailableError";
  }
}

async function resolveHostname(hostname: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      lookup(hostname, { all: true, verbatim: true }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new EndpointDnsUnavailableError()),
          DNS_TIMEOUT_MS,
        );
      }),
    ]);
  } catch (error) {
    if (error instanceof EndpointDnsUnavailableError) {
      throw error;
    }

    const code =
      error instanceof Error && "code" in error ? error.code : undefined;

    if (code === "EAI_AGAIN" || code === "ETIMEDOUT") {
      throw new EndpointDnsUnavailableError();
    }

    throw new Error("Endpoint hostname could not be resolved");
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export async function validateEndpointUrl(value: string): Promise<URL> {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error("Endpoint URL is invalid");
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Only HTTP and HTTPS endpoints are supported");
  }

  if (url.username || url.password || url.hash) {
    throw new Error("Endpoint URL cannot contain credentials or fragments");
  }

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const policyHostname = hostname.replace(/\.$/, "");

  if (
    BLOCKED_HOSTNAMES.has(policyHostname) ||
    policyHostname.endsWith(".localhost") ||
    policyHostname.endsWith(".local") ||
    policyHostname.endsWith(".internal")
  ) {
    throw new Error("Private or local endpoint hosts are not allowed");
  }

  if (isPublicIp(policyHostname)) {
    return url;
  }

  if (isIP(policyHostname) !== 0) {
    throw new Error("Private or reserved IP addresses are not allowed");
  }

  const addresses = await resolveHostname(hostname);

  if (
    addresses.length === 0 ||
    addresses.some(({ address }) => !isPublicIp(address))
  ) {
    throw new Error(
      "Endpoint hostname resolves to a private or reserved IP address",
    );
  }

  return url;
}
