import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium } from "@playwright/test";
import { build } from "esbuild";

const ROOT = process.cwd();
const PORT = 4173;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const CACHE_DIR = path.join(ROOT, ".screenshots");
const HYBRID_BUNDLE = path.join(CACHE_DIR, "ocr-hybrid.js");
const VERBOSE = process.argv.includes("--verbose");
const SAVE_WARPS = process.argv.includes("--save-warps");
const ORIGINALS_ONLY = process.argv.includes("--originals-only");

fs.mkdirSync(CACHE_DIR, { recursive: true });
if (!fs.existsSync(path.join(ROOT, "public/opencv/opencv.js"))) {
  execFileSync("node", ["scripts/copy-opencv.mjs"], { stdio: "inherit" });
}
execFileSync("node", ["scripts/build-ocr-workers.mjs"], { stdio: "inherit" });
await build({
  entryPoints: [path.join(ROOT, "src/lib/ocr/hybrid-extractor.ts")],
  bundle: true,
  format: "iife",
  globalName: "SukrifyOcr",
  platform: "browser",
  alias: { "@": path.join(ROOT, "src") },
  define: { "process.env.NODE_ENV": '"production"' },
  outfile: HYBRID_BUNDLE,
  logLevel: "silent",
});

const MIME = {
  ".js": "text/javascript",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gz": "application/gzip",
  ".wasm": "application/wasm",
  ".json": "application/json",
};
const publicRoot = path.join(ROOT, "public");
const server = http.createServer((request, response) => {
  const url = request.url.split("?")[0];
  if (url === "/") {
    response.writeHead(200, { "content-type": "text/html" });
    response.end("<html><body></body></html>");
    return;
  }
  if (url === "/hybrid.js") {
    response.writeHead(200, { "content-type": "text/javascript" });
    response.end(fs.readFileSync(HYBRID_BUNDLE));
    return;
  }
  const file = path.join(publicRoot, url);
  if (!file.startsWith(publicRoot)) {
    response.writeHead(403);
    response.end();
    return;
  }
  fs.readFile(file, (error, data) => {
    if (error) {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200, {
      "content-type": MIME[path.extname(file)] ?? "application/octet-stream",
    });
    response.end(data);
  });
});

const fixtureRoot = path.join(ROOT, "tests/fixtures/meter");
const realDir = path.join(fixtureRoot, "real");
const labels = JSON.parse(fs.readFileSync(path.join(realDir, "labels.json"), "utf8"));

function normalizeTime(value) {
  if (!value) return null;
  const match = String(value).match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const meridiem = match[3] ? match[3].toUpperCase() : null;
  if (meridiem === "PM" && hour < 12) hour += 12;
  if (meridiem === "AM" && hour === 12) hour = 0;
  return `${String(hour).padStart(2, "0")}:${match[2]}`;
}

function scorePhoto(photo, result) {
  const date = result?.date;
  const dateRaw = date
    ? `${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`
    : null;
  const time = result?.time
    ? {
        norm: `${String(result.time.hour).padStart(2, "0")}:${String(result.time.minute).padStart(2, "0")}`,
      }
    : null;
  const expectedMeridiem = photo.time
    ? String(photo.time).match(/(AM|PM)/i)?.[1]?.toUpperCase() ?? null
    : null;
  const actualMeridiem =
    result?.meridiem ??
    (result?.timeRaw ? String(result.timeRaw).match(/(AM|PM)/i)?.[1]?.toUpperCase() ?? null : null);
  const valueOk = photo.special
    ? result?.special === photo.special
    : result?.value === photo.value;
  const outcome = {
    value: valueOk,
    date: photo.date ? (dateRaw ?? null) === photo.date : null,
    time: photo.time ? (time?.norm ?? null) === normalizeTime(photo.time) : null,
    ampm: expectedMeridiem ? actualMeridiem === expectedMeridiem : null,
    dateRaw,
    timeText: time?.norm ?? null,
  };
  const applicable = [
    outcome.value,
    ...(outcome.date == null ? [] : [outcome.date]),
    ...(outcome.time == null ? [] : [outcome.time]),
  ];
  outcome.full = applicable.every(Boolean);
  return outcome;
}

function parseDateField(raw) {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length !== 4) return null;
  let month = Number(digits.slice(0, 2));
  let day = Number(digits.slice(2));
  if (month > 12 && day <= 12) [month, day] = [day, month];
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseTimeField(raw) {
  if (!raw) return null;
  const meridiem = String(raw).match(/(AM|PM)/i)?.[1]?.toUpperCase() ?? null;
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length < 3 || digits.length > 4) return null;
  let hour = digits.length === 4 ? Number(digits.slice(0, 2)) : Number(digits.slice(0, 1));
  const minute = digits.length === 4 ? digits.slice(2) : digits.slice(1);
  if (meridiem && (hour < 1 || hour > 12)) return null;
  if (!meridiem && hour > 23) return null;
  if (Number(minute) > 59) return null;
  if (meridiem === "PM" && hour < 12) hour += 12;
  if (meridiem === "AM" && hour === 12) hour = 0;
  return `${String(hour).padStart(2, "0")}:${minute}`;
}

function scoreHybrid(photo, extraction) {
  const date = parseDateField(extraction?.fields?.date?.raw);
  const time = parseTimeField(extraction?.fields?.time?.raw);
  const expectedMeridiem = photo.time
    ? String(photo.time).match(/(AM|PM)/i)?.[1]?.toUpperCase() ?? null
    : null;
  const actualMeridiem = extraction?.fields?.time?.raw
    ? String(extraction.fields.time.raw).match(/(AM|PM)/i)?.[1]?.toUpperCase() ?? null
    : null;
  const outcome = {
    value: extraction?.value === photo.value,
    date: photo.date ? (date ?? null) === photo.date : null,
    time: photo.time ? (time ?? null) === normalizeTime(photo.time) : null,
    ampm: expectedMeridiem ? actualMeridiem === expectedMeridiem : null,
    dateRaw: date,
    timeText: time,
    engine: extraction?.engine,
    confidence: extraction?.confidence,
    warnings: extraction?.warnings ?? [],
  };
  const applicable = [
    outcome.value,
    ...(outcome.date == null ? [] : [outcome.date]),
    ...(outcome.time == null ? [] : [outcome.time]),
  ];
  outcome.full = applicable.every(Boolean);
  return outcome;
}

const syntheticNames = fs
  .readdirSync(fixtureRoot)
  .filter((name) => /\.(png|jpe?g)$/i.test(name) && /_/.test(name));
const synthetic = syntheticNames.map((name) => {
  const match = name.match(/^(.+)_(\d{1,2})-(\d{1,2})_(\d{1,2})-(\d{2})(AM|PM)\.(png|jpe?g)$/i);
  if (!match) return { name, photo: null };
  const [, value, month, day, hour, minute, meridiem] = match;
  return {
    name,
    photo: {
      value: value === "HI" || value === "LO" ? null : Number(value),
      special: value === "HI" || value === "LO" ? value : null,
      date: `${month.padStart(2, "0")}-${day.padStart(2, "0")}`,
      time: `${hour}:${minute} ${meridiem.toUpperCase()}`,
    },
  };
});

const realPhotos = labels.photos.filter((photo) => photo.value != null);
const realItems = realPhotos.map((photo) => ({
  name: photo.file,
  b64: fs.readFileSync(path.join(realDir, photo.file)).toString("base64"),
}));
const syntheticItems = synthetic
  .filter((item) => item.photo)
  .map((item) => ({
    name: item.name,
    b64: fs.readFileSync(path.join(fixtureRoot, item.name)).toString("base64"),
    mime: item.name.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg",
  }));

await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
page.on("pageerror", (error) => console.log("[pageerror]", error.message));
await page.goto(ORIGIN);
await page.addScriptTag({ url: "/hybrid.js" });

const { originals, synthetic: syntheticResults, variations } = await page.evaluate(
  async ({ realItems, syntheticItems, saveWarps, originalsOnly }) => {
    const makeWorker = (url) => {
      const worker = new Worker(url);
      let id = 0;
      const pending = new Map();
      worker.onmessage = (event) => {
        const resolve = pending.get(event.data.id);
        if (resolve) {
          pending.delete(event.data.id);
          resolve(event.data);
        }
      };
      const request = (message, transfer = []) =>
        new Promise((resolve, reject) => {
          const requestId = ++id;
          pending.set(requestId, resolve);
          worker.postMessage({ ...message, id: requestId }, transfer);
          setTimeout(() => {
            if (pending.delete(requestId)) reject(new Error(`timeout ${url}`));
          }, 60000);
        });
      return { worker, request };
    };

    const cv = makeWorker("/ocr/opencv-lcd.worker.js");
    const seg = makeWorker("/ocr/seven-segment.worker.js");
    const extractor = new globalThis.SukrifyOcr.HybridMeterExtractor();

    const loadImage = (b64, mime = "image/jpeg") =>
      new Promise((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = reject;
        element.src = `data:${mime};base64,` + b64;
      });

    const decodeBlob = async (blob, debug = false) => {
      const bitmap = await createImageBitmap(blob);
      const longest = Math.max(bitmap.width, bitmap.height);
      const scale = longest > 1200 ? 1200 / longest : longest < 540 ? 540 / longest : 1;
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(bitmap, 0, 0, width, height);
      bitmap.close();
      const pixels = context.getImageData(0, 0, width, height);
      const gray = new Uint8Array(width * height);
      for (let index = 0, target = 0; index < pixels.data.length; index += 4, target += 1) {
        gray[target] = Math.round(
          pixels.data[index] * 0.299 +
            pixels.data[index + 1] * 0.587 +
            pixels.data[index + 2] * 0.114,
        );
      }
      return seg.request(
        { width, height, data: gray.buffer, debug, dateFormat: "MD" },
        [gray.buffer],
      );
    };

    const canvasFromImage = (image) => {
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext("2d").drawImage(image, 0, 0);
      return canvas;
    };

    const toBlob = (canvas, type = "image/jpeg", quality = 0.92) =>
      new Promise((resolve) => canvas.toBlob(resolve, type, quality));

    const toBase64 = (blob) =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });

    const filtered = async (image, filter, scale = 1) => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      const context = canvas.getContext("2d");
      context.filter = filter;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return toBlob(canvas);
    };

    const rotated = async (image, degrees) => {
      const scale = 1;
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d");
      context.fillStyle = "#10141c";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate((degrees * Math.PI) / 180);
      context.drawImage(
        image,
        (-image.width * scale) / 2,
        (-image.height * scale) / 2,
        image.width * scale,
        image.height * scale,
      );
      return toBlob(canvas);
    };

    const noisy = async (image) => {
      const canvas = canvasFromImage(image);
      const context = canvas.getContext("2d", { willReadFrequently: true });
      const data = context.getImageData(0, 0, canvas.width, canvas.height);
      let seed = 1234567;
      const random = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 0xffffffff;
      };
      for (let index = 0; index < data.data.length; index += 4) {
        const noise = (random() - 0.5) * 44;
        data.data[index] += noise;
        data.data[index + 1] += noise;
        data.data[index + 2] += noise;
      }
      context.putImageData(data, 0, 0);
      return toBlob(canvas);
    };

    const perspective = async (image, strength) => {
      const source = canvasFromImage(image);
      const sourceContext = source.getContext("2d", { willReadFrequently: true });
      const sourceData = sourceContext.getImageData(0, 0, source.width, source.height);
      const canvas = document.createElement("canvas");
      canvas.width = source.width;
      canvas.height = source.height;
      const context = canvas.getContext("2d");
      const output = context.createImageData(canvas.width, canvas.height);
      const quad = [
        [0.03 + strength * 0.07, 0.02 + strength * 0.03],
        [0.99 - strength * 0.02, 0.04 + strength * 0.05],
        [0.98 - strength * 0.05, 0.98 - strength * 0.02],
        [0.02 + strength * 0.04, 0.96 - strength * 0.04],
      ];
      const [p0, p1, p2, p3] = quad;
      const dx1 = p1[0] - p2[0];
      const dx2 = p3[0] - p2[0];
      const dx3 = p0[0] - p1[0] + p2[0] - p3[0];
      const dy1 = p1[1] - p2[1];
      const dy2 = p3[1] - p2[1];
      const dy3 = p0[1] - p1[1] + p2[1] - p3[1];
      const denominator = dx1 * dy2 - dx2 * dy1;
      const g = denominator === 0 ? 0 : (dx3 * dy2 - dx2 * dy3) / denominator;
      const h = denominator === 0 ? 0 : (dx1 * dy3 - dx3 * dy1) / denominator;
      const a = p1[0] - p0[0] + g * p1[0];
      const b = p3[0] - p0[0] + h * p3[0];
      const d = p1[1] - p0[1] + g * p1[1];
      const e = p3[1] - p0[1] + h * p3[1];
      for (let y = 0; y < canvas.height; y += 1) {
        const v = y / canvas.height;
        for (let x = 0; x < canvas.width; x += 1) {
          const u = x / canvas.width;
          const w = g * u + h * v + 1;
          const sx = ((a * u + b * v + p0[0]) / w) * (source.width - 1);
          const sy = ((d * u + e * v + p0[1]) / w) * (source.height - 1);
          const x0 = Math.max(0, Math.min(source.width - 1, Math.round(sx)));
          const y0 = Math.max(0, Math.min(source.height - 1, Math.round(sy)));
          const sourceIndex = (y0 * source.width + x0) * 4;
          const targetIndex = (y * canvas.width + x) * 4;
          output.data[targetIndex] = sourceData.data[sourceIndex];
          output.data[targetIndex + 1] = sourceData.data[sourceIndex + 1];
          output.data[targetIndex + 2] = sourceData.data[sourceIndex + 2];
          output.data[targetIndex + 3] = 255;
        }
      }
      context.putImageData(output, 0, 0);
      return toBlob(canvas);
    };

    const variationFactories = {
      "rotate +15": (image) => rotated(image, 15),
      "rotate -15": (image) => rotated(image, -15),
      perspective: (image) => perspective(image, 1),
      "blur 2px": (image) => filtered(image, "blur(2px)"),
      noise: (image) => noisy(image),
      "brightness 0.78": (image) => filtered(image, "brightness(0.78)"),
      "contrast 1.35": (image) => filtered(image, "contrast(1.35)"),
      "jpeg q40": async (image) => toBlob(canvasFromImage(image), "image/jpeg", 0.4),
      "downscale 45%": (image) => filtered(image, "none", 0.45),
    };

    const originalResults = [];
    const variationResults = [];

    for (const [photoIndex, item] of realItems.entries()) {
      const image = await loadImage(item.b64);
      const bitmap = await createImageBitmap(image);
      const detection = await cv.request(
        { type: "detect-image", bitmap, debug: false },
        [bitmap],
      );
      if (!detection.corners) {
        originalResults.push({ name: item.name, detected: false });
        continue;
      }
      const warpBitmap = await createImageBitmap(image);
      const warp = await cv.request(
        { type: "warp", bitmap: warpBitmap, corners: detection.corners, targetWidth: 960 },
        [warpBitmap],
      );
      let custom = null;
      try {
        custom = (await decodeBlob(warp.ocrBlob ?? warp.blob, true)).result;
      } catch (error) {
        custom = { error: String(error) };
      }
      let hybrid = null;
      try {
        hybrid = await extractor.extract({
          image: warp.ocrBlob ?? warp.blob,
          detailImage: warp.blob,
          timeZone: "Africa/Cairo",
          dateFormat: "MD",
        });
      } catch (error) {
        hybrid = { error: String(error) };
      }
      originalResults.push({
        name: item.name,
        detected: true,
        custom,
        hybrid,
        warpB64: saveWarps ? await toBase64(warp.blob) : undefined,
      });
      if (originalsOnly) continue;
      for (const [label, factory] of Object.entries(variationFactories)) {
        try {
          const blob = await factory(image);
          const variedBitmap = await createImageBitmap(blob);
          const variedDetection = await cv.request(
            { type: "detect-image", bitmap: variedBitmap, debug: false },
            [variedBitmap],
          );
          if (!variedDetection.corners) {
            variationResults.push({
              name: item.name,
              photoIndex,
              variant: label,
              detected: false,
            });
            continue;
          }
          const variedWarpBitmap = await createImageBitmap(blob);
          const variedWarp = await cv.request(
            {
              type: "warp",
              bitmap: variedWarpBitmap,
              corners: variedDetection.corners,
              targetWidth: 960,
            },
            [variedWarpBitmap],
          );
          const decoded = (await decodeBlob(variedWarp.ocrBlob ?? variedWarp.blob)).result;
          variationResults.push({
            name: item.name,
            photoIndex,
            variant: label,
            detected: true,
            result: decoded,
          });
        } catch (error) {
          variationResults.push({
            name: item.name,
            photoIndex,
            variant: label,
            error: String(error),
          });
        }
      }
    }

    const syntheticOutput = [];
    for (const item of syntheticItems) {
      const image = await loadImage(item.b64, item.mime);
      const blob = await toBlob(canvasFromImage(image), "image/png");
      try {
        const decoded = (await decodeBlob(blob)).result;
        syntheticOutput.push({ name: item.name, result: decoded });
      } catch (error) {
        syntheticOutput.push({ name: item.name, error: String(error) });
      }
    }

    cv.worker.terminate();
    seg.worker.terminate();
    return {
      originals: originalResults,
      synthetic: syntheticOutput,
      variations: variationResults,
    };
  },
  { realItems, syntheticItems, saveWarps: SAVE_WARPS, originalsOnly: ORIGINALS_ONLY },
);

if (SAVE_WARPS) {
  const dir = path.join(CACHE_DIR, "warp-check");
  fs.mkdirSync(dir, { recursive: true });
  for (const entry of originals) {
    if (!entry.warpB64) continue;
    const name = entry.name.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
    fs.writeFileSync(path.join(dir, `${name}.jpg`), Buffer.from(entry.warpB64, "base64"));
  }
  console.log(`Saved warped images to ${path.relative(ROOT, dir)}`);
}

function summarize(rows) {
  const value = rows.filter((row) => row.value === true).length;
  const dateRows = rows.filter((row) => row.date != null);
  const timeRows = rows.filter((row) => row.time != null);
  const ampmRows = rows.filter((row) => row.ampm != null);
  return {
    value: `${value}/${rows.length}`,
    date: `${dateRows.filter((row) => row.date).length}/${dateRows.length}`,
    time: `${timeRows.filter((row) => row.time).length}/${timeRows.length}`,
    ampm: `${ampmRows.filter((row) => row.ampm).length}/${ampmRows.length}`,
    full: `${rows.filter((row) => row.full).length}/${rows.length}`,
  };
}

const customRows = [];
const hybridRows = [];
console.log("REAL PHOTOS (detect -> warp -> recognize)");
for (const [index, entry] of originals.entries()) {
  const photo = realPhotos[index];
  if (!entry.detected) {
    console.log(`  ${photo.file}: no LCD detected`);
    continue;
  }
  const custom = scorePhoto(photo, entry.custom);
  const hybrid = scoreHybrid(photo, entry.hybrid);
  customRows.push(custom);
  hybridRows.push(hybrid);
  console.log(
    `  ${photo.file}: custom ${entry.custom.valueRaw || "-"} ${custom.dateRaw ?? "-"} ${custom.timeText ?? "-"} -> ${custom.value ? "V" : "v"}${custom.date == null ? "-" : custom.date ? "D" : "d"}${custom.time == null ? "-" : custom.time ? "T" : "t"}`,
  );
  console.log(
    `    hybrid ${entry.hybrid.value ?? "-"} ${hybrid.dateRaw ?? "-"} ${hybrid.timeText ?? "-"} engine=${hybrid.engine ?? "-"} -> ${hybrid.value ? "V" : "v"}${hybrid.date == null ? "-" : hybrid.date ? "D" : "d"}${hybrid.time == null ? "-" : hybrid.time ? "T" : "t"}${hybrid.warnings.length ? ` warnings=${hybrid.warnings.join(",")}` : ""}`,
  );
  if (VERBOSE) {
    console.log(`    fields ${JSON.stringify(entry.hybrid.fields)}`);
  }
}
console.log("  custom", summarize(customRows));
console.log("  hybrid", summarize(hybridRows));

const variationGroups = new Map();
for (const entry of variations) {
  const photo = realPhotos[entry.photoIndex];
  let outcome;
  if (entry.result) {
    outcome = scorePhoto(photo, entry.result);
  } else {
    const failed = { value: false, date: photo.date ? false : null, time: photo.time ? false : null, dateRaw: null, timeText: null };
    failed.full = false;
    failed.ampm = photo.time ? false : null;
    outcome = failed;
  }
  if (!variationGroups.has(entry.variant)) variationGroups.set(entry.variant, []);
  variationGroups.get(entry.variant).push(outcome);
}
console.log("\nREAL PHOTO VARIATIONS (recognizer on the warped screen)");
for (const [variant, rows] of variationGroups) {
  console.log(`  ${variant}:`, summarize(rows));
}

const syntheticRows = synthetic
  .map((item, index) => {
    const entry = syntheticResults[index];
    if (!item.photo || !entry?.result) return null;
    const outcome = scorePhoto(
      {
        value: item.photo.value,
        special: item.photo.special,
        date: item.photo.date,
        time: item.photo.time,
      },
      entry.result,
    );
    return outcome;
  })
  .filter(Boolean);
console.log("\nSYNTHETIC FIXTURES");
console.log("  custom", summarize(syntheticRows));

await browser.close();
server.close();
if (process.argv.includes("--strict")) {
  const failures = [
    ...customRows.filter((row) => !row.value),
    ...variationGroups.values().flat().filter((row) => !row.value),
    ...syntheticRows.filter((row) => !row.value),
  ];
  if (failures.length > 0) process.exitCode = 1;
}
