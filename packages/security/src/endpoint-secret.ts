import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const KEY_LENGTH = 32;
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function decodeKey(encodedKey: string): Buffer {
  const key = Buffer.from(encodedKey, "base64");

  if (
    key.length !== KEY_LENGTH ||
    key.toString("base64").replace(/=+$/, "") !== encodedKey.replace(/=+$/, "")
  ) {
    throw new Error(
      "ENDPOINT_ENCRYPTION_KEY must be a valid 32-byte base64 key",
    );
  }

  return key;
}

export function generateEndpointSecret(): string {
  return `whsec_${randomBytes(32).toString("base64url")}`;
}

export function encryptEndpointSecret(
  plaintext: string,
  encodedKey: string,
): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, decodeKey(encodedKey), iv);

  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  return [
    "v1",
    iv.toString("base64url"),
    authTag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(":");
}

export function decryptEndpointSecret(
  encrypted: string,
  encodedKey: string,
): string {
  const parts = encrypted.split(":");

  if (parts.length !== 4) {
    throw new Error("Unsupported or malformed endpoint secret");
  }

  const [version, ivValue, tagValue, ciphertextValue] = parts;

  if (version !== "v1" || !ivValue || !tagValue || !ciphertextValue) {
    throw new Error("Unsupported or malformed endpoint secret");
  }

  const iv = Buffer.from(ivValue, "base64url");
  const authTag = Buffer.from(tagValue, "base64url");
  const ciphertext = Buffer.from(ciphertextValue, "base64url");

  if (iv.length !== IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error("Malformed endpoint secret");
  }

  const decipher = createDecipheriv(ALGORITHM, decodeKey(encodedKey), iv);
  decipher.setAuthTag(authTag);

  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
}
