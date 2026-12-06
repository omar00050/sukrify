import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";
import { ensureMeterVideo } from "./meter-video.mjs";

// Detection -> captured-image timing for the live camera on a production
// build, using Chromium mobile emulation with the synthetic meter video as
// the fake camera. Instrumentation only wraps public browser APIs (Worker
// messages, canvas encoders, DOM) so it does not change app behaviour.
//
//   TIMING_RATES=1,4 TIMING_ATTEMPTS=2 node scripts/ocr-capture-timing.mjs [label]
//
// Output: .screenshots/camera-timing/timing-<label>.json plus a console table.

const ROOT = process.cwd();
const PORT = 3225;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const LABEL = process.argv[2] ?? "run";
const RATES = (process.env.TIMING_RATES ?? "1,4")
  .split(",")
  .map((value) => Number(value))
  .filter((value) => Number.isFinite(value) && value > 0);
const ATTEMPTS = Number(process.env.TIMING_ATTEMPTS ?? "2");
const OUT_DIR = path.join(ROOT, ".screenshots", "camera-timing");
fs.mkdirSync(OUT_DIR, { recursive: true });

const VIDEO = await ensureMeterVideo();
console.log(`video: ${VIDEO} (${Math.round(fs.statSync(VIDEO).size / 1048576)} MB)`);

function startServer() {
  const child = spawn(process.execPath, ["scripts/e2e-server.mjs"], {
    cwd: ROOT,
    stdio: ["ignore", "inherit", "inherit"],
    env: { ...process.env },
  });
  return child;
}

async function waitForServer(timeoutMs = 240_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(`${ORIGIN}/en/login`);
      if (response.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error("e2e server did not start");
}

function instrumentation() {
  const timeline = {
    events: [],
    startedAt: performance.now(),
  };
  window.__captureTimeline = timeline;
  const push = (kind, extra = {}) => {
    timeline.events.push({ kind, at: Math.round(performance.now()), ...extra });
  };
  window.__timelinePush = push;
  push("init");

  const RealWorker = window.Worker;
  window.Worker = class extends RealWorker {
    constructor(url, options) {
      super(url, options);
      const urlText = String(url);
      const isOpencv = urlText.includes("opencv");
      const isSeven = urlText.includes("seven-segment");
      const realPost = this.postMessage.bind(this);
      this.postMessage = (message, transfer) => {
        try {
          if (message && typeof message === "object") {
            if (isOpencv && (message.type === "frame" || message.type === "detect")) {
              push("opencv-sent", {
                id: message.id,
                type: message.type,
                decode: Boolean(message.decode),
                preferTrack: Boolean(message.preferTrack),
              });
            } else if (isOpencv && message.type === "warp") {
              push("warp-sent", { id: message.id, targetWidth: message.targetWidth ?? null });
            } else if (isSeven && typeof message.width === "number") {
              push("decode-sent", { id: message.id, width: message.width, height: message.height });
            }
          }
        } catch {
          // instrumentation must never break the app
        }
        return realPost(message, transfer);
      };
      const realAdd = this.addEventListener.bind(this);
      this.addEventListener = (type, listener, options2) => {
        if (type !== "message") return realAdd(type, listener, options2);
        const wrapped = (event) => {
          try {
            const data = event.data;
            if (data && typeof data === "object" && typeof data.id === "number") {
              if (isOpencv && (data.type === "frame" || data.type === "detect" || data.type === "warp")) {
                push("opencv-done", {
                  id: data.id,
                  type: data.type,
                  corners: Boolean(data.corners),
                  mode: data.mode ?? null,
                  fps: typeof data.fps === "number" ? data.fps : null,
                  processingMs: typeof data.processingMs === "number" ? Math.round(data.processingMs) : null,
                  timing: data.timing ?? null,
                  quality: data.quality ?? null,
                  warp: data.type === "warp" ? { width: data.width, height: data.height } : null,
                });
              } else if (isSeven && data.result) {
                push("decode-done", {
                  id: data.id,
                  value: data.result.value ?? null,
                  special: data.result.special ?? null,
                  confidence: data.result.valueConfidence ?? null,
                  processingMs: typeof data.processingMs === "number" ? Math.round(data.processingMs) : null,
                });
              }
            }
          } catch {
            // ignore instrumentation errors
          }
          return listener.call(this, event);
        };
        return realAdd(type, wrapped, options2);
      };
    }
  };

  for (const [proto, name] of [
    [HTMLCanvasElement.prototype, "toBlob"],
    [typeof OffscreenCanvas !== "undefined" ? OffscreenCanvas.prototype : null, "convertToBlob"],
  ]) {
    if (!proto || typeof proto[name] !== "function") continue;
    const real = proto[name];
    proto[name] = function instrumented(...args) {
      const started = performance.now();
      const finish = () => push("encode", { ms: Math.round(performance.now() - started), api: name });
      try {
        const result = real.apply(this, args);
        if (result && typeof result.then === "function") result.then(finish, finish);
        else finish();
        return result;
      } catch (error) {
        finish();
        throw error;
      }
    };
  }

  const observe = () => {
    const record = (node) => {
      if (!(node instanceof Element)) return;
      if (node.matches('article[id^="draft-"]')) push("row");
      else if (node.querySelector && node.querySelector('article[id^="draft-"]')) push("row");
    };
    new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) record(node);
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", observe, { once: true });
  } else {
    observe();
  }
}

async function login(page, email, password) {
  await page.goto(`${ORIGIN}/en/login`);
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/en\/dashboard/, { timeout: 30_000 });
}

async function createPatient(page) {
  await page.getByRole("button", { name: "New patient profile" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Full name").fill("Timing Patient");
  await dialog.getByLabel("Public display name").fill("T. Patient");
  await dialog.getByRole("button", { name: "Create profile" }).click();
  await page.waitForURL(/\/en\/profile\//, { timeout: 30_000 });
  return new URL(page.url()).pathname.split("/").pop();
}

function percentile(values, ratio) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * ratio)));
  return sorted[index];
}

function stats(values) {
  if (values.length === 0) return null;
  const sum = values.reduce((total, value) => total + value, 0);
  return {
    n: values.length,
    avg: Math.round(sum / values.length),
    p50: percentile(values, 0.5),
    p95: percentile(values, 0.95),
    max: Math.max(...values),
  };
}

function summarize(events) {
  const sent = new Map();
  const opencvSent = new Map();
  const warpSent = new Map();
  const rows = [];
  const decodes = [];
  const frames = [];
  const warps = [];
  const encodes = [];
  for (const event of events) {
    if (event.kind === "opencv-sent" || event.kind === "warp-sent") {
      (event.kind === "warp-sent" ? warpSent : opencvSent).set(event.id, event);
    } else if (event.kind === "decode-sent") {
      sent.set(event.id, event);
    } else if (event.kind === "decode-done") {
      const start = sent.get(event.id);
      decodes.push({
        at: event.at,
        roundtripMs: start ? event.at - start.at : null,
        value: event.value,
        special: event.special,
        confidence: event.confidence,
      });
    } else if (event.kind === "opencv-done") {
      const start = opencvSent.get(event.id);
      if (event.type === "warp") {
        const warpStart = warpSent.get(event.id);
        warps.push({
          at: event.at,
          durationMs: warpStart ? event.at - warpStart.at : null,
          quality: event.quality ?? null,
        });
      } else {
        frames.push({
          at: event.at,
          type: event.type,
          corners: event.corners,
          mode: event.mode,
          fps: event.fps,
          quality: event.quality ?? null,
          roundtripMs: start ? event.at - start.at : null,
          decode: start ? start.decode : null,
          preferTrack: start ? start.preferTrack : null,
        });
      }
    } else if (event.kind === "row") {
      rows.push(event.at);
    } else if (event.kind === "encode") {
      encodes.push(event.at);
    }
  }
  const firstSent = events.find((event) => event.kind === "opencv-sent");
  const firstFrameSent = events.find(
    (event) => event.kind === "opencv-sent" && event.type === "frame",
  );
  const firstFrame = frames.find((frame) => frame.type === "frame") ?? null;
  const firstLock = frames.find((frame) => frame.corners) ?? null;
  const rowAt = rows[0] ?? null;
  const captureAt = rowAt;
  const beforeCapture = (at) => captureAt == null || at <= captureAt;
  const decodesBefore = decodes.filter((decode) => beforeCapture(decode.at));
  const validBefore = decodesBefore.filter(
    (decode) =>
      (decode.value != null || decode.special) &&
      (decode.confidence ?? 0) >= 45,
  );
  const firstValid = validBefore[0] ?? null;
  let agreeingAt = null;
  {
    const counts = new Map();
    for (const decode of validBefore) {
      const key = decode.special ?? (decode.value != null ? String(decode.value) : null);
      if (!key) continue;
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      if (count >= 2) {
        agreeingAt = decode.at;
        break;
      }
    }
  }
  const cadence = [];
  for (let index = 1; index < decodesBefore.length; index += 1) {
    cadence.push(decodesBefore[index].at - decodesBefore[index - 1].at);
  }
  const framesBefore = frames.filter((frame) => beforeCapture(frame.at));
  const lockFrames = framesBefore.filter((frame) => frame.corners);
  const detectionFrame = lockFrames[0] ?? null;
  return {
    loopStartAt: firstSent?.at ?? null,
    firstLockAt: detectionFrame?.at ?? null,
    rowAt: captureAt,
    detectionToRowMs:
      detectionFrame && captureAt != null ? captureAt - detectionFrame.at : null,
    loopStartToFirstFrameMs:
      firstFrame && firstFrameSent ? firstFrame.at - firstFrameSent.at : null,
    firstLockMode: detectionFrame?.mode ?? null,
    framesBeforeRow: framesBefore.length,
    frameRoundtrip: stats(framesBefore.map((frame) => frame.roundtripMs).filter((value) => value != null)),
    lockedRoundtrip: stats(lockFrames.map((frame) => frame.roundtripMs).filter((value) => value != null)),
    decodeRoundtrip: stats(decodesBefore.map((decode) => decode.roundtripMs).filter((value) => value != null)),
    decodeCadence: stats(cadence),
    decodesBeforeRow: decodesBefore.length,
    decodeValues: decodesBefore
      .map((decode) => `${decode.special ?? decode.value}/${decode.confidence}`)
      .slice(0, 12),
    firstDecodeAfterLockMs:
      detectionFrame && decodesBefore[0] ? decodesBefore[0].at - detectionFrame.at : null,
    firstValidDecodeAfterLockMs:
      detectionFrame && firstValid ? firstValid.at - detectionFrame.at : null,
    agreeingPairAfterLockMs:
      detectionFrame && agreeingAt != null ? agreeingAt - detectionFrame.at : null,
    decodeFloatBeforeRowMs:
      detectionFrame && validBefore.length > 0 && captureAt != null
        ? captureAt - validBefore[validBefore.length - 1].at
        : null,
    decodeTimesAfterLockMs: detectionFrame
      ? decodesBefore.map((decode) => decode.at - detectionFrame.at)
      : [],
    warpTimesAfterLockMs: detectionFrame
      ? warps.filter((warp) => beforeCapture(warp.at)).map((warp) => warp.at - detectionFrame.at)
      : [],
    warpCountBeforeRow: warps.filter((warp) => beforeCapture(warp.at)).length,
    warpDuration: stats(warps.filter((warp) => beforeCapture(warp.at)).map((warp) => warp.durationMs).filter((value) => value != null)),
    warpQualities: warps
      .filter((warp) => beforeCapture(warp.at))
      .map((warp) =>
        warp.quality
          ? `s${warp.quality.sharpness}/g${Number(warp.quality.glare ?? 0).toFixed(2)}`
          : null,
      )
      .filter(Boolean)
      .slice(0, 14),
    liveFrameQualities: framesBefore
      .map((frame) => frame.quality)
      .filter(Boolean)
      .slice(-8)
      .map((quality) => `s${quality.sharpness}/g${Number(quality.glare ?? 0).toFixed(2)}/m${Number(quality.motion ?? 0).toFixed(3)}`),
    encodeCallsBeforeRow: encodes.filter((at) => beforeCapture(at)).length,
    preferTrackFrames: framesBefore.filter((frame) => frame.preferTrack).length,
    opencvWarmupMs: firstFrame && firstSent ? firstFrame.at - firstSent.at : null,
  };
}

async function runAttempt({ browser, rate, email, password, attempt }) {
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    permissions: ["camera"],
    extraHTTPHeaders: { "accept-language": "en-US" },
  });
  const page = await context.newPage();
  page.on("console", (message) => {
    if (message.type() === "error") console.error(`[page:${rate}x]`, message.text());
  });
  await page.addInitScript(instrumentation);
  await context.route("**/api/ocr/decode", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"disabled"}' })
      : route.continue(),
  );
  await context.route("**/api/ocr", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"disabled"}' })
      : route.continue(),
  );
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 412,
    height: 915,
    deviceScaleFactor: 2.6,
    mobile: true,
  });
  const result = { rate, attempt, ok: false };
  try {
    await login(page, email, password);
    const patientId = await createPatient(page);
    await page.goto(`${ORIGIN}/en/profile/${patientId}/batch?mode=camera`);
    await page.getByRole("button", { name: /^Capture/ }).waitFor({ state: "visible", timeout: 30_000 });
    await page.getByRole("button", { name: /^Capture/ }).isEnabled();
    const rowAppeared = await page
      .locator('article[id^="draft-"]')
      .first()
      .waitFor({ state: "attached", timeout: 30_000 })
      .then(() => true)
      .catch(() => false);
    await page.waitForTimeout(500);
    const events = await page.evaluate(() => window.__captureTimeline?.events ?? []);
    Object.assign(result, { ok: rowAppeared }, summarize(events));
  } finally {
    await context.close().catch(() => undefined);
  }
  return result;
}

async function signup(email, password) {
  const response = await fetch(`${ORIGIN}/api/auth/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Timing User", email, password }),
  });
  return response.status;
}

const server = startServer();
let browser = null;
const report = { label: LABEL, at: new Date().toISOString(), rates: {} };
try {
  await waitForServer();
  browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-video-capture=${VIDEO.replace(/\\/g, "/")}`,
    ],
  });
  for (const rate of RATES) {
    const email = `timing${rate}-${Date.now()}-${Math.floor(Math.random() * 1e5)}@example.com`;
    const password = "TimingTest!2026";
    const status = await signup(email, password);
    if (status !== 201) throw new Error(`signup failed: ${status}`);
    const attempts = [];
    for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
      const result = await runAttempt({ browser, rate, email, password, attempt });
      attempts.push(result);
      console.log(
        `[${rate}x attempt ${attempt}] ${result.ok ? "captured" : "no capture"} detection→row=${
          result.detectionToRowMs ?? "-"
        } ms decodes=${result.decodesBeforeRow ?? 0}`,
      );
      if (result.ok) break;
    }
    report.rates[`${rate}x`] = attempts;
  }
} finally {
  await browser?.close().catch(() => undefined);
  server.kill();
}

const file = path.join(OUT_DIR, `timing-${LABEL}.json`);
fs.writeFileSync(file, JSON.stringify(report, null, 2));
console.log(`\nwrote ${file}`);
for (const [rate, attempts] of Object.entries(report.rates)) {
  const success = attempts.find((attempt) => attempt.ok);
  console.log(`\n== ${rate} ==`);
  if (!success) {
    console.log("no successful capture");
    continue;
  }
  console.log(JSON.stringify(success, null, 2));
}
