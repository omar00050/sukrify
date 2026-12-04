import type {
  GlucoseStats,
  GlucoseStatus,
  GlucoseUnit,
  ReadingDTO,
  ReadingInput,
} from "@/types/domain";
import { differenceInMilliseconds } from "date-fns";

export const MGDL_PER_MMOLL = 18;

export const STATUS_RANGES = {
  veryLow: { min: Number.NEGATIVE_INFINITY, max: 53 },
  low: { min: 54, max: 69 },
  inRange: { min: 70, max: 180 },
  high: { min: 181, max: 250 },
  veryHigh: { min: 251, max: Number.POSITIVE_INFINITY },
} as const satisfies Record<GlucoseStatus, { min: number; max: number }>;

export const STATUS_ORDER: GlucoseStatus[] = [
  "veryLow",
  "low",
  "inRange",
  "high",
  "veryHigh",
];

export const MEDICAL_RANGES = {
  veryLowMax: 53,
  lowMin: 54,
  lowMax: 69,
  targetMin: 70,
  targetMax: 180,
  highMin: 181,
  highMax: 250,
  fastingMin: 80,
  fastingMax: 130,
  afterMealMax: 180,
} as const;

export function getGlucoseStatus(value: number, special?: "HI" | "LO" | null): GlucoseStatus {
  if (special === "HI") return "veryHigh";
  if (special === "LO") return "veryLow";
  if (value < 54) return "veryLow";
  if (value < 70) return "low";
  if (value <= 180) return "inRange";
  if (value <= 250) return "high";
  return "veryHigh";
}

export function getReadingStatus(reading: Pick<ReadingDTO, "value" | "special">): GlucoseStatus {
  return getGlucoseStatus(reading.value, reading.special);
}

export function getStatusRange(status: GlucoseStatus, unit: GlucoseUnit) {
  const range = STATUS_RANGES[status];
  const convert = (value: number) =>
    Number.isFinite(value) ? Number(toDisplayGlucose(value, unit)) : value;
  return { min: convert(range.min), max: convert(range.max) };
}

export function toDisplayGlucose(value: number, unit: GlucoseUnit): number {
  if (unit === "mmol/L") return Math.round((value / MGDL_PER_MMOLL) * 10) / 10;
  return Math.round(value);
}

export function fromDisplayGlucose(value: number, unit: GlucoseUnit): number {
  return unit === "mmol/L" ? Math.round(value * MGDL_PER_MMOLL) : Math.round(value);
}

export function formatGlucose(
  value: number,
  unit: GlucoseUnit,
  locale: string,
  special?: "HI" | "LO" | null,
): string {
  if (special) return special;
  const display = toDisplayGlucose(value, unit);
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: unit === "mmol/L" ? 1 : 0,
    maximumFractionDigits: unit === "mmol/L" ? 1 : 0,
  }).format(display);
}

export function normalizeReadingValue(value: number, special?: "HI" | "LO" | null): number {
  if (special === "HI") return 600;
  if (special === "LO") return 20;
  return Math.round(value);
}

/**
 * Estimated HbA1c (GMI) needs at least 14 non-HI/LO readings covering at
 * least 14 calendar days. Below that it is not shown at all.
 */
export const GMI_MIN_READINGS = 14;
export const GMI_MIN_DAYS = 14;

export function calculateStats(readings: ReadingDTO[]): GlucoseStats {
  const count = readings.length;
  const gmiExcludedHigh = readings.filter((reading) => reading.special === "HI").length;
  const gmiExcludedLow = readings.filter((reading) => reading.special === "LO").length;
  // HI/LO readings sit at the display limits (600/20) and would skew the mean;
  // they are excluded from the GMI estimate only.
  const gmiValues = readings
    .filter((reading) => !reading.special)
    .map((reading) => normalizeReadingValue(reading.value, reading.special));
  const gmiTimes = readings
    .filter((reading) => !reading.special)
    .map((reading) => new Date(reading.measuredAt).getTime())
    .filter((time) => Number.isFinite(time));
  const gmiSpanDays =
    gmiTimes.length >= 2
      ? Math.max(1, Math.floor((Math.max(...gmiTimes) - Math.min(...gmiTimes)) / 86_400_000) + 1)
      : 0;
  const gmiAvailable =
    gmiValues.length >= GMI_MIN_READINGS && gmiSpanDays >= GMI_MIN_DAYS;
  if (count === 0) {
    return {
      count: 0,
      average: 0,
      min: 0,
      max: 0,
      stdDev: 0,
      inRangePercent: 0,
      gmi: 0,
      gmiAvailable: false,
      gmiReadings: 0,
      gmiExcludedHigh: 0,
      gmiExcludedLow: 0,
      gmiSpanDays: 0,
      categories: { veryLow: 0, low: 0, inRange: 0, high: 0, veryHigh: 0 },
    };
  }
  const values = readings.map((reading) => normalizeReadingValue(reading.value, reading.special));
  const total = values.reduce((sum, value) => sum + value, 0);
  const average = total / count;
  const variance = values.reduce((sum, value) => sum + (value - average) ** 2, 0) / count;
  const categories: Record<GlucoseStatus, number> = {
    veryLow: 0,
    low: 0,
    inRange: 0,
    high: 0,
    veryHigh: 0,
  };
  for (const reading of readings) {
    categories[getReadingStatus(reading)] += 1;
  }
  const gmiAverage =
    gmiValues.length > 0
      ? gmiValues.reduce((sum, value) => sum + value, 0) / gmiValues.length
      : 0;
  return {
    count,
    average,
    min: Math.min(...values),
    max: Math.max(...values),
    stdDev: Math.sqrt(variance),
    inRangePercent: (categories.inRange / count) * 100,
    gmi: gmiAvailable ? 3.31 + 0.02392 * gmiAverage : 0,
    gmiAvailable,
    gmiReadings: gmiValues.length,
    gmiExcludedHigh,
    gmiExcludedLow,
    gmiSpanDays,
    categories,
  };
}

export function percentage(part: number, total: number): number {
  if (total <= 0) return 0;
  return (part / total) * 100;
}

export function isWithinRange(measuredAt: string, from: Date, to: Date): boolean {
  const time = new Date(measuredAt).getTime();
  return time >= from.getTime() && time <= to.getTime();
}

export function sameMinute(a: string | Date, b: string | Date): boolean {
  const timeA = typeof a === "string" ? new Date(a).getTime() : a.getTime();
  const timeB = typeof b === "string" ? new Date(b).getTime() : b.getTime();
  return Math.floor(timeA / 60_000) === Math.floor(timeB / 60_000);
}

type DuplicateCandidate = {
  value: number;
  measuredAt: string;
  special?: "HI" | "LO" | null;
};

export function findDuplicateMatch<T extends DuplicateCandidate>(
  candidate: DuplicateCandidate,
  comparisons: T[],
): { kind: "exact" | "possible"; match: T } | null {
  const candidateValue = normalizeReadingValue(candidate.value, candidate.special);
  let possible: { kind: "possible"; match: T } | null = null;
  for (const existing of comparisons) {
    if (normalizeReadingValue(existing.value, existing.special) !== candidateValue) continue;
    const diff = Math.abs(
      differenceInMilliseconds(
        new Date(candidate.measuredAt),
        new Date(existing.measuredAt),
      ),
    );
    if (Math.floor(diff / 60_000) === 0) return { kind: "exact", match: existing };
    if (!possible && diff <= 5 * 60_000) possible = { kind: "possible", match: existing };
  }
  return possible;
}

export function findDuplicateKind(
  candidate: DuplicateCandidate,
  comparisons: DuplicateCandidate[],
): "none" | "possible" | "exact" {
  return findDuplicateMatch(candidate, comparisons)?.kind ?? "none";
}

export function sortReadingsDescending(readings: ReadingDTO[]): ReadingDTO[] {
  return [...readings].sort(
    (a, b) => new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime(),
  );
}
