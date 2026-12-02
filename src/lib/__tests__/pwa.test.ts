import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { notificationPreferenceKey } from "@/hooks/use-reading-notifications";
import { isIosDevice, isStandaloneMode } from "@/lib/pwa";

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

  it("never caches API/auth/socket/RSC responses", () => {
    expect(template).toContain('url.pathname === "/api"');
    expect(template).toContain('url.pathname.startsWith("/api/")');
    expect(template).toContain('url.pathname.startsWith("/socket.io")');
    expect(template).toContain('url.searchParams.has("_rsc")');
  });

  it("uses network-first navigations and caches the app shell/Tesseract assets", () => {
    expect(template).toContain("// Pages are always network-first");
    expect(template).toContain('const OFFLINE_URL = "/offline.html"');
    expect(generator).toContain('"/tesseract/worker.min.js"');
    expect(generator).toContain('"/traineddata/ssd.traineddata.gz"');
  });
});
