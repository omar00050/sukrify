"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Languages } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AppLocale } from "@/lib/dates";

export function LanguageSwitcher() {
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const t = useTranslations("Common");
  const tErrors = useTranslations("Errors");
  const [pending, setPending] = useState(false);
  const target: AppLocale = locale === "ar" ? "en" : "ar";

  async function switchLocale() {
    if (pending) return;
    setPending(true);
    try {
      const response = await fetch("/api/locale", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ locale: target }),
      });
      if (!response.ok) throw new Error("locale failed");
      document.documentElement.lang = target;
      document.documentElement.dir = target === "ar" ? "rtl" : "ltr";
      router.refresh();
    } catch {
      toast.error(tErrors("network"));
    } finally {
      setPending(false);
    }
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={switchLocale}
          disabled={pending}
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
