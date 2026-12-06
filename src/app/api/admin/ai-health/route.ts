import { auth } from "@/lib/auth";
import { isAdminEmail } from "@/lib/admin";
import { getEnv } from "@/lib/env";
import { prisma } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api";
import { providerErrorMessage } from "@/lib/ocr/ai/gemini";
import { geminiFetch } from "@/lib/ocr/ai/gemini-transport";
import {
  GEMINI_REGION_LABEL,
  geminiRegionProviderMessage,
  isGeminiRegionBlocked,
  isGeminiRegionError,
  markGeminiRegionBlocked,
} from "@/lib/ocr/ai/gemini-region";
import { clearProviderCooldowns } from "@/lib/ocr/ai/provider-key-state";
import {
  getOpenRouterAuthState,
  recordOpenRouterAuthFailure,
} from "@/lib/ocr/ai/openrouter";
import { getEmailService, isEmailConfigured } from "@/lib/email/service";

export const runtime = "nodejs";

type ProviderName = "openrouter" | "gemini" | "opencode";

interface HealthTarget {
  provider: ProviderName;
  keyIndex: number;
  key: string;
  url: string;
  headers: Record<string, string>;
}

interface HealthResult {
  provider: ProviderName;
  keyIndex: number;
  present: boolean;
  reachable: boolean;
  status: number | null;
  latencyMs: number;
  cooldownRemainingMs: number;
  reason: string | null;
  error: string | null;
  errorMessage: string | null;
}

const MAX_ERROR_MESSAGE = 4_000;

// Admin-facing: show what the provider actually said, but never the key.
function redactKey(text: string, key: string): string {
  const trimmed = key.trim();
  return trimmed ? text.split(trimmed).join("[redacted]") : text;
}

function limitMessage(text: string | null): string | null {
  if (!text) return null;
  const single = text.replace(/\s+/g, " ").trim();
  if (!single) return null;
  return single.length > MAX_ERROR_MESSAGE ? `${single.slice(0, MAX_ERROR_MESSAGE)}…` : single;
}

export async function POST() {
  try {
    const session = await auth();
    if (!session?.user?.email || !isAdminEmail(session.user.email)) {
      throw new ApiError(403, "forbidden");
    }
    const env = getEnv();
    const geminiKeys = [env.GEMINI_API_KEY, env.GEMINI_API_KEY_1, env.GEMINI_API_KEY_2].map((key) =>
      key.trim(),
    );
    const targets: HealthTarget[] = [
      {
        provider: "openrouter",
        keyIndex: 0,
        key: env.OPENROUTER_API_KEY.trim(),
        url: "https://openrouter.ai/api/v1/models",
        headers: { "User-Agent": "sukrify-ai-health/1.0" },
      },
      ...geminiKeys.map((key, keyIndex) => ({
        provider: "gemini" as const,
        keyIndex,
        key,
        url: `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`,
        headers: { "User-Agent": "sukrify-ai-health/1.0" },
      })),
      {
        provider: "opencode",
        keyIndex: 0,
        key: env.OPENCODE_GO_API_KEY.trim(),
        url: "https://opencode.ai/inference/go/v1/models",
        headers: {
          "User-Agent": "sukrify-ai-health/1.0",
          "x-opencode-session": "sukrify-health-check",
        },
      },
    ];

    const states = await prisma.providerKeyState.findMany({
      select: { provider: true, keyIndex: true, resetAt: true, reason: true },
    });
    const cooldowns = new Map<string, { resetAt: number; reason: string | null }>();
    for (const state of states) {
      if (!state.resetAt || state.resetAt.getTime() <= Date.now()) continue;
      const key = `${state.provider}:${state.keyIndex}`;
      const existing = cooldowns.get(key);
      if (!existing || state.resetAt.getTime() > existing.resetAt) {
        cooldowns.set(key, { resetAt: state.resetAt.getTime(), reason: state.reason });
      }
    }

    const results = await Promise.all(
      targets.map(async (target): Promise<HealthResult> => {
        const cooldown = cooldowns.get(`${target.provider}:${target.keyIndex}`);
        const base = {
          provider: target.provider,
          keyIndex: target.keyIndex,
          present: Boolean(target.key),
          cooldownRemainingMs: cooldown ? Math.max(0, cooldown.resetAt - Date.now()) : 0,
          reason: cooldown?.reason ?? null,
        };
        if (!target.key) {
          return {
            ...base,
            reachable: false,
            status: null,
            latencyMs: 0,
            error: "missing_key",
            errorMessage: null,
          };
        }
        // Known region block: no request at all until the hourly re-check.
        if (target.provider === "gemini" && isGeminiRegionBlocked()) {
          const stored = geminiRegionProviderMessage();
          return {
            ...base,
            reachable: false,
            status: null,
            latencyMs: 0,
            error: "region_unavailable",
            errorMessage: limitMessage(
              [GEMINI_REGION_LABEL, stored].filter(Boolean).join(" · "),
            ),
          };
        }
        // An invalid OpenRouter key is skipped (no request) and clearly marked;
        // it never blocks Gemini or the rest of the app.
        const openRouterAuth = getOpenRouterAuthState();
        if (
          target.provider === "openrouter" &&
          (openRouterAuth.invalid || base.reason === "auth")
        ) {
          return {
            ...base,
            reachable: false,
            status: null,
            latencyMs: 0,
            error: "invalid_key",
            errorMessage: limitMessage(openRouterAuth.message),
          };
        }
        const started = Date.now();
        try {
          const response =
            target.provider === "gemini"
              ? await geminiFetch(target.url, {
                  method: "GET",
                  headers: target.headers,
                  signal: AbortSignal.timeout(6_000),
                })
              : await fetch(target.url, {
                  method: "GET",
                  headers: {
                    ...target.headers,
                    Authorization: `Bearer ${target.key}`,
                  },
                  signal: AbortSignal.timeout(6_000),
                  cache: "no-store",
                });
          const latencyMs = Date.now() - started;
          if (response.ok) {
            return {
              ...base,
              reachable: true,
              status: response.status,
              latencyMs,
              error: null,
              errorMessage: null,
            };
          }
          const body = await response.text().catch(() => "");
          const message = limitMessage(redactKey(providerErrorMessage(body), target.key));
          if (target.provider === "gemini" && isGeminiRegionError(response.status, body)) {
            markGeminiRegionBlocked(message ?? body);
            // Those 400s must not leave the keys in a normal cooldown.
            await clearProviderCooldowns("gemini", "http_error");
            return {
              ...base,
              reachable: false,
              status: response.status,
              latencyMs,
              error: "region_unavailable",
              errorMessage: limitMessage(
                [GEMINI_REGION_LABEL, message].filter(Boolean).join(" · "),
              ),
            };
          }
          const invalidKey =
            !!message &&
            /invalid.*(api.?)?key|incorrect api.?key|api.?key.*(invalid|not valid|no longer)|unauthorized/i.test(
              message,
            );
          if (
            target.provider === "openrouter" &&
            (response.status === 401 || response.status === 403 || invalidKey)
          ) {
            await recordOpenRouterAuthFailure(message ?? `HTTP ${response.status}`);
            return {
              ...base,
              reachable: false,
              status: response.status,
              latencyMs,
              error: "invalid_key",
              errorMessage: message,
              reason: "auth",
            };
          }
          return {
            ...base,
            reachable: false,
            status: response.status,
            latencyMs,
            error: "http_error",
            errorMessage: message,
          };
        } catch (error) {
          const timedOut = error instanceof Error && error.name === "TimeoutError";
          return {
            ...base,
            reachable: false,
            status: null,
            latencyMs: Date.now() - started,
            error: timedOut ? "timeout" : "network",
            errorMessage: null,
          };
        }
      }),
    );

    const smtp = await (async () => {
      if (!isEmailConfigured()) {
        return { configured: false, reachable: false, latencyMs: 0, errorMessage: null };
      }
      const started = Date.now();
      const result = await getEmailService().verifyConnection();
      return {
        configured: true,
        reachable: result.ok,
        latencyMs: Date.now() - started,
        errorMessage: result.ok ? null : result.error ?? "unknown",
      };
    })();

    return new Response(
      JSON.stringify({ checkedAt: new Date().toISOString(), results, smtp }),
      {
        headers: { "content-type": "application/json", "cache-control": "no-store" },
      },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
