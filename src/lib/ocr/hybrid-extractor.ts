import { inferMeterDate, parseMeterDate, parseMeterTime } from "@/lib/ocr/meter-parser";
import { extractSevenSegment } from "@/lib/ocr/segment-extractor";
import { TesseractSevenSegmentExtractor } from "@/lib/ocr/tesseract-extractor";
import type {
  OcrWarning,
  ReadingExtraction,
  ReadingExtractor,
  ReadingExtractorInput,
} from "@/lib/ocr/types";

function uniqueWarnings(warnings: OcrWarning[]): OcrWarning[] {
  return [...new Set(warnings)];
}

export class HybridMeterExtractor implements ReadingExtractor {
  readonly name = "seven-segment+tesseract-fallback";
  private tesseract = new TesseractSevenSegmentExtractor();

  async extract(input: ReadingExtractorInput): Promise<ReadingExtraction> {
    let primary: ReadingExtraction | null = null;
    try {
      primary = await extractSevenSegment(input);
    } catch (error) {
      if (input.signal?.aborted) throw error;
      console.warn("[ocr] Seven-segment decoder failed", error);
    }
    if (input.signal?.aborted) throw new DOMException("Aborted", "AbortError");

    const primaryDate = primary?.fields.date.raw
      ? parseMeterDate(primary.fields.date.raw, input.dateFormat ?? "MD")
      : null;
    const primaryTime = primary?.fields.time.raw
      ? parseMeterTime(primary.fields.time.raw)
      : null;
    const primaryValueOk = Boolean(
      primary && (primary.value != null || primary.special),
    );
    const needsFallback =
      !primary ||
      !primaryValueOk ||
      !primaryDate ||
      !primaryTime ||
      !primaryTime.hasMeridiem;

    let fallback: ReadingExtraction | null = null;
    if (needsFallback) {
      input.onProgress?.({ stage: "scanning", progress: 0.78 });
      try {
        fallback = await this.tesseract.extract({
          image: input.image,
          timeZone: input.timeZone,
          dateFormat: input.dateFormat,
          signal: input.signal,
        });
      } catch (error) {
        if (input.signal?.aborted) throw error;
        console.warn("[ocr] Tesseract fallback failed", error);
      }
    }

    if (!primary && !fallback) {
      throw new Error("OCR failed");
    }

    const fallbackDate = fallback?.fields.date.raw
      ? parseMeterDate(fallback.fields.date.raw, input.dateFormat ?? "MD")
      : null;
    const fallbackTime = fallback?.fields.time.raw
      ? parseMeterTime(fallback.fields.time.raw)
      : null;

    const usePrimaryValue = Boolean(primaryValueOk);
    const usePrimaryDate = Boolean(primaryDate);
    const useFallbackDate = !usePrimaryDate && Boolean(fallbackDate);
    const useFallbackValue = !usePrimaryValue && Boolean(fallback);

    const value = usePrimaryValue ? primary!.value : fallback?.value ?? null;
    const special = usePrimaryValue ? primary!.special : fallback?.special ?? null;
    const dateParts = usePrimaryDate ? primaryDate : useFallbackDate ? fallbackDate : null;

    const fallbackMeridiemMatch = fallback?.fields.time.raw.match(/(AM|PM)/i);
    const fallbackMeridiem = fallbackMeridiemMatch?.[1]?.toUpperCase() as
      | "AM"
      | "PM"
      | undefined;
    let timeParts = primaryTime ?? fallbackTime;
    let selectedTimeField = primaryTime
      ? primary!.fields.time
      : fallback?.fields.time ?? { raw: "", confidence: 0 };
    if (
      primaryTime &&
      !primaryTime.hasMeridiem &&
      fallbackTime?.hasMeridiem &&
      fallbackMeridiem
    ) {
      let hour = primaryTime.hour;
      if (fallbackMeridiem === "PM" && hour < 12) hour += 12;
      if (fallbackMeridiem === "AM" && hour === 12) hour = 0;
      timeParts = { hour, minute: primaryTime.minute, hasMeridiem: true };
      selectedTimeField = {
        raw: `${primary!.fields.time.raw.replace(/\s*(AM|PM).*$/i, "").trim()} ${fallbackMeridiem}`,
        confidence: primary!.fields.time.confidence,
      };
    }

    let measuredAt: string | null = null;
    let dateAssumedYear = false;
    if (dateParts && timeParts) {
      const inferred = inferMeterDate(dateParts, timeParts, input.timeZone);
      measuredAt = inferred.measuredAt.toISOString();
      dateAssumedYear = inferred.assumedYear;
    } else {
      measuredAt = primary?.measuredAt ?? fallback?.measuredAt ?? null;
      dateAssumedYear = primary?.dateAssumedYear ?? fallback?.dateAssumedYear ?? false;
    }

    const warnings: OcrWarning[] = [];
    if (value == null && !special) warnings.push("value_missing");
    if (!dateParts) warnings.push("date_missing");
    if (!timeParts) warnings.push("time_missing");
    if (timeParts && !timeParts.hasMeridiem) warnings.push("time_without_meridiem");
    if (dateAssumedYear) warnings.push("year_assumed");
    if (fallback?.warnings.includes("used_eng_fallback")) {
      warnings.push("used_eng_fallback");
    }
    if (needsFallback && fallback) warnings.push("seven_segment_fallback");

    const confidence = usePrimaryValue
      ? primary!.confidence
      : fallback?.confidence ?? 0;
    if (confidence < 55) warnings.push("low_confidence");

    const fields = {
      value: usePrimaryValue
        ? primary!.fields.value
        : fallback?.fields.value ?? { raw: "", confidence: 0 },
      date: usePrimaryDate
        ? primary!.fields.date
        : useFallbackDate
          ? fallback!.fields.date
          : primary?.fields.date ?? fallback?.fields.date ?? { raw: "", confidence: 0 },
      time: selectedTimeField,
    };

    const engine: ReadingExtraction["engine"] = fallback
      ? useFallbackValue
        ? "tesseract"
        : "mixed"
      : "seven-segment";

    input.onProgress?.({ stage: "parsing", progress: 0.98 });
    return {
      value,
      special,
      measuredAt,
      dateAssumedYear,
      confidence,
      fields,
      warnings: uniqueWarnings(warnings),
      engine,
      debug: primary?.debug,
    };
  }
}
