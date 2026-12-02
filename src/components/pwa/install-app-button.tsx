"use client";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useInstall } from "@/components/pwa/install-provider";

export function InstallAppButton() {
  const t = useTranslations("Pwa");
  const { available, install } = useInstall();
  if (!available) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("install")}
          onClick={() => void install()}
          className="h-11 w-11 text-muted-foreground hover:text-foreground"
        >
          <Download className="h-[18px] w-[18px]" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{t("install")}</TooltipContent>
    </Tooltip>
  );
}
