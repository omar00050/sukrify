"use client";

import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Copy, Download, LockKeyhole, QrCode, Share2 } from "lucide-react";
import { toast } from "sonner";
import type { PatientSummary } from "@/types/domain";
import type { DataRepository } from "@/lib/data/repository";
import { useErrorMessage } from "@/hooks/use-error-message";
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

export function ShareDialog({
  open,
  onOpenChange,
  patient,
  repository,
  onUpdated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient: PatientSummary;
  repository: DataRepository;
  onUpdated: (patient: PatientSummary) => void;
}) {
  const locale = useLocale();
  const t = useTranslations("Share");
  const tCommon = useTranslations("Common");
  const getErrorMessage = useErrorMessage();
  const [qr, setQr] = useState<string | null>(null);
  const [makingPublic, setMakingPublic] = useState(false);
  const isLocal = repository.mode === "local";
  const link =
    typeof window !== "undefined"
      ? `${window.location.origin}/${locale}/profile/${patient.id}`
      : "";

  useEffect(() => {
    if (!open || isLocal || !patient.isPublic) {
      setQr(null);
      return;
    }
    let active = true;
    void import("qrcode").then(async (QRCode) => {
      const dataUrl = await QRCode.toDataURL(link, {
        width: 640,
        margin: 2,
        errorCorrectionLevel: "M",
        color: { dark: "#0F1E1B", light: "#FFFFFF" },
      });
      if (active) setQr(dataUrl);
    });
    return () => {
      active = false;
    };
  }, [open, isLocal, patient.isPublic, link]);

  async function copyLink() {
    const copied = await copyText(link);
    if (copied) toast.success(t("linkCopied"));
    else toast.error(tCommon("error"));
  }

  async function makePublic() {
    setMakingPublic(true);
    try {
      const updated = await repository.updatePatient(patient.id, { isPublic: true });
      onUpdated(updated);
      toast.success(t("nowPublic"));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setMakingPublic(false);
    }
  }

  function downloadQr() {
    if (!qr) return;
    const anchor = document.createElement("a");
    anchor.href = qr;
    anchor.download = `sukrify-${patient.displayName
      .replace(/[^a-zA-Z0-9\u0600-\u06FF-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase() || "profile"}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    toast.success(t("qrSaved"));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Share2 className="h-5 w-5 text-primary" />
            {isLocal ? t("localTitle") : t("title")}
          </DialogTitle>
          <DialogDescription>{isLocal ? t("localDesc") : t("desc")}</DialogDescription>
        </DialogHeader>

        {isLocal ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-border/70 bg-muted/35 p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                  <LockKeyhole className="h-4 w-4" />
                </span>
                <p className="text-[12px] leading-6 text-muted-foreground">{t("localDesc")}</p>
              </div>
            </div>
            <DialogFooter>
              <Button asChild className="w-full">
                <Link href="/signup">{t("createAccount")}</Link>
              </Button>
            </DialogFooter>
          </div>
        ) : !patient.isPublic ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-status-high/20 bg-status-highSoft/60 p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-card text-status-high">
                  <LockKeyhole className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold">{t("makePublicTitle")}</p>
                  <p className="mt-1 text-[12px] leading-5 text-muted-foreground">
                    {t("makePublicDesc")}
                  </p>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                {tCommon("cancel")}
              </Button>
              <Button onClick={makePublic} disabled={makingPublic}>
                {makingPublic ? <Spinner /> : null}
                {t("goPublic")}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col items-center rounded-2xl border border-border/70 bg-white p-4">
              {qr ? (
                <img
                  src={qr}
                  alt={t("qrTitle")}
                  width={224}
                  height={224}
                  className="h-56 w-56 rounded-lg"
                />
              ) : (
                <div className="flex h-56 w-56 items-center justify-center">
                  <Spinner label={tCommon("loading")} />
                </div>
              )}
              <div className="mt-3 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500">
                <QrCode className="h-3.5 w-3.5" />
                Sukrify
              </div>
            </div>

            <div className="rounded-xl border border-border/75 bg-muted/35 p-2">
              <div className="flex items-center gap-2">
                <p
                  dir="ltr"
                  className="min-w-0 flex-1 truncate px-1.5 text-[11px] text-muted-foreground"
                >
                  {link}
                </p>
                <Button variant="outline" size="sm" onClick={copyLink} className="shrink-0 bg-card">
                  <Copy />
                  {t("copyLink")}
                </Button>
              </div>
            </div>

            <p className="rounded-lg bg-muted/45 px-3 py-2 text-[10px] leading-5 text-muted-foreground">
              {t("publicWarning")}
            </p>

            <DialogFooter className="sm:justify-between">
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                {tCommon("close")}
              </Button>
              <Button onClick={downloadQr} disabled={!qr}>
                <Download />
                {t("downloadQr")}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
