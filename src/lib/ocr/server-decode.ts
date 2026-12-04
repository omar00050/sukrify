import type { AiReadingPayload } from "@/lib/ocr/ai-client";

export interface ServerDecodeReading extends AiReadingPayload {
  valueConfidence: number;
  dateConfidence: number;
  timeConfidence: number;
  detection: "crop" | "bright-region" | "dark-region" | "full";
  classifier?: { status: "agree" | "disagree" | "skipped"; confidence: number };
  latencyMs: number;
}

export interface ServerDecodeResponse {
  reading: ServerDecodeReading | null;
  error?: "network" | "rate_limited" | "forbidden" | "http" | "image";
}

const MAX_CROP_SIDE = 900;
const MAX_FULL_SIDE = 1280;
// The decode route accepts <= 400 KB decoded images; stay safely below it.
const MAX_DIRECT_BYTES = 380 * 1024;
// Covers image preparation AND the request; a stalled decoder can never leak
// past this deadline and strand the caller.
const DEFAULT_TIMEOUT_MS = 9_000;

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(
        typeof reader.result === "string" && reader.result.startsWith("data:image/jpeg;base64,")
          ? reader.result
          : null,
      );
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

async function prepareImage(blob: Blob, maxSide: number): Promise<string> {
  // Pipeline blobs are already JPEG; avoid a full decode + canvas re-encode when it fits.
  if (blob.type === "image/jpeg" && blob.size <= MAX_DIRECT_BYTES) {
    const direct = await blobToDataUrl(blob);
    if (direct) return direct;
  }
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    bitmap = null;
  }
  if (!bitmap) {
    throw new Error("decode failed");
  }
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    const scale = longest > maxSide ? maxSide / longest : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("canvas unavailable");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    if (!dataUrl.startsWith("data:image/jpeg;base64,")) throw new Error("encode failed");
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

export async function requestServerDecode({
  blob,
  mode,
  dateFormat,
  signal,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: {
  blob: Blob;
  mode: "crop" | "full";
  dateFormat: "MD" | "DM";
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<ServerDecodeResponse> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const image = await raceAbort(
      prepareImage(blob, mode === "crop" ? MAX_CROP_SIDE : MAX_FULL_SIDE),
      controller.signal,
    );
    const response = await fetch("/api/ocr/decode", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ image, mode, dateFormat }),
      signal: controller.signal,
    });
    if (response.status === 429) return { reading: null, error: "rate_limited" };
    if (response.status === 401 || response.status === 403) {
      return { reading: null, error: "forbidden" };
    }
    if (!response.ok) return { reading: null, error: "http" };
    const payload = (await response.json()) as { reading?: ServerDecodeReading | null };
    return { reading: payload.reading ?? null };
  } catch {
    return { reading: null, error: controller.signal.aborted ? "network" : "image" };
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
