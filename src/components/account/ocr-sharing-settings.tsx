"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ScanLine } from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";

interface SharingState {
  enabled: boolean;
  admin: boolean;
}

export function OcrSharingSettings() {
  const t = useTranslations("OcrSharing");
  const [state, setState] = useState<SharingState | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/ocr/samples/settings")
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { shareOcrSamples?: boolean; admin?: boolean } | null) => {
        if (active) {
          setState({ enabled: Boolean(payload?.shareOcrSamples), admin: Boolean(payload?.admin) });
        }
      })
      .catch(() => {
        if (active) setState({ enabled: false, admin: false });
      });
    return () => {
      active = false;
    };
  }, []);

  async function toggle(value: boolean) {
    if (!state || saving || state.admin) return;
    setSaving(true);
    try {
      const response = await fetch("/api/ocr/samples/settings", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ shareOcrSamples: value }),
      });
      if (!response.ok) throw new Error("save failed");
      setState({ ...state, enabled: value });
      toast.success(value ? t("enabledToast") : t("disabledToast"));
    } catch {
      toast.error(t("errorToast"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <ScanLine className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">{t("title")}</h2>
          <p className="mt-1 max-w-xl text-[12px] leading-6 text-muted-foreground">{t("desc")}</p>
          {state === null ? (
            <Skeleton className="mt-4 h-14 w-full" />
          ) : (
            <div className="mt-4 flex items-center justify-between gap-4 rounded-xl border border-border/60 bg-muted/20 px-3.5 py-3">
              <p className="text-[12px] font-medium">{t("toggleLabel")}</p>
              <Switch
                checked={state.admin || state.enabled}
                onCheckedChange={(value) => void toggle(value)}
                disabled={saving || state.admin}
                aria-label={t("toggleLabel")}
              />
            </div>
          )}
          {state?.admin ? (
            <p className="mt-2 text-[10px] leading-4 text-muted-foreground">{t("adminNote")}</p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
