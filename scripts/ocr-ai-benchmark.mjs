import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import sharp from "sharp";
import "dotenv/config";

const ROOT = process.cwd();
const PORT = 4174;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const CACHE_DIR = path.join(ROOT, ".screenshots", "ai-bench");
const RANKING_PATH = path.join(ROOT, "src/lib/ocr/ai/model-ranking.json");
const WRITE_RANKING = process.argv.includes("--write-ranking");
const MODELS_ONLY = process.argv.includes("--models-only");
const CHAIN_ONLY = process.argv.includes("--chain-only");
const ONLY = process.argv
  .find((arg) => arg.startsWith("--only="))
  ?.slice("--only=".length)
  ?.split(",")
  .filter(Boolean);
const LIMIT = Number(
  process.argv.find((arg) => arg.startsWith("--limit="))?.slice("--limit=".length) ?? "0",
);
// Fixture directory: real phone photos by default, or any folder with a
// labels.json (e.g. newPH) via --dir=newPH.
const FIXTURE_DIR = path.join(
  ROOT,
  process.argv.find((arg) => arg.startsWith("--dir="))?.slice("--dir=".length) ??
    "tests/fixtures/meter/real",
);

fs.mkdirSync(CACHE_DIR, { recursive: true });
execFileSync("node", ["scripts/build-ocr-workers.mjs"], { stdio: "inherit" });
if (!fs.existsSync(path.join(ROOT, "public/opencv/opencv.js"))) {
  execFileSync("node", ["scripts/copy-opencv.mjs"], { stdio: "inherit" });
}

const entry = path.join(CACHE_DIR, "providers-entry.ts");
fs.writeFileSync(
  entry,
  [
    'export { getFreeVisionModels, tryOpenRouter, resetOpenRouterState, resetOpenRouterCooldowns } from "@/lib/ocr/ai/openrouter";',
    'export { GEMINI_MODELS, tryGemini, resetGeminiCooldowns } from "@/lib/ocr/ai/gemini";',
    'export { setProviderKeyStatePersistence } from "@/lib/ocr/ai/provider-key-state";',
    'export { tryOpenCode } from "@/lib/ocr/ai/opencode";',
    'export { collectFreeReading } from "@/lib/ocr/ai/free";',
    'export { evaluateAiDateCheck } from "@/lib/ocr/ai-date-check";',
  ].join("\n"),
);
const providersPath = path.join(CACHE_DIR, "providers.mjs");
await build({
  entryPoints: [entry],
  bundle: true,
  format: "esm",
  platform: "node",
  alias: { "@": path.join(ROOT, "src") },
  external: ["@prisma/client", "undici"],
  outfile: providersPath,
  logLevel: "silent",
});
const providers = await import(pathToFileURL(providersPath).href);
providers.setProviderKeyStatePersistence(false);

const labels = JSON.parse(
  fs.readFileSync(path.join(FIXTURE_DIR, "labels.json"), "utf8"),
);
const photos = labels.photos.filter((photo) => photo.value != null).slice(0, LIMIT > 0 ? LIMIT : undefined);

const MIME = {
  ".js": "text/javascript",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gz": "application/gzip",
  ".wasm": "application/wasm",
};
const publicRoot = path.join(ROOT, "public");
const server = http.createServer((request, response) => {
  const url = request.url.split("?")[0];
  if (url === "/") {
    response.writeHead(200, { "content-type": "text/html" });
    response.end("<html><body></body></html>");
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

await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
await page.goto(ORIGIN);
const items = photos.map((photo) => ({
  name: photo.file,
  b64: fs.readFileSync(path.join(FIXTURE_DIR, photo.file)).toString("base64"),
}));
const warps = await page.evaluate(async (items) => {
  const make = (url) => {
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
          if (pending.delete(requestId)) reject(new Error("timeout"));
        }, 60000);
      });
    return { worker, request };
  };
  const cv = make("/ocr/opencv-lcd.worker.js");
  const seg = make("/ocr/seven-segment.worker.js");
  const request = cv.request;
  const out = [];
  for (const item of items) {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = reject;
      element.src = "data:image/jpeg;base64," + item.b64;
    });
    const bitmap = await createImageBitmap(image);
    const detection = await request({ type: "detect-image", bitmap, debug: false }, [bitmap]);
    if (!detection.corners) {
      out.push({ name: item.name, b64: null, device: null });
      continue;
    }
    const warpBitmap = await createImageBitmap(image);
    const warp = await request(
      { type: "warp", bitmap: warpBitmap, corners: detection.corners, targetWidth: 960 },
      [warpBitmap],
    );
    const bytes = new Uint8Array(await warp.blob.arrayBuffer());
    let binary = "";
    for (let index = 0; index < bytes.length; index += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    }
    const ocrBlob = warp.ocrBlob ?? warp.blob;
    const warpImage = await createImageBitmap(ocrBlob);
    const canvas = new OffscreenCanvas(warpImage.width, warpImage.height);
    const context = canvas.getContext("2d");
    context.drawImage(warpImage, 0, 0);
    const pixels = context.getImageData(0, 0, warpImage.width, warpImage.height);
    const gray = new Uint8Array(warpImage.width * warpImage.height);
    for (let index = 0, target = 0; index < pixels.data.length; index += 4, target += 1) {
      gray[target] = Math.round(
        pixels.data[index] * 0.299 +
          pixels.data[index + 1] * 0.587 +
          pixels.data[index + 2] * 0.114,
      );
    }
    const decoded = await seg.request(
      {
        width: warpImage.width,
        height: warpImage.height,
        data: gray.buffer,
        debug: false,
        dateFormat: "MD",
      },
      [gray.buffer],
    );
    const device = decoded.result
      ? {
          value: decoded.result.value,
          special: decoded.result.special,
          confidence: decoded.result.confidence,
        }
      : null;
    out.push({ name: item.name, b64: btoa(binary), device });
  }
  cv.worker.terminate();
  seg.worker.terminate();
  return out;
}, items);
await browser.close();
server.close();

const fixtures = [];
for (const [index, warp] of warps.entries()) {
  const photo = photos[index];
  if (!warp.b64) {
    console.warn(`No LCD detected for ${photo.file}`);
    continue;
  }
  const resized = await sharp(Buffer.from(warp.b64, "base64"))
    .resize({ width: 800, withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer();
  fixtures.push({
    name: photo.file,
    photo,
    device: warp.device ?? undefined,
    dataUrl: "data:image/jpeg;base64," + resized.toString("base64"),
  });
}
console.log(`Benchmark fixtures: ${fixtures.length}`);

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

function score(photo, reading) {
  const date = reading?.date
    ? `${String(reading.date.month).padStart(2, "0")}-${String(reading.date.day).padStart(2, "0")}`
    : null;
  const time = reading?.time
    ? `${String(reading.time.hour).padStart(2, "0")}:${String(reading.time.minute).padStart(2, "0")}`
    : null;
  const expectedMeridiem = photo.time
    ? String(photo.time).match(/(AM|PM)/i)?.[1]?.toUpperCase() ?? null
    : null;
  const valueOk = photo.special
    ? reading?.special === photo.special
    : reading?.value === photo.value;
  return {
    value: valueOk,
    date: photo.date ? date === photo.date : null,
    time: photo.time ? time === normalizeTime(photo.time) : null,
    ampm: expectedMeridiem ? reading?.time?.meridiem === expectedMeridiem : null,
    failure: !reading,
  };
}

function emptyBucket(label) {
  return {
    label,
    values: 0,
    total: 0,
    dateOk: 0,
    dateTotal: 0,
    timeOk: 0,
    timeTotal: 0,
    ampmOk: 0,
    ampmTotal: 0,
    full: 0,
    failures: 0,
    latencySum: 0,
    latencyCount: 0,
    reasons: new Map(),
  };
}

function add(bucket, outcome, attempts) {
  bucket.total += 1;
  if (outcome.value) bucket.values += 1;
  if (outcome.date != null) {
    bucket.dateTotal += 1;
    if (outcome.date) bucket.dateOk += 1;
  }
  if (outcome.time != null) {
    bucket.timeTotal += 1;
    if (outcome.time) bucket.timeOk += 1;
  }
  if (outcome.ampm != null) {
    bucket.ampmTotal += 1;
    if (outcome.ampm) bucket.ampmOk += 1;
  }
  if (outcome.value && (outcome.date == null || outcome.date) && (outcome.time == null || outcome.time)) {
    bucket.full += 1;
  }
  if (outcome.failure) bucket.failures += 1;
  for (const attempt of attempts) {
    if (attempt.model === "__models__") continue;
    bucket.latencySum += attempt.latencyMs;
    bucket.latencyCount += 1;
    if (!attempt.success && attempt.reason) {
      bucket.reasons.set(attempt.reason, (bucket.reasons.get(attempt.reason) ?? 0) + 1);
    }
  }
}

function printBucket(bucket) {
  const value = bucket.total ? `${bucket.values}/${bucket.total}` : "-";
  const date = bucket.dateTotal ? `${bucket.dateOk}/${bucket.dateTotal}` : "-";
  const time = bucket.timeTotal ? `${bucket.timeOk}/${bucket.timeTotal}` : "-";
  const ampm = bucket.ampmTotal ? `${bucket.ampmOk}/${bucket.ampmTotal}` : "-";
  const full = bucket.total ? `${bucket.full}/${bucket.total}` : "-";
  const fail = bucket.total ? `${Math.round((bucket.failures / bucket.total) * 100)}%` : "-";
  const latency = bucket.latencyCount ? `${Math.round(bucket.latencySum / bucket.latencyCount)} ms` : "-";
  const reasons = [...bucket.reasons.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([reason, count]) => `${reason}:${count}`)
    .join(" ");
  console.log(
    `  ${bucket.label.padEnd(46)} value ${value.padEnd(6)} date ${date.padEnd(5)} time ${time.padEnd(5)} ampm ${ampm.padEnd(5)} full ${full.padEnd(5)} fail ${fail.padEnd(4)} ${latency.padEnd(8)} ${reasons}`,
  );
}

const openRouterKey =
  process.env.OPENROUTER_BENCHMARK_API_KEY?.trim() ||
  process.env.OPENROUTER_API_KEY?.trim() ||
  "";
const geminiKeys = [
  process.env.GEMINI_API_KEY,
  process.env.GEMINI_API_KEY_1,
  process.env.GEMINI_API_KEY_2,
]
  .map((key) => key?.trim() ?? "")
  .filter(Boolean);
const openCodeKey = process.env.OPENCODE_GO_API_KEY?.trim() ?? "";
const buckets = [];
let openRouterModels = [];

if (!openRouterKey && geminiKeys.length === 0 && !openCodeKey) {
  console.error(
    "No AI provider keys found. Set OPENROUTER_BENCHMARK_API_KEY (or OPENROUTER_API_KEY), GEMINI_API_KEY, or OPENCODE_GO_API_KEY.",
  );
  process.exit(1);
}

if (!CHAIN_ONLY && openRouterKey) {
  openRouterModels = await providers.getFreeVisionModels(openRouterKey);
  console.log(`\nOpenRouter free vision models: ${openRouterModels.length}`);
  for (const model of openRouterModels) {
    if (ONLY && !ONLY.includes(model.id)) continue;
    providers.resetOpenRouterState();
    const bucket = emptyBucket(`openrouter · ${model.id}`);
    for (const fixture of fixtures) {
      providers.resetOpenRouterCooldowns();
      const result = await providers.tryOpenRouter({
        apiKey: openRouterKey,
        imageDataUrl: fixture.dataUrl,
        dateFormat: "MD",
        appUrl: "https://sukrify.app",
        onlyModels: [model.id],
        maxModels: 1,
      });
      add(bucket, score(fixture.photo, result.reading), result.attempts);
    }
    buckets.push(bucket);
    printBucket(bucket);
  }
}

if (!CHAIN_ONLY && geminiKeys.length > 0) {
  for (const model of providers.GEMINI_MODELS) {
    const bucket = emptyBucket(`gemini · ${model}`);
    for (const fixture of fixtures) {
      providers.resetGeminiCooldowns();
      const result = await providers.tryGemini({
        apiKeys: geminiKeys,
        imageDataUrl: fixture.dataUrl,
        dateFormat: "MD",
        onlyModels: [model],
      });
      add(bucket, score(fixture.photo, result.reading), result.attempts);
    }
    buckets.push(bucket);
    printBucket(bucket);
  }
}

if (!CHAIN_ONLY && openCodeKey) {
  const bucket = emptyBucket("opencode · go vision models");
  for (const fixture of fixtures) {
    const result = await providers.tryOpenCode({
      apiKey: openCodeKey,
      imageDataUrl: fixture.dataUrl,
      dateFormat: "MD",
    });
    add(bucket, score(fixture.photo, result.reading), result.attempts);
  }
  buckets.push(bucket);
  printBucket(bucket);
} else if (!CHAIN_ONLY) {
  console.log("\n  opencode skipped (OPENCODE_GO_API_KEY is empty)");
}

if (!MODELS_ONLY) {
  providers.resetOpenRouterState();
  console.log("\nFREE CHAIN (15s per model, on-device hint, agreement + tie-breaker)");
  const chainRows = [];
  const providerStats = new Map();
  for (const fixture of fixtures) {
    const result = await providers.collectFreeReading({
      openRouterKey,
      geminiKeys,
      imageDataUrl: fixture.dataUrl,
      dateFormat: "MD",
      appUrl: "https://sukrify.app",
      device: fixture.device ?? undefined,
    });
    for (const attempt of result.attempts) {
      const entry = providerStats.get(attempt.provider) ?? {
        calls: 0,
        successes: 0,
        latencySum: 0,
      };
      entry.calls += 1;
      if (attempt.success) entry.successes += 1;
      entry.latencySum += attempt.latencyMs;
      providerStats.set(attempt.provider, entry);
    }
    const outcome = score(fixture.photo, result.reading);
    let dateCheck = false;
    if (result.reading?.date) {
      const now = new Date();
      const month = result.reading.date.month;
      const day = result.reading.date.day;
      let measured = new Date(Date.UTC(now.getUTCFullYear(), month - 1, day, 12));
      if (measured.getTime() > now.getTime()) {
        measured = new Date(Date.UTC(now.getUTCFullYear() - 1, month - 1, day, 12));
      }
      dateCheck = providers.evaluateAiDateCheck({
        measuredAt: measured,
        otherDates: [now],
      }).check;
    }
    chainRows.push({ ...outcome, agreement: result.agreement, dateCheck });
    const valueText = result.reading
      ? `${result.reading.special ?? result.reading.value}`
      : "-";
    console.log(
      `  ${fixture.name.slice(0, 55).padEnd(55)} value ${valueText.padEnd(4)} ${outcome.value ? "V" : "v"} agreement ${(result.agreement ?? "-").padEnd(6)} dateCheck ${dateCheck ? "FLAG" : "-"}`,
    );
  }
  const valueOk = chainRows.filter((row) => row.value).length;
  const dateRows = chainRows.filter((row) => row.date != null);
  const timeRows = chainRows.filter((row) => row.time != null);
  const ampmRows = chainRows.filter((row) => row.ampm != null);
  const fullOk = chainRows.filter(
    (row) => row.value && (row.date == null || row.date) && (row.time == null || row.time),
  ).length;
  const high = chainRows.filter((row) => row.agreement === "high").length;
  const check = chainRows.filter((row) => row.agreement === "check").length;
  const single = chainRows.filter((row) => row.agreement === "single").length;
  const flaggedDates = chainRows.filter((row) => row.dateCheck).length;
  console.log(
    `  FINAL value ${valueOk}/${chainRows.length}, date ${dateRows.filter((row) => row.date).length}/${dateRows.length}, time ${timeRows.filter((row) => row.time).length}/${timeRows.length}, ampm ${ampmRows.filter((row) => row.ampm).length}/${ampmRows.length}, full ${fullOk}/${chainRows.length}; agreement high ${high}, check ${check}, single ${single}; dates flagged ${flaggedDates}`,
  );
  for (const [provider, entry] of providerStats) {
    console.log(
      `  provider ${provider.padEnd(10)} attempts ${entry.calls}, success ${entry.successes}, avg ${Math.round(entry.latencySum / Math.max(1, entry.calls))} ms`,
    );
  }
}

if (WRITE_RANKING && openRouterKey && !CHAIN_ONLY) {
  const metrics = (bucket) => ({
    value: bucket.total ? bucket.values / bucket.total : 0,
    full: bucket.total ? bucket.full / bucket.total : 0,
    dateTime:
      bucket.dateTotal + bucket.timeTotal > 0
        ? (bucket.dateOk + bucket.timeOk) / (bucket.dateTotal + bucket.timeTotal)
        : 0,
    latency: bucket.latencyCount ? bucket.latencySum / bucket.latencyCount : 0,
  });
  const compare = (a, b) =>
    b.value - a.value || b.full - a.full || b.dateTime - a.dateTime || a.latency - b.latency;
  const ranked = buckets
    .filter((bucket) => bucket.label.startsWith("openrouter · "))
    .map((bucket) => ({
      model: bucket.label.replace("openrouter · ", ""),
      ...metrics(bucket),
    }))
    .sort(compare);
  const sourceOrder = buckets
    .filter(
      (bucket) =>
        bucket.label.startsWith("openrouter · ") || bucket.label.startsWith("gemini · "),
    )
    .map((bucket) => {
      const provider = bucket.label.startsWith("openrouter · ") ? "openrouter" : "gemini";
      const id = bucket.label.slice(bucket.label.indexOf(" · ") + 3);
      return { key: `${provider}:${id}`, ...metrics(bucket) };
    })
    .sort(compare)
    .map((entry) => entry.key);
  fs.writeFileSync(
    RANKING_PATH,
    JSON.stringify(
      {
        updatedAt: new Date().toISOString(),
        models: ranked.map((entry) => entry.model),
        sourceOrder,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    `\nWrote ranking with ${ranked.length} OpenRouter models and ${sourceOrder.length} ordered sources to ${path.relative(ROOT, RANKING_PATH)}`,
  );
}

const best = buckets
  .filter((bucket) => bucket.total > 0)
  .sort((a, b) => b.values - a.values || b.full - a.full)[0];
if (best) {
  console.log(`\nBest value accuracy: ${best.label} (${best.values}/${best.total})`);
}
