"use client";

import { useCallback, useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  Copy,
  Download,
  LockKeyhole,
  QrCode,
  RefreshCw,
  Share2,
  Trash2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import type { ContributorSummary, OwnerPatient } from "@/types/domain";
import type { DataRepository } from "@/lib/data/repository";
import {
  fetchContributors,
  regenerateContributionCode,
  removeContributor,
} from "@/lib/data/external";
import { formatDate, type AppLocale } from "@/lib/dates";
import { useErrorMessage } from "@/hooks/use-error-message";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  }
}

export function ContributorAccessSection({
  active,
  patient,
  repository,
  onPatientChange,
}: {
  active: boolean;
  patient: OwnerPatient;
  repository: DataRepository;
  onPatientChange: (patient: OwnerPatient) => void;
}) {
  const t = useTranslations("Contributors");
  const tCommon = useTranslations("Common");
  const locale = useLocale() as AppLocale;
  const getErrorMessage = useErrorMessage();
  const isLocal = repository.mode === "local";

  const [contributors, setContributors] = useState<ContributorSummary[] | null>(null);
  const [listError, setListError] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [toggleBusy, setToggleBusy] = useState(false);
  const [regenerateOpen, setRegenerateOpen] = useState(false);
  const [regenerateBusy, setRegenerateBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<ContributorSummary | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);

  const code = patient.contributionCode;
  const link =
    typeof window !== "undefined" && code
      ? `${window.location.origin}/${locale}/contribute/${code}`
      : "";

  const load = useCallback(async () => {
    if (repository.mode !== "remote") return;
    try {
      setListError(false);
      setContributors(await fetchContributors(patient.id));
    } catch {
      setListError(true);
    }
  }, [patient.id, repository.mode]);

  useEffect(() => {
    if (active && repository.mode === "remote") void load();
  }, [active, load, repository.mode]);

  useEffect(() => {
    if (!active || !code) {
      setQr(null);
      return;
    }
    let mounted = true;
    void import("qrcode").then(async (QRCode) => {
      const dataUrl = await QRCode.toDataURL(link, {
        width: 480,
        margin: 1,
        errorCorrectionLevel: "M",
        color: { dark: "#0F1E1B", light: "#FFFFFF" },
      });
      if (mounted) setQr(dataUrl);
    });
    return () => {
      mounted = false;
    };
  }, [active, code, link]);

  async function copyCode() {
    if (!code) return;
    const copied = await copyText(code);
    if (copied) toast.success(t("codeCopied"));
    else toast.error(tCommon("error"));
  }

  async function copyLink() {
    if (!link) return;
    const copied = await copyText(link);
    if (copied) toast.success(t("linkCopied"));
    else toast.error(tCommon("error"));
  }

  function downloadQr() {
    if (!qr) return;
    const anchor = document.createElement("a");
    anchor.href = qr;
    anchor.download = `sukrify-contribute-${patient.displayName
      .replace(/[^a-zA-Z0-9\u0600-\u06FF-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase() || "patient"}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    toast.success(t("qrSaved"));
  }

  async function share() {
    if (!link) return;
    const nav = navigator as Navigator & {
      share?: (data: { title?: string; text?: string; url?: string }) => Promise<void>;
    };
    if (nav.share) {
      try {
        await nav.share({ title: t("shareTitle"), text: t("shareText"), url: link });
        return;
      } catch {
        // Fall back to copying the link.
      }
    }
    await copyLink();
  }

  async function toggleContributions(next: boolean) {
    setToggleBusy(true);
    try {
      const summary = await repository.updatePatient(patient.id, {
        contributionsEnabled: next,
      });
      onPatientChange({ ...patient, ...summary, readings: patient.readings });
      toast.success(next ? t("enabledToast") : t("disabledToast"));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setToggleBusy(false);
    }
  }

  async function regenerate() {
    setRegenerateBusy(true);
    try {
      const newCode = await regenerateContributionCode(patient.id);
      onPatientChange({ ...patient, contributionCode: newCode });
      toast.success(t("codeRegeneratedToast"));
      setRegenerateOpen(false);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setRegenerateBusy(false);
    }
  }

  async function remove() {
    if (!removeTarget) return;
    setRemoveBusy(true);
    try {
      await removeContributor(patient.id, removeTarget.id);
      toast.success(t("removedToast"));
      setRemoveTarget(null);
      void load();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setRemoveBusy(false);
    }
  }

  if (isLocal) {
    return (
      <section className="rounded-xl border border-border/75 p-4">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <LockKeyhole className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold">{t("title")}</h3>
            <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
              {t("localNote")}
            </p>
            <Button asChild size="sm" variant="outline" className="mt-3">
              <Link href="/signup">{t("createAccountCta")}</Link>
            </Button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-border/75 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">{t("title")}</h3>
          <p className="mt-0.5 text-[11px] leading-5 text-muted-foreground">
            {t("desc")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-medium text-muted-foreground">
            {t("contributionsEnabled")}
          </span>
          <Switch
            checked={patient.contributionsEnabled}
            onCheckedChange={toggleContributions}
            disabled={toggleBusy}
            aria-label={t("contributionsEnabled")}
          />
        </div>
      </div>

      {code ? (
        <div className="mt-4 flex flex-col gap-4 rounded-xl border border-border/70 bg-muted/20 p-3 sm:flex-row sm:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
              {t("codeLabel")}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span
                dir="ltr"
                className="rounded-lg border border-border bg-card px-3 py-1.5 font-mono text-lg font-semibold tracking-[0.28em]"
              >
                {code}
              </span>
              <Button size="icon-sm" variant="outline" onClick={copyCode} aria-label={t("copyCode")}>
                <Copy className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setRegenerateOpen(true)}
                className="gap-1.5"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {t("regenerate")}
              </Button>
            </div>
            <p className="text-[10px] leading-4 text-muted-foreground">{t("codeHint")}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" onClick={copyLink} className="gap-1.5">
                <Copy className="h-3.5 w-3.5" />
                {t("copyLink")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void share()}
                className="gap-1.5"
              >
                <Share2 className="h-3.5 w-3.5" />
                {t("share")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={downloadQr}
                disabled={!qr}
                className="gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                {t("downloadQr")}
              </Button>
            </div>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <div className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-xl border border-border/70 bg-white">
              {qr ? (
                <img src={qr} alt={t("qrAlt")} width={128} height={128} className="h-32 w-32" />
              ) : (
                <Spinner />
              )}
            </div>
            <span className="inline-flex items-center gap-1 text-[9px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              <QrCode className="h-3 w-3" />
              /contribute
            </span>
          </div>
        </div>
      ) : (
        <p className="mt-3 rounded-lg bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
          {t("codeMissing")}
        </p>
      )}

      {!patient.contributionsEnabled ? (
        <p className="mt-3 rounded-lg border border-status-high/20 bg-status-highSoft/60 px-3 py-2 text-[11px] leading-5 text-status-high">
          {t("disabledNote")}
        </p>
      ) : null}

      <div className="mt-4 border-t border-border/60 pt-3">
        <div className="flex items-center gap-2">
          <UserPlus className="h-3.5 w-3.5 text-primary" />
          <h4 className="text-[12px] font-semibold">{t("listTitle")}</h4>
          {contributors ? <Badge variant="secondary">{contributors.length}</Badge> : null}
        </div>
        {listError ? (
          <p className="mt-2 text-[11px] text-muted-foreground">{tCommon("error")}</p>
        ) : contributors === null ? (
          <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
            <Spinner /> {tCommon("loading")}
          </div>
        ) : contributors.length === 0 ? (
          <p className="mt-2 rounded-lg bg-muted/35 px-3 py-2 text-[11px] text-muted-foreground">
            {t("emptyList")}
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {contributors.map((contributor) => (
              <li
                key={contributor.id}
                className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted/20 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p dir="auto" className="truncate text-[12px] font-medium">
                    {contributor.name}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {t("joinedOn", {
                      date: formatDate(contributor.joinedAt, locale, patient.timezone),
                    })}
                    {" · "}
                    {t("readingsAdded", { count: contributor.readingsAdded })}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={t("removeContributor")}
                  onClick={() => setRemoveTarget(contributor)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={regenerateOpen}
        onOpenChange={(next) => {
          if (!regenerateBusy) setRegenerateOpen(next);
        }}
        title={t("regenerateTitle")}
        description={t("regenerateDesc")}
        confirmLabel={t("regenerate")}
        onConfirm={regenerate}
        pending={regenerateBusy}
      />
      <ConfirmDialog
        open={Boolean(removeTarget)}
        onOpenChange={(next) => {
          if (!removeBusy) setRemoveTarget(null);
        }}
        title={t("removeTitle", { name: removeTarget?.name ?? "" })}
        description={t("removeDesc")}
        confirmLabel={t("removeContributor")}
        onConfirm={remove}
        pending={removeBusy}
      />
    </section>
  );
}
