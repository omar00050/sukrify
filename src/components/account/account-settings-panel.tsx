"use client";

import { useEffect, useState } from "react";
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
import { SecuritySettings } from "@/components/account/security-settings";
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

type DeleteMode = "loading" | "email" | "password" | "unavailable" | null;

export function AccountSettingsPanel({
  email,
  name,
  emailEnabled,
  googleEnabled,
  hasGoogle,
  hasPassword,
  googleNotice,
}: {
  email: string;
  name: string | null;
  emailEnabled: boolean;
  googleEnabled: boolean;
  hasGoogle: boolean;
  hasPassword: boolean;
  googleNotice?: string | null;
}) {
  const locale = useLocale();
  const t = useTranslations("AccountSettings");
  const common = useTranslations("Common");
  const [exporting, setExporting] = useState<"json" | "csv" | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteMode, setDeleteMode] = useState<DeleteMode>(null);
  const [deleteCode, setDeleteCode] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(
      () => setResendCooldown((value) => Math.max(0, value - 1)),
      1000,
    );
    return () => clearInterval(timer);
  }, [resendCooldown]);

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

  async function requestDeletionCode(): Promise<void> {
    setResending(true);
    setDeleteError("");
    try {
      const response = await fetch("/api/account/delete-request", { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as { mode?: string };
      if (response.ok && data.mode === "email") {
        setDeleteMode("email");
        setResendCooldown(60);
        return;
      }
      if (response.ok && data.mode === "password") {
        setDeleteMode(hasPassword ? "password" : "unavailable");
        return;
      }
      const retryAfter = Number(response.headers.get("retry-after") ?? 0);
      if (response.status === 429 && retryAfter > 0) {
        setDeleteMode("email");
        setResendCooldown(retryAfter);
        return;
      }
      setDeleteMode(hasPassword ? "password" : "unavailable");
    } catch {
      setDeleteMode(hasPassword ? "password" : "unavailable");
    } finally {
      setResending(false);
    }
  }

  function openDeleteDialog() {
    setDeleteOpen(true);
    setDeleteMode("loading");
    setDeleteCode("");
    setDeletePassword("");
    setConfirmEmail("");
    setDeleteError("");
    void requestDeletionCode();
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
        body: JSON.stringify(
          deleteMode === "email" ? { otp: deleteCode } : { password: deletePassword },
        ),
      });
      if (response.status === 403) {
        setDeleteError(t("wrongPassword"));
        return;
      }
      if (response.status === 400) {
        setDeleteError(t("invalidCode"));
        return;
      }
      if (response.status === 410) {
        setDeleteError(t("codeExpired"));
        return;
      }
      if (response.status === 429) {
        setDeleteError(t("tooManyAttempts"));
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
      setDeleteMode(null);
      setConfirmEmail("");
      setDeleteCode("");
      setDeletePassword("");
      setDeleteError("");
    }
  }

  function handleDeleteOpenChange(open: boolean) {
    if (!open && deleting) return;
    if (!open && (confirmEmail.trim() !== "" || deleteCode !== "" || deletePassword !== "")) {
      setDiscardOpen(true);
      return;
    }
    resetDeleteDialog(open);
  }

  const dirtyDeleteFields =
    confirmEmail.trim() !== "" || deleteCode !== "" || deletePassword !== "";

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

        <SecuritySettings
          emailEnabled={emailEnabled}
          googleEnabled={googleEnabled}
          hasGoogle={hasGoogle}
          hasPassword={hasPassword}
          googleNotice={googleNotice}
        />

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
            onClick={openDeleteDialog}
          >
            <Trash2 />
            {t("deleteButton")}
          </Button>
        </section>
      </div>

      <Dialog open={deleteOpen} onOpenChange={handleDeleteOpenChange}>
        <DialogContent className="sm:max-w-md" guarded={deleting || dirtyDeleteFields}>
          <DialogHeader>
            <DialogTitle>{t("deleteTitle")}</DialogTitle>
            <DialogDescription>{t("deleteDesc")}</DialogDescription>
          </DialogHeader>

          {deleteMode === "loading" ? (
            <div className="flex items-center justify-center py-8 text-muted-foreground">
              <Spinner />
            </div>
          ) : deleteMode === "unavailable" ? (
            <div className="space-y-4">
              <p className="rounded-lg bg-destructive/5 px-3 py-2 text-[12px] leading-6 text-destructive">
                {t("deleteUnavailable")}
              </p>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => resetDeleteDialog(false)}>
                  {common("cancel")}
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={deleteAccount} className="space-y-4">
              <div className="rounded-xl border border-primary/15 bg-primary-soft/45 px-3.5 py-3">
                <p className="text-[11px] leading-5 text-primary">{t("deleteDownloadFirst")}</p>
                <div className="mt-2 flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8"
                    onClick={() => void downloadExport("json")}
                    disabled={exporting !== null}
                  >
                    {exporting === "json" ? <Spinner /> : <FileJson className="h-3.5 w-3.5" />}
                    {t("exportJson")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8"
                    onClick={() => void downloadExport("csv")}
                    disabled={exporting !== null}
                  >
                    {exporting === "csv" ? <Spinner /> : <FileSpreadsheet className="h-3.5 w-3.5" />}
                    {t("exportCsv")}
                  </Button>
                </div>
              </div>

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

              {deleteMode === "email" ? (
                <div className="space-y-2">
                  <Label htmlFor="delete-code">{t("deleteOtpLabel")}</Label>
                  <Input
                    id="delete-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="\d{6}"
                    maxLength={6}
                    dir="ltr"
                    className="text-center text-lg tracking-[0.5em]"
                    value={deleteCode}
                    onChange={(event) =>
                      setDeleteCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    required
                  />
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>
                      {t("codeSentTo", { email })}
                    </span>
                    <button
                      type="button"
                      className="font-medium text-primary underline-offset-4 hover:underline disabled:opacity-60"
                      onClick={() => void requestDeletionCode()}
                      disabled={resending || resendCooldown > 0}
                    >
                      {resendCooldown > 0
                        ? t("resendWait", { seconds: resendCooldown })
                        : t("resendCode")}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="delete-password">{t("password")}</Label>
                  <Input
                    id="delete-password"
                    type="password"
                    dir="ltr"
                    value={deletePassword}
                    onChange={(event) => setDeletePassword(event.target.value)}
                    autoComplete="current-password"
                    required
                  />
                </div>
              )}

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
                    confirmEmail.trim().toLowerCase() !== email.toLowerCase() ||
                    (deleteMode === "email" ? deleteCode.length !== 6 : !deletePassword)
                  }
                >
                  {deleting ? <Spinner /> : <Trash2 />}
                  {deleting ? t("deleting") : t("confirmDelete")}
                </Button>
              </DialogFooter>
            </form>
          )}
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
