import type {
  ReadingContext,
  ReadingInput,
  ReadingSource,
  SpecialValue,
  GlucoseUnit,
} from "@/types/domain";
import type { OcrDebug, OcrWarning, ReadingExtraction } from "@/lib/ocr";
import type { DigitModelStatus } from "@/lib/ocr/digit-model/shared";
import { fromDisplayGlucose, normalizeReadingValue } from "@/lib/glucose";
import { parseZonedDateTimeLocal } from "@/lib/timezone";

export interface DraftDose {
  key: string;
  insulinTypeId: string;
  units: string;
}

export type OcrStatus = "queued" | "processing" | "ready" | "error";

export type AiStatus = "idle" | "reading" | "offer" | "unavailable";

export interface BatchDraft {
  id: string;
  clientId?: string;
  source: ReadingSource;
  imageUrl: string | null;
  value: string;
  special: SpecialValue | null;
  measuredAt: string;
  context: ReadingContext | null;
  note: string;
  doses: DraftDose[];
  ocrStatus: OcrStatus;
  confidence: number | null;
  warnings: OcrWarning[];
  debug?: OcrDebug;
  engine?: ReadingExtraction["engine"] | "server";
  classifier?: DigitModelStatus;
  meridiemRequired: boolean;
  meridiem: "AM" | "PM" | null;
  dateAssumedYear: boolean;
  aiStatus: AiStatus;
  aiAssisted: boolean;
  aiCheck: boolean;
  dateCheck: boolean;
  editedValue: boolean;
  editedDate: boolean;
  expanded: boolean;
  decision: "save" | "skip" | null;
  decisionTouched: boolean;
}

export type DraftIssue = "value" | "date" | "future" | "meridiem" | "insulin" | "processing";

export interface DuplicateInfo {
  kind: "exact" | "possible";
  source: "existing" | "batch";
}

export interface BatchSaveSummary {
  saved: number;
  skipped: number;
}

export function effectiveDecision(
  draft: BatchDraft,
  duplicate: DuplicateInfo | undefined,
): "save" | "skip" {
  if (!duplicate) return "save";
  if (draft.decisionTouched && draft.decision) return draft.decision;
  return duplicate.kind === "exact" ? "skip" : "save";
}

export function draftMgValue(draft: BatchDraft, unit: GlucoseUnit): number | null {
  if (draft.special) return normalizeReadingValue(0, draft.special);
  const parsed = Number(draft.value.replace(",", "."));
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  const value = fromDisplayGlucose(parsed, unit);
  if (value < 20 || value > 600) return null;
  return value;
}

export function validateDraft(
  draft: BatchDraft,
  unit: GlucoseUnit,
  timeZone: string,
): DraftIssue | null {
  if (draft.ocrStatus === "queued" || draft.ocrStatus === "processing") return "processing";
  if (draft.aiStatus === "reading") return "processing";
  if (draftMgValue(draft, unit) == null) return "value";
  if (draft.meridiemRequired && !draft.meridiem) return "meridiem";
  const measured = parseZonedDateTimeLocal(draft.measuredAt, timeZone);
  if (!measured || Number.isNaN(measured.getTime())) return "date";
  if (measured.getTime() > Date.now() + 5 * 60_000) return "future";
  for (const dose of draft.doses) {
    const units = Number(dose.units.replace(",", "."));
    if (!dose.insulinTypeId || !Number.isFinite(units) || units <= 0) return "insulin";
  }
  return null;
}

export function draftCandidate(
  draft: BatchDraft,
  unit: GlucoseUnit,
  timeZone: string,
): Pick<ReadingInput, "value" | "special" | "measuredAt"> | null {
  const value = draftMgValue(draft, unit);
  if (value == null) return null;
  const measured = parseZonedDateTimeLocal(draft.measuredAt, timeZone);
  if (!measured || Number.isNaN(measured.getTime())) return null;
  return {
    value,
    special: draft.special,
    measuredAt: measured.toISOString(),
  };
}

export function draftToReadingInput(
  draft: BatchDraft,
  unit: GlucoseUnit,
  timeZone: string,
): ReadingInput {
  const measured = parseZonedDateTimeLocal(draft.measuredAt, timeZone);
  if (!measured || Number.isNaN(measured.getTime())) {
    throw new Error("Draft date/time is required");
  }
  return {
    clientId: draft.clientId,
    value: draftMgValue(draft, unit) ?? normalizeReadingValue(0, draft.special),
    special: draft.special,
    measuredAt: measured.toISOString(),
    context: draft.context,
    note: draft.note.trim() || null,
    source: draft.source,
    insulinDoses: draft.doses.map((dose) => ({
      insulinTypeId: dose.insulinTypeId,
      units: Number(dose.units.replace(",", ".")),
    })),
  };
}
