import { handleApiError, requireOwnedPatient, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import {
  contributorDisplayName,
  generateUniqueContributionCode,
} from "@/lib/contributors";
import { emitPatientEvent } from "@/lib/socket-events";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id: patientId } = await context.params;
    await requireOwnedPatient(user.id, patientId);

    const contributionCode = await generateUniqueContributionCode();
    await prisma.patient.update({
      where: { id: patientId },
      data: { contributionCode },
    });
    await logActivity({
      patientId,
      actorId: user.id,
      actorName: contributorDisplayName({ name: user.name, email: user.email }),
      type: "code_regenerated",
    });
    await emitPatientEvent(patientId, { type: "profile:updated" });
    return Response.json({ contributionCode });
  } catch (error) {
    return handleApiError(error);
  }
}
