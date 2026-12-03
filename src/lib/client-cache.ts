const CLEAR_AFTER_NAVIGATION_KEY = "sukrify.clear-page-caches-after-logout";

export function schedulePageCacheClearAfterNavigation(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(CLEAR_AFTER_NAVIGATION_KEY, "1");
  } catch {
    // Storage can be unavailable in private modes; logout still clears now.
  }
}

export async function consumeScheduledPageCacheClear(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    if (window.sessionStorage.getItem(CLEAR_AFTER_NAVIGATION_KEY) !== "1") return;
    window.sessionStorage.removeItem(CLEAR_AFTER_NAVIGATION_KEY);
  } catch {
    return;
  }
  await clearUserPageCaches();
}

export async function clearUserPageCaches(): Promise<void> {
  if (typeof window === "undefined") return;

  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      registration?.active?.postMessage({ type: "CLEAR_PAGE_CACHES" });
    }
  } catch {
    // Direct cache deletion below is the fallback.
  }

  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("sukrify-pages-"))
          .map((key) => caches.delete(key)),
      );
    }
  } catch {
    // Cache cleanup is best-effort on browsers without the Cache API.
  }
}
