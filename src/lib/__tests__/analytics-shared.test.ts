import { describe, expect, it } from "vitest";
import {
  extractUtm,
  isBotUserAgent,
  isPrefetchRequest,
  isTrackablePath,
  normalizeReferrer,
  normalizeTrackedPath,
  parseUserAgent,
  parseUtmCookie,
  serializeUtm,
} from "@/lib/analytics-shared";

describe("analytics privacy helpers", () => {
  it("records profile routes only as /profile", () => {
    expect(normalizeTrackedPath("/profile/83488bc3-fe2e-4e65-9ddf-551b086c6404")).toBe(
      "/profile",
    );
    expect(normalizeTrackedPath("/profile/abc/batch?view=shared")).toBe("/profile");
    expect(normalizeTrackedPath("/about?lang=en")).toBe("/about");
    expect(normalizeTrackedPath("https://sukrify.app/privacy?utm_source=x")).toBe("/privacy");
  });

  it("skips APIs, admin, assets, and prefetches", () => {
    expect(isTrackablePath("/api/patients")).toBe(false);
    expect(isTrackablePath("/admin/analytics")).toBe(false);
    expect(isTrackablePath("/_next/static/chunk.js")).toBe(false);
    expect(isTrackablePath("/about")).toBe(true);
    expect(isTrackablePath("/profile")).toBe(true);
    expect(isPrefetchRequest(new Headers({ "sec-purpose": "prefetch;prerender" }))).toBe(true);
    expect(isPrefetchRequest(new Headers({ "next-router-prefetch": "1" }))).toBe(true);
    expect(isPrefetchRequest(new Headers())).toBe(false);
  });

  it("keeps only whitelisted UTM parameters in a first-party cookie", () => {
    const utm = extractUtm("?utm_source=newsletter&utm_campaign=ramadan&utm_term=a&other=x");
    expect(utm).toEqual({ utm_source: "newsletter", utm_campaign: "ramadan", utm_term: "a" });
    expect(parseUtmCookie(serializeUtm(utm))).toEqual(utm);
    expect(parseUtmCookie("not-json")).toEqual({});
  });

  it("stores external referrer domain and path but not internal navigation", () => {
    expect(
      normalizeReferrer("https://www.google.com/search?q=sukrify", "sukrify.app"),
    ).toBe("www.google.com/search");
    expect(normalizeReferrer("https://sukrify.app/about", "sukrify.app")).toBeNull();
    expect(normalizeReferrer("not a url", "sukrify.app")).toBeNull();
  });

  it("classifies devices, browsers, and bots", () => {
    expect(
      parseUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1",
      ),
    ).toEqual({ deviceType: "mobile", browser: "Safari", os: "iOS" });
    expect(
      parseUserAgent(
        "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
      ).deviceType,
    ).toBe("tablet");
    expect(
      parseUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36 Edg/124.0",
      ),
    ).toEqual({ deviceType: "desktop", browser: "Edge", os: "Windows" });
    expect(isBotUserAgent("Mozilla/5.0 HeadlessChrome/124.0")).toBe(true);
    expect(isBotUserAgent("Googlebot/2.1")).toBe(true);
    expect(isBotUserAgent("Mozilla/5.0 Firefox/127.0")).toBe(false);
  });
});
