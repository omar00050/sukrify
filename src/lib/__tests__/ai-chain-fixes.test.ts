import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";
import {
  buildOpenRouterRequestBody,
  getOpenRouterAuthState,
  resetOpenRouterCooldowns,
  resetOpenRouterState,
  tryOpenRouter,
} from "@/lib/ocr/ai/openrouter";
import { describeImageDataUrl } from "@/lib/ocr/ai/image-meta";
import { validateAiAnswer } from "@/lib/ocr/ai/validate";
import {
  resetProviderKeyStateMemory,
  setProviderKeyStatePersistence,
} from "@/lib/ocr/ai/provider-key-state";

const MODEL_A = "test/model-a:free";
const MODEL_B = "test/model-b:free";

function modelsPayload(ids: string[]) {
  return {
    data: ids.map((id) => ({
      id,
      architecture: { input_modalities: ["image"], output_modalities: ["text"] },
      pricing: { prompt: "0", completion: "0" },
    })),
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const ANSWER = { choices: [{ message: { content: '{"value":174,"confidence":0.9}' } }] };

describe("AI answer parsing regressions", () => {
  it("accepts values with units, commas, spaced digits and HIGH/LOW", () => {
    expect(validateAiAnswer('{"value":"174 mg/dL","confidence":0.9}').reading?.value).toBe(174);
    expect(
      validateAiAnswer('{"value":"9.6 mmol/L","confidence":0.9}').reading?.value,
    ).toBe(173);
    expect(validateAiAnswer('{"value":"9,6","unit":"mmol/L"}').reading?.value).toBe(173);
    expect(validateAiAnswer('{"value":"1 7 4"}').reading?.value).toBe(174);
    expect(validateAiAnswer('{"value":"HIGH"}').reading?.special).toBe("HI");
    expect(validateAiAnswer('{"value":"low"}').reading?.special).toBe("LO");
  });

  it("unwraps nested provider answers", () => {
    expect(validateAiAnswer('{"reading":{"value":188,"ampm":"PM"}}').reading?.value).toBe(188);
  });

  it("keeps strict range validation", () => {
    expect(validateAiAnswer('{"value":5}').reason).toBe("invalid_answer");
    expect(validateAiAnswer('{"value":"just text"}').reason).toBe("no_value");
    expect(validateAiAnswer("not json").reason).toBe("invalid_json");
  });
});

describe("OpenRouter request shape and cooldowns", () => {
  beforeEach(() => {
    setProviderKeyStatePersistence(false);
    resetProviderKeyStateMemory();
    resetOpenRouterState();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setProviderKeyStatePersistence(true);
  });

  it("builds the documented Chat Completions body with a valid JPEG", async () => {
    const fixture = fs.readFileSync("tests/fixtures/meter/518_09-29_07-46AM.jpg");
    const jpeg = await sharp(fixture)
      .resize({ width: 800, withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer();
    const dataUrl = `data:image/jpeg;base64,${jpeg.toString("base64")}`;
    const meta = describeImageDataUrl(dataUrl);
    expect(meta?.jpeg).toBe(true);
    expect(meta!.bytes).toBeGreaterThan(1_000);
    expect(meta!.width).toBeGreaterThan(0);
    expect(meta!.height).toBeGreaterThan(0);

    const body = buildOpenRouterRequestBody({ model: MODEL_A, imageDataUrl: dataUrl });
    expect(body.model).toBe(MODEL_A);
    expect(body.temperature).toBe(0);
    expect(body.max_tokens).toBe(1600);
    const messages = body.messages as Array<{
      role: string;
      content: Array<{ type: string; text?: string; image_url?: { url: string } }>;
    }>;
    expect(messages[0]!.role).toBe("user");
    expect(messages[0]!.content[0]!.type).toBe("text");
    expect(messages[0]!.content[0]!.text).toContain("JSON");
    expect(messages[0]!.content[1]!.type).toBe("image_url");
    expect(messages[0]!.content[1]!.image_url!.url).toBe(dataUrl);
  });

  it("does not cool a model down on our own 400 and keeps trying", async () => {
    const chatCalls: number[] = [];
    let firstChat = true;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/models")) return json(modelsPayload([MODEL_A, MODEL_B]));
      chatCalls.push(chatCalls.length + 1);
      if (firstChat) {
        firstChat = false;
        return json({ error: { message: "Invalid request field: messages" } }, 400);
      }
      return json(ANSWER);
    });
    const result = await tryOpenRouter({
      apiKey: "test-key",
      imageDataUrl: "data:image/jpeg;base64,AAAA",
      onlyModels: [MODEL_A, MODEL_B],
      maxModels: 2,
    });
    expect(result.reading?.value).toBe(174);
    expect(result.attempts.map((attempt) => attempt.reason)).toEqual(["http_error", undefined]);

    // No cooldown from the 400: the next call reaches the provider again.
    const before = chatCalls.length;
    await tryOpenRouter({
      apiKey: "test-key",
      imageDataUrl: "data:image/jpeg;base64,AAAA",
      onlyModels: [MODEL_A],
      maxModels: 1,
    });
    expect(chatCalls.length).toBeGreaterThan(before);
  });

  it("marks an invalid key, skips all further OpenRouter requests and keeps Gemini usable", async () => {
    let chatCalls = 0;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/models")) return json(modelsPayload([MODEL_A]));
      chatCalls += 1;
      return json({ error: { message: "Invalid API key provided" } }, 401);
    });
    const result = await tryOpenRouter({
      apiKey: "bad-key",
      imageDataUrl: "data:image/jpeg;base64,AAAA",
      onlyModels: [MODEL_A],
      maxModels: 1,
    });
    expect(result.error).toBe("auth");
    expect(getOpenRouterAuthState().invalid).toBe(true);

    const skipped = await tryOpenRouter({
      apiKey: "bad-key",
      imageDataUrl: "data:image/jpeg;base64,AAAA",
      onlyModels: [MODEL_A],
      maxModels: 1,
    });
    expect(skipped.error).toBe("auth");
    expect(skipped.attempts).toHaveLength(0);
    expect(chatCalls).toBe(1);
  });

  it("still cools models down on rate limits", async () => {
    let chatCalls = 0;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/models")) return json(modelsPayload([MODEL_A]));
      chatCalls += 1;
      return json({ error: { message: "Rate limit exceeded" } }, 429);
    });
    const first = await tryOpenRouter({
      apiKey: "test-key",
      imageDataUrl: "data:image/jpeg;base64,AAAA",
      onlyModels: [MODEL_A],
      maxModels: 1,
    });
    expect(first.error).toBe("rate_limited");
    expect(chatCalls).toBe(1);

    await tryOpenRouter({
      apiKey: "test-key",
      imageDataUrl: "data:image/jpeg;base64,AAAA",
      onlyModels: [MODEL_A],
      maxModels: 1,
    });
    expect(chatCalls).toBe(1);
    resetOpenRouterCooldowns();
  });
});
