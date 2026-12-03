import { describe, expect, it } from "vitest";
import { validateDraft, type BatchDraft } from "@/components/batch/batch-types";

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
