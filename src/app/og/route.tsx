import { NextResponse } from "next/server";
import { SEO_PAGES, type SeoPage } from "@/content/seo";
import { OG_IMAGE_VERSION } from "@/lib/seo";
import type { AppLocale } from "@/lib/dates";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requestedPage = searchParams.get("page") ?? "home";
  const page: SeoPage = SEO_PAGES.includes(requestedPage as SeoPage)
    ? (requestedPage as SeoPage)
    : "home";
  const locale: AppLocale = searchParams.get("lang") === "en" ? "en" : "ar";
  const target = new URL(
    `/og/${locale}/${page}.png?v=${OG_IMAGE_VERSION}`,
    request.url,
  );
  return NextResponse.redirect(target, 308);
}
