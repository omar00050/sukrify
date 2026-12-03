export interface FrameQualityMetrics {
  sharpness: number;
  glare: number;
  motion: number;
  motionPx: number;
  coverage: number;
}

export type LiveGuidance =
  | "searching"
  | "hold-steady"
  | "move-closer"
  | "avoid-reflection"
  | "reading"
  | "ready";

export interface QualityGateResult {
  accept: boolean;
  stable: boolean;
  guidance: LiveGuidance;
  score: number;
  thresholds: {
    sharpness: number;
    motion: number;
    stableMotion: number;
    glare: number;
    coverage: number;
  };
}

export function measureWarpQuality(
  data: Uint8Array,
  width: number,
  height: number,
): { sharpness: number; glare: number } {
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  let saturated = 0;
  const step = Math.max(1, Math.floor(Math.min(width, height) / 320));
  for (let y = 2; y < height - 2; y += step) {
    for (let x = 2; x < width - 2; x += step) {
      const index = y * width + x;
      const value = data[index]!;
      const lap =
        4 * value -
        data[index - 1]! -
        data[index + 1]! -
        data[index - width]! -
        data[index + width]!;
      sum += lap;
      sumSq += lap * lap;
      count += 1;
      if (value >= 245) saturated += 1;
    }
  }
  const mean = count > 0 ? sum / count : 0;
  const variance = count > 0 ? Math.max(0, sumSq / count - mean * mean) : 0;
  return {
    sharpness: Math.round(variance),
    glare: count > 0 ? saturated / count : 0,
  };
}

function percentile(values: number[], ratio: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * ratio)));
  return sorted[index]!;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export class FrameQualityGate {
  private sharpnessHistory: number[] = [];
  private motionHistory: number[] = [];
  private last: QualityGateResult | null = null;

  reset() {
    this.sharpnessHistory = [];
    this.motionHistory = [];
    this.last = null;
  }

  update(metrics: FrameQualityMetrics, decoding = false): QualityGateResult {
    if (metrics.sharpness > 0) {
      this.sharpnessHistory.push(metrics.sharpness);
      if (this.sharpnessHistory.length > 15) this.sharpnessHistory.shift();
    }
    this.motionHistory.push(metrics.motion);
    if (this.motionHistory.length > 15) this.motionHistory.shift();

    const sharpnessThreshold = Math.max(
      10,
      Math.round(percentile(this.sharpnessHistory, 0.6) * 0.8),
    );
    const motionMedian = percentile(this.motionHistory, 0.5);
    const acceptMotion = clamp(motionMedian * 2, 0.004, 0.016);
    const stableMotion = acceptMotion * 0.45;
    const accept =
      metrics.sharpness >= sharpnessThreshold &&
      metrics.motion <= acceptMotion &&
      metrics.glare <= 0.1 &&
      metrics.coverage >= 0.05;
    const stable =
      accept &&
      metrics.motion <= stableMotion &&
      metrics.glare <= 0.05 &&
      metrics.sharpness >= sharpnessThreshold * 1.15;

    let guidance: LiveGuidance;
    if (metrics.glare >= 0.08) guidance = "avoid-reflection";
    else if (metrics.motion > acceptMotion) guidance = "hold-steady";
    else if (metrics.coverage < 0.1 || metrics.sharpness < sharpnessThreshold) {
      guidance = "move-closer";
    } else if (decoding) guidance = "reading";
    else if (accept) guidance = "ready";
    else guidance = "hold-steady";

    const sharpScore = clamp(metrics.sharpness / Math.max(1, sharpnessThreshold * 2), 0, 1);
    const motionScore = clamp(1 - metrics.motion / Math.max(0.001, acceptMotion), 0, 1);
    const glareScore = clamp(1 - metrics.glare / 0.12, 0, 1);
    const coverageScore = clamp(metrics.coverage / 0.25, 0, 1);
    const score = Math.round(
      (sharpScore * 0.4 + motionScore * 0.3 + glareScore * 0.15 + coverageScore * 0.15) * 100,
    );

    this.last = {
      accept,
      stable,
      guidance,
      score,
      thresholds: {
        sharpness: sharpnessThreshold,
        motion: acceptMotion,
        stableMotion,
        glare: 0.1,
        coverage: 0.05,
      },
    };
    return this.last;
  }

  get lastResult(): QualityGateResult | null {
    return this.last;
  }
}
