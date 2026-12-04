"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "@/i18n/navigation";
import { Link } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  Cloud,
  CloudOff,
  DatabaseBackup,
  HeartHandshake,
  LockKeyhole,
  Plus,
  Smartphone,
  Sparkles,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import type { PatientSummary } from "@/types/domain";
import { createLocalRepository, type DataRepository } from "@/lib/data/repository";
import { remoteRepository } from "@/lib/data/account";
import { useErrorMessage } from "@/hooks/use-error-message";
import { activeInsulinTypes } from "@/lib/insulin";
import { formatDateTime, type AppLocale } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PatientFormDialog } from "@/components/patients/patient-form-dialog";
import { navigateAfterOverlayCleanup } from "@/lib/overlay-history";
import { MigrationCard } from "@/components/migration/migration-card";
import { InstallBanner } from "@/components/pwa/install-banner";
import { PushPrompt } from "@/components/notifications/push-prompt";

export function DashboardPage() {
  const { data: session, status } = useSession();
  const t = useTranslations("Dashboard");
  const tCommon = useTranslations("Common");
  const tOffline = useTranslations("Offline");
  const locale = useLocale() as AppLocale;
  const tNav = useTranslations("Nav");
  const tPatient = useTranslations("Patient");
  const tDiabetes = useTranslations("DiabetesType");
  const tUnits = useTranslations("Units");
  const getErrorMessage = useErrorMessage();
  const router = useRouter();
  const reduceMotion = useReducedMotion();

  const repository = useMemo<DataRepository>(
    () => (status === "authenticated" ? remoteRepository : createLocalRepository()),
    [status],
  );
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [contributedPatients, setContributedPatients] = useState<PatientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);

  const loadPatients = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [data, contributed] = await Promise.all([
        repository.listPatients(),
        repository.listContributedPatients(),
      ]);
      setPatients(data);
      setContributedPatients(contributed);
    } catch (error) {
      toast.error(getErrorMessage(error));
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [repository, getErrorMessage]);

  useEffect(() => {
    const onSynced = () => setReloadKey((key) => key + 1);
    window.addEventListener("sukrify:synced", onSynced);
    return () => window.removeEventListener("sukrify:synced", onSynced);
  }, []);

  useEffect(() => {
    if (status === "loading") return;
    void loadPatients();
  }, [status, reloadKey, loadPatients]);

  if (status === "loading") {
    return <DashboardSkeleton />;
  }

  const isAccount = status === "authenticated";
  const firstName =
    session?.user?.name?.trim().split(/\s+/)[0] ??
    (isAccount ? session?.user?.email?.split("@")[0] : null);

  return (
    <div className="container max-w-5xl py-8 sm:py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Badge variant={isAccount ? "public" : "private"} className="gap-1.5">
              {isAccount ? <Cloud className="h-3 w-3" /> : <Smartphone className="h-3 w-3" />}
              {isAccount ? tCommon("accountMode") : tCommon("localMode")}
            </Badge>
            {isAccount ? (
              <span className="text-[11px] text-muted-foreground">{session?.user?.email}</span>
            ) : null}
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-[-0.035em] sm:text-3xl">
            {t("title")}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {firstName ? `${t("welcomeName", { name: firstName })} ` : ""}
            {t("subtitle")}
          </p>
        </div>
        <Button onClick={() => setDialogOpen(true)} className="w-full sm:w-auto">
          <Plus />
          {t("newPatient")}
        </Button>
      </div>

      {patients.some((patient) => patient.offline) ||
      contributedPatients.some((patient) => patient.offline) ? (
        <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-[12px] text-amber-800 dark:text-amber-200">
          <CloudOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">
            {tOffline("cachedNote", {
              time: formatDateTime(
                patients.find((patient) => patient.cachedAt)?.cachedAt ??
                  contributedPatients.find((patient) => patient.cachedAt)?.cachedAt ??
                  new Date().toISOString(),
                locale,
              ),
            })}
          </span>
        </div>
      ) : null}

      <div className="mt-7 space-y-4">
        <InstallBanner />
        <PushPrompt active={isAccount} />
        {isAccount ? (
          <MigrationCard onMigrated={() => setReloadKey((key) => key + 1)} />
        ) : (
          <div className="flex flex-col gap-3 rounded-2xl border border-border/75 bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <LockKeyhole className="h-[18px] w-[18px]" />
              </span>
              <div>
                <h2 className="text-sm font-semibold">{t("localModeTitle")}</h2>
                <p className="mt-0.5 max-w-xl text-[12px] leading-5 text-muted-foreground">
                  {t("localModeDesc")}
                </p>
              </div>
            </div>
            <Button asChild variant="outline" size="sm" className="w-full shrink-0 sm:w-auto">
              <Link href="/signup">{t("createAccountCta")}</Link>
            </Button>
          </div>
        )}

        {loading ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {[0, 1].map((item) => (
              <Skeleton key={item} className="h-[178px] w-full" />
            ))}
          </div>
        ) : loadError ? (
          <div className="surface flex flex-col items-center px-5 py-10 text-center">
            <p className="text-sm text-muted-foreground">{tCommon("error")}</p>
            <Button variant="outline" className="mt-4" onClick={() => setReloadKey((key) => key + 1)}>
              {tCommon("tryAgain")}
            </Button>
          </div>
        ) : patients.length === 0 ? (
          <div className="surface relative overflow-hidden px-5 py-12 text-center sm:py-16">
            <div className="pointer-events-none absolute inset-0 medical-grid opacity-30" />
            <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-soft text-primary">
              <UserRound className="h-7 w-7" />
            </div>
            <h2 className="relative mt-5 text-lg font-semibold">{t("noPatientsTitle")}</h2>
            <p className="relative mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
              {t("noPatientsDesc")}
            </p>
            <Button className="relative mt-6" onClick={() => setDialogOpen(true)}>
              <Plus />
              {t("createFirst")}
            </Button>
            <Link
              href="/guide"
              className="relative mt-4 inline-flex items-center gap-1.5 text-[12px] font-medium text-primary underline-offset-4 hover:underline"
            >
              {tNav("guide")}
              <ArrowLeft className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div>
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground">
                {t("profileCount", { count: patients.length })}
              </p>
              {isAccount ? (
                <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Cloud className="h-3.5 w-3.5" />
                  {tCommon("accountMode")}
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <DatabaseBackup className="h-3.5 w-3.5" />
                  {t("localModeBadge")}
                </span>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {patients.map((patient, index) => (
                <motion.div
                  key={patient.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: reduceMotion ? 0 : 0.3,
                    delay: reduceMotion ? 0 : Math.min(index * 0.04, 0.2),
                  }}
                >
                  <Link
                    href={`/profile/${patient.id}`}
                    className="group flex h-full flex-col rounded-2xl border border-border/80 bg-card p-5 shadow-sm transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-base font-semibold text-primary">
                          {patient.fullName.slice(0, 1)}
                        </span>
                        <div className="min-w-0">
                          <h2 dir="auto" className="truncate text-[15px] font-semibold">
                            {patient.fullName}
                          </h2>
                          <p dir="auto" className="mt-0.5 truncate text-xs text-muted-foreground">
                            {patient.displayName}
                          </p>
                        </div>
                      </div>
                      <Badge variant={patient.isPublic ? "public" : "private"} className="shrink-0">
                        {patient.isPublic ? t("publicBadge") : t("privateBadge")}
                      </Badge>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      <span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
                        {patient.preferredUnit === "mg/dL" ? tUnits("mgdl") : tUnits("mmoll")}
                      </span>
                      {patient.diabetesType ? (
                        <span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
                          {tDiabetes(patient.diabetesType)}
                        </span>
                      ) : null}
                      {activeInsulinTypes(patient.insulinTypes).length > 0 ? (
                        <span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
                          {tPatient("insulinTypes")}: {activeInsulinTypes(patient.insulinTypes).length}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-auto flex items-center justify-between pt-4">
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Sparkles className="h-3.5 w-3.5 text-primary" />
                        {t("quickActions")}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                        {t("openProfile")}
                        <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5 ltr:rotate-180 ltr:group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </Link>
                </motion.div>
              ))}
            </div>
          </div>
        )}

        {isAccount && contributedPatients.length > 0 ? (
          <div>
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground">
                {t("helpingWith", { count: contributedPatients.length })}
              </p>
              <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <HeartHandshake className="h-3.5 w-3.5" />
                {t("contributorBadge")}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {contributedPatients.map((patient) => (
                <Link
                  key={patient.id}
                  href={`/profile/${patient.id}`}
                  className="group flex h-full flex-col rounded-2xl border border-border/80 bg-card p-5 shadow-sm transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-base font-semibold text-primary">
                        {patient.displayName.slice(0, 1)}
                      </span>
                      <div className="min-w-0">
                        <h2 dir="auto" className="truncate text-[15px] font-semibold">
                          {patient.displayName}
                        </h2>
                        <p dir="auto" className="mt-0.5 truncate text-xs text-muted-foreground">
                          {patient.fullName}
                        </p>
                      </div>
                    </div>
                    <Badge variant="secondary" className="shrink-0">
                      {t("contributorBadge")}
                    </Badge>
                  </div>
                  <p className="mt-3 text-[11px] leading-5 text-muted-foreground">
                    {t("helpingWithDesc")}
                  </p>
                  <div className="mt-auto flex items-center justify-between pt-4">
                    <span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
                      {patient.preferredUnit === "mg/dL" ? tUnits("mgdl") : tUnits("mmoll")}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                      {t("openProfile")}
                      <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5 ltr:rotate-180 ltr:group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <PatientFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        repository={repository}
        mode="create"
        onSaved={(patient) =>
          navigateAfterOverlayCleanup(() => router.push(`/profile/${patient.id}`))
        }
      />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="container max-w-5xl py-8 sm:py-10">
      <Skeleton className="h-6 w-32" />
      <Skeleton className="mt-4 h-9 w-56" />
      <Skeleton className="mt-2 h-4 w-80 max-w-full" />
      <Skeleton className="mt-7 h-24 w-full" />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-[178px] w-full" />
        <Skeleton className="h-[178px] w-full" />
      </div>
    </div>
  );
}
