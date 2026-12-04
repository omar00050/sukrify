import sharp from "sharp";
import { decodeSevenSegment, type SevenSegmentResult } from "@/lib/ocr/seven-segment/decoder";
import { classifyDigitCellsServer } from "@/lib/ocr/digit-model/server";
import type { DigitModelStatus } from "@/lib/ocr/digit-model/shared";
import type { DateFormat } from "@/types/domain";

export interface ServerDecodedReading {
  value: number | null;
  special: "HI" | "LO" | null;
  date: string | null;
  time: string | null;
  ampm: "AM" | "PM" | null;
  valueConfidence: number;
  dateConfidence: number;
  timeConfidence: number;
  confidence: number;
  detection: "crop" | "bright-region" | "dark-region" | "full";
  classifier?: { status: DigitModelStatus; confidence: number };
  rawValueConfidence?: number;
  latencyMs: number;
}

interface Gray {
  data: Buffer;
  width: number;
  height: number;
}

async function loadGray(buffer: Buffer, maxWidth: number): Promise<Gray> {
  const { data, info } = await sharp(buffer)
    .rotate()
    .resize({ width: maxWidth, withoutEnlargement: true })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

function toPayload(result: SevenSegmentResult): Omit<ServerDecodedReading, "detection" | "latencyMs"> {
  const date = result.date
    ? `${String(result.date.month).padStart(2, "0")}-${String(result.date.day).padStart(2, "0")}`
    : null;
  const time = result.time
    ? `${String(result.time.hour).padStart(2, "0")}:${String(result.time.minute).padStart(2, "0")}`
    : null;
  return {
    value: result.value,
    special: result.special,
    date,
    time,
    ampm: result.time?.hasMeridiem ? result.meridiem : null,
    valueConfidence: result.valueConfidence / 100,
    dateConfidence: result.dateConfidence / 100,
    timeConfidence: result.timeConfidence / 100,
    confidence: Math.round(result.confidence) / 100,
  };
}

function otsuThreshold(data: Buffer): number {
  const histogram = new Array(256).fill(0);
  for (const value of data) histogram[value] += 1;
  const total = data.length;
  let sum = 0;
  for (let index = 0; index < 256; index += 1) sum += index * histogram[index];
  let sumBackground = 0;
  let weightBackground = 0;
  let best = 0;
  let bestVariance = -1;
  for (let threshold = 0; threshold < 256; threshold += 1) {
    weightBackground += histogram[threshold];
    if (weightBackground === 0) continue;
    const weightForeground = total - weightBackground;
    if (weightForeground === 0) break;
    sumBackground += threshold * histogram[threshold];
    const meanBackground = sumBackground / weightBackground;
    const meanForeground = (sum - sumBackground) / weightForeground;
    const variance =
      weightBackground *
      weightForeground *
      (meanBackground - meanForeground) *
      (meanBackground - meanForeground);
    if (variance > bestVariance) {
      bestVariance = variance;
      best = threshold;
    }
  }
  return best;
}

function sampleGray(gray: Gray, targetWidth: number): { data: Uint8Array; width: number; height: number } {
  const scale = Math.max(1, Math.floor(gray.width / targetWidth));
  const width = Math.max(1, Math.floor(gray.width / scale));
  const height = Math.max(1, Math.floor(gray.height / scale));
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      data[y * width + x] = gray.data[(y * scale) * gray.width + x * scale]!;
    }
  }
  return { data, width, height };
}

function findRegionRect(
  gray: Gray,
  polarity: "bright" | "dark",
): { x: number; y: number; width: number; height: number } | null {
  const sampled = sampleGray(gray, 320);
  const otsu = otsuThreshold(Buffer.from(sampled.data));
  const threshold = polarity === "bright" ? Math.max(120, otsu) : Math.min(135, otsu);
  const matches = (value: number) =>
    polarity === "bright" ? value > threshold : value < threshold;
  const { width, height, data } = sampled;
  const visited = new Uint8Array(width * height);
  let best: { area: number; rect: { x: number; y: number; width: number; height: number } } | null =
    null;
  const stack: number[] = [];

  for (let index = 0; index < data.length; index += 1) {
    if (visited[index] || !matches(data[index]!)) continue;
    let area = 0;
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    let touchesBorder = false;
    visited[index] = 1;
    stack.push(index);
    while (stack.length > 0) {
      const current = stack.pop()!;
      const x = current % width;
      const y = Math.floor(current / width);
      area += 1;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) touchesBorder = true;
      const neighbours = [current - 1, current + 1, current - width, current + width];
      for (const next of neighbours) {
        if (next < 0 || next >= data.length) continue;
        if (visited[next] || !matches(data[next]!)) continue;
        const nx = next % width;
        if (Math.abs(nx - x) > 1) continue;
        visited[next] = 1;
        stack.push(next);
      }
    }
    if (touchesBorder) continue;
    const rect = { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
    const aspect = rect.width / Math.max(1, rect.height);
    if (
      area < width * height * 0.01 ||
      area > width * height * 0.85 ||
      rect.width < 40 ||
      rect.height < 30 ||
      aspect < 0.45 ||
      aspect > 3.2
    ) {
      continue;
    }
    if (!best || area > best.area) best = { area, rect };
  }
  if (!best) return null;
  const scale = gray.width / width;
  const padX = Math.round(best.rect.width * scale * 0.08);
  const padY = Math.round(best.rect.height * scale * 0.08);
  const x = Math.max(0, Math.round(best.rect.x * scale) - padX);
  const y = Math.max(0, Math.round(best.rect.y * scale) - padY);
  const right = Math.min(gray.width, Math.round((best.rect.x + best.rect.width) * scale) + padX);
  const bottom = Math.min(gray.height, Math.round((best.rect.y + best.rect.height) * scale) + padY);
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
}

function cropGray(gray: Gray, rect: { x: number; y: number; width: number; height: number }): Gray {
  const data = Buffer.alloc(rect.width * rect.height);
  for (let row = 0; row < rect.height; row += 1) {
    const source = (rect.y + row) * gray.width + rect.x;
    gray.data.copy(data, row * rect.width, source, source + rect.width);
  }
  return { data, width: rect.width, height: rect.height };
}

function decodeGray(gray: Gray, dateFormat: DateFormat) {
  return decodeSevenSegment(
    { data: gray.data, width: gray.width, height: gray.height },
    { dateFormat },
  );
}

function scoreReading(reading: Omit<ServerDecodedReading, "detection" | "latencyMs">): number {
  return (
    (reading.value != null ? 2 : 0) +
    (reading.special ? 2 : 0) +
    (reading.date ? 0.6 : 0) +
    (reading.time ? 0.6 : 0) +
    reading.valueConfidence * 0.5 +
    reading.dateConfidence * 0.2 +
    reading.timeConfidence * 0.2
  );
}

export async function decodeMeterImage(
  buffer: Buffer,
  mode: "crop" | "full",
  dateFormat: DateFormat = "MD",
): Promise<ServerDecodedReading> {
  const started = Date.now();
  const maxWidth = mode === "crop" ? 900 : 1280;
  const gray = await loadGray(buffer, maxWidth);
  let best: {
    payload: Omit<ServerDecodedReading, "detection" | "latencyMs" | "classifier">;
    detection: ServerDecodedReading["detection"];
    result: SevenSegmentResult;
  } | null = null;

  const directResult = decodeGray(gray, dateFormat);
  best = {
    payload: toPayload(directResult),
    detection: mode === "crop" ? "crop" : "full",
    result: directResult,
  };

  if (mode === "full" && (directResult.value == null && !directResult.special)) {
    const bright = findRegionRect(gray, "bright");
    const dark = findRegionRect(gray, "dark");
    const candidates: Array<{ rect: { x: number; y: number; width: number; height: number }; detection: ServerDecodedReading["detection"] }> = [];
    if (bright) candidates.push({ rect: bright, detection: "bright-region" });
    if (dark) candidates.push({ rect: dark, detection: "dark-region" });
    const insetX = Math.round(gray.width * 0.06);
    const insetY = Math.round(gray.height * 0.06);
    candidates.push({
      rect: {
        x: insetX,
        y: insetY,
        width: Math.max(1, gray.width - insetX * 2),
        height: Math.max(1, gray.height - insetY * 2),
      },
      detection: "full",
    });
    for (const candidate of candidates) {
      try {
        const result = decodeGray(cropGray(gray, candidate.rect), dateFormat);
        const payload = toPayload(result);
        if (!best || scoreReading(payload) > scoreReading(best.payload)) {
          best = { payload, detection: candidate.detection, result };
        }
      } catch {
        // Try the next candidate.
      }
    }
  }

  const rawValueConfidence = best!.payload.valueConfidence;
  const verdict = await classifyDigitCellsServer(best!.result.valueCells);
  let classifier: ServerDecodedReading["classifier"];
  if (verdict) {
    classifier = { status: verdict.status, confidence: verdict.confidence };
    if (verdict.status === "agree" && (best!.payload.value != null || best!.payload.special)) {
      best!.payload.valueConfidence = Math.max(best!.payload.valueConfidence, 0.92);
      best!.payload.confidence = Math.max(best!.payload.confidence, best!.payload.valueConfidence);
    }
  }

  return {
    ...best!.payload,
    detection: best!.detection,
    classifier,
    rawValueConfidence,
    latencyMs: Date.now() - started,
  };
}
