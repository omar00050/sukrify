"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { useLocale } from "next-intl";

/**
 * Keeps the account language (used for push notification wording and URLs)
 * aligned with the locale of the page the signed-in user is browsing.
 */
export function LocaleSync() {
  const locale = useLocale();
  const { status } = useSession();

  useEffect(() => {
    if (status !== "authenticated") return;
    void fetch("/api/locale", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ locale }),
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => undefined);
  }, [locale, status]);

  return null;
}
