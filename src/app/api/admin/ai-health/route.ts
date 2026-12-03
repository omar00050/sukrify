import { auth } from "@/lib/auth";
import { isAdminEmail } from "@/lib/admin";
import { getEnv } from "@/lib/env";
import { prisma } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api";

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
          };
        }
        const started = Date.now();
        try {
          const response = await fetch(target.url, {
            method: "GET",
            headers: {
              ...target.headers,
              ...(target.provider === "gemini"
                ? {}
                : { Authorization: `Bearer ${target.key}` }),
            },
            signal: AbortSignal.timeout(6_000),
            cache: "no-store",
          });
          return {
            ...base,
            reachable: response.ok,
            status: response.status,
            latencyMs: Date.now() - started,
            error: response.ok ? null : "http_error",
          };
        } catch (error) {
          const timedOut = error instanceof Error && error.name === "TimeoutError";
          return {
            ...base,
            reachable: false,
            status: null,
            latencyMs: Date.now() - started,
            error: timedOut ? "timeout" : "network",
          };
        }
      }),
    );

    return new Response(JSON.stringify({ checkedAt: new Date().toISOString(), results }), {
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
