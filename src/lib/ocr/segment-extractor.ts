import { inferMeterDate } from "@/lib/ocr/meter-parser";
import { decodeSevenSegmentFrame } from "@/lib/ocr/seven-segment-reader";
import type {
  OcrDebug,
  OcrWarning,
  ReadingExtraction,
  ReadingExtractorInput,
} from "@/lib/ocr/types";

function grayFromImageData(image: ImageData): Uint8Array {
  const gray = new Uint8Array(image.width * image.height);
  for (let index = 0; index < gray.length; index += 1) {
    const offset = index * 4;
    gray[index] = Math.round(
      image.data[offset]! * 0.299 +
        image.data[offset + 1]! * 0.587 +
        image.data[offset + 2]! * 0.114,
    );
  }
  return gray;
}

function debugDataUrl(binary: Uint8Array, width: number, height: number): string {
  if (width <= 0 || height <= 0) return "";
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return "";
  const image = context.createImageData(width, height);
  for (let index = 0; index < binary.length; index += 1) {
    const value = binary[index]!;
    const offset = index * 4;
    image.data[offset] = value;
    image.data[offset + 1] = value;
    image.data[offset + 2] = value;
    image.data[offset + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL("image/png");
}

async function blobToGray(blob: Blob): Promise<{
  gray: Uint8Array;
  width: number;
  height: number;
  debug: (binary: Uint8Array, width: number, height: number) => string;
}> {
  const bitmap = await createImageBitmap(blob);
  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    const scale = longest > 1200 ? 1200 / longest : longest < 540 ? 540 / longest : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas unavailable");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    return {
      gray: grayFromImageData(context.getImageData(0, 0, width, height)),
      width,
      height,
      debug: debugDataUrl,
    };
  } finally {
    bitmap.close();
  }
}

export async function extractSevenSegment({
  image,
  timeZone,
  signal,
  dateFormat = "MD",
  onProgress,
}: ReadingExtractorInput): Promise<ReadingExtraction> {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  onProgress?.({ stage: "preparing", progress: 0.08 });
  const frame = await blobToGray(image);
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

  onProgress?.({ stage: "scanning", progress: 0.24 });
  const { result } = await decodeSevenSegmentFrame(
    frame.gray,
    frame.width,
    frame.height,
    { debug: true, dateFormat },
  );
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  onProgress?.({ stage: "parsing", progress: 0.62 });

  const warnings: OcrWarning[] = [];
  if (result.value == null && !result.special) warnings.push("value_missing");
  if (!result.date) warnings.push("date_missing");
  if (!result.time) warnings.push("time_missing");
  if (result.time && !result.time.hasMeridiem) warnings.push("time_without_meridiem");
  if (result.confidence < 55) warnings.push("low_confidence");

  let measuredAt: string | null = null;
  let dateAssumedYear = false;
  if (result.date && result.time) {
    const inferred = inferMeterDate(result.date, result.time, timeZone);
    measuredAt = inferred.measuredAt.toISOString();
    dateAssumedYear = inferred.assumedYear;
    if (dateAssumedYear) warnings.push("year_assumed");
  }

  const debug: OcrDebug | undefined = result.debug.binary.data.length
    ? {
        width: result.debug.binary.width,
        height: result.debug.binary.height,
        binaryDataUrl: frame.debug(
          result.debug.binary.data,
          result.debug.binary.width,
          result.debug.binary.height,
        ),
        boxes: result.debug.boxes,
      }
    : undefined;

  onProgress?.({ stage: "parsing", progress: 0.72 });
  return {
    value: result.value,
    special: result.special,
    measuredAt,
    dateAssumedYear,
    confidence: result.confidence,
    fields: {
      value: { raw: result.valueRaw, confidence: result.valueConfidence },
      date: { raw: result.dateRaw, confidence: result.dateConfidence },
      time: {
        raw: result.meridiem && result.timeRaw && !/[AP]M$/i.test(result.timeRaw)
          ? `${result.timeRaw} ${result.meridiem}`
          : result.timeRaw,
        confidence: result.timeConfidence,
      },
    },
    warnings,
    engine: "seven-segment",
    debug,
  };
}
