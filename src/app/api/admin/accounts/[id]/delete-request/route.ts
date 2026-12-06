import { prisma } from "@/lib/db";
import { ApiError, enforceRateLimit, handleApiError } from "@/lib/api";
import { requireAdminSession } from "@/lib/admin-guard";
import { isEmailConfigured, sendEmailSafe } from "@/lib/email/service";
import { issueOtp } from "@/lib/security/codes";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    enforceRateLimit(request.headers, "admin-delete-otp", 20, 60 * 60_000);
    const admin = await requireAdminSession();
    if (!isEmailConfigured()) throw new ApiError(400, "email_disabled");
    const { id } = await params;
    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true },
    });
    if (!target) throw new ApiError(404, "not_found");
    const adminRecord = await prisma.user.findUnique({
      where: { id: admin.id },
      select: { id: true, email: true, locale: true },
    });
    if (!adminRecord) throw new ApiError(404, "not_found");

    const otp = await issueOtp({
      userId: adminRecord.id,
      purpose: "admin_delete_account",
      email: adminRecord.email,
      target: target.id,
    });
    if (!otp.ok) throw new ApiError(429, "cooldown", otp.retryAfterSeconds);
    const sent = await sendEmailSafe((service) =>
      service.sendAdminDeleteOtp(adminRecord.email, {
        code: otp.code,
        targetEmail: target.email,
        locale: adminRecord.locale,
      }),
    );
    if (!sent.ok) throw new ApiError(502, "email_failed");
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
