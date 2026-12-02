import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { DashboardPage } from "@/components/dashboard/dashboard-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Dashboard");
  return {
    title: t("title"),
    robots: { index: false, follow: false },
  };
}

export default function Page() {
  return <DashboardPage />;
}
