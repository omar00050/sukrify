import { Agent, fetch as undiciFetch } from "undici";

// Gemini geolocates the *IP family* of the request. This server reaches Google
// over IPv6 by default and that address is geolocated to an unsupported
// region, so every Gemini call gets HTTP 400 "User location is not supported".
// A dedicated undici Agent pinned to IPv4 fixes it without touching any
// system-wide DNS settings or other providers.
let ipv4Agent: Agent | null = null;

export function geminiIpv4Agent(): Agent {
  if (!ipv4Agent) {
    ipv4Agent = new Agent({
      connect: { family: 4 },
      keepAliveTimeout: 10_000,
      connectTimeout: 10_000,
    });
  }
  return ipv4Agent;
}

export interface GeminiRequestInit {
  method: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}

export interface GeminiResponse {
  ok: boolean;
  status: number;
  headers: Headers;
  text(): Promise<string>;
  json(): Promise<unknown>;
}

export function geminiFetch(url: string, init: GeminiRequestInit): Promise<GeminiResponse> {
  return undiciFetch(url, {
    method: init.method,
    headers: init.headers,
    body: init.body,
    signal: init.signal,
    dispatcher: geminiIpv4Agent(),
  } as never) as unknown as Promise<GeminiResponse>;
}
