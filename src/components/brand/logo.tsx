import { useId } from "react";
import { cn } from "@/lib/utils";

export function LogoMark({ className, size = 36 }: { className?: string; size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={`bg-${id}`} x1="8" y1="4" x2="56" y2="62" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0F766E" />
          <stop offset="1" stopColor="#0D9488" />
        </linearGradient>
        <linearGradient id={`drop-${id}`} x1="32" y1="11" x2="32" y2="53" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#CCFBF1" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#bg-${id})`} />
      <path
        d="M32 10.5c.7 0 1.35.3 1.8.85 2.9 3.55 12.7 15.8 12.7 24.65 0 8.15-6.5 14.5-14.5 14.5S17.5 44.15 17.5 36c0-8.85 9.8-21.1 12.7-24.65.45-.55 1.1-.85 1.8-.85Z"
        fill={`url(#drop-${id})`}
      />
      <path
        d="M20.5 35.5h6.2l2.6-5.4 4 11 2.6-5.6h7.6"
        stroke="#0F766E"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ className, markSize = 34 }: { className?: string; markSize?: number }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark size={markSize} className="shrink-0 rounded-[11px] shadow-sm" />
      <span className="text-[1.35rem] font-bold tracking-[-0.035em] text-foreground">Sokra</span>
    </span>
  );
}
