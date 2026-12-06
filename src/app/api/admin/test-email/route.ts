import { ApiError, enforceRateLimit, handleApiError } from "@/lib/api";
import { requireAdminSession } from "@/lib/admin-guard";
import { recordAdminAudit } from "@/lib/admin-audit";
import { getEmailService, isEmailConfigured } from "@/lib/email/service";

export async function POST(request: Request) {
  try {
    enforceRateLimit(request.headers, "admin-test-email", 10, 60 * 60_000);
    const admin = await requireAdminSession();
    if (!isEmailConfigured()) throw new ApiError(400, "email_disabled");
    if (!admin.email) throw new ApiError(400, "no_email");

    const result = await getEmailService().sendTestEmail(admin.email);
    await recordAdminAudit({
      adminId: admin.id,
      adminEmail: admin.email,
      action: "test_email",
      emailSent: result.ok,
      reason: result.ok ? null : result.error?.slice(0, 300) ?? null,
    });
    return Response.json(
      { ok: result.ok, error: result.ok ? null : result.error ?? "unknown" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
