import { handleApiError, requireOwnedPatient, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { contributorDisplayName } from "@/lib/contributors";
import { notifyReadingDecision } from "@/lib/push";
import { emitPatientEvent } from "@/lib/socket-events";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    const { id: patientId } = await context.params;
    await requireOwnedPatient(user.id, patientId);

    const pending = await prisma.reading.findMany({
      where: { patientId, externalStatus: "pending" },
      select: { id: true, addedById: true },
    });
    if (pending.length === 0) return Response.json({ approved: 0 });

    await prisma.reading.updateMany({
      where: { patientId, externalStatus: "pending" },
      data: { externalStatus: "approved" },
    });

    const readingIds = pending.map((reading) => reading.id);
    await logActivity({
      patientId,
      actorId: user.id,
      actorName: contributorDisplayName({ name: user.name, email: user.email }),
      type: "reading_approved",
      data: { readingIds, count: readingIds.length },
    });
    await emitPatientEvent(patientId, {
      type: "readings:reviewed",
      status: "approved",
      readingIds,
    });

    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
      select: { displayName: true },
    });
    if (patient) {
      const counts = new Map<string, number>();
      for (const reading of pending) {
        if (!reading.addedById || reading.addedById === user.id) continue;
        counts.set(reading.addedById, (counts.get(reading.addedById) ?? 0) + 1);
      }
      await Promise.all(
        [...counts.entries()].map(([contributorId, count]) =>
          notifyReadingDecision(contributorId, {
            patientName: patient.displayName,
            status: "approved",
            count,
            profileUrl: `/profile/${patientId}`,
          }),
        ),
      );
    }

    return Response.json({ approved: readingIds.length });
  } catch (error) {
    return handleApiError(error);
  }
}
