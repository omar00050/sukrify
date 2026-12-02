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
import { contributorDisplayName } from "@/lib/contributors";
import { sendPushToUser } from "@/lib/push";
import { externalReadingAddedMessage } from "@/lib/push-messages";
import { emitPatientEvent } from "@/lib/socket-events";
import { readingInclude, toReadingDTO } from "@/lib/serializers";
import { readingCreateSchema } from "@/lib/validation";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const patientId = (await context.params).id;
    const { patient, role } = await requirePatientAccess(user.id, patientId);
    if (role === "contributor" && !patient.contributionsEnabled) {
      throw new ApiError(403, "contributions_disabled");
    }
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

    const isExternal = role === "contributor";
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
            addedById: user.id,
            externalStatus: isExternal ? "pending" : null,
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

    if (isExternal) {
      const actorName = contributorDisplayName({
        name: user.name,
        email: user.email,
      });
      await Promise.all(
        created.map((reading) =>
          logActivity({
            patientId,
            actorId: user.id,
            actorName,
            type: "reading_added",
            data: {
              readingId: reading.id,
              value: reading.value,
              special: reading.special as "HI" | "LO" | null,
              measuredAt: reading.measuredAt.toISOString(),
            },
          }),
        ),
      );

      const owner = await prisma.user.findUnique({
        where: { id: patient.ownerId },
        select: {
          locale: true,
          notifyContributorActivity: true,
        },
      });
      if (owner?.notifyContributorActivity) {
        const first = created[0];
        const patientRecord = await prisma.patient.findUnique({
          where: { id: patientId },
          select: { displayName: true, preferredUnit: true },
        });
        if (patientRecord) {
          await sendPushToUser(
            patient.ownerId,
            externalReadingAddedMessage({
              locale: owner.locale,
              patientName: patientRecord.displayName,
              actorName,
              count: created.length,
              value: created.length === 1 ? first?.value : undefined,
              special: created.length === 1 ? (first?.special as "HI" | "LO" | null) : null,
              unit: patientRecord.preferredUnit,
              profileUrl: `/profile/${patientId}?pending=1`,
            }),
          );
        }
      }
    }

    return Response.json({ readings: dtos }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
