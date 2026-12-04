import { auth } from "@/lib/auth";
import { isAdminEmail } from "@/lib/admin";
import { ApiError, handleApiError } from "@/lib/api";
import { zipStream, type ZipSource } from "@/lib/ocr/zip";
import { iterateSamples } from "@/lib/ocr/sample-store";

export const runtime = "nodejs";

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.email || !isAdminEmail(session.user.email)) {
      throw new ApiError(403, "forbidden");
    }
    const labels = { version: 1, samples: [] as Array<Record<string, unknown>> };

    async function* entries(): AsyncGenerator<ZipSource> {
      for await (const sample of iterateSamples()) {
        labels.samples.push({
          file: `images/${sample.id}.jpg`,
          value: sample.labels.value,
          date: sample.labels.date,
          time: sample.labels.time,
          ampm: sample.labels.ampm,
          source: sample.source,
          corrected: sample.corrected,
          createdAt: sample.createdAt,
        });
        yield {
          name: `images/${sample.id}.jpg`,
          data: new Uint8Array(Buffer.from(sample.image, "base64")),
          date: new Date(sample.createdAt),
        };
      }
      yield { name: "labels.json", data: new TextEncoder().encode(JSON.stringify(labels, null, 2)) };
    }

    return new Response(zipStream(entries()), {
      headers: {
        "content-type": "application/zip",
        "content-disposition": 'attachment; filename="ocr-samples.zip"',
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
