import {
  ApiError,
  handleApiError,
  readJson,
  requirePatientAccess,
  requireUser,
} from "@/lib/api";
import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { contributorDisplayName, ensureContributionCode } from "@/lib/contributors";
import {
  patientDetailInclude,
  patientSummaryInclude,
  toOwnerPatient,
  toPatientSummary,
} from "@/lib/serializers";
import { emitPatientEvent } from "@/lib/socket-events";
import { patientUpdateSchema } from "@/lib/validation";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    await requirePatientAccess(user.id, id);
    let patient = await prisma.patient.findUnique({
      where: { id },
      include: patientDetailInclude,
    });
    if (!patient) throw new ApiError(404, "not_found");

    const role = patient.ownerId === user.id ? "owner" : "contributor";
    if (role === "owner" && !patient.contributionCode) {
      const code = await ensureContributionCode(patient.id);
      patient = { ...patient, contributionCode: code };
    }
    const dto = toOwnerPatient(patient);
    if (role === "contributor") dto.contributionCode = null;
    return Response.json(
      { patient: dto, role },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const current = await prisma.patient.findFirst({
      where: { id, ownerId: user.id },
      select: { id: true, isPublic: true, contributionsEnabled: true },
    });
    if (!current) throw new ApiError(404, "not_found");

    const data = await readJson(request, patientUpdateSchema);
    const patient = await prisma.patient.update({
      where: { id },
      data,
      include: patientSummaryInclude,
    });

    if (
      data.contributionsEnabled !== undefined &&
      data.contributionsEnabled !== current.contributionsEnabled
    ) {
      await logActivity({
        patientId: id,
        actorId: user.id,
        actorName: contributorDisplayName({ name: user.name, email: user.email }),
        type: data.contributionsEnabled ? "contributions_enabled" : "contributions_disabled",
      });
    }

    if (data.isPublic !== undefined && data.isPublic !== current.isPublic) {
      await emitPatientEvent(id, {
        type: "profile:privacy",
        isPublic: data.isPublic,
      });
    } else {
      await emitPatientEvent(id, { type: "profile:updated" });
    }

    return Response.json({ patient: toPatientSummary(patient) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const patient = await prisma.patient.findFirst({
      where: { id, ownerId: user.id },
      select: { id: true },
    });
    if (!patient) throw new ApiError(404, "not_found");
    await prisma.$transaction([
      prisma.reading.deleteMany({ where: { patientId: id } }),
      prisma.insulinType.deleteMany({ where: { patientId: id } }),
      prisma.patient.delete({ where: { id } }),
    ]);
    await emitPatientEvent(id, { type: "profile:deleted" });
    return Response.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
