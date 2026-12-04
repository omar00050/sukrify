import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import type { AiFailureReason } from "@/lib/ocr/ai/types";

export type AiProviderName = "openrouter" | "gemini" | "opencode";

interface CoolingEntry {
  resetAt: number;
  reason?: string;
}

const cooldowns = new Map<string, CoolingEntry>();
const dailyLimits = new Map<string, number>();
const authInvalid = new Map<string, true>();
let persistenceEnabled = true;

function stateKey(provider: string, model: string, keyIndex: number): string {
  return `${provider}\u0000${model}\u0000${keyIndex}`;
}

function dailyKey(provider: string, keyIndex: number): string {
  return `${provider}\u0000${keyIndex}`;
}

function fingerprint(apiKey: string): string {
  return createHash("sha256").update(apiKey).digest("hex").slice(0, 20);
}

export function setProviderKeyStatePersistence(enabled: boolean) {
  persistenceEnabled = enabled;
}

export function isKeyAuthInvalid(provider: string, keyIndex: number, apiKey: string): boolean {
  return authInvalid.has(`${provider}:${keyIndex}:${fingerprint(apiKey)}`);
}

export function markKeyAuthInvalid(provider: string, keyIndex: number, apiKey: string) {
  authInvalid.set(`${provider}:${keyIndex}:${fingerprint(apiKey)}`, true);
}

export function resetProviderKeyStateMemory() {
  cooldowns.clear();
  dailyLimits.clear();
  authInvalid.clear();
}

export async function isKeyCooling(
  provider: string,
  model: string,
  keyIndex: number,
  now = Date.now(),
): Promise<boolean> {
  const daily = dailyLimits.get(dailyKey(provider, keyIndex));
  if (daily && daily > now) return true;
  const memory = cooldowns.get(stateKey(provider, model, keyIndex));
  if (memory && memory.resetAt > now) return true;
  if (!persistenceEnabled) return false;
  try {
    const row = await prisma.providerKeyState.findFirst({
      where: {
        provider,
        keyIndex,
        resetAt: { gt: new Date(now) },
        OR: [{ model }, { reason: "daily_limit" }],
      },
      select: { model: true, reason: true, resetAt: true },
    });
    if (!row?.resetAt) return false;
    if (row.reason === "daily_limit") {
      dailyLimits.set(dailyKey(provider, keyIndex), row.resetAt.getTime());
      return true;
    }
    cooldowns.set(stateKey(provider, model, keyIndex), { resetAt: row.resetAt.getTime() });
    return true;
  } catch {
    return false;
  }
}

export async function markKeyLimited({
  provider,
  model,
  keyIndex,
  reason,
  resetAt,
}: {
  provider: string;
  model: string;
  keyIndex: number;
  reason: AiFailureReason | string;
  resetAt: Date;
}) {
  cooldowns.set(stateKey(provider, model, keyIndex), {
    resetAt: resetAt.getTime(),
    reason: String(reason),
  });
  if (reason === "daily_limit") {
    dailyLimits.set(dailyKey(provider, keyIndex), resetAt.getTime());
  }
  if (!persistenceEnabled) return;
  try {
    const now = new Date();
    await prisma.providerKeyState.upsert({
      where: { provider_model_keyIndex: { provider, model, keyIndex } },
      create: {
        provider,
        model,
        keyIndex,
        limitedAt: now,
        resetAt,
        reason,
        lastUsedAt: now,
        failureCount: 1,
      },
      update: {
        limitedAt: now,
        resetAt,
        reason,
        lastUsedAt: now,
        failureCount: { increment: 1 },
      },
    });
  } catch {
    // State persistence is best-effort; in-memory cooldown still applies.
  }
}

export async function markKeySuccess({
  provider,
  model,
  keyIndex,
}: {
  provider: string;
  model: string;
  keyIndex: number;
}) {
  cooldowns.delete(stateKey(provider, model, keyIndex));
  dailyLimits.delete(dailyKey(provider, keyIndex));
  if (!persistenceEnabled) return;
  try {
    const now = new Date();
    await prisma.providerKeyState.upsert({
      where: { provider_model_keyIndex: { provider, model, keyIndex } },
      create: {
        provider,
        model,
        keyIndex,
        lastUsedAt: now,
        successCount: 1,
      },
      update: {
        lastUsedAt: now,
        successCount: { increment: 1 },
        limitedAt: null,
        resetAt: null,
        reason: null,
      },
    });
  } catch {
    // best-effort
  }
}

export async function markKeyFailure({
  provider,
  model,
  keyIndex,
  reason,
}: {
  provider: string;
  model: string;
  keyIndex: number;
  reason: AiFailureReason | string;
}) {
  if (!persistenceEnabled) return;
  try {
    const now = new Date();
    await prisma.providerKeyState.upsert({
      where: { provider_model_keyIndex: { provider, model, keyIndex } },
      create: {
        provider,
        model,
        keyIndex,
        reason,
        lastUsedAt: now,
        failureCount: 1,
      },
      update: {
        reason,
        lastUsedAt: now,
        failureCount: { increment: 1 },
      },
    });
  } catch {
    // best-effort
  }
}

// Clears cooldowns (memory + DB) created by a specific failure reason, e.g.
// the HTTP 400 "user location" responses Gemini returned before the IPv4
// transport fix. These failures were per-server-network, not per-key.
export async function clearProviderCooldowns(provider: string, reason: string) {
  const prefix = `${provider}\u0000`;
  for (const [key, entry] of cooldowns) {
    if (key.startsWith(prefix) && entry.reason === reason) cooldowns.delete(key);
  }
  if (!persistenceEnabled) return;
  try {
    await prisma.providerKeyState.deleteMany({ where: { provider, reason } });
  } catch {
    // best-effort
  }
}

function nextUtcMidnight(now: Date): Date {
  const next = new Date(now);
  next.setUTCHours(24, 0, 0, 0);
  return next;
}

function wallClockParts(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

function nextMidnight(timeZone: string, now: Date): Date {
  const today = wallClockParts(now, timeZone);
  const base = new Date(Date.UTC(today.year, today.month - 1, today.day));
  base.setUTCDate(base.getUTCDate() + 1);
  const dateKey = `${base.getUTCFullYear()}-${String(base.getUTCMonth() + 1).padStart(2, "0")}-${String(
    base.getUTCDate(),
  ).padStart(2, "0")}`;
  let candidate = new Date(`${dateKey}T00:00:00Z`);
  for (let round = 0; round < 3; round += 1) {
    const clock = wallClockParts(candidate, timeZone);
    const wallClockUtc = Date.UTC(
      clock.year,
      clock.month - 1,
      clock.day,
      clock.hour,
      clock.minute,
      clock.second,
    );
    const offset = wallClockUtc - candidate.getTime();
    const next = new Date(Date.parse(`${dateKey}T00:00:00Z`) - offset);
    const settled = Math.abs(next.getTime() - candidate.getTime()) < 1000;
    candidate = next;
    if (settled) break;
  }
  return candidate;
}

function parseHeaderReset(value: string | null, now: Date): Date | null {
  if (!value) return null;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) {
    if (numeric > 1e12) return new Date(numeric);
    if (numeric > 1e9) return new Date(numeric * 1000);
    return new Date(now.getTime() + numeric * 1000);
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : new Date(parsed);
}

function parseRetryDelay(body: string): number | null {
  const match = body.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  if (!match) return null;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) ? seconds * 1000 : null;
}

export function resetAtFromResponse({
  provider,
  headers,
  body,
  dailyLimit,
  now = new Date(),
}: {
  provider: AiProviderName;
  headers: Headers;
  body: string;
  dailyLimit: boolean;
  now?: Date;
}): Date {
  const headerDate = parseHeaderReset(
    headers.get("x-ratelimit-reset") ?? headers.get("retry-after"),
    now,
  );
  if (headerDate) return headerDate;
  const retryDelay = parseRetryDelay(body);
  if (retryDelay) return new Date(now.getTime() + retryDelay);
  if (dailyLimit) {
    return provider === "gemini" ? nextMidnight("America/Los_Angeles", now) : nextUtcMidnight(now);
  }
  return new Date(now.getTime() + 60_000);
}

export interface ProviderKeyStateRow {
  provider: string;
  model: string;
  keyIndex: number;
  limitedAt: Date | null;
  resetAt: Date | null;
  reason: string | null;
  lastUsedAt: Date | null;
  successCount: number;
  failureCount: number;
}

export async function getProviderKeyStates(): Promise<ProviderKeyStateRow[]> {
  try {
    return await prisma.providerKeyState.findMany({
      orderBy: [{ provider: "asc" }, { model: "asc" }, { keyIndex: "asc" }],
      take: 200,
      select: {
        provider: true,
        model: true,
        keyIndex: true,
        limitedAt: true,
        resetAt: true,
        reason: true,
        lastUsedAt: true,
        successCount: true,
        failureCount: true,
      },
    });
  } catch {
    return [];
  }
}
