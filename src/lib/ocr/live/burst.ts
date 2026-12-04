export interface BurstSample {
  /** Milliseconds since the burst started. */
  at: number;
  /** Variance of the Laplacian measured on the LCD crop. */
  sharpness: number;
  /** Share of saturated pixels in the crop (0..1). */
  glare: number;
}

export interface BurstPolicyOptions {
  maxFrames?: number;
  windowMs?: number;
  minSharpness: number;
  sharpEnough?: number;
  glareMax?: number;
  improvement?: number;
}

export interface BurstUpdate {
  sample: BurstSample;
  good: boolean;
  /** This sample replaced the current best. */
  selected: boolean;
  /** First good sample of the burst; send it to reading immediately. */
  firstGood: boolean;
  done: boolean;
}

export interface BurstState {
  samples: number;
  done: boolean;
  best: BurstSample | null;
  bestGood: boolean;
  firstGoodAt: number | null;
}

/**
 * Adaptive burst policy for meter capture.
 *
 * The first good frame is used immediately (no stability wait); the burst
 * keeps sampling up to `maxFrames`/`windowMs` and only replaces the chosen
 * crop when a clearly sharper good frame arrives. Blurry or glary frames are
 * never selected as good, but the sharpest one is kept as a fallback.
 */
export class BurstSelector {
  private readonly maxFrames: number;
  private readonly windowMs: number;
  private readonly minSharpness: number;
  private readonly sharpEnough: number;
  private readonly glareMax: number;
  private readonly improvement: number;
  private best: BurstSample | null = null;
  private bestGood = false;
  private firstGoodAt: number | null = null;
  private samples = 0;
  private finished = false;

  constructor(options: BurstPolicyOptions) {
    this.maxFrames = options.maxFrames ?? 5;
    this.windowMs = options.windowMs ?? 400;
    this.minSharpness = Math.max(0, options.minSharpness);
    this.sharpEnough = Math.max(
      this.minSharpness + 1,
      options.sharpEnough ?? Math.round(this.minSharpness * 1.5),
    );
    this.glareMax = options.glareMax ?? 0.1;
    this.improvement = options.improvement ?? 1.15;
  }

  get state(): BurstState {
    return {
      samples: this.samples,
      done: this.finished,
      best: this.best,
      bestGood: this.bestGood,
      firstGoodAt: this.firstGoodAt,
    };
  }

  add(sample: BurstSample): BurstUpdate {
    this.samples += 1;
    const good = sample.glare <= this.glareMax && sample.sharpness >= this.minSharpness;
    let firstGood = false;
    if (good && this.firstGoodAt === null) {
      this.firstGoodAt = sample.at;
      firstGood = true;
    }
    const selected = this.isBetter(sample, good);
    if (selected) {
      this.best = sample;
      this.bestGood = good;
    }
    const strong = good && sample.sharpness >= this.sharpEnough;
    const done =
      this.finished ||
      strong ||
      sample.at >= this.windowMs ||
      this.samples >= this.maxFrames;
    if (done) this.finished = true;
    return { sample, good, selected, firstGood, done };
  }

  private isBetter(sample: BurstSample, good: boolean): boolean {
    if (!this.best) return true;
    if (good) {
      if (!this.bestGood) return true;
      return sample.sharpness >= this.best.sharpness * this.improvement;
    }
    // Keep a better blurry fallback, but never let it displace a good crop.
    return !this.bestGood && sample.sharpness > this.best.sharpness;
  }
}
