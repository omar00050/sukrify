import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { ensureMeterVideo } from "./meter-video.mjs";

// Camera/batch audit on the production build with a synthetic meter video as
// the fake camera. Measures long tasks, loop frames, worker lifecycle,
// detection/capture timings and idle background work. No image data or keys
// are printed.
const ORIGIN = process.env.AUDIT_ORIGIN ?? "http://127.0.0.1:3225";
const LABEL = process.argv[2] ?? "run";
const CPU_RATE = Number(process.env.AUDIT_CPU ?? "4");
const HOLD_MS = Number(process.env.AUDIT_HOLD_MS ?? "0");
const OUT_DIR = path.join(process.cwd(), ".screenshots", "camera-audit");
fs.mkdirSync(OUT_DIR, { recursive: true });

const INIT = () => {
  const metrics = {
    longTasks: [],
    bitmapCalls: 0,
    workersCreated: 0,
    workersTerminated: 0,
    workerUrls: [],
    intervals: new Set(),
    timeouts: new Set(),
    idbPuts: 0,
  };
  window.__audit = metrics;
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) metrics.longTasks.push(Math.round(entry.duration));
    }).observe({ type: "longtask", buffered: true });
  } catch {
    // unsupported
  }
  const realBitmap = window.createImageBitmap.bind(window);
  window.createImageBitmap = (...args) => {
    metrics.bitmapCalls += 1;
    return realBitmap(...args);
  };
  const RealWorker = window.Worker;
  window.Worker = class extends RealWorker {
    constructor(url, options) {
      super(url, options);
      metrics.workersCreated += 1;
      metrics.workerUrls.push(String(url));
      const realTerminate = this.terminate.bind(this);
      this.terminate = () => {
        metrics.workersTerminated += 1;
        return realTerminate();
      };
      const realPost = this.postMessage.bind(this);
      this.postMessage = (message, transfer) => {
        // Seven-segment decode requests carry width/height/data.
        if (message && typeof message.width === "number" && message.data instanceof ArrayBuffer) {
          metrics.decodeMessages = (metrics.decodeMessages ?? 0) + 1;
          (metrics.decodeTimes ??= []).push(performance.now());
        }
        return realPost(message, transfer);
      };
      const realAdd = this.addEventListener.bind(this);
      this.addEventListener = (type, listener, options) => {
        if (type === "message") {
          const wrapped = (event) => {
            const data = event.data;
            if (data && data.type === "frame") {
              metrics.frameReplies = (metrics.frameReplies ?? 0) + 1;
              const locked = Boolean(data.corners);
              if (locked !== metrics.lastLocked) {
                metrics.lastLocked = locked;
                (metrics.lockTransitions ??= []).push({
                  at: Math.round(performance.now()),
                  locked,
                  fps: data.fps ?? null,
                  quality: data.quality
                    ? {
                        sharpness: data.quality.sharpness,
                        glare: Number((data.quality.glare ?? 0).toFixed(3)),
                        motion: Number((data.quality.motion ?? 0).toFixed(4)),
                        coverage: Number((data.quality.coverage ?? 0).toFixed(3)),
                      }
                    : null,
                });
              }
            }
            return listener.call(this, event);
          };
          return realAdd(type, wrapped, options);
        }
        return realAdd(type, listener, options);
      };
    }
  };
  const realSetInterval = window.setInterval.bind(window);
  window.setInterval = (handler, timeout, ...args) => {
    const id = realSetInterval(handler, timeout, ...args);
    metrics.intervals.add(id);
    return id;
  };
  const realClearInterval = window.clearInterval.bind(window);
  window.clearInterval = (id) => {
    metrics.intervals.delete(id);
    return realClearInterval(id);
  };
  const realSetTimeout = window.setTimeout.bind(window);
  window.setTimeout = (handler, timeout, ...args) => {
    const id = realSetTimeout(handler, timeout, ...args);
    metrics.timeouts.add(id);
    const realClear = window.clearTimeout;
    // timeouts are removed lazily when they fire; approximate by capacity
    if (metrics.timeouts.size > 200) metrics.timeouts.clear();
    return id;
  };
  const realPut = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function put(value, key) {
    metrics.idbPuts += 1;
    return realPut.call(this, value, key);
  };
};

function snapshot(page, from = 0) {
  return page.evaluate((startIndex) => {
    const m = window.__audit;
    const tasks = m.longTasks.slice(startIndex);
    const sorted = [...tasks].sort((a, b) => a - b);
    return {
      longTaskCount: tasks.length,
      longTaskTotalMs: tasks.reduce((sum, value) => sum + value, 0),
      longTaskMaxMs: sorted[sorted.length - 1] ?? 0,
      bitmapCalls: m.bitmapCalls,
      workersCreated: m.workersCreated,
      workersTerminated: m.workersTerminated,
      workerUrls: m.workerUrls,
      activeIntervals: m.intervals.size,
      idbPuts: m.idbPuts,
      decodeMessages: m.decodeMessages ?? 0,
      decodeTimes: m.decodeTimes ?? [],
      frameReplies: m.frameReplies ?? 0,
      lockTransitions: m.lockTransitions ?? [],
      heapMb: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
      taskIndex: m.longTasks.length,
      resources: performance
        .getEntriesByType("resource")
        .map((entry) => entry.name)
        .filter((name) => /\/(ocr|opencv|onnx|models|tesseract)\//.test(name)),
    };
  }, from);
}

async function loginAndPatient(page) {
  const email = `audit-${Date.now()}-${Math.floor(Math.random() * 1e5)}@example.com`;
  const signup = await page.request.post(`${ORIGIN}/api/auth/signup`, {
    data: { name: "Audit User", email, password: "AuditTest!2026" },
  });
  if (signup.status() !== 201) throw new Error(`signup ${signup.status()}`);
  await page.goto(`${ORIGIN}/en/login`);
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-password").fill("AuditTest!2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/en\/dashboard/);
  await page.getByRole("button", { name: "New patient profile" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Full name").fill("Audit Patient");
  await dialog.getByLabel("Public display name").fill("A. Patient");
  await dialog.getByRole("button", { name: "Create profile" }).click();
  await page.waitForURL(/\/en\/profile\//);
  return new URL(page.url()).pathname.split("/").pop();
}

async function rowCount(page) {
  return page.locator('article[id^="draft-"]').count();
}

async function settledCount(page) {
  return page.locator('article[id^="draft-"] input[id^="draft-value-"]').count();
}

const VIDEO = await ensureMeterVideo();
console.log(`video: ${VIDEO} (${Math.round(fs.statSync(VIDEO).size / 1048576)} MB)`);

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    `--use-file-for-fake-video-capture=${VIDEO.replace(/\\/g, "/")}`,
  ],
});
const context = await browser.newContext({
  viewport: { width: 412, height: 915 },
  permissions: ["camera"],
  extraHTTPHeaders: { "accept-language": "en-US" },
});
const page = await context.newPage();
await page.addInitScript(INIT);
const cdp = await context.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_RATE });
await page.route("**/api/ocr", (route) =>
  route.request().method() === "POST"
    ? route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"disabled"}' })
    : route.continue(),
);

const result = { label: LABEL, at: new Date().toISOString() };
const patientId = await loginAndPatient(page);

// Phase A: batch page idle, camera closed.
await page.goto(`${ORIGIN}/en/profile/${patientId}/batch?mode=upload`);
await page.waitForTimeout(1_500);
const idleStart = (await snapshot(page)).taskIndex;
await page.waitForTimeout(10_000);
result.batchIdle = await snapshot(page, idleStart);

// Phase B: camera with the meter video (auto capture expected).
await page.goto(`${ORIGIN}/en/profile/${patientId}/batch?mode=camera`);
const cameraOpenAt = Date.now();
let detectionAt = null;
let rowAt = null;
let settledAt = null;
let firstLiveValueAt = null;
const guidanceSamples = [];
for (let tick = 0; tick < 300; tick += 1) {
  const state = await page.evaluate(() => {
    const text = document.body.innerText;
    return {
      locked: /Screen locked|Reading|Ready/i.test(text) && !/Searching for the meter screen/i.test(text),
      searching: /Searching for the meter screen/i.test(text),
      rows: document.querySelectorAll('article[id^="draft-"]').length,
      settled: document.querySelectorAll('article[id^="draft-"] input[id^="draft-value-"]').length,
      liveValue: /\b\d{2,3}\b\s*%/.test(text),
      fps: (text.match(/(\d+)\s*fps/) ?? [])[1] ?? null,
      guidance:
        (text.match(/Searching for the meter screen|Screen locked|Hold steady|Move closer|Avoid reflection|Reading the display|Ready/) ?? [])[0] ?? null,
    };
  });
  if (state.guidance) guidanceSamples.push(state.guidance);
  const now = Date.now();
  if (!detectionAt && state.locked) detectionAt = now;
  if (!firstLiveValueAt && state.liveValue) firstLiveValueAt = now;
  if (!rowAt && state.rows > 0) rowAt = now;
  if (!settledAt && state.settled > 0) settledAt = now;
  if (settledAt && now - cameraOpenAt > 20_000) break;
  await page.waitForTimeout(100);
}
const cameraStartIndex = (await snapshot(page)).taskIndex;
await page.waitForTimeout(2_000);
const cameraSnapshot = await snapshot(page, cameraStartIndex);
const cameraSeconds = Math.max(1, ((settledAt ?? Date.now()) - cameraOpenAt) / 1000);
result.camera = {
  openToDetectionMs: detectionAt ? detectionAt - cameraOpenAt : null,
  openToLiveValueMs: firstLiveValueAt ? firstLiveValueAt - cameraOpenAt : null,
  openToRowMs: rowAt ? rowAt - cameraOpenAt : null,
  rowToSettledMs: rowAt && settledAt ? settledAt - rowAt : null,
  detectionToRowMs: rowAt && detectionAt ? rowAt - detectionAt : null,
  guidanceSamples: [...new Set(guidanceSamples)].slice(0, 8),
  decodePerSecond: +(cameraSnapshot.decodeMessages / cameraSeconds).toFixed(2),
  rows: await rowCount(page),
  settled: await settledCount(page),
  ...cameraSnapshot,
};

// Phase C: stop the camera; workers must terminate and the loop must stop.
await page.getByRole("button", { name: "Stop camera" }).click();await page.waitForTimeout(500);
const stopSnapshot = await snapshot(page);
await page.waitForTimeout(2_000);
const afterStop = await snapshot(page);
result.afterStop = {
  bitmapFramesAfterStop: afterStop.bitmapCalls - stopSnapshot.bitmapCalls,
  workersAlive: afterStop.workersCreated - afterStop.workersTerminated,
  workersTerminated: afterStop.workersTerminated,
};

// Optional long-run phase: keep the camera open and sample heap/long tasks.
if (HOLD_MS > 0) {
  await page.getByRole("button", { name: "Start camera" }).click();
  await page.waitForTimeout(2_000);
  const heapStart = await page.evaluate(() => ({
    heap: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
    taskIndex: window.__audit.longTasks.length,
  }));
  const samples = [];
  const rounds = Math.max(1, Math.round(HOLD_MS / 15_000));
  for (let round = 0; round < rounds; round += 1) {
    await page.waitForTimeout(15_000);
    const sample = await page.evaluate(() => ({
      heap: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
      tasks: window.__audit.longTasks.length,
    }));
    samples.push(sample);
  }
  result.hold = {
    startHeapMb: heapStart.heap,
    samples,
    longTasksDuringHold: samples[samples.length - 1].tasks - heapStart.taskIndex,
  };
  await page.getByRole("button", { name: "Stop camera" }).click().catch(() => undefined);
}

// Phase D: hidden tab pauses the loop.
await page.getByRole("button", { name: "Start camera" }).click();
await page.waitForTimeout(3_000);
await page.evaluate(() => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
  Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
  document.dispatchEvent(new Event("visibilitychange"));
});
const hiddenStart = await snapshot(page);
await page.waitForTimeout(3_000);
const hiddenEnd = await snapshot(page);
result.hidden = {
  loopFramesWhileHidden: hiddenEnd.bitmapCalls - hiddenStart.bitmapCalls,
};

await browser.close();
fs.writeFileSync(
  path.join(OUT_DIR, `audit-${LABEL}.json`),
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result, null, 2));
