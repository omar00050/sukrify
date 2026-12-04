export const DIGIT_MODELS_MANIFEST_URL = "/models/models.json";
export const DIGIT_MODEL_FILES_BASE = "/models/";
export const DIGIT_MODEL_INPUT_WIDTH = 32;
export const DIGIT_MODEL_INPUT_HEIGHT = 48;
// Per-digit minimum softmax probability for an agreement to count. Raised during
// measurement whenever an agreement-accepted reading turned out to be wrong.
export const DIGIT_MODEL_MIN_CONFIDENCE = 0.97;

export type DigitModelStatus = "agree" | "disagree" | "skipped";

export interface DigitModelVersionEntry {
  version: string;
  date?: string;
  model: string;
  labels: string;
  contract?: Record<string, unknown>;
  training?: { synthetic?: number; real?: number; collected?: number };
  heldOut?: Record<string, unknown>;
}

export interface DigitModelsManifest {
  active: string;
  versions: DigitModelVersionEntry[];
}

export function activeModelEntry(
  manifest: DigitModelsManifest | null | undefined,
): DigitModelVersionEntry | null {
  if (!manifest || !Array.isArray(manifest.versions)) return null;
  return manifest.versions.find((entry) => entry.version === manifest.active) ?? null;
}

export interface DigitModelLabels {
  classes: string[];
  input_height: number;
  input_width: number;
  channels: number;
}

export interface ValueDigitCell {
  char: string;
  confidence: number;
  x: number;
  // Model-ready 48x32 grayscale cell (uint8, 0..255, black padded).
  image: Uint8Array;
}

export interface DigitPrediction {
  char: string;
  confidence: number;
}

export interface DigitModelVerdict {
  status: DigitModelStatus;
  confidence: number;
  predictions: DigitPrediction[];
}

const CANONICAL: Record<string, string> = { I: "1", O: "0" };

export function canonicalDigit(char: string): string {
  return CANONICAL[char] ?? char;
}

function resizeArea(
  source: Uint8Array,
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): Uint8Array {
  const output = new Uint8Array(targetWidth * targetHeight);
  const xRatio = sourceWidth / targetWidth;
  const yRatio = sourceHeight / targetHeight;
  for (let y = 0; y < targetHeight; y += 1) {
    const y0 = y * yRatio;
    const y1 = y0 + yRatio;
    const sy0 = Math.floor(y0);
    const sy1 = Math.min(sourceHeight, Math.ceil(y1));
    for (let x = 0; x < targetWidth; x += 1) {
      const x0 = x * xRatio;
      const x1 = x0 + xRatio;
      const sx0 = Math.floor(x0);
      const sx1 = Math.min(sourceWidth, Math.ceil(x1));
      let sum = 0;
      let weight = 0;
      for (let sy = sy0; sy < sy1; sy += 1) {
        const wy = Math.min(y1, sy + 1) - Math.max(y0, sy);
        if (wy <= 0) continue;
        for (let sx = sx0; sx < sx1; sx += 1) {
          const wx = Math.min(x1, sx + 1) - Math.max(x0, sx);
          if (wx <= 0) continue;
          const w = wx * wy;
          sum += source[sy * sourceWidth + sx]! * w;
          weight += w;
        }
      }
      output[y * targetWidth + x] = weight > 0 ? Math.round(sum / weight) : 0;
    }
  }
  return output;
}

function resizeBilinear(
  source: Uint8Array,
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): Uint8Array {
  const output = new Uint8Array(targetWidth * targetHeight);
  for (let y = 0; y < targetHeight; y += 1) {
    const sy = Math.min(sourceHeight - 1, Math.max(0, ((y + 0.5) * sourceHeight) / targetHeight - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(sourceHeight - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < targetWidth; x += 1) {
      const sx = Math.min(sourceWidth - 1, Math.max(0, ((x + 0.5) * sourceWidth) / targetWidth - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(sourceWidth - 1, x0 + 1);
      const fx = sx - x0;
      const top = source[y0 * sourceWidth + x0]! * (1 - fx) + source[y0 * sourceWidth + x1]! * fx;
      const bottom = source[y1 * sourceWidth + x0]! * (1 - fx) + source[y1 * sourceWidth + x1]! * fx;
      output[y * targetWidth + x] = Math.round(top * (1 - fy) + bottom * fy);
    }
  }
  return output;
}

// Mirrors the training-time crop: 14% padding, aspect-preserving fit into a
// 64x96 black canvas, then a 32x48 resize (the model's input size).
export function extractCellImage(
  gray: Uint8Array,
  frameWidth: number,
  frameHeight: number,
  box: { x: number; y: number; width: number; height: number },
): Uint8Array {
  const cellWidth = Math.max(1, Math.round(box.width));
  const cellHeight = Math.max(1, Math.round(box.height));
  const padX = Math.round(cellWidth * 0.14);
  const padY = Math.round(cellHeight * 0.14);
  const left = Math.max(0, Math.round(box.x) - padX);
  const top = Math.max(0, Math.round(box.y) - padY);
  const right = Math.min(frameWidth, Math.round(box.x) + cellWidth + padX);
  const bottom = Math.min(frameHeight, Math.round(box.y) + cellHeight + padY);
  const width = right - left;
  const height = bottom - top;
  if (width <= 1 || height <= 1) return new Uint8Array(DIGIT_MODEL_INPUT_WIDTH * DIGIT_MODEL_INPUT_HEIGHT);

  const crop = new Uint8Array(width * height);
  for (let row = 0; row < height; row += 1) {
    const source = (top + row) * frameWidth + left;
    crop.set(gray.subarray(source, source + width), row * width);
  }

  const storeWidth = 64;
  const storeHeight = 96;
  const scale = Math.min(storeWidth / width, storeHeight / height);
  const fitWidth = Math.max(1, Math.round(width * scale));
  const fitHeight = Math.max(1, Math.round(height * scale));
  const fitted =
    fitWidth >= width && fitHeight >= height
      ? resizeBilinear(crop, width, height, fitWidth, fitHeight)
      : resizeArea(crop, width, height, fitWidth, fitHeight);
  const canvas = new Uint8Array(storeWidth * storeHeight);
  const offsetX = Math.floor((storeWidth - fitWidth) / 2);
  const offsetY = Math.floor((storeHeight - fitHeight) / 2);
  for (let row = 0; row < fitHeight; row += 1) {
    const source = row * fitWidth;
    canvas.set(fitted.subarray(source, source + fitWidth), (offsetY + row) * storeWidth + offsetX);
  }
  return resizeArea(canvas, storeWidth, storeHeight, DIGIT_MODEL_INPUT_WIDTH, DIGIT_MODEL_INPUT_HEIGHT);
}

export function normalizeCell(image: Uint8Array): Float32Array {
  const output = new Float32Array(image.length);
  for (let index = 0; index < image.length; index += 1) {
    output[index] = (image[index]! / 255 - 0.5) / 0.5;
  }
  return output;
}

export function softmax(logits: ArrayLike<number>): Float32Array {
  let max = -Infinity;
  for (let index = 0; index < logits.length; index += 1) {
    const value = logits[index]!;
    if (value > max) max = value;
  }
  const output = new Float32Array(logits.length);
  let total = 0;
  for (let index = 0; index < logits.length; index += 1) {
    const value = Math.exp(logits[index]! - max);
    output[index] = value;
    total += value;
  }
  if (total > 0) {
    for (let index = 0; index < output.length; index += 1) output[index]! /= total;
  }
  return output;
}

export function predictionsFromLogits(
  labels: DigitModelLabels,
  logits: ArrayLike<number>,
): DigitPrediction {
  const probabilities = softmax(logits);
  let best = 0;
  for (let index = 1; index < probabilities.length; index += 1) {
    if (probabilities[index]! > probabilities[best]!) best = index;
  }
  return {
    char: labels.classes[best] ?? "blank",
    confidence: probabilities[best] ?? 0,
  };
}

export function classifierVerdict(
  ruleChars: string[],
  predictions: DigitPrediction[],
  minConfidence = DIGIT_MODEL_MIN_CONFIDENCE,
): DigitModelVerdict {
  if (ruleChars.length === 0 || predictions.length !== ruleChars.length) {
    return { status: "skipped", confidence: 0, predictions };
  }
  let agrees = true;
  let confidence = 1;
  for (let index = 0; index < ruleChars.length; index += 1) {
    const prediction = predictions[index]!;
    confidence = Math.min(confidence, prediction.confidence);
    if (canonicalDigit(prediction.char) !== canonicalDigit(ruleChars[index]!)) {
      agrees = false;
    }
  }
  if (!agrees) return { status: "disagree", confidence, predictions };
  if (confidence < minConfidence) return { status: "skipped", confidence, predictions };
  return { status: "agree", confidence, predictions };
}
