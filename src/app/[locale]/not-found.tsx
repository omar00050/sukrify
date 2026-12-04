import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, Compass } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export default async function NotFound() {
  const t = await getTranslations("Errors");
  const common = await getTranslations("Common");
  const nav = await getTranslations("Nav");
  return (
    <div className="relative flex min-h-[70dvh] items-center border-b border-border/40">
      <div className="pointer-events-none absolute inset-0 medical-grid opacity-30" aria-hidden="true" />
      <div className="container relative flex justify-center py-14">
        <div className="w-full max-w-md text-center">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-[1.6rem] border border-border/70 bg-card shadow-soft">
            <LogoMark size={52} />
          </div>
          <p className="numeric mt-6 text-[11px] font-semibold uppercase tracking-[0.3em] text-primary/70">
            404
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{t("notFound")}</h1>
          <p className="mx-auto mt-3 max-w-sm text-[13px] leading-6 text-muted-foreground">
            {common("appName")} · {common("dashboard")}
          </p>
          <div className="mt-7 flex flex-col justify-center gap-2.5 sm:flex-row">
            <Button asChild>
              <Link href="/">
                <ArrowLeft className="h-4 w-4 ltr:rotate-180" aria-hidden="true" />
                {common("continue")}
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/guide">
                <Compass className="h-4 w-4" aria-hidden="true" />
                {nav("guide")}
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
