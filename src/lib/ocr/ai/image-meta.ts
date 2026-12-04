// Server-side metadata for AI image payloads. Never returns or logs image
// content itself, only facts used to diagnose provider failures.
export interface ImageDataUrlMeta {
  mime: string;
  bytes: number;
  width: number | null;
  height: number | null;
  jpeg: boolean;
}

export function jpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1]!;
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = (bytes[offset + 2]! << 8) | bytes[offset + 3]!;
    if (length < 2) return null;
    const isSof =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      const height = (bytes[offset + 5]! << 8) | bytes[offset + 6]!;
      const width = (bytes[offset + 7]! << 8) | bytes[offset + 8]!;
      return width > 0 && height > 0 ? { width, height } : null;
    }
    offset += 2 + length;
  }
  return null;
}

export function describeImageDataUrl(dataUrl: string): ImageDataUrlMeta | null {
  const match = /^data:([a-z0-9+./-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
  if (!match) return null;
  const mime = match[1]!.toLowerCase();
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(Buffer.from(match[2]!, "base64"));
  } catch {
    return null;
  }
  const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const size = jpeg ? jpegDimensions(bytes) : null;
  return {
    mime,
    bytes: bytes.length,
    width: size?.width ?? null,
    height: size?.height ?? null,
    jpeg,
  };
}

export function formatImageMeta(meta: ImageDataUrlMeta | null): string {
  if (!meta) return "invalid_data_url";
  const size = meta.width && meta.height ? `${meta.width}x${meta.height}` : "unknown-size";
  return `${meta.mime} ${meta.bytes}B ${size} jpeg=${meta.jpeg}`;
}
