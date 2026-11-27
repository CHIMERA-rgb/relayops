import { EventEmitter } from "node:events";
import { createHmac } from "node:crypto";
import type { ClientRequest, IncomingMessage } from "node:http";
import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(),
}));

vi.mock("node:http", () => ({
  request: vi.fn(),
}));

vi.mock("node:https", () => ({
  request: vi.fn(),
}));

import { deliverHttp } from "./http-delivery.js";

const lookupMock = vi.mocked(lookup) as unknown as {
  mockResolvedValue(value: Array<{ address: string; family: number }>): void;
  mockRejectedValue(reason: unknown): void;
  mockImplementation(
    implementation: () => Promise<Array<{ address: string; family: number }>>,
  ): void;
};

const httpRequestMock = vi.mocked(httpRequest);
const httpsRequestMock = vi.mocked(httpsRequest);

const baseInput = {
  url: "https://example.com/webhook",
  body: '{"event":"test"}',
  secret: "test-secret",
  deliveryId: "delivery-test",
  eventId: "event-test",
  eventType: "test.event",
  timeoutMs: 1_000,
};

function createResponse(statusCode = 200) {
  return Object.assign(new EventEmitter(), {
    statusCode,
    destroy: vi.fn(),
  }) as unknown as IncomingMessage & {
    destroy: ReturnType<typeof vi.fn>;
  };
}

function createRequest(onEnd: () => void = () => {}) {
  return Object.assign(new EventEmitter(), {
    end: vi.fn(onEnd),
    destroy: vi.fn(),
  }) as unknown as ClientRequest & {
    end: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
  };
}

describe("deliverHttp", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    lookupMock.mockResolvedValue([
      {
        address: "93.184.216.34",
        family: 4,
      },
    ]);
  });

  it("rejects an invalid timeout", async () => {
    await expect(
      deliverHttp({
        ...baseInput,
        timeoutMs: 0,
      }),
    ).rejects.toMatchObject({
      code: "INVALID_TIMEOUT",
      retryable: false,
    });

    expect(lookupMock).not.toHaveBeenCalled();
  });

  it.each([
    "not-a-url",
    "ftp://example.com/webhook",
    "https://user:password@example.com/webhook",
    "https://example.com/webhook#fragment",
  ])("rejects an invalid endpoint URL: %s", async (url) => {
    await expect(
      deliverHttp({
        ...baseInput,
        url,
      }),
    ).rejects.toMatchObject({
      code: "INVALID_URL",
      retryable: false,
    });

    expect(lookupMock).not.toHaveBeenCalled();
  });

  it.each([
    "http://localhost/webhook",
    "http://localhost./webhook",
    "http://localhost.localdomain/webhook",
    "http://localhost.localdomain./webhook",
    "http://service.local/webhook",
    "http://service.local./webhook",
    "http://service.internal/webhook",
    "http://service.internal./webhook",
    "http://127.0.0.1/webhook",
    "http://192.168.1.10/webhook",
    "http://10.0.0.1/webhook",
    "http://[::1]/webhook",
  ])("blocks local or private endpoint: %s", async (url) => {
    await expect(
      deliverHttp({
        ...baseInput,
        url,
      }),
    ).rejects.toMatchObject({
      code: "SSRF_BLOCKED",
      retryable: false,
    });

    expect(lookupMock).not.toHaveBeenCalled();
  });

  it("blocks a public hostname resolving to a private IP", async () => {
    lookupMock.mockResolvedValue([
      {
        address: "192.168.1.20",
        family: 4,
      },
    ]);

    await expect(deliverHttp(baseInput)).rejects.toMatchObject({
      code: "SSRF_BLOCKED",
      retryable: false,
    });

    expect(lookupMock).toHaveBeenCalledWith("example.com", {
      all: true,
      verbatim: true,
    });
  });

  it("blocks DNS results containing both public and private IPs", async () => {
    lookupMock.mockResolvedValue([
      {
        address: "93.184.216.34",
        family: 4,
      },
      {
        address: "10.0.0.5",
        family: 4,
      },
    ]);

    await expect(deliverHttp(baseInput)).rejects.toMatchObject({
      code: "SSRF_BLOCKED",
      retryable: false,
    });
  });

  it("blocks an empty DNS result", async () => {
    lookupMock.mockResolvedValue([]);

    await expect(deliverHttp(baseInput)).rejects.toMatchObject({
      code: "SSRF_BLOCKED",
      retryable: false,
    });
  });

  it("converts DNS failures into retryable DNS errors", async () => {
    lookupMock.mockRejectedValue(new Error("DNS server unavailable"));

    await expect(deliverHttp(baseInput)).rejects.toMatchObject({
      code: "DNS_ERROR",
      retryable: true,
    });
  });

  it("converts DNS resolution timeouts into retryable errors", async () => {
    lookupMock.mockImplementation(
      () => new Promise<Array<{ address: string; family: number }>>(() => {}),
    );

    await expect(
      deliverHttp({
        ...baseInput,
        timeoutMs: 20,
      }),
    ).rejects.toMatchObject({
      code: "DNS_TIMEOUT",
      retryable: true,
    });

    expect(httpsRequestMock).not.toHaveBeenCalled();
    expect(httpRequestMock).not.toHaveBeenCalled();
  });

  it("sends a signed HTTPS request and returns the response", async () => {
    const response = createResponse(202);
    const request = createRequest(() => {
      httpsCallback?.(response);
      response.emit("data", Buffer.from('{"accepted":true}'));
      response.emit("end");
    });

    let httpsCallback: ((response: IncomingMessage) => void) | undefined;
    let capturedOptions: Parameters<typeof httpsRequest>[1] | undefined;

    httpsRequestMock.mockImplementation((_url, options, callback) => {
      capturedOptions = options;
      httpsCallback = callback;
      return request;
    });

    const result = await deliverHttp(baseInput);

    expect(result.statusCode).toBe(202);
    expect(result.responseBody).toBe('{"accepted":true}');
    expect(result.durationMs).toBeGreaterThanOrEqual(0);

    expect(httpsRequestMock).toHaveBeenCalledOnce();
    expect(httpRequestMock).not.toHaveBeenCalled();

    expect(request.end).toHaveBeenCalledWith(baseInput.body);
    expect(capturedOptions?.agent).toBe(false);

    const headers = capturedOptions?.headers as
      Record<string, string | number | undefined> | undefined;

    expect(headers).toMatchObject({
      "content-type": "application/json",
      "content-length": Buffer.byteLength(baseInput.body),
      "user-agent": "RelayOps-Webhook/0.1",
      "x-relayops-delivery": baseInput.deliveryId,
      "x-relayops-event": baseInput.eventId,
      "x-relayops-event-type": baseInput.eventType,
    });

    const timestamp = String(headers?.["x-relayops-timestamp"]);

    const signature = createHmac("sha256", baseInput.secret)
      .update(timestamp)
      .update(".")
      .update(baseInput.body)
      .digest("hex");

    expect(headers?.["x-relayops-signature"]).toBe(
      `t=${timestamp},v1=${signature}`,
    );

    const lookupOption = capturedOptions?.lookup as unknown as (
      hostname: string,
      options: { all: boolean },
      callback: (
        error: Error | null,
        addresses: Array<{ address: string; family: number }>,
      ) => void,
    ) => void;

    lookupOption("example.com", { all: true }, (error, addresses) => {
      expect(error).toBeNull();
      expect(addresses).toEqual([
        {
          address: "93.184.216.34",
          family: 4,
        },
      ]);
    });
  });

  it("returns the pinned address for single-address lookup callbacks", async () => {
    let capturedOptions: Parameters<typeof httpsRequest>[1] | undefined;

    const response = createResponse(200);
    const request = createRequest(() => {
      httpsCallback?.(response);
      response.emit("data", Buffer.from("ok"));
      response.emit("end");
    });

    let httpsCallback: ((response: IncomingMessage) => void) | undefined;

    httpsRequestMock.mockImplementation((_url, options, callback) => {
      capturedOptions = options;
      httpsCallback = callback;
      return request;
    });

    await deliverHttp(baseInput);

    const lookupOption = capturedOptions?.lookup as unknown as (
      hostname: string,
      options: { all?: boolean },
      callback: (error: Error | null, address: string, family: number) => void,
    ) => void;

    lookupOption(
      "unexpected-hostname.invalid",
      { all: false },
      (error, address, family) => {
        expect(error).toBeNull();
        expect(address).toBe("93.184.216.34");
        expect(family).toBe(4);
      },
    );

    expect(lookupMock).toHaveBeenCalledOnce();
  });

  it("keeps the validated public IP when DNS changes to a private IP before connection", async () => {
    let capturedOptions: Parameters<typeof httpsRequest>[1] | undefined;

    const response = createResponse(200);
    const request = createRequest(() => {
      httpsCallback?.(response);
      response.emit("data", Buffer.from("ok"));
      response.emit("end");
    });

    let httpsCallback: ((response: IncomingMessage) => void) | undefined;

    httpsRequestMock.mockImplementation((_url, options, callback) => {
      capturedOptions = options;
      httpsCallback = callback;
      return request;
    });

    await deliverHttp(baseInput);

    // DNS changes after the initial public-IP validation.
    lookupMock.mockResolvedValue([
      {
        address: "127.0.0.1",
        family: 4,
      },
    ]);

    const lookupOption = capturedOptions?.lookup as unknown as (
      hostname: string,
      options: { all?: boolean },
      callback: (error: Error | null, address: string, family: number) => void,
    ) => void;

    lookupOption("example.com", { all: false }, (error, address, family) => {
      expect(error).toBeNull();
      expect(address).toBe("93.184.216.34");
      expect(family).toBe(4);
    });

    // The connection uses the validated address; DNS is never queried again.
    expect(lookupMock).toHaveBeenCalledOnce();
  });

  it("uses the HTTP transport for HTTP endpoints", async () => {
    const response = createResponse(200);

    const request = createRequest(() => {
      httpCallback?.(response);
      response.emit("data", Buffer.from("ok"));
      response.emit("end");
    });

    let httpCallback: ((response: IncomingMessage) => void) | undefined;
    let capturedOptions: Parameters<typeof httpRequest>[1] | undefined;

    httpRequestMock.mockImplementation((_url, options, callback) => {
      capturedOptions = options;
      httpCallback = callback;
      return request;
    });

    const result = await deliverHttp({
      ...baseInput,
      url: "http://example.com/webhook",
    });

    expect(result.statusCode).toBe(200);
    expect(result.responseBody).toBe("ok");
    expect(httpRequestMock).toHaveBeenCalledOnce();
    expect(httpsRequestMock).not.toHaveBeenCalled();
    expect(capturedOptions?.agent).toBe(false);
  });

  it("does not follow redirects to another endpoint", async () => {
    const response = Object.assign(createResponse(302), {
      headers: {
        location: "http://127.0.0.1/internal",
      },
    });

    const request = createRequest(() => {
      httpsCallback?.(response);
      response.emit("end");
    });

    let httpsCallback: ((response: IncomingMessage) => void) | undefined;

    httpsRequestMock.mockImplementation((_url, _options, callback) => {
      httpsCallback = callback;
      return request;
    });

    const result = await deliverHttp(baseInput);

    expect(result.statusCode).toBe(302);
    expect(httpsRequestMock).toHaveBeenCalledOnce();
    expect(httpRequestMock).not.toHaveBeenCalled();
    expect(lookupMock).toHaveBeenCalledOnce();
  });

  it("truncates responses exceeding 64 KiB without changing the HTTP status", async () => {
    const response = createResponse(200);
    const responseBody = Buffer.alloc(65 * 1024, "a");

    const request = createRequest(() => {
      httpsCallback?.(response);
      response.emit("data", responseBody);
    });

    let httpsCallback: ((response: IncomingMessage) => void) | undefined;

    httpsRequestMock.mockImplementation((_url, _options, callback) => {
      httpsCallback = callback;
      return request;
    });

    const result = await deliverHttp(baseInput);

    expect(result.statusCode).toBe(200);
    expect(Buffer.byteLength(result.responseBody)).toBe(64 * 1024);
    expect(result.responseBody).toBe("a".repeat(64 * 1024));
    expect(response.destroy).toHaveBeenCalledOnce();

    response.emit("error", new Error("stream destroyed"));

    expect(result.statusCode).toBe(200);
  });

  it("converts request timeouts into retryable errors", async () => {
    const request = createRequest();

    httpsRequestMock.mockReturnValue(request);

    await expect(
      deliverHttp({
        ...baseInput,
        timeoutMs: 30,
      }),
    ).rejects.toMatchObject({
      code: "REQUEST_TIMEOUT",
      retryable: true,
    });

    expect(request.destroy).toHaveBeenCalledOnce();
  });

  it("converts network errors into retryable errors", async () => {
    const request = createRequest(() => {
      request.emit("error", new Error("socket hang up"));
    });

    httpsRequestMock.mockReturnValue(request);

    await expect(deliverHttp(baseInput)).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      retryable: true,
    });
  });

  it("converts response stream errors into retryable errors", async () => {
    const response = createResponse();
    const request = createRequest(() => {
      httpsCallback?.(response);
      response.emit("error", new Error("response stream interrupted"));
    });

    let httpsCallback: ((response: IncomingMessage) => void) | undefined;

    httpsRequestMock.mockImplementation((_url, _options, callback) => {
      httpsCallback = callback;
      return request;
    });

    await expect(deliverHttp(baseInput)).rejects.toMatchObject({
      code: "RESPONSE_ERROR",
      retryable: true,
    });
  });
});
