import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const agentOptions: unknown[] = [];
  const fetchCalls: Array<{ url: string; init: Record<string, unknown> }> = [];
  let responder: (url: string) => Response = () => {
    throw new Error("unexpected fetch");
  };
  return {
    agentOptions,
    fetchCalls,
    setResponder: (fn: (url: string) => Response) => {
      responder = fn;
    },
    respond: (url: string) => responder(url),
  };
});

vi.mock("undici", () => {
  class Agent {
    options: unknown;
    constructor(options: unknown) {
      mocks.agentOptions.push(options);
      this.options = options;
    }
  }
  return {
    Agent,
    fetch: async (url: string, init: Record<string, unknown>) => {
      mocks.fetchCalls.push({ url: String(url), init });
      return mocks.respond(String(url));
    },
  };
});

import { tryGemini } from "@/lib/ocr/ai/gemini";
import { geminiIpv4Agent } from "@/lib/ocr/ai/gemini-transport";
import {
  isGeminiRegionBlocked,
  resetGeminiRegionStateForTests,
} from "@/lib/ocr/ai/gemini-region";
import {
  resetProviderKeyStateMemory,
  setProviderKeyStatePersistence,
} from "@/lib/ocr/ai/provider-key-state";

const IMAGE = `data:image/jpeg;base64,${Buffer.from("fake-image-bytes").toString("base64")}`;

function successResponse(): Response {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: '{"value":123,"confidence":0.9}' }] } }],
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

function locationRejection(): Response {
  return new Response(
    JSON.stringify({
      error: {
        code: 400,
        message: "User location is not supported for the API use.",
        status: "FAILED_PRECONDITION",
      },
    }),
    { status: 400, headers: { "content-type": "application/json" } },
  );
}

describe("Gemini IPv4-only transport", () => {
  beforeEach(() => {
    setProviderKeyStatePersistence(false);
    resetProviderKeyStateMemory();
    resetGeminiRegionStateForTests();
    mocks.fetchCalls.length = 0;
  });

  afterEach(() => {
    setProviderKeyStatePersistence(true);
  });

  it("sends every Gemini request through the dedicated IPv4 agent", async () => {
    mocks.setResponder(() => successResponse());
    const result = await tryGemini({ apiKeys: ["test-key"], imageDataUrl: IMAGE });

    expect(result.reading?.value).toBe(123);
    expect(mocks.fetchCalls).toHaveLength(1);
    const { url, init } = mocks.fetchCalls[0]!;
    expect(url).toContain("generativelanguage.googleapis.com");

    // Provider request structure: prompt + inline image, strict JSON output.
    const body = JSON.parse(String(init.body)) as {
      contents: Array<{
        parts: Array<{ text?: string; inline_data?: { mime_type: string; data: string } }>;
      }>;
      generationConfig: { responseMimeType: string; temperature: number };
    };
    expect(body.contents[0]!.parts[0]!.text).toContain("JSON");
    expect(body.contents[0]!.parts[1]!.inline_data?.mime_type).toBe("image/jpeg");
    expect(body.contents[0]!.parts[1]!.inline_data?.data.length).toBeGreaterThan(0);
    expect(body.generationConfig.responseMimeType).toBe("application/json");

    const agent = geminiIpv4Agent();
    expect(init.dispatcher).toBe(agent);
    expect((agent as unknown as { options: { connect: { family: number } } }).options).toMatchObject({
      connect: { family: 4 },
    });
  });

  it("skips with zero requests after the location rejection and clears 400 cooldowns", async () => {
    mocks.setResponder(() => locationRejection());
    const first = await tryGemini({ apiKeys: ["test-key"], imageDataUrl: IMAGE });

    expect(first.error).toBe("region_unavailable");
    expect(first.notice).toContain("region/IPv6");
    expect(mocks.fetchCalls).toHaveLength(1);
    expect(isGeminiRegionBlocked()).toBe(true);

    // Re-check happens at most once an hour: the next call makes no request.
    const second = await tryGemini({ apiKeys: ["test-key"], imageDataUrl: IMAGE });
    expect(second.error).toBe("region_unavailable");
    expect(mocks.fetchCalls).toHaveLength(1);
  });
});
