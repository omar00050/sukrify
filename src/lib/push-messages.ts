import type { PushPayload } from "@/lib/push";
import { localePath } from "@/lib/seo";

type PushLocale = "ar" | "en";

function normalizeLocale(locale: string | null | undefined): PushLocale {
  return locale === "en" ? "en" : "ar";
}

function formatValue(value: number, special: string | null, unit: string): string {
  if (special) return special;
  if (unit === "mmol/L") return `${(value / 18).toFixed(1)} mmol/L`;
  return `${value} mg/dL`;
}

export function externalReadingAddedMessage(input: {
  locale: string | null | undefined;
  patientName: string;
  actorName: string;
  value?: number;
  special?: string | null;
  unit?: string;
  count?: number;
  profileUrl: string;
}): PushPayload {
  const locale = normalizeLocale(input.locale);
  const count = input.count ?? 1;
  if (locale === "ar") {
    const body =
      count > 1
        ? `تمت إضافة ${count} قراءات خارجية بواسطة ${input.actorName} — بانتظار موافقتك.`
        : input.value != null
          ? `تمت إضافة قراءة ${formatValue(input.value, input.special ?? null, input.unit ?? "mg/dL")} بواسطة ${input.actorName} — بانتظار موافقتك.`
          : `تمت إضافة قراءة خارجية بواسطة ${input.actorName} — بانتظار موافقتك.`;
    return { title: input.patientName, body, url: localePath(input.profileUrl, locale), tag: "sukrify-external", lang: "ar" };
  }
  const body =
    count > 1
      ? `${input.actorName} added ${count} external readings — awaiting your approval.`
      : input.value != null
        ? `${input.actorName} added a reading of ${formatValue(input.value, input.special ?? null, input.unit ?? "mg/dL")} — awaiting your approval.`
        : `${input.actorName} added an external reading — awaiting your approval.`;
  return { title: input.patientName, body, url: localePath(input.profileUrl, locale), tag: "sukrify-external", lang: "en" };
}

export function externalReadingChangedMessage(input: {
  locale: string | null | undefined;
  patientName: string;
  actorName: string;
  action: "edited" | "deleted";
  profileUrl: string;
}): PushPayload {
  const locale = normalizeLocale(input.locale);
  if (locale === "ar") {
    return {
      title: input.patientName,
      body:
        input.action === "edited"
          ? `قام ${input.actorName} بتعديل قراءة خارجية — راجعها قبل الموافقة.`
          : `قام ${input.actorName} بحذف قراءة خارجية.`,
      url: localePath(input.profileUrl, locale),
      tag: "sukrify-external",
      lang: "ar",
    };
  }
  return {
    title: input.patientName,
    body:
      input.action === "edited"
        ? `${input.actorName} edited an external reading — review it before approving.`
        : `${input.actorName} deleted an external reading.`,
    url: localePath(input.profileUrl, locale),
    tag: "sukrify-external",
    lang: "en",
  };
}

export function readingReviewedMessage(input: {
  locale: string | null | undefined;
  patientName: string;
  status: "approved" | "rejected";
  count?: number;
  profileUrl: string;
}): PushPayload {
  const locale = normalizeLocale(input.locale);
  const count = input.count ?? 1;
  if (locale === "ar") {
    return {
      title: input.patientName,
      body:
        input.status === "approved"
          ? count > 1
            ? `تمت الموافقة على ${count} من قراءاتك.`
            : "تمت الموافقة على قراءتك."
          : count > 1
            ? `تم رفض ${count} من قراءاتك.`
            : "تم رفض قراءتك.",
      url: localePath(input.profileUrl, locale),
      tag: "sukrify-review",
      lang: "ar",
    };
  }
  return {
    title: input.patientName,
    body:
      input.status === "approved"
        ? count > 1
          ? `Your ${count} readings were approved.`
          : "Your reading was approved."
        : count > 1
          ? `Your ${count} readings were rejected.`
          : "Your reading was rejected.",
    url: localePath(input.profileUrl, locale),
    tag: "sukrify-review",
    lang: "en",
  };
}
