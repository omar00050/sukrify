import type { Metadata } from "next";
import { seoFor, SEO_PAGES, type SeoPage } from "@/content/seo";
import type { AppLocale } from "@/lib/dates";

export const SITE_NAME = "Sokra";
export const ORGANIZATION_NAME = "DevXor Team";
export const ORGANIZATION_URL = "https://www.devxor.team";
export const AUTHOR_NAME = "Omar Farghaly";
export const AUTHOR_URL = "https://farghaly.dev";
export const OG_IMAGE_VERSION = "2";

export function getSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const base = configured || "http://localhost:3000";
  return base.replace(/\/+$/, "");
}

export function absoluteUrl(path = "/"): string {
  return new URL(path.startsWith("/") ? path : `/${path}`, `${getSiteUrl()}/`).toString();
}

function languageUrl(path: string, locale: AppLocale): string {
  if (locale === "ar") return absoluteUrl(path);
  const separator = path.includes("?") ? "&" : "?";
  return absoluteUrl(`${path}${separator}lang=en`);
}

function imageUrl(page: SeoPage, locale: AppLocale): string {
  return ogImageUrl(page, locale);
}

export function ogImageUrl(page: SeoPage, locale: AppLocale): string {
  return absoluteUrl(`/og/${locale}/${page}.png?v=${OG_IMAGE_VERSION}`);
}

export function buildPageMetadata({
  page,
  locale,
  index = true,
}: {
  page: SeoPage;
  locale: AppLocale;
  index?: boolean;
}): Metadata {
  const descriptor = seoFor(page, locale);
  const fullTitle = `${descriptor.title} | ${SITE_NAME}`;
  const canonical = languageUrl(descriptor.path, locale);
  const image = imageUrl(page, locale);

  return {
    title: descriptor.title,
    description: descriptor.description,
    keywords: descriptor.keywords,
    alternates: {
      canonical,
      languages: {
        ar: languageUrl(descriptor.path, "ar"),
        en: languageUrl(descriptor.path, "en"),
        "x-default": absoluteUrl(descriptor.path),
      },
    },
    openGraph: {
      type: "website",
      url: canonical,
      siteName: SITE_NAME,
      title: fullTitle,
      description: descriptor.description,
      locale: locale === "ar" ? "ar_EG" : "en_US",
      alternateLocale: locale === "ar" ? ["en_US"] : ["ar_EG"],
      images: [
        {
          url: image,
          width: 1200,
          height: 630,
          alt: `${fullTitle} — ${descriptor.ogSubtitle}`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description: descriptor.description,
      images: [{ url: image, alt: fullTitle }],
    },
    robots: index
      ? { index: true, follow: true }
      : { index: false, follow: false, nocache: true },
  };
}

export function structuredData() {
  const base = getSiteUrl();
  const app = `${base}/`;
  const organization = {
    "@type": "Organization",
    "@id": `${ORGANIZATION_URL}/#organization`,
    name: ORGANIZATION_NAME,
    url: ORGANIZATION_URL,
    logo: `${base}/icons/icon-512.png`,
    founder: {
      "@type": "Person",
      name: AUTHOR_NAME,
      url: AUTHOR_URL,
    },
  };
  const website = {
    "@type": "WebSite",
    "@id": `${base}/#website`,
    url: app,
    name: SITE_NAME,
    inLanguage: ["ar", "en"],
    publisher: { "@id": `${ORGANIZATION_URL}/#organization` },
  };
  const webApplication = {
    "@type": "WebApplication",
    "@id": `${base}/#webapplication`,
    name: SITE_NAME,
    url: app,
    description: seoFor("home", "en").description,
    applicationCategory: "HealthApplication",
    operatingSystem: "Web, Android, iOS (PWA)",
    inLanguage: ["ar", "en"],
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    creator: { "@id": `${ORGANIZATION_URL}/#organization` },
  };

  return {
    "@context": "https://schema.org",
    "@graph": [organization, website, webApplication],
  };
}

export { SEO_PAGES };
export type { SeoPage };
