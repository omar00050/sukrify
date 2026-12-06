import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { DiabetesPageView } from "@/components/diabetes/diabetes-page";
import { buildDiabetesMetadata } from "@/lib/diabetes-seo";
import { isAppLocale, type AppLocale } from "@/lib/dates";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const locale: AppLocale = isAppLocale(rawLocale) ? rawLocale : "ar";
  return buildDiabetesMetadata({ page: "hub", locale });
}

export default async function DiabetesHubPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  if (!isAppLocale(rawLocale)) notFound();
  setRequestLocale(rawLocale);
  return <DiabetesPageView pageId="hub" locale={rawLocale} />;
}
