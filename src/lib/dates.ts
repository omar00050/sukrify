import {
  DEFAULT_TIMEZONE,
  getZonedDateKey,
  isSameZonedDay,
  parseZonedDateTimeLocal,
  toZonedDateInputValue,
  toZonedDateTimeLocalValue,
} from "@/lib/timezone";

export const APP_LOCALES = ["ar", "en"] as const;
export type AppLocale = (typeof APP_LOCALES)[number];

export function isAppLocale(value: string | undefined | null): value is AppLocale {
  return value === "ar" || value === "en";
}

export function intlLocale(locale: AppLocale): string {
  return locale === "ar" ? "ar-u-nu-latn" : "en-US";
}

export function localeDirection(locale: AppLocale): "rtl" | "ltr" {
  return locale === "ar" ? "rtl" : "ltr";
}

export function formatNumber(
  value: number,
  locale: AppLocale,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(intlLocale(locale), options).format(value);
}

export function formatDate(
  value: string | Date | number,
  locale: AppLocale,
  timeZone: string = DEFAULT_TIMEZONE,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" },
): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    ...options,
    timeZone,
  }).format(new Date(value));
}

export function formatTime(
  value: string | Date | number,
  locale: AppLocale,
  timeZone: string = DEFAULT_TIMEZONE,
  options: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" },
): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    ...options,
    timeZone,
  }).format(new Date(value));
}

export function formatDateTime(
  value: string | Date | number,
  locale: AppLocale,
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  return `${formatDate(value, locale, timeZone, {
    day: "numeric",
    month: "short",
    year: "numeric",
  })} · ${formatTime(value, locale, timeZone)}`;
}

export function formatRangeDate(
  value: Date,
  locale: AppLocale,
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  return formatDate(value, locale, timeZone);
}

export function formatFullDate(
  value: string | Date | number,
  locale: AppLocale,
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  return formatDate(value, locale, timeZone, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function dayKey(value: string | Date, timeZone: string): string {
  return getZonedDateKey(value, timeZone);
}

export function relativeDayLabel(
  value: string | Date,
  locale: AppLocale,
  labels: { today: string; yesterday: string },
  timeZone: string,
): string {
  const date = new Date(value);
  const now = new Date();
  if (isSameZonedDay(date, now, timeZone)) return labels.today;
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  if (isSameZonedDay(date, yesterday, timeZone)) return labels.yesterday;
  return formatFullDate(date, locale, timeZone);
}

export function toDateTimeLocalValue(
  value: Date | string,
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  return toZonedDateTimeLocalValue(value, timeZone);
}

export function toDateInputValue(
  value: Date | string,
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  return toZonedDateInputValue(value, timeZone);
}

export function parseLocalDateTime(value: string, timeZone: string): Date | null {
  return parseZonedDateTimeLocal(value, timeZone);
}

export function formatRelativeTime(
  value: string | Date,
  locale: AppLocale,
  now = new Date(),
): string {
  const diffSeconds = Math.round((new Date(value).getTime() - now.getTime()) / 1000);
  const formatter = new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: "auto" });
  const abs = Math.abs(diffSeconds);
  if (abs < 60) return formatter.format(Math.round(diffSeconds), "second");
  if (abs < 3600) return formatter.format(Math.round(diffSeconds / 60), "minute");
  if (abs < 86_400) return formatter.format(Math.round(diffSeconds / 3600), "hour");
  if (abs < 604_800) return formatter.format(Math.round(diffSeconds / 86_400), "day");
  if (abs < 2_592_000) return formatter.format(Math.round(diffSeconds / 604_800), "week");
  if (abs < 31_536_000) return formatter.format(Math.round(diffSeconds / 2_592_000), "month");
  return formatter.format(Math.round(diffSeconds / 31_536_000), "year");
}
