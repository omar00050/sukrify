"use client";

import { Bell, BellRing } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export function NotificationToggle({
  enabled,
  pending,
  permission,
  onToggle,
  iconOnly = false,
  className,
}: {
  enabled: boolean;
  pending: boolean;
  permission: NotificationPermission;
  onToggle: () => void;
  iconOnly?: boolean;
  className?: string;
}) {
  const t = useTranslations("Notifications");
  return (
    <Button
      type="button"
      variant="outline"
      size={iconOnly ? "icon" : "sm"}
      onClick={onToggle}
      disabled={pending}
      aria-pressed={enabled}
      aria-label={enabled ? t("enabled") : t("enable")}
      title={
        permission === "denied"
          ? t("denied")
          : enabled
            ? t("enabled")
            : t("enable")
      }
      className={cn(
        "bg-card",
        enabled && "border-primary/25 bg-primary-soft text-primary hover:bg-primary/15",
        className,
      )}
    >
      {pending ? <Spinner /> : enabled ? <BellRing /> : <Bell />}
      {!iconOnly ? (
        <span className="truncate">{enabled ? t("enabled") : t("enable")}</span>
      ) : null}
    </Button>
  );
}
