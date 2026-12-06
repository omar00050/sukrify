import { z } from "zod";
import { prisma } from "@/lib/db";
import { ApiError, enforceRateLimit, handleApiError, readJson, requireUser } from "@/lib/api";
import { getClientIp } from "@/lib/rate-limit";
import { isEmailConfigured, sendEmailSafe } from "@/lib/email/service";
import { issueOtp } from "@/lib/security/codes";
import { verifyTurnstileToken } from "@/lib/turnstile";

const resendSchema = z.object({
  turnstileToken: z.string().trim().max(4096).optional(),
});

export async function POST(request: Request) {
  try {
    enforceRateLimit(request.headers, "verify-email-resend", 8, 60 * 60_000);
    const sessionUser = await requireUser();
    const body = await readJson(request, resendSchema).catch(() => ({ turnstileToken: undefined }));
    const ip = getClientIp(request.headers);
    if (!(await verifyTurnstileToken(body.turnstileToken, ip))) {
      throw new ApiError(400, "captcha");
    }
    if (!isEmailConfigured()) throw new ApiError(400, "email_disabled");

    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, email: true, name: true, locale: true, emailVerified: true },
    });
    if (!user) throw new ApiError(404, "not_found");
    if (user.emailVerified) throw new ApiError(409, "already_verified");

    const otp = await issueOtp({
      userId: user.id,
      purpose: "verify_email",
      email: user.email,
    });
    if (!otp.ok) {
      throw new ApiError(429, "cooldown", otp.retryAfterSeconds);
    }
    await sendEmailSafe((service) =>
      service.sendVerificationOtp(user.email, {
        code: otp.code,
        name: user.name,
        locale: user.locale,
      }),
    );
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
