import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import { getLocale } from "next-intl/server";
import { ArrowUpRight, FileText, Globe2, HeartPulse, Map, ShieldCheck } from "lucide-react";
import { JsonLd } from "@/components/seo/json-ld";
import { GUIDE_SECTIONS, guideCopy } from "@/content/guide";
import { breadcrumbStructuredData, buildPageMetadata, siteName } from "@/lib/seo";
import type { AppLocale } from "@/lib/dates";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await getLocale()) as AppLocale;
  return buildPageMetadata({ page: "sitemap", locale });
}

const UI = {
  ar: {
    eyebrow: "خريطة الموقع",
    title: "كل صفحات سُكريفاي في مكان واحد",
    intro:
      "دليل سريع لكل ما هو متاح للعامة: الصفحات الرئيسية، أقسام دليل الاستخدام، الصفحات القانونية، والملفات التقنية لمحركات البحث.",
    home: "الرئيسية",
    main: "الصفحات الرئيسية",
    guide: "دليل الاستخدام",
    diabetes: "دليل السكري",
    legal: "القانونية والثقة",
    technical: "تقني",
    links: {
      "/": "الرئيسية",
      "/dashboard": "لوحة التحكم",
      "/guide": "دليل الاستخدام",
      "/diabetes": "دليل السكري",
      "/diabetes/what-is-diabetes": "ما هو السكري؟",
      "/diabetes/types": "أنواع السكري",
      "/diabetes/symptoms": "أعراض السكري",
      "/diabetes/blood-sugar-levels": "معدل السكر الطبيعي",
      "/diabetes/hba1c": "السكر التراكمي HbA1c",
      "/diabetes/high-and-low": "هبوط السكر وارتفاعه",
      "/diabetes/measure-at-home": "قياس السكر في المنزل",
      "/about": "عن سُكريفاي",
      "/login": "تسجيل الدخول",
      "/signup": "إنشاء حساب",
      "/terms": "شروط الاستخدام",
      "/privacy": "سياسة الخصوصية",
      "/LICENSE.txt": "رخصة المشروع (Apache 2.0)",
      "/sitemap.xml": "خريطة الموقع لمحركات البحث",
      "/robots.txt": "ملف robots",
      "/manifest.webmanifest": "بيان تطبيق الويب (PWA)",
    },
    guideNote: "١٢ قسماً تشرح التطبيق من أول ملف حتى تقرير الطبيب.",
    xmlCta: "عرض sitemap.xml",
    language: "اللغة",
    languageNote: "المحتوى متاح بالعربية والإنجليزية. تفضيلك يُحفظ في هذا المتصفح.",
    arabic: "العربية",
    english: "English",
    xmlTitle: "ملف خريطة الموقع",
    xmlDesc: "ملف sitemap.xml موجّه لمحركات البحث ويحدّث تلقائياً مع كل صفحة جديدة.",
  },
  en: {
    eyebrow: "Site map",
    title: "Every Sukrify page in one place",
    intro:
      "A quick directory of everything public: main pages, user guide sections, legal pages, and the technical discovery files.",
    home: "Home",
    main: "Main pages",
    guide: "User guide",
    diabetes: "Diabetes guide",
    legal: "Legal and trust",
    technical: "Technical",
    links: {
      "/": "Home",
      "/dashboard": "Dashboard",
      "/guide": "User guide",
      "/diabetes": "Diabetes guide",
      "/diabetes/what-is-diabetes": "What is diabetes?",
      "/diabetes/types": "Types of diabetes",
      "/diabetes/symptoms": "Diabetes symptoms",
      "/diabetes/blood-sugar-levels": "Normal blood sugar levels",
      "/diabetes/hba1c": "HbA1c (A1C)",
      "/diabetes/high-and-low": "High and low blood sugar",
      "/diabetes/measure-at-home": "Checking at home",
      "/about": "About Sukrify",
      "/login": "Sign in",
      "/signup": "Create account",
      "/terms": "Terms of Use",
      "/privacy": "Privacy Policy",
      "/LICENSE.txt": "Project license (Apache 2.0)",
      "/sitemap.xml": "XML sitemap for search engines",
      "/robots.txt": "robots.txt",
      "/manifest.webmanifest": "Web app manifest (PWA)",
    },
    guideNote: "12 sections covering the app from the first profile to a doctor-ready report.",
    xmlCta: "Open sitemap.xml",
    language: "Language",
    languageNote: "Content is available in Arabic and English. Your preference is saved in this browser.",
    arabic: "العربية",
    english: "English",
    xmlTitle: "XML sitemap",
    xmlDesc: "The sitemap.xml file is built for search engines and updates automatically with every public page.",
  },
} as const;

const MAIN_PAGES = ["/", "/dashboard", "/guide", "/about", "/login", "/signup"] as const;
const DIABETES_LINKS = [
  "/diabetes",
  "/diabetes/what-is-diabetes",
  "/diabetes/types",
  "/diabetes/symptoms",
  "/diabetes/blood-sugar-levels",
  "/diabetes/hba1c",
  "/diabetes/high-and-low",
  "/diabetes/measure-at-home",
] as const;
const LEGAL_PAGES = ["/terms", "/privacy", "/LICENSE.txt"] as const;
const TECH_FILES = ["/sitemap.xml", "/robots.txt", "/manifest.webmanifest"] as const;

export default async function SiteMapPage() {
  const locale = (await getLocale()) as AppLocale;
  const copy = UI[locale];
  const name = siteName(locale);
  const breadcrumb = breadcrumbStructuredData("sitemap", locale);
  const groups = [
    { id: "main", title: copy.main, icon: Map, links: MAIN_PAGES.map((href) => ({ href, label: copy.links[href] })) },
    { id: "diabetes", title: copy.diabetes, icon: HeartPulse, links: DIABETES_LINKS.map((href) => ({ href, label: copy.links[href] })) },
    { id: "legal", title: copy.legal, icon: ShieldCheck, links: LEGAL_PAGES.map((href) => ({ href, label: copy.links[href] })) },
    { id: "technical", title: copy.technical, icon: FileText, links: TECH_FILES.map((href) => ({ href, label: copy.links[href] })) },
  ];

  return (
    <div className="border-b border-border/40">
      {breadcrumb ? <JsonLd data={breadcrumb} /> : null}
      <div className="relative overflow-hidden border-b border-border/45">
        <div className="pointer-events-none absolute inset-0 medical-grid opacity-35" aria-hidden="true" />
        <div className="container relative py-12 sm:py-16">
          <nav
            aria-label={locale === "ar" ? "مسار التنقل" : "Breadcrumb"}
            className="flex items-center gap-2 text-[11px] text-muted-foreground"
          >
            <Link href="/" className="transition-colors hover:text-primary">
              {copy.home}
            </Link>
            <span aria-hidden="true" className="text-muted-foreground/50">
              /
            </span>
            <span className="font-medium text-foreground">{copy.eyebrow}</span>
          </nav>
          <div className="mt-5 max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/15 bg-primary-soft/80 px-3 py-1.5 text-[11px] font-medium text-primary">
              <Map className="h-3.5 w-3.5" aria-hidden="true" />
              {copy.eyebrow}
            </span>
            <h1 className="mt-4 text-balance text-3xl font-bold tracking-[-0.04em] sm:text-4xl">
              {copy.title}
            </h1>
            <p className="mt-4 max-w-2xl text-pretty text-sm leading-7 text-muted-foreground sm:text-base sm:leading-8">
              {copy.intro}
            </p>
          </div>
        </div>
      </div>

      <div className="container grid gap-5 py-10 sm:grid-cols-2 lg:grid-cols-3 lg:py-14">
        {groups.map((group) => {
          const Icon = group.icon;
          return (
            <section
              key={group.id}
              className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm"
              aria-labelledby={`sitemap-${group.id}`}
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-soft text-primary">
                  <Icon className="h-[17px] w-[17px]" aria-hidden="true" />
                </span>
                <h2 id={`sitemap-${group.id}`} className="text-sm font-semibold tracking-tight">
                  {group.title}
                </h2>
              </div>
              <ul className="mt-3.5 space-y-0.5">
                {group.links.map((link) => {
                  const isFile = /\.(txt|xml|webmanifest)$/.test(link.href);
                  const className =
                    "group flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-[12px] leading-6 text-muted-foreground transition-colors hover:bg-primary-soft/60 hover:text-primary";
                  return (
                    <li key={link.href}>
                      {isFile ? (
                        <a href={link.href} className={className}>
                          <span>{link.label}</span>
                          <ArrowUpRight className="h-3 w-3 shrink-0 text-muted-foreground/50 transition-transform group-hover:-translate-y-0.5 group-hover:text-primary" aria-hidden="true" />
                        </a>
                      ) : (
                        <Link href={link.href} className={className}>
                          <span>{link.label}</span>
                          <ArrowUpRight className="h-3 w-3 shrink-0 text-muted-foreground/50 transition-transform group-hover:-translate-y-0.5 group-hover:text-primary" aria-hidden="true" />
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}

        <section
          className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm sm:col-span-2"
          aria-labelledby="sitemap-guide"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <FileText className="h-[17px] w-[17px]" aria-hidden="true" />
            </span>
            <div>
              <h2 id="sitemap-guide" className="text-sm font-semibold tracking-tight">
                {copy.guide}
              </h2>
              <p className="text-[11px] text-muted-foreground">{copy.guideNote}</p>
            </div>
          </div>
          <ol className="mt-3.5 grid gap-x-6 gap-y-0.5 sm:grid-cols-2">
            {GUIDE_SECTIONS.map((section, index) => (
              <li key={section.id}>
                <Link
                  href={`/guide#${section.id}`}
                  className="flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-[12px] leading-6 text-muted-foreground transition-colors hover:bg-primary-soft/60 hover:text-primary"
                >
                  <span className="numeric mt-px w-4 shrink-0 text-[10px] font-semibold text-primary">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  {guideCopy(locale, section.title)}
                </Link>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm" aria-labelledby="sitemap-language">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <Globe2 className="h-[17px] w-[17px]" aria-hidden="true" />
            </span>
            <h2 id="sitemap-language" className="text-sm font-semibold tracking-tight">
              {copy.language}
            </h2>
          </div>
          <p className="mt-2.5 text-[11px] leading-5 text-muted-foreground">{copy.languageNote}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href="/"
              locale="ar"
              hrefLang="ar"
              className="inline-flex h-8 items-center rounded-lg border border-border/70 bg-background px-3 text-[11px] font-medium text-foreground transition-colors hover:border-primary/25 hover:text-primary"
              lang="ar"
            >
              {copy.arabic}
            </Link>
            <Link
              href="/"
              locale="en"
              hrefLang="en"
              className="inline-flex h-8 items-center rounded-lg border border-border/70 bg-background px-3 text-[11px] font-medium text-foreground transition-colors hover:border-primary/25 hover:text-primary"
              lang="en"
            >
              {copy.english}
            </Link>
          </div>
          <div className="mt-4 border-t border-border/60 pt-3">
            <p className="text-[11px] font-semibold text-foreground">{copy.xmlTitle}</p>
            <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{copy.xmlDesc}</p>
            <a
              href="/sitemap.xml"
              className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-primary underline-offset-4 hover:underline"
            >
              {copy.xmlCta}
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </section>
      </div>

      <div className="container pb-12">
        <p className="text-[10px] text-muted-foreground/75">{name} · {copy.eyebrow}</p>
      </div>
    </div>
  );
}
