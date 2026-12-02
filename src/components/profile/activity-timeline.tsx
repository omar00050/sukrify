"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Activity, History } from "lucide-react";
import type {
  ActivityActor,
  ActivityLogDTO,
  ActivityType,
  GlucoseUnit,
} from "@/types/domain";
import { ACTIVITY_TYPES } from "@/types/domain";
import { formatGlucose } from "@/lib/glucose";
import { formatDateTime, type AppLocale } from "@/lib/dates";
import { fetchActivity } from "@/lib/data/external";
import { useErrorMessage } from "@/hooks/use-error-message";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface ActivityTimelineProps {
  patientId: string;
  unit: GlucoseUnit;
  locale: AppLocale;
  timeZone: string;
}

function valueLabel(
  value: number | undefined,
  special: "HI" | "LO" | null | undefined,
  unit: GlucoseUnit,
  locale: AppLocale,
): string {
  if (value == null) return "—";
  if (special) return special;
  return `${formatGlucose(value, unit, locale, special)} ${unit}`;
}

export function ActivityTimeline({ patientId, unit, locale, timeZone }: ActivityTimelineProps) {
  const t = useTranslations("Activity");
  const getErrorMessage = useErrorMessage();
  const [logs, setLogs] = useState<ActivityLogDTO[] | null>(null);
  const [actors, setActors] = useState<ActivityActor[]>([]);
  const [error, setError] = useState(false);
  const [actorFilter, setActorFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");

  useEffect(() => {
    let cancelled = false;
    setLogs(null);
    setError(false);
    fetchActivity(patientId)
      .then((data) => {
        if (cancelled) return;
        setLogs(data.logs);
        setActors(data.actors);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [patientId]);

  const ownerId = actors.find((actor) => actor.isOwner)?.id ?? null;

  function actorName(log: ActivityLogDTO): string {
    if (log.actorId && log.actorId === ownerId) return t("you");
    return log.actorName?.trim() || t("someone");
  }

  function sentence(log: ActivityLogDTO): string {
    const data = log.data;
    const actor = actorName(log);
    switch (log.type) {
      case "reading_added":
        return t("added", {
          actor,
          value: valueLabel(data?.value, data?.special, unit, locale),
          time: data?.measuredAt
            ? formatDateTime(data.measuredAt, locale, timeZone)
            : formatDateTime(log.createdAt, locale, timeZone),
        });
      case "reading_edited": {
        if (
          data?.before &&
          data?.after &&
          (data.before.value !== data.after.value || data.before.special !== data.after.special)
        ) {
          return t("editedValue", {
            actor,
            from: valueLabel(data.before.value, data.before.special, unit, locale),
            to: valueLabel(data.after.value, data.after.special, unit, locale),
          });
        }
        return t("edited", { actor });
      }
      case "reading_deleted":
        return t("deleted", {
          actor,
          value: valueLabel(data?.value, data?.special, unit, locale),
        });
      case "reading_approved":
        return (data?.count ?? 1) > 1
          ? t("approvedMany", { actor, count: data?.count ?? 1 })
          : t("approvedOne", { actor });
      case "reading_rejected":
        return data?.deleted
          ? (data?.count ?? 1) > 1
            ? t("rejectedDeletedMany", { actor, count: data?.count ?? 1 })
            : t("rejectedDeletedOne", { actor })
          : (data?.count ?? 1) > 1
            ? t("rejectedMany", { actor, count: data?.count ?? 1 })
            : t("rejectedOne", { actor });
      case "contributor_joined":
        return t("joined", { name: data?.contributorName?.trim() || actor });
      case "contributor_removed":
        return t("removed", {
          actor,
          name: data?.contributorName?.trim() || t("someone"),
        });
      case "code_regenerated":
        return t("codeRegenerated", { actor });
      case "contributions_enabled":
        return t("contributionsEnabled", { actor });
      case "contributions_disabled":
        return t("contributionsDisabled", { actor });
      default:
        return actor;
    }
  }

  const filtered = useMemo(() => {
    if (!logs) return [];
    return logs.filter((log) => {
      if (typeFilter !== "all" && log.type !== typeFilter) return false;
      if (actorFilter === "all") return true;
      if (actorFilter === "anonymous") return !log.actorId;
      return log.actorId === actorFilter;
    });
  }, [logs, typeFilter, actorFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 rounded-xl border border-border/65 bg-card/65 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
          <History className="h-3.5 w-3.5" />
          {t("filters")}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select value={actorFilter} onValueChange={setActorFilter}>
            <SelectTrigger className="h-10 w-full bg-card sm:w-48" aria-label={t("personFilter")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("allPeople")}</SelectItem>
              {actors.map((actor) => (
                <SelectItem key={actor.id ?? "anonymous"} value={actor.id ?? "anonymous"}>
                  {actor.isOwner ? t("you") : actor.name || t("someone")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="h-10 w-full bg-card sm:w-48" aria-label={t("actionFilter")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("allActions")}</SelectItem>
              {ACTIVITY_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {t(`type.${type}` as `type.${ActivityType}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {error ? (
        <div className="surface px-5 py-10 text-center text-sm text-muted-foreground">
          {getErrorMessage(new Error("activity"))}
        </div>
      ) : logs === null ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((index) => (
            <Skeleton key={index} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="surface flex flex-col items-center px-5 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <Activity className="h-5 w-5" />
          </span>
          <p className="mt-4 text-sm font-medium">{t("emptyTitle")}</p>
          <p className="mt-1 max-w-sm text-[11px] leading-5 text-muted-foreground">
            {t("emptyDesc")}
          </p>
        </div>
      ) : (
        <ol className="relative space-y-1 border-s border-border/70 ps-4">
          {filtered.map((log) => (
            <li key={log.id} className="relative py-2">
              <span className="absolute -start-[21px] top-4 h-2 w-2 rounded-full bg-primary/70" />
              <p className="text-[12px] leading-6">{sentence(log)}</p>
              <p className="text-[10px] text-muted-foreground">
                {formatDateTime(log.createdAt, locale, timeZone)}
              </p>
            </li>
          ))}
        </ol>
      )}
      {logs !== null && filtered.length > 0 ? (
        <p className="text-[10px] text-muted-foreground">
          {t("countNote", { count: filtered.length })}
        </p>
      ) : null}
    </div>
  );
}
