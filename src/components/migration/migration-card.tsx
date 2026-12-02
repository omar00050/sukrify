"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, DatabaseBackup, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useErrorMessage } from "@/hooks/use-error-message";
import { DataError } from "@/lib/data/errors";
import {
  clearLocalData,
  getLocalDataCounts,
} from "@/lib/data/local-store";
import type { LocalStoreSnapshot } from "@/types/domain";

interface MigrationSummary {
  patientsCreated: number;
  patientsMatched: number;
  readingsCreated: number;
  duplicatesSkipped: number;
}

export function MigrationCard({ onMigrated }: { onMigrated: () => void }) {
  const t = useTranslations("Migration");
  const tCommon = useTranslations("Common");
  const getErrorMessage = useErrorMessage();
  const [snapshot, setSnapshot] = useState<LocalStoreSnapshot | null>(null);
  const [counts, setCounts] = useState({ patients: 0, readings: 0 });
  const [visible, setVisible] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [summary, setSummary] = useState<MigrationSummary | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    const local = getLocalDataCounts();
    if (local.readings > 0 || local.patients > 0) {
      setSnapshot(local.snapshot);
      setCounts({ patients: local.patients, readings: local.readings });
      setVisible(true);
    }
  }, []);

  if (!visible || counts.patients === 0) return null;

  async function migrate() {
    if (!snapshot) return;
    setMigrating(true);
    try {
      const response = await fetch("/api/migrate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(snapshot),
      });
      if (!response.ok) {
        let code = "internal_error";
        try {
          const data = (await response.json()) as { error?: string };
          code = data.error ?? code;
        } catch {
          // Keep the generic error.
        }
        throw new DataError(code, response.status);
      }
      const data = (await response.json()) as { summary: MigrationSummary };
      setSummary(data.summary);
      onMigrated();
      toast.success(t("successTitle"));
    } catch (error) {
      toast.error(getErrorMessage(error) || t("error"));
    } finally {
      setMigrating(false);
    }
  }

  function removeLocal() {
    clearLocalData();
    setCounts({ patients: 0, readings: 0 });
    setVisible(false);
    setConfirmRemove(false);
    toast.success(tCommon("done"));
  }

  if (summary) {
    return (
      <section className="rounded-2xl border border-primary/20 bg-primary-soft/45 p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold">{t("successTitle")}</h2>
            <p className="mt-1 text-[13px] leading-6 text-muted-foreground">
              {t("successStats", {
                patients: summary.patientsCreated + summary.patientsMatched,
                readings: summary.readingsCreated,
                duplicates: summary.duplicatesSkipped,
              })}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setConfirmRemove(true)}>
                {t("removeLocal")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setVisible(false)}>
                {t("keepLocal")}
              </Button>
            </div>
          </div>
        </div>
        <Dialog open={confirmRemove} onOpenChange={setConfirmRemove}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("removeConfirm")}</DialogTitle>
              <DialogDescription>{t("removeConfirmDesc")}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setConfirmRemove(false)}>
                {tCommon("cancel")}
              </Button>
              <Button variant="destructive" onClick={removeLocal}>
                {tCommon("delete")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-primary/20 bg-card p-5 shadow-soft">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <DatabaseBackup className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">{t("title")}</h2>
          <p className="mt-1 max-w-2xl text-[13px] leading-6 text-muted-foreground">{t("desc")}</p>
          <p className="mt-2 text-xs font-medium text-foreground">
            {t("detected", {
              patients: counts.patients,
              readings: counts.readings,
            })}
          </p>
          <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{t("duplicatesNote")}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={migrate} disabled={migrating}>
              {migrating ? <Spinner /> : null}
              {migrating ? t("migrating") : t("migrateNow")}
              {!migrating ? <ArrowLeft className="ltr:rotate-180" /> : null}
            </Button>
            <Button variant="ghost" onClick={() => setVisible(false)} disabled={migrating}>
              {t("later")}
            </Button>
          </div>
          <p className="mt-3 text-[11px] leading-5 text-muted-foreground">{t("accountBenefit")}</p>
        </div>
      </div>
    </section>
  );
}
