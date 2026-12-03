import type { Metadata, Viewport } from "next";
import { getLocale, getMessages } from "next-intl/server";
import { Providers } from "@/components/providers";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { localeDirection, type AppLocale } from "@/lib/dates";
import { seoFor } from "@/content/seo";
import {
  buildPageMetadata,
  getSiteUrl,
  siteName,
  structuredData,
} from "@/lib/seo";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await getLocale()) as AppLocale;
  const name = siteName(locale);
  const home = buildPageMetadata({ page: "home", locale });
  const verification = process.env.GOOGLE_SITE_VERIFICATION?.trim();

  return {
    ...home,
    metadataBase: new URL(`${getSiteUrl()}/`),
    title: {
      default: name,
      template: `%s | ${name}`,
    },
    applicationName: name,
    category: "health",
    creator: "DevXor Team",
    appleWebApp: {
      capable: true,
      title: name,
      statusBarStyle: "default",
    },
    manifest: "/manifest.webmanifest",
    icons: {
      icon: [
        { url: "/favicon.ico" },
        { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
        { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      ],
      apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    },
    ...(verification ? { verification: { google: verification } } : {}),
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F7FAFF" },
    { media: "(prefers-color-scheme: dark)", color: "#050B1C" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = (await getLocale()) as AppLocale;
  const messages = await getMessages();
  const jsonLd = JSON.stringify(structuredData()).replace(/</g, "\\u003c");

  return (
    <html
      lang={locale}
      data-scroll-behavior="smooth"
      dir={localeDirection(locale)}
      suppressHydrationWarning
      className={locale === "ar" ? "font-arabic" : "font-sans"}
    >
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd }}
        />
        <link
          rel="preload"
          href="/fonts/IBMPlexSansArabic-Regular.ttf"
          as="font"
          type="font/ttf"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/Inter-Variable.ttf"
          as="font"
          type="font/ttf"
          crossOrigin="anonymous"
        />
      </head>
      <body className="min-h-dvh">
        <Providers locale={locale} messages={messages}>
          <div className="flex min-h-dvh flex-col">
            <SiteHeader />
            <main className="flex-1">{children}</main>
            <SiteFooter />
          </div>
        </Providers>
      </body>
    </html>
  );
}
