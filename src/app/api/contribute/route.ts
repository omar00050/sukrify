import { ApiError, handleApiError, readJson, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { normalizeContributionCode } from "@/lib/contribution-code";
import {
  clearContributionFailuresForUser,
  contributionLock,
  registerContributionFailure,
} from "@/lib/contribution-limit";
import { contributorDisplayName } from "@/lib/contributors";
import { emitPatientEvent } from "@/lib/socket-events";
import { contributeSchema } from "@/lib/validation";
import { getClientIp } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const ip = getClientIp(request.headers);
    const lock = contributionLock(user.id, ip);
    if (lock.locked) {
      throw new ApiError(429, "rate_limited", lock.retryAfterSeconds);
    }
    const data = await readJson(request, contributeSchema);
    const code = normalizeContributionCode(data.code);
    if (!code) {
      registerContributionFailure(user.id, ip);
      throw new ApiError(404, "invalid_code");
    }

    const patient = await prisma.patient.findUnique({
      where: { contributionCode: code },
      select: { id: true, ownerId: true, contributionsEnabled: true, displayName: true },
    });
    if (!patient || !patient.contributionsEnabled) {
      registerContributionFailure(user.id, ip);
      throw new ApiError(404, "invalid_code");
    }

    clearContributionFailuresForUser(user.id);

    if (patient.ownerId === user.id) {
      return Response.json({ patientId: patient.id });
    }

    const existing = await prisma.patientContributor.findUnique({
      where: { patientId_userId: { patientId: patient.id, userId: user.id } },
      select: { id: true, removedAt: true },
    });

    if (existing && !existing.removedAt) {
      return Response.json({ patientId: patient.id });
    }

    if (data.name && !user.name?.trim()) {
      await prisma.user.update({ where: { id: user.id }, data: { name: data.name } });
    }

    if (existing) {
      await prisma.patientContributor.update({
        where: { id: existing.id },
        data: { removedAt: null, joinedAt: new Date() },
      });
    } else {
      await prisma.patientContributor.create({
        data: { patientId: patient.id, userId: user.id },
      });
    }

    const contributorName = data.name?.trim() || contributorDisplayName(user);
    await logActivity({
      patientId: patient.id,
      actorId: user.id,
      actorName: contributorName,
      type: "contributor_joined",
      data: { contributorName },
    });
    await emitPatientEvent(patient.id, { type: "contributors:changed" });

    return Response.json({ patientId: patient.id });
  } catch (error) {
    return handleApiError(error);
  }
}
