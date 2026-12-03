import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { LegalDocument } from "@/components/content/legal-document";
import { JsonLd } from "@/components/seo/json-ld";
import { TERMS_COPY } from "@/content/legal";
import { breadcrumbStructuredData, buildPageMetadata } from "@/lib/seo";
import type { AppLocale } from "@/lib/dates";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await getLocale()) as AppLocale;
  return buildPageMetadata({ page: "terms", locale });
}

export default async function TermsPage() {
  const locale = (await getLocale()) as AppLocale;
  const breadcrumb = breadcrumbStructuredData("terms", locale);
  return (
    <>
      {breadcrumb ? <JsonLd data={breadcrumb} /> : null}
      <LegalDocument copy={TERMS_COPY[locale]} />
    </>
  );
}
