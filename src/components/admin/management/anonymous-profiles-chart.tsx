"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface AnonymousProfilePoint {
  date: string;
  label: string;
  count: number;
}

export function AnonymousProfilesChart({
  data,
  seriesLabel,
}: {
  data: AnonymousProfilePoint[];
  seriesLabel: string;
}) {
  return (
    <div className="h-[220px] w-full" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
          <defs>
            <linearGradient id="anonymous-profiles" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.28} />
              <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0.02} />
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
            width={32}
          />
          <RechartsTooltip
            cursor={{ stroke: "hsl(var(--primary))", strokeOpacity: 0.3, strokeDasharray: "3 4" }}
            contentStyle={{
              borderRadius: 12,
              border: "1px solid hsl(var(--border))",
              background: "hsl(var(--card))",
              fontSize: 11,
            }}
          />
          <Area
            type="monotone"
            dataKey="count"
            name={seriesLabel}
            stroke="hsl(var(--primary))"
            strokeWidth={2}
            fill="url(#anonymous-profiles)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
