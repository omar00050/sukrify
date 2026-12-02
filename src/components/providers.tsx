"use client";

import { SessionProvider } from "next-auth/react";
import { NextIntlClientProvider, type AbstractIntlMessages } from "next-intl";
import { ThemeProvider, useTheme } from "next-themes";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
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
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <SessionProvider refetchOnWindowFocus={false}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <TooltipProvider delayDuration={220}>
            {children}
            <ThemedToaster locale={locale} />
          </TooltipProvider>
        </ThemeProvider>
      </SessionProvider>
    </NextIntlClientProvider>
  );
}
