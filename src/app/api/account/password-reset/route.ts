import { prisma } from "@/lib/db";
import { ApiError, enforceRateLimit, handleApiError, requireUser } from "@/lib/api";
import { isEmailConfigured, sendEmailSafe } from "@/lib/email/service";
import { generateResetToken, hashResetToken, RESET_TOKEN_TTL_MS } from "@/lib/security/reset-tokens";
import { getSiteUrl } from "@/lib/seo";

export async function POST(request: Request) {
  try {
    enforceRateLimit(request.headers, "account-password-reset", 5, 60 * 60_000);
    const sessionUser = await requireUser();
    if (!isEmailConfigured()) throw new ApiError(400, "email_disabled");

    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, email: true, name: true, locale: true },
    });
    if (!user) throw new ApiError(404, "not_found");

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
    const result = await sendEmailSafe((service) =>
      service.sendPasswordReset(user.email, {
        resetUrl,
        name: user.name,
        locale: user.locale,
      }),
    );
    if (!result.ok) throw new ApiError(502, "email_failed");

    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
