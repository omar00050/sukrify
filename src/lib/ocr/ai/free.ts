import { getFreeVisionModels, getRankingSourceOrder, tryOpenRouter } from "@/lib/ocr/ai/openrouter";
import { GEMINI_MODELS, tryGemini } from "@/lib/ocr/ai/gemini";
import type { AiAgreement, AiAttempt, AiReading } from "@/lib/ocr/ai/types";

export interface FreeDeviceHint {
  value: number | null;
  special: "HI" | "LO" | null;
  confidence?: number | null;
}


export interface FreeReadingResult {
  reading: AiReading | null;
  agreement: AiAgreement | null;
  attempts: AiAttempt[];
  notice?: string;
}

interface Candidate {
  reading: AiReading;
  model: string;
}

const MAX_CANDIDATES = 3;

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
  return (
    reading.confidence +
    (reading.date ? 0.03 : 0) +
    (reading.time ? 0.03 : 0)
  );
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

export async function collectFreeReading({
  openRouterKey,
  geminiKeys,
  imageDataUrl,
  dateFormat = "MD",
  appUrl,
  device,
  onAttempt,
  maxCandidates = MAX_CANDIDATES,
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
  const candidateKeys = geminiKeys.map((key) => key.trim()).filter(Boolean);
  const candidates: Candidate[] = [];
  const attempts: AiAttempt[] = [];
  let notice: string | undefined;
  const log = async (attempt: AiAttempt) => {
    attempts.push(attempt);
    await onAttempt?.(attempt);
  };
  const settled = () => {
    const agreement = agreementState(device, candidates);
    return agreement === "high" || candidates.length >= maxCandidates;
  };

  let models: Awaited<ReturnType<typeof getFreeVisionModels>> = [];
  if (openRouterKey) {
    try {
      models = await getFreeVisionModels(openRouterKey);
    } catch {
      await log({
        provider: "openrouter",
        model: "__models__",
        latencyMs: 0,
        success: false,
        reason: "network",
      });
    }
  }
  const geminiIds = new Set(candidateKeys.length ? GEMINI_MODELS : []);
  const sources: Array<{ provider: "openrouter" | "gemini"; id: string }> = [];
  const seen = new Set<string>();
  for (const entry of getRankingSourceOrder()) {
    const separator = entry.indexOf(":");
    if (separator < 0) continue;
    const provider = entry.slice(0, separator);
    const id = entry.slice(separator + 1);
    const key = `${provider}:${id}`;
    if (seen.has(key)) continue;
    if (provider === "openrouter" && openRouterKey) {
      sources.push({ provider, id });
      seen.add(key);
    } else if (provider === "gemini" && geminiIds.has(id)) {
      sources.push({ provider, id });
      seen.add(key);
    }
  }
  for (const model of models) {
    const key = `openrouter:${model.id}`;
    if (!seen.has(key)) {
      sources.push({ provider: "openrouter", id: model.id });
      seen.add(key);
    }
  }
  for (const model of candidateKeys.length ? GEMINI_MODELS : []) {
    const key = `gemini:${model}`;
    if (!seen.has(key)) {
      sources.push({ provider: "gemini", id: model });
      seen.add(key);
    }
  }

  let openRouterBlocked = false;
  for (const source of sources) {
    if (settled()) break;
    if (source.provider === "openrouter") {
      if (openRouterBlocked || !openRouterKey) continue;
      if (attempts.some((attempt) => attempt.model === source.id && attempt.success)) continue;
      const result = await tryOpenRouter({
        apiKey: openRouterKey,
        imageDataUrl,
        dateFormat,
        appUrl,
        onlyModels: [source.id],
        maxModels: 1,
        onAttempt: log,
      });
      if (result.notice) {
        notice = result.notice;
        openRouterBlocked = true;
        continue;
      }
      if (result.reading) {
        candidates.push({ reading: result.reading, model: source.id });
      }
      continue;
    }
    const result = await tryGemini({
      apiKeys: candidateKeys,
      imageDataUrl,
      dateFormat,
      onlyModels: [source.id],
      onAttempt: log,
    });
    if (result.notice && !notice) notice = result.notice;
    if (result.reading) {
      candidates.push({ reading: result.reading, model: source.id });
    }
  }

  const final = finalizeFreeReading(device, candidates);
  return { ...final, attempts, notice };
}
