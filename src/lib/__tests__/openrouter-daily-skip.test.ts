import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetOpenRouterState, tryOpenRouter } from "@/lib/ocr/ai/openrouter";
import {
  resetProviderKeyStateMemory,
  setProviderKeyStatePersistence,
} from "@/lib/ocr/ai/provider-key-state";

setProviderKeyStatePersistence(false);

const MODEL = "test/model:free";

function stubOpenRouter(resetAtMs: number) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("/models")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: MODEL,
                architecture: {
                  input_modalities: ["image", "text"],
                  output_modalities: ["text"],
                },
                pricing: { prompt: "0", completion: "0" },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({ error: { message: "Rate limit exceeded: free-models-per-day." } }),
        {
          status: 429,
          headers: {
            "content-type": "application/json",
            "x-ratelimit-reset": String(resetAtMs),
          },
        },
      );
    }),
  );
  return calls;
}

describe("OpenRouter daily limit handling", () => {
  beforeEach(() => {
    resetOpenRouterState();
    resetProviderKeyStateMemory();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("never surfaces a notice and stops sending requests after the first 429", async () => {
    const resetAt = Date.now() + 60 * 60_000;
    const calls = stubOpenRouter(resetAt);
    const first = await tryOpenRouter({
      apiKey: "key",
      imageDataUrl: "data:image/jpeg;base64,AAAA",
      onlyModels: [MODEL],
      maxModels: 1,
    });
    expect(first.notice).toBeUndefined();
    expect(first.error).toBe("daily_limit");
    expect(calls.filter((url) => url.includes("/chat/completions"))).toHaveLength(1);

    const second = await tryOpenRouter({
      apiKey: "key",
      imageDataUrl: "data:image/jpeg;base64,AAAA",
      onlyModels: [MODEL],
      maxModels: 1,
    });
    expect(second.notice).toBeUndefined();
    expect(calls.filter((url) => url.includes("/chat/completions"))).toHaveLength(1);
    expect(calls.filter((url) => url.includes("/models"))).toHaveLength(1);
  });
});
