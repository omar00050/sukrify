"use client";

import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";

export function ResetPasswordForm({ token }: { token: string }) {
  const t = useTranslations("PasswordReset");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (password !== confirm) {
      setError(t("passwordsMismatch"));
      return;
    }
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      if (response.ok) {
        setDone(true);
        return;
      }
      if (response.status === 400 || response.status === 410) setError(t("invalidToken"));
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
        <h1 className="text-xl font-semibold tracking-tight">{t("resetTitle")}</h1>
        <p className="mt-1.5 text-[13px] leading-6 text-muted-foreground">{t("resetSubtitle")}</p>

        {done ? (
          <div className="mt-5 space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-primary/15 bg-primary-soft/55 px-4 py-4">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <p className="text-[12px] leading-6 text-primary">{t("resetDone")}</p>
            </div>
            <Button asChild className="w-full">
              <Link href="/login">{t("backToSignIn")}</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="reset-password">{t("newPassword")}</Label>
              <Input
                id="reset-password"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                minLength={8}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="reset-confirm">{t("confirmPassword")}</Label>
              <Input
                id="reset-confirm"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                minLength={8}
                required
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
            </div>
            {error ? (
              <p role="alert" className="rounded-lg bg-destructive/5 px-3 py-2 text-[12px] text-destructive">
                {error}
              </p>
            ) : null}
            <Button type="submit" className="w-full" disabled={pending || password.length < 8}>
              {pending ? <Spinner /> : null}
              {t("resetButton")}
            </Button>
          </form>
        )}

        {!done ? (
          <div className="mt-5 border-t border-border/60 pt-4 text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              {t("backToSignIn")}
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}
