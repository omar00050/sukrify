import { enforceRateLimit, handleApiError, requireUser } from "@/lib/api";
import { revokeAllUserSessions } from "@/lib/security/session-registry";

export async function POST(request: Request) {
  try {
    enforceRateLimit(request.headers, "sign-out-all", 10, 60 * 60_000);
    const sessionUser = await requireUser();
    await revokeAllUserSessions(sessionUser.id);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
