import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { LegalDocument } from "@/components/content/legal-document";
import { JsonLd } from "@/components/seo/json-ld";
import { PRIVACY_COPY } from "@/content/legal";
import { breadcrumbStructuredData, buildPageMetadata } from "@/lib/seo";
import type { AppLocale } from "@/lib/dates";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await getLocale()) as AppLocale;
  return buildPageMetadata({ page: "privacy", locale });
}

export default async function PrivacyPage() {
  const locale = (await getLocale()) as AppLocale;
  const breadcrumb = breadcrumbStructuredData("privacy", locale);
  return (
    <>
      {breadcrumb ? <JsonLd data={breadcrumb} /> : null}
      <LegalDocument copy={PRIVACY_COPY[locale]} />
    </>
  );
}
