import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { SEO_PAGES, type SeoPage } from "@/content/seo";
import { getSiteUrl } from "@/lib/seo";
import type { AppLocale } from "@/lib/dates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE_CONTROL = "public, max-age=86400, stale-while-revalidate=604800";
const baseCache = new Map<string, string>();
let fontCache: Buffer | null = null;

async function loadBase(page: SeoPage, locale: AppLocale): Promise<string | null> {
  const key = `${page}-${locale}`;
  const cached = baseCache.get(key);
  if (cached) return cached;
  try {
    const file = path.join(process.cwd(), "public", "og", "base", `${key}.png`);
    const data = await readFile(file);
    const url = `data:image/png;base64,${data.toString("base64")}`;
    baseCache.set(key, url);
    return url;
  } catch {
    return null;
  }
}

async function loadFont(): Promise<Buffer> {
  if (!fontCache) {
    fontCache = await readFile(
      path.join(process.cwd(), "public", "fonts", "Poppins-ExtraBold.ttf"),
    );
  }
  return fontCache;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requestedPage = searchParams.get("page") ?? "home";
  const page: SeoPage = SEO_PAGES.includes(requestedPage as SeoPage)
    ? (requestedPage as SeoPage)
    : "home";
  const locale: AppLocale = searchParams.get("lang") === "en" ? "en" : "ar";

  let hostname = "";
  try {
    hostname = new URL(getSiteUrl()).hostname;
  } catch {
    hostname = "";
  }
  const isLocal =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]";
  const domain = process.env.NODE_ENV === "production" && isLocal ? "" : hostname;

  const [base, font] = await Promise.all([loadBase(page, locale), loadFont()]);
  const fonts = [
    {
      name: "Sukrify Display",
      data: font,
      style: "normal" as const,
      weight: 800 as const,
    },
  ];

  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          width: "100%",
          height: "100%",
          position: "relative",
          backgroundColor: "#F8FBFF",
        }}
      >
        {base ? (
          <img
            src={base}
            alt=""
            width={1200}
            height={630}
            style={{ position: "absolute", top: 0, left: 0, width: 1200, height: 630 }}
          />
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 1200,
              height: 630,
              fontSize: 92,
              fontWeight: 800,
              color: "#00246C",
              fontFamily: "Sukrify Display",
            }}
          >
            Sukrify
          </div>
        )}
        {domain ? (
          <div
            style={{
              position: "absolute",
              left: 64,
              bottom: 38,
              display: "flex",
              alignItems: "center",
              gap: 12,
            }}
          >
            <div
              style={{
                width: 12,
                height: 12,
                borderRadius: 999,
                backgroundColor: "#00A3B5",
              }}
            />
            <span
              style={{
                fontFamily: "Sukrify Display",
                fontWeight: 800,
                fontSize: 24,
                color: "#53647F",
                letterSpacing: "0.2px",
              }}
            >
              {domain}
            </span>
          </div>
        ) : null}
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts,
      headers: { "Cache-Control": CACHE_CONTROL },
    },
  );
}
