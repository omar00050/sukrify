export const CACHEABLE_NAVIGATIONS = [
  "/",
  "/about",
  "/terms",
  "/privacy",
  "/dashboard",
  "/offline.html",
];

const CACHEABLE_PATHS = new Set(CACHEABLE_NAVIGATIONS);

export function isCacheableNavigation(url) {
  if (!CACHEABLE_PATHS.has(url.pathname)) return false;
  for (const key of url.searchParams.keys()) {
    if (key !== "lang") return false;
  }
  return url.searchParams.getAll("lang").length <= 1;
}
