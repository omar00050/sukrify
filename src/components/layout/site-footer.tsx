"use client";

import { useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { usePathname } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { Facebook, Heart } from "lucide-react";
import { Logo, LogoMark } from "@/components/brand/logo";
import { SITE_CONFIG } from "@/config/site";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { cn } from "@/lib/utils";

const PUBLIC_PAGES = new Set([
  "/",
  "/about",
  "/guide",
  "/sitemap",
  "/terms",
  "/privacy",
  "/login",
  "/signup",
]);

function FooterWordmark() {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "180px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="relative mt-10 overflow-hidden" aria-hidden="true">
      <div ref={ref} className={cn("footer-wordmark", visible && "is-visible")}>
        SUKRIFY
      </div>
    </div>
  );
}

function FooterLink({
  href,
  children,
  external,
  raw,
}: {
  href: string;
  children: React.ReactNode;
  external?: boolean;
  raw?: boolean;
}) {
  if (raw) {
    return (
      <a
        href={href}
        className="text-[12px] leading-6 text-muted-foreground transition-colors hover:text-primary"
      >
        {children}
      </a>
    );
  }
  if (external) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[12px] leading-6 text-muted-foreground transition-colors hover:text-primary"
      >
        {children}
      </a>
    );
  }
  return (
    <Link
      href={href}
      className="text-[12px] leading-6 text-muted-foreground transition-colors hover:text-primary"
    >
      {children}
    </Link>
  );
}

function Credits({ year }: { year: number }) {
  const t = useTranslations("Footer");
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-muted-foreground/85">
      <span>
        © {year} {t("allRights")}{" "}
        <a
          href="https://www.devxor.team"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-foreground/85 underline-offset-2 hover:text-primary hover:underline"
        >
          DevXor Team
        </a>
      </span>
      <span aria-hidden="true" className="text-muted-foreground/40">
        ·
      </span>
      <span className="inline-flex items-center gap-1">
        {t("madeWith")}
        <Heart className="h-3 w-3 fill-red-500 text-red-500" aria-hidden="true" />
        <a
          href="https://farghaly.dev"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-foreground/85 underline-offset-2 hover:text-primary hover:underline"
        >
          Omar Farghaly
        </a>
      </span>
    </div>
  );
}

function CompactFooter() {
  const t = useTranslations("Footer");
  const common = useTranslations("Common");
  const year = new Date().getFullYear();
  return (
    <footer className="mt-12 border-t border-border/60 bg-card/30">
      <div className="container flex flex-col gap-4 py-5 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <LogoMark size={22} />
          <span className="font-semibold text-foreground">{common("appName")}</span>
          <span className="hidden text-muted-foreground/70 sm:inline">· {t("tagline")}</span>
        </div>
        <nav
          aria-label={t("explore")}
          className="flex flex-wrap items-center gap-x-4 gap-y-1"
        >
          <Link href="/guide" className="transition-colors hover:text-primary">
            {t("howToUse")}
          </Link>
          <Link href="/about" className="transition-colors hover:text-primary">
            {t("about")}
          </Link>
          <Link href="/privacy" className="transition-colors hover:text-primary">
            {t("privacyPolicy")}
          </Link>
          <Link href="/terms" className="transition-colors hover:text-primary">
            {t("terms")}
          </Link>
          <a
            href={`mailto:${SITE_CONFIG.contactEmail}`}
            dir="ltr"
            className="transition-colors hover:text-primary"
          >
            {SITE_CONFIG.contactEmail}
          </a>
        </nav>
        <Credits year={year} />
      </div>
      <div className="container pb-4">
        <p className="text-[10px] leading-5 text-muted-foreground/75">{t("disclaimer")}</p>
      </div>
    </footer>
  );
}

export function SiteFooter() {
  const pathname = usePathname();
  const t = useTranslations("Footer");
  const common = useTranslations("Common");
  const year = new Date().getFullYear();
  const isPublic = PUBLIC_PAGES.has(pathname);

  if (!isPublic) return <CompactFooter />;

  return (
    <footer className="mt-20 overflow-hidden border-t border-border/60 bg-card/25">
      <div className="container pt-12">
        <div className="grid gap-10 pb-10 md:grid-cols-2 lg:grid-cols-[1.6fr_repeat(4,minmax(0,1fr))]">
          <div className="max-w-sm space-y-4">
            <Logo height={30} />
            <p className="text-[12px] leading-6 text-muted-foreground">{t("tagline")}</p>
            <p className="text-[11px] leading-5 text-muted-foreground/85">{t("disclaimer")}</p>
            <div className="flex flex-col gap-1.5 text-[12px]">
              <a
                href={SITE_CONFIG.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 font-medium text-primary underline-offset-4 hover:underline"
              >
                <Facebook className="h-4 w-4" aria-hidden="true" />
                {t("followUs")}
              </a>
              <a
                href={`mailto:${SITE_CONFIG.contactEmail}`}
                dir="ltr"
                className="text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
              >
                {SITE_CONFIG.contactEmail}
              </a>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <LanguageSwitcher />
              <ThemeToggle />
            </div>
          </div>

          <div>
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-foreground/80">
              {t("product")}
            </h2>
            <ul className="mt-3 space-y-0.5">
              <li>
                <FooterLink href="/#features">{t("features")}</FooterLink>
              </li>
              <li>
                <FooterLink href="/guide">{t("howToUse")}</FooterLink>
              </li>
              <li>
                <FooterLink href="/guide#install">{t("installApp")}</FooterLink>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-foreground/80">
              {t("resources")}
            </h2>
            <ul className="mt-3 space-y-0.5">
              <li>
                <FooterLink href="/sitemap">{t("siteMap")}</FooterLink>
              </li>
              <li>
                <FooterLink href="/sitemap.xml" raw>
                {t("xmlSitemap")}
              </FooterLink>
              </li>
              <li>
                <FooterLink href="/guide#faq">{t("faq")}</FooterLink>
              </li>
              <li>
                <FooterLink href="/diabetes">{t("diabetesGuide")}</FooterLink>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-foreground/80">
              {t("legal")}
            </h2>
            <ul className="mt-3 space-y-0.5">
              <li>
                <FooterLink href="/terms">{t("terms")}</FooterLink>
              </li>
              <li>
                <FooterLink href="/privacy">{t("privacyPolicy")}</FooterLink>
              </li>
              <li>
                <FooterLink href="/LICENSE.txt" raw>
                {t("license")}
              </FooterLink>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-foreground/80">
              {t("aboutSection")}
            </h2>
            <ul className="mt-3 space-y-0.5">
              <li>
                <FooterLink href="/about">{t("ourStory")}</FooterLink>
              </li>
              <li>
                <FooterLink href="https://www.devxor.team" external>
                  {t("devxorTeam")}
                </FooterLink>
              </li>
            </ul>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-border/60 py-4 text-[10px] text-muted-foreground/75 sm:flex-row sm:items-center sm:justify-between">
          <Credits year={year} />
          <span className="max-w-lg sm:text-end">{t("sources")}</span>
        </div>
      </div>
      <FooterWordmark />
    </footer>
  );
}
