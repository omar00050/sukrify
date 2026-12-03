import "dotenv/config";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser } from "@playwright/test";
import { SEO_CONTENT, SEO_PAGES, type SeoPage } from "../src/content/seo";
import type { AppLocale } from "../src/lib/dates";

const root = process.cwd();
const outputRoot = path.join(root, "public", "og");
const OG_VERSION = "2";

const FONT_WEIGHTS = [
  { weight: 400, file: "IBMPlexSansArabic-Regular.ttf" },
  { weight: 500, file: "IBMPlexSansArabic-Medium.ttf" },
  { weight: 600, file: "IBMPlexSansArabic-SemiBold.ttf" },
  { weight: 700, file: "IBMPlexSansArabic-Bold.ttf" },
];

const TAGLINES = {
  ar: {
    header: "سجّل السكر بوضوح",
    eyebrow: "Sokra · مجاني بلا إعلانات",
    footer: "خصوصية أولاً · مفتوح المصدر",
  },
  en: {
    header: "Glucose, made clear",
    eyebrow: "Sokra · free, no ads",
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
    FONT_WEIGHTS.map(async ({ weight, file }) => {
      const data = await readFile(path.join(root, "public", "fonts", file));
      return `@font-face {
  font-family: "Sokra Arabic";
  font-style: normal;
  font-weight: ${weight};
  src: url(data:font/ttf;base64,${data.toString("base64")}) format("truetype");
}`;
    }),
  );
  return faces.join("\n");
}

function renderHtml({
  locale,
  page,
  domain,
  logoDataUrl,
  fontCss,
}: {
  locale: AppLocale;
  page: SeoPage;
  domain: string;
  logoDataUrl: string;
  fontCss: string;
}): string {
  const copy = SEO_CONTENT[page][locale];
  const taglines = TAGLINES[locale];
  const isRtl = locale === "ar";
  const titleSize = copy.title.length > 34 ? 56 : 68;
  const eyebrowStyle = isRtl ? "" : "letter-spacing:2px;text-transform:uppercase;";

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
  background: #f7fbfa;
  color: #102823;
  font-family: "Sokra Arabic", sans-serif;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
.canvas { position: relative; display: flex; flex-direction: column; width: 1200px; height: 630px; overflow: hidden; }
.blob { position: absolute; top: -210px; inset-inline-end: -160px; width: 520px; height: 520px; border-radius: 50%; background: #d8f3ee; opacity: 0.75; }
.ring { position: absolute; bottom: -180px; inset-inline-start: -120px; width: 360px; height: 360px; border-radius: 50%; border: 2px solid #cfe4df; }
header { position: relative; display: flex; align-items: center; gap: 18px; padding: 54px 64px 0; }
.logo { width: 72px; height: 72px; border-radius: 20px; }
.brand { display: flex; flex-direction: column; text-align: start; }
.brand-name { font-size: 34px; font-weight: 600; line-height: 1; }
.brand-tag { margin-top: 7px; font-size: 18px; color: #5d746d; }
main { position: relative; display: flex; flex-direction: column; flex: 1; justify-content: center; padding: 0 64px 30px; max-width: 1078px; }
.eyebrow { display: flex; align-items: center; gap: 12px; margin-bottom: 22px; }
.eyebrow-bar { flex-shrink: 0; width: 44px; height: 8px; border-radius: 999px; background: #0f766e; }
.eyebrow-text { font-size: 20px; font-weight: 600; color: #0f766e; ${eyebrowStyle} }
.title { max-width: 1000px; font-size: ${titleSize}px; font-weight: 600; line-height: 1.28; letter-spacing: ${isRtl ? "-1px" : "-2px"}; text-align: start; }
.subtitle { max-width: 940px; margin-top: 24px; font-size: 28px; line-height: 1.5; color: #5d746d; text-align: start; }
footer { position: relative; display: flex; align-items: center; justify-content: space-between; padding: 0 64px 42px; font-size: 18px; color: #5d746d; }
.site { display: flex; align-items: center; gap: 10px; }
.dot { flex-shrink: 0; width: 10px; height: 10px; border-radius: 50%; background: #0f766e; }
.domain { direction: ltr; unicode-bidi: isolate; }
</style>
</head>
<body>
<div class="canvas">
  <div class="blob"></div>
  <div class="ring"></div>
  <header>
    <img class="logo" src="${logoDataUrl}" alt="" />
    <div class="brand">
      <span class="brand-name">Sokra</span>
      <span class="brand-tag">${escapeHtml(taglines.header)}</span>
    </div>
  </header>
  <main>
    <div class="eyebrow"><span class="eyebrow-bar"></span><span class="eyebrow-text">${escapeHtml(taglines.eyebrow)}</span></div>
    <div class="title">${escapeHtml(copy.title)}</div>
    <div class="subtitle">${escapeHtml(copy.ogSubtitle)}</div>
  </main>
  <footer>
    <div class="site"><span class="dot"></span><span class="domain">${escapeHtml(domain)}</span></div>
    <span>${escapeHtml(taglines.footer)}</span>
  </footer>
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

async function main() {
  const siteUrl = (process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
  const domain = new URL(siteUrl).host;
  const fontCss = await buildFontCss();
  const logo = await readFile(path.join(root, "public", "icons", "icon-512.png"));
  const logoDataUrl = `data:image/png;base64,${logo.toString("base64")}`;

  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({
      viewport: { width: 1200, height: 630 },
      deviceScaleFactor: 1,
      colorScheme: "light",
    });
    const page = await context.newPage();
    for (const locale of ["ar", "en"] as const) {
      const localeDir = path.join(outputRoot, locale);
      await mkdir(localeDir, { recursive: true });
      for (const seoPage of SEO_PAGES) {
        await page.setContent(renderHtml({ locale, page: seoPage, domain, logoDataUrl, fontCss }), {
          waitUntil: "load",
        });
        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          );
        });
        const target = path.join(localeDir, `${seoPage}.png`);
        await page.screenshot({ path: target, type: "png" });
        console.log(`[og] ${locale}/${seoPage}.png (v${OG_VERSION}, ${domain})`);
      }
    }
    await context.close();
  } finally {
    await browser.close();
  }
  console.log(`[og] Generated ${SEO_PAGES.length * 2} images in public/og (version ${OG_VERSION})`);
}

main().catch((error) => {
  console.error("[og] Generation failed", error);
  process.exit(1);
});
