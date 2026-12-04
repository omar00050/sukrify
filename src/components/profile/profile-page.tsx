"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "@/i18n/navigation";
import { Link } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  Activity,
  ArrowLeft,
  Check,
  ChevronLeft,
  Clock,
  Eye,
  History,
  ListFilter,
  LockKeyhole,
  MoreHorizontal,
  Plus,
  ScanLine,
  Settings2,
  Share2,
  ShieldAlert,
  UsersRound,
  X,
  CloudOff,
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
import { createLocalRepository, type DataRepository } from "@/lib/data/repository";
import { remoteRepository } from "@/lib/data/account";
import { fetchPublicPatient } from "@/lib/data/public";
import { DataError } from "@/lib/data/errors";
import { getClientId } from "@/lib/data/client-id";
import {
  acceptProposedInsulinType,
  approveAllPending,
  approveReading,
  rejectReading,
  type ProposedInsulinType,
} from "@/lib/data/external";
import {
  formatGlucose,
  getReadingStatus,
  sortReadingsDescending,
} from "@/lib/glucose";
import { DEFAULT_TIMEZONE, getZonedPresetRange } from "@/lib/timezone";
import { formatDateTime, type AppLocale } from "@/lib/dates";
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
import { ActivityTimeline } from "@/components/profile/activity-timeline";
import { useReadingNotifications } from "@/hooks/use-reading-notifications";
import { NotificationToggle } from "@/components/notifications/notification-toggle";
import { PatientSettingsDialog } from "@/components/profile/patient-settings-dialog";
import { ContributorReadingDialog } from "@/components/contributors/contributor-reading-dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { navigateAfterOverlayCleanup } from "@/lib/overlay-history";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type ProfileMode = "owner" | "viewer" | "preview" | "contributor";
type ProfileError = "private" | "not_found" | "rate_limited" | "forbidden" | "generic";
type ProfileTab = "overview" | "activity";

interface LoadedProfile {
  patient: OwnerPatient | PublicPatient;
  mode: ProfileMode;
  repository: DataRepository | null;
}

export function ProfilePage({
  patientId,
  sharedPreview,
  initialPending = false,
  contributionWelcome = false,
}: {
  patientId: string;
  sharedPreview: boolean;
  initialPending?: boolean;
  contributionWelcome?: boolean;
}) {
  const { data: session, status } = useSession();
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
  const tExternal = useTranslations("External");
  const tOffline = useTranslations("Offline");
  const getErrorMessage = useErrorMessage();
  const currentUserId = session?.user?.id ?? null;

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
  const [contributorChooserOpen, setContributorChooserOpen] = useState(false);
  const [editingReading, setEditingReading] = useState<ReadingDTO | undefined>();
  const [deletingReading, setDeletingReading] = useState<ReadingDTO | null>(null);
  const [deletingPending, setDeletingPending] = useState(false);
  const [rejectingReading, setRejectingReading] = useState<ReadingDTO | null>(null);
  const [rejectPending, setRejectPending] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const [excludeExternal, setExcludeExternal] = useState(false);
  const [externalPendingOnly, setExternalPendingOnly] = useState(false);
  const [tab, setTab] = useState<ProfileTab>("overview");
  const [approvingAll, setApprovingAll] = useState(false);
  const [approvalPendingId, setApprovalPendingId] = useState<string | null>(null);
  const [proposedTypes, setProposedTypes] = useState<ProposedInsulinType[] | null>(null);
  const [acceptingTypes, setAcceptingTypes] = useState(false);
  const [freshProposedIds, setFreshProposedIds] = useState<string[]>([]);
  const rangeTimezoneRef = useRef<string | null>(null);
  const welcomeShown = useRef(false);

  useEffect(() => {
    const onSynced = () => setRetryKey((key) => key + 1);
    window.addEventListener("sukrify:synced", onSynced);
    return () => window.removeEventListener("sukrify:synced", onSynced);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      setLoaded(null);
      try {
        if (status === "authenticated") {
          let profile: { patient: OwnerPatient; role: "owner" | "contributor" } | null = null;
          try {
            profile = await remoteRepository.getPatientProfile(patientId);
          } catch (profileError) {
            if (
              !(profileError instanceof DataError) ||
              !["not_found", "forbidden", "unauthorized"].includes(profileError.code)
            ) {
              throw profileError;
            }
          }
          if (cancelled) return;
          if (profile) {
            setLoaded({
              patient: profile.patient,
              mode:
                profile.role === "owner"
                  ? sharedPreview
                    ? "preview"
                    : "owner"
                  : "contributor",
              repository: remoteRepository,
            });
            if (profile.role === "owner") {
              const list = await remoteRepository.listPatients();
              if (!cancelled) setPatientList(list);
            }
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
          else if (loadError.code === "forbidden") setError("forbidden");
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
  const isContributor = mode === "contributor";
  const isSharedReadOnly = mode === "viewer" || mode === "preview";
  const ownerPatient = isSharedReadOnly ? null : ((patient as OwnerPatient | null) ?? null);
  const contributionsEnabled = ownerPatient?.contributionsEnabled ?? false;
  const canAddReadings = Boolean(
    repository && (isOwner || (isContributor && contributionsEnabled)),
  );
  const displayRole: "owner" | "contributor" | "viewer" = isOwner
    ? "owner"
    : isContributor
      ? "contributor"
      : "viewer";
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

  const statReadings = useMemo(
    () => rangeReadings.filter((reading) => reading.externalStatus !== "rejected"),
    [rangeReadings],
  );

  const chartReadings = useMemo(
    () =>
      excludeExternal
        ? statReadings.filter((reading) => reading.externalStatus == null)
        : statReadings,
    [excludeExternal, statReadings],
  );

  const filteredReadings = useMemo(
    () =>
      sortReadingsDescending(
        rangeReadings.filter((reading) => {
          if (isPreview && reading.externalStatus === "rejected") return false;
          if (contextFilter !== "all" && reading.context !== contextFilter) return false;
          if (externalPendingOnly && reading.externalStatus !== "pending") return false;
          return true;
        }),
      ),
    [isPreview, rangeReadings, contextFilter, externalPendingOnly],
  );

  const latestReading =
    patient?.readings.find((reading) => reading.externalStatus !== "rejected") ?? null;
  const timeZone = patient?.timezone ?? DEFAULT_TIMEZONE;
  const pendingCount = patient
    ? patient.readings.filter((reading) => reading.externalStatus === "pending").length
    : 0;
  const hasExternalReadings = Boolean(
    patient?.readings.some((reading) => reading.externalStatus != null),
  );
  const externalIncluded = !excludeExternal;

  useEffect(() => {
    if (!patient || rangeTimezoneRef.current === patient.timezone) return;
    rangeTimezoneRef.current = patient.timezone;
    const nextPreset = rangePreset === "custom" ? 30 : rangePreset;
    if (rangePreset === "custom") setRangePreset(30);
    setRange(getZonedPresetRange(nextPreset, patient.timezone));
  }, [patient, rangePreset]);

  useEffect(() => {
    if (initialPending && pendingCount > 0) setExternalPendingOnly(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPending, loaded?.patient.id]);

  useEffect(() => {
    if (!contributionWelcome || !isContributor || !patient || welcomeShown.current) return;
    welcomeShown.current = true;
    toast.success(t("contributorWelcome"));
    if (contributionsEnabled) setContributorChooserOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contributionWelcome, isContributor, patient, contributionsEnabled]);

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
                ...summary,
                fullName: next.fullName,
                displayName: next.displayName,
                birthYear: next.birthYear,
                diabetesType: next.diabetesType,
                preferredUnit: next.preferredUnit,
                timezone: next.timezone,
                dateFormat: next.dateFormat,
                isPublic: next.isPublic,
                contributionsEnabled: next.contributionsEnabled,
                contributionCode: next.contributionCode,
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

  const patchReadings = useCallback(
    (updater: (readings: ReadingDTO[]) => ReadingDTO[]) => {
      setLoaded((current) => {
        if (!current) return current;
        const readings = (current.patient as OwnerPatient | PublicPatient).readings;
        return {
          ...current,
          patient: { ...current.patient, readings: updater(readings) } as
            | OwnerPatient
            | PublicPatient,
        };
      });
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

  const formPatient = useMemo<OwnerPatient | null>(() => {
    if (!ownerPatient) return null;
    if (freshProposedIds.length === 0) return ownerPatient;
    return {
      ...ownerPatient,
      insulinTypes: ownerPatient.insulinTypes.map((type) =>
        freshProposedIds.includes(type.id) ? { ...type, proposed: false } : type,
      ),
    };
  }, [ownerPatient, freshProposedIds]);

  async function confirmDeleteReading() {
    if (!deletingReading || !ownerPatient || !repository) return;
    setDeletingPending(true);
    try {
      await repository.deleteReading(ownerPatient.id, deletingReading.id);
      patchReadings((readings) => readings.filter((item) => item.id !== deletingReading.id));
      toast.success(t("readingDeleted"));
      setDeletingReading(null);
    } catch (deleteError) {
      toast.error(getErrorMessage(deleteError));
    } finally {
      setDeletingPending(false);
    }
  }

  function openAddDialog() {
    if (!canAddReadings) return;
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
              contributionsEnabled: next.contributionsEnabled,
              contributionCode: next.contributionCode,
              insulinTypes: next.insulinTypes,
              preferredUnit: next.preferredUnit,
              timezone: next.timezone,
              dateFormat: next.dateFormat,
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

      if (event.type === "contributors:changed") {
        void refreshProfile();
        return;
      }

      if (event.type === "contributor:removed") {
        if (event.userId === currentUserId) {
          setLoaded(null);
          setError("forbidden");
          toast.error(tExternal("accessRevoked"));
        }
        return;
      }

      if (event.type === "readings:reviewed") {
        const mine = loaded?.patient.readings.some(
          (reading) =>
            event.readingIds.includes(reading.id) && reading.addedById === currentUserId,
        );
        patchReadings((readings) =>
          event.status === "rejected" && (loaded?.mode === "viewer" || isPreview)
            ? readings.filter((reading) => !event.readingIds.includes(reading.id))
            : readings.map((reading) =>
                event.readingIds.includes(reading.id)
                  ? { ...reading, externalStatus: event.status }
                  : reading,
              ),
        );
        if (isContributor && mine) {
          toast.success(
            event.status === "approved"
              ? tExternal("reviewedApprovedToast")
              : tExternal("reviewedRejectedToast"),
          );
        }
        return;
      }

      if (event.type === "reading:deleted") {
        patchReadings((readings) =>
          readings.filter((reading) => reading.id !== event.readingId),
        );
        if (
          isOwner &&
          event.reading &&
          event.reading.externalStatus === "pending"
        ) {
          toast.info(
            tExternal("deletedToast", {
              name: event.reading.addedByName || tExternal("someone"),
            }),
          );
        }
        return;
      }

      if (event.type === "reading:updated") {
        patchReadings((readings) => {
          const exists = readings.some((reading) => reading.id === event.reading.id);
          return sortReadingsDescending(
            exists
              ? readings.map((reading) =>
                  reading.id === event.reading.id ? event.reading : reading,
                )
              : [event.reading, ...readings],
          );
        });
        if (
          isOwner &&
          event.reading.externalStatus === "pending" &&
          event.reading.addedById !== currentUserId
        ) {
          toast.info(
            tExternal("editedToast", {
              name: event.reading.addedByName || tExternal("someone"),
            }),
          );
        }
        return;
      }

      if (event.type === "reading:created") {
        if (event.originClientId && event.originClientId === getClientId()) return;
        const alreadyKnown = loaded?.patient.readings.some(
          (reading) => reading.id === event.reading.id,
        );
        patchReadings((readings) => {
          if (readings.some((reading) => reading.id === event.reading.id)) return readings;
          return sortReadingsDescending([event.reading, ...readings]);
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
          const isExternalPending =
            event.reading.externalStatus === "pending" &&
            event.reading.addedById !== currentUserId;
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
                  <p className="text-[10px] text-muted-foreground">
                    {isExternalPending
                      ? tExternal("newExternalToast", {
                          name: event.reading.addedByName || tExternal("someone"),
                        })
                      : t("newReadingToast")}
                  </p>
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
    [
      loaded,
      refreshProfile,
      patchReadings,
      locale,
      t,
      tStatus,
      tExternal,
      browserNotifications.notify,
      currentUserId,
      isOwner,
      isContributor,
      isPreview,
    ],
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

  const applyApprovedReading = useCallback(
    (reading: ReadingDTO) => {
      patchReadings((readings) =>
        readings.map((item) => (item.id === reading.id ? reading : item)),
      );
    },
    [patchReadings],
  );

  async function handleApprove(reading: ReadingDTO) {
    if (!ownerPatient) return;
    setApprovalPendingId(reading.id);
    try {
      const result = await approveReading(ownerPatient.id, reading.id);
      applyApprovedReading(result.reading);
      toast.success(tExternal("approvedToast"));
      if (result.proposedInsulinTypes.length > 0) {
        setProposedTypes(result.proposedInsulinTypes);
      }
    } catch (approveError) {
      toast.error(getErrorMessage(approveError));
    } finally {
      setApprovalPendingId(null);
    }
  }

  async function confirmReject(rejectMode: "keep" | "delete") {
    if (!rejectingReading || !ownerPatient) return;
    setRejectPending(true);
    try {
      await rejectReading(ownerPatient.id, rejectingReading.id, rejectMode);
      if (rejectMode === "delete") {
        patchReadings((readings) =>
          readings.filter((item) => item.id !== rejectingReading.id),
        );
        toast.success(tExternal("rejectDeleteToast"));
      } else {
        patchReadings((readings) =>
          readings.map((item) =>
            item.id === rejectingReading.id
              ? { ...item, externalStatus: "rejected" }
              : item,
          ),
        );
        toast.success(tExternal("rejectKeepToast"));
      }
      setRejectingReading(null);
    } catch (rejectError) {
      toast.error(getErrorMessage(rejectError));
    } finally {
      setRejectPending(false);
    }
  }

  async function handleApproveAll() {
    if (!ownerPatient) return;
    setApprovingAll(true);
    try {
      const approved = await approveAllPending(ownerPatient.id);
      if (approved > 0) {
        patchReadings((readings) =>
          readings.map((reading) =>
            reading.externalStatus === "pending"
              ? { ...reading, externalStatus: "approved" }
              : reading,
          ),
        );
        toast.success(tExternal("approveAllToast", { count: approved }));
      }
      setExternalPendingOnly(false);
    } catch (approveError) {
      toast.error(getErrorMessage(approveError));
    } finally {
      setApprovingAll(false);
    }
  }

  async function acceptProposedTypes() {
    if (!ownerPatient || !proposedTypes) return;
    setAcceptingTypes(true);
    try {
      const accepted = await Promise.all(
        proposedTypes.map((type) => acceptProposedInsulinType(ownerPatient.id, type.id)),
      );
      const acceptedMap = new Map(accepted.map((type) => [type.id, type]));
      updateOwnerPatient({
        ...ownerPatient,
        insulinTypes: ownerPatient.insulinTypes.map((type) =>
          acceptedMap.get(type.id) ?? type,
        ),
      });
      toast.success(tExternal("insulinAddedToast"));
      setProposedTypes(null);
    } catch (acceptError) {
      toast.error(getErrorMessage(acceptError));
    } finally {
      setAcceptingTypes(false);
    }
  }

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

  const overviewContent = (
    <div className="mt-5 grid gap-5">
      <LatestReadingCard
        reading={latestReading}
        unit={unit}
        locale={locale}
        timeZone={timeZone}
        canManage={canAddReadings}
        onAdd={openAddDialog}
        role={displayRole}
        currentUserId={currentUserId}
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

      {isOwner && pendingCount > 0 ? (
        <div className="flex flex-col gap-3 rounded-xl border border-status-high/25 bg-status-highSoft/50 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-card text-status-high">
              <Clock className="h-4 w-4" />
            </span>
            <p className="text-[12px] font-medium text-status-high">
              {tExternal("pendingBanner", { count: pendingCount })}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="bg-card"
              onClick={() => setExternalPendingOnly((value) => !value)}
            >
              {externalPendingOnly ? tExternal("showAll") : tExternal("filterPending")}
            </Button>
            <Button size="sm" onClick={handleApproveAll} disabled={approvingAll}>
              {approvingAll ? null : <Check />}
              {tExternal("approveAll")}
            </Button>
          </div>
        </div>
      ) : null}

      {hasExternalReadings ? (
        <div className="surface flex items-center justify-between gap-3 p-4">
          <div>
            <p className="text-[12px] font-medium">{tExternal("excludeToggle")}</p>
            <p className="mt-0.5 text-[10px] leading-4 text-muted-foreground">
              {tExternal("excludeToggleDesc")}
            </p>
          </div>
          <Switch
            checked={excludeExternal}
            onCheckedChange={setExcludeExternal}
            aria-label={tExternal("excludeToggle")}
          />
        </div>
      ) : null}

      <StatsOverview readings={chartReadings} unit={unit} locale={locale} />

      <div className="grid gap-5">
        <GlucoseTrendChart
          readings={chartReadings}
          unit={unit}
          locale={locale}
          timeZone={timeZone}
        />
        <TimeInRangeChart readings={chartReadings} locale={locale} />
        <AveragesChart
          readings={chartReadings}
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
            {externalPendingOnly ? (
              <button
                type="button"
                onClick={() => setExternalPendingOnly(false)}
                className="inline-flex items-center gap-1 rounded-full bg-status-highSoft px-2 py-0.5 text-[9px] font-semibold text-status-high"
              >
                {tExternal("filterPending")}
                <X className="h-3 w-3" />
              </button>
            ) : null}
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
          role={displayRole}
          currentUserId={currentUserId}
          canAdd={canAddReadings}
          onEdit={openEditDialog}
          onDelete={setDeletingReading}
          onAdd={openAddDialog}
          onApprove={isOwner ? (reading) => void handleApprove(reading) : undefined}
          onReject={isOwner ? setRejectingReading : undefined}
          approvalPendingId={approvalPendingId}
        />
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-border/60 bg-muted/25 px-4 py-3">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        <p className="text-[10px] leading-5 text-muted-foreground">{tStats("disclaimer")}</p>
      </div>
    </div>
  );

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

      {ownerPatient?.offline ? (
        <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-[12px] text-amber-800 dark:text-amber-200">
          <CloudOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">
            {tOffline("cachedNote", {
              time: formatDateTime(
                ownerPatient.cachedAt ?? ownerPatient.updatedAt,
                locale,
                timeZone,
              ),
            })}
          </span>
        </div>
      ) : null}

      {isPreview ? (
        <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-primary/15 bg-primary-soft/55 px-4 py-3 text-[12px] text-primary">
          <Eye className="h-4 w-4 shrink-0" />
          <span className="flex-1">{t("previewShared")}</span>
          <span className="hidden text-[10px] opacity-75 sm:inline">{t("ownerOnlyNote")}</span>
        </div>
      ) : null}

      {isContributor && !contributionsEnabled ? (
        <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-status-high/20 bg-status-highSoft/55 px-4 py-3 text-[12px] text-status-high">
          <LockKeyhole className="h-4 w-4 shrink-0" />
          <span className="flex-1">{tExternal("contributionsPaused")}</span>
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
                ) : isContributor ? (
                  <Badge variant="outline" className="gap-1">
                    <UsersRound className="h-3 w-3" />
                    {tExternal("contributorBadge")}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="gap-1">
                    {isPreview ? <Eye className="h-3 w-3" /> : <LockKeyhole className="h-3 w-3" />}
                    {isPreview ? t("profilePreviewBadge") : t("readOnly")}
                  </Badge>
                )}
                {isOwner && pendingCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setExternalPendingOnly(true);
                      document.getElementById("readings-title")?.scrollIntoView({
                        behavior: "smooth",
                        block: "start",
                      });
                    }}
                    className="inline-flex h-6 items-center gap-1 rounded-full bg-status-highSoft px-2 text-[9px] font-semibold text-status-high"
                  >
                    <Clock className="h-3 w-3" />
                    {tExternal("pendingBadge", { count: pendingCount })}
                  </button>
                ) : null}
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
                readings={chartReadings}
                range={range}
                displayName={patient.displayName}
                unit={unit}
                locale={locale}
                timeZone={timeZone}
                externalIncluded={externalIncluded}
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
              {isContributor ? (
                <>
                  {canAddReadings ? (
                    <Button size="sm" onClick={() => setContributorChooserOpen(true)}>
                      <Plus />
                      {t("addReading")}
                    </Button>
                  ) : null}
                  {repository ? (
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/profile/${patient.id}/batch`}>
                        <UsersRound />
                        {t("batch")}
                      </Link>
                    </Button>
                  ) : null}
                  <PdfExportButton
                    readings={chartReadings}
                    range={range}
                    displayName={patient.displayName}
                    unit={unit}
                    locale={locale}
                    timeZone={timeZone}
                    externalIncluded={externalIncluded}
                  />
                </>
              ) : (
                <>
                  {browserNotifications.supported ? (
                    <NotificationToggle
                      enabled={browserNotifications.enabled}
                      pending={browserNotifications.pending}
                      permission={browserNotifications.permission}
                      onToggle={() => void browserNotifications.toggle()}
                    />
                  ) : null}
                  <PdfExportButton
                    readings={chartReadings}
                    range={range}
                    displayName={patient.displayName}
                    unit={unit}
                    locale={locale}
                    timeZone={timeZone}
                    externalIncluded={externalIncluded}
                  />
                </>
              )}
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
                  readings={chartReadings}
                  range={range}
                  displayName={patient.displayName}
                  unit={unit}
                  locale={locale}
                  timeZone={timeZone}
                  externalIncluded={externalIncluded}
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
        ) : isContributor ? (
          <div className="relative mt-4 flex gap-2 border-t border-border/60 pt-4 sm:hidden">
            {canAddReadings ? (
              <Button
                size="sm"
                className="flex-1"
                onClick={() => setContributorChooserOpen(true)}
              >
                <Plus />
                {t("addReading")}
              </Button>
            ) : null}
            {repository ? (
              <Button asChild size="sm" variant="outline" className="flex-1">
                <Link href={`/profile/${patient.id}/batch`}>
                  <UsersRound />
                  {t("batch")}
                </Link>
              </Button>
            ) : null}
            <PdfExportButton
              readings={chartReadings}
              range={range}
              displayName={patient.displayName}
              unit={unit}
              locale={locale}
              timeZone={timeZone}
              externalIncluded={externalIncluded}
              className="flex-1"
            />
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
              readings={chartReadings}
              range={range}
              displayName={patient.displayName}
              unit={unit}
              locale={locale}
              timeZone={timeZone}
              externalIncluded={externalIncluded}
              className="flex-1"
            />
          </div>
        )}
      </section>

      {isOwner ? (
        <Tabs value={tab} onValueChange={(value) => setTab(value as ProfileTab)}>
          <TabsList className="mt-5 w-full justify-start sm:w-auto">
            <TabsTrigger value="overview" className="gap-1.5">
              <Activity className="h-3.5 w-3.5" />
              {tExternal("overviewTab")}
            </TabsTrigger>
            <TabsTrigger value="activity" className="gap-1.5">
              <History className="h-3.5 w-3.5" />
              {tExternal("activityTab")}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="overview">{overviewContent}</TabsContent>
          <TabsContent value="activity">
            <ActivityTimeline
              patientId={patient.id}
              unit={unit}
              locale={locale}
              timeZone={timeZone}
            />
          </TabsContent>
        </Tabs>
      ) : (
        overviewContent
      )}

      {ownerPatient && repository && formPatient ? (
        <>
          <ReadingFormDialog
            open={readingDialogOpen}
            onOpenChange={(open) => {
              setReadingDialogOpen(open);
              if (!open) setEditingReading(undefined);
            }}
            patient={formPatient}
            repository={repository}
            reading={editingReading}
            onSaved={handleReadingSaved}
          />
          <ContributorReadingDialog
            open={contributorChooserOpen}
            onOpenChange={setContributorChooserOpen}
            patient={ownerPatient}
            onManual={() => {
              setEditingReading(undefined);
              setReadingDialogOpen(true);
            }}
            onProposedType={(type) => {
              setFreshProposedIds((current) => [...new Set([...current, type.id])]);
              updateOwnerPatient({
                ...ownerPatient,
                insulinTypes: [
                  ...ownerPatient.insulinTypes.filter((item) => item.id !== type.id),
                  type,
                ],
              });
            }}
          />
          <PatientSettingsDialog
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            patient={ownerPatient}
            repository={repository}
            onPatientChange={handlePatientChange}
            onPatientDeleted={() =>
              navigateAfterOverlayCleanup(() => router.push("/dashboard"))
            }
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
          <Dialog
            open={Boolean(rejectingReading)}
            onOpenChange={(open) => {
              if (!open && !rejectPending) setRejectingReading(null);
            }}
          >
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>{tExternal("rejectTitle")}</DialogTitle>
                <DialogDescription>{tExternal("rejectDesc")}</DialogDescription>
              </DialogHeader>
              <div className="space-y-2">
                <Button
                  variant="outline"
                  className="h-auto w-full justify-start px-3 py-3 text-start"
                  onClick={() => void confirmReject("keep")}
                  disabled={rejectPending}
                >
                  <span>
                    <span className="block text-[13px] font-semibold">
                      {tExternal("keepRejected")}
                    </span>
                    <span className="mt-0.5 block text-[10px] font-normal leading-4 text-muted-foreground">
                      {tExternal("keepRejectedDesc")}
                    </span>
                  </span>
                </Button>
                <Button
                  variant="destructive"
                  className="h-auto w-full justify-start px-3 py-3 text-start"
                  onClick={() => void confirmReject("delete")}
                  disabled={rejectPending}
                >
                  <span>
                    <span className="block text-[13px] font-semibold">
                      {tExternal("deletePermanently")}
                    </span>
                    <span className="mt-0.5 block text-[10px] font-normal leading-4 opacity-80">
                      {tExternal("deletePermanentlyDesc")}
                    </span>
                  </span>
                </Button>
              </div>
              <DialogFooter>
                <Button
                  variant="ghost"
                  onClick={() => setRejectingReading(null)}
                  disabled={rejectPending}
                >
                  {tCommon("cancel")}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Dialog
            open={Boolean(proposedTypes)}
            onOpenChange={(open) => {
              if (!open && !acceptingTypes) setProposedTypes(null);
            }}
          >
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>{tExternal("proposedTitle")}</DialogTitle>
                <DialogDescription>{tExternal("proposedDesc")}</DialogDescription>
              </DialogHeader>
              <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-3 text-[12px]">
                {tExternal("proposedList", {
                  names: (proposedTypes ?? []).map((type) => type.name).join("، "),
                })}
              </div>
              <DialogFooter>
                <Button
                  variant="ghost"
                  onClick={() => setProposedTypes(null)}
                  disabled={acceptingTypes}
                >
                  {tExternal("keepOnReading")}
                </Button>
                <Button onClick={() => void acceptProposedTypes()} disabled={acceptingTypes}>
                  {acceptingTypes ? null : <Check />}
                  {tExternal("addInsulin")}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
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
  const tExternal = useTranslations("External");
  const tOffline = useTranslations("Offline");
  const isPrivate = kind === "private";
  const isNotFound = kind === "not_found";
  const isForbidden = kind === "forbidden";
  return (
    <div className="container flex min-h-[60dvh] max-w-xl items-center justify-center py-12">
      <div className="w-full rounded-2xl border border-border/75 bg-card p-7 text-center shadow-soft">
        <LogoMark size={48} className="mx-auto rounded-xl" />
        <h1 className="mt-5 text-xl font-bold tracking-tight">
          {isPrivate
            ? t("privateTitle")
            : isNotFound
              ? t("notFoundTitle")
              : isForbidden
                ? tExternal("accessRevokedTitle")
                : tErrors("generic")}
        </h1>
        <p className="mt-2 text-[13px] leading-6 text-muted-foreground">
          {isPrivate
            ? t("privateDesc")
            : isNotFound
              ? t("notFoundDesc")
              : isForbidden
                ? tExternal("accessRevokedDesc")
                : kind === "rate_limited"
                  ? tErrors("rateLimited")
                  : tErrors("network")}
        </p>
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          {!isPrivate && !isNotFound && !isForbidden ? (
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
