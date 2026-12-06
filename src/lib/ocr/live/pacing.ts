export const DECODE_MIN_INTERVAL_MS = 96;
export const DECODE_MAX_INTERVAL_MS = 1200;
export const LIVE_TICK_MS = 40;
export const TOP_ROW_MIN_INTERVAL_MS = 300;
// While the quad is tracked and stable, value decoding is prioritised over
// the adaptive pacing learned during scene changes.
export const STABLE_DECODE_MAX_INTERVAL_MS = 300;

export function nextDecodeInterval(previousInterval: number, latencyMs: number): number {
  if (!Number.isFinite(latencyMs) || latencyMs <= 0) return DECODE_MIN_INTERVAL_MS;
  let target = Math.max(DECODE_MIN_INTERVAL_MS, Math.min(latencyMs * 1.15, 600));
  if (latencyMs > 260) {
    target = Math.min(DECODE_MAX_INTERVAL_MS, Math.max(target, latencyMs * 1.6));
  }
  const base =
    Number.isFinite(previousInterval) && previousInterval > 0 ? previousInterval : target;
  const smoothed = base * 0.5 + target * 0.5;
  // Floor keeps the decay converging exactly onto the floor instead of stalling one ms above it.
  return Math.floor(Math.min(DECODE_MAX_INTERVAL_MS, Math.max(DECODE_MIN_INTERVAL_MS, smoothed)));
}
