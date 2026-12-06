import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";

/**
 * Per-device session registry. The JWT carries `sid`; deleting/revoking the
 * row signs that device out on its next request. Global revocations also bump
 * `User.sessionVersion`, which invalidates every token at once.
 */
export async function createUserSession(userId: string): Promise<string> {
  const id = randomUUID();
  await prisma.userSession.create({ data: { id, userId } });
  return id;
}

export async function revokeAllUserSessions(userId: string): Promise<void> {
  const now = new Date();
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { sessionVersion: { increment: 1 } },
    }),
    prisma.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now },
    }),
  ]);
}

export async function revokeOtherUserSessions(userId: string, keepSessionId: string | null): Promise<void> {
  await prisma.userSession.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(keepSessionId ? { id: { not: keepSessionId } } : {}),
    },
    data: { revokedAt: new Date() },
  });
}
