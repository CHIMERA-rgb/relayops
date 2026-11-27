import { describe, expect, it } from "vitest";

import {
  decryptEndpointSecret,
  encryptEndpointSecret,
  generateEndpointSecret,
} from "./endpoint-secret.js";

const ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");

describe("Endpoint secret encryption", () => {
  it("generates cryptographically random secrets with the expected format", () => {
    const first = generateEndpointSecret();
    const second = generateEndpointSecret();

    expect(first).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
    expect(second).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/);
    expect(first).not.toBe(second);
  });

  it("encrypts and decrypts a secret", () => {
    const secret = generateEndpointSecret();
    const encrypted = encryptEndpointSecret(secret, ENCRYPTION_KEY);

    expect(encrypted).not.toContain(secret);
    expect(decryptEndpointSecret(encrypted, ENCRYPTION_KEY)).toBe(secret);
  });

  it("uses a unique IV for each encryption", () => {
    const secret = generateEndpointSecret();
    const first = encryptEndpointSecret(secret, ENCRYPTION_KEY);
    const second = encryptEndpointSecret(secret, ENCRYPTION_KEY);

    expect(first).not.toBe(second);
    expect(first.split(":")[1]).not.toBe(second.split(":")[1]);
  });

  it("rejects ciphertext modified after encryption", () => {
    const encrypted = encryptEndpointSecret(
      generateEndpointSecret(),
      ENCRYPTION_KEY,
    );

    const [version, iv, tag, ciphertext] = encrypted.split(":");
    const modifiedTag = `${tag!.startsWith("A") ? "B" : "A"}${tag!.slice(1)}`;
    const tampered = [version, iv, modifiedTag, ciphertext].join(":");

    expect(() => decryptEndpointSecret(tampered, ENCRYPTION_KEY)).toThrow();
  });

  it("rejects decryption with an incorrect key", () => {
    const encrypted = encryptEndpointSecret(
      generateEndpointSecret(),
      ENCRYPTION_KEY,
    );

    const incorrectKey = Buffer.alloc(32, 9).toString("base64");

    expect(() => decryptEndpointSecret(encrypted, incorrectKey)).toThrow();
  });

  it("rejects malformed encrypted values", () => {
    expect(() => decryptEndpointSecret("", ENCRYPTION_KEY)).toThrow();
    expect(() => decryptEndpointSecret("v2:a:b:c", ENCRYPTION_KEY)).toThrow();
    expect(() => decryptEndpointSecret("v1:a:b:c", ENCRYPTION_KEY)).toThrow();
    expect(() =>
      decryptEndpointSecret("v1:abc:abc:abc", ENCRYPTION_KEY),
    ).toThrow();

    const validEncrypted = encryptEndpointSecret(
      generateEndpointSecret(),
      ENCRYPTION_KEY,
    );

    expect(() =>
      decryptEndpointSecret(`${validEncrypted}:unexpected`, ENCRYPTION_KEY),
    ).toThrow();
  });

  it("rejects invalid encryption keys", () => {
    expect(() => encryptEndpointSecret("secret", "invalid")).toThrow();
    expect(() => decryptEndpointSecret("v1:a:b:c", "invalid")).toThrow();
  });
});
