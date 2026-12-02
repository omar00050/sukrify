import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { seoFor, SEO_PAGES, type SeoPage } from "@/content/seo";
import { getSiteUrl } from "@/lib/seo";
import type { AppLocale } from "@/lib/dates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const palette = {
  background: "#f7fbfa",
  card: "#ffffff",
  primary: "#0f766e",
  primarySoft: "#d8f3ee",
  ink: "#102823",
  muted: "#5d746d",
  line: "#cfe4df",
};

let assetsPromise: Promise<{ arabic: Buffer; logo: string }> | null = null;

function loadAssets() {
  if (!assetsPromise) {
    assetsPromise = Promise.all([
      readFile(path.join(process.cwd(), "public", "fonts", "IBMPlexSansArabic-SemiBold.ttf")),
      readFile(path.join(process.cwd(), "public", "icons", "icon-512.png")),
    ]).then(([arabic, logo]) => ({
      arabic,
      logo: `data:image/png;base64,${logo.toString("base64")}`,
    }));
  }
  return assetsPromise;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requestedPage = searchParams.get("page") ?? "home";
  const page: SeoPage = SEO_PAGES.includes(requestedPage as SeoPage)
    ? (requestedPage as SeoPage)
    : "home";
  const locale: AppLocale = searchParams.get("lang") === "en" ? "en" : "ar";
  const copy = seoFor(page, locale);
  const isRtl = locale === "ar";
  const { arabic, logo } = await loadAssets();
  const siteUrl = new URL(getSiteUrl()).host;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          position: "relative",
          overflow: "hidden",
          background: palette.background,
          color: palette.ink,
          fontFamily: "Sokra Arabic",
          direction: isRtl ? "rtl" : "ltr",
        }}
      >
        <div
          style={{
            position: "absolute",
            width: 520,
            height: 520,
            borderRadius: 999,
            background: palette.primarySoft,
            opacity: 0.75,
            top: -210,
            insetInlineEnd: -160,
            display: "flex",
          }}
        />
        <div
          style={{
            position: "absolute",
            width: 360,
            height: 360,
            borderRadius: 999,
            border: `2px solid ${palette.line}`,
            bottom: -180,
            insetInlineStart: -120,
            display: "flex",
          }}
        />

        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            gap: 18,
            padding: "54px 64px 0",
          }}
        >
          <img
            src={logo}
            alt=""
            width={72}
            height={72}
            style={{ borderRadius: 20, display: "flex" }}
          />
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 34, fontWeight: 600, lineHeight: 1 }}>Sokra</span>
            <span style={{ fontSize: 18, color: palette.muted, marginTop: 7 }}>
              {isRtl ? "سجّل السكر بوضوح" : "Glucose, made clear"}
            </span>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            justifyContent: "center",
            padding: "0 64px 30px",
            maxWidth: 1050,
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              marginBottom: 22,
            }}
          >
            <div
              style={{
                display: "flex",
                width: 44,
                height: 8,
                borderRadius: 999,
                background: palette.primary,
              }}
            />
            <span
              style={{
                fontSize: 20,
                letterSpacing: isRtl ? 0 : 2,
                textTransform: isRtl ? "none" : "uppercase",
                color: palette.primary,
                fontWeight: 600,
              }}
            >
              {isRtl ? "Sokra · مجاني بلا إعلانات" : "Sokra · free, no ads"}
            </span>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: copy.title.length > 34 ? 56 : 68,
              fontWeight: 600,
              lineHeight: 1.28,
              letterSpacing: isRtl ? -1 : -2,
              textAlign: isRtl ? "right" : "left",
            }}
          >
            {copy.title}
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 24,
              fontSize: 28,
              lineHeight: 1.5,
              color: palette.muted,
              textAlign: isRtl ? "right" : "left",
            }}
          >
            {copy.ogSubtitle}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 64px 42px",
            fontSize: 18,
            color: palette.muted,
          }}
        >
          <div style={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 10 }}>
            <div
              style={{
                display: "flex",
                width: 10,
                height: 10,
                borderRadius: 999,
                background: palette.primary,
              }}
            />
            <span>{siteUrl}</span>
          </div>
          <span>{isRtl ? "خصوصية أولاً · مفتوح المصدر" : "Privacy first · open source"}</span>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: [
        {
          name: "Sokra Arabic",
          data: arabic,
          weight: 600,
          style: "normal",
        },
      ],
      headers: {
        "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800",
      },
    },
  );
}
