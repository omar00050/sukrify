import { prisma } from "@/lib/db";

export type AdminAction =
  | "suspend"
  | "unsuspend"
  | "resend_verification"
  | "manual_verify"
  | "password_reset"
  | "delete"
  | "test_email";

export async function recordAdminAudit(input: {
  adminId: string;
  adminEmail: string;
  action: AdminAction;
  reason?: string | null;
  targetUserId?: string | null;
  targetEmail?: string | null;
  emailSent: boolean;
}): Promise<void> {
  await prisma.adminAuditLog
    .create({
      data: {
        adminId: input.adminId,
        adminEmail: input.adminEmail,
        action: input.action,
        reason: input.reason ?? null,
        targetUserId: input.targetUserId ?? null,
        targetEmail: input.targetEmail ?? null,
        emailSent: input.emailSent,
      },
    })
    .catch(() => undefined);
}
