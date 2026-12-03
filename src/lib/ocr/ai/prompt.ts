import type { DateFormat } from "@/types/domain";

export const AI_JSON_KEYS = [
  "value",
  "date",
  "time",
  "ampm",
  "unit",
  "confidence",
] as const;

export function buildOcrPrompt(dateFormat: DateFormat = "MD"): string {
  const dateOrder =
    dateFormat === "DM"
      ? "The meter displays dates as day-month (D-M). Convert the date you see to month-day in your answer."
      : "The meter displays dates as month-day (M-D).";
  return [
    "You read seven-segment glucose meter LCD displays from photos.",
    "The display usually shows the date at the top-left, the time at the top-right (with AM/PM), and a large glucose value in the center. HI or LO may replace the value.",
    dateOrder,
    "The unit is printed on the meter: mg/dL or mmol/L.",
    "Read only what is clearly visible. Never guess. Use null for any unreadable field.",
    'Return JSON only, with no prose and no markdown, exactly in this shape: {"value": number | "HI" | "LO" | null, "date": "MM-DD" | null, "time": "HH:MM" | null, "ampm": "AM" | "PM" | null, "unit": "mg/dL" | "mmol/L" | null, "confidence": 0-1}',
  ].join(" ");
}

export function buildOpenCodeInstructions(dateFormat: DateFormat = "MD"): string {
  const dateOrder =
    dateFormat === "DM" ? "Dates are shown day-month." : "Dates are shown month-day.";
  return [
    "The state image is a seven-segment glucose meter LCD display.",
    "The large value is in the center, the date is at the top-left, and the 12-hour time with AM/PM is at the top-right.",
    "HI or LO may replace the value.",
    dateOrder,
    "Answer each choice question by reading the requested character position. Use blank when that position has no character.",
  ].join(" ");
}
