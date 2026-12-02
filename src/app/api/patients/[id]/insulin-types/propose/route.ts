import {
  ApiError,
  handleApiError,
  readJson,
  requirePatientAccess,
  requireUser,
} from "@/lib/api";
import { prisma } from "@/lib/db";
import { insulinTypeSelect, toInsulinTypeDTO } from "@/lib/serializers";
import { proposeInsulinTypeSchema } from "@/lib/validation";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const patientId = (await context.params).id;
    const { patient, role } = await requirePatientAccess(user.id, patientId);
    if (role === "contributor" && !patient.contributionsEnabled) {
      throw new ApiError(403, "contributions_disabled");
    }
    const data = await readJson(request, proposeInsulinTypeSchema);

    const existing = await prisma.insulinType.findFirst({
      where: { patientId, name: data.name },
      select: insulinTypeSelect,
    });
    if (existing) {
      if (existing.archived) throw new ApiError(409, "conflict");
      return Response.json({ insulinType: toInsulinTypeDTO(existing) });
    }

    const count = await prisma.insulinType.count({
      where: { patientId, archived: false, proposed: false },
    });
    if (count >= 25) throw new ApiError(400, "too_many_insulin_types");

    const type = await prisma.insulinType.create({
      data: { patientId, name: data.name, kind: data.kind, proposed: true },
      select: insulinTypeSelect,
    });
    return Response.json({ insulinType: toInsulinTypeDTO(type) }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
