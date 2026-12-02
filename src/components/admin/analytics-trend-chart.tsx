"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface AnalyticsPoint {
  date: string;
  label: string;
  visits: number;
  visitors: number;
}

export function AnalyticsTrendChart({
  data,
  visitsLabel,
  visitorsLabel,
}: {
  data: AnalyticsPoint[];
  visitsLabel: string;
  visitorsLabel: string;
}) {
  return (
    <div className="h-[280px] w-full" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
          <defs>
            <linearGradient id="analytics-visits" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.28} />
              <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="analytics-visitors" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#d97706" stopOpacity={0.22} />
              <stop offset="100%" stopColor="#d97706" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 5" stroke="hsl(var(--border))" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }}
            axisLine={{ stroke: "hsl(var(--border))" }}
            tickLine={false}
            minTickGap={28}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            width={36}
          />
          <RechartsTooltip
            cursor={{ stroke: "hsl(var(--primary))", strokeOpacity: 0.3, strokeDasharray: "3 4" }}
            contentStyle={{
              borderRadius: 12,
              border: "1px solid hsl(var(--border))",
              background: "hsl(var(--card))",
              color: "hsl(var(--foreground))",
              fontSize: 11,
              boxShadow: "0 8px 24px rgba(15, 23, 42, 0.08)",
            }}
          />
          <Legend
            iconType="circle"
            wrapperStyle={{ fontSize: 11, color: "hsl(var(--muted-foreground))" }}
          />
          <Area
            type="monotone"
            dataKey="visits"
            name={visitsLabel}
            stroke="hsl(var(--primary))"
            strokeWidth={1.8}
            fill="url(#analytics-visits)"
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="visitors"
            name={visitorsLabel}
            stroke="#d97706"
            strokeWidth={1.6}
            fill="url(#analytics-visitors)"
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
