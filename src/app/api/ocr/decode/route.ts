import { z } from "zod";
import { ApiError, handleApiError, readJson } from "@/lib/api";
import { auth } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { decodeMeterImage } from "@/lib/ocr/server-decoder";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const IMAGE_DATA_URL = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;
const MAX_IMAGE_BYTES = 400 * 1024;

const bodySchema = z.object({
  image: z
    .string()
    .min(64)
    .max(600_000)
    .refine((value) => IMAGE_DATA_URL.test(value), "invalid image"),
  mode: z.enum(["crop", "full"]),
  dateFormat: z.enum(["MD", "DM"]).default("MD"),
});

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const secFetchSite = request.headers.get("sec-fetch-site");
  const host = request.headers.get("host");
  if (!origin) return secFetchSite === "same-origin";
  try {
    const originHost = new URL(origin).host;
    if (host && originHost === host) return true;
    const env = getEnv();
    return [env.NEXT_PUBLIC_APP_URL, env.AUTH_URL].some((value) => {
      try {
        return new URL(value).host === originHost;
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  try {
    if (!isSameOrigin(request)) throw new ApiError(403, "forbidden");
    const ip = getClientIp(request.headers);
    const session = await auth();
    if (session?.user?.id) {
      const userLimit = rateLimit(`ocr-server-user:${session.user.id}`, 300, 60_000);
      if (!userLimit.success) {
        throw new ApiError(429, "rate_limited", userLimit.retryAfterSeconds);
      }
    }
    const ipLimit = rateLimit(`ocr-server-ip:${ip}`, 600, 60_000);
    if (!ipLimit.success) {
      throw new ApiError(429, "rate_limited", ipLimit.retryAfterSeconds);
    }

    const body = await readJson(request, bodySchema, 700_000);
    const match = body.image.match(IMAGE_DATA_URL);
    if (!match) throw new ApiError(400, "invalid_image");
    const buffer = Buffer.from(match[2]!, "base64");
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      throw new ApiError(413, "image_too_large");
    }

    const reading = await decodeMeterImage(buffer, body.mode, body.dateFormat);
    return new Response(JSON.stringify({ reading }), {
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
