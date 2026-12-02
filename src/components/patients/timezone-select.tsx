"use client";

import { useMemo } from "react";
import { getTimeZoneOptions } from "@/lib/timezone";
import { cn } from "@/lib/utils";

export function TimezoneSelect({
  id,
  value,
  onChange,
  className,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const options = useMemo(() => {
    const zones = getTimeZoneOptions();
    if (!zones.includes(value)) zones.unshift(value);
    return zones.map((zone) => ({ value: zone, label: zone.replace(/_/g, " ") }));
  }, [value]);

  return (
    <select
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={cn(
        "flex h-11 w-full rounded-xl border border-input bg-card px-3.5 py-2 text-base text-foreground shadow-sm transition-colors focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 sm:text-sm",
        className,
      )}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
