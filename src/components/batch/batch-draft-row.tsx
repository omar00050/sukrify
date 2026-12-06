"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { motion, useReducedMotion } from "framer-motion";
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  LoaderCircle,
  PenLine,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import type { GlucoseUnit, InsulinKind, OwnerPatient, ReadingContext } from "@/types/domain";
import { READING_CONTEXTS } from "@/types/domain";
import { activeInsulinTypes } from "@/lib/insulin";
import {
  effectiveDecision,
  type BatchDraft,
  type DuplicateInfo,
  type DraftIssue,
} from "@/components/batch/batch-types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const SOURCE_ICONS = {
  manual: PenLine,
  camera: Camera,
  upload: ImageIcon,
} as const;

export function BatchDraftRow({
  draft,
  index,
  patient,
  unit,
  duplicate,
  issue,
  showIssue,
  offline,
  onUpdate,
  onRemove,
  onRetry,
  onTryOnline,
  onTryAi,
}: {
  draft: BatchDraft;
  index: number;
  patient: OwnerPatient;
  unit: GlucoseUnit;
  duplicate?: DuplicateInfo;
  issue: DraftIssue | null;
  showIssue: boolean;
  offline: boolean;
  onUpdate: (patch: Partial<BatchDraft>) => void;
  onRemove: () => void;
  onRetry: () => void;
  onTryOnline: () => void;
  onTryAi: () => void;
}) {
  const t = useTranslations("Batch");
  const tReading = useTranslations("Reading");
  const tProfile = useTranslations("Profile");
  const tContext = useTranslations("Context");
  const tOcr = useTranslations("Ocr");
  const tOffline = useTranslations("Offline");
  const tKind = useTranslations("InsulinKind");
  const session = useSession();
  const isAdmin = Boolean(session.data?.user?.isAdmin);
  const reduceMotion = useReducedMotion();
  const [debugTaps, setDebugTaps] = useState(0);
  const [debugOpen, setDebugOpen] = useState(false);
  const isProcessing = draft.ocrStatus === "queued" || draft.ocrStatus === "processing";
  const activeTypes = activeInsulinTypes(patient.insulinTypes);
  const SourceIcon = SOURCE_ICONS[draft.source];
  const sourceLabel =
    draft.source === "camera"
      ? tProfile("sourceCamera")
      : draft.source === "upload"
        ? tProfile("sourceUpload")
        : tProfile("sourceManual");
  const decision = effectiveDecision(draft, duplicate);
  const confidence = draft.confidence;
  const confidenceLabel =
    confidence == null
      ? null
      : confidence >= 75
        ? tOcr("confidenceHigh")
        : confidence >= 50
          ? tOcr("confidenceMedium")
          : tOcr("confidenceLow");
  const confidenceClass =
    confidence == null
      ? ""
      : confidence >= 75
        ? "border-status-inRange/20 bg-status-inRangeSoft text-status-inRange"
        : confidence >= 50
          ? "border-status-high/20 bg-status-highSoft text-status-high"
          : "border-destructive/20 bg-destructive/[0.07] text-destructive";

  const issueText =
    issue === "value"
      ? t("valueRequired")
      : issue === "date"
        ? tReading("invalidDate")
        : issue === "future"
          ? tReading("futureDate")
          : issue === "meridiem"
            ? tOcr("timeNoMeridiem")
            : issue === "insulin"
              ? tReading("unitsRequired")
              : null;

  const dateMissing = draft.warnings.includes("date_missing");
  const timeMissing = draft.warnings.includes("time_missing");
  const noMeridiem = draft.warnings.includes("time_without_meridiem");
  // Messages follow the row's current state: once a later step (server or AI)
  // filled any field, the row is no longer an unreadable row.
  const hasContent = Boolean(draft.value || draft.special || draft.measuredAt);
  const readFailed = draft.ocrStatus === "error" && !hasContent;
  const valueUncertain =
    draft.source !== "manual" &&
    !isProcessing &&
    (draft.warnings.includes("value_missing") || draft.warnings.includes("low_confidence"));
  const needsDateTimeReview =
    draft.source !== "manual" && (!draft.measuredAt || (draft.meridiemRequired && !draft.meridiem));
  const shouldShowIssue = showIssue || readFailed;
  const engineLabel = isAdmin ? tOcr("trainedModel") : tOcr("autoRead");

  function chooseMeridiem(choice: "AM" | "PM") {
    let next = draft.measuredAt;
    const match = next.match(/T(\d{2}):/);
    if (match) {
      let hour = Number(match[1]);
      if (choice === "PM" && hour < 12) hour += 12;
      if (choice === "AM" && hour >= 12) hour -= 12;
      next = next.replace(/T\d{2}:/, `T${String(hour).padStart(2, "0")}:`);
    }
    onUpdate({
      measuredAt: next,
      meridiem: choice,
      meridiemRequired: false,
      warnings: draft.warnings.filter((warning) => warning !== "time_without_meridiem"),
      editedDate: true,
      dateCheck: false,
    });
  }

  function addDose() {
    const first = activeTypes[0];
    if (!first) return;
    onUpdate({
      doses: [
        ...draft.doses,
        {
          key: `dose-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          insulinTypeId: first.id,
          units: "",
        },
      ],
    });
  }

  function tapConfidence() {
    if (!isAdmin || !draft.debug) return;
    if (debugTaps + 1 >= 5) {
      setDebugOpen((value) => !value);
      setDebugTaps(0);
      return;
    }
    setDebugTaps(debugTaps + 1);
  }

  return (
    <motion.article
      id={`draft-${draft.id}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.3, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        "overflow-hidden rounded-2xl border bg-card shadow-sm",
        duplicate?.kind === "exact"
          ? "border-destructive/35"
          : duplicate?.kind === "possible"
            ? "border-status-high/35"
            : draft.aiCheck || draft.dateCheck
              ? "border-status-high/45"
              : "border-border/75",
      )}
    >
      <div className="flex gap-3 p-3.5">
        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-muted">
          {draft.imageUrl ? (
            <img src={draft.imageUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted-foreground">
              <PenLine className="h-5 w-5" />
            </div>
          )}
          {isProcessing ? (
            <div className="absolute inset-0 flex items-center justify-center bg-black/35 text-white">
              <LoaderCircle className="h-4 w-4 animate-spin" />
            </div>
          ) : null}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-foreground">
                {t("rowNumber", { number: index + 1 })}
              </span>
              <Badge variant="outline" className="gap-1 px-1.5 py-0.5 text-[9px]">
                <SourceIcon className="h-2.5 w-2.5" />
                {sourceLabel}
              </Badge>
              {draft.source !== "manual" && draft.ocrStatus === "ready" && confidence != null ? (
                <button
                  type="button"
                  onClick={tapConfidence}
                  title={`${tOcr("confidence")}: ${confidenceLabel}`}
                  aria-label={tOcr("debugHint")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-medium",
                    confidenceClass,
                  )}
                >
                  <Sparkles className="h-2.5 w-2.5" />
                  <span className="numeric">{confidence}%</span>
                  <span className="hidden sm:inline">· {confidenceLabel}</span>
                </button>
              ) : null}
              {draft.aiAssisted ? (
                <Badge variant="outline" className="gap-1 border-primary/20 bg-primary-soft px-1.5 py-0.5 text-[9px] text-primary">
                  <Sparkles className="h-2.5 w-2.5" />
                  {t("aiAssisted")}
                </Badge>
              ) : null}
              {draft.aiCheck ? (
                <Badge variant="high" className="px-1.5 py-0.5 text-[9px]">
                  {t("aiCheckValue")}
                </Badge>
              ) : null}
              {draft.dateCheck ? (
                <Badge variant="high" className="px-1.5 py-0.5 text-[9px]">
                  {t("aiCheckDate")}
                </Badge>
              ) : null}
              {draft.aiStatus === "reading" ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary-soft px-1.5 py-0.5 text-[9px] font-medium text-primary">
                  <LoaderCircle className="h-2.5 w-2.5 animate-spin" />
                  {t("aiReading")}
                </span>
              ) : null}
              {draft.aiStatus === "offer" ? (
                <button
                  type="button"
                  onClick={onTryAi}
                  className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary-soft px-1.5 py-0.5 text-[9px] font-medium text-primary transition-colors hover:bg-primary-soft/70"
                >
                  <Sparkles className="h-2.5 w-2.5" />
                  {t("aiTry")}
                </button>
              ) : null}
              {draft.aiStatus === "unavailable" ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-1.5 py-0.5 text-[9px] font-medium text-muted-foreground">
                  {t("aiUnavailableShort")}
                </span>
              ) : null}
              {readFailed ? (
                <Badge variant="veryHigh" className="px-1.5 py-0.5 text-[9px]">
                  {t("needsReview")}
                </Badge>
              ) : null}
              {duplicate ? (
                <Badge
                  variant={duplicate.kind === "exact" ? "veryHigh" : "high"}
                  className="px-1.5 py-0.5 text-[9px]"
                >
                  {duplicate.kind === "exact" ? t("duplicateExact") : t("duplicatePossible")}
                </Badge>
              ) : null}
            </div>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
              onClick={onRemove}
              aria-label={t("removeDraft")}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>

          {draft.aiStatus === "unavailable" && !isProcessing ? (
            <p className="mt-2 text-[10px] leading-4 text-muted-foreground">
              {t("aiUnavailableHelp")}
            </p>
          ) : null}
          {draft.aiCheck && !isProcessing ? (
            <p className="mt-2 text-[10px] leading-4 text-status-high">{t("aiCheckValueHint")}</p>
          ) : null}
          {draft.dateCheck && !isProcessing ? (
            <p className="mt-2 text-[10px] leading-4 text-status-high">{t("aiCheckDateHint")}</p>
          ) : null}
          {draft.aiAssisted && !isProcessing ? (
            <p className="mt-2 text-[10px] leading-4 text-muted-foreground">{t("aiReadNote")}</p>
          ) : null}
          {offline &&
          !isProcessing &&
          (draft.aiCheck || draft.dateCheck || draft.warnings.length > 0) ? (
            <p className="mt-2 rounded-lg border border-border/70 bg-muted/40 px-2.5 py-1.5 text-[10px] leading-4 text-muted-foreground">
              {tOffline("onlineUnavailable")}
            </p>
          ) : null}
          {!offline && (draft.aiCheck || draft.dateCheck) && !isProcessing ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onTryOnline}
              className="mt-2 h-7 gap-1 px-2 text-[9px]"
            >
              <RotateCcw className="h-3 w-3" />
              {tOffline("tryOnline")}
            </Button>
          ) : null}

          {isProcessing ? (
            <div className="mt-3 flex items-center gap-2 text-[12px] text-muted-foreground">
              <LoaderCircle className="h-3.5 w-3.5 animate-spin text-primary" />
              {draft.ocrStatus === "queued" ? t("queued") : t("processing")}
            </div>
          ) : (
            <>
              {readFailed ? (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-destructive/25 bg-destructive/[0.05] px-2.5 py-2">
                  <p className="text-[10px] leading-4 text-destructive">{t("ocrFailed")}</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={onRetry}
                    className="h-7 shrink-0 gap-1 px-2 text-[9px]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {t("ocrRetry")}
                  </Button>
                </div>
              ) : null}
              <div className="mt-3 grid gap-2 sm:grid-cols-[0.85fr_1.2fr_1fr]">
                <div className="space-y-1">
                  <Label htmlFor={`draft-value-${draft.id}`} className="text-[10px] text-muted-foreground">
                    {tReading("value")}
                  </Label>
                  <div className="relative" dir="ltr">
                    <Input
                      id={`draft-value-${draft.id}`}
                      type="number"
                      inputMode="decimal"
                      min={unit === "mmol/L" ? "1.1" : "20"}
                      max={unit === "mmol/L" ? "33.3" : "600"}
                      step={unit === "mmol/L" ? "0.1" : "1"}
                      value={draft.special ? "" : draft.value}
                      placeholder={draft.special ?? ""}
                      disabled={Boolean(draft.special)}
                      onChange={(event) =>
                        onUpdate({
                          value: event.target.value,
                          editedValue: true,
                          aiCheck: false,
                          warnings: draft.warnings.filter(
                            (warning) =>
                              warning !== "value_missing" && warning !== "low_confidence",
                          ),
                        })
                      }
                      dir="ltr"
                      className={cn(
                        "numeric h-10 pe-14 text-start",
                        shouldShowIssue && issue === "value" && "border-destructive",
                      )}
                      aria-invalid={shouldShowIssue && issue === "value"}
                    />
                    <span className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-[9px] text-muted-foreground">
                      {unit}
                    </span>
                  </div>
                  {valueUncertain ? (
                    <p className="text-[9px] leading-4 text-status-high">{t("aiCheckValue")}</p>
                  ) : null}
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`draft-date-${draft.id}`} className="text-[10px] text-muted-foreground">
                    {tReading("measuredAt")}
                  </Label>
                  <Input
                    id={`draft-date-${draft.id}`}
                    type="datetime-local"
                    value={draft.measuredAt}
                    onChange={(event) =>
                      onUpdate({
                        measuredAt: event.target.value,
                        editedDate: true,
                        dateCheck: false,
                        meridiemRequired: false,
                        meridiem: null,
                        warnings: draft.warnings.filter(
                          (warning) =>
                            warning !== "time_without_meridiem" &&
                            warning !== "date_missing" &&
                            warning !== "time_missing",
                        ),
                      })
                    }
                    className={cn(
                      "h-10",
                      shouldShowIssue && (issue === "date" || issue === "future") && "border-destructive",
                      needsDateTimeReview && "border-status-high",
                      draft.dateCheck && "border-status-high",
                    )}
                    aria-invalid={needsDateTimeReview || (shouldShowIssue && issue === "date")}
                  />
                  {draft.meridiemRequired ? (
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[9px] font-medium text-status-high">
                        {tOcr("timeNoMeridiem")}
                      </span>
                      <div className="flex gap-1" role="group" aria-label={tOcr("timeNoMeridiem")}>
                        {(["AM", "PM"] as const).map((option) => (
                          <button
                            key={option}
                            type="button"
                            onClick={() => chooseMeridiem(option)}
                            aria-pressed={draft.meridiem === option}
                            className={cn(
                              "h-7 rounded-md border px-2 text-[9px] font-semibold transition-colors",
                              draft.meridiem === option
                                ? "border-primary/30 bg-primary-soft text-primary"
                                : "border-border bg-background text-muted-foreground",
                            )}
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] text-muted-foreground">{tReading("contextOptional")}</Label>
                  <Select
                    value={draft.context ?? "none"}
                    onValueChange={(value) =>
                      onUpdate({ context: value === "none" ? null : (value as ReadingContext) })
                    }
                  >
                    <SelectTrigger className="h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{tReading("noContext")}</SelectItem>
                      {READING_CONTEXTS.map((context) => (
                        <SelectItem key={context} value={context}>
                          {tContext(context)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[9px] text-muted-foreground">{t("specialRow")}:</span>
                {(["HI", "LO"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() =>
                      onUpdate({
                        special: draft.special === option ? null : option,
                        value: "",
                        editedValue: true,
                        aiCheck: false,
                        warnings: draft.warnings.filter(
                          (warning) =>
                            warning !== "value_missing" && warning !== "low_confidence",
                        ),
                      })
                    }
                    aria-pressed={draft.special === option}
                    className={cn(
                      "h-9 rounded-md border px-2.5 text-[10px] font-bold transition-colors sm:h-7 sm:text-[9px]",
                      draft.special === option
                        ? option === "HI"
                          ? "border-status-veryHigh bg-status-veryHighSoft text-status-veryHigh"
                          : "border-status-veryLow bg-status-veryLowSoft text-status-veryLow"
                        : "border-border bg-background text-muted-foreground",
                    )}
                  >
                    {option}
                  </button>
                ))}
                {draft.special ? (
                  <span
                    className={cn(
                      "text-[9px] font-medium",
                      draft.special === "HI" ? "text-status-veryHigh" : "text-status-veryLow",
                    )}
                  >
                    {draft.special === "HI" ? tProfile("specialHi") : tProfile("specialLo")}
                  </span>
                ) : null}
              </div>

              {duplicate ? (
                <div
                  className={cn(
                    "mt-3 rounded-xl border px-3 py-2.5",
                    duplicate.kind === "exact"
                      ? "border-destructive/20 bg-destructive/[0.035]"
                      : "border-status-high/20 bg-status-highSoft/45",
                  )}
                >
                  <div className="flex items-start gap-2">
                    <TriangleAlert
                      className={cn(
                        "mt-0.5 h-3.5 w-3.5 shrink-0",
                        duplicate.kind === "exact" ? "text-destructive" : "text-status-high",
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-medium leading-4">
                        {duplicate.kind === "exact" ? t("duplicateExact") : t("duplicatePossible")}
                        {" · "}
                        {duplicate.source === "existing" ? t("duplicateExisting") : t("duplicateInBatch")}
                      </p>
                      <p className="mt-0.5 text-[9px] leading-4 text-muted-foreground">
                        {t("duplicateEditHint")}
                      </p>
                      <div className="mt-2 flex gap-1.5">
                        {(["save", "skip"] as const).map((option) => (
                          <button
                            key={option}
                            type="button"
                            onClick={() =>
                              onUpdate({ decision: option, decisionTouched: true })
                            }
                            aria-pressed={decision === option}
                            className={cn(
                              "h-7 rounded-md border px-2.5 text-[9px] font-medium transition-colors",
                              decision === option
                                ? option === "save"
                                  ? "border-primary/25 bg-primary-soft text-primary"
                                  : "border-border bg-muted text-foreground"
                                : "border-border/70 bg-card text-muted-foreground",
                            )}
                          >
                            {option === "save" ? t("decisionSave") : t("decisionSkip")}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {shouldShowIssue && issueText && !isProcessing ? (
                <p className="mt-2 text-[10px] font-medium text-destructive">{issueText}</p>
              ) : null}

              {(dateMissing || timeMissing) && draft.source !== "manual" ? (
                <p className="mt-1.5 text-[9px] leading-4 text-status-high">
                  {dateMissing ? tOcr("dateNotDetected") : ""}{" "}
                  {timeMissing ? tOcr("timeNotDetected") : ""}
                </p>
              ) : null}
              {noMeridiem && draft.source !== "manual" ? (
                <p className="mt-1 text-[9px] leading-4 text-status-high">{tOcr("timeNoMeridiem")}</p>
              ) : null}

              <button
                type="button"
                onClick={() => onUpdate({ expanded: !draft.expanded })}
                className="mt-2.5 inline-flex h-8 items-center gap-1 text-[10px] font-medium text-primary"
                aria-expanded={draft.expanded}
              >
                {draft.expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                {draft.expanded ? t("hideDetails") : t("details")}
              </button>

              {draft.expanded ? (
                <div className="mt-1 space-y-3 border-t border-border/60 pt-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-[10px] text-muted-foreground">
                        {tReading("insulinOptional")}
                      </Label>
                      {activeTypes.length > 0 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-[9px]"
                          onClick={addDose}
                        >
                          <Plus className="h-3 w-3" />
                          {tReading("addAnotherInsulin")}
                        </Button>
                      ) : null}
                    </div>
                    {draft.doses.map((dose) => (
                      <div key={dose.key} className="flex items-center gap-1.5">
                        <Select
                          value={dose.insulinTypeId}
                          onValueChange={(value) =>
                            onUpdate({
                              doses: draft.doses.map((item) =>
                                item.key === dose.key ? { ...item, insulinTypeId: value } : item,
                              ),
                            })
                          }
                        >
                          <SelectTrigger className="h-8 min-w-0 flex-1 text-[11px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {activeTypes.map((type) => (
                              <SelectItem key={type.id} value={type.id}>
                                {type.name} · {tKind(type.kind as InsulinKind)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Input
                          type="number"
                          inputMode="decimal"
                          min="0.5"
                          max="200"
                          step="0.5"
                          value={dose.units}
                          onChange={(event) =>
                            onUpdate({
                              doses: draft.doses.map((item) =>
                                item.key === dose.key ? { ...item, units: event.target.value } : item,
                              ),
                            })
                          }
                          className="numeric h-8 w-20 text-center"
                          placeholder="U"
                          dir="ltr"
                          aria-label={tReading("insulinUnits")}
                        />
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          onClick={() =>
                            onUpdate({ doses: draft.doses.filter((item) => item.key !== dose.key) })
                          }
                          aria-label={tReading("insulin")}
                          className="h-8 w-8 text-muted-foreground"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    ))}
                    {activeTypes.length === 0 ? (
                      <p className="text-[9px] text-muted-foreground">{tReading("noInsulinTypes")}</p>
                    ) : null}
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor={`draft-note-${draft.id}`} className="text-[10px] text-muted-foreground">
                      {tReading("note")}
                    </Label>
                    <Textarea
                      id={`draft-note-${draft.id}`}
                      value={draft.note}
                      onChange={(event) => onUpdate({ note: event.target.value })}
                      maxLength={500}
                      className="min-h-[60px] text-base sm:text-[12px]"
                      placeholder={tReading("notePlaceholder")}
                    />
                  </div>

                  {draft.source !== "manual" ? (
                    <div className="space-y-1.5 rounded-lg bg-muted/35 px-2.5 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[9px] text-muted-foreground">
                          {draft.aiAssisted ? t("aiAssisted") : engineLabel}
                          {isAdmin && !draft.aiAssisted && draft.engine ? (
                            <span dir="ltr" className="ms-1 opacity-70">
                              ({draft.engine})
                            </span>
                          ) : null}
                          {isAdmin && draft.classifier ? (
                            <span
                              dir="ltr"
                              className={cn(
                                "ms-1 rounded px-1 py-0.5 text-[8px] font-medium",
                                draft.classifier === "agree"
                                  ? "bg-status-inRangeSoft/60 text-status-inRange"
                                  : draft.classifier === "disagree"
                                    ? "bg-status-highSoft/60 text-status-high"
                                    : "bg-muted text-muted-foreground",
                              )}
                            >
                              dm:{draft.classifier}
                            </span>
                          ) : null}
                          {confidence != null ? (
                            <span className={cn("ms-1.5 font-medium", confidence >= 75 ? "text-status-inRange" : confidence >= 50 ? "text-status-high" : "text-destructive")}>
                              {confidence}%
                            </span>
                          ) : null}
                        </p>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={onRetry}
                          disabled={isProcessing}
                          className="h-7 px-2 text-[9px]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {t("ocrRetry")}
                        </Button>
                      </div>
                      {draft.dateAssumedYear ? (
                        <p className="text-[9px] leading-4 text-muted-foreground">
                          {tOcr("yearAssumed")}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
      {debugOpen && draft.debug ? (
        <div className="border-t border-border/60 bg-slate-950/95 p-3 text-white">
          <p className="text-[10px] font-semibold">{tOcr("debugTitle")}</p>
          <p className="mt-0.5 text-[9px] leading-4 text-white/60">{tOcr("debugHint")}</p>
          <div dir="ltr" className="relative mx-auto mt-2 max-w-md overflow-hidden rounded-lg">
            <img src={draft.debug.binaryDataUrl} alt="" className="block w-full" />
            {draft.debug.boxes.map((box, index) => (
              <span
                key={`${box.label}-${index}`}
                className="absolute border border-amber-400/80"
                style={{
                  left: `${box.x * 100}%`,
                  top: `${box.y * 100}%`,
                  width: `${box.width * 100}%`,
                  height: `${box.height * 100}%`,
                }}
              >
                <span className="absolute -top-4 left-0 rounded bg-amber-400 px-1 text-[8px] font-bold text-slate-950">
                  {box.label} {box.confidence}
                </span>
              </span>
            ))}
          </div>
          <div dir="ltr" className="mt-2 grid gap-1 sm:grid-cols-2">
            {draft.debug.boxes.map((box, index) => (
              <div
                key={`segments-${index}`}
                className="flex items-center justify-between gap-2 rounded bg-white/5 px-2 py-1 font-mono text-[9px]"
              >
                <span className="font-semibold text-amber-300">{box.label}</span>
                <span className="text-white/55">
                  {(box.segments ?? [])
                    .map((on, segmentIndex) => (on ? "abcdefg"[segmentIndex] : "·"))
                    .join(" ")}
                </span>
                <span>{box.confidence}%</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </motion.article>
  );
}
