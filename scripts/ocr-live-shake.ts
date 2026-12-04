import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import sharp from "sharp";
import { decodeSevenSegment, type SevenSegmentResult } from "@/lib/ocr/seven-segment/decoder";
import { parseMeterTime } from "@/lib/ocr/meter-parser";
import { measureWarpQuality, type FrameQualityMetrics } from "@/lib/ocr/live/quality";
import { LiveReader } from "@/lib/ocr/live/reader";
import { BurstSelector } from "@/lib/ocr/live/burst";
import type { GrayFrame } from "@/lib/ocr/live/fusion";
import { DECODE_MIN_INTERVAL_MS, LIVE_TICK_MS, nextDecodeInterval } from "@/lib/ocr/live/pacing";

const ROOT = process.cwd();
const FIXTURE_DIR = path.join(ROOT, "tests/fixtures/meter");
const FRAMES = 12;
const FRAME_INTERVAL_MS = 200;
const SEED = 20261203;
const VERBOSE = process.argv.includes("--verbose");

interface Label {
  file: string;
  value: number | null;
  special: "HI" | "LO" | null;
  date: string;
  time: string;
}

interface ShakeParameters {
  angle: number;
  scale: number;
  dx: number;
  dy: number;
  blurPx: number;
  blurAngle: number;
  noise: number;
  glareX: number;
  glareY: number;
  glareRadius: number;
  glareStrength: number;
}

interface Frame {
  gray: GrayFrame;
  quality: FrameQualityMetrics;
  shake: ShakeParameters;
}

function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function gaussian(random: () => number): number {
  const u = Math.max(1e-9, random());
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function clamp(value: number): number {
  return Math.min(255, Math.max(0, value));
}

function sampleBilinear(frame: GrayFrame, x: number, y: number): number {
  const clampedX = Math.min(frame.width - 1, Math.max(0, x));
  const clampedY = Math.min(frame.height - 1, Math.max(0, y));
  const x0 = Math.floor(clampedX);
  const y0 = Math.floor(clampedY);
  const x1 = Math.min(frame.width - 1, x0 + 1);
  const y1 = Math.min(frame.height - 1, y0 + 1);
  const fx = clampedX - x0;
  const fy = clampedY - y0;
  const top = frame.data[y0 * frame.width + x0]! * (1 - fx) + frame.data[y0 * frame.width + x1]! * fx;
  const bottom = frame.data[y1 * frame.width + x0]! * (1 - fx) + frame.data[y1 * frame.width + x1]! * fx;
  return top * (1 - fy) + bottom * fy;
}

function applyShake(frame: GrayFrame, shake: ShakeParameters, random: () => number): GrayFrame {
  const output = new Uint8Array(frame.width * frame.height);
  const cos = Math.cos(shake.angle);
  const sin = Math.sin(shake.angle);
  const centerX = frame.width / 2;
  const centerY = frame.height / 2;
  const blurX = Math.cos(shake.blurAngle);
  const blurY = Math.sin(shake.blurAngle);
  const blurSamples = 5;
  for (let y = 0; y < frame.height; y += 1) {
    for (let x = 0; x < frame.width; x += 1) {
      const localX = x - centerX - shake.dx;
      const localY = y - centerY - shake.dy;
      const sourceX = (localX * cos + localY * sin) / shake.scale + centerX;
      const sourceY = (-localX * sin + localY * cos) / shake.scale + centerY;
      let sum = 0;
      for (let index = 0; index < blurSamples; index += 1) {
        const offset = (index - (blurSamples - 1) / 2) * (shake.blurPx / blurSamples);
        sum += sampleBilinear(frame, sourceX + blurX * offset, sourceY + blurY * offset);
      }
      let value = sum / blurSamples + gaussian(random) * shake.noise;
      const dx = (x - shake.glareX) / shake.glareRadius;
      const dy = (y - shake.glareY) / shake.glareRadius;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance < 1) {
        value += shake.glareStrength * 255 * (1 - distance) ** 2;
      }
      output[y * frame.width + x] = clamp(value);
    }
  }
  return { data: output, width: frame.width, height: frame.height };
}

function parseLabel(file: string): Label | null {
  const match = file.match(/^(.+)_(\d{2})-(\d{2})_(\d{2})-(\d{2})(AM|PM)\.(png|jpe?g)$/i);
  if (!match) return null;
  const [, valueText, month, day, hour, minute, meridiem] = match;
  const special = valueText === "HI" || valueText === "LO" ? valueText : null;
  return {
    file,
    value: special ? null : Number(valueText),
    special,
    date: `${month}-${day}`,
    time: `${hour}:${minute} ${meridiem!.toUpperCase()}`,
  };
}

async function loadGray(file: string): Promise<GrayFrame> {
  const { data, info } = await sharp(path.join(FIXTURE_DIR, file))
    .removeAlpha()
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
}

function makeFrames(base: GrayFrame, seed: number): Frame[] {
  const random = seeded(seed);
  const frames: Frame[] = [];
  for (let index = 0; index < FRAMES; index += 1) {
    const shake: ShakeParameters = {
      angle: ((random() * 2 - 1) * 1.8 * Math.PI) / 180,
      scale: 0.985 + random() * 0.03,
      dx: (random() * 2 - 1) * base.width * 0.006,
      dy: (random() * 2 - 1) * base.height * 0.004,
      blurPx: 2 + random() * 3.5,
      blurAngle: random() * Math.PI * 2,
      noise: 5 + random() * 8,
      glareX: base.width * (0.2 + random() * 0.6),
      glareY: base.height * (0.1 + random() * 0.35),
      glareRadius: base.width * (0.16 + random() * 0.12),
      glareStrength: random() < 0.6 ? 0.12 + random() * 0.3 : 0,
    };
    const gray = applyShake(base, shake, random);
    const measured = measureWarpQuality(gray.data, gray.width, gray.height);
    const motionPx = Math.hypot(shake.dx, shake.dy) + shake.blurPx / 2;
    frames.push({
      gray,
      shake,
      quality: {
        sharpness: measured.sharpness,
        glare: measured.glare,
        motionPx,
        motion: motionPx / Math.max(1, Math.min(base.width, base.height)),
        coverage: 1,
      },
    });
  }
  return frames;
}

function normalizeTime(value: string): { minutes: number; meridiem: "AM" | "PM" | null } | null {
  const parsed = parseMeterTime(value);
  if (!parsed) return null;
  return {
    minutes: parsed.hour * 60 + parsed.minute,
    meridiem: value.match(/(AM|PM)/i)?.[1]?.toUpperCase() as "AM" | "PM" | null,
  };
}

interface FieldResult {
  locked: boolean;
  correct: boolean;
  ms: number | null;
}

interface PipelineResult {
  value: FieldResult;
  date: FieldResult;
  time: FieldResult;
  ampm: FieldResult;
}

function evaluate(
  label: Label,
  fields: {
    value: { raw: string; locked: boolean; ms: number | null };
    date: { raw: string; locked: boolean; ms: number | null };
    time: { raw: string; locked: boolean; ms: number | null; meridiem: "AM" | "PM" | null };
  },
): PipelineResult {
  const valueRaw = fields.value.raw.toUpperCase();
  const valueCorrect = label.special
    ? fields.value.locked && valueRaw === label.special
    : fields.value.locked && Number(fields.value.raw) === label.value;
  const dateCorrect =
    fields.date.locked &&
    /^\d{4}$/.test(fields.date.raw) &&
    `${fields.date.raw.slice(0, 2)}-${fields.date.raw.slice(2)}` === label.date;
  const time = normalizeTime(
    `${fields.time.raw}${fields.time.meridiem ? ` ${fields.time.meridiem}` : ""}`,
  );
  const expected = normalizeTime(label.time);
  const timeCorrect =
    fields.time.locked && Boolean(time && expected && time.minutes === expected.minutes);
  const ampmCorrect =
    fields.time.locked &&
    Boolean(
      time?.meridiem &&
        expected?.meridiem &&
        time.meridiem === expected.meridiem,
    );
  return {
    value: { locked: fields.value.locked, correct: valueCorrect, ms: fields.value.ms },
    date: { locked: fields.date.locked, correct: dateCorrect, ms: fields.date.ms },
    time: { locked: fields.time.locked, correct: timeCorrect, ms: fields.time.ms },
    ampm: { locked: fields.time.locked, correct: ampmCorrect, ms: fields.time.ms },
  };
}

function voteInto(map: Map<string, number[]>, key: string, frameIndex: number) {
  const list = map.get(key) ?? [];
  list.push(frameIndex);
  while (list.length > 6) list.shift();
  map.set(key, list);
}

function consensus(map: Map<string, number[]>, frameIndex: number): string | null {
  for (const [key, frames] of map) {
    if (frames.filter((index) => frameIndex - index < 6).length >= 3) return key;
  }
  return null;
}

function runBaseline(frames: Frame[], label: Label): PipelineResult {
  const valueVotes = new Map<string, number[]>();
  const dateVotes = new Map<string, number[]>();
  const timeVotes = new Map<string, number[]>();
  let valueLock: { raw: string; ms: number } | null = null;
  let dateLock: { raw: string; ms: number } | null = null;
  let timeLock: { raw: string; ms: number; meridiem: "AM" | "PM" | null } | null = null;
  let elapsed = 0;
  const results: SevenSegmentResult[] = [];

  for (let index = 0; index < frames.length; index += 1) {
    const started = performance.now();
    const result = decodeSevenSegment(frames[index]!.gray, { dateFormat: "MD" });
    elapsed += FRAME_INTERVAL_MS + (performance.now() - started);
    results.push(result);
    const valueKey = result.special ?? (result.value != null ? String(result.value) : "");
    if (valueKey && result.valueConfidence >= 55) {
      voteInto(valueVotes, valueKey, index);
      if (!valueLock) {
        const winner = consensus(valueVotes, index);
        if (winner) valueLock = { raw: winner, ms: Math.round(elapsed) };
      }
    }
    const dateKey = result.date
      ? `${String(result.date.month).padStart(2, "0")}-${String(result.date.day).padStart(2, "0")}`
      : "";
    if (dateKey && result.dateConfidence >= 35) {
      voteInto(dateVotes, dateKey, index);
      if (!dateLock) {
        const winner = consensus(dateVotes, index);
        if (winner) dateLock = { raw: winner, ms: Math.round(elapsed) };
      }
    }
    const meridiem = result.meridiem;
    const timeKey =
      result.time && meridiem
        ? `${String(result.time.hour).padStart(2, "0")}:${String(result.time.minute).padStart(2, "0")} ${meridiem}`
        : "";
    if (timeKey && result.timeConfidence >= 35) {
      voteInto(timeVotes, timeKey, index);
      if (!timeLock) {
        const winner = consensus(timeVotes, index);
        if (winner) {
          const match = winner.match(/(\d{2}):(\d{2}) (AM|PM)/);
          timeLock = {
            raw: `${match?.[1] ?? "00"}${match?.[2] ?? "00"}`,
            ms: Math.round(elapsed),
            meridiem: (match?.[3] as "AM" | "PM") ?? null,
          };
        }
      }
    }
    if (valueLock && dateLock && timeLock) break;
  }

  return evaluate(label, {
    value: { raw: valueLock?.raw ?? "", locked: Boolean(valueLock), ms: valueLock?.ms ?? null },
    date: { raw: dateLock?.raw.replace("-", "") ?? "", locked: Boolean(dateLock), ms: dateLock?.ms ?? null },
    time: {
      raw: timeLock?.raw ?? "",
      locked: Boolean(timeLock),
      ms: timeLock?.ms ?? null,
      meridiem: timeLock?.meridiem ?? null,
    },
  });
}

function runNew(frames: Frame[], label: Label): PipelineResult {
  const reader = new LiveReader();
  reader.reset(0);
  let elapsed = 0;
  for (let index = 0; index < frames.length; index += 1) {
    const frame = frames[index]!;
    const gate = reader.observeQuality(frame.quality);
    elapsed += FRAME_INTERVAL_MS;
    if (!gate.accept) continue;
    const phase = reader.snapshot().phase;
    if (VERBOSE) {
      console.log(
        `  frame ${index} gate=${gate.accept ? "ok" : "skip"} ${gate.guidance} sharp=${frame.quality.sharpness} glare=${frame.quality.glare.toFixed(3)} motion=${frame.quality.motion.toFixed(4)} phase=${phase}`,
      );
    }
    if (phase === "value") {
      const started = performance.now();
      const result = decodeSevenSegment(frame.gray, { dateFormat: "MD" });
      elapsed += performance.now() - started;
      reader.addAcceptedWarp(frame.gray, frame.quality.sharpness, elapsed);
      reader.addDecoded({
        result,
        sharpness: frame.quality.sharpness,
        now: elapsed,
        kind: "full",
      });
      if (reader.wantsFusion(elapsed)) {
        const fused = reader.takeFusedFrame(elapsed);
        if (fused) {
          const fusionStarted = performance.now();
          const fusedResult = decodeSevenSegment(fused.frame, { dateFormat: "MD" });
          elapsed += performance.now() - fusionStarted;
          reader.addDecoded({
            result: fusedResult,
            sharpness: fused.sharpness,
            now: elapsed,
            kind: "full",
            fused: true,
          });
        }
      }
    }
    if (reader.snapshot().phase === "datetime" && reader.wantsTopRow(elapsed)) {
      const top = reader.buildTopRow(frame.gray);
      if (top) {
        const started = performance.now();
        const result = decodeSevenSegment(top, { dateFormat: "MD", topRowOnly: true });
        elapsed += performance.now() - started;
        reader.addDecoded({
          result,
          sharpness: frame.quality.sharpness,
          now: elapsed,
          kind: "top-row",
        });
      }
    }
    const snapshot = reader.snapshot();
    if (VERBOSE) {
      console.log(
        `    -> value=${snapshot.value.raw}:${snapshot.value.locked} date=${snapshot.date.raw}:${snapshot.date.locked}:${snapshot.date.confidence} time=${snapshot.time.raw}:${snapshot.time.locked}:${snapshot.time.confidence} ${snapshot.time.meridiem ?? ""}`,
      );
    }
    if (snapshot.value.locked && snapshot.date.locked && snapshot.time.locked) break;
  }

  const snapshot = reader.snapshot();
  return evaluate(label, {
    value: {
      raw: snapshot.value.raw,
      locked: snapshot.value.locked,
      ms: snapshot.valueLockedInMs,
    },
    date: { raw: snapshot.date.raw, locked: snapshot.date.locked, ms: snapshot.dateLockedInMs },
    time: {
      raw: snapshot.time.raw,
      locked: snapshot.time.locked,
      ms: snapshot.timeLockedInMs,
      meridiem: snapshot.time.meridiem,
    },
  });
}

const CAPTURE_GRAB_MS = 60;
const BURST_INTERVAL_MS = 80;
const BURST_WINDOW_MS = 400;
const BURST_MAX_FRAMES = 5;
const BLURRY_WAIT_MS = 1400;
const CAPTURE_DEADLINE_MS = 6000;

interface CaptureOutcome {
  captured: boolean;
  imageMs: number | null;
  firstSentMs: number | null;
  firstValueMs: number | null;
  replacements: number;
  result: PipelineResult;
}

function evaluateStill(label: Label, result: SevenSegmentResult): PipelineResult {
  const valueRaw = result.special ?? (result.value != null ? String(result.value) : "");
  const valueCorrect = label.special
    ? valueRaw === label.special
    : !result.special && result.value != null && result.value === label.value;
  const dateRaw = result.date
    ? `${String(result.date.month).padStart(2, "0")}${String(result.date.day).padStart(2, "0")}`
    : "";
  const dateCorrect = dateRaw.length === 4 && `${dateRaw.slice(0, 2)}-${dateRaw.slice(2)}` === label.date;
  const meridiem = result.meridiem;
  const timeText = result.time
    ? `${String(result.time.hour).padStart(2, "0")}:${String(result.time.minute).padStart(2, "0")} ${meridiem ?? ""}`.trim()
    : "";
  const time = timeText ? normalizeTime(timeText) : null;
  const expected = normalizeTime(label.time);
  const timeCorrect = Boolean(time && expected && time.minutes === expected.minutes);
  const ampmCorrect = Boolean(
    time?.meridiem && expected?.meridiem && time.meridiem === expected.meridiem,
  );
  return {
    value: { locked: valueRaw !== "", correct: valueCorrect, ms: null },
    date: { locked: dateRaw !== "", correct: dateCorrect, ms: null },
    time: { locked: timeText !== "", correct: timeCorrect, ms: null },
    ampm: { locked: timeText !== "", correct: ampmCorrect, ms: null },
  };
}

function decodeStillCost(frames: Frame[], index: number): { result: SevenSegmentResult; cost: number } {
  const started = performance.now();
  const result = decodeSevenSegment(frames[index]!.gray, { dateFormat: "MD" });
  return { result, cost: performance.now() - started };
}

/** Current policy: wait for a stable live value (3 votes), then take one still. */
function runCaptureBefore(frames: Frame[], label: Label): CaptureOutcome {
  const reader = new LiveReader();
  reader.reset(0);
  let elapsed = 0;
  let captureIndex: number | null = null;
  let capturedAt = 0;
  for (let index = 0; index < frames.length; index += 1) {
    const frame = frames[index]!;
    const gate = reader.observeQuality(frame.quality);
    elapsed += FRAME_INTERVAL_MS;
    if (gate.accept) {
      const started = performance.now();
      const result = decodeSevenSegment(frame.gray, { dateFormat: "MD" });
      const decodedAt = elapsed + (performance.now() - started);
      reader.addAcceptedWarp(frame.gray, frame.quality.sharpness, decodedAt);
      reader.addDecoded({
        result,
        sharpness: frame.quality.sharpness,
        now: decodedAt,
        kind: "full",
      });
      elapsed = decodedAt;
    }
    if (reader.shouldCapture(elapsed)) {
      captureIndex = index;
      capturedAt = elapsed;
      break;
    }
  }
  const usedIndex = captureIndex ?? frames.length - 1;
  const still = decodeStillCost(frames, usedIndex);
  const valueLockedInMs = reader.snapshot().valueLockedInMs;
  // When the live date/time never settle inside the frame window, the old
  // policy falls back to capturing at the 6 s deadline after the value lock.
  const imageMs =
    captureIndex !== null
      ? capturedAt + CAPTURE_GRAB_MS
      : valueLockedInMs != null
        ? valueLockedInMs + CAPTURE_DEADLINE_MS
        : null;
  return {
    captured: imageMs !== null,
    imageMs,
    firstSentMs: imageMs,
    firstValueMs: imageMs === null ? null : imageMs + still.cost,
    replacements: 0,
    result: evaluateStill(label, still.result),
  };
}

/** New policy: shoot as soon as the screen is detected, burst, keep the sharpest good crop. */
function runCaptureAfter(frames: Frame[], label: Label): CaptureOutcome {
  const gateReader = new LiveReader();
  gateReader.reset(0);
  const firstGate = gateReader.observeQuality(frames[0]!.quality);
  const threshold = Math.max(10, Math.round(firstGate.thresholds.sharpness));
  const selector = new BurstSelector({
    maxFrames: BURST_MAX_FRAMES,
    windowMs: BURST_WINDOW_MS,
    minSharpness: threshold,
    sharpEnough: Math.round(threshold * 1.5),
    glareMax: 0.1,
    improvement: 1.15,
  });
  // The live loop must see LCD digits once (false-positive guard) before the
  // burst starts; that costs the first frame plus one decode.
  const confirmMs = FRAME_INTERVAL_MS + 40;
  let chosenFrame = 0;
  let chosenAt: number | null = null;
  let firstSentAt: number | null = null;
  let replacements = 0;
  for (let index = 0; ; index += 1) {
    const at = confirmMs + index * BURST_INTERVAL_MS + CAPTURE_GRAB_MS;
    if (at > BLURRY_WAIT_MS) break;
    const frame = frames[index % frames.length]!;
    const update = selector.add({
      at,
      sharpness: frame.quality.sharpness,
      glare: frame.quality.glare,
    });
    if (update.selected) {
      chosenFrame = index % frames.length;
      chosenAt = at;
    }
    if (update.selected && firstSentAt !== null && !update.firstGood) replacements += 1;
    if (update.firstGood) firstSentAt = at;
    const burstComplete =
      selector.state.samples >= BURST_MAX_FRAMES || at >= BURST_WINDOW_MS;
    if (selector.state.bestGood && (burstComplete || update.done)) break;
    if (index > 60) break;
  }
  const imageAt = chosenAt ?? CAPTURE_GRAB_MS;
  const still = decodeStillCost(frames, chosenFrame);
  return {
    captured: true,
    imageMs: imageAt,
    firstSentMs: firstSentAt ?? imageAt,
    firstValueMs: imageAt + still.cost,
    replacements,
    result: evaluateStill(label, still.result),
  };
}

function summarizeCapture(rows: CaptureOutcome[]): string {
  const captured = rows.filter((row) => row.captured);
  const average = (values: number[]) =>
    values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;
  const max = (values: number[]) => (values.length ? Math.max(...values) : 0);
  const images = captured
    .map((row) => row.imageMs)
    .filter((value): value is number => value != null);
  const sent = captured
    .map((row) => row.firstSentMs)
    .filter((value): value is number => value != null);
  const values = captured
    .map((row) => row.firstValueMs)
    .filter((value): value is number => value != null);
  const correct = (field: keyof PipelineResult) =>
    `${rows.filter((row) => row.result[field].correct).length}/${rows.length}`;
  const full = rows.filter(
    (row) =>
      row.result.value.correct && row.result.date.correct && row.result.time.correct,
  ).length;
  const replacements = rows.reduce((sum, row) => sum + row.replacements, 0);
  return [
    `captured ${captured.length}/${rows.length}`,
    `image avg ${average(images)} ms (max ${max(images)})`,
    `first-sent avg ${average(sent)} ms`,
    `first value avg ${average(values)} ms (max ${max(values)})`,
    `replacements ${replacements}`,
    `value ${correct("value")} date ${correct("date")} time ${correct("time")} full ${full}/${rows.length}`,
  ].join(" | ");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function runPacedValueLock(
  frames: Frame[],
  policy: "old" | "new",
): Promise<{ ms: number | null; decodes: number; elapsed: number }> {
  const reader = new LiveReader();
  reader.reset(0);
  const startedAt = performance.now();
  const tickMs = policy === "old" ? 80 : LIVE_TICK_MS;
  let interval = policy === "old" ? 180 : DECODE_MIN_INTERVAL_MS;
  let lastDecodeAt = 0;
  let decodes = 0;
  let valueLockedAt: number | null = null;
  let started = false;
  const run = async () => {
    started = true;
    const budgetMs = 3000;
    for (let index = 0; index < frames.length * 8; index += 1) {
      const frame = frames[index % frames.length]!;
      if (performance.now() - startedAt >= budgetMs) break;
      const tickStarted = performance.now();
      const now = performance.now() - startedAt;
      const gate = reader.observeQuality(frame.quality);
      if (gate.accept) {
        const due = now - lastDecodeAt >= interval;
        if (due) {
          const decodeStarted = performance.now();
          const result = decodeSevenSegment(frame.gray, { dateFormat: "MD" });
          decodes += 1;
          const afterDecode = performance.now() - startedAt;
          reader.addAcceptedWarp(frame.gray, frame.quality.sharpness, afterDecode);
          reader.addDecoded({
            result,
            sharpness: frame.quality.sharpness,
            now: afterDecode,
            kind: "full",
          });
          const latency = performance.now() - decodeStarted;
          interval =
            policy === "new"
              ? nextDecodeInterval(interval, latency)
              : Math.max(180, latency * 1.4);
          lastDecodeAt = afterDecode;
          if (reader.wantsFusion(afterDecode)) {
            const fused = reader.takeFusedFrame(afterDecode);
            if (fused) {
              const fusedStarted = performance.now();
              const fusedResult = decodeSevenSegment(fused.frame, { dateFormat: "MD" });
              reader.addDecoded({
                result: fusedResult,
                sharpness: fused.sharpness,
                now: performance.now() - startedAt,
                kind: "full",
                fused: true,
              });
              lastDecodeAt = performance.now() - startedAt;
            }
          }
          const snapshot = reader.snapshot();
          if (snapshot.value.locked) {
            valueLockedAt = snapshot.valueLockedInMs;
            break;
          }
        }
      }
      const wait = tickStarted + tickMs - performance.now();
      if (wait > 0) await sleep(wait);
    }
  };
  return run().then(() => ({
    ms: valueLockedAt,
    decodes,
    elapsed: Math.round(performance.now() - startedAt),
  }));
}

async function runPacedBenchmark(entries: Array<{ label: Label; frames: Frame[] }>) {
  const rows: Array<{ old: { ms: number | null; decodes: number }; next: { ms: number | null; decodes: number } }> = [];
  for (const entry of entries) {
    const oldResult = await runPacedValueLock(entry.frames, "old");
    const newResult = await runPacedValueLock(entry.frames, "new");
    rows.push({ old: oldResult, next: newResult });
  }
  const summarizePaced = (side: "old" | "next") => {
    const times = rows.map((row) => row[side].ms).filter((value): value is number => value != null);
    const avg = times.length ? Math.round(times.reduce((sum, value) => sum + value, 0) / times.length) : 0;
    const max = times.length ? Math.max(...times) : 0;
    const decodes = rows.map((row) => row[side].decodes);
    const avgDecodes = decodes.length ? Math.round(decodes.reduce((sum, value) => sum + value, 0) / decodes.length) : 0;
    return `${times.length}/${rows.length} locked, avg ${avg} ms, max ${max} ms, decodes ${avgDecodes}`;
  };
  console.log("");
  console.log("VALUE FIRST LOCK (camera-paced wall clock, real decode costs)");
  console.log(`  before (80 ms tick, >=180 ms interval): ${summarizePaced("old")}`);
  console.log(`  after  (40 ms tick, >=96 ms adaptive):  ${summarizePaced("next")}`);
}

function summarize(results: Array<{ label: Label; result: PipelineResult }>, field: keyof PipelineResult) {
  const applicable = results;
  const correct = applicable.filter((entry) => entry.result[field].correct).length;
  const locked = applicable.filter((entry) => entry.result[field].locked);
  const times = locked
    .map((entry) => entry.result[field].ms)
    .filter((value): value is number => value != null);
  const average = times.length
    ? Math.round(times.reduce((sum, value) => sum + value, 0) / times.length)
    : 0;
  const max = times.length ? Math.max(...times) : 0;
  return `${correct}/${applicable.length} (locked ${locked.length}, avg ${average} ms, max ${max} ms)`;
}

async function main() {
  const files = fs
    .readdirSync(FIXTURE_DIR)
    .filter((file) => /\.(png|jpe?g)$/i.test(file));
  const labels = files
    .map(parseLabel)
    .filter((label): label is Label => Boolean(label));
  if (labels.length === 0) throw new Error("No labeled fixtures found");

  const entries: Array<{ label: Label; baseline: PipelineResult; next: PipelineResult }> = [];  const framesByLabel: Frame[][] = [];
  const captureBefore: CaptureOutcome[] = [];
  const captureAfter: CaptureOutcome[] = [];
  for (const [index, label] of labels.entries()) {
    const base = await loadGray(label.file);
    const frames = makeFrames(base, SEED + index * 17);    framesByLabel.push(frames);
    const baseline = runBaseline(frames, label);
    const next = runNew(frames, label);
    entries.push({ label, baseline, next });
    for (let variant = 0; variant < 5; variant += 1) {
      const variantFrames =
        variant === 0
          ? frames
          : makeFrames(base, SEED + index * 17 + variant * 7919);
      captureBefore.push(runCaptureBefore(variantFrames, label));
      captureAfter.push(runCaptureAfter(variantFrames, label));
    }
    if (VERBOSE) {
      console.log(label.file);
      console.log("  before", baseline);
      console.log("  after ", next);
    }
  }

  const baselineResults = entries.map((entry) => ({ label: entry.label, result: entry.baseline }));
  const nextResults = entries.map((entry) => ({ label: entry.label, result: entry.next }));

  console.log(`\nLIVE SHAKE BENCHMARK (${labels.length} fixtures, ${FRAMES} shaken frames each)`);
  for (const field of ["value", "date", "time", "ampm"] as const) {
    console.log(`  ${field.padEnd(5)} before ${summarize(baselineResults, field)}`);
    console.log(`        after  ${summarize(nextResults, field)}`);
  }
  const baselineFullyCorrect = entries.filter(
    (entry) =>
      entry.baseline.value.correct &&
      entry.baseline.date.correct &&
      entry.baseline.time.correct,
  ).length;
  const nextFullyCorrect = entries.filter(
    (entry) => entry.next.value.correct && entry.next.date.correct && entry.next.time.correct,
  ).length;
  console.log(
    `  full  before ${baselineFullyCorrect}/${entries.length}    after ${nextFullyCorrect}/${entries.length}`,
  );
  console.log("");
  console.log("CAPTURE → READING (detection at the first frame, still decode)");
  console.log(`  before (stability wait): ${summarizeCapture(captureBefore)}`);
  console.log(`  after  (adaptive burst): ${summarizeCapture(captureAfter)}`);
  await runPacedBenchmark(
    labels.map((label, index) => ({ label, frames: framesByLabel[index]! })),
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
