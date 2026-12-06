import { z } from "zod";
import { prisma } from "@/lib/db";
import { ApiError, handleApiError, readJson } from "@/lib/api";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { emailSchema } from "@/lib/validation";
import { isEmailConfigured, sendEmailSafe } from "@/lib/email/service";
import { generateResetToken, hashResetToken, RESET_TOKEN_TTL_MS } from "@/lib/security/reset-tokens";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { getSiteUrl } from "@/lib/seo";

const forgotSchema = z.object({
  email: emailSchema,
  turnstileToken: z.string().trim().max(4096).optional(),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request.headers);
    const ipLimit = rateLimit(`forgot-password:${ip}`, 5, 60 * 60_000);
    if (!ipLimit.success) throw new ApiError(429, "rate_limited", ipLimit.retryAfterSeconds);

    const data = await readJson(request, forgotSchema);
    if (!(await verifyTurnstileToken(data.turnstileToken, ip))) {
      throw new ApiError(400, "captcha");
    }
    const emailLimit = rateLimit(`forgot-password-email:${data.email}`, 3, 60 * 60_000);
    // Same response whether the account exists or not; only rate limiting differs.
    if (!emailLimit.success) throw new ApiError(429, "rate_limited", emailLimit.retryAfterSeconds);

    const user = await prisma.user.findUnique({
      where: { email: data.email },
      select: {
        id: true,
        email: true,
        name: true,
        locale: true,
        suspendedAt: true,
      },
    });

    if (user && !user.suspendedAt && isEmailConfigured()) {
      const token = generateResetToken();
      await prisma.passwordResetToken.deleteMany({
        where: { userId: user.id, usedAt: null },
      });
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashResetToken(token),
          expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
        },
      });
      const resetUrl = `${getSiteUrl()}/${user.locale === "en" ? "en" : "ar"}/reset-password?token=${encodeURIComponent(token)}`;
      await sendEmailSafe((service) =>
        service.sendPasswordReset(user.email, {
          resetUrl,
          name: user.name,
          locale: user.locale,
        }),
      );
    }

    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
