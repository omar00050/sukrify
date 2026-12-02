import type { SpecialValue } from "@/types/domain";

export type OcrWarning =
  | "value_missing"
  | "date_missing"
  | "time_missing"
  | "time_without_meridiem"
  | "year_assumed"
  | "low_confidence"
  | "ssd_unavailable"
  | "used_eng_fallback";

export interface ExtractionField {
  raw: string;
  confidence: number;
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
  engine: "ssd" | "eng" | "mixed";
}

export interface ReadingExtractorInput {
  image: Blob;
  timeZone: string;
  signal?: AbortSignal;
  onProgress?: (progress: { stage: "preparing" | "scanning" | "parsing"; progress: number }) => void;
}

export interface ReadingExtractor {
  readonly name: string;
  extract(input: ReadingExtractorInput): Promise<ReadingExtraction>;
}
