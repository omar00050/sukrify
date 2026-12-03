import { buildOcrPrompt } from "@/lib/ocr/ai/prompt";
import { validateAiAnswer } from "@/lib/ocr/ai/validate";
import type { AiAttempt, AiFailureReason, AiProviderResult } from "@/lib/ocr/ai/types";

export const GEMINI_MODELS = ["gemini-3.1-flash-lite"];
const MODELS = GEMINI_MODELS;
const TIMEOUT_MS = 15_000;
const FAILURE_COOLDOWN_MS = 10 * 60_000;
const RATE_LIMIT_COOLDOWN_MS = 30 * 60_000;

const cooldowns = new Map<string, number>();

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

export function resetGeminiCooldowns() {
  cooldowns.clear();
}

export async function tryGemini({
  apiKey,
  imageDataUrl,
  dateFormat = "MD",
  timeoutMs = TIMEOUT_MS,
  onlyModels,
  onAttempt,
}: {
  apiKey: string;
  imageDataUrl: string;
  dateFormat?: "MD" | "DM";
  timeoutMs?: number;
  onlyModels?: string[];
  onAttempt?: (attempt: AiAttempt) => void | Promise<void>;
}): Promise<AiProviderResult> {
  const attempts: AiAttempt[] = [];
  const image = base64FromDataUrl(imageDataUrl);
  if (!image) {
    return { reading: null, error: "invalid_answer", attempts };
  }
  const now = Date.now();
  let lastError: AiFailureReason = "unavailable";
  const models = onlyModels?.length ? MODELS.filter((model) => onlyModels.includes(model)) : MODELS;
  if (models.length === 0) return { reading: null, error: "no_models", attempts };
  for (const model of models) {
    if ((cooldowns.get(model) ?? 0) > now) continue;
    const started = Date.now();
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "sokra-ocr/1.0",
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
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
      const latencyMs = Date.now() - started;
      if (!response.ok) {
        const body = await response.text().catch(() => "");
        const reason: AiFailureReason =
          response.status === 429 ? "rate_limited" : response.status === 401 || response.status === 403 ? "auth" : "http_error";
        const daily = /quota|per.?day|daily/i.test(body) && response.status === 429;
        lastError = daily ? "daily_limit" : reason;
        cooldowns.set(
          model,
          Date.now() + (response.status === 429 ? RATE_LIMIT_COOLDOWN_MS : FAILURE_COOLDOWN_MS),
        );
        await onAttempt?.({
          provider: "gemini",
          model,
          latencyMs,
          success: false,
          reason: lastError,
          status: response.status,
        });
        attempts.push({
          provider: "gemini",
          model,
          latencyMs,
          success: false,
          reason: lastError,
          status: response.status,
        });
        continue;
      }
      const payload = await response.json();
      const text = extractText(payload);
      const validation = text ? validateAiAnswer(text) : { reason: "invalid_json" as const };
      if (!validation.reading) {
        lastError = validation.reason ?? "invalid_answer";
        cooldowns.set(model, Date.now() + FAILURE_COOLDOWN_MS);
        const attempt: AiAttempt = {
          provider: "gemini",
          model,
          latencyMs,
          success: false,
          reason: lastError,
        };
        attempts.push(attempt);
        await onAttempt?.(attempt);
        continue;
      }
      const attempt: AiAttempt = { provider: "gemini", model, latencyMs, success: true };
      attempts.push(attempt);
      await onAttempt?.(attempt);
      return { reading: validation.reading, error: null, attempts };
    } catch (error) {
      const latencyMs = Date.now() - started;
      const reason: AiFailureReason =
        error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network";
      lastError = reason;
      cooldowns.set(model, Date.now() + FAILURE_COOLDOWN_MS);
      const attempt: AiAttempt = { provider: "gemini", model, latencyMs, success: false, reason };
      attempts.push(attempt);
      await onAttempt?.(attempt);
    }
  }
  return { reading: null, error: lastError, attempts };
}
