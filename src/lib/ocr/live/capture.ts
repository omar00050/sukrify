import { measureWarpQuality } from "@/lib/ocr/live/quality";

/**
 * Handle returned by the batch workspace for a camera capture. The camera can
 * swap in a sharper burst frame while the first reading is still processing,
 * and is notified when the first result (or removal) settles.
 */
export interface PhotoCaptureHandle {
  replace(blob: Blob, ocrBlob?: Blob, fullBlob?: Blob): void;
  whenSettled(listener: () => void): void;
}

export interface CapturedCropQuality {
  sharpness: number;
  glare: number;
}

/**
 * Measures sharpness (variance of the Laplacian) and glare on a captured LCD
 * crop. The crop is normalized to the live warp width so burst thresholds
 * derived from the live quality gate apply to the same pixel scale.
 */
export async function measureCapturedCrop(
  blob: Blob,
  targetWidth = 720,
): Promise<CapturedCropQuality | null> {
  if (typeof createImageBitmap !== "function") return null;
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    return null;
  }
  try {
    const scale = bitmap.width > targetWidth ? targetWidth / bitmap.width : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    const gray = new Uint8Array(width * height);
    for (let index = 0, offset = 0; index < gray.length; index += 1, offset += 4) {
      gray[index] = Math.round(
        (data[offset]! * 299 + data[offset + 1]! * 587 + data[offset + 2]! * 114) / 1000,
      );
    }
    return measureWarpQuality(gray, width, height);
  } finally {
    bitmap.close();
  }
}
