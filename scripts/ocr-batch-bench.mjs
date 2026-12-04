import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const ORIGIN = "http://127.0.0.1:3225";
const LABEL = process.argv[2] ?? "run";
const EMAIL = `bench-${LABEL}-${Date.now()}@example.com`;
const PASSWORD = "BenchTest!2026";

const INIT = () => {
  const metrics = {
    longTasks: [],
    idbPuts: 0,
    idbBlobBytes: 0,
    rafTicks: 0,
    bitmapCalls: 0,
  };
  window.__bench = metrics;
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) metrics.longTasks.push(Math.round(entry.duration));
    }).observe({ type: "longtask", buffered: true });
  } catch {
    // longtask unsupported
  }
  const realBitmap = window.createImageBitmap.bind(window);
  window.createImageBitmap = (...args) => {
    metrics.bitmapCalls += 1;
    return realBitmap(...args);
  };
  const realPut = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function put(value, key) {
    try {
      metrics.idbPuts += 1;
      const rows = value && Array.isArray(value.rows) ? value.rows : [];
      for (const row of rows) {
        for (const blob of [row.blob, row.ocrBlob, row.fullBlob]) {
          if (blob && typeof blob.size === "number") metrics.idbBlobBytes += blob.size;
        }
        if (row.draft && row.draft.debug) metrics.idbBlobBytes += 1_000_000; // debug previews persisted (before metric)
      }
    } catch {
      // ignore
    }
    return realPut.call(this, value, key);
  };
  const tick = () => {
    metrics.rafTicks += 1;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

function summarize(page) {
  return page.evaluate(async () => {
    const m = window.__bench;
    const ticksStart = m.rafTicks;
    const timeStart = performance.now();
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    const rafHz = +((m.rafTicks - ticksStart) / ((performance.now() - timeStart) / 1000)).toFixed(1);
    const long = m.longTasks;
    const sorted = [...long].sort((a, b) => a - b);
    const resources = performance
      .getEntriesByType("resource")
      .map((entry) => entry.name)
      .filter((name) => /\/(models|onnx|ocr|opencv|tesseract|traineddata)\//.test(name));
    const decodeRequests = performance
      .getEntriesByType("resource")
      .filter((entry) => entry.name.includes("/api/ocr/decode")).length;
    const aiRequests = performance
      .getEntriesByType("resource")
      .filter((entry) => /\/api\/ocr(\?|$)/.test(entry.name)).length;
    return {
      longTaskCount: long.length,
      longTaskTotalMs: long.reduce((sum, value) => sum + value, 0),
      longTaskMaxMs: sorted[sorted.length - 1] ?? 0,
      idbPuts: m.idbPuts,
      idbBlobMb: +(m.idbBlobBytes / (1024 * 1024)).toFixed(1),
      rafHz,
      ocrAssetRequests: resources,
      decodeRequests,
      aiRequests,
      heapMb: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
    };
  });
}

async function signupAndLogin(page) {
  const signup = await page.request.post(`${ORIGIN}/api/auth/signup`, {
    data: { name: "Bench User", email: EMAIL, password: PASSWORD },
  });
  if (signup.status() !== 201 && signup.status() !== 409) {
    throw new Error(`signup ${signup.status()}`);
  }
  await page.goto(`${ORIGIN}/en/login`);
  await page.locator("#auth-email").fill(EMAIL);
  await page.locator("#auth-password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/en\/dashboard/);
}

async function createPatient(page) {
  await page.getByRole("button", { name: "New patient profile" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Full name").fill("Bench Patient");
  await dialog.getByLabel("Public display name").fill("B. Patient");
  await dialog.getByRole("button", { name: "Create profile" }).click();
  await page.waitForURL(/\/en\/profile\//);
  return new URL(page.url()).pathname.split("/").pop();
}

async function rowState(page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('article[id^="draft-"]')).map((row) => ({
      settled: Boolean(row.querySelector('input[id^="draft-value-"]')),
      text: (row.textContent ?? "").replace(/\s+/g, " ").slice(0, 90),
    })),
  );
}

const REAL = "tests/fixtures/meter/real";
const FIXTURES = fs.existsSync(path.join(process.cwd(), REAL))
  ? [
      `${REAL}/WhatsApp Image 2026-12-02 at 9.53.14 PM.jpeg`,
      `${REAL}/WhatsApp Image 2026-12-02 at 9.53.15 PM (1).jpeg`,
      `${REAL}/WhatsApp Image 2026-12-02 at 9.53.16 PM (1).jpeg`,
    ]
  : [
      "tests/fixtures/meter/518_09-29_07-46AM.jpg",
      "tests/fixtures/meter/87_01-15_07-46AM.jpg",
      "tests/fixtures/meter/LO_01-15_07-46AM.jpg",
    ];

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
});

const results = { label: LABEL };

// --- Batch upload scenario (CPU throttled 4x) ---
{
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    extraHTTPHeaders: { "accept-language": "en-US" },
  });
  const page = await context.newPage();
  await page.addInitScript(INIT);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.route("**/api/ocr", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"disabled"}' })
      : route.continue(),
  );

  await signupAndLogin(page);
  const patientId = await createPatient(page);
  await page.goto(`${ORIGIN}/en/profile/${patientId}/batch?mode=upload`);
  await page.locator('input[type="file"]').setInputFiles(FIXTURES);
  for (let index = 0; index < 3; index += 1) {
    const crop = page.getByRole("dialog").filter({ hasText: "Frame the meter screen" });
    await crop.waitFor({ state: "visible" });
    await crop.getByRole("button", { name: "Use full image" }).click();
  }
  const started = Date.now();
  let settledAt = null;
  for (let tick = 0; tick < 90; tick += 1) {
    const rows = await rowState(page);
    if (rows.length === 3 && rows.every((row) => row.settled)) {
      settledAt = Date.now() - started;
      break;
    }
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(3_000);
  results.batch = {
    settledMs: settledAt,
    rows: await rowState(page),
    ...(await summarize(page)),
  };
  await context.close();
}

// --- Camera scenario (CPU throttled 4x) ---
{
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    permissions: ["camera"],
    extraHTTPHeaders: { "accept-language": "en-US" },
  });
  const page = await context.newPage();
  await page.addInitScript(INIT);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.route("**/api/ocr", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"disabled"}' })
      : route.continue(),
  );
  await signupAndLogin(page);
  const patientId = await createPatient(page);
  await page.goto(`${ORIGIN}/en/profile/${patientId}/batch?mode=camera`);
  const capture = page.getByRole("button", { name: /^Capture/ });
  await capture.waitFor({ state: "visible" });
  await page.waitForTimeout(12_000);
  const visibleState = await summarize(page);
  // Emulate a hidden tab: flip the visibility getter and fire the event the
  // app listens to, then count live-loop frame work (createImageBitmap calls).
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
    window.__bench.bitmapCalls = 0;
    window.__bench.loopStartAt = performance.now();
  });
  await page.waitForTimeout(3_000);
  const hiddenCalls = await page.evaluate(() => ({
    bitmapCalls: window.__bench.bitmapCalls,
    elapsedMs: performance.now() - window.__bench.loopStartAt,
  }));
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await capture.click().catch(() => undefined);
  await page.waitForTimeout(8_000);
  results.camera = {
    rafHz: visibleState.rafHz,
    hiddenLoopFrames: hiddenCalls.bitmapCalls,
    hiddenWindowMs: Math.round(hiddenCalls.elapsedMs),
    rows: await rowState(page),
    ...visibleState,
    rafHz: visibleState.rafHz,
  };
  await context.close();
}

await browser.close();
const outDir = path.join(process.cwd(), ".screenshots");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, `ocr-batch-bench-${LABEL}.json`), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
