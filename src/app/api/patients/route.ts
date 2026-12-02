import { handleApiError, readJson, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { generateUniqueContributionCode } from "@/lib/contributors";
import { patientSummaryInclude, toPatientSummary } from "@/lib/serializers";
import { patientInputSchema } from "@/lib/validation";

export async function GET() {
  try {
    const user = await requireUser();
    const [patients, contributions] = await Promise.all([
      prisma.patient.findMany({
        where: { ownerId: user.id },
        include: patientSummaryInclude,
        orderBy: { createdAt: "asc" },
      }),
      prisma.patientContributor.findMany({
        where: { userId: user.id, removedAt: null },
        include: { patient: { include: patientSummaryInclude } },
        orderBy: { joinedAt: "asc" },
      }),
    ]);
    const ownedIds = new Set(patients.map((patient) => patient.id));
    const contributed = contributions
      .filter((entry) => !ownedIds.has(entry.patient.id))
      .map((entry) => toPatientSummary(entry.patient));
    return Response.json(
      { patients: patients.map(toPatientSummary), contributed },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const data = await readJson(request, patientInputSchema);
    const patient = await prisma.patient.create({
      data: {
        ownerId: user.id,
        fullName: data.fullName,
        displayName: data.displayName,
        birthYear: data.birthYear ?? null,
        diabetesType: data.diabetesType ?? null,
        preferredUnit: data.preferredUnit,
        timezone: data.timezone,
        dateFormat: data.dateFormat,
        isPublic: data.isPublic,
        contributionCode: await generateUniqueContributionCode(),
      },
      include: patientSummaryInclude,
    });
    return Response.json({ patient: toPatientSummary(patient) }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
