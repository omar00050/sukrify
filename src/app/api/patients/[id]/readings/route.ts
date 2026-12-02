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
import { readingCreateSchema } from "@/lib/validation";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const patientId = (await context.params).id;
    await requireOwnedPatient(user.id, patientId);
    const { readings } = await readJson(request, readingCreateSchema);

    const insulinTypeIds = [
      ...new Set(readings.flatMap((reading) => reading.insulinDoses.map((dose) => dose.insulinTypeId))),
    ];
    if (insulinTypeIds.length > 0) {
      const validTypes = await prisma.insulinType.count({
        where: { patientId, archived: false, id: { in: insulinTypeIds } },
      });
      if (validTypes !== insulinTypeIds.length) throw new ApiError(400, "invalid_insulin_type");
    }

    const created = await prisma.$transaction(
      readings.map((reading) =>
        prisma.reading.create({
          data: {
            patientId,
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
        }),
      ),
    );

    const originClientId = getRequestClientId(request);
    const dtos = created.map(toReadingDTO);
    await Promise.allSettled(
      dtos.map((reading) =>
        emitPatientEvent(patientId, {
          type: "reading:created",
          reading,
          originClientId,
        }),
      ),
    );

    return Response.json({ readings: dtos }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
