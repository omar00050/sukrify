import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { DiabetesPageView } from "@/components/diabetes/diabetes-page";
import { DIABETES_SUBPAGES, diabetesPageByTopic } from "@/content/diabetes";
import { buildDiabetesMetadata } from "@/lib/diabetes-seo";
import { isAppLocale, type AppLocale } from "@/lib/dates";
import { routing } from "@/i18n/routing";

export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.flatMap((locale) =>
    DIABETES_SUBPAGES.map((page) => ({
      locale,
      topic: page.meta.path.replace("/diabetes/", ""),
    })),
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; topic: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale, topic } = await params;
  const locale: AppLocale = isAppLocale(rawLocale) ? rawLocale : "ar";
  const page = diabetesPageByTopic(topic);
  if (!page) return {};
  return buildDiabetesMetadata({ page: page.meta.id, locale });
}

export default async function DiabetesTopicPage({
  params,
}: {
  params: Promise<{ locale: string; topic: string }>;
}) {
  const { locale: rawLocale, topic } = await params;
  if (!isAppLocale(rawLocale)) notFound();
  const page = diabetesPageByTopic(topic);
  if (!page) notFound();
  setRequestLocale(rawLocale);
  return <DiabetesPageView pageId={page.meta.id} locale={rawLocale} />;
}
