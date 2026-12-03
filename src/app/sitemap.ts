import type { MetadataRoute } from "next";
import { SEO_CONTENT, SEO_PAGES, type SeoPage } from "@/content/seo";
import { absoluteUrl } from "@/lib/seo";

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

function languageUrls(path: string) {
  const ar = absoluteUrl(path);
  const en = absoluteUrl(`${path}${path.includes("?") ? "&" : "?"}lang=en`);
  return { ar, en, xDefault: ar };
}

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();

  return SEO_PAGES.flatMap((page) => {
    const path = SEO_CONTENT[page].ar.path;
    const urls = languageUrls(path);
    const alternates = {
      languages: {
        ar: urls.ar,
        en: urls.en,
        "x-default": urls.xDefault,
      },
    };

    return [
      {
        url: urls.ar,
        lastModified,
        changeFrequency: CHANGE_FREQUENCY[page],
        priority: PRIORITY[page],
        alternates,
      },
      {
        url: urls.en,
        lastModified,
        changeFrequency: CHANGE_FREQUENCY[page],
        priority: PRIORITY[page],
        alternates,
      },
    ];
  });
}
