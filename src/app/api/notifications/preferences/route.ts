import { handleApiError, readJson, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { notificationPreferencesSchema } from "@/lib/validation";

export async function GET() {
  try {
    const user = await requireUser();
    const preferences = await prisma.user.findUnique({
      where: { id: user.id },
      select: { notifyContributorActivity: true, notifyReadingDecisions: true },
    });
    return Response.json(
      { preferences },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireUser();
    const data = await readJson(request, notificationPreferencesSchema);
    const preferences = await prisma.user.update({
      where: { id: user.id },
      data,
      select: { notifyContributorActivity: true, notifyReadingDecisions: true },
    });
    return Response.json({ preferences });
  } catch (error) {
    return handleApiError(error);
  }
}
