from pathlib import Path

def patch(path,pairs):
    p=Path(path); s=p.read_text(encoding='utf-8')
    for old,new in pairs:
        if old not in s: raise SystemExit(f"Missing in {path}: {old[:100]!r}")
        s=s.replace(old,new)
    p.write_text(s,encoding='utf-8')

patch('src/components/batch/batch-types.ts', [
    ('import { fromDisplayGlucose, normalizeReadingValue } from "@/lib/glucose";','import { fromDisplayGlucose, normalizeReadingValue } from "@/lib/glucose";\nimport { parseZonedDateTimeLocal } from "@/lib/timezone";'),
    ('export function validateDraft(draft: BatchDraft, unit: GlucoseUnit): DraftIssue | null {','export function validateDraft(\n  draft: BatchDraft,\n  unit: GlucoseUnit,\n  timeZone: string,\n): DraftIssue | null {'),
    ('  const measured = new Date(draft.measuredAt);\n  if (Number.isNaN(measured.getTime())) return "date";','  const measured = parseZonedDateTimeLocal(draft.measuredAt, timeZone);\n  if (!measured || Number.isNaN(measured.getTime())) return "date";'),
    ('export function draftCandidate(\n  draft: BatchDraft,\n  unit: GlucoseUnit,\n): Pick<ReadingInput, "value" | "special" | "measuredAt"> | null {','export function draftCandidate(\n  draft: BatchDraft,\n  unit: GlucoseUnit,\n  timeZone: string,\n): Pick<ReadingInput, "value" | "special" | "measuredAt"> | null {'),
    ('  const measured = new Date(draft.measuredAt);\n  if (Number.isNaN(measured.getTime())) return null;','  const measured = parseZonedDateTimeLocal(draft.measuredAt, timeZone);\n  if (!measured || Number.isNaN(measured.getTime())) return null;'),
    ('export function draftToReadingInput(draft: BatchDraft, unit: GlucoseUnit): ReadingInput {\n  return {','export function draftToReadingInput(\n  draft: BatchDraft,\n  unit: GlucoseUnit,\n  timeZone: string,\n): ReadingInput {\n  return {'),
    ('    measuredAt: new Date(draft.measuredAt).toISOString(),','    measuredAt:\n      parseZonedDateTimeLocal(draft.measuredAt, timeZone)?.toISOString() ??\n      new Date().toISOString(),'),
])

patch('src/components/batch/batch-workspace.tsx', [
    ('import { toDateTimeLocalValue } from "@/lib/dates";','import { toDateTimeLocalValue } from "@/lib/dates";\nimport { parseZonedDateTimeLocal } from "@/lib/timezone";'),
    ('  const unit: GlucoseUnit = patient.preferredUnit;','  const unit: GlucoseUnit = patient.preferredUnit;\n  const timeZone = patient.timezone;'),
    ("          const extraction = await getReadingExtractor().extract({ image: job.blob });", "          const extraction = await getReadingExtractor().extract({\n            image: job.blob,\n            timeZone,\n          });"),
    ('            patch.measuredAt = toDateTimeLocalValue(extraction.measuredAt);','            patch.measuredAt = toDateTimeLocalValue(extraction.measuredAt, timeZone);'),
    ('      measuredAt: toDateTimeLocalValue(new Date()),\n      context: null,\n      note: "",\n      doses: [],\n      ocrStatus: "queued",','      measuredAt: toDateTimeLocalValue(new Date(), timeZone),\n      context: null,\n      note: "",\n      doses: [],\n      ocrStatus: "queued",'),
    ('      measuredAt: toDateTimeLocalValue(new Date()),\n      context: null,\n      note: "",\n      doses: [],\n      ocrStatus: "ready",','      measuredAt: toDateTimeLocalValue(new Date(), timeZone),\n      context: null,\n      note: "",\n      doses: [],\n      ocrStatus: "ready",'),
    ('      const candidate = draftCandidate(draft, unit);','      const candidate = draftCandidate(draft, unit, timeZone);'),
    ('  }, [drafts, patient.readings, unit]);','  }, [drafts, patient.readings, unit, timeZone]);'),
    ('      const invalidRows = saveRows\n        .map((draft) => ({ draft, issue: validateDraft(draft, unit) }))','      const invalidRows = saveRows\n        .map((draft) => ({ draft, issue: validateDraft(draft, unit, timeZone) }))'),
    ('      const inputs = saveRows.map((draft) => draftToReadingInput(draft, unit));','      const inputs = saveRows.map((draft) => draftToReadingInput(draft, unit, timeZone));'),
    ('                  issue={validateDraft(draft, unit)}','                  issue={validateDraft(draft, unit, timeZone)}'),
])
print('batch timezone patched')
