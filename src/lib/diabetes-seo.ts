import type { Metadata } from "next";
import {
  DIABETES_META,
  DIABETES_PAGES,
  type DiabetesPageId,
} from "@/content/diabetes";
import {
  absoluteUrl,
  localePath,
  ogImageUrl,
  ORGANIZATION_URL,
  siteName,
} from "@/lib/seo";
import type { AppLocale } from "@/lib/dates";

const OG_LOCALE = { ar: "ar_EG", en: "en_US" } as const;

function languageUrl(path: string, locale: AppLocale): string {
  return absoluteUrl(localePath(path, locale));
}

export function diabetesPageUrl(pageId: DiabetesPageId, locale: AppLocale): string {
  return languageUrl(DIABETES_META[pageId].path, locale);
}

export function buildDiabetesMetadata({
  page,
  locale,
}: {
  page: DiabetesPageId;
  locale: AppLocale;
}): Metadata {
  const meta = DIABETES_META[page];
  const title = meta.title[locale];
  const description = meta.description[locale];
  const canonical = diabetesPageUrl(page, locale);
  const image = ogImageUrl(meta.seoKey, locale);
  const name = siteName(locale);
  const fullTitle = `${title} | ${name}`;
  const reviewedAt = `${meta.lastReviewed}T00:00:00.000Z`;

  return {
    title,
    description,
    alternates: {
      canonical,
      languages: {
        ar: languageUrl(meta.path, "ar"),
        en: languageUrl(meta.path, "en"),
        "x-default": languageUrl(meta.path, "ar"),
      },
    },
    openGraph: {
      type: "article",
      url: canonical,
      siteName: name,
      title: fullTitle,
      description,
      locale: OG_LOCALE[locale],
      alternateLocale: locale === "ar" ? ["en_US"] : ["ar_EG"],
      publishedTime: reviewedAt,
      modifiedTime: reviewedAt,
      images: [
        {
          url: image,
          width: 1200,
          height: 630,
          alt: `${fullTitle} — ${meta.ogSubtitle[locale]}`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: [{ url: image, alt: fullTitle }],
    },
    robots: { index: true, follow: true },
  };
}

function aboutEntities(page: DiabetesPageId, locale: AppLocale) {
  const diabetes = {
    "@type": "MedicalCondition",
    name: locale === "ar" ? "داء السكري" : "Diabetes mellitus",
    alternateName:
      locale === "ar" ? ["السكري", "Diabetes mellitus"] : ["Diabetes", "داء السكري"],
    sameAs: "https://www.who.int/news-room/fact-sheets/detail/diabetes",
  };

  if (page === "levels") {
    return [
      diabetes,
      {
        "@type": "MedicalTest",
        name: locale === "ar" ? "تحليل سكر الدم" : "Blood glucose test",
        sameAs: "https://diabetes.org/about-diabetes/diagnosis",
      },
    ];
  }
  if (page === "hba1c") {
    return [
      diabetes,
      {
        "@type": "MedicalTest",
        name: locale === "ar" ? "تحليل السكر التراكمي HbA1c" : "Hemoglobin A1c test",
        sameAs: "https://diabetes.org/about-diabetes/a1c",
      },
    ];
  }
  if (page === "high-low") {
    return [
      diabetes,
      {
        "@type": "MedicalCondition",
        name: locale === "ar" ? "نقص سكر الدم" : "Hypoglycemia",
        sameAs: "https://diabetes.org/living-with-diabetes/hypoglycemia-low-blood-glucose",
      },
      {
        "@type": "MedicalCondition",
        name: locale === "ar" ? "فرط سكر الدم" : "Hyperglycemia",
        sameAs: "https://diabetes.org/living-with-diabetes/treatment-care/hyperglycemia",
      },
    ];
  }
  return [diabetes];
}

export function diabetesJsonLd(page: DiabetesPageId, locale: AppLocale) {
  const content = DIABETES_PAGES[page];
  const meta = DIABETES_META[page];
  const url = diabetesPageUrl(page, locale);
  const hubUrl = diabetesPageUrl("hub", locale);
  const homeUrl = languageUrl("/", locale);
  const isHub = page === "hub";
  const medicallyReviewedBy = meta.medicallyReviewedBy.trim();

  const webPage = {
    "@type": "MedicalWebPage",
    "@id": `${url}#webpage`,
    url,
    name: meta.title[locale],
    description: meta.description[locale],
    inLanguage: locale,
    datePublished: meta.lastReviewed,
    lastReviewed: meta.lastReviewed,
    about: aboutEntities(page, locale),
    publisher: { "@id": `${ORGANIZATION_URL}/#organization` },
    citation: content.sources.map((source) => ({
      "@type": "WebPage",
      name: source.name[locale],
      url: source.url,
    })),
    ...(medicallyReviewedBy
      ? { reviewedBy: { "@type": "Person", name: medicallyReviewedBy } }
      : {}),
    ...(isHub ? {} : { isPartOf: { "@type": "WebPage", "@id": `${hubUrl}#webpage` } }),
  };

  const faq = {
    "@type": "FAQPage",
    "@id": `${url}#faq`,
    url,
    inLanguage: locale,
    isPartOf: { "@id": `${url}#webpage` },
    mainEntity: content.faq.map((item) => ({
      "@type": "Question",
      name: item.question[locale],
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer[locale],
      },
    })),
  };

  const breadcrumb = {
    "@type": "BreadcrumbList",
    "@id": `${url}#breadcrumb`,
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: siteName(locale),
        item: homeUrl,
      },
      ...(isHub
        ? []
        : [
            {
              "@type": "ListItem",
              position: 2,
              name: DIABETES_META.hub.nav[locale],
              item: hubUrl,
            },
          ]),
      {
        "@type": "ListItem",
        position: isHub ? 2 : 3,
        name: meta.nav[locale],
        item: url,
      },
    ],
  };

  return {
    "@context": "https://schema.org",
    "@graph": [webPage, faq, breadcrumb],
  };
}
