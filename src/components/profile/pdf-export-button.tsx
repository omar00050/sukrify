"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Download } from "lucide-react";
import { toast } from "sonner";
import type { DateRange, GlucoseStatus, GlucoseUnit, ReadingDTO } from "@/types/domain";
import { STATUS_ORDER, calculateStats, toDisplayGlucose } from "@/lib/glucose";
import { formatDate, formatDateTime, type AppLocale } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

async function fetchAsDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export function PdfExportButton({
  readings,
  range,
  displayName,
  unit,
  locale,
  timeZone,
  externalIncluded = true,
  iconOnly = false,
  asMenuItem = false,
  className,
}: {
  readings: ReadingDTO[];
  range: DateRange;
  displayName: string;
  unit: GlucoseUnit;
  locale: AppLocale;
  timeZone: string;
  externalIncluded?: boolean;
  iconOnly?: boolean;
  asMenuItem?: boolean;
  className?: string;
}) {
  const t = useTranslations("Pdf");
  const tStats = useTranslations("Stats");
  const tCharts = useTranslations("Charts");
  const tStatus = useTranslations("Status");
  const tContext = useTranslations("Context");
  const tFooter = useTranslations("Footer");
  const tExternal = useTranslations("External");
  const [pending, setPending] = useState(false);

  async function generate() {
    if (pending) return;
    setPending(true);
    try {
      const [{ pdf }, { GlucoseReportDocument }, { ensurePdfFonts }, { createTrendChartImage }] =
        await Promise.all([
          import("@react-pdf/renderer"),
          import("@/lib/pdf/glucose-report-document"),
          import("@/lib/pdf/fonts"),
          import("@/lib/pdf/chart-image"),
        ]);
      await ensurePdfFonts();

      const generatedAt = new Date();
      const generatedLabel = t("generated", {
        date: formatDateTime(generatedAt, locale, timeZone),
      });
      const targetLabel =
        unit === "mg/dL"
          ? "70–180 mg/dL"
          : `${toDisplayGlucose(70, unit).toFixed(1)}–${toDisplayGlucose(180, unit).toFixed(1)} mmol/L`;

      const [chartImage, logoImage] = await Promise.all([
        createTrendChartImage({
          readings,
          unit,
          locale,
          timeZone,
          targetLabel,
          noDataLabel: tCharts("noData"),
        }),
        fetchAsDataUrl("/brand/logo-en-light@2x.png"),
      ]);

      const stats = calculateStats(readings);
      const statusLabels = STATUS_ORDER.reduce(
        (accumulator, status) => {
          accumulator[status] = tStatus(status);
          return accumulator;
        },
        {} as Record<GlucoseStatus, string>,
      );
      const contextLabels = {
        fasting: tContext("fasting"),
        before_meal: tContext("before_meal"),
        after_meal: tContext("after_meal"),
        before_bed: tContext("before_bed"),
      };

      const reportDocument = (
        <GlucoseReportDocument
          locale={locale}
          timeZone={timeZone}
          displayName={displayName}
          unit={unit}
          range={range}
          readings={readings}
          chartImage={readings.length > 0 ? chartImage : null}
          logoImage={logoImage}
          labels={{
            title: t("title"),
            patient: t("title"),
            generated: generatedLabel,
            period: t("period"),
            statsTitle: tStats("title"),
            average: tStats("average"),
            min: tStats("min"),
            max: tStats("max"),
            count: tStats("count"),
            stdDev: tStats("stdDev"),
            tir: tStats("tir"),
            gmi: tStats("gmi"),
            gmiNote: tStats("gmiNote"),
            gmiSource: tStats("gmiSource"),
            gmiNotEnough: tStats("gmiNotEnough"),
            gmiMinimumHint: tStats("gmiMinimumHint"),
            gmiExcludedHigh:
              stats.gmiExcludedHigh > 0
                ? tStats("gmiExcludedHigh", { count: stats.gmiExcludedHigh })
                : null,
            gmiExcludedLow:
              stats.gmiExcludedLow > 0
                ? tStats("gmiExcludedLow", { count: stats.gmiExcludedLow })
                : null,
            tirTitle: tCharts("timeInRangeTitle"),
            chartTitle: tCharts("glucoseTitle"),
            readingsTitle: t("readingsTitle"),
            date: t("date"),
            time: t("time"),
            value: t("value"),
            status: t("status"),
            context: t("context"),
            insulin: t("insulin"),
            notes: t("notes"),
            noReadings: t("noReadings"),
            allRights: tFooter("allRights"),
            madeWith: tFooter("madeWith"),
            disclaimer: tStats("disclaimer"),
            sources: tStats("rangeSources"),
            timezone: t("timezone"),
            externalStatement: externalIncluded
              ? t("externalIncluded")
              : t("externalExcluded"),
            externalPending: tExternal("pendingLabel"),
            statusLabels,
            contextLabels,
          }}
        />
      );

      const instance = pdf(reportDocument);
      const blob = await instance.toBlob();
      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement("a");
      const safeName =
        displayName.replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 36) ||
        "profile";
      anchor.href = url;
      anchor.download = `sukrify-${safeName}-${formatDate(range.from, "en", timeZone, {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).replace(/\//g, "-")}.pdf`;
      window.document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(t("downloadSuccess"));
    } catch (error) {
      console.error("[pdf]", error);
      toast.error(t("exportFailed"));
    } finally {
      setPending(false);
    }
  }

  if (asMenuItem) {
    return (
      <DropdownMenuItem
        onSelect={() => {
          void generate();
        }}
        disabled={pending}
      >
        {pending ? <Spinner /> : <Download />}
        {pending ? t("exporting") : t("export")}
      </DropdownMenuItem>
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      size={iconOnly ? "icon" : "sm"}
      onClick={generate}
      disabled={pending}
      aria-label={t("export")}
      title={t("export")}
      className={cn(!iconOnly && "bg-card", className)}
    >
      {pending ? <Spinner /> : <Download />}
      {!iconOnly ? (pending ? t("exporting") : t("export")) : null}
    </Button>
  );
}
