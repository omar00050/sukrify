import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, enforceRateLimit, handleApiError, readJson, ApiError } from "@/lib/api";
import { UTM_COOKIE, parseUtmCookie } from "@/lib/analytics-shared";
import { signupSchema } from "@/lib/validation";
import { getClientIp } from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { issueOtp } from "@/lib/security/codes";
import { sendEmailSafe } from "@/lib/email/service";

const signupRequestSchema = signupSchema.extend({
  turnstileToken: z.string().trim().max(4096).optional(),
});

export async function POST(request: Request) {
  try {
    enforceRateLimit(request.headers, "signup", 5, 60 * 60_000);
    const data = await readJson(request, signupRequestSchema);
    const ip = getClientIp(request.headers);
    const captchaOk = await verifyTurnstileToken(data.turnstileToken, ip);
    if (!captchaOk) throw new ApiError(400, "captcha");

    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) return apiError(409, "email_taken");

    const cookieStore = await cookies();
    const utm = parseUtmCookie(cookieStore.get(UTM_COOKIE)?.value);
    const locale = cookieStore.get("NEXT_LOCALE")?.value === "en" ? "en" : "ar";
    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await prisma.user.create({
      data: {
        email: data.email,
        name: data.name || null,
        passwordHash,
        hasPassword: true,
        locale,
        signupUtmSource: utm.utm_source ?? null,
        signupUtmMedium: utm.utm_medium ?? null,
        signupUtmCampaign: utm.utm_campaign ?? null,
        signupUtmTerm: utm.utm_term ?? null,
        signupUtmContent: utm.utm_content ?? null,
      },
      select: { id: true, email: true, name: true, locale: true },
    });

    const otp = await issueOtp({
      userId: user.id,
      purpose: "verify_email",
      email: user.email,
    });
    if (otp.ok) {
      await sendEmailSafe((service) =>
        service.sendVerificationOtp(user.email, {
          code: otp.code,
          name: user.name,
          locale: user.locale,
        }),
      );
    }

    return Response.json(
      { user: { id: user.id, email: user.email } },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
