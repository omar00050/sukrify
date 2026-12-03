from pathlib import Path

def patch(path,pairs):
    p=Path(path); s=p.read_text(encoding='utf-8')
    for old,new in pairs:
        if old not in s: raise SystemExit(f"Missing in {path}: {old[:100]!r}")
        s=s.replace(old,new)
    p.write_text(s,encoding='utf-8')

patch('src/components/profile/pdf-export-button.tsx', [
    ("  unit,\n  locale,\n  iconOnly = false,", "  unit,\n  locale,\n  timeZone,\n  iconOnly = false,"),
    ("  unit: GlucoseUnit;\n  locale: AppLocale;\n  iconOnly?: boolean;", "  unit: GlucoseUnit;\n  locale: AppLocale;\n  timeZone: string;\n  iconOnly?: boolean;"),
    ("        date: formatDateTime(generatedAt, locale),", "        date: formatDateTime(generatedAt, locale, timeZone),"),
    ("          locale,\n          targetLabel,\n          noDataLabel: tCharts(\"noData\"),", "          locale,\n          timeZone,\n          targetLabel,\n          noDataLabel: tCharts(\"noData\"),"),
    ("          locale={locale}\n          displayName={displayName}", "          locale={locale}\n          timeZone={timeZone}\n          displayName={displayName}"),
    ("            sources: tStats(\"rangeSources\"),\n            statusLabels,", "            sources: tStats(\"rangeSources\"),\n            timezone: t(\"timezone\"),\n            statusLabels,"),
    ("      anchor.download = `sukrify-${safeName}-${formatDate(range.from, \"en\", {\n        year: \"numeric\",\n        month: \"2-digit\",\n        day: \"2-digit\",\n      }).replace(/\//g, \"-\")}.pdf`;", "      anchor.download = `sukrify-${safeName}-${formatDate(range.from, \"en\", timeZone, {\n        year: \"numeric\",\n        month: \"2-digit\",\n        day: \"2-digit\",\n      }).replace(/\//g, \"-\")}.pdf`;"),
])

patch('src/lib/pdf/glucose-report-document.tsx', [
    ("  disclaimer: string;\n  sources: string;\n  statusLabels", "  disclaimer: string;\n  sources: string;\n  timezone: string;\n  statusLabels"),
    ("  unit: GlucoseUnit;\n  range: DateRange;\n  readings: ReadingDTO[];", "  unit: GlucoseUnit;\n  timeZone: string;\n  range: DateRange;\n  readings: ReadingDTO[];"),
    ("  unit,\n  range,\n  readings,", "  unit,\n  timeZone,\n  range,\n  readings,"),
    ("              {labels.period}: {formatDate(range.from, locale)} — {formatDate(range.to, locale)}", "              {labels.period}: {formatDate(range.from, locale, timeZone)} — {formatDate(range.to, locale, timeZone)}\n              {\" · \"}{labels.timezone}: {timeZone}"),
    ("                  {labels.period}: {formatDate(range.from, locale)} — {formatDate(range.to, locale)}", "                  {labels.period}: {formatDate(range.from, locale, timeZone)} — {formatDate(range.to, locale, timeZone)}"),
    ("                      {formatDate(reading.measuredAt, locale)}", "                      {formatDate(reading.measuredAt, locale, timeZone)}"),
    ("                      {formatTime(reading.measuredAt, locale)}", "                      {formatTime(reading.measuredAt, locale, timeZone)}"),
])

patch('src/lib/pdf/chart-image.ts', [
    ("  locale,\n  targetLabel,\n  noDataLabel,", "  locale,\n  timeZone,\n  targetLabel,\n  noDataLabel,"),
    ("  locale: AppLocale;\n  targetLabel: string;", "  locale: AppLocale;\n  timeZone: string;\n  targetLabel: string;"),
    ("      formatDate(time, locale, { day: \"numeric\", month: \"short\" }),", "      formatDate(time, locale, timeZone, { day: \"numeric\", month: \"short\" }),"),
])
print('pdf timezone patched')
