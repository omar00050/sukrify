export const UTM_COOKIE = "sukrify_utm";
export const VISIT_SESSION_COOKIE = "sukrify_sid";

export const UTM_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
] as const;

export type UtmKey = (typeof UTM_KEYS)[number];
export type UtmValues = Partial<Record<UtmKey, string>>;

const MAX_UTM_LENGTH = 120;
const MAX_PATH_LENGTH = 180;
const MAX_REFERRER_LENGTH = 220;

function cleanValue(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, MAX_UTM_LENGTH);
}

export function extractUtm(search: string): UtmValues {
  const params = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  const result: UtmValues = {};
  for (const key of UTM_KEYS) {
    const value = params.get(key);
    if (!value) continue;
    const cleaned = cleanValue(value);
    if (cleaned) result[key] = cleaned;
  }
  return result;
}

export function hasUtm(values: UtmValues): boolean {
  return UTM_KEYS.some((key) => Boolean(values[key]));
}

export function serializeUtm(values: UtmValues): string {
  return encodeURIComponent(JSON.stringify(values));
}

export function parseUtmCookie(raw: string | undefined | null): UtmValues {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as Record<string, unknown>;
    const values: UtmValues = {};
    for (const key of UTM_KEYS) {
      const value = parsed[key];
      if (typeof value === "string") {
        const cleaned = cleanValue(value);
        if (cleaned) values[key] = cleaned;
      }
    }
    return values;
  } catch {
    return {};
  }
}

export function normalizeTrackedPath(raw: string): string {
  let pathname = raw.trim();
  if (!pathname) return "/";

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(pathname)) {
    try {
      pathname = new URL(pathname).pathname;
    } catch {
      return "/";
    }
  } else {
    pathname = pathname.split(/[?#]/, 1)[0] ?? "/";
  }

  if (!pathname.startsWith("/")) pathname = `/${pathname}`;
  if (/^\/profile(?:\/|$)/.test(pathname)) return "/profile";
  return pathname.slice(0, MAX_PATH_LENGTH);
}

export function isTrackablePath(pathname: string): boolean {
  if (
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/__internal") ||
    pathname === "/sw.js" ||
    pathname === "/manifest.webmanifest"
  ) {
    return false;
  }
  if (/\.(?:png|jpe?g|gif|svg|webp|ico|css|js|woff2?|ttf|map|txt|xml)$/i.test(pathname)) {
    return false;
  }
  return true;
}

export function normalizeReferrer(raw: string | undefined | null, siteHost: string): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.host.toLowerCase() === siteHost.toLowerCase()) return null;
    const path = url.pathname === "/" ? "" : url.pathname;
    return `${url.host}${path}`.slice(0, MAX_REFERRER_LENGTH);
  } catch {
    return null;
  }
}

export function parseUserAgent(userAgent: string | null | undefined): {
  deviceType: "mobile" | "tablet" | "desktop";
  browser: string;
  os: string;
} {
  const ua = userAgent ?? "";
  let deviceType: "mobile" | "tablet" | "desktop" = "desktop";
  if (/ipad|tablet|playbook|silk|android(?!.*mobile)/i.test(ua)) deviceType = "tablet";
  else if (/mobi|iphone|ipod|android.*mobile|windows phone/i.test(ua)) deviceType = "mobile";

  let browser = "Other";
  if (/edg(?:e|a|ios)?\//i.test(ua)) browser = "Edge";
  else if (/opr\/|opera mini|opera mobi/i.test(ua)) browser = "Opera";
  else if (/samsungbrowser/i.test(ua)) browser = "Samsung Internet";
  else if (/fxios\//i.test(ua)) browser = "Firefox";
  else if (/firefox\//i.test(ua)) browser = "Firefox";
  else if (/crios\//i.test(ua)) browser = "Chrome";
  else if (/chrome\//i.test(ua)) browser = "Chrome";
  else if (/safari\//i.test(ua)) browser = "Safari";

  let os = "Other";
  if (/iphone|ipad|ipod/i.test(ua)) os = "iOS";
  else if (/android/i.test(ua)) os = "Android";
  else if (/windows/i.test(ua)) os = "Windows";
  else if (/mac os x|macintosh/i.test(ua)) os = "macOS";
  else if (/linux/i.test(ua)) os = "Linux";

  return { deviceType, browser, os };
}

export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  if (!userAgent) return true;
  return /bot\b|crawler|spider|slurp|bingpreview|headlesschrome|python-requests|curl\/|wget\/|node-fetch|axios\/|monitor|uptime|pingdom|lighthouse/i.test(
    userAgent,
  );
}

export function isPrefetchRequest(headers: Headers): boolean {
  const purpose = `${headers.get("sec-purpose") ?? ""} ${headers.get("purpose") ?? ""} ${headers.get("x-purpose") ?? ""}`.toLowerCase();
  return (
    purpose.includes("prefetch") ||
    purpose.includes("prerender") ||
    headers.get("next-router-prefetch") === "1" ||
    headers.get("x-middleware-prefetch") === "1"
  );
}
