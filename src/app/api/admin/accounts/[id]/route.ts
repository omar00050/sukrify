import { z } from "zod";
import { prisma } from "@/lib/db";
import { ApiError, handleApiError, readJson } from "@/lib/api";
import { requireAdminSession } from "@/lib/admin-guard";
import { recordAdminAudit } from "@/lib/admin-audit";
import { isEmailConfigured, sendEmailSafe } from "@/lib/email/service";
import { issueOtp, verifyOtp } from "@/lib/security/codes";
import { generateResetToken, hashResetToken, RESET_TOKEN_TTL_MS } from "@/lib/security/reset-tokens";
import { getSiteUrl } from "@/lib/seo";
import { emailSchema } from "@/lib/validation";

const REASON_CODES = ["abuse", "owner_request", "suspicious", "other"] as const;

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("suspend"),
    reasonCode: z.enum(REASON_CODES),
    reasonText: z.string().trim().max(500).optional(),
    notify: z.boolean().default(true),
  }),
  z.object({ action: z.literal("unsuspend"), notify: z.boolean().default(true) }),
  z.object({ action: z.literal("resend_verification"), notify: z.boolean().default(true) }),
  z.object({ action: z.literal("manual_verify"), notify: z.boolean().default(true) }),
  z.object({ action: z.literal("password_reset") }),
]);

const deleteSchema = z.object({
  confirmEmail: emailSchema,
  otp: z.string().trim().regex(/^\d{6}$/),
  notify: z.boolean().default(true),
});

const REASON_LABELS: Record<(typeof REASON_CODES)[number], string> = {
  abuse: "abuse/misuse",
  owner_request: "owner's request",
  suspicious: "suspicious activity",
  other: "other",
};

function reasonLine(code: (typeof REASON_CODES)[number], text?: string): string {
  const base = REASON_LABELS[code];
  return text ? `${base}: ${text}` : base;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdminSession();
    const { id } = await params;
    const body = await readJson(request, actionSchema);
    const target = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        name: true,
        locale: true,
        emailVerified: true,
        suspendedAt: true,
      },
    });
    if (!target) throw new ApiError(404, "not_found");
    const adminEmail = admin.email ?? "";
    const baseAudit = {
      adminId: admin.id,
      adminEmail,
      targetUserId: target.id,
      targetEmail: target.email,
    };

    if (body.action === "suspend") {
      if (target.suspendedAt) throw new ApiError(409, "already_suspended");
      if (body.reasonCode === "other" && !body.reasonText) {
        throw new ApiError(400, "reason_required");
      }
      const reason = reasonLine(body.reasonCode, body.reasonText);
      const now = new Date();
      await prisma.$transaction([
        prisma.user.update({
          where: { id: target.id },
          data: {
            suspendedAt: now,
            suspensionReason: reason,
            sessionVersion: { increment: 1 },
          },
        }),
        prisma.userSession.updateMany({
          where: { userId: target.id, revokedAt: null },
          data: { revokedAt: now },
        }),
        prisma.patient.updateMany({
          where: { ownerId: target.id, isPublic: true },
          data: { isPublic: false, hiddenBySuspension: true },
        }),
      ]);
      let emailSent = false;
      if (body.notify) {
        const result = await sendEmailSafe((service) =>
          service.sendAccountSuspended(target.email, {
            name: target.name,
            locale: target.locale,
          }),
        );
        emailSent = result.ok;
      }
      await recordAdminAudit({
        ...baseAudit,
        action: "suspend",
        reason,
        emailSent,
      });
      return Response.json({ ok: true, emailSent }, { headers: { "Cache-Control": "no-store" } });
    }

    if (body.action === "unsuspend") {
      if (!target.suspendedAt) throw new ApiError(409, "not_suspended");
      await prisma.$transaction([
        prisma.user.update({
          where: { id: target.id },
          data: { suspendedAt: null, suspensionReason: null },
        }),
        prisma.patient.updateMany({
          where: { ownerId: target.id, hiddenBySuspension: true },
          data: { isPublic: true, hiddenBySuspension: false },
        }),
      ]);
      let emailSent = false;
      if (body.notify) {
        const result = await sendEmailSafe((service) =>
          service.sendAccountUnsuspended(target.email, {
            name: target.name,
            locale: target.locale,
          }),
        );
        emailSent = result.ok;
      }
      await recordAdminAudit({ ...baseAudit, action: "unsuspend", emailSent });
      return Response.json({ ok: true, emailSent }, { headers: { "Cache-Control": "no-store" } });
    }

    if (body.action === "resend_verification") {
      if (target.emailVerified) throw new ApiError(409, "already_verified");
      if (!isEmailConfigured()) throw new ApiError(400, "email_disabled");
      if (!body.notify) {
        await recordAdminAudit({
          ...baseAudit,
          action: "resend_verification",
          reason: "admin chose not to send an email",
          emailSent: false,
        });
        return Response.json({ ok: true, emailSent: false }, { headers: { "Cache-Control": "no-store" } });
      }
      const otp = await issueOtp({
        userId: target.id,
        purpose: "verify_email",
        email: target.email,
      });
      if (!otp.ok) throw new ApiError(429, "cooldown", otp.retryAfterSeconds);
      const result = await sendEmailSafe((service) =>
        service.sendVerificationOtp(target.email, {
          code: otp.code,
          name: target.name,
          locale: target.locale,
        }),
      );
      await recordAdminAudit({
        ...baseAudit,
        action: "resend_verification",
        emailSent: result.ok,
      });
      return Response.json(
        { ok: true, emailSent: result.ok },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (body.action === "manual_verify") {
      if (target.emailVerified) throw new ApiError(409, "already_verified");
      await prisma.user.update({
        where: { id: target.id },
        data: { emailVerified: new Date() },
      });
      let emailSent = false;
      if (body.notify) {
        const result = await sendEmailSafe((service) =>
          service.sendManualVerification(target.email, {
            name: target.name,
            locale: target.locale,
          }),
        );
        emailSent = result.ok;
      }
      await recordAdminAudit({ ...baseAudit, action: "manual_verify", emailSent });
      return Response.json({ ok: true, emailSent }, { headers: { "Cache-Control": "no-store" } });
    }

    // password_reset: always sends its link.
    if (!isEmailConfigured()) throw new ApiError(400, "email_disabled");
    const token = generateResetToken();
    await prisma.passwordResetToken.deleteMany({
      where: { userId: target.id, usedAt: null },
    });
    await prisma.passwordResetToken.create({
      data: {
        userId: target.id,
        tokenHash: hashResetToken(token),
        expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
      },
    });
    const resetUrl = `${getSiteUrl()}/${target.locale === "en" ? "en" : "ar"}/reset-password?token=${encodeURIComponent(token)}`;
    const result = await sendEmailSafe((service) =>
      service.sendPasswordReset(target.email, {
        resetUrl,
        name: target.name,
        locale: target.locale,
      }),
    );
    await recordAdminAudit({ ...baseAudit, action: "password_reset", emailSent: result.ok });
    if (!result.ok) throw new ApiError(502, "email_failed");
    return Response.json({ ok: true, emailSent: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdminSession();
    const { id } = await params;
    const body = await readJson(request, deleteSchema);
    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, locale: true },
    });
    if (!target) throw new ApiError(404, "not_found");
    if (body.confirmEmail !== target.email) throw new ApiError(400, "email_mismatch");

    const otp = await verifyOtp({
      userId: admin.id,
      purpose: "admin_delete_account",
      code: body.otp,
    });
    if (!otp.ok) {
      const codeMap = {
        invalid: [400, "invalid_code"],
        expired: [410, "code_expired"],
        too_many_attempts: [429, "too_many_attempts"],
      } as const;
      const [status, error] = codeMap[otp.reason];
      throw new ApiError(status, error);
    }
    if (otp.target !== target.id) throw new ApiError(400, "otp_target_mismatch");

    let emailSent = false;
    if (body.notify) {
      const locale = target.locale === "en" ? "en" : "ar";
      const result = await sendEmailSafe((service) =>
        service.sendGenericNotification(target.email, {
          title: locale === "ar" ? "تم حذف حسابك" : "Your account was deleted",
          message:
            locale === "ar"
              ? "تم حذف حسابك من سُكريفاي بواسطة الإدارة. إذا كان لديك استفسار، تواصل مع الدعم."
              : "Your Sukrify account was deleted by the administration. If you have questions, contact support.",
          locale,
        }),
      );
      emailSent = result.ok;
    }

    await prisma.user.delete({ where: { id: target.id } });
    await recordAdminAudit({
      adminId: admin.id,
      adminEmail: admin.email ?? "",
      action: "delete",
      targetUserId: target.id,
      targetEmail: target.email,
      emailSent,
    });
    return Response.json({ ok: true, emailSent }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
