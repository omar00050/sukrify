import type { MetadataRoute } from "next";
import { INDEXABLE_SEO_PAGES, SEO_CONTENT, type SeoPage } from "@/content/seo";
import { absoluteUrl, localePath } from "@/lib/seo";
import type { AppLocale } from "@/lib/dates";

const PRIORITY: Record<SeoPage, number> = {
  home: 1,
  about: 0.7,
  guide: 0.8,
  sitemap: 0.4,
  terms: 0.4,
  privacy: 0.4,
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
  login: "monthly",
  signup: "monthly",
};

const LOCALES: AppLocale[] = ["ar", "en"];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();

  return INDEXABLE_SEO_PAGES.flatMap((page) => {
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
}
