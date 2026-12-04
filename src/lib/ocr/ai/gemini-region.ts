// Gemini rejects this server's IPv6 egress with HTTP 400 FAILED_PRECONDITION
// "User location is not supported for the API use." When that happens we skip
// Gemini entirely for an hour instead of burning requests or cooldowns.
const REGION_RECHECK_MS = 60 * 60_000;

export const GEMINI_REGION_LABEL = "unavailable from this server's network (region/IPv6)";

let blockedUntil = 0;
let lastProviderMessage: string | null = null;

export function isGeminiRegionError(status: number, body: string): boolean {
  return status === 400 && /user location is not supported/i.test(body);
}

export function isGeminiRegionBlocked(now = Date.now()): boolean {
  return blockedUntil > now;
}

export function geminiRegionBlockedUntil(): number {
  return blockedUntil;
}

export function geminiRegionProviderMessage(): string | null {
  return lastProviderMessage;
}

export function markGeminiRegionBlocked(providerMessage: string, now = Date.now()): void {
  blockedUntil = now + REGION_RECHECK_MS;
  lastProviderMessage = providerMessage.trim() || null;
}

export function clearGeminiRegionBlock(): void {
  blockedUntil = 0;
  lastProviderMessage = null;
}

export function geminiRegionNotice(): string {
  return `Gemini is ${GEMINI_REGION_LABEL}. Requests are skipped and re-checked at most once an hour.`;
}

export function resetGeminiRegionStateForTests(): void {
  blockedUntil = 0;
  lastProviderMessage = null;
}
