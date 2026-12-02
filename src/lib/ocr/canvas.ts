export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DEFAULT_CAMERA_CROP: NormalizedRect = {
  x: 0.13,
  y: 0.24,
  width: 0.74,
  height: 0.4,
};

export function clampRect(rect: NormalizedRect): NormalizedRect {
  const width = Math.min(1, Math.max(0.15, rect.width));
  const height = Math.min(1, Math.max(0.15, rect.height));
  const x = Math.min(1 - width, Math.max(0, rect.x));
  const y = Math.min(1 - height, Math.max(0, rect.y));
  return { x, y, width, height };
}

export async function loadImageBitmap(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob);
}

export async function cropImageBlob(
  blob: Blob,
  rect: NormalizedRect,
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number }> {
  const bitmap = await loadImageBitmap(blob);
  const safe = clampRect(rect);
  const sx = Math.round(safe.x * bitmap.width);
  const sy = Math.round(safe.y * bitmap.height);
  const sw = Math.max(1, Math.round(safe.width * bitmap.width));
  const sh = Math.max(1, Math.round(safe.height * bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = sw;
  canvas.height = sh;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is not available");
  context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
  bitmap.close();
  const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
  const cropped = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error("Crop failed"))),
      "image/jpeg",
      0.92,
    );
  });
  return { blob: cropped, dataUrl, width: sw, height: sh };
}

export function canvasToBlob(canvas: HTMLCanvasElement, quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error("Canvas export failed"))),
      "image/jpeg",
      quality,
    );
  });
}

export function otsuThreshold(histogram: Uint32Array, total: number): number {
  let sum = 0;
  for (let index = 0; index < 256; index += 1) sum += index * histogram[index]!;
  let sumBackground = 0;
  let weightBackground = 0;
  let maxVariance = 0;
  let threshold = 127;
  for (let index = 0; index < 256; index += 1) {
    weightBackground += histogram[index]!;
    if (weightBackground === 0) continue;
    const weightForeground = total - weightBackground;
    if (weightForeground === 0) break;
    sumBackground += index * histogram[index]!;
    const meanBackground = sumBackground / weightBackground;
    const meanForeground = (sum - sumBackground) / weightForeground;
    const variance =
      weightBackground * weightForeground * (meanBackground - meanForeground) ** 2;
    if (variance > maxVariance) {
      maxVariance = variance;
      threshold = index;
    }
  }
  return threshold;
}

function preprocessCanvas(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  targetHeight: number,
): HTMLCanvasElement {
  const scale = Math.min(5, Math.max(1, targetHeight / Math.max(1, sourceHeight)));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas is not available");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, width, height);

  const image = context.getImageData(0, 0, width, height);
  const { data } = image;
  const total = width * height;
  const gray = new Float32Array(total);
  const histogram = new Uint32Array(256);
  let min = 255;
  let max = 0;

  for (let index = 0; index < total; index += 1) {
    const offset = index * 4;
    const luminance =
      0.299 * data[offset]! + 0.587 * data[offset + 1]! + 0.114 * data[offset + 2]!;
    gray[index] = luminance;
    if (luminance < min) min = luminance;
    if (luminance > max) max = luminance;
  }

  const span = Math.max(1, max - min);
  for (let index = 0; index < total; index += 1) {
    const stretched = Math.min(255, Math.max(0, ((gray[index]! - min) / span) * 255));
    gray[index] = stretched;
    histogram[Math.round(stretched)]! += 1;
  }

  const threshold = otsuThreshold(histogram, total);
  let darkCount = 0;
  const binary = new Uint8Array(total);
  for (let index = 0; index < total; index += 1) {
    const isDark = gray[index]! <= threshold;
    binary[index] = isDark ? 1 : 0;
    if (isDark) darkCount += 1;
  }
  const invert = darkCount > total / 2;

  const dilated = new Uint8Array(total);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      let dark = binary[index] === 1;
      if (invert) dark = !dark;
      if (!dark) {
        for (let dy = -1; dy <= 1 && !dark; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const neighbor = ny * width + nx;
            let neighborDark = binary[neighbor] === 1;
            if (invert) neighborDark = !neighborDark;
            if (neighborDark) {
              dark = true;
              break;
            }
          }
        }
      }
      dilated[index] = dark ? 0 : 255;
    }
  }

  for (let index = 0; index < total; index += 1) {
    const offset = index * 4;
    const value = dilated[index]!;
    data[offset] = value;
    data[offset + 1] = value;
    data[offset + 2] = value;
    data[offset + 3] = 255;
  }
  context.putImageData(image, 0, 0);

  const padded = document.createElement("canvas");
  padded.width = width + 32;
  padded.height = height + 32;
  const paddedContext = padded.getContext("2d");
  if (!paddedContext) throw new Error("Canvas is not available");
  paddedContext.fillStyle = "#ffffff";
  paddedContext.fillRect(0, 0, padded.width, padded.height);
  paddedContext.drawImage(canvas, 16, 16);
  return padded;
}

const REGIONS = {
  value: { x: 0.06, y: 0.27, width: 0.88, height: 0.54, targetHeight: 220 },
  date: { x: 0.02, y: 0.015, width: 0.48, height: 0.22, targetHeight: 110 },
  time: { x: 0.5, y: 0.015, width: 0.48, height: 0.22, targetHeight: 110 },
} as const;

export type OcrRegionName = keyof typeof REGIONS;

export async function prepareOcrRegions(
  blob: Blob,
): Promise<Record<OcrRegionName, HTMLCanvasElement>> {
  const bitmap = await loadImageBitmap(blob);
  const result = {} as Record<OcrRegionName, HTMLCanvasElement>;
  for (const name of Object.keys(REGIONS) as OcrRegionName[]) {
    const region = REGIONS[name];
    const sx = Math.round(region.x * bitmap.width);
    const sy = Math.round(region.y * bitmap.height);
    const sw = Math.max(1, Math.round(region.width * bitmap.width));
    const sh = Math.max(1, Math.round(region.height * bitmap.height));
    const crop = document.createElement("canvas");
    crop.width = sw;
    crop.height = sh;
    const cropContext = crop.getContext("2d");
    if (!cropContext) throw new Error("Canvas is not available");
    cropContext.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
    result[name] = preprocessCanvas(crop, sw, sh, region.targetHeight);
  }
  bitmap.close();
  return result;
}
