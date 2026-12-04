export type AiSpecial = "HI" | "LO";

export type AiAgreement = "high" | "check" | "single";

export interface AiDateParts {
  month: number;
  day: number;
}

export interface AiTimeParts {
  hour: number;
  minute: number;
  hasMeridiem: boolean;
  meridiem: "AM" | "PM" | null;
}

export interface AiReading {
  value: number | null;
  special: AiSpecial | null;
  date: AiDateParts | null;
  time: AiTimeParts | null;
  unit: "mg/dL" | "mmol/L" | null;
  confidence: number;
  lowConfidence: boolean;
}

export type AiFailureReason =
  | "timeout"
  | "rate_limited"
  | "auth"
  | "policy"
  | "daily_limit"
  | "http_error"
  | "region_unavailable"
  | "invalid_json"
  | "invalid_answer"
  | "no_value"
  | "no_models"
  | "network"
  | "cancelled"
  | "unavailable";

export interface AiTraceEntry {
  provider: "openrouter" | "gemini" | "opencode" | "digit-model";
  model: string;
  keyIndex?: number;
  status: "succeeded" | "failed" | "cancelled" | "skipped";
  reason?: AiFailureReason | string;
  httpStatus?: number;
  latencyMs?: number;
}

export interface AiAttempt {
  provider: "openrouter" | "gemini" | "opencode";
  model: string;
  keyIndex?: number;
  latencyMs: number;
  success: boolean;
  reason?: AiFailureReason;
  status?: number;
}

export interface AiProviderResult {
  reading: AiReading | null;
  error: AiFailureReason | null;
  attempts: AiAttempt[];
  notice?: string;
  limitReached?: boolean;
}

export interface AiChainResult {
  reading: AiReading | null;
  attempts: AiAttempt[];
  trace?: AiTraceEntry[];
  notice?: string;
  agreement?: AiAgreement | null;
  paidAvailable: boolean;
  paidStatus: "available" | "disabled" | "limit";
}

export interface AiSerializedReading {
  value: number | null;
  special: AiSpecial | null;
  date: string | null;
  time: string | null;
  ampm: "AM" | "PM" | null;
  unit: "mg/dL" | "mmol/L" | null;
  confidence: number;
  lowConfidence: boolean;
}

export function serializeAiReading(reading: AiReading): AiSerializedReading {
  const date = reading.date
    ? `${String(reading.date.month).padStart(2, "0")}-${String(reading.date.day).padStart(2, "0")}`
    : null;
  const time = reading.time
    ? `${String(reading.time.hour).padStart(2, "0")}:${String(reading.time.minute).padStart(2, "0")}`
    : null;
  return {
    value: reading.value,
    special: reading.special,
    date,
    time,
    ampm: reading.time?.meridiem ?? null,
    unit: reading.unit,
    confidence: Math.round(reading.confidence * 100) / 100,
    lowConfidence: reading.lowConfidence,
  };
}
