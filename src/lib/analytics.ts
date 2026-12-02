import { createHash, randomBytes } from "node:crypto";
import * as geoip from "geoip-lite";

export function getAnalyticsSalt(): string | null {
  const salt = process.env.ANALYTICS_SALT?.trim();
  return salt || null;
}

export function hashIp(ip: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

export function lookupCountry(ip: string): string | null {
  if (!ip || ip === "unknown" || ip === "::1" || ip === "127.0.0.1") return null;
  try {
    return geoip.lookup(ip)?.country ?? null;
  } catch {
    return null;
  }
}

export function createSessionId(): string {
  return randomBytes(18).toString("base64url");
}
