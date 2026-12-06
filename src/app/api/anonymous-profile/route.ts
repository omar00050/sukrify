import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ApiError, handleApiError, readJson } from "@/lib/api";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

/**
 * Anonymous local-mode profile statistics: a random id generated on the device
 * and the creation time. No name, readings, patient data, IP, or user agent is
 * stored with the event.
 */
const eventSchema = z.object({
  id: z.string().trim().regex(/^[A-Za-z0-9_-]{16,64}$/),
  createdAt: z.string().datetime().optional(),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request.headers);
    const limit = rateLimit(`anonymous-profile:${ip}`, 30, 60 * 60_000);
    if (!limit.success) throw new ApiError(429, "rate_limited", limit.retryAfterSeconds);
    const data = await readJson(request, eventSchema);

    let createdAt = new Date();
    if (data.createdAt) {
      const parsed = new Date(data.createdAt);
      const now = Date.now();
      if (
        !Number.isNaN(parsed.getTime()) &&
        parsed.getTime() > now - 5 * 60_000 &&
        parsed.getTime() < now + 5 * 60_000
      ) {
        createdAt = parsed;
      }
    }

    try {
      await prisma.anonymousProfileEvent.create({
        data: { id: data.id, createdAt },
      });
    } catch (error) {
      // Duplicate ids from client retries are ignored.
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      ) {
        throw error;
      }
    }
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}
