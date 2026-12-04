import { z } from "zod";
import { handleApiError, readJson, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";

const schema = z.object({ shareOcrSamples: z.boolean() });

export async function GET() {
  try {
    const user = await requireUser();
    const record = await prisma.user.findUnique({
      where: { id: user.id },
      select: { shareOcrSamples: true },
    });
    return Response.json(
      { shareOcrSamples: Boolean(record?.shareOcrSamples), admin: Boolean(user.isAdmin) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireUser();
    const data = await readJson(request, schema);
    const record = await prisma.user.update({
      where: { id: user.id },
      data: { shareOcrSamples: data.shareOcrSamples },
      select: { shareOcrSamples: true },
    });
    return Response.json({ shareOcrSamples: record.shareOcrSamples });
  } catch (error) {
    return handleApiError(error);
  }
}
