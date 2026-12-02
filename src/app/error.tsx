"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("Errors");
  const tCommon = useTranslations("Common");

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="container flex min-h-[60dvh] items-center justify-center py-12">
      <div className="w-full max-w-md rounded-2xl border border-border/75 bg-card p-7 text-center shadow-soft">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <AlertCircle className="h-5 w-5" />
        </span>
        <h1 className="mt-4 text-lg font-semibold">{t("generic")}</h1>
        <p className="mt-2 text-[12px] leading-6 text-muted-foreground">{t("network")}</p>
        <Button onClick={reset} className="mt-5">
          {tCommon("retry")}
        </Button>
      </div>
    </div>
  );
}
