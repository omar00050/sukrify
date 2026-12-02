"use client";

import { Download, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useInstall } from "@/components/pwa/install-provider";

export function InstallBanner() {
  const t = useTranslations("Pwa");
  const { available, install, dismissBanner } = useInstall();
  if (!available) return null;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-primary/20 bg-primary-soft/40 p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Download className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{t("bannerTitle")}</h2>
          <p className="mt-0.5 max-w-xl text-[11px] leading-5 text-muted-foreground">
            {t("bannerDesc")}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-auto">
        <Button size="sm" onClick={() => void install()}>
          {t("installAction")}
        </Button>
        <Button size="sm" variant="ghost" onClick={dismissBanner}>
          {t("notNow")}
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          onClick={dismissBanner}
          aria-label={t("notNow")}
          className="text-muted-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
    </section>
  );
}
