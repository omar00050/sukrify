import type {
  DigitLayoutEntry,
  SevenSegmentDigitLayout,
} from "@/lib/ocr/seven-segment/decoder";

export type VoteFieldName = "value" | "date" | "time";

export interface FieldVote {
  raw: string;
  confidence: number;
  support: number;
  digits: number;
}

export interface VoteFrame {
  layout: SevenSegmentDigitLayout;
  weight: number;
}

function fieldDigits(layout: SevenSegmentDigitLayout, field: VoteFieldName): DigitLayoutEntry[] {
  return [...layout[field]].sort((a, b) => a.x - b.x);
}

export function voteField(frames: VoteFrame[], field: VoteFieldName): FieldVote | null {
  const candidates = frames
    .map((frame) => ({
      weight: frame.weight,
      digits: fieldDigits(frame.layout, field),
    }))
    .filter((entry) => entry.digits.length > 0);
  if (candidates.length === 0) return null;

  const reference =
    [...candidates].sort(
      (a, b) => b.weight * b.digits.length - a.weight * a.digits.length,
    )[0]!;
  const slotCount = reference.digits.length;
  const aligned = candidates.filter((entry) => entry.digits.length === slotCount);
  const chars: string[] = [];
  let minSupport = 1;
  let confidenceSum = 0;

  for (let slot = 0; slot < slotCount; slot += 1) {
    const votes = new Map<string, { weight: number; confidence: number }>();
    let total = 0;
    for (const entry of aligned) {
      const digit = entry.digits[slot];
      if (!digit) continue;
      const weight = entry.weight * (0.35 + digit.confidence / 100);
      total += weight;
      const existing = votes.get(digit.char) ?? { weight: 0, confidence: 0 };
      votes.set(digit.char, {
        weight: existing.weight + weight,
        confidence: existing.confidence + digit.confidence * weight,
      });
    }
    if (total === 0) continue;
    const [char, winner] = [...votes.entries()].sort((a, b) => b[1].weight - a[1].weight)[0]!;
    const support = winner.weight / total;
    const weightedConfidence = winner.confidence / winner.weight;
    chars.push(char);
    minSupport = Math.min(minSupport, support);
    confidenceSum += weightedConfidence;
  }

  if (chars.length === 0) return null;
  const confidence = Math.round(
    minSupport * (confidenceSum / chars.length),
  );
  return {
    raw: chars.join(""),
    confidence,
    support: minSupport,
    digits: chars.length,
  };
}

export function voteMeridiem(frames: VoteFrame[]): "AM" | "PM" | null {
  const votes = new Map<"AM" | "PM", number>();
  let total = 0;
  for (const frame of frames) {
    const meridiem = frame.layout.meridiem;
    if (!meridiem) continue;
    const weight = frame.weight;
    votes.set(meridiem, (votes.get(meridiem) ?? 0) + weight);
    total += weight;
  }
  if (total === 0) return null;
  const [winner, weight] = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]!;
  return weight / total >= 0.6 ? winner : null;
}
