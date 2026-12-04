export const CACHEABLE_NAVIGATIONS = [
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
];

const CACHEABLE_PATHS = new Set(CACHEABLE_NAVIGATIONS);

export function isCacheableNavigation(url) {
  if (!CACHEABLE_PATHS.has(url.pathname)) return false;
  // Only clean, locale-prefixed URLs without query strings are cached.
  return [...url.searchParams.keys()].length === 0;
}
