import {
  getFreeVisionModels,
  getRankingSourceOrder,
  isOpenRouterDailyBlocked,
  tryOpenRouter,
} from "@/lib/ocr/ai/openrouter";
import { GEMINI_MODELS, tryGemini } from "@/lib/ocr/ai/gemini";
import type {
  AiAgreement,
  AiAttempt,
  AiFailureReason,
  AiReading,
  AiTraceEntry,
} from "@/lib/ocr/ai/types";

export interface FreeDeviceHint {
  value: number | null;
  special: "HI" | "LO" | null;
  confidence?: number | null;
}

export interface FreeReadingResult {
  reading: AiReading | null;
  agreement: AiAgreement | null;
  attempts: AiAttempt[];
  trace: AiTraceEntry[];
  notice?: string;
}

interface Candidate {
  reading: AiReading;
  model: string;
}

const MAX_CANDIDATES = 3;
const FREE_TIMEOUT_MS = 15_000;
// A congested free model must not eat the whole chain budget; leave room for
// the next source. Accuracy per model is unchanged (same request/parser).
const SOURCE_TIMEOUT_MS = 10_000;
const HEDGE_DELAY_MS = 3_500;
const TOTAL_BUDGET_MS = 15_000;

type FreeProvider = "openrouter" | "gemini";

interface GroupOutcome {
  provider: FreeProvider;
  reading: AiReading | null;
  error: AiFailureReason;
  notice?: string;
  skipped?: string;
}

export function readingKey(reading: { value: number | null; special: string | null }): string | null {
  if (reading.special) return reading.special;
  if (reading.value != null) return String(reading.value);
  return null;
}

export function deviceKey(device: FreeDeviceHint | undefined): string | null {
  if (!device) return null;
  if (device.special) return device.special;
  if (device.value != null) return String(device.value);
  return null;
}

export function agreementState(
  device: FreeDeviceHint | undefined,
  candidates: Candidate[],
): AiAgreement | null {
  const keys = [
    ...(deviceKey(device) ? [deviceKey(device)!] : []),
    ...candidates
      .map((candidate) => readingKey(candidate.reading))
      .filter((key): key is string => Boolean(key)),
  ];
  if (keys.length === 0) return null;
  const counts = new Map<string, number>();
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  if ([...counts.values()].some((count) => count >= 2)) return "high";
  if (keys.length >= 2) return "check";
  return "single";
}

function completeness(reading: AiReading): number {
  return reading.confidence + (reading.date ? 0.03 : 0) + (reading.time ? 0.03 : 0);
}

export function finalizeFreeReading(
  device: FreeDeviceHint | undefined,
  candidates: Candidate[],
): { reading: AiReading | null; agreement: AiAgreement | null } {
  if (candidates.length === 0) return { reading: null, agreement: null };
  const agreement = agreementState(device, candidates);
  const ranked = [...candidates].sort((a, b) => completeness(b.reading) - completeness(a.reading));
  const best = ranked[0]!;
  if (agreement === "high") {
    const deviceValue = deviceKey(device);
    const counts = new Map<string, number>();
    for (const candidate of candidates) {
      const key = readingKey(candidate.reading);
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    let winningKey = [...counts.entries()]
      .filter(([, count]) => count >= 2)
      .map(([key]) => key)[0];
    if (
      !winningKey &&
      deviceValue &&
      candidates.some((candidate) => readingKey(candidate.reading) === deviceValue)
    ) {
      winningKey = deviceValue;
    }
    const winner =
      (winningKey && ranked.find((candidate) => readingKey(candidate.reading) === winningKey)) ||
      best;
    const agreeingConfidences = candidates
      .filter((candidate) => readingKey(candidate.reading) === readingKey(winner.reading))
      .map((candidate) => candidate.reading.confidence);
    return {
      reading: {
        ...winner.reading,
        confidence: Math.max(0.9, winner.reading.confidence, ...agreeingConfidences),
        lowConfidence: false,
      },
      agreement,
    };
  }
  if (agreement === "check") {
    return {
      reading: {
        ...best.reading,
        confidence: Math.min(0.5, best.reading.confidence),
        lowConfidence: true,
      },
      agreement,
    };
  }
  return { reading: best.reading, agreement };
}

function providerOf(entry: string): string {
  return entry.slice(0, entry.indexOf(":"));
}

function modelOf(entry: string): string {
  const separator = entry.indexOf(":");
  return separator < 0 ? "" : entry.slice(separator + 1);
}

export async function collectFreeReading({
  openRouterKey,
  geminiKeys,
  imageDataUrl,
  dateFormat = "MD",
  appUrl,
  onAttempt,
}: {
  openRouterKey: string;
  geminiKeys: string[];
  imageDataUrl: string;
  dateFormat?: "MD" | "DM";
  appUrl?: string;
  device?: FreeDeviceHint;
  onAttempt?: (attempt: AiAttempt) => void | Promise<void>;
  maxCandidates?: number;
}): Promise<FreeReadingResult> {
  const startedAt = Date.now();
  const attempts: AiAttempt[] = [];
  const trace: AiTraceEntry[] = [];
  const candidateKeys = geminiKeys.map((key) => key.trim()).filter(Boolean);
  const available: Record<FreeProvider, boolean> = {
    openrouter: Boolean(openRouterKey),
    gemini: candidateKeys.length > 0,
  };
  let notice: string | undefined;

  const log = async (attempt: AiAttempt) => {
    attempts.push(attempt);
    trace.push({
      provider: attempt.provider,
      model: attempt.model,
      keyIndex: attempt.keyIndex,
      status: attempt.success
        ? "succeeded"
        : attempt.reason === "cancelled"
          ? "cancelled"
          : "failed",
      reason: attempt.reason,
      httpStatus: attempt.status,
      latencyMs: Math.round(attempt.latencyMs),
    });
    await onAttempt?.(attempt);
  };

  if (!available.openrouter && !available.gemini) {
    trace.push(
      { provider: "openrouter", model: "", status: "skipped", reason: "no_key" },
      { provider: "gemini", model: "", status: "skipped", reason: "no_key" },
    );
    return {
      reading: null,
      agreement: null,
      attempts,
      trace,
      notice: "No free AI provider keys are configured.",
    };
  }

  const runOpenRouter = async (signal: AbortSignal): Promise<GroupOutcome> => {
    if (!openRouterKey) {
      return { provider: "openrouter", reading: null, error: "unavailable", skipped: "no_key" };
    }
    if (await isOpenRouterDailyBlocked()) {
      return { provider: "openrouter", reading: null, error: "unavailable", skipped: "daily_limit" };
    }
    const startCount = attempts.length;
    const sources: string[] = [];
    const seen = new Set<string>();
    for (const entry of getRankingSourceOrder()) {
      const provider = providerOf(entry);
      const id = modelOf(entry);
      if (provider !== "openrouter" || !id || seen.has(id)) continue;
      sources.push(id);
      seen.add(id);
    }
    try {
      const models = await getFreeVisionModels(openRouterKey, signal);
      for (const model of models) {
        if (seen.has(model.id)) continue;
        sources.push(model.id);
        seen.add(model.id);
      }
    } catch {
      if (signal.aborted) {
        return { provider: "openrouter", reading: null, error: "cancelled" };
      }
    }
    if (sources.length === 0) {
      return { provider: "openrouter", reading: null, error: "no_models", skipped: "no_models" };
    }

    let lastError: AiFailureReason = "unavailable";
    let groupNotice: string | undefined;
    for (const id of sources) {
      if (signal.aborted) {
        return { provider: "openrouter", reading: null, error: "cancelled", notice: groupNotice };
      }
      const remaining = TOTAL_BUDGET_MS - (Date.now() - startedAt);
      if (remaining <= 500) break;
      const result = await tryOpenRouter({
        apiKey: openRouterKey,
        imageDataUrl,
        dateFormat,
        appUrl,
        onlyModels: [id],
        maxModels: 1,
        timeoutMs: Math.min(SOURCE_TIMEOUT_MS, remaining),
        onAttempt: log,
        signal,
      });
      if (result.error === "daily_limit") {
        return { provider: "openrouter", reading: null, error: "daily_limit", skipped: "daily_limit" };
      }
      if (result.notice) {
        groupNotice = result.notice;
        break;
      }
      if (result.reading) {
        return {
          provider: "openrouter",
          reading: result.reading,
          error: "unavailable",
          notice: groupNotice,
        };
      }
      lastError = result.error ?? "unavailable";
      if (lastError === "cancelled") {
        return { provider: "openrouter", reading: null, error: "cancelled", notice: groupNotice };
      }
    }
    return {
      provider: "openrouter",
      reading: null,
      error: lastError,
      notice: groupNotice,
      skipped: attempts.length === startCount ? "cooldown" : undefined,
    };
  };

  const runGemini = async (signal: AbortSignal): Promise<GroupOutcome> => {
    if (candidateKeys.length === 0) {
      return { provider: "gemini", reading: null, error: "unavailable", skipped: "no_key" };
    }
    const startCount = attempts.length;
    const remaining = Math.max(500, TOTAL_BUDGET_MS - (Date.now() - startedAt));
    const result = await tryGemini({
      apiKeys: candidateKeys,
      imageDataUrl,
      dateFormat,
      onlyModels: GEMINI_MODELS,
      timeoutMs: Math.min(FREE_TIMEOUT_MS, remaining),
      onAttempt: log,
      signal,
    });
    return {
      provider: "gemini",
      reading: result.reading,
      error: result.error ?? "unavailable",
      notice: result.notice,
      skipped:
        !result.reading && attempts.length === startCount && result.error !== "cancelled"
          ? result.error === "region_unavailable"
            ? "region_unavailable"
            : "cooldown"
          : undefined,
    };
  };

  const primary: FreeProvider = (() => {
    const ranked = getRankingSourceOrder()
      .map(providerOf)
      .find(
        (provider) =>
          (provider === "openrouter" && available.openrouter) ||
          (provider === "gemini" && available.gemini),
      );
    if (ranked === "gemini") return "gemini";
    if (ranked === "openrouter") return "openrouter";
    return available.openrouter ? "openrouter" : "gemini";
  })();
  const secondary: FreeProvider = primary === "openrouter" ? "gemini" : "openrouter";

  return await new Promise<FreeReadingResult>((resolve) => {
    const controllers: Record<FreeProvider, AbortController> = {
      openrouter: new AbortController(),
      gemini: new AbortController(),
    };
    const started = new Set<FreeProvider>();
    const recordedSkips = new Set<FreeProvider>();
    const outcomes: GroupOutcome[] = [];
    let finished = false;
    let chosen: AiReading | null = null;
    let lastError: AiFailureReason = "unavailable";
    let hedgeTimer: ReturnType<typeof setTimeout> | null = null;
    let deadlineTimer: ReturnType<typeof setTimeout> | null = null;

    const recordSkip = (provider: FreeProvider, reason: string) => {
      if (recordedSkips.has(provider)) return;
      recordedSkips.add(provider);
      trace.push({
        provider,
        model: provider === "gemini" ? (GEMINI_MODELS[0] ?? "") : "",
        status: "skipped",
        reason,
      });
    };

    const finalize = () => {
      if (finished) return;
      finished = true;
      if (hedgeTimer) clearTimeout(hedgeTimer);
      if (deadlineTimer) clearTimeout(deadlineTimer);
      controllers.openrouter.abort();
      controllers.gemini.abort();
      for (const provider of ["openrouter", "gemini"] as const) {
        if (!started.has(provider) && !recordedSkips.has(provider)) {
          recordSkip(provider, available[provider] ? "not_started" : "no_key");
        }
      }
      const finalNotice = outcomes.map((outcome) => outcome.notice).find(Boolean) ?? notice;
      resolve({
        reading: chosen,
        agreement: chosen ? "single" : null,
        attempts,
        trace,
        notice:
          finalNotice ??
          (chosen
            ? undefined
            : `Free AI could not read this image in time (${lastError}).`),
      });
    };

    const startGroup = (provider: FreeProvider) => {
      if (finished || started.has(provider)) return;
      if (!available[provider]) {
        recordSkip(provider, "no_key");
        if (started.size === 0) startGroup(secondary);
        return;
      }
      started.add(provider);
      const runner = provider === "openrouter" ? runOpenRouter : runGemini;
      void runner(controllers[provider].signal)
        .then((outcome) => {
          outcomes.push(outcome);
          if (outcome.notice) notice = outcome.notice;
          if (outcome.skipped) recordSkip(provider, outcome.skipped);
          if (outcome.reading) {
            chosen = outcome.reading;
            finalize();
            return;
          }
          lastError = outcome.error;
          const other = provider === "openrouter" ? "gemini" : "openrouter";
          if (!finished && !started.has(other)) {
            if (available[other]) startGroup(other);
            else {
              recordSkip(other, "no_key");
              finalize();
            }
          } else if (!finished && started.size > 0 && outcomes.length >= started.size) {
            finalize();
          }
        })
        .catch(() => {
          lastError = "network";
          if (!finished) finalize();
        });
    };

    hedgeTimer = setTimeout(() => {
      if (!finished && !started.has(secondary)) startGroup(secondary);
    }, HEDGE_DELAY_MS);
    deadlineTimer = setTimeout(() => {
      if (!finished && !chosen) lastError = "timeout";
      finalize();
    }, TOTAL_BUDGET_MS);

    startGroup(primary);
  });
}
