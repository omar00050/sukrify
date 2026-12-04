import { expect, test } from "@playwright/test";

const MOBILE_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36";
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const ORIGIN = "http://127.0.0.1:3225";

function relative(location: string | undefined): string {
  if (!location) return "";
  const url = new URL(location, "http://localhost");
  return `${url.pathname}${url.search}`;
}

test.describe("locale routing and redirects", () => {
  test("/ redirects 307 to Arabic for bots without cookies or Accept-Language", async ({
    request,
  }) => {
    const response = await request.get("/", {
      maxRedirects: 0,
      headers: { "user-agent": GOOGLEBOT },
    });
    expect(response.status()).toBe(307);
    expect(relative(response.headers()["location"])).toBe("/ar");
    expect(response.headers()["cache-control"] ?? "").toContain("no-store");
  });

  test("/?lang=en redirects 307 to /en and then serves 200", async ({ request }) => {
    const redirect = await request.get("/?lang=en", { maxRedirects: 0 });
    expect(redirect.status()).toBe(307);
    expect(relative(redirect.headers()["location"])).toBe("/en");
    const page = await request.get("/en", { maxRedirects: 0 });
    expect(page.status()).toBe(200);
  });

  test("/ uses the saved NEXT_LOCALE cookie, then Accept-Language", async ({ request, playwright }) => {
    // Fresh contexts keep the cookie jar from leaking between assertions.
    const cookieContext = await playwright.request.newContext({ baseURL: ORIGIN });
    const cookie = await cookieContext.get("/", {
      maxRedirects: 0,
      headers: { cookie: "NEXT_LOCALE=en" },
    });
    expect(cookie.status()).toBe(307);
    expect(relative(cookie.headers()["location"])).toBe("/en");
    await cookieContext.dispose();

    for (const [language, expected] of [
      ["en-US,en;q=0.9,ar;q=0.5", "/en"],
      ["ar-EG,ar;q=0.9,en;q=0.4", "/ar"],
      ["fr-FR,fr;q=0.9", "/ar"],
    ] as const) {
      const fresh = await playwright.request.newContext({ baseURL: ORIGIN });
      const response = await fresh.get("/", {
        maxRedirects: 0,
        headers: { "accept-language": language },
      });
      expect(relative(response.headers()["location"]), language).toBe(expected);
      await fresh.dispose();
    }
  });

  test("legacy /guide keeps working with a 301", async ({ request }) => {
    const response = await request.get("/guide", { maxRedirects: 0 });
    expect(response.status()).toBe(301);
    expect(relative(response.headers()["location"])).toBe("/ar/guide");
  });

  test("legacy ?lang URLs 301 to the chosen locale and drop the parameter", async ({
    request,
  }) => {
    const english = await request.get("/guide?lang=en&utm_source=test", { maxRedirects: 0 });
    expect(english.status()).toBe(301);
    expect(relative(english.headers()["location"])).toBe("/en/guide?utm_source=test");

    const arabic = await request.get("/guide?lang=ar", { maxRedirects: 0 });
    expect(relative(arabic.headers()["location"])).toBe("/ar/guide");
  });

  test("shared /profile links keep the query string and use the reader locale", async ({
    request,
    playwright,
  }) => {
    const withLang = await request.get("/profile/abc123?share=1&lang=en", { maxRedirects: 0 });
    expect(withLang.status()).toBe(301);
    expect(relative(withLang.headers()["location"])).toBe("/en/profile/abc123?share=1");

    const arabicContext = await playwright.request.newContext({ baseURL: ORIGIN });
    const cookie = await arabicContext.get("/profile/abc123?share=1", {
      maxRedirects: 0,
      headers: { cookie: "NEXT_LOCALE=ar" },
    });
    expect(relative(cookie.headers()["location"])).toBe("/ar/profile/abc123?share=1");
    await arabicContext.dispose();
  });

  test("old domain reaches the locale URL in two hops", async ({ request }) => {
    const first = await request.get("/guide?utm_source=legacy", {
      maxRedirects: 0,
      headers: { "x-forwarded-host": "sokra.farghaly.dev" },
    });
    expect(first.status()).toBe(301);
    const firstTarget = new URL(first.headers()["location"]);
    expect(firstTarget.pathname).toBe("/guide");
    expect(firstTarget.searchParams.get("utm_source")).toBe("legacy");

    const second = await request.get(`${firstTarget.pathname}${firstTarget.search}`, {
      maxRedirects: 0,
    });
    expect(second.status()).toBe(301);
    expect(relative(second.headers()["location"])).toBe("/ar/guide?utm_source=legacy");

    const final = await request.get("/ar/guide", { maxRedirects: 0 });
    expect(final.status()).toBe(200);
  });

  test("unknown paths redirect to the locale and then 404", async ({ request }) => {
    const redirect = await request.get("/definitely-not-a-page", { maxRedirects: 0 });
    expect(redirect.status()).toBe(301);
    expect(relative(redirect.headers()["location"])).toBe("/ar/definitely-not-a-page");
    const missing = await request.get("/ar/definitely-not-a-page", { maxRedirects: 0 });
    expect(missing.status()).toBe(404);
  });

  test("Googlebot gets no redirect loop", async ({ request }) => {
    const roots = await request.get("/", {
      maxRedirects: 0,
      headers: { "user-agent": GOOGLEBOT },
    });
    expect(roots.status()).toBe(307);
    const localePath = relative(roots.headers()["location"]);
    expect(localePath).toBe("/ar");
    const response = await request.get(localePath, {
      maxRedirects: 0,
      headers: { "user-agent": GOOGLEBOT },
    });
    expect(response.status()).toBe(200);
  });

  test("excluded infrastructure paths bypass locale redirects", async ({ request }) => {
    for (const pathname of ["/robots.txt", "/manifest.webmanifest"]) {
      const response = await request.get(pathname, { maxRedirects: 0 });
      expect(response.status(), pathname).toBe(200);
    }
    const sitemap = await request.get("/sitemap.xml", { maxRedirects: 0 });
    expect(sitemap.status()).toBe(200);
    expect(sitemap.headers()["content-type"] ?? "").toContain("application/xml");
    const og = await request.get("/og", { maxRedirects: 0 });
    expect(og.status()).not.toBe(301);
  });
});

test.describe("localized pages, canonical metadata and sitemap", () => {
  test.use({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { "accept-language": "en-US" } });

  test("/ar and /en render with their own lang/dir, canonical and hreflang", async ({ page }) => {
    await page.goto("/ar/guide");
    expect(await page.locator("html").getAttribute("lang")).toBe("ar");
    expect(await page.locator("html").getAttribute("dir")).toBe("rtl");
    const arOrigin = new URL(page.url()).origin;
    expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toBe(
      `${arOrigin}/ar/guide`,
    );
    for (const [hreflang, path] of [
      ["ar", "/ar/guide"],
      ["en", "/en/guide"],
      ["x-default", "/ar/guide"],
    ] as const) {
      const href = await page
        .locator(`link[rel="alternate"][hreflang="${hreflang}"]`)
        .getAttribute("href");
      expect(href, hreflang).toBe(`${arOrigin}${path}`);
    }

    await page.goto("/en/privacy");
    expect(await page.locator("html").getAttribute("lang")).toBe("en");
    expect(await page.locator("html").getAttribute("dir")).toBe("ltr");
    expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toBe(
      `${arOrigin}/en/privacy`,
    );
    const ogLocale = await page
      .locator('meta[property="og:locale"]')
      .getAttribute("content");
    expect(ogLocale).toBe("en_US");
    const ogAlternate = await page
      .locator('meta[property="og:locale:alternate"]')
      .getAttribute("content");
    expect(ogAlternate).toBe("ar_EG");
    expect(await page.locator('meta[property="og:url"]').getAttribute("content")).toBe(
      `${arOrigin}/en/privacy`,
    );
  });

  test("auth pages are noindex", async ({ page }) => {
    for (const path of ["/ar/login", "/en/signup"]) {
      await page.goto(path);
      const robots = await page.locator('meta[name="robots"]').getAttribute("content");
      expect(robots, path).toContain("noindex");
    }
  });

  test("sitemap.xml is localized, clean, and all URLs are indexable", async ({ request }) => {
    const response = await request.get("/sitemap.xml");
    expect(response.status()).toBe(200);
    const xml = await response.text();
    expect(xml.trimStart().startsWith("<?xml")).toBe(true);
    expect(xml).toContain("<urlset");
    expect(xml).toContain("</urlset>");
    expect(xml).toContain('hreflang="ar"');
    expect(xml).toContain('hreflang="en"');
    expect(xml).toContain('hreflang="x-default"');
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]!);
    expect(urls.length).toBeGreaterThanOrEqual(12);
    expect(new Set(urls).size).toBe(urls.length);
    for (const url of urls) {
      expect(url).not.toContain("?");
      expect(url).toMatch(/\/(ar|en)(\/|$)/);
      expect(url).not.toContain("/profile");
      expect(url).not.toContain("/login");
      expect(url).not.toContain("/signup");
      expect(url).not.toContain("/dashboard");
      const pageResponse = await request.get(url, { headers: { "user-agent": MOBILE_UA } });
      expect(pageResponse.status(), url).toBe(200);
      const html = await pageResponse.text();
      expect(html, url).not.toMatch(/name="robots"[^>]*content="[^"]*noindex/);
      const header = pageResponse.headers()["x-robots-tag"] ?? "";
      expect(header, url).not.toContain("noindex");
    }
  });

  test("robots.txt points to the sitemap and blocks private areas", async ({ request }) => {
    const response = await request.get("/robots.txt");
    const body = await response.text();
    expect(body).toContain("Sitemap: http://127.0.0.1:3225/sitemap.xml");
    expect(body).toContain("Disallow: /api/");
    expect(body).toContain("Disallow: /*/dashboard");
    expect(body).toContain("Disallow: /*/profile/");
  });
});
