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
    expect(meta.alternates?.canonical).toBe("https://sukrify.example.com/privacy?lang=en");
    expect(meta.alternates?.languages).toMatchObject({
      ar: "https://sukrify.example.com/privacy",
      en: "https://sukrify.example.com/privacy?lang=en",
      "x-default": "https://sukrify.example.com/privacy",
    });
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
    const graph = structuredData()["@graph"];
    expect(graph).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          "@type": "Organization",
          name: "DevXor Team",
          url: "https://www.devxor.team",
        }),
        expect.objectContaining({ "@type": "WebSite", name: "Sukrify" }),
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
    expect(urls).toContain("https://sukrify.example.com/about");
    expect(urls).toContain("https://sukrify.example.com/about?lang=en");
    expect(urls.some((url) => url.includes("/profile"))).toBe(false);
    expect(urls).toContain("https://sukrify.example.com/login");
    expect(urls).toContain("https://sukrify.example.com/signup");
    expect(urls).toContain("https://sukrify.example.com/guide");
    expect(urls).toContain("https://sukrify.example.com/guide?lang=en");
    expect(urls).toContain("https://sukrify.example.com/sitemap");
    expect(entries.every((entry) => entry.lastModified instanceof Date)).toBe(true);
    expect(entries[0].alternates?.languages).toMatchObject({ ar: expect.any(String) });
  });

  it("builds breadcrumbs and FAQ structured data", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://sukrify.example.com";
    const breadcrumb = breadcrumbStructuredData("guide", "ar");
    expect(breadcrumb).toMatchObject({
      "@type": "BreadcrumbList",
      itemListElement: [
        expect.objectContaining({ position: 1, item: "https://sukrify.example.com/" }),
        expect.objectContaining({ position: 2, item: "https://sukrify.example.com/guide" }),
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
      expect.arrayContaining(["/profile/", "/dashboard", "/admin/", "/settings", "/api/"]),
    );
    expect(output.sitemap).toBe("https://sukrify.example.com/sitemap.xml");
  });
});
