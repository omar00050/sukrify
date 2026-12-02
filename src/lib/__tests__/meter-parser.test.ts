import { describe, expect, it } from "vitest";
import {
  inferMeterDate,
  parseMeterDate,
  parseMeterTime,
  parseMeterValue,
} from "@/lib/ocr/meter-parser";

describe("On Call Plus value parsing", () => {
  it("reads a normal seven-segment value", () => {
    expect(parseMeterValue("518")).toEqual({ value: 518, special: null });
    expect(parseMeterValue(" 5 1 8 ")).toEqual({ value: 518, special: null });
  });

  it("recognises HI and LO", () => {
    expect(parseMeterValue("HI")).toEqual({ value: 600, special: "HI" });
    expect(parseMeterValue("H1")).toEqual({ value: 600, special: "HI" });
    expect(parseMeterValue("LO")).toEqual({ value: 20, special: "LO" });
    expect(parseMeterValue("L0")).toEqual({ value: 20, special: "LO" });
  });

  it("ignores implausible values", () => {
    expect(parseMeterValue("12")).toEqual({ value: null, special: null });
    expect(parseMeterValue("hello")).toEqual({ value: null, special: null });
  });
});

describe("On Call Plus date parsing", () => {
  it("reads M-D with different separators", () => {
    expect(parseMeterDate("9-29")).toEqual({ month: 9, day: 29 });
    expect(parseMeterDate("09/29")).toEqual({ month: 9, day: 29 });
    expect(parseMeterDate("0929")).toEqual({ month: 9, day: 29 });
  });

  it("rejects impossible dates", () => {
    expect(parseMeterDate("13-40")).toBeNull();
    expect(parseMeterDate("2-31")).toBeNull();
  });
});

describe("On Call Plus time parsing", () => {
  it("reads time with AM/PM", () => {
    expect(parseMeterTime("7:46 AM")).toEqual({ hour: 7, minute: 46, hasMeridiem: true });
    expect(parseMeterTime("746AM")).toEqual({ hour: 7, minute: 46, hasMeridiem: true });
    expect(parseMeterTime("12:05PM")).toEqual({ hour: 12, minute: 5, hasMeridiem: true });
    expect(parseMeterTime("12:05AM")).toEqual({ hour: 0, minute: 5, hasMeridiem: true });
  });

  it("reads 24-hour digits when AM/PM is missing", () => {
    expect(parseMeterTime("23:10")).toEqual({ hour: 23, minute: 10, hasMeridiem: false });
  });

  it("does not invent a missing hour", () => {
    expect(parseMeterTime("46am")).toBeNull();
  });
});

describe("missing year inference", () => {
  it("uses the current year when the date is not in the future", () => {
    const now = new Date(2026, 11, 2, 12, 0);
    const parsed = inferMeterDate(
      { month: 9, day: 29 },
      { hour: 7, minute: 46, hasMeridiem: true },
      "Africa/Cairo",
      now,
    );
    expect(parsed.measuredAt.getFullYear()).toBe(2026);
    expect(parsed.assumedYear).toBe(false);
  });

  it("uses the previous year when the date would be in the future", () => {
    const now = new Date(2026, 0, 2, 12, 0);
    const parsed = inferMeterDate(
      { month: 12, day: 31 },
      { hour: 7, minute: 46, hasMeridiem: true },
      "Africa/Cairo",
      now,
    );
    expect(parsed.measuredAt.getFullYear()).toBe(2025);
    expect(parsed.assumedYear).toBe(true);
  });
});

describe("meter date inference across Egypt DST", () => {
  it("interprets a 01:00 meter reading in the patient's timezone", () => {
    const now = new Date("2026-04-24T12:00:00.000Z");
    const parsed = inferMeterDate(
      { month: 4, day: 24 },
      { hour: 1, minute: 0, hasMeridiem: true },
      "Africa/Cairo",
      now,
    );
    expect(parsed.measuredAt.toISOString()).toBe("2026-04-23T22:00:00.000Z");
    expect(parsed.assumedYear).toBe(false);
  });
});
