"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { Link } from "@/i18n/navigation";
import { signIn, useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { AlertCircle, ArrowLeft, Hash, LockKeyhole, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { LogoMark } from "@/components/brand/logo";
import { DataError } from "@/lib/data/errors";
import { redeemContributionCode } from "@/lib/data/external";
import { loginSchema, signupSchema } from "@/lib/validation";

type AuthMode = "signin" | "signup";
type RedeemState = "idle" | "redeeming" | "error";

export function ContributeFlow({ initialCode }: { initialCode?: string }) {
  const t = useTranslations("Contribute");
  const tAuth = useTranslations("Auth");
  const tCommon = useTranslations("Common");
  const router = useRouter();
  const { status } = useSession();

  const [code, setCode] = useState(initialCode ? initialCode.toUpperCase() : "");
  const [authMode, setAuthMode] = useState<AuthMode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [redeemState, setRedeemState] = useState<RedeemState>("idle");
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const autoAttempted = useRef<string | null>(null);

  const redeem = useCallback(
    async (rawCode: string, displayName?: string) => {
      autoAttempted.current = rawCode;
      setRedeemState("redeeming");
      setRedeemError(null);
      try {
        const { patientId } = await redeemContributionCode(rawCode, displayName);
        router.replace(`/profile/${patientId}?contributed=1`);
        router.refresh();
      } catch (error) {
        setRedeemState("error");
        if (error instanceof DataError && error.code === "rate_limited") {
          setRedeemError(t("rateLimited"));
        } else if (error instanceof DataError && error.code === "invalid_code") {
          setRedeemError(t("invalidCode"));
        } else {
          setRedeemError(tCommon("error"));
        }
      }
    },
    [router, t, tCommon],
  );

  useEffect(() => {
    if (status !== "authenticated" || !code || code.length < 6) return;
    if (autoAttempted.current === code) return;
    autoAttempted.current = code;
    void redeem(code);
  }, [status, code, redeem]);

  async function handleSignIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setAuthError(tAuth("invalidCredentials"));
      return;
    }
    setPending(true);
    try {
      const result = await signIn("credentials", {
        email: parsed.data.email,
        password: parsed.data.password,
        redirect: false,
      });
      if (result?.error) {
        setAuthError(tAuth("invalidCredentials"));
        return;
      }
      if (code.length >= 6) await redeem(code);
      else router.refresh();
    } catch {
      setAuthError(tAuth("genericError"));
    } finally {
      setPending(false);
    }
  }

  async function handleSignUp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError(null);
    const parsed = signupSchema.safeParse({ name, email, password });
    if (!parsed.success || !name.trim()) {
      setAuthError(tAuth("genericError"));
      return;
    }
    setPending(true);
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...parsed.data, name: name.trim() }),
      });
      if (!response.ok) {
        if (response.status === 409) setAuthError(tAuth("emailTaken"));
        else if (response.status === 429) setAuthError(tAuth("rateLimited"));
        else setAuthError(tAuth("genericError"));
        return;
      }
      const result = await signIn("credentials", {
        email: parsed.data.email,
        password: parsed.data.password,
        redirect: false,
      });
      if (result?.error) {
        setAuthError(tAuth("invalidCredentials"));
        return;
      }
      if (code.length >= 6) await redeem(code, name.trim());
      else router.refresh();
    } catch {
      setAuthError(tAuth("genericError"));
    } finally {
      setPending(false);
    }
  }

  if (status === "loading") {
    return (
      <div className="container flex min-h-[50dvh] max-w-xl items-center justify-center py-12">
        <Spinner label={tCommon("loading")} />
      </div>
    );
  }

  const isAuthenticated = status === "authenticated";

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 medical-grid opacity-30" />
      <div className="container relative max-w-md py-8 sm:py-12">
        <div className="surface p-5 sm:p-7">
          <LogoMark size={34} className="mb-4 rounded-[10px]" />
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="mt-1 text-[13px] leading-6 text-muted-foreground">{t("subtitle")}</p>

          {code ? (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-primary/15 bg-primary-soft/55 px-3.5 py-3">
              <Hash className="h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-primary/80">
                  {t("codeLabel")}
                </p>
                <p dir="ltr" className="font-mono text-lg font-semibold tracking-[0.24em]">
                  {code}
                </p>
              </div>
            </div>
          ) : null}

          {redeemState === "redeeming" ? (
            <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-border/70 bg-muted/25 px-4 py-3 text-[12px] text-muted-foreground">
              <Spinner /> {t("redeeming")}
            </div>
          ) : null}

          {redeemState === "error" && redeemError ? (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-xl border border-destructive/15 bg-destructive/5 px-3.5 py-2.5 text-[12px] leading-5 text-destructive"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {redeemError}
            </div>
          ) : null}

          {!isAuthenticated && redeemState !== "redeeming" ? (
            <div className="mt-5">
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-border/70 bg-muted/30 p-1">
                {(["signin", "signup"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setAuthMode(mode);
                      setAuthError(null);
                    }}
                    aria-pressed={authMode === mode}
                    className={`h-9 rounded-lg text-[12px] font-medium transition-colors ${
                      authMode === mode
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {mode === "signin" ? tAuth("signInButton") : tAuth("signUpButton")}
                  </button>
                ))}
              </div>

              {authError ? (
                <div
                  role="alert"
                  className="mt-3 flex items-start gap-2 rounded-xl border border-destructive/15 bg-destructive/5 px-3.5 py-2.5 text-[12px] leading-5 text-destructive"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {authError}
                </div>
              ) : null}

              <form
                onSubmit={authMode === "signin" ? handleSignIn : handleSignUp}
                className="mt-3 space-y-3.5"
              >
                {authMode === "signup" ? (
                  <div className="space-y-2">
                    <Label htmlFor="contribute-name">{tAuth("name")}</Label>
                    <Input
                      id="contribute-name"
                      autoComplete="name"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder={t("namePlaceholder")}
                      maxLength={80}
                      required
                    />
                  </div>
                ) : null}
                <div className="space-y-2">
                  <Label htmlFor="contribute-email">{tAuth("email")}</Label>
                  <Input
                    id="contribute-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder={tAuth("emailPlaceholder")}
                    required
                    dir="ltr"
                    className="text-start"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="contribute-password">{tAuth("password")}</Label>
                  <Input
                    id="contribute-password"
                    type="password"
                    autoComplete={authMode === "signup" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={tAuth("passwordPlaceholder")}
                    required
                    minLength={authMode === "signup" ? 8 : 1}
                    dir="ltr"
                    className="text-start"
                  />
                </div>
                <Button type="submit" className="w-full" disabled={pending}>
                  {pending ? <Spinner /> : authMode === "signup" ? <UserPlus /> : <LockKeyhole />}
                  {authMode === "signin" ? tAuth("signInButton") : tAuth("signUpButton")}
                </Button>
              </form>
              <p className="mt-3 text-center text-[10px] leading-5 text-muted-foreground">
                {t("authNote")}
              </p>
            </div>
          ) : null}

          {isAuthenticated && redeemState === "idle" ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void redeem(code);
              }}
              className="mt-5 space-y-3"
            >
              {!initialCode ? (
                <div className="space-y-2">
                  <Label htmlFor="contribute-code">{t("codeField")}</Label>
                  <Input
                    id="contribute-code"
                    value={code}
                    onChange={(event) => setCode(event.target.value.toUpperCase())}
                    placeholder={t("codePlaceholder")}
                    maxLength={8}
                    dir="ltr"
                    className="text-center font-mono text-lg tracking-[0.28em]"
                    required
                  />
                </div>
              ) : null}
              <Button type="submit" className="w-full" disabled={code.trim().length < 6}>
                {t("continue")}
              </Button>
            </form>
          ) : null}

          {isAuthenticated && redeemState === "error" ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void redeem(code);
              }}
              className="mt-4 space-y-2"
            >
              <Label htmlFor="contribute-code-retry">{t("codeField")}</Label>
              <div className="flex gap-2">
                <Input
                  id="contribute-code-retry"
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                  placeholder={t("codePlaceholder")}
                  maxLength={8}
                  dir="ltr"
                  className="text-center font-mono tracking-[0.24em]"
                  required
                />
                <Button type="submit" disabled={code.trim().length < 6}>
                  {t("continue")}
                </Button>
              </div>
            </form>
          ) : null}

          <div className="mt-5 border-t border-border/60 pt-4 text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
              {tAuth("backHome")}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
