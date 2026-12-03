import { ApiError, enforceRateLimit, handleApiError, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";

const CSV_HEADERS = [
  "accountEmail",
  "accountName",
  "accountLocale",
  "accountCreatedAt",
  "patientId",
  "fullName",
  "displayName",
  "birthYear",
  "diabetesType",
  "preferredUnit",
  "timezone",
  "dateFormat",
  "isPublic",
  "insulinTypes",
  "readingId",
  "measuredAt",
  "value",
  "special",
  "context",
  "source",
  "note",
  "insulinDoses",
];

function csvCell(value: unknown): string {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function csvRow(values: unknown[]): string {
  return values.map(csvCell).join(",");
}

export async function GET(request: Request) {
  try {
    enforceRateLimit(request.headers, "account-export", 12, 60 * 60_000);
    const sessionUser = await requireUser();
    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: {
        email: true,
        name: true,
        locale: true,
        createdAt: true,
        patients: {
          orderBy: { createdAt: "asc" },
          include: {
            insulinTypes: { orderBy: { createdAt: "asc" } },
            readings: {
              orderBy: { measuredAt: "asc" },
              include: {
                insulinDoses: {
                  include: {
                    insulinType: { select: { id: true, name: true, kind: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!user) throw new ApiError(404, "not_found");

    const format = new URL(request.url).searchParams.get("format") === "csv" ? "csv" : "json";
    const exportedAt = new Date();
    const dateLabel = exportedAt.toISOString().slice(0, 10);

    if (format === "json") {
      const payload = {
        app: "Sukrify",
        exportedAt: exportedAt.toISOString(),
        account: {
          email: user.email,
          name: user.name,
          locale: user.locale,
          createdAt: user.createdAt.toISOString(),
        },
        patients: user.patients.map((patient) => ({
          id: patient.id,
          fullName: patient.fullName,
          displayName: patient.displayName,
          birthYear: patient.birthYear,
          diabetesType: patient.diabetesType,
          preferredUnit: patient.preferredUnit,
          timezone: patient.timezone,
          dateFormat: patient.dateFormat,
          isPublic: patient.isPublic,
          createdAt: patient.createdAt.toISOString(),
          updatedAt: patient.updatedAt.toISOString(),
          insulinTypes: patient.insulinTypes.map((type) => ({
            id: type.id,
            name: type.name,
            kind: type.kind,
            archived: type.archived,
            createdAt: type.createdAt.toISOString(),
          })),
          readings: patient.readings.map((reading) => ({
            id: reading.id,
            value: reading.value,
            special: reading.special,
            measuredAt: reading.measuredAt.toISOString(),
            context: reading.context,
            note: reading.note,
            source: reading.source,
            createdAt: reading.createdAt.toISOString(),
            updatedAt: reading.updatedAt.toISOString(),
            insulinDoses: reading.insulinDoses.map((dose) => ({
              units: dose.units,
              insulinType: dose.insulinType,
            })),
          })),
        })),
      };

      return new Response(JSON.stringify(payload, null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="sukrify-export-${dateLabel}.json"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const rows: string[] = [csvRow(CSV_HEADERS)];
    const accountCells = [
      user.email,
      user.name,
      user.locale,
      user.createdAt.toISOString(),
    ];
    for (const patient of user.patients) {
      const insulinTypes = JSON.stringify(
        patient.insulinTypes.map((type) => ({
          name: type.name,
          kind: type.kind,
          archived: type.archived,
        })),
      );
      if (patient.readings.length === 0) {
        rows.push(
          csvRow([
            ...accountCells,
            patient.id,
            patient.fullName,
            patient.displayName,
            patient.birthYear,
            patient.diabetesType,
            patient.preferredUnit,
            patient.timezone,
            patient.dateFormat,
            patient.isPublic,
            insulinTypes,
            "",
            "",
            "",
            "",
            "",
            "",
            "",
            "",
          ]),
        );
        continue;
      }
      for (const reading of patient.readings) {
        const doses = reading.insulinDoses
          .map((dose) => `${dose.insulinType.name}: ${dose.units}u`)
          .join("; ");
        rows.push(
          csvRow([
            ...accountCells,
            patient.id,
            patient.fullName,
            patient.displayName,
            patient.birthYear,
            patient.diabetesType,
            patient.preferredUnit,
            patient.timezone,
            patient.dateFormat,
            patient.isPublic,
            insulinTypes,
            reading.id,
            reading.measuredAt.toISOString(),
            reading.value,
            reading.special,
            reading.context,
            reading.source,
            reading.note,
            doses,
          ]),
        );
      }
    }

    return new Response(`\uFEFF${rows.join("\r\n")}\r\n`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="sukrify-export-${dateLabel}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
