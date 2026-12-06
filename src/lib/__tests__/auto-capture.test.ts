import { describe, expect, it } from "vitest";
import {
  AUTO_CAPTURE,
  agreeingValue,
  decideAutoCapture,
  fastPathValue,
  normalizeCaptureValue,
  quadStats,
  quadsWithin,
  type RecentDecode,
} from "@/lib/ocr/live/auto-capture";
import type { Quad } from "@/lib/ocr/geometry";
import type { LcdFrameQuality } from "@/lib/ocr/lcd-detector";

// A plausible LCD quad centered in the frame (normalized coordinates).
const QUAD: Quad = [
  { x: 0.2, y: 0.35 },
  { x: 0.8, y: 0.35 },
  { x: 0.8, y: 0.62 },
  { x: 0.2, y: 0.62 },
];

function movedQuad(scaleX: number, scaleY: number): Quad {
  return QUAD.map((point) => ({ x: point.x * scaleX, y: point.y * scaleY })) as Quad;
}

const OK_QUALITY: LcdFrameQuality = {
  sharpness: 80,
  glare: 0.02,
  motionPx: 1,
  motion: 0.002,
  coverage: 0.14,
};

function decode(
  at: number,
  value: string | null,
  confidence = 80,
  extra: Partial<RecentDecode> = {},
): RecentDecode {
  return { at, value, confidence, ...extra };
}

const FAST_DECODE = decode(9_800, "174", 92, {
  sharpness: 90,
  classifier: "agree",
});

function baseInput(overrides: Partial<Parameters<typeof decideAutoCapture>[0]> = {}) {
  return {
    now: 10_000,
    quad: QUAD,
    stableForMs: AUTO_CAPTURE.stableMs + 50,
    quality: OK_QUALITY,
    sharpnessFloor: 20,
    decodes: [decode(9_600, "174"), decode(9_800, "174")],
    lockedValue: null as string | null,
    lastCapturedValue: null as string | null,
    lastCapturedAt: 0,
    sceneLeftSinceCapture: false,
    ...overrides,
  };
}

describe("auto-capture decision", () => {
  it("captures on a stable, sharp LCD with two agreeing valid decodes", () => {
    expect(decideAutoCapture(baseInput()).capture).toBe(true);
  });

  it("never captures without a plausible quad", () => {
    expect(decideAutoCapture(baseInput({ quad: null })).reason).toBe("no-quad");
    const tiny = movedQuad(0.2, 0.2);
    expect(decideAutoCapture(baseInput({ quad: tiny })).capture).toBe(false);
    const wide = movedQuad(1, 6);
    expect(decideAutoCapture(baseInput({ quad: wide })).capture).toBe(false);
  });

  it("never captures an unstable or blurry/glary scene", () => {
    expect(decideAutoCapture(baseInput({ stableForMs: 100 })).reason).toBe("scene-unstable");
    expect(
      decideAutoCapture(baseInput({ quality: { ...OK_QUALITY, sharpness: 4 } })).reason,
    ).toBe("blurry");
    expect(
      decideAutoCapture(baseInput({ quality: { ...OK_QUALITY, glare: 0.3 } })).reason,
    ).toBe("glare");
    expect(decideAutoCapture(baseInput({ quality: null })).reason).toBe("no-quality");
  });

  it("requires two agreeing valid decodes without fast-path proof", () => {
    expect(
      decideAutoCapture(baseInput({ decodes: [decode(9_800, "174")] })).reason,
    ).toBe("no-agreeing-decodes");
    expect(
      decideAutoCapture(baseInput({ decodes: [decode(9_600, "174"), decode(9_800, "188")] }))
        .reason,
    ).toBe("no-agreeing-decodes");
    expect(
      decideAutoCapture(
        baseInput({ decodes: [decode(9_600, "174", 40), decode(9_800, "174", 40)] }),
      ).reason,
    ).toBe("no-agreeing-decodes");
    expect(
      decideAutoCapture(baseInput({ decodes: [decode(1_000, "174"), decode(2_000, "174")] }))
        .reason,
    ).toBe("no-agreeing-decodes");
  });

  it("captures after one decode when it is confident, sharp and model-agreed", () => {
    const fast = decideAutoCapture(
      baseInput({
        decodes: [FAST_DECODE],
        stableForMs: AUTO_CAPTURE.fastPathStableMs + 10,
      }),
    );
    expect(fast.capture).toBe(true);
    expect(fast.value).toBe("174");
  });

  it("keeps the two-decode rule for weaker single decodes", () => {
    const single = (overrides: Partial<RecentDecode>) =>
      baseInput({
        decodes: [decode(9_800, "174", 92, { sharpness: 90, classifier: "agree", ...overrides })],
        stableForMs: AUTO_CAPTURE.fastPathStableMs + 10,
      });
    expect(decideAutoCapture(single({ classifier: "skipped" })).reason).toBe(
      "no-agreeing-decodes",
    );
    expect(decideAutoCapture(single({ classifier: "disagree" })).reason).toBe(
      "no-agreeing-decodes",
    );
    expect(decideAutoCapture(single({ confidence: 70 })).reason).toBe("no-agreeing-decodes");
    expect(decideAutoCapture(single({ sharpness: 8 })).reason).toBe("no-agreeing-decodes");
    expect(
      decideAutoCapture(
        baseInput({ decodes: [FAST_DECODE], stableForMs: AUTO_CAPTURE.fastPathStableMs - 40 }),
      ).reason,
    ).toBe("scene-unstable");
  });

  it("captures immediately from the reader's locked value", () => {
    const locked = decideAutoCapture(
      baseInput({
        decodes: [],
        lockedValue: "174",
        stableForMs: AUTO_CAPTURE.fastPathStableMs + 10,
      }),
    );
    expect(locked.capture).toBe(true);
    expect(locked.value).toBe("174");
  });

  it("never uses an invalid or missing value", () => {
    expect(normalizeCaptureValue(5, null)).toBeNull();
    expect(normalizeCaptureValue(700, null)).toBeNull();
    expect(normalizeCaptureValue(null, null)).toBeNull();
    expect(normalizeCaptureValue(174, null)).toBe("174");
    expect(normalizeCaptureValue(null, "HI")).toBe("HI");
    expect(
      decideAutoCapture(
        baseInput({ decodes: [decode(9_600, null), decode(9_800, null)] }),
      ).capture,
    ).toBe(false);
  });

  it("blocks a duplicate until the meter leaves or the value changes", () => {
    const duplicate = decideAutoCapture(
      baseInput({ lastCapturedValue: "174", lastCapturedAt: 1_000 }),
    );
    expect(duplicate.reason).toBe("duplicate-value");
    expect(
      decideAutoCapture(
        baseInput({ lastCapturedValue: "174", lastCapturedAt: 1_000, sceneLeftSinceCapture: true }),
      ).capture,
    ).toBe(true);
    expect(
      decideAutoCapture(
        baseInput({
          lastCapturedValue: "174",
          lastCapturedAt: 1_000,
          decodes: [decode(9_600, "188"), decode(9_800, "188")],
        }),
      ).capture,
    ).toBe(true);
    // The fast path must not bypass duplicate protection either.
    expect(
      decideAutoCapture(
        baseInput({
          decodes: [FAST_DECODE],
          stableForMs: AUTO_CAPTURE.fastPathStableMs + 10,
          lastCapturedValue: "174",
          lastCapturedAt: 1_000,
        }),
      ).reason,
    ).toBe("duplicate-value");
    expect(
      decideAutoCapture(
        baseInput({ lockedValue: "174", decodes: [], lastCapturedValue: "174", lastCapturedAt: 1_000 }),
      ).reason,
    ).toBe("duplicate-value");
  });

  it("honours the cooldown between captures", () => {
    expect(
      decideAutoCapture(baseInput({ lastCapturedAt: 10_000 - AUTO_CAPTURE.cooldownMs + 100 }))
        .reason,
    ).toBe("cooldown");
  });

  it("agrees only with matching normalized values", () => {
    expect(agreeingValue([decode(9_000, "HI"), decode(9_100, "HI")], 10_000)?.value).toBe("HI");
    expect(agreeingValue([decode(9_000, "174"), decode(9_100, "174")], 10_000)?.count).toBe(2);
  });

  it("exposes the fast-path proof only for confident, sharp, agreed decodes", () => {
    expect(fastPathValue([FAST_DECODE], 10_000, 20)?.value).toBe("174");
    expect(fastPathValue([decode(9_800, "174", 92, { sharpness: 90 })], 10_000, 20)).toBeNull();
    expect(
      fastPathValue([decode(9_800, "174", 60, { sharpness: 90, classifier: "agree" })], 10_000, 20),
    ).toBeNull();
    expect(
      fastPathValue([decode(9_800, "174", 92, { sharpness: 2, classifier: "agree" })], 10_000, 20),
    ).toBeNull();
  });

  it("measures quad geometry and tolerance", () => {
    const stats = quadStats(QUAD);
    expect(stats.width).toBeCloseTo(0.6, 3);
    expect(stats.height).toBeCloseTo(0.27, 3);
    expect(stats.aspect).toBeCloseTo(2.22, 1);
    expect(quadsWithin(QUAD, QUAD, AUTO_CAPTURE.quadTolerance)).toBe(true);
    const moved = QUAD.map((point) => ({ x: point.x + 0.05, y: point.y })) as Quad;
    expect(quadsWithin(QUAD, moved, AUTO_CAPTURE.quadTolerance)).toBe(false);
  });
});
