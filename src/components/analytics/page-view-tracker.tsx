"use client";

import { useEffect, useRef } from "react";
import { useLocale } from "next-intl";
import { usePathname } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { isTrackablePath } from "@/lib/analytics-shared";
import type { AppLocale } from "@/lib/dates";

export function PageViewTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const locale = useLocale() as AppLocale;
  const lastTracked = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname || pathname.startsWith("/_next")) return;
    if (/^\/profile(?:\/|$)/.test(pathname)) {
      if (!isTrackablePath("/profile")) return;
    } else if (!isTrackablePath(pathname)) {
      return;
    }

    const search = searchParams.toString();
    const key = `${locale}:${pathname}?${search}`;
    if (lastTracked.current === key) return;
    lastTracked.current = key;

    const payload = JSON.stringify({
      path: pathname.startsWith("/profile") ? "/profile" : pathname,
      search: search ? `?${search}` : "",
      referrer: document.referrer,
      locale,
    });

    void fetch("/api/track", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: payload,
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => {
      // Analytics must never interfere with the app.
    });
  }, [locale, pathname, searchParams]);

  return null;
}
