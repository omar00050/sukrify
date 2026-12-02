import { prisma } from "@/lib/db";
import type { ActivityLogData, ActivityType } from "@/types/domain";

export interface ActivityInput {
  patientId: string;
  actorId: string | null;
  actorName: string | null;
  type: ActivityType;
  data?: ActivityLogData;
}

export async function logActivity(input: ActivityInput) {
  try {
    await prisma.activityLog.create({
      data: {
        patientId: input.patientId,
        actorId: input.actorId,
        actorName: input.actorName,
        type: input.type,
        data: input.data ? JSON.stringify(input.data) : null,
      },
    });
  } catch (error) {
    console.error("[activity] failed to record entry", error);
  }
}
