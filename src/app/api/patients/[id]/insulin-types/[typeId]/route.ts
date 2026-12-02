import { ApiError, handleApiError, readJson, requireOwnedPatient, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { emitPatientEvent } from "@/lib/socket-events";
import { insulinTypeSelect, toInsulinTypeDTO } from "@/lib/serializers";
import { insulinTypeUpdateSchema } from "@/lib/validation";

type RouteContext = { params: Promise<{ id: string; typeId: string }> };

async function getOwnedType(userId: string, patientId: string, typeId: string) {
  await requireOwnedPatient(userId, patientId);
  const type = await prisma.insulinType.findFirst({ where: { id: typeId, patientId } });
  if (!type) throw new ApiError(404, "not_found");
  return type;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    const { id: patientId, typeId } = await context.params;
    await getOwnedType(user.id, patientId, typeId);
    const data = await readJson(request, insulinTypeUpdateSchema);
    const type = await prisma.insulinType.update({
      where: { id: typeId },
      data,
      select: insulinTypeSelect,
    });
    await emitPatientEvent(patientId, { type: "profile:updated" });
    return Response.json({ insulinType: toInsulinTypeDTO(type) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    const { id: patientId, typeId } = await context.params;
    await getOwnedType(user.id, patientId, typeId);
    const type = await prisma.insulinType.update({
      where: { id: typeId },
      data: { archived: true },
      select: insulinTypeSelect,
    });
    await emitPatientEvent(patientId, { type: "profile:updated" });
    return Response.json({ insulinType: toInsulinTypeDTO(type) });
  } catch (error) {
    return handleApiError(error);
  }
}
