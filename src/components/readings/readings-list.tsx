"use client";

import { useTranslations } from "next-intl";
import { motion, useReducedMotion } from "framer-motion";
import { Activity, Check, MoreVertical, Pencil, Plus, Trash2, X } from "lucide-react";
import type { ReadingDTO } from "@/types/domain";
import {
  formatGlucose,
  getReadingStatus,
} from "@/lib/glucose";
import {
  dayKey,
  formatNumber,
  formatTime,
  relativeDayLabel,
  type AppLocale,
} from "@/lib/dates";
import { STATUS_UI, StatusDot } from "@/components/glucose/status-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

interface Group {
  key: string;
  date: string;
  readings: ReadingDTO[];
}

type ViewerRole = "owner" | "contributor" | "viewer";

export function ReadingsList({
  readings,
  unit,
  locale,
  timeZone,
  role,
  currentUserId,
  canAdd,
  onEdit,
  onDelete,
  onAdd,
  onApprove,
  onReject,
  approvalPendingId,
}: {
  readings: ReadingDTO[];
  unit: "mg/dL" | "mmol/L";
  locale: AppLocale;
  timeZone: string;
  role: ViewerRole;
  currentUserId: string | null;
  canAdd: boolean;
  onEdit: (reading: ReadingDTO) => void;
  onDelete: (reading: ReadingDTO) => void;
  onAdd: () => void;
  onApprove?: (reading: ReadingDTO) => void;
  onReject?: (reading: ReadingDTO) => void;
  approvalPendingId?: string | null;
}) {
  const t = useTranslations("Profile");
  const tCommon = useTranslations("Common");
  const tContext = useTranslations("Context");
  const tExternal = useTranslations("External");
  const tOffline = useTranslations("Offline");
  const reduceMotion = useReducedMotion();

  const groups: Group[] = [];
  for (const reading of readings) {
    const key = dayKey(reading.measuredAt, timeZone);
    const existing = groups.find((group) => group.key === key);
    if (existing) existing.readings.push(reading);
    else groups.push({ key, date: reading.measuredAt, readings: [reading] });
  }

  function canEditReading(reading: ReadingDTO): boolean {
    if (role === "owner") return true;
    return (
      role === "contributor" &&
      reading.externalStatus === "pending" &&
      reading.addedById === currentUserId
    );
  }

  return (
    <section aria-labelledby="readings-title">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 id="readings-title" className="text-sm font-semibold">
            {t("readings")}
          </h2>
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            {t("readingsCount", { count: readings.length })}
          </p>
        </div>
        {canAdd ? (
          <Button size="sm" variant="outline" onClick={onAdd}>
            <Plus />
            {t("addReading")}
          </Button>
        ) : null}
      </div>

      {readings.length === 0 ? (
        <div className="surface flex flex-col items-center px-5 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <Activity className="h-5 w-5" />
          </span>
          <p className="mt-4 text-sm font-medium">{t("noReadings")}</p>
          {canAdd ? (
            <Button size="sm" className="mt-4" onClick={onAdd}>
              <Plus />
              {t("addReading")}
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((group, groupIndex) => (
            <motion.div
              key={group.key}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: reduceMotion ? 0 : 0.35,
                delay: reduceMotion ? 0 : Math.min(groupIndex * 0.04, 0.2),
              }}
              className="overflow-hidden rounded-2xl border border-border/75 bg-card shadow-sm"
            >
              <div className="flex items-center justify-between gap-3 border-b border-border/60 bg-muted/25 px-4 py-2.5">
                <p className="text-[11px] font-medium text-foreground">
                  {relativeDayLabel(
                    group.date,
                    locale,
                    {
                      today: tCommon("today"),
                      yesterday: tCommon("yesterday"),
                    },
                    timeZone,
                  )}
                </p>
                <span className="numeric text-[10px] text-muted-foreground">
                  {t("readingsCount", { count: group.readings.length })}
                </span>
              </div>
              <div className="divide-y divide-border/55">
                {group.readings.map((reading, readingIndex) => {
                  const status = getReadingStatus(reading);
                  const ui = STATUS_UI[status];
                  const editable = canEditReading(reading);
                  const isPending = reading.externalStatus === "pending";
                  const isRejected = reading.externalStatus === "rejected";
                  const isApprovedExternal = reading.externalStatus === "approved";
                  const showOwnerApproved = role === "owner" && isApprovedExternal;
                  const showRejected = isRejected && role !== "viewer";
                  const approvable = role === "owner" && isPending && Boolean(onApprove);
                  const content = (
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <StatusDot status={status} className="mt-2.5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                          <span className={cn("numeric text-[1.05rem] font-semibold", ui.text)}>
                            {formatGlucose(reading.value, unit, locale, reading.special)}
                          </span>
                          <span className="text-[10px] text-muted-foreground">{unit}</span>
                          <span className="text-[10px] text-muted-foreground">
                            {formatTime(reading.measuredAt, locale, timeZone)}
                          </span>
                          {reading.context ? (
                            <Badge variant="secondary" className="px-2 py-0.5 text-[9px]">
                              {tContext(reading.context)}
                            </Badge>
                          ) : null}
                          {reading.special ? (
                            <span className={cn("text-[9px] font-medium", ui.text)}>
                              {reading.special === "HI" ? t("specialHi") : t("specialLo")}
                            </span>
                          ) : null}
                          {reading.pendingSync ? (
                            <Badge
                              variant="outline"
                              className="gap-1 border-dashed px-2 py-0.5 text-[9px] text-muted-foreground"
                            >
                              <span aria-hidden="true">⏳</span>
                              {tOffline("pendingBadge")}
                            </Badge>
                          ) : null}
                        </div>
                        {reading.duplicateWarning ? (
                          <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-1 text-[9px] font-medium text-amber-800 dark:text-amber-200">
                            {tOffline("duplicateWarning")}
                          </p>
                        ) : null}
                        {isPending ? (
                          <p className="mt-1.5 inline-flex flex-wrap items-center gap-x-1.5 rounded-md border border-status-high/20 bg-status-highSoft/60 px-2 py-1 text-[9px] font-medium text-status-high">
                            <span>{tExternal("pendingLabel")}</span>
                            {reading.addedByName ? (
                              <span className="font-normal">
                                · {tExternal("byName", { name: reading.addedByName })}
                              </span>
                            ) : null}
                          </p>
                        ) : null}
                        {showOwnerApproved ? (
                          <p className="mt-1.5 inline-flex flex-wrap items-center gap-x-1.5 rounded-md border border-border/60 bg-muted/40 px-2 py-1 text-[9px] text-muted-foreground">
                            <span>{tExternal("approvedBadge")}</span>
                            {reading.addedByName ? (
                              <span>· {tExternal("byName", { name: reading.addedByName })}</span>
                            ) : null}
                          </p>
                        ) : null}
                        {showRejected ? (
                          <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-destructive/20 bg-destructive/[0.06] px-2 py-1 text-[9px] font-medium text-destructive">
                            {tExternal("rejectedBadge")}
                            {reading.addedByName ? (
                              <span className="font-normal">
                                · {tExternal("byName", { name: reading.addedByName })}
                              </span>
                            ) : null}
                          </p>
                        ) : null}
                        {reading.insulinDoses.length > 0 ? (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {reading.insulinDoses.map((dose) => (
                              <span
                                key={dose.id}
                                className="rounded border border-border/60 bg-muted/35 px-1.5 py-0.5 text-[9px] text-muted-foreground"
                              >
                                {dose.insulinType.name}{" "}
                                <span className="numeric">
                                  {formatNumber(dose.units, locale, {
                                    maximumFractionDigits: 1,
                                  })}{" "}
                                  U
                                </span>
                              </span>
                            ))}
                          </div>
                        ) : null}
                        {reading.note ? (
                          <p className="mt-1.5 line-clamp-2 text-[11px] leading-5 text-muted-foreground">
                            {reading.note}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  );

                  return (
                    <motion.div
                      key={reading.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{
                        duration: reduceMotion ? 0 : 0.25,
                        delay: reduceMotion ? 0 : Math.min(readingIndex * 0.02, 0.15),
                      }}
                      className="flex items-start gap-1.5 px-4 py-3"
                    >
                      {editable ? (
                        <button
                          type="button"
                          onClick={() => onEdit(reading)}
                          aria-label={`${t("editReading")}: ${formatGlucose(
                            reading.value,
                            unit,
                            locale,
                            reading.special,
                          )} ${unit}`}
                          className="min-w-0 flex-1 rounded-lg text-start transition-colors hover:bg-muted/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {content}
                        </button>
                      ) : (
                        <div className="min-w-0 flex-1">{content}</div>
                      )}

                      {approvable ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-9 w-9 text-status-inRange"
                            aria-label={tExternal("approve")}
                            onClick={() => onApprove?.(reading)}
                            disabled={approvalPendingId === reading.id}
                          >
                            {approvalPendingId === reading.id ? <Spinner /> : <Check />}
                          </Button>
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-9 w-9 text-destructive"
                            aria-label={tExternal("reject")}
                            onClick={() => onReject?.(reading)}
                          >
                            <X />
                          </Button>
                        </div>
                      ) : editable ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-10 w-10 shrink-0 text-muted-foreground"
                              aria-label={tCommon("actions")}
                            >
                              <MoreVertical />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => onEdit(reading)}>
                              <Pencil />
                              {t("editReading")}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onSelect={() => onDelete(reading)}
                              className="text-destructive focus:text-destructive"
                            >
                              <Trash2 />
                              {t("deleteReading")}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </motion.div>
                  );
                })}
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </section>
  );
}
