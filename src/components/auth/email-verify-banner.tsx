"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { MailWarning } from "lucide-react";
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

export function EmailVerifyBanner() {
  const { data: session, status, update } = useSession();
  const t = useTranslations("EmailVerify");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [captchaOpen, setCaptchaOpen] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);

  useEffect(() => {
    if (status !== "authenticated") return;
    let active = true;
    fetch("/api/auth/email-status", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { emailEnabled?: boolean } | null) => {
        if (active) setEmailEnabled(Boolean(data?.emailEnabled));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [status]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const visible =
    emailEnabled &&
    status === "authenticated" &&
    Boolean(session?.user) &&
    session?.user.emailConfirmed === false;

  const email = session?.user?.email ?? "";
  const maskedEmail = useMemo(() => (email ? email : ""), [email]);

  if (!visible) return null;

  async function submitCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (response.ok) {
        await update();
        toast.success(t("verified"));
        setDialogOpen(false);
        setCode("");
        return;
      }
      if (response.status === 429) setError(t("tooManyAttempts"));
      else if (response.status === 410) setError(t("codeExpired"));
      else setError(t("wrongCode"));
    } catch {
      setError(t("networkError"));
    } finally {
      setPending(false);
    }
  }

  async function resend(token?: string | null) {
    if (resending || cooldown > 0) return;
    setResending(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/verify-email/resend", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ turnstileToken: token ?? undefined }),
      });
      if (response.ok) {
        toast.success(t("codeSent"));
        setCooldown(60);
        setCaptchaOpen(false);
        return;
      }
      const retryAfter = Number(response.headers.get("retry-after") ?? 0);
      if (response.status === 429 && retryAfter > 0) {
        setCooldown(retryAfter);
        setCaptchaOpen(false);
        return;
      }
      if (response.status === 400) setError(t("captchaRequired"));
      else setError(t("resendError"));
    } catch {
      setError(t("networkError"));
    } finally {
      setResending(false);
    }
  }

  function handleResend() {
    if (turnstileSiteKey()) {
      setCaptchaToken(null);
      setCaptchaOpen(true);
      return;
    }
    void resend();
  }

  return (
    <>
      <div className="border-b border-amber-500/20 bg-amber-500/10">
        <div className="container flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <MailWarning className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
            <div className="text-[11px] leading-5 text-amber-900 dark:text-amber-200">
              <p className="font-semibold">{t("title")}</p>
              <p className="max-w-2xl">{t("desc")}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 ps-6 sm:ps-0">
            <Button size="sm" variant="outline" className="h-8 bg-transparent" onClick={() => setDialogOpen(true)}>
              {t("enterCode")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8"
              onClick={handleResend}
              disabled={resending || cooldown > 0}
            >
              {resending ? <Spinner /> : null}
              {cooldown > 0 ? t("resendWait", { seconds: cooldown }) : t("resend")}
            </Button>
          </div>
        </div>
      </div>

      <Dialog open={dialogOpen} onOpenChange={(open) => !pending && setDialogOpen(open)}>
        <DialogContent className="sm:max-w-sm" guarded={pending || code.length > 0}>
          <DialogHeader>
            <DialogTitle>{t("dialogTitle")}</DialogTitle>
            <DialogDescription>{t("sentTo", { email: maskedEmail })}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitCode} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="verify-code">{t("codeLabel")}</Label>
              <Input
                id="verify-code"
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
            {error ? (
              <p role="alert" className="rounded-lg bg-destructive/5 px-3 py-2 text-[12px] text-destructive">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setDialogOpen(false)} disabled={pending}>
                {t("close")}
              </Button>
              <Button type="submit" disabled={pending || code.length !== 6}>
                {pending ? <Spinner /> : null}
                {t("submit")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={captchaOpen} onOpenChange={(open) => !resending && setCaptchaOpen(open)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("resend")}</DialogTitle>
            <DialogDescription>{t("captchaHint")}</DialogDescription>
          </DialogHeader>
          <TurnstileWidget onToken={setCaptchaToken} className="flex justify-center" />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setCaptchaOpen(false)} disabled={resending}>
              {t("close")}
            </Button>
            <Button
              type="button"
              onClick={() => void resend(captchaToken)}
              disabled={resending || !captchaToken}
            >
              {resending ? <Spinner /> : null}
              {t("resend")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
