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
export { disposeSevenSegmentWorker, warmupSevenSegment } from "@/lib/ocr/seven-segment-reader";
export { parseMeterDate, parseMeterTime, parseMeterValue } from "@/lib/ocr/meter-parser";
export { decodeSevenSegment } from "@/lib/ocr/seven-segment/decoder";
export type { SevenSegmentResult } from "@/lib/ocr/seven-segment/decoder";

import { prepareDigitModel } from "@/lib/ocr/digit-model/browser";
import { HybridMeterExtractor } from "@/lib/ocr/hybrid-extractor";
import { LcdWorkerClient } from "@/lib/ocr/lcd-detector";
import { warmupSevenSegment } from "@/lib/ocr/seven-segment-reader";
import type { ReadingExtractor } from "@/lib/ocr/types";

let extractor: ReadingExtractor | null = null;

let preloadPromise: Promise<void> | null = null;

export function prepareOcr(): Promise<void> {
  if (!preloadPromise) {
    preloadPromise = (async () => {
      const client = new LcdWorkerClient();
      try {
        await client.warmup();
      } finally {
        client.dispose();
      }
      await warmupSevenSegment();
      // The classifier is an optional extra voter; warm it in the background.
      void prepareDigitModel();
    })();
  }
  return preloadPromise;
}

export function getReadingExtractor(): ReadingExtractor {
  if (!extractor) extractor = new HybridMeterExtractor();
  return extractor;
}
