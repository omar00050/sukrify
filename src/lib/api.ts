import { NextResponse } from "next/server";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { resolvePatientRole } from "@/lib/access";

export class ApiError extends Error {
  status: number;
  code: string;
  retryAfterSeconds?: number;

  constructor(status: number, code: string, retryAfterSeconds?: number) {
    super(code);
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function apiError(status: number, code: string, retryAfterSeconds?: number) {
  const headers: HeadersInit = {};
  if (retryAfterSeconds) headers["Retry-After"] = String(retryAfterSeconds);
  return NextResponse.json({ error: code }, { status, headers });
}

export function handleApiError(error: unknown) {
  if (error instanceof ApiError) {
    return apiError(error.status, error.code, error.retryAfterSeconds);
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: "validation_error",
        issues: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 },
    );
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") return apiError(409, "conflict");
    if (error.code === "P2025") return apiError(404, "not_found");
    if (error.code === "P2003") return apiError(409, "in_use");
  }
  console.error("[api]", error);
  return apiError(500, "internal_error");
}

export async function readJson<S extends ZodTypeAny>(
  request: Request,
  schema: S,
  maxBytes = 512_000,
): Promise<z.output<S>> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > maxBytes) throw new ApiError(413, "payload_too_large");
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, "invalid_json");
  }
  return schema.parse(body);
}

export async function requireUser() {
  const session = await auth();
  if (!session?.user?.id) throw new ApiError(401, "unauthorized");
  return session.user;
}

export async function requireOwnedPatient(userId: string, patientId: string) {
  const patient = await prisma.patient.findFirst({
    where: { id: patientId, ownerId: userId },
    select: { id: true, ownerId: true, isPublic: true },
  });
  if (!patient) throw new ApiError(404, "not_found");
  return patient;
}

export async function requirePatientAccess(userId: string, patientId: string) {
  const patient = await prisma.patient.findUnique({
    where: { id: patientId },
    select: { id: true, ownerId: true, isPublic: true, contributionsEnabled: true },
  });
  if (!patient) throw new ApiError(404, "not_found");
  if (patient.ownerId === userId) {
    return { patient, role: "owner" as const };
  }
  const contributor = await prisma.patientContributor.findUnique({
    where: { patientId_userId: { patientId, userId } },
    select: { userId: true, removedAt: true },
  });
  const role = resolvePatientRole(userId, patient, contributor);
  if (!role) throw new ApiError(404, "not_found");
  return { patient, role };
}

export function enforceRateLimit(
  headers: Headers,
  scope: string,
  limit: number,
  windowMs: number,
) {
  const ip = getClientIp(headers);
  const result = rateLimit(`${scope}:${ip}`, limit, windowMs);
  if (!result.success) {
    throw new ApiError(429, "rate_limited", result.retryAfterSeconds);
  }
  return { ip, result };
}

export function getRequestClientId(request: Request): string | null {
  const value = request.headers.get("x-sukrify-client-id");
  return value && /^[a-zA-Z0-9_-]{8,80}$/.test(value) ? value : null;
}
