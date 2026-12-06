import { existsSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import {
  DIABETES_PAGES,
  DIABETES_PAGE_IDS,
  DIABETES_META,
  FIGURES,
  type DiabetesPageId,
} from "@/content/diabetes";
import { SEO_CONTENT, SEO_PAGES } from "@/content/seo";
import { buildDiabetesMetadata, diabetesJsonLd } from "@/lib/diabetes-seo";
import { absoluteUrl, localePath } from "@/lib/seo";

const originalUrl = process.env.NEXT_PUBLIC_APP_URL;

afterEach(() => {
  if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
  else process.env.NEXT_PUBLIC_APP_URL = originalUrl;
});

type JsonNode = Record<string, any>;

function graphFor(page: DiabetesPageId, locale: "ar" | "en"): JsonNode[] {
  return diabetesJsonLd(page, locale)["@graph"] as JsonNode[];
}

function node(graph: JsonNode[], type: string): JsonNode {
  const match = graph.find((entry) => entry["@type"] === type);
  expect(match, type).toBeDefined();
  return match as JsonNode;
}

describe("diabetes guide content", () => {
  it("keeps titles and descriptions unique within the whole site", () => {
    for (const locale of ["ar", "en"] as const) {
      const titles = new Map<string, string>();
      const descriptions = new Map<string, string>();
      for (const page of SEO_PAGES) {
        const descriptor = SEO_CONTENT[page][locale];
        expect(titles.has(descriptor.title), `${locale} title: ${descriptor.title}`).toBe(false);
        expect(
          descriptions.has(descriptor.description),
          `${locale} description: ${descriptor.description}`,
        ).toBe(false);
        titles.set(descriptor.title, page);
        descriptions.set(descriptor.description, page);
      }
    }
  });

  it("has complete bilingual content for every page", () => {
    for (const id of DIABETES_PAGE_IDS) {
      const page = DIABETES_PAGES[id];
      expect(page.meta.id).toBe(id);
      expect(page.sections.length).toBeGreaterThanOrEqual(3);
      expect(page.faq.length).toBeGreaterThanOrEqual(4);
      expect(page.sources.length).toBeGreaterThanOrEqual(3);
      for (const faq of page.faq) {
        expect(faq.question.ar.trim().length).toBeGreaterThan(5);
        expect(faq.question.en.trim().length).toBeGreaterThan(5);
        expect(faq.answer.ar.trim().length).toBeGreaterThan(20);
        expect(faq.answer.en.trim().length).toBeGreaterThan(20);
      }
      for (const source of page.sources) {
        expect(source.url.startsWith("https://")).toBe(true);
        expect(source.name.ar.trim().length).toBeGreaterThan(3);
        expect(source.name.en.trim().length).toBeGreaterThan(3);
      }
    }
  });

  it("keeps related links valid and medical review fields empty until filled", () => {
    for (const id of DIABETES_PAGE_IDS) {
      const page = DIABETES_PAGES[id];
      for (const relatedId of page.related) {
        expect(DIABETES_PAGES[relatedId]).toBeDefined();
      }
      expect(page.meta.medicallyReviewedBy).toBe("");
    }
  });

  it("ships every referenced figure as a real SVG with alt text", () => {
    for (const [key, asset] of Object.entries(FIGURES)) {
      expect(asset.src.startsWith("/images/diabetes/")).toBe(true);
      expect(asset.src.endsWith(".svg")).toBe(true);
      expect(asset.width).toBeGreaterThan(0);
      expect(asset.height).toBeGreaterThan(0);
      expect(asset.alt.ar.length).toBeGreaterThan(20);
      expect(asset.alt.en.length).toBeGreaterThan(20);
      expect(existsSync(path.join(process.cwd(), "public", asset.src))).toBe(true);
      expect(key.length).toBeGreaterThan(0);
    }
  });
});

describe("diabetes metadata", () => {
  it("emits canonical, hreflang, OG and Twitter tags without a meta keywords tag", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://sukrify.example.com";
    const meta = buildDiabetesMetadata({ page: "levels", locale: "en" });
    const canonical = "https://sukrify.example.com/en/diabetes/blood-sugar-levels";
    expect(meta.title).toBe(DIABETES_META.levels.title.en);
    expect(meta.description).toBe(DIABETES_META.levels.description.en);
    expect(meta.keywords).toBeUndefined();
    expect(meta.alternates?.canonical).toBe(canonical);
    expect(meta.alternates?.languages).toMatchObject({
      ar: "https://sukrify.example.com/ar/diabetes/blood-sugar-levels",
      en: canonical,
      "x-default": "https://sukrify.example.com/ar/diabetes/blood-sugar-levels",
    });
    expect(meta.openGraph).toMatchObject({
      type: "article",
      url: canonical,
      locale: "en_US",
      alternateLocale: ["ar_EG"],
    });
    expect(meta.openGraph?.images).toEqual([
      expect.objectContaining({
        url: "https://sukrify.example.com/og?page=diabetesLevels&lang=en&v=sukrify-1",
        width: 1200,
        height: 630,
      }),
    ]);
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
    expect(meta.robots).toMatchObject({ index: true, follow: true });
  });

  it("uses a two-level breadcrumb for the hub and three levels for a topic", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://sukrify.example.com";
    const hub = node(graphFor("hub", "ar"), "BreadcrumbList");
    expect(hub.itemListElement).toHaveLength(2);
    expect(hub.itemListElement[0]).toMatchObject({
      position: 1,
      item: "https://sukrify.example.com/ar",
    });
    expect(hub.itemListElement[1]).toMatchObject({
      position: 2,
      item: "https://sukrify.example.com/ar/diabetes",
    });

    const topic = node(graphFor("hba1c", "ar"), "BreadcrumbList");
    expect(topic.itemListElement).toHaveLength(3);
    expect(topic.itemListElement[1]).toMatchObject({
      position: 2,
      item: "https://sukrify.example.com/ar/diabetes",
    });
    expect(topic.itemListElement[2]).toMatchObject({
      position: 3,
      item: "https://sukrify.example.com/ar/diabetes/hba1c",
    });
  });
});

describe("diabetes structured data", () => {
  it("builds a MedicalWebPage with Diabetes, citation sources, and the Organization link", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://sukrify.example.com";
    for (const id of DIABETES_PAGE_IDS) {
      for (const locale of ["ar", "en"] as const) {
        const page = DIABETES_PAGES[id];
        const graph = graphFor(id, locale);
        const webPage = node(graph, "MedicalWebPage");
        expect(webPage.url).toBe(
          absoluteUrl(localePath(DIABETES_META[id].path, locale)),
        );
        expect(webPage.inLanguage).toBe(locale);
        expect(webPage.lastReviewed).toBe(DIABETES_META[id].lastReviewed);
        expect(webPage.datePublished).toBe(DIABETES_META[id].lastReviewed);
        expect(webPage.name).toBe(DIABETES_META[id].title[locale]);
        expect(webPage.publisher).toEqual({
          "@id": "https://www.devxor.team/#organization",
        });
        expect(webPage.reviewedBy).toBeUndefined();

        const about = webPage.about as JsonNode[];
        expect(about[0]).toMatchObject({
          "@type": "MedicalCondition",
          sameAs: "https://www.who.int/news-room/fact-sheets/detail/diabetes",
        });
        expect(about[0].name).toBe(locale === "ar" ? "داء السكري" : "Diabetes mellitus");

        const citations = webPage.citation as JsonNode[];
        expect(citations).toHaveLength(page.sources.length);
        for (const citation of citations) {
          expect(citation["@type"]).toBe("WebPage");
          expect(String(citation.url).startsWith("https://")).toBe(true);
        }
      }
    }
  });

  it("builds a FAQPage from the visible FAQ items", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://sukrify.example.com";
    for (const id of DIABETES_PAGE_IDS) {
      for (const locale of ["ar", "en"] as const) {
        const page = DIABETES_PAGES[id];
        const graph = graphFor(id, locale);
        const faq = node(graph, "FAQPage");
        expect(faq.mainEntity).toHaveLength(page.faq.length);
        for (const [index, item] of page.faq.entries()) {
          expect(faq.mainEntity[index]).toMatchObject({
            "@type": "Question",
            name: item.question[locale],
            acceptedAnswer: {
              "@type": "Answer",
              text: item.answer[locale],
            },
          });
        }
      }
    }
  });

  it("serializes to valid JSON", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://sukrify.example.com";
    const data = diabetesJsonLd("levels", "ar");
    const roundTrip = JSON.parse(JSON.stringify(data));
    expect(roundTrip["@context"]).toBe("https://schema.org");
    expect(Array.isArray(roundTrip["@graph"])).toBe(true);
  });
});

describe("diabetes sitemap", () => {
  it("lists every page in both languages with alternates and figure images", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://sukrify.example.com";
    const entries = sitemap();
    const urls = entries.map((entry) => entry.url);
    expect(new Set(urls).size).toBe(urls.length);

    for (const id of DIABETES_PAGE_IDS) {
      const meta = DIABETES_META[id];
      for (const locale of ["ar", "en"] as const) {
        const url = `https://sukrify.example.com/${locale}${meta.path}`;
        expect(urls).toContain(url);
        const entry = entries.find((item) => item.url === url);
        expect(entry?.alternates?.languages).toMatchObject({
          ar: `https://sukrify.example.com/ar${meta.path}`,
          en: `https://sukrify.example.com/en${meta.path}`,
          "x-default": `https://sukrify.example.com/ar${meta.path}`,
        });
        const figure = meta.heroFigure ? FIGURES[meta.heroFigure] : null;
        expect(entry?.images).toEqual(
          figure ? [`https://sukrify.example.com${figure.src}`] : [],
        );
      }
    }
  });
});
