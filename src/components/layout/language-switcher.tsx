"use client";

import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AppLocale } from "@/lib/dates";
import { LOCALE_COOKIE } from "@/i18n/routing";

export function LanguageSwitcher() {
  const locale = useLocale() as AppLocale;
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations("Common");
  const target: AppLocale = locale === "ar" ? "en" : "ar";

  function switchLocale() {
    const secure = window.location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${LOCALE_COOKIE}=${target}; path=/; max-age=31536000; samesite=lax${secure}`;
    // Keep the server-side user language in sync for push notifications.
    void fetch("/api/locale", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ locale: target }),
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => undefined);
    router.replace(`${pathname}${window.location.search}`, { locale: target });
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={switchLocale}
          aria-label={`${t("language")}: ${target === "ar" ? t("arabic") : t("english")} (${target === "ar" ? "ع" : "EN"})`}
          className="h-11 gap-1.5 px-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
        >
          <Languages className="h-4 w-4" />
          <span>{target === "ar" ? "ع" : "EN"}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>{target === "ar" ? t("arabic") : t("english")}</TooltipContent>
    </Tooltip>
  );
}
