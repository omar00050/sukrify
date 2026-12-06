import { prisma } from "@/lib/db";
import { ApiError, enforceRateLimit, handleApiError, requireUser } from "@/lib/api";
import { canUnlinkGoogle } from "@/lib/security/session";

export async function POST(request: Request) {
  try {
    enforceRateLimit(request.headers, "google-unlink", 10, 60 * 60_000);
    const sessionUser = await requireUser();
    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, googleId: true, hasPassword: true },
    });
    if (!user) throw new ApiError(404, "not_found");
    if (!user.googleId) throw new ApiError(409, "not_linked");
    if (!canUnlinkGoogle({ hasPassword: user.hasPassword })) {
      throw new ApiError(409, "last_sign_in_method");
    }
    await prisma.user.update({ where: { id: user.id }, data: { googleId: null } });
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
