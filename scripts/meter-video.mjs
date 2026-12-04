import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

// Builds a small Y4M video showing a real meter fixture so Chromium's fake
// camera (--use-file-for-fake-video-capture) can drive the live pipeline.
export async function ensureMeterVideo({
  fixture = "tests/fixtures/meter/518_09-29_07-46AM.jpg",
  outDir = path.join(process.cwd(), ".screenshots", "camera-audit"),
  width = 640,
  height = 480,
  fps = 10,
  seconds = 15,
} = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const target = path.join(outDir, "meter.y4m");
  if (fs.existsSync(target) && fs.statSync(target).size > 10_000_000) return target;
  const meta = await sharp(fixture).metadata();
  const targetWidth = Math.round(width * 0.92);
  const targetHeight = Math.round((targetWidth * meta.height) / meta.width);
  const frames = fps * seconds;
  const halfW = width / 2;
  const handle = fs.openSync(target, "w");
  fs.writeSync(handle, `YUV4MPEG2 W${width} H${height} F${fps}:1 Ip A1:1 C420jpeg\n`);
  for (let frame = 0; frame < frames; frame += 1) {
    const t = frame / fps;
    const dx = Math.round(Math.sin(t * 0.4) * 1);
    const dy = Math.round(Math.cos(t * 0.3) * 1);
    const left = Math.round((width - targetWidth) / 2 + dx);
    const top = Math.round((height - targetHeight) / 2 + dy);
    const rgb = await sharp(fixture)
      .resize(targetWidth, targetHeight, { fit: "fill" })
      .flatten({ background: "#20262b" })
      .toColourspace("srgb")
      .raw()
      .toBuffer();
    const scene = Buffer.alloc(width * height * 3, 32);
    for (let row = 0; row < targetHeight; row += 1) {
      const sourceY = Math.min(height - 1, Math.max(0, top + row));
      for (let column = 0; column < targetWidth; column += 1) {
        const sourceX = Math.min(width - 1, Math.max(0, left + column));
        const from = (row * targetWidth + column) * 3;
        const to = (sourceY * width + sourceX) * 3;
        scene[to] = rgb[from];
        scene[to + 1] = rgb[from + 1];
        scene[to + 2] = rgb[from + 2];
      }
    }
    const y = Buffer.alloc(width * height);
    const u = Buffer.alloc((width / 2) * (height / 2));
    const v = Buffer.alloc((width / 2) * (height / 2));
    for (let row = 0; row < height; row += 1) {
      for (let column = 0; column < width; column += 1) {
        const index = (row * width + column) * 3;
        const r = scene[index];
        const g = scene[index + 1];
        const b = scene[index + 2];
        y[row * width + column] = Math.min(255, Math.max(0, Math.round(0.299 * r + 0.587 * g + 0.114 * b)));
      }
    }
    for (let row = 0; row < height; row += 2) {
      for (let column = 0; column < width; column += 2) {
        let r = 0;
        let g = 0;
        let b = 0;
        for (let sy = 0; sy < 2; sy += 1) {
          for (let sx = 0; sx < 2; sx += 1) {
            const index = ((row + sy) * width + column + sx) * 3;
            r += scene[index];
            g += scene[index + 1];
            b += scene[index + 2];
          }
        }
        r /= 4;
        g /= 4;
        b /= 4;
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        u[(row / 2) * halfW + column / 2] = Math.min(255, Math.max(0, Math.round((b - luma) * 0.564 + 128)));
        v[(row / 2) * halfW + column / 2] = Math.min(255, Math.max(0, Math.round((r - luma) * 0.713 + 128)));
      }
    }
    fs.writeSync(handle, "FRAME\n");
    fs.writeSync(handle, y);
    fs.writeSync(handle, u);
    fs.writeSync(handle, v);
  }
  fs.closeSync(handle);
  return target;
}
