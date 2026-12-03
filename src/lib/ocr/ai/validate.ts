import { z } from "zod";
import { parseMeterDate, parseMeterTime } from "@/lib/ocr/meter-parser";
import type { AiFailureReason, AiReading } from "@/lib/ocr/ai/types";

const MD_PATTERN = /^(\d{1,2})\s*[-/.]\s*(\d{1,2})$/;
const ISO_DATE_PATTERN = /^\d{4}-(\d{1,2})-(\d{1,2})$/;

const aiAnswerSchema = z
  .object({
    value: z.union([z.number(), z.string(), z.null()]).optional(),
    date: z.union([z.string(), z.null()]).optional(),
    time: z.union([z.string(), z.null()]).optional(),
    ampm: z.union([z.string(), z.null()]).optional(),
    unit: z.union([z.string(), z.null()]).optional(),
    confidence: z.union([z.number(), z.string(), z.null()]).optional(),
  })
  .passthrough();

export function parseJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(trimmed.slice(start, end + 1));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function text(value: unknown): string | null {
  return typeof value === "string" ? value.trim() : null;
}

function normalizeUnit(value: unknown): "mg/dL" | "mmol/L" | null {
  const raw = text(value)?.toLowerCase().replace(/\s+/g, "");
  if (!raw) return null;
  if (raw.includes("mmol")) return "mmol/L";
  if (raw.includes("mg")) return "mg/dL";
  return null;
}

function parseNumeric(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const raw = text(value);
  if (!raw) return null;
  if (!/^\d+(?:\.\d+)?$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseConfidence(value: unknown): number {
  const parsed = parseNumeric(value);
  if (parsed == null) return 0.5;
  const normalized = parsed > 1 && parsed <= 100 ? parsed / 100 : parsed;
  return Math.max(0, Math.min(1, normalized));
}

export interface ValidatedAiAnswer {
  reading?: AiReading;
  reason?: AiFailureReason;
}

export function validateAiAnswer(raw: unknown): ValidatedAiAnswer {
  const answer =
    typeof raw === "string"
      ? parseJsonObject(raw)
      : raw && typeof raw === "object" && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : null;
  if (!answer) return { reason: "invalid_json" };
  const parsedAnswer = aiAnswerSchema.safeParse(answer);
  if (!parsedAnswer.success) return { reason: "invalid_answer" };
  const answerData = parsedAnswer.data;

  const valueText = text(answerData.value);
  let special: "HI" | "LO" | null = null;
  if (valueText && /^hi$/i.test(valueText)) special = "HI";
  else if (valueText && /^lo$/i.test(valueText)) special = "LO";

  const unit = normalizeUnit(answerData.unit);
  let value: number | null = null;
  if (!special) {
    const numeric = parseNumeric(answerData.value);
    if (numeric == null) return { reason: "no_value" };
    const mg = unit === "mmol/L" ? Math.round(numeric * 18) : Math.round(numeric);
    if (!Number.isInteger(mg) || mg < 20 || mg > 600) return { reason: "invalid_answer" };
    value = mg;
  }

  let date: AiReading["date"] = null;
  const dateText = text(answerData.date);
  if (dateText) {
    const iso = dateText.match(ISO_DATE_PATTERN);
    const separated = dateText.match(MD_PATTERN);
    const monthDay = iso ? `${iso[1]}-${iso[2]}` : separated ? `${separated[1]}-${separated[2]}` : null;
    if (!monthDay) return { reason: "invalid_answer" };
    const parsed = parseMeterDate(monthDay, "MD");
    if (!parsed) return { reason: "invalid_answer" };
    date = parsed;
  }

  let time: AiReading["time"] = null;
  const timeText = text(answerData.time);
  if (timeText) {
    const meridiemText = text(answerData.ampm)?.toUpperCase() ?? "";
    const meridiem =
      meridiemText === "AM" || meridiemText === "PM" ? meridiemText : null;
    const parsed = parseMeterTime(
      meridiem ? `${timeText} ${meridiem}` : timeText,
    );
    if (!parsed) return { reason: "invalid_answer" };
    time = {
      hour: parsed.hour,
      minute: parsed.minute,
      hasMeridiem: parsed.hasMeridiem,
      meridiem,
    };
  }

  const confidence = parseConfidence(answerData.confidence);
  return {
    reading: {
      value,
      special,
      date,
      time,
      unit,
      confidence,
      lowConfidence: confidence < 0.6,
    },
  };
}
