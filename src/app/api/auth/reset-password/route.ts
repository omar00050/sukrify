import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { ApiError, enforceRateLimit, handleApiError, readJson } from "@/lib/api";
import { passwordSchema } from "@/lib/validation";
import { hashResetToken, isResetTokenUsable } from "@/lib/security/reset-tokens";
import { sendEmailSafe } from "@/lib/email/service";

const resetSchema = z.object({
  token: z.string().trim().min(20).max(200),
  password: passwordSchema,
});

export async function POST(request: Request) {
  try {
    enforceRateLimit(request.headers, "reset-password", 10, 60 * 60_000);
    const data = await readJson(request, resetSchema);

    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashResetToken(data.token) },
      select: {
        id: true,
        userId: true,
        usedAt: true,
        expiresAt: true,
        user: {
          select: { id: true, email: true, name: true, locale: true },
        },
      },
    });
    if (!record || !isResetTokenUsable(record)) {
      throw new ApiError(400, "invalid_token");
    }

    const passwordHash = await bcrypt.hash(data.password, 12);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: record.userId },
        data: {
          passwordHash,
          hasPassword: true,
          sessionVersion: { increment: 1 },
        },
      }),
      prisma.userSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      prisma.passwordResetToken.deleteMany({
        where: { userId: record.userId, id: { not: record.id }, usedAt: null },
      }),
    ]);

    await sendEmailSafe((service) =>
      service.sendPasswordChanged(record.user.email, {
        name: record.user.name,
        locale: record.user.locale,
      }),
    );

    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
