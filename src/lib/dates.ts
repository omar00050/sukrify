import { format, isToday, isYesterday, startOfDay } from "date-fns";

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
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" },
): string {
  return new Intl.DateTimeFormat(intlLocale(locale), options).format(new Date(value));
}

export function formatTime(
  value: string | Date | number,
  locale: AppLocale,
  options: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" },
): string {
  return new Intl.DateTimeFormat(intlLocale(locale), options).format(new Date(value));
}

export function formatDateTime(value: string | Date | number, locale: AppLocale): string {
  return `${formatDate(value, locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  })} · ${formatTime(value, locale)}`;
}

export function formatRangeDate(value: Date, locale: AppLocale): string {
  return formatDate(value, locale);
}

export function formatFullDate(value: string | Date | number, locale: AppLocale): string {
  return formatDate(value, locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function dayKey(value: string | Date): string {
  return format(new Date(value), "yyyy-MM-dd");
}

export function relativeDayLabel(
  value: string | Date | number,
  locale: AppLocale,
  labels: { today: string; yesterday: string },
): string {
  const date = new Date(value);
  if (isToday(date)) return labels.today;
  if (isYesterday(date)) return labels.yesterday;
  return formatFullDate(date, locale);
}

export function isSameLocalDay(a: Date, b: Date): boolean {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}

export function toDateTimeLocalValue(value: Date | string): string {
  return format(new Date(value), "yyyy-MM-dd'T'HH:mm");
}

export function toDateInputValue(value: Date | string): string {
  return format(new Date(value), "yyyy-MM-dd");
}

export function parseLocalDateTime(value: string): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatRelativeTime(
  value: string | Date | number,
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
