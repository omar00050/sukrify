import type {
  ReadingContext,
  ReadingInput,
  ReadingSource,
  SpecialValue,
  GlucoseUnit,
} from "@/types/domain";
import type { OcrDebug, OcrWarning, ReadingExtraction } from "@/lib/ocr";
import type { DigitModelStatus } from "@/lib/ocr/digit-model/shared";
import { buildAiMeasuredAt, type AiResponse } from "@/lib/ocr/ai-client";
import { evaluateAiDateCheck } from "@/lib/ocr/ai-date-check";
import { toDateTimeLocalValue } from "@/lib/dates";
import { fromDisplayGlucose, normalizeReadingValue, toDisplayGlucose } from "@/lib/glucose";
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

/**
 * Applies an AI reading to a draft so the row reflects the settled result:
 * filled fields clear their "missing" warnings, and the failure state is
 * dropped once the row holds any value. A failed AI pass never erases what
 * the device or server already read.
 */
export function applyAiResponseToDraft(
  draft: BatchDraft,
  response: AiResponse,
  { unit, timeZone, otherDates }: { unit: GlucoseUnit; timeZone: string; otherDates: Date[] },
): BatchDraft {
  if (!response.reading) {
    const aiStatus =
      response.paidStatus === "limit"
        ? "unavailable"
        : response.paidAvailable
          ? "offer"
          : "idle";
    return { ...draft, aiStatus };
  }
  const reading = response.reading;
  const aiHasValue = Boolean(reading.special) || reading.value != null;
  const deviceHasValue = Boolean(draft.special) || draft.value !== "";
  const deviceValueConfident =
    deviceHasValue &&
    draft.confidence != null &&
    draft.confidence >= 55 &&
    !draft.warnings.includes("value_missing") &&
    !draft.warnings.includes("low_confidence");
  const aiMg = reading.special ? null : reading.value;
  const deviceMg = draft.special ? null : draftMgValue(draft, unit);
  const valuesAgree =
    aiHasValue &&
    (reading.special
      ? reading.special === draft.special
      : aiMg != null && deviceMg != null && aiMg === deviceMg);
  let applyAiValue = aiHasValue;
  let aiCheck = response.agreement === "check";
  if (!draft.editedValue && deviceValueConfident && aiHasValue) {
    if (valuesAgree) {
      applyAiValue = false;
    } else if (response.agreement === "high") {
      applyAiValue = true;
      aiCheck = true;
    } else {
      applyAiValue = false;
      aiCheck = true;
    }
  }
  const valueApplied = applyAiValue && !draft.editedValue;
  const patch: Partial<BatchDraft> = {
    aiStatus: "idle",
    aiAssisted: true,
    expanded: true,
    aiCheck: aiCheck && !draft.editedValue,
    dateCheck: false,
  };
  const warnings = new Set<OcrWarning>(draft.warnings);
  if (valueApplied) {
    warnings.delete("low_confidence");
    if (reading.lowConfidence) warnings.add("low_confidence");
    if (reading.special) {
      patch.value = "";
      patch.special = reading.special;
      patch.confidence = Math.round(reading.confidence * 100);
    } else if (reading.value != null) {
      patch.value = String(toDisplayGlucose(reading.value, unit));
      patch.special = null;
      patch.confidence = Math.round(reading.confidence * 100);
    }
  }
  if (valueApplied || deviceHasValue) warnings.delete("value_missing");
  let dateApplied = false;
  let timeApplied = false;
  let meridiemRequired = draft.meridiemRequired;
  let meridiem = draft.meridiem;
  if (!draft.editedDate) {
    const timeMatch = draft.measuredAt.match(/T(\d{1,2}):(\d{2})/);
    const fallbackTime = timeMatch
      ? { hour: Number(timeMatch[1]), minute: Number(timeMatch[2]) }
      : null;
    const measured = buildAiMeasuredAt(reading, timeZone, fallbackTime);
    if (measured) {
      const localValue = toDateTimeLocalValue(measured.measuredAt, timeZone);
      patch.measuredAt = localValue;
      patch.dateAssumedYear = measured.assumedYear;
      dateApplied = Boolean(reading.date);
      timeApplied = Boolean(reading.time) || Boolean(fallbackTime);
      const hour = Number(localValue.slice(11, 13));
      const ambiguous = !reading.ampm && hour >= 1 && hour <= 12;
      if (timeApplied && ambiguous) {
        meridiemRequired = true;
        meridiem = null;
      } else if (reading.ampm) {
        meridiemRequired = false;
        meridiem = reading.ampm;
      }
      patch.meridiemRequired = meridiemRequired;
      patch.meridiem = meridiem;
      patch.dateCheck = evaluateAiDateCheck({
        measuredAt: new Date(measured.measuredAt),
        otherDates,
      }).check;
    }
  }
  if (dateApplied) warnings.delete("date_missing");
  if (timeApplied) warnings.delete("time_missing");
  if (meridiemRequired) warnings.add("time_without_meridiem");
  else if (timeApplied) warnings.delete("time_without_meridiem");
  patch.warnings = [...warnings];
  const nextValue = patch.value !== undefined ? patch.value : draft.value;
  const nextSpecial = patch.special !== undefined ? patch.special : draft.special;
  const nextMeasuredAt = patch.measuredAt !== undefined ? patch.measuredAt : draft.measuredAt;
  return {
    ...draft,
    ...patch,
    ocrStatus: nextValue || nextSpecial || nextMeasuredAt ? "ready" : draft.ocrStatus,
  };
}
