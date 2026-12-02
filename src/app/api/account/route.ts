import bcrypt from "bcryptjs";
import { ApiError, enforceRateLimit, handleApiError, readJson, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { deleteAccountSchema } from "@/lib/validation";

export async function DELETE(request: Request) {
  try {
    enforceRateLimit(request.headers, "account-delete", 5, 60 * 60_000);
    const sessionUser = await requireUser();
    const { password } = await readJson(request, deleteAccountSchema);
    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, passwordHash: true },
    });
    if (!user) throw new ApiError(404, "not_found");

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) throw new ApiError(403, "invalid_password");

    await prisma.user.delete({ where: { id: user.id } });
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
