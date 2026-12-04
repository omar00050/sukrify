import { buildOcrPrompt } from "@/lib/ocr/ai/prompt";
import { validateAiAnswer } from "@/lib/ocr/ai/validate";
import { geminiFetch } from "@/lib/ocr/ai/gemini-transport";
import {
  clearGeminiRegionBlock,
  geminiRegionNotice,
  isGeminiRegionBlocked,
  isGeminiRegionError,
  markGeminiRegionBlocked,
} from "@/lib/ocr/ai/gemini-region";
import {
  clearProviderCooldowns,
  isKeyAuthInvalid,
  isKeyCooling,
  markKeyAuthInvalid,
  markKeyFailure,
  markKeyLimited,
  markKeySuccess,
  resetProviderKeyStateMemory,
  resetAtFromResponse,
} from "@/lib/ocr/ai/provider-key-state";
import type { AiAttempt, AiFailureReason, AiProviderResult } from "@/lib/ocr/ai/types";

export const GEMINI_MODELS = ["gemini-3.1-flash-lite"];
const MODELS = GEMINI_MODELS;
const TIMEOUT_MS = 15_000;
const FAILURE_COOLDOWN_MS = 10 * 60_000;

export function providerErrorMessage(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: { message?: unknown } };
    if (typeof parsed?.error?.message === "string" && parsed.error.message.trim()) {
      return parsed.error.message.trim();
    }
  } catch {
    // Fall through to the raw body.
  }
  return body.trim();
}

function base64FromDataUrl(dataUrl: string): { mime: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-z+]+);base64,(.+)$/i);
  if (!match) return null;
  return { mime: match[1]!.toLowerCase(), data: match[2]! };
}

function extractText(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const candidates = (payload as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates)) return null;
  const parts = (candidates[0] as { content?: { parts?: unknown } })?.content?.parts;
  if (!Array.isArray(parts)) return null;
  const texts = parts
    .map((part) =>
      part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string"
        ? (part as { text: string }).text
        : null,
    )
    .filter((part): part is string => Boolean(part));
  return texts.length > 0 ? texts.join("\n") : null;
}

function isDailyLimitBody(body: string): boolean {
  return /quota|per.?day|daily|free.?tier/i.test(body);
}

function authNotice(): string {
  return "Gemini rejected the configured API key (auth error). Add a valid key in GEMINI_API_KEY, GEMINI_API_KEY_1, or GEMINI_API_KEY_2. The key is not retried until the app restarts with a new value.";
}

function dailyNotice(): string {
  return "Gemini's free-tier limit was reached on all configured keys. The step will resume automatically after the quota resets.";
}

export function resetGeminiCooldowns() {
  resetProviderKeyStateMemory();
}

export async function tryGemini({
  apiKeys,
  imageDataUrl,
  dateFormat = "MD",
  timeoutMs = TIMEOUT_MS,
  onlyModels,
  onAttempt,
  signal,
}: {
  apiKeys: string[];
  imageDataUrl: string;
  dateFormat?: "MD" | "DM";
  timeoutMs?: number;
  onlyModels?: string[];
  onAttempt?: (attempt: AiAttempt) => void | Promise<void>;
  signal?: AbortSignal;
}): Promise<AiProviderResult> {
  const keys = apiKeys.map((key) => key.trim()).filter(Boolean);
  const attempts: AiAttempt[] = [];
  if (keys.length === 0) {
    return { reading: null, error: "unavailable", attempts };
  }
  const image = base64FromDataUrl(imageDataUrl);
  if (!image) {
    return { reading: null, error: "invalid_answer", attempts };
  }
  const models = onlyModels?.length ? MODELS.filter((model) => onlyModels.includes(model)) : MODELS;
  if (models.length === 0) return { reading: null, error: "no_models", attempts };

  // The whole server network (IPv6 egress) is rejected for this key's region:
  // skip with zero requests and re-check at most once an hour.
  if (isGeminiRegionBlocked()) {
    return {
      reading: null,
      error: "region_unavailable",
      attempts,
      notice: geminiRegionNotice(),
    };
  }

  let lastError: AiFailureReason = "unavailable";
  let sawAuth = false;
  let sawDaily = false;

  for (const model of models) {
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const apiKey = keys[keyIndex]!;
      if (signal?.aborted) {
        return { reading: null, error: "cancelled", attempts, notice: undefined };
      }
      if (isKeyAuthInvalid("gemini", keyIndex, apiKey)) {
        sawAuth = true;
        lastError = "auth";
        continue;
      }
      if (await isKeyCooling("gemini", model, keyIndex)) {
        lastError = sawDaily ? "daily_limit" : "rate_limited";
        continue;
      }
      const started = Date.now();
      try {
        const response = await geminiFetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "User-Agent": "sukrify-ocr/1.0",
            },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: buildOcrPrompt(dateFormat) },
                    { inline_data: { mime_type: image.mime, data: image.data } },
                  ],
                },
              ],
              generationConfig: {
                temperature: 0,
                maxOutputTokens: 400,
                responseMimeType: "application/json",
              },
            }),
            signal: signal
              ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
              : AbortSignal.timeout(timeoutMs),
          },
        );
        const latencyMs = Date.now() - started;
        if (!response.ok) {
          const body = await response.text().catch(() => "");
          if (isGeminiRegionError(response.status, body)) {
            // Per-server-network reject, not a key problem: remember it, drop
            // the 400-driven key cooldowns and stop issuing requests.
            markGeminiRegionBlocked(providerErrorMessage(body));
            await clearProviderCooldowns("gemini", "http_error");
            const attempt: AiAttempt = {
              provider: "gemini",
              model,
              keyIndex,
              latencyMs,
              success: false,
              reason: "region_unavailable",
              status: response.status,
            };
            attempts.push(attempt);
            await onAttempt?.(attempt);
            return {
              reading: null,
              error: "region_unavailable",
              attempts,
              notice: geminiRegionNotice(),
            };
          }
          const authLike =
            response.status === 401 ||
            response.status === 403 ||
            (response.status === 400 && /api.?key|credential|invalid.*key|key.*invalid/i.test(body));
          const reason: AiFailureReason =
            response.status === 429 ? "rate_limited" : authLike ? "auth" : "http_error";
          const daily = response.status === 429 && isDailyLimitBody(body);
          lastError = daily ? "daily_limit" : reason;
          if (reason === "auth") {
            markKeyAuthInvalid("gemini", keyIndex, apiKey);
            await markKeyFailure({ provider: "gemini", model, keyIndex, reason });
            sawAuth = true;
          } else {
            await markKeyLimited({
              provider: "gemini",
              model,
              keyIndex,
              reason: lastError,
              resetAt:
                response.status === 429
                  ? resetAtFromResponse({
                      provider: "gemini",
                      headers: response.headers,
                      body,
                      dailyLimit: daily,
                    })
                  : new Date(Date.now() + FAILURE_COOLDOWN_MS),
            });
          }
          if (daily) sawDaily = true;
          const attempt: AiAttempt = {
            provider: "gemini",
            model,
            keyIndex,
            latencyMs,
            success: false,
            reason: lastError,
            status: response.status,
          };
          attempts.push(attempt);
          await onAttempt?.(attempt);
          continue;
        }
        const payload = await response.json();
        const text = extractText(payload);
        const validation = text ? validateAiAnswer(text) : { reason: "invalid_json" as const };
        if (!validation.reading) {
          lastError = validation.reason ?? "invalid_answer";
          await markKeyLimited({
            provider: "gemini",
            model,
            keyIndex,
            reason: lastError,
            resetAt: new Date(Date.now() + FAILURE_COOLDOWN_MS),
          });
          const attempt: AiAttempt = {
            provider: "gemini",
            model,
            keyIndex,
            latencyMs,
            success: false,
            reason: lastError,
          };
          attempts.push(attempt);
          await onAttempt?.(attempt);
          continue;
        }
        await markKeySuccess({ provider: "gemini", model, keyIndex });
        clearGeminiRegionBlock();
        const attempt: AiAttempt = { provider: "gemini", model, keyIndex, latencyMs, success: true };
        attempts.push(attempt);
        await onAttempt?.(attempt);
        return { reading: validation.reading, error: null, attempts };
      } catch (error) {
        const latencyMs = Date.now() - started;
        const reason: AiFailureReason =
          error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network";
        lastError = reason;
        await markKeyLimited({
          provider: "gemini",
          model,
          keyIndex,
          reason,
          resetAt: new Date(Date.now() + FAILURE_COOLDOWN_MS),
        });
        const attempt: AiAttempt = {
          provider: "gemini",
          model,
          keyIndex,
          latencyMs,
          success: false,
          reason,
        };
        attempts.push(attempt);
        await onAttempt?.(attempt);
      }
    }
  }

  const notice = sawDaily ? dailyNotice() : sawAuth ? authNotice() : undefined;
  return { reading: null, error: lastError, attempts, notice };
}
