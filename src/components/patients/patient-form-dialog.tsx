"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import type { DataRepository } from "@/lib/data/repository";
import type {
  DateFormat,
  DiabetesType,
  GlucoseUnit,
  PatientInput,
  PatientSummary,
} from "@/types/domain";
import { DATE_FORMATS, DIABETES_TYPES, GLUCOSE_UNITS } from "@/types/domain";
import { patientInputSchema } from "@/lib/validation";
import { DEFAULT_TIMEZONE } from "@/lib/timezone";
import { TimezoneSelect } from "@/components/patients/timezone-select";
import { useErrorMessage } from "@/hooks/use-error-message";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Spinner } from "@/components/ui/spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface PatientFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  repository: DataRepository;
  mode: "create" | "edit";
  patient?: PatientSummary;
  onSaved: (patient: PatientSummary) => void;
}

const NO_DIABETES = "none";

export function PatientFormDialog({
  open,
  onOpenChange,
  repository,
  mode,
  patient,
  onSaved,
}: PatientFormDialogProps) {
  const t = useTranslations("Patient");
  const tCommon = useTranslations("Common");
  const tDiabetes = useTranslations("DiabetesType");
  const tUnits = useTranslations("Units");
  const getErrorMessage = useErrorMessage();

  const [fullName, setFullName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [diabetesType, setDiabetesType] = useState<string>(NO_DIABETES);
  const [preferredUnit, setPreferredUnit] = useState<GlucoseUnit>("mg/dL");
  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE);
  const [dateFormat, setDateFormatState] = useState<DateFormat>("MD");
  const [isPublic, setIsPublic] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const initialSignatureRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const next = {
      fullName: patient?.fullName ?? "",
      displayName: patient?.displayName ?? "",
      birthYear: patient?.birthYear ? String(patient.birthYear) : "",
      diabetesType: patient?.diabetesType ?? NO_DIABETES,
      preferredUnit: patient?.preferredUnit ?? "mg/dL",
      timezone: patient?.timezone ?? DEFAULT_TIMEZONE,
      dateFormat: patient?.dateFormat ?? "MD",
      isPublic: patient?.isPublic ?? false,
    };
    setFullName(next.fullName);
    setDisplayName(next.displayName);
    setBirthYear(next.birthYear);
    setDiabetesType(next.diabetesType);
    setPreferredUnit(next.preferredUnit);
    setTimezone(next.timezone);
    setDateFormatState(next.dateFormat);
    setIsPublic(next.isPublic);
    setDiscardOpen(false);
    initialSignatureRef.current = JSON.stringify(next);
  }, [open, patient]);

  const dirty =
    initialSignatureRef.current !== null &&
    initialSignatureRef.current !==
      JSON.stringify({
        fullName,
        displayName,
        birthYear,
        diabetesType,
        preferredUnit,
        timezone,
        dateFormat,
        isPublic,
      });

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

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input: PatientInput = {
      fullName,
      displayName,
      birthYear: birthYear.trim() === "" ? null : Number(birthYear),
      diabetesType: diabetesType === NO_DIABETES ? null : (diabetesType as DiabetesType),
      preferredUnit,
      timezone,
      dateFormat,
      isPublic: repository.mode === "remote" ? isPublic : false,
    };
    const parsed = patientInputSchema.safeParse(input);
    if (!parsed.success) {
      const path = parsed.error.issues[0]?.path[0];
      if (path === "birthYear") toast.error(t("invalidBirthYear"));
      else if (path === "displayName") toast.error(t("displayNameRequired"));
      else toast.error(t("fullNameRequired"));
      return;
    }

    setSubmitting(true);
    try {
      const saved =
        mode === "create"
          ? await repository.createPatient(parsed.data)
          : await repository.updatePatient(patient!.id, parsed.data);
      toast.success(mode === "create" ? t("created") : t("updated"));
      onSaved(saved);
      onOpenChange(false);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg" guarded={dirty || submitting}>
        <DialogHeader>
          <DialogTitle>{mode === "create" ? t("createTitle") : t("editTitle")}</DialogTitle>
          <DialogDescription>
            {mode === "create" ? t("createDesc") : t("editDesc")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="patient-full-name">{t("fullName")}</Label>
            <Input
              id="patient-full-name"
              name="fullName"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder={t("fullNamePlaceholder")}
              autoComplete="name"
              required
              maxLength={80}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="patient-display-name">{t("displayName")}</Label>
            <Input
              id="patient-display-name"
              name="displayName"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder={t("displayNamePlaceholder")}
              maxLength={40}
              required
            />
            <p className="text-[11px] leading-5 text-muted-foreground">{t("displayNameHint")}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="patient-birth-year">{t("birthYear")}</Label>
              <Input
                id="patient-birth-year"
                name="birthYear"
                type="number"
                inputMode="numeric"
                min={1900}
                max={new Date().getFullYear()}
                value={birthYear}
                onChange={(event) => setBirthYear(event.target.value)}
                placeholder={t("birthYearPlaceholder")}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="patient-unit">{t("preferredUnit")}</Label>
              <Select value={preferredUnit} onValueChange={(value) => setPreferredUnit(value as GlucoseUnit)}>
                <SelectTrigger id="patient-unit">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GLUCOSE_UNITS.map((unit) => (
                    <SelectItem key={unit} value={unit}>
                      {unit === "mg/dL" ? tUnits("mgdl") : tUnits("mmoll")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="patient-timezone">{t("timezone")}</Label>
            <TimezoneSelect
              id="patient-timezone"
              value={timezone}
              onChange={setTimezone}
            />
            <p className="text-[11px] leading-5 text-muted-foreground">{t("timezoneHint")}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="patient-date-format">{t("meterDateFormat")}</Label>
            <Select
              value={dateFormat}
              onValueChange={(value) => setDateFormatState(value as DateFormat)}
            >
              <SelectTrigger id="patient-date-format">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DATE_FORMATS.map((format) => (
                  <SelectItem key={format} value={format}>
                    {format === "MD" ? t("dateFormatMD") : t("dateFormatDM")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] leading-5 text-muted-foreground">{t("dateFormatHint")}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="patient-diabetes-type">{t("diabetesType")}</Label>
            <Select value={diabetesType} onValueChange={setDiabetesType}>
              <SelectTrigger id="patient-diabetes-type">
                <SelectValue placeholder={t("diabetesTypePlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_DIABETES}>{t("notSpecified")}</SelectItem>
                {DIABETES_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {tDiabetes(type)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {repository.mode === "remote" ? (
            <div className="flex items-start justify-between gap-4 rounded-xl border border-border/75 bg-muted/35 p-3.5">
              <div className="space-y-1">
                <Label htmlFor="patient-public" className="cursor-pointer text-sm">
                  {t("publicProfile")}
                </Label>
                <p className="max-w-[280px] text-[11px] leading-5 text-muted-foreground">
                  {t("publicHint")}
                </p>
              </div>
              <Switch id="patient-public" checked={isPublic} onCheckedChange={setIsPublic} />
            </div>
          ) : null}

          <DialogFooter className="pt-1">
            <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
              {tCommon("cancel")}
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Spinner /> : null}
              {mode === "create" ? t("create") : t("save")}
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
