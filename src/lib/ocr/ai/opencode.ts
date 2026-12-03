import { buildOcrPrompt } from "@/lib/ocr/ai/prompt";
import { validateAiAnswer } from "@/lib/ocr/ai/validate";
import type { AiAttempt, AiFailureReason, AiProviderResult } from "@/lib/ocr/ai/types";

type GoApi = "chat-completions" | "messages" | "responses" | "generate-content";

export interface GoVisionModel {
  id: string;
  api: GoApi;
}

// Only models that passed the strict Go vision proof (3/3 synthetic images, all fields exact).
export const GO_VISION_MODELS: GoVisionModel[] = [
  { id: "glm-5.3-flash", api: "chat-completions" },
  { id: "gemini-4-argon", api: "generate-content" },
];

const BASE = "https://opencode.ai/inference/go";
const TIMEOUT_MS = 8_000;
const HEDGE_MS = 3_500;
const SESSION = `sukrify-ocr-${process.pid}`;

function headers(apiKey: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "User-Agent": "sukrify-ocr/1.0",
    "x-opencode-session": SESSION,
    ...extra,
  };
}

function extractContent(api: GoApi, body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const data = body as Record<string, unknown>;
  if (api === "chat-completions") {
    const choices = data.choices as Array<{ message?: { content?: unknown } }> | undefined;
    const content = choices?.[0]?.message?.content;
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
      return content
        .map((part) =>
          part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string"
            ? (part as { text: string }).text
            : "",
        )
        .join("");
    }
    return "";
  }
  if (api === "messages") {
    const content = data.content as Array<{ text?: unknown }> | undefined;
    return (content ?? [])
      .map((part) => (typeof part?.text === "string" ? part.text : ""))
      .join("");
  }
  if (api === "responses") {
    if (typeof data.output_text === "string") return data.output_text;
    const output = data.output as Array<{ content?: Array<{ text?: unknown }> }> | undefined;
    return (output ?? [])
      .flatMap((item) => item?.content ?? [])
      .map((part) => (typeof part?.text === "string" ? part.text : ""))
      .join("");
  }
  const candidates = data.candidates as
    | Array<{ content?: { parts?: Array<{ text?: unknown }> } }>
    | undefined;
  return (candidates?.[0]?.content?.parts ?? [])
    .map((part) => (typeof part?.text === "string" ? part.text : ""))
    .join("");
}

function buildBody(model: GoVisionModel, imageDataUrl: string, prompt: string): string {
  if (model.api === "chat-completions") {
    return JSON.stringify({
      model: model.id,
      temperature: 0,
      max_tokens: 400,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: imageDataUrl } },
          ],
        },
      ],
    });
  }
  if (model.api === "messages") {
    return JSON.stringify({
      model: model.id,
      max_tokens: 400,
      temperature: 0,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: "image/jpeg",
                data: imageDataUrl.replace(/^data:image\/\w+;base64,/, ""),
              },
            },
            { type: "text", text: prompt },
          ],
        },
      ],
    });
  }
  if (model.api === "responses") {
    return JSON.stringify({
      model: model.id,
      max_output_tokens: 400,
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: prompt },
            { type: "input_image", image_url: imageDataUrl },
          ],
        },
      ],
    });
  }
  return JSON.stringify({
    contents: [
      {
        parts: [
          { text: prompt },
          { inline_data: { mime_type: "image/jpeg", data: imageDataUrl.replace(/^data:image\/\w+;base64,/, "") } },
        ],
      },
    ],
    generationConfig: { temperature: 0, maxOutputTokens: 400 },
  });
}

function modelUrl(model: GoVisionModel): string {
  switch (model.api) {
    case "messages":
      return `${BASE}/anthropic/v1/messages`;
    case "responses":
      return `${BASE}/openai/v1/responses`;
    case "generate-content":
      return `${BASE}/google/v1beta/models/${model.id}:generateContent`;
    default:
      return `${BASE}/openai/v1/chat/completions`;
  }
}

function modelHeaders(apiKey: string, model: GoVisionModel): Record<string, string> {
  if (model.api === "messages") {
    return headers(apiKey, { "x-api-key": apiKey, "anthropic-version": "2023-06-01" });
  }
  if (model.api === "generate-content") {
    return headers(apiKey, { "x-goog-api-key": apiKey });
  }
  return headers(apiKey);
}

export interface OpenCodeReservation {
  id: string;
}

export async function tryOpenCode({
  apiKey,
  imageDataUrl,
  dateFormat = "MD",
  timeoutMs = TIMEOUT_MS,
  hedgeMs = HEDGE_MS,
  reserveAttempt,
  completeAttempt,
  onAttempt,
}: {
  apiKey: string;
  imageDataUrl: string;
  dateFormat?: "MD" | "DM";
  timeoutMs?: number;
  hedgeMs?: number;
  reserveAttempt?: (model: string) => Promise<OpenCodeReservation | null>;
  completeAttempt?: (
    reservation: OpenCodeReservation,
    success: boolean,
    latencyMs: number,
    reason?: AiAttempt["reason"],
  ) => Promise<void>;
  onAttempt?: (attempt: AiAttempt) => void | Promise<void>;
}): Promise<AiProviderResult> {
  const attempts: AiAttempt[] = [];
  const prompt = buildOcrPrompt(dateFormat);
  const controllers: AbortController[] = [];
  let lastError: AiFailureReason = "unavailable";
  let limitReached = false;
  let settled = false;
  let resolveWinner!: (result: AiProviderResult) => void;
  const winner = new Promise<AiProviderResult>((resolve) => {
    resolveWinner = resolve;
  });

  const report = async (attempt: AiAttempt) => {
    attempts.push(attempt);
    await onAttempt?.(attempt);
  };

  async function runModel(model: GoVisionModel) {
    if (settled) return;
    const reservation = reserveAttempt ? await reserveAttempt(model.id) : null;
    if (reserveAttempt && !reservation) {
      limitReached = true;
      if (!settled) {
        settled = true;
        resolveWinner({ reading: null, error: "unavailable", attempts, limitReached });
      }
      return;
    }
    if (settled) {
      if (reservation && completeAttempt) {
        await completeAttempt(reservation, false, 0, "cancelled");
      }
      return;
    }
    const controller = new AbortController();
    controllers.push(controller);
    const started = Date.now();
    const finish = async (success: boolean, reason?: AiAttempt["reason"]) => {
      const latencyMs = Date.now() - started;
      if (reservation && completeAttempt) {
        await completeAttempt(reservation, success, latencyMs, reason);
      }
      await report({ provider: "opencode", model: model.id, latencyMs, success, reason });
      return latencyMs;
    };

    try {
      const response = await fetch(modelUrl(model), {
        method: "POST",
        headers: modelHeaders(apiKey, model),
        body: buildBody(model, imageDataUrl, prompt),
        signal: controller.signal,
      });
      if (!response.ok) {
        await response.text().catch(() => "");
        const reason: AiFailureReason =
          response.status === 429
            ? "rate_limited"
            : response.status === 401 || response.status === 403
              ? "auth"
              : response.status === 503
                ? "unavailable"
                : "http_error";
        lastError = reason;
        await finish(false, reason);
        return;
      }
      const payload = (await response.json()) as unknown;
      const validation = validateAiAnswer(extractContent(model.api, payload));
      if (!validation.reading) {
        lastError = validation.reason ?? "invalid_answer";
        await finish(false, lastError);
        return;
      }
      await finish(true);
      if (settled) return;
      settled = true;
      controllers.forEach((entry) => entry.abort());
      resolveWinner({ reading: validation.reading, error: null, attempts, limitReached: false });
    } catch (error) {
      const reason: AiFailureReason =
        error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network";
      lastError = reason;
      await finish(false, reason);
    }
  }

  const [primary, secondary] = GO_VISION_MODELS;
  let hedgeStarted = false;
  const startHedge = (delay: number) => {
    if (hedgeStarted || !secondary) return;
    hedgeStarted = true;
    const timer = setTimeout(() => {
      void runModel(secondary);
    }, delay);
    timer.unref?.();
  };

  const primaryRun = runModel(primary).finally(() => startHedge(0));
  startHedge(hedgeMs);
  const all = Promise.allSettled([primaryRun]).then(() => ({
    reading: null,
    error: lastError,
    attempts,
    limitReached,
  }));
  const result = await Promise.race([winner, all]);
  controllers.forEach((entry) => entry.abort());
  if (!result.reading && !settled) return result;
  return result;
}
