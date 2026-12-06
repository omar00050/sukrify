import { describe, expect, it } from "vitest";
import {
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  generateOtpCode,
  hashOtpCode,
  isOtpExpired,
  otpAttemptsExceeded,
  otpResendRemainingMs,
} from "@/lib/security/otp";
import {
  RESET_TOKEN_TTL_MS,
  generateResetToken,
  hashResetToken,
  isResetTokenUsable,
} from "@/lib/security/reset-tokens";
import { canUnlinkGoogle, isSessionStateValid } from "@/lib/security/session";
import { decideGoogleLink } from "@/lib/security/google-linking";
import { isInAppBrowser } from "@/lib/in-app-browser";
import { parseEnv } from "@/lib/env";

const NOW = Date.UTC(2026, 11, 6, 12, 0, 0);

const BASE_ENV = {
  DATABASE_URL: "file:./sokra.db",
  AUTH_SECRET: "a".repeat(32),
  AUTH_URL: "http://localhost:3000",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  ANALYTICS_SALT: "b".repeat(32),
};

describe("email OTP rules", () => {
  it("generates six-digit codes", () => {
    for (let index = 0; index < 40; index += 1) {
      const code = generateOtpCode();
      expect(code).toMatch(/^\d{6}$/);
    }
  });

  it("stores only a purpose+email bound hash", () => {
    const base = { purpose: "verify_email" as const, email: "user@example.com", code: "123456" };
    const hash = hashOtpCode(base);
    expect(hash).toHaveLength(64);
    expect(hashOtpCode(base)).toBe(hash);
    expect(hashOtpCode({ ...base, code: "654321" })).not.toBe(hash);
    expect(hashOtpCode({ ...base, purpose: "change_email" })).not.toBe(hash);
    expect(hashOtpCode({ ...base, email: "other@example.com" })).not.toBe(hash);
  });

  it("expires after the TTL and allows five attempts", () => {
    expect(isOtpExpired(NOW + OTP_TTL_MS, NOW)).toBe(false);
    expect(isOtpExpired(NOW + OTP_TTL_MS - 1, NOW)).toBe(false);
    expect(isOtpExpired(NOW, NOW)).toBe(true);
    expect(OTP_MAX_ATTEMPTS).toBe(5);
    expect(otpAttemptsExceeded(4)).toBe(false);
    expect(otpAttemptsExceeded(5)).toBe(true);
  });

  it("enforces a 60-second resend cooldown", () => {
    expect(OTP_RESEND_COOLDOWN_MS).toBe(60_000);
    expect(otpResendRemainingMs(NOW - 30_000, NOW)).toBe(30_000);
    expect(otpResendRemainingMs(NOW - 60_000, NOW)).toBe(0);
    expect(otpResendRemainingMs(NOW - 90_000, NOW)).toBe(0);
  });
});

describe("password reset tokens", () => {
  it("creates unguessable single-use tokens", () => {
    const a = generateResetToken();
    const b = generateResetToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThan(30);
    expect(hashResetToken(a)).toHaveLength(64);
    expect(hashResetToken(a)).not.toBe(hashResetToken(b));
  });

  it("is usable once and only before the 1-hour expiry", () => {
    expect(RESET_TOKEN_TTL_MS).toBe(60 * 60_000);
    const expiresAt = new Date(NOW + RESET_TOKEN_TTL_MS);
    expect(isResetTokenUsable({ usedAt: null, expiresAt }, NOW)).toBe(true);
    expect(isResetTokenUsable({ usedAt: new Date(NOW), expiresAt }, NOW)).toBe(false);
    expect(isResetTokenUsable({ usedAt: null, expiresAt: new Date(NOW) }, NOW)).toBe(false);
  });
});

describe("session revocation rules", () => {
  it("accepts only live, unsuspended, matching-version sessions", () => {
    expect(
      isSessionStateValid({ tokenVersion: 3, userVersion: 3, suspended: false, sessionRevoked: false }),
    ).toBe(true);
    expect(
      isSessionStateValid({ tokenVersion: 3, userVersion: 4, suspended: false, sessionRevoked: false }),
    ).toBe(false);
    expect(
      isSessionStateValid({ tokenVersion: 3, userVersion: 3, suspended: true, sessionRevoked: false }),
    ).toBe(false);
    expect(
      isSessionStateValid({ tokenVersion: 3, userVersion: 3, suspended: false, sessionRevoked: true }),
    ).toBe(false);
  });

  it("only unlinks Google while a password sign-in remains", () => {
    expect(canUnlinkGoogle({ hasPassword: true })).toBe(true);
    expect(canUnlinkGoogle({ hasPassword: false })).toBe(false);
  });
});

describe("Google linking rules", () => {
  it("creates, links, or takes over based on verification", () => {
    expect(decideGoogleLink(null)).toBe("create");
    expect(decideGoogleLink({ emailVerified: new Date() })).toBe("link_verified");
    expect(decideGoogleLink({ emailVerified: null })).toBe("takeover_unverified");
  });
});

describe("in-app browser detection", () => {
  it("flags known webviews and clears regular browsers", () => {
    expect(isInAppBrowser("Mozilla/5.0 WhatsApp/2.23")).toBe(true);
    expect(isInAppBrowser("Mozilla/5.0 [FBAN/FBIOS;FBAV/400.0]")).toBe(true);
    expect(isInAppBrowser("Mozilla/5.0 Instagram 300.0")).toBe(true);
    expect(isInAppBrowser("Mozilla/5.0 (Linux; Android 14) TikTok 30.0")).toBe(true);
    expect(isInAppBrowser("Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Mobile Safari")).toBe(false);
    expect(isInAppBrowser("Mozilla/5.0 (iPhone) Version/17 Safari/604.1")).toBe(false);
    expect(isInAppBrowser(null)).toBe(false);
  });
});

describe("email / Google / Turnstile feature gating", () => {
  it("keeps every optional feature hidden by default", () => {
    const env = parseEnv(BASE_ENV);
    expect(env.SMTP_HOST).toBe("");
    expect(env.MAIL_FROM).toBe("");
    expect(env.MAIL_REPLY_TO).toBe("support@sukrify.com");
    expect(env.MAIL_BRAND_NAME).toBe("Sukrify");
    expect(env.SMTP_PORT).toBe(587);
    expect(env.SMTP_SECURE).toBe(false);
    expect(env.GOOGLE_CLIENT_ID).toBe("");
    expect(env.GOOGLE_CLIENT_SECRET).toBe("");
    expect(env.NEXT_PUBLIC_TURNSTILE_SITE_KEY).toBe("");
    expect(env.TURNSTILE_SECRET_KEY).toBe("");
  });

  it("requires both SMTP auth fields together", () => {
    expect(() => parseEnv({ ...BASE_ENV, SMTP_USER: "mailer" })).toThrow(/SMTP_USER/);
    expect(() =>
      parseEnv({ ...BASE_ENV, SMTP_HOST: "smtp.example.com" }),
    ).toThrow(/MAIL_FROM/);
  });

  it("accepts a complete SMTP configuration", () => {
    const env = parseEnv({
      ...BASE_ENV,
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: "465",
      SMTP_SECURE: "true",
      SMTP_USER: "mailer",
      SMTP_PASS: "secret",
      MAIL_FROM: "Sukrify <noreply@sukrify.com>",
    });
    expect(env.SMTP_HOST).toBe("smtp.example.com");
    expect(env.SMTP_PORT).toBe(465);
    expect(env.SMTP_SECURE).toBe(true);
  });

  it("requires Google and Turnstile keys in pairs", () => {
    expect(() =>
      parseEnv({ ...BASE_ENV, GOOGLE_CLIENT_ID: "client-id" }),
    ).toThrow(/GOOGLE_CLIENT_ID/);
    expect(() =>
      parseEnv({ ...BASE_ENV, NEXT_PUBLIC_TURNSTILE_SITE_KEY: "site-key" }),
    ).toThrow(/TURNSTILE/);
  });
});
