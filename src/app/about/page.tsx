import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { AboutContent } from "@/components/content/about-content";
import { buildPageMetadata } from "@/lib/seo";
import type { AppLocale } from "@/lib/dates";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await getLocale()) as AppLocale;
  return buildPageMetadata({ page: "about", locale });
}

export default async function AboutPage() {
  const locale = (await getLocale()) as AppLocale;
  return <AboutContent locale={locale} />;
}
