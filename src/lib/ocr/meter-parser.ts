import type { DateFormat, SpecialValue } from "@/types/domain";
import { normalizeReadingValue } from "@/lib/glucose";
import { getZonedParts, zonedWallTimeToUtc } from "@/lib/timezone";

export interface MeterDateParts {
  month: number;
  day: number;
}

export interface MeterTimeParts {
  hour: number;
  minute: number;
  hasMeridiem: boolean;
}

export function parseMeterValue(raw: string): {
  value: number | null;
  special: SpecialValue | null;
} {
  const compact = raw.toUpperCase().replace(/[^A-Z0-9|!]/g, "");
  if (["HI", "H1", "H|", "H!"].includes(compact)) {
    return { value: normalizeReadingValue(0, "HI"), special: "HI" };
  }
  if (["LO", "L0"].includes(compact)) {
    return { value: normalizeReadingValue(0, "LO"), special: "LO" };
  }
  const joinedDigits = raw.replace(/(\d)\s+(?=\d)/g, "$1");
  const sequences = joinedDigits.match(/\d+/g) ?? [];
  const candidates = sequences
    .flatMap((sequence) => {
      if (sequence.length <= 3) return [sequence];
      const chunks: string[] = [];
      for (let index = 0; index <= sequence.length - 3; index += 1) {
        chunks.push(sequence.slice(index, index + 3));
      }
      for (let index = 0; index <= sequence.length - 2; index += 1) {
        chunks.push(sequence.slice(index, index + 2));
      }
      return chunks;
    })
    .map((chunk) => Number(chunk))
    .filter((value) => Number.isInteger(value) && value >= 20 && value <= 600);
  if (candidates.length === 0) return { value: null, special: null };
  const threeDigit = candidates.find((value) => value >= 100);
  return { value: threeDigit ?? candidates[0]!, special: null };
}

export function parseMeterDate(raw: string, format: DateFormat = "MD"): MeterDateParts | null {
  const normalized = raw.trim();
  const separated = normalized.match(/(\d{1,2})\s*[-/.]\s*(\d{1,2})/);
  let month: number;
  let day: number;
  if (separated) {
    const first = Number(separated[1]);
    const second = Number(separated[2]);
    month = format === "DM" ? second : first;
    day = format === "DM" ? first : second;
  } else {
    const digits = normalized.replace(/\D/g, "");
    if (digits.length !== 4) return null;
    month = Number(format === "DM" ? digits.slice(2, 4) : digits.slice(0, 2));
    day = Number(format === "DM" ? digits.slice(0, 2) : digits.slice(2, 4));
  }
  if (!Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const candidate = new Date(2024, month - 1, day);
  if (candidate.getMonth() !== month - 1 || candidate.getDate() !== day) return null;
  return { month, day };
}

export function parseMeterTime(raw: string): MeterTimeParts | null {
  const compact = raw
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/[^0-9:.APM]/g, "");
  const meridiemMatch = compact.match(/(AM|PM|A|P)$/);
  const meridiem = meridiemMatch?.[1];
  const timePart = meridiemMatch ? compact.slice(0, -meridiemMatch[0].length) : compact;
  const hasMeridiem = Boolean(meridiem);
  let hour: number;
  let minute: number;

  const separated = timePart.match(/(\d{1,2})[:.](\d{2})/);
  if (separated) {
    hour = Number(separated[1]);
    minute = Number(separated[2]);
  } else {
    const digits = timePart.replace(/\D/g, "");
    if (digits.length === 4) {
      hour = Number(digits.slice(0, 2));
      minute = Number(digits.slice(2));
    } else if (digits.length === 3) {
      hour = Number(digits.slice(0, 1));
      minute = Number(digits.slice(1));
    } else {
      return null;
    }
  }

  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  if (minute < 0 || minute > 59) return null;

  if (hasMeridiem) {
    if (hour < 1 || hour > 12) return null;
    const isPm = meridiem === "PM" || meridiem === "P";
    if (isPm) hour = hour === 12 ? 12 : hour + 12;
    else hour = hour === 12 ? 0 : hour;
  } else if (hour < 0 || hour > 23) {
    return null;
  }

  return { hour, minute, hasMeridiem };
}

export function inferMeterDate(
  date: MeterDateParts,
  time: MeterTimeParts,
  timeZone: string,
  now = new Date(),
): { measuredAt: Date; assumedYear: boolean } {
  let year = getZonedParts(now, timeZone).year;
  let candidate = zonedWallTimeToUtc(
    {
      year,
      month: date.month,
      day: date.day,
      hour: time.hour,
      minute: time.minute,
    },
    timeZone,
  );
  let assumedYear = false;
  if (candidate.getTime() > now.getTime()) {
    year -= 1;
    candidate = zonedWallTimeToUtc(
      {
        year,
        month: date.month,
        day: date.day,
        hour: time.hour,
        minute: time.minute,
      },
      timeZone,
    );
    assumedYear = true;
  }
  return { measuredAt: candidate, assumedYear };
}
