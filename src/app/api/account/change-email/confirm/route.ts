import { z } from "zod";
import { prisma } from "@/lib/db";
import { ApiError, enforceRateLimit, handleApiError, readJson, requireUser } from "@/lib/api";
import { emailSchema } from "@/lib/validation";
import { sendEmailSafe } from "@/lib/email/service";
import { verifyOtp } from "@/lib/security/codes";
import { revokeOtherUserSessions } from "@/lib/security/session-registry";

const confirmSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, "invalid_code"),
});

export async function POST(request: Request) {
  try {
    enforceRateLimit(request.headers, "change-email-confirm", 20, 15 * 60_000);
    const sessionUser = await requireUser();
    const { code } = await readJson(request, confirmSchema);

    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, email: true, name: true, locale: true },
    });
    if (!user) throw new ApiError(404, "not_found");

    const result = await verifyOtp({
      userId: user.id,
      purpose: "change_email",
      code,
    });
    if (!result.ok) {
      const codeMap = {
        invalid: [400, "invalid_code"],
        expired: [410, "code_expired"],
        too_many_attempts: [429, "too_many_attempts"],
      } as const;
      const [status, error] = codeMap[result.reason];
      throw new ApiError(status, error);
    }

    const newEmail = emailSchema.parse(result.target ?? result.email);
    const taken = await prisma.user.findFirst({
      where: { email: newEmail, id: { not: user.id } },
      select: { id: true },
    });
    if (taken) throw new ApiError(409, "email_unavailable");

    const oldEmail = user.email;
    await prisma.user.update({
      where: { id: user.id },
      data: { email: newEmail, emailVerified: new Date() },
    });
    await revokeOtherUserSessions(user.id, sessionUser.sessionId || null);
    await sendEmailSafe((service) =>
      service.sendEmailChangedNotice(oldEmail, {
        newEmail,
        name: user.name,
        locale: user.locale,
      }),
    );

    return Response.json(
      { ok: true, email: newEmail },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
