import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import {
  OTP_TTL_MS,
  generateOtpCode,
  hashOtpCode,
  isOtpExpired,
  otpAttemptsExceeded,
  otpHashMatches,
  otpResendRemainingMs,
  type OtpPurpose,
} from "@/lib/security/otp";

export type IssueOtpResult =
  | { ok: true; code: string }
  | { ok: false; reason: "cooldown"; retryAfterSeconds: number };

export async function issueOtp(input: {
  userId: string;
  purpose: OtpPurpose;
  email: string;
  target?: string | null;
}): Promise<IssueOtpResult> {
  const email = input.email.trim().toLowerCase();
  // Per-email ceiling on top of the per-user 60-second cooldown and per-IP limits.
  const emailLimit = rateLimit(`otp-email:${email}`, 6, 60 * 60_000);
  if (!emailLimit.success) {
    return {
      ok: false,
      reason: "cooldown",
      retryAfterSeconds: emailLimit.retryAfterSeconds,
    };
  }
  const latest = await prisma.emailOtp.findFirst({
    where: { userId: input.userId, purpose: input.purpose },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true },
  });
  if (latest) {
    const remaining = otpResendRemainingMs(latest.createdAt);
    if (remaining > 0) {
      return {
        ok: false,
        reason: "cooldown",
        retryAfterSeconds: Math.ceil(remaining / 1000),
      };
    }
    await prisma.emailOtp.deleteMany({
      where: { userId: input.userId, purpose: input.purpose },
    });
  }
  const code = generateOtpCode();
  await prisma.emailOtp.create({
    data: {
      userId: input.userId,
      purpose: input.purpose,
      email,
      target: input.target ?? null,
      codeHash: hashOtpCode({ purpose: input.purpose, email, code }),
      expiresAt: new Date(Date.now() + OTP_TTL_MS),
    },
  });
  return { ok: true, code };
}

export type VerifyOtpFailure = "invalid" | "expired" | "too_many_attempts";

export type VerifyOtpResult =
  | { ok: true; email: string; target: string | null }
  | { ok: false; reason: VerifyOtpFailure };

export async function verifyOtp(input: {
  userId: string;
  purpose: OtpPurpose;
  code: string;
}): Promise<VerifyOtpResult> {
  const otp = await prisma.emailOtp.findFirst({
    where: { userId: input.userId, purpose: input.purpose },
    orderBy: { createdAt: "desc" },
  });
  if (!otp) return { ok: false, reason: "invalid" };
  if (isOtpExpired(otp.expiresAt)) {
    await prisma.emailOtp.deleteMany({ where: { id: otp.id } });
    return { ok: false, reason: "expired" };
  }
  if (otpAttemptsExceeded(otp.attempts)) {
    return { ok: false, reason: "too_many_attempts" };
  }
  const candidate = hashOtpCode({
    purpose: input.purpose,
    email: otp.email,
    code: input.code.trim(),
  });
  if (!otpHashMatches(otp.codeHash, candidate)) {
    const nextAttempts = otp.attempts + 1;
    await prisma.emailOtp.update({
      where: { id: otp.id },
      data: { attempts: { increment: 1 } },
    });
    return {
      ok: false,
      reason: otpAttemptsExceeded(nextAttempts) ? "too_many_attempts" : "invalid",
    };
  }
  await prisma.emailOtp.deleteMany({
    where: { userId: input.userId, purpose: input.purpose },
  });
  return { ok: true, email: otp.email, target: otp.target };
}
