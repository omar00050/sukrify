"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Database, Download, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

interface SampleCounts {
  total: number;
  corrected: number;
}

export function OcrSamplesCard() {
  const t = useTranslations("AdminAnalytics");
  const [counts, setCounts] = useState<SampleCounts | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/ocr-samples")
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: SampleCounts | null) => {
        if (active && payload) setCounts({ total: payload.total, corrected: payload.corrected });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function deleteAll() {
    if (deleting) return;
    if (!window.confirm(t("ocrSamplesDeleteConfirm"))) return;
    setDeleting(true);
    try {
      const response = await fetch("/api/admin/ocr-samples", { method: "DELETE" });
      if (!response.ok) throw new Error("delete failed");
      setCounts({ total: 0, corrected: 0 });
      toast.success(t("ocrSamplesDeleted"));
    } catch {
      toast.error(t("ocrSamplesError"));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-border/70 bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <Database className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold">{t("ocrSamplesTitle")}</p>
          <p className="text-[10px] leading-4 text-muted-foreground">{t("ocrSamplesDesc")}</p>
        </div>
        <div className="flex items-center gap-2 text-[11px]">
          <span className="rounded-lg border border-border/60 bg-muted/30 px-2 py-1">
            {t("ocrSamplesTotal")}: <strong>{counts?.total ?? "—"}</strong>
          </span>
          <span className="rounded-lg border border-border/60 bg-muted/30 px-2 py-1">
            {t("ocrSamplesCorrected")}: <strong>{counts?.corrected ?? "—"}</strong>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/api/admin/ocr-samples/export"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-[10px] font-medium hover:bg-muted/40"
          >
            <Download className="h-3.5 w-3.5" />
            {t("ocrSamplesExport")}
          </a>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-[10px] text-destructive"
            onClick={() => void deleteAll()}
            disabled={deleting || counts?.total === 0}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t("ocrSamplesDelete")}
          </Button>
        </div>
      </div>
    </div>
  );
}
