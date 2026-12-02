import { describe, expect, it } from "vitest";
import {
  getTimeOfDayBucket,
  getZonedDateKey,
  getZonedParts,
  getZonedPresetRange,
  isValidTimeZone,
  parseZonedDateTimeLocal,
  toZonedDateTimeLocalValue,
  zonedWallTimeToUtc,
} from "@/lib/timezone";

const CAIRO = "Africa/Cairo";

describe("patient timezone helpers", () => {
  it("validates IANA zones", () => {
    expect(isValidTimeZone(CAIRO)).toBe(true);
    expect(isValidTimeZone("Europe/London")).toBe(true);
    expect(isValidTimeZone("Not/AZone")).toBe(false);
  });

  it("groups a 01:00 Cairo reading on the Cairo day, not the UTC day", () => {
    const instant = "2026-01-15T23:00:00.000Z"; // 01:00 on Jan 16 in Cairo
    expect(getZonedDateKey(instant, CAIRO)).toBe("2026-01-16");
    expect(getTimeOfDayBucket(instant, CAIRO)).toBe("night");
    expect(getZonedParts(instant, CAIRO).hour).toBe(1);
  });

  it("handles the Egypt spring-forward boundary", () => {
    const beforeTransition = "2026-04-23T21:59:00.000Z"; // 23:59 Apr 23 EET
    const afterTransition = "2026-04-23T22:00:00.000Z"; // 01:00 Apr 24 EEST
    expect(getZonedDateKey(beforeTransition, CAIRO)).toBe("2026-04-23");
    expect(getZonedDateKey(afterTransition, CAIRO)).toBe("2026-04-24");
    expect(getTimeOfDayBucket(afterTransition, CAIRO)).toBe("night");

    const wall = zonedWallTimeToUtc(
      { year: 2026, month: 4, day: 24, hour: 1, minute: 0 },
      CAIRO,
    );
    expect(toZonedDateTimeLocalValue(wall, CAIRO)).toBe("2026-04-24T01:00");
    expect(getTimeOfDayBucket(wall, CAIRO)).toBe("night");
  });

  it("handles the Egypt fall-back boundary", () => {
    const oneAm = zonedWallTimeToUtc(
      { year: 2026, month: 10, day: 30, hour: 1, minute: 0 },
      CAIRO,
    );
    expect(getZonedParts(oneAm, CAIRO)).toMatchObject({
      year: 2026,
      month: 10,
      day: 30,
      hour: 1,
      minute: 0,
    });
    expect(getZonedDateKey(oneAm, CAIRO)).toBe("2026-10-30");
    expect(getTimeOfDayBucket(oneAm, CAIRO)).toBe("night");
    expect(toZonedDateTimeLocalValue(oneAm, CAIRO)).toBe("2026-10-30T01:00");
  });

  it("converts datetime-local values in the patient zone", () => {
    const parsed = parseZonedDateTimeLocal("2026-07-01T01:00", CAIRO);
    expect(parsed).not.toBeNull();
    expect(toZonedDateTimeLocalValue(parsed!, CAIRO)).toBe("2026-07-01T01:00");
    expect(getZonedDateKey(parsed!, CAIRO)).toBe("2026-07-01");
    expect(getTimeOfDayBucket(parsed!, CAIRO)).toBe("night");
  });

  it("builds 7 local-day ranges in the patient zone across a DST change", () => {
    const now = new Date("2026-04-24T12:00:00.000Z");
    const range = getZonedPresetRange(7, CAIRO, now);
    expect(getZonedDateKey(range.from, CAIRO)).toBe("2026-04-18");
    expect(getZonedDateKey(range.to, CAIRO)).toBe("2026-04-24");
    expect(getZonedParts(range.from, CAIRO).hour).toBe(0);
    expect(getZonedParts(range.to, CAIRO).hour).toBe(23);
  });
});
