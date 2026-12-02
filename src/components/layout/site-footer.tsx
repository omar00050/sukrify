import { getTranslations } from "next-intl/server";
import { LogoMark } from "@/components/brand/logo";

export async function SiteFooter() {
  const t = await getTranslations("Footer");
  const common = await getTranslations("Common");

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
          <p className="text-[11px] leading-5 text-muted-foreground">{t("disclaimer")}</p>
          <p className="text-[10px] leading-4 text-muted-foreground/75">{t("sources")}</p>
          <p className="text-[10px] text-muted-foreground/65">
            {t("rights", { year: new Date().getFullYear() })}
          </p>
        </div>
      </div>
    </footer>
  );
}
