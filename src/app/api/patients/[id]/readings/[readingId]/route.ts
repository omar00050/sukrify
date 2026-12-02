import {
  ApiError,
  getRequestClientId,
  handleApiError,
  readJson,
  requirePatientAccess,
  requireUser,
} from "@/lib/api";
import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { canEditReading } from "@/lib/access";
import { contributorDisplayName } from "@/lib/contributors";
import type { ActivityReadingSnapshot } from "@/types/domain";
import { sendPushToUser } from "@/lib/push";
import { externalReadingChangedMessage } from "@/lib/push-messages";
import { emitPatientEvent } from "@/lib/socket-events";
import { readingInclude, toReadingDTO } from "@/lib/serializers";
import { readingInputSchema } from "@/lib/validation";

type RouteContext = { params: Promise<{ id: string; readingId: string }> };

function snapshot(reading: {
  value: number;
  special: string | null;
  measuredAt: Date;
  context: string | null;
  note: string | null;
}): ActivityReadingSnapshot {
  return {
    value: reading.value,
    special: reading.special as ActivityReadingSnapshot["special"],
    measuredAt: reading.measuredAt.toISOString(),
    context: reading.context as ActivityReadingSnapshot["context"],
    note: reading.note,
  };
}

async function getAccessibleReading(
  user: { id: string; name?: string | null; email?: string | null },
  patientId: string,
  readingId: string,
) {
  const access = await requirePatientAccess(user.id, patientId);
  const reading = await prisma.reading.findFirst({
    where: { id: readingId, patientId },
    include: readingInclude,
  });
  if (!reading) throw new ApiError(404, "not_found");
  if (!canEditReading(access.role, user.id, reading)) {
    throw new ApiError(403, "forbidden");
  }
  return { ...access, reading };
}

async function verifyInsulinTypes(
  patientId: string,
  doses: Array<{ insulinTypeId: string }>,
  allowedArchivedTypeIds: Set<string>,
) {
  const ids = [...new Set(doses.map((dose) => dose.insulinTypeId))];
  if (ids.length === 0) return;
  const types = await prisma.insulinType.findMany({
    where: { patientId, id: { in: ids } },
    select: { id: true, archived: true },
  });
  if (types.length !== ids.length) throw new ApiError(400, "invalid_insulin_type");
  if (types.some((type) => type.archived && !allowedArchivedTypeIds.has(type.id))) {
    throw new ApiError(400, "invalid_insulin_type");
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    const { id: patientId, readingId } = await context.params;
    const { patient, role, reading: existing } = await getAccessibleReading(
      user,
      patientId,
      readingId,
    );
    const reading = await readJson(request, readingInputSchema);
    const allowedArchivedTypeIds = new Set(
      existing.insulinDoses.map((dose) => dose.insulinTypeId),
    );
    await verifyInsulinTypes(patientId, reading.insulinDoses, allowedArchivedTypeIds);

    const updated = await prisma.$transaction(async (tx) => {
      await tx.insulinDose.deleteMany({ where: { readingId } });
      return tx.reading.update({
        where: { id: readingId },
        data: {
          value: reading.value,
          special: reading.special ?? null,
          measuredAt: reading.measuredAt,
          context: reading.context ?? null,
          note: reading.note,
          source: reading.source,
          insulinDoses: {
            create: reading.insulinDoses.map((dose) => ({
              insulinTypeId: dose.insulinTypeId,
              units: dose.units,
            })),
          },
        },
        include: readingInclude,
      });
    });

    const dto = toReadingDTO(updated);
    const actorName = contributorDisplayName({ name: user.name, email: user.email });

    if (existing.externalStatus) {
      await logActivity({
        patientId,
        actorId: user.id,
        actorName,
        type: "reading_edited",
        data: {
          readingId,
          before: snapshot(existing),
          after: snapshot(updated),
        },
      });
    }

    await emitPatientEvent(patientId, {
      type: "reading:updated",
      reading: dto,
      originClientId: getRequestClientId(request),
    });

    if (role === "contributor") {
      const owner = await prisma.user.findUnique({
        where: { id: patient.ownerId },
        select: { locale: true, notifyContributorActivity: true },
      });
      const patientRecord = await prisma.patient.findUnique({
        where: { id: patientId },
        select: { displayName: true },
      });
      if (owner?.notifyContributorActivity && patientRecord) {
        await sendPushToUser(
          patient.ownerId,
          externalReadingChangedMessage({
            locale: owner.locale,
            patientName: patientRecord.displayName,
            actorName,
            action: "edited",
            profileUrl: `/profile/${patientId}?pending=1`,
          }),
        );
      }
    }

    return Response.json({ reading: dto });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    const { id: patientId, readingId } = await context.params;
    const { patient, role, reading } = await getAccessibleReading(user, patientId, readingId);
    const dto = toReadingDTO(reading);

    await prisma.reading.delete({ where: { id: readingId } });

    if (reading.externalStatus) {
      await logActivity({
        patientId,
        actorId: user.id,
        actorName: contributorDisplayName({ name: user.name, email: user.email }),
        type: "reading_deleted",
        data: {
          readingId,
          value: reading.value,
          special: reading.special as "HI" | "LO" | null,
          measuredAt: reading.measuredAt.toISOString(),
        },
      });
    }

    await emitPatientEvent(patientId, {
      type: "reading:deleted",
      readingId,
      reading: dto,
      originClientId: getRequestClientId(request),
    });

    if (role === "contributor") {
      const owner = await prisma.user.findUnique({
        where: { id: patient.ownerId },
        select: { locale: true, notifyContributorActivity: true },
      });
      const patientRecord = await prisma.patient.findUnique({
        where: { id: patientId },
        select: { displayName: true },
      });
      if (owner?.notifyContributorActivity && patientRecord) {
        await sendPushToUser(
          patient.ownerId,
          externalReadingChangedMessage({
            locale: owner.locale,
            patientName: patientRecord.displayName,
            actorName: contributorDisplayName({ name: user.name, email: user.email }),
            action: "deleted",
            profileUrl: `/profile/${patientId}?pending=1`,
          }),
        );
      }
    }

    return Response.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
