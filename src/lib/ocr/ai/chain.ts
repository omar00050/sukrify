import { tryOpenCode } from "@/lib/ocr/ai/opencode";
import { collectFreeReading, type FreeDeviceHint } from "@/lib/ocr/ai/free";
import {
  completeOpenCodeAttempt,
  getOpenCodeUsage,
  recordAiAttempt,
  reserveOpenCodeAttempt,
} from "@/lib/ocr/ai/usage";
import type { AiAttempt, AiChainResult, AiReading, AiTraceEntry } from "@/lib/ocr/ai/types";

export type PaidStatus = "available" | "disabled" | "limit";

export async function getPaidStatus({
  userId,
  date,
  imageHash,
  openCodeKey,
  dailyLimit,
  imageLimit,
}: {
  userId: string;
  date: string;
  imageHash: string;
  openCodeKey: string;
  dailyLimit: number;
  imageLimit: number;
}): Promise<PaidStatus> {
  if (!openCodeKey) return "disabled";
  const usage = await getOpenCodeUsage(userId, date, imageHash);
  return usage.daily >= dailyLimit || usage.image >= imageLimit ? "limit" : "available";
}

export interface FreeChainOptions {
  userId: string;
  date: string;
  imageHash: string;
  imageDataUrl: string;
  dateFormat: "MD" | "DM";
  appUrl?: string;
  openRouterKey: string;
  geminiKeys: string[];
  device?: FreeDeviceHint;
}

export async function runFreeChain({
  userId,
  date,
  imageHash,
  imageDataUrl,
  dateFormat,
  appUrl,
  openRouterKey,
  geminiKeys,
  device,
}: FreeChainOptions): Promise<{
  reading: AiReading | null;
  attempts: AiAttempt[];
  trace: AiTraceEntry[];
  notice?: string;
  agreement: AiChainResult["agreement"];
}> {
  const attempts: AiAttempt[] = [];
  const log = async (attempt: AiAttempt) => {
    attempts.push(attempt);
    try {
      await recordAiAttempt({ userId, date, imageHash, attempt });
    } catch (error) {
      console.warn("[ocr-ai] usage log failed", error instanceof Error ? error.message : error);
    }
  };

  const result = await collectFreeReading({
    openRouterKey,
    geminiKeys,
    imageDataUrl,
    dateFormat,
    appUrl,
    device,
    onAttempt: log,
  });
  return {
    reading: result.reading,
    attempts,
    trace: result.trace,
    notice: result.notice,
    agreement: result.agreement,
  };
}

export async function runPaidChain({
  userId,
  date,
  imageHash,
  imageDataUrl,
  dateFormat,
  openCodeKey,
  dailyLimit,
  imageLimit,
}: {
  userId: string;
  date: string;
  imageHash: string;
  imageDataUrl: string;
  dateFormat: "MD" | "DM";
  openCodeKey: string;
  dailyLimit: number;
  imageLimit: number;
}): Promise<AiChainResult> {
  if (!openCodeKey) {
    return {
      reading: null,
      attempts: [],
      paidAvailable: false,
      paidStatus: "disabled",
    };
  }
  const status = await getPaidStatus({
    userId,
    date,
    imageHash,
    openCodeKey,
    dailyLimit,
    imageLimit,
  });
  if (status !== "available") {
    return { reading: null, attempts: [], paidAvailable: false, paidStatus: status };
  }

  const result = await tryOpenCode({
    apiKey: openCodeKey,
    imageDataUrl,
    dateFormat,
    reserveAttempt: async (model) =>
      reserveOpenCodeAttempt({
        userId,
        date,
        imageHash,
        model,
        dailyLimit,
        imageLimit,
      }),
    completeAttempt: async (reservation, success, latencyMs, reason) =>
      completeOpenCodeAttempt(reservation.id, success, latencyMs, reason),
  });

  if (result.limitReached) {
    return {
      reading: null,
      attempts: result.attempts,
      paidAvailable: false,
      paidStatus: "limit",
    };
  }
  return {
    reading: result.reading,
    attempts: result.attempts,
    paidAvailable: true,
    paidStatus: "available",
  };
}
