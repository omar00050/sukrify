"use client";

import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { useRouter } from "@/i18n/navigation";
import { getCsrfToken, signIn } from "next-auth/react";
import { useTranslations } from "next-intl";
import { AlertCircle, ArrowLeft, Check, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { LogoMark } from "@/components/brand/logo";
import { GoogleButton } from "@/components/auth/google-button";
import { TurnstileWidget, turnstileSiteKey } from "@/components/auth/turnstile-widget";
import { getLocalDataCounts } from "@/lib/data/local-store";
import { loginSchema, signupSchema } from "@/lib/validation";

export function AuthForm({
  mode,
  googleEnabled = false,
  emailEnabled = false,
  supportEmail = "",
  initialError = null,
}: {
  mode: "signin" | "signup";
  googleEnabled?: boolean;
  emailEnabled?: boolean;
  supportEmail?: string;
  initialError?: "suspended" | null;
}) {
  const t = useTranslations("Auth");
  const common = useTranslations("Common");
  const landing = useTranslations("Landing");
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const isSignup = mode === "signup";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(
    initialError === "suspended" ? t("suspendedMessage", { email: supportEmail }) : null,
  );
  const [pending, setPending] = useState(false);
  const [hasLocalData, setHasLocalData] = useState(false);
  const [failCount, setFailCount] = useState(0);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);

  const showCaptcha = Boolean(turnstileSiteKey()) && (isSignup || failCount >= 3);

  useEffect(() => {
    const local = getLocalDataCounts();
    setHasLocalData(local.patients > 0 || local.readings > 0);
    // Warm the CSRF cookie before submit to avoid a first-request race with
    // Auth.js while the credentials server route is still cold.
    void getCsrfToken();
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      if (isSignup) {
        const parsed = signupSchema.safeParse({ name, email, password });
        if (!parsed.success) {
          setError(t("genericError"));
          return;
        }
        const response = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...parsed.data, turnstileToken: turnstileToken ?? undefined }),
        });
        if (!response.ok) {
          if (response.status === 409) setError(t("emailTaken"));
          else if (response.status === 429) setError(t("rateLimited"));
          else if (response.status === 400) setError(t("captchaRequired"));
          else setError(t("genericError"));
          return;
        }
      } else {
        const parsed = loginSchema.safeParse({ email, password });
        if (!parsed.success) {
          setError(t("invalidCredentials"));
          return;
        }
      }

      const result = await signIn("credentials", {
        email,
        password,
        turnstileToken: turnstileToken ?? undefined,
        redirect: false,
      });
      if (result?.error) {
        if (result.code === "suspended") {
          setError(t("suspendedMessage", { email: supportEmail }));
        } else if (result.code === "captcha") {
          setFailCount((value) => Math.max(value, 3));
          setError(t("captchaRequired"));
        } else {
          setFailCount((value) => value + 1);
          setError(t("invalidCredentials"));
        }
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError(t("genericError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 medical-grid opacity-30" />
      <div className="container relative grid max-w-5xl items-center gap-10 py-10 sm:py-14 lg:grid-cols-[1fr_430px] lg:gap-16">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="hidden lg:block"
        >
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <LogoMark size={44} className="rounded-xl" />
          </div>
          <h1 className="mt-6 max-w-md text-balance text-3xl font-bold tracking-[-0.04em]">
            {isSignup ? t("signUpTitle") : t("signInTitle")}
          </h1>
          <p className="mt-3 max-w-md text-sm leading-7 text-muted-foreground">
            {isSignup ? t("signUpSubtitle") : t("signInSubtitle")}
          </p>
          <ul className="mt-7 space-y-3">
            {[landing("features.ocrTitle"), landing("features.trendsTitle"), landing("features.doctorTitle")].map(
              (item) => (
                <li key={item} className="flex items-center gap-2.5 text-sm text-muted-foreground">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-status-inRangeSoft text-status-inRange">
                    <Check className="h-3 w-3" />
                  </span>
                  {item}
                </li>
              ),
            )}
          </ul>
          <div className="mt-8 flex max-w-md items-start gap-2.5 rounded-xl border border-border/70 bg-card/65 px-4 py-3">
            <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <p className="text-[11px] leading-5 text-muted-foreground">{t("accountSharingNote")}</p>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduceMotion ? 0 : 0.5,
            delay: reduceMotion ? 0 : 0.05,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="mx-auto w-full max-w-[430px]"
        >
          <div className="surface p-5 sm:p-7">
            <div className="mb-5">
              <LogoMark size={34} className="mb-4 rounded-[10px] lg:hidden" />
              <h2 className="text-xl font-semibold tracking-tight">
                {isSignup ? t("signUpTitle") : t("signInTitle")}
              </h2>
              <p className="mt-1 text-[13px] text-muted-foreground">
                {isSignup ? t("signUpSubtitle") : t("signInSubtitle")}
              </p>
            </div>

            {hasLocalData ? (
              <div className="mb-4 rounded-xl border border-primary/15 bg-primary-soft/55 px-3.5 py-3 text-[11px] leading-5 text-primary">
                {t("localDetected")}
              </div>
            ) : null}

            {error ? (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-xl border border-destructive/15 bg-destructive/5 px-3.5 py-2.5 text-[12px] leading-5 text-destructive"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {error}
              </div>
            ) : null}

            {googleEnabled ? (
              <div className="mb-4 space-y-4">
                <GoogleButton disabled={pending} />
                <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                  <span className="h-px flex-1 bg-border/70" aria-hidden="true" />
                  {t("orDivider")}
                  <span className="h-px flex-1 bg-border/70" aria-hidden="true" />
                </div>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="space-y-4">
              {isSignup ? (
                <div className="space-y-2">
                  <Label htmlFor="auth-name">{t("name")}</Label>
                  <Input
                    id="auth-name"
                    name="name"
                    autoComplete="name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder={t("namePlaceholder")}
                    maxLength={80}
                  />
                </div>
              ) : null}
              <div className="space-y-2">
                <Label htmlFor="auth-email">{t("email")}</Label>
                <Input
                  id="auth-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={t("emailPlaceholder")}
                  required
                  dir="ltr"
                  className="text-start"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="auth-password">{t("password")}</Label>
                <div className="relative" dir="ltr">
                  <Input
                    id="auth-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={isSignup ? "new-password" : "current-password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={t("passwordPlaceholder")}
                    required
                    minLength={isSignup ? 8 : 1}
                    dir="ltr"
                    className="pe-11 text-start"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? common("hidePassword") : common("showPassword")}
                    className="absolute end-1 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {isSignup ? (
                  <p className="text-[11px] text-muted-foreground">{t("passwordHint")}</p>
                ) : emailEnabled ? (
                  <div className="flex justify-end">
                    <Link
                      href="/forgot-password"
                      className="text-[11px] font-medium text-primary underline-offset-4 hover:underline"
                    >
                      {t("forgotPassword")}
                    </Link>
                  </div>
                ) : null}
              </div>
              {showCaptcha ? (
                <TurnstileWidget onToken={setTurnstileToken} className="flex justify-center" />
              ) : null}
              <Button
                type="submit"
                className="w-full"
                disabled={pending || (showCaptcha && Boolean(turnstileSiteKey()) && !turnstileToken)}
              >
                {pending ? <Spinner /> : null}
                {isSignup ? t("signUpButton") : t("signInButton")}
                {!pending ? <ArrowLeft className="ltr:rotate-180" /> : null}
              </Button>
            </form>

            <p className="mt-5 text-center text-[12px] text-muted-foreground">
              {isSignup ? t("haveAccount") : t("noAccount")}{" "}
              <Link
                href={isSignup ? "/login" : "/signup"}
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                {isSignup ? t("goToSignIn") : t("createAccount")}
              </Link>
            </p>
            <div className="mt-4 border-t border-border/60 pt-4 text-center">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
                {t("backHome")}
              </Link>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
