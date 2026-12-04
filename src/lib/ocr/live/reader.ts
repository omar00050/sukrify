import { cropTopRow, fuseFrames, type GrayFrame, type WeightedFrame } from "@/lib/ocr/live/fusion";
import {
  FrameQualityGate,
  type FrameQualityMetrics,
  type LiveGuidance,
  type QualityGateResult,
} from "@/lib/ocr/live/quality";
import { voteField, voteMeridiem, type VoteFrame } from "@/lib/ocr/live/voting";
import type { DigitModelStatus } from "@/lib/ocr/digit-model/shared";
import type { SevenSegmentResult } from "@/lib/ocr/seven-segment/decoder";

export type LivePhase = "value" | "datetime" | "done";

export interface LiveFieldSnapshot {
  raw: string;
  confidence: number;
  locked: boolean;
  meridiem: "AM" | "PM" | null;
}

export interface LiveSnapshot {
  phase: LivePhase;
  value: LiveFieldSnapshot;
  date: LiveFieldSnapshot;
  time: LiveFieldSnapshot;
  guidance: LiveGuidance;
  qualityScore: number;
  valueLockedInMs: number | null;
  dateLockedInMs: number | null;
  timeLockedInMs: number | null;
  dateTimeLockedInMs: number | null;
  acceptedFrames: number;
  rejectedFrames: number;
}

const VALUE_LOCK_CONFIDENCE = 60;
const DATETIME_LOCK_CONFIDENCE = 35;
const STABLE_VOTES = 3;
const DATETIME_BUDGET_MS = 6000;
const FUSION_INTERVAL_MS = 1200;
const MAX_BUFFER = 6;

interface FieldState {
  history: Array<{ raw: string; confidence: number }>;
  locked: boolean;
  lockedAt: number | null;
  raw: string;
  confidence: number;
  meridiem: "AM" | "PM" | null;
}

function emptyField(): FieldState {
  return { history: [], locked: false, lockedAt: null, raw: "", confidence: 0, meridiem: null };
}

function normalizeValue(raw: string): string {
  const compact = raw.toUpperCase().replace(/[^A-Z0-9|!]/g, "");
  if (["HI", "H1", "H|", "H!"].includes(compact)) return "HI";
  if (compact === "LO" || compact === "L0") return "LO";
  return raw;
}

function frameWeight(sharpness: number, confidence: number, fused = false): number {
  const sharp = 0.35 + Math.min(1, Math.max(0, sharpness) / 120);
  const conf = 0.35 + Math.min(1, Math.max(0, confidence) / 100);
  return sharp * conf * (fused ? 1.5 : 1);
}

export class LiveReader {
  private gate = new FrameQualityGate();
  private lastGate: QualityGateResult | null = null;
  private phase: LivePhase = "value";
  private value = emptyField();
  private date = emptyField();
  private time = emptyField();
  private valueFrames: VoteFrame[] = [];
  private dateFrames: VoteFrame[] = [];
  private timeFrames: VoteFrame[] = [];
  private buffer: WeightedFrame[] = [];
  private lastFusionAt = 0;
  private startedAt = 0;
  private valueLockedAt: number | null = null;
  private dateTimeLockedAt: number | null = null;
  private datetimeDeadline: number | null = null;
  private accepted = 0;
  private rejected = 0;

  reset(startAt = 0) {
    this.gate.reset();
    this.lastGate = null;
    this.phase = "value";
    this.value = emptyField();
    this.date = emptyField();
    this.time = emptyField();
    this.valueFrames = [];
    this.dateFrames = [];
    this.timeFrames = [];
    this.buffer = [];
    this.lastFusionAt = 0;
    this.startedAt = startAt;
    this.valueLockedAt = null;
    this.dateTimeLockedAt = null;
    this.datetimeDeadline = null;
    this.accepted = 0;
    this.rejected = 0;
  }

  observeQuality(metrics: FrameQualityMetrics, decoding = false): QualityGateResult {
    this.lastGate = this.gate.update(metrics, decoding);
    if (!this.lastGate.accept) this.rejected += 1;
    return this.lastGate;
  }

  addAcceptedWarp(gray: GrayFrame, sharpness: number, now: number) {
    if (this.phase === "done") return;
    this.accepted += 1;
    this.buffer.push({ ...gray, data: new Uint8Array(gray.data), sharpness });
    this.buffer.sort((a, b) => b.sharpness - a.sharpness);
    if (this.buffer.length > MAX_BUFFER) this.buffer.length = MAX_BUFFER;
    if (this.lastFusionAt === 0) this.lastFusionAt = now;
  }

  wantsFusion(now: number): boolean {
    return (
      this.phase === "value" &&
      this.buffer.length >= 3 &&
      now - this.lastFusionAt >= FUSION_INTERVAL_MS
    );
  }

  takeFusedFrame(now: number): { frame: GrayFrame; sharpness: number } | null {
    this.lastFusionAt = now;
    return fuseFrames(this.buffer);
  }

  addDecoded({
    result,
    sharpness,
    now,
    kind,
    fused = false,
    classifier,
  }: {
    result: SevenSegmentResult;
    sharpness: number;
    now: number;
    kind: "full" | "top-row";
    fused?: boolean;
    classifier?: DigitModelStatus;
  }) {
    const baseWeight = frameWeight(sharpness, result.confidence, fused);
    // The classifier never changes the voted digits; agreement only strengthens
    // this frame's vote and disagreement weakens it.
    const weight =
      classifier === "agree" ? baseWeight * 1.5 : classifier === "disagree" ? baseWeight * 0.75 : baseWeight;
    if (kind === "full") {
      if (this.phase === "done") return;
      this.recordFull(result.digitLayout, weight, now);
      return;
    }

    if (this.phase === "done") return;
    if (this.phase !== "datetime") return;
    this.recordDateTime(result.digitLayout, weight, now);
    if (this.value.locked && this.date.locked && this.time.locked) {
      this.phase = "done";
      this.dateTimeLockedAt = now;
    }
  }

  addServerReading(
    reading: {
      valueRaw: string | null;
      dateRaw: string | null;
      timeRaw: string | null;
      meridiem: "AM" | "PM" | null;
      valueConfidence: number;
      dateConfidence: number;
      timeConfidence: number;
    },
    now: number,
  ) {
    if (this.phase === "done") return;
    const entries = (raw: string | null, confidence: number) =>
      raw
        ? [...raw].map((char, index) => ({
            char,
            confidence: Math.max(0, Math.min(100, Math.round(confidence))),
            x: index,
          }))
        : [];
    const layout: SevenSegmentResult["digitLayout"] = {
      value: reading.valueRaw && reading.valueConfidence >= 0.35
        ? entries(reading.valueRaw, reading.valueConfidence * 100)
        : [],
      date: reading.dateRaw && reading.dateConfidence >= 0.25
        ? entries(reading.dateRaw, reading.dateConfidence * 100)
        : [],
      time: reading.timeRaw && reading.timeConfidence >= 0.25
        ? entries(reading.timeRaw, reading.timeConfidence * 100)
        : [],
      meridiem: reading.meridiem,
    };
    if (layout.value.length === 0 && layout.date.length === 0 && layout.time.length === 0) return;
    const average =
      (reading.valueConfidence + reading.dateConfidence + reading.timeConfidence) / 3;
    this.recordFull(layout, frameWeight(60, average * 100), now);
  }

  private recordFull(
    layout: SevenSegmentResult["digitLayout"],
    weight: number,
    now: number,
  ) {
    if (layout.value.length > 0) {
      this.valueFrames.push({ layout, weight });
      if (this.valueFrames.length > 8) this.valueFrames.shift();
      const vote = voteField(this.valueFrames, "value");
      if (vote) {
        this.value.raw = normalizeValue(vote.raw);
        this.value.confidence = vote.confidence;
        this.recordVote(this.value, now, VALUE_LOCK_CONFIDENCE);
      }
    }
    this.recordDateTime(layout, weight, now);
    if (this.value.locked && this.phase === "value") {
      this.phase = "datetime";
      this.valueLockedAt = now;
      this.datetimeDeadline = now + DATETIME_BUDGET_MS;
    }
    if (this.value.locked && this.date.locked && this.time.locked) {
      this.phase = "done";
      this.dateTimeLockedAt = now;
    }
  }

  private recordDateTime(
    layout: SevenSegmentResult["digitLayout"],
    weight: number,
    now: number,
  ) {
    if (layout.date.length > 0) {
      this.dateFrames.push({ layout, weight });
      if (this.dateFrames.length > 8) this.dateFrames.shift();
      const vote = voteField(this.dateFrames, "date");
      if (vote) {
        this.date.raw = vote.raw;
        this.date.confidence = vote.confidence;
        this.recordVote(this.date, now, DATETIME_LOCK_CONFIDENCE);
      }
    }
    if (layout.time.length > 0) {
      this.timeFrames.push({ layout, weight });
      if (this.timeFrames.length > 8) this.timeFrames.shift();
      const vote = voteField(this.timeFrames, "time");
      const meridiem = voteMeridiem(this.timeFrames);
      if (vote) {
        this.time.raw = vote.raw;
        this.time.meridiem = meridiem;
        this.time.confidence = meridiem ? vote.confidence : Math.min(30, vote.confidence);
        this.recordVote(this.time, now, DATETIME_LOCK_CONFIDENCE, Boolean(meridiem));
      }
    }
  }

  private recordVote(
    field: FieldState,
    now: number,
    threshold: number,
    allowLock = true,
  ) {
    if (field.locked || !allowLock) return;
    if (field.confidence < threshold) return;
    field.history.push({ raw: field.raw, confidence: field.confidence });
    if (field.history.length > STABLE_VOTES) field.history.shift();
    if (field.history.length < STABLE_VOTES) return;
    const stable = field.history.every((entry) => entry.raw === field.raw);
    if (stable) {
      field.locked = true;
      field.lockedAt = now;
    }
  }

  buildTopRow(fallback?: GrayFrame | null): GrayFrame | null {
    const source = this.buffer[0] ?? fallback ?? null;
    if (!source) return null;
    return cropTopRow(source);
  }

  wantsTopRow(now: number): boolean {
    if (this.phase !== "datetime") return false;
    if (this.date.locked && this.time.locked) return false;
    if (this.datetimeDeadline != null && now >= this.datetimeDeadline) return false;
    return true;
  }

  shouldCapture(now: number): boolean {
    if (!this.value.locked) return false;
    if (this.date.locked && this.time.locked) return true;
    return this.datetimeDeadline != null && now >= this.datetimeDeadline;
  }

  snapshot(decoding = false): LiveSnapshot {
    let guidance: LiveGuidance = this.lastGate?.guidance ?? "searching";
    if (this.phase === "done") guidance = "ready";
    else if (decoding) guidance = "reading";
    return {
      phase: this.phase,
      value: {
        raw: this.value.raw,
        confidence: this.value.confidence,
        locked: this.value.locked,
        meridiem: null,
      },
      date: {
        raw: this.date.raw,
        confidence: this.date.confidence,
        locked: this.date.locked,
        meridiem: null,
      },
      time: {
        raw: this.time.raw,
        confidence: this.time.confidence,
        locked: this.time.locked,
        meridiem: this.time.meridiem,
      },
      guidance,
      qualityScore: this.lastGate?.score ?? 0,
      valueLockedInMs: this.valueLockedAt == null ? null : Math.round(this.valueLockedAt - this.startedAt),
      dateLockedInMs: this.date.lockedAt == null ? null : Math.round(this.date.lockedAt - this.startedAt),
      timeLockedInMs: this.time.lockedAt == null ? null : Math.round(this.time.lockedAt - this.startedAt),
      dateTimeLockedInMs:
        this.dateTimeLockedAt == null ? null : Math.round(this.dateTimeLockedAt - this.startedAt),
      acceptedFrames: this.accepted,
      rejectedFrames: this.rejected,
    };
  }
}
