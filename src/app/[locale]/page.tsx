import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { auth } from "@/lib/auth";
import { LandingPage } from "@/components/landing/landing-page";
import { buildPageMetadata } from "@/lib/seo";
import type { AppLocale } from "@/lib/dates";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await getLocale()) as AppLocale;
  return buildPageMetadata({ page: "home", locale });
}

export default async function HomePage() {
  const session = await auth();
  if (session?.user?.id) {
    const locale = (await getLocale()) as AppLocale;
    redirect(`/${locale}/dashboard`);
  }
  return <LandingPage />;
}
