import { getTranslations } from "next-intl/server";
import { Heart } from "lucide-react";
import Link from "next/link";
import { LogoMark } from "@/components/brand/logo";

export async function SiteFooter() {
  const t = await getTranslations("Footer");
  const common = await getTranslations("Common");
  const year = new Date().getFullYear();

  return (
    <footer className="mt-16 border-t border-border/60 bg-card/35">
      <div className="container flex flex-col gap-5 py-8 sm:flex-row sm:items-start sm:justify-between sm:py-9">
        <div className="flex items-start gap-3">
          <LogoMark size={30} className="mt-0.5 shrink-0 rounded-[10px]" />
          <div className="space-y-1">
            <p className="text-sm font-semibold tracking-tight">{common("appName")}</p>
            <p className="text-xs text-muted-foreground">{t("tagline")}</p>
          </div>
        </div>
        <div className="max-w-xl space-y-2 text-start sm:text-end">
          <nav
            aria-label={t("explore")}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium text-muted-foreground sm:justify-end"
          >
            <Link href="/about" className="transition-colors hover:text-primary">
              {t("about")}
            </Link>
            <Link href="/terms" className="transition-colors hover:text-primary">
              {t("terms")}
            </Link>
            <Link href="/privacy" className="transition-colors hover:text-primary">
              {t("privacyPolicy")}
            </Link>
          </nav>
          <p className="text-[11px] leading-5 text-muted-foreground">{t("disclaimer")}</p>
          <p className="text-[10px] leading-4 text-muted-foreground/75">{t("sources")}</p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-muted-foreground/80">
            <span>
              © {year} {t("allRights")}{" "}
              <a
                href="https://www.devxor.team"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-foreground/80 underline-offset-2 hover:text-primary hover:underline"
              >
                DevXor Team
              </a>
            </span>
            <span aria-hidden="true" className="text-muted-foreground/45">
              ·
            </span>
            <span className="inline-flex items-center gap-1">
              {t("madeWith")}
              <Heart className="h-3 w-3 fill-red-500 text-red-500" aria-hidden="true" />
              <a
                href="https://farghaly.dev"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-foreground/80 underline-offset-2 hover:text-primary hover:underline"
              >
                Omar Farghaly
              </a>
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
