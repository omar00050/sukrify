import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export default async function NotFound() {
  const t = await getTranslations("Errors");
  const common = await getTranslations("Common");
  return (
    <div className="container flex min-h-[60dvh] max-w-lg items-center justify-center py-12">
      <div className="w-full rounded-2xl border border-border/75 bg-card p-7 text-center shadow-soft">
        <LogoMark size={46} className="mx-auto rounded-xl" />
        <h1 className="mt-5 text-xl font-bold tracking-tight">{t("notFound")}</h1>
        <p className="mt-2 text-[12px] leading-6 text-muted-foreground">
          {common("appName")} · {common("dashboard")}
        </p>
        <Button asChild className="mt-5">
          <Link href="/">{common("continue")}</Link>
        </Button>
      </div>
    </div>
  );
}
