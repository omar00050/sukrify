import { ApiError, handleApiError, requireOwnedPatient, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { contributorDisplayName } from "@/lib/contributors";
import { notifyReadingDecision } from "@/lib/push";
import { emitPatientEvent } from "@/lib/socket-events";
import { readingInclude, toReadingDTO } from "@/lib/serializers";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string; readingId: string }> },
) {
  try {
    const user = await requireUser();
    const { id: patientId, readingId } = await context.params;
    await requireOwnedPatient(user.id, patientId);

    const existing = await prisma.reading.findFirst({
      where: { id: readingId, patientId },
      select: { id: true, externalStatus: true, addedById: true },
    });
    if (!existing) throw new ApiError(404, "not_found");
    if (existing.externalStatus !== "pending") throw new ApiError(400, "invalid_state");

    const updated = await prisma.reading.update({
      where: { id: readingId },
      data: { externalStatus: "approved" },
      include: readingInclude,
    });
    const dto = toReadingDTO(updated);

    await logActivity({
      patientId,
      actorId: user.id,
      actorName: contributorDisplayName({ name: user.name, email: user.email }),
      type: "reading_approved",
      data: { readingIds: [readingId], count: 1 },
    });
    await emitPatientEvent(patientId, {
      type: "readings:reviewed",
      status: "approved",
      readingIds: [readingId],
    });

    if (existing.addedById && existing.addedById !== user.id) {
      const patient = await prisma.patient.findUnique({
        where: { id: patientId },
        select: { displayName: true },
      });
      if (patient) {
        await notifyReadingDecision(existing.addedById, {
          patientName: patient.displayName,
          status: "approved",
          count: 1,
          profileUrl: `/profile/${patientId}`,
        });
      }
    }

    const proposedInsulinTypes = [
      ...new Map(
        updated.insulinDoses
          .filter((dose) => dose.insulinType.proposed)
          .map((dose) => [
            dose.insulinType.id,
            {
              id: dose.insulinType.id,
              name: dose.insulinType.name,
              kind: dose.insulinType.kind,
            },
          ]),
      ).values(),
    ];

    return Response.json({ reading: dto, proposedInsulinTypes });
  } catch (error) {
    return handleApiError(error);
  }
}
