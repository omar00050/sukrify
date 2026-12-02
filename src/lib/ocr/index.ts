export type {
  ExtractionField,
  OcrWarning,
  ReadingExtraction,
  ReadingExtractor,
  ReadingExtractorInput,
} from "@/lib/ocr/types";
export { getReadingExtractor } from "@/lib/ocr/tesseract-extractor";
export { parseMeterDate, parseMeterTime, parseMeterValue } from "@/lib/ocr/meter-parser";
