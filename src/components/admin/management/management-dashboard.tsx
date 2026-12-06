"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  BadgeCheck,
  ChevronDown,
  ChevronUp,
  KeyRound,
  MailWarning,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface ProfileRow {
  id: string;
  createdAt: string;
  readings: number;
  contributors: number;
  pending: number;
  isPublic: boolean;
}

interface AccountRow {
  id: string;
  email: string;
  name: string | null;
  hasPassword: boolean;
  hasGoogle: boolean;
  emailVerified: boolean;
  suspended: boolean;
  suspensionReason: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  profilesCount: number;
  readingsTotal: number;
  contributorsTotal: number;
  contributesTo: number;
  profiles: ProfileRow[];
}

interface Totals {
  accounts: number;
  verified: number;
  unverified: number;
  suspended: number;
  profiles: number;
  readings: number;
  contributors: number;
  anonymousProfiles: number;
}

interface AccountsResponse {
  accounts: AccountRow[];
  page: number;
  pageCount: number;
  totalRows: number;
  totals: Totals;
}

interface AuditEntry {
  id: string;
  adminEmail: string;
  action: string;
  reason: string | null;
  targetEmail: string | null;
  emailSent: boolean;
  createdAt: string;
}

type DialogState =
  | { kind: "suspend"; account: AccountRow }
  | { kind: "unsuspend"; account: AccountRow }
  | { kind: "verify"; account: AccountRow }
  | { kind: "resend"; account: AccountRow }
  | { kind: "reset"; account: AccountRow }
  | { kind: "delete"; account: AccountRow }
  | null;

const SORT_OPTIONS = [
  "createdAt",
  "lastSignInAt",
  "email",
  "name",
  "profiles",
  "readings",
  "contributors",
  "contributesTo",
] as const;

const REASON_OPTIONS = ["abuse", "owner_request", "suspicious", "other"] as const;

export function ManagementDashboard({ emailEnabled }: { emailEnabled: boolean }) {
  const t = useTranslations("AdminManagement");
  const common = useTranslations("Common");
  const locale = useLocale();
  const [data, setData] = useState<AccountsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<string>("createdAt");
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);

  const [dialog, setDialog] = useState<DialogState>(null);
  const [notify, setNotify] = useState(true);
  const [reasonCode, setReasonCode] = useState<(typeof REASON_OPTIONS)[number]>("abuse");
  const [reasonText, setReasonText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [deleteOtp, setDeleteOtp] = useState("");
  const [deleteOtpSent, setDeleteOtpSent] = useState(false);
  const [deleteOtpCooldown, setDeleteOtpCooldown] = useState(0);
  const [deleteEmailConfirm, setDeleteEmailConfirm] = useState("");
  const [testEmailRunning, setTestEmailRunning] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState<{ ok: boolean; error: string | null } | null>(null);

  const numberFormat = useMemo(
    () => new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US"),
    [locale],
  );
  const dateFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", {
        dateStyle: "short",
        timeStyle: "short",
      }),
    [locale],
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const params = new URLSearchParams({
        query,
        sort,
        dir,
        page: String(page),
      });
      const response = await fetch(`/api/admin/accounts?${params.toString()}`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error("failed");
      const payload = (await response.json()) as AccountsResponse;
      setData(payload);
      setPage(payload.page);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [query, sort, dir, page]);

  const loadAudit = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/audit", { cache: "no-store" });
      if (!response.ok) return;
      const payload = (await response.json()) as { logs: AuditEntry[] };
      setAudit(payload.logs);
    } catch {
      // The audit log is secondary; the table still works.
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

  useEffect(() => {
    if (deleteOtpCooldown <= 0) return;
    const timer = setInterval(
      () => setDeleteOtpCooldown((value) => Math.max(0, value - 1)),
      1000,
    );
    return () => clearInterval(timer);
  }, [deleteOtpCooldown]);

  function openDialog(next: DialogState) {
    setDialog(next);
    setNotify(true);
    setReasonCode("abuse");
    setReasonText("");
    setDialogError(null);
    setDeleteOtp("");
    setDeleteEmailConfirm("");
    setDeleteOtpSent(false);
    if (next?.kind === "delete" && emailEnabled) {
      void sendDeleteOtp(next.account.id);
    }
  }

  async function sendDeleteOtp(accountId: string) {
    try {
      const response = await fetch(`/api/admin/accounts/${accountId}/delete-request`, {
        method: "POST",
      });
      if (response.ok) {
        setDeleteOtpSent(true);
        setDeleteOtpCooldown(60);
        return;
      }
      const retryAfter = Number(response.headers.get("retry-after") ?? 0);
      if (response.status === 429 && retryAfter > 0) {
        setDeleteOtpSent(true);
        setDeleteOtpCooldown(retryAfter);
        return;
      }
      setDialogError(t("otpSendFailed"));
    } catch {
      setDialogError(t("otpSendFailed"));
    }
  }

  async function submitAction() {
    if (!dialog || submitting) return;
    setSubmitting(true);
    setDialogError(null);
    try {
      let response: Response;
      if (dialog.kind === "delete") {
        response = await fetch(`/api/admin/accounts/${dialog.account.id}`, {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            confirmEmail: deleteEmailConfirm,
            otp: deleteOtp,
            notify,
          }),
        });
      } else {
        const body: Record<string, unknown> = { action: dialog.kind === "verify" ? "manual_verify" : dialog.kind === "resend" ? "resend_verification" : dialog.kind === "reset" ? "password_reset" : dialog.kind };
        if (dialog.kind !== "reset") body.notify = notify;
        if (dialog.kind === "suspend") {
          body.reasonCode = reasonCode;
          body.reasonText = reasonText.trim() || undefined;
        }
        response = await fetch(`/api/admin/accounts/${dialog.account.id}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
      }
      if (!response.ok) {
        if (response.status === 400) setDialogError(t("codeInvalid"));
        else if (response.status === 410) setDialogError(t("codeExpired"));
        else if (response.status === 429) setDialogError(t("tooManyAttempts"));
        else setDialogError(t("actionFailed"));
        return;
      }
      const result = (await response.json().catch(() => ({}))) as { emailSent?: boolean };
      toast.success(t("actionDone"));
      if (notify && result.emailSent === false && dialog.kind !== "delete") {
        toast.message(t("emailNotSentNote"));
      }
      setDialog(null);
      await Promise.all([loadData(), loadAudit()]);
    } catch {
      setDialogError(t("actionFailed"));
    } finally {
      setSubmitting(false);
    }
  }

  async function sendTestEmail() {
    if (testEmailRunning) return;
    setTestEmailRunning(true);
    setTestEmailResult(null);
    try {
      const response = await fetch("/api/admin/test-email", { method: "POST" });
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string | null;
      };
      if (response.ok) {
        setTestEmailResult({ ok: Boolean(payload.ok), error: payload.error ?? null });
      } else {
        setTestEmailResult({
          ok: false,
          error: payload.error ?? `HTTP ${response.status}`,
        });
      }
      await loadAudit();
    } catch {
      setTestEmailResult({ ok: false, error: t("actionFailed") });
    } finally {
      setTestEmailRunning(false);
    }
  }

  const totals = data?.totals;
  const rows = data?.accounts ?? [];
  const colCount = 11;

  const actionLabel = (action: string): string => {
    const known = [
      "suspend",
      "unsuspend",
      "resend_verification",
      "manual_verify",
      "password_reset",
      "delete",
      "test_email",
    ];
    return known.includes(action) ? t(`auditAction_${action}`) : action;
  };

  return (
    <div className="space-y-4">
      {totals ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <TotalCard
            label={t("accounts")}
            value={numberFormat.format(totals.accounts)}
            detail={`${t("verified")} ${numberFormat.format(totals.verified)} · ${t("unverified")} ${numberFormat.format(totals.unverified)} · ${t("suspended")} ${numberFormat.format(totals.suspended)}`}
          />
          <TotalCard label={t("profiles")} value={numberFormat.format(totals.profiles)} />
          <TotalCard
            label={t("anonymousProfiles")}
            value={numberFormat.format(totals.anonymousProfiles)}
          />
          <TotalCard
            label={t("readingsContributors")}
            value={`${numberFormat.format(totals.readings)} · ${numberFormat.format(totals.contributors)}`}
          />
        </div>
      ) : null}

      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-sm font-semibold">{t("accountsTitle")}</h2>
            <p className="text-[11px] text-muted-foreground">{t("accountsDesc")}</p>
          </div>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setPage(1);
              setQuery(queryInput.trim());
            }}
          >
            <label className="space-y-1 text-[10px] font-medium text-muted-foreground">
              <span className="block">{t("searchPlaceholder")}</span>
              <span className="relative block">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  value={queryInput}
                  onChange={(event) => setQueryInput(event.target.value)}
                  className="h-9 w-52 ps-8 text-[12px]"
                  placeholder={t("searchPlaceholder")}
                />
              </span>
            </label>
            <label className="space-y-1 text-[10px] font-medium text-muted-foreground">
              <span className="block">{t("sortBy")}</span>
              <select
                value={sort}
                onChange={(event) => {
                  setSort(event.target.value);
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-input bg-background px-2 text-[12px] text-foreground"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {t(`sort_${option}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-[10px] font-medium text-muted-foreground">
              <span className="block">{t("direction")}</span>
              <select
                value={dir}
                onChange={(event) => {
                  setDir(event.target.value === "asc" ? "asc" : "desc");
                  setPage(1);
                }}
                className="h-9 rounded-lg border border-input bg-background px-2 text-[12px] text-foreground"
              >
                <option value="desc">{t("descending")}</option>
                <option value="asc">{t("ascending")}</option>
              </select>
            </label>
            <Button type="submit" size="sm" className="h-9">
              <Search />
              {t("searchButton")}
            </Button>
          </form>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[980px] text-start text-[12px]">
            <thead>
              <tr className="border-b border-border/60 text-[10px] uppercase tracking-wide text-muted-foreground">
                <th className="w-8 px-1 py-2" aria-label={t("expand")} />
                <th className="px-2 py-2 text-start font-medium">{t("colAccount")}</th>
                <th className="px-2 py-2 text-start font-medium">{t("colMethods")}</th>
                <th className="px-2 py-2 text-start font-medium">{t("colVerified")}</th>
                <th className="px-2 py-2 text-start font-medium">{t("colSuspended")}</th>
                <th className="px-2 py-2 text-start font-medium">{t("colCreated")}</th>
                <th className="px-2 py-2 text-start font-medium">{t("colLastSignIn")}</th>
                <th className="px-2 py-2 text-end font-medium">{t("colProfiles")}</th>
                <th className="px-2 py-2 text-end font-medium">{t("colReadings")}</th>
                <th className="px-2 py-2 text-end font-medium">{t("colContributors")}</th>
                <th className="px-2 py-2 text-end font-medium">{t("colContributesTo")}</th>
                <th className="px-2 py-2 text-end font-medium">{t("colActions")}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={colCount + 1} className="px-2 py-8 text-center text-[11px] text-muted-foreground">
                    <Spinner className="mx-auto" />
                  </td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={colCount + 1} className="px-2 py-8 text-center text-[11px] text-destructive">
                    {t("loadError")}
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={colCount + 1} className="px-2 py-8 text-center text-[11px] text-muted-foreground">
                    {t("noResults")}
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const expanded = expandedId === row.id;
                  return (
                    <AccountRows
                      key={row.id}
                      row={row}
                      expanded={expanded}
                      onToggle={() => setExpandedId(expanded ? null : row.id)}
                      onAction={openDialog}
                      emailEnabled={emailEnabled}
                      dateFormat={dateFormat}
                      numberFormat={numberFormat}
                      colCount={colCount + 1}
                    />
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
          <span>
            {data
              ? t("pageInfo", {
                  page: numberFormat.format(data.page),
                  pages: numberFormat.format(data.pageCount),
                  total: numberFormat.format(data.totalRows),
                })
              : "-"}
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8"
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              disabled={!data || data.page <= 1 || loading}
            >
              {t("prev")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8"
              onClick={() => setPage((value) => value + 1)}
              disabled={!data || data.page >= data.pageCount || loading}
            >
              {t("next")}
            </Button>
          </div>
        </div>
      </section>

      {emailEnabled ? (
        <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold">{t("testEmailTitle")}</h2>
              <p className="text-[11px] text-muted-foreground">{t("testEmailDesc")}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void sendTestEmail()}
              disabled={testEmailRunning}
            >
              {testEmailRunning ? <Spinner /> : <MailWarning />}
              {testEmailRunning ? t("testEmailSending") : t("testEmailButton")}
            </Button>
          </div>
          {testEmailResult ? (
            <p
              dir="auto"
              className={`mt-3 rounded-xl px-3 py-2 text-[11px] leading-5 ${
                testEmailResult.ok
                  ? "bg-primary-soft/55 text-primary"
                  : "bg-destructive/5 text-destructive"
              }`}
            >
              {testEmailResult.ok
                ? t("testEmailSent")
                : `${t("testEmailFailed")}: ${testEmailResult.error ?? "-"}`}
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
        <h2 className="text-sm font-semibold">{t("auditTitle")}</h2>
        <p className="text-[11px] text-muted-foreground">{t("auditDesc")}</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-start text-[11px]">
            <thead>
              <tr className="border-b border-border/60 text-[9px] uppercase tracking-wide text-muted-foreground">
                <th className="px-2 py-2 text-start font-medium">{t("colAdmin")}</th>
                <th className="px-2 py-2 text-start font-medium">{t("colAction")}</th>
                <th className="px-2 py-2 text-start font-medium">{t("colReason")}</th>
                <th className="px-2 py-2 text-start font-medium">{t("colTarget")}</th>
                <th className="px-2 py-2 text-start font-medium">{t("colEmailSent")}</th>
                <th className="px-2 py-2 text-start font-medium">{t("colTime")}</th>
              </tr>
            </thead>
            <tbody>
              {audit.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-2 py-6 text-center text-muted-foreground">
                    {t("auditEmpty")}
                  </td>
                </tr>
              ) : (
                audit.map((entry) => (
                  <tr key={entry.id} className="border-b border-border/40 last:border-0">
                    <td dir="ltr" className="px-2 py-2 text-muted-foreground">
                      {entry.adminEmail}
                    </td>
                    <td className="px-2 py-2 font-medium">{actionLabel(entry.action)}</td>
                    <td dir="auto" className="px-2 py-2 text-muted-foreground">
                      {entry.reason ?? "-"}
                    </td>
                    <td dir="ltr" className="px-2 py-2 text-muted-foreground">
                      {entry.targetEmail ?? "-"}
                    </td>
                    <td className="px-2 py-2">{entry.emailSent ? t("yes") : t("no")}</td>
                    <td className="numeric px-2 py-2 text-muted-foreground">
                      {dateFormat.format(new Date(entry.createdAt))}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Dialog open={dialog !== null} onOpenChange={(open) => !open && !submitting && setDialog(null)}>
        <DialogContent
          className="sm:max-w-md"
          guarded={
            submitting ||
            (dialog?.kind === "delete" && (deleteOtp !== "" || deleteEmailConfirm !== "")) ||
            (dialog?.kind === "suspend" && reasonText !== "")
          }
        >
          {dialog ? (
            <>
              <DialogHeader>
                <DialogTitle>{t(`dialog_${dialog.kind}_title`)}</DialogTitle>
                <DialogDescription>
                  {t(`dialog_${dialog.kind}_desc`, { email: dialog.account.email })}
                </DialogDescription>
              </DialogHeader>

              {dialog.kind === "suspend" ? (
                <div className="space-y-3">
                  <label className="block space-y-1.5">
                    <span className="text-[12px] font-medium">{t("reasonLabel")}</span>
                    <select
                      value={reasonCode}
                      onChange={(event) =>
                        setReasonCode(event.target.value as (typeof REASON_OPTIONS)[number])
                      }
                      className="h-9 w-full rounded-lg border border-input bg-background px-2 text-[12px] text-foreground"
                    >
                      <option value="abuse">{t("reasonAbuse")}</option>
                      <option value="owner_request">{t("reasonOwner")}</option>
                      <option value="suspicious">{t("reasonSuspicious")}</option>
                      <option value="other">{t("reasonOther")}</option>
                    </select>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-[12px] font-medium">{t("reasonTextLabel")}</span>
                    <textarea
                      value={reasonText}
                      onChange={(event) => setReasonText(event.target.value)}
                      maxLength={500}
                      rows={3}
                      placeholder={t("reasonTextPlaceholder")}
                      className="w-full rounded-lg border border-input bg-background px-2.5 py-2 text-[12px] text-foreground"
                    />
                  </label>
                </div>
              ) : null}

              {dialog.kind === "delete" ? (
                <div className="space-y-3">
                  <p className="rounded-lg bg-destructive/5 px-3 py-2 text-[11px] leading-5 text-destructive">
                    {t("deleteWarning")}
                  </p>
                  <div className="space-y-1.5">
                    <Label htmlFor="admin-delete-email">{t("confirmEmailLabel")}</Label>
                    <Input
                      id="admin-delete-email"
                      dir="ltr"
                      value={deleteEmailConfirm}
                      onChange={(event) => setDeleteEmailConfirm(event.target.value)}
                      placeholder={dialog.account.email}
                      autoComplete="off"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="admin-delete-otp">{t("otpLabel")}</Label>
                    <Input
                      id="admin-delete-otp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      dir="ltr"
                      className="text-center tracking-[0.5em]"
                      value={deleteOtp}
                      onChange={(event) =>
                        setDeleteOtp(event.target.value.replace(/\D/g, "").slice(0, 6))
                      }
                    />
                    <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                      <span>{deleteOtpSent ? t("otpSentTo") : t("otpSending")}</span>
                      <button
                        type="button"
                        className="font-medium text-primary underline-offset-4 hover:underline disabled:opacity-60"
                        onClick={() => void sendDeleteOtp(dialog.account.id)}
                        disabled={deleteOtpCooldown > 0}
                      >
                        {deleteOtpCooldown > 0
                          ? t("otpResendWait", { seconds: numberFormat.format(deleteOtpCooldown) })
                          : t("resendOtp")}
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              {dialog.kind !== "reset" ? (
                <label className="flex items-start gap-2 rounded-xl border border-border/60 bg-muted/20 px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={notify}
                    onChange={(event) => setNotify(event.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 accent-[hsl(var(--primary))]"
                  />
                  <span>
                    <span className="block text-[12px] font-medium">{t("notifyLabel")}</span>
                    <span className="block text-[10px] leading-4 text-muted-foreground">
                      {t("notifyHint")}
                    </span>
                  </span>
                </label>
              ) : (
                <p className="rounded-lg bg-primary-soft/55 px-3 py-2 text-[11px] leading-5 text-primary">
                  {t("resetAlwaysEmail")}
                </p>
              )}

              {dialogError ? (
                <p role="alert" className="rounded-lg bg-destructive/5 px-3 py-2 text-[12px] text-destructive">
                  {dialogError}
                </p>
              ) : null}

              <DialogFooter>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setDialog(null)}
                  disabled={submitting}
                >
                  {common("cancel")}
                </Button>
                <Button
                  type="button"
                  variant={dialog.kind === "delete" ? "destructive" : "default"}
                  onClick={() => void submitAction()}
                  disabled={
                    submitting ||
                    (dialog.kind === "suspend" && reasonCode === "other" && !reasonText.trim()) ||
                    (dialog.kind === "delete" &&
                      (deleteOtp.length !== 6 ||
                        deleteEmailConfirm.trim().toLowerCase() !==
                          dialog.account.email.toLowerCase()))
                  }
                >
                  {submitting ? <Spinner /> : null}
                  {submitting ? t("processing") : t("confirm")}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TotalCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm">
      <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
      <p className="numeric mt-1.5 text-2xl font-bold tracking-tight">{value}</p>
      {detail ? <p className="mt-1 text-[10px] text-muted-foreground">{detail}</p> : null}
    </div>
  );
}

function AccountRows({
  row,
  expanded,
  onToggle,
  onAction,
  emailEnabled,
  dateFormat,
  numberFormat,
  colCount,
}: {
  row: AccountRow;
  expanded: boolean;
  onToggle: () => void;
  onAction: (dialog: DialogState) => void;
  emailEnabled: boolean;
  dateFormat: Intl.DateTimeFormat;
  numberFormat: Intl.NumberFormat;
  colCount: number;
}) {
  const t = useTranslations("AdminManagement");
  return (
    <>
      <tr className="border-b border-border/40 align-top last:border-0">
        <td className="px-1 py-2.5">
          <button
            type="button"
            onClick={onToggle}
            aria-label={expanded ? t("collapse") : t("expand")}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </td>
        <td className="px-2 py-2.5">
          <div className="min-w-0">
            <p dir="ltr" className="truncate font-medium text-foreground">
              {row.email}
            </p>
            {row.name ? (
              <p dir="auto" className="truncate text-[10px] text-muted-foreground">
                {row.name}
              </p>
            ) : null}
            {row.suspended && row.suspensionReason ? (
              <p dir="auto" className="truncate text-[10px] text-destructive">
                {row.suspensionReason}
              </p>
            ) : null}
          </div>
        </td>
        <td className="px-2 py-2.5">
          <div className="flex flex-wrap gap-1">
            {row.hasPassword ? (
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-medium text-muted-foreground">
                {t("methodPassword")}
              </span>
            ) : null}
            {row.hasGoogle ? (
              <span className="rounded-full bg-primary-soft px-1.5 py-0.5 text-[9px] font-medium text-primary">
                {t("methodGoogle")}
              </span>
            ) : null}
          </div>
        </td>
        <td className="px-2 py-2.5">
          <span className={row.emailVerified ? "text-status-inRange" : "text-amber-600 dark:text-amber-400"}>
            {row.emailVerified ? t("yes") : t("no")}
          </span>
        </td>
        <td className="px-2 py-2.5">
          <span className={row.suspended ? "text-destructive" : "text-muted-foreground"}>
            {row.suspended ? t("yes") : t("no")}
          </span>
        </td>
        <td className="numeric px-2 py-2.5 text-muted-foreground">
          {dateFormat.format(new Date(row.createdAt))}
        </td>
        <td className="numeric px-2 py-2.5 text-muted-foreground">
          {row.lastSignInAt ? dateFormat.format(new Date(row.lastSignInAt)) : "-"}
        </td>
        <td className="numeric px-2 py-2.5 text-end">{numberFormat.format(row.profilesCount)}</td>
        <td className="numeric px-2 py-2.5 text-end">{numberFormat.format(row.readingsTotal)}</td>
        <td className="numeric px-2 py-2.5 text-end">{numberFormat.format(row.contributorsTotal)}</td>
        <td className="numeric px-2 py-2.5 text-end">{numberFormat.format(row.contributesTo)}</td>
        <td className="px-2 py-2.5">
          <div className="flex flex-wrap justify-end gap-1">
            {row.suspended ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2 text-[10px]"
                onClick={() => onAction({ kind: "unsuspend", account: row })}
              >
                <UserCheck className="h-3 w-3" />
                {t("actionUnsuspend")}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2 text-[10px] text-destructive"
                onClick={() => onAction({ kind: "suspend", account: row })}
              >
                <UserX className="h-3 w-3" />
                {t("actionSuspend")}
              </Button>
            )}
            {!row.emailVerified ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-[10px]"
                  onClick={() => onAction({ kind: "verify", account: row })}
                >
                  <BadgeCheck className="h-3 w-3" />
                  {t("actionVerify")}
                </Button>
                {emailEnabled ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-[10px]"
                    onClick={() => onAction({ kind: "resend", account: row })}
                  >
                    <MailWarning className="h-3 w-3" />
                    {t("actionResend")}
                  </Button>
                ) : null}
              </>
            ) : null}
            {emailEnabled ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2 text-[10px]"
                onClick={() => onAction({ kind: "reset", account: row })}
              >
                <KeyRound className="h-3 w-3" />
                {t("actionReset")}
              </Button>
            ) : null}
            {emailEnabled ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2 text-[10px] text-destructive"
                onClick={() => onAction({ kind: "delete", account: row })}
              >
                <Trash2 className="h-3 w-3" />
                {t("actionDelete")}
              </Button>
            ) : null}
          </div>
        </td>
      </tr>
      {expanded ? (
        <tr className="border-b border-border/40 bg-muted/15">
          <td />
          <td colSpan={colCount - 1} className="px-2 pb-3 pt-1">
            <p className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {row.suspended ? <ShieldAlert className="h-3 w-3" /> : <ShieldCheck className="h-3 w-3" />}
              {t("profilesTitle")}
            </p>
            {row.profiles.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">{t("noProfiles")}</p>
            ) : (
              <table className="w-full max-w-3xl text-start text-[11px]">
                <thead>
                  <tr className="text-[9px] uppercase tracking-wide text-muted-foreground">
                    <th className="px-1 py-1 text-start font-medium">{t("profileCreated")}</th>
                    <th className="px-1 py-1 text-end font-medium">{t("profileReadings")}</th>
                    <th className="px-1 py-1 text-end font-medium">{t("profileContributors")}</th>
                    <th className="px-1 py-1 text-end font-medium">{t("profilePending")}</th>
                    <th className="px-1 py-1 text-end font-medium">{t("profileVisibility")}</th>
                  </tr>
                </thead>
                <tbody>
                  {row.profiles.map((profile) => (
                    <tr key={profile.id} className="border-t border-border/40">
                      <td className="numeric px-1 py-1.5 text-muted-foreground">
                        {dateFormat.format(new Date(profile.createdAt))}
                      </td>
                      <td className="numeric px-1 py-1.5 text-end">
                        {numberFormat.format(profile.readings)}
                      </td>
                      <td className="numeric px-1 py-1.5 text-end">
                        {numberFormat.format(profile.contributors)}
                      </td>
                      <td className="numeric px-1 py-1.5 text-end">
                        {numberFormat.format(profile.pending)}
                      </td>
                      <td className="px-1 py-1.5 text-end">
                        {profile.isPublic ? t("publicLabel") : t("privateLabel")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </td>
        </tr>
      ) : null}
    </>
  );
}
