"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import type { GlucoseUnit, ReadingDTO } from "@/types/domain";
import { formatGlucose, getReadingStatus } from "@/lib/glucose";
import type { AppLocale } from "@/lib/dates";

export function notificationPreferenceKey(patientId: string): string {
  return `sukrify.notifications.${patientId}`;
}

export function useReadingNotifications({
  patientId,
  displayName,
  unit,
  locale,
  active,
}: {
  patientId: string;
  displayName: string;
  unit: GlucoseUnit;
  locale: AppLocale;
  active: boolean;
}) {
  const t = useTranslations("Notifications");
  const tStatus = useTranslations("Status");
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [enabled, setEnabled] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const available =
      typeof window !== "undefined" &&
      "Notification" in window &&
      window.isSecureContext === true;
    setSupported(available);
    if (!available) {
      setEnabled(false);
      return;
    }
    setPermission(Notification.permission);
    setEnabled(
      Notification.permission === "granted" &&
        window.localStorage.getItem(notificationPreferenceKey(patientId)) === "1",
    );
  }, [patientId]);

  const toggle = useCallback(async () => {
    if (!supported || !active || pending) return;
    setPending(true);
    try {
      let currentPermission = Notification.permission;
      if (currentPermission === "denied") {
        toast.error(t("denied"));
        return;
      }
      if (currentPermission !== "granted") {
        currentPermission = await Notification.requestPermission();
        setPermission(currentPermission);
      }
      if (currentPermission !== "granted") {
        toast.error(t("denied"));
        return;
      }
      const next = !enabled;
      setEnabled(next);
      const key = notificationPreferenceKey(patientId);
      if (next) window.localStorage.setItem(key, "1");
      else window.localStorage.removeItem(key);
      toast.success(next ? t("enabledToast") : t("disabledToast"));
    } catch {
      toast.error(t("enableError"));
    } finally {
      setPending(false);
    }
  }, [active, enabled, patientId, pending, supported, t]);

  const notify = useCallback(
    async (reading: ReadingDTO) => {
      if (!active || !enabled || !supported || permission !== "granted") return;
      try {
        const value = formatGlucose(reading.value, unit, locale, reading.special);
        const status = tStatus(getReadingStatus(reading));
        const title = t("notificationTitle", { name: displayName });
        const options: NotificationOptions & { data?: { url: string } } = {
          body: t("notificationBody", { value, unit, status }),
          icon: "/icons/icon-192.png",
          badge: "/favicon-32.png",
          tag: `sukrify-reading-${reading.id}`,
          lang: locale,
          data: { url: window.location.href },
        };
        if ("serviceWorker" in navigator) {
          const registration = await navigator.serviceWorker.getRegistration();
          if (registration) {
            await registration.showNotification(title, options);
            return;
          }
        }
        const notification = new Notification(title, options);
        notification.onclick = () => {
          window.focus();
          notification.close();
        };
      } catch {
        // The in-app toast remains the fallback.
      }
    },
    [
      active,
      displayName,
      enabled,
      locale,
      permission,
      supported,
      t,
      tStatus,
      unit,
    ],
  );

  return { supported, permission, enabled, pending, toggle, notify };
}
