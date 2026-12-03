import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import pngToIco from "png-to-ico";

const ROOT = process.cwd();
const SOURCE = path.join(ROOT, "newLogo");
const BRAND = path.join(ROOT, "public/brand");
const ICONS = path.join(ROOT, "public/icons");
const TEMP = path.join(ROOT, ".screenshots");
fs.mkdirSync(TEMP, { recursive: true });

// The exported filenames are swapped relative to their descriptions:
// *-light.png contains the white wordmark and *-dark.png the navy wordmark.
// Map them semantically while keeping every pixel unchanged.
const LOCKUPS = [
  { name: "logo-en-light", source: "logo-en-dark", width: 480 },
  { name: "logo-en-dark", source: "logo-en-light", width: 480 },
  { name: "logo-ar-light", source: "logo-ar-dark", width: 480 },
  { name: "logo-ar-dark", source: "logo-ar-light", width: 480 },
];

const SCALES = [1, 2, 3];

for (const dir of [BRAND, ICONS]) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}
for (const file of [
  "public/logo.svg",
  "public/logo-mark.svg",
  "public/favicon.ico",
  "public/favicon-16.png",
  "public/favicon-32.png",
  "public/apple-touch-icon.png",
]) {
  fs.rmSync(path.join(ROOT, file), { force: true });
}

function sourceFile(name) {
  const file = path.join(SOURCE, `${name}.png`);
  if (!fs.existsSync(file)) throw new Error(`Missing source asset: ${file}`);
  return file;
}

async function trimmed(name) {
  const buffer = await sharp(sourceFile(name))
    .trim({ threshold: 4 })
    .png({ compressionLevel: 9 })
    .toBuffer();
  const meta = await sharp(buffer).metadata();
  return { buffer, width: meta.width, height: meta.height };
}

async function writeScaleSet(name, buffer, width, height, baseWidth) {
  for (const scale of SCALES) {
    const targetWidth = baseWidth * scale;
    const resized = sharp(buffer).resize({
      width: targetWidth,
      height: Math.round((targetWidth / width) * height),
      fit: "fill",
      kernel: "lanczos3",
    });
    await resized
      .clone()
      .png({ compressionLevel: 9, quality: 92 })
      .toFile(path.join(BRAND, `${name}@${scale}x.png`));
    await resized
      .clone()
      .webp({ quality: 92, alphaQuality: 100, effort: 6 })
      .toFile(path.join(BRAND, `${name}@${scale}x.webp`));
  }
}

const ratios = {};
for (const lockup of LOCKUPS) {
  const master = await trimmed(lockup.source);
  await writeScaleSet(lockup.name, master.buffer, master.width, master.height, lockup.width);
  ratios[lockup.name] = master.width / master.height;
  console.log(
    `${lockup.name} <- newLogo/${lockup.source}.png  master ${master.width}x${master.height}  ratio ${(master.width / master.height).toFixed(4)}`,
  );
}

const mark = await trimmed("logo-mark");
await writeScaleSet("logo-mark", mark.buffer, mark.width, mark.height, 160);
console.log(`logo-mark  master ${mark.width}x${mark.height}  ratio ${(mark.width / mark.height).toFixed(4)}`);

fs.copyFileSync(path.join(SOURCE, "app-icon.png"), path.join(BRAND, "app-icon.png"));
const appIcon = path.join(SOURCE, "app-icon.png");
const appMeta = await sharp(appIcon).metadata();
const appSize = Math.min(appMeta.width, appMeta.height);
const cornerProbe = await sharp(appIcon)
  .extract({
    left: Math.round(appMeta.width / 2 - 4),
    top: Math.round(appMeta.height * 0.045),
    width: 8,
    height: 8,
  })
  .raw()
  .toBuffer();
const bg = {
  r: cornerProbe[0],
  g: cornerProbe[1],
  b: cornerProbe[2],
};
const bgHex = `#${[bg.r, bg.g, bg.b].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
console.log(`app icon background sample ${bgHex}`);

async function squarePng(size, file, flatten = false) {
  let pipeline = sharp(appIcon).resize(size, size, { fit: "cover", kernel: "lanczos3" });
  if (flatten) pipeline = pipeline.flatten({ background: bgHex });
  await pipeline.png({ compressionLevel: 9 }).toFile(path.join(ROOT, file));
}

await squarePng(16, "public/favicon-16.png");
await squarePng(32, "public/favicon-32.png");
await squarePng(48, ".screenshots/favicon-48.png");
await squarePng(180, "public/apple-touch-icon.png", true);
await squarePng(192, "public/icons/icon-192.png");
await squarePng(512, "public/icons/icon-512.png");
await squarePng(512, "src/app/icon.png");
await squarePng(180, "src/app/apple-icon.png", true);

const ico = await pngToIco([
  path.join(ROOT, "public/favicon-16.png"),
  path.join(ROOT, "public/favicon-32.png"),
  path.join(ROOT, ".screenshots/favicon-48.png"),
]);
fs.writeFileSync(path.join(ROOT, "public/favicon.ico"), ico);

async function maskable(size, file) {
  const inner = Math.round(size * 0.8);
  const icon = await sharp(appIcon).resize(inner, inner, { fit: "cover", kernel: "lanczos3" }).png().toBuffer();
  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { ...bg, alpha: 1 },
    },
  })
    .composite([{ input: icon, left: Math.round((size - inner) / 2), top: Math.round((size - inner) / 2) }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(ROOT, file));
}

await maskable(192, "public/icons/maskable-192.png");
await maskable(512, "public/icons/maskable-512.png");

const markBuffer = await sharp(path.join(SOURCE, "logo-mark.png")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const badge = Buffer.alloc(markBuffer.data.length);
for (let index = 0; index < markBuffer.data.length; index += markBuffer.info.channels) {
  badge[index] = 255;
  badge[index + 1] = 255;
  badge[index + 2] = 255;
  badge[index + 3] = markBuffer.data[index + 3];
}
await sharp(badge, {
  raw: { width: markBuffer.info.width, height: markBuffer.info.height, channels: 4 },
})
  .trim({ threshold: 4 })
  .resize(72, 72, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png({ compressionLevel: 9 })
  .toFile(path.join(ROOT, "public/icons/badge-72.png"));

async function dominantColors(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const counts = new Map();
  for (let index = 0; index < data.length; index += info.channels) {
    if (data[index + 3] < 200) continue;
    const key = `${data[index] >> 4},${data[index + 1] >> 4},${data[index + 2] >> 4}`;
    const entry = counts.get(key) ?? { r: 0, g: 0, b: 0, n: 0 };
    entry.r += data[index];
    entry.g += data[index + 1];
    entry.b += data[index + 2];
    entry.n += 1;
    counts.set(key, entry);
  }
  return [...counts.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, 6)
    .map((entry) => {
      const r = Math.round(entry.r / entry.n);
      const g = Math.round(entry.g / entry.n);
      const b = Math.round(entry.b / entry.n);
      return `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")} (${entry.n})`;
    });
}

console.log("Dominant colors (logo-en-light):", (await dominantColors(path.join(ROOT, "public/brand/logo-en-light@1x.png"))).join(", "));
console.log("Dominant colors (logo-mark):", (await dominantColors(path.join(ROOT, "public/brand/logo-mark@1x.png"))).join(", "));
console.log("Logo ratios:", JSON.stringify(ratios));
console.log(`Maskable padding uses ${bgHex}; favicon.ico 16/32/48; badge-72 from mark alpha.`);
console.log(`App icon source ${appMeta.width}x${appMeta.height} (${appSize}px square artwork).`);
