"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signIn, signOut, useSession } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import { KeyRound, Link2, LogOut, MailCheck, Unlink, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { TurnstileWidget, turnstileSiteKey } from "@/components/auth/turnstile-widget";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function SecuritySettings({
  emailEnabled,
  googleEnabled,
  hasGoogle,
  hasPassword,
  googleNotice,
}: {
  emailEnabled: boolean;
  googleEnabled: boolean;
  hasGoogle: boolean;
  hasPassword: boolean;
  googleNotice?: string | null;
}) {
  const t = useTranslations("Security");
  const common = useTranslations("Common");
  const locale = useLocale();
  const router = useRouter();
  const { update } = useSession();

  const [signingOutAll, setSigningOutAll] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [requestingEmail, setRequestingEmail] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailCaptchaToken, setEmailCaptchaToken] = useState<string | null>(null);
  const [codeDialog, setCodeDialog] = useState(false);
  const [code, setCode] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [notice, setNotice] = useState<string | null>(
    googleNotice === "email_mismatch"
      ? t("googleEmailMismatch")
      : googleNotice === "already_linked"
        ? t("googleAlreadyLinked")
        : null,
  );

  useEffect(() => {
    setNotice(
      googleNotice === "email_mismatch"
        ? t("googleEmailMismatch")
        : googleNotice === "already_linked"
          ? t("googleAlreadyLinked")
          : null,
    );
  }, [googleNotice, t]);

  async function signOutAll() {
    if (signingOutAll) return;
    setSigningOutAll(true);
    try {
      const response = await fetch("/api/account/sign-out-all", { method: "POST" });
      if (!response.ok) throw new Error("failed");
      toast.success(t("signedOutAll"));
      await signOut({ callbackUrl: `/${locale}` });
    } catch {
      toast.error(t("genericError"));
      setSigningOutAll(false);
    }
  }

  async function sendPasswordReset() {
    if (sendingReset) return;
    setSendingReset(true);
    try {
      const response = await fetch("/api/account/password-reset", { method: "POST" });
      if (!response.ok) throw new Error("failed");
      toast.success(t("resetLinkSent"));
    } catch {
      toast.error(t("genericError"));
    } finally {
      setSendingReset(false);
    }
  }

  async function requestEmailCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestingEmail) return;
    setEmailError(null);
    setRequestingEmail(true);
    try {
      const response = await fetch("/api/account/change-email/request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: newEmail,
          turnstileToken: emailCaptchaToken ?? undefined,
        }),
      });
      if (response.ok) {
        setCodeDialog(true);
        setCode("");
        setEmailCaptchaToken(null);
        return;
      }
      if (response.status === 409) setEmailError(t("emailUnavailable"));
      else if (response.status === 429) setEmailError(t("codeCooldown"));
      else if (response.status === 400) setEmailError(t("captchaRequired"));
      else setEmailError(t("genericError"));
    } catch {
      setEmailError(t("genericError"));
    } finally {
      setRequestingEmail(false);
    }
  }

  async function confirmEmailCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirming) return;
    setCodeError(null);
    setConfirming(true);
    try {
      const response = await fetch("/api/account/change-email/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (response.ok) {
        toast.success(t("emailChanged"));
        setCodeDialog(false);
        setNewEmail("");
        await update();
        router.refresh();
        return;
      }
      if (response.status === 429) setCodeError(t("tooManyAttempts"));
      else if (response.status === 410) setCodeError(t("codeExpired"));
      else if (response.status === 409) setCodeError(t("emailUnavailable"));
      else setCodeError(t("wrongCode"));
    } catch {
      setCodeError(t("genericError"));
    } finally {
      setConfirming(false);
    }
  }

  async function linkGoogle() {
    if (linking) return;
    setLinking(true);
    try {
      const response = await fetch("/api/account/google/link-intent", { method: "POST" });
      if (!response.ok) {
        toast.error(t("genericError"));
        setLinking(false);
        return;
      }
      await signIn("google", { redirectTo: window.location.pathname });
    } catch {
      toast.error(t("genericError"));
      setLinking(false);
    }
  }

  async function unlinkGoogle() {
    if (unlinking) return;
    setUnlinking(true);
    try {
      const response = await fetch("/api/account/google/unlink", { method: "POST" });
      if (!response.ok) {
        toast.error(t("unlinkBlocked"));
        return;
      }
      toast.success(t("googleUnlinked"));
      router.refresh();
    } catch {
      toast.error(t("genericError"));
    } finally {
      setUnlinking(false);
    }
  }

  return (
    <section className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">{t("title")}</h2>

          {notice ? (
            <p role="alert" className="mt-3 rounded-lg bg-destructive/5 px-3 py-2 text-[12px] text-destructive">
              {notice}
            </p>
          ) : null}

          <div className="mt-4 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[12px] font-medium">{t("signOutAllTitle")}</p>
                <p className="text-[11px] leading-5 text-muted-foreground">{t("signOutAllDesc")}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void signOutAll()}
                disabled={signingOutAll}
              >
                {signingOutAll ? <Spinner /> : <LogOut />}
                {t("signOutAllButton")}
              </Button>
            </div>

            {emailEnabled ? (
              <div className="border-t border-border/60 pt-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-[12px] font-medium">{t("resetLinkTitle")}</p>
                    <p className="text-[11px] leading-5 text-muted-foreground">{t("resetLinkDesc")}</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void sendPasswordReset()}
                    disabled={sendingReset}
                  >
                    {sendingReset ? <Spinner /> : <KeyRound />}
                    {t("resetLinkButton")}
                  </Button>
                </div>
              </div>
            ) : null}

            {emailEnabled ? (
              <div className="border-t border-border/60 pt-4">
                <p className="text-[12px] font-medium">{t("changeEmailTitle")}</p>
                <p className="text-[11px] leading-5 text-muted-foreground">{t("changeEmailDesc")}</p>
                <form onSubmit={requestEmailCode} className="mt-3 space-y-2">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <div className="flex-1 space-y-1">
                      <Label htmlFor="new-email" className="sr-only">
                        {t("newEmailLabel")}
                      </Label>
                      <Input
                        id="new-email"
                        type="email"
                        dir="ltr"
                        autoComplete="email"
                        placeholder={t("newEmailPlaceholder")}
                        value={newEmail}
                        onChange={(event) => setNewEmail(event.target.value)}
                        required
                      />
                    </div>
                    <Button
                      type="submit"
                      size="sm"
                      variant="outline"
                      disabled={
                        requestingEmail ||
                        (Boolean(turnstileSiteKey()) && !emailCaptchaToken)
                      }
                    >
                      {requestingEmail ? <Spinner /> : <MailCheck />}
                      {t("sendCode")}
                    </Button>
                  </div>
                  <TurnstileWidget onToken={setEmailCaptchaToken} className="flex justify-center" />
                </form>
                {emailError ? (
                  <p role="alert" className="mt-2 rounded-lg bg-destructive/5 px-3 py-2 text-[12px] text-destructive">
                    {emailError}
                  </p>
                ) : null}
              </div>
            ) : null}

            {googleEnabled ? (
              <div className="border-t border-border/60 pt-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-[12px] font-medium">{t("googleTitle")}</p>
                    <p className="text-[11px] leading-5 text-muted-foreground">
                      {hasGoogle ? t("googleLinkedDesc") : t("googleNotLinkedDesc")}
                    </p>
                    {hasGoogle && !hasPassword ? (
                      <p className="text-[11px] leading-5 text-muted-foreground">{t("googleLastMethod")}</p>
                    ) : null}
                  </div>
                  {hasGoogle ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void unlinkGoogle()}
                      disabled={unlinking || !hasPassword}
                    >
                      {unlinking ? <Spinner /> : <Unlink />}
                      {t("unlinkGoogle")}
                    </Button>
                  ) : (
                    <Button type="button" variant="outline" size="sm" onClick={() => void linkGoogle()} disabled={linking}>
                      {linking ? <Spinner /> : <Link2 />}
                      {t("linkGoogle")}
                    </Button>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <Dialog open={codeDialog} onOpenChange={(open) => !confirming && setCodeDialog(open)}>
        <DialogContent className="sm:max-w-sm" guarded={confirming || code.length > 0}>
          <DialogHeader>
            <DialogTitle>{t("codeDialogTitle")}</DialogTitle>
            <DialogDescription>{t("codeSentTo", { email: newEmail })}</DialogDescription>
          </DialogHeader>
          <form onSubmit={confirmEmailCode} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="change-email-code">{t("codeLabel")}</Label>
              <Input
                id="change-email-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                dir="ltr"
                className="text-center text-lg tracking-[0.5em]"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                required
              />
            </div>
            {codeError ? (
              <p role="alert" className="rounded-lg bg-destructive/5 px-3 py-2 text-[12px] text-destructive">
                {codeError}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setCodeDialog(false)} disabled={confirming}>
                {common("cancel")}
              </Button>
              <Button type="submit" disabled={confirming || code.length !== 6}>
                {confirming ? <Spinner /> : null}
                {t("confirmChange")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
