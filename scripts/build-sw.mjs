import { access, readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { CACHEABLE_NAVIGATIONS } from "./sw-policy.mjs";

const root = process.cwd();
const nextStatic = path.join(root, ".next", "static");
const publicDir = path.join(root, "public");
const templatePath = path.join(root, "scripts", "sw-template.js");
// Bump when the fetch behavior changes so installed phones pick up the fix.
const SW_REVISION = 5;
const outputPath = path.join(publicDir, "sw.js");

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files;
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

const publicAssets = [
  "/favicon.ico",
  "/favicon-16.png",
  "/favicon-32.png",
  "/apple-touch-icon.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-192.png",
  "/icons/maskable-512.png",
  "/brand/logo-en-light@1x.png",
  "/brand/logo-en-dark@1x.png",
  "/brand/logo-ar-light@1x.png",
  "/brand/logo-ar-dark@1x.png",
  "/brand/logo-en-light@2x.png",
  "/brand/logo-en-dark@2x.png",
  "/brand/logo-ar-light@2x.png",
  "/brand/logo-ar-dark@2x.png",
  "/brand/logo-mark@1x.png",
  "/brand/logo-mark@2x.png",
  "/icons/badge-72.png",
  "/offline.html",
  "/offline/ar.html",
  "/offline/en.html",
  "/fonts/IBMPlexSansArabic-Regular.ttf",
  "/fonts/IBMPlexSansArabic-Medium.ttf",
  "/fonts/IBMPlexSansArabic-SemiBold.ttf",
  "/fonts/IBMPlexSansArabic-Bold.ttf",
  "/fonts/Inter-Variable.ttf",
];

const runtimeAssets = [
  "/tesseract/worker.min.js",
  "/tesseract/tesseract-core.wasm.js",
  "/tesseract/tesseract-core-simd.wasm.js",
  "/tesseract/tesseract-core-lstm.wasm.js",
  "/tesseract/tesseract-core-simd-lstm.wasm.js",
  "/tesseract/tesseract-core-relaxedsimd.wasm.js",
  "/tesseract/tesseract-core-relaxedsimd-lstm.wasm.js",
  "/traineddata/eng.traineddata.gz",
  "/traineddata/ssd.traineddata.gz",
  "/opencv/opencv.js",
  "/opencv/LICENSE.txt",
  "/ocr/opencv-lcd.worker.js",
  "/ocr/seven-segment.worker.js",
];

export function renderServiceWorker(template, { version, precache }) {
  const rendered = template
    .replaceAll("__sukrify_VERSION__", version)
    .replaceAll("__sukrify_PRECACHE__", JSON.stringify(precache, null, 2))
    .replaceAll("__sukrify_CACHEABLE_NAVIGATIONS__", JSON.stringify(CACHEABLE_NAVIGATIONS));
  if (/__sukrify_/.test(rendered)) {
    throw new Error("Service worker template still contains __sukrify_ placeholders");
  }
  return rendered;
}

export async function buildServiceWorker() {
  const missing = [];
  for (const asset of [...publicAssets, ...runtimeAssets]) {
    if (!(await exists(path.join(publicDir, asset.replace(/^\//, ""))))) {
      missing.push(asset);
    }
  }
  if (missing.length > 0) {
    throw new Error(`Cannot build service worker; missing assets:\n${missing.join("\n")}`);
  }

  const staticFiles = (await walk(nextStatic))
    .filter((file) => !file.endsWith(".map"))
    .map((file) => `/${path.relative(path.join(root, ".next"), file).split(path.sep).join("/")}`)
    .filter((url) => url.startsWith("/static/"));

  const precache = [
    ...new Set([
      ...publicAssets,
      ...staticFiles.map((url) => url.replace("/static/", "/_next/static/")),
    ]),
  ];
  const buildId = await readFile(path.join(root, ".next", "BUILD_ID"), "utf8").catch(() => "");
  const version = `${buildId.trim() || "dev"}-${Date.now().toString(36)}-r${SW_REVISION}-${createHash("sha256")
    .update(`${SW_REVISION}:${precache.length}:${await readFile(templatePath, "utf8")}:${Date.now()}`)
    .digest("hex")
    .slice(0, 10)}`;

  const template = await readFile(templatePath, "utf8");
  const serviceWorker = renderServiceWorker(template, { version, precache });

  await writeFile(outputPath, serviceWorker, "utf8");
  console.log(`Generated public/sw.js (${precache.length} precached assets, version ${version})`);
  return { version, precache };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  buildServiceWorker().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
