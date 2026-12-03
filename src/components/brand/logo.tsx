"use client";

import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const LOCKUP_RATIO = { en: 2.619, ar: 2.635 } as const;
const MARK_RATIO = 0.7923;

function srcSet(base: string): string {
  return `${base}@1x.png 1x, ${base}@2x.png 2x, ${base}@3x.png 3x`;
}

export function LogoMark({
  className,
  size = 36,
  label,
}: {
  className?: string;
  size?: number;
  label?: string;
}) {
  const width = Math.round(size * MARK_RATIO);
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center", className)}
      style={{ width, height: size }}
    >
      <picture>
        <source srcSet={srcSet("/brand/logo-mark")} type="image/png" />
        <img
          src="/brand/logo-mark@2x.png"
          alt={label ?? ""}
          width={width}
          height={size}
          className="h-full w-auto object-contain"
          decoding="async"
        />
      </picture>
    </span>
  );
}

export function Logo({ className, height = 32 }: { className?: string; height?: number }) {
  const locale = useLocale();
  const t = useTranslations("Common");
  const variant = locale === "ar" ? "ar" : "en";
  const width = Math.round(height * LOCKUP_RATIO[variant]);
  const light = `/brand/logo-${variant}-light`;
  const dark = `/brand/logo-${variant}-dark`;

  return (
    <span className={cn("inline-flex items-center", className)}>
      <picture className="dark:hidden">
        <source srcSet={srcSet(light)} type="image/png" />
        <img
          src={`${light}@2x.png`}
          alt={t("appName")}
          width={width}
          height={height}
          className="block w-auto"
          style={{ height, width }}
          decoding="async"
        />
      </picture>
      <picture className="hidden dark:block">
        <source media="(prefers-color-scheme: dark)" srcSet={srcSet(dark)} type="image/png" />
        <img
          src={`${dark}@2x.png`}
          alt={t("appName")}
          width={width}
          height={height}
          className="block w-auto"
          style={{ height, width }}
          decoding="async"
        />
      </picture>
    </span>
  );
}
