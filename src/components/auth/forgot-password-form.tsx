"use client";

import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { TurnstileWidget, turnstileSiteKey } from "@/components/auth/turnstile-widget";

export function ForgotPasswordForm() {
  const t = useTranslations("PasswordReset");
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const captcha = Boolean(turnstileSiteKey());

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, turnstileToken: turnstileToken ?? undefined }),
      });
      if (response.ok) {
        setSent(true);
        return;
      }
      if (response.status === 400) setError(t("captchaRequired"));
      else if (response.status === 429) setError(t("rateLimited"));
      else setError(t("genericError"));
    } catch {
      setError(t("genericError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="container max-w-md py-10 sm:py-16">
      <div className="surface p-5 sm:p-7">
        <h1 className="text-xl font-semibold tracking-tight">{t("forgotTitle")}</h1>
        <p className="mt-1.5 text-[13px] leading-6 text-muted-foreground">{t("forgotSubtitle")}</p>

        {sent ? (
          <div className="mt-5 rounded-xl border border-primary/15 bg-primary-soft/55 px-4 py-4">
            <div className="flex items-start gap-2.5">
              <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <p className="text-[12px] leading-6 text-primary">{t("sentBody")}</p>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="forgot-email">{t("emailLabel")}</Label>
              <Input
                id="forgot-email"
                type="email"
                dir="ltr"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={t("emailPlaceholder")}
              />
            </div>
            {error ? (
              <p role="alert" className="rounded-lg bg-destructive/5 px-3 py-2 text-[12px] text-destructive">
                {error}
              </p>
            ) : null}
            <TurnstileWidget onToken={setTurnstileToken} className="flex justify-center" />
            <Button type="submit" className="w-full" disabled={pending || (captcha && !turnstileToken)}>
              {pending ? <Spinner /> : null}
              {t("sendButton")}
            </Button>
          </form>
        )}

        <div className="mt-5 border-t border-border/60 pt-4 text-center">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            {t("backToSignIn")}
          </Link>
        </div>
      </div>
    </div>
  );
}
