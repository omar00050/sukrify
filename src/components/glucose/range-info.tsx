"use client";

import { useTranslations } from "next-intl";
import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";

const ranges = [
  { key: "rangeVeryLow", color: "var(--status-very-low)" },
  { key: "rangeLow", color: "var(--status-low)" },
  { key: "rangeTarget", color: "var(--status-in-range)" },
  { key: "rangeHigh", color: "var(--status-high)" },
  { key: "rangeVeryHigh", color: "var(--status-very-high)" },
] as const;

export function RangeInfo({ className }: { className?: string }) {
  const t = useTranslations("Charts");
  const tStats = useTranslations("Stats");
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t("rangeInfo")}
          className={className}
        >
          <Info className="h-4 w-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" align="end" className="max-w-[300px]">
        <p className="font-medium text-foreground">{t("rangeInfoTitle")}</p>
        <ul className="mt-2 space-y-1.5">
          {ranges.map((range) => (
            <li key={range.key} className="flex items-start gap-2">
              <span
                className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: range.color }}
              />
              <span>{t(range.key)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-2.5 space-y-1 border-t border-border/60 pt-2 text-[10px] leading-4 text-muted-foreground">
          <p className="font-medium text-foreground">{tStats("referenceTargets")}</p>
          <p>{tStats("fastingTarget")}</p>
          <p>{tStats("afterMealTarget")}</p>
          <p className="pt-1">
            <span className="font-medium">{t("sourceLabel")}: </span>
            {t("sources")}
          </p>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
