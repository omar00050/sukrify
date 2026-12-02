"use client";

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { GlucoseStatus } from "@/types/domain";
import { cn } from "@/lib/utils";

export const STATUS_UI: Record<
  GlucoseStatus,
  { badge: GlucoseStatus; dot: string; text: string; soft: string; chart: string }
> = {
  veryLow: {
    badge: "veryLow",
    dot: "bg-status-veryLow",
    text: "text-status-veryLow",
    soft: "bg-status-veryLowSoft",
    chart: "var(--status-very-low)",
  },
  low: {
    badge: "low",
    dot: "bg-status-low",
    text: "text-status-low",
    soft: "bg-status-lowSoft",
    chart: "var(--status-low)",
  },
  inRange: {
    badge: "inRange",
    dot: "bg-status-inRange",
    text: "text-status-inRange",
    soft: "bg-status-inRangeSoft",
    chart: "var(--status-in-range)",
  },
  high: {
    badge: "high",
    dot: "bg-status-high",
    text: "text-status-high",
    soft: "bg-status-highSoft",
    chart: "var(--status-high)",
  },
  veryHigh: {
    badge: "veryHigh",
    dot: "bg-status-veryHigh",
    text: "text-status-veryHigh",
    soft: "bg-status-veryHighSoft",
    chart: "var(--status-very-high)",
  },
};

export function StatusBadge({
  status,
  className,
  showDot = true,
}: {
  status: GlucoseStatus;
  className?: string;
  showDot?: boolean;
}) {
  const t = useTranslations("Status");
  return (
    <Badge variant={STATUS_UI[status].badge} className={cn("gap-1.5 px-2.5 py-1.5", className)}>
      {showDot ? <span className={cn("h-1.5 w-1.5 rounded-full", STATUS_UI[status].dot)} /> : null}
      {t(status)}
    </Badge>
  );
}

export function StatusDot({ status, className }: { status: GlucoseStatus; className?: string }) {
  return <span className={cn("inline-block h-2 w-2 rounded-full", STATUS_UI[status].dot, className)} />;
}
