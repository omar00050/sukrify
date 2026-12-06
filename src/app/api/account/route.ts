import bcrypt from "bcryptjs";
import { z } from "zod";
import { ApiError, enforceRateLimit, handleApiError, readJson, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { isEmailConfigured } from "@/lib/email/service";
import { verifyOtp } from "@/lib/security/codes";

const deleteSchema = z.object({
  password: z.string().min(1).max(72).optional(),
  otp: z.string().trim().regex(/^\d{6}$/).optional(),
});

export async function DELETE(request: Request) {
  try {
    enforceRateLimit(request.headers, "account-delete", 10, 60 * 60_000);
    const sessionUser = await requireUser();
    const body = await readJson(request, deleteSchema);
    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, passwordHash: true, hasPassword: true },
    });
    if (!user) throw new ApiError(404, "not_found");

    if (isEmailConfigured()) {
      if (!body.otp) throw new ApiError(400, "otp_required");
      const result = await verifyOtp({
        userId: user.id,
        purpose: "delete_account",
        code: body.otp,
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
    } else {
      if (!body.password) throw new ApiError(400, "password_required");
      if (!user.hasPassword) throw new ApiError(409, "password_not_set");
      const valid = await bcrypt.compare(body.password, user.passwordHash);
      if (!valid) throw new ApiError(403, "invalid_password");
    }

    await prisma.user.delete({ where: { id: user.id } });
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
