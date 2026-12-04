"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import type { OwnerPatient } from "@/types/domain";
import { createLocalRepository, type DataRepository } from "@/lib/data/repository";
import { remoteRepository } from "@/lib/data/account";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LogoMark } from "@/components/brand/logo";
import { BatchWorkspace } from "@/components/batch/batch-workspace";

type BatchMode = "camera" | "upload" | "manual";

export function BatchPage({
  patientId,
  initialMode,
}: {
  patientId: string;
  initialMode: BatchMode;
}) {
  const { status } = useSession();
  const t = useTranslations("Batch");
  const tErrors = useTranslations("Errors");
  const tCommon = useTranslations("Common");
  const [patient, setPatient] = useState<OwnerPatient | null>(null);
  const [repository, setRepository] = useState<DataRepository | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setMissing(false);
      try {
        if (status === "authenticated") {
          const data = await remoteRepository.getPatient(patientId);
          if (!cancelled) {
            setPatient(data);
            setRepository(remoteRepository);
          }
        } else if (status === "unauthenticated") {
          const local = createLocalRepository();
          const data = await local.getPatient(patientId);
          if (!cancelled) {
            setPatient(data);
            setRepository(local);
          }
        }
      } catch {
        if (!cancelled) setMissing(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    if (status !== "loading") void load();
    return () => {
      cancelled = true;
    };
  }, [patientId, status]);

  if (loading || status === "loading") {
    return (
      <div className="container max-w-6xl py-8">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="mt-4 h-9 w-64" />
        <Skeleton className="mt-2 h-4 w-96 max-w-full" />
        <div className="mt-6 grid gap-4 lg:grid-cols-[420px_minmax(0,1fr)]">
          <Skeleton className="h-96 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (missing || !patient || !repository) {
    return (
      <div className="container flex min-h-[60dvh] max-w-lg items-center justify-center py-12">
        <div className="w-full rounded-2xl border border-border/75 bg-card p-7 text-center shadow-soft">
          <LogoMark size={44} className="mx-auto rounded-xl" />
          <h1 className="mt-4 text-lg font-semibold">{tErrors("notFound")}</h1>
          <p className="mt-2 text-[12px] leading-6 text-muted-foreground">
            {tErrors("forbidden")}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <Button asChild variant="outline">
              <Link href="/">{tCommon("back")}</Link>
            </Button>
            <Button asChild>
              <Link href="/dashboard">{tCommon("dashboard")}</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <BatchWorkspace
      patient={patient}
      repository={repository}
      initialMode={initialMode}
    />
  );
}
