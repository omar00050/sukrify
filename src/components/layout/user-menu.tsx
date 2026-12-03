"use client";

import { signOut, useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { BarChart3, LayoutDashboard, LogOut, Settings2 } from "lucide-react";
import { clearUserPageCaches, schedulePageCacheClearAfterNavigation } from "@/lib/client-cache";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";

export function UserMenu() {
  const { data: session, status } = useSession();
  const t = useTranslations("Common");
  const nav = useTranslations("Nav");

  if (status === "loading") {
    return <Skeleton className="h-9 w-9 rounded-full" />;
  }

  if (!session?.user) {
    return null;
  }

  const label = session.user.name?.trim() || session.user.email || "Sukrify";
  const initial = label.slice(0, 1).toUpperCase();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t("account")}
          className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary ring-offset-background transition-shadow hover:ring-2 hover:ring-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {initial}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="space-y-0.5">
          <span className="block truncate text-[13px] font-semibold text-foreground">{label}</span>
          <span className="block truncate text-[11px] font-normal">{session.user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/dashboard">
            <LayoutDashboard />
            {nav("dashboard")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings">
            <Settings2 />
            {nav("accountSettings")}
          </Link>
        </DropdownMenuItem>
        {session.user.isAdmin ? (
          <DropdownMenuItem asChild>
            <Link href="/admin/analytics">
              <BarChart3 />
              {nav("analytics")}
            </Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          onSelect={() => {
            void (async () => {
              schedulePageCacheClearAfterNavigation();
              await clearUserPageCaches();
              await signOut({ callbackUrl: "/" });
            })();
          }}
          className="text-destructive focus:text-destructive"
        >
          <LogOut />
          {t("signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
