import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { isAppLocale, type AppLocale } from "@/lib/dates";
import { LEGACY_LOCALE_COOKIE, LOCALE_COOKIE, routing } from "@/i18n/routing";

const intlMiddleware = createMiddleware(routing);

const COOKIE_OPTIONS = {
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
};

const EXCLUDED_EXACT = new Set([
  "/og",
  "/sw.js",
  "/push-sw.js",
  "/robots.txt",
  "/sitemap.xml",
  "/manifest.webmanifest",
  "/manifest.json",
  "/favicon.ico",
  "/favicon-16.png",
  "/favicon-32.png",
  "/apple-touch-icon.png",
  "/icon.png",
  "/LICENSE.txt",
  "/offline.html",
]);

const EXCLUDED_PREFIXES = [
  "/_next/",
  "/api/",
  "/og/",
  "/__internal/",
  "/socket.io/",
  "/models/",
  "/onnx/",
  "/opencv/",
  "/ocr/",
  "/tesseract/",
  "/traineddata/",
  "/icons/",
  "/fonts/",
  "/brand/",
  "/.well-known/",
  "/offline/",
];

function isExcludedPath(pathname: string): boolean {
  if (EXCLUDED_EXACT.has(pathname)) return true;
  if (EXCLUDED_PREFIXES.some((prefix) => pathname === prefix.slice(0, -1) || pathname.startsWith(prefix))) {
    return true;
  }
  if (pathname.startsWith("/favicon") || pathname.startsWith("/apple-touch-icon")) return true;
  if (pathname.startsWith("/manifest")) return true;
  // Static assets and files served from /public.
  if (/\.[a-z0-9]{2,5}$/i.test(pathname)) return true;
  return false;
}

function localeFromAcceptLanguage(header: string | null): AppLocale {
  if (!header) return "ar";
  let en = 0;
  let ar = 0;
  for (const part of header.split(",")) {
    const [rawTag, ...params] = part.trim().split(";");
    const tag = rawTag?.trim().toLowerCase() ?? "";
    let quality = 1;
    for (const param of params) {
      const match = param.trim().match(/^q=([0-9.]+)$/);
      if (match) quality = Number(match[1]);
    }
    if (!Number.isFinite(quality)) quality = 0;
    if (tag === "en" || tag.startsWith("en-")) en = Math.max(en, quality);
    if (tag === "ar" || tag.startsWith("ar-")) ar = Math.max(ar, quality);
  }
  return en > ar ? "en" : "ar";
}

function preferredLocale(request: NextRequest, forced?: AppLocale): AppLocale {
  if (forced) return forced;
  const saved =
    request.cookies.get(LOCALE_COOKIE)?.value ?? request.cookies.get(LEGACY_LOCALE_COOKIE)?.value;
  if (isAppLocale(saved)) return saved;
  return localeFromAcceptLanguage(request.headers.get("accept-language"));
}

function rememberLocale(response: NextResponse, locale: AppLocale): NextResponse {
  response.cookies.set(LOCALE_COOKIE, locale, COOKIE_OPTIONS);
  // Retire the pre-routing cookie.
  response.cookies.set(LEGACY_LOCALE_COOKIE, "", { ...COOKIE_OPTIONS, maxAge: 0 });
  return response;
}

export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  if (isExcludedPath(pathname)) return NextResponse.next();
  if (request.method !== "GET" && request.method !== "HEAD") return NextResponse.next();

  const langParam = searchParams.get("lang");
  const forced = langParam === "ar" || langParam === "en" ? langParam : undefined;
  const localeMatch = pathname.match(/^\/(ar|en)(\/|$)/);

  if (localeMatch) {
    const locale = localeMatch[1] as AppLocale;
    if (langParam) {
      const url = request.nextUrl.clone();
      url.searchParams.delete("lang");
      return rememberLocale(NextResponse.redirect(url, 301), locale);
    }
    const response = intlMiddleware(request);
    return rememberLocale(response, locale);
  }

  if (pathname === "/") {
    const locale = preferredLocale(request, forced);
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}`;
    url.searchParams.delete("lang");
    const response = NextResponse.redirect(url, 307);
    response.headers.set("Cache-Control", "no-store, max-age=0");
    response.headers.set("Vary", "Cookie, Accept-Language");
    return rememberLocale(response, locale);
  }

  // Legacy unprefixed URLs keep working forever with a permanent redirect that
  // preserves the path and query string.
  const locale = preferredLocale(request, forced);
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname}`;
  url.searchParams.delete("lang");
  return rememberLocale(NextResponse.redirect(url, 301), locale);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|_next/webpack-hmr|api|og|__internal|socket.io|models|onnx|opencv|ocr|tesseract|traineddata|icons|fonts|brand|favicon|apple-touch-icon|manifest|robots.txt|sitemap.xml|.well-known|offline|sw.js|push-sw.js|LICENSE.txt).*)",
  ],
};
