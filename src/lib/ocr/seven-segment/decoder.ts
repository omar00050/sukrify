import type { DateFormat, SpecialValue } from "@/types/domain";
import {
  parseMeterDate,
  parseMeterTime,
  parseMeterValue,
  type MeterDateParts,
  type MeterTimeParts,
} from "@/lib/ocr/meter-parser";
import { extractCellImage, type ValueDigitCell } from "@/lib/ocr/digit-model/shared";

export interface GrayFrame {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

export interface DebugBox {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  confidence: number;
  segments?: boolean[];
  coverage?: number[];
}

export interface DebugLine {
  x: number;
  y: number;
  width: number;
  height: number;
  boxes: Array<{ x: number; y: number; width: number; height: number }>;
}

export interface RejectedBox extends DebugBox {
  coverage: number[];
}

export interface SevenSegmentDebug {
  binary: {
    width: number;
    height: number;
    data: Uint8Array;
  };
  boxes: DebugBox[];
  rejected?: RejectedBox[];
  lines?: DebugLine[];
}

export interface DigitLayoutEntry {
  char: string;
  confidence: number;
  x: number;
}

export interface SevenSegmentDigitLayout {
  value: DigitLayoutEntry[];
  date: DigitLayoutEntry[];
  time: DigitLayoutEntry[];
  meridiem: "AM" | "PM" | null;
}

export interface SevenSegmentResult {
  ok: boolean;
  value: number | null;
  special: SpecialValue | null;
  valueRaw: string;
  valueConfidence: number;
  date: MeterDateParts | null;
  dateRaw: string;
  dateConfidence: number;
  time: MeterTimeParts | null;
  timeRaw: string;
  timeConfidence: number;
  meridiem: "AM" | "PM" | null;
  confidence: number;
  digitLayout: SevenSegmentDigitLayout;
  valueCells: ValueDigitCell[];
  debug: SevenSegmentDebug;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TextLine {
  x: number;
  y: number;
  width: number;
  height: number;
  boxes: Box[];
}

interface DigitResult {
  char: string;
  confidence: number;
  segments: boolean[];
  coverage?: number[];
  box: Box;
}

const SEGMENT_LOOKUP: Record<string, string> = {
  "1111110": "0",
  "0110000": "1",
  "1101101": "2",
  "1111001": "3",
  "0110011": "4",
  "1011011": "5",
  "1011111": "6",
  "1110000": "7",
  "1111111": "8",
  "1111011": "9",
  "0001110": "L",
  "0110111": "H",
};

const SEGMENTS = [
  [0.14, 0.86, 0.0, 0.14],
  [0.79, 1.0, 0.08, 0.47],
  [0.79, 1.0, 0.53, 0.92],
  [0.14, 0.86, 0.86, 1.0],
  [0.0, 0.21, 0.53, 0.92],
  [0.0, 0.21, 0.08, 0.47],
  [0.24, 0.76, 0.42, 0.58],
] as const;

function makeIntegral(gray: Uint8Array, width: number, height: number): Uint32Array {
  const integral = new Uint32Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let rowSum = 0;
    for (let x = 0; x < width; x += 1) {
      rowSum += gray[y * width + x]!;
      integral[(y + 1) * (width + 1) + (x + 1)] =
        integral[y * (width + 1) + (x + 1)]! + rowSum;
    }
  }
  return integral;
}

function integralRegion(
  integral: Uint32Array,
  width: number,
  left: number,
  top: number,
  right: number,
  bottom: number,
): number {
  return (
    integral[bottom * (width + 1) + right]! -
    integral[top * (width + 1) + right]! -
    integral[bottom * (width + 1) + left]! +
    integral[top * (width + 1) + left]!
  );
}

function blur3x3(source: Uint8Array, width: number, height: number): Uint8Array {
  const result = new Uint8Array(source.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          sum += source[ny * width + nx]!;
          count += 1;
        }
      }
      result[y * width + x] = Math.round(sum / count);
    }
  }
  return result;
}

function removeLongRuns(mask: Uint8Array, width: number, height: number): Uint8Array {
  const result = mask.slice();
  const verticalLimit = Math.max(3, Math.round(height * 0.6));
  for (let x = 0; x < width; x += 1) {
    let start = -1;
    for (let y = 0; y <= height; y += 1) {
      const on = y < height && mask[y * width + x] === 1;
      if (on && start < 0) start = y;
      if (!on && start >= 0) {
        if (y - start >= verticalLimit) {
          for (let yy = start; yy < y; yy += 1) result[yy * width + x] = 0;
        }
        start = -1;
      }
    }
  }
  const horizontalLimit = Math.max(3, Math.round(width * 0.6));
  for (let y = 0; y < height; y += 1) {
    let start = -1;
    for (let x = 0; x <= width; x += 1) {
      const on = x < width && mask[y * width + x] === 1;
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        if (x - start >= horizontalLimit) {
          for (let xx = start; xx < x; xx += 1) result[y * width + xx] = 0;
        }
        start = -1;
      }
    }
  }
  return result;
}

function denoiseMask(mask: Uint8Array, width: number, height: number): Uint8Array {
  const visited = new Uint8Array(mask.length);
  const clean = new Uint8Array(mask.length);
  const stack: number[] = [];
  for (let index = 0; index < mask.length; index += 1) {
    if (!mask[index] || visited[index]) continue;
    stack.length = 0;
    stack.push(index);
    visited[index] = 1;
    const pixels: number[] = [];
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    while (stack.length > 0) {
      const current = stack.pop()!;
      pixels.push(current);
      const x = current % width;
      const y = Math.floor(current / width);
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      const neighbours = [current - 1, current + 1, current - width, current + width];
      for (const neighbour of neighbours) {
        if (
          neighbour < 0 ||
          neighbour >= mask.length ||
          visited[neighbour] ||
          !mask[neighbour]
        ) {
          continue;
        }
        if (Math.abs((neighbour % width) - x) > 1) continue;
        visited[neighbour] = 1;
        stack.push(neighbour);
      }
    }
    if (pixels.length < Math.max(4, Math.round(width * height * 0.00005))) continue;
    const componentWidth = maxX - minX + 1;
    const componentHeight = maxY - minY + 1;
    if (componentWidth > width * 0.92 && componentHeight > height * 0.92) continue;
    if (minX <= 1 || minY <= 1 || maxX >= width - 2 || maxY >= height - 2) {
      continue;
    }
    const widthRatio = componentWidth / width;
    const heightRatio = componentHeight / height;
    const fillRatio = pixels.length / Math.max(1, componentWidth * componentHeight);
    if (heightRatio > 0.6 || widthRatio > 0.38) continue;
    if (widthRatio > 0.22 && heightRatio < 0.02) continue;
    if (heightRatio > 0.32 && widthRatio < 0.02) continue;
    if (widthRatio > 0.25 && heightRatio < 0.015) continue;
    for (const pixel of pixels) clean[pixel] = 1;
  }
  return clean;
}

function countRuns(
  counts: Uint16Array,
  total: number,
  minCount = 1,
): Array<{ start: number; end: number }> {
  const runs: Array<{ start: number; end: number }> = [];
  let start = -1;
  for (let index = 0; index < total; index += 1) {
    const active = counts[index]! >= minCount;
    if (active && start < 0) start = index;
    if (!active && start >= 0) {
      runs.push({ start, end: index - 1 });
      start = -1;
    }
  }
  if (start >= 0) runs.push({ start, end: total - 1 });
  return runs;
}

function mergeRuns(
  runs: Array<{ start: number; end: number }>,
  gap: number,
): Array<{ start: number; end: number }> {
  if (runs.length === 0) return runs;
  const merged = [runs[0]!];
  for (let index = 1; index < runs.length; index += 1) {
    const run = runs[index]!;
    const previous = merged[merged.length - 1]!;
    if (run.start - previous.end - 1 <= gap) previous.end = run.end;
    else merged.push({ ...run });
  }
  return merged;
}

function tightenColumn(
  mask: Uint8Array,
  width: number,
  rowStart: number,
  rowEnd: number,
  columnStart: number,
  columnEnd: number,
): Box[] {
  const localWidth = columnEnd - columnStart + 1;
  const localHeight = rowEnd - rowStart + 1;
  if (localWidth <= 0 || localHeight <= 0) return [];
  const visited = new Uint8Array(localWidth * localHeight);
  const stack: number[] = [];
  const components: Box[] = [];
  for (let ly = 0; ly < localHeight; ly += 1) {
    for (let lx = 0; lx < localWidth; lx += 1) {
      const localIndex = ly * localWidth + lx;
      if (visited[localIndex]) continue;
      const globalIndex = (rowStart + ly) * width + columnStart + lx;
      if (!mask[globalIndex]) continue;
      stack.length = 0;
      stack.push(localIndex);
      visited[localIndex] = 1;
      let minX = lx;
      let maxX = lx;
      let minY = ly;
      let maxY = ly;
      while (stack.length > 0) {
        const current = stack.pop()!;
        const x = current % localWidth;
        const y = Math.floor(current / localWidth);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        const neighbours = [current - 1, current + 1, current - localWidth, current + localWidth];
        for (const neighbour of neighbours) {
          if (neighbour < 0 || neighbour >= visited.length || visited[neighbour]) continue;
          const nx = neighbour % localWidth;
          if (Math.abs(nx - x) > 1) continue;
          if (!mask[(rowStart + Math.floor(neighbour / localWidth)) * width + columnStart + nx]) {
            continue;
          }
          visited[neighbour] = 1;
          stack.push(neighbour);
        }
      }
      components.push({
        x: columnStart + minX,
        y: rowStart + minY,
        width: maxX - minX + 1,
        height: maxY - minY + 1,
      });
    }
  }
  if (components.length === 0) return [];
  const tallest = components.reduce((best, component) =>
    component.height > best.height ? component : best,
  );
  const gapLimit = Math.max(4, Math.round(tallest.height * 0.06));
  const groups: Box[][] = [];
  const assigned = new Array(components.length).fill(false);
  const queue: number[] = [];
  for (let index = 0; index < components.length; index += 1) {
    if (assigned[index]) continue;
    const group: Box[] = [components[index]!];
    assigned[index] = true;
    queue.length = 0;
    queue.push(index);
    while (queue.length > 0) {
      const currentIndex = queue.pop()!;
      const current = components[currentIndex]!;
      for (let otherIndex = 0; otherIndex < components.length; otherIndex += 1) {
        if (assigned[otherIndex]) continue;
        const other = components[otherIndex]!;
        const verticalGap = Math.max(
          0,
          Math.max(current.y, other.y) - Math.min(current.y + current.height, other.y + other.height),
        );
        const horizontalGap = Math.max(
          0,
          Math.max(current.x, other.x) -
            Math.min(current.x + current.width, other.x + other.width),
        );
        if (horizontalGap > 1) continue;
        const comparableHeight =
          Math.min(current.height, other.height) >= tallest.height * 0.5 &&
          verticalGap <= tallest.height * 0.25;
        if (verticalGap > gapLimit && !comparableHeight) continue;
        assigned[otherIndex] = true;
        group.push(other);
        queue.push(otherIndex);
      }
    }
    groups.push(group);
  }
  return groups
    .map((group) => {
      const minX = Math.min(...group.map((box) => box.x));
      const minY = Math.min(...group.map((box) => box.y));
      const maxX = Math.max(...group.map((box) => box.x + box.width));
      const maxY = Math.max(...group.map((box) => box.y + box.height));
      return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
    })
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

function splitLineRows(line: TextLine): TextLine[] {
  if (line.boxes.length <= 1) return [line];
  const centerY = (box: Box) => box.y + box.height / 2;
  const majorHeight = Math.max(4, line.height * 0.12);
  const major = line.boxes.filter((box) => box.height >= majorHeight);
  const minor = line.boxes.filter((box) => box.height < majorHeight);
  if (major.length === 0) return [line];
  const sorted = [...major].sort((a, b) => centerY(a) - centerY(b));
  const threshold = Math.max(6, line.height * 0.25);
  const groups: Box[][] = [];
  let current: Box[] = [];
  for (const box of sorted) {
    if (current.length === 0) {
      current = [box];
      continue;
    }
    const previous = current[current.length - 1]!;
    if (centerY(box) - centerY(previous) > threshold) {
      groups.push(current);
      current = [box];
    } else {
      current.push(box);
    }
  }
  if (current.length > 0) groups.push(current);
  for (const box of minor) {
    let nearest = groups[0]!;
    let nearestDistance = Infinity;
    for (const group of groups) {
      const groupCenter =
        group.reduce((sum, member) => sum + centerY(member), 0) / group.length;
      const distance = Math.abs(centerY(box) - groupCenter);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = group;
      }
    }
    nearest.push(box);
  }
  if (groups.length <= 1) return [line];
  return groups.map((boxes) => {
    const minX = Math.min(...boxes.map((box) => box.x));
    const maxX = Math.max(...boxes.map((box) => box.x + box.width));
    const minY = Math.min(...boxes.map((box) => box.y));
    const maxY = Math.max(...boxes.map((box) => box.y + box.height));
    return {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
      boxes,
    };
  });
}

function findTextLines(mask: Uint8Array, width: number, height: number): TextLine[] {
  const rowCounts = new Uint16Array(height);
  for (let y = 0; y < height; y += 1) {
    let count = 0;
    for (let x = 0; x < width; x += 1) {
      if (mask[y * width + x]) count += 1;
    }
    rowCounts[y] = count;
  }
  const rowRuns = mergeRuns(
    countRuns(rowCounts, height, Math.max(2, Math.round(width * 0.004))),
    Math.max(3, Math.round(height * 0.03)),
  );
  const lines: TextLine[] = [];

  for (const row of rowRuns) {
    const heightInLine = row.end - row.start + 1;
    if (heightInLine < Math.max(3, Math.round(height * 0.012))) continue;
    const columnCounts = new Uint16Array(width);
    for (let x = 0; x < width; x += 1) {
      let count = 0;
      for (let y = row.start; y <= row.end; y += 1) {
        if (mask[y * width + x]) count += 1;
      }
      columnCounts[x] = count;
    }
    const columnRuns = mergeRuns(countRuns(columnCounts, width, 1), 0);
    const boxes: Box[] = [];
    for (const column of columnRuns) {
      boxes.push(...tightenColumn(mask, width, row.start, row.end, column.start, column.end));
    }
    if (boxes.length === 0) continue;
    const minX = Math.min(...boxes.map((box) => box.x));
    const maxX = Math.max(...boxes.map((box) => box.x + box.width));
    const minY = Math.min(...boxes.map((box) => box.y));
    const maxY = Math.max(...boxes.map((box) => box.y + box.height));
    const lineHeight = maxY - minY;
    if (lineHeight < Math.max(3, Math.round(height * 0.012)) || maxX - minX < Math.max(6, Math.round(width * 0.01))) continue;
    lines.push({
      x: minX,
      y: minY,
      width: maxX - minX,
      height: lineHeight,
      boxes,
    });
  }

  return lines.flatMap(splitLineRows);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

function percentile(values: number[], fraction: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * fraction));
  return sorted[index]!;
}

function estimateLineAngle(boxes: Box[]): number {
  if (boxes.length < 2) return 0;
  const meanX = boxes.reduce((sum, box) => sum + box.x + box.width / 2, 0) / boxes.length;
  const meanY = boxes.reduce((sum, box) => sum + box.y + box.height / 2, 0) / boxes.length;
  let covariance = 0;
  let variance = 0;
  for (const box of boxes) {
    const x = box.x + box.width / 2 - meanX;
    const y = box.y + box.height / 2 - meanY;
    covariance += x * y;
    variance += x * x;
  }
  if (variance === 0) return 0;
  return Math.max(-0.16, Math.min(0.16, Math.atan(covariance / variance)));
}

function coverage(
  mask: Uint8Array,
  imageWidth: number,
  box: Box,
  angle: number,
  zone: readonly [number, number, number, number],
): number {
  const samplesX = 12;
  const samplesY = 7;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  let on = 0;
  let total = 0;
  for (let sy = 0; sy < samplesY; sy += 1) {
    for (let sx = 0; sx < samplesX; sx += 1) {
      const u = zone[0] + ((sx + 0.5) / samplesX) * (zone[1] - zone[0]);
      const v = zone[2] + ((sy + 0.5) / samplesY) * (zone[3] - zone[2]);
      const dx = (u - 0.5) * box.width;
      const dy = (v - 0.5) * box.height;
      const px = Math.round(cx + dx * cos - dy * sin);
      const py = Math.round(cy + dx * sin + dy * cos);
      total += 1;
      if (px < 0 || py < 0 || px >= imageWidth) continue;
      if (mask[py * imageWidth + px]) on += 1;
    }
  }
  return total === 0 ? 0 : on / total;
}

function decodeDigit(
  mask: Uint8Array,
  imageWidth: number,
  box: Box,
  angle: number,
): DigitResult | null {
  const aspect = box.width / Math.max(1, box.height);
  if (aspect < 0.12) {
    return {
      char: "1",
      confidence: 72,
      segments: [false, true, true, false, false, false, false],
      box,
    };
  }
  if (aspect < 0.34) {
    const b = coverage(mask, imageWidth, box, angle, SEGMENTS[1]);
    const c = coverage(mask, imageWidth, box, angle, SEGMENTS[2]);
    if (b > 0.12 || c > 0.12) {
      return {
        char: "1",
        confidence: Math.round(55 + Math.min(b, c) * 44),
        segments: [false, true, true, false, false, false, false],
        box,
      };
    }
  }

  const coverages = SEGMENTS.map((zone) => coverage(mask, imageWidth, box, angle, zone));
  const threshold = 0.22;
  const bits = coverages.map((value) => value >= threshold);
  const key = bits.map((bit) => (bit ? "1" : "0")).join("");

  let char = SEGMENT_LOOKUP[key] ?? null;
  let ambiguity = 0;
  if (!char) {
    let best: { error: number; distance: number; digit: string } | null = null;
    for (const [candidateKey, candidateDigit] of Object.entries(SEGMENT_LOOKUP)) {
      let distance = 0;
      let error = 0;
      for (let index = 0; index < 7; index += 1) {
        const expectedOn = candidateKey[index] === "1";
        if (expectedOn !== bits[index]) distance += 1;
        error += expectedOn ? 1 - coverages[index]! : coverages[index]!;
      }
      if (
        distance <= 1 &&
        (!best ||
          error < best.error - 1e-6 ||
          (Math.abs(error - best.error) <= 1e-6 && distance < best.distance))
      ) {
        best = { error, distance, digit: candidateDigit };
      }
    }
    if (!best) return null;
    char = best.digit;
    ambiguity = 12;
  }

  const confidences = coverages.map((value) => {
    const distanceFromThreshold = Math.abs(value - threshold);
    return Math.max(20, Math.min(99, 48 + distanceFromThreshold * 320));
  });
  return {
    char,
    confidence: Math.max(20, Math.round(Math.min(...confidences) - ambiguity)),
    segments: bits,
    coverage: coverages,
    box,
  };
}

interface RejectedCandidate {
  box: Box;
  coverage: number[];
}

function decodeLine(
  mask: Uint8Array,
  imageWidth: number,
  line: TextLine,
): { digits: DigitResult[]; angle: number; boxes: Box[]; rejected: RejectedCandidate[] } {
  const tallBoxes = line.boxes.filter((box) => box.height >= line.height * 0.4);
  const medianDigitHeight = median(tallBoxes.map((box) => box.height));
  const minimumDigitHeight = Math.max(4, medianDigitHeight * 0.75);
  const candidates = line.boxes.filter(
    (box) =>
      box.height >= minimumDigitHeight &&
      box.width / Math.max(1, box.height) <= 1.35 &&
      box.width >= 2,
  );
  if (candidates.length === 0) return { digits: [], angle: 0, boxes: [], rejected: [] };
  const maxHeight = Math.max(...candidates.map((box) => box.height));
  const reference = candidates.filter((box) => box.height >= maxHeight * 0.85);
  const geometry = reference.length >= 2 ? reference : candidates;
  const cellHeight = percentile(geometry.map((box) => box.height), 0.75);
  const angle = estimateLineAngle(geometry);
  const referenceTop = median(geometry.map((box) => box.y));
  const referenceX = median(
    geometry.map((box) => box.x + box.width / 2),
  );
  const slope = Math.tan(angle);
  const boxes = candidates.map((box) => ({
    ...box,
    y:
      referenceTop +
      slope * (box.x + box.width / 2 - referenceX),
    height: cellHeight,
  }));
  const digits: DigitResult[] = [];
  const rejected: RejectedCandidate[] = [];
  for (const box of boxes) {
    const digit = decodeDigit(mask, imageWidth, box, angle);
    if (digit) digits.push(digit);
    else {
      rejected.push({
        box,
        coverage: SEGMENTS.map((zone) => coverage(mask, imageWidth, box, angle, zone)),
      });
    }
  }
  return { digits, angle, boxes, rejected };
}

function classifyMeridiem(
  mask: Uint8Array,
  imageWidth: number,
  line: TextLine,
  timeRight: number,
): "AM" | "PM" | null {
  const small = line.boxes
    .filter(
      (box) =>
        box.height >= line.height * 0.18 &&
        box.height < line.height * 0.68 &&
        box.x >= timeRight - line.height * 0.25 &&
        box.width <= box.height * 2,
    )
    .sort((a, b) => a.x - b.x);
  if (small.length === 0) return null;
  const first = small[0]!;
  let lower = 0;
  let upper = 0;
  for (let y = first.y; y < first.y + first.height; y += 1) {
    for (let x = first.x; x < first.x + first.width; x += 1) {
      if (!mask[y * imageWidth + x]) continue;
      if (y - first.y >= first.height / 2) lower += 1;
      else upper += 1;
    }
  }
  const total = lower + upper;
  if (total < 8) return null;
  const lowerRatio = lower / total;
  if (lowerRatio > 0.47) return "AM";
  if (lowerRatio < 0.36) return "PM";
  return null;
}

function topRowGroups(
  mask: Uint8Array,
  imageWidth: number,
  topLine: TextLine,
  dateFormat: DateFormat,
  decoded: { digits: DigitResult[]; boxes: Box[] },
): {
  dateRaw: string;
  dateConfidence: number;
  timeRaw: string;
  timeConfidence: number;
  meridiem: "AM" | "PM" | null;
  dateDigits: DigitResult[];
  timeDigits: DigitResult[];
} {
  const { digits, boxes } = decoded;
  if (digits.length < 4) {
    return {
      dateRaw: "",
      dateConfidence: 0,
      timeRaw: "",
      timeConfidence: 0,
      meridiem: null,
      dateDigits: [],
      timeDigits: [],
    };
  }

  const sorted = [...digits].sort((a, b) => a.box.x - b.box.x);
  let split = -1;
  let largestGap = 0;
  const medianWidth = median(boxes.map((box) => box.width));
  for (let index = 1; index < sorted.length; index += 1) {
    const gap =
      sorted[index]!.box.x - (sorted[index - 1]!.box.x + sorted[index - 1]!.box.width);
    if (gap > largestGap) {
      largestGap = gap;
      split = index;
    }
  }
  const canSplit =
    split > 0 &&
    split < sorted.length &&
    largestGap > Math.max(4, medianWidth * 0.45) &&
    sorted.length >= 6;
  const dateDigits = canSplit ? sorted.slice(0, split) : sorted.slice(0, Math.min(4, sorted.length));
  const timeDigits = canSplit
    ? sorted.slice(split)
    : sorted.length > 4
      ? sorted.slice(4)
      : [];

  const dateRaw = dateDigits.map((digit) => digit.char).join("");
  const timeRaw = timeDigits.map((digit) => digit.char).join("");
  const dateParsed = parseMeterDate(dateRaw, dateFormat);
  const dateConfidence =
    dateParsed && dateDigits.length >= 4
      ? Math.round(Math.min(...dateDigits.map((digit) => digit.confidence)))
      : 0;
  const timeRight =
    timeDigits.length > 0
      ? timeDigits[timeDigits.length - 1]!.box.x +
        timeDigits[timeDigits.length - 1]!.box.width
      : 0;
  const meridiem = classifyMeridiem(mask, imageWidth, topLine, timeRight);
  const timeParsed = parseMeterTime(`${timeRaw}${meridiem ?? ""}`);
  const timeConfidence =
    timeParsed && timeDigits.length >= 3
      ? Math.round(Math.min(...timeDigits.map((digit) => digit.confidence)))
      : 0;

  return {
    dateRaw: dateParsed ? dateRaw : "",
    dateConfidence,
    timeRaw: timeParsed ? `${timeRaw}${meridiem ? ` ${meridiem}` : ""}` : "",
    timeConfidence,
    meridiem,
    dateDigits,
    timeDigits,
  };
}

interface SupplementaryFields {
  dateRaw: string;
  dateConfidence: number;
  timeRaw: string;
  timeConfidence: number;
  meridiem: "AM" | "PM" | null;
  dateDigits: DigitResult[];
  timeDigits: DigitResult[];
  digits: DigitResult[];
  score: number;
}

function digitsFromGroups(
  digits: DigitResult[],
  line: TextLine,
): DigitResult[][] {
  if (digits.length === 0) return [];
  const sorted = [...digits].sort((a, b) => a.box.x - b.box.x);
  const medianWidth = median(sorted.map((digit) => digit.box.width));
  const gapLimit = Math.max(line.height * 0.45, medianWidth * 0.75);
  const groups: DigitResult[][] = [[sorted[0]!]];
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1]!;
    const current = sorted[index]!;
    const gap = current.box.x - (previous.box.x + previous.box.width);
    if (gap > gapLimit) groups.push([current]);
    else groups[groups.length - 1]!.push(current);
  }
  return groups;
}

interface DecodedLine {
  line: TextLine;
  digits: DigitResult[];
  boxes: Box[];
  angle: number;
  rejected: RejectedCandidate[];
}

function findSupplementaryFields(
  mask: Uint8Array,
  imageWidth: number,
  decodedLines: DecodedLine[],
  dateFormat: DateFormat,
): SupplementaryFields {
  const pairs: SupplementaryFields[] = [];
  const dateCandidates: SupplementaryFields[] = [];
  const timeCandidates: SupplementaryFields[] = [];

  for (const decodedEntry of decodedLines) {
    const { line, digits, boxes, angle } = decodedEntry;
    const pair = topRowGroups(mask, imageWidth, line, dateFormat, decodedEntry);
    if (pair.dateRaw && pair.timeRaw) {
      pairs.push({
        ...pair,
        digits: [...pair.dateDigits, ...pair.timeDigits],
        score: Math.min(pair.dateConfidence, pair.timeConfidence),
      });
      continue;
    }

    if (digits.length < 3) continue;
    const groups = digitsFromGroups(digits, line);
    const medianWidth = median(boxes.map((box) => box.width));
    groups.forEach((group, groupIndex) => {
      const raw = group.map((digit) => digit.char).join("");
      const digitsOnly = raw.replace(/\D/g, "");
      if (digitsOnly.length !== 4 && digitsOnly.length !== 3) return;
      const right = group[group.length - 1]!.box.x + group[group.length - 1]!.box.width;
      const meridiem = classifyMeridiem(mask, imageWidth, line, right);
      const confidence = Math.round(
        Math.min(...group.map((digit) => digit.confidence)),
      );

      if (digitsOnly.length === 4 && (groups.length === 1 || groupIndex === 0)) {
        const date = parseMeterDate(raw, dateFormat);
        if (date) {
          dateCandidates.push({
            dateRaw: raw,
            dateConfidence: confidence,
            timeRaw: "",
            timeConfidence: 0,
            meridiem: null,
            dateDigits: group,
            timeDigits: [],
            digits: group,
            score: confidence,
          });
        }
      }

      const isRightmostGroup = groupIndex === groups.length - 1;
      if (
        digitsOnly.length === 3 ||
        meridiem ||
        (digitsOnly.length === 4 && (groups.length === 1 || isRightmostGroup))
      ) {
        const time = parseMeterTime(`${raw}${meridiem ?? ""}`);
        if (time) {
          timeCandidates.push({
            dateRaw: "",
            dateConfidence: 0,
            timeRaw: `${raw}${meridiem ? ` ${meridiem}` : ""}`,
            timeConfidence: confidence,
            meridiem,
            dateDigits: [],
            timeDigits: group,
            digits: group,
            score: confidence,
          });
        }
      }
    });
  }

  if (pairs.length > 0) {
    return pairs.sort((a, b) => b.score - a.score)[0]!;
  }

  const date = dateCandidates.sort((a, b) => b.score - a.score)[0];
  const time = timeCandidates.sort((a, b) => b.score - a.score)[0];
  return {
    dateRaw: date?.dateRaw ?? "",
    dateConfidence: date?.dateConfidence ?? 0,
    timeRaw: time?.timeRaw ?? "",
    timeConfidence: time?.timeConfidence ?? 0,
    meridiem: time?.meridiem ?? null,
    dateDigits: date?.dateDigits ?? [],
    timeDigits: time?.timeDigits ?? [],
    digits: [...(date?.digits ?? []), ...(time?.digits ?? [])],
    score: Math.min(date?.score ?? 0, time?.score ?? 0),
  };
}

export function decodeSevenSegment(
  frame: GrayFrame,
  { dateFormat = "MD", topRowOnly = false }: { dateFormat?: DateFormat; topRowOnly?: boolean } = {},
): SevenSegmentResult {
  const { width, height, data } = frame;
  const emptyDebug: SevenSegmentDebug = {
    binary: { width, height, data: new Uint8Array(width * height) },
    boxes: [],
  };
  const empty: SevenSegmentResult = {
    ok: false,
    value: null,
    special: null,
    valueRaw: "",
    valueConfidence: 0,
    date: null,
    dateRaw: "",
    dateConfidence: 0,
    time: null,
    timeRaw: "",
    timeConfidence: 0,
    meridiem: null,
    confidence: 0,
    digitLayout: { value: [], date: [], time: [], meridiem: null },
    valueCells: [],
    debug: emptyDebug,
  };
  if (width < 40 || height < 30 || data.length < width * height) return empty;

  const gray = new Uint8Array(width * height);
  let min = 255;
  let max = 0;
  for (let index = 0; index < width * height; index += 1) {
    const value = data[index]!;
    gray[index] = value;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  const span = Math.max(1, max - min);
  for (let index = 0; index < gray.length; index += 1) {
    gray[index] = Math.min(255, Math.max(0, ((gray[index]! - min) / span) * 255));
  }
  const blurred = blur3x3(gray, width, height);
  const integral = makeIntegral(blurred, width, height);
  const radius = Math.max(7, Math.round(Math.min(width, height) * 0.035));
  const offset = 10;
  let darkPixels = 0;
  for (const value of blurred) {
    if (value < 110) darkPixels += 1;
  }
  const inverted = darkPixels > blurred.length * 0.58;
  const rawMask = new Uint8Array(width * height);

  for (let y = 0; y < height; y += 1) {
    const top = Math.max(0, y - radius);
    const bottom = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x += 1) {
      const left = Math.max(0, x - radius);
      const right = Math.min(width, x + radius + 1);
      const area = (right - left) * (bottom - top);
      const localMean = integralRegion(integral, width, left, top, right, bottom) / area;
      const value = blurred[y * width + x]!;
      rawMask[y * width + x] = (inverted ? value > localMean + offset : value < localMean - offset)
        ? 1
        : 0;
    }
  }

  const denoised = denoiseMask(rawMask, width, height);
  const lineMask = removeLongRuns(denoised, width, height);
  const binary = new Uint8Array(width * height);
  for (let index = 0; index < denoised.length; index += 1) {
    binary[index] = denoised[index] ? 255 : 0;
  }
  const lines = findTextLines(lineMask, width, height);
  const debugBoxes: DebugBox[] = [];
  const debugLines: DebugLine[] = lines.map((line) => ({
    x: line.x / width,
    y: line.y / height,
    width: line.width / width,
    height: line.height / height,
    boxes: line.boxes.map((box) => ({
      x: box.x / width,
      y: box.y / height,
      width: box.width / width,
      height: box.height / height,
    })),
  }));
  if (lines.length === 0) {
    return {
      ...empty,
      debug: { binary: { width, height, data: binary }, boxes: [], lines: debugLines },
    };
  }

  const decodedLines = lines.map((line) => ({ line, ...decodeLine(denoised, width, line) }));
  if (topRowOnly) {
    const supplementary = findSupplementaryFields(denoised, width, decodedLines, dateFormat);
    const dateParsed = parseMeterDate(supplementary.dateRaw, dateFormat);
    let timeRaw = supplementary.timeRaw;
    let timeParsed = parseMeterTime(timeRaw);
    if (!timeParsed && supplementary.timeRaw && supplementary.meridiem) {
      timeRaw = `${supplementary.timeRaw} ${supplementary.meridiem}`;
      timeParsed = parseMeterTime(timeRaw);
    }
    return {
      ...empty,
      date: dateParsed,
      dateRaw: supplementary.dateRaw,
      dateConfidence: supplementary.dateConfidence,
      time: timeParsed,
      timeRaw,
      timeConfidence: supplementary.timeConfidence,
      meridiem: supplementary.meridiem,
      confidence: Math.min(
        supplementary.dateConfidence || 0,
        supplementary.timeConfidence || 0,
      ),
      digitLayout: {
        value: [],
        date: layoutEntries(supplementary.dateDigits, width),
        time: layoutEntries(supplementary.timeDigits, width),
        meridiem: supplementary.meridiem,
      },
      debug: { binary: { width, height, data: binary }, boxes: [], lines: debugLines },
    };
  }
  const debugRejected: RejectedBox[] = decodedLines.flatMap((decoded) =>
    decoded.rejected.map((candidate) => ({
      x: candidate.box.x / width,
      y: candidate.box.y / height,
      width: candidate.box.width / width,
      height: candidate.box.height / height,
      label: "",
      confidence: 0,
      coverage: candidate.coverage,
    })),
  );
  const valueCandidate = [...decodedLines].sort((a, b) => b.line.height - a.line.height)[0]!;
  const valueDigits = valueCandidate.digits;
  const valueRaw = valueDigits.map((digit) => digit.char).join("");
  const parsedValue = parseMeterValue(valueRaw);
  const valueConfidence =
    valueConfidenceIsValid(valueDigits, parsedValue)
      ? Math.round(Math.min(...valueDigits.map((digit) => digit.confidence)))
      : 0;

  for (const digit of valueDigits) {
    debugBoxes.push({
      x: digit.box.x / width,
      y: digit.box.y / height,
      width: digit.box.width / width,
      height: digit.box.height / height,
      label: digit.char,
      confidence: digit.confidence,
      segments: digit.segments,
      coverage: digit.coverage,
    });
  }

  const supplementaryLines = decodedLines.filter(
    (entry) =>
      entry.line !== valueCandidate.line &&
      entry.line.height <= valueCandidate.line.height * 0.9,
  );
  const supplementary = findSupplementaryFields(
    denoised,
    width,
    supplementaryLines,
    dateFormat,
  );
  const dateRaw = supplementary.dateRaw;
  let timeRaw = supplementary.timeRaw;
  const dateConfidence = supplementary.dateConfidence;
  const timeConfidence = supplementary.timeConfidence;
  const meridiem = supplementary.meridiem;
  const dateParsed = parseMeterDate(dateRaw, dateFormat);
  let timeParsed = parseMeterTime(timeRaw);
  if (!timeParsed && supplementary.timeRaw && meridiem) {
    timeRaw = `${supplementary.timeRaw} ${meridiem}`;
    timeParsed = parseMeterTime(timeRaw);
  }
  const allDigitConfidences = [
    ...valueDigits.map((digit) => digit.confidence),
    ...supplementary.digits.map((digit) => digit.confidence),
  ];
  for (const digit of supplementary.digits) {
    debugBoxes.push({
      x: digit.box.x / width,
      y: digit.box.y / height,
      width: digit.box.width / width,
      height: digit.box.height / height,
      label: digit.char,
      confidence: digit.confidence,
      segments: digit.segments,
      coverage: digit.coverage,
    });
  }

  const confidence =
    valueConfidence > 0 && allDigitConfidences.length > 0
      ? Math.round(Math.min(...allDigitConfidences))
      : 0;

  return {
    ok: valueConfidence > 0,
    value: parsedValue.value,
    special: parsedValue.special,
    valueRaw,
    valueConfidence,
    date: dateParsed,
    dateRaw,
    dateConfidence,
    time: timeParsed,
    timeRaw,
    timeConfidence,
    meridiem,
    confidence,
    digitLayout: {
      value: layoutEntries(valueDigits, width),
      date: layoutEntries(supplementary.dateDigits, width),
      time: layoutEntries(supplementary.timeDigits, width),
      meridiem,
    },
    valueCells: valueDigits.map((digit) => ({
      char: digit.char,
      confidence: digit.confidence,
      x: (digit.box.x + digit.box.width / 2) / width,
      image: extractCellImage(gray, width, height, digit.box),
    })),
    debug: {
      binary: { width, height, data: binary },
      boxes: debugBoxes,
      rejected: debugRejected,
      lines: debugLines,
    },
  };
}

function layoutEntries(digits: DigitResult[], width: number): DigitLayoutEntry[] {
  return digits.map((digit) => ({
    char: digit.char,
    confidence: digit.confidence,
    x: (digit.box.x + digit.box.width / 2) / width,
  }));
}

function valueConfidenceIsValid(
  digits: DigitResult[],
  parsed: { value: number | null; special: SpecialValue | null },
): boolean {
  if (parsed.special) return digits.length >= 2;
  if (parsed.value == null) return false;
  return digits.length >= 2 && parsed.value >= 20 && parsed.value <= 600;
}
