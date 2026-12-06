const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export function isTurnstileEnabled(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() &&
      process.env.TURNSTILE_SECRET_KEY?.trim(),
  );
}

/**
 * Verifies a Turnstile token server-side. When Turnstile is not configured the
 * check is a no-op so the app behaves exactly as before.
 */
export async function verifyTurnstileToken(
  token: string | null | undefined,
  remoteIp: string,
): Promise<boolean> {
  if (!isTurnstileEnabled()) return true;
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return true;
  const response = typeof token === "string" ? token.trim() : "";
  if (!response) return false;
  try {
    const body = new URLSearchParams({ secret, response });
    if (remoteIp && remoteIp !== "unknown") body.set("remoteip", remoteIp);
    const result = await fetch(VERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(6_000),
      cache: "no-store",
    });
    if (!result.ok) return false;
    const data = (await result.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}
