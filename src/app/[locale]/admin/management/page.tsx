import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BarChart3, Fingerprint } from "lucide-react";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isAdminEmail } from "@/lib/admin";
import { isEmailConfigured } from "@/lib/email/service";
import { ManagementDashboard } from "@/components/admin/management/management-dashboard";
import {
  AnonymousProfilesChart,
  type AnonymousProfilePoint,
} from "@/components/admin/management/anonymous-profiles-chart";
import type { AppLocale } from "@/lib/dates";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminManagement");
  return {
    title: t("title"),
    robots: { index: false, follow: false, nocache: true, noarchive: true },
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

export default async function AdminManagementPage() {
  const session = await auth();
  if (!session?.user?.id) {
    const locale = await getLocale();
    redirect(`/${locale}/login`);
  }
  if (!isAdminEmail(session.user.email)) notFound();

  const t = await getTranslations("AdminManagement");
  const locale = (await getLocale()) as AppLocale;
  const today = new Date();
  const startOfDay = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
  );
  const from = new Date(startOfDay.getTime() - 29 * DAY_MS);

  const events = await prisma.anonymousProfileEvent.findMany({
    where: { createdAt: { gte: from } },
    select: { createdAt: true },
  });

  const counts = new Map<string, number>();
  for (let cursor = from.getTime(); cursor <= startOfDay.getTime(); cursor += DAY_MS) {
    counts.set(new Date(cursor).toISOString().slice(0, 10), 0);
  }
  for (const event of events) {
    const key = event.createdAt.toISOString().slice(0, 10);
    if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const shortDate = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", {
    month: "2-digit",
    day: "2-digit",
    timeZone: "UTC",
  });
  const points: AnonymousProfilePoint[] = [...counts.entries()].map(([date, count]) => ({
    date,
    label: shortDate.format(new Date(`${date}T00:00:00.000Z`)),
    count,
  }));
  const totalAnonymous = await prisma.anonymousProfileEvent.count();

  return (
    <div className="container max-w-6xl py-8 sm:py-10">
      <div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/15 bg-primary-soft/70 px-2.5 py-1 text-[10px] font-semibold text-primary">
          <BarChart3 className="h-3 w-3" aria-hidden="true" />
          Admin
        </span>
        <h1 className="mt-3 text-2xl font-bold tracking-[-0.035em] sm:text-3xl">{t("title")}</h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">{t("subtitle")}</p>
      </div>

      <section className="mt-6 rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
              <Fingerprint className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold">{t("anonymousTitle")}</h2>
              <p className="text-[10px] text-muted-foreground">{t("anonymousDesc")}</p>
            </div>
          </div>
          <p className="numeric text-sm font-semibold">
            {totalAnonymous.toLocaleString(locale === "ar" ? "ar-EG" : "en-US")}
          </p>
        </div>
        <div className="mt-4">
          <AnonymousProfilesChart data={points} seriesLabel={t("anonymousPerDay")} />
        </div>
      </section>

      <div className="mt-4">
        <ManagementDashboard emailEnabled={isEmailConfigured()} />
      </div>

      <p className="mt-4 rounded-xl border border-border/60 bg-muted/20 px-3.5 py-2.5 text-[10px] leading-5 text-muted-foreground">
        {t("countsOnlyNote")}
      </p>
    </div>
  );
}
