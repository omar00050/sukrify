import { describe, expect, it } from "vitest";
import { calculateStats, findDuplicateKind, getGlucoseStatus, toDisplayGlucose } from "@/lib/glucose";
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
    externalStatus: partial.externalStatus ?? null,
    addedById: partial.addedById ?? null,
    addedByName: partial.addedByName ?? null,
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
    // 4 readings cannot support a GMI estimate.
    expect(stats.gmiAvailable).toBe(false);
    expect(stats.gmi).toBe(0);
    expect(stats.gmiReadings).toBe(4);
    expect(stats.gmiSpanDays).toBe(4);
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
    expect(stats.gmiAvailable).toBe(false);
    expect(stats.gmiReadings).toBe(0);
    expect(stats.gmiSpanDays).toBe(0);
    expect(stats.inRangePercent).toBe(0);
  });

  it("estimates GMI only with 14 non-HI/LO readings across 14 days", () => {
    const many = Array.from({ length: 15 }, (_, index) =>
      reading({
        id: `gmi-${index}`,
        value: 120,
        measuredAt: `2026-11-${String(index + 1).padStart(2, "0")}T08:00:00.000Z`,
      }),
    );
    const stats = calculateStats(many);
    expect(stats.gmiAvailable).toBe(true);
    expect(stats.gmiReadings).toBe(15);
    expect(stats.gmiSpanDays).toBe(15);
    expect(stats.gmi).toBeCloseTo(3.31 + 0.02392 * 120, 4);
    expect(stats.gmiExcludedHigh).toBe(0);
    expect(stats.gmiExcludedLow).toBe(0);
  });

  it("excludes HI/LO readings from GMI and reports how many", () => {
    const values = Array.from({ length: 14 }, (_, index) =>
      reading({
        id: `gmi-${index}`,
        value: 120,
        measuredAt: `2026-11-${String(index + 1).padStart(2, "0")}T08:00:00.000Z`,
      }),
    );
    const withSpecials = [
      ...values,
      reading({
        id: "hi-1",
        value: 600,
        special: "HI",
        measuredAt: "2026-11-05T09:00:00.000Z",
      }),
      reading({
        id: "lo-1",
        value: 20,
        special: "LO",
        measuredAt: "2026-11-06T09:00:00.000Z",
      }),
    ];
    const stats = calculateStats(withSpecials);
    expect(stats.gmiAvailable).toBe(true);
    expect(stats.gmiExcludedHigh).toBe(1);
    expect(stats.gmiExcludedLow).toBe(1);
    expect(stats.gmiReadings).toBe(14);
    // The HI/LO display limits must not move the GMI value.
    expect(stats.gmi).toBeCloseTo(3.31 + 0.02392 * 120, 4);
  });

  it("requires the readings to cover at least 14 days", () => {
    const shortSpan = Array.from({ length: 14 }, (_, index) =>
      reading({
        id: `short-${index}`,
        value: 120,
        measuredAt: `2026-11-0${1 + Math.floor(index / 2)}T0${8 + (index % 2)}:00:00.000Z`,
      }),
    );
    const stats = calculateStats(shortSpan);
    expect(stats.gmiAvailable).toBe(false);
    expect(stats.gmi).toBe(0);
    expect(stats.gmiSpanDays).toBeLessThan(14);
  });

  it("does not estimate GMI from HI/LO-only days", () => {
    const values = Array.from({ length: 14 }, (_, index) =>
      reading({
        id: `mix-${index}`,
        value: 120,
        measuredAt: `2026-11-${String(index + 1).padStart(2, "0")}T08:00:00.000Z`,
      }),
    );
    const mostlySpecials = [
      ...values.slice(0, 13),
      reading({
        id: "hi-2",
        value: 600,
        special: "HI",
        measuredAt: "2026-11-14T08:00:00.000Z",
      }),
    ];
    const stats = calculateStats(mostlySpecials);
    expect(stats.gmiAvailable).toBe(false);
    expect(stats.gmiReadings).toBe(13);
    expect(stats.gmiExcludedHigh).toBe(1);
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


