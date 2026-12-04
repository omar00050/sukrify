import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { notificationPreferenceKey } from "@/hooks/use-reading-notifications";
import { isIosDevice, isStandaloneMode } from "@/lib/pwa";
import { CACHEABLE_NAVIGATIONS, isCacheableNavigation } from "../../../scripts/sw-policy.mjs";
import { renderServiceWorker } from "../../../scripts/build-sw.mjs";

describe("installability helpers", () => {
  it("detects iPhone/iPad and iPad desktop mode", () => {
    expect(isIosDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)", "iPhone", 5)).toBe(true);
    expect(isIosDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X)", "MacIntel", 5)).toBe(true);
    expect(isIosDevice("Mozilla/5.0 (Linux; Android 14)", "Linux armv8l", 5)).toBe(false);
  });

  it("hides install UI in standalone mode", () => {
    expect(isStandaloneMode(true, false)).toBe(true);
    expect(isStandaloneMode(false, true)).toBe(true);
    expect(isStandaloneMode(false, false)).toBe(false);
  });

  it("scopes notification preferences by patient", () => {
    expect(notificationPreferenceKey("p1")).not.toBe(notificationPreferenceKey("p2"));
  });
});

describe("service worker cache policy", () => {
  const template = readFileSync(path.join(process.cwd(), "scripts", "sw-template.js"), "utf8");
  const generator = readFileSync(path.join(process.cwd(), "scripts", "build-sw.mjs"), "utf8");
  const nextConfig = readFileSync(path.join(process.cwd(), "next.config.ts"), "utf8");

  it("never caches API/auth/socket/RSC responses", () => {
    expect(template).toContain('url.pathname === "/api"');
    expect(template).toContain('url.pathname.startsWith("/api/")');
    expect(template).toContain('url.pathname.startsWith("/socket.io")');
    expect(template).toContain('url.searchParams.has("_rsc")');
    expect(template).toContain('request.headers.get("RSC") === "1"');
  });

  it("caches only the explicit safe navigation allowlist", () => {
    expect(CACHEABLE_NAVIGATIONS).toEqual([
      "/ar",
      "/en",
      "/ar/about",
      "/en/about",
      "/ar/terms",
      "/en/terms",
      "/ar/privacy",
      "/en/privacy",
      "/ar/dashboard",
      "/en/dashboard",
      "/ar/sitemap",
      "/en/sitemap",
      "/offline.html",
      "/offline/ar.html",
      "/offline/en.html",
    ]);
    expect(isCacheableNavigation(new URL("https://sukrify.app/ar/about"))).toBe(true);
    expect(isCacheableNavigation(new URL("https://sukrify.app/en/about"))).toBe(true);
    expect(isCacheableNavigation(new URL("https://sukrify.app/ar/dashboard"))).toBe(true);
    expect(isCacheableNavigation(new URL("https://sukrify.app/en/dashboard"))).toBe(true);
    expect(isCacheableNavigation(new URL("https://sukrify.app/about"))).toBe(false);
    expect(isCacheableNavigation(new URL("https://sukrify.app/about?lang=en"))).toBe(false);
  });

  it("never stores /profile/*, /admin/*, /login, /signup, or dashboard pages with data", () => {
    for (const pathname of [
      "/ar/profile",
      "/en/profile/patient-id",
      "/ar/profile/patient-id/batch",
      "/en/admin/analytics",
      "/ar/contribute",
      "/en/login",
      "/ar/signup",
      "/en/settings",
    ]) {
      expect(isCacheableNavigation(new URL(`https://sukrify.app${pathname}`))).toBe(false);
    }
    expect(isCacheableNavigation(new URL("https://sukrify.app/ar/dashboard?patient=abc"))).toBe(false);
    expect(isCacheableNavigation(new URL("https://sukrify.app/en/dashboard?_rsc=1"))).toBe(false);
    expect(template).toContain("mayContainUserData(url)");
    expect(template).not.toContain("await cache.put(request, response.clone());\n            }\n            return response;\n          } catch {\n            const cached = await caches.match(request, { ignoreSearch: false });");
  });

  it("fetches the install shell without credentials and clears page caches", () => {
    expect(template).toContain('credentials: "omit"');
    expect(template).toContain('event.data.type === "CLEAR_PAGE_CACHES"');
    expect(template).toContain('key.startsWith("sukrify-pages-")');
    expect(template).toContain("isCacheableNavigation(url) && !mayContainUserData(url)");
  });

  it("loads OCR assets lazily through a runtime cache, not the install precache", () => {
    expect(generator).toContain("const runtimeAssets = [");
    expect(generator).toContain('"/tesseract/worker.min.js"');
    expect(generator).toContain('"/traineddata/ssd.traineddata.gz"');
    expect(generator).toContain('"/opencv/opencv.js"');
    expect(generator).toContain('"/ocr/opencv-lcd.worker.js"');
    expect(generator).toContain('"/ocr/seven-segment.worker.js"');
    expect(template).toContain("const OCR_CACHE");
    expect(template).toContain("isRuntimeOcrAsset(url)");
    expect(template).toContain("caches.open(OCR_CACHE)");
    expect(template).toContain("const cached = await caches.match(request)");
    expect(generator).toContain("BUILD_ID");
    expect(generator).toContain("Date.now()");
  });

  it("sets no-store headers for the worker and manifest", () => {
    expect(nextConfig).toContain('source: "/sw.js"');
    expect(nextConfig).toContain('source: "/manifest.webmanifest"');
    expect(nextConfig).toContain('value: "no-cache, no-store, must-revalidate"');
  });
});

describe("generated service worker", () => {
  it("has no leftover __sukrify_ placeholders", () => {
    const template = readFileSync(path.join(process.cwd(), "scripts", "sw-template.js"), "utf8");
    const rendered = renderServiceWorker(template, {
      version: "test-build-123",
      precache: ["/icons/icon-192.png", "/offline.html"],
    });
    expect(rendered).toContain("test-build-123");
    expect(rendered).not.toContain("__sukrify_");

    const publicWorker = path.join(process.cwd(), "public", "sw.js");
    if (existsSync(publicWorker)) {
      expect(readFileSync(publicWorker, "utf8")).not.toContain("__sukrify_");
    }
  });
});
