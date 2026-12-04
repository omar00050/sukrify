import { inferMeterDate, parseMeterDate } from "@/lib/ocr/meter-parser";
import type { AiDateParts, AiTimeParts, AiTraceEntry } from "@/lib/ocr/ai/types";
import type { DigitModelStatus } from "@/lib/ocr/digit-model/shared";

export interface AiReadingPayload {
  value: number | null;
  special: "HI" | "LO" | null;
  date: string | null;
  time: string | null;
  ampm: "AM" | "PM" | null;
  unit: "mg/dL" | "mmol/L" | null;
  confidence: number;
  lowConfidence: boolean;
}

export interface AiResponse {
  reading: AiReadingPayload | null;
  agreement?: "high" | "check" | "single" | null;
  paidAvailable: boolean;
  paidStatus: "available" | "disabled" | "limit";
  adminTrace?: AiTraceEntry[];
  error?: string;
}

const MAX_SIDE = 800;
const JPEG_QUALITY = 0.82;
const DEFAULT_TIMEOUT_MS = 150_000;

export async function prepareAiImage(blob: Blob): Promise<string> {
  const bitmap = await createImageBitmap(blob);
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    const scale = longest > MAX_SIDE ? MAX_SIDE / longest : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    if (!dataUrl.startsWith("data:image/jpeg;base64,")) {
      throw new Error("Image encoding failed");
    }
    return dataUrl;
  } finally {
    bitmap.close();
  }
}

function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

export interface AiDeviceHint {
  value: number | null;
  special: "HI" | "LO" | null;
  confidence?: number | null;
}

export async function requestAiReading({
  patientId,
  blob,
  mode,
  device,
  classifier,
  signal,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: {
  patientId: string;
  blob: Blob;
  mode: "free" | "paid";
  device?: AiDeviceHint;
  classifier?: DigitModelStatus;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<AiResponse> {
  // One deadline covers image preparation and the request so a stalled
  // encoder or provider can never leave the row waiting indefinitely.
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    let image: string;
    try {
      image = await raceAbort(prepareAiImage(blob), controller.signal);
    } catch {
      return {
        reading: null,
        paidAvailable: false,
        paidStatus: "disabled",
        error: controller.signal.aborted ? "network" : "image",
      };
    }
    const body: Record<string, unknown> = { mode, patientId, image };
    if (device) body.device = device;
    if (classifier) body.classifier = classifier;
    const response = await fetch("/api/ocr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      return {
        reading: null,
        paidAvailable: false,
        paidStatus: "disabled",
        error: payload?.error ?? "http",
      };
    }
    const payload = (await response.json()) as AiResponse;
    return payload;
  } catch {
    return { reading: null, paidAvailable: false, paidStatus: "disabled", error: "network" };
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

export function reportOnDeviceResult(patientId: string, success: boolean) {
  try {
    void fetch("/api/ocr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "report", patientId, outcome: success ? "ok" : "fail" }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // telemetry only
  }
}

export function buildAiMeasuredAt(
  reading: AiReadingPayload,
  timeZone: string,
  fallbackTime?: { hour: number; minute: number } | null,
): { measuredAt: string; assumedYear: boolean } | null {
  if (!reading.date) return null;
  if (!reading.time && !fallbackTime) return null;
  const date = parseMeterDate(reading.date, "MD");
  if (!date) return null;
  let hour = fallbackTime?.hour ?? 12;
  let minute = fallbackTime?.minute ?? 0;
  if (reading.time) {
    const match = reading.time.match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return null;
    hour = Number(match[1]);
    minute = Number(match[2]);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23 || minute > 59) return null;
  }
  const time: AiTimeParts = {
    hour,
    minute,
    hasMeridiem: Boolean(reading.ampm),
    meridiem: reading.ampm,
  };
  const inferred = inferMeterDate(date as AiDateParts, time, timeZone);
  return { measuredAt: inferred.measuredAt.toISOString(), assumedYear: inferred.assumedYear };
}
