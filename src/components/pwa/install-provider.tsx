"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { MoreHorizontal, Share, SquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { INSTALL_DISMISS_KEY, isIosDevice, isStandaloneMode } from "@/lib/pwa";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

declare global {
  interface Window {
    __sukrifyInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

interface InstallContextValue {
  available: boolean;
  isIos: boolean;
  installed: boolean;
  install: () => Promise<void>;
  dismissBanner: () => void;
}

const InstallContext = createContext<InstallContextValue | null>(null);

export function useInstall() {
  const context = useContext(InstallContext);
  if (!context) throw new Error("useInstall must be used within InstallProvider");
  return context;
}

export function InstallProvider({ children }: { children: React.ReactNode }) {
  const t = useTranslations("Pwa");
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const [ready, setReady] = useState(false);
  const [iosSheetOpen, setIosSheetOpen] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(display-mode: standalone)");
    const sync = () => {
      const iosStandalone = Boolean(
        (window.navigator as Navigator & { standalone?: boolean }).standalone,
      );
      setInstalled(isStandaloneMode(media.matches, iosStandalone));
      setIsIos(
        isIosDevice(
          window.navigator.userAgent,
          window.navigator.platform,
          window.navigator.maxTouchPoints,
        ),
      );
      setDismissed(window.localStorage.getItem(INSTALL_DISMISS_KEY) === "1");
      setDeferred(window.__sukrifyInstallPrompt ?? null);
      setReady(true);
    };
    sync();

    const onPromptAvailable = () => setDeferred(window.__sukrifyInstallPrompt ?? null);
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      window.__sukrifyInstallPrompt = event as BeforeInstallPromptEvent;
      onPromptAvailable();
    };
    const onInstalled = () => {
      window.__sukrifyInstallPrompt = null;
      setDeferred(null);
      setInstalled(true);
    };
    const onDisplayMode = () => sync();
    window.addEventListener("sukrify-installprompt", onPromptAvailable);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    media.addEventListener?.("change", onDisplayMode);
    return () => {
      window.removeEventListener("sukrify-installprompt", onPromptAvailable);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      media.removeEventListener?.("change", onDisplayMode);
    };
  }, []);

  const install = useCallback(async () => {
    if (isIos) {
      setIosSheetOpen(true);
      return;
    }
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice;
    window.__sukrifyInstallPrompt = null;
    setDeferred(null);
    if (choice.outcome === "accepted") setInstalled(true);
  }, [deferred, isIos]);

  const dismissBanner = useCallback(() => {
    window.localStorage.setItem(INSTALL_DISMISS_KEY, "1");
    setDismissed(true);
  }, []);

  const available = ready && !installed && !dismissed && (Boolean(deferred) || isIos);
  const value = useMemo(
    () => ({ available, isIos, installed, install, dismissBanner }),
    [available, dismissBanner, install, installed, isIos],
  );

  return (
    <InstallContext.Provider value={value}>
      {children}
      <Dialog open={iosSheetOpen} onOpenChange={setIosSheetOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("iosTitle")}</DialogTitle>
            <DialogDescription>{t("iosDesc")}</DialogDescription>
          </DialogHeader>
          <ol className="space-y-3">
            <li className="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/25 p-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                <Share className="h-4 w-4" />
              </span>
              <p className="pt-1.5 text-[12px] leading-5">{t("iosStep1")}</p>
            </li>
            <li className="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/25 p-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                <SquarePlus className="h-4 w-4" />
              </span>
              <p className="pt-1.5 text-[12px] leading-5">{t("iosStep2")}</p>
            </li>
            <li className="flex items-start gap-3 rounded-xl border border-border/70 bg-muted/25 p-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                <MoreHorizontal className="h-4 w-4" />
              </span>
              <p className="pt-1.5 text-[12px] leading-5">{t("iosStep3")}</p>
            </li>
          </ol>
          <DialogFooter>
            <Button onClick={() => setIosSheetOpen(false)}>{t("iosDone")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </InstallContext.Provider>
  );
}
