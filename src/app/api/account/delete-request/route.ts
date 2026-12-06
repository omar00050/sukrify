import { prisma } from "@/lib/db";
import { ApiError, enforceRateLimit, handleApiError, requireUser } from "@/lib/api";
import { isEmailConfigured, sendEmailSafe } from "@/lib/email/service";
import { issueOtp } from "@/lib/security/codes";

export async function POST(request: Request) {
  try {
    enforceRateLimit(request.headers, "account-delete-request", 5, 60 * 60_000);
    const sessionUser = await requireUser();
    if (!isEmailConfigured()) {
      return Response.json(
        { mode: "password" },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, email: true, name: true, locale: true },
    });
    if (!user) throw new ApiError(404, "not_found");

    const otp = await issueOtp({
      userId: user.id,
      purpose: "delete_account",
      email: user.email,
    });
    if (!otp.ok) throw new ApiError(429, "cooldown", otp.retryAfterSeconds);
    const sent = await sendEmailSafe((service) =>
      service.sendAccountDeletionOtp(user.email, {
        code: otp.code,
        name: user.name,
        locale: user.locale,
      }),
    );
    if (!sent.ok) throw new ApiError(502, "email_failed");

    return Response.json(
      { mode: "email" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
