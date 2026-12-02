"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { BellRing, Smartphone } from "lucide-react";
import { toast } from "sonner";
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushStatus,
  type PushStatus,
} from "@/lib/push-client";
import {
  fetchNotificationPreferences,
  updateNotificationPreferences,
  type NotificationPreferences,
} from "@/lib/data/external";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";

export function NotificationSettings() {
  const t = useTranslations("NotificationSettings");
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [pushStatus, setPushStatus] = useState<PushStatus | null>(null);
  const [pushPending, setPushPending] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    fetchNotificationPreferences()
      .then((data) => {
        if (mounted) setPreferences(data);
      })
      .catch(() => {
        if (mounted) setPreferences({ notifyContributorActivity: true, notifyReadingDecisions: true });
      });
    void getPushStatus().then((status) => {
      if (mounted) setPushStatus(status);
    });
    return () => {
      mounted = false;
    };
  }, []);

  async function togglePush() {
    if (pushPending || pushStatus === null) return;
    setPushPending(true);
    try {
      if (pushStatus === "subscribed") {
        await disablePushNotifications();
        setPushStatus("available");
        toast.success(t("pushDisabledToast"));
      } else {
        const result = await enablePushNotifications();
        setPushStatus(result);
        if (result === "subscribed") toast.success(t("pushEnabledToast"));
        else if (result === "denied") toast.error(t("pushDeniedToast"));
        else toast.error(t("pushErrorToast"));
      }
    } catch {
      toast.error(t("pushErrorToast"));
    } finally {
      setPushPending(false);
    }
  }

  async function togglePreference(key: keyof NotificationPreferences, value: boolean) {
    if (!preferences || savingKey) return;
    setSavingKey(key);
    const next = { ...preferences, [key]: value };
    setPreferences(next);
    try {
      await updateNotificationPreferences({ [key]: value });
    } catch {
      setPreferences(preferences);
      toast.error(t("saveError"));
    } finally {
      setSavingKey(null);
    }
  }

  const pushSupported = pushStatus !== null && pushStatus !== "unsupported" && pushStatus !== "disabled";
  const pushSubscribed = pushStatus === "subscribed";

  return (
    <section className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <BellRing className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">{t("title")}</h2>
          <p className="mt-1 max-w-xl text-[12px] leading-6 text-muted-foreground">
            {t("desc")}
          </p>

          {!preferences ? (
            <Skeleton className="mt-4 h-24 w-full" />
          ) : (
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between gap-4 rounded-xl border border-border/60 bg-muted/20 px-3.5 py-3">
                <div>
                  <p className="text-[12px] font-medium">{t("contributorActivity")}</p>
                  <p className="mt-0.5 text-[10px] leading-4 text-muted-foreground">
                    {t("contributorActivityDesc")}
                  </p>
                </div>
                <Switch
                  checked={preferences.notifyContributorActivity}
                  onCheckedChange={(value) => void togglePreference("notifyContributorActivity", value)}
                  disabled={savingKey !== null}
                  aria-label={t("contributorActivity")}
                />
              </div>
              <div className="flex items-center justify-between gap-4 rounded-xl border border-border/60 bg-muted/20 px-3.5 py-3">
                <div>
                  <p className="text-[12px] font-medium">{t("readingDecisions")}</p>
                  <p className="mt-0.5 text-[10px] leading-4 text-muted-foreground">
                    {t("readingDecisionsDesc")}
                  </p>
                </div>
                <Switch
                  checked={preferences.notifyReadingDecisions}
                  onCheckedChange={(value) => void togglePreference("notifyReadingDecisions", value)}
                  disabled={savingKey !== null}
                  aria-label={t("readingDecisions")}
                />
              </div>

              {pushSupported ? (
                <div className="flex flex-col gap-3 rounded-xl border border-border/60 bg-muted/20 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2.5">
                    <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <div>
                      <p className="text-[12px] font-medium">{t("deviceTitle")}</p>
                      <p className="mt-0.5 text-[10px] leading-4 text-muted-foreground">
                        {pushStatus === "denied"
                          ? t("deviceBlocked")
                          : pushSubscribed
                            ? t("deviceSubscribed")
                            : t("deviceDesc")}
                      </p>
                    </div>
                  </div>
                  {pushStatus !== "denied" ? (
                    <Button
                      size="sm"
                      variant={pushSubscribed ? "outline" : "default"}
                      onClick={() => void togglePush()}
                      disabled={pushPending}
                      className="shrink-0"
                    >
                      {pushPending ? <Spinner /> : <BellRing />}
                      {pushSubscribed ? t("disableDevice") : t("enableDevice")}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
