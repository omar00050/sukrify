import type { Metadata } from "next";
import { seoFor, SEO_PAGES, type SeoPage } from "@/content/seo";
import { SITE_CONFIG } from "@/config/site";
import type { AppLocale } from "@/lib/dates";

export const SITE_NAME = "Sukrify";
export const SITE_NAME_AR = "سُكريفاي";
export const ORGANIZATION_NAME = "DevXor Team";
export const ORGANIZATION_URL = "https://www.devxor.team";
export const AUTHOR_NAME = "Omar Farghaly";
export const AUTHOR_URL = "https://farghaly.dev";
export const OG_IMAGE_VERSION = "sukrify-1";

export function siteName(locale: AppLocale): string {
  return locale === "ar" ? SITE_NAME_AR : SITE_NAME;
}

export function getSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const base = configured || "http://localhost:3000";
  return base.replace(/\/+$/, "");
}

export function absoluteUrl(path = "/"): string {
  return new URL(path.startsWith("/") ? path : `/${path}`, `${getSiteUrl()}/`).toString();
}

/** Adds the locale prefix to an app path ("/guide" -> "/ar/guide"). */
export function localePath(path: string, locale: AppLocale): string {
  const suffix = path === "/" ? "" : path.startsWith("/") ? path : `/${path}`;
  return `/${locale}${suffix}`;
}

/** Absolute, locale-prefixed URL for links, push notifications, and shares. */
export function localizedUrl(path: string, locale: AppLocale): string {
  return absoluteUrl(localePath(path, locale));
}

function languageUrl(path: string, locale: AppLocale): string {
  return absoluteUrl(localePath(path, locale));
}

export function ogImageUrl(page: SeoPage, locale: AppLocale): string {
  return absoluteUrl(
    `/og?page=${encodeURIComponent(page)}&lang=${locale}&v=${encodeURIComponent(OG_IMAGE_VERSION)}`,
  );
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
  const name = siteName(locale);
  const fullTitle = `${descriptor.title} | ${name}`;
  const canonical = languageUrl(descriptor.path, locale);
  const image = ogImageUrl(page, locale);

  return {
    title: descriptor.title,
    description: descriptor.description,
    keywords: descriptor.keywords,
    alternates: {
      canonical,
      languages: {
        ar: languageUrl(descriptor.path, "ar"),
        en: languageUrl(descriptor.path, "en"),
        "x-default": languageUrl(descriptor.path, "ar"),
      },
    },
    openGraph: {
      type: "website",
      url: canonical,
      siteName: name,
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

export function structuredData(locale: AppLocale = "ar") {
  const base = getSiteUrl();
  const localeHome = languageUrl("/", locale);
  const organization = {
    "@type": "Organization",
    "@id": `${ORGANIZATION_URL}/#organization`,
    name: ORGANIZATION_NAME,
    url: ORGANIZATION_URL,
    logo: `${base}/icons/icon-512.png`,
    sameAs: [SITE_CONFIG.facebookUrl],
    founder: {
      "@type": "Person",
      name: AUTHOR_NAME,
      url: AUTHOR_URL,
    },
  };
  const website = {
    "@type": "WebSite",
    "@id": `${localeHome}#website`,
    url: localeHome,
    name: SITE_NAME,
    alternateName: SITE_NAME_AR,
    inLanguage: locale,
    publisher: { "@id": `${ORGANIZATION_URL}/#organization` },
  };
  const software = {
    "@type": "SoftwareApplication",
    "@id": `${localeHome}#software`,
    name: SITE_NAME,
    alternateName: SITE_NAME_AR,
    url: localeHome,
    description: seoFor("home", locale).description,
    applicationCategory: "HealthApplication",
    applicationSubCategory: "Diabetes tracking",
    operatingSystem: "Web, Android, iOS (PWA)",
    browserRequirements: "Requires JavaScript and a modern browser.",
    inLanguage: locale,
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    publisher: { "@id": `${ORGANIZATION_URL}/#organization` },
    creator: { "@id": `${ORGANIZATION_URL}/#organization` },
  };

  return {
    "@context": "https://schema.org",
    "@graph": [organization, website, software],
  };
}

export function breadcrumbStructuredData(page: SeoPage, locale: AppLocale) {
  const descriptor = seoFor(page, locale);
  if (descriptor.path === "/") return null;
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: siteName(locale),
        item: languageUrl("/", locale),
      },
      {
        "@type": "ListItem",
        position: 2,
        name: descriptor.title,
        item: languageUrl(descriptor.path, locale),
      },
    ],
  };
}

export function faqStructuredData(items: Array<{ question: string; answer: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

export { SEO_PAGES };
export type { SeoPage };
