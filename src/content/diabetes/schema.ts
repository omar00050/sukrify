import type { AppLocale } from "@/lib/dates";

export type Copy = Record<AppLocale, string>;

export const DIABETES_PAGE_IDS = [
  "hub",
  "what-is",
  "types",
  "symptoms",
  "levels",
  "hba1c",
  "high-low",
  "measure",
] as const;

export type DiabetesPageId = (typeof DIABETES_PAGE_IDS)[number];

export type DiabetesSeoKey =
  | "diabetes"
  | "diabetesWhatIs"
  | "diabetesTypes"
  | "diabetesSymptoms"
  | "diabetesLevels"
  | "diabetesHba1c"
  | "diabetesHighLow"
  | "diabetesMeasure";

export type FigureKey =
  | "insulin-glucose"
  | "glucose-ranges"
  | "hba1c-scale"
  | "symptoms-grid"
  | "measure-steps"
  | "types-overview"
  | "high-low-signs";

export type Tone = "info" | "tip" | "warning" | "danger";

export interface FigureAsset {
  src: string;
  width: number;
  height: number;
  alt: Copy;
}

export interface SourceRef {
  name: Copy;
  url: string;
}

export interface FaqItem {
  question: Copy;
  answer: Copy;
}

export type Block =
  | { kind: "prose"; title?: Copy; paragraphs: Copy[] }
  | {
      kind: "list";
      title?: Copy;
      intro?: Copy;
      items: Copy[];
      note?: Copy;
      tone?: Tone;
    }
  | { kind: "steps"; title?: Copy; intro?: Copy; items: Array<{ title: Copy; body: Copy }> }
  | {
      kind: "table";
      title?: Copy;
      intro?: Copy;
      headers: Copy[];
      rows: Copy[][];
      note?: Copy;
    }
  | { kind: "callout"; tone: Tone; title: Copy; paragraphs: Copy[] }
  | {
      kind: "links";
      title: Copy;
      items: Array<{ label: Copy; href: string; description?: Copy }>;
    }
  | { kind: "figure"; figure: FigureKey; caption?: Copy }
  | { kind: "page-grid" };

export interface DiabetesPageMeta {
  id: DiabetesPageId;
  seoKey: DiabetesSeoKey;
  path: string;
  order: number;
  nav: Copy;
  summary: Copy;
  title: Copy;
  description: Copy;
  ogSubtitle: Copy;
  h1: Copy;
  lead: Copy;
  heroFigure?: FigureKey;
  lastReviewed: string;
  medicallyReviewedBy: string;
  intents: string[];
}

export interface DiabetesPage {
  meta: DiabetesPageMeta;
  sections: Block[];
  faq: FaqItem[];
  sources: SourceRef[];
  related: DiabetesPageId[];
}

export const REVIEW_DATE = "2026-12-06";

export function copy(locale: AppLocale, value: Copy): string {
  return value[locale];
}

export function formatReviewDate(locale: AppLocale, isoDate: string): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${isoDate}T12:00:00Z`));
}
