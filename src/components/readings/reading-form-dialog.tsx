"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type {
  OwnerPatient,
  ReadingContext,
  ReadingDTO,
  ReadingInput,
  SpecialValue,
} from "@/types/domain";
import { READING_CONTEXTS } from "@/types/domain";
import {
  fromDisplayGlucose,
  normalizeReadingValue,
  toDisplayGlucose,
} from "@/lib/glucose";
import { toDateTimeLocalValue } from "@/lib/dates";
import { parseZonedDateTimeLocal } from "@/lib/timezone";
import { readingInputSchema } from "@/lib/validation";
import type { DataRepository } from "@/lib/data/repository";
import { useErrorMessage } from "@/hooks/use-error-message";
import { activeInsulinTypes, selectableInsulinTypes } from "@/lib/insulin";
import { cn } from "@/lib/utils";
import { newClientId } from "@/lib/offline/outbox";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Spinner } from "@/components/ui/spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface DoseRow {
  key: string;
  insulinTypeId: string;
  units: string;
}

function doseSignature(doses: DoseRow[]): string {
  return JSON.stringify(doses.map((dose) => [dose.insulinTypeId, dose.units]));
}

export function ReadingFormDialog({
  open,
  onOpenChange,
  patient,
  repository,
  reading,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient: OwnerPatient;
  repository: DataRepository;
  reading?: ReadingDTO;
  onSaved: (reading: ReadingDTO) => void;
}) {
  const t = useTranslations("Reading");
  const tCommon = useTranslations("Common");
  const tContext = useTranslations("Context");
  const tInsulin = useTranslations("InsulinKind");
  const tOffline = useTranslations("Offline");
  const getErrorMessage = useErrorMessage();
  const unit = patient.preferredUnit;
  const timeZone = patient.timezone;

  const [value, setValue] = useState("");
  const [special, setSpecial] = useState<SpecialValue | null>(null);
  const [measuredAt, setMeasuredAt] = useState(
    toDateTimeLocalValue(new Date(), patient.timezone),
  );
  const [context, setContext] = useState<ReadingContext | null>(null);
  const [note, setNote] = useState("");
  const [doses, setDoses] = useState<DoseRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const initialSignatureRef = useRef<string | null>(null);
  const submitClientIdRef = useRef<string | null>(null);
  const activeTypes = activeInsulinTypes(patient.insulinTypes);

  useEffect(() => {
    if (!open) return;
    const nextValue = reading ? String(toDisplayGlucose(reading.value, unit)) : "";
    const nextSpecial = reading?.special ?? null;
    const nextMeasuredAt = toDateTimeLocalValue(
      reading?.measuredAt ?? new Date(),
      patient.timezone,
    );
    const nextContext = reading?.context ?? null;
    const nextNote = reading?.note ?? "";
    const nextDoses = reading
      ? reading.insulinDoses.map((dose) => ({
          key: dose.id,
          insulinTypeId: dose.insulinTypeId,
          units: String(dose.units),
        }))
      : [];
    setValue(nextValue);
    setSpecial(nextSpecial);
    setMeasuredAt(nextMeasuredAt);
    setContext(nextContext);
    setNote(nextNote);
    setDoses(nextDoses);
    setSubmitting(false);
    setDiscardOpen(false);
    submitClientIdRef.current = null;
    initialSignatureRef.current = JSON.stringify([
      nextValue,
      nextSpecial,
      nextMeasuredAt,
      nextContext,
      nextNote,
      doseSignature(nextDoses),
    ]);
  }, [open, reading, unit, patient.timezone]);

  const dirty = (() => {
    const initial = initialSignatureRef.current;
    if (!initial) return false;
    return (
      initial !==
      JSON.stringify([value, special, measuredAt, context, note, doseSignature(doses)])
    );
  })();

  function handleOpenChange(next: boolean) {
    if (next) {
      onOpenChange(true);
      return;
    }
    if (submitting) return;
    if (dirty) {
      setDiscardOpen(true);
      return;
    }
    onOpenChange(false);
  }

  function addDose() {
    const firstType = activeTypes[0];
    if (!firstType) return;
    setDoses((current) => [
      ...current,
      {
        key: `dose-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        insulinTypeId: firstType.id,
        units: "",
      },
    ]);
  }

  function updateDose(key: string, patch: Partial<DoseRow>) {
    setDoses((current) =>
      current.map((dose) => (dose.key === key ? { ...dose, ...patch } : dose)),
    );
  }

  function removeDose(key: string) {
    setDoses((current) => current.filter((dose) => dose.key !== key));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let numericValue: number;
    if (special) {
      numericValue = normalizeReadingValue(0, special);
    } else {
      const parsed = Number(value.replace(",", "."));
      if (!Number.isFinite(parsed) || parsed <= 0) {
        toast.error(t("invalidValue"));
        return;
      }
      numericValue = fromDisplayGlucose(parsed, unit);
      if (numericValue < 20 || numericValue > 600) {
        toast.error(t("invalidValue"));
        return;
      }
    }

    const measuredDate = parseZonedDateTimeLocal(measuredAt, timeZone);
    if (!measuredDate || Number.isNaN(measuredDate.getTime())) {
      toast.error(t("invalidDate"));
      return;
    }
    if (measuredDate.getTime() > Date.now() + 5 * 60_000) {
      toast.error(t("futureDate"));
      return;
    }

    const insulinDoses: Array<{ insulinTypeId: string; units: number }> = [];
    for (const dose of doses) {
      const units = Number(dose.units.replace(",", "."));
      if (!dose.insulinTypeId) {
        toast.error(t("insulinRequired"));
        return;
      }
      if (!Number.isFinite(units) || units <= 0) {
        toast.error(t("unitsRequired"));
        return;
      }
      insulinDoses.push({ insulinTypeId: dose.insulinTypeId, units });
    }

    const input: ReadingInput = {
      clientId: reading ? undefined : (submitClientIdRef.current ??= newClientId()),
      value: numericValue,
      special,
      measuredAt: measuredDate.toISOString(),
      context,
      note: note.trim() || null,
      source: reading?.source ?? "manual",
      insulinDoses,
    };

    const parsed = readingInputSchema.safeParse({
      ...input,
      measuredAt: input.measuredAt,
      insulinDoses,
    });
    if (!parsed.success) {
      toast.error(t("invalidValue"));
      return;
    }

    setSubmitting(true);
    try {
      const saved = reading
        ? await repository.updateReading(patient.id, reading.id, input)
        : (await repository.createReadings(patient.id, [input]))[0];
      submitClientIdRef.current = null;
      onSaved(saved);
      if (saved.pendingSync) toast.info(tOffline("savedLocally"));
      else toast.success(t("saved"));
      onOpenChange(false);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  const displayUnit = unit === "mg/dL" ? "mg/dL" : "mmol/L";
  const step = unit === "mmol/L" ? "0.1" : "1";
  const min = unit === "mmol/L" ? "1.1" : "20";
  const max = unit === "mmol/L" ? "33.3" : "600";

  return (
    <>
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg" guarded={dirty || submitting}>
        <DialogHeader>
          <DialogTitle>{reading ? t("formTitleEdit") : t("formTitleNew")}</DialogTitle>
          <DialogDescription>{t("formDesc")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="reading-value">{t("value")}</Label>
            <div className="relative" dir="ltr">
              <Input
                id="reading-value"
                type="number"
                inputMode="decimal"
                step={step}
                min={min}
                max={max}
                value={special ? "" : value}
                onChange={(event) => setValue(event.target.value)}
                placeholder={special ? (special === "HI" ? "HI" : "LO") : t("valuePlaceholder")}
                disabled={Boolean(special)}
                required={!special}
                dir="ltr"
                className="numeric h-16 rounded-xl pe-20 text-center text-3xl font-semibold"
              />
              <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
                {displayUnit}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] text-muted-foreground">{t("specialToggle")}:</span>
              {(["HI", "LO"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setSpecial((current) => (current === option ? null : option))}
                  aria-pressed={special === option}
                  className={cn(
                    "h-10 rounded-lg border px-3 text-[11px] font-semibold transition-colors sm:h-8",
                    special === option
                      ? option === "HI"
                        ? "border-status-veryHigh bg-status-veryHighSoft text-status-veryHigh"
                        : "border-status-veryLow bg-status-veryLowSoft text-status-veryLow"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option}
                </button>
              ))}
              {special ? (
                <button
                  type="button"
                  onClick={() => setSpecial(null)}
                  className="h-8 rounded-lg px-2 text-[11px] text-muted-foreground underline-offset-2 hover:underline"
                >
                  {t("normalValue")}
                </button>
              ) : null}
            </div>
            {special ? (
              <p className="rounded-lg border border-amber-500/20 bg-status-highSoft px-3 py-2 text-[11px] leading-5 text-status-high">
                {t("specialWarning")}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="reading-date">{t("measuredAt")}</Label>
            <Input
              id="reading-date"
              type="datetime-local"
              value={measuredAt}
              onChange={(event) => setMeasuredAt(event.target.value)}
              required
            />
            <p className="text-[10px] text-muted-foreground">
              {t("timezoneHint", { timezone: timeZone })}
            </p>
          </div>

          <div className="space-y-2">
            <Label>{t("contextOptional")}</Label>
            <div className="flex flex-wrap gap-1.5">
              {READING_CONTEXTS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setContext((current) => (current === option ? null : option))}
                  aria-pressed={context === option}
                  className={cn(
                    "h-11 rounded-lg border px-3 text-[12px] font-medium transition-colors sm:h-9",
                    context === option
                      ? "border-primary/20 bg-primary-soft text-primary"
                      : "border-border/75 bg-card text-muted-foreground hover:border-primary/20 hover:text-foreground",
                  )}
                >
                  {tContext(option)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>{t("insulinOptional")}</Label>
              {activeTypes.length > 0 ? (
                <Button type="button" size="sm" variant="ghost" onClick={addDose}>
                  <Plus />
                  {t("addAnotherInsulin")}
                </Button>
              ) : null}
            </div>
            {activeTypes.length === 0 && doses.length === 0 ? (
              <p className="rounded-lg border border-border/70 bg-muted/40 px-3 py-2.5 text-[11px] leading-5 text-muted-foreground">
                {t("noInsulinTypes")} {t("addInsulinFirst")}
              </p>
            ) : (
              <div className="space-y-2">
                {doses.map((dose) => (
                  <div key={dose.key} className="flex items-end gap-2 rounded-xl border border-border/70 bg-muted/25 p-2.5">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <span className="text-[10px] font-medium text-muted-foreground">
                        {t("insulinType")}
                      </span>
                      <Select
                        value={dose.insulinTypeId}
                        onValueChange={(value) => updateDose(dose.key, { insulinTypeId: value })}
                      >
                        <SelectTrigger className="h-10 bg-card">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {selectableInsulinTypes(patient.insulinTypes, [dose.insulinTypeId]).map((type) => (
                            <SelectItem key={type.id} value={type.id}>
                              {type.name} · {tInsulin(type.kind)}
                              {type.archived ? ` (${t("archivedOption")})` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="w-24 space-y-1.5">
                      <span className="text-[10px] font-medium text-muted-foreground">
                        {t("insulinUnits")}
                      </span>
                      <Input
                        type="number"
                        inputMode="decimal"
                        min="0.5"
                        max="200"
                        step="0.5"
                        value={dose.units}
                        onChange={(event) => updateDose(dose.key, { units: event.target.value })}
                        className="h-10 bg-card text-center"
                        dir="ltr"
                        aria-label={t("insulinUnits")}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeDose(dose.key)}
                      aria-label={tCommon("remove")}
                      className="mb-0.5 h-10 w-10 shrink-0 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="reading-note">{t("note")}</Label>
            <Textarea
              id="reading-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={t("notePlaceholder")}
              maxLength={500}
            />
          </div>

          <DialogFooter className="pt-1">
            <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
              {tCommon("cancel")}
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Spinner /> : null}
              {reading ? tCommon("saveChanges") : t("saveReading")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    <ConfirmDialog
      open={discardOpen}
      onOpenChange={setDiscardOpen}
      title={tCommon("discardChangesTitle")}
      description={tCommon("discardChangesDesc")}
      confirmLabel={tCommon("discardChangesConfirm")}
      cancelLabel={tCommon("keepEditing")}
      onConfirm={() => {
        setDiscardOpen(false);
        onOpenChange(false);
      }}
    />
    </>
  );
}
