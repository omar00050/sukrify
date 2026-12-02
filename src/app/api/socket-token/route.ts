import { handleApiError, requireUser } from "@/lib/api";
import { createSocketToken } from "@/lib/socket-auth";

export async function GET() {
  try {
    const user = await requireUser();
    const token = await createSocketToken(user.id);
    return Response.json({ token }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
