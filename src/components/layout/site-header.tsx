"use client";

import { Link } from "@/i18n/navigation";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { HelpCircle, LogIn } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";
import { Button } from "@/components/ui/button";
import { InstallAppButton } from "@/components/pwa/install-app-button";

export function SiteHeader() {
  const t = useTranslations("Common");
  const nav = useTranslations("Nav");
  const { status } = useSession();

  return (
    <header className="sticky top-0 z-40 border-b border-border/55 bg-background/82 backdrop-blur-xl supports-[backdrop-filter]:bg-background/68">
      <div className="container flex h-16 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-8">
          <Link
            href="/"
            aria-label={t("appName")}
            className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Logo height={30} />
          </Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label={nav("mainNavigation")}>
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard">{nav("dashboard")}</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/guide">{nav("guide")}</Link>
            </Button>
          </nav>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <InstallAppButton />
          {status === "authenticated" ? (
            <Button
              asChild
              variant="ghost"
              size="icon"
              className="h-11 w-11 text-muted-foreground hover:text-foreground"
            >
              <Link href="/guide" aria-label={nav("help")}>
                <HelpCircle className="h-[18px] w-[18px]" />
              </Link>
            </Button>
          ) : null}
          <LanguageSwitcher />
          <ThemeToggle />
          {status === "unauthenticated" ? (
            <div className="ms-1 flex items-center gap-1.5">
              <Button asChild variant="ghost" size="sm" className="hidden h-11 sm:inline-flex">
                <Link href="/login">{t("signIn")}</Link>
              </Button>
              <Button asChild size="sm" className="hidden h-10 sm:inline-flex">
                <Link href="/signup">{nav("getStarted")}</Link>
              </Button>
              <Button
                asChild
                variant="ghost"
                size="icon"
                className="h-11 w-11 sm:hidden"
                aria-label={nav("login")}
              >
                <Link href="/login">
                  <LogIn className="h-[18px] w-[18px]" />
                </Link>
              </Button>
            </div>
          ) : null}
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
