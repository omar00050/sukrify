import type { GlucoseUnit, ReadingDTO } from "@/types/domain";
import {
  getReadingStatus,
  normalizeReadingValue,
  toDisplayGlucose,
} from "@/lib/glucose";
import { formatDate, formatNumber, type AppLocale } from "@/lib/dates";

const COLORS = {
  primary: "#0F766E",
  grid: "#E4EBE8",
  text: "#5B6B66",
  background: "#FFFFFF",
  target: "#16A34A",
  veryLow: "#B91C1C",
  low: "#EA580C",
  inRange: "#16A34A",
  high: "#D97706",
  veryHigh: "#DC2626",
};

export async function createTrendChartImage({
  readings,
  unit,
  locale,
  timeZone,
  targetLabel,
  noDataLabel,
}: {
  readings: ReadingDTO[];
  unit: GlucoseUnit;
  locale: AppLocale;
  timeZone: string;
  targetLabel: string;
  noDataLabel: string;
}): Promise<string> {
  if (typeof document !== "undefined" && document.fonts) {
    await document.fonts.ready.catch(() => undefined);
  }
  const width = 1200;
  const height = 390;
  const rtl = locale === "ar";
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is not available");

  context.fillStyle = COLORS.background;
  context.fillRect(0, 0, width, height);
  context.textBaseline = "middle";
  context.font = "18px 'IBM Plex Sans Arabic', Arial, sans-serif";
  context.direction = rtl ? "rtl" : "ltr";

  const points = [...readings]
    .sort((a, b) => new Date(a.measuredAt).getTime() - new Date(b.measuredAt).getTime())
    .map((reading) => ({
      time: new Date(reading.measuredAt).getTime(),
      value: toDisplayGlucose(normalizeReadingValue(reading.value, reading.special), unit),
      status: getReadingStatus(reading),
    }));

  if (points.length === 0) {
    context.fillStyle = COLORS.text;
    context.textAlign = "center";
    context.font = "20px 'IBM Plex Sans Arabic', Arial, sans-serif";
    context.fillText(noDataLabel, width / 2, height / 2);
    return canvas.toDataURL("image/png");
  }

  const margin = {
    top: 46,
    bottom: 62,
    left: rtl ? 58 : 92,
    right: rtl ? 92 : 58,
  };
  const plotLeft = margin.left;
  const plotRight = width - margin.right;
  const plotTop = margin.top;
  const plotBottom = height - margin.bottom;
  const plotWidth = plotRight - plotLeft;
  const plotHeight = plotBottom - plotTop;

  const targetMin = toDisplayGlucose(70, unit);
  const targetMax = toDisplayGlucose(180, unit);
  const maxValue = Math.max(...points.map((point) => point.value), targetMax);
  const step = unit === "mmol/L" ? 2 : 50;
  const yMax = Math.ceil((maxValue + (unit === "mmol/L" ? 0.5 : 15)) / step) * step;

  const x = (time: number) => {
    const first = points[0]!.time;
    const last = points[points.length - 1]!.time;
    if (last === first) return plotLeft + plotWidth / 2;
    return plotLeft + ((time - first) / (last - first)) * plotWidth;
  };
  const y = (value: number) =>
    plotBottom - Math.max(0, Math.min(yMax, value)) / yMax * plotHeight;

  // Target band
  context.fillStyle = "rgba(22, 163, 74, 0.09)";
  context.fillRect(plotLeft, y(targetMax), plotWidth, y(targetMin) - y(targetMax));

  // Grid
  context.strokeStyle = COLORS.grid;
  context.lineWidth = 1;
  const divisions = 5;
  context.font = "15px 'IBM Plex Sans Arabic', Arial, sans-serif";
  context.fillStyle = COLORS.text;
  for (let index = 0; index <= divisions; index += 1) {
    const value = (yMax / divisions) * index;
    const yPosition = y(value);
    context.beginPath();
    context.moveTo(plotLeft, yPosition);
    context.lineTo(plotRight, yPosition);
    context.stroke();
    context.textAlign = rtl ? "left" : "right";
    const labelX = rtl ? plotRight + 10 : plotLeft - 10;
    context.fillText(
      formatNumber(value, locale, { maximumFractionDigits: unit === "mmol/L" ? 1 : 0 }),
      labelX,
      yPosition,
    );
  }

  // Axis line
  context.strokeStyle = "#C9D5D0";
  context.beginPath();
  context.moveTo(rtl ? plotRight : plotLeft, plotTop);
  context.lineTo(rtl ? plotRight : plotLeft, plotBottom);
  context.stroke();

  // Target dashed lines
  context.setLineDash([6, 6]);
  context.strokeStyle = "rgba(22, 163, 74, 0.55)";
  for (const value of [targetMin, targetMax]) {
    context.beginPath();
    context.moveTo(plotLeft, y(value));
    context.lineTo(plotRight, y(value));
    context.stroke();
  }
  context.setLineDash([]);

  // Target label
  context.fillStyle = COLORS.target;
  context.textAlign = rtl ? "right" : "left";
  context.direction = "ltr";
  context.font = "15px 'IBM Plex Sans Arabic', Arial, sans-serif";
  context.fillText(targetLabel, rtl ? plotRight : plotLeft, 22);
  context.direction = rtl ? "rtl" : "ltr";

  // Line
  context.strokeStyle = COLORS.primary;
  context.lineWidth = 3;
  context.lineJoin = "round";
  context.lineCap = "round";
  context.beginPath();
  points.forEach((point, index) => {
    const pointX = x(point.time);
    const pointY = y(point.value);
    if (index === 0) context.moveTo(pointX, pointY);
    else context.lineTo(pointX, pointY);
  });
  context.stroke();

  // Points
  for (const point of points) {
    context.beginPath();
    context.arc(x(point.time), y(point.value), 5.2, 0, Math.PI * 2);
    context.fillStyle = COLORS[point.status];
    context.fill();
    context.strokeStyle = "#FFFFFF";
    context.lineWidth = 2;
    context.stroke();
  }

  // Date ticks
  context.fillStyle = COLORS.text;
  context.font = "15px 'IBM Plex Sans Arabic', Arial, sans-serif";
  context.textAlign = "center";
  const tickCount = 5;
  const first = points[0]!.time;
  const last = points[points.length - 1]!.time;
  for (let index = 0; index < tickCount; index += 1) {
    const ratio = index / (tickCount - 1);
    const time = first + (last - first) * ratio;
    const tickX = plotLeft + plotWidth * ratio;
    context.fillText(
      formatDate(time, locale, timeZone, { day: "numeric", month: "short" }),
      tickX,
      plotBottom + 24,
    );
  }

  // Unit
  context.textAlign = rtl ? "right" : "left";
  context.fillStyle = COLORS.text;
  context.direction = "ltr";
  context.font = "15px 'IBM Plex Sans Arabic', Arial, sans-serif";
  context.fillText(unit, rtl ? plotRight : plotLeft, height - 18);
  context.direction = rtl ? "rtl" : "ltr";

  return canvas.toDataURL("image/png");
}
