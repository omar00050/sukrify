import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { ApiError, enforceRateLimit, handleApiError, requireUser } from "@/lib/api";
import { isGoogleConfigured } from "@/lib/google-oauth";
import {
  GOOGLE_LINK_COOKIE,
  GOOGLE_LINK_COOKIE_MAX_AGE,
} from "@/lib/security/google-link-cookie";

export async function POST(request: Request) {
  try {
    enforceRateLimit(request.headers, "google-link", 10, 60 * 60_000);
    if (!isGoogleConfigured()) throw new ApiError(404, "not_found");
    const sessionUser = await requireUser();

    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, googleId: true },
    });
    if (!user) throw new ApiError(404, "not_found");
    if (user.googleId) throw new ApiError(409, "already_linked");

    const store = await cookies();
    store.set(GOOGLE_LINK_COOKIE, user.id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: GOOGLE_LINK_COOKIE_MAX_AGE,
    });
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
