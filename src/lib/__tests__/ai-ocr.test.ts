import { afterEach, describe, expect, it, vi } from "vitest";
import { parseJsonObject, validateAiAnswer } from "@/lib/ocr/ai/validate";
import { tryOpenCode } from "@/lib/ocr/ai/opencode";
import { serializeAiReading, type AiReading } from "@/lib/ocr/ai/types";

describe("AI answer validation", () => {
  it("parses a clean JSON answer", () => {
    const result = validateAiAnswer(
      '{"value":136,"date":"12-02","time":"12:29","ampm":"PM","unit":"mg/dL","confidence":0.98}',
    );
    expect(result.reading).toMatchObject({
      value: 136,
      special: null,
      date: { month: 12, day: 2 },
      time: { hour: 12, minute: 29, hasMeridiem: true, meridiem: "PM" },
      unit: "mg/dL",
      lowConfidence: false,
    });
  });

  it("accepts code fences and surrounding prose", () => {
    const parsed = parseJsonObject(
      'Here is the reading:\n```json\n{"value": 98}\n```\nThanks',
    );
    expect(parsed).toEqual({ value: 98 });
  });

  it("converts mmol/L and supports HI/LO and numeric strings", () => {
    const mmol = validateAiAnswer({ value: 7.6, unit: "mmol/L", confidence: 0.8 });
    expect(mmol.reading?.value).toBe(137);
    const hi = validateAiAnswer({ value: "HI", confidence: 0.9 });
    expect(hi.reading?.special).toBe("HI");
    const lo = validateAiAnswer({ value: "lo", confidence: 0.9 });
    expect(lo.reading?.special).toBe("LO");
    const text = validateAiAnswer({ value: "162", confidence: 0.7 });
    expect(text.reading?.value).toBe(162);
  });

  it("uses the 24-hour value when no meridiem is supplied", () => {
    const result = validateAiAnswer({ value: 120, time: "21:05", confidence: 0.8 });
    expect(result.reading?.time).toMatchObject({
      hour: 21,
      minute: 5,
      hasMeridiem: false,
      meridiem: null,
    });
  });

  it("rejects out-of-range values and invalid dates", () => {
    expect(validateAiAnswer({ value: 5 }).reason).toBe("invalid_answer");
    expect(validateAiAnswer({ value: 700 }).reason).toBe("invalid_answer");
    expect(validateAiAnswer({ value: 120, date: "13-40" }).reason).toBe("invalid_answer");
    expect(validateAiAnswer({ value: 120, time: "10:75" }).reason).toBe("invalid_answer");
    expect(validateAiAnswer({ date: "12-02" }).reason).toBe("no_value");
    expect(validateAiAnswer("not json").reason).toBe("invalid_json");
  });

  it("flags missing confidence as low confidence", () => {
    const result = validateAiAnswer({ value: 120 });
    expect(result.reading?.confidence).toBe(0.5);
    expect(result.reading?.lowConfidence).toBe(true);
  });

  it("serializes to padded date/time strings", () => {
    const reading: AiReading = {
      value: 95,
      special: null,
      date: { month: 1, day: 2 },
      time: { hour: 9, minute: 5, hasMeridiem: true, meridiem: "AM" },
      unit: "mg/dL",
      confidence: 0.9,
      lowConfidence: false,
    };
    expect(serializeAiReading(reading)).toMatchObject({
      value: 95,
      date: "01-02",
      time: "09:05",
      ampm: "AM",
      confidence: 0.9,
    });
  });
});

function answer(choice: string, probability = 0.9) {
  return { type: "choice", choice, probabilities: { [choice]: probability }, confidence: probability };
}

const openCodeAnswers = {
  value_hundreds: answer("1"),
  value_tens: answer("3"),
  value_units: answer("6"),
  date_month_tens: answer("1", 0.95),
  date_month_units: answer("2", 0.8),
  date_day_tens: answer("0", 0.85),
  date_day_units: answer("2", 0.75),
  time_hour_tens: answer("1"),
  time_hour_units: answer("2"),
  time_minute_tens: answer("2"),
  time_minute_units: answer("9"),
  ampm: answer("PM"),
};

describe("OpenCode System One answers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubFetch(answers: Record<string, unknown>) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ answers }), { status: 200 })),
    );
  }

  it("combines digit questions into a reading with min-digit confidence", async () => {
    stubFetch(openCodeAnswers);
    const result = await tryOpenCode({
      apiKey: "test",
      imageDataUrl: "data:image/jpeg;base64,AAAA",
      dateFormat: "MD",
    });
    expect(result.reading).toMatchObject({
      value: 136,
      special: null,
      date: { month: 12, day: 2 },
      time: { hour: 12, minute: 29, hasMeridiem: true, meridiem: "PM" },
      lowConfidence: false,
    });
    expect(result.reading?.confidence).toBeCloseTo(0.75, 5);
  });

  it("supports single-digit hours and flags low digit confidence", async () => {
    stubFetch({
      ...openCodeAnswers,
      time_hour_tens: answer("blank", 0.9),
      time_hour_units: answer("9", 0.9),
      time_minute_tens: answer("1", 0.5),
      time_minute_units: answer("5", 0.9),
      ampm: answer("AM", 0.95),
    });
    const result = await tryOpenCode({
      apiKey: "test",
      imageDataUrl: "data:image/jpeg;base64,AAAA",
      dateFormat: "MD",
    });
    expect(result.reading?.time).toMatchObject({ hour: 9, minute: 15, meridiem: "AM" });
    expect(result.reading?.lowConfidence).toBe(true);
  });

  it("detects HI from the value positions", async () => {
    stubFetch({
      ...openCodeAnswers,
      value_hundreds: answer("H"),
      value_tens: answer("I"),
      value_units: answer("blank"),
    });
    const result = await tryOpenCode({
      apiKey: "test",
      imageDataUrl: "data:image/jpeg;base64,AAAA",
      dateFormat: "MD",
    });
    expect(result.reading).toMatchObject({ special: "HI", value: null });
  });
});

import { agreementState, finalizeFreeReading } from "@/lib/ocr/ai/free";
import { evaluateAiDateCheck } from "@/lib/ocr/ai-date-check";

function aiReading(value: number | null, confidence = 0.8, extra: Partial<AiReading> = {}): AiReading {
  return {
    value,
    special: null,
    date: null,
    time: null,
    unit: "mg/dL",
    confidence,
    lowConfidence: false,
    ...extra,
  };
}

describe("free provider agreement", () => {
  it("marks high confidence when the on-device hint and a free model agree", () => {
    const result = finalizeFreeReading(
      { value: 162, special: null },
      [{ reading: aiReading(162, 0.7), model: "a" }],
    );
    expect(result.agreement).toBe("high");
    expect(result.reading?.value).toBe(162);
    expect(result.reading?.confidence).toBeGreaterThanOrEqual(0.9);
    expect(result.reading?.lowConfidence).toBe(false);
  });

  it("marks high confidence when two free models agree", () => {
    const result = finalizeFreeReading(
      { value: 62, special: null },
      [
        { reading: aiReading(162, 0.7), model: "a" },
        { reading: aiReading(162, 0.8), model: "b" },
      ],
    );
    expect(result.agreement).toBe("high");
    expect(result.reading?.value).toBe(162);
  });

  it("flags disagreement after the tie-breaker and lowers confidence", () => {
    const result = finalizeFreeReading(
      { value: 62, special: null },
      [
        { reading: aiReading(162, 0.9), model: "a" },
        { reading: aiReading(120, 0.6), model: "b" },
        { reading: aiReading(100, 0.5), model: "c" },
      ],
    );
    expect(result.agreement).toBe("check");
    expect(result.reading?.value).toBe(162);
    expect(result.reading?.lowConfidence).toBe(true);
    expect(result.reading?.confidence).toBeLessThanOrEqual(0.5);
  });

  it("returns single when only one source exists", () => {
    const result = finalizeFreeReading(undefined, [
      { reading: aiReading(162, 0.8), model: "a" },
    ]);
    expect(result.agreement).toBe("single");
    expect(result.reading?.confidence).toBe(0.8);
  });

  it("treats on-device vs one free model disagreement as check", () => {
    const state = agreementState({ value: 162, special: null }, [
      { reading: aiReading(120), model: "a" },
    ]);
    expect(state).toBe("check");
  });
});

describe("AI date sanity check", () => {
  const now = new Date("2026-12-03T12:00:00.000Z");

  it("flags future dates and dates more than 90 days older than the batch", () => {
    expect(
      evaluateAiDateCheck({ measuredAt: new Date("2026-12-05T12:00:00.000Z"), otherDates: [], now })
        .check,
    ).toBe(true);
    expect(
      evaluateAiDateCheck({ measuredAt: new Date("2026-02-01T22:14:00.000Z"), otherDates: [], now })
        .check,
    ).toBe(true);
    expect(
      evaluateAiDateCheck({
        measuredAt: new Date("2026-02-01T22:14:00.000Z"),
        otherDates: [new Date("2026-12-01T22:14:00.000Z")],
        now,
      }).check,
    ).toBe(true);
  });

  it("accepts recent dates", () => {
    expect(
      evaluateAiDateCheck({ measuredAt: new Date("2026-12-01T22:14:00.000Z"), otherDates: [], now })
        .check,
    ).toBe(false);
    expect(
      evaluateAiDateCheck({ measuredAt: new Date("2026-09-10T22:14:00.000Z"), otherDates: [], now })
        .check,
    ).toBe(false);
  });
});

import { buildAiMeasuredAt, type AiReadingPayload } from "@/lib/ocr/ai-client";

describe("AI reading date application", () => {
  const base: AiReadingPayload = {
    value: 174,
    special: null,
    date: "02-01",
    time: null,
    ampm: null,
    unit: "mg/dL",
    confidence: 0.9,
    lowConfidence: false,
  };

  it("applies a date-only AI result with the row's fallback time", () => {
    const result = buildAiMeasuredAt(base, "Africa/Cairo", { hour: 9, minute: 15 });
    expect(result).not.toBeNull();
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Cairo",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date(result!.measuredAt));
    const get = (type: string) => parts.find((part) => part.type === type)?.value;
    expect(get("month")).toBe("02");
    expect(get("day")).toBe("01");
    expect(get("hour")).toBe("09");
    expect(get("minute")).toBe("15");
  });

  it("does not fabricate a time for a date-only AI result without a fallback", () => {
    expect(buildAiMeasuredAt(base, "Africa/Cairo")).toBeNull();
  });

  it("prefers the AI time when it is present", () => {
    const result = buildAiMeasuredAt(
      { ...base, date: "12-01", time: "22:14", ampm: "PM" },
      "Africa/Cairo",
      { hour: 9, minute: 15 },
    );
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Cairo",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date(result!.measuredAt));
    const get = (type: string) => parts.find((part) => part.type === type)?.value;
    expect(get("hour")).toBe("22");
    expect(get("minute")).toBe("14");
  });
});
