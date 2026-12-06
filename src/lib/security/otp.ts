import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

export const OTP_TTL_MS = 10 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 60_000;

export type OtpPurpose =
  | "verify_email"
  | "change_email"
  | "delete_account"
  | "admin_delete_account";

/** Six digits, cryptographically random, zero-padded. */
export function generateOtpCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

function hmacKey(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  return secret && secret.length >= 16 ? secret : "sukrify-otp-development-key";
}

/** Only this hash is ever stored; the code itself is never persisted. */
export function hashOtpCode(input: { purpose: OtpPurpose; email: string; code: string }): string {
  return createHmac("sha256", hmacKey())
    .update(`${input.purpose}:${input.email.trim().toLowerCase()}:${input.code}`)
    .digest("hex");
}

export function otpHashMatches(storedHash: string, candidateHash: string): boolean {
  const a = Buffer.from(storedHash, "hex");
  const b = Buffer.from(candidateHash, "hex");
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

export function isOtpExpired(expiresAt: Date | number, now: number = Date.now()): boolean {
  const at = typeof expiresAt === "number" ? expiresAt : expiresAt.getTime();
  return at <= now;
}

export function otpAttemptsExceeded(attempts: number): boolean {
  return attempts >= OTP_MAX_ATTEMPTS;
}

/** Milliseconds left before a new code may be requested (0 = allowed now). */
export function otpResendRemainingMs(
  createdAt: Date | number,
  now: number = Date.now(),
  cooldownMs: number = OTP_RESEND_COOLDOWN_MS,
): number {
  const at = typeof createdAt === "number" ? createdAt : createdAt.getTime();
  const remaining = at + cooldownMs - now;
  return remaining > 0 ? remaining : 0;
}
