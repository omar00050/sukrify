import { describe, expect, it } from "vitest";
import {
  applyAiResponseToDraft,
  validateDraft,
  type BatchDraft,
} from "@/components/batch/batch-types";
import type { AiResponse } from "@/lib/ocr/ai-client";

function draft(overrides: Partial<BatchDraft> = {}): BatchDraft {
  return {
    id: "draft-1",
    source: "camera",
    imageUrl: null,
    value: "163",
    special: null,
    measuredAt: "2026-12-02T21:15",
    context: null,
    note: "",
    doses: [],
    ocrStatus: "ready",
    confidence: 80,
    warnings: [],
    meridiemRequired: false,
    meridiem: null,
    dateAssumedYear: false,
    aiStatus: "idle",
    aiAssisted: false,
    aiCheck: false,
    dateCheck: false,
    editedValue: false,
    editedDate: false,
    expanded: false,
    decision: null,
    decisionTouched: false,
    ...overrides,
  };
}

describe("batch draft validation", () => {
  it("requires a date and time instead of defaulting to now", () => {
    expect(validateDraft(draft({ measuredAt: "" }), "mg/dL", "Africa/Cairo")).toBe("date");
  });

  it("requires an AM/PM choice when the time is ambiguous", () => {
    expect(
      validateDraft(
        draft({
          measuredAt: "2026-12-02T09:15",
          meridiemRequired: true,
          warnings: ["time_without_meridiem"],
        }),
        "mg/dL",
        "Africa/Cairo",
      ),
    ).toBe("meridiem");
  });

  it("accepts the row once the meridiem is chosen", () => {
    expect(
      validateDraft(
        draft({
          measuredAt: "2026-12-02T21:15",
          meridiemRequired: false,
          meridiem: "PM",
          warnings: [],
        }),
        "mg/dL",
        "Africa/Cairo",
      ),
    ).toBeNull();
  });
});

const FAILED_ROW = draft({
  value: "",
  special: null,
  measuredAt: "",
  ocrStatus: "error",
  confidence: null,
  warnings: ["value_missing", "date_missing", "time_missing", "low_confidence"],
  aiStatus: "reading",
  expanded: true,
});

const AI_SUCCESS: AiResponse = {
  reading: {
    value: 174,
    special: null,
    date: "12-02",
    time: "12:29",
    ampm: "PM",
    unit: "mg/dL",
    confidence: 0.97,
    lowConfidence: false,
  },
  agreement: "single",
  paidAvailable: false,
  paidStatus: "disabled",
};

describe("AI settlement of a failed row", () => {
  it("follows the current state once AI reads the photo", () => {
    const next = applyAiResponseToDraft(FAILED_ROW, AI_SUCCESS, {
      unit: "mg/dL",
      timeZone: "Africa/Cairo",
      otherDates: [],
    });
    expect(next.ocrStatus).toBe("ready");
    expect(next.value).toBe("174");
    expect(next.measuredAt).not.toBe("");
    expect(next.warnings).not.toContain("value_missing");
    expect(next.warnings).not.toContain("low_confidence");
    expect(next.warnings).not.toContain("date_missing");
    expect(next.warnings).not.toContain("time_missing");
    expect(next.aiAssisted).toBe(true);
    expect(next.aiStatus).toBe("idle");
  });

  it("keeps the field warnings a failed AI pass could not clear", () => {
    const next = applyAiResponseToDraft(
      FAILED_ROW,
      { reading: null, paidAvailable: false, paidStatus: "disabled" },
      { unit: "mg/dL", timeZone: "Africa/Cairo", otherDates: [] },
    );
    expect(next.ocrStatus).toBe("error");
    expect(next.warnings).toContain("value_missing");
    expect(next.warnings).toContain("date_missing");
    expect(next.aiAssisted).toBe(false);
  });

  it("clears the failure state when the device already read a value", () => {
    const partial = draft({
      value: "163",
      measuredAt: "",
      ocrStatus: "error",
      warnings: ["date_missing", "time_missing"],
      aiStatus: "reading",
    });
    const next = applyAiResponseToDraft(partial, AI_SUCCESS, {
      unit: "mg/dL",
      timeZone: "Africa/Cairo",
      otherDates: [],
    });
    expect(next.ocrStatus).toBe("ready");
    expect(next.warnings).not.toContain("date_missing");
    expect(next.warnings).not.toContain("time_missing");
  });

  it("keeps a low-confidence warning when the AI value is uncertain", () => {
    const next = applyAiResponseToDraft(
      FAILED_ROW,
      {
        ...AI_SUCCESS,
        reading: { ...AI_SUCCESS.reading!, confidence: 0.4, lowConfidence: true },
      },
      { unit: "mg/dL", timeZone: "Africa/Cairo", otherDates: [] },
    );
    expect(next.warnings).toContain("low_confidence");
    expect(next.value).toBe("174");
  });
});
