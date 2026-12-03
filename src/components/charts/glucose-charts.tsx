"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity, Info } from "lucide-react";
import type { GlucoseStatus, ReadingDTO } from "@/types/domain";
import { STATUS_ORDER } from "@/lib/glucose";
import {
  calculateStats,
  formatGlucose,
  getGlucoseStatus,
  getReadingStatus,
  normalizeReadingValue,
  toDisplayGlucose,
} from "@/lib/glucose";
import {
  formatDate,
  formatNumber,
  formatTime,
  type AppLocale,
} from "@/lib/dates";
import { STATUS_UI, StatusBadge } from "@/components/glucose/status-ui";
import { RangeInfo } from "@/components/glucose/range-info";
import { getTimeOfDayBucket, TIME_OF_DAY_BUCKETS } from "@/lib/timezone";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Unit = "mg/dL" | "mmol/L";

function convert(value: number, unit: Unit) {
  return toDisplayGlucose(value, unit);
}

function formatAxisNumber(value: number, unit: Unit, locale: AppLocale) {
  return formatNumber(value, locale, {
    maximumFractionDigits: unit === "mmol/L" ? 1 : 0,
  });
}

interface TrendPoint {
  time: number;
  value: number;
  status: GlucoseStatus;
  reading: ReadingDTO;
}

function GlucoseDot(props: {
  cx?: number;
  cy?: number;
  payload?: TrendPoint;
}) {
  const { cx, cy, payload } = props;
  if (cx == null || cy == null || !payload) return null;
  if (payload.reading.externalStatus != null) {
    return (
      <g transform={`translate(${cx}, ${cy})`}>
        <rect
          x={-3.2}
          y={-3.2}
          width={6.4}
          height={6.4}
          transform="rotate(45)"
          fill="hsl(var(--card))"
          stroke={STATUS_UI[payload.status].chart}
          strokeWidth={1.8}
        />
      </g>
    );
  }
  return (
    <circle
      cx={cx}
      cy={cy}
      r={3.2}
      fill={STATUS_UI[payload.status].chart}
      stroke="hsl(var(--card))"
      strokeWidth={1.5}
    />
  );
}

function TrendTooltip({
  active,
  payload,
  unit,
  locale,
  timeZone,
}: {
  active?: boolean;
  payload?: Array<{ payload: TrendPoint }>;
  unit: Unit;
  locale: AppLocale;
  timeZone: string;
}) {
  const t = useTranslations("Charts");
  const tContext = useTranslations("Context");
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="min-w-[150px] rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-lift">
      <p className="text-[10px] text-muted-foreground">
        {formatDate(point.time, locale, timeZone, { day: "numeric", month: "short", year: "numeric" })}{" "}
        · {formatTime(point.time, locale, timeZone)}
      </p>
      <div className="mt-1.5 flex items-center justify-between gap-3">
        <p className="numeric text-lg font-semibold">
          {formatGlucose(point.reading.value, unit, locale, point.reading.special)}{" "}
          <span className="text-[10px] font-normal text-muted-foreground">{unit}</span>
        </p>
        <StatusBadge status={point.status} showDot={false} className="px-2 py-1" />
      </div>
      {point.reading.context ? (
        <p className="mt-1 text-[10px] text-muted-foreground">
          {tContext(point.reading.context)}
        </p>
      ) : null}
      {point.reading.externalStatus ? (
        <p className="mt-1 text-[9px] font-medium text-muted-foreground">
          {t("externalMarker")}
        </p>
      ) : null}
      <p className="mt-1 text-[9px] text-muted-foreground">{t("targetBand")}</p>
    </div>
  );
}

export function GlucoseTrendChart({
  readings,
  unit,
  locale,
  timeZone,
}: {
  readings: ReadingDTO[];
  unit: Unit;
  locale: AppLocale;
  timeZone: string;
}) {
  const t = useTranslations("Charts");
  const isRtl = locale === "ar";
  const points = useMemo(
    () =>
      [...readings]
        .sort(
          (a, b) =>
            new Date(a.measuredAt).getTime() - new Date(b.measuredAt).getTime(),
        )
        .map<TrendPoint>((reading) => ({
          time: new Date(reading.measuredAt).getTime(),
          value: convert(
            normalizeReadingValue(reading.value, reading.special),
            unit,
          ),
          status: getReadingStatus(reading),
          reading,
        })),
    [readings, unit],
  );

  const values = points.map((point) => point.value);
  const targetMin = convert(70, unit);
  const targetMax = convert(180, unit);
  const yMax = Math.max(
    targetMax,
    ...values,
    unit === "mmol/L" ? 16.7 : 300,
  );
  const yDomainMax = Math.ceil(yMax / (unit === "mmol/L" ? 2 : 50)) * (unit === "mmol/L" ? 2 : 50);
  const firstTime = points[0]?.time ?? Date.now();
  const lastTime = points[points.length - 1]?.time ?? Date.now();
  const padding = Math.max(12 * 60 * 60 * 1000, (lastTime - firstTime) * 0.04);
  const spanDays = Math.max(1, Math.ceil((lastTime - firstTime) / 86_400_000));
  const tickFormatter = (value: number) =>
    formatDate(value, locale, timeZone, {
      day: "numeric",
      month: "short",
    });

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div>
          <CardTitle>{t("glucoseTitle")}</CardTitle>
          <p className="mt-1 text-[11px] text-muted-foreground">{t("glucoseDesc")}</p>
        </div>
        <RangeInfo className="-me-2 -mt-1" />
      </CardHeader>
      <CardContent>
        {points.length === 0 ? (
          <ChartEmpty />
        ) : (
          <div id="sukrify-glucose-chart" data-chart-export className="bg-card" dir="ltr">
            <ResponsiveContainer width="100%" height={280}>
              <LineChart
                data={points}
                margin={{ top: 8, right: 12, bottom: 4, left: 0 }}
              >
                <CartesianGrid strokeDasharray="3 5" stroke="hsl(var(--border))" vertical={false} />
                <ReferenceArea
                  y1={targetMin}
                  y2={targetMax}
                  fill="var(--status-in-range)"
                  fillOpacity={0.08}
                  stroke="none"
                  ifOverflow="extendDomain"
                />
                <ReferenceLine
                  y={targetMin}
                  stroke="var(--status-in-range)"
                  strokeOpacity={0.35}
                  strokeDasharray="3 5"
                />
                <ReferenceLine
                  y={targetMax}
                  stroke="var(--status-in-range)"
                  strokeOpacity={0.35}
                  strokeDasharray="3 5"
                />
                <XAxis
                  dataKey="time"
                  type="number"
                  scale="time"
                  domain={[firstTime - padding, lastTime + padding]}
                  tickFormatter={tickFormatter}
                  tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }}
                  axisLine={{ stroke: "hsl(var(--border))" }}
                  tickLine={false}
                  minTickGap={32}
                />
                <YAxis
                  domain={[0, yDomainMax]}
                  orientation={isRtl ? "right" : "left"}
                  tickFormatter={(value) => formatAxisNumber(value, unit, locale)}
                  tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  width={42}
                />
                <RechartsTooltip
                  content={<TrendTooltip unit={unit} locale={locale} timeZone={timeZone} />}
                  cursor={{ stroke: "hsl(var(--primary))", strokeOpacity: 0.35, strokeDasharray: "3 4" }}
                />
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke="hsl(var(--primary))"
                  strokeWidth={1.8}
                  dot={<GlucoseDot />}
                  activeDot={{ r: 4.5, strokeWidth: 0 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
            <div className="flex items-center justify-between px-1 pt-1 text-[9px] text-muted-foreground">
              <span>{t("targetBand")}</span>
              <div className="flex items-center gap-3">
                {points.some((point) => point.reading.externalStatus) ? (
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-block h-1.5 w-1.5 rotate-45 border border-current" />
                    {t("externalMarker")}
                  </span>
                ) : null}
                <span>{formatNumber(points.length, locale)}</span>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ChartEmpty() {
  const t = useTranslations("Charts");
  return (
    <div className="flex h-56 flex-col items-center justify-center rounded-xl bg-muted/25 px-4 text-center">
      <Activity className="h-6 w-6 text-muted-foreground/55" />
      <p className="mt-2 max-w-xs text-[12px] text-muted-foreground">{t("noData")}</p>
    </div>
  );
}

export function TimeInRangeChart({
  readings,
  locale,
}: {
  readings: ReadingDTO[];
  locale: AppLocale;
}) {
  const t = useTranslations("Charts");
  const stats = calculateStats(readings);
  const total = stats.count;

  if (total === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("timeInRangeTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <ChartEmpty />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div>
          <CardTitle>{t("timeInRangeTitle")}</CardTitle>
          <p className="mt-1 text-[11px] text-muted-foreground">{t("timeInRangeDesc")}</p>
        </div>
        <RangeInfo className="-me-2 -mt-1" />
      </CardHeader>
      <CardContent>
        <div
          className="flex h-5 w-full overflow-hidden rounded-full bg-muted"
          role="img"
          aria-label={STATUS_ORDER.map((status) => {
            const percent = (stats.categories[status] / total) * 100;
            return `${t(status)} ${percent.toFixed(0)}%`;
          }).join(", ")}
        >
          {STATUS_ORDER.map((status) => {
            const percent = (stats.categories[status] / total) * 100;
            if (percent === 0) return null;
            return (
              <div
                key={status}
                style={{
                  width: `${percent}%`,
                  backgroundColor: STATUS_UI[status].chart,
                }}
                className="h-full transition-[width] duration-500"
                title={`${t(status)} · ${percent.toFixed(1)}%`}
              />
            );
          })}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {STATUS_ORDER.map((status) => {
            const count = stats.categories[status];
            const percent = (count / total) * 100;
            return (
              <div
                key={status}
                className="rounded-xl border border-border/60 bg-background/55 p-2.5"
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: STATUS_UI[status].chart }}
                  />
                  <span className="truncate text-[9px] text-muted-foreground">{t(status)}</span>
                </div>
                <p className="numeric mt-1.5 text-[15px] font-semibold">
                  {formatNumber(percent, locale, { maximumFractionDigits: 1 })}
                  <span className="text-[10px] font-normal text-muted-foreground">%</span>
                </p>
                <p className="numeric text-[9px] text-muted-foreground">
                  {formatNumber(count, locale)} {t("count")}
                </p>
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-[9px] leading-4 text-muted-foreground/75">{t("sources")}</p>
      </CardContent>
    </Card>
  );
}

function AverageTooltip({
  active,
  payload,
  label,
  unit,
  locale,
  countLabel,
}: {
  active?: boolean;
  payload?: Array<{ payload: { count: number; average: number | null } }>;
  label?: string;
  unit: Unit;
  locale: AppLocale;
  countLabel: string;
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point || point.average == null) return null;
  return (
    <div className="rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-lift">
      <p className="text-[10px] font-medium">{label}</p>
      <p className="numeric mt-1 text-lg font-semibold">
        {formatAxisNumber(point.average, unit, locale)}{" "}
        <span className="text-[10px] font-normal text-muted-foreground">{unit}</span>
      </p>
      <p className="mt-1 text-[10px] text-muted-foreground">
        {countLabel}: {point.count}
      </p>
    </div>
  );
}

export function AveragesChart({
  readings,
  unit,
  locale,
  timeZone,
}: {
  readings: ReadingDTO[];
  unit: Unit;
  locale: AppLocale;
  timeZone: string;
}) {
  const t = useTranslations("Charts");
  const tContext = useTranslations("Context");
  const isRtl = locale === "ar";

  const timeData = useMemo(
    () =>
      TIME_OF_DAY_BUCKETS.map((bucket) => {
        const bucketReadings = readings.filter(
          (reading) => getTimeOfDayBucket(reading.measuredAt, timeZone) === bucket.key,
        );
        const averageMg =
          bucketReadings.length > 0 ? calculateStats(bucketReadings).average : null;
        return {
          label: t(bucket.key),
          average: averageMg == null ? null : convert(averageMg, unit),
          count: bucketReadings.length,
          status: averageMg == null ? null : getGlucoseStatus(Math.round(averageMg)),
        };
      }),
    [readings, unit, t, timeZone],
  );

  const chartTimeData = isRtl ? [...timeData].reverse() : timeData;

  const contexts = ["fasting", "before_meal", "after_meal", "before_bed"] as const;
  const contextData = contexts.map((context) => {
    const contextReadings = readings.filter((reading) => reading.context === context);
    const averageMg =
      contextReadings.length > 0 ? calculateStats(contextReadings).average : null;
    return {
      label: tContext(context),
      average: averageMg == null ? null : convert(averageMg, unit),
      count: contextReadings.length,
      status: averageMg == null ? null : getGlucoseStatus(Math.round(averageMg)),
    };
  });

  const hasTimeData = timeData.some((point) => point.average != null);
  const hasContextData = contextData.some((point) => point.average != null);

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{t("averageByTimeTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {!hasTimeData ? (
            <ChartEmpty />
          ) : (
            <div dir="ltr">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={chartTimeData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 5" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    orientation={isRtl ? "right" : "left"}
                    tickFormatter={(value) => formatAxisNumber(value, unit, locale)}
                    tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 9 }}
                    axisLine={false}
                    tickLine={false}
                    width={38}
                  />
                  <RechartsTooltip
                    cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }}
                    content={
                      <AverageTooltip unit={unit} locale={locale} countLabel={t("count")} />
                    }
                  />
                  <Bar dataKey="average" radius={[6, 6, 0, 0]} maxBarSize={46}>
                    {chartTimeData.map((entry, index) => (
                      <Cell
                        key={`time-${index}`}
                        fill={entry.status ? STATUS_UI[entry.status].chart : "hsl(var(--muted))"}
                        fillOpacity={entry.status ? 0.88 : 0.4}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("averageByContextTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {!hasContextData ? (
            <ChartEmpty />
          ) : (
            <div dir="ltr">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart
                  data={contextData}
                  layout="vertical"
                  margin={{ top: 4, right: 8, bottom: 0, left: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 5" stroke="hsl(var(--border))" horizontal={false} />
                  <XAxis
                    type="number"
                    reversed={isRtl}
                    tickFormatter={(value) => formatAxisNumber(value, unit, locale)}
                    tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 9 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    orientation={isRtl ? "right" : "left"}
                    width={74}
                    tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <RechartsTooltip
                    cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }}
                    content={
                      <AverageTooltip unit={unit} locale={locale} countLabel={t("count")} />
                    }
                  />
                  <Bar
                    dataKey="average"
                    radius={isRtl ? [6, 0, 0, 6] : [0, 6, 6, 0]}
                    maxBarSize={22}
                  >
                    {contextData.map((entry, index) => (
                      <Cell
                        key={`context-${index}`}
                        fill={entry.status ? STATUS_UI[entry.status].chart : "hsl(var(--muted))"}
                        fillOpacity={entry.status ? 0.88 : 0.4}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function SourcesNote({ locale }: { locale: AppLocale }) {
  const t = useTranslations("Charts");
  return (
    <div className="flex items-start gap-1.5 text-[9px] leading-4 text-muted-foreground/75">
      <Info className="mt-0.5 h-3 w-3 shrink-0" />
      <span>{t("sources")}</span>
    </div>
  );
}
