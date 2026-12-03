export interface GrayFrame {
  data: Uint8Array;
  width: number;
  height: number;
}

export interface WeightedFrame extends GrayFrame {
  sharpness: number;
}

function downsample(frame: GrayFrame, factor: number): { data: Uint8Array; width: number; height: number } {
  const width = Math.max(1, Math.floor(frame.width / factor));
  const height = Math.max(1, Math.floor(frame.height / factor));
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      data[y * width + x] = frame.data[y * factor * frame.width + x * factor]!;
    }
  }
  return { data, width, height };
}

function alignmentShift(reference: GrayFrame, frame: GrayFrame): { dx: number; dy: number } {
  const factor = 4;
  const ref = downsample(reference, factor);
  const current = downsample(frame, factor);
  const width = Math.min(ref.width, current.width);
  const height = Math.min(ref.height, current.height);
  const marginX = Math.floor(width * 0.15);
  const marginY = Math.floor(height * 0.15);
  let best = { dx: 0, dy: 0, score: Number.POSITIVE_INFINITY };
  const candidates: Array<{ dx: number; dy: number }> = [];
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) candidates.push({ dx, dy });
  }
  for (const shift of candidates) {
    let score = 0;
    let count = 0;
    for (let y = marginY; y < height - marginY; y += 3) {
      const sy = y + shift.dy;
      if (sy < 0 || sy >= height) continue;
      for (let x = marginX; x < width - marginX; x += 3) {
        const sx = x + shift.dx;
        if (sx < 0 || sx >= width) continue;
        const diff = ref.data[y * ref.width + x]! - current.data[sy * current.width + sx]!;
        score += diff * diff;
        count += 1;
      }
    }
    if (count === 0) continue;
    score /= count;
    if (score < best.score) best = { dx: shift.dx * factor, dy: shift.dy * factor, score };
  }
  return { dx: best.dx, dy: best.dy };
}

export function fuseFrames(frames: WeightedFrame[]): { frame: GrayFrame; sharpness: number } | null {
  if (frames.length < 3) return null;
  const reference = [...frames].sort((a, b) => b.sharpness - a.sharpness)[0]!;
  const sameSize = frames.filter(
    (frame) => frame.width === reference.width && frame.height === reference.height,
  );
  if (sameSize.length < 3) return null;
  const aligned = sameSize.map((frame) => ({
    frame,
    shift: alignmentShift(reference, frame),
  }));
  const output = new Uint8Array(reference.width * reference.height);
  const samples: number[] = [];
  for (let y = 0; y < reference.height; y += 1) {
    for (let x = 0; x < reference.width; x += 1) {
      samples.length = 0;
      for (const entry of aligned) {
        const sx = x + entry.shift.dx;
        const sy = y + entry.shift.dy;
        if (sx < 0 || sy < 0 || sx >= entry.frame.width || sy >= entry.frame.height) continue;
        samples.push(entry.frame.data[sy * entry.frame.width + sx]!);
      }
      if (samples.length === 0) {
        output[y * reference.width + x] = reference.data[y * reference.width + x]!;
        continue;
      }
      samples.sort((a, b) => a - b);
      const middle = Math.floor(samples.length / 2);
      output[y * reference.width + x] =
        samples.length % 2 === 0
          ? Math.round((samples[middle - 1]! + samples[middle]!) / 2)
          : samples[middle]!;
    }
  }
  return {
    frame: { data: output, width: reference.width, height: reference.height },
    sharpness: Math.max(...sameSize.map((frame) => frame.sharpness)),
  };
}

export function cropTopRow(frame: GrayFrame, ratio = 0.26, scale = 2.5): GrayFrame {
  const height = Math.max(1, Math.min(frame.height, Math.round(frame.height * ratio)));
  const width = frame.width;
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));
  const output = new Uint8Array(targetWidth * targetHeight);
  for (let y = 0; y < targetHeight; y += 1) {
    const sourceY = Math.min(height - 1, Math.max(0, (y + 0.5) / scale - 0.5));
    const y0 = Math.floor(sourceY);
    const y1 = Math.min(height - 1, y0 + 1);
    const fy = sourceY - y0;
    for (let x = 0; x < targetWidth; x += 1) {
      const sourceX = Math.min(width - 1, Math.max(0, (x + 0.5) / scale - 0.5));
      const x0 = Math.floor(sourceX);
      const x1 = Math.min(width - 1, x0 + 1);
      const fx = sourceX - x0;
      const top = frame.data[y0 * width + x0]! * (1 - fx) + frame.data[y0 * width + x1]! * fx;
      const bottom = frame.data[y1 * width + x0]! * (1 - fx) + frame.data[y1 * width + x1]! * fx;
      output[y * targetWidth + x] = Math.round(top * (1 - fy) + bottom * fy);
    }
  }
  return { data: output, width: targetWidth, height: targetHeight };
}
