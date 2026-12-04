import { describe, expect, it } from "vitest";
import { computeViewportMetrics } from "@/lib/viewport";

describe("computeViewportMetrics", () => {
  it("reports no inset when the keyboard is closed", () => {
    expect(
      computeViewportMetrics({
        layoutHeight: 844,
        visualHeight: 844,
        visualOffsetTop: 0,
        scale: 1,
      }),
    ).toEqual({ visualViewportHeight: 844, keyboardInset: 0 });
  });

  it("resizes with the layout on Android (resizes-content)", () => {
    // The layout viewport itself shrinks, so there is no separate overlap.
    expect(
      computeViewportMetrics({
        layoutHeight: 500,
        visualHeight: 500,
        visualOffsetTop: 0,
        scale: 1,
      }),
    ).toEqual({ visualViewportHeight: 500, keyboardInset: 0 });
  });

  it("computes the keyboard overlap on iOS (visual viewport shrinks)", () => {
    expect(
      computeViewportMetrics({
        layoutHeight: 844,
        visualHeight: 508,
        visualOffsetTop: 0,
        scale: 1,
      }),
    ).toEqual({ visualViewportHeight: 508, keyboardInset: 336 });
  });

  it("subtracts the visual scroll offset while the keyboard is open", () => {
    expect(
      computeViewportMetrics({
        layoutHeight: 844,
        visualHeight: 508,
        visualOffsetTop: 120,
        scale: 1,
      }),
    ).toEqual({ visualViewportHeight: 508, keyboardInset: 216 });
  });

  it("ignores pinch-zoom so dialogs do not shrink", () => {
    expect(
      computeViewportMetrics({
        layoutHeight: 844,
        visualHeight: 400,
        visualOffsetTop: 80,
        scale: 1.8,
      }),
    ).toEqual({ visualViewportHeight: 844, keyboardInset: 0 });
  });

  it("falls back safely when nothing is measurable", () => {
    expect(
      computeViewportMetrics({
        layoutHeight: 0,
        visualHeight: 0,
        visualOffsetTop: 0,
        scale: 1,
      }),
    ).toEqual({ visualViewportHeight: 0, keyboardInset: 0 });
  });
});
