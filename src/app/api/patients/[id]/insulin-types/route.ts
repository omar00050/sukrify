import { ApiError, handleApiError, readJson, requireOwnedPatient, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { emitPatientEvent } from "@/lib/socket-events";
import { insulinTypeSelect, toInsulinTypeDTO } from "@/lib/serializers";
import { insulinTypeInputSchema } from "@/lib/validation";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const patientId = (await context.params).id;
    await requireOwnedPatient(user.id, patientId);
    const data = await readJson(request, insulinTypeInputSchema);
    const count = await prisma.insulinType.count({
      where: { patientId, archived: false, proposed: false },
    });
    if (count >= 25) throw new ApiError(400, "too_many_insulin_types");

    const type = await prisma.insulinType.create({
      data: { patientId, name: data.name, kind: data.kind },
      select: insulinTypeSelect,
    });
    await emitPatientEvent(patientId, { type: "profile:updated" });
    return Response.json({ insulinType: toInsulinTypeDTO(type) }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
