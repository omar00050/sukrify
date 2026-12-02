"use client";

import { useTranslations } from "next-intl";
import { Activity, Plus, Syringe } from "lucide-react";
import type { ReadingDTO } from "@/types/domain";
import { getReadingStatus, toDisplayGlucose } from "@/lib/glucose";
import {
  formatDateTime,
  formatNumber,
  formatRelativeTime,
  intlLocale,
  type AppLocale,
} from "@/lib/dates";
import { STATUS_UI, StatusBadge } from "@/components/glucose/status-ui";
import { AnimatedNumber } from "@/components/glucose/animated-number";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function LatestReadingCard({
  reading,
  unit,
  locale,
  timeZone,
  canManage,
  onAdd,
  role,
  currentUserId,
}: {
  reading: ReadingDTO | null;
  unit: "mg/dL" | "mmol/L";
  locale: AppLocale;
  timeZone: string;
  canManage: boolean;
  onAdd: () => void;
  role?: "owner" | "contributor" | "viewer";
  currentUserId?: string | null;
}) {
  const t = useTranslations("Profile");
  const tContext = useTranslations("Context");
  const tCharts = useTranslations("Charts");
  const tExternal = useTranslations("External");

  if (!reading) {
    return (
      <div className="surface flex flex-col items-center px-5 py-10 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
          <Activity className="h-5 w-5" />
        </span>
        <h2 className="mt-4 text-base font-semibold">{t("addFirstTitle")}</h2>
        <p className="mt-1 max-w-sm text-[13px] leading-6 text-muted-foreground">
          {t("addFirstDesc")}
        </p>
        {canManage ? (
          <Button className="mt-5" onClick={onAdd}>
            <Plus />
            {t("addReading")}
          </Button>
        ) : null}
      </div>
    );
  }

  const status = getReadingStatus(reading);
  const ui = STATUS_UI[status];
  const displayValue = toDisplayGlucose(reading.value, unit);
  const decimals = unit === "mmol/L" ? 1 : 0;

  return (
    <section
      className={cn(
        "relative overflow-hidden rounded-2xl border border-border/70 bg-card p-5 shadow-soft sm:p-6",
      )}
    >
      <div className={cn("pointer-events-none absolute -end-10 -top-14 h-44 w-44 rounded-full opacity-55 blur-2xl", ui.soft)} />
      <svg
        aria-hidden="true"
        className={cn("pointer-events-none absolute inset-x-0 top-1/2 hidden h-24 w-full -translate-y-1/2 opacity-[0.07] sm:block", ui.text)}
        viewBox="0 0 900 100"
        preserveAspectRatio="none"
      >
        <path
          d="M0 54h170l20-25 24 50 22-32 26 16h115l24-22 20 42 22-27 20 8h170l18-15 21 30 20-22 24 12h148"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div className="relative flex items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            {t("latest")}
          </p>
          <div className="mt-2 flex items-baseline gap-2">
            {reading.special ? (
              <span className={cn("numeric text-[3.8rem] font-semibold leading-none tracking-[-0.06em]", ui.text)}>
                {reading.special}
              </span>
            ) : (
              <AnimatedNumber
                value={displayValue}
                format={(value) =>
                  new Intl.NumberFormat(intlLocale(locale), {
                    minimumFractionDigits: decimals,
                    maximumFractionDigits: decimals,
                  }).format(value)
                }
                className={cn("text-[3.8rem] font-semibold leading-none tracking-[-0.06em]", ui.text)}
              />
            )}
            <span className="text-sm font-medium text-muted-foreground">
              {unit === "mg/dL" ? "mg/dL" : "mmol/L"}
            </span>
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <StatusBadge status={status} />
          <span className="hidden text-[9px] text-muted-foreground sm:block">
            {tCharts("targetBand")}
          </span>
        </div>
      </div>

      <div className="relative mt-4 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
        <span>{formatDateTime(reading.measuredAt, locale, timeZone)}</span>
        <span className="text-border">·</span>
        <span>{formatRelativeTime(reading.measuredAt, locale)}</span>
        {reading.context ? (
          <>
            <span className="text-border">·</span>
            <Badge variant="secondary" className="px-2 py-1">
              {tContext(reading.context)}
            </Badge>
          </>
        ) : null}
        {reading.special ? (
          <span className={cn("font-medium", ui.text)}>
            {reading.special === "HI" ? t("specialHi") : t("specialLo")}
          </span>
        ) : null}
      </div>

      {reading.externalStatus === "pending" ? (
        <p className="relative mt-3 inline-flex flex-wrap items-center gap-x-1.5 rounded-md border border-status-high/20 bg-status-highSoft/60 px-2.5 py-1.5 text-[10px] font-medium text-status-high">
          <span>{tExternal("pendingLabel")}</span>
          {reading.addedByName ? (
            <span className="font-normal">· {tExternal("byName", { name: reading.addedByName })}</span>
          ) : null}
        </p>
      ) : reading.externalStatus === "approved" && role === "owner" ? (
        <p className="relative mt-3 inline-flex flex-wrap items-center gap-x-1.5 rounded-md border border-border/60 bg-muted/40 px-2.5 py-1.5 text-[10px] text-muted-foreground">
          <span>{tExternal("approvedBadge")}</span>
          {reading.addedByName ? (
            <span>· {tExternal("byName", { name: reading.addedByName })}</span>
          ) : null}
        </p>
      ) : reading.externalStatus === "rejected" && role !== "viewer" ? (
        <p className="relative mt-3 inline-flex items-center rounded-md border border-destructive/20 bg-destructive/[0.06] px-2.5 py-1.5 text-[10px] font-medium text-destructive">
          {tExternal("rejectedBadge")}
        </p>
      ) : null}

      {reading.insulinDoses.length > 0 || reading.note ? (
        <div className="relative mt-5 space-y-3 border-t border-border/60 pt-4">
          {reading.insulinDoses.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground">
                <Syringe className="h-3 w-3" />
                {t("insulin")}
              </span>
              {reading.insulinDoses.map((dose) => (
                <span
                  key={dose.id}
                  className="rounded-md border border-border/65 bg-background/70 px-2 py-1 text-[10px] text-foreground"
                >
                  {dose.insulinType.name}{" "}
                  <span className="numeric text-muted-foreground">
                    {formatNumber(dose.units, locale, { maximumFractionDigits: 1 })} U
                  </span>
                </span>
              ))}
            </div>
          ) : null}
          {reading.note ? (
            <p className="text-[12px] leading-6 text-muted-foreground">{reading.note}</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
