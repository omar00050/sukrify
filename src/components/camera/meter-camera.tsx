"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Camera, CameraOff, LoaderCircle, RefreshCcw } from "lucide-react";
import { DEFAULT_CAMERA_CROP, canvasToBlob, type NormalizedRect } from "@/lib/ocr/canvas";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { CropOverlay } from "@/components/ocr/crop-overlay";
import { Spinner } from "@/components/ui/spinner";

type CameraStatus = "starting" | "ready" | "error" | "stopped";

export function MeterCamera({
  onCapture,
  capturedCount,
}: {
  onCapture: (blob: Blob) => void;
  capturedCount: number;
}) {
  const t = useTranslations("Batch");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>("starting");
  const [errorKind, setErrorKind] = useState<"permission" | "generic">("generic");
  const [videoSize, setVideoSize] = useState({ width: 4, height: 3 });
  const [crop, setCrop] = useState<NormalizedRect>(DEFAULT_CAMERA_CROP);
  const [capturing, setCapturing] = useState(false);
  const [flash, setFlash] = useState(false);

  function stopStream() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  async function startCamera() {
    setStatus("starting");
    setErrorKind("generic");
    stopStream();
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("error");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play().catch(() => undefined);
      if (video.videoWidth && video.videoHeight) {
        setVideoSize({ width: video.videoWidth, height: video.videoHeight });
      }
      setStatus("ready");
    } catch (error) {
      console.warn("[camera]", error);
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        setErrorKind("permission");
      }
      setStatus("error");
      stopStream();
    }
  }

  useEffect(() => {
    void startCamera();
    return () => {
      stopStream();
    };
    // The camera is intentionally started once when this screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function capture() {
    const video = videoRef.current;
    if (!video || status !== "ready" || capturing) return;
    const sourceWidth = video.videoWidth;
    const sourceHeight = video.videoHeight;
    if (!sourceWidth || !sourceHeight) return;
    setCapturing(true);
    try {
      const sx = Math.round(crop.x * sourceWidth);
      const sy = Math.round(crop.y * sourceHeight);
      const sw = Math.max(1, Math.round(crop.width * sourceWidth));
      const sh = Math.max(1, Math.round(crop.height * sourceHeight));
      const canvas = document.createElement("canvas");
      canvas.width = sw;
      canvas.height = sh;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas unavailable");
      context.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh);
      const blob = await canvasToBlob(canvas);
      setFlash(true);
      window.setTimeout(() => setFlash(false), 180);
      onCapture(blob);
    } catch {
      setStatus("error");
      setErrorKind("generic");
    } finally {
      setCapturing(false);
    }
  }

  function stopCamera() {
    stopStream();
    setStatus("stopped");
  }

  return (
    <div className="space-y-3">
      <div
        className="relative overflow-hidden rounded-2xl border border-border/80 bg-slate-950 shadow-sm"
        style={{ aspectRatio: `${videoSize.width} / ${videoSize.height}` }}
      >
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          className={cn(
            "h-full w-full object-cover transition-opacity",
            status === "ready" ? "opacity-100" : "opacity-0",
          )}
        />
        {status === "ready" ? (
          <>
            <CropOverlay
              rect={crop}
              onChange={setCrop}
              label={t("cropAria")}
              resizeLabel={t("adjustCrop")}
            />
            <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-center p-3">
              <span className="rounded-full bg-black/55 px-3 py-1.5 text-center text-[10px] font-medium leading-4 text-white backdrop-blur">
                {t("cropDesc")}
              </span>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
            {status === "starting" ? (
              <>
                <LoaderCircle className="h-6 w-6 animate-spin text-white/75" />
                <p className="text-xs text-white/70">{t("cameraStarting")}</p>
              </>
            ) : status === "stopped" ? (
              <>
                <Camera className="h-7 w-7 text-white/60" />
                <Button type="button" size="sm" variant="secondary" onClick={startCamera}>
                  <RefreshCcw />
                  {t("startCamera")}
                </Button>
              </>
            ) : (
              <>
                <CameraOff className="h-7 w-7 text-white/60" />
                <p className="max-w-xs text-xs leading-5 text-white/75">
                  {errorKind === "permission" ? t("cameraPermission") : t("cameraError")}
                </p>
                <Button type="button" size="sm" variant="secondary" onClick={startCamera}>
                  <RefreshCcw />
                  {t("startCamera")}
                </Button>
              </>
            )}
          </div>
        )}
        {flash ? <div className="pointer-events-none absolute inset-0 animate-pulse bg-white/80" /> : null}
      </div>

      <div className="flex items-center justify-center gap-3">
        <Button
          type="button"
          onClick={capture}
          disabled={status !== "ready" || capturing}
          size="lg"
          className="min-w-44 gap-2"
        >
          {capturing ? <Spinner /> : <Camera className="h-5 w-5" />}
          {capturedCount > 0 ? t("captureNext") : t("capture")}
        </Button>
        {status === "ready" ? (
          <Button type="button" variant="ghost" size="sm" onClick={stopCamera}>
            {t("stopCamera")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
