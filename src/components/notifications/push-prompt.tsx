"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { BellRing, X } from "lucide-react";
import { toast } from "sonner";
import {
  enablePushNotifications,
  getPushStatus,
  type PushStatus,
} from "@/lib/push-client";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

const DISMISS_KEY = "sukrify.push.prompt.dismissed";

export function PushPrompt({ active }: { active: boolean }) {
  const t = useTranslations("Push");
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [dismissed, setDismissed] = useState(true);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!active) return;
    if (typeof window !== "undefined" && window.localStorage.getItem(DISMISS_KEY) === "1") {
      setDismissed(true);
      return;
    }
    setDismissed(false);
    let mounted = true;
    void getPushStatus().then((next) => {
      if (mounted) setStatus(next);
    });
    return () => {
      mounted = false;
    };
  }, [active]);

  async function enable() {
    if (pending) return;
    setPending(true);
    try {
      const result = await enablePushNotifications();
      setStatus(result);
      if (result === "subscribed") {
        toast.success(t("enabledToast"));
      } else if (result === "denied") {
        toast.error(t("deniedToast"));
      } else {
        toast.error(t("error"));
      }
    } catch {
      toast.error(t("error"));
    } finally {
      setPending(false);
    }
  }

  function dismiss() {
    setDismissed(true);
    window.localStorage.setItem(DISMISS_KEY, "1");
  }

  if (!active || dismissed || status === null || status === "disabled" || status === "unsupported") {
    return null;
  }
  if (status === "subscribed") return null;

  if (status === "denied") {
    return (
      <div className="flex items-center gap-2.5 rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5 text-[11px] leading-5 text-muted-foreground">
        <BellRing className="h-3.5 w-3.5 shrink-0" />
        <span className="flex-1">{t("blocked")}</span>
        <button
          type="button"
          onClick={dismiss}
          aria-label={t("dismiss")}
          className="rounded-md p-1 hover:bg-muted"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-primary/15 bg-primary-soft/45 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-card text-primary">
          <BellRing className="h-[18px] w-[18px]" />
        </span>
        <div>
          <h2 className="text-sm font-semibold">{t("promptTitle")}</h2>
          <p className="mt-0.5 max-w-xl text-[11px] leading-5 text-muted-foreground">
            {t("promptDesc")}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button size="sm" onClick={() => void enable()} disabled={pending}>
          {pending ? <Spinner /> : <BellRing />}
          {t("enable")}
        </Button>
        <Button size="sm" variant="ghost" onClick={dismiss} disabled={pending}>
          {t("notNow")}
        </Button>
      </div>
    </div>
  );
}
