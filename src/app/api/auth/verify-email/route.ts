import { z } from "zod";
import { prisma } from "@/lib/db";
import { ApiError, enforceRateLimit, handleApiError, readJson, requireUser } from "@/lib/api";
import { verifyOtp } from "@/lib/security/codes";
import { sendEmailSafe } from "@/lib/email/service";

const verifySchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, "invalid_code"),
});

export async function POST(request: Request) {
  try {
    enforceRateLimit(request.headers, "verify-email", 30, 15 * 60_000);
    const sessionUser = await requireUser();
    const { code } = await readJson(request, verifySchema);

    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, email: true, name: true, locale: true, emailVerified: true },
    });
    if (!user) throw new ApiError(404, "not_found");
    if (user.emailVerified) throw new ApiError(409, "already_verified");

    const result = await verifyOtp({
      userId: user.id,
      purpose: "verify_email",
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

    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: new Date() },
    });
    await sendEmailSafe((service) =>
      service.sendWelcome(user.email, { name: user.name, locale: user.locale }),
    );

    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
