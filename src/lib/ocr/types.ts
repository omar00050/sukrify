import type { DateFormat, SpecialValue } from "@/types/domain";
import type { DigitModelStatus } from "@/lib/ocr/digit-model/shared";

export type OcrWarning =
  | "value_missing"
  | "date_missing"
  | "time_missing"
  | "time_without_meridiem"
  | "year_assumed"
  | "low_confidence"
  | "seven_segment_fallback"
  | "used_eng_fallback";

export interface ExtractionField {
  raw: string;
  confidence: number;
}

export interface OcrDebugBox {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  confidence: number;
  segments?: boolean[];
}

export interface OcrDebug {
  width: number;
  height: number;
  binaryDataUrl: string;
  boxes: OcrDebugBox[];
}

export interface ReadingExtraction {
  value: number | null;
  special: SpecialValue | null;
  measuredAt: string | null;
  dateAssumedYear: boolean;
  confidence: number;
  fields: {
    value: ExtractionField;
    date: ExtractionField;
    time: ExtractionField;
  };
  warnings: OcrWarning[];
  engine: "seven-segment" | "tesseract" | "mixed";
  classifier?: { status: DigitModelStatus; confidence: number };
  debug?: OcrDebug;
}

export interface ReadingExtractorInput {
  image: Blob;
  detailImage?: Blob;
  timeZone: string;
  dateFormat?: DateFormat;
  signal?: AbortSignal;
  onProgress?: (progress: { stage: "preparing" | "scanning" | "parsing"; progress: number }) => void;
}

export interface ReadingExtractor {
  readonly name: string;
  extract(input: ReadingExtractorInput): Promise<ReadingExtraction>;
}
