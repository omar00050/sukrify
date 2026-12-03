import { describe, expect, it } from "vitest";
import {
  DECODE_MAX_INTERVAL_MS,
  DECODE_MIN_INTERVAL_MS,
  nextDecodeInterval,
} from "@/lib/ocr/live/pacing";

describe("live decode pacing", () => {
  it("settles on the ~10 fps floor when decodes are fast", () => {
    let interval = 500;
    for (let index = 0; index < 20; index += 1) {
      interval = nextDecodeInterval(interval, 40);
    }
    expect(interval).toBe(DECODE_MIN_INTERVAL_MS);
  });

  it("backs off when decode latency is high", () => {
    let interval = DECODE_MIN_INTERVAL_MS;
    for (let index = 0; index < 8; index += 1) {
      interval = nextDecodeInterval(interval, 420);
    }
    expect(interval).toBeGreaterThan(420);
    expect(interval).toBeLessThanOrEqual(DECODE_MAX_INTERVAL_MS);
  });

  it("never exceeds the ceiling", () => {
    expect(nextDecodeInterval(DECODE_MAX_INTERVAL_MS, 5000)).toBeLessThanOrEqual(
      DECODE_MAX_INTERVAL_MS,
    );
  });
});
