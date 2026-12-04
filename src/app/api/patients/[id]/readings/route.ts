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
import { findDuplicateMatch } from "@/lib/glucose";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const patientId = (await context.params).id;
    const { patient, role } = await requirePatientAccess(user.id, patientId);
    if (role === "contributor" && !patient.contributionsEnabled) {
      throw new ApiError(403, "contributions_disabled");
    }
    const { readings } = await readJson(request, readingCreateSchema);

    const clientIds = readings
      .map((reading) => reading.clientId)
      .filter((value): value is string => Boolean(value));
    const replayedReadings = clientIds.length
      ? await prisma.reading.findMany({
          where: { patientId, clientId: { in: clientIds } },
          include: readingInclude,
        })
      : [];
    const replayedByClientId = new Map(
      replayedReadings
        .filter((reading) => reading.clientId)
        .map((reading) => [reading.clientId as string, reading]),
    );
    // A replayed client id is the same logical reading: return it, never create
    // it twice (offline outbox retries, lost responses, chunk resubmits).
    const pendingInputs = readings
      .map((reading, index) => ({ reading, index }))
      .filter(({ reading }) => !reading.clientId || !replayedByClientId.has(reading.clientId));

    // Duplicate detection runs server-side too so a retry that lost its client
    // id (or a second device) is surfaced instead of silently duplicated.
    const duplicateReports: Array<{
      clientId: string | null;
      index: number;
      kind: "exact" | "possible";
      existingId: string;
      existingValue: number;
      existingSpecial: string | null;
      existingMeasuredAt: string;
    }> = [];
    if (pendingInputs.length > 0) {
      const times = pendingInputs.map(
        ({ reading }) => new Date(reading.measuredAt).getTime(),
      );
      const nearby = await prisma.reading.findMany({
        where: {
          patientId,
          measuredAt: {
            gte: new Date(Math.min(...times) - 5 * 60_000),
            lte: new Date(Math.max(...times) + 5 * 60_000),
          },
        },
        select: { id: true, value: true, special: true, measuredAt: true },
      });
      for (const { reading: input, index } of pendingInputs) {
        const found = findDuplicateMatch(
          {
            value: input.value,
            special: (input.special ?? null) as "HI" | "LO" | null,
            measuredAt: new Date(input.measuredAt).toISOString(),
          },
          nearby.map((reading) => ({
            id: reading.id,
            value: reading.value,
            special: reading.special as "HI" | "LO" | null,
            measuredAt: reading.measuredAt.toISOString(),
          })),
        );
        if (found) {
          duplicateReports.push({
            clientId: input.clientId ?? null,
            index,
            kind: found.kind,
            existingId: found.match.id,
            existingValue: found.match.value,
            existingSpecial: found.match.special,
            existingMeasuredAt: found.match.measuredAt,
          });
        }
      }
    }

    if (pendingInputs.length === 0) {
      return Response.json({
        readings: readings.map((reading) =>
          toReadingDTO(replayedByClientId.get(reading.clientId as string)!),
        ),
        duplicates: [],
      });
    }

    const insulinTypeIds = [
      ...new Set(
        pendingInputs.flatMap(({ reading }) =>
          reading.insulinDoses.map((dose) => dose.insulinTypeId),
        ),
      ),
    ];
    if (insulinTypeIds.length > 0) {
      const validTypes = await prisma.insulinType.count({
        where: { patientId, archived: false, id: { in: insulinTypeIds } },
      });
      if (validTypes !== insulinTypeIds.length) throw new ApiError(400, "invalid_insulin_type");
    }

    const isExternal = role === "contributor";
    const created = await prisma.$transaction(
      pendingInputs.map(({ reading }) =>
        prisma.reading.create({
          data: {
            patientId,
            clientId: reading.clientId ?? null,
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
    const createdByClientId = new Map(
      created
        .filter((reading) => reading.clientId)
        .map((reading) => [reading.clientId as string, reading]),
    );
    const ordered: Array<(typeof created)[number]> = [];
    for (const input of readings) {
      if (input.clientId) {
        const replayed = replayedByClientId.get(input.clientId);
        if (replayed) {
          ordered.push(replayed);
          continue;
        }
      }
      const record = created.shift();
      if (record) {
        ordered.push(record);
        if (input.clientId) createdByClientId.set(input.clientId, record);
      }
    }
    const dtos = ordered.map(toReadingDTO);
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

    return Response.json(
      { readings: dtos, duplicates: duplicateReports },
      { status: replayedReadings.length > 0 ? 200 : 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
