import { auth } from "@/lib/auth";
import { isAdminEmail } from "@/lib/admin";
import { ApiError, handleApiError } from "@/lib/api";
import { deleteAllSamples, sampleCounts } from "@/lib/ocr/sample-store";

export const runtime = "nodejs";

async function requireAdmin() {
  const session = await auth();
  if (!session?.user?.email || !isAdminEmail(session.user.email)) {
    throw new ApiError(403, "forbidden");
  }
}

export async function GET() {
  try {
    await requireAdmin();
    const counts = await sampleCounts();
    return Response.json(
      { total: counts?.total ?? 0, corrected: counts?.corrected ?? 0, available: counts !== null },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE() {
  try {
    await requireAdmin();
    const deleted = await deleteAllSamples();
    return Response.json({ deleted: deleted ?? 0 });
  } catch (error) {
    return handleApiError(error);
  }
}
