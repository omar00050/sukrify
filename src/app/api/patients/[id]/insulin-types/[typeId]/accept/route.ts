import { ApiError, handleApiError, requireOwnedPatient, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { emitPatientEvent } from "@/lib/socket-events";
import { insulinTypeSelect, toInsulinTypeDTO } from "@/lib/serializers";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string; typeId: string }> },
) {
  try {
    const user = await requireUser();
    const { id: patientId, typeId } = await context.params;
    await requireOwnedPatient(user.id, patientId);
    const type = await prisma.insulinType.findFirst({
      where: { id: typeId, patientId, proposed: true },
      select: insulinTypeSelect,
    });
    if (!type) throw new ApiError(404, "not_found");
    const updated = await prisma.insulinType.update({
      where: { id: typeId },
      data: { proposed: false },
      select: insulinTypeSelect,
    });
    await emitPatientEvent(patientId, { type: "profile:updated" });
    return Response.json({ insulinType: toInsulinTypeDTO(updated) });
  } catch (error) {
    return handleApiError(error);
  }
}
