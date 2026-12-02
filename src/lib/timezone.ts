import { fromZonedTime } from "date-fns-tz";

export const DEFAULT_TIMEZONE = "Africa/Cairo";

export const TIME_OF_DAY_BUCKETS = [
  { key: "night", start: 0, end: 6 },
  { key: "morning", start: 6, end: 12 },
  { key: "afternoon", start: 12, end: 18 },
  { key: "evening", start: 18, end: 24 },
] as const;

export type TimeOfDayBucket = (typeof TIME_OF_DAY_BUCKETS)[number]["key"];

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function isValidTimeZone(timeZone: string | null | undefined): timeZone is string {
  if (!timeZone || typeof timeZone !== "string") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function getZonedParts(value: Date | string | number, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const lookup = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  return {
    year: lookup("year"),
    month: lookup("month"),
    day: lookup("day"),
    hour: lookup("hour"),
    minute: lookup("minute"),
    second: lookup("second"),
  };
}

export function getZonedDateKey(value: Date | string | number, timeZone: string): string {
  const parts = getZonedParts(value, timeZone);
  return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export function getZonedHour(value: Date | string | number, timeZone: string): number {
  return getZonedParts(value, timeZone).hour;
}

export function toZonedDateTimeLocalValue(
  value: Date | string | number,
  timeZone: string,
): string {
  const parts = getZonedParts(value, timeZone);
  return `${getZonedDateKey(value, timeZone)}T${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
}

export function toZonedDateInputValue(
  value: Date | string | number,
  timeZone: string,
): string {
  return getZonedDateKey(value, timeZone);
}

export function parseZonedDateTimeLocal(value: string, timeZone: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const parsed = fromZonedTime(value.length === 16 ? `${value}:00` : value, timeZone);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function zonedWallTimeToUtc(
  wall: {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second?: number;
  },
  timeZone: string,
): Date {
  const value = `${String(wall.year).padStart(4, "0")}-${String(wall.month).padStart(2, "0")}-${String(wall.day).padStart(2, "0")}T${String(wall.hour).padStart(2, "0")}:${String(wall.minute).padStart(2, "0")}:${String(wall.second ?? 0).padStart(2, "0")}`;
  return fromZonedTime(value, timeZone);
}

export function isValidDateKey(dateKey: string): boolean {
  if (!/^d{4}-d{2}-d{2}$/.test(dateKey)) return false;
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month! - 1 &&
    date.getUTCDate() === day
  );
}

export function shiftZonedDateKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function startOfZonedDay(
  value: Date | string | number,
  timeZone: string,
): Date {
  return fromZonedTime(`${getZonedDateKey(value, timeZone)}T00:00:00`, timeZone);
}

export function endOfZonedDay(
  value: Date | string | number,
  timeZone: string,
): Date {
  const key = getZonedDateKey(value, timeZone);
  const next = fromZonedTime(`${shiftZonedDateKey(key, 1)}T00:00:00`, timeZone);
  return new Date(next.getTime() - 1);
}

export function startOfZonedDayKey(dateKey: string, timeZone: string): Date {
  return fromZonedTime(`${dateKey}T00:00:00`, timeZone);
}

export function endOfZonedDayKey(dateKey: string, timeZone: string): Date {
  const next = fromZonedTime(`${shiftZonedDateKey(dateKey, 1)}T00:00:00`, timeZone);
  return new Date(next.getTime() - 1);
}

export function getZonedPresetRange(
  days: number,
  timeZone: string,
  now = new Date(),
): { from: Date; to: Date } {
  const safeDays = Math.max(1, Math.round(days));
  const todayKey = getZonedDateKey(now, timeZone);
  const fromKey = shiftZonedDateKey(todayKey, -(safeDays - 1));
  return {
    from: startOfZonedDayKey(fromKey, timeZone),
    to: endOfZonedDayKey(todayKey, timeZone),
  };
}

export function getTimeOfDayBucket(
  value: Date | string | number,
  timeZone: string,
): TimeOfDayBucket {
  const hour = getZonedHour(value, timeZone);
  return TIME_OF_DAY_BUCKETS.find((bucket) => hour >= bucket.start && hour < bucket.end)!.key;
}

export function isSameZonedDay(
  first: Date | string | number,
  second: Date | string | number,
  timeZone: string,
): boolean {
  return getZonedDateKey(first, timeZone) === getZonedDateKey(second, timeZone);
}

export function getTimeZoneOptions(): string[] {
  const supported =
    typeof Intl.supportedValuesOf === "function"
      ? Intl.supportedValuesOf("timeZone")
      : [];
  return [DEFAULT_TIMEZONE, ...supported.filter((zone) => zone !== DEFAULT_TIMEZONE)];
}
