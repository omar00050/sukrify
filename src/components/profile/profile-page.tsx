"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  Activity,
  ArrowLeft,
  ChevronLeft,
  Eye,
  ListFilter,
  LockKeyhole,
  MoreHorizontal,
  Plus,
  ScanLine,
  Settings2,
  Share2,
  ShieldAlert,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import type {
  DateRange,
  OwnerPatient,
  PatientSummary,
  PublicPatient,
  ReadingContext,
  ReadingDTO,
} from "@/types/domain";
import { READING_CONTEXTS } from "@/types/domain";
import {
  createLocalRepository,
  remoteRepository,
  type DataRepository,
} from "@/lib/data/repository";
import { fetchPublicPatient } from "@/lib/data/public";
import { DataError } from "@/lib/data/errors";
import { getClientId } from "@/lib/data/client-id";
import {
  formatGlucose,
  getReadingStatus,
  sortReadingsDescending,
} from "@/lib/glucose";
import { DEFAULT_TIMEZONE, getZonedPresetRange } from "@/lib/timezone";
import type { AppLocale } from "@/lib/dates";
import { useErrorMessage } from "@/hooks/use-error-message";
import { useProfileRealtime } from "@/hooks/use-profile-realtime";
import type { PatientRoomEvent } from "@/lib/socket-events";
import { STATUS_UI } from "@/components/glucose/status-ui";
import { cn } from "@/lib/utils";
import { LogoMark } from "@/components/brand/logo";
import { LatestReadingCard } from "@/components/profile/latest-reading-card";
import { StatsOverview } from "@/components/profile/stats-overview";
import { DateRangeControl } from "@/components/profile/date-range-control";
import {
  AveragesChart,
  GlucoseTrendChart,
  TimeInRangeChart,
} from "@/components/charts/glucose-charts";
import { ReadingsList } from "@/components/readings/readings-list";
import { ReadingFormDialog } from "@/components/readings/reading-form-dialog";
import { PatientSwitcher } from "@/components/profile/patient-switcher";
import { ShareDialog } from "@/components/profile/share-dialog";
import { PdfExportButton } from "@/components/profile/pdf-export-button";
import { useReadingNotifications } from "@/hooks/use-reading-notifications";
import { NotificationToggle } from "@/components/notifications/notification-toggle";
import { PatientSettingsDialog } from "@/components/profile/patient-settings-dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type ProfileMode = "owner" | "viewer" | "preview";
type ProfileError = "private" | "not_found" | "rate_limited" | "generic";

interface LoadedProfile {
  patient: OwnerPatient | PublicPatient;
  mode: ProfileMode;
  repository: DataRepository | null;
}

export function ProfilePage({
  patientId,
  sharedPreview,
}: {
  patientId: string;
  sharedPreview: boolean;
}) {
  const { status } = useSession();
  const router = useRouter();
  const locale = useLocale() as AppLocale;
  const t = useTranslations("Profile");
  const tCommon = useTranslations("Common");
  const tContext = useTranslations("Context");
  const tDiabetes = useTranslations("DiabetesType");
  const tPatient = useTranslations("Patient");
  const tErrors = useTranslations("Errors");
  const tStats = useTranslations("Stats");
  const tStatus = useTranslations("Status");
  const getErrorMessage = useErrorMessage();

  const [loaded, setLoaded] = useState<LoadedProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ProfileError | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [patientList, setPatientList] = useState<PatientSummary[]>([]);
  const [range, setRange] = useState<DateRange>(() =>
    getZonedPresetRange(30, DEFAULT_TIMEZONE),
  );
  const [rangePreset, setRangePreset] = useState<number | "custom">(30);
  const [contextFilter, setContextFilter] = useState<ReadingContext | "all">("all");
  const [readingDialogOpen, setReadingDialogOpen] = useState(false);
  const [editingReading, setEditingReading] = useState<ReadingDTO | undefined>();
  const [deletingReading, setDeletingReading] = useState<ReadingDTO | null>(null);
  const [deletingPending, setDeletingPending] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const rangeTimezoneRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      setLoaded(null);
      try {
        if (status === "authenticated") {
          let owner: OwnerPatient | null = null;
          try {
            owner = await remoteRepository.getPatient(patientId);
          } catch (ownerError) {
            if (
              !(ownerError instanceof DataError) ||
              !["not_found", "forbidden", "unauthorized"].includes(ownerError.code)
            ) {
              throw ownerError;
            }
          }
          if (cancelled) return;
          if (owner) {
            setLoaded({
              patient: owner,
              mode: sharedPreview ? "preview" : "owner",
              repository: remoteRepository,
            });
            const list = await remoteRepository.listPatients();
            if (!cancelled) setPatientList(list);
            return;
          }
          const viewerPatient = await fetchPublicPatient(patientId);
          if (!cancelled) {
            setLoaded({ patient: viewerPatient, mode: "viewer", repository: null });
          }
          return;
        }

        if (status === "unauthenticated") {
          const localRepository = createLocalRepository();
          try {
            const localPatient = await localRepository.getPatient(patientId);
            if (cancelled) return;
            setLoaded({ patient: localPatient, mode: "owner", repository: localRepository });
            const list = await localRepository.listPatients();
            if (!cancelled) setPatientList(list);
            return;
          } catch (localError) {
            if (!(localError instanceof DataError) || localError.code !== "not_found") {
              throw localError;
            }
          }
          const viewerPatient = await fetchPublicPatient(patientId);
          if (!cancelled) {
            setLoaded({ patient: viewerPatient, mode: "viewer", repository: null });
          }
        }
      } catch (loadError) {
        if (cancelled) return;
        if (loadError instanceof DataError) {
          if (loadError.code === "profile_private") setError("private");
          else if (loadError.code === "not_found") setError("not_found");
          else if (loadError.code === "rate_limited") setError("rate_limited");
          else setError("generic");
        } else {
          setError("generic");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    if (status !== "loading") void load();
    return () => {
      cancelled = true;
    };
  }, [patientId, status, sharedPreview, retryKey]);

  const patient = loaded?.patient ?? null;
  const mode = loaded?.mode ?? "viewer";
  const repository = loaded?.repository ?? null;
  const isOwner = mode === "owner";
  const isPreview = mode === "preview";
  const isSharedReadOnly = mode === "viewer" || mode === "preview";
  const ownerPatient = isSharedReadOnly ? null : ((patient as OwnerPatient | null) ?? null);
  const canManage = isOwner && Boolean(repository);
  const browserNotifications = useReadingNotifications({
    patientId,
    displayName: patient?.displayName ?? "",
    unit: patient?.preferredUnit ?? "mg/dL",
    locale,
    active: isSharedReadOnly,
  });
  const displayTitle = isOwner
    ? ((patient as OwnerPatient | null)?.fullName ?? patient?.displayName ?? "")
    : patient?.displayName ?? "";
  const secondaryName =
    isOwner && patient && "fullName" in patient && patient.displayName !== patient.fullName
      ? patient.displayName
      : null;

  const rangeReadings = useMemo(() => {
    if (!patient) return [];
    const from = range.from.getTime();
    const to = range.to.getTime();
    return patient.readings.filter((reading) => {
      const time = new Date(reading.measuredAt).getTime();
      return time >= from && time <= to;
    });
  }, [patient, range]);

  const filteredReadings = useMemo(
    () =>
      sortReadingsDescending(
        contextFilter === "all"
          ? rangeReadings
          : rangeReadings.filter((reading) => reading.context === contextFilter),
      ),
    [rangeReadings, contextFilter],
  );

  const latestReading = patient?.readings[0] ?? null;
  const timeZone = patient?.timezone ?? DEFAULT_TIMEZONE;

  useEffect(() => {
    if (!patient || rangeTimezoneRef.current === patient.timezone) return;
    rangeTimezoneRef.current = patient.timezone;
    const nextPreset = rangePreset === "custom" ? 30 : rangePreset;
    if (rangePreset === "custom") setRangePreset(30);
    setRange(getZonedPresetRange(nextPreset, patient.timezone));
  }, [patient, rangePreset]);

  const updateOwnerPatient = useCallback(
    (next: OwnerPatient) => {
      setLoaded((current) => {
        if (!current || current.mode === "viewer") return current;
        return { ...current, patient: next };
      });
      setPatientList((current) =>
        current.map((summary) =>
          summary.id === next.id
            ? {
                id: next.id,
                fullName: next.fullName,
                displayName: next.displayName,
                birthYear: next.birthYear,
                diabetesType: next.diabetesType,
                preferredUnit: next.preferredUnit,
                timezone: next.timezone,
                isPublic: next.isPublic,
                insulinTypes: next.insulinTypes,
                createdAt: next.createdAt,
                updatedAt: next.updatedAt,
              }
            : summary,
        ),
      );
    },
    [],
  );

  function handleReadingSaved(reading: ReadingDTO) {
    if (!ownerPatient) return;
    const readings = sortReadingsDescending([
      ...ownerPatient.readings.filter((item) => item.id !== reading.id),
      reading,
    ]);
    updateOwnerPatient({ ...ownerPatient, readings });
    setEditingReading(undefined);
  }

  async function confirmDeleteReading() {
    if (!deletingReading || !ownerPatient || !repository) return;
    setDeletingPending(true);
    try {
      await repository.deleteReading(ownerPatient.id, deletingReading.id);
      updateOwnerPatient({
        ...ownerPatient,
        readings: ownerPatient.readings.filter((item) => item.id !== deletingReading.id),
      });
      toast.success(t("readingDeleted"));
      setDeletingReading(null);
    } catch (deleteError) {
      toast.error(getErrorMessage(deleteError));
    } finally {
      setDeletingPending(false);
    }
  }

  function openAddDialog() {
    setEditingReading(undefined);
    setReadingDialogOpen(true);
  }

  function openEditDialog(reading: ReadingDTO) {
    setEditingReading(reading);
    setReadingDialogOpen(true);
  }

  function handlePatientChange(next: OwnerPatient) {
    setLoaded((current) => (current ? { ...current, patient: next } : current));
    setPatientList((current) =>
      current.map((summary) =>
        summary.id === next.id
          ? {
              ...summary,
              fullName: next.fullName,
              displayName: next.displayName,
              isPublic: next.isPublic,
              insulinTypes: next.insulinTypes,
              preferredUnit: next.preferredUnit,
              timezone: next.timezone,
            }
          : summary,
      ),
    );
  }

  useEffect(() => {
    setNewCount(0);
  }, [patientId]);

  const refreshProfile = useCallback(async () => {
    if (!loaded) return;
    try {
      if (loaded.mode === "viewer") {
        const next = await fetchPublicPatient(patientId);
        setLoaded((current) => (current ? { ...current, patient: next } : current));
      } else if (loaded.repository) {
        const next = await loaded.repository.getPatient(patientId);
        setLoaded((current) => (current ? { ...current, patient: next } : current));
      }
    } catch (refreshError) {
      if (refreshError instanceof DataError && refreshError.code === "profile_private") {
        setError("private");
        setLoaded(null);
      }
    }
  }, [loaded, patientId]);

  const realtimeEnabled = Boolean(
    loaded && !error && (loaded.mode === "viewer" || loaded.repository?.mode === "remote"),
  );

  const handleRealtimeEvent = useCallback(
    (event: PatientRoomEvent) => {
      if (event.type === "profile:privacy") {
        if (!event.isPublic && loaded?.mode === "viewer") {
          setError("private");
          setLoaded(null);
          return;
        }
        setLoaded((current) => {
          if (!current || current.mode === "viewer") return current;
          return {
            ...current,
            patient: { ...current.patient, isPublic: event.isPublic } as OwnerPatient,
          };
        });
        return;
      }

      if (event.type === "profile:deleted") {
        setLoaded(null);
        setError("not_found");
        return;
      }

      if (event.type === "profile:updated") {
        void refreshProfile();
        return;
      }

      if (event.type === "reading:deleted") {
        setLoaded((current) => {
          if (!current) return current;
          return {
            ...current,
            patient: {
              ...current.patient,
              readings: current.patient.readings.filter(
                (reading) => reading.id !== event.readingId,
              ),
            },
          };
        });
        return;
      }

      if (event.type === "reading:updated") {
        setLoaded((current) => {
          if (!current) return current;
          const exists = current.patient.readings.some(
            (reading) => reading.id === event.reading.id,
          );
          return {
            ...current,
            patient: {
              ...current.patient,
              readings: sortReadingsDescending(
                exists
                  ? current.patient.readings.map((reading) =>
                      reading.id === event.reading.id ? event.reading : reading,
                    )
                  : [event.reading, ...current.patient.readings],
              ),
            },
          };
        });
        return;
      }

      if (event.type === "reading:created") {
        if (event.originClientId && event.originClientId === getClientId()) return;
        const alreadyKnown = loaded?.patient.readings.some(
          (reading) => reading.id === event.reading.id,
        );
        setLoaded((current) => {
          if (!current) return current;
          if (current.patient.readings.some((reading) => reading.id === event.reading.id)) {
            return current;
          }
          return {
            ...current,
            patient: {
              ...current.patient,
              readings: sortReadingsDescending([event.reading, ...current.patient.readings]),
            },
          };
        });
        if (!alreadyKnown && loaded) {
          setNewCount((count) => count + 1);
          const unit = loaded.patient.preferredUnit;
          const status = getReadingStatus(event.reading);
          const value = formatGlucose(
            event.reading.value,
            unit,
            locale,
            event.reading.special,
          );
          void browserNotifications.notify(event.reading);
          toast.custom(
            (id) => (
              <div
                role="status"
                onClick={() => toast.dismiss(id)}
                className="flex w-full items-center gap-3 rounded-xl border border-border bg-popover p-3.5 text-popover-foreground shadow-lift"
              >
                <span
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                    STATUS_UI[status].soft,
                    STATUS_UI[status].text,
                  )}
                >
                  <Activity className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1 text-start">
                  <p className="text-[10px] text-muted-foreground">{t("newReadingToast")}</p>
                  <p className="mt-0.5 text-sm font-semibold">
                    <span className={cn("numeric", STATUS_UI[status].text)}>{value}</span>{" "}
                    <span className="text-[10px] font-normal text-muted-foreground">{unit}</span>
                    <span className={cn("ms-2 text-[10px] font-medium", STATUS_UI[status].text)}>
                      {tStatus(status)}
                    </span>
                  </p>
                </div>
              </div>
            ),
            { duration: 5000 },
          );
        }
      }
    },
    [loaded, refreshProfile, locale, t, tStatus, browserNotifications.notify],
  );

  const realtimeStatus = useProfileRealtime({
    patientId,
    enabled: realtimeEnabled,
    authenticated: status === "authenticated",
    onEvent: handleRealtimeEvent,
    onReconnect: () => {
      void refreshProfile();
    },
    onJoinDenied: (joinError) => {
      if (!joinError) return;
      if (loaded?.mode === "viewer") {
        setError("private");
        setLoaded(null);
      } else if (joinError !== "rate_limited") {
        toast.error(tErrors("generic"));
      }
    },
  });

  if (loading || status === "loading") {
    return <ProfileSkeleton />;
  }

  if (error || !patient) {
    return (
      <ProfileErrorState
        kind={error ?? "generic"}
        retry={() => setRetryKey((key) => key + 1)}
      />
    );
  }

  const unit = patient.preferredUnit;
  const age =
    isOwner && patient && "birthYear" in patient && patient.birthYear
      ? new Date().getFullYear() - patient.birthYear
      : null;

  return (
    <div className="container max-w-6xl py-6 sm:py-8">
      <div className="mb-4 flex items-center justify-between gap-3">
        <Link
          href={isSharedReadOnly && !isPreview ? "/" : "/dashboard"}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          {isSharedReadOnly && !isPreview ? t("backHome") : tCommon("dashboard")}
        </Link>
        {isPreview ? (
          <Link
            href={`/profile/${patient.id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-[12px] font-medium text-primary hover:bg-primary-soft"
          >
            {t("backToOwner")}
            <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
          </Link>
        ) : null}
      </div>

      {isPreview ? (
        <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-primary/15 bg-primary-soft/55 px-4 py-3 text-[12px] text-primary">
          <Eye className="h-4 w-4 shrink-0" />
          <span className="flex-1">{t("previewShared")}</span>
          <span className="hidden text-[10px] opacity-75 sm:inline">{t("ownerOnlyNote")}</span>
        </div>
      ) : null}

      <section className="surface relative overflow-hidden p-5 sm:p-6">
        <div className="pointer-events-none absolute -end-16 -top-24 h-56 w-56 rounded-full bg-primary/[0.045] blur-2xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-xl font-semibold text-primary">
              {displayTitle.slice(0, 1)}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 dir="auto" className="text-xl font-bold tracking-[-0.03em] sm:text-2xl">
                  {displayTitle}
                </h1>
                {isOwner ? (
                  <Badge variant={patient.isPublic ? "public" : "private"}>
                    {patient.isPublic ? t("publicProfile") : t("privateProfile")}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="gap-1">
                    {isPreview ? <Eye className="h-3 w-3" /> : <LockKeyhole className="h-3 w-3" />}
                    {isPreview ? t("profilePreviewBadge") : t("readOnly")}
                  </Badge>
                )}
                {realtimeEnabled ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background px-2 py-1 text-[9px] font-medium text-muted-foreground">
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        realtimeStatus === "connected"
                          ? "bg-status-inRange"
                          : "animate-pulse bg-status-high",
                      )}
                    />
                    {realtimeStatus === "connected"
                      ? tCommon("live")
                      : realtimeStatus === "connecting"
                        ? tCommon("loading")
                        : tCommon("reconnecting")}
                  </span>
                ) : null}
                {newCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setNewCount(0);
                      document.getElementById("readings-title")?.scrollIntoView({
                        behavior: "smooth",
                        block: "start",
                      });
                    }}
                    aria-live="polite"
                    className="inline-flex h-6 items-center rounded-full bg-primary px-2 text-[9px] font-semibold text-primary-foreground"
                  >
                    +{newCount}
                  </button>
                ) : null}
              </div>
              {secondaryName ? (
                <p className="mt-0.5 text-[12px] text-muted-foreground">
                  {tPatient("displayName")}: <span dir="auto">{secondaryName}</span>
                </p>
              ) : null}
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                {isOwner && patient && "diabetesType" in patient && patient.diabetesType ? (
                  <span>{tDiabetes(patient.diabetesType)}</span>
                ) : null}
                {age != null && age > 0 ? (
                  <span>
                    {t("age")}: {t("years", { count: age })}
                  </span>
                ) : null}
                <span>{unit === "mg/dL" ? "mg/dL" : "mmol/L"}</span>
                <span className="text-[10px]">{timeZone}</span>
                <span className="numeric">
                  {t("readingsCount", { count: patient.readings.length })}
                </span>
              </div>
              {isOwner ? (
                <div className="mt-3">
                  <PatientSwitcher patients={patientList} currentId={patient.id} />
                </div>
              ) : null}
            </div>
          </div>

          {isOwner ? (
            <div className="hidden shrink-0 flex-wrap items-center gap-1.5 sm:flex">
              <Button size="sm" onClick={openAddDialog}>
                <Plus />
                {t("addReading")}
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href={`/profile/${patient.id}/batch`}>
                  <UsersRound />
                  {t("batch")}
                </Link>
              </Button>
              <Button size="sm" variant="outline" onClick={() => setShareOpen(true)}>
                <Share2 />
                {t("share")}
              </Button>
              <PdfExportButton
                readings={rangeReadings}
                range={range}
                displayName={patient.displayName}
                unit={unit}
                locale={locale}
                timeZone={timeZone}
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon" variant="outline" aria-label={tCommon("actions")}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>{tCommon("actions")}</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href={`/profile/${patient.id}/batch?mode=camera`}>
                      <ScanLine />
                      {t("scanMeter")}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
                    <Settings2 />
                    {t("settings")}
                  </DropdownMenuItem>
                  {repository?.mode === "remote" ? (
                    <DropdownMenuItem asChild>
                      <Link href={`/profile/${patient.id}?view=shared`}>
                        <Eye />
                        {t("preview")}
                      </Link>
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : (
            <div className="hidden shrink-0 items-start gap-2 sm:flex">
              {browserNotifications.supported ? (
                <NotificationToggle
                  enabled={browserNotifications.enabled}
                  pending={browserNotifications.pending}
                  permission={browserNotifications.permission}
                  onToggle={() => void browserNotifications.toggle()}
                />
              ) : null}
              <PdfExportButton
                readings={rangeReadings}
                range={range}
                displayName={patient.displayName}
                unit={unit}
                locale={locale}
                timeZone={timeZone}
              />
            </div>
          )}
        </div>

        {isOwner ? (
          <div className="relative mt-4 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-4 sm:hidden">
            <Button size="sm" onClick={openAddDialog} className="flex-1">
              <Plus />
              {t("addReading")}
            </Button>
            <Button asChild size="sm" variant="outline" className="flex-1">
              <Link href={`/profile/${patient.id}/batch`}>
                <UsersRound />
                {t("batch")}
              </Link>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="outline" aria-label={tCommon("actions")}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>{tCommon("actions")}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href={`/profile/${patient.id}/batch?mode=camera`}>
                    <ScanLine />
                    {t("scanMeter")}
                  </Link>
                </DropdownMenuItem>
                <PdfExportButton
                  asMenuItem
                  readings={rangeReadings}
                  range={range}
                  displayName={patient.displayName}
                  unit={unit}
                  locale={locale}
                  timeZone={timeZone}
                />
                <DropdownMenuItem onSelect={() => setShareOpen(true)}>
                  <Share2 />
                  {t("share")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
                  <Settings2 />
                  {t("settings")}
                </DropdownMenuItem>
                {repository?.mode === "remote" ? (
                  <DropdownMenuItem asChild>
                    <Link href={`/profile/${patient.id}?view=shared`}>
                      <Eye />
                      {t("preview")}
                    </Link>
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : (
          <div className="relative mt-4 flex gap-2 border-t border-border/60 pt-4 sm:hidden">
            {browserNotifications.supported ? (
              <NotificationToggle
                enabled={browserNotifications.enabled}
                pending={browserNotifications.pending}
                permission={browserNotifications.permission}
                onToggle={() => void browserNotifications.toggle()}
                className="flex-1"
              />
            ) : null}
            <PdfExportButton
              readings={rangeReadings}
              range={range}
              displayName={patient.displayName}
              unit={unit}
              locale={locale}
              timeZone={timeZone}
              className="flex-1"
            />
          </div>
        )}
      </section>

      <div className="mt-5 grid gap-5">
        <LatestReadingCard
          reading={latestReading}
          unit={unit}
          locale={locale}
          timeZone={timeZone}
          canManage={canManage}
          onAdd={openAddDialog}
        />

        <div className="surface p-4 sm:p-5">
          <DateRangeControl
            value={range}
            preset={rangePreset}
            locale={locale}
            timeZone={timeZone}
            onChange={(next, preset) => {
              setRange(next);
              setRangePreset(preset);
            }}
          />
        </div>

        <StatsOverview readings={rangeReadings} unit={unit} locale={locale} />

        <div className="grid gap-5">
          <GlucoseTrendChart
            readings={rangeReadings}
            unit={unit}
            locale={locale}
            timeZone={timeZone}
          />
          <TimeInRangeChart readings={rangeReadings} locale={locale} />
          <AveragesChart
            readings={rangeReadings}
            unit={unit}
            locale={locale}
            timeZone={timeZone}
          />
        </div>

        <div className="space-y-3">
          <div className="flex flex-col gap-2 rounded-xl border border-border/65 bg-card/65 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
              <ListFilter className="h-3.5 w-3.5" />
              {t("filters")}
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden text-[10px] text-muted-foreground sm:inline">
                {t("contextFilter")}
              </span>
              <Select
                value={contextFilter}
                onValueChange={(value) => setContextFilter(value as ReadingContext | "all")}
              >
                <SelectTrigger className="h-10 w-full bg-card sm:w-52">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("allContexts")}</SelectItem>
                  {READING_CONTEXTS.map((context) => (
                    <SelectItem key={context} value={context}>
                      {tContext(context)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <ReadingsList
            readings={filteredReadings}
            unit={unit}
            locale={locale}
            timeZone={timeZone}
            canManage={canManage}
            onEdit={openEditDialog}
            onDelete={setDeletingReading}
            onAdd={openAddDialog}
          />
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-border/60 bg-muted/25 px-4 py-3">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <p className="text-[10px] leading-5 text-muted-foreground">{tStats("disclaimer")}</p>
        </div>
      </div>

      {ownerPatient && repository ? (
        <>
          <ReadingFormDialog
            open={readingDialogOpen}
            onOpenChange={(open) => {
              setReadingDialogOpen(open);
              if (!open) setEditingReading(undefined);
            }}
            patient={ownerPatient}
            repository={repository}
            reading={editingReading}
            onSaved={handleReadingSaved}
          />
          <PatientSettingsDialog
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            patient={ownerPatient}
            repository={repository}
            onPatientChange={handlePatientChange}
            onPatientDeleted={() => router.push("/dashboard")}
          />
          <ShareDialog
            open={shareOpen}
            onOpenChange={setShareOpen}
            patient={ownerPatient}
            repository={repository}
            onUpdated={(summary) =>
              handlePatientChange({ ...ownerPatient, ...summary, readings: ownerPatient.readings })
            }
          />
          <ConfirmDialog
            open={Boolean(deletingReading)}
            onOpenChange={(open) => {
              if (!open) setDeletingReading(null);
            }}
            title={t("deleteReadingTitle")}
            description={t("deleteReadingDesc")}
            confirmLabel={tCommon("delete")}
            onConfirm={confirmDeleteReading}
            pending={deletingPending}
          />
        </>
      ) : null}
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="container max-w-6xl py-6 sm:py-8">
      <Skeleton className="h-5 w-24" />
      <Skeleton className="mt-4 h-32 w-full rounded-2xl" />
      <Skeleton className="mt-5 h-44 w-full rounded-2xl" />
      <Skeleton className="mt-5 h-20 w-full rounded-2xl" />
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <Skeleton className="mt-5 h-80 w-full rounded-2xl" />
    </div>
  );
}

function ProfileErrorState({
  kind,
  retry,
}: {
  kind: ProfileError;
  retry: () => void;
}) {
  const t = useTranslations("Profile");
  const tCommon = useTranslations("Common");
  const tErrors = useTranslations("Errors");
  const isPrivate = kind === "private";
  const isNotFound = kind === "not_found";
  return (
    <div className="container flex min-h-[60dvh] max-w-xl items-center justify-center py-12">
      <div className="w-full rounded-2xl border border-border/75 bg-card p-7 text-center shadow-soft">
        <LogoMark size={48} className="mx-auto rounded-xl" />
        <h1 className="mt-5 text-xl font-bold tracking-tight">
          {isPrivate
            ? t("privateTitle")
            : isNotFound
              ? t("notFoundTitle")
              : tErrors("generic")}
        </h1>
        <p className="mt-2 text-[13px] leading-6 text-muted-foreground">
          {isPrivate
            ? t("privateDesc")
            : isNotFound
              ? t("notFoundDesc")
              : kind === "rate_limited"
                ? tErrors("rateLimited")
                : tErrors("network")}
        </p>
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          {!isPrivate && !isNotFound ? (
            <Button variant="outline" onClick={retry}>
              {tCommon("retry")}
            </Button>
          ) : null}
          <Button asChild>
            <Link href="/">{t("backHome")}</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
