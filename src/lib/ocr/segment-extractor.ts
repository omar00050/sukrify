import { inferMeterDate, parseMeterTime } from "@/lib/ocr/meter-parser";
import { classifyDigitCells } from "@/lib/ocr/digit-model/browser";
import { recordOcrDiagnostic } from "@/lib/ocr/diagnostics";
import { decodeSevenSegmentFrame } from "@/lib/ocr/seven-segment-reader";
import type { SevenSegmentResult } from "@/lib/ocr/seven-segment/decoder";
import type {
  OcrDebug,
  OcrWarning,
  ReadingExtraction,
  ReadingExtractorInput,
} from "@/lib/ocr/types";

const MAX_ANALYSIS_SIDE = 1200;

const TOP_BAND = 0.22;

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
    const scale =
      longest > MAX_ANALYSIS_SIDE
        ? MAX_ANALYSIS_SIDE / longest
        : longest < 540
          ? 540 / longest
          : 1;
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

interface TopRowRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

function topRowRegion(): TopRowRegion {
  return { x: 0, y: 0, width: 1, height: TOP_BAND };
}

function cropGray(
  gray: Uint8Array,
  width: number,
  height: number,
  region: TopRowRegion,
): { data: Uint8Array; width: number; height: number } {
  const x = Math.max(0, Math.floor(region.x * width));
  const y = Math.max(0, Math.floor(region.y * height));
  const right = Math.min(width, Math.ceil((region.x + region.width) * width));
  const bottom = Math.min(height, Math.ceil((region.y + region.height) * height));
  const cropWidth = Math.max(1, right - x);
  const cropHeight = Math.max(1, bottom - y);
  const data = new Uint8Array(cropWidth * cropHeight);
  for (let row = 0; row < cropHeight; row += 1) {
    const source = (y + row) * width + x;
    data.set(gray.subarray(source, source + cropWidth), row * cropWidth);
  }
  return { data, width: cropWidth, height: cropHeight };
}

function upscaleGrayBilinear(
  data: Uint8Array,
  width: number,
  height: number,
): { data: Uint8Array; width: number; height: number } {
  const factor = Math.min(3, Math.max(2, 2400 / Math.max(1, width)));
  const targetWidth = Math.round(width * factor);
  const targetHeight = Math.round(height * factor);
  if (targetWidth > 3200) {
    return { data, width, height };
  }
  const output = new Uint8Array(targetWidth * targetHeight);
  for (let y = 0; y < targetHeight; y += 1) {
    const sourceY = Math.min(height - 1, Math.max(0, (y + 0.5) / factor - 0.5));
    const y0 = Math.floor(sourceY);
    const y1 = Math.min(height - 1, y0 + 1);
    const fy = sourceY - y0;
    for (let x = 0; x < targetWidth; x += 1) {
      const sourceX = Math.min(width - 1, Math.max(0, (x + 0.5) / factor - 0.5));
      const x0 = Math.floor(sourceX);
      const x1 = Math.min(width - 1, x0 + 1);
      const fx = sourceX - x0;
      const top = data[y0 * width + x0]! * (1 - fx) + data[y0 * width + x1]! * fx;
      const bottom = data[y1 * width + x0]! * (1 - fx) + data[y1 * width + x1]! * fx;
      output[y * targetWidth + x] = Math.round(top * (1 - fy) + bottom * fy);
    }
  }
  return { data: output, width: targetWidth, height: targetHeight };
}

export async function extractSevenSegment({
  image,
  timeZone,
  signal,
  dateFormat = "MD",
  detailImage,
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

  let date = result.date;
  let dateRaw = result.dateRaw;
  let dateConfidence = result.dateConfidence;
  let time = result.time;
  let timeRaw = result.timeRaw;
  let timeConfidence = result.timeConfidence;
  let meridiem = result.meridiem;

  try {
    const region = topRowRegion();
    if (region.width >= 0.08 && region.height >= 0.02) {
      const topFrame = detailImage ? await blobToGray(detailImage) : frame;
      const crop = cropGray(topFrame.gray, topFrame.width, topFrame.height, region);
      const upscaled = upscaleGrayBilinear(crop.data, crop.width, crop.height);
      const topRow = await decodeSevenSegmentFrame(
        upscaled.data,
        upscaled.width,
        upscaled.height,
        { dateFormat, topRowOnly: true },
      );
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const top = topRow.result;
      const dateLow = !date || dateConfidence < 45;
      if (top.date && dateLow) {
        date = top.date;
        dateRaw = top.dateRaw;
        dateConfidence = top.dateConfidence;
      }
      const mainMeridiem = Boolean(time?.hasMeridiem) || Boolean(meridiem);
      const topMeridiem = Boolean(top.time?.hasMeridiem) || Boolean(top.meridiem);
      const timeLow = !time || timeConfidence < 45;
      const ambiguousTime =
        !time || (!time.hasMeridiem && time.hour >= 1 && time.hour <= 12);
      const topTimeConclusive =
        Boolean(top.time) &&
        (topMeridiem || (top.time !== null && (top.time.hour > 12 || top.time.hour === 0)));
      let useTopTime = false;
      if (top.time) {
        if (!time) useTopTime = topTimeConclusive;
        else if (ambiguousTime && topMeridiem) useTopTime = true;
        else if (timeLow && topMeridiem) useTopTime = true;
      }
      if (useTopTime) {
        time = top.time;
        timeRaw = top.timeRaw;
        timeConfidence = top.timeConfidence;
        meridiem = top.meridiem ?? meridiem;
      } else if (!meridiem && top.meridiem) {
        meridiem = top.meridiem;
        if (time && !time.hasMeridiem) {
          const combined = parseMeterTime(`${timeRaw} ${top.meridiem}`);
          if (combined) {
            time = combined;
            timeRaw = `${timeRaw} ${top.meridiem}`;
          }
        }
      }
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    console.warn("[ocr] Top-row pass failed", error);
  }
  onProgress?.({ stage: "parsing", progress: 0.68 });

  const verdict = await classifyDigitCells(result.valueCells);
  const classifier = {
    status: verdict?.status ?? ("skipped" as const),
    confidence: verdict?.confidence ?? 0,
  };
  if (verdict) {
    recordOcrDiagnostic({
      stage: "seven-segment",
      message: `digit model ${verdict.status}`,
      meta: { confidence: Math.round(verdict.confidence * 100) },
    });
  }
  let valueConfidence = result.valueConfidence;
  let overallConfidence = result.confidence;
  const hasValue = result.value != null || Boolean(result.special);
  if (hasValue && verdict?.status === "agree") {
    valueConfidence = Math.max(valueConfidence, Math.round(verdict.confidence * 100));
    overallConfidence = Math.max(overallConfidence, valueConfidence);
  }

  const warnings: OcrWarning[] = [];
  if (result.value == null && !result.special) warnings.push("value_missing");
  if (!date) warnings.push("date_missing");
  if (!time) warnings.push("time_missing");
  if (time && !time.hasMeridiem) warnings.push("time_without_meridiem");
  if (overallConfidence < 55) warnings.push("low_confidence");

  let measuredAt: string | null = null;
  let dateAssumedYear = false;
  if (date && time) {
    const inferred = inferMeterDate(date, time, timeZone);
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
    confidence: overallConfidence,
    fields: {
      value: { raw: result.valueRaw, confidence: valueConfidence },
      date: { raw: dateRaw, confidence: dateConfidence },
      time: {
        raw:
          meridiem && timeRaw && !/[AP]M$/i.test(timeRaw)
            ? `${timeRaw} ${meridiem}`
            : timeRaw,
        confidence: timeConfidence,
      },
    },
    warnings,
    engine: "seven-segment",
    classifier,
    debug,
  };
}
