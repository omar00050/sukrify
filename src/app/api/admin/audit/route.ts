import { prisma } from "@/lib/db";
import { handleApiError } from "@/lib/api";
import { requireAdminSession } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireAdminSession();
    const logs = await prisma.adminAuditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        adminEmail: true,
        action: true,
        reason: true,
        targetEmail: true,
        emailSent: true,
        createdAt: true,
      },
    });
    return Response.json(
      {
        logs: logs.map((log) => ({
          ...log,
          createdAt: log.createdAt.toISOString(),
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
