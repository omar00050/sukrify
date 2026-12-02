import { createWorker, OEM, PSM, type Worker } from "tesseract.js";
import {
  inferMeterDate,
  parseMeterDate,
  parseMeterTime,
  parseMeterValue,
} from "@/lib/ocr/meter-parser";
import { prepareOcrRegions } from "@/lib/ocr/canvas";
import type {
  ExtractionField,
  OcrWarning,
  ReadingExtraction,
  ReadingExtractor,
  ReadingExtractorInput,
} from "@/lib/ocr/types";

const WORKER_OPTIONS = {
  workerPath: "/tesseract/worker.min.js",
  corePath: "/tesseract",
  langPath: "/traineddata",
  gzip: true,
  workerBlobURL: true,
} as const;

let ssdWorkerPromise: Promise<Worker> | null = null;
let ssdUnavailable = false;
let engWorkerPromise: Promise<Worker> | null = null;
let operationQueue: Promise<unknown> = Promise.resolve();

function getSsdWorker(): Promise<Worker> | null {
  if (ssdUnavailable) return null;
  if (!ssdWorkerPromise) {
    ssdWorkerPromise = createWorker("ssd", OEM.DEFAULT, {
      ...WORKER_OPTIONS,
      // The SSD model depends on symbols excluded from the LSTM-only WASM core.
      legacyCore: true,
    }).catch((error) => {
      console.warn("[ocr] Seven-segment model unavailable, using eng fallback.", error);
      ssdUnavailable = true;
      throw error;
    });
  }
  return ssdWorkerPromise;
}

function getEngWorker(): Promise<Worker> {
  if (!engWorkerPromise) {
    engWorkerPromise = createWorker("eng", OEM.LSTM_ONLY, WORKER_OPTIONS);
  }
  return engWorkerPromise;
}

function serialize<T>(task: () => Promise<T>): Promise<T> {
  const next = operationQueue.then(task, task);
  operationQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function recognize(
  worker: Worker,
  canvas: HTMLCanvasElement,
  whitelist: string,
  singleWord = false,
) {
  await worker.setParameters({
    tessedit_pageseg_mode: singleWord ? PSM.SINGLE_WORD : PSM.SINGLE_LINE,
    tessedit_char_whitelist: whitelist,
    user_defined_dpi: "300",
    preserve_interword_spaces: "0",
  });
  const result = await worker.recognize(canvas);
  return {
    raw: result.data.text.replace(/\s+/g, " ").trim(),
    confidence: Math.max(0, Math.min(100, Math.round(result.data.confidence))),
  };
}

function emptyField(): ExtractionField {
  return { raw: "", confidence: 0 };
}

export class TesseractSevenSegmentExtractor implements ReadingExtractor {
  readonly name = "tesseract-ssd";

  async extract({
    image,
    timeZone,
    signal,
    onProgress,
  }: ReadingExtractorInput): Promise<ReadingExtraction> {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    onProgress?.({ stage: "preparing", progress: 0.1 });
    const regions = await prepareOcrRegions(image);
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

    return serialize(async () => {
      onProgress?.({ stage: "scanning", progress: 0.28 });
      const engWorker = await getEngWorker();
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

      const dateOcr = await recognize(engWorker, regions.date, "0123456789-/:.");
      const timeOcr = await recognize(engWorker, regions.time, "0123456789:APMapm");
      onProgress?.({ stage: "scanning", progress: 0.62 });

      let valueRaw = "";
      let valueConfidence = 0;
      let usedFallback = false;
      let ssdFailed = false;
      let timeRaw = timeOcr.raw;
      let timeConfidence = timeOcr.confidence;
      let timeParts = parseMeterTime(timeOcr.raw);
      let ssdWorker: Worker | null = null;
      const ssdPromise = getSsdWorker();
      if (ssdPromise) {
        try {
          ssdWorker = await ssdPromise;
          const valueOcr = await recognize(ssdWorker, regions.value, "", true);
          valueRaw = valueOcr.raw;
          valueConfidence = valueOcr.confidence;

          const clockOcr = await recognize(ssdWorker, regions.time, "0123456789", true);
          const meridiem = timeOcr.raw.match(/(AM|PM)/i)?.[1]?.toUpperCase();
          if (!timeParts && meridiem) {
            const digits = clockOcr.raw.replace(/\D/g, "");
            const candidates =
              digits.length >= 4
                ? [digits.slice(0, 4), ...Array.from({ length: digits.length - 2 }, (_, index) => digits.slice(index, index + 3))]
                : [digits];
            for (const candidate of candidates) {
              const parsed = parseMeterTime(`${candidate}${meridiem}`);
              if (parsed) {
                timeParts = parsed;
                timeRaw = `${clockOcr.raw} ${meridiem}`;
                timeConfidence = Math.max(timeConfidence, clockOcr.confidence);
                break;
              }
            }
          }
        } catch {
          ssdFailed = true;
        }
      } else {
        ssdFailed = true;
      }

      let parsedValue = parseMeterValue(valueRaw);
      if (
        (!parsedValue.value && !parsedValue.special) ||
        valueConfidence < 55 ||
        ssdFailed
      ) {
        const fallback = await recognize(engWorker, regions.value, "0123456789", true);
        const fallbackParsed = parseMeterValue(fallback.raw);
        if (fallbackParsed.value) {
          valueRaw = fallback.raw;
          valueConfidence = fallback.confidence;
          parsedValue = fallbackParsed;
          usedFallback = true;
        } else if (!parsedValue.value && !parsedValue.special) {
          valueRaw = valueRaw || fallback.raw;
          valueConfidence = Math.max(valueConfidence, fallback.confidence);
        }
      }

      onProgress?.({ stage: "parsing", progress: 0.84 });
      const dateParts = parseMeterDate(dateOcr.raw);
      let measuredAt: string | null = null;
      let dateAssumedYear = false;
      if (dateParts && timeParts) {
        const inferred = inferMeterDate(dateParts, timeParts, timeZone);
        measuredAt = inferred.measuredAt.toISOString();
        dateAssumedYear = true;
      }

      const warnings: OcrWarning[] = [];
      if (!parsedValue.value && !parsedValue.special) warnings.push("value_missing");
      if (!dateParts) warnings.push("date_missing");
      if (!timeParts) warnings.push("time_missing");
      if (timeParts && !timeParts.hasMeridiem) warnings.push("time_without_meridiem");
      if (dateAssumedYear) warnings.push("year_assumed");
      if (ssdFailed) warnings.push("ssd_unavailable");
      if (usedFallback) warnings.push("used_eng_fallback");

      const confidence = Math.round(
        (parsedValue.value || parsedValue.special ? valueConfidence : 0) * 0.56 +
          (dateParts ? dateOcr.confidence : 0) * 0.22 +
          (timeParts ? timeConfidence : 0) * 0.22,
      );
      if (confidence < 55) warnings.push("low_confidence");

      onProgress?.({ stage: "parsing", progress: 0.96 });
      const engine: ReadingExtraction["engine"] = usedFallback
        ? "mixed"
        : ssdFailed
          ? "eng"
          : "ssd";

      return {
        value: parsedValue.value,
        special: parsedValue.special,
        measuredAt,
        dateAssumedYear,
        confidence,
        fields: {
          value: { raw: valueRaw, confidence: valueConfidence },
          date: dateOcr.raw ? dateOcr : emptyField(),
          time: timeRaw ? { raw: timeRaw, confidence: timeConfidence } : emptyField(),
        },
        warnings,
        engine,
      };
    });
  }
}

let extractor: ReadingExtractor | null = null;

export function getReadingExtractor(): ReadingExtractor {
  if (!extractor) extractor = new TesseractSevenSegmentExtractor();
  return extractor;
}

export async function disposeOcrWorkers() {
  const workers = await Promise.allSettled(
    [ssdWorkerPromise, engWorkerPromise].filter(Boolean) as Promise<Worker>[],
  );
  await Promise.allSettled(
    workers.map((worker) =>
      worker.status === "fulfilled" ? worker.value.terminate() : Promise.resolve(),
    ),
  );
  ssdWorkerPromise = null;
  engWorkerPromise = null;
  ssdUnavailable = false;
}
