import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border border-transparent px-2.5 py-1 text-[11px] font-medium leading-none",
  {
    variants: {
      variant: {
        default: "bg-primary-soft text-primary",
        secondary: "bg-secondary text-secondary-foreground",
        outline: "border-border bg-transparent text-muted-foreground",
        destructive: "bg-destructive text-destructive-foreground",
        veryLow: "bg-status-veryLowSoft text-status-veryLow",
        low: "bg-status-lowSoft text-status-low",
        inRange: "bg-status-inRangeSoft text-status-inRange",
        high: "bg-status-highSoft text-status-high",
        veryHigh: "bg-status-veryHighSoft text-status-veryHigh",
        public: "bg-primary-soft text-primary",
        private: "bg-muted text-muted-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
