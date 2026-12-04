"use client";

import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { signOut } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import {
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  ShieldCheck,
  Trash2,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import {
  clearUserPageCaches,
  schedulePageCacheClearAfterNavigation,
} from "@/lib/client-cache";
import { NotificationSettings } from "@/components/notifications/notification-settings";
import { OcrSharingSettings } from "@/components/account/ocr-sharing-settings";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";

export function AccountSettingsPanel({
  email,
  name,
}: {
  email: string;
  name: string | null;
}) {
  const locale = useLocale();
  const t = useTranslations("AccountSettings");
  const common = useTranslations("Common");
  const [exporting, setExporting] = useState<"json" | "csv" | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [password, setPassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

  async function downloadExport(format: "json" | "csv") {
    if (exporting) return;
    setExporting(format);
    try {
      const response = await fetch(`/api/account/export?format=${format}`);
      if (!response.ok) throw new Error("export failed");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `sukrify-export-${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(t("exportTitle"));
    } catch {
      toast.error(t("exportError"));
    } finally {
      setExporting(null);
    }
  }

  async function deleteAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (deleting) return;
    if (confirmEmail.trim().toLowerCase() !== email.toLowerCase()) {
      setDeleteError(t("emailMismatch"));
      return;
    }
    setDeleting(true);
    setDeleteError("");
    try {
      const response = await fetch("/api/account", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (response.status === 403) {
        setDeleteError(t("wrongPassword"));
        return;
      }
      if (!response.ok) throw new Error("delete failed");
      schedulePageCacheClearAfterNavigation();
      await clearUserPageCaches();
      toast.success(t("deleted"));
      await signOut({ callbackUrl: `/${locale}` });
    } catch {
      setDeleteError(t("deleteError"));
    } finally {
      setDeleting(false);
    }
  }

  function resetDeleteDialog(open: boolean) {
    if (!open && deleting) return;
    setDeleteOpen(open);
    if (!open) {
      setConfirmEmail("");
      setPassword("");
      setDeleteError("");
    }
  }

  function handleDeleteOpenChange(open: boolean) {
    if (!open && deleting) return;
    if (!open && (confirmEmail.trim() !== "" || password !== "")) {
      setDiscardOpen(true);
      return;
    }
    resetDeleteDialog(open);
  }

  return (
    <div className="container max-w-3xl py-8 sm:py-10">
      <div>
        <h1 className="text-2xl font-bold tracking-[-0.035em] sm:text-3xl">{t("title")}</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      <div className="mt-7 space-y-4">
        <section className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <UserRound className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold">{t("account")}</h2>
              <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
                {name ? `${name} · ` : ""}
                <span dir="ltr">{email}</span>
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <Download className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold">{t("exportTitle")}</h2>
              <p className="mt-1 max-w-xl text-[12px] leading-6 text-muted-foreground">
                {t("exportDesc")}
              </p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void downloadExport("json")}
                  disabled={exporting !== null}
                >
                  {exporting === "json" ? <Spinner /> : <FileJson />}
                  {exporting === "json" ? t("exporting") : t("exportJson")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void downloadExport("csv")}
                  disabled={exporting !== null}
                >
                  {exporting === "csv" ? <Spinner /> : <FileSpreadsheet />}
                  {exporting === "csv" ? t("exporting") : t("exportCsv")}
                </Button>
              </div>
            </div>
          </div>
        </section>

        <NotificationSettings />

        <OcrSharingSettings />

        <section className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold">{t("privacyTitle")}</h2>
              <p className="mt-1 max-w-xl text-[12px] leading-6 text-muted-foreground">
                {t("privacyDesc")}
              </p>
              <div className="mt-3 flex flex-wrap gap-4 text-[12px] font-medium text-primary">
                <Link href="/privacy" className="inline-flex items-center gap-1 hover:underline">
                  {t("privacyLink")}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
                <Link href="/terms" className="inline-flex items-center gap-1 hover:underline">
                  {t("termsLink")}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-destructive/20 bg-destructive/[0.025] p-5">
          <h2 className="text-sm font-semibold text-destructive">{t("dangerTitle")}</h2>
          <p className="mt-1 max-w-xl text-[12px] leading-6 text-muted-foreground">
            {t("dangerDesc")}
          </p>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="mt-4"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 />
            {t("deleteButton")}
          </Button>
        </section>
      </div>

      <Dialog open={deleteOpen} onOpenChange={handleDeleteOpenChange}>
        <DialogContent className="sm:max-w-md"
          guarded={deleting || confirmEmail.trim() !== "" || password !== ""}
        >
          <DialogHeader>
            <DialogTitle>{t("deleteTitle")}</DialogTitle>
            <DialogDescription>{t("deleteDesc")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={deleteAccount} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="delete-email">{t("confirmEmail")}</Label>
              <Input
                id="delete-email"
                type="email"
                dir="ltr"
                value={confirmEmail}
                onChange={(event) => setConfirmEmail(event.target.value)}
                autoComplete="off"
                placeholder={email}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="delete-password">{t("password")}</Label>
              <Input
                id="delete-password"
                type="password"
                dir="ltr"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </div>
            {deleteError ? (
              <p role="alert" className="rounded-lg bg-destructive/5 px-3 py-2 text-[12px] text-destructive">
                {deleteError}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => handleDeleteOpenChange(false)}
                disabled={deleting}
              >
                {common("cancel")}
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={
                  deleting ||
                  !password ||
                  confirmEmail.trim().toLowerCase() !== email.toLowerCase()
                }
              >
                {deleting ? <Spinner /> : <Trash2 />}
                {deleting ? t("deleting") : t("confirmDelete")}
              </Button>
            </DialogFooter>
          </form>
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
          resetDeleteDialog(false);
        }}
      />
    </div>
  );
}
