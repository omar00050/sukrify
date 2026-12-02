import { handleApiError, requireOwnedPatient, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { contributorDisplayName } from "@/lib/contributors";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id: patientId } = await context.params;
    await requireOwnedPatient(user.id, patientId);

    const contributors = await prisma.patientContributor.findMany({
      where: { patientId, removedAt: null },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: { joinedAt: "asc" },
    });

    const counts = await prisma.reading.groupBy({
      by: ["addedById"],
      where: {
        patientId,
        addedById: { in: contributors.map((entry) => entry.userId) },
      },
      _count: { _all: true },
    });
    const countMap = new Map(
      counts.map((entry) => [entry.addedById, entry._count._all]),
    );

    return Response.json(
      {
        contributors: contributors.map((entry) => ({
          id: entry.id,
          userId: entry.userId,
          name: contributorDisplayName(entry.user),
          joinedAt: entry.joinedAt.toISOString(),
          readingsAdded: countMap.get(entry.userId) ?? 0,
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
