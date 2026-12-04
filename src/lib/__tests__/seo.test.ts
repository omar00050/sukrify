import { afterEach, describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import robots from "@/app/robots";
import {
  breadcrumbStructuredData,
  buildPageMetadata,
  faqStructuredData,
  structuredData,
} from "@/lib/seo";

const originalUrl = process.env.NEXT_PUBLIC_APP_URL;

afterEach(() => {
  if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
  else process.env.NEXT_PUBLIC_APP_URL = originalUrl;
});

describe("SEO metadata", () => {
  it("uses NEXT_PUBLIC_APP_URL for canonical and hreflang URLs", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://sukrify.example.com/";
    const meta = buildPageMetadata({ page: "privacy", locale: "en" });
    expect(meta.alternates?.canonical).toBe("https://sukrify.example.com/en/privacy");
    expect(meta.alternates?.languages).toMatchObject({
      ar: "https://sukrify.example.com/ar/privacy",
      en: "https://sukrify.example.com/en/privacy",
      "x-default": "https://sukrify.example.com/ar/privacy",
    });
    expect(meta.openGraph?.locale).toBe("en_US");
    expect(meta.openGraph?.alternateLocale).toEqual(["ar_EG"]);
    expect(meta.openGraph?.url).toBe("https://sukrify.example.com/en/privacy");
    expect(meta.title).toBe("Privacy Policy");
    expect(meta.openGraph?.images).toEqual([
      expect.objectContaining({
        url: "https://sukrify.example.com/og?page=privacy&lang=en&v=sukrify-1",
        width: 1200,
        height: 630,
      }),
    ]);
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
  });

  it("serializes the required structured data", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://sukrify.example.com";
    const graph = structuredData("ar")["@graph"];
    expect(graph).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          "@type": "Organization",
          name: "DevXor Team",
          url: "https://www.devxor.team",
        }),
        expect.objectContaining({
          "@type": "WebSite",
          name: "Sukrify",
          url: "https://sukrify.example.com/ar",
          inLanguage: "ar",
        }),
        expect.objectContaining({
          "@type": "SoftwareApplication",
          applicationCategory: "HealthApplication",
          operatingSystem: "Web, Android, iOS (PWA)",
          isAccessibleForFree: true,
          offers: expect.objectContaining({ price: "0" }),
        }),
      ]),
    );
  });

  it("builds a bilingual sitemap without patient profiles", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://sukrify.example.com";
    const entries = sitemap();
    const urls = entries.map((entry) => entry.url);
    expect(urls).toContain("https://sukrify.example.com/ar/about");
    expect(urls).toContain("https://sukrify.example.com/en/about");
    expect(urls.some((url) => url.includes("/profile"))).toBe(false);
    expect(urls.some((url) => url.includes("/login"))).toBe(false);
    expect(urls.some((url) => url.includes("/signup"))).toBe(false);
    expect(urls.some((url) => url.includes("?"))).toBe(false);
    expect(urls).toContain("https://sukrify.example.com/ar/guide");
    expect(urls).toContain("https://sukrify.example.com/en/guide");
    expect(urls).toContain("https://sukrify.example.com/ar/sitemap");
    expect(urls).toContain("https://sukrify.example.com/en/sitemap");
    expect(entries.every((entry) => entry.lastModified instanceof Date)).toBe(true);
    expect(entries[0].alternates?.languages).toMatchObject({
      ar: "https://sukrify.example.com/ar",
      en: "https://sukrify.example.com/en",
      "x-default": "https://sukrify.example.com/ar",
    });
  });

  it("builds breadcrumbs and FAQ structured data", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://sukrify.example.com";
    const breadcrumb = breadcrumbStructuredData("guide", "ar");
    expect(breadcrumb).toMatchObject({
      "@type": "BreadcrumbList",
      itemListElement: [
        expect.objectContaining({ position: 1, item: "https://sukrify.example.com/ar" }),
        expect.objectContaining({ position: 2, item: "https://sukrify.example.com/ar/guide" }),
      ],
    });
    expect(breadcrumbStructuredData("home", "en")).toBeNull();
    const faq = faqStructuredData([{ question: "Q?", answer: "A." }]);
    expect(faq).toMatchObject({
      "@type": "FAQPage",
      mainEntity: [
        expect.objectContaining({
          "@type": "Question",
          name: "Q?",
          acceptedAnswer: expect.objectContaining({ text: "A." }),
        }),
      ],
    });
  });

  it("disallows private routes and points robots to the sitemap", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://sukrify.example.com";
    const output = robots();
    const rules = Array.isArray(output.rules) ? output.rules[0] : output.rules;
    expect(rules.disallow).toEqual(
      expect.arrayContaining([
        "/api/",
        "/*/profile/",
        "/*/dashboard",
        "/*/admin/",
        "/*/settings",
      ]),
    );
    expect(output.sitemap).toBe("https://sukrify.example.com/sitemap.xml");
  });
});
