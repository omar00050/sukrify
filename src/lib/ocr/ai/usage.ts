import { prisma } from "@/lib/db";
import {
  getProviderKeyStates,
  type ProviderKeyStateRow,
} from "@/lib/ocr/ai/provider-key-state";
import type { AiAttempt } from "@/lib/ocr/ai/types";

const locks = new Map<string, Promise<unknown>>();

export function zonedDateKey(timeZone: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Cairo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  }
}

export async function recordAiAttempt({
  userId,
  date,
  imageHash,
  attempt,
}: {
  userId: string;
  date: string;
  imageHash: string;
  attempt: AiAttempt;
}) {
  await prisma.aiUsage.create({
    data: {
      userId,
      date,
      imageHash,
      provider: attempt.provider,
      model: attempt.model,
      keyIndex: attempt.keyIndex ?? 0,
      count: 1,
      success: attempt.success ? 1 : 0,
      latencyMs: Math.max(0, Math.round(attempt.latencyMs)),
      reason: attempt.reason ?? null,
    },
  });
}

export async function recordOnDeviceResult({
  userId,
  date,
  success,
}: {
  userId: string;
  date: string;
  success: boolean;
}) {
  await prisma.aiUsage.create({
    data: {
      userId,
      date,
      imageHash: "on-device",
      provider: "on-device",
      model: "seven-segment",
      count: 1,
      success: success ? 1 : 0,
      latencyMs: 0,
      reason: success ? null : "low_confidence",
    },
  });
}

function withUserLock<T>(userId: string, task: () => Promise<T>): Promise<T> {
  const previous = locks.get(userId) ?? Promise.resolve();
  const run = previous.then(task, task);
  locks.set(
    userId,
    run.then(
      () => undefined,
      () => undefined,
    ),
  );
  return run;
}

export async function getOpenCodeUsage(userId: string, date: string, imageHash: string) {
  const [daily, image] = await Promise.all([
    prisma.aiUsage.aggregate({
      where: { userId, date, provider: "opencode" },
      _sum: { count: true },
    }),
    prisma.aiUsage.aggregate({
      where: { userId, imageHash, provider: "opencode" },
      _sum: { count: true },
    }),
  ]);
  return {
    daily: daily._sum.count ?? 0,
    image: image._sum.count ?? 0,
  };
}

export async function reserveOpenCodeAttempt({
  userId,
  date,
  imageHash,
  model,
  dailyLimit,
  imageLimit,
}: {
  userId: string;
  date: string;
  imageHash: string;
  model: string;
  dailyLimit: number;
  imageLimit: number;
}): Promise<{ id: string } | null> {
  return withUserLock(userId, async () => {
    const usage = await getOpenCodeUsage(userId, date, imageHash);
    if (usage.daily >= dailyLimit || usage.image >= imageLimit) return null;
    const row = await prisma.aiUsage.create({
      data: {
        userId,
        date,
        imageHash,
        provider: "opencode",
        model,
        count: 1,
        success: 0,
        latencyMs: 0,
      },
      select: { id: true },
    });
    return row;
  });
}

export async function completeOpenCodeAttempt(
  id: string,
  success: boolean,
  latencyMs: number,
  reason?: AiAttempt["reason"],
) {
  await prisma.aiUsage.update({
    where: { id },
    data: {
      success: success ? 1 : 0,
      latencyMs: Math.max(0, Math.round(latencyMs)),
      reason: reason ?? null,
    },
  });
}

export interface AiProviderStat {
  provider: string;
  model: string;
  keyIndex: number;
  requests: number;
  successes: number;
  averageLatencyMs: number;
  reasons: Array<{ reason: string; count: number }>;
}

export interface AiUsageStats {
  windowDays: number;
  onDevice: { total: number; ok: number };
  providers: AiProviderStat[];
  keyStates: ProviderKeyStateRow[];
  openCodeDaily: Array<{ date: string; count: number }>;
  openCodeLimit: number;
  usersAtOpenCodeLimit: number;
}

export async function getAiUsageStats({
  days = 30,
  from,
  to,
  openCodeDailyLimit,
}: {
  days?: number;
  from?: Date;
  to?: Date;
  openCodeDailyLimit: number;
}): Promise<AiUsageStats> {
  const since = from ?? new Date(Date.now() - days * 24 * 60 * 60_000);
  const until = to ? new Date(to.getTime() + 24 * 60 * 60_000 - 1) : undefined;
  const rows = await prisma.aiUsage.findMany({
    where: { createdAt: { gte: since, ...(until ? { lte: until } : {}) } },
    select: {
      userId: true,
      date: true,
      provider: true,
      model: true,
      keyIndex: true,
      count: true,
      success: true,
      latencyMs: true,
      reason: true,
    },
  });

  const providerMap = new Map<
    string,
    {
      provider: string;
      model: string;
      keyIndex: number;
      requests: number;
      successes: number;
      latencySum: number;
      latencyCount: number;
      reasons: Map<string, number>;
    }
  >();
  let onDeviceTotal = 0;
  let onDeviceOk = 0;
  const openCodeDaily = new Map<string, number>();
  const openCodePerUserDay = new Map<string, number>();

  for (const row of rows) {
    if (row.provider === "on-device") {
      onDeviceTotal += row.count;
      onDeviceOk += row.success;
      continue;
    }
    const key = `${row.provider}\u0000${row.model}\u0000${row.keyIndex}`;
    let entry = providerMap.get(key);
    if (!entry) {
      entry = {
        provider: row.provider,
        model: row.model,
        keyIndex: row.keyIndex,
        requests: 0,
        successes: 0,
        latencySum: 0,
        latencyCount: 0,
        reasons: new Map(),
      };
      providerMap.set(key, entry);
    }
    entry.requests += row.count;
    entry.successes += row.success;
    entry.latencySum += row.latencyMs;
    entry.latencyCount += 1;
    if (!row.success && row.reason) {
      entry.reasons.set(row.reason, (entry.reasons.get(row.reason) ?? 0) + row.count);
    }
    if (row.provider === "opencode") {
      openCodeDaily.set(row.date, (openCodeDaily.get(row.date) ?? 0) + row.count);
      const userDay = `${row.userId}\u0000${row.date}`;
      openCodePerUserDay.set(userDay, (openCodePerUserDay.get(userDay) ?? 0) + row.count);
    }
  }

  const providers = [...providerMap.values()]
    .map((entry) => ({
      provider: entry.provider,
      model: entry.model,
      keyIndex: entry.keyIndex,
      requests: entry.requests,
      successes: entry.successes,
      averageLatencyMs:
        entry.latencyCount > 0 ? Math.round(entry.latencySum / entry.latencyCount) : 0,
      reasons: [...entry.reasons.entries()]
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 4),
    }))
    .sort((a, b) => b.requests - a.requests);

  const keyStates = await getProviderKeyStates();

  return {
    windowDays: days,
    onDevice: { total: onDeviceTotal, ok: onDeviceOk },
    providers,
    keyStates,
    openCodeDaily: [...openCodeDaily.entries()]
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 14),
    openCodeLimit: openCodeDailyLimit,
    usersAtOpenCodeLimit: [...openCodePerUserDay.values()].filter(
      (count) => count >= openCodeDailyLimit,
    ).length,
  };
}
