import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { chromium } from "@playwright/test";

const ROOT = process.cwd();
const PORT = 4174;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const STATIC_FRAMES = Number(process.env.BENCH_FRAMES ?? 60);
const LIVE_MS = Number(process.env.BENCH_LIVE_MS ?? 4000);

if (!fs.existsSync(path.join(ROOT, "public/opencv/opencv.js"))) {
  execFileSync("node", ["scripts/copy-opencv.mjs"], { stdio: "inherit" });
}
execFileSync("node", ["scripts/build-ocr-workers.mjs"], { stdio: "inherit" });

const MIME = {
  ".js": "text/javascript",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".css": "text/css",
  ".html": "text/html",
};
const publicRoot = path.join(ROOT, "public");
const fixturePath = path.join(ROOT, "tests/fixtures/meter/136_12-02_12-29PM.png");
const fixture = fs.readFileSync(fixturePath);

const page = `<!doctype html><html><body style="margin:0">
<script>
const STATIC_FRAMES = ${STATIC_FRAMES};
const LIVE_MS = ${LIVE_MS};
const scene = document.createElement("canvas");
scene.width = 1280; scene.height = 960;
const ctx = scene.getContext("2d");
const fixture = new Image();
const ready = new Promise((resolve) => { fixture.onload = resolve; fixture.src = "/fixture.png"; });

let t0 = performance.now();
function drawScene() {
  const t = (performance.now() - t0) / 1000;
  ctx.fillStyle = "#20262b";
  ctx.fillRect(0, 0, scene.width, scene.height);
  const width = 520, height = 390;
  const cx = 640 + Math.sin(t * 0.9) * 42;
  const cy = 470 + Math.cos(t * 0.7) * 28;
  const angle = Math.sin(t * 0.5) * 0.05;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.drawImage(fixture, -width / 2, -height / 2, width, height);
  ctx.restore();
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const corner = (dx, dy) => ({ x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos });
  return [corner(-width/2,-height/2), corner(width/2,-height/2), corner(width/2,height/2), corner(-width/2,height/2)]
    .map((p) => ({ x: p.x / scene.width, y: p.y / scene.height }));
}

function makeWorker() {
  const worker = new Worker("/ocr/opencv-lcd.worker.js");
  let id = 0;
  const pending = new Map();
  worker.onmessage = (event) => {
    const data = event.data;
    const entry = pending.get(data.id);
    if (!entry) return;
    pending.delete(data.id);
    if (data.error) entry.reject(new Error(data.error)); else entry.resolve(data);
  };
  function request(message, transfer = []) {
    const requestId = ++id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error("worker timeout " + message.type));
      }, 20000);
      pending.set(requestId, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      worker.postMessage({ ...message, id: requestId }, transfer);
    });
  }
  return { worker, request };
}

function cornerError(quad, truth) {
  if (!quad) return null;
  let total = 0;
  for (let i = 0; i < 4; i += 1) {
    total += Math.hypot((quad[i].x - truth[i].x) * scene.width, (quad[i].y - truth[i].y) * scene.height);
  }
  return total / 4;
}

function stats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const avg = sorted.reduce((sum, v) => sum + v, 0) / Math.max(1, sorted.length);
  return {
    avg: +avg.toFixed(1),
    p50: +sorted[Math.floor(sorted.length * 0.5)]?.toFixed(1),
    p95: +sorted[Math.floor(sorted.length * 0.95)]?.toFixed(1),
  };
}

async function runStaticOld() {
  const { worker, request } = makeWorker();
  const frame = document.createElement("canvas");
  frame.width = 640; frame.height = 480;
  const fctx = frame.getContext("2d", { willReadFrequently: true });
  const walls = [], errors = [], capture = [], workerMs = [];
  await request({ type: "reset" });
  for (let i = 0; i < STATIC_FRAMES; i += 1) {
    const truth = drawScene();
    const started = performance.now();
    fctx.drawImage(scene, 0, 0, 640, 480);
    const image = fctx.getImageData(0, 0, 640, 480);
    const capturedAt = performance.now();
    capture.push(capturedAt - started);
    const result = await request({ type: "detect", width: 640, height: 480, data: image.data.buffer, warp: false }, [image.data.buffer]);
    workerMs.push(performance.now() - capturedAt);
    walls.push(performance.now() - started);
    const error = cornerError(result.corners, truth);
    if (error != null) errors.push(error);
  }
  worker.terminate();
  return { walls: stats(walls), capture: stats(capture), worker: stats(workerMs), updatesPerSec: +(1000 / (walls.reduce((a, b) => a + b, 0) / walls.length)).toFixed(1), cornerError: +(errors.reduce((a,b)=>a+b,0)/Math.max(1,errors.length)).toFixed(1) };
}

async function runStaticNew() {
  const { worker, request } = makeWorker();
  const walls = [], errors = [], capture = [], workerMs = [];
  const workerTiming = { draw: [], detect: [], track: [] };
  await request({ type: "reset" });
  for (let i = 0; i < STATIC_FRAMES; i += 1) {
    const truth = drawScene();
    const started = performance.now();
    const bitmap = await createImageBitmap(scene, { resizeWidth: 720, resizeHeight: 540, resizeQuality: "medium" });
    const capturedAt = performance.now();
    capture.push(capturedAt - started);
    const result = await request({ type: "frame", bitmap, detectWidth: 480, warpWidth: 720, decode: false }, [bitmap]);
    workerMs.push(performance.now() - capturedAt);
    walls.push(performance.now() - started);
    if (result.timing) {
      workerTiming.draw.push(result.timing.draw);
      workerTiming.detect.push(result.timing.detect);
      workerTiming.track.push(result.timing.track);
    }
    const error = cornerError(result.corners, truth);
    if (error != null) errors.push(error);
  }
  worker.terminate();
  return {
    walls: stats(walls),
    capture: stats(capture),
    workerRoundtrip: stats(workerMs),
    updatesPerSec: +(1000 / (walls.reduce((a, b) => a + b, 0) / walls.length)).toFixed(1),
    cornerError: +(errors.reduce((a,b)=>a+b,0)/Math.max(1,errors.length)).toFixed(1),
    worker: { draw: stats(workerTiming.draw), detect: stats(workerTiming.detect), track: stats(workerTiming.track) },
  };
}

async function liveScenario(mode) {
  const { worker, request } = makeWorker();
  await request({ type: "reset" });
  let stopped = false;
  let done = 0;
  let dropped = 0;
  let inFlight = false;
  const wall = [];
  const endAt = performance.now() + LIVE_MS;
  const animator = () => { drawScene(); if (!stopped) requestAnimationFrame(animator); };
  requestAnimationFrame(animator);
  const frame = document.createElement("canvas");
  frame.width = 640; frame.height = 480;
  const fctx = frame.getContext("2d", { willReadFrequently: true });

  function finish() {
    stopped = true;
    worker.terminate();
    const avg = wall.reduce((sum, value) => sum + value, 0) / Math.max(1, wall.length);
    return {
      processed: done,
      dropped,
      updatesPerSec: +(done / (LIVE_MS / 1000)).toFixed(1),
      frameMs: stats(wall),
      avgMs: +avg.toFixed(1),
    };
  }

  function oldTick() {
    if (stopped) return;
    if (performance.now() >= endAt) return;
    if (inFlight) { dropped += 1; setTimeout(oldTick, 5); return; }
    inFlight = true;
    const started = performance.now();
    fctx.drawImage(scene, 0, 0, 640, 480);
    const image = fctx.getImageData(0, 0, 640, 480);
    request({ type: "detect", width: 640, height: 480, data: image.data.buffer, warp: false }, [image.data.buffer])
      .catch(() => undefined)
      .then(() => {
        wall.push(performance.now() - started);
        done += 1;
        inFlight = false;
        const rest = Math.max(0, 40 - (performance.now() - started));
        setTimeout(oldTick, rest);
      });
  }

  function newTick() {
    if (stopped) return;
    if (performance.now() >= endAt) return;
    if (inFlight) { dropped += 1; requestAnimationFrame(newTick); return; }
    inFlight = true;
    const started = performance.now();
    createImageBitmap(scene, { resizeWidth: 720, resizeHeight: 540, resizeQuality: "medium" })
      .then((bitmap) => request({ type: "frame", bitmap, detectWidth: 480, warpWidth: 720, decode: false }, [bitmap]))
      .catch(() => undefined)
      .then(() => {
        wall.push(performance.now() - started);
        done += 1;
        inFlight = false;
        requestAnimationFrame(newTick);
      });
  }

  if (mode === "old") oldTick(); else newTick();
  await new Promise((resolve) => setTimeout(resolve, LIVE_MS + 300));
  return finish();
}

window.bench = async (options = {}) => {
  console.log("[bench] waiting for fixture");
  await ready;
  t0 = performance.now();
  const output = {};
  console.log("[bench] staticOld start");
  output.staticOld = await runStaticOld();
  console.log("[bench] staticOld done " + JSON.stringify(output.staticOld));
  console.log("[bench] staticNew start");
  output.staticNew = await runStaticNew();
  console.log("[bench] staticNew done " + JSON.stringify(output.staticNew));
  if (options.live) {
    console.log("[bench] liveOld start");
    output.liveOld = await liveScenario("old");
    console.log("[bench] liveOld done " + JSON.stringify(output.liveOld));
    console.log("[bench] liveNew start");
    output.liveNew = await liveScenario("new");
    console.log("[bench] liveNew done " + JSON.stringify(output.liveNew));
  }
  return output;
};
</script></body></html>`;

const server = http.createServer((request, response) => {
  const url = new URL(request.url, ORIGIN);
  if (url.pathname === "/") {
    response.writeHead(200, { "content-type": "text/html" });
    response.end(page);
    return;
  }
  if (url.pathname === "/fixture.png") {
    response.writeHead(200, { "content-type": "image/png" });
    response.end(fixture);
    return;
  }
  const file = path.join(publicRoot, decodeURIComponent(url.pathname));
  if (!file.startsWith(publicRoot) || !fs.existsSync(file)) {
    response.writeHead(404);
    response.end();
    return;
  }
  response.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
  fs.createReadStream(file).pipe(response);
});

await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
console.log(`bench server on ${ORIGIN}`);

async function ywithTimeout(promise, ms, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(label + " timed out")), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
const results = {};
try {
  for (const [label, rate] of [["desktop", 1], ["throttled-4x", 4]]) {
    const context = await browser.newContext();
    const pageHandle = await context.newPage();
    const cdp = await context.newCDPSession(pageHandle);
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 412,
      height: 915,
      deviceScaleFactor: 2.6,
      mobile: true,
    });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate });
    pageHandle.on("console", (message) => {
      if (message.text().startsWith("[bench]")) console.log(`[${label}]`, message.text());
      else if (message.type() === "error") console.error("[page]", message.text());
    });
    await pageHandle.goto(ORIGIN, { waitUntil: "load" });
    console.log(`[${label}] page loaded, starting bench`);
    results[label] = await ywithTimeout(
      pageHandle.evaluate((options) => window.bench(options), { live: LIVE_MS > 0 }),
      240000,
      `${label} bench`,
    );
    console.log(`[${label}] bench finished`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

const summary = (r) => ({
  staticOld: { frame: r.staticOld.walls, updatesPerSec: r.staticOld.updatesPerSec, cornerError: r.staticOld.cornerError },
  staticNew: { frame: r.staticNew.walls, updatesPerSec: r.staticNew.updatesPerSec, cornerError: r.staticNew.cornerError, worker: r.staticNew.worker },
  liveOld: r.liveOld,
  liveNew: r.liveNew,
});
for (const [label, result] of Object.entries(results)) {
  console.log(`\n== ${label} ==`);
  console.log(JSON.stringify(summary(result), null, 2));
}
const outDir = path.join(ROOT, ".screenshots");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, `ocr-camera-bench-${Date.now()}.json`), JSON.stringify(results, null, 2));
