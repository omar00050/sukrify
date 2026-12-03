export type ObjectFit = "cover" | "contain";

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export type Quad = [Point, Point, Point, Point];

export const WARP_MARGIN = 0.08;

export function computeObjectFitRect({
  containerWidth,
  containerHeight,
  mediaWidth,
  mediaHeight,
  fit,
}: {
  containerWidth: number;
  containerHeight: number;
  mediaWidth: number;
  mediaHeight: number;
  fit: ObjectFit;
}): PixelRect {
  if (
    containerWidth <= 0 ||
    containerHeight <= 0 ||
    mediaWidth <= 0 ||
    mediaHeight <= 0
  ) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  const scale =
    fit === "cover"
      ? Math.max(containerWidth / mediaWidth, containerHeight / mediaHeight)
      : Math.min(containerWidth / mediaWidth, containerHeight / mediaHeight);
  const width = mediaWidth * scale;
  const height = mediaHeight * scale;
  return {
    x: (containerWidth - width) / 2,
    y: (containerHeight - height) / 2,
    width,
    height,
  };
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function clampPoint(point: Point): Point {
  return { x: clamp01(point.x), y: clamp01(point.y) };
}

export function mirrorPointX(point: Point): Point {
  return { x: 1 - point.x, y: point.y };
}

export function mirrorQuadX(quad: Quad): Quad {
  return quad.map(mirrorPointX) as Quad;
}

export function expandQuad(quad: Quad, margin = 0.08): Quad {
  const centerX = quad.reduce((sum, point) => sum + point.x, 0) / 4;
  const centerY = quad.reduce((sum, point) => sum + point.y, 0) / 4;
  const scale = 1 + margin * 2;
  return quad.map((point) => ({
    x: Math.min(1, Math.max(0, centerX + (point.x - centerX) * scale)),
    y: Math.min(1, Math.max(0, centerY + (point.y - centerY) * scale)),
  })) as Quad;
}

export function mirrorNormalizedRect<T extends { x: number; width: number }>(rect: T): T {
  return { ...rect, x: 1 - (rect.x + rect.width) };
}

export function sourcePointToDisplayPoint(point: Point, mirrored: boolean): Point {
  return mirrored ? mirrorPointX(point) : point;
}

export function displayPointToSourcePoint(point: Point, mirrored: boolean): Point {
  return mirrored ? mirrorPointX(point) : point;
}

export function displayPointToMediaPixels(
  point: Point,
  contentRect: PixelRect,
  mediaWidth: number,
  mediaHeight: number,
): Point {
  if (contentRect.width <= 0 || contentRect.height <= 0) return { x: 0, y: 0 };
  return {
    x: ((point.x - contentRect.x) / contentRect.width) * mediaWidth,
    y: ((point.y - contentRect.y) / contentRect.height) * mediaHeight,
  };
}

export function quadBounds(quad: Quad): { x: number; y: number; width: number; height: number } {
  const xs = quad.map((point) => point.x);
  const ys = quad.map((point) => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function quadToPolygonPoints(quad: Quad, mirrored: boolean): string {
  return quad
    .map((point) => {
      const display = sourcePointToDisplayPoint(point, mirrored);
      return `${display.x * 100},${display.y * 100}`;
    })
    .join(" ");
}

export function sortQuadPoints(points: Point[]): Quad {
  const sortedBySum = [...points].sort((a, b) => a.x + a.y - (b.x + b.y));
  const sortedByDiff = [...points].sort((a, b) => a.y - a.x - (b.y - b.x));
  return [
    sortedBySum[0]!,
    sortedByDiff[0]!,
    sortedBySum[sortedBySum.length - 1]!,
    sortedByDiff[sortedByDiff.length - 1]!,
  ];
}
