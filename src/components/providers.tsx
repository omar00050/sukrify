"use client";

import { Suspense } from "react";
import { SessionProvider } from "next-auth/react";
import { NextIntlClientProvider, type AbstractIntlMessages } from "next-intl";
import { ThemeProvider, useTheme } from "next-themes";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { InstallProvider } from "@/components/pwa/install-provider";
import { ViewportSync } from "@/components/layout/viewport-sync";
import { LocaleSync } from "@/components/layout/locale-sync";
import { OfflineSupport } from "@/components/offline/offline-support";
import { ServiceWorkerManager } from "@/components/pwa/service-worker-manager";
import { PushSubscriptionSync } from "@/components/pwa/push-subscription-sync";
import { PageViewTracker } from "@/components/analytics/page-view-tracker";
import type { AppLocale } from "@/lib/dates";

function ThemedToaster({ locale }: { locale: AppLocale }) {
  const { resolvedTheme } = useTheme();
  return (
    <Toaster
      dir={locale === "ar" ? "rtl" : "ltr"}
      position="top-center"
      offset={76}
      closeButton
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      toastOptions={{
        classNames: {
          toast:
            "rounded-xl border-border bg-popover text-popover-foreground shadow-lift",
          description: "text-muted-foreground",
        },
      }}
    />
  );
}

export function Providers({
  children,
  locale,
  messages,
}: {
  children: React.ReactNode;
  locale: AppLocale;
  messages: AbstractIntlMessages;
}) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey="theme"
    >
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
        <InstallProvider>
          <SessionProvider refetchOnWindowFocus={false}>
            <TooltipProvider delayDuration={220}>
              <ViewportSync />
              <LocaleSync />
              <OfflineSupport />
              {children}
              <Suspense fallback={null}>
                <PageViewTracker />
              </Suspense>
              <ThemedToaster locale={locale} />
              <ServiceWorkerManager />
              <PushSubscriptionSync />
            </TooltipProvider>
          </SessionProvider>
        </InstallProvider>
      </NextIntlClientProvider>
    </ThemeProvider>
  );
}
