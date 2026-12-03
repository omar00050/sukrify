import { describe, expect, it } from "vitest";
import { copyPhotoFile, detectImageMime, PhotoDecodeError } from "@/lib/ocr/image-input";

function asciiBytes(text: string): number[] {
  return [...text].map((character) => character.charCodeAt(0));
}

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const WEBP = new Uint8Array([...asciiBytes("RIFF"), 0x20, 0, 0, 0, ...asciiBytes("WEBP")]);
const GIF = new Uint8Array([...asciiBytes("GIF89a"), 0, 0]);
const HEIC = new Uint8Array([0, 0, 0, 0x18, ...asciiBytes("ftyp"), ...asciiBytes("heic"), 0, 0, 0, 0]);
const AVIF = new Uint8Array([0, 0, 0, 0x18, ...asciiBytes("ftyp"), ...asciiBytes("avif"), 0, 0, 0, 0]);

describe("image magic bytes", () => {
  it("detects the formats Android and iOS hand out", () => {
    expect(detectImageMime(JPEG)).toBe("image/jpeg");
    expect(detectImageMime(PNG)).toBe("image/png");
    expect(detectImageMime(WEBP)).toBe("image/webp");
    expect(detectImageMime(GIF)).toBe("image/gif");
    expect(detectImageMime(HEIC)).toBe("image/heic");
    expect(detectImageMime(AVIF)).toBe("image/avif");
    expect(detectImageMime(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});

describe("copyPhotoFile", () => {
  it("sniffs the type when the File declares none", async () => {
    const file = new File([JPEG], "gallery-photo", { type: "" });
    const copied = await copyPhotoFile(file);
    expect(copied.type).toBe("image/jpeg");
    expect(copied.blob.type).toBe("image/jpeg");
    expect(copied.size).toBe(JPEG.byteLength);
    expect(copied.name).toBe("gallery-photo");
  });

  it("keeps a declared image type when the magic bytes are unknown", async () => {
    const file = new File([new Uint8Array([0xaa, 0xbb, 0xcc])], "raw", { type: "image/heic" });
    const copied = await copyPhotoFile(file);
    expect(copied.type).toBe("image/heic");
    expect(copied.blob.type).toBe("image/heic");
  });

  it("rejects a file that is not an image", async () => {
    const file = new File([new Uint8Array([1, 2, 3, 4])], "notes", { type: "" });
    await expect(copyPhotoFile(file)).rejects.toBeInstanceOf(PhotoDecodeError);
  });

  it("rejects with a typed error when the underlying reference is invalidated", async () => {
    const file = new File([JPEG], "stale", { type: "image/jpeg" });
    Object.defineProperty(file, "arrayBuffer", {
      value: async () => {
        throw new DOMException("The requested file could not be read", "NotReadableError");
      },
    });
    await expect(copyPhotoFile(file)).rejects.toBeInstanceOf(PhotoDecodeError);
  });

  it("owns its bytes after copying", async () => {
    const raw = new Uint8Array(JPEG);
    const file = new File([raw], "photo", { type: "" });
    const copied = await copyPhotoFile(file);
    raw[0] = 0x00;
    const stored = new Uint8Array(await copied.blob.arrayBuffer());
    expect(stored[0]).toBe(0xff);
    expect(stored.byteLength).toBe(JPEG.byteLength);
  });
});
