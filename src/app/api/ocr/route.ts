import { createHash } from "node:crypto";
import { z } from "zod";
import {
  ApiError,
  enforceRateLimit,
  handleApiError,
  readJson,
  requirePatientAccess,
  requireUser,
} from "@/lib/api";
import { prisma } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { runFreeChain, runPaidChain, getPaidStatus } from "@/lib/ocr/ai/chain";
import { recordOnDeviceResult, zonedDateKey } from "@/lib/ocr/ai/usage";
import { serializeAiReading } from "@/lib/ocr/ai/types";

export const runtime = "nodejs";

const IMAGE_DATA_URL = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

const deviceSchema = z
  .object({
    value: z.number().int().min(20).max(600).nullable(),
    special: z.enum(["HI", "LO"]).nullable(),
    confidence: z.number().min(0).max(100).nullable().optional(),
  })
  .optional();

const imageSchema = z
  .string()
  .min(64)
  .max(3_500_000)
  .refine((value) => IMAGE_DATA_URL.test(value), "invalid image");

const classifierSchema = z.enum(["agree", "disagree", "skipped"]).optional();

function classifierTrace(classifier: "agree" | "disagree" | "skipped" | undefined) {
  if (!classifier) return [];
  return [
    {
      provider: "digit-model" as const,
      model: "digit-model",
      status:
        classifier === "agree"
          ? ("succeeded" as const)
          : classifier === "disagree"
            ? ("failed" as const)
            : ("skipped" as const),
      reason: classifier,
    },
  ];
}

const bodySchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("free"),
    patientId: z.string().uuid(),
    image: imageSchema,
    device: deviceSchema,
    classifier: classifierSchema,
  }),
  z.object({
    mode: z.literal("paid"),
    patientId: z.string().uuid(),
    image: imageSchema,
    device: deviceSchema,
    classifier: classifierSchema,
  }),
  z.object({
    mode: z.literal("report"),
    patientId: z.string().uuid(),
    outcome: z.enum(["ok", "fail"]),
  }),
]);

function enforceUserLimit(userId: string, scope: string, limit: number, windowMs: number) {
  const result = rateLimit(`${scope}:${userId}`, limit, windowMs);
  if (!result.success) {
    throw new ApiError(429, "rate_limited", result.retryAfterSeconds);
  }
}

function decodeImage(dataUrl: string): { base64: string; hash: string } {
  const match = dataUrl.match(IMAGE_DATA_URL);
  if (!match) throw new ApiError(400, "invalid_image");
  const base64 = match[2]!;
  const buffer = Buffer.from(base64, "base64");
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    throw new ApiError(413, "image_too_large");
  }
  return {
    base64,
    hash: createHash("sha256").update(buffer).digest("hex"),
  };
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = await readJson(request, bodySchema, 4 * 1024 * 1024);
    const access = await requirePatientAccess(user.id, body.patientId);
    const patient = await prisma.patient.findUnique({
      where: { id: access.patient.id },
      select: { timezone: true, dateFormat: true },
    });
    if (!patient) throw new ApiError(404, "not_found");
    const date = zonedDateKey(patient.timezone);
    const env = getEnv();
    const dateFormat = patient.dateFormat === "DM" ? "DM" : "MD";

    if (body.mode === "report") {
      enforceRateLimit(request.headers, "ocr-report-ip", 120, 60_000);
      enforceUserLimit(user.id, "ocr-report-user", 120, 60_000);
      await recordOnDeviceResult({
        userId: user.id,
        date,
        success: body.outcome === "ok",
      });
      return Response.json({ ok: true });
    }

    if (body.mode === "free") {
      enforceRateLimit(request.headers, "ocr-free-ip", 40, 60_000);
      enforceUserLimit(user.id, "ocr-free-user", 20, 60_000);
    } else {
      enforceRateLimit(request.headers, "ocr-paid-ip", 12, 60_000);
      enforceUserLimit(user.id, "ocr-paid-user", 8, 60_000);
    }

    const image = decodeImage(body.image);
    const paid = await getPaidStatus({
      userId: user.id,
      date,
      imageHash: image.hash,
      openCodeKey: env.OPENCODE_GO_API_KEY,
      dailyLimit: env.OCR_OPENCODE_DAILY_LIMIT,
      imageLimit: env.OCR_OPENCODE_PER_IMAGE_LIMIT,
    });
    const paidAvailable = paid === "available";

    if (body.mode === "free") {
      const result = await runFreeChain({
        userId: user.id,
        date,
        imageHash: image.hash,
        imageDataUrl: body.image,
        dateFormat,
        appUrl: env.NEXT_PUBLIC_APP_URL,
        openRouterKey: env.OPENROUTER_API_KEY,
        geminiKeys: [env.GEMINI_API_KEY, env.GEMINI_API_KEY_1, env.GEMINI_API_KEY_2]
          .map((key) => key.trim())
          .filter(Boolean),
        device: body.device ?? undefined,
      });
      if (result.notice) {
        console.warn("[ocr-ai]", result.notice);
      }
      return Response.json({
        reading: result.reading ? serializeAiReading(result.reading) : null,
        agreement: result.agreement,
        paidAvailable,
        paidStatus: paid,
        adminTrace: user.isAdmin
          ? [...classifierTrace(body.classifier), ...result.trace]
          : undefined,
      });
    }

    const result = await runPaidChain({
      userId: user.id,
      date,
      imageHash: image.hash,
      imageDataUrl: body.image,
      dateFormat,
      openCodeKey: env.OPENCODE_GO_API_KEY,
      dailyLimit: env.OCR_OPENCODE_DAILY_LIMIT,
      imageLimit: env.OCR_OPENCODE_PER_IMAGE_LIMIT,
    });
    return Response.json({
      reading: result.reading ? serializeAiReading(result.reading) : null,
      paidAvailable: result.paidAvailable,
      paidStatus: result.paidStatus,
      adminTrace: user.isAdmin
        ? [
            ...classifierTrace(body.classifier),
            ...result.attempts.map((attempt) => ({
              provider: attempt.provider,
              model: attempt.model,
              keyIndex: attempt.keyIndex,
              status: attempt.success ? ("succeeded" as const) : ("failed" as const),
              reason: attempt.reason,
              httpStatus: attempt.status,
              latencyMs: attempt.latencyMs,
            })),
          ]
        : undefined,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
