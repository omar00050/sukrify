import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import {
  Activity,
  BarChart3,
  Globe2,
  MonitorSmartphone,
  MousePointerClick,
  Sparkles,
  UserPlus,
  Users,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isAdminEmail } from "@/lib/admin";
import { getEnv } from "@/lib/env";
import { getAiUsageStats } from "@/lib/ocr/ai/usage";
import { AnalyticsTrendChart, type AnalyticsPoint } from "@/components/admin/analytics-trend-chart";
import { AiHealthCheck } from "@/components/admin/ai-health-check";
import { OcrSamplesCard } from "@/components/admin/ocr-samples-card";
import type { AppLocale } from "@/lib/dates";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminAnalytics");
  return {
    title: t("title"),
    robots: { index: false, follow: false, nocache: true, noarchive: true },
  };
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function startOfUtcDay(value: Date): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

function parseDateKey(value: string | undefined, fallback: Date): Date {
  if (!value || !DATE_KEY.test(value)) return fallback;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function dateKey(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function topEntries(map: Map<string, number>, limit = 8) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([key, count]) => ({ key, count }));
}

function bump(map: Map<string, number>, key: string) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function TopList({
  title,
  icon,
  items,
  empty,
  resolve,
  total,
}: {
  title: string;
  icon: ReactNode;
  items: { key: string; count: number }[];
  empty: string;
  resolve?: (key: string) => string;
  total: number;
}) {
  const max = Math.max(1, ...items.map((item) => item.count));
  return (
    <section className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
          {icon}
        </span>
        <h2 className="text-sm font-semibold">{title}</h2>
      </div>
      {items.length === 0 ? (
        <p className="mt-4 rounded-xl bg-muted/30 px-3 py-4 text-center text-[11px] text-muted-foreground">
          {empty}
        </p>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {items.map((item) => (
            <li key={item.key}>
              <div className="flex items-center justify-between gap-3 text-[11px]">
                <span dir="auto" className="min-w-0 truncate text-foreground">
                  {resolve ? resolve(item.key) : item.key}
                </span>
                <span className="numeric shrink-0 font-semibold text-muted-foreground">
                  {item.count.toLocaleString("en-US")}
                  {total > 0 ? (
                    <span className="ms-1 font-normal text-muted-foreground/60">
                      {Math.round((item.count / total) * 100)}%
                    </span>
                  ) : null}
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary/75"
                  style={{ width: `${Math.max(3, (item.count / max) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
          {icon}
        </span>
      </div>
      <p className="numeric mt-2 text-2xl font-bold tracking-tight">{value}</p>
    </div>
  );
}

export default async function AdminAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    const locale = await getLocale();
    redirect(`/${locale}/login`);
  }
  if (!isAdminEmail(session.user.email)) notFound();

  const t = await getTranslations("AdminAnalytics");
  const locale = (await getLocale()) as AppLocale;
  const query = await searchParams;
  const today = startOfUtcDay(new Date());
  const defaultFrom = new Date(today.getTime() - 29 * DAY_MS);
  const fromValue = Array.isArray(query.from) ? query.from[0] : query.from;
  const toValue = Array.isArray(query.to) ? query.to[0] : query.to;
  const requestedFrom = parseDateKey(fromValue, defaultFrom);
  const requestedTo = parseDateKey(toValue, today);
  let from = requestedFrom <= requestedTo ? requestedFrom : requestedTo;
  let to = requestedFrom <= requestedTo ? requestedTo : requestedFrom;
  if (to > today) to = today;
  if (to.getTime() - from.getTime() > 365 * DAY_MS) {
    from = new Date(to.getTime() - 365 * DAY_MS);
  }
  const toEnd = new Date(to.getTime() + DAY_MS - 1);

  const [visits, signupUsers, aiStats] = await Promise.all([
    prisma.visit.findMany({
      where: { createdAt: { gte: from, lte: toEnd } },
      select: {
        createdAt: true,
        path: true,
        referrer: true,
        utmSource: true,
        utmCampaign: true,
        country: true,
        deviceType: true,
        ipHash: true,
        sessionId: true,
      },
    }),
    prisma.user.findMany({
      where: { createdAt: { gte: from, lte: toEnd } },
      select: { signupUtmCampaign: true, signupUtmSource: true },
    }),
    getAiUsageStats({
      from,
      to,
      openCodeDailyLimit: getEnv().OCR_OPENCODE_DAILY_LIMIT,
    }),
  ]);

  const uniqueVisitors = new Set(visits.map((visit) => visit.ipHash));
  const sessions = new Set(visits.map((visit) => visit.sessionId));
  const sources = new Map<string, number>();
  const campaigns = new Map<string, number>();
  const referrers = new Map<string, number>();
  const pages = new Map<string, number>();
  const countries = new Map<string, number>();
  const devices = new Map<string, number>();
  const daily = new Map<string, { visits: number; visitors: Set<string> }>();

  for (let cursor = from.getTime(); cursor <= to.getTime(); cursor += DAY_MS) {
    daily.set(dateKey(new Date(cursor)), { visits: 0, visitors: new Set() });
  }

  for (const visit of visits) {
    bump(sources, visit.utmSource?.trim() || "direct");
    if (visit.utmCampaign?.trim()) bump(campaigns, visit.utmCampaign.trim());
    if (visit.referrer) bump(referrers, visit.referrer);
    bump(pages, visit.path);
    bump(countries, visit.country || "unknown");
    bump(devices, visit.deviceType || "unknown");

    const day = daily.get(dateKey(visit.createdAt));
    if (day) {
      day.visits += 1;
      day.visitors.add(visit.ipHash);
    }
  }

  const numberFormat = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  const shortDate = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", {
    month: "2-digit",
    day: "2-digit",
    timeZone: "UTC",
  });
  const longDate = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const regionNames =
    typeof Intl.DisplayNames === "function"
      ? new Intl.DisplayNames([locale === "ar" ? "ar" : "en"], { type: "region" })
      : null;

  const aiRequests = aiStats.providers.reduce((sum, provider) => sum + provider.requests, 0);
  const aiSuccesses = aiStats.providers.reduce((sum, provider) => sum + provider.successes, 0);
  const aiSuccessRate = aiRequests > 0 ? Math.round((aiSuccesses / aiRequests) * 100) : 0;
  const onDeviceRate =
    aiStats.onDevice.total > 0
      ? Math.round((aiStats.onDevice.ok / aiStats.onDevice.total) * 100)
      : 0;
  const openCodeTotal = aiStats.openCodeDaily.reduce((sum, entry) => sum + entry.count, 0);

  const trend: AnalyticsPoint[] = [...daily.entries()].map(([key, value]) => ({
    date: key,
    label: shortDate.format(new Date(`${key}T00:00:00.000Z`)),
    visits: value.visits,
    visitors: value.visitors.size,
  }));

  const signupGroups = new Map<string, { campaign: string; source: string; count: number }>();
  for (const user of signupUsers) {
    const campaign = user.signupUtmCampaign?.trim() || "none";
    const source = user.signupUtmSource?.trim() || "direct";
    const key = `${campaign}\u0000${source}`;
    const existing = signupGroups.get(key);
    if (existing) existing.count += 1;
    else signupGroups.set(key, { campaign, source, count: 1 });
  }
  const signupRows = [...signupGroups.values()].sort((a, b) => b.count - a.count);

  const resolveCountry = (key: string) => {
    if (key === "unknown") return t("unknown");
    try {
      return regionNames?.of(key) ?? key;
    } catch {
      return key;
    }
  };
  const resolveDevice = (key: string) =>
    key === "mobile" ? t("mobile") : key === "tablet" ? t("tablet") : key === "desktop" ? t("desktop") : t("unknown");

  return (
    <div className="container max-w-6xl py-8 sm:py-10">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/15 bg-primary-soft/70 px-2.5 py-1 text-[10px] font-semibold text-primary">
              <BarChart3 className="h-3 w-3" aria-hidden="true" />
              Admin
            </span>
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-[-0.035em] sm:text-3xl">
            {t("title")}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">
            {t("subtitle")}
          </p>
        </div>
        <form method="get" className="flex flex-wrap items-end gap-2 rounded-2xl border border-border/70 bg-card p-3 shadow-sm">
          <label className="space-y-1 text-[10px] font-medium text-muted-foreground">
            <span className="block">{t("from")}</span>
            <input
              type="date"
              name="from"
              defaultValue={dateKey(from)}
              max={dateKey(today)}
              className="h-9 rounded-lg border border-input bg-background px-2 text-[12px] text-foreground"
            />
          </label>
          <label className="space-y-1 text-[10px] font-medium text-muted-foreground">
            <span className="block">{t("to")}</span>
            <input
              type="date"
              name="to"
              defaultValue={dateKey(to)}
              max={dateKey(today)}
              className="h-9 rounded-lg border border-input bg-background px-2 text-[12px] text-foreground"
            />
          </label>
          <button
            type="submit"
            className="inline-flex h-9 items-center rounded-lg bg-primary px-3 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            {t("apply")}
          </button>
        </form>
      </div>

      <p className="mt-3 text-[11px] text-muted-foreground">
        {t("rangeSummary", { from: longDate.format(from), to: longDate.format(to) })}
      </p>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={t("totalVisits")}
          value={numberFormat.format(visits.length)}
          icon={<Activity className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          label={t("uniqueVisitors")}
          value={numberFormat.format(uniqueVisitors.size)}
          icon={<Users className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          label={t("sessions")}
          value={numberFormat.format(sessions.size)}
          icon={<MousePointerClick className="h-4 w-4" aria-hidden="true" />}
        />
        <StatCard
          label={t("signups")}
          value={numberFormat.format(signupUsers.length)}
          icon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
        />
      </div>

      <section className="mt-4 rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-semibold">{t("aiTitle")}</h2>
            <p className="text-[10px] text-muted-foreground">{t("aiNote")}</p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <StatCard
            label={`${t("aiOnDevice")} (${numberFormat.format(aiStats.onDevice.ok)}/${numberFormat.format(aiStats.onDevice.total)})`}
            value={`${numberFormat.format(onDeviceRate)}%`}
            icon={<Activity className="h-4 w-4" aria-hidden="true" />}
          />
          <StatCard
            label={t("aiRequests")}
            value={numberFormat.format(aiRequests)}
            icon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
          />
          <StatCard
            label={`${t("aiSuccessRate")} (${numberFormat.format(aiSuccesses)}/${numberFormat.format(aiRequests)})`}
            value={`${numberFormat.format(aiSuccessRate)}%`}
            icon={<BarChart3 className="h-4 w-4" aria-hidden="true" />}
          />
          <StatCard
            label={t("aiOpenCode")}
            value={numberFormat.format(openCodeTotal)}
            icon={<MonitorSmartphone className="h-4 w-4" aria-hidden="true" />}
          />
          <StatCard
            label={t("aiUsersAtLimit")}
            value={numberFormat.format(aiStats.usersAtOpenCodeLimit)}
            icon={<Users className="h-4 w-4" aria-hidden="true" />}
          />
        </div>

        <AiHealthCheck />

        <OcrSamplesCard />

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[620px] text-start text-[12px]">
            <thead>
              <tr className="border-b border-border/60 text-[10px] uppercase tracking-wide text-muted-foreground">
                <th className="px-2 py-2 text-start font-medium">{t("aiProvider")}</th>
                <th className="px-2 py-2 text-start font-medium">{t("aiKey")}</th>
                <th className="px-2 py-2 text-start font-medium">{t("aiModel")}</th>
                <th className="px-2 py-2 text-end font-medium">{t("aiRequests")}</th>
                <th className="px-2 py-2 text-end font-medium">{t("aiSuccessRate")}</th>
                <th className="px-2 py-2 text-end font-medium">{t("aiLatency")}</th>
                <th className="px-2 py-2 text-start font-medium">{t("aiReasons")}</th>
              </tr>
            </thead>
            <tbody>
              {aiStats.providers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-2 py-6 text-center text-[11px] text-muted-foreground">
                    {t("aiNoData")}
                  </td>
                </tr>
              ) : (
                aiStats.providers.map((provider) => (
                  <tr
                    key={`${provider.provider}:${provider.model}:${provider.keyIndex}`}
                    className="border-b border-border/40 last:border-0"
                  >
                    <td className="px-2 py-2.5 font-medium">{provider.provider}</td>
                    <td className="numeric px-2 py-2.5 text-muted-foreground">{provider.keyIndex}</td>
                    <td dir="ltr" className="px-2 py-2.5 text-muted-foreground">
                      {provider.model || "-"}
                    </td>
                    <td className="numeric px-2 py-2.5 text-end">
                      {numberFormat.format(provider.requests)}
                    </td>
                    <td className="numeric px-2 py-2.5 text-end">
                      {provider.requests > 0
                        ? `${numberFormat.format(Math.round((provider.successes / provider.requests) * 100))}%`
                        : "-"}
                    </td>
                    <td className="numeric px-2 py-2.5 text-end">
                      {numberFormat.format(provider.averageLatencyMs)} ms
                    </td>
                    <td dir="ltr" className="px-2 py-2.5 text-muted-foreground">
                      {provider.reasons.length > 0
                        ? provider.reasons
                            .map((reason) => `${reason.reason} ×${numberFormat.format(reason.count)}`)
                            .join(", ")
                        : "-"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {aiStats.keyStates.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <p className="mb-2 text-[11px] font-medium">{t("aiKeyStatesTitle")}</p>
            <table className="w-full min-w-[560px] text-start text-[12px]">
              <thead>
                <tr className="border-b border-border/60 text-[10px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-2 py-2 text-start font-medium">{t("aiProvider")}</th>
                  <th className="px-2 py-2 text-start font-medium">{t("aiKey")}</th>
                  <th className="px-2 py-2 text-start font-medium">{t("aiModel")}</th>
                  <th className="px-2 py-2 text-start font-medium">{t("aiKeyStatus")}</th>
                  <th className="px-2 py-2 text-start font-medium">{t("aiKeyLastUsed")}</th>
                  <th className="px-2 py-2 text-end font-medium">{t("aiKeyCounts")}</th>
                </tr>
              </thead>
              <tbody>
                {aiStats.keyStates.map((state) => {
                  const cooling = state.resetAt ? new Date(state.resetAt).getTime() > Date.now() : false;
                  return (
                    <tr
                      key={`${state.provider}:${state.model}:${state.keyIndex}`}
                      className="border-b border-border/40 last:border-0"
                    >
                      <td className="px-2 py-2 font-medium">{state.provider}</td>
                      <td className="numeric px-2 py-2 text-muted-foreground">{state.keyIndex}</td>
                      <td dir="ltr" className="px-2 py-2 text-muted-foreground">
                        {state.model || "-"}
                      </td>
                      <td className="px-2 py-2">
                        {cooling ? (
                          <span className="text-status-high">
                            {t("aiKeyCooldown", {
                              time: new Date(state.resetAt!).toLocaleString(
                                locale === "ar" ? "ar-EG" : "en-US",
                                { dateStyle: "short", timeStyle: "short" },
                              ),
                            })}
                          </span>
                        ) : (
                          <span className="text-status-inRange">{t("aiKeyOk")}</span>
                        )}
                        {state.reason ? (
                          <span dir="ltr" className="ms-1.5 text-[10px] text-muted-foreground">
                            {state.reason}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-2 py-2 text-muted-foreground">
                        {state.lastUsedAt
                          ? new Date(state.lastUsedAt).toLocaleString(
                              locale === "ar" ? "ar-EG" : "en-US",
                              { dateStyle: "short", timeStyle: "short" },
                            )
                          : "-"}
                      </td>
                      <td className="numeric px-2 py-2 text-end text-muted-foreground">
                        {numberFormat.format(state.successCount)} / {numberFormat.format(state.failureCount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        {aiStats.openCodeDaily.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <p className="mb-2 text-[11px] font-medium">{t("aiOpenCodeDaily")}</p>
            <table className="w-full min-w-[300px] text-start text-[12px]">
              <thead>
                <tr className="border-b border-border/60 text-[10px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-2 py-2 text-start font-medium">{t("date")}</th>
                  <th className="px-2 py-2 text-end font-medium">{t("count")}</th>
                  <th className="px-2 py-2 text-end font-medium">{t("aiDailyLimit")}</th>
                </tr>
              </thead>
              <tbody>
                {aiStats.openCodeDaily.map((entry) => (
                  <tr key={entry.date} className="border-b border-border/40 last:border-0">
                    <td className="numeric px-2 py-2 text-muted-foreground">{entry.date}</td>
                    <td className="numeric px-2 py-2 text-end">{numberFormat.format(entry.count)}</td>
                    <td className="numeric px-2 py-2 text-end text-muted-foreground">
                      {numberFormat.format(aiStats.openCodeLimit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <div className="mt-4 rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">{t("trendTitle")}</h2>
          <span className="numeric text-[10px] text-muted-foreground">
            {numberFormat.format(trend.length)}
          </span>
        </div>
        <div className="mt-4">
          <AnalyticsTrendChart
            data={trend}
            visitsLabel={t("visits")}
            visitorsLabel={t("visitors")}
          />
        </div>
      </div>

      {visits.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-border/70 bg-muted/25 px-4 py-8 text-center text-sm text-muted-foreground">
          {t("noVisits")}
        </p>
      ) : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <TopList
          title={t("sourcesTitle")}
          icon={<MousePointerClick className="h-4 w-4" aria-hidden="true" />}
          items={topEntries(sources)}
          empty={t("noVisits")}
          total={visits.length}
          resolve={(key) => (key === "direct" ? t("direct") : key)}
        />
        <TopList
          title={t("campaignsTitle")}
          icon={<BarChart3 className="h-4 w-4" aria-hidden="true" />}
          items={topEntries(campaigns)}
          empty={t("noCampaigns")}
          total={visits.length}
        />
        <TopList
          title={t("referrersTitle")}
          icon={<Globe2 className="h-4 w-4" aria-hidden="true" />}
          items={topEntries(referrers)}
          empty={t("noReferrers")}
          total={visits.length}
        />
        <TopList
          title={t("pagesTitle")}
          icon={<Activity className="h-4 w-4" aria-hidden="true" />}
          items={topEntries(pages)}
          empty={t("noVisits")}
          total={visits.length}
        />
        <TopList
          title={t("countriesTitle")}
          icon={<Globe2 className="h-4 w-4" aria-hidden="true" />}
          items={topEntries(countries)}
          empty={t("noVisits")}
          total={visits.length}
          resolve={resolveCountry}
        />
        <TopList
          title={t("devicesTitle")}
          icon={<MonitorSmartphone className="h-4 w-4" aria-hidden="true" />}
          items={topEntries(devices)}
          empty={t("noVisits")}
          total={visits.length}
          resolve={resolveDevice}
        />
      </div>

      <section className="mt-4 rounded-2xl border border-border/70 bg-card p-4 shadow-sm sm:p-5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <UserPlus className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 className="text-sm font-semibold">{t("signupsTitle")}</h2>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[430px] text-start text-[12px]">
            <thead>
              <tr className="border-b border-border/60 text-[10px] uppercase tracking-wide text-muted-foreground">
                <th className="px-2 py-2 text-start font-medium">{t("campaign")}</th>
                <th className="px-2 py-2 text-start font-medium">{t("source")}</th>
                <th className="px-2 py-2 text-end font-medium">{t("count")}</th>
              </tr>
            </thead>
            <tbody>
              {signupRows.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-2 py-6 text-center text-[11px] text-muted-foreground">
                    {t("signups")}: 0
                  </td>
                </tr>
              ) : (
                signupRows.map((row) => (
                  <tr key={`${row.campaign}:${row.source}`} className="border-b border-border/40 last:border-0">
                    <td dir="auto" className="px-2 py-2.5">
                      {row.campaign === "none" ? t("none") : row.campaign}
                    </td>
                    <td dir="auto" className="px-2 py-2.5 text-muted-foreground">
                      {row.source === "direct" ? t("direct") : row.source}
                    </td>
                    <td className="numeric px-2 py-2.5 text-end font-semibold">
                      {numberFormat.format(row.count)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <p className="mt-4 flex items-start gap-2 rounded-xl border border-border/60 bg-muted/20 px-3.5 py-2.5 text-[10px] leading-5 text-muted-foreground">
        <MonitorSmartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span>{t("note")}</span>
      </p>
    </div>
  );
}
