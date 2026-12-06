import type { Quad } from "@/lib/ocr/geometry";
import type { LcdFrameQuality } from "@/lib/ocr/lcd-detector";

// One shared, documented rule set for auto-capture. Capture only when the
// scene is a plausible, stable LCD showing a valid live value. Two agreeing
// decodes are the default proof; a single very confident, sharp decode with
// the digit model's agreement (fast path), or the reader's locked value
// (three stable votes), are accepted after a shorter stability window.
// Duplicate protection needs either a clearly different value or the meter
// to leave the frame and come back.
export const AUTO_CAPTURE = {
  cooldownMs: 1_500,
  minQuadArea: 0.02,
  minQuadWidth: 0.15,
  aspectRatioMin: 0.5,
  aspectRatioMax: 3.5,
  stableMs: 200,
  fastPathStableMs: 150,
  // The burst measures crop sharpness on a fresh frame; the last live
  // measurement is reused for decisions only while this fresh.
  qualityMaxAgeMs: 500,
  quadTolerance: 0.015,
  recentDecodeWindowMs: 2_000,
  minRecentDecodes: 2,
  minDecodeConfidence: 45,
  fastPathMinConfidence: 80,
  fastPathMinSharpness: 18,
  minSharpness: 12,
  glareMax: 0.1,
  coverageMin: 0.05,
} as const;

export type DecodeClassifier = "agree" | "disagree" | "skipped";

export interface RecentDecode {
  at: number;
  value: string | null;
  confidence: number;
  sharpness?: number;
  classifier?: DecodeClassifier | null;
}

export interface AutoCaptureDecision {
  capture: boolean;
  value: string | null;
  reason: string | null;
}

export function normalizeCaptureValue(
  value: number | null,
  special: "HI" | "LO" | null,
): string | null {
  if (special) return special;
  if (value != null && Number.isInteger(value) && value >= 20 && value <= 600) {
    return String(value);
  }
  return null;
}

export function agreeingValue(
  decodes: RecentDecode[],
  now: number,
): { value: string; count: number } | null {
  const counts = new Map<string, number>();
  for (const decode of decodes) {
    if (!decode.value) continue;
    if (now - decode.at > AUTO_CAPTURE.recentDecodeWindowMs) continue;
    if (now - decode.at < -250) continue;
    if (decode.confidence < AUTO_CAPTURE.minDecodeConfidence) continue;
    counts.set(decode.value, (counts.get(decode.value) ?? 0) + 1);
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!best || best[1] < AUTO_CAPTURE.minRecentDecodes) return null;
  return { value: best[0], count: best[1] };
}

/**
 * Fast path: a single decode is enough when it is very confident, was
 * measured on a sharp warp, and the digit model agreed with its cells.
 */
export function fastPathValue(
  decodes: RecentDecode[],
  now: number,
  sharpnessFloor: number,
): { value: string } | null {
  const sharpnessMin = Math.max(AUTO_CAPTURE.fastPathMinSharpness, sharpnessFloor * 0.9);
  for (let index = decodes.length - 1; index >= 0; index -= 1) {
    const decode = decodes[index]!;
    if (!decode.value) continue;
    if (now - decode.at > AUTO_CAPTURE.recentDecodeWindowMs) continue;
    if (now - decode.at < -250) continue;
    if (decode.confidence < AUTO_CAPTURE.fastPathMinConfidence) continue;
    if (decode.classifier !== "agree") continue;
    if ((decode.sharpness ?? 0) < sharpnessMin) continue;
    return { value: decode.value };
  }
  return null;
}

export function quadStats(quad: Quad): {
  width: number;
  height: number;
  area: number;
  aspect: number;
} {
  const edge = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(b.x - a.x, b.y - a.y);
  const width = (edge(quad[0]!, quad[1]!) + edge(quad[3]!, quad[2]!)) / 2;
  const height = (edge(quad[0]!, quad[3]!) + edge(quad[1]!, quad[2]!)) / 2;
  let area = 0;
  for (let index = 0; index < quad.length; index += 1) {
    const next = quad[(index + 1) % quad.length]!;
    area += quad[index]!.x * next.y - next.x * quad[index]!.y;
  }
  return {
    width,
    height,
    area: Math.abs(area / 2),
    aspect: height > 0 ? width / height : Number.POSITIVE_INFINITY,
  };
}

export function quadsWithin(previous: Quad, next: Quad, tolerance: number): boolean {
  return previous.every((point, index) => {
    const other = next[index]!;
    return Math.abs(point.x - other.x) <= tolerance && Math.abs(point.y - other.y) <= tolerance;
  });
}

const no = (reason: string): AutoCaptureDecision => ({ capture: false, value: null, reason });

export function decideAutoCapture(input: {
  now: number;
  quad: Quad | null;
  stableForMs: number;
  quality: LcdFrameQuality | null;
  sharpnessFloor: number;
  decodes: RecentDecode[];
  lockedValue: string | null;
  lastCapturedValue: string | null;
  lastCapturedAt: number;
  sceneLeftSinceCapture: boolean;
}): AutoCaptureDecision {
  if (!input.quad) return no("no-quad");
  const stats = quadStats(input.quad);
  if (stats.area < AUTO_CAPTURE.minQuadArea) return no("quad-too-small");
  if (stats.width < AUTO_CAPTURE.minQuadWidth) return no("quad-too-narrow");
  if (stats.aspect < AUTO_CAPTURE.aspectRatioMin || stats.aspect > AUTO_CAPTURE.aspectRatioMax) {
    return no("quad-shape");
  }
  const quality = input.quality;
  if (!quality) return no("no-quality");
  if (quality.glare > AUTO_CAPTURE.glareMax) return no("glare");
  if (quality.sharpness < Math.max(AUTO_CAPTURE.minSharpness, input.sharpnessFloor * 0.8)) {
    return no("blurry");
  }
  if (quality.coverage < AUTO_CAPTURE.coverageMin) return no("coverage");
  const agreed = agreeingValue(input.decodes, input.now);
  const fast = agreed ? null : fastPathValue(input.decodes, input.now, input.sharpnessFloor);
  const value = agreed?.value ?? input.lockedValue ?? fast?.value ?? null;
  if (!value) return no("no-agreeing-decodes");
  const stableMs = agreed ? AUTO_CAPTURE.stableMs : AUTO_CAPTURE.fastPathStableMs;
  if (input.stableForMs < stableMs) return no("scene-unstable");
  if (input.now - input.lastCapturedAt < AUTO_CAPTURE.cooldownMs) return no("cooldown");
  if (!input.sceneLeftSinceCapture && input.lastCapturedValue === value) {
    return no("duplicate-value");
  }
  return { capture: true, value, reason: null };
}
