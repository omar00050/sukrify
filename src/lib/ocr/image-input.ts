import { recordOcrDiagnostic } from "@/lib/ocr/diagnostics";

export const UPLOAD_MAX_SIDE = 1600;

export interface PreparedPhoto {
  file: File;
  blob: Blob;
  width: number;
  height: number;
  resized: boolean;
}

export class PhotoDecodeError extends Error {
  constructor(message = "photo_decode_failed") {
    super(message);
    this.name = "PhotoDecodeError";
  }
}

async function loadWithImageElement(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    if (typeof image.decode === "function") {
      await image.decode();
    } else {
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new PhotoDecodeError());
      });
    }
    return image;
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error instanceof PhotoDecodeError ? error : new PhotoDecodeError();
  }
}

async function downscale(
  source: CanvasImageSource,
  width: number,
  height: number,
  maxSide: number,
): Promise<{ blob: Blob; width: number; height: number }> {
  const longest = Math.max(width, height);
  const scale = longest > maxSide ? maxSide / longest : 1;
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new PhotoDecodeError();
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, targetWidth, targetHeight);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92),
  );
  if (!blob) throw new PhotoDecodeError();
  return { blob, width: targetWidth, height: targetHeight };
}

export async function preparePhoto(
  file: File,
  maxSide = UPLOAD_MAX_SIDE,
): Promise<PreparedPhoto> {
  let bitmap: ImageBitmap | null = null;
  let image: HTMLImageElement | null = null;
  try {
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      bitmap = null;
    }
    let source: CanvasImageSource;
    let width: number;
    let height: number;
    if (bitmap) {
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
    } else {
      image = await loadWithImageElement(file);
      source = image;
      width = image.naturalWidth;
      height = image.naturalHeight;
    }
    if (width <= 0 || height <= 0) throw new PhotoDecodeError();
    const result = await downscale(source, width, height, maxSide);
    const prepared = new File([result.blob], file.name, {
      type: "image/jpeg",
      lastModified: file.lastModified,
    });
    recordOcrDiagnostic({
      stage: "input",
      message: "photo prepared",
      meta: { width: result.width, height: result.height, resized: result.width !== width },
    });
    return {
      file: prepared,
      blob: result.blob,
      width: result.width,
      height: result.height,
      resized: result.width !== width || result.height !== height,
    };
  } catch {
    recordOcrDiagnostic({ stage: "input", message: "photo decode failed", error: file.name });
    throw new PhotoDecodeError();
  } finally {
    bitmap?.close();
    if (image) URL.revokeObjectURL(image.src);
  }
}
