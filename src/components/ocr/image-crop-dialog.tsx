"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ImageOff, Pause, ScanLine } from "lucide-react";
import { toast } from "sonner";
import {
  cropImageBlob,
  type NormalizedRect,
} from "@/lib/ocr/canvas";
import { expandQuad, quadBounds, type Quad } from "@/lib/ocr/geometry";
import { LcdWorkerClient } from "@/lib/ocr/lcd-detector";
import {
  loadAutoDetectPreference,
  saveAutoDetectPreference,
} from "@/lib/ocr/auto-detect-preference";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { CropOverlay } from "@/components/ocr/crop-overlay";

const DEFAULT_CROP: NormalizedRect = { x: 0.1, y: 0.2, width: 0.8, height: 0.42 };

type DetectionState = "idle" | "detecting" | "detected" | "failed";

export function ImageCropDialog({
  file,
  index,
  total,
  onConfirm,
  onCancel,
}: {
  file: Blob | null;
  index: number;
  total: number;
  onConfirm: (blob: Blob, ocrBlob?: Blob, fullBlob?: Blob) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("Batch");
  const tCommon = useTranslations("Common");
  const [url, setUrl] = useState<string | null>(null);
  const [crop, setCrop] = useState<NormalizedRect>(DEFAULT_CROP);
  const [quad, setQuad] = useState<Quad | null>(null);
  const [manual, setManual] = useState(false);
  const [autoDetectEnabled, setAutoDetectEnabled] = useState(true);
  const [paused, setPaused] = useState(false);
  const [detection, setDetection] = useState<DetectionState>("idle");
  const [processing, setProcessing] = useState(false);
  const [imageError, setImageError] = useState(false);
  const detectorRef = useRef<LcdWorkerClient | null>(null);
  const runIdRef = useRef(0);
  const objectUrlRef = useRef<string | null>(null);

  function releaseObjectUrl() {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }

  useEffect(() => {
    if (!file) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    objectUrlRef.current = objectUrl;
    // The dialog component stays mounted between openings, so read the shared
    // preference each time a photo is selected.
    setAutoDetectEnabled(loadAutoDetectPreference(true));
    setUrl(objectUrl);
    setCrop(DEFAULT_CROP);
    setQuad(null);
    setManual(false);
    setPaused(false);
    setDetection("idle");
    setProcessing(false);
    setImageError(false);
    return () => {
      URL.revokeObjectURL(objectUrl);
      if (objectUrlRef.current === objectUrl) objectUrlRef.current = null;
    };
  }, [file]);

  useEffect(() => {
    return () => {
      detectorRef.current?.dispose();
      detectorRef.current = null;
    };
  }, []);

  async function autoDetect() {
    if (!file || processing) return;
    const run = ++runIdRef.current;
    setDetection("detecting");
    setManual(false);
    try {
      detectorRef.current ??= new LcdWorkerClient();
      const bitmap = await createImageBitmap(file);
      const result = await Promise.race([
        detectorRef.current.detectImage(bitmap),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
      ]);
      if (!result) {
        setQuad(null);
        setDetection("failed");
        setManual(true);
        return;
      }
      if (run !== runIdRef.current) return;
      if (result.corners) {
        setQuad(result.corners);
        setDetection("detected");
      } else {
        setQuad(null);
        setDetection("failed");
        setManual(true);
      }
    } catch {
      if (run !== runIdRef.current) return;
      setQuad(null);
      setDetection("failed");
      setManual(true);
    }
  }

  useEffect(() => {
    if (!file || imageError || !autoDetectEnabled || paused) return;
    void autoDetect();
    return () => {
      runIdRef.current += 1;
    };
    // Detection runs when enabled and not paused; the toggle and Resume drive the deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, imageError, autoDetectEnabled, paused]);

  function toggleAutoDetect() {
    const next = !autoDetectEnabled;
    setAutoDetectEnabled(next);
    saveAutoDetectPreference(next);
    setPaused(false);
    if (!next) {
      runIdRef.current += 1;
      setDetection("idle");
    }
  }

  const statusLabel = !autoDetectEnabled
    ? t("autoDetectOff")
    : paused
      ? t("autoDetectPaused")
      : detection === "detecting"
        ? t("preparingReader")
        : detection === "detected"
          ? t("screenDetected")
          : detection === "failed"
            ? t("screenNotDetected")
            : t("autoDetect");
  const statusTone = !autoDetectEnabled
    ? "border-border/70 bg-muted/40 text-muted-foreground"
    : paused
      ? "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200"
      : detection === "detected"
        ? "border-status-inRange/25 bg-status-inRangeSoft/60 text-status-inRange"
        : detection === "failed"
          ? "border-status-high/25 bg-status-highSoft/60 text-status-high"
          : "border-border/70 bg-muted/40 text-muted-foreground";

  async function confirm(useFullImage = false) {
    if (!file) return;
    setProcessing(true);
    try {
      if (useFullImage) {
        const result = await cropImageBlob(file, { x: 0, y: 0, width: 1, height: 1 });
        onConfirm(result.blob, undefined, file);
        return;
      }
      if (quad && detectorRef.current && !manual) {
        try {
          const bitmap = await createImageBitmap(file);
          const warped = await detectorRef.current.warpImage(bitmap, quad, 1000);
          onConfirm(warped.blob, warped.ocrBlob, file);
          return;
        } catch {
          const result = await cropImageBlob(file, quadBounds(expandQuad(quad)));
          onConfirm(result.blob, undefined, file);
          return;
        }
      }
      if (quad) {
        try {
          const bitmap = await createImageBitmap(file);
          detectorRef.current ??= new LcdWorkerClient();
          const warped = await detectorRef.current.warpImage(bitmap, quad, 1000);
          onConfirm(warped.blob, warped.ocrBlob, file);
          return;
        } catch {
          const result = await cropImageBlob(file, quadBounds(expandQuad(quad)));
          onConfirm(result.blob, undefined, file);
          return;
        }
      }
      const result = await cropImageBlob(file, crop);
      onConfirm(result.blob, undefined, file);
    } catch {
      toast.error(t("imageError"));
    } finally {
      setProcessing(false);
    }
  }

  return (
    <Dialog
      open={Boolean(file)}
      onOpenChange={(open) => {
        if (!open && !processing) onCancel();
      }}
    >
      <DialogContent className="sm:max-w-2xl" guarded={processing}>
        <DialogHeader>
          <DialogTitle>{t("cropTitle")}</DialogTitle>
          <DialogDescription>
            {t("cropDesc")}{" "}
            <span className="numeric text-foreground">
              {index + 1} / {total}
            </span>
          </DialogDescription>
        </DialogHeader>

        {imageError ? (
          <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-xl bg-muted/40 text-muted-foreground">
            <ImageOff className="h-6 w-6" />
            <p className="text-xs">{t("imageError")}</p>
          </div>
        ) : url ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium ${statusTone}`}
              >
                {detection === "detecting" && autoDetectEnabled && !paused ? (
                  <Spinner />
                ) : paused ? (
                  <Pause className="h-3 w-3" />
                ) : (
                  <ScanLine className="h-3 w-3" />
                )}
                {statusLabel}
              </span>
              <div className="flex items-center gap-1.5">
                {autoDetectEnabled && paused ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPaused(false)}
                    className="h-8 gap-1 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-900 dark:text-amber-200"
                  >
                    <Pause className="h-3.5 w-3.5" />
                    {t("autoDetectPaused")}
                    <span className="underline">{t("autoDetectResume")}</span>
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant={autoDetectEnabled ? "default" : "outline"}
                  size="sm"
                  onClick={toggleAutoDetect}
                  disabled={processing}
                  aria-pressed={autoDetectEnabled}
                  className="h-8 text-[10px]"
                >
                  <ScanLine className={`h-3.5 w-3.5 ${autoDetectEnabled ? "" : "opacity-50"}`} />
                  {autoDetectEnabled ? t("autoDetectOn") : t("autoDetectOff")}
                </Button>
              </div>
            </div>
            <div className="mx-auto w-fit max-w-full overflow-hidden rounded-xl bg-black">
              <div className="relative w-fit max-w-full">
                <img
                  src={url}
                  alt=""
                  className="block max-h-[52dvh] max-w-full object-contain"
                  onLoad={releaseObjectUrl}
                  onError={() => {
                    releaseObjectUrl();
                    setImageError(true);
                  }}
                />
                <CropOverlay
                  rect={crop}
                  onChange={(next) => {
                    setCrop(next);
                    setManual(true);
                    if (autoDetectEnabled) setPaused(true);
                  }}
                  quad={quad}
                  onQuadChange={
                    quad
                      ? (next) => {
                          setQuad(next);
                          setManual(true);
                          if (autoDetectEnabled) setPaused(true);
                        }
                      : undefined
                  }
                  label={t("cropAria")}
                  resizeLabel={t("adjustCrop")}
                  moveLabel={t("moveCrop")}
                  disabled={processing}
                />
              </div>
            </div>
          </>
        ) : (
          <div className="flex h-64 items-center justify-center">
            <Spinner label={tCommon("loading")} />
          </div>
        )}

        <DialogFooter className="sm:justify-between">
          <Button variant="ghost" onClick={onCancel} disabled={processing}>
            {tCommon("cancel")}
          </Button>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button
              variant="outline"
              onClick={() => void confirm(true)}
              disabled={processing || imageError || !url}
            >
              {t("useFullImage")}
            </Button>
            <Button
              onClick={() => void confirm(false)}
              disabled={
                processing ||
                imageError ||
                !url ||
                detection === "detecting"
              }
            >
              {processing ? <Spinner /> : null}
              {t("useCrop")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
