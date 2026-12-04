import { describe, expect, it } from "vitest";
import { BurstSelector } from "@/lib/ocr/live/burst";

function selector(minSharpness = 100) {
  return new BurstSelector({
    minSharpness,
    sharpEnough: Math.round(minSharpness * 1.5),
    maxFrames: 5,
    windowMs: 400,
    glareMax: 0.1,
    improvement: 1.15,
  });
}

describe("BurstSelector", () => {
  it("selects the first good frame immediately and reports it once", () => {
    const burst = selector();
    const update = burst.add({ at: 0, sharpness: 160, glare: 0.01 });
    expect(update.good).toBe(true);
    expect(update.selected).toBe(true);
    expect(update.firstGood).toBe(true);
    expect(update.done).toBe(true);
    expect(burst.state.best?.sharpness).toBe(160);
    expect(burst.state.firstGoodAt).toBe(0);
  });

  it("keeps sampling while frames are blurry and picks the sharpest good one", () => {
    const burst = selector();
    expect(burst.add({ at: 0, sharpness: 40, glare: 0 }).selected).toBe(true); // fallback
    const second = burst.add({ at: 80, sharpness: 60, glare: 0 });
    expect(second.selected).toBe(true); // sharper fallback
    expect(second.firstGood).toBe(false);
    const third = burst.add({ at: 160, sharpness: 110, glare: 0.02 });
    expect(third.good).toBe(true);
    expect(third.firstGood).toBe(true);
    expect(third.selected).toBe(true); // first good beats the blurry best
    expect(burst.state.bestGood).toBe(true);
  });

  it("sends a moderate good frame immediately but waits for a clearly sharper one", () => {
    const burst = selector();
    const first = burst.add({ at: 0, sharpness: 105, glare: 0 });
    expect(first.firstGood).toBe(true);
    expect(first.done).toBe(false); // below sharpEnough (150)
    const marginal = burst.add({ at: 80, sharpness: 110, glare: 0 });
    expect(marginal.selected).toBe(false); // not 15% better than 105
    const better = burst.add({ at: 160, sharpness: 130, glare: 0 });
    expect(better.selected).toBe(true);
    expect(better.done).toBe(false);
  });

  it("never marks glary frames as good, even when they are sharp", () => {
    const burst = selector();
    const glary = burst.add({ at: 0, sharpness: 400, glare: 0.4 });
    expect(glary.good).toBe(false);
    expect(burst.state.bestGood).toBe(false); // only a fallback
    const good = burst.add({ at: 80, sharpness: 120, glare: 0.02 });
    expect(good.good).toBe(true);
    expect(good.selected).toBe(true); // a good crop wins over the glary fallback
    expect(burst.state.bestGood).toBe(true);
  });

  it("keeps a blurry fallback when nothing is good and stops at the window", () => {
    const burst = selector();
    burst.add({ at: 0, sharpness: 30, glare: 0.02 });
    const last = burst.add({ at: 400, sharpness: 50, glare: 0.02 });
    expect(last.selected).toBe(true);
    expect(last.done).toBe(true);
    expect(burst.state.bestGood).toBe(false);
    expect(burst.state.best?.sharpness).toBe(50);
  });

  it("stops after the frame budget", () => {
    const burst = selector(1000); // never good
    const updates = [0, 80, 160, 240, 320].map((at) =>
      burst.add({ at, sharpness: 300, glare: 0 }),
    );
    expect(updates[4]?.done).toBe(true);
    expect(burst.state.samples).toBe(5);
  });
});
