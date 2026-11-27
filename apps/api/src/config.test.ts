import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const validTestDatabaseUrl =
  "postgres://relayops:test@127.0.0.1:5432/relayops_test";

function runConfig(
  overrides: Record<string, string | undefined>,
  expression = "await import('./src/config.ts')",
) {
  const env = { ...process.env };

  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) {
      delete env[key];
    } else {
      env[key] = value;
    }
  }

  return spawnSync(
    process.execPath,
    ["--import", "tsx", "--input-type=module", "--eval", expression],
    {
      cwd: process.cwd(),
      env,
      encoding: "utf8",
    },
  );
}

describe("API environment configuration", () => {
  it("accepts the dedicated local test database", () => {
    const result = runConfig({
      NODE_ENV: "test",
      TEST_DATABASE_URL: validTestDatabaseUrl,
    });

    expect(result.status).toBe(0);
  });

  it("rejects a missing test database URL", () => {
    const result = runConfig({
      NODE_ENV: "test",
      TEST_DATABASE_URL: "",
    });

    expect(result.status).not.toBe(0);
  });

  it("rejects a test database hosted outside localhost", () => {
    const result = runConfig({
      NODE_ENV: "test",
      TEST_DATABASE_URL:
        "postgres://relayops:test@192.168.1.10:5432/relayops_test",
    });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(
      "Tests must use the relayops_test database",
    );
  });

  it("rejects a database with an incorrect name", () => {
    const result = runConfig({
      NODE_ENV: "test",
      TEST_DATABASE_URL: "postgres://relayops:test@127.0.0.1:5432/relayops",
    });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(
      "Tests must use the relayops_test database",
    );
  });

  it("rejects an unsupported NODE_ENV", () => {
    const result = runConfig({
      NODE_ENV: "staging",
      TEST_DATABASE_URL: validTestDatabaseUrl,
    });

    expect(result.status).not.toBe(0);
  });

  it("uses DATABASE_URL in production instead of TEST_DATABASE_URL", () => {
    const productionUrl = "postgres://relayops:prod@127.0.0.1:5432/relayops";

    const result = runConfig(
      {
        NODE_ENV: "production",
        DATABASE_URL: productionUrl,
        TEST_DATABASE_URL: validTestDatabaseUrl,
      },
      "const { env } = await import('./src/config.ts'); console.log(env.DATABASE_URL)",
    );

    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe(productionUrl);
  });
});
