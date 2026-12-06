import { createHmac, randomBytes } from "node:crypto";

export const RESET_TOKEN_TTL_MS = 60 * 60_000;

export function generateResetToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashResetToken(token: string): string {
  const secret = process.env.AUTH_SECRET?.trim();
  const key = secret && secret.length >= 16 ? secret : "sukrify-reset-development-key";
  return createHmac("sha256", key).update(`password-reset:${token}`).digest("hex");
}

export function isResetTokenUsable(
  record: { usedAt: Date | null; expiresAt: Date },
  now: number = Date.now(),
): boolean {
  if (record.usedAt) return false;
  return record.expiresAt.getTime() > now;
}
