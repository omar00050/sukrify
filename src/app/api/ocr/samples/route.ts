import { z } from "zod";
import { ApiError, handleApiError, requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { saveSample } from "@/lib/ocr/sample-store";

export const runtime = "nodejs";

const MAX_IMAGE_BYTES = 120 * 1024;

const labelsSchema = z.object({
  value: z.string().trim().max(4).nullable().optional(),
  date: z.string().trim().max(5).nullable().optional(),
  time: z.string().trim().max(5).nullable().optional(),
  ampm: z.enum(["AM", "PM"]).nullable().optional(),
  source: z.enum(["rule", "classifier", "server", "ai"]),
  corrected: z.boolean().optional().default(false),
});

function detectImage(bytes: Uint8Array): "image/jpeg" | "image/png" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }
  return null;
}

export async function GET() {
  try {
    const user = await requireUser();
    const record = await prisma.user.findUnique({
      where: { id: user.id },
      select: { shareOcrSamples: true },
    });
    const admin = Boolean(user.isAdmin);
    return Response.json(
      { enabled: admin || Boolean(record?.shareOcrSamples), admin },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const admin = Boolean(user.isAdmin);
    if (!admin) {
      const record = await prisma.user.findUnique({
        where: { id: user.id },
        select: { shareOcrSamples: true },
      });
      if (!record?.shareOcrSamples) throw new ApiError(403, "forbidden");
    }
    const limit = rateLimit(`ocr-sample:${user.id}`, 40, 24 * 60 * 60_000);
    if (!limit.success) throw new ApiError(429, "rate_limited", limit.retryAfterSeconds);

    const form = await request.formData();
    const image = form.get("image");
    if (!(image instanceof File)) throw new ApiError(400, "invalid_image");
    if (image.size <= 0 || image.size > MAX_IMAGE_BYTES) throw new ApiError(413, "image_too_large");
    const bytes = new Uint8Array(await image.arrayBuffer());
    const mimeType = detectImage(bytes);
    if (!mimeType) throw new ApiError(400, "invalid_image");

    const labelsRaw = form.get("labels");
    if (typeof labelsRaw !== "string") throw new ApiError(400, "invalid_labels");
    const parsed = labelsSchema.safeParse(JSON.parse(labelsRaw));
    if (!parsed.success) throw new ApiError(400, "invalid_labels");
    const labels = parsed.data;

    const stored = await saveSample({
      // Base64 (not a Buffer): good.db JSON.stringifies values, and a Buffer would
      // expand into {"type":"Buffer","data":[...]} and roughly triple the size.
      imageBase64: Buffer.from(bytes).toString("base64"),
      mimeType,
      labels: {
        value: labels.value ?? null,
        date: labels.date ?? null,
        time: labels.time ?? null,
        ampm: labels.ampm ?? null,
      },
      source: labels.source,
      corrected: labels.corrected ?? false,
    });
    if (!stored) {
      // The samples file is unavailable; readings keep working normally.
      return Response.json({ stored: false }, { status: 200 });
    }
    // Never log the image or the reading values.
    return Response.json({ stored: true }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
