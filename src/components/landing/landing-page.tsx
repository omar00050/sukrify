"use client";

import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import {
  ArrowLeft,
  BookOpen,
  Camera,
  Check,
  Cloud,
  Compass,
  HeartPulse,
  Images,
  LineChart,
  LockKeyhole,
  Scale,
  Share2,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/landing/reveal";
import { Badge } from "@/components/ui/badge";

const featureIcons = [Camera, Images, LineChart, Share2];

export function LandingPage() {
  const t = useTranslations("Landing");
  const common = useTranslations("Common");
  const charts = useTranslations("Charts");
  const nav = useTranslations("Nav");
  const reduceMotion = useReducedMotion();

  const features = [
    {
      title: t("features.ocrTitle"),
      description: t("features.ocrDesc"),
      icon: featureIcons[0],
    },
    {
      title: t("features.batchTitle"),
      description: t("features.batchDesc"),
      icon: featureIcons[1],
    },
    {
      title: t("features.trendsTitle"),
      description: t("features.trendsDesc"),
      icon: featureIcons[2],
    },
    {
      title: t("features.doctorTitle"),
      description: t("features.doctorDesc"),
      icon: featureIcons[3],
    },
  ];

  return (
    <>
      <section className="hero-shell relative overflow-hidden border-b border-border/45">
        <div className="pointer-events-none absolute inset-0 medical-grid opacity-40" aria-hidden="true" />
        <div className="container relative grid items-center gap-12 pb-16 pt-12 sm:pb-20 sm:pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:py-24">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.65, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-2xl text-start"
          >
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/15 bg-primary-soft/80 px-3 py-1.5 text-[11px] font-medium text-primary sm:text-xs">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/45" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
              </span>
              {t("eyebrow")}
            </span>
            <h1 className="mt-5 text-balance text-[2.25rem] font-bold leading-[1.15] tracking-[-0.045em] text-foreground sm:text-5xl lg:text-[3.6rem]">
              {t("title")}
              <span className="mt-1 block text-primary">{t("titleAccent")}</span>
            </h1>
            <p className="mt-5 max-w-xl text-pretty text-[15px] leading-7 text-muted-foreground sm:text-base sm:leading-8">
              {t("description")}
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link href="/dashboard">
                  {t("primaryCta")}
                  <ArrowLeft className="rtl:rotate-0 ltr:rotate-180" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="w-full sm:w-auto">
                <Link href="/signup">{t("secondaryCta")}</Link>
              </Button>
            </div>
            <div className="mt-6 flex items-start gap-2.5 text-[12px] leading-5 text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>{t("trust")}</span>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 22, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{
              duration: reduceMotion ? 0 : 0.75,
              delay: reduceMotion ? 0 : 0.08,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="relative mx-auto w-full max-w-[480px]"
          >
            <div className="absolute -start-8 -top-8 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
            <div className="absolute -bottom-8 -end-8 h-44 w-44 rounded-full bg-emerald-300/10 blur-3xl" />
            <div className="relative rounded-[2rem] border border-border/70 bg-card/90 p-3 shadow-lift backdrop-blur sm:p-4">
              <div className="rounded-[1.5rem] border border-border/60 bg-background/75 p-5 sm:p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                      {t("preview.label")}
                    </p>
                    <div className="mt-2 flex items-baseline gap-1.5">
                      <span className="numeric text-[3.4rem] font-semibold leading-none tracking-[-0.06em] text-foreground">
                        112
                      </span>
                      <span className="text-sm font-medium text-muted-foreground">mg/dL</span>
                    </div>
                  </div>
                  <Badge variant="inRange" className="gap-1.5 px-3 py-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-status-inRange" />
                    {t("preview.status")}
                  </Badge>
                </div>

                <div className="relative mt-6 overflow-hidden rounded-xl border border-border/55 bg-card px-2 pb-2 pt-5">
                  <div className="absolute inset-x-2 top-[36%] h-[36%] rounded-md bg-primary/[0.075]" />
                  <svg
                    viewBox="0 0 360 120"
                    preserveAspectRatio="none"
                    className="h-28 w-full"
                    role="img"
                    aria-label={t("preview.trend")}
                  >
                    <defs>
                      <linearGradient id="landing-line" x1="0" y1="0" x2="1" y2="0">
                        <stop stopColor="#14B8A6" stopOpacity="0.65" />
                        <stop offset="1" stopColor="#0F766E" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M0 87 C25 82 38 64 60 69 C82 74 95 95 118 88 C140 81 151 48 174 52 C198 56 209 74 231 68 C252 62 266 39 288 44 C310 49 325 65 360 47"
                      fill="none"
                      stroke="url(#landing-line)"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                    />
                    <g fill="#0F766E" stroke="#F7FBFA" strokeWidth="2">
                      <circle cx="60" cy="69" r="4" />
                      <circle cx="118" cy="88" r="4" fill="#D97706" />
                      <circle cx="174" cy="52" r="4" />
                      <circle cx="231" cy="68" r="4" />
                      <circle cx="288" cy="44" r="4" />
                      <circle cx="360" cy="47" r="4" />
                    </g>
                  </svg>
                  <div className="flex items-center justify-between px-2 pb-1 text-[9px] text-muted-foreground/75">
                    <span>{t("preview.rangeLabel")}</span>
                    <span dir="ltr" className="numeric">{t("preview.range")}</span>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-border/55 pt-4">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-status-inRangeSoft text-status-inRange">
                      <Check className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-xs font-medium text-foreground">{t("preview.context")}</p>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">{t("preview.time")}</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-medium text-primary">{t("preview.trend")}</span>
                </div>
              </div>
            </div>

            <div className="absolute -bottom-4 start-4 hidden rounded-xl border border-border/70 bg-card/95 px-3.5 py-2.5 shadow-soft backdrop-blur sm:block">
              <p className="text-[10px] text-muted-foreground">{t("preview.rangeLabel")}</p>
              <p dir="ltr" className="numeric mt-0.5 text-sm font-semibold">70–180 mg/dL</p>
            </div>
            <div className="absolute -end-2 top-24 hidden rounded-xl border border-border/70 bg-card/95 px-3 py-2 shadow-soft backdrop-blur sm:block">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-status-inRange" />
                <span className="text-[11px] font-medium">{t("preview.status")}</span>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      <section id="features" className="container scroll-mt-24 py-16 sm:py-20">
        <Reveal className="mx-auto max-w-2xl text-center">
          <h2 className="text-balance text-2xl font-bold tracking-[-0.03em] sm:text-3xl">
            {t("featuresTitle")}
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground sm:text-base">
            {t("featuresSubtitle")}
          </p>
        </Reveal>
        <div className="mt-9 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((feature, index) => {
            const Icon = feature.icon;
            return (
              <Reveal key={feature.title} delay={index * 0.05}>
                <div className="group h-full rounded-2xl border border-border/75 bg-card p-5 shadow-sm transition-[border-color,box-shadow,transform] duration-300 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-soft">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                    <Icon className="h-[19px] w-[19px]" />
                  </span>
                  <h3 className="mt-4 text-[15px] font-semibold tracking-tight">{feature.title}</h3>
                  <p className="mt-2 text-[13px] leading-6 text-muted-foreground">
                    {feature.description}
                  </p>
                </div>
              </Reveal>
            );
          })}
        </div>
      </section>

      <section className="border-y border-border/50 bg-card/35 py-16 sm:py-20">
        <div className="container">
          <Reveal className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
              {common("localMode")} · {common("accountMode")}
            </p>
            <h2 className="mt-3 text-balance text-2xl font-bold tracking-[-0.03em] sm:text-3xl">
              {t("modesTitle")}
            </h2>
          </Reveal>
          <div className="mt-8 grid gap-4 lg:grid-cols-2">
            <Reveal>
              <div className="h-full rounded-2xl border border-border/75 bg-background p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-muted text-foreground">
                    <Smartphone className="h-5 w-5" />
                  </span>
                  <Badge variant="secondary">{common("localMode")}</Badge>
                </div>
                <h3 className="mt-5 text-lg font-semibold tracking-tight">{t("localTitle")}</h3>
                <p className="mt-2 max-w-lg text-sm leading-6 text-muted-foreground">
                  {t("localDesc")}
                </p>
                <Button asChild variant="outline" className="mt-5 w-full sm:w-auto">
                  <Link href="/dashboard">{t("primaryCta")}</Link>
                </Button>
              </div>
            </Reveal>
            <Reveal delay={0.06}>
              <div className="h-full rounded-2xl border border-primary/20 bg-primary-soft/45 p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
                    <Cloud className="h-5 w-5" />
                  </span>
                  <Badge variant="public">{common("accountMode")}</Badge>
                </div>
                <h3 className="mt-5 text-lg font-semibold tracking-tight">{t("accountTitle")}</h3>
                <p className="mt-2 max-w-lg text-sm leading-6 text-muted-foreground">
                  {t("accountDesc")}
                </p>
                <Button asChild className="mt-5 w-full sm:w-auto">
                  <Link href="/signup">{t("secondaryCta")}</Link>
                </Button>
              </div>
            </Reveal>
          </div>
          <Reveal className="mt-4 flex items-start gap-2.5 rounded-xl border border-border/65 bg-background/70 px-4 py-3 text-[12px] leading-5 text-muted-foreground">
            <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>{t("accountNote")}</span>
          </Reveal>
        </div>
      </section>

      <section className="container grid gap-10 py-16 sm:py-20 lg:grid-cols-2 lg:items-center lg:gap-16">
        <Reveal>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
            {t("rangesTitle")}
          </p>
          <h2 className="mt-3 text-balance text-2xl font-bold tracking-[-0.03em] sm:text-3xl">
            <span dir="ltr">70–180</span>{" "}<span className="text-lg font-medium text-muted-foreground">mg/dL</span>
          </h2>
          <p className="mt-4 max-w-xl text-sm leading-7 text-muted-foreground">{t("rangesDesc")}</p>
          <div className="mt-6 space-y-2 text-[12px] text-muted-foreground">
            {["< 54 mg/dL", "54–69 mg/dL", "70–180 mg/dL", "181–250 mg/dL", "> 250 mg/dL"].map(
              (range, index) => (
                <div key={range} className="flex items-center gap-2.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{
                      backgroundColor: [
                        "var(--status-very-low)",
                        "var(--status-low)",
                        "var(--status-in-range)",
                        "var(--status-high)",
                        "var(--status-very-high)",
                      ][index],
                    }}
                  />
                  <span dir="ltr" className="numeric">{range}</span>
                </div>
              ),
            )}
          </div>
          <p className="mt-5 text-[10px] leading-5 text-muted-foreground/75">{t("sources")}</p>
        </Reveal>
        <Reveal delay={0.06}>
          <div className="rounded-2xl border border-border/75 bg-card p-5 shadow-soft sm:p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">{t("privacyTitle")}</p>
                <p className="mt-1 text-xs text-muted-foreground">{t("privacyDesc")}</p>
              </div>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                <ShieldCheck className="h-5 w-5" />
              </span>
            </div>
            <div className="mt-6 overflow-hidden rounded-xl border border-border/60">
              <div className="flex h-3 w-full" aria-hidden="true">
                <span className="w-[6%] bg-status-veryLow" />
                <span className="w-[8%] bg-status-low" />
                <span className="w-[46%] bg-status-inRange" />
                <span className="w-[18%] bg-status-high" />
                <span className="w-[22%] bg-status-veryHigh" />
              </div>
              <div className="grid grid-cols-5 gap-px border-t border-border/60 bg-border/60">
                {(["veryLow", "low", "inRange", "high", "veryHigh"] as const).map(
                  (status, index) => (
                    <div key={status} className="bg-card px-1 py-2 text-center">
                      <span
                        className="mx-auto mb-1 block h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: [
                            "var(--status-very-low)",
                            "var(--status-low)",
                            "var(--status-in-range)",
                            "var(--status-high)",
                            "var(--status-very-high)",
                          ][index],
                        }}
                      />
                      <span className="block text-[9px] leading-3 text-muted-foreground">
                        {charts(status)}
                      </span>
                    </div>
                  ),
                )}
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2 text-[10px] text-muted-foreground/75">
              <LockKeyhole className="h-3.5 w-3.5" />
              <span>{t("sources")}</span>
            </div>
          </div>
        </Reveal>
      </section>

      <section className="container pb-6 pt-4 sm:pb-10">
        <Reveal>
          <div className="rounded-2xl border border-border/70 bg-card/70 p-5 shadow-sm sm:p-6">
            <div className="sm:flex sm:items-end sm:justify-between sm:gap-6">
              <div>
                <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
                  {t("contentTitle")}
                </h2>
                <p className="mt-1.5 text-[12px] leading-6 text-muted-foreground">
                  {t("contentDesc")}
                </p>
              </div>
              <div className="mt-4 grid gap-2 sm:mt-0 sm:grid-cols-2 lg:grid-cols-5">
                {[
                  { href: "/guide", label: nav("guide"), icon: Compass },
                  { href: "/diabetes", label: t("diabetesLink"), icon: HeartPulse },
                  { href: "/about", label: t("aboutLink"), icon: BookOpen },
                  { href: "/terms", label: t("termsLink"), icon: Scale },
                  { href: "/privacy", label: t("privacyLink"), icon: ShieldCheck },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="group inline-flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-background px-3 py-2.5 text-[12px] font-medium text-foreground transition-colors hover:border-primary/25 hover:text-primary"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        {item.label}
                      </span>
                      <ArrowLeft className="h-3 w-3 text-muted-foreground transition-transform group-hover:-translate-x-0.5 rtl:rotate-180 rtl:group-hover:translate-x-0.5" aria-hidden="true" />
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      <section className="container pb-20 pt-4">
        <Reveal>
          <div className="relative overflow-hidden rounded-[2rem] border border-primary/20 bg-primary px-6 py-10 text-primary-foreground shadow-lift sm:px-10 sm:py-12">
            <div className="pointer-events-none absolute -end-12 -top-16 h-52 w-52 rounded-full border-[28px] border-white/5" />
            <div className="pointer-events-none absolute -bottom-20 start-10 h-48 w-48 rounded-full bg-white/5 blur-2xl" />
            <div className="relative max-w-xl">
              <h2 className="text-balance text-2xl font-bold tracking-[-0.03em] sm:text-3xl">
                {t("ctaTitle")}
              </h2>
              <p className="mt-3 text-sm leading-6 text-primary-foreground/80">{t("ctaDesc")}</p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg" variant="secondary" className="w-full sm:w-auto">
                  <Link href="/dashboard">{t("primaryCta")}</Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="ghost"
                  className="w-full text-primary-foreground hover:bg-white/10 hover:text-primary-foreground sm:w-auto"
                >
                  <Link href="/signup">{t("secondaryCta")}</Link>
                </Button>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </>
  );
}
