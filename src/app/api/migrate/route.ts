import { ApiError, enforceRateLimit, handleApiError, readJson, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { normalizeReadingValue } from "@/lib/glucose";
import { migrationSchema } from "@/lib/validation";

function minuteKey(value: number, special: "HI" | "LO" | null | undefined, date: Date) {
  return `${normalizeReadingValue(value, special)}|${Math.floor(date.getTime() / 60_000)}`;
}

export async function POST(request: Request) {
  try {
    enforceRateLimit(request.headers, "migrate", 5, 60 * 60_000);
    const user = await requireUser();
    const payload = await readJson(request, migrationSchema, 2_000_000);
    const totalReadings = payload.patients.reduce((sum, patient) => sum + patient.readings.length, 0);
    if (totalReadings > 5000) throw new ApiError(400, "too_many_readings");

    const summary = await prisma.$transaction(
      async (tx) => {
        let patientsCreated = 0;
        let patientsMatched = 0;
        let readingsCreated = 0;
        let duplicatesSkipped = 0;

        for (const localPatient of payload.patients) {
          let target = await tx.patient.findFirst({
            where: {
              ownerId: user.id,
              fullName: localPatient.fullName,
              displayName: localPatient.displayName,
            },
            include: { insulinTypes: true },
          });

          if (target) {
            patientsMatched += 1;
          } else {
            target = await tx.patient.create({
              data: {
                ownerId: user.id,
                fullName: localPatient.fullName,
                displayName: localPatient.displayName,
                birthYear: localPatient.birthYear ?? null,
                diabetesType: localPatient.diabetesType ?? null,
                preferredUnit: localPatient.preferredUnit,
                timezone: localPatient.timezone,
                dateFormat: localPatient.dateFormat,
                isPublic: false,
              },
              include: { insulinTypes: true },
            });
            patientsCreated += 1;
          }

          const typeMap = new Map<string, string>();
          for (const existingType of target.insulinTypes) {
            const duplicateLocal = localPatient.insulinTypes.find(
              (type) => type.name.toLowerCase() === existingType.name.toLowerCase(),
            );
            if (duplicateLocal) typeMap.set(duplicateLocal.id, existingType.id);
          }

          for (const localType of localPatient.insulinTypes) {
            if (typeMap.has(localType.id)) continue;
            const createdType = await tx.insulinType.create({
              data: {
                patientId: target.id,
                name: localType.name,
                kind: localType.kind,
                archived: localType.archived,
              },
            });
            typeMap.set(localType.id, createdType.id);
          }

          const existingReadings = await tx.reading.findMany({
            where: { patientId: target.id },
            select: { value: true, special: true, measuredAt: true },
          });
          const seen = new Set(
            existingReadings.map((reading) =>
              minuteKey(
                reading.value,
                reading.special as "HI" | "LO" | null,
                reading.measuredAt,
              ),
            ),
          );

          for (const localReading of localPatient.readings) {
            const key = minuteKey(
              localReading.value,
              localReading.special,
              localReading.measuredAt,
            );
            if (seen.has(key)) {
              duplicatesSkipped += 1;
              continue;
            }
            seen.add(key);

            const doses = [];
            for (const dose of localReading.insulinDoses) {
              const insulinTypeId = typeMap.get(dose.insulinTypeId);
              if (!insulinTypeId) throw new ApiError(400, "invalid_insulin_type");
              doses.push({ insulinTypeId, units: dose.units });
            }

            await tx.reading.create({
              data: {
                patientId: target.id,
                value: normalizeReadingValue(localReading.value, localReading.special),
                special: localReading.special ?? null,
                measuredAt: localReading.measuredAt,
                context: localReading.context ?? null,
                note: localReading.note?.trim() || null,
                source: localReading.source,
                insulinDoses: { create: doses },
              },
            });
            readingsCreated += 1;
          }
        }

        return {
          patientsCreated,
          patientsMatched,
          readingsCreated,
          duplicatesSkipped,
        };
      },
      { timeout: 30_000, maxWait: 8_000 },
    );

    return Response.json({ summary });
  } catch (error) {
    return handleApiError(error);
  }
}
