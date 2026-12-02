import { apiError, enforceRateLimit, handleApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { patientDetailInclude, toPublicPatient } from "@/lib/serializers";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    enforceRateLimit(request.headers, "public-patient", 60, 60_000);
    const { id } = await context.params;
    if (!id || id.length < 10 || id.length > 64) return apiError(404, "not_found");

    const patient = await prisma.patient.findUnique({
      where: { id },
      include: patientDetailInclude,
    });
    if (!patient) return apiError(404, "not_found");
    if (!patient.isPublic) return apiError(403, "profile_private");

    return Response.json(
      { patient: toPublicPatient(patient) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
