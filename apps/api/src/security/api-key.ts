import { createHash, randomBytes } from "node:crypto";

export interface GeneratedApiKey {
  token: string;
  prefix: string;
  hash: string;
}

export function generateApiKey(): GeneratedApiKey {
  const token = `ro_live_${randomBytes(32).toString("base64url")}`;

  return {
    token,
    prefix: token.slice(0, 16),
    hash: hashApiKey(token),
  };
}

export function hashApiKey(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
