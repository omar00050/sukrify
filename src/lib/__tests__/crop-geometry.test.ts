import { describe, expect, it } from "vitest";
import {
  computeObjectFitRect,
  displayPointToMediaPixels,
  displayPointToSourcePoint,
  mirrorNormalizedRect,
  mirrorQuadX,
  sortQuadPoints,
  sourcePointToDisplayPoint,
} from "@/lib/ocr/geometry";

describe("crop coordinate mapping", () => {
  it("maps object-fit cover with centered negative offsets", () => {
    const rect = computeObjectFitRect({
      containerWidth: 800,
      containerHeight: 600,
      mediaWidth: 1920,
      mediaHeight: 1080,
      fit: "cover",
    });
    expect(rect.width).toBeCloseTo(1066.67, 2);
    expect(rect.height).toBeCloseTo(600, 5);
    expect(rect.x).toBeCloseTo(-133.33, 2);
    expect(rect.y).toBeCloseTo(0, 5);
  });

  it("maps object-fit contain with centered letterboxing", () => {
    const rect = computeObjectFitRect({
      containerWidth: 800,
      containerHeight: 600,
      mediaWidth: 1920,
      mediaHeight: 1080,
      fit: "contain",
    });
    expect(rect.width).toBeCloseTo(800, 5);
    expect(rect.height).toBeCloseTo(450, 5);
    expect(rect.x).toBeCloseTo(0, 5);
    expect(rect.y).toBeCloseTo(75, 5);
  });

  it("maps display coordinates back to native media pixels", () => {
    const content = { x: -133.333, y: 0, width: 1066.667, height: 600 };
    const center = displayPointToMediaPixels(
      { x: 400, y: 300 },
      content,
      1920,
      1080,
    );
    expect(center.x).toBeCloseTo(960, 2);
    expect(center.y).toBeCloseTo(540, 2);
  });

  it("mirrors source and display coordinates without changing RTL directions", () => {
    const source = { x: 0.1, y: 0.2, width: 0.3, height: 0.25 };
    const display = mirrorNormalizedRect(source);
    expect(display.x).toBeCloseTo(0.6, 8);
    expect(display.width).toBeCloseTo(0.3, 8);
    expect(mirrorNormalizedRect(display).x).toBeCloseTo(source.x, 8);

    const point = { x: 0.2, y: 0.4 };
    const displayed = sourcePointToDisplayPoint(point, true);
    expect(displayed.x).toBeCloseTo(0.8, 8);
    expect(displayPointToSourcePoint(displayed, true).x).toBeCloseTo(0.2, 8);
    expect(sourcePointToDisplayPoint(point, false)).toEqual(point);
  });

  it("mirrors quads and sorts corners into TL, TR, BR, BL order", () => {
    const quad = [
      { x: 0.1, y: 0.2 },
      { x: 0.8, y: 0.25 },
      { x: 0.82, y: 0.8 },
      { x: 0.15, y: 0.78 },
    ] as const;
    const mirrored = mirrorQuadX([...quad]);
    expect(mirrored[0]!.x).toBeCloseTo(0.9, 8);
    const sorted = sortQuadPoints([...quad]);
    expect(sorted[0]).toEqual({ x: 0.1, y: 0.2 });
    expect(sorted[2]).toEqual({ x: 0.82, y: 0.8 });
  });
});
