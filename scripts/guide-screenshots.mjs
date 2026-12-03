import fs from "node:fs";
import path from "node:path";
import { execSync, spawn } from "node:child_process";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const ROOT = process.cwd();
const PORT = 3210;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const OUT_DIR = path.join(ROOT, "public/guide");
const RAW_DIR = path.join(ROOT, ".screenshots/guide");
const DB_FILE = path.join(ROOT, "prisma/guide-screenshots.db");

const SHOTS = ["dashboard", "reading", "camera", "batch", "profile", "share", "contributors"];
const MODES = [
  { lang: "ar", theme: "light" },
  { lang: "ar", theme: "dark" },
  { lang: "en", theme: "light" },
  { lang: "en", theme: "dark" },
];

const LABELS = {
  ar: {
    email: "demo@sukrify.com",
    password: "SukrifyDemo!2026",
    addReading: "إضافة قراءة",
    actions: "إجراءات",
    settings: "إعدادات المريض",
    share: "مشاركة الملف",
    contributors: "المساهمون",
    dashboard: "الرئيسية",
  },
  en: {
    email: "demo@sukrify.com",
    password: "SukrifyDemo!2026",
    addReading: "Add reading",
    actions: "Actions",
    settings: "Patient settings",
    share: "Share profile",
    contributors: "Contributors",
    dashboard: "Dashboard",
  },
};

function removeTempDatabase() {
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    const file = `${DB_FILE}${suffix}`;
    if (fs.existsSync(file)) fs.rmSync(file, { force: true });
  }
}

function prepareDatabase(env) {
  console.log("Preparing temporary screenshot database…");
  removeTempDatabase();
  execSync("npx prisma migrate deploy", { cwd: ROOT, env, stdio: "inherit" });
  execSync("npx tsx prisma/seed.ts", { cwd: ROOT, env, stdio: "inherit" });
}

async function waitForServer(timeoutMs = 90_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(ORIGIN, { redirect: "manual" });
      if (response.status < 500) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 700));
  }
  throw new Error(`Server did not start on ${ORIGIN} within ${timeoutMs}ms`);
}

async function buildCameraFeed() {
  const feed = path.join(RAW_DIR, "camera-feed.y4m");
  const fixtureDir = path.join(ROOT, "tests/fixtures/meter/real");
  const preferred = path.join(fixtureDir, "WhatsApp Image 2026-12-02 at 9.53.16 PM (2).jpeg");
  const source = fs.existsSync(preferred)
    ? preferred
    : path.join(fixtureDir, fs.readdirSync(fixtureDir).find((name) => name.endsWith(".jpeg")));

  const { data, info } = await sharp(source)
    .rotate()
    .resize(640, 480, { fit: "cover", position: "centre" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;
  const chromaWidth = width / 2;
  const chromaHeight = height / 2;
  const yPlane = Buffer.alloc(width * height);
  const uPlane = Buffer.alloc(chromaWidth * chromaHeight);
  const vPlane = Buffer.alloc(chromaWidth * chromaHeight);
  const clamp = (value) => (value < 0 ? 0 : value > 255 ? 255 : Math.round(value));

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * info.channels;
      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];
      yPlane[y * width + x] = clamp(0.257 * r + 0.504 * g + 0.098 * b + 16);
    }
  }
  for (let y = 0; y < chromaHeight; y += 1) {
    for (let x = 0; x < chromaWidth; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let dy = 0; dy < 2; dy += 1) {
        for (let dx = 0; dx < 2; dx += 1) {
          const index = ((y * 2 + dy) * width + (x * 2 + dx)) * info.channels;
          r += data[index];
          g += data[index + 1];
          b += data[index + 2];
        }
      }
      r /= 4;
      g /= 4;
      b /= 4;
      uPlane[y * chromaWidth + x] = clamp(-0.148 * r - 0.291 * g + 0.439 * b + 128);
      vPlane[y * chromaWidth + x] = clamp(0.439 * r - 0.368 * g - 0.071 * b + 128);
    }
  }
  const header = Buffer.from(
    `YUV4MPEG2 W${width} H${height} F30:1 Ip A1:1 C420\nFRAME\n`,
    "ascii",
  );
  fs.writeFileSync(feed, Buffer.concat([header, yPlane, uPlane, vPlane]));
  return feed;
}

async function maskLocalOrigin(page) {
  await page.evaluate((origin) => {
    const replacement = "https://sukrify.com";
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let node = walker.nextNode();
    while (node) {
      if (node.nodeValue?.includes(origin)) nodes.push(node);
      node = walker.nextNode();
    }
    for (const text of nodes) {
      text.nodeValue = text.nodeValue.split(origin).join(replacement);
    }
    document.querySelectorAll("input, textarea").forEach((field) => {
      if (field.value?.includes(origin)) field.value = field.value.split(origin).join(replacement);
    });
  }, ORIGIN);
}

async function dismissNotificationBanner(page) {
  const close = page.locator("button:has(.lucide-x)").first();
  if (await close.count()) {
    await close.click().catch(() => undefined);
    await page.waitForTimeout(350);
  }
}

async function annotate(page, items) {
  if (!items?.length) return;
  await page.evaluate((list) => {
    document.querySelector("[data-guide-annotations]")?.remove();
    const layer = document.createElement("div");
    layer.setAttribute("data-guide-annotations", "true");
    layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647";
    for (const item of list) {
      const element = document.querySelector(item.selector);
      if (!element) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) continue;
      const dot = document.createElement("span");
      dot.textContent = item.label;
      dot.style.cssText = [
        "position:fixed",
        `left:${Math.max(10, Math.min(rect.left + 10, window.innerWidth - 40))}px`,
        `top:${Math.max(10, Math.min(rect.top + 10, window.innerHeight - 40))}px`,
        "display:flex",
        "align-items:center",
        "justify-content:center",
        "width:26px",
        "height:26px",
        "border-radius:9999px",
        "background:#00A3B5",
        "color:#fff",
        "font:700 13px/1 Inter, sans-serif",
        "box-shadow:0 0 0 3px rgba(0,163,181,0.28), 0 6px 16px rgba(0,36,108,0.35)",
      ].join(";");
      layer.appendChild(dot);
    }
    document.body.appendChild(layer);
  }, items);
}

async function clearAnnotations(page) {
  await page.evaluate(() => document.querySelector("[data-guide-annotations]")?.remove());
}

async function capture(page, name, mode, annotations) {
  const png = path.join(RAW_DIR, `${name}-${mode.lang}-${mode.theme}.png`);
  await annotate(page, annotations);
  await page.waitForTimeout(350);
  await page.screenshot({ path: png, animations: "disabled" });
  await clearAnnotations(page);
  const webp = path.join(OUT_DIR, `${name}-${mode.lang}-${mode.theme}.webp`);
  await sharp(png).resize({ width: 780 }).webp({ quality: 80, effort: 5 }).toFile(webp);
  console.log(`  ✓ ${path.relative(ROOT, webp)}`);
}

async function login(page, copy) {
  await page.goto(`${ORIGIN}/login`, { waitUntil: "networkidle" });
  await page.locator('input[type="email"]').fill(copy.email);
  await page.locator('input[type="password"]').fill(copy.password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL("**/dashboard", { timeout: 45_000 });
}

async function openMenuDialog(page, copy, itemName) {
  await page.getByRole("button", { name: copy.actions, exact: true }).first().click();
  await page.getByRole("menuitem", { name: itemName, exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "visible", timeout: 20_000 });
  await page.waitForTimeout(700);
}

async function runMode(browser, mode) {
  const copy = LABELS[mode.lang];
  console.log(`\nMode ${mode.lang}/${mode.theme}`);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: mode.lang === "ar" ? "ar-EG" : "en-US",
    colorScheme: mode.theme,
    permissions: ["camera"],
  });
  await context.addCookies([
    { name: "sukrify_locale", value: mode.lang, url: ORIGIN },
  ]);
  await context.addInitScript((theme) => {
    try {
      localStorage.setItem("theme", theme);
    } catch {
      // ignore
    }
  }, mode.theme);

  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  try {
    await login(page, copy);

    await page.getByRole("link", { name: new RegExp(mode.lang === "ar" ? "ليلى|Layla" : "Layla") }).first().waitFor();
    await page.waitForTimeout(900);
    await dismissNotificationBanner(page);
    await capture(page, "dashboard", mode, [
      { selector: 'a[href^="/profile/"]', label: "1" },
    ]);

    const profileHref = await page.locator('a[href^="/profile/"]').first().getAttribute("href");
    if (!profileHref) throw new Error("No patient profile link found on dashboard");
    const profileUrl = `${ORIGIN}${profileHref}`;

    await page.goto(profileUrl, { waitUntil: "networkidle" });
    await page.waitForTimeout(1300);
    const chart = page.locator(".recharts-wrapper").first();
    if (await chart.count()) {
      await chart.scrollIntoViewIfNeeded();
      await page.waitForTimeout(600);
    }
    await capture(page, "profile", mode);

    await page.getByRole("button", { name: copy.addReading, exact: true }).first().click();
    await page.getByRole("dialog").waitFor({ state: "visible", timeout: 20_000 });
    await page.waitForTimeout(700);
    await capture(page, "reading", mode);
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden", timeout: 10_000 });

    await openMenuDialog(page, copy, copy.share);
    await page.waitForTimeout(900);
    await maskLocalOrigin(page);
    await capture(page, "share", mode);
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden", timeout: 10_000 });

    await openMenuDialog(page, copy, copy.settings);
    await page.getByRole("heading", { name: copy.contributors, exact: true }).scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await capture(page, "contributors", mode);
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden", timeout: 10_000 });

    await page.goto(`${profileUrl}/batch?mode=camera`, { waitUntil: "networkidle" });
    await page.waitForTimeout(2600);
    await page.evaluate(() => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const nodes = [];
      let node = walker.nextNode();
      while (node) {
        if (node.nodeValue?.includes("fake_device_0") || node.nodeValue?.includes("camera-feed.y4m")) {
          nodes.push(node);
        }
        node = walker.nextNode();
      }
      for (const text of nodes) text.nodeValue = "Camera";
    });
    await capture(page, "camera", mode);

    await page.goto(`${profileUrl}/batch?mode=upload`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1100);
    await capture(page, "batch", mode);
  } finally {
    await context.close();
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(RAW_DIR, { recursive: true });

  if (!fs.existsSync(path.join(ROOT, ".next/BUILD_ID")) || !fs.existsSync(path.join(ROOT, "dist-server/server.cjs"))) {
    console.log("No production build found, running npm run build…");
    execSync("npm run build", { cwd: ROOT, stdio: "inherit" });
  }

  const env = {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(PORT),
    DATABASE_URL: "file:./guide-screenshots.db",
    AUTH_SECRET: "guide-screenshots-only-secret-please-ignore-2026",
    AUTH_TRUST_HOST: "true",
    AUTH_URL: ORIGIN,
    NEXT_PUBLIC_APP_URL: ORIGIN,
  };

  prepareDatabase(env);

  const serverLog = fs.openSync(path.join(RAW_DIR, "server.log"), "w");
  const server = spawn(process.execPath, ["dist-server/server.cjs"], {
    cwd: ROOT,
    env,
    stdio: ["ignore", serverLog, serverLog],
  });

  let browser;
  try {
    await waitForServer();
    const cameraFeed = await buildCameraFeed();
    browser = await chromium.launch({
      channel: "chrome",
      headless: true,
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        `--use-file-for-fake-video-capture=${cameraFeed}`,
        "--autoplay-policy=no-user-gesture-required",
      ],
    });
    for (const mode of MODES) {
      await runMode(browser, mode);
    }
    console.log("\nGuide screenshots generated in public/guide.");
  } finally {
    if (browser) await browser.close();
    server.kill();
    await new Promise((resolve) => {
      if (server.exitCode !== null) return resolve();
      const timer = setTimeout(resolve, 6000);
      server.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
    fs.closeSync(serverLog);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        removeTempDatabase();
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
