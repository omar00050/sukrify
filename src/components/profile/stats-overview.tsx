"use client";

import { useTranslations } from "next-intl";
import { Info, TrendingUp } from "lucide-react";
import type { ReadingDTO } from "@/types/domain";
import { calculateStats, toDisplayGlucose } from "@/lib/glucose";
import { formatNumber, intlLocale, type AppLocale } from "@/lib/dates";
import { AnimatedNumber } from "@/components/glucose/animated-number";
import { RangeInfo } from "@/components/glucose/range-info";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function StatsOverview({
  readings,
  unit,
  locale,
}: {
  readings: ReadingDTO[];
  unit: "mg/dL" | "mmol/L";
  locale: AppLocale;
}) {
  const t = useTranslations("Stats");
  const stats = calculateStats(readings);
  const decimals = unit === "mmol/L" ? 1 : 0;
  const displayCount = readings.filter((reading) => reading.special).length;

  function formatGlucoseValue(value: number) {
    return new Intl.NumberFormat(intlLocale(locale), {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(toDisplayGlucose(value, unit));
  }

  if (stats.count === 0) {
    return (
      <section className="surface px-5 py-7">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">{t("title")}</h2>
          <RangeInfo />
        </div>
        <p className="mt-3 text-[12px] text-muted-foreground">{t("noData")}</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="stats-title">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <h2 id="stats-title" className="text-sm font-semibold">
            {t("title")}
          </h2>
          <RangeInfo />
        </div>
        <span className="numeric text-[10px] text-muted-foreground">
          {t("referenceTargets")}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border/75 bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-muted-foreground">{t("average")}</span>
            <TrendingUp className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <AnimatedNumber
              value={toDisplayGlucose(stats.average, unit)}
              format={formatGlucoseValue}
              className="text-[1.9rem] font-semibold tracking-[-0.04em]"
            />
            <span className="text-[11px] text-muted-foreground">{unit}</span>
          </div>
          <p dir="ltr" className="mt-1 text-end text-[10px] text-muted-foreground">
            {formatGlucoseValue(stats.min)} – {formatGlucoseValue(stats.max)} {unit}
          </p>
        </div>

        <div className="rounded-2xl border border-border/75 bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-muted-foreground">{t("tir")}</span>
            <span className="h-2 w-2 rounded-full bg-status-inRange" />
          </div>
          <div className="mt-2 flex items-baseline gap-1" dir="ltr">
            <AnimatedNumber
              value={stats.inRangePercent}
              format={(value) =>
                formatNumber(value, locale, { maximumFractionDigits: 0 })
              }
              className="text-[1.9rem] font-semibold tracking-[-0.04em] text-status-inRange"
            />
            <span className="text-sm font-medium text-muted-foreground">%</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-status-inRange transition-[width] duration-700"
              style={{ width: `${Math.min(100, stats.inRangePercent)}%` }}
            />
          </div>
          <p className="mt-1.5 text-[10px] text-muted-foreground">
            {t("ofReadings")} · {formatNumber(stats.count, locale)}
          </p>
        </div>

        <div className="rounded-2xl border border-border/75 bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-muted-foreground">{t("gmi")}</span>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="rounded-full p-1 text-muted-foreground hover:text-foreground"
                  aria-label={t("gmiNote")}
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent>{t("gmiNote")}</TooltipContent>
            </Tooltip>
          </div>
          {stats.gmiAvailable ? (
            <div className="mt-2 flex items-baseline gap-1" dir="ltr">
              <AnimatedNumber
                value={stats.gmi}
                format={(value) =>
                  formatNumber(value, locale, {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  })
                }
                className="text-[1.9rem] font-semibold tracking-[-0.04em]"
              />
              <span className="text-sm font-medium text-muted-foreground">%</span>
            </div>
          ) : (
            <p className="mt-2 text-[12px] font-medium leading-5 text-muted-foreground">
              {t("gmiNotEnough")}
            </p>
          )}
          <p className="mt-1 text-[10px] text-muted-foreground">
            {stats.gmiAvailable ? t("gmiSource") : t("gmiMinimumHint")}
          </p>
          {stats.gmiExcludedHigh > 0 ? (
            <p className="mt-1 text-[10px] text-muted-foreground">
              {t("gmiExcludedHigh", { count: stats.gmiExcludedHigh })}
            </p>
          ) : null}
          {stats.gmiExcludedLow > 0 ? (
            <p className="mt-1 text-[10px] text-muted-foreground">
              {t("gmiExcludedLow", { count: stats.gmiExcludedLow })}
            </p>
          ) : null}
          <p className="mt-2 rounded-lg border border-border/60 bg-muted/30 px-2.5 py-2 text-[9.5px] leading-4 text-muted-foreground">
            {t("gmiNote")}
          </p>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: t("min"), value: formatGlucoseValue(stats.min), unit },
          { label: t("max"), value: formatGlucoseValue(stats.max), unit },
          {
            label: t("stdDev"),
            value: new Intl.NumberFormat(intlLocale(locale), {
              minimumFractionDigits: decimals,
              maximumFractionDigits: decimals,
            }).format(toDisplayGlucose(stats.stdDev, unit)),
            unit,
          },
          {
            label: t("count"),
            value: formatNumber(stats.count, locale),
            unit: "",
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-border/65 bg-card/65 px-3.5 py-3"
          >
            <p className="text-[10px] text-muted-foreground">{item.label}</p>
            <p className="numeric mt-1 text-sm font-semibold">
              {item.value}
              {item.unit ? (
                <span className="ms-1 text-[10px] font-normal text-muted-foreground">
                  {item.unit}
                </span>
              ) : null}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-3 space-y-1">
        <p className="text-[10px] leading-4 text-muted-foreground/70">{t("rangeSources")}</p>
        {displayCount > 0 ? (
          <p className="text-[10px] leading-4 text-muted-foreground/70">{t("specialStatNote")}</p>
        ) : null}
      </div>
    </section>
  );
}
