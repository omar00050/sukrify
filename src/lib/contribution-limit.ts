import { peekRateLimit, rateLimit, resetRateLimit } from "@/lib/rate-limit";

export const CONTRIBUTE_ATTEMPT_LIMIT = 5;
export const CONTRIBUTE_ATTEMPT_WINDOW_MS = 15 * 60_000;

function codeKey(prefix: "user" | "ip", value: string) {
  return `contribute-${prefix}:${value}`;
}

export function contributionLock(userId: string, ip: string): {
  locked: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const entries = [peekRateLimit(codeKey("user", userId)), peekRateLimit(codeKey("ip", ip))];
  let retryAfterSeconds = 0;
  for (const entry of entries) {
    if (entry && entry.count >= CONTRIBUTE_ATTEMPT_LIMIT) {
      retryAfterSeconds = Math.max(
        retryAfterSeconds,
        Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
      );
    }
  }
  return { locked: retryAfterSeconds > 0, retryAfterSeconds };
}

export function registerContributionFailure(userId: string, ip: string) {
  rateLimit(codeKey("user", userId), CONTRIBUTE_ATTEMPT_LIMIT, CONTRIBUTE_ATTEMPT_WINDOW_MS);
  rateLimit(codeKey("ip", ip), CONTRIBUTE_ATTEMPT_LIMIT, CONTRIBUTE_ATTEMPT_WINDOW_MS);
}

export function clearContributionFailuresForUser(userId: string) {
  resetRateLimit(codeKey("user", userId));
}
