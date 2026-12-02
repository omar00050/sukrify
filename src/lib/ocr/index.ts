export type {
  ExtractionField,
  OcrDebug,
  OcrDebugBox,
  OcrWarning,
  ReadingExtraction,
  ReadingExtractor,
  ReadingExtractorInput,
} from "@/lib/ocr/types";
export { HybridMeterExtractor } from "@/lib/ocr/hybrid-extractor";
export { disposeOcrWorkers } from "@/lib/ocr/tesseract-extractor";
export { disposeSevenSegmentWorker } from "@/lib/ocr/seven-segment-reader";
export { parseMeterDate, parseMeterTime, parseMeterValue } from "@/lib/ocr/meter-parser";
export { decodeSevenSegment } from "@/lib/ocr/seven-segment/decoder";
export type { SevenSegmentResult } from "@/lib/ocr/seven-segment/decoder";

import { HybridMeterExtractor } from "@/lib/ocr/hybrid-extractor";
import type { ReadingExtractor } from "@/lib/ocr/types";

let extractor: ReadingExtractor | null = null;

export function getReadingExtractor(): ReadingExtractor {
  if (!extractor) extractor = new HybridMeterExtractor();
  return extractor;
}
