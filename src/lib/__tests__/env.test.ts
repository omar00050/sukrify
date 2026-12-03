import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

const validEnv = {
  DATABASE_URL: "file:./sokra.db",
  AUTH_SECRET: "a".repeat(32),
  AUTH_URL: "http://localhost:3000",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  PORT: "3000",
  ANALYTICS_SALT: "b".repeat(32),
  ADMIN_EMAILS: "owner@example.com,second@example.com",
};

describe("environment validation", () => {
  it("accepts a valid configuration and coerces the port", () => {
    const env = parseEnv(validEnv);
    expect(env.PORT).toBe(3000);
    expect(env.ADMIN_EMAILS).toContain("owner@example.com");
    expect(env.OPENROUTER_API_KEY).toBe("");
    expect(env.OPENCODE_GO_API_KEY).toBe("");
    expect(env.GEMINI_API_KEY).toBe("");
    expect(env.OCR_OPENCODE_DAILY_LIMIT).toBe(20);
    expect(env.OCR_OPENCODE_PER_IMAGE_LIMIT).toBe(3);
  });

  it("keeps AI keys independent and validates optional limits", () => {
    const env = parseEnv({
      ...validEnv,
      OPENROUTER_API_KEY: "or-key",
      OCR_OPENCODE_DAILY_LIMIT: "5",
    });
    expect(env.OPENROUTER_API_KEY).toBe("or-key");
    expect(env.OCR_OPENCODE_DAILY_LIMIT).toBe(5);
    expect(env.OCR_OPENCODE_PER_IMAGE_LIMIT).toBe(3);
    expect(() =>
      parseEnv({ ...validEnv, OCR_OPENCODE_DAILY_LIMIT: "0" }),
    ).toThrow(/OCR_OPENCODE_DAILY_LIMIT/);
    expect(() => parseEnv({ ...validEnv, OPENCODE_GO_API_KEY: "'quoted'" })).toThrow(
      /OPENCODE_GO_API_KEY contains literal quotes/,
    );
  });

  it("rejects literal quotes with the variable name", () => {
    expect(() =>
      parseEnv({ ...validEnv, NEXT_PUBLIC_APP_URL: '"https://sukrify.example.com"' }),
    ).toThrow(/NEXT_PUBLIC_APP_URL contains literal quotes/);
  });

  it("rejects invalid URLs and missing secrets", () => {
    expect(() => parseEnv({ ...validEnv, AUTH_URL: "not a url" })).toThrow(/AUTH_URL/);
    expect(() => parseEnv({ ...validEnv, AUTH_SECRET: "short" })).toThrow(/AUTH_SECRET/);
    expect(() => parseEnv({ ...validEnv, ANALYTICS_SALT: "" })).toThrow(/ANALYTICS_SALT/);
  });

  it("rejects invalid admin email lists", () => {
    expect(() => parseEnv({ ...validEnv, ADMIN_EMAILS: "owner@example.com,nope" })).toThrow(
      /ADMIN_EMAILS/,
    );
  });
});
