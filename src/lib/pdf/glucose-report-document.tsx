import {
  Document,
  Image,
  Link,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import type { DateRange, GlucoseStatus, GlucoseUnit, ReadingDTO } from "@/types/domain";
import { STATUS_ORDER, calculateStats, getReadingStatus, toDisplayGlucose } from "@/lib/glucose";
import {
  formatDate,
  formatNumber,
  formatTime,
  type AppLocale,
} from "@/lib/dates";

export interface ReportLabels {
  title: string;
  patient: string;
  generated: string;
  period: string;
  statsTitle: string;
  average: string;
  min: string;
  max: string;
  count: string;
  stdDev: string;
  tir: string;
  gmi: string;
  gmiNote: string;
  gmiSource: string;
  gmiNotEnough: string;
  gmiMinimumHint: string;
  gmiExcludedHigh: string | null;
  gmiExcludedLow: string | null;
  tirTitle: string;
  chartTitle: string;
  readingsTitle: string;
  date: string;
  time: string;
  value: string;
  status: string;
  context: string;
  insulin: string;
  notes: string;
  noReadings: string;
  allRights: string;
  madeWith: string;
  disclaimer: string;
  sources: string;
  timezone: string;
  externalStatement: string;
  externalPending: string;
  statusLabels: Record<GlucoseStatus, string>;
  contextLabels: Record<string, string>;
}

export interface GlucoseReportProps {
  locale: AppLocale;
  displayName: string;
  unit: GlucoseUnit;
  timeZone: string;
  range: DateRange;
  readings: ReadingDTO[];
  chartImage: string | null;
  logoImage: string | null;
  labels: ReportLabels;
}

const STATUS_COLORS: Record<GlucoseStatus, string> = {
  veryLow: "#B91C1C",
  low: "#EA580C",
  inRange: "#16A34A",
  high: "#D97706",
  veryHigh: "#DC2626",
};


const ROWS_PER_PAGE = 18;

function chunks<T>(items: T[], size: number): T[][] {
  if (items.length === 0) return [[]];
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  return result;
}

export function GlucoseReportDocument({
  locale,
  displayName,
  unit,
  timeZone,
  range,
  readings,
  chartImage,
  logoImage,
  labels,
}: GlucoseReportProps) {
  const isRtl = locale === "ar";
  const nameIsRtl = /[\u0600-\u06FF]/.test(displayName);
  const rowDir = isRtl ? "row-reverse" : "row";
  const stats = calculateStats(readings);
  const decimals = unit === "mmol/L" ? 1 : 0;
  const statusEntries = STATUS_ORDER.map((status) => {
    const count = stats.categories[status];
    return {
      status,
      count,
      percent: stats.count > 0 ? (count / stats.count) * 100 : 0,
    };
  });
  const readingPages = chunks(readings, ROWS_PER_PAGE);

  const styles = StyleSheet.create({
    page: {
      fontFamily: "SukrifyArabic",
      fontSize: 9,
      color: "#14231F",
      paddingTop: 30,
      paddingHorizontal: 34,
      paddingBottom: 64,
      backgroundColor: "#FFFFFF",
      direction: isRtl ? "rtl" : "ltr",
    },
    text: {
      textAlign: isRtl ? "right" : "left",
      direction: isRtl ? "rtl" : "ltr",
      lineHeight: 1.55,
    },
    header: {
      flexDirection: rowDir,
      justifyContent: "space-between",
      alignItems: "center",
      paddingBottom: 14,
      borderBottomWidth: 1,
      borderBottomColor: "#E4EBE8",
    },
    brand: { flexDirection: rowDir, alignItems: "center" },
    logo: { width: 96, height: 37, marginBottom: 2 },
    brandName: { fontSize: 14, fontWeight: 700, letterSpacing: -0.3 },
    brandTag: { fontSize: 7, color: "#65756F", marginTop: 1 },
    meta: { fontSize: 7.5, color: "#65756F" },
    titleBlock: { marginTop: 20, flexDirection: rowDir, justifyContent: "space-between", alignItems: "flex-end" },
    title: { fontSize: 20, fontWeight: 700, letterSpacing: -0.4 },
    patientName: { fontSize: 13, fontWeight: 600, marginTop: 4 },
    periodText: { fontSize: 8, color: "#65756F", marginTop: 3 },
    sectionTitle: { fontSize: 10.5, fontWeight: 700, marginTop: 18, marginBottom: 7 },
    statsGrid: { flexDirection: rowDir, flexWrap: "wrap", marginHorizontal: -3 },
    statCard: {
      width: "25%",
      paddingHorizontal: 3,
      marginBottom: 6,
    },
    statInner: {
      borderWidth: 1,
      borderColor: "#E4EBE8",
      borderRadius: 7,
      padding: 8,
      backgroundColor: "#F8FBFA",
      minHeight: 40,
    },
    statLabel: { fontSize: 7, color: "#65756F" },
    statValue: { fontSize: 14, fontWeight: 700, marginTop: 3, color: "#14231F" },
    statValueAccent: { color: "#16A34A" },
    statValueSmall: { fontSize: 9 },
    statSub: { fontSize: 6, color: "#788781", marginTop: 2 },
    gmiNotice: {
      marginTop: 4,
      borderWidth: 0.75,
      borderColor: "#DCE7E2",
      backgroundColor: "#F6FAF8",
      borderRadius: 7,
      padding: 8,
    },
    gmiNoticeTitle: { fontSize: 7.5, fontWeight: 700, color: "#14231F" },
    gmiNoticeText: { fontSize: 6.5, color: "#5F6F69", marginTop: 2, lineHeight: 1.45 },
    statUnit: { fontSize: 6.5, fontWeight: 400, color: "#65756F" },
    tirBar: { flexDirection: rowDir, height: 12, borderRadius: 6, overflow: "hidden", backgroundColor: "#EEF3F1", marginTop: 2 },
    tirSegment: { height: 12 },
    tirLegend: { flexDirection: rowDir, flexWrap: "wrap", marginTop: 7, marginHorizontal: -4 },
    tirLegendItem: { width: "20%", paddingHorizontal: 4 },
    tirLegendRow: { flexDirection: rowDir, alignItems: "center" },
    dot: { width: 5, height: 5, borderRadius: 2.5, marginHorizontal: 3 },
    tirName: { fontSize: 6.5, color: "#65756F" },
    tirPercent: { fontSize: 10, fontWeight: 700, marginTop: 2 },
    source: { fontSize: 6.5, color: "#788781", marginTop: 6 },
    chart: { width: "100%", height: 156, marginTop: 1, objectFit: "contain" },
    noReadings: { fontSize: 9, color: "#65756F", marginTop: 8, textAlign: "center" },
    tableHeader: {
      flexDirection: rowDir,
      backgroundColor: "#F0F5F3",
      borderRadius: 4,
      paddingVertical: 6,
      paddingHorizontal: 4,
      borderBottomWidth: 1,
      borderBottomColor: "#DDE7E3",
    },
    tableRow: {
      flexDirection: rowDir,
      paddingVertical: 5,
      paddingHorizontal: 4,
      borderBottomWidth: 1,
      borderBottomColor: "#EDF2F0",
    },
    tableRowAlt: { backgroundColor: "#FAFCFB" },
    cell: { fontSize: 7, lineHeight: 1.45, color: "#263631" },
    cellHeader: { fontSize: 6.6, fontWeight: 700, color: "#4D5F59" },
    cellCenter: { textAlign: "center", direction: "ltr" },
    cellRight: { textAlign: isRtl ? "right" : "left", direction: isRtl ? "rtl" : "ltr" },
    valueCell: { fontWeight: 700 },
    pageFooter: {
      position: "absolute",
      left: 34,
      right: 34,
      bottom: 14,
      flexDirection: "column",
      borderTopWidth: 1,
      borderTopColor: "#EDF2F0",
      paddingTop: 5,
      gap: 3,
    },
    footerMetaRow: {
      flexDirection: rowDir,
      justifyContent: "space-between",
      alignItems: "center",
    },
    copyrightRow: {
      flexDirection: rowDir,
      alignItems: "center",
      flexWrap: "wrap",
    },
    footerText: { fontSize: 6.3, color: "#7A8983" },
    footerLink: { fontSize: 6.3, color: "#0F766E", textDecoration: "underline" },
    footerHeart: { fontSize: 6.5, color: "#DC2626" },
    readingPageTitle: { fontSize: 15, fontWeight: 700, marginTop: 14 },
    readingPageMeta: { flexDirection: rowDir, justifyContent: "space-between", marginTop: 2, marginBottom: 12 },
    readingPageMetaText: { fontSize: 7, color: "#65756F" },
    noteCell: { lineHeight: 1.4 },
  });

  const columnWidths = {
    date: "13%",
    time: "8%",
    value: "9%",
    status: "11%",
    context: "12%",
    insulin: "17%",
    notes: "30%",
  };

  function Footer() {
    return (
      <View fixed style={styles.pageFooter}>
        <View style={styles.footerMetaRow}>
          <Text style={[styles.text, styles.footerText]}>{labels.disclaimer}</Text>
          <Text
            style={[styles.text, styles.footerText]}
            render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`}
          />
        </View>
        <View style={styles.copyrightRow}>
          <Text style={[styles.text, styles.footerText]}>
            © {new Date().getFullYear()} {labels.allRights}{" "}
          </Text>
          <Link src="https://www.devxor.team" style={[styles.text, styles.footerLink]}>
            DevXor Team
          </Link>
          <Text style={[styles.text, styles.footerText]}>
            {"  ·  "}
            {labels.madeWith}{" "}
          </Text>
          <Text style={styles.footerHeart}>♥</Text>
          <Text style={[styles.text, styles.footerText]}> </Text>
          <Link src="https://farghaly.dev" style={[styles.text, styles.footerLink]}>
            Omar Farghaly
          </Link>
        </View>
      </View>
    );
  }

  function Header() {
    return (
      <View style={styles.header}>
        <View style={styles.brand}>
          {logoImage ? (
            <View>
              <Image src={logoImage} style={styles.logo} />
              <Text style={[styles.text, styles.brandTag]}>{labels.title}</Text>
            </View>
          ) : (
            <View>
              <Text style={[styles.text, styles.brandName]}>
                {locale === "ar" ? "سُكريفاي" : "Sukrify"}
              </Text>
              <Text style={[styles.text, styles.brandTag]}>{labels.title}</Text>
            </View>
          )}
        </View>
        <Text style={[styles.text, styles.meta]}>
          {labels.generated}
        </Text>
      </View>
    );
  }

  function TableHeader() {
    return (
      <View style={styles.tableHeader}>
        <Text style={[styles.text, styles.cellHeader, { width: columnWidths.date }]}>{labels.date}</Text>
        <Text style={[styles.text, styles.cellHeader, { width: columnWidths.time }]}>{labels.time}</Text>
        <Text style={[styles.text, styles.cellHeader, styles.cellCenter, { width: columnWidths.value }]}>
          {labels.value}
        </Text>
        <Text style={[styles.text, styles.cellHeader, { width: columnWidths.status }]}>{labels.status}</Text>
        <Text style={[styles.text, styles.cellHeader, { width: columnWidths.context }]}>{labels.context}</Text>
        <Text style={[styles.text, styles.cellHeader, { width: columnWidths.insulin }]}>{labels.insulin}</Text>
        <Text style={[styles.text, styles.cellHeader, { width: columnWidths.notes }]}>{labels.notes}</Text>
      </View>
    );
  }

  return (
    <Document title={labels.title} author="Sukrify" language={locale}>
      <Page size="A4" style={styles.page}>
        <Header />
        <View style={styles.titleBlock}>
          <View>
            <Text style={[styles.text, styles.title]}>{labels.title}</Text>
            <Text
              style={[
                styles.text,
                styles.patientName,
                {
                  direction: nameIsRtl ? "rtl" : "ltr",
                  textAlign: isRtl ? "right" : "left",
                },
              ]}
            >
              {displayName}
            </Text>
            <Text style={[styles.text, styles.periodText]}>
              {labels.period}: {formatDate(range.from, locale, timeZone)} —{" "}
              {formatDate(range.to, locale, timeZone)}
              {" · "}
              {labels.timezone}: {timeZone}
            </Text>
            <Text style={[styles.text, styles.periodText]}>{labels.externalStatement}</Text>
          </View>
        </View>

        <Text style={[styles.text, styles.sectionTitle]}>{labels.statsTitle}</Text>
        <View style={styles.statsGrid}>
          {([
            {
              label: labels.average,
              value: `${formatNumber(toDisplayGlucose(stats.average, unit), locale, {
                maximumFractionDigits: decimals,
              })}`,
              unit,
            },
            {
              label: labels.tir,
              value: `${formatNumber(stats.inRangePercent, locale, { maximumFractionDigits: 0 })}%`,
              unit: "",
              accent: true,
            },
            {
              label: labels.gmi,
              value: stats.gmiAvailable
                ? `${formatNumber(stats.gmi, locale, {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  })}%`
                : labels.gmiNotEnough,
              unit: "",
              small: !stats.gmiAvailable,
              sub: stats.gmiAvailable ? labels.gmiSource : labels.gmiMinimumHint,
            },
            {
              label: labels.min,
              value: formatNumber(toDisplayGlucose(stats.min, unit), locale, {
                maximumFractionDigits: decimals,
              }),
              unit,
            },
            {
              label: labels.max,
              value: formatNumber(toDisplayGlucose(stats.max, unit), locale, {
                maximumFractionDigits: decimals,
              }),
              unit,
            },
            {
              label: labels.count,
              value: formatNumber(stats.count, locale),
              unit: "",
            },
            {
              label: labels.stdDev,
              value: formatNumber(toDisplayGlucose(stats.stdDev, unit), locale, {
                maximumFractionDigits: decimals,
              }),
              unit,
            },
          ] as Array<{ label: string; value: string; unit: string; accent?: boolean; small?: boolean; sub?: string }>).map((item) => (
            <View key={item.label} style={styles.statCard}>
              <View style={styles.statInner}>
                <Text style={[styles.text, styles.statLabel]}>{item.label}</Text>
                <Text
                  style={[
                    styles.text,
                    styles.statValue,
                    item.accent ? styles.statValueAccent : {},
                    item.small ? styles.statValueSmall : {},
                  ]}
                >
                  {item.value}
                  {item.unit ? <Text style={styles.statUnit}> {item.unit}</Text> : null}
                </Text>
                {item.sub ? (
                  <Text style={[styles.text, styles.statSub]}>{item.sub}</Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>
        <View style={styles.gmiNotice}>
          <Text style={[styles.text, styles.gmiNoticeTitle]}>{labels.gmi}</Text>
          <Text style={[styles.text, styles.gmiNoticeText]}>{labels.gmiNote}</Text>
          {!stats.gmiAvailable ? (
            <Text style={[styles.text, styles.gmiNoticeText]}>{labels.gmiMinimumHint}</Text>
          ) : null}
          {labels.gmiExcludedHigh ? (
            <Text style={[styles.text, styles.gmiNoticeText]}>{labels.gmiExcludedHigh}</Text>
          ) : null}
          {labels.gmiExcludedLow ? (
            <Text style={[styles.text, styles.gmiNoticeText]}>{labels.gmiExcludedLow}</Text>
          ) : null}
        </View>

        <Text style={[styles.text, styles.sectionTitle]}>{labels.tirTitle}</Text>
        <View style={styles.tirBar}>
          {statusEntries.map((entry) =>
            entry.percent > 0 ? (
              <View
                key={entry.status}
                style={[
                  styles.tirSegment,
                  {
                    width: `${entry.percent}%`,
                    backgroundColor: STATUS_COLORS[entry.status],
                  },
                ]}
              />
            ) : null,
          )}
        </View>
        <View style={styles.tirLegend}>
          {statusEntries.map((entry) => (
            <View key={entry.status} style={styles.tirLegendItem}>
              <View style={styles.tirLegendRow}>
                <View style={[styles.dot, { backgroundColor: STATUS_COLORS[entry.status] }]} />
                <Text style={[styles.text, styles.tirName]}>{labels.statusLabels[entry.status]}</Text>
              </View>
              <Text style={[styles.text, styles.tirPercent]}>
                {formatNumber(entry.percent, locale, { maximumFractionDigits: 1 })}%
              </Text>
            </View>
          ))}
        </View>
        <Text style={[styles.text, styles.source]}>{labels.sources}</Text>

        {readings.length > 0 && chartImage ? (
          <>
            <Text style={[styles.text, styles.sectionTitle]}>{labels.chartTitle}</Text>
            <Image src={chartImage} style={styles.chart} />
          </>
        ) : readings.length === 0 ? (
          <Text style={[styles.text, styles.noReadings]}>{labels.noReadings}</Text>
        ) : null}

        <Footer />
      </Page>

      {readings.length > 0
        ? readingPages.map((rows, pageIndex) => (
            <Page key={`readings-${pageIndex}`} size="A4" style={styles.page}>
              <Header />
              <View style={styles.readingPageMeta}>
                <Text style={[styles.text, styles.readingPageTitle]}>
                  {labels.readingsTitle} · {formatNumber(pageIndex + 1, locale)}
                </Text>
                <Text style={[styles.text, styles.readingPageMetaText]}>
                  {labels.period}: {formatDate(range.from, locale, timeZone)} —{" "}
                  {formatDate(range.to, locale, timeZone)}
                </Text>
              </View>
              <TableHeader />
              {rows.map((reading, rowIndex) => {
                const status = getReadingStatus(reading);
                const value =
                  reading.special ??
                  `${formatNumber(toDisplayGlucose(reading.value, unit), locale, {
                    maximumFractionDigits: decimals,
                    minimumFractionDigits: decimals,
                  })} ${unit}`;
                const noteText =
                  reading.externalStatus === "pending"
                    ? `${labels.externalPending}${
                        reading.addedByName ? ` — ${reading.addedByName}` : ""
                      }${reading.note ? ` · ${reading.note}` : ""}`
                    : (reading.note ?? "—");
                return (
                  <View
                    key={reading.id}
                    style={[styles.tableRow, rowIndex % 2 === 1 ? styles.tableRowAlt : {}]}
                    wrap={false}
                  >
                    <Text style={[styles.text, styles.cell, { width: columnWidths.date }]}>
                      {formatDate(reading.measuredAt, locale, timeZone)}
                    </Text>
                    <Text style={[styles.text, styles.cell, { width: columnWidths.time }]}>
                      {formatTime(reading.measuredAt, locale, timeZone)}
                    </Text>
                    <Text
                      style={[
                        styles.text,
                        styles.cell,
                        styles.cellCenter,
                        styles.valueCell,
                        { width: columnWidths.value, color: STATUS_COLORS[status] },
                      ]}
                    >
                      {value}
                    </Text>
                    <Text
                      style={[
                        styles.text,
                        styles.cell,
                        { width: columnWidths.status, color: STATUS_COLORS[status] },
                      ]}
                    >
                      {labels.statusLabels[status]}
                    </Text>
                    <Text style={[styles.text, styles.cell, { width: columnWidths.context }]}>
                      {reading.context ? labels.contextLabels[reading.context] : "—"}
                    </Text>
                    <Text style={[styles.text, styles.cell, { width: columnWidths.insulin }]}>
                      {reading.insulinDoses.length > 0
                        ? reading.insulinDoses
                            .map(
                              (dose) =>
                                `${dose.insulinType.name} ${formatNumber(dose.units, locale, {
                                  maximumFractionDigits: 1,
                                })}u`,
                            )
                            .join(", ")
                        : "—"}
                    </Text>
                    <Text
                      style={[
                        styles.text,
                        styles.cell,
                        styles.noteCell,
                        { width: columnWidths.notes },
                      ]}
                    >
                      {noteText}
                    </Text>
                  </View>
                );
              })}
              <Footer />
            </Page>
          ))
        : null}
    </Document>
  );
}
