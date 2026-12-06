import type { MetadataRoute } from "next";
import { INDEXABLE_SEO_PAGES, SEO_CONTENT, type SeoPage } from "@/content/seo";
import { DIABETES_META, DIABETES_PAGE_IDS, FIGURES } from "@/content/diabetes";
import { absoluteUrl, localePath } from "@/lib/seo";
import type { AppLocale } from "@/lib/dates";

const PRIORITY: Record<SeoPage, number> = {
  home: 1,
  about: 0.7,
  guide: 0.8,
  sitemap: 0.4,
  terms: 0.4,
  privacy: 0.4,
  diabetes: 0.9,
  diabetesWhatIs: 0.8,
  diabetesTypes: 0.8,
  diabetesSymptoms: 0.8,
  diabetesLevels: 0.9,
  diabetesHba1c: 0.8,
  diabetesHighLow: 0.8,
  diabetesMeasure: 0.8,
  login: 0.4,
  signup: 0.5,
};

const CHANGE_FREQUENCY: Record<SeoPage, "weekly" | "monthly" | "yearly"> = {
  home: "weekly",
  about: "monthly",
  guide: "monthly",
  sitemap: "monthly",
  terms: "yearly",
  privacy: "yearly",
  diabetes: "monthly",
  diabetesWhatIs: "monthly",
  diabetesTypes: "monthly",
  diabetesSymptoms: "monthly",
  diabetesLevels: "monthly",
  diabetesHba1c: "monthly",
  diabetesHighLow: "monthly",
  diabetesMeasure: "monthly",
  login: "monthly",
  signup: "monthly",
};

const LOCALES: AppLocale[] = ["ar", "en"];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();

  const standardPages = INDEXABLE_SEO_PAGES.flatMap((page) => {
    const path = SEO_CONTENT[page].ar.path;
    const alternates = {
      languages: {
        ar: absoluteUrl(localePath(path, "ar")),
        en: absoluteUrl(localePath(path, "en")),
        "x-default": absoluteUrl(localePath(path, "ar")),
      },
    };

    return LOCALES.map((locale) => ({
      url: absoluteUrl(localePath(path, locale)),
      lastModified,
      changeFrequency: CHANGE_FREQUENCY[page],
      priority: PRIORITY[page],
      alternates,
    }));
  });

  const diabetesPages = DIABETES_PAGE_IDS.flatMap((id) => {
    const meta = DIABETES_META[id];
    const alternates = {
      languages: {
        ar: absoluteUrl(localePath(meta.path, "ar")),
        en: absoluteUrl(localePath(meta.path, "en")),
        "x-default": absoluteUrl(localePath(meta.path, "ar")),
      },
    };
    const images = meta.heroFigure
      ? [absoluteUrl(FIGURES[meta.heroFigure].src)]
      : [];

    return LOCALES.map((locale) => ({
      url: absoluteUrl(localePath(meta.path, locale)),
      lastModified,
      changeFrequency: "monthly" as const,
      priority: id === "hub" ? 0.9 : 0.8,
      alternates,
      images,
    }));
  });

  return [...standardPages, ...diabetesPages];
}
