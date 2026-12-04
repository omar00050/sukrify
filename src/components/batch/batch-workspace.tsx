"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { nanoid } from "nanoid";
import {
  ArrowLeft,
  Camera,
  Images,
  Info,
  ListPlus,
  Save,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import type { GlucoseUnit, OwnerPatient } from "@/types/domain";
import type { DataRepository } from "@/lib/data/repository";
import { useErrorMessage } from "@/hooks/use-error-message";
import { findDuplicateKind, toDisplayGlucose } from "@/lib/glucose";
import { toDateTimeLocalValue } from "@/lib/dates";
import { getReadingExtractor } from "@/lib/ocr";
import { copyPhotoFile, type CopiedPhoto } from "@/lib/ocr/image-input";
import type { DigitModelStatus } from "@/lib/ocr/digit-model/shared";
import { requestServerDecode } from "@/lib/ocr/server-decode";
import type { ReadingExtraction } from "@/lib/ocr/types";
import type { OcrWarning } from "@/lib/ocr/types";
import {
  buildAiMeasuredAt,
  reportOnDeviceResult,
  requestAiReading,
  type AiDeviceHint,
  type AiResponse,
} from "@/lib/ocr/ai-client";
import { evaluateAiDateCheck } from "@/lib/ocr/ai-date-check";
import type { AiTraceEntry } from "@/lib/ocr/ai/types";
import { parseZonedDateTimeLocal } from "@/lib/timezone";
import {
  draftCandidate,
  draftMgValue,
  draftToReadingInput,
  effectiveDecision,
  validateDraft,
  type BatchDraft,
  type BatchSaveSummary,
  type DuplicateInfo,
} from "@/components/batch/batch-types";
import { BatchDraftRow } from "@/components/batch/batch-draft-row";
import { MeterCamera } from "@/components/camera/meter-camera";
import { ImageCropDialog } from "@/components/ocr/image-crop-dialog";
import { OcrDiagnosticsPanel } from "@/components/ocr/ocr-diagnostics-panel";
import { recordOcrDiagnostic } from "@/lib/ocr/diagnostics";
import { useBackGuard } from "@/hooks/use-back-to-close";
import { navigateAfterOverlayCleanup } from "@/lib/overlay-history";
import type { PhotoCaptureHandle } from "@/lib/ocr/live/capture";
import { clearBatchDrafts, loadBatchDrafts, saveBatchDrafts } from "@/lib/offline/drafts";
import { newClientId } from "@/lib/offline/outbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";

type BatchMode = "camera" | "upload" | "manual";

// Hard ceilings so a row can never stay in "Reading the image…" forever, even
// when a browser API (image decoder, worker, wasm, network) stalls.
const ROW_DEADLINE_MS = 22_000;
const EXTRACTION_RACE_MS = 1_500;
const SERVER_DECODE_TIMEOUT_MS = 9_000;
const FREE_AI_TIMEOUT_MS = 20_000;
const PAID_AI_TIMEOUT_MS = 45_000;

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = window.setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      () => {
        window.clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

interface PhotoJob {
  id: string;
  blob: Blob;
  ocrBlob?: Blob;
  fullBlob?: Blob;
  device?: AiDeviceHint;
  classifier?: DigitModelStatus;
}

function extractionNeedsAi(extraction: ReadingExtraction): boolean {
  const hasValue = extraction.value != null || Boolean(extraction.special);
  return (
    !hasValue ||
    extraction.fields.value.confidence < 55 ||
    extraction.warnings.includes("date_missing") ||
    extraction.fields.date.confidence < 55 ||
    extraction.warnings.includes("time_missing") ||
    extraction.fields.time.confidence < 55 ||
    extraction.warnings.includes("time_without_meridiem")
  );
}

function formatAiTrace(trace: AiTraceEntry[]): string {
  return trace
    .map((entry) => {
      const model = entry.model ? ` · ${entry.model}` : "";
      const key = entry.keyIndex != null ? ` · key ${entry.keyIndex}` : "";
      const status = entry.httpStatus ? `${entry.status} HTTP ${entry.httpStatus}` : entry.status;
      const reason = entry.reason ? ` · ${entry.reason}` : "";
      const latency = entry.latencyMs != null ? ` · ${entry.latencyMs} ms` : "";
      return `${entry.provider}${model}${key} · ${status}${reason}${latency}`;
    })
    .join("\n");
}

function isAmbiguousMeridiem(measuredAt: string | null, warnings: OcrWarning[]): boolean {
  if (!measuredAt || !warnings.includes("time_without_meridiem")) return false;
  const hour = Number(measuredAt.slice(11, 13));
  return Number.isInteger(hour) && hour >= 1 && hour <= 12;
}

export function BatchWorkspace({
  patient,
  repository,
  initialMode,
}: {
  patient: OwnerPatient;
  repository: DataRepository;
  initialMode: BatchMode;
}) {
  const t = useTranslations("Batch");
  const tCommon = useTranslations("Common");
  const tOcr = useTranslations("Ocr");
  const tOffline = useTranslations("Offline");
  const getErrorMessage = useErrorMessage();
  const router = useRouter();
  const unit: GlucoseUnit = patient.preferredUnit;
  const timeZone = patient.timezone;

  const [mode, setMode] = useState<BatchMode>(initialMode);
  const [drafts, setDrafts] = useState<BatchDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [summary, setSummary] = useState<BatchSaveSummary | null>(null);
  const [attemptedSave, setAttemptedSave] = useState(false);
  const [cropQueue, setCropQueue] = useState<CopiedPhoto[]>([]);
  const [cropIndex, setCropIndex] = useState(0);
  const [aiTips, setAiTips] = useState<{ ids: string[]; scope: "single" | "all" } | null>(null);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [online, setOnline] = useState(true);
  useBackGuard(drafts.length > 0, () => setLeaveConfirmOpen(true));

  const fileInputRef = useRef<HTMLInputElement>(null);
  const queueRef = useRef<PhotoJob[]>([]);
  const runningRef = useRef(false);
  const queueTokenRef = useRef(0);
  const mountedRef = useRef(true);
  const blobsRef = useRef(new Map<string, Blob>());
  const ocrBlobsRef = useRef(new Map<string, Blob>());
  const fullBlobsRef = useRef(new Map<string, Blob | undefined>());
  const imageUrlsRef = useRef(new Set<string>());
  const imageUrlByIdRef = useRef(new Map<string, string>());
  const jobSeqRef = useRef(new Map<string, number>());
  const rowFinalizedRef = useRef(new Set<string>());
  const rowPartialRef = useRef(new Map<string, Partial<BatchDraft>>());
  const lastPersistSignatureRef = useRef("");
  const serverAbortRef = useRef(new Map<string, AbortController>());
  const captureSettledRef = useRef(new Set<string>());
  const captureListenersRef = useRef(new Map<string, Array<() => void>>());
  const aiQueueRef = useRef<PhotoJob[]>([]);
  const aiRunningRef = useRef(0);
  const paidQueueRef = useRef<string[]>([]);
  const paidRunningRef = useRef(false);
  const aiAbortRef = useRef<AbortController | null>(null);
  const aiTipShownRef = useRef(new Set<string>());
  const [sampleSharing, setSampleSharing] = useState(false);

  useEffect(() => {
    const syncOnlineState = () => setOnline(window.navigator.onLine);
    syncOnlineState();
    window.addEventListener("online", syncOnlineState);
    window.addEventListener("offline", syncOnlineState);
    return () => {
      window.removeEventListener("online", syncOnlineState);
      window.removeEventListener("offline", syncOnlineState);
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/ocr/samples")
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { enabled?: boolean } | null) => {
        if (active && payload?.enabled) setSampleSharing(true);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    aiAbortRef.current = new AbortController();
    return () => {
      mountedRef.current = false;
      queueRef.current = [];
      aiQueueRef.current = [];
      paidQueueRef.current = [];
      aiAbortRef.current?.abort();
      for (const controller of serverAbortRef.current.values()) controller.abort();
      serverAbortRef.current.clear();
      captureSettledRef.current.clear();
      captureListenersRef.current.clear();
      imageUrlByIdRef.current.clear();
      for (const url of imageUrlsRef.current) URL.revokeObjectURL(url);
      imageUrlsRef.current.clear();
      blobsRef.current.clear();
      ocrBlobsRef.current.clear();
      fullBlobsRef.current.clear();
    };
  }, []);

  const draftsRestoredRef = useRef(false);

  useEffect(() => {
    draftsRestoredRef.current = false;
    let active = true;
    void loadBatchDrafts(patient.id).then((stored) => {
      if (!active) {
        draftsRestoredRef.current = true;
        return;
      }
      if (stored) {
        const restored: BatchDraft[] = [];
        const queued: PhotoJob[] = [];
        for (const row of stored.rows) {
          const url = row.blob ? URL.createObjectURL(row.blob) : null;
          if (url) imageUrlsRef.current.add(url);
          if (row.blob) blobsRef.current.set(row.draft.id, row.blob);
          if (row.ocrBlob) ocrBlobsRef.current.set(row.draft.id, row.ocrBlob);
          if (row.fullBlob) fullBlobsRef.current.set(row.draft.id, row.fullBlob);
          const missingImage = !row.blob && row.draft.source !== "manual";
          const ocrStatus: BatchDraft["ocrStatus"] = missingImage
            ? "error"
            : row.draft.source === "manual" || row.draft.ocrStatus === "ready"
              ? "ready"
              : "queued";
          restored.push({
            ...row.draft,
            imageUrl: url,
            ocrStatus,
            expanded: missingImage ? true : row.draft.expanded,
            aiStatus: row.draft.aiStatus === "reading" ? "idle" : row.draft.aiStatus,
          });
          if (ocrStatus === "queued") {
            queued.push({
              id: row.draft.id,
              blob: row.blob!,
              ocrBlob: row.ocrBlob,
              fullBlob: row.fullBlob,
            });
          }
        }
        recordOcrDiagnostic({
          stage: "input",
          message: "draft rows restored from device storage",
          meta: { rows: restored.length, requeued: queued.length },
        });
        if (restored.length > 0) {
          setDrafts((current) => (current.length > 0 ? [...restored, ...current] : restored));
          queueRef.current.push(...queued);
          if (queued.length > 0) void processQueue();
        }
      }
      draftsRestoredRef.current = true;
    });
    return () => {
      active = false;
    };
    // Restore once per patient; processQueue is a stable function declaration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patient.id]);

  useEffect(() => {
    if (!draftsRestoredRef.current) return;
    // Persist only real state changes: queued/processing flips are not worth
    // rewriting every row's blobs; captures and terminal results are.
    const signature = JSON.stringify(
      drafts.map((draft) => {
        const { imageUrl: _imageUrl, debug: _debug, ocrStatus, aiStatus, ...rest } = draft;
        return {
          ...rest,
          ocrStatus: ocrStatus === "ready" || ocrStatus === "error" ? ocrStatus : "pending",
          aiStatus: aiStatus === "reading" ? "idle" : aiStatus,
          imageBytes: blobsRef.current.get(draft.id)?.size ?? 0,
        };
      }),
    );
    if (signature === lastPersistSignatureRef.current) return;
    const timer = window.setTimeout(() => {
      lastPersistSignatureRef.current = signature;
      const rows = drafts.flatMap((draft) => {
        // The debug binary preview is large and only needed for the admin
        // debug tap; never persist it with the drafts.
        const { imageUrl: _imageUrl, debug: _debug, ...rest } = draft;
        const blob = blobsRef.current.get(draft.id);
        if (!blob && draft.source !== "manual") return [];
        return [
          {
            draft: rest,
            blob,
            ocrBlob: ocrBlobsRef.current.get(draft.id),
            fullBlob: fullBlobsRef.current.get(draft.id),
          },
        ];
      });
      void saveBatchDrafts(patient.id, rows);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [drafts, patient.id]);

  const updateDraft = useCallback((id: string, patch: Partial<BatchDraft>) => {
    setDrafts((current) =>
      current.map((draft) => (draft.id === id ? { ...draft, ...patch } : draft)),
    );
  }, []);

  function applyAiResponse(id: string, response: AiResponse) {
    setDrafts((current) =>
      current.map((draft) => {
        if (draft.id !== id) return draft;
        if (!response.reading) {
          const aiStatus =
            response.paidStatus === "limit"
              ? "unavailable"
              : response.paidAvailable
                ? "offer"
                : "idle";
          return { ...draft, aiStatus };
        }
        const reading = response.reading;
        const aiHasValue = Boolean(reading.special) || reading.value != null;
        const deviceHasValue = Boolean(draft.special) || draft.value !== "";
        const deviceValueConfident =
          deviceHasValue &&
          draft.confidence != null &&
          draft.confidence >= 55 &&
          !draft.warnings.includes("value_missing") &&
          !draft.warnings.includes("low_confidence");
        const aiMg = reading.special ? null : reading.value;
        const deviceMg = draft.special ? null : draftMgValue(draft, unit);
        const valuesAgree =
          aiHasValue &&
          (reading.special
            ? reading.special === draft.special
            : aiMg != null && deviceMg != null && aiMg === deviceMg);
        let applyAiValue = aiHasValue;
        let aiCheck = response.agreement === "check";
        if (!draft.editedValue && deviceValueConfident && aiHasValue) {
          if (valuesAgree) {
            applyAiValue = false;
          } else if (response.agreement === "high") {
            applyAiValue = true;
            aiCheck = true;
          } else {
            applyAiValue = false;
            aiCheck = true;
          }
        }
        const valueApplied = applyAiValue && !draft.editedValue;
        const patch: Partial<BatchDraft> = {
          aiStatus: "idle",
          aiAssisted: true,
          expanded: true,
          aiCheck: aiCheck && !draft.editedValue,
          dateCheck: false,
        };
        const warnings = new Set<OcrWarning>(draft.warnings);
        if (valueApplied) {
          warnings.delete("low_confidence");
          if (reading.lowConfidence) warnings.add("low_confidence");
          if (reading.special) {
            patch.value = "";
            patch.special = reading.special;
            patch.confidence = Math.round(reading.confidence * 100);
          } else if (reading.value != null) {
            patch.value = String(toDisplayGlucose(reading.value, unit));
            patch.special = null;
            patch.confidence = Math.round(reading.confidence * 100);
          }
        }
        if (valueApplied || deviceHasValue) warnings.delete("value_missing");
        let dateApplied = false;
        let timeApplied = false;
        let meridiemRequired = draft.meridiemRequired;
        let meridiem = draft.meridiem;
        if (!draft.editedDate) {
          const timeMatch = draft.measuredAt.match(/T(\d{1,2}):(\d{2})/);
          const fallbackTime = timeMatch
            ? { hour: Number(timeMatch[1]), minute: Number(timeMatch[2]) }
            : null;
          const measured = buildAiMeasuredAt(reading, timeZone, fallbackTime);
          if (measured) {
            const localValue = toDateTimeLocalValue(measured.measuredAt, timeZone);
            patch.measuredAt = localValue;
            patch.dateAssumedYear = measured.assumedYear;
            dateApplied = Boolean(reading.date);
            timeApplied = Boolean(reading.time) || Boolean(fallbackTime);
            const hour = Number(localValue.slice(11, 13));
            const ambiguous = !reading.ampm && hour >= 1 && hour <= 12;
            if (timeApplied && ambiguous) {
              meridiemRequired = true;
              meridiem = null;
            } else if (reading.ampm) {
              meridiemRequired = false;
              meridiem = reading.ampm;
            }
            patch.meridiemRequired = meridiemRequired;
            patch.meridiem = meridiem;
            const otherDates = current
              .filter((other) => other.id !== id && other.ocrStatus === "ready")
              .map((other) => parseZonedDateTimeLocal(other.measuredAt, timeZone))
              .filter(
                (date): date is Date => date instanceof Date && !Number.isNaN(date.getTime()),
              );
            patch.dateCheck = evaluateAiDateCheck({
              measuredAt: new Date(measured.measuredAt),
              otherDates,
            }).check;
          }
        }
        if (dateApplied) warnings.delete("date_missing");
        if (timeApplied) warnings.delete("time_missing");
        if (meridiemRequired) warnings.add("time_without_meridiem");
        else if (timeApplied) warnings.delete("time_without_meridiem");
        patch.warnings = [...warnings];
        return { ...draft, ...patch };
      }),
    );
  }

  async function pumpFreeAi() {
    while (
      mountedRef.current &&
      aiRunningRef.current < 2 &&
      aiQueueRef.current.length > 0
    ) {
      const job = aiQueueRef.current.shift()!;
      aiRunningRef.current += 1;
      void (async () => {
        try {
          const aiStarted = performance.now();
          const response = await requestAiReading({
            patientId: patient.id,
            blob: job.blob,
            mode: "free",
            device: job.device,
            classifier: job.classifier,
            signal: aiAbortRef.current?.signal,
            timeoutMs: FREE_AI_TIMEOUT_MS,
          });
          if (mountedRef.current) {
            applyAiResponse(job.id, response);
            recordOcrDiagnostic({
              stage: "ai",
              message: "free AI finished",
              ms: Math.round(performance.now() - aiStarted),
              meta: {
                found: Boolean(response.reading),
                provider: response.adminTrace?.[0]?.provider ?? null,
                error: response.error ?? null,
              },
            });
            if (response.adminTrace && response.adminTrace.length > 0) {
              toast.info(formatAiTrace(response.adminTrace), { duration: 12_000 });
            }
          }
        } finally {
          aiRunningRef.current -= 1;
          if (mountedRef.current) void pumpFreeAi();
        }
      })();
    }
  }

  function enqueueFreeAi(
    id: string,
    blob: Blob,
    device?: AiDeviceHint,
    classifier?: DigitModelStatus,
  ) {
    if (typeof navigator === "undefined" || !navigator.onLine) return;
    aiQueueRef.current.push({ id, blob, device, classifier });
    void pumpFreeAi();
  }

  async function pumpPaidAi() {
    if (paidRunningRef.current) return;
    paidRunningRef.current = true;
    let failureNotified = false;
    try {
      while (mountedRef.current && paidQueueRef.current.length > 0) {
        const id = paidQueueRef.current.shift()!;
        const blob = blobsRef.current.get(id);
        if (!blob) continue;
        updateDraft(id, { aiStatus: "reading" });
        const paidStarted = performance.now();
        const response = await requestAiReading({
          patientId: patient.id,
          blob,
          mode: "paid",
          signal: aiAbortRef.current?.signal,
          timeoutMs: PAID_AI_TIMEOUT_MS,
        });
        if (!mountedRef.current) return;
        applyAiResponse(id, response);
        recordOcrDiagnostic({
          stage: "ai",
          message: "paid AI finished",
          ms: Math.round(performance.now() - paidStarted),
          meta: {
            found: Boolean(response.reading),
            provider: response.adminTrace?.[0]?.provider ?? null,
            error: response.error ?? null,
          },
        });
        if (response.adminTrace && response.adminTrace.length > 0) {
          toast.info(formatAiTrace(response.adminTrace), { duration: 12_000 });
        }
        if (response.paidStatus === "limit") {
          const remaining = paidQueueRef.current;
          paidQueueRef.current = [];
          if (remaining.length > 0) {
            setDrafts((current) =>
              current.map((draft) =>
                remaining.includes(draft.id) && draft.aiStatus === "offer"
                  ? { ...draft, aiStatus: "unavailable" }
                  : draft,
              ),
            );
          }
          toast.info(t("aiUnavailableHelp"));
          break;
        }
        if (!response.reading && !failureNotified) {
          failureNotified = true;
          toast.info(t("aiFailed"));
        }
      }
    } finally {
      paidRunningRef.current = false;
      if (mountedRef.current && paidQueueRef.current.length > 0) void pumpPaidAi();
    }
  }

  function enqueuePaidAi(ids: string[]) {
    for (const id of ids) {
      if (!paidQueueRef.current.includes(id)) paidQueueRef.current.push(id);
    }
    void pumpPaidAi();
  }

  function requestTryAi(id: string) {
    if (typeof navigator === "undefined" || !navigator.onLine) {
      toast.info(t("aiOffline"));
      return;
    }
    const draft = drafts.find((item) => item.id === id);
    if (!draft || draft.aiStatus !== "offer") return;
    if (!aiTipShownRef.current.has(id)) {
      setAiTips({ ids: [id], scope: "single" });
      return;
    }
    enqueuePaidAi([id]);
  }

  function requestTryAiAll() {
    const ids = drafts
      .filter((draft) => draft.aiStatus === "offer")
      .map((draft) => draft.id);
    if (ids.length === 0) return;
    if (typeof navigator === "undefined" || !navigator.onLine) {
      toast.info(t("aiOffline"));
      return;
    }
    setAiTips({ ids, scope: "all" });
  }

  function confirmAiTips() {
    if (!aiTips) return;
    for (const id of aiTips.ids) aiTipShownRef.current.add(id);
    const ids = aiTips.ids;
    setAiTips(null);
    enqueuePaidAi(ids);
  }

  function retakeFromAiTips() {
    setAiTips(null);
    setMode("camera");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function leaveBatch() {
    if (drafts.length > 0) {
      setLeaveConfirmOpen(true);
      return;
    }
    router.push(`/profile/${patient.id}`);
  }

  function provisionalPatch(extraction: ReadingExtraction): Partial<BatchDraft> {
    const warnings = new Set<OcrWarning>(extraction.warnings);
    const measuredAtLocal = extraction.measuredAt
      ? toDateTimeLocalValue(extraction.measuredAt, timeZone)
      : "";
    const patch: Partial<BatchDraft> = {
      value:
        extraction.value != null && !extraction.special
          ? String(toDisplayGlucose(extraction.value, unit))
          : "",
      special: extraction.special ?? null,
      confidence: extraction.confidence,
      warnings: [...warnings],
      engine: extraction.engine,
      dateAssumedYear: extraction.dateAssumedYear,
      meridiemRequired: extraction.measuredAt
        ? isAmbiguousMeridiem(measuredAtLocal, [...warnings])
        : false,
    };
    if (measuredAtLocal) patch.measuredAt = measuredAtLocal;
    return patch;
  }

  async function processQueue() {
    if (runningRef.current) return;
    runningRef.current = true;
    const runToken = ++queueTokenRef.current;
    const superseded = () => !mountedRef.current || queueTokenRef.current !== runToken;
    try {
      while (mountedRef.current && queueRef.current.length > 0) {
        const job = queueRef.current.shift()!;
        if (rowFinalizedRef.current.has(job.id)) continue;
        const jobVersion = jobSeqRef.current.get(job.id) ?? 0;
        const abort = new AbortController();
        serverAbortRef.current.set(job.id, abort);
        const releaseAbort = () => {
          if (serverAbortRef.current.get(job.id) === abort) serverAbortRef.current.delete(job.id);
        };
        // Normalize a missing sequence entry on BOTH sides. Comparing
        // `undefined !== 0` used to mark every first-pass job stale, dropping
        // the row silently while it stayed "processing" forever.
        const stale = () => (jobSeqRef.current.get(job.id) ?? 0) !== jobVersion;
        let settled = false;
        const settle = (patch: Partial<BatchDraft>) => {
          if (settled) return;
          settled = true;
          rowFinalizedRef.current.add(job.id);
          updateDraft(job.id, patch);
          releaseAbort();
          settleCapture(job.id);
        };
        const startedAt = performance.now();
        recordOcrDiagnostic({
          stage: "input",
          message: "row processing start",
          meta: { jobId: job.id },
        });
        // Whatever await hangs (image decoder, worker, wasm, network), the row
        // still ends in a retryable state and the rest of the queue moves on.
        const watchdog = window.setTimeout(() => {
          if (!mountedRef.current || settled) return;
          recordOcrDiagnostic({
            stage: "deadline",
            message: "row deadline reached; settling with the best partial result",
            ms: Math.round(performance.now() - startedAt),
            meta: { jobId: job.id },
          });
          abort.abort();
          settle({
            ...rowPartialRef.current.get(job.id),
            ocrStatus: "error",
            aiStatus: "idle",
            expanded: true,
          });
          if (queueTokenRef.current === runToken) {
            // This iteration may still be awaiting a stalled step; invalidate
            // it and start a fresh queue run for the remaining rows.
            queueTokenRef.current += 1;
            runningRef.current = false;
            if (queueRef.current.length > 0) void processQueue();
          }
        }, ROW_DEADLINE_MS + 250);
        try {
          updateDraft(job.id, { ocrStatus: "processing" });
          let extraction: ReadingExtraction | null = null;
          const extractionStarted = performance.now();
          recordOcrDiagnostic({
            stage: "extract",
            message: "start",
            meta: { jobId: job.id },
          });
          const extractionPromise = getReadingExtractor()
            .extract({
              image: job.ocrBlob ?? job.blob,
              detailImage: job.blob,
              timeZone,
              dateFormat: patient.dateFormat,
            })
            .catch((error) => {
              console.warn("[ocr] extraction failed", error);
              recordOcrDiagnostic({
                stage: "extract",
                message: "on-device extraction failed",
                error: error instanceof Error ? error.message : String(error),
                meta: { jobId: job.id },
              });
              return null;
            });
          // Surface whatever the device already read as soon as it resolves,
          // even if the server fallback later stalls or misses the deadline.
          void extractionPromise.then((value) => {
            if (!value || settled || superseded() || stale()) return;
            const partial = provisionalPatch(value);
            rowPartialRef.current.set(job.id, partial);
            updateDraft(job.id, partial);
          });
          const first = await Promise.race([
            extractionPromise.then((value) => ({ done: true as const, value })),
            new Promise<{ done: false }>((resolve) =>
              window.setTimeout(() => resolve({ done: false }), EXTRACTION_RACE_MS),
            ),
          ]);
          if (superseded()) return;
          if (stale()) continue;
          if (first.done) {
            extraction = first.value;
            recordOcrDiagnostic({
              stage: "extract",
              message: "on-device extraction done",
              ms: Math.round(performance.now() - extractionStarted),
              meta: { jobId: job.id, method: extraction?.engine ?? "none" },
            });
          } else {
            recordOcrDiagnostic({
              stage: "extract",
              message: "on-device extraction exceeded the quick pass; server fallback",
              ms: Math.round(performance.now() - extractionStarted),
              meta: { jobId: job.id },
            });
          }
        const online = typeof navigator !== "undefined" && navigator.onLine;
        const deviceNeeds = !extraction || extractionNeedsAi(extraction);
        reportOnDeviceResult(patient.id, extraction ? !deviceNeeds : false);

        let serverReading: Awaited<ReturnType<typeof requestServerDecode>>["reading"] = null;
        if (deviceNeeds && online) {
          const stepBudget = () =>
            Math.max(
              1_000,
              Math.min(
                SERVER_DECODE_TIMEOUT_MS,
                ROW_DEADLINE_MS - Math.round(performance.now() - startedAt),
              ),
            );
          const crop = job.ocrBlob ?? job.blob;
          const serverStarted = performance.now();
          recordOcrDiagnostic({
            stage: "server",
            message: "crop decode start",
            meta: { jobId: job.id },
          });
          const cropResult = await withTimeout(
            requestServerDecode({
              blob: crop,
              mode: "crop",
              dateFormat: patient.dateFormat,
              signal: abort.signal,
              timeoutMs: stepBudget(),
            }),
            stepBudget() + 250,
            { reading: null, error: "network" as const },
          );
          if (superseded()) return;
          if (stale()) continue;
          recordOcrDiagnostic({
            stage: "server",
            message: "crop decode",
            ms: Math.round(performance.now() - serverStarted),
            meta: {
              jobId: job.id,
              found: Boolean(cropResult.reading),
              method: cropResult.reading?.detection ?? null,
              error: cropResult.error ?? null,
            },
          });
          serverReading = cropResult.reading;
          const deviceFailedCompletely =
            !extraction ||
            (extraction.value == null && !extraction.special && !extraction.measuredAt);
          // A transport-level failure will repeat for the full image too; only
          // retry the full frame when the crop itself could not be prepared.
          const fullRetryWorthwhile = !cropResult.error || cropResult.error === "image";
          if (
            deviceFailedCompletely &&
            fullRetryWorthwhile &&
            job.fullBlob &&
            (!serverReading || (serverReading.value == null && !serverReading.special))
          ) {
            const fullStarted = performance.now();
            recordOcrDiagnostic({
              stage: "server",
              message: "full decode start",
              meta: { jobId: job.id },
            });
            const fullResult = await withTimeout(
              requestServerDecode({
                blob: job.fullBlob,
                mode: "full",
                dateFormat: patient.dateFormat,
                signal: abort.signal,
                timeoutMs: stepBudget(),
              }),
              stepBudget() + 250,
              { reading: null, error: "network" as const },
            );
            if (superseded()) return;
            if (stale()) continue;
            recordOcrDiagnostic({
              stage: "server",
              message: "full decode",
              ms: Math.round(performance.now() - fullStarted),
              meta: {
                jobId: job.id,
                found: Boolean(fullResult.reading),
                method: fullResult.reading?.detection ?? null,
                error: fullResult.error ?? null,
              },
            });
            if (fullResult.reading && fullResult.reading.value != null) {
              serverReading = fullResult.reading;
            } else if (fullResult.reading && !serverReading) {
              serverReading = fullResult.reading;
            }
          }
        }
        if (superseded()) return;
        if (stale()) continue;

        const warnings = new Set<OcrWarning>(extraction?.warnings ?? []);
        const deviceValueConfident = Boolean(
          extraction &&
            (extraction.value != null || extraction.special) &&
            !warnings.has("value_missing") &&
            !warnings.has("low_confidence") &&
            extraction.fields.value.confidence >= 55,
        );
        let value =
          extraction?.value != null && !extraction.special
            ? String(toDisplayGlucose(extraction.value, unit))
            : "";
        let special = extraction?.special ?? null;
        let confidence = extraction?.confidence ?? null;
        let engine: BatchDraft["engine"] = extraction?.engine;
        const serverValueOk = Boolean(
          serverReading &&
            (serverReading.special || serverReading.value != null) &&
            serverReading.valueConfidence >= 0.55,
        );
        let bestValueConfidence = deviceValueConfident
          ? extraction!.fields.value.confidence / 100
          : 0;
        if (!deviceValueConfident && serverValueOk && serverReading) {
          special = serverReading.special;
          value =
            serverReading.special || serverReading.value == null
              ? ""
              : String(toDisplayGlucose(serverReading.value, unit));
          confidence = Math.round(serverReading.valueConfidence * 100);
          engine = "server";
          bestValueConfidence = serverReading.valueConfidence;
          warnings.delete("value_missing");
          warnings.delete("low_confidence");
        }

        let measuredAtLocal = extraction?.measuredAt
          ? toDateTimeLocalValue(extraction.measuredAt, timeZone)
          : "";
        let dateAssumedYear = extraction?.dateAssumedYear ?? false;
        let meridiemRequired = extraction?.measuredAt
          ? isAmbiguousMeridiem(measuredAtLocal, [...warnings])
          : false;
        let meridiem: "AM" | "PM" | null = null;
        const deviceDateOk = Boolean(
          extraction?.measuredAt &&
            !warnings.has("date_missing") &&
            extraction.fields.date.confidence >= 45,
        );
        const deviceTimeOk = Boolean(
          extraction?.measuredAt &&
            !warnings.has("time_missing") &&
            extraction.fields.time.confidence >= 40,
        );
        let bestDateConfidence = deviceDateOk ? extraction!.fields.date.confidence / 100 : 0;
        let bestTimeConfidence = deviceTimeOk ? extraction!.fields.time.confidence / 100 : 0;
        if (
          serverReading &&
          (!deviceDateOk || !deviceTimeOk) &&
          serverReading.date &&
          serverReading.dateConfidence >= 0.45 &&
          (serverReading.time ? serverReading.timeConfidence >= 0.4 : Boolean(measuredAtLocal))
        ) {
          const timeMatch = measuredAtLocal.match(/T(\d{1,2}):(\d{2})/);
          const fallbackTime = timeMatch
            ? { hour: Number(timeMatch[1]), minute: Number(timeMatch[2]) }
            : null;
          const measured = buildAiMeasuredAt(
            {
              value: serverReading.value,
              special: serverReading.special,
              date: serverReading.date,
              time: serverReading.time,
              ampm: serverReading.ampm,
              unit: null,
              confidence: serverReading.confidence,
              lowConfidence: false,
            },
            timeZone,
            fallbackTime,
          );
          if (measured) {
            measuredAtLocal = toDateTimeLocalValue(measured.measuredAt, timeZone);
            dateAssumedYear = measured.assumedYear;
            const hour = Number(measuredAtLocal.slice(11, 13));
            const ambiguous = !serverReading.ampm && hour >= 1 && hour <= 12;
            meridiemRequired = ambiguous;
            meridiem = ambiguous ? null : serverReading.ampm;
            bestDateConfidence = Math.max(bestDateConfidence, serverReading.dateConfidence);
            bestTimeConfidence = Math.max(bestTimeConfidence, serverReading.timeConfidence);
            engine = "server";
            if (!deviceDateOk) warnings.delete("date_missing");
            if (!deviceTimeOk) warnings.delete("time_missing");
            if (meridiemRequired) warnings.add("time_without_meridiem");
            else warnings.delete("time_without_meridiem");
          }
        }

        const parsedMeasured = measuredAtLocal
          ? parseZonedDateTimeLocal(measuredAtLocal, timeZone)
          : null;
        const dateCheck = parsedMeasured
          ? evaluateAiDateCheck({
              measuredAt: parsedMeasured,
              otherDates: drafts
                .filter((other) => other.id !== job.id && other.ocrStatus === "ready")
                .map((other) => parseZonedDateTimeLocal(other.measuredAt, timeZone))
                .filter(
                  (value): value is Date =>
                    value instanceof Date && !Number.isNaN(value.getTime()),
                ),
            }).check
          : false;

        const valueOk = bestValueConfidence >= 0.7;
        const dateOk = bestDateConfidence >= 0.5;
        const timeOk =
          bestTimeConfidence >= 0.45 &&
          (Boolean(meridiem) || (Boolean(measuredAtLocal) && !meridiemRequired));
        const needsAiAfter = !valueOk || !dateOk || !timeOk;
        const classifierStatus: DigitModelStatus =
          engine === "server"
            ? (serverReading?.classifier?.status ?? extraction?.classifier?.status ?? "skipped")
            : (extraction?.classifier?.status ?? serverReading?.classifier?.status ?? "skipped");
        recordOcrDiagnostic({
          stage: "seven-segment",
          message: `digit model ${classifierStatus}`,
          meta: { method: engine ?? "rule" },
        });
        const hasAnyValue = Boolean(value) || Boolean(special) || Boolean(measuredAtLocal);
        const settledStatus: BatchDraft["ocrStatus"] = hasAnyValue ? "ready" : "error";
        const patch: Partial<BatchDraft> = {
          ocrStatus: settledStatus,
          confidence,
          warnings: [...warnings],
          debug: extraction?.debug,
          engine,
          classifier: classifierStatus,
          dateAssumedYear,
          value,
          special,
          measuredAt: measuredAtLocal,
          meridiemRequired,
          meridiem,
          dateCheck,
          aiStatus: needsAiAfter && online ? "reading" : "idle",
          expanded:
            settledStatus === "error" ||
            needsAiAfter ||
            warnings.has("low_confidence") ||
            Boolean(special) ||
            !value ||
            !measuredAtLocal,
        };
        settle(patch);
        recordOcrDiagnostic({
          stage: "input",
          message: "row settled",
          ms: Math.round(performance.now() - startedAt),
          meta: { jobId: job.id, status: settledStatus },
        });
        if (needsAiAfter && online) {
          const numericValue = special ? null : Number(value);
          const deviceHint =
            special ||
            (typeof numericValue === "number" && Number.isFinite(numericValue) && numericValue > 0)
              ? {
                  value: special ? null : Math.round(numericValue as number),
                  special,
                  confidence: Math.round(bestValueConfidence * 100),
                }
              : undefined;
          enqueueFreeAi(job.id, job.blob, deviceHint, classifierStatus);
        }
        } catch (error) {
          recordOcrDiagnostic({
            stage: "input",
            message: "row processing failed",
            error: error instanceof Error ? error.message : String(error),
            meta: { jobId: job.id },
          });
          if (!superseded()) {
            settle({
              ...rowPartialRef.current.get(job.id),
              ocrStatus: "error",
              aiStatus: "idle",
              expanded: true,
            });
          }
        } finally {
          window.clearTimeout(watchdog);
          releaseAbort();
          rowPartialRef.current.delete(job.id);
        }
      }
    } finally {
      if (queueTokenRef.current === runToken) {
        runningRef.current = false;
        if (mountedRef.current && queueRef.current.length > 0) void processQueue();
      }
    }
  }

  function settleCapture(id: string) {
    if (captureSettledRef.current.has(id)) return;
    captureSettledRef.current.add(id);
    const listeners = captureListenersRef.current.get(id);
    captureListenersRef.current.delete(id);
    listeners?.forEach((listener) => listener());
  }

  function replacePhoto(id: string, blob: Blob, ocrBlob?: Blob, fullBlob?: Blob) {
    if (!mountedRef.current) return;
    if (captureSettledRef.current.has(id)) return;
    if (!blobsRef.current.has(id)) return;
    recordOcrDiagnostic({
      stage: "input",
      message: "photo replaced by sharper burst frame",
      meta: { sizeKb: Math.round(blob.size / 1024) },
    });
    jobSeqRef.current.set(id, (jobSeqRef.current.get(id) ?? 0) + 1);
    serverAbortRef.current.get(id)?.abort();
    serverAbortRef.current.delete(id);
    blobsRef.current.set(id, blob);
    ocrBlobsRef.current.set(id, ocrBlob ?? blob);
    fullBlobsRef.current.set(id, fullBlob);
    const previousUrl = imageUrlByIdRef.current.get(id);
    if (previousUrl) {
      URL.revokeObjectURL(previousUrl);
      imageUrlsRef.current.delete(previousUrl);
    }
    const imageUrl = URL.createObjectURL(blob);
    imageUrlsRef.current.add(imageUrl);
    imageUrlByIdRef.current.set(id, imageUrl);
    queueRef.current = queueRef.current.filter((job) => job.id !== id);
    queueRef.current.push({ id, blob, ocrBlob: ocrBlob ?? blob, fullBlob });
    setDrafts((current) =>
      current.map((draft) =>
        draft.id === id
          ? {
              ...draft,
              imageUrl,
              ocrStatus: "queued",
              confidence: null,
              warnings: [],
              aiStatus: "idle",
              aiAssisted: false,
              aiCheck: false,
              dateCheck: false,
              expanded: false,
            }
          : draft,
      ),
    );
    void processQueue();
  }

  function addPhoto(
    blob: Blob,
    source: "camera" | "upload",
    ocrBlob: Blob = blob,
    fullBlob?: Blob,
  ): PhotoCaptureHandle {
    const id = nanoid(12);
    recordOcrDiagnostic({
      stage: "input",
      message: "photo added",
      meta: { source, type: blob.type || null, sizeKb: Math.round(blob.size / 1024) },
    });
    const imageUrl = URL.createObjectURL(blob);
    imageUrlsRef.current.add(imageUrl);
    imageUrlByIdRef.current.set(id, imageUrl);
    blobsRef.current.set(id, blob);
    ocrBlobsRef.current.set(id, ocrBlob);
    fullBlobsRef.current.set(id, fullBlob);
    const draft: BatchDraft = {
      id,
      clientId: newClientId(),
      source,
      imageUrl,
      value: "",
      special: null,
      measuredAt: "",
      context: null,
      note: "",
      doses: [],
      ocrStatus: "queued",
      confidence: null,
      warnings: [],
      meridiemRequired: false,
      meridiem: null,
      dateAssumedYear: false,
      aiStatus: "idle",
      aiAssisted: false,
      aiCheck: false,
      dateCheck: false,
      editedValue: false,
      editedDate: false,
      expanded: false,
      decision: null,
      decisionTouched: false,
    };
    setDrafts((current) => [...current, draft]);
    queueRef.current.push({ id, blob, ocrBlob, fullBlob });
    void processQueue();
    return {
      replace: (nextBlob, nextOcrBlob, nextFullBlob) =>
        replacePhoto(id, nextBlob, nextOcrBlob, nextFullBlob),
      whenSettled: (listener) => {
        if (captureSettledRef.current.has(id)) {
          listener();
          return;
        }
        const listeners = captureListenersRef.current.get(id) ?? [];
        listeners.push(listener);
        captureListenersRef.current.set(id, listeners);
      },
    };
  }

  function addManualRow() {
    const draft: BatchDraft = {
      id: nanoid(12),
      clientId: newClientId(),
      source: "manual",
      imageUrl: null,
      value: "",
      special: null,
      measuredAt: toDateTimeLocalValue(new Date(), timeZone),
      context: null,
      note: "",
      doses: [],
      ocrStatus: "ready",
      confidence: null,
      warnings: [],
      meridiemRequired: false,
      meridiem: null,
      dateAssumedYear: false,
      aiStatus: "idle",
      aiAssisted: false,
      aiCheck: false,
      dateCheck: false,
      editedValue: false,
      editedDate: false,
      expanded: true,
      decision: null,
      decisionTouched: false,
    };
    setDrafts((current) => [...current, draft]);
    toast.success(t("manualRowAdded"));
  }

  function removeDraft(id: string) {
    const draft = drafts.find((item) => item.id === id);
    if (draft?.imageUrl) {
      URL.revokeObjectURL(draft.imageUrl);
      imageUrlsRef.current.delete(draft.imageUrl);
    }
    blobsRef.current.delete(id);
    ocrBlobsRef.current.delete(id);
    fullBlobsRef.current.delete(id);
    imageUrlByIdRef.current.delete(id);
    jobSeqRef.current.delete(id);
    rowFinalizedRef.current.delete(id);
    rowPartialRef.current.delete(id);
    serverAbortRef.current.get(id)?.abort();
    serverAbortRef.current.delete(id);
    settleCapture(id);
    queueRef.current = queueRef.current.filter((job) => job.id !== id);
    aiQueueRef.current = aiQueueRef.current.filter((job) => job.id !== id);
    paidQueueRef.current = paidQueueRef.current.filter((queued) => queued !== id);
    setDrafts((current) => current.filter((item) => item.id !== id));
    toast.success(t("draftRemoved"));
  }

  function retryDraft(id: string) {
    const blob = blobsRef.current.get(id);
    if (!blob) return;
    rowFinalizedRef.current.delete(id);
    rowPartialRef.current.delete(id);
    jobSeqRef.current.set(id, (jobSeqRef.current.get(id) ?? 0) + 1);
    serverAbortRef.current.get(id)?.abort();
    serverAbortRef.current.delete(id);
    updateDraft(id, {
      ocrStatus: "queued",
      confidence: null,
      warnings: [],
      debug: undefined,
      engine: undefined,
      dateAssumedYear: false,
      meridiemRequired: false,
      meridiem: null,
      aiStatus: "idle",
      aiAssisted: false,
      aiCheck: false,
      dateCheck: false,
    });
    queueRef.current = queueRef.current.filter((job) => job.id !== id);
    queueRef.current.push({
      id,
      blob,
      ocrBlob: ocrBlobsRef.current.get(id) ?? blob,
      fullBlob: fullBlobsRef.current.get(id),
    });
    void processQueue();
  }

  async function handleFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const selected = Array.from(input.files ?? []);
    if (selected.length === 0) {
      input.value = "";
      return;
    }
    const candidates = selected.filter((file) => !file.type || file.type.startsWith("image/"));
    recordOcrDiagnostic({
      stage: "input",
      message: "files selected",
      meta: { count: selected.length, candidates: candidates.length },
    });
    // Read every selected file before any other await: on Android a File from the
    // input is only a gallery reference and can go stale while later photos wait.
    const settled = await Promise.allSettled(candidates.map((file) => copyPhotoFile(file)));
    input.value = "";
    const copied: CopiedPhoto[] = [];
    let failures = 0;
    for (const result of settled) {
      if (result.status === "fulfilled") copied.push(result.value);
      else failures += 1;
    }
    if (failures > 0) {
      toast.error(
        failures === 1 ? t("photoReadFailed") : t("photoReadFailedMany", { count: failures }),
        {
          action: { label: t("pickAgain"), onClick: () => fileInputRef.current?.click() },
        },
      );
    }
    if (copied.length === 0) {
      if (failures === 0) toast.error(t("imageError"));
      return;
    }
    setCropQueue(copied);
    setCropIndex(0);
  }

  function confirmCrop(blob: Blob, ocrBlob?: Blob, fullBlob?: Blob) {
    addPhoto(blob, "upload", ocrBlob, fullBlob);
    if (cropIndex + 1 < cropQueue.length) {
      setCropIndex((current) => current + 1);
    } else {
      setCropQueue([]);
      setCropIndex(0);
    }
  }

  const duplicates = useMemo(() => {
    const result = new Map<string, DuplicateInfo>();
    const previous: Array<ReturnType<typeof draftCandidate>> = [];
    for (const draft of drafts) {
      const candidate = draftCandidate(draft, unit, timeZone);
      if (!candidate) continue;
      const existingKind = findDuplicateKind(candidate, patient.readings);
      const previousValid = previous.filter(
        (item): item is NonNullable<typeof item> => Boolean(item),
      );
      const batchKind = findDuplicateKind(candidate, previousValid);
      const kind =
        existingKind === "exact" || batchKind === "exact"
          ? "exact"
          : existingKind === "possible" || batchKind === "possible"
            ? "possible"
            : null;
      if (kind) {
        result.set(draft.id, {
          kind,
          source: batchKind !== "none" ? "batch" : "existing",
        });
      }
      previous.push(candidate);
    }
    return result;
  }, [drafts, patient.readings, unit, timeZone]);

  const processingCount = drafts.filter(
    (draft) =>
      draft.ocrStatus === "queued" ||
      draft.ocrStatus === "processing" ||
      draft.aiStatus === "reading",
  ).length;
  const aiOfferCount = drafts.filter((draft) => draft.aiStatus === "offer").length;
  const saveRows = drafts.filter(
    (draft) => effectiveDecision(draft, duplicates.get(draft.id)) === "save",
  );
  const exactCount = [...duplicates.values()].filter(
    (duplicate) => duplicate.kind === "exact",
  ).length;

  function sampleLabels(draft: BatchDraft): Record<string, unknown> {
    const mg = draftMgValue(draft, unit);
    const match = draft.measuredAt.match(/^(d{4})-(d{2})-(d{2})T(d{2}):(d{2})/);
    let date: string | null = null;
    let time: string | null = null;
    let ampm: "AM" | "PM" | null = null;
    if (match) {
      date = `${match[2]}-${match[3]}`;
      const hour24 = Number(match[4]);
      ampm = draft.meridiem ?? (hour24 >= 12 ? "PM" : "AM");
      time = `${hour24 % 12 || 12}:${match[5]}`;
    }
    const source = draft.aiAssisted
      ? "ai"
      : draft.engine === "server"
        ? "server"
        : draft.classifier === "agree"
          ? "classifier"
          : "rule";
    return {
      value: draft.special ?? (mg != null ? String(mg) : null),
      date,
      time,
      ampm,
      source,
      corrected: draft.editedValue || draft.editedDate,
    };
  }

  async function uploadSamples(items: Array<{ draft: BatchDraft; blob: Blob }>) {
    for (const { draft, blob } of items.slice(0, 12)) {
      try {
        const form = new FormData();
        form.append("image", new File([blob], "crop.jpg", { type: blob.type || "image/jpeg" }));
        form.append("labels", JSON.stringify(sampleLabels(draft)));
        await fetch("/api/ocr/samples", { method: "POST", body: form });
      } catch {
        // Opt-in training samples are best-effort; never block saving.
      }
    }
  }

  async function saveAll() {
    if (processingCount > 0) {
      toast.info(t("waitForOcr"));
      return;
    }
    if (saveRows.length === 0) {
      toast.info(t("noRowsToSave"));
      return;
    }
    const invalidRows = saveRows
      .map((draft) => ({ draft, issue: validateDraft(draft, unit, timeZone) }))
      .filter((entry) => entry.issue != null);
    if (invalidRows.length > 0) {
      setAttemptedSave(true);
      setDrafts((current) =>
        current.map((draft) =>
          invalidRows.some((entry) => entry.draft.id === draft.id)
            ? { ...draft, expanded: true }
            : draft,
        ),
      );
      toast.error(t("invalidRows"));
      const first = invalidRows[0]!.draft;
      window.setTimeout(() => {
        document.getElementById(`draft-${first.id}`)?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      }, 50);
      return;
    }

    setSaving(true);
    try {
      const inputs = saveRows.map((draft) => draftToReadingInput(draft, unit, timeZone));
      const samples = sampleSharing
        ? saveRows
            .filter((draft) => draft.source !== "manual" && (draft.value || draft.special))
            .map((draft) => ({ draft, blob: ocrBlobsRef.current.get(draft.id) }))
            .filter((entry): entry is { draft: BatchDraft; blob: Blob } => Boolean(entry.blob))
        : [];
      const created = await repository.createReadings(patient.id, inputs);
      if (!mountedRef.current) return;
      void clearBatchDrafts(patient.id);
      if (samples.length > 0) void uploadSamples(samples);
      setSummary({ saved: created.length, skipped: drafts.length - created.length });
      setDrafts([]);
      setAttemptedSave(false);
      setMode("manual");
      queueRef.current = [];
      rowFinalizedRef.current.clear();
      rowPartialRef.current.clear();
      blobsRef.current.clear();
      ocrBlobsRef.current.clear();
      for (const url of imageUrlsRef.current) URL.revokeObjectURL(url);
      imageUrlsRef.current.clear();
      if (created.some((reading) => reading.pendingSync)) {
        toast.info(tOffline("savedLocally"));
      } else {
        toast.success(t("batchSaved"));
      }
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }

  function skipAllExact() {
    setDrafts((current) =>
      current.map((draft) =>
        duplicates.get(draft.id)?.kind === "exact"
          ? { ...draft, decision: "skip", decisionTouched: true }
          : draft,
      ),
    );
  }

  const cropItem = cropQueue[cropIndex] ?? null;
  const capturedCount = drafts.filter((draft) => draft.source === "camera").length;

  return (
    <div className="container max-w-6xl pb-28 pt-6 sm:pt-8 lg:pb-10">
      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <button
            type="button"
            onClick={leaveBatch}
            className="mb-2 inline-flex h-8 items-center gap-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
            {patient.fullName}
          </button>
          <h1 className="text-2xl font-bold tracking-[-0.03em]">{t("title")}</h1>
          <p className="mt-1 max-w-2xl text-[12px] leading-5 text-muted-foreground">
            {t("subtitle")}
          </p>
        </div>
        <Button
          onClick={saveAll}
          disabled={saving || processingCount > 0 || saveRows.length === 0}
          className="hidden shrink-0 lg:inline-flex"
        >
          {saving ? <Spinner /> : <Save />}
          {saving
            ? t("savingAll")
            : processingCount > 0
              ? t("processingOcr")
              : `${t("saveAll")} (${saveRows.length})`}
        </Button>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[420px_minmax(0,1fr)]">
        <div className="space-y-3 lg:sticky lg:top-20">
          <div className="surface overflow-hidden">
            <div className="grid grid-cols-3 border-b border-border/60 bg-muted/25 p-1.5" role="tablist">
              {(
                [
                  { key: "camera", label: t("camera"), icon: Camera },
                  { key: "upload", label: t("upload"), icon: Images },
                  { key: "manual", label: t("manual"), icon: ListPlus },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = mode === item.key;
                return (
                  <button
                    key={item.key}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => setMode(item.key)}
                    className={`flex h-11 items-center justify-center gap-1.5 rounded-lg text-[11px] font-medium transition-colors sm:h-10 ${
                      active
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>
            <div className="p-3">
              {mode === "camera" ? (
                <MeterCamera
                  onCapture={(blob, ocrBlob, fullBlob) => addPhoto(blob, "camera", ocrBlob, fullBlob)}
                  capturedCount={capturedCount}
                  dateFormat={patient.dateFormat}
                />
              ) : mode === "upload" ? (
                <div className="space-y-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={handleFiles}
                  />
                  <div className="flex min-h-44 flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-muted/20 px-5 py-8 text-center">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
                      <Images className="h-5 w-5" />
                    </span>
                    <p className="mt-3 text-[12px] leading-5 text-muted-foreground">{t("uploadHint")}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-4"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Images />
                      {t("choosePhotos")}
                    </Button>
                  </div>
                  {cropQueue.length > 0 ? (
                    <p className="text-center text-[10px] text-muted-foreground">
                      {t("uploadCount", { count: cropQueue.length - cropIndex })}
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="flex min-h-44 flex-col items-center justify-center rounded-xl border border-border/70 bg-muted/20 px-5 py-8 text-center">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <ListPlus className="h-5 w-5" />
                  </span>
                  <p className="mt-3 max-w-xs text-[11px] leading-5 text-muted-foreground">
                    {t("manualNotice")}
                  </p>
                  <Button type="button" variant="outline" size="sm" className="mt-4" onClick={addManualRow}>
                    <ListPlus />
                    {t("addManualRow")}
                  </Button>
                </div>
              )}
            </div>
          </div>
          <div className="flex items-start gap-2 rounded-xl border border-border/65 bg-card/65 px-3.5 py-2.5 text-[10px] leading-5 text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
            <div>
              <p>{t("queueNote")}</p>
              <p className="mt-0.5 text-muted-foreground/75">{t("processHint")}</p>
            </div>
          </div>
          <div className="rounded-xl border border-border/65 bg-card/65 px-3.5 py-2.5 text-[10px] leading-5 text-muted-foreground">
            <p className="font-medium text-foreground">{t("duplicatesTitle")}</p>
            <p className="mt-0.5">{t("duplicatesDesc")}</p>
          </div>
        </div>

        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">{t("draftRows")}</h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                <span className="numeric">{drafts.length}</span>
                {processingCount > 0 ? (
                  <span className="inline-flex items-center gap-1 text-primary">
                    <Sparkles className="h-3 w-3" />
                    {t("processingCount", { count: processingCount })}
                  </span>
                ) : null}
                {exactCount > 0 ? (
                  <button
                    type="button"
                    onClick={skipAllExact}
                    className="rounded-md border border-border bg-card px-2 py-1 text-[9px] font-medium text-muted-foreground hover:text-foreground"
                  >
                    {t("skipAllExact")}
                  </button>
                ) : null}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {aiOfferCount > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={requestTryAiAll}
                  className="h-8 gap-1.5 text-[10px]"
                >
                  <Sparkles className="h-3 w-3" />
                  {t("aiTryAll")}
                </Button>
              ) : null}
              {processingCount > 0 ? (
                <Badge variant="secondary" className="gap-1.5">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
                  {t("processingCount", { count: processingCount })}
                </Badge>
              ) : null}
            </div>
          </div>

          {drafts.length === 0 ? (
            <div className="surface flex flex-col items-center px-5 py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
                <Camera className="h-5 w-5" />
              </span>
              <p className="mt-4 text-sm font-medium">{t("emptyDrafts")}</p>
              <p className="mt-1 max-w-sm text-[11px] leading-5 text-muted-foreground">
                {t("emptyDraftsHint")}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {drafts.map((draft, index) => (
                <BatchDraftRow
                  key={draft.id}
                  draft={draft}
                  index={index}
                  patient={patient}
                  unit={unit}
                  duplicate={duplicates.get(draft.id)}
                  issue={validateDraft(draft, unit, timeZone)}
                  showIssue={attemptedSave}
                  offline={!online}
                  onUpdate={(patch) => updateDraft(draft.id, patch)}
                  onRemove={() => removeDraft(draft.id)}
                  onRetry={() => retryDraft(draft.id)}
                  onTryOnline={() => retryDraft(draft.id)}
                  onTryAi={() => requestTryAi(draft.id)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="safe-bottom fixed inset-x-0 bottom-[var(--sukrify-kb-inset,0px)] z-30 border-t border-border/75 bg-background/95 px-4 py-3 backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex max-w-3xl items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-medium text-foreground">
              {t("draftRows")}: <span className="numeric">{drafts.length}</span>
            </p>
            <p className="text-[9px] text-muted-foreground">
              {processingCount > 0
                ? t("processingCount", { count: processingCount })
                : `${t("savedCount", { count: saveRows.length })} · ${t("skippedCount", {
                    count: drafts.length - saveRows.length,
                  })}`}
            </p>
          </div>
          <Button
            onClick={saveAll}
            disabled={saving || processingCount > 0 || saveRows.length === 0}
            className="min-w-[140px]"
          >
            {saving ? <Spinner /> : <Save />}
            {saving ? t("savingAll") : t("saveAll")}
          </Button>
        </div>
      </div>

      <ImageCropDialog
        file={cropItem?.blob ?? null}
        index={cropIndex}
        total={cropQueue.length}
        onConfirm={confirmCrop}
        onCancel={() => {
          setCropQueue([]);
          setCropIndex(0);
        }}
      />

      <OcrDiagnosticsPanel />

      <Dialog
        open={Boolean(aiTips)}
        onOpenChange={(open) => {
          if (!open) setAiTips(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("aiTipsTitle")}</DialogTitle>
            <DialogDescription>{t("aiTipsDesc")}</DialogDescription>
          </DialogHeader>
          <ul className="space-y-2">
            {[t("aiTip1"), t("aiTip2"), t("aiTip3")].map((tip) => (
              <li
                key={tip}
                className="flex items-start gap-2 rounded-xl border border-border/65 bg-muted/25 px-3 py-2 text-[11px] leading-5"
              >
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                {tip}
              </li>
            ))}
          </ul>
          <p className="text-[10px] leading-4 text-muted-foreground">{t("aiPrivacy")}</p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={retakeFromAiTips}>
              <Camera />
              {t("aiRetake")}
            </Button>
            <Button type="button" onClick={confirmAiTips}>
              <Sparkles />
              {aiTips?.scope === "all" ? t("aiTryAllConfirm") : t("aiTryThis")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(summary)}
        onOpenChange={(open) => {
          if (!open) setSummary(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("summaryTitle")}</DialogTitle>
            <DialogDescription>{t("summaryDesc")}</DialogDescription>
          </DialogHeader>
          {summary ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-status-inRange/20 bg-status-inRangeSoft/55 p-4 text-center">
                <p className="numeric text-2xl font-semibold text-status-inRange">{summary.saved}</p>
                <p className="mt-1 text-[10px] text-muted-foreground">
                  {t("savedCount", { count: summary.saved })}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-muted/35 p-4 text-center">
                <p className="numeric text-2xl font-semibold text-muted-foreground">{summary.skipped}</p>
                <p className="mt-1 text-[10px] text-muted-foreground">
                  {t("skippedCount", { count: summary.skipped })}
                </p>
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSummary(null)}>
              {t("addMore")}
            </Button>
            <Button
              onClick={() => {
                setSummary(null);
                navigateAfterOverlayCleanup(() => router.push(`/profile/${patient.id}`));
              }}
            >
              {t("goToProfile")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={leaveConfirmOpen}
        onOpenChange={setLeaveConfirmOpen}
        title={tCommon("discardChangesTitle")}
        description={tCommon("discardChangesDesc")}
        confirmLabel={tCommon("discardChangesConfirm")}
        cancelLabel={tCommon("keepEditing")}
        onConfirm={() => {
          setLeaveConfirmOpen(false);
          setDrafts([]);
          void clearBatchDrafts(patient.id);
          navigateAfterOverlayCleanup(() => router.push(`/profile/${patient.id}`));
        }}
      />
    </div>
  );
}
