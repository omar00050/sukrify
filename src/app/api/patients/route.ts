import { handleApiError, readJson, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { patientSummaryInclude, toPatientSummary } from "@/lib/serializers";
import { patientInputSchema } from "@/lib/validation";

export async function GET() {
  try {
    const user = await requireUser();
    const patients = await prisma.patient.findMany({
      where: { ownerId: user.id },
      include: patientSummaryInclude,
      orderBy: { createdAt: "asc" },
    });
    return Response.json(
      { patients: patients.map(toPatientSummary) },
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
        isPublic: data.isPublic,
      },
      include: patientSummaryInclude,
    });
    return Response.json({ patient: toPatientSummary(patient) }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
