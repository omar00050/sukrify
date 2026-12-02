import {
  ApiError,
  handleApiError,
  readJson,
  requireOwnedPatient,
  requireUser,
} from "@/lib/api";
import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { contributorDisplayName } from "@/lib/contributors";
import { notifyReadingDecision } from "@/lib/push";
import { emitPatientEvent } from "@/lib/socket-events";
import { readingInclude, toReadingDTO } from "@/lib/serializers";
import { rejectReadingSchema } from "@/lib/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; readingId: string }> },
) {
  try {
    const user = await requireUser();
    const { id: patientId, readingId } = await context.params;
    await requireOwnedPatient(user.id, patientId);
    const { mode } = await readJson(request, rejectReadingSchema);

    const existing = await prisma.reading.findFirst({
      where: { id: readingId, patientId },
      include: readingInclude,
    });
    if (!existing) throw new ApiError(404, "not_found");
    if (existing.externalStatus !== "pending") throw new ApiError(400, "invalid_state");
    const dto = toReadingDTO(existing);

    if (mode === "delete") {
      await prisma.reading.delete({ where: { id: readingId } });
    } else {
      await prisma.reading.update({
        where: { id: readingId },
        data: { externalStatus: "rejected" },
      });
    }

    await logActivity({
      patientId,
      actorId: user.id,
      actorName: contributorDisplayName({ name: user.name, email: user.email }),
      type: "reading_rejected",
      data: { readingIds: [readingId], count: 1, deleted: mode === "delete" },
    });
    await emitPatientEvent(patientId, {
      type: "readings:reviewed",
      status: "rejected",
      readingIds: [readingId],
    });
    if (mode === "delete") {
      await emitPatientEvent(patientId, {
        type: "reading:deleted",
        readingId,
        reading: dto,
        originClientId: null,
      });
    }

    if (existing.addedById && existing.addedById !== user.id) {
      const patient = await prisma.patient.findUnique({
        where: { id: patientId },
        select: { displayName: true },
      });
      if (patient) {
        await notifyReadingDecision(existing.addedById, {
          patientName: patient.displayName,
          status: "rejected",
          count: 1,
          profileUrl: `/profile/${patientId}`,
        });
      }
    }

    return Response.json({ ok: true, deleted: mode === "delete" });
  } catch (error) {
    return handleApiError(error);
  }
}
