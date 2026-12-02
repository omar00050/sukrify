import {
  ApiError,
  getRequestClientId,
  handleApiError,
  readJson,
  requireOwnedPatient,
  requireUser,
} from "@/lib/api";
import { prisma } from "@/lib/db";
import { emitPatientEvent } from "@/lib/socket-events";
import { readingInclude, toReadingDTO } from "@/lib/serializers";
import { readingInputSchema } from "@/lib/validation";

type RouteContext = { params: Promise<{ id: string; readingId: string }> };

async function getOwnedReading(userId: string, patientId: string, readingId: string) {
  await requireOwnedPatient(userId, patientId);
  const reading = await prisma.reading.findFirst({
    where: { id: readingId, patientId },
    select: {
      id: true,
      insulinDoses: { select: { insulinTypeId: true } },
    },
  });
  if (!reading) throw new ApiError(404, "not_found");
  return reading;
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
    const existing = await getOwnedReading(user.id, patientId, readingId);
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
    await emitPatientEvent(patientId, {
      type: "reading:updated",
      reading: dto,
      originClientId: getRequestClientId(request),
    });
    return Response.json({ reading: dto });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    const { id: patientId, readingId } = await context.params;
    await getOwnedReading(user.id, patientId, readingId);
    await prisma.reading.delete({ where: { id: readingId } });
    await emitPatientEvent(patientId, {
      type: "reading:deleted",
      readingId,
      originClientId: getRequestClientId(request),
    });
    return Response.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
