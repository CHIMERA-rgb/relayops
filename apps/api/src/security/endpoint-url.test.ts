import { lookup } from "node:dns/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  EndpointDnsUnavailableError,
  validateEndpointUrl,
} from "./endpoint-url.js";

vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(),
}));

const lookupMock = vi.mocked(lookup) as unknown as {
  mockResolvedValue(value: Array<{ address: string; family: number }>): void;
  mockRejectedValue(reason: unknown): void;
  mockReturnValue(
    value: Promise<Array<{ address: string; family: number }>>,
  ): void;
};

describe("validateEndpointUrl", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    lookupMock.mockResolvedValue([
      {
        address: "93.184.216.34",
        family: 4,
      },
    ]);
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
  ])("rejects local hostnames: %s", async (value) => {
    await expect(validateEndpointUrl(value)).rejects.toThrow();
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it.each([
    "http://127.0.0.1/webhook",
    "http://127.1/webhook",
    "http://2130706433/webhook",
    "http://0x7f000001/webhook",
    "http://0177.0.0.1/webhook",
    "http://192.168.1.10/webhook",
    "http://10.0.0.1/webhook",
    "http://[::1]/webhook",
    "http://[::ffff:7f00:1]/webhook",
  ])("rejects private or reserved IP literals: %s", async (value) => {
    await expect(validateEndpointUrl(value)).rejects.toThrow();
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it("accepts a public IP literal without performing DNS lookup", async () => {
    const result = await validateEndpointUrl("https://1.1.1.1/webhook");

    expect(result.hostname).toBe("1.1.1.1");
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it("accepts a hostname when all DNS answers are public", async () => {
    const result = await validateEndpointUrl("https://example.com/webhook");

    expect(result.hostname).toBe("example.com");
    expect(lookupMock).toHaveBeenCalledWith("example.com", {
      all: true,
      verbatim: true,
    });
  });

  it("preserves a trailing root dot during DNS resolution", async () => {
    const result = await validateEndpointUrl("https://example.com./webhook");

    expect(result.hostname).toBe("example.com.");
    expect(lookupMock).toHaveBeenCalledWith("example.com.", {
      all: true,
      verbatim: true,
    });
  });

  it("rejects a hostname when DNS returns a private address", async () => {
    lookupMock.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ]);

    await expect(
      validateEndpointUrl("https://example.com/webhook"),
    ).rejects.toThrow(/private or reserved/i);
  });

  it("rejects a hostname with no DNS answers", async () => {
    lookupMock.mockResolvedValue([]);

    await expect(
      validateEndpointUrl("https://example.com/webhook"),
    ).rejects.toThrow(/private or reserved/i);
  });

  it("rejects DNS resolution failures", async () => {
    lookupMock.mockRejectedValue(new Error("DNS unavailable"));

    await expect(
      validateEndpointUrl("https://example.com/webhook"),
    ).rejects.toThrow(/could not be resolved/i);
  });

  it("times out DNS resolution after exactly five seconds", async () => {
    vi.useFakeTimers();

    try {
      lookupMock.mockReturnValue(new Promise(() => {}));

      let settled = false;
      const validation = validateEndpointUrl("https://example.com/webhook");

      void validation.then(
        () => {
          settled = true;
        },
        () => {
          settled = true;
        },
      );

      await vi.advanceTimersByTimeAsync(4_999);
      expect(settled).toBe(false);

      await vi.advanceTimersByTimeAsync(1);

      await expect(validation).rejects.toBeInstanceOf(
        EndpointDnsUnavailableError,
      );
      expect(settled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["EAI_AGAIN", "ETIMEDOUT"])(
    "classifies temporary DNS error %s as unavailable",
    async (code) => {
      lookupMock.mockRejectedValue(
        Object.assign(new Error("DNS unavailable"), { code }),
      );

      await expect(
        validateEndpointUrl("https://example.com/webhook"),
      ).rejects.toBeInstanceOf(EndpointDnsUnavailableError);
    },
  );

  it("keeps ENOTFOUND as an invalid endpoint URL", async () => {
    lookupMock.mockRejectedValue(
      Object.assign(new Error("DNS lookup failed"), { code: "ENOTFOUND" }),
    );

    await expect(
      validateEndpointUrl("https://example.com/webhook"),
    ).rejects.toThrow(/could not be resolved/i);
  });

  it.each([
    "ftp://example.com/webhook",
    "https://user:password@example.com/webhook",
    "https://example.com/webhook#fragment",
    "not-a-url",
  ])("rejects invalid endpoint URL forms: %s", async (value) => {
    await expect(validateEndpointUrl(value)).rejects.toThrow();
    expect(lookupMock).not.toHaveBeenCalled();
  });
});
