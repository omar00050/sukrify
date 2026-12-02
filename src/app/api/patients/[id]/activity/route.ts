import { ApiError, handleApiError, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import type { ActivityActor, ActivityLogData, ActivityLogDTO, ActivityType } from "@/types/domain";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id: patientId } = await context.params;
    const patient = await prisma.patient.findFirst({
      where: { id: patientId, ownerId: user.id },
      select: {
        ownerId: true,
        owner: { select: { name: true, email: true } },
      },
    });
    if (!patient) throw new ApiError(404, "not_found");

    const entries = await prisma.activityLog.findMany({
      where: { patientId },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    const logs: ActivityLogDTO[] = entries.map((entry) => {
      let data: ActivityLogData | null = null;
      if (entry.data) {
        try {
          data = JSON.parse(entry.data) as ActivityLogData;
        } catch {
          data = null;
        }
      }
      return {
        id: entry.id,
        type: entry.type as ActivityType,
        actorId: entry.actorId,
        actorName: entry.actorName,
        createdAt: entry.createdAt.toISOString(),
        data,
      };
    });

    const ownerName =
      patient.owner.name?.trim() || patient.owner.email.split("@")[0] || "";
    const actors: ActivityActor[] = [
      { id: patient.ownerId, name: ownerName, isOwner: true },
    ];
    const seen = new Set<string>([patient.ownerId]);
    for (const log of logs) {
      if (!log.actorId) {
        if (!seen.has("anonymous")) {
          seen.add("anonymous");
          actors.push({ id: null, name: log.actorName ?? "", isOwner: false });
        }
        continue;
      }
      if (seen.has(log.actorId)) continue;
      seen.add(log.actorId);
      actors.push({
        id: log.actorId,
        name: log.actorName ?? "",
        isOwner: false,
      });
    }

    return Response.json(
      { logs, actors },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
