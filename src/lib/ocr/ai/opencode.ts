import { parseMeterDate, parseMeterTime } from "@/lib/ocr/meter-parser";
import { buildOpenCodeInstructions } from "@/lib/ocr/ai/prompt";
import type { AiAttempt, AiFailureReason, AiProviderResult, AiReading } from "@/lib/ocr/ai/types";

const URL = "https://opencode.ai/inference/go/systemone/v1/systemone";
const MODELS = ["gemini-decision-1", "gpt-6-luna-decision"];
const TIMEOUT_MS = 8_000;

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;
const VALUE_OPTIONS = [...DIGITS, "blank", "H", "I", "L", "O"];
const DATE_TIME_OPTIONS = [...DIGITS, "blank"];

const VALUE_DESCRIPTIONS: Record<string, string> = {
  ...Object.fromEntries(DIGITS.map((digit) => [digit, `The digit ${digit}`])),
  blank: "No character at this position",
  H: "The letter H",
  I: "The letter I",
  L: "The letter L",
  O: "The letter O",
};

const DATE_TIME_DESCRIPTIONS: Record<string, string> = {
  ...Object.fromEntries(DIGITS.map((digit) => [digit, `The digit ${digit}`])),
  blank: "No character at this position",
};

const AMPM_DESCRIPTIONS: Record<string, string> = {
  AM: "The letters AM",
  PM: "The letters PM",
  blank: "No AM or PM marker",
};

type QuestionType = "choice";

interface Question {
  type: QuestionType;
  instructions: string;
  criteria: Record<string, string>;
}

function choiceQuestion(
  instructions: string,
  options: readonly string[],
  descriptions: Record<string, string>,
): Question {
  return {
    type: "choice",
    instructions,
    criteria: Object.fromEntries(options.map((option) => [option, descriptions[option] ?? null])),
  };
}

export function buildOpenCodeQuestions(): Record<string, Question> {
  return {
    value_hundreds: choiceQuestion(
      "Look at the large glucose value in the center of the display. Which character is in the hundreds position (the leftmost value character)? Choose blank if the value has fewer than three digits.",
      VALUE_OPTIONS,
      VALUE_DESCRIPTIONS,
    ),
    value_tens: choiceQuestion(
      "Which character is in the tens position of the large glucose value?",
      VALUE_OPTIONS,
      VALUE_DESCRIPTIONS,
    ),
    value_units: choiceQuestion(
      "Which character is in the units position (the rightmost value character) of the large glucose value?",
      VALUE_OPTIONS,
      VALUE_DESCRIPTIONS,
    ),
    date_month_tens: choiceQuestion(
      "Look at the date at the top-left. Which character is the first (tens) digit of the month? The instructions state the date order.",
      DATE_TIME_OPTIONS,
      DATE_TIME_DESCRIPTIONS,
    ),
    date_month_units: choiceQuestion(
      "Which character is the second (units) digit of the month?",
      DATE_TIME_OPTIONS,
      DATE_TIME_DESCRIPTIONS,
    ),
    date_day_tens: choiceQuestion(
      "Which character is the first (tens) digit of the day?",
      DATE_TIME_OPTIONS,
      DATE_TIME_DESCRIPTIONS,
    ),
    date_day_units: choiceQuestion(
      "Which character is the second (units) digit of the day?",
      DATE_TIME_OPTIONS,
      DATE_TIME_DESCRIPTIONS,
    ),
    time_hour_tens: choiceQuestion(
      "Look at the time at the top-right. Which character is the first (tens) digit of the hour? Choose blank for a single-digit hour.",
      DATE_TIME_OPTIONS,
      DATE_TIME_DESCRIPTIONS,
    ),
    time_hour_units: choiceQuestion(
      "Which character is the second (units) digit of the hour?",
      DATE_TIME_OPTIONS,
      DATE_TIME_DESCRIPTIONS,
    ),
    time_minute_tens: choiceQuestion(
      "Which character is the first (tens) digit of the minute?",
      DATE_TIME_OPTIONS,
      DATE_TIME_DESCRIPTIONS,
    ),
    time_minute_units: choiceQuestion(
      "Which character is the second (units) digit of the minute?",
      DATE_TIME_OPTIONS,
      DATE_TIME_DESCRIPTIONS,
    ),
    ampm: choiceQuestion(
      "Which AM or PM marker is shown next to the time?",
      ["AM", "PM", "blank"],
      AMPM_DESCRIPTIONS,
    ),
  };
}

interface SystemOneAnswer {
  type?: string;
  choice?: string;
  probabilities?: Record<string, number>;
  confidence?: number;
}

interface SystemOneResponse {
  answers?: Record<string, SystemOneAnswer>;
}

interface Chosen {
  option: string;
  probability: number;
}

function choose(answer: SystemOneAnswer | undefined, allowed: readonly string[]): Chosen | null {
  if (!answer || typeof answer.choice !== "string") return null;
  if (!allowed.includes(answer.choice)) return null;
  const probability =
    typeof answer.probabilities?.[answer.choice] === "number"
      ? answer.probabilities[answer.choice]!
      : typeof answer.confidence === "number"
        ? answer.confidence
        : 0;
  return { option: answer.choice, probability: Math.max(0, Math.min(1, probability)) };
}

function combination(
  chosen: Array<Chosen | null>,
  { allowLeadingBlank = true }: { allowLeadingBlank?: boolean } = {},
): { digits: string; probability: number } | null | "invalid" {
  if (chosen.length === 0) return null;
  if (chosen.some((entry) => !entry)) return null;
  const options = chosen.map((entry) => entry!.option);
  if (options.every((option) => option === "blank")) return null;
  const digits: string[] = [];
  let seenDigit = false;
  for (const option of options) {
    if (option === "blank") {
      if (!allowLeadingBlank && !seenDigit) return "invalid";
      if (seenDigit) return "invalid";
      continue;
    }
    if (!DIGITS.includes(option as (typeof DIGITS)[number])) return "invalid";
    digits.push(option);
    seenDigit = true;
  }
  if (digits.length === 0) return null;
  return {
    digits: digits.join(""),
    probability: Math.min(...chosen.map((entry) => entry!.probability)),
  };
}

export interface OpenCodeReservation {
  id: string;
}

export async function tryOpenCode({
  apiKey,
  imageDataUrl,
  dateFormat = "MD",
  timeoutMs = TIMEOUT_MS,
  reserveAttempt,
  completeAttempt,
  onAttempt,
}: {
  apiKey: string;
  imageDataUrl: string;
  dateFormat?: "MD" | "DM";
  timeoutMs?: number;
  reserveAttempt?: (model: string) => Promise<OpenCodeReservation | null>;
  completeAttempt?: (
    reservation: OpenCodeReservation,
    success: boolean,
    latencyMs: number,
    reason?: AiAttempt["reason"],
  ) => Promise<void>;
  onAttempt?: (attempt: AiAttempt) => void | Promise<void>;
}): Promise<AiProviderResult> {
  const attempts: AiAttempt[] = [];
  const questions = buildOpenCodeQuestions();
  let lastError: AiFailureReason = "unavailable";
  let limitReached = false;

  for (const model of MODELS) {
    const reservation = reserveAttempt ? await reserveAttempt(model) : null;
    if (reserveAttempt && !reservation) {
      limitReached = true;
      break;
    }
    const started = Date.now();
    const finish = async (
      success: boolean,
      reason?: AiAttempt["reason"],
      reading?: AiReading,
    ): Promise<AiProviderResult | null> => {
      const latencyMs = Date.now() - started;
      if (reservation && completeAttempt) {
        await completeAttempt(reservation, success, latencyMs, reason);
      }
      const attempt: AiAttempt = {
        provider: "opencode",
        model,
        latencyMs,
        success,
        reason,
      };
      attempts.push(attempt);
      await onAttempt?.(attempt);
      if (success && reading) {
        return { reading, error: null, attempts };
      }
      return null;
    };

    try {
      const response = await fetch(URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "User-Agent": "sukrify-ocr/1.0",
        },
        body: JSON.stringify({
          model,
          state: [{ type: "image_url", image_url: { url: imageDataUrl } }],
          instructions: buildOpenCodeInstructions(dateFormat),
          questions,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        await response.text().catch(() => "");
        const reason: AiFailureReason =
          response.status === 429
            ? "rate_limited"
            : response.status === 401 || response.status === 403
              ? "auth"
              : response.status === 503
                ? "unavailable"
                : "http_error";
        lastError = reason;
        const finished = await finish(false, reason);
        if (finished) return finished;
        continue;
      }

      const payload = (await response.json()) as SystemOneResponse;
      const answers = payload.answers ?? {};
      const chosenValue = [
        choose(answers.value_hundreds, VALUE_OPTIONS),
        choose(answers.value_tens, VALUE_OPTIONS),
        choose(answers.value_units, VALUE_OPTIONS),
      ];
      if (chosenValue.some((entry) => !entry)) {
        lastError = "invalid_answer";
        await finish(false, lastError);
        continue;
      }
      const valueChoices = chosenValue as Chosen[];
      const rawValue = valueChoices.map((entry) => (entry.option === "blank" ? "" : entry.option)).join("");
      let value: number | null = null;
      let special: "HI" | "LO" | null = null;
      if (rawValue === "HI") special = "HI";
      else if (rawValue === "LO") special = "LO";
      else if (/^\d{1,3}$/.test(rawValue)) {
        const numeric = Number(rawValue);
        if (numeric < 20 || numeric > 600) {
          lastError = "invalid_answer";
          await finish(false, lastError);
          continue;
        }
        value = numeric;
      } else {
        lastError = "invalid_answer";
        await finish(false, lastError);
        continue;
      }

      const month = combination(
        [answers.date_month_tens, answers.date_month_units].map((answer) =>
          choose(answer, DATE_TIME_OPTIONS),
        ) as Array<Chosen | null>,
      );
      const day = combination(
        [answers.date_day_tens, answers.date_day_units].map((answer) =>
          choose(answer, DATE_TIME_OPTIONS),
        ) as Array<Chosen | null>,
      );
      let date: AiReading["date"] = null;
      let dateProbability = 1;
      if (month && day && month !== "invalid" && day !== "invalid") {
        const parsed = parseMeterDate(`${month.digits}-${day.digits}`, "MD");
        if (!parsed) {
          lastError = "invalid_answer";
          await finish(false, lastError);
          continue;
        }
        date = parsed;
        dateProbability = Math.min(month.probability, day.probability);
      } else if (month === "invalid" || day === "invalid") {
        lastError = "invalid_answer";
        await finish(false, lastError);
        continue;
      }

      const hour = combination(
        [answers.time_hour_tens, answers.time_hour_units].map((answer) =>
          choose(answer, DATE_TIME_OPTIONS),
        ) as Array<Chosen | null>,
      );
      const minute = combination(
        [answers.time_minute_tens, answers.time_minute_units].map((answer) =>
          choose(answer, DATE_TIME_OPTIONS),
        ) as Array<Chosen | null>,
      );
      const ampmChoice = choose(answers.ampm, ["AM", "PM", "blank"]);
      let time: AiReading["time"] = null;
      let timeProbability = 1;
      if (hour && minute && hour !== "invalid" && minute !== "invalid") {
        const meridiem =
          ampmChoice && ampmChoice.option !== "blank" ? (ampmChoice.option as "AM" | "PM") : null;
        const parsed = parseMeterTime(
          `${hour.digits}:${minute.digits.padStart(2, "0")}${meridiem ? ` ${meridiem}` : ""}`,
        );
        if (!parsed) {
          lastError = "invalid_answer";
          await finish(false, lastError);
          continue;
        }
        time = {
          hour: parsed.hour,
          minute: parsed.minute,
          hasMeridiem: parsed.hasMeridiem,
          meridiem,
        };
        timeProbability = Math.min(hour.probability, minute.probability);
        if (meridiem && ampmChoice) timeProbability = Math.min(timeProbability, ampmChoice.probability);
      } else if (hour === "invalid" || minute === "invalid") {
        lastError = "invalid_answer";
        await finish(false, lastError);
        continue;
      }

      const confidence = Math.min(
        Math.min(...valueChoices.map((entry) => entry.probability)),
        date ? dateProbability : 1,
        time ? timeProbability : 1,
        ampmChoice && ampmChoice.option !== "blank" ? ampmChoice.probability : 1,
      );
      const reading: AiReading = {
        value,
        special,
        date,
        time,
        unit: null,
        confidence,
        lowConfidence: confidence < 0.6,
      };
      const finished = await finish(true, undefined, reading);
      if (finished) return finished;
    } catch (error) {
      const reason: AiFailureReason =
        error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network";
      lastError = reason;
      const finished = await finish(false, reason);
      if (finished) return finished;
    }
  }

  return {
    reading: null,
    error: limitReached ? "unavailable" : lastError,
    attempts,
    limitReached,
  };
}
