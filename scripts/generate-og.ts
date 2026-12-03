import "dotenv/config";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser } from "@playwright/test";
import { SEO_CONTENT, SEO_PAGES, type SeoPage } from "../src/content/seo";
import type { AppLocale } from "../src/lib/dates";

const root = process.cwd();
const outputRoot = path.join(root, "public", "og", "base");

const IBM_WEIGHTS = [
  { weight: 400, file: "IBMPlexSansArabic-Regular.ttf" },
  { weight: 500, file: "IBMPlexSansArabic-Medium.ttf" },
  { weight: 600, file: "IBMPlexSansArabic-SemiBold.ttf" },
  { weight: 700, file: "IBMPlexSansArabic-Bold.ttf" },
];

const TAGLINES = {
  ar: {
    header: "سجّل السكر بوضوح",
    eyebrow: "سُكريفاي · مجاني بلا إعلانات",
    footer: "الخصوصية أولاً · مفتوح المصدر",
  },
  en: {
    header: "Glucose, made clear",
    eyebrow: "Sukrify · free, no ads",
    footer: "Privacy first · open source",
  },
} as const;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function buildFontCss(): Promise<string> {
  const faces = await Promise.all(
    IBM_WEIGHTS.map(async ({ weight, file }) => {
      const data = await readFile(path.join(root, "public", "fonts", file));
      return `@font-face {
  font-family: "Sukrify Arabic";
  font-style: normal;
  font-weight: ${weight};
  src: url(data:font/ttf;base64,${data.toString("base64")}) format("truetype");
}`;
    }),
  );
  const poppins = await readFile(
    path.join(root, "public", "fonts", "Poppins-ExtraBold.ttf"),
  );
  faces.push(`@font-face {
  font-family: "Sukrify Display";
  font-style: normal;
  font-weight: 800;
  src: url(data:font/ttf;base64,${poppins.toString("base64")}) format("truetype");
}`);
  return faces.join("\n");
}

function renderHtml({
  locale,
  page,
  logoDataUrl,
  fontCss,
}: {
  locale: AppLocale;
  page: SeoPage;
  logoDataUrl: string;
  fontCss: string;
}): string {
  const copy = SEO_CONTENT[page][locale];
  const taglines = TAGLINES[locale];
  const isRtl = locale === "ar";
  const titleSize = copy.title.length > 34 ? 56 : 68;
  const bodyFont = isRtl ? '"Sukrify Arabic"' : '"Sukrify Display"';
  const textFont = isRtl ? '"Sukrify Arabic"' : '"Inter", "Sukrify Arabic"';
  const eyebrowStyle = isRtl
    ? ""
    : "letter-spacing:2px;text-transform:uppercase;font-family:'Inter','Sukrify Arabic';font-weight:700;";

  return `<!doctype html>
<html lang="${locale}" dir="${isRtl ? "rtl" : "ltr"}">
<head>
<meta charset="utf-8" />
<meta name="color-scheme" content="light" />
<style>
${fontCss}
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { width: 1200px; height: 630px; }
body {
  background: #F8FBFF;
  color: #0A1A3A;
  font-family: ${textFont};
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
.canvas { position: relative; display: flex; flex-direction: column; width: 1200px; height: 630px; overflow: hidden; }
.blob { position: absolute; top: -230px; inset-inline-end: -150px; width: 540px; height: 540px; border-radius: 50%; background: #E2ECFF; opacity: .85; }
.ring { position: absolute; bottom: -190px; inset-inline-start: -130px; width: 380px; height: 380px; border-radius: 50%; border: 2px solid #D4E7F5; }
.teal { position: absolute; top: 118px; inset-inline-end: 74px; width: 13px; height: 13px; border-radius: 50%; background: #00A3B5; }
header { position: relative; display: flex; align-items: center; gap: 18px; padding: 48px 64px 0; }
.logo { height: 62px; width: auto; }
main { position: relative; display: flex; flex-direction: column; flex: 1; justify-content: center; padding: 0 64px 26px; max-width: 1080px; }
.eyebrow { display: flex; align-items: center; gap: 12px; margin-bottom: 22px; }
.eyebrow-bar { flex-shrink: 0; width: 44px; height: 8px; border-radius: 999px; background: #00A3B5; }
.eyebrow-text { font-size: 19px; font-weight: 600; color: #0B5D8A; ${eyebrowStyle} }
.title { max-width: 1010px; font-family: ${bodyFont}; font-size: ${titleSize}px; font-weight: ${isRtl ? 700 : 800}; line-height: 1.24; letter-spacing: ${isRtl ? "-1px" : "-2.2px"}; text-align: start; color: #08122B; }
.subtitle { max-width: 940px; margin-top: 22px; font-family: ${textFont}; font-size: 27px; font-weight: 500; line-height: 1.5; color: #53647F; text-align: start; letter-spacing: 0; }
footer { position: relative; display: flex; align-items: center; justify-content: ${isRtl ? "flex-start" : "flex-end"}; padding: 0 64px 40px; font-size: 17px; color: #53647F; font-family: ${textFont}; font-weight: 500; }
</style>
</head>
<body>
<div class="canvas">
  <div class="blob"></div>
  <div class="ring"></div>
  <div class="teal"></div>
  <header>
    <img class="logo" src="${logoDataUrl}" alt="" />
    <span style="font-size:16px;color:#53647F;font-family:${textFont};font-weight:500;">${escapeHtml(taglines.header)}</span>
  </header>
  <main>
    <div class="eyebrow"><span class="eyebrow-bar"></span><span class="eyebrow-text">${escapeHtml(taglines.eyebrow)}</span></div>
    <div class="title">${escapeHtml(copy.title)}</div>
    <div class="subtitle">${escapeHtml(copy.ogSubtitle)}</div>
  </main>
  <footer><span>${escapeHtml(taglines.footer)}</span></footer>
</div>
</body>
</html>`;
}

async function launchBrowser(): Promise<Browser> {
  try {
    return await chromium.launch();
  } catch (error) {
    console.warn(
      "[og] bundled Chromium is unavailable, falling back to the system Chrome install.",
    );
    console.warn(`[og] ${(error as Error).message.split("\n")[0]}`);
    return chromium.launch({ channel: "chrome" });
  }
}

async function imageDataUrl(file: string): Promise<string> {
  const data = await readFile(path.join(root, file));
  return `data:image/png;base64,${data.toString("base64")}`;
}

async function main() {
  await mkdir(outputRoot, { recursive: true });
  const fontCss = await buildFontCss();
  const logos = {
    ar: await imageDataUrl("public/brand/logo-ar-light@2x.png"),
    en: await imageDataUrl("public/brand/logo-en-light@2x.png"),
  };

  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({
      viewport: { width: 1200, height: 630 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    for (const pageId of SEO_PAGES) {
      for (const locale of ["ar", "en"] as const) {
        const html = renderHtml({
          locale,
          page: pageId,
          logoDataUrl: logos[locale],
          fontCss,
        });
        await page.setContent(html, { waitUntil: "load" });
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({
          path: path.join(outputRoot, `${pageId}-${locale}.png`),
          type: "png",
          clip: { x: 0, y: 0, width: 1200, height: 630 },
        });
        console.log(`[og] ${pageId}-${locale}.png`);
      }
    }
    await context.close();
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error("[og]", error);
  process.exit(1);
});
