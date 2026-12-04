"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarDays } from "lucide-react";
import type { DateRange } from "@/types/domain";
import { formatDate, toDateInputValue, type AppLocale } from "@/lib/dates";
import {
  endOfZonedDayKey,
  getZonedPresetRange,
  isValidDateKey,
  startOfZonedDayKey,
} from "@/lib/timezone";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const PRESETS = [7, 14, 30, 90] as const;

export function DateRangeControl({
  value,
  preset,
  onChange,
  locale,
  timeZone,
  compact = false,
}: {
  value: DateRange;
  preset: number | "custom";
  onChange: (range: DateRange, preset: number | "custom") => void;
  locale: AppLocale;
  timeZone: string;
  compact?: boolean;
}) {
  const t = useTranslations("Profile");
  const common = useTranslations("Common");
  const [customOpen, setCustomOpen] = useState(false);
  const [from, setFrom] = useState(toDateInputValue(value.from, timeZone));
  const [to, setTo] = useState(toDateInputValue(value.to, timeZone));
  const [error, setError] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const initialRangeRef = useRef<{ from: string; to: string } | null>(null);

  function openCustom() {
    const nextFrom = toDateInputValue(value.from, timeZone);
    const nextTo = toDateInputValue(value.to, timeZone);
    setFrom(nextFrom);
    setTo(nextTo);
    setError(false);
    setDiscardOpen(false);
    initialRangeRef.current = { from: nextFrom, to: nextTo };
    setCustomOpen(true);
  }

  const dirty =
    initialRangeRef.current !== null &&
    (from !== initialRangeRef.current.from || to !== initialRangeRef.current.to);

  function handleOpenChange(next: boolean) {
    if (!next && dirty) {
      setDiscardOpen(true);
      return;
    }
    setCustomOpen(next);
  }

  function applyCustom() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      setError(true);
      return;
    }
    const fromDate = startOfZonedDayKey(from, timeZone);
    const toDate = endOfZonedDayKey(to, timeZone);
    if (fromDate.getTime() > toDate.getTime()) {
      setError(true);
      return;
    }
    onChange({ from: fromDate, to: toDate }, "custom");
    setCustomOpen(false);
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <span className="hidden shrink-0 items-center gap-1.5 text-[11px] font-medium text-muted-foreground sm:inline-flex">
            <CalendarDays className="h-3.5 w-3.5" />
            {t("dateRange")}
          </span>
          <div className="no-scrollbar flex w-full gap-1.5 overflow-x-auto sm:w-auto">
            {PRESETS.map((days) => {
              const active = preset === days;
              return (
                <button
                  key={days}
                  type="button"
                  onClick={() => onChange(getZonedPresetRange(days, timeZone), days)}
                  aria-pressed={active}
                  className={cn(
                    "h-11 shrink-0 rounded-lg border px-3 text-[12px] font-medium transition-colors sm:h-9",
                    active
                      ? "border-primary/20 bg-primary-soft text-primary"
                      : "border-border/75 bg-card text-muted-foreground hover:border-primary/25 hover:text-foreground",
                  )}
                >
                  {days === 7
                    ? t("preset7")
                    : days === 14
                      ? t("preset14")
                      : days === 30
                        ? t("preset30")
                        : t("preset90")}
                </button>
              );
            })}
            <button
              type="button"
              onClick={openCustom}
              aria-pressed={preset === "custom"}
              className={cn(
                "flex h-11 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[12px] font-medium transition-colors sm:h-9",
                preset === "custom"
                  ? "border-primary/20 bg-primary-soft text-primary"
                  : "border-border/75 bg-card text-muted-foreground hover:border-primary/25 hover:text-foreground",
              )}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              {t("custom")}
            </button>
          </div>
        </div>
        {!compact ? (
          <p className="text-[10px] text-muted-foreground sm:text-end">
            {formatDate(value.from, locale, timeZone, { day: "numeric", month: "short", year: "numeric" })}
            {" — "}
            {formatDate(value.to, locale, timeZone, { day: "numeric", month: "short", year: "numeric" })}
          </p>
        ) : null}
      </div>

      <Dialog open={customOpen} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-sm" guarded={dirty}>
          <DialogHeader>
            <DialogTitle>{t("custom")}</DialogTitle>
            <DialogDescription>{t("dateRange")}</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="range-from">{t("from")}</Label>
              <Input
                id="range-from"
                type="date"
                value={from}
                max={to}
                onChange={(event) => setFrom(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="range-to">{t("to")}</Label>
              <Input
                id="range-to"
                type="date"
                value={to}
                min={from}
                onChange={(event) => setTo(event.target.value)}
              />
            </div>
          </div>
          {error ? <p className="text-[11px] text-destructive">{t("invalidRange")}</p> : null}
          <DialogFooter>
            <Button variant="ghost" onClick={() => handleOpenChange(false)}>
              {common("cancel")}
            </Button>
            <Button onClick={applyCustom}>{t("applyRange")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title={common("discardChangesTitle")}
        description={common("discardChangesDesc")}
        confirmLabel={common("discardChangesConfirm")}
        cancelLabel={common("keepEditing")}
        onConfirm={() => {
          setDiscardOpen(false);
          setCustomOpen(false);
        }}
      />
    </div>
  );
}
