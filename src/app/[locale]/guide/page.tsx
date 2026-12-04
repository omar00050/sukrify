import type { Metadata } from "next";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { getLocale } from "next-intl/server";
import {
  ArrowLeft,
  Camera,
  FileText,
  HelpCircle,
  Layers,
  PencilLine,
  Rocket,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Syringe,
  Users,
  UsersRound,
  LineChart,
} from "lucide-react";
import { JsonLd } from "@/components/seo/json-ld";
import {
  GUIDE_FAQ,
  GUIDE_SECTIONS,
  guideCopy,
  type GuideLocale,
  type GuideScreenshot,
} from "@/content/guide";
import { breadcrumbStructuredData, buildPageMetadata, faqStructuredData, siteName } from "@/lib/seo";
import type { AppLocale } from "@/lib/dates";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await getLocale()) as AppLocale;
  return buildPageMetadata({ page: "guide", locale });
}

const ICONS = {
  start: Rocket,
  users: Users,
  pencil: PencilLine,
  camera: Camera,
  layers: Layers,
  syringe: Syringe,
  chart: LineChart,
  share: Share2,
  usersRound: UsersRound,
  fileText: FileText,
  install: Smartphone,
  help: HelpCircle,
} as const;

const UI = {
  ar: {
    eyebrow: "دليل الاستخدام",
    title: "كل ما تحتاجه لتتبع القراءات بهدوء",
    intro:
      "دليل عملي قصير يشرح سُكريفاي من أول ملف حتى تقرير الطبيب: التسجيل اليدوي، القراءة بالكاميرا، الدفعات، المشاركة، والإشعارات.",
    breadcrumbHome: "الرئيسية",
    toc: "محتويات الدليل",
    steps: "الخطوات",
    tip: "نصيحة",
    note: "تنبيه صحي",
    screenshot: "لقطة من التطبيق",
    faqTitle: "الأسئلة الشائعة",
    faqIntro: "إجابات سريعة عن أكثر ما يسأل عنه المستخدمون قبل البدء.",
    summary: "١٢ قسماً · تحديث ديسمبر ٢٠٢٦",
    ctaTitle: "جاهز لتسجيل أول قراءة؟",
    ctaDesc: "ابدأ مجاناً على هذا الجهاز دون حساب، أو أنشئ حساباً لمزامنة ملفاتك بين الأجهزة.",
    ctaPrimary: "افتح لوحة التحكم",
    ctaSecondary: "تعرّف على سُكريفاي",
    questions: "أسئلة",
  },
  en: {
    eyebrow: "User guide",
    title: "Everything you need to track calmly",
    intro:
      "A short practical guide to Sukrify, from your first profile to a doctor-ready report: manual entry, camera reading, batches, sharing, and notifications.",
    breadcrumbHome: "Home",
    toc: "In this guide",
    steps: "Steps",
    tip: "Tip",
    note: "Health note",
    screenshot: "App screenshot",
    faqTitle: "Frequently asked questions",
    faqIntro: "Quick answers to what people ask most before getting started.",
    summary: "12 sections · updated December 2026",
    ctaTitle: "Ready to log your first reading?",
    ctaDesc: "Start free on this device with no account, or create an account to sync across devices.",
    ctaPrimary: "Open the dashboard",
    ctaSecondary: "About Sukrify",
    questions: "Questions",
  },
} as const;

function GuideScreenshotFigure({
  shot,
  locale,
  labels,
}: {
  shot: GuideScreenshot;
  locale: GuideLocale;
  labels: { screenshot: string };
}) {
  const alt = guideCopy(locale, shot.alt);
  return (
    <figure className="mx-auto mt-7 w-full max-w-sm">
      <div className="relative rounded-[2rem] border border-border/80 bg-card p-2.5 shadow-lift">
        <div className="pointer-events-none absolute inset-x-0 top-2.5 z-10 flex justify-center">
          <span className="h-1.5 w-16 rounded-full bg-foreground/10" aria-hidden="true" />
        </div>
        <div className="overflow-hidden rounded-[1.5rem] border border-border/60 bg-muted">
          <Image
            src={`/guide/${shot.key}-${locale}-light.webp`}
            width={780}
            height={1688}
            alt={alt}
            sizes="(min-width: 1024px) 340px, 80vw"
            className="block h-auto w-full dark:hidden"
            loading="lazy"
          />
          <Image
            src={`/guide/${shot.key}-${locale}-dark.webp`}
            width={780}
            height={1688}
            alt={alt}
            sizes="(min-width: 1024px) 340px, 80vw"
            className="hidden h-auto w-full dark:block"
            loading="lazy"
          />
        </div>
      </div>
      <figcaption className="mt-3 text-center text-[11px] leading-5 text-muted-foreground">
        <span className="sr-only">{labels.screenshot}: </span>
        {guideCopy(locale, shot.caption)}
      </figcaption>
    </figure>
  );
}

export default async function GuidePage() {
  const locale = (await getLocale()) as AppLocale;
  const copy = UI[locale];
  const name = siteName(locale);
  const breadcrumb = breadcrumbStructuredData("guide", locale);
  const faq = faqStructuredData(
    GUIDE_FAQ.map((item) => ({
      question: guideCopy(locale, item.question),
      answer: guideCopy(locale, item.answer),
    })),
  );
  const tocItems = [
    ...GUIDE_SECTIONS.map((section, index) => ({
      id: section.id,
      label: guideCopy(locale, section.title),
      index: index + 1,
    })),
    { id: "faq", label: copy.faqTitle, index: GUIDE_SECTIONS.length + 1 },
  ];

  return (
    <div className="border-b border-border/40">
      {breadcrumb ? <JsonLd data={breadcrumb} /> : null}
      <JsonLd data={faq} />

      <div className="relative overflow-hidden border-b border-border/45">
        <div className="pointer-events-none absolute inset-0 medical-grid opacity-35" aria-hidden="true" />
        <div className="container relative py-12 sm:py-16">
          <nav
            aria-label={locale === "ar" ? "مسار التنقل" : "Breadcrumb"}
            className="flex items-center gap-2 text-[11px] text-muted-foreground"
          >
            <Link href="/" className="transition-colors hover:text-primary">
              {copy.breadcrumbHome}
            </Link>
            <span aria-hidden="true" className="text-muted-foreground/50">
              /
            </span>
            <span className="font-medium text-foreground">{copy.eyebrow}</span>
          </nav>
          <div className="mt-5 max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/15 bg-primary-soft/80 px-3 py-1.5 text-[11px] font-medium text-primary">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {copy.eyebrow}
            </span>
            <h1 className="mt-4 text-balance text-3xl font-bold tracking-[-0.04em] sm:text-4xl lg:text-[2.9rem] lg:leading-[1.12]">
              {copy.title}
            </h1>
            <p className="mt-4 max-w-2xl text-pretty text-sm leading-7 text-muted-foreground sm:text-base sm:leading-8">
              {copy.intro}
            </p>
            <p className="mt-3 text-[11px] font-medium text-muted-foreground/80">{copy.summary}</p>
          </div>
        </div>
      </div>

      <div className="container grid gap-10 py-10 lg:grid-cols-[248px_minmax(0,1fr)] lg:gap-14 lg:py-14">
        <aside className="lg:relative">
          <nav
            aria-label={copy.toc}
            className="rounded-2xl border border-border/70 bg-card/70 p-4 shadow-sm lg:sticky lg:top-24"
          >
            <h2 className="px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-foreground/80">
              {copy.toc}
            </h2>
            <ol className="mt-3 space-y-0.5">
              {tocItems.map((item) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    className="group flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-[12px] leading-5 text-muted-foreground transition-colors hover:bg-primary-soft/60 hover:text-primary"
                  >
                    <span className="numeric mt-px w-4 shrink-0 text-[10px] font-semibold text-primary">
                      {String(item.index).padStart(2, "0")}
                    </span>
                    <span>{item.label}</span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </aside>

        <div className="min-w-0 space-y-5">
          {GUIDE_SECTIONS.map((section, index) => {
            const Icon = ICONS[section.icon];
            return (
              <section
                key={section.id}
                id={section.id}
                className="scroll-mt-24 rounded-2xl border border-border/70 bg-card p-5 shadow-sm sm:p-7"
              >
                <div className="flex items-start gap-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <Icon className="h-[19px] w-[19px]" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="numeric text-[10px] font-semibold uppercase tracking-[0.16em] text-primary">
                      {String(index + 1).padStart(2, "0")}
                    </p>
                    <h2 className="mt-0.5 text-lg font-semibold tracking-tight sm:text-xl">
                      {guideCopy(locale, section.title)}
                    </h2>
                  </div>
                </div>

                <p className="mt-4 text-[13px] leading-7 text-muted-foreground sm:text-sm">
                  {guideCopy(locale, section.intro)}
                </p>

                {section.steps?.length ? (
                  <div className="mt-4">
                    <h3 className="sr-only">{copy.steps}</h3>
                    <ol className="space-y-2.5">
                      {section.steps.map((step, stepIndex) => (
                        <li key={stepIndex} className="flex gap-3 text-[13px] leading-6">
                          <span className="numeric mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
                            {stepIndex + 1}
                          </span>
                          <span className="text-foreground/85">{guideCopy(locale, step)}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : null}

                {section.tips?.length ? (
                  <div className="mt-4 space-y-2">
                    {section.tips.map((tip, tipIndex) => (
                      <div
                        key={tipIndex}
                        className="rounded-xl border border-primary/15 bg-primary-soft/50 px-3.5 py-2.5 text-[12px] leading-6 text-foreground/80"
                      >
                        <span className="me-1.5 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-primary">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          {copy.tip}
                        </span>
                        {guideCopy(locale, tip)}
                      </div>
                    ))}
                  </div>
                ) : null}

                {section.note ? (
                  <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-3.5 py-2.5 text-[12px] leading-6 text-foreground/80">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    <span>
                      <span className="me-1 font-semibold text-amber-700 dark:text-amber-400">{copy.note}:</span>
                      {guideCopy(locale, section.note)}
                    </span>
                  </div>
                ) : null}

                {section.screenshot ? (
                  <GuideScreenshotFigure
                    shot={section.screenshot}
                    locale={locale}
                    labels={{ screenshot: copy.screenshot }}
                  />
                ) : null}
              </section>
            );
          })}

          <section
            id="faq"
            className="scroll-mt-24 rounded-2xl border border-border/70 bg-card p-5 shadow-sm sm:p-7"
          >
            <div className="flex items-start gap-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <HelpCircle className="h-[19px] w-[19px]" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-lg font-semibold tracking-tight sm:text-xl">{copy.faqTitle}</h2>
                <p className="mt-1 text-[13px] leading-6 text-muted-foreground">{copy.faqIntro}</p>
              </div>
            </div>
            <div className="mt-5 divide-y divide-border/60">
              {GUIDE_FAQ.map((item) => (
                <details key={item.question.en} className="group py-3.5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[13px] font-medium text-foreground marker:hidden [&::-webkit-details-marker]:hidden">
                    <span>{guideCopy(locale, item.question)}</span>
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border/80 text-muted-foreground transition-transform group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="mt-2 pe-8 text-[12px] leading-6 text-muted-foreground">
                    {guideCopy(locale, item.answer)}
                  </p>
                </details>
              ))}
            </div>
          </section>

          <section className="relative overflow-hidden rounded-2xl border border-primary/20 bg-primary px-6 py-8 text-primary-foreground shadow-lift sm:px-8">
            <div className="pointer-events-none absolute -end-10 -top-14 h-44 w-44 rounded-full border-[24px] border-white/5" aria-hidden="true" />
            <h2 className="relative text-xl font-bold tracking-tight sm:text-2xl">{copy.ctaTitle}</h2>
            <p className="relative mt-2 max-w-xl text-[13px] leading-6 text-primary-foreground/80">
              {copy.ctaDesc}
            </p>
            <div className="relative mt-5 flex flex-col gap-2.5 sm:flex-row">
              <Link
                href="/dashboard"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-white px-4 text-[13px] font-semibold text-[#00246C] transition-colors hover:bg-white/90"
              >
                {copy.ctaPrimary}
                <ArrowLeft className="h-4 w-4 ltr:rotate-180" aria-hidden="true" />
              </Link>
              <Link
                href="/about"
                className="inline-flex h-10 items-center justify-center rounded-xl border border-white/25 px-4 text-[13px] font-semibold text-primary-foreground transition-colors hover:bg-white/10"
              >
                {copy.ctaSecondary}
              </Link>
            </div>
            <p className="relative mt-4 text-[10px] text-primary-foreground">{name}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
