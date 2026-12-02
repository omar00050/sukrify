import { ApiError, handleApiError, requireOwnedPatient, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { contributorDisplayName } from "@/lib/contributors";
import { emitPatientEvent } from "@/lib/socket-events";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; contributorId: string }> },
) {
  try {
    const user = await requireUser();
    const { id: patientId, contributorId } = await context.params;
    await requireOwnedPatient(user.id, patientId);

    const contributor = await prisma.patientContributor.findFirst({
      where: { id: contributorId, patientId, removedAt: null },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
    if (!contributor) throw new ApiError(404, "not_found");

    await prisma.patientContributor.update({
      where: { id: contributor.id },
      data: { removedAt: new Date() },
    });

    await logActivity({
      patientId,
      actorId: user.id,
      actorName: contributorDisplayName({ name: user.name, email: user.email }),
      type: "contributor_removed",
      data: { contributorName: contributorDisplayName(contributor.user) },
    });
    await emitPatientEvent(patientId, {
      type: "contributor:removed",
      userId: contributor.userId,
    });
    await emitPatientEvent(patientId, { type: "contributors:changed" });

    return Response.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
