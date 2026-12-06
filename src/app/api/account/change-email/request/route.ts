import { z } from "zod";
import { prisma } from "@/lib/db";
import { ApiError, enforceRateLimit, handleApiError, readJson, requireUser } from "@/lib/api";
import { getClientIp } from "@/lib/rate-limit";
import { emailSchema } from "@/lib/validation";
import { isEmailConfigured, sendEmailSafe } from "@/lib/email/service";
import { issueOtp } from "@/lib/security/codes";
import { verifyTurnstileToken } from "@/lib/turnstile";

const requestSchema = z.object({
  email: emailSchema,
  turnstileToken: z.string().trim().max(4096).optional(),
});

export async function POST(request: Request) {
  try {
    enforceRateLimit(request.headers, "change-email-request", 8, 60 * 60_000);
    const sessionUser = await requireUser();
    const data = await readJson(request, requestSchema);
    const ip = getClientIp(request.headers);
    if (!(await verifyTurnstileToken(data.turnstileToken, ip))) {
      throw new ApiError(400, "captcha");
    }
    if (!isEmailConfigured()) throw new ApiError(400, "email_disabled");

    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, email: true, name: true, locale: true, suspendedAt: true },
    });
    if (!user) throw new ApiError(404, "not_found");
    if (user.suspendedAt) throw new ApiError(403, "suspended");

    if (data.email === user.email) {
      // Neutral response: do not reveal whether the address is already taken.
      throw new ApiError(409, "email_unavailable");
    }
    const taken = await prisma.user.findUnique({
      where: { email: data.email },
      select: { id: true },
    });
    if (taken) throw new ApiError(409, "email_unavailable");

    const otp = await issueOtp({
      userId: user.id,
      purpose: "change_email",
      email: data.email,
      target: data.email,
    });
    if (!otp.ok) {
      throw new ApiError(429, "cooldown", otp.retryAfterSeconds);
    }
    await sendEmailSafe((service) =>
      service.sendEmailChangeOtp(data.email, {
        code: otp.code,
        name: user.name,
        locale: user.locale,
      }),
    );
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
