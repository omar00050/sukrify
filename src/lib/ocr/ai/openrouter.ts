import ranking from "@/lib/ocr/ai/model-ranking.json";
import { buildOcrPrompt } from "@/lib/ocr/ai/prompt";
import { validateAiAnswer } from "@/lib/ocr/ai/validate";
import type { AiAttempt, AiFailureReason, AiProviderResult } from "@/lib/ocr/ai/types";
import {
  isKeyCooling,
  markKeyLimited,
  resetAtFromResponse,
} from "@/lib/ocr/ai/provider-key-state";

const MODELS_URL = "https://openrouter.ai/api/v1/models";
const CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const MODELS_TTL_MS = 3 * 60 * 60_000;
const MAX_MODELS = 8;
const TIMEOUT_MS = 15_000;
const COOLDOWN_RATE_LIMIT_MS = 30 * 60_000;
const COOLDOWN_FAILURE_MS = 10 * 60_000;
const COOLDOWN_AUTH_MS = 60 * 60_000;
const COOLDOWN_BLOCK_MS = 60 * 60_000;

interface OpenRouterModel {
  id: string;
  name?: string;
  architecture?: { input_modalities?: string[]; output_modalities?: string[] };
  pricing?: { prompt?: string | number; completion?: string | number };
}

interface ModelCache {
  fetchedAt: number;
  models: OpenRouterModel[];
}

let cache: ModelCache | null = null;
const cooldowns = new Map<string, number>();
let blockedUntil = 0;
let blockedNotice = "";

// Persistent daily-limit check: module memory resets on every restart/HMR re-evaluation,
// so the DB-backed ProviderKeyState is consulted before any network request.
export async function isOpenRouterDailyBlocked(now = Date.now()): Promise<boolean> {
  if (blockedUntil > now) return true;
  const cooling = await isKeyCooling("openrouter", "", 0, now);
  if (cooling) blockedUntil = Math.max(blockedUntil, now + 30_000);
  return cooling;
}

function isZeroPrice(value: string | number | undefined): boolean {
  if (value == null) return false;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed === 0;
}

export function isFreeVisionModel(model: OpenRouterModel): boolean {
  const input = model.architecture?.input_modalities ?? [];
  const output = model.architecture?.output_modalities ?? ["text"];
  if (!input.includes("image")) return false;
  if (!output.includes("text") || output.includes("audio") || output.includes("image")) return false;
  return model.id.endsWith(":free") || (isZeroPrice(model.pricing?.prompt) && isZeroPrice(model.pricing?.completion));
}

function rankedModels(models: OpenRouterModel[]): OpenRouterModel[] {
  const order = new Map<string, number>();
  (ranking.models ?? []).forEach((id, index) => order.set(id, index));
  return [...models].sort((a, b) => {
    const aRank = order.get(a.id);
    const bRank = order.get(b.id);
    if (aRank != null && bRank != null) return aRank - bRank;
    if (aRank != null) return -1;
    if (bRank != null) return 1;
    return 0;
  });
}

export async function getFreeVisionModels(apiKey: string, signal?: AbortSignal): Promise<OpenRouterModel[]> {
  const now = Date.now();
  if (cache && now - cache.fetchedAt < MODELS_TTL_MS) {
    return rankedModels(cache.models);
  }
  const response = await fetch(MODELS_URL, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "User-Agent": "sukrify-ocr/1.0",
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`OpenRouter models HTTP ${response.status}`);
  const data = (await response.json()) as { data?: OpenRouterModel[] };
  const models = (data.data ?? []).filter(isFreeVisionModel);
  cache = { fetchedAt: now, models };
  return rankedModels(models);
}

function classifyProviderError(status: number, message: string): {
  reason: AiFailureReason;
  notice?: string;
  blocked?: boolean;
  daily?: boolean;
  cooldownMs?: number;
} {
  const text = message.toLowerCase();
  if (/data policy|privacy|no endpoints? found|provider terms|guardrail/.test(text)) {
    return {
      reason: "policy",
      blocked: true,
      cooldownMs: COOLDOWN_BLOCK_MS,
      notice:
        "OpenRouter blocked the request because of your account's data/privacy settings (no allowed endpoint). Adjust the privacy/data settings in the OpenRouter dashboard to allow free endpoints.",
    };
  }
  if (/free-models-per-day|free model daily|daily.*(free|limit)|per-day.*free|quota.*free/.test(text)) {
    return {
      reason: "daily_limit",
      blocked: true,
      daily: true,
      cooldownMs: COOLDOWN_BLOCK_MS,
      notice:
        "OpenRouter daily limit reached. The free OpenRouter step will be skipped until the limit resets.",
    };
  }
  if (status === 429) return { reason: "rate_limited", cooldownMs: COOLDOWN_RATE_LIMIT_MS };
  if (status === 401 || status === 403) return { reason: "auth", cooldownMs: COOLDOWN_AUTH_MS };
  return { reason: "http_error", cooldownMs: COOLDOWN_FAILURE_MS };
}

function extractContent(message: unknown): string | null {
  if (!message || typeof message !== "object") return null;
  const content = (message as { content?: unknown }).content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const parts = content
      .map((part) =>
        part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string"
          ? (part as { text: string }).text
          : null,
      )
      .filter((part): part is string => Boolean(part));
    return parts.length > 0 ? parts.join("\n") : null;
  }
  return null;
}

export async function tryOpenRouter({
  apiKey,
  imageDataUrl,
  dateFormat = "MD",
  appUrl,
  timeoutMs = TIMEOUT_MS,
  maxModels = MAX_MODELS,
  onlyModels,
  onAttempt,
  signal,
}: {
  apiKey: string;
  imageDataUrl: string;
  dateFormat?: "MD" | "DM";
  appUrl?: string;
  timeoutMs?: number;
  maxModels?: number;
  onlyModels?: string[];
  onAttempt?: (attempt: AiAttempt) => void | Promise<void>;
  signal?: AbortSignal;
}): Promise<AiProviderResult> {
  const attempts: AiAttempt[] = [];
  const now = Date.now();
  if (await isOpenRouterDailyBlocked(now)) {
    return { reading: null, error: "unavailable", attempts };
  }
  const report = async (attempt: AiAttempt) => {
    attempts.push(attempt);
    await onAttempt?.(attempt);
  };

  let models: OpenRouterModel[];
  try {
    models = await getFreeVisionModels(apiKey);
  } catch {
    await report({
      provider: "openrouter",
      model: "__models__",
      latencyMs: 0,
      success: false,
      reason: "network",
    });
    return { reading: null, error: "network", attempts };
  }
  if (onlyModels && onlyModels.length > 0) {
    models = models.filter((model) => onlyModels.includes(model.id));
  }
  if (models.length === 0) {
    return { reading: null, error: "no_models", attempts };
  }

  let lastError: AiFailureReason = "unavailable";
  let notice: string | undefined;
  const prompt = buildOcrPrompt(dateFormat);
  let tried = 0;
  for (const model of models) {
    if (tried >= maxModels) break;
    if ((cooldowns.get(model.id) ?? 0) > now) continue;
    tried += 1;
    const started = Date.now();
    try {
      const response = await fetch(CHAT_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "User-Agent": "sukrify-ocr/1.0",
          "HTTP-Referer": appUrl ?? "http://localhost:3000",
          "X-Title": "Sukrify OCR",
        },
        body: JSON.stringify({
          model: model.id,
          temperature: 0,
          max_tokens: 1600,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: prompt },
                { type: "image_url", image_url: { url: imageDataUrl } },
              ],
            },
          ],
        }),
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
          : AbortSignal.timeout(timeoutMs),
      });
      const latencyMs = Date.now() - started;
      if (!response.ok) {
        const body = await response.text().catch(() => "");
        const classified = classifyProviderError(response.status, body);
        lastError = classified.reason;
        cooldowns.set(model.id, Date.now() + (classified.cooldownMs ?? COOLDOWN_FAILURE_MS));
        if (classified.blocked) {
          if (classified.daily) {
            const resetAt = resetAtFromResponse({
              provider: "openrouter",
              headers: response.headers,
              body,
              dailyLimit: true,
            });
            blockedUntil = resetAt.getTime();
            blockedNotice = "";
            // The notice is never surfaced to users; it lives in the admin trace/health only.
            await markKeyLimited({
              provider: "openrouter",
              model: "",
              keyIndex: 0,
              reason: "daily_limit",
              resetAt,
            });
          } else {
            blockedUntil = Date.now() + (classified.cooldownMs ?? COOLDOWN_BLOCK_MS);
            blockedNotice = classified.notice ?? "";
            notice = classified.notice;
          }
        }
        await report({
          provider: "openrouter",
          model: model.id,
          latencyMs,
          success: false,
          reason: classified.reason,
          status: response.status,
        });
        if (classified.blocked) break;
        continue;
      }
      const data = (await response.json()) as {
        choices?: Array<{ message?: unknown }>;
      };
      const content = extractContent(data.choices?.[0]?.message);
      const validation = content ? validateAiAnswer(content) : { reason: "invalid_json" as const };
      if (!validation.reading) {
        lastError = validation.reason ?? "invalid_answer";
        cooldowns.set(model.id, Date.now() + COOLDOWN_FAILURE_MS);
        await report({
          provider: "openrouter",
          model: model.id,
          latencyMs,
          success: false,
          reason: lastError,
        });
        continue;
      }
      await report({
        provider: "openrouter",
        model: model.id,
        latencyMs,
        success: true,
      });
      return { reading: validation.reading, error: null, attempts, notice };
    } catch (error) {
      const latencyMs = Date.now() - started;
      const reason: AiFailureReason =
        error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network";
      lastError = reason;
      cooldowns.set(model.id, Date.now() + COOLDOWN_FAILURE_MS);
      await report({
        provider: "openrouter",
        model: model.id,
        latencyMs,
        success: false,
        reason,
      });
    }
  }
  return { reading: null, error: lastError, attempts, notice };
}

export function getRankingSourceOrder(): string[] {
  const order = (ranking as { sourceOrder?: unknown }).sourceOrder;
  return Array.isArray(order) ? order.filter((entry): entry is string => typeof entry === "string") : [];
}

export function resetOpenRouterState() {
  cache = null;
  cooldowns.clear();
  blockedUntil = 0;
  blockedNotice = "";
}

export function resetOpenRouterCooldowns() {
  cooldowns.clear();
  blockedUntil = 0;
  blockedNotice = "";
}
