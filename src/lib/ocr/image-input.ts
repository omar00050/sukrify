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
    recordOcrDiagnostic({
      stage: "input",
      message: "photo decode failed",
      meta: { declaredType: file.type || null, sizeKb: Math.round(file.size / 1024) },
    });
    throw new PhotoDecodeError();
  } finally {
    bitmap?.close();
    if (image) URL.revokeObjectURL(image.src);
  }
}

export interface CopiedPhoto {
  name: string;
  blob: Blob;
  type: string;
  size: number;
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  let out = "";
  for (let index = 0; index < length && offset + index < bytes.length; index += 1) {
    out += String.fromCharCode(bytes[offset + index]!);
  }
  return out;
}

export function detectImageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    return "image/webp";
  }
  const gif = ascii(bytes, 0, 6);
  if (gif === "GIF87a" || gif === "GIF89a") return "image/gif";
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === "ftyp") {
    const brand = ascii(bytes, 8, 4);
    if (["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1"].includes(brand)) {
      return "image/heic";
    }
    if (brand === "avif" || brand === "avis") return "image/avif";
  }
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) return "image/bmp";
  if (
    bytes.length >= 4 &&
    ((bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
      (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a))
  ) {
    return "image/tiff";
  }
  return null;
}

// Android hands out File objects that are only references to the gallery item; the
// reference can be invalidated after the input change, so every file is copied to
// memory immediately and only the copy is used afterwards.
export async function copyPhotoFile(file: File): Promise<CopiedPhoto> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch (error) {
    recordOcrDiagnostic({
      stage: "input",
      message: "file copy failed",
      error: error instanceof Error ? error.name : "read_error",
      meta: { declaredType: file.type || null, sizeKb: Math.round(file.size / 1024) },
    });
    throw new PhotoDecodeError("file_copy_failed");
  }
  const sniffed = detectImageMime(bytes);
  const declared = file.type.startsWith("image/") ? file.type : "";
  const type = sniffed ?? (declared || null);
  if (!type) {
    recordOcrDiagnostic({
      stage: "input",
      message: "not an image",
      meta: { declaredType: file.type || null, sizeKb: Math.round(bytes.byteLength / 1024) },
    });
    throw new PhotoDecodeError("not_image");
  }
  recordOcrDiagnostic({
    stage: "input",
    message: "photo copied to memory",
    meta: {
      type,
      sizeKb: Math.round(bytes.byteLength / 1024),
      sniffed: Boolean(sniffed),
    },
  });
  return {
    name: file.name,
    blob: new Blob([bytes.buffer as ArrayBuffer], { type }),
    type,
    size: bytes.byteLength,
  };
}
