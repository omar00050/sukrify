import { describe, expect, it } from "vitest";
import { calculateStats, findDuplicateKind, getGlucoseStatus, getPresetRange, toDisplayGlucose } from "@/lib/glucose";
import type { ReadingDTO } from "@/types/domain";

function reading(partial: Partial<ReadingDTO> & Pick<ReadingDTO, "value" | "measuredAt">): ReadingDTO {
  return {
    id: partial.id ?? "reading",
    patientId: partial.patientId ?? "patient",
    value: partial.value,
    special: partial.special ?? null,
    measuredAt: partial.measuredAt,
    context: partial.context ?? null,
    note: partial.note ?? null,
    source: partial.source ?? "manual",
    insulinDoses: partial.insulinDoses ?? [],
    createdAt: partial.createdAt ?? new Date().toISOString(),
    updatedAt: partial.updatedAt ?? new Date().toISOString(),
  };
}

describe("glucose status thresholds", () => {
  it("classifies the ADA/consensus boundaries", () => {
    expect(getGlucoseStatus(53)).toBe("veryLow");
    expect(getGlucoseStatus(54)).toBe("low");
    expect(getGlucoseStatus(69)).toBe("low");
    expect(getGlucoseStatus(70)).toBe("inRange");
    expect(getGlucoseStatus(180)).toBe("inRange");
    expect(getGlucoseStatus(181)).toBe("high");
    expect(getGlucoseStatus(250)).toBe("high");
    expect(getGlucoseStatus(251)).toBe("veryHigh");
  });

  it("overrides numeric values for HI and LO", () => {
    expect(getGlucoseStatus(600, "HI")).toBe("veryHigh");
    expect(getGlucoseStatus(20, "LO")).toBe("veryLow");
  });

  it("converts to mmol/L for display", () => {
    expect(toDisplayGlucose(180, "mmol/L")).toBe(10);
    expect(toDisplayGlucose(100, "mg/dL")).toBe(100);
  });
});

describe("stats", () => {
  const readings = [
    reading({ id: "1", value: 60, measuredAt: "2026-11-01T08:00:00.000Z" }),
    reading({ id: "2", value: 100, measuredAt: "2026-11-02T08:00:00.000Z" }),
    reading({ id: "3", value: 200, measuredAt: "2026-11-03T08:00:00.000Z" }),
    reading({ id: "4", value: 300, measuredAt: "2026-11-04T08:00:00.000Z" }),
  ];

  it("computes average, range, standard deviation and TIR", () => {
    const stats = calculateStats(readings);
    expect(stats.count).toBe(4);
    expect(stats.average).toBe(165);
    expect(stats.min).toBe(60);
    expect(stats.max).toBe(300);
    expect(stats.stdDev).toBeCloseTo(93.14, 1);
    expect(stats.inRangePercent).toBe(25);
    expect(stats.gmi).toBeCloseTo(7.2568, 3);
    expect(stats.categories).toEqual({
      veryLow: 0,
      low: 1,
      inRange: 1,
      high: 1,
      veryHigh: 1,
    });
  });

  it("handles empty data", () => {
    const stats = calculateStats([]);
    expect(stats.count).toBe(0);
    expect(stats.gmi).toBe(0);
    expect(stats.inRangePercent).toBe(0);
  });
});

describe("duplicate detection", () => {
  it("detects exact duplicates in the same minute", () => {
    expect(
      findDuplicateKind(
        { value: 120, measuredAt: "2026-11-03T08:00:10.000Z", special: null },
        [{ value: 120, measuredAt: "2026-11-03T08:00:59.000Z", special: null }],
      ),
    ).toBe("exact");
  });

  it("detects possible duplicates within five minutes", () => {
    expect(
      findDuplicateKind(
        { value: 120, measuredAt: "2026-11-03T08:04:00.000Z", special: null },
        [{ value: 120, measuredAt: "2026-11-03T08:00:00.000Z", special: null }],
      ),
    ).toBe("possible");
    expect(
      findDuplicateKind(
        { value: 120, measuredAt: "2026-11-03T08:06:00.000Z", special: null },
        [{ value: 120, measuredAt: "2026-11-03T08:00:00.000Z", special: null }],
      ),
    ).toBe("none");
  });

  it("ignores different values at the same time", () => {
    expect(
      findDuplicateKind(
        { value: 121, measuredAt: "2026-11-03T08:00:00.000Z", special: null },
        [{ value: 120, measuredAt: "2026-11-03T08:00:00.000Z", special: null }],
      ),
    ).toBe("none");
  });
});

describe("range presets", () => {
  it("includes the full selected number of local days", () => {
    const now = new Date(2026, 11, 2, 15, 30);
    const range = getPresetRange(7, now);
    expect(range.from.getDate()).toBe(26);
    expect(range.from.getMonth()).toBe(10);
    expect(range.to.getDate()).toBe(2);
  });
});
