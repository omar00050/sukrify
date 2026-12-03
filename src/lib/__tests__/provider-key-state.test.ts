import { beforeEach, describe, expect, it } from "vitest";
import {
  isKeyAuthInvalid,
  isKeyCooling,
  markKeyAuthInvalid,
  markKeyLimited,
  markKeySuccess,
  resetAtFromResponse,
  resetProviderKeyStateMemory,
  setProviderKeyStatePersistence,
} from "@/lib/ocr/ai/provider-key-state";

setProviderKeyStatePersistence(false);

beforeEach(() => {
  resetProviderKeyStateMemory();
});

function headerMap(values: Record<string, string>): Headers {
  return new Headers(values);
}

describe("provider key reset calculation", () => {
  it("uses x-ratelimit-reset seconds", () => {
    const now = new Date("2026-12-03T10:00:00Z");
    const resetAt = resetAtFromResponse({
      provider: "openrouter",
      headers: headerMap({ "x-ratelimit-reset": "120" }),
      body: "",
      dailyLimit: false,
      now,
    });
    expect(resetAt.toISOString()).toBe("2026-12-03T10:02:00.000Z");
  });

  it("reads Gemini retryDelay from the error body", () => {
    const now = new Date("2026-12-03T10:00:00Z");
    const resetAt = resetAtFromResponse({
      provider: "gemini",
      headers: headerMap({}),
      body: '{"error":{"details":[{"@type":"type.googleapis.com/google.rpc.RetryInfo","retryDelay":"35s"}]}}',
      dailyLimit: false,
      now,
    });
    expect(resetAt.toISOString()).toBe("2026-12-03T10:00:35.000Z");
  });

  it("falls back to 60 seconds for a plain rate limit", () => {
    const now = new Date("2026-12-03T10:00:00Z");
    const resetAt = resetAtFromResponse({
      provider: "gemini",
      headers: headerMap({}),
      body: "quota exceeded",
      dailyLimit: false,
      now,
    });
    expect(resetAt.getTime() - now.getTime()).toBe(60_000);
  });

  it("resets a Gemini daily limit at Pacific midnight", () => {
    const now = new Date("2026-12-03T10:00:00Z");
    const resetAt = resetAtFromResponse({
      provider: "gemini",
      headers: headerMap({}),
      body: "quota per day",
      dailyLimit: true,
      now,
    });
    expect(resetAt.getTime()).toBeGreaterThan(now.getTime());
    const clock = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(resetAt);
    expect(clock).toBe("00:00");
  });

  it("resets an OpenRouter daily limit at UTC midnight", () => {
    const now = new Date("2026-12-03T10:00:00Z");
    const resetAt = resetAtFromResponse({
      provider: "openrouter",
      headers: headerMap({}),
      body: "free-models-per-day",
      dailyLimit: true,
      now,
    });
    expect(resetAt.toISOString()).toBe("2026-12-04T00:00:00.000Z");
  });
});

describe("provider key memory state", () => {
  it("treats a daily limit as provider-wide for the key", async () => {
    const resetAt = new Date(Date.now() + 60_000);
    await markKeyLimited({
      provider: "gemini",
      model: "gemini-3.1-flash-lite",
      keyIndex: 0,
      reason: "daily_limit",
      resetAt,
    });
    expect(await isKeyCooling("gemini", "gemini-3.1-flash-lite", 0)).toBe(true);
    expect(await isKeyCooling("gemini", "another-model", 0)).toBe(true);
    expect(await isKeyCooling("gemini", "gemini-3.1-flash-lite", 1)).toBe(false);
  });

  it("clears cooldowns after a success", async () => {
    await markKeyLimited({
      provider: "gemini",
      model: "gemini-3.1-flash-lite",
      keyIndex: 0,
      reason: "rate_limited",
      resetAt: new Date(Date.now() + 60_000),
    });
    expect(await isKeyCooling("gemini", "gemini-3.1-flash-lite", 0)).toBe(true);
    await markKeySuccess({ provider: "gemini", model: "gemini-3.1-flash-lite", keyIndex: 0 });
    expect(await isKeyCooling("gemini", "gemini-3.1-flash-lite", 0)).toBe(false);
  });

  it("marks an auth-invalid key until the process restarts", () => {
    const key = "invalid-key";
    expect(isKeyAuthInvalid("gemini", 0, key)).toBe(false);
    markKeyAuthInvalid("gemini", 0, key);
    expect(isKeyAuthInvalid("gemini", 0, key)).toBe(true);
    expect(isKeyAuthInvalid("gemini", 1, key)).toBe(false);
    resetProviderKeyStateMemory();
    expect(isKeyAuthInvalid("gemini", 0, key)).toBe(false);
  });
});
