"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Camera,
  CameraOff,
  Flashlight,
  FlashlightOff,
  LoaderCircle,
  Pause,
  RefreshCcw,
  ScanLine,
  SwitchCamera,
  ZoomIn,
} from "lucide-react";
import { toast } from "sonner";
import { DEFAULT_CAMERA_CROP, canvasToBlob, clampRect, type NormalizedRect } from "@/lib/ocr/canvas";
import { computeObjectFitRect, expandQuad, quadBounds, type Quad } from "@/lib/ocr/geometry";
import { LcdWorkerClient, type LcdFrameQuality } from "@/lib/ocr/lcd-detector";
import {
  decodeSevenSegmentFrame,
  disposeSevenSegmentWorker,
  warmupSevenSegment,
} from "@/lib/ocr/seven-segment-reader";
import { requestServerDecode } from "@/lib/ocr/server-decode";
import { classifyDigitCells } from "@/lib/ocr/digit-model/browser";
import type { DigitModelStatus } from "@/lib/ocr/digit-model/shared";
import { recordOcrDiagnostic } from "@/lib/ocr/diagnostics";
import {
  AUTO_CAPTURE,
  decideAutoCapture,
  normalizeCaptureValue,
  quadsWithin,
  type RecentDecode,
} from "@/lib/ocr/live/auto-capture";
import { parseMeterValue } from "@/lib/ocr/meter-parser";
import {
  loadAutoDetectPreference,
  saveAutoDetectPreference,
} from "@/lib/ocr/auto-detect-preference";
import {
  DECODE_MIN_INTERVAL_MS,
  LIVE_TICK_MS,
  STABLE_DECODE_MAX_INTERVAL_MS,
  TOP_ROW_MIN_INTERVAL_MS,
  nextDecodeInterval,
} from "@/lib/ocr/live/pacing";
import { parseMeterTime } from "@/lib/ocr/meter-parser";
import { LiveReader, type LiveSnapshot } from "@/lib/ocr/live/reader";
import type { GrayFrame } from "@/lib/ocr/live/fusion";
import type { LiveGuidance, QualityGateResult } from "@/lib/ocr/live/quality";
import { BurstSelector } from "@/lib/ocr/live/burst";
import { measureCapturedCrop, type PhotoCaptureHandle } from "@/lib/ocr/live/capture";
import {
  loadCameraCrop,
  loadSavedCameraId,
  saveCameraCrop,
  saveCameraId,
} from "@/lib/ocr/camera-storage";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { CropOverlay } from "@/components/ocr/crop-overlay";
import { Spinner } from "@/components/ui/spinner";
import type { DateFormat } from "@/types/domain";

type CameraStatus = "starting" | "ready" | "error" | "stopped";
type TrackingStatus = "idle" | "searching" | "locked";
type LiveReading = {
  signature: string;
  text: string;
  valueText: string;
  dateText: string;
  timeText: string;
  valueConfident: boolean;
  dateConfident: boolean;
  timeConfident: boolean;
  confidence: number;
  low: boolean;
};

const LIVE_FRAME_MAX_WIDTH = 720;
const LIVE_DETECT_WIDTH = 480;
const LIVE_WARP_WIDTH = 720;
const HIGH_RES = {
  width: { ideal: 3840 },
  height: { ideal: 2160 },
} as const;
const SAFE_RES = {
  width: { ideal: 1920 },
  height: { ideal: 1080 },
} as const;
const LOW_RES = {
  width: { ideal: 1280 },
  height: { ideal: 720 },
} as const;

const AUTO_CAPTURE_TRACK_LOST_MS = 500;
const BURST_MAX_FRAMES = 5;
const BURST_WINDOW_MS = 400;
const BURST_INTERVAL_MS = 80;
const BLURRY_WAIT_MS = 1400;
const READING_FEEDBACK_TIMEOUT_MS = 12_000;

interface CapturePayload {
  blob: Blob;
  ocrBlob: Blob;
  fullBlob?: Blob;
  quality: { sharpness: number; glare: number };
}

function quadsDiffer(previous: Quad | null, next: Quad): boolean {
  if (!previous) return true;
  return previous.some((point, index) => {
    const other = next[index]!;
    return Math.abs(point.x - other.x) > 0.002 || Math.abs(point.y - other.y) > 0.002;
  });
}

function prefersHighResolution(): boolean {
  if (typeof navigator === "undefined") return false;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (memory != null && memory < 6) return false;
  return cores >= 6;
}

function formatClockLabel(
  time: { hour: number; minute: number; hasMeridiem: boolean } | null | undefined,
  meridiem: "AM" | "PM" | null | undefined,
  raw: string,
): string {
  if (time) {
    const suffix = meridiem ?? (time.hasMeridiem ? raw.match(/(AM|PM)/i)?.[1]?.toUpperCase() : null);
    if (suffix === "AM" || suffix === "PM") {
      const hour = time.hour % 12 || 12;
      return `${hour}:${String(time.minute).padStart(2, "0")} ${suffix}`;
    }
    return `${time.hour}:${String(time.minute).padStart(2, "0")}`;
  }
  const digits = raw.replace(/\D/g, "");
  const suffix = raw.match(/(AM|PM)/i)?.[1]?.toUpperCase();
  if (digits.length === 4) {
    return `${Number(digits.slice(0, 2))}:${digits.slice(2)}${suffix ? ` ${suffix}` : ""}`;
  }
  if (digits.length === 3) {
    return `${Number(digits.slice(0, 1))}:${digits.slice(1)}${suffix ? ` ${suffix}` : ""}`;
  }
  return raw;
}

function formatReadingLabel(
  value: number | null,
  special: string | null,
  dateRaw: string,
  timeRaw: string,
  time?: { hour: number; minute: number; hasMeridiem: boolean } | null,
  meridiem?: "AM" | "PM" | null,
): string {
  const valueLabel = special ?? (value == null ? "" : String(value));
  const date =
    /^\d{4}$/.test(dateRaw) ? `${dateRaw.slice(0, 2)}-${dateRaw.slice(2)}` : dateRaw;
  const clock = formatClockLabel(time, meridiem, timeRaw);
  return [valueLabel, date, clock].filter(Boolean).join(" · ");
}

function readingFromSnapshot(snapshot: LiveSnapshot): LiveReading | null {
  const valueRaw = snapshot.value.raw.trim();
  const special = valueRaw === "HI" || valueRaw === "LO" ? valueRaw : null;
  let valueText = "";
  if (special) {
    valueText = special;
  } else if (valueRaw) {
    const numeric = Number(valueRaw);
    valueText = Number.isFinite(numeric) ? String(numeric) : valueRaw;
  }
  const dateText = /^\d{4}$/.test(snapshot.date.raw)
    ? `${snapshot.date.raw.slice(0, 2)}-${snapshot.date.raw.slice(2)}`
    : "";
  const meridiem = snapshot.time.meridiem;
  const parsedTime = snapshot.time.raw
    ? parseMeterTime(`${snapshot.time.raw}${meridiem ? ` ${meridiem}` : ""}`)
    : null;
  const timeText = snapshot.time.raw
    ? parsedTime
      ? formatClockLabel(parsedTime, meridiem, snapshot.time.raw)
      : meridiem
        ? `${snapshot.time.raw} ${meridiem}`
        : snapshot.time.raw
    : "";
  if (!valueText && !dateText && !timeText) return null;
  const valueConfident = snapshot.value.locked;
  const dateConfident = snapshot.date.locked;
  const timeConfident = snapshot.time.locked;
  const parts = [valueText, dateText, timeText].filter(Boolean);
  return {
    signature: parts.join("|"),
    text: parts.join(" · "),
    valueText,
    dateText,
    timeText,
    valueConfident,
    dateConfident,
    timeConfident,
    confidence: snapshot.value.confidence,
    low: !(valueConfident && dateConfident && timeConfident),
  };
}

export function MeterCamera({
  onCapture,
  capturedCount,
  dateFormat,
}: {
  onCapture: (blob: Blob, ocrBlob?: Blob, fullBlob?: Blob) => PhotoCaptureHandle | void;
  capturedCount: number;
  dateFormat: DateFormat;
}) {
  const t = useTranslations("Batch");
  const videoRef = useRef<HTMLVideoElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<LcdWorkerClient | null>(null);
  const readerRef = useRef<LiveReader>(new LiveReader());
  const decodeLatencyRef = useRef(0);
  const decodeIntervalRef = useRef(DECODE_MIN_INTERVAL_MS);
  const liveLogRef = useRef({ value: false, date: false });
  const lastCapturedValueRef = useRef<string | null>(null);
  const recentDecodesRef = useRef<RecentDecode[]>([]);
  const stableSinceRef = useRef(0);
  const lastGuideRef = useRef<LiveGuidance | null>(null);
  const lastReadingSignatureRef = useRef<string | null>(null);
  const lastQualityBucketRef = useRef(-1);
  const lastFrameQualityRef = useRef<LcdFrameQuality | null>(null);
  const lastQualityAtRef = useRef(0);
  const lastGateRef = useRef<QualityGateResult | null>(null);
  const lostTrackingAtRef = useRef<number | null>(null);
  const lostSinceCaptureRef = useRef(false);
  const capturedQuadRef = useRef<Quad | null>(null);
  const captureSessionRef = useRef(0);
  const captureSessionSeqRef = useRef(0);
  const readingHandleRef = useRef<PhotoCaptureHandle | null>(null);
  const readingTimeoutRef = useRef(0);

  function resetLiveReader() {
    readerRef.current.reset(performance.now());
    liveLogRef.current = { value: false, date: false };
    recentDecodesRef.current = [];
    stableSinceRef.current = 0;
    lastReadingSignatureRef.current = null;
  }

  const lastAutoAtRef = useRef(0);
  const lowStreakRef = useRef(0);
  const cameraStartTokenRef = useRef(0);
  const audioContextRef = useRef<AudioContext | null>(null);
  const manualOverrideRef = useRef(false);
  const detectedQuadRef = useRef<Quad | null>(null);
  const resolutionStageRef = useRef(0);

  const [status, setStatus] = useState<CameraStatus>("starting");
  const [errorKind, setErrorKind] = useState<"permission" | "generic">("generic");
  const [videoSize, setVideoSize] = useState({ width: 4, height: 3 });
  const [contentRect, setContentRect] = useState({ x: 0, y: 0, width: 0, height: 0 });
  const [crop, setCrop] = useState<NormalizedRect>(DEFAULT_CAMERA_CROP);
  const [manualOverride, setManualOverride] = useState(false);
  const [manualQuad, setManualQuad] = useState<Quad | null>(null);
  const [detectedQuad, setDetectedQuad] = useState<Quad | null>(null);
  const [trackingStatus, setTrackingStatus] = useState<TrackingStatus>("idle");
  const [detectorFps, setDetectorFps] = useState(0);
  const [detectorLoading, setDetectorLoading] = useState(false);
  const [detectorFailed, setDetectorFailed] = useState(false);
  const [detectorReloadKey, setDetectorReloadKey] = useState(0);
  const [autoDetect, setAutoDetect] = useState(true);
  const [autoPaused, setAutoPaused] = useState(false);
  const [liveReading, setLiveReading] = useState<LiveReading | null>(null);
  const [liveGuidance, setLiveGuidance] = useState<LiveGuidance>("searching");
  const [liveQuality, setLiveQuality] = useState(0);
  const [showTip, setShowTip] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [readingPending, setReadingPending] = useState(false);
  const [flash, setFlash] = useState(false);
  const [mirrored, setMirrored] = useState(false);
  const [cameraId, setCameraId] = useState<string | null>(null);
  const [cameraLabel, setCameraLabel] = useState("");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoom, setZoom] = useState<{
    min: number;
    max: number;
    step: number;
    value: number;
  } | null>(null);

  useEffect(() => {
    manualOverrideRef.current = manualOverride;
  }, [manualOverride]);

  const [tabVisible, setTabVisible] = useState(true);

  useEffect(() => {
    // Pause the frame loop (and camera frames) while the tab is hidden; the
    // loop effect below restarts it automatically when the tab is visible.
    const sync = () => {
      const visible = document.visibilityState !== "hidden";
      setTabVisible(visible);
      const track = streamRef.current?.getVideoTracks()[0];
      if (track) track.enabled = visible;
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  useEffect(() => {
    setAutoDetect(loadAutoDetectPreference(true));
  }, []);

  useEffect(() => {
    if (!cameraId) return;
    const timer = window.setTimeout(() => saveCameraCrop(cameraId, crop), 300);
    return () => window.clearTimeout(timer);
  }, [crop, cameraId]);

  useEffect(() => {
    const element = previewRef.current;
    if (!element) return;
    const update = () => {
      const bounds = element.getBoundingClientRect();
      setContentRect(
        computeObjectFitRect({
          containerWidth: bounds.width,
          containerHeight: bounds.height,
          mediaWidth: videoSize.width,
          mediaHeight: videoSize.height,
          fit: "cover",
        }),
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [videoSize]);

  function stopStream() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  function videoTrack() {
    return streamRef.current?.getVideoTracks()[0] ?? null;
  }

  async function readCapabilities(track: MediaStreamTrack) {
    const capabilities = track.getCapabilities?.() as
      | (MediaTrackCapabilities & {
          torch?: boolean;
          zoom?: { min?: number; max?: number; step?: number };
        })
      | undefined;
    setTorchSupported(Boolean(capabilities?.torch));
    setTorchOn(false);
    const settings = track.getSettings() as MediaTrackSettings & { zoom?: number };
    const zoomCaps = capabilities?.zoom;
    if (
      zoomCaps &&
      typeof zoomCaps.min === "number" &&
      typeof zoomCaps.max === "number" &&
      zoomCaps.max > zoomCaps.min
    ) {
      setZoom({
        min: zoomCaps.min,
        max: zoomCaps.max,
        step: zoomCaps.step || 0.1,
        value: typeof settings.zoom === "number" ? settings.zoom : zoomCaps.min,
      });
    } else {
      setZoom(null);
    }
    try {
      await track.applyConstraints({
        advanced: [{ focusMode: "continuous" }],
      } as unknown as MediaTrackConstraints);
    } catch {
      // Continuous focus is not available on every browser/camera.
    }
  }

  async function enumerateCameras(activeId: string | null) {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const cameras = all.filter((device) => device.kind === "videoinput");
      setDevices(cameras);
      const active = cameras.find((device) => device.deviceId === activeId);
      setCameraLabel(active?.label || "");
    } catch {
      setDevices([]);
    }
  }

  async function startCamera(preferredDeviceId?: string | null) {
    const token = ++cameraStartTokenRef.current;
    captureSessionSeqRef.current += 1;
    captureSessionRef.current = 0;
    readingHandleRef.current = null;
    window.clearTimeout(readingTimeoutRef.current);
    capturedQuadRef.current = null;
    lostSinceCaptureRef.current = false;
    recentDecodesRef.current = [];
    stableSinceRef.current = 0;
    lastCapturedValueRef.current = null;
    setReadingPending(false);
    setCapturing(false);
    setStatus("starting");
    setErrorKind("generic");
    setDetectorFailed(false);
    setLiveReading(null);
    setShowTip(false);
    setTrackingStatus("idle");
    setManualOverride(false);
    setManualQuad(null);
    setDetectedQuad(null);
    detectedQuadRef.current = null;
    resolutionStageRef.current = 0;
    resetLiveReader();
    stopStream();
    // Start the detector and decoder workers as soon as the camera screen
    // opens so their first-message init overlaps with the stream startup.
    if (!detectorRef.current) {
      detectorRef.current = new LcdWorkerClient();
      void detectorRef.current.warmup();
    }
    void warmupSevenSegment();

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("error");
        return;
      }
      let stream: MediaStream | null = null;
      const resolutions = prefersHighResolution()
        ? [HIGH_RES, SAFE_RES, LOW_RES]
        : [SAFE_RES, LOW_RES];
      for (const resolution of resolutions) {
        if (preferredDeviceId) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: false,
              video: { ...resolution, deviceId: { exact: preferredDeviceId } },
            });
            break;
          } catch {
            stream = null;
          }
        }
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { ...resolution, facingMode: { ideal: "environment" } },
          });
          break;
        } catch {
          stream = null;
        }
      }
      if (!stream) {
        setStatus("error");
        return;
      }
      if (token !== cameraStartTokenRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play().catch(() => undefined);
      if (video.videoWidth && video.videoHeight) {
        setVideoSize({ width: video.videoWidth, height: video.videoHeight });
      }
      const track = stream.getVideoTracks()[0];
      if (track) {
        await readCapabilities(track);
        const settings = track.getSettings() as MediaTrackSettings & {
          deviceId?: string;
        };
        const actualId = settings.deviceId || preferredDeviceId || null;
        const label =
          devices.find((device) => device.deviceId === actualId)?.label ?? "";
        setCameraId(actualId);
        saveCameraId(actualId);
        const front =
          settings.facingMode === "user" || /front|facetime|user/i.test(label);
        setMirrored(front);
        const savedCrop = loadCameraCrop(actualId || "default");
        setCrop(savedCrop);
        await enumerateCameras(actualId);
      }
      setStatus("ready");
    } catch (error) {
      if (token !== cameraStartTokenRef.current) return;
      console.warn("[camera]", error);
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        setErrorKind("permission");
      }
      setStatus("error");
      stopStream();
    }
  }

  useEffect(() => {
    void startCamera(loadSavedCameraId());
    return () => {
      cameraStartTokenRef.current += 1;
      captureSessionSeqRef.current += 1;
      captureSessionRef.current = 0;
      readingHandleRef.current = null;
      window.clearTimeout(readingTimeoutRef.current);
      stopStream();
      detectorRef.current?.dispose();
      detectorRef.current = null;
      disposeSevenSegmentWorker();
      void audioContextRef.current?.close();
    };
    // The camera is intentionally started once when this screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function switchCamera() {
    let list = devices;
    if (list.length === 0) {
      try {
        const all = await navigator.mediaDevices.enumerateDevices();
        list = all.filter((device) => device.kind === "videoinput");
        setDevices(list);
      } catch {
        list = [];
      }
    }
    if (list.length === 0) {
      toast.error(t("cameraError"));
      return;
    }
    const currentIndex = list.findIndex((device) => device.deviceId === cameraId);
    const next = list[(currentIndex + 1 + list.length) % list.length]!;
    saveCameraId(next.deviceId);
    await startCamera(next.deviceId);
  }

  async function toggleTorch() {
    const track = videoTrack();
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ torch: !torchOn }],
      } as unknown as MediaTrackConstraints);
      setTorchOn((value) => !value);
    } catch {
      setTorchSupported(false);
    }
  }

  async function applyZoom(value: number) {
    const track = videoTrack();
    if (!track || !zoom) return;
    setZoom({ ...zoom, value });
    try {
      await track.applyConstraints({
        advanced: [{ zoom: value }],
      } as unknown as MediaTrackConstraints);
    } catch {
      // Ignore unsupported zoom changes.
    }
  }

  function playCaptureFeedback() {
    navigator.vibrate?.([35, 45, 35]);
    try {
      audioContextRef.current ??= new AudioContext();
      const context = audioContextRef.current;
      if (context.state === "suspended") void context.resume();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.05, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.08);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.08);
    } catch {
      // Sound feedback is optional.
    }
  }

  async function tryTakePhotoBitmap(): Promise<ImageBitmap | null> {
    const video = videoRef.current;
    const track = videoTrack();
    const ImageCaptureCtor = (
      window as unknown as {
        ImageCapture?: new (track: MediaStreamTrack) => {
          grabFrame: () => Promise<ImageBitmap>;
          takePhoto?: () => Promise<Blob>;
        };
      }
    ).ImageCapture;
    if (!ImageCaptureCtor || !track) return null;
    const capture = new ImageCaptureCtor(track);
    if (typeof capture.takePhoto !== "function") return null;
    try {
      const blob = await capture.takePhoto();
      const bitmap = await createImageBitmap(blob);
      const videoAspect =
        video && video.videoWidth > 0 ? video.videoWidth / video.videoHeight : 0;
      const photoAspect = bitmap.width / bitmap.height;
      if (videoAspect === 0 || Math.abs(photoAspect - videoAspect) / videoAspect <= 0.08) {
        return bitmap;
      }
      bitmap.close();
    } catch {
      // takePhoto isn't supported everywhere; use the live frame.
    }
    return null;
  }

  async function videoFrameBitmap(): Promise<ImageBitmap> {
    const video = videoRef.current;
    if (!video || !video.videoWidth) throw new Error("Video unavailable");
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable");
    context.drawImage(video, 0, 0);
    return createImageBitmap(canvas);
  }

  async function fullStillBitmap(): Promise<ImageBitmap> {
    const photo = await tryTakePhotoBitmap();
    if (photo) return photo;
    const track = videoTrack();
    const ImageCaptureCtor = (
      window as unknown as {
        ImageCapture?: new (track: MediaStreamTrack) => {
          grabFrame: () => Promise<ImageBitmap>;
        };
      }
    ).ImageCapture;
    if (ImageCaptureCtor && track) {
      try {
        return await new ImageCaptureCtor(track).grabFrame();
      } catch {
        // Fall back to drawing the native video frame.
      }
    }
    return videoFrameBitmap();
  }

  async function fullImageBlob(bitmap: ImageBitmap, maxSide = 1280): Promise<Blob> {
    const longest = Math.max(bitmap.width, bitmap.height);
    const scale = longest > maxSide ? maxSide / longest : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvas unavailable");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    return canvasToBlob(canvas);
  }

  async function cropBitmap(
    bitmap: ImageBitmap,
    rect: NormalizedRect,
  ): Promise<Blob> {
    const safe = clampRect(rect);
    const sx = Math.round(safe.x * bitmap.width);
    const sy = Math.round(safe.y * bitmap.height);
    const sw = Math.max(1, Math.round(safe.width * bitmap.width));
    const sh = Math.max(1, Math.round(safe.height * bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = sw;
    canvas.height = sh;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable");
    context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
    bitmap.close();
    return canvasToBlob(canvas);
  }

  function deliverCapture(payload: CapturePayload): PhotoCaptureHandle | null {
    setFlash(true);
    window.setTimeout(() => setFlash(false), 180);
    playCaptureFeedback();
    const handle = onCapture(payload.blob, payload.ocrBlob, payload.fullBlob) ?? null;
    readingHandleRef.current = handle;
    setReadingPending(true);
    window.clearTimeout(readingTimeoutRef.current);
    readingTimeoutRef.current = window.setTimeout(
      () => setReadingPending(false),
      READING_FEEDBACK_TIMEOUT_MS,
    );
    handle?.whenSettled(() => {
      if (readingHandleRef.current !== handle) return;
      window.clearTimeout(readingTimeoutRef.current);
      setReadingPending(false);
    });
    return handle;
  }

  async function captureBurstFrame(quad: Quad): Promise<CapturePayload | null> {
    try {
      // Always crop from the video frame: the detected quad is measured on
      // that same frame. `takePhoto` has a different field of view on many
      // Android devices, which silently produced crops of the wrong area.
      const bitmap = await videoFrameBitmap();
      const detector = detectorRef.current;
      let blob: Blob;
      let ocrBlob: Blob;
      let quality: { sharpness: number; glare: number } | null = null;
      if (detector) {
        const warped = await detector.warpImage(bitmap, quad, 1000);
        blob = warped.blob;
        ocrBlob = warped.ocrBlob;
        quality = warped.quality ?? null;
      } else {
        blob = await cropBitmap(bitmap, quadBounds(quad));
        ocrBlob = blob;
      }
      quality ??= await measureCapturedCrop(ocrBlob ?? blob);
      return {
        blob,
        ocrBlob,
        quality: quality ?? { sharpness: 0, glare: 1 },
      };
    } catch {
      return null;
    }
  }

  async function burstFullBlob(): Promise<Blob | undefined> {
    // One full-frame fallback per burst (server full decode), not per frame.
    try {
      const photo = await tryTakePhotoBitmap();
      if (photo) {
        const blob = await fullImageBlob(photo);
        photo.close();
        return blob;
      }
    } catch {
      // Fall back to the video frame.
    }
    try {
      const frame = await videoFrameBitmap();
      const blob = await fullImageBlob(frame);
      frame.close();
      return blob;
    } catch {
      return undefined;
    }
  }

  async function runBurst(quad: Quad, sessionId: number) {
    const gateFloor = lastGateRef.current?.thresholds.sharpness ?? 10;
    // Burst crops are perspective-warped from a fresh raw frame with the
    // previous frame's quad, so they measure lower than the live warp the
    // gate learned its threshold on (same scene: ~140 vs ~186). The margin
    // lets a readable crop go out on the first burst frame instead of waiting
    // out the blurry window; genuinely blurred frames stay far below it.
    const threshold = Math.max(10, Math.round(gateFloor * 0.7));
    const selector = new BurstSelector({
      maxFrames: BURST_MAX_FRAMES,
      windowMs: BURST_WINDOW_MS,
      minSharpness: threshold,
      sharpEnough: Math.round(threshold * 1.5),
      glareMax: 0.1,
      improvement: 1.15,
    });
    let bestPayload: CapturePayload | null = null;
    let handle: PhotoCaptureHandle | null = null;
    let sent = false;
    let sharedFullBlob: Blob | undefined;
    void burstFullBlob().then((blob) => {
      sharedFullBlob = blob;
    });
    const startedAt = performance.now();
    while (captureSessionSeqRef.current === sessionId) {
      const elapsed = performance.now() - startedAt;
      if (elapsed > BLURRY_WAIT_MS) break;
      const frameStarted = performance.now();
      const frame = await captureBurstFrame(quad);
      if (captureSessionSeqRef.current !== sessionId) return;
      if (frame) {
        const update = selector.add({
          at: performance.now() - startedAt,
          sharpness: frame.quality.sharpness,
          glare: frame.quality.glare,
        });
        if (update.selected) bestPayload = frame;
        if (update.firstGood) {
          sent = true;
          handle = deliverCapture({ ...frame, fullBlob: sharedFullBlob });
        } else if (update.selected && sent && bestPayload) {
          handle?.replace(bestPayload.blob, bestPayload.ocrBlob, sharedFullBlob);
        }
        const burstComplete =
          selector.state.samples >= BURST_MAX_FRAMES || elapsed >= BURST_WINDOW_MS;
        // A good crop is used immediately; keep the 3-5 frame burst going for a
        // clearly sharper one, and keep waiting only while everything is blurry.
        if (selector.state.bestGood && (burstComplete || update.done)) break;
      }
      const wait = BURST_INTERVAL_MS - (performance.now() - frameStarted);
      if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
    }
    if (!sent && bestPayload && captureSessionSeqRef.current === sessionId) {
      deliverCapture({ ...bestPayload, fullBlob: sharedFullBlob });
    }
  }

  async function startAutoCapture(quad: Quad) {
    const sessionId = ++captureSessionSeqRef.current;
    captureSessionRef.current = sessionId;
    lastAutoAtRef.current = Date.now();
    capturedQuadRef.current = quad;
    lostSinceCaptureRef.current = false;
    resetLiveReader();
    setLiveReading(null);
    setLiveGuidance("searching");
    setCapturing(true);
    try {
      await runBurst(quad, sessionId);
    } catch {
      // Burst failures fall back to the manual capture button.
    } finally {
      if (captureSessionSeqRef.current === sessionId) {
        captureSessionRef.current = 0;
        setCapturing(false);
        lastAutoAtRef.current = Date.now();
      }
    }
  }

  function maybeAutoCapture() {
    if (captureSessionRef.current !== 0) return;
    if (manualOverrideRef.current || status !== "ready") return;
    const quad = detectedQuadRef.current;
    // The reader only locks a value after three stable votes; reuse that
    // agreement immediately instead of waiting for extra decode cycles.
    const snapshot = readerRef.current.snapshot();
    let lockedValue: string | null = null;
    if (snapshot.value.locked) {
      const parsed = parseMeterValue(snapshot.value.raw);
      lockedValue = normalizeCaptureValue(parsed.value, parsed.special);
    }
    const now = performance.now();
    const qualityAge = now - lastQualityAtRef.current;
    const quality =
      lastQualityAtRef.current > 0 && qualityAge <= AUTO_CAPTURE.qualityMaxAgeMs
        ? lastFrameQualityRef.current
        : null;
    const decision = decideAutoCapture({
      now,
      quad,
      stableForMs: stableSinceRef.current ? now - stableSinceRef.current : 0,
      quality,
      sharpnessFloor: lastGateRef.current?.thresholds.sharpness ?? 0,
      decodes: recentDecodesRef.current,
      lockedValue,
      lastCapturedValue: lastCapturedValueRef.current,
      lastCapturedAt: lastAutoAtRef.current,
      sceneLeftSinceCapture: lostSinceCaptureRef.current,
    });
    if (!decision.capture || !quad) return;
    lastCapturedValueRef.current = decision.value;
    void startAutoCapture(quad);
  }

  async function captureFrame(corners?: Quad | null): Promise<boolean> {
    const video = videoRef.current;
    if (!video || status !== "ready" || capturing) return false;
    let success = false;
    setCapturing(true);
    try {
      const quad =
        corners ??
        (manualOverrideRef.current ? manualQuad : detectedQuad) ??
        null;
      let blob: Blob | null = null;
      let ocrBlob: Blob | null = null;
      let fullBlob: Blob | null = null;
      // The full frame (server fallback) may come from a still photo, but the
      // crop itself always comes from the same video frame the quad was
      // detected on (photo FOV can differ on Android).
      try {
        const still = await fullStillBitmap();
        fullBlob = await fullImageBlob(still);
        still.close();
      } catch {
        fullBlob = null;
      }
      if (quad) {
        const detector = detectorRef.current;
        const bitmap = await videoFrameBitmap();
        if (detector) {
          try {
            const warped = await detector.warpImage(bitmap, quad, 1000);
            blob = warped.blob;
            ocrBlob = warped.ocrBlob;
          } catch {
            blob = null;
            bitmap.close();
          }
        } else {
          blob = await cropBitmap(bitmap, quadBounds(quad));
          ocrBlob = blob;
        }
        if (!blob) {
          const fallback = await videoFrameBitmap();
          blob = await cropBitmap(fallback, quadBounds(quad));
          ocrBlob = blob;
        }
      } else {
        const bitmap = await videoFrameBitmap();
        blob = await cropBitmap(bitmap, crop);
        ocrBlob = blob;
      }
      deliverCapture({
        blob,
        ocrBlob: ocrBlob ?? blob,
        fullBlob: fullBlob ?? undefined,
        quality: { sharpness: 0, glare: 0 },
      });
      resetLiveReader();
      setLiveReading(null);
      setLiveGuidance("searching");
      success = true;
    } catch {
      setStatus("error");
      setErrorKind("generic");
    } finally {
      setCapturing(false);
    }
    return success;
  }

  useEffect(() => {
    if (status !== "ready" || !autoDetect || autoPaused || !tabVisible) return;
    let cancelled = false;
    let inFlight = false;
    let decoding = false;
    let lastDecode = 0;
    let lastTopRowAt = 0;
    let lastFps = -1;
    let lastClassifierStatus: DigitModelStatus | null = null;
    let frameHandle = 0;
    let usedVideoCallback = false;
    let timer = 0;
    const stats = {
      frames: 0,
      dropped: 0,
      capture: 0,
      roundtrip: 0,
      draw: 0,
      detect: 0,
      track: 0,
      warp: 0,
      since: performance.now(),
    };
    const assistCanvas = document.createElement("canvas");
    let serverInFlight: AbortController | null = null;
    let lastServerAt = 0;
    const reader = readerRef.current;
    reader.reset(performance.now());
    liveLogRef.current = { value: false, date: false };

    function pushGuidance(guidance: LiveGuidance, score: number) {
      if (guidance !== lastGuideRef.current) {
        lastGuideRef.current = guidance;
        setLiveGuidance(guidance);
      }
      const bucket = Math.floor(performance.now() / 250);
      if (bucket !== lastQualityBucketRef.current) {
        lastQualityBucketRef.current = bucket;
        setLiveQuality(score);
      }
    }

    function publish(snapshot: LiveSnapshot): LiveReading | null {
      const reading = readingFromSnapshot(snapshot);
      // Fast-changing values are pushed to React only when they actually
      // change (or, for the quality bar, at most 4x per second) so the camera
      // UI does not re-render on every decoded frame.
      const signature = reading?.signature ?? "";
      if (signature !== lastReadingSignatureRef.current) {
        lastReadingSignatureRef.current = signature;
        setLiveReading(reading);
      }
      if (snapshot.guidance !== lastGuideRef.current) {
        lastGuideRef.current = snapshot.guidance;
        setLiveGuidance(snapshot.guidance);
      }
      const bucket = Math.floor(performance.now() / 250);
      if (bucket !== lastQualityBucketRef.current) {
        lastQualityBucketRef.current = bucket;
        setLiveQuality(snapshot.qualityScore);
      }
      if (!liveLogRef.current.value && snapshot.valueLockedInMs != null) {
        liveLogRef.current.value = true;
        navigator.vibrate?.(60);
        if (process.env.NODE_ENV === "development") {
          console.info(`[live-ocr] value locked in ${snapshot.valueLockedInMs} ms`);
        }
      }
      if (!liveLogRef.current.date && snapshot.dateTimeLockedInMs != null) {
        liveLogRef.current.date = true;
        if (process.env.NODE_ENV === "development") {
          console.info(`[live-ocr] date/time locked in ${snapshot.dateTimeLockedInMs} ms`);
        }
      }
      return reading;
    }

    async function decodeFrame(
      gray: GrayFrame,
      sharpness: number,
      kind: "full" | "top-row",
      fused: boolean,
    ) {
      if (decoding || cancelled) return;
      decoding = true;
      setLiveGuidance("reading");
      const started = performance.now();
      try {
        const { result } = await decodeSevenSegmentFrame(
          gray.data,
          gray.width,
          gray.height,
          { dateFormat, topRowOnly: kind === "top-row" },
        );
        let decodeEntry: RecentDecode | null = null;
        if (kind === "full") {
          // Auto-capture works from validated values only, never raw digit
          // boxes, so random LCD-like objects cannot trigger a shot.
          const value = normalizeCaptureValue(result.value, result.special);
          if (value) {
            decodeEntry = {
              at: performance.now(),
              value,
              confidence: result.valueConfidence,
              sharpness,
              classifier: null,
            };
            recentDecodesRef.current.push(decodeEntry);
            if (recentDecodesRef.current.length > 8) recentDecodesRef.current.shift();
          }
        }
        const noteClassifier = (
          status: DigitModelStatus,
          confidence: number,
        ) => {
          if (status === lastClassifierStatus) return;
          lastClassifierStatus = status;
          recordOcrDiagnostic({
            stage: "seven-segment",
            message: `digit model ${status}`,
            meta: { confidence: Math.round(confidence * 100) },
          });
        };
        let classifierStatus: DigitModelStatus | undefined;
        if (kind === "full" && fused) {
          // The classifier is an optional voter; running ONNX on fused frames
          // keeps the main thread free during the per-frame live decoding.
          const verdict = await classifyDigitCells(result.valueCells);
          if (verdict) {
            classifierStatus = verdict.status;
            if (decodeEntry) decodeEntry.classifier = verdict.status;
            noteClassifier(verdict.status, verdict.confidence);
          }
        } else if (
          kind === "full" &&
          result.valueConfidence >= AUTO_CAPTURE.fastPathMinConfidence
        ) {
          // A very confident decode is the only fast-path proof, so ask the
          // digit model to corroborate it. The answer never blocks decoding:
          // it lands on the recent-decode entry for a later decision tick.
          void classifyDigitCells(result.valueCells)
            .then((verdict) => {
              if (!verdict || cancelled) return;
              if (decodeEntry) decodeEntry.classifier = verdict.status;
              noteClassifier(verdict.status, verdict.confidence);
            })
            .catch(() => undefined);
        }
        if (cancelled || manualOverrideRef.current) return;
        const latency = performance.now() - started;
        decodeLatencyRef.current = latency;
        decodeIntervalRef.current = nextDecodeInterval(decodeIntervalRef.current, latency);
        const video = videoRef.current;
        if (
          resolutionStageRef.current < 1 &&
          video &&
          video.videoWidth > 2200 &&
          latency > 220
        ) {
          resolutionStageRef.current = 1;
          void videoTrack()
            ?.applyConstraints({
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            })
            .catch(() => undefined);
        } else if (
          resolutionStageRef.current === 1 &&
          video &&
          video.videoWidth > 1400 &&
          latency > 420
        ) {
          resolutionStageRef.current = 2;
          void videoTrack()
            ?.applyConstraints({
              width: { ideal: 1280 },
              height: { ideal: 720 },
            })
            .catch(() => undefined);
        }
        if (cancelled || manualOverrideRef.current) return;
        reader.addDecoded({
          result,
          sharpness,
          now: performance.now(),
          kind,
          fused,
          classifier: classifierStatus,
        });
        const snapshot = reader.snapshot();
        publish(snapshot);
      } catch {
        // A single failed live read should not interrupt tracking.
      } finally {
        decoding = false;
      }
    }

    async function maybeServerAssist(now: number) {
      if (cancelled || manualOverrideRef.current) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if (now - lastServerAt < 333) return;
      const snapshot = reader.snapshot();
      if (snapshot.phase === "done" || snapshot.value.locked) return;
      const quad = detectedQuadRef.current;
      const video = videoRef.current;
      if (!quad || !video || !video.videoWidth || !video.videoHeight) return;
      const bounds = quadBounds(expandQuad(quad));
      const sx = Math.max(0, Math.floor(bounds.x * video.videoWidth));
      const sy = Math.max(0, Math.floor(bounds.y * video.videoHeight));
      const sw = Math.min(
        video.videoWidth - sx,
        Math.max(8, Math.round(bounds.width * video.videoWidth)),
      );
      const sh = Math.min(
        video.videoHeight - sy,
        Math.max(8, Math.round(bounds.height * video.videoHeight)),
      );
      if (sw <= 0 || sh <= 0) return;
      const scale = Math.min(1, 640 / Math.max(sw, sh));
      assistCanvas.width = Math.max(1, Math.round(sw * scale));
      assistCanvas.height = Math.max(1, Math.round(sh * scale));
      const assistContext = assistCanvas.getContext("2d", { alpha: false });
      if (!assistContext) return;
      assistContext.imageSmoothingEnabled = true;
      assistContext.imageSmoothingQuality = "high";
      assistContext.drawImage(video, sx, sy, sw, sh, 0, 0, assistCanvas.width, assistCanvas.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        assistCanvas.toBlob(resolve, "image/jpeg", 0.8),
      );
      if (!blob || cancelled) return;
      serverInFlight?.abort();
      const controller = new AbortController();
      serverInFlight = controller;
      lastServerAt = now;
      const response = await requestServerDecode({
        blob,
        mode: "crop",
        dateFormat,
        signal: controller.signal,
      });
      if (cancelled || controller.signal.aborted || manualOverrideRef.current) return;
      const reading = response.reading;
      if (!reading) return;
      const timeRaw = reading.time
        ? `${(Number(reading.time.slice(0, 2)) % 12) || 12}${reading.time.slice(3, 5)}`
        : null;
      reader.addServerReading(
        {
          valueRaw:
            reading.special ?? (reading.value != null ? String(reading.value) : null),
          dateRaw: reading.date ? reading.date.replace(/\D/g, "") : null,
          timeRaw,
          meridiem: reading.ampm,
          valueConfidence: reading.valueConfidence,
          dateConfidence: reading.dateConfidence,
          timeConfidence: reading.timeConfidence,
        },
        performance.now(),
      );
      publish(reader.snapshot());
    }

    async function processFrame() {
      const element = videoRef.current;
      if (!element || !element.videoWidth) return;
      const scale = Math.min(1, LIVE_FRAME_MAX_WIDTH / element.videoWidth);
      const width = Math.max(1, Math.round(element.videoWidth * scale));
      const height = Math.max(1, Math.round(element.videoHeight * scale));
      const captureStarted = performance.now();
      let bitmap: ImageBitmap;
      try {
        bitmap = await createImageBitmap(element, {
          resizeWidth: width,
          resizeHeight: height,
          resizeQuality: "medium",
        });
      } catch {
        return;
      }
      if (cancelled) {
        bitmap.close();
        return;
      }
      stats.capture += performance.now() - captureStarted;
      const now = performance.now();
      const trackedStable =
        Boolean(detectedQuadRef.current) && stableSinceRef.current !== 0;
      const readerPhase = reader.snapshot();
      // Stable tracking is prioritised for value decoding over the pacing
      // learned during scene changes; the burst of decodes is still bounded
      // by the worker's single in-flight decode.
      const decodeInterval =
        trackedStable && !readerPhase.value.locked
          ? Math.min(decodeIntervalRef.current, STABLE_DECODE_MAX_INTERVAL_MS)
          : decodeIntervalRef.current;
      const wantDecode =
        !decoding &&
        now - lastDecode >= decodeInterval &&
        readerPhase.phase !== "done";
      if (!detectorRef.current) {
        detectorRef.current = new LcdWorkerClient();
        setDetectorLoading(true);
      }
      const roundtripStarted = performance.now();
      try {
        const result = await detectorRef.current.detectBitmap(bitmap, {
          decode: wantDecode,
          detectWidth: LIVE_DETECT_WIDTH,
          warpWidth: LIVE_WARP_WIDTH,
          preferTrack: trackedStable,
        });
        stats.roundtrip += performance.now() - roundtripStarted;
        stats.frames += 1;
        if (result.timing) {
          stats.draw += result.timing.draw;
          stats.detect += result.timing.detect;
          stats.track += result.timing.track;
          stats.warp += result.timing.warp;
        }
        if (cancelled) return;
        // Warp quality is only measured on decode frames; keep the last real
        // measurement (with its timestamp) instead of overwriting it with
        // zeroes on every tracking frame.
        if (result.warped) {
          lastFrameQualityRef.current = result.quality;
          lastQualityAtRef.current = performance.now();
        }
        setDetectorLoading(false);
        const roundedFps = Math.round(result.fps);
        if (roundedFps !== lastFps) {
          lastFps = roundedFps;
          setDetectorFps(roundedFps);
        }
        if (result.corners) {
          if (lostTrackingAtRef.current !== null) {
            if (performance.now() - lostTrackingAtRef.current >= AUTO_CAPTURE_TRACK_LOST_MS) {
              lostSinceCaptureRef.current = true;
            }
            lostTrackingAtRef.current = null;
          }
          const previousQuad = detectedQuadRef.current;
          detectedQuadRef.current = result.corners;
          // Stability clock: the quad must stay within tolerance for
          // AUTO_CAPTURE.stableMs before a shot is allowed.
          if (
            !previousQuad ||
            !quadsWithin(previousQuad, result.corners, AUTO_CAPTURE.quadTolerance)
          ) {
            stableSinceRef.current = performance.now();
          } else if (stableSinceRef.current === 0) {
            stableSinceRef.current = performance.now();
          }
          // Re-rendering the overlay on every frame (30-60 fps) is pure
          // overhead; only push a new quad when it actually moved.
          if (quadsDiffer(previousQuad, result.corners)) setDetectedQuad(result.corners);
          setTrackingStatus("locked");
        } else {
          if (lostTrackingAtRef.current === null) lostTrackingAtRef.current = performance.now();
          stableSinceRef.current = 0;
          recentDecodesRef.current = [];
          if (detectedQuadRef.current) {
            reader.reset(performance.now());
            liveLogRef.current = { value: false, date: false };
          }
          detectedQuadRef.current = null;
          setDetectedQuad(null);
          setTrackingStatus("searching");
          setLiveReading(null);
        }
        if (wantDecode && result.warped && result.quality) {
          const gate = reader.observeQuality(result.quality, decoding);
          lastGateRef.current = gate;
          pushGuidance(gate.guidance, gate.score);
          if (gate.accept) {
            const gray: GrayFrame = {
              data: new Uint8Array(result.warped.buffer).slice(),
              width: result.warped.width,
              height: result.warped.height,
            };
            reader.addAcceptedWarp(gray, result.quality.sharpness, now);
            lastDecode = now;
            const snapshot = reader.snapshot();
            if (snapshot.phase === "value") {
              if (reader.wantsFusion(now)) {
                const fused = reader.takeFusedFrame(now);
                if (fused) void decodeFrame(fused.frame, fused.sharpness, "full", true);
                else void decodeFrame(gray, result.quality.sharpness, "full", false);
              } else {
                void decodeFrame(gray, result.quality.sharpness, "full", false);
              }
            } else if (
              snapshot.phase === "datetime" &&
              reader.wantsTopRow(now) &&
              now - lastTopRowAt >= TOP_ROW_MIN_INTERVAL_MS
            ) {
              lastTopRowAt = now;
              const top = reader.buildTopRow(gray);
              if (top) void decodeFrame(top, result.quality.sharpness, "top-row", false);
            }
            lowStreakRef.current = 0;
            setShowTip(false);
            void maybeServerAssist(now);
          } else {
            lastDecode = now;
            lowStreakRef.current += 1;
            setShowTip(lowStreakRef.current >= 10);
          }
        }
        maybeAutoCapture();
        if (process.env.NODE_ENV === "development" && now - stats.since > 2000) {
          const frames = Math.max(1, stats.frames);
          console.info(
            `[live-ocr] ${((stats.frames * 1000) / (now - stats.since)).toFixed(1)} fps · capture ${(stats.capture / frames).toFixed(1)} ms · roundtrip ${(stats.roundtrip / frames).toFixed(1)} ms · worker draw ${(stats.draw / frames).toFixed(1)} / detect ${(stats.detect / frames).toFixed(1)} / track ${(stats.track / frames).toFixed(1)} / warp ${(stats.warp / frames).toFixed(1)} ms · dropped ${stats.dropped}`,
          );
          stats.frames = 0;
          stats.dropped = 0;
          stats.capture = 0;
          stats.roundtrip = 0;
          stats.draw = 0;
          stats.detect = 0;
          stats.track = 0;
          stats.warp = 0;
          stats.since = now;
        }
      } catch {
        if (!cancelled) {
          setDetectorFailed(true);
          setDetectorLoading(false);
          setTrackingStatus("searching");
        }
      }
    }

    function schedule() {
      if (cancelled) return;
      const element = videoRef.current;
      if (!element) return;
      if (typeof element.requestVideoFrameCallback === "function") {
        usedVideoCallback = true;
        frameHandle = element.requestVideoFrameCallback(() => {
          if (cancelled) return;
          if (!inFlight) {
            inFlight = true;
            void processFrame().finally(() => {
              inFlight = false;
            });
          } else {
            stats.dropped += 1;
          }
          schedule();
        });
      } else {
        timer = window.setTimeout(() => {
          if (cancelled) return;
          if (!inFlight) {
            inFlight = true;
            void processFrame().finally(() => {
              inFlight = false;
            });
          } else {
            stats.dropped += 1;
          }
          schedule();
        }, Math.max(16, LIVE_TICK_MS));
      }
    }

    schedule();
    return () => {
      cancelled = true;
      serverInFlight?.abort();
      if (timer) window.clearTimeout(timer);
      const element = videoRef.current;
      if (usedVideoCallback && element && typeof element.cancelVideoFrameCallback === "function") {
        element.cancelVideoFrameCallback(frameHandle);
      }
      void detectorRef.current?.reset().catch(() => undefined);
    };
    // Detector loop restarts on camera/auto-detect state changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, cameraId, autoDetect, autoPaused, tabVisible, detectorReloadKey]);

  function beginManualRect(next: NormalizedRect) {
    setCrop(next);
    manualOverrideRef.current = true;
    setManualOverride(true);
    if (autoDetect) setAutoPaused(true);
    setLiveReading(null);
    setShowTip(false);
  }

  function beginManualQuad(next: Quad) {
    setManualQuad(next);
    setDetectedQuad(next);
    detectedQuadRef.current = next;
    manualOverrideRef.current = true;
    setManualOverride(true);
    if (autoDetect) setAutoPaused(true);
    setLiveReading(null);
    setShowTip(false);
  }

  function toggleAutoDetect() {
    const next = !autoDetect;
    saveAutoDetectPreference(next);
    setAutoDetect(next);
    setAutoPaused(false);
    setLiveReading(null);
    setShowTip(false);
    if (next) {
      setManualOverride(false);
      manualOverrideRef.current = false;
      setManualQuad(null);
      setTrackingStatus("searching");
      resetLiveReader();
      void detectorRef.current?.reset().catch(() => undefined);
    }
  }

  async function resumeAutoDetect() {
    setAutoPaused(false);
    setManualOverride(false);
    manualOverrideRef.current = false;
    setManualQuad(null);
    setLiveReading(null);
    setShowTip(false);
    setTrackingStatus("searching");
    resetLiveReader();
    await detectorRef.current?.reset().catch(() => undefined);
  }

  function retryDetector() {
    setDetectorFailed(false);
    setDetectorLoading(true);
    detectorRef.current?.dispose();
    detectorRef.current = null;
    setDetectorReloadKey((value) => value + 1);
  }

  function stopCamera() {
    captureSessionSeqRef.current += 1;
    captureSessionRef.current = 0;
    readingHandleRef.current = null;
    window.clearTimeout(readingTimeoutRef.current);
    setReadingPending(false);
    setCapturing(false);
    stopStream();
    detectorRef.current?.dispose();
    detectorRef.current = null;
    // The decoder worker is shared with the batch page and is recreated on
    // demand; closing the camera must not leave worker threads alive.
    disposeSevenSegmentWorker();
    setStatus("stopped");
    setLiveReading(null);
    setTrackingStatus("idle");
  }

  const overlayQuad = manualOverride ? manualQuad : detectedQuad;
  const lockedTone =
    Boolean(liveReading && !liveReading.low && !manualOverride && detectedQuad);
  const guidanceLabel = autoPaused
    ? t("autoDetectPaused")
    : manualOverride
    ? t("manualCropActive")
    : trackingStatus !== "locked"
      ? t("searchingScreen")
      : liveGuidance === "hold-steady"
        ? t("liveHoldSteady")
        : liveGuidance === "move-closer"
          ? t("liveMoveCloser")
          : liveGuidance === "avoid-reflection"
            ? t("liveAvoidReflection")
            : liveGuidance === "reading"
              ? t("liveReading")
              : liveGuidance === "ready"
                ? t("liveReady")
                : t("screenLocked");
  const guidanceReady = !manualOverride && trackingStatus === "locked" && liveGuidance === "ready";
  const qualityBars = liveQuality >= 75 ? 3 : liveQuality >= 50 ? 2 : liveQuality >= 25 ? 1 : 0;

  return (
    <div className="space-y-3">
      <div
        ref={previewRef}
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
          style={{ transform: mirrored ? "scaleX(-1)" : undefined }}
        />
        {status === "ready" ? (
          <>
            {contentRect.width > 0 ? (
              <div
                className="pointer-events-none absolute"
                style={{
                  left: contentRect.x,
                  top: contentRect.y,
                  width: contentRect.width,
                  height: contentRect.height,
                }}
              >
                <CropOverlay
                  rect={crop}
                  onChange={beginManualRect}
                  quad={overlayQuad}
                  onQuadChange={overlayQuad ? beginManualQuad : undefined}
                  mirrored={mirrored}
                  tone={lockedTone ? "locked" : "searching"}
                  smooth={autoDetect && !autoPaused && !manualOverride}
                  label={t("cropAria")}
                  resizeLabel={t("adjustCrop")}
                  moveLabel={t("moveCrop")}
                />
              </div>
            ) : null}
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-3">
              <span
                className={cn(
                  "rounded-full px-2.5 py-1 text-[9px] font-semibold backdrop-blur",
                  guidanceReady
                    ? "bg-emerald-500/85 text-white"
                    : "bg-amber-500/85 text-slate-950",
                )}
              >
                {guidanceLabel}
              </span>
              <div className="flex items-center gap-1.5">
                <span
                  className="flex items-end gap-[2px] rounded-full bg-black/55 px-2 py-1.5 backdrop-blur"
                  title={t("liveQuality")}
                  aria-label={`${t("liveQuality")} ${liveQuality}%`}
                >
                  {[0, 1, 2].map((index) => (
                    <span
                      key={index}
                      className={cn(
                        "w-[3px] rounded-sm",
                        index === 0 ? "h-1.5" : index === 1 ? "h-2.5" : "h-3.5",
                        index < qualityBars ? "bg-emerald-400" : "bg-white/30",
                      )}
                    />
                  ))}
                </span>
                <span className="numeric rounded-full bg-black/55 px-2 py-1 text-[9px] text-white/80 backdrop-blur">
                  {detectorLoading
                    ? t("preparingReader")
                    : `${detectorFps} fps`}
                </span>
              </div>
            </div>
            {liveReading ? (
              <div className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center">
                <div
                  className={cn(
                    "rounded-xl px-3 py-2 text-center backdrop-blur",
                    liveReading.low
                      ? "bg-amber-500/90 text-slate-950"
                      : "bg-emerald-600/90 text-white",
                  )}
                >
                  <div className="flex items-baseline justify-center gap-2" dir="ltr">
                    <span
                      className={cn(
                        "text-[14px] font-bold",
                        !liveReading.valueConfident && "opacity-60",
                      )}
                    >
                      {liveReading.valueText || "—"}
                    </span>
                    {liveReading.dateText ? (
                      <span
                        className={cn(
                          "text-[11px] font-medium",
                          liveReading.dateConfident
                            ? "opacity-95"
                            : "opacity-55 underline decoration-dotted underline-offset-2",
                        )}
                      >
                        {liveReading.dateText}
                      </span>
                    ) : null}
                    {liveReading.timeText ? (
                      <span
                        className={cn(
                          "text-[11px] font-medium",
                          liveReading.timeConfident
                            ? "opacity-95"
                            : "opacity-55 underline decoration-dotted underline-offset-2",
                        )}
                      >
                        {liveReading.timeText}
                      </span>
                    ) : null}
                  </div>
                  <p className="numeric text-[9px] opacity-80">
                    {liveReading.confidence}%
                  </p>
                </div>
              </div>
            ) : null}
            {readingPending ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="inline-flex items-center gap-2 rounded-full bg-slate-950/75 px-4 py-2 text-[11px] font-medium text-white shadow-lift backdrop-blur">
                  <Spinner />
                  {t("captureReading")}
                </span>
              </div>
            ) : null}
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
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void startCamera(loadSavedCameraId())}
                >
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
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void startCamera(loadSavedCameraId())}
                >
                  <RefreshCcw />
                  {t("startCamera")}
                </Button>
              </>
            )}
          </div>
        )}
        {flash ? (
          <div className="pointer-events-none absolute inset-0 animate-pulse bg-white/80" />
        ) : null}
      </div>

      {status === "ready" ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={autoDetect ? "default" : "outline"}
            onClick={toggleAutoDetect}
            className="h-9 gap-1.5 text-[10px]"
            aria-pressed={autoDetect}
          >
            <ScanLine className={cn("h-3.5 w-3.5", !autoDetect && "opacity-50")} />
            {autoDetect ? t("autoDetectOn") : t("autoDetectOff")}
          </Button>
          {autoDetect && autoPaused ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void resumeAutoDetect()}
              className="h-9 gap-1.5 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-900 dark:text-amber-200"
            >
              <Pause className="h-3.5 w-3.5" />
              {t("autoDetectPaused")}
              <span className="underline">{t("autoDetectResume")}</span>
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void switchCamera()}
            className="h-9 max-w-[190px] gap-1.5 text-[10px]"
            title={cameraLabel || t("switchCamera")}
          >
            <SwitchCamera className="h-3.5 w-3.5" />
            <span className="truncate">{cameraLabel || t("switchCamera")}</span>
          </Button>
          {torchSupported ? (
            <Button
              type="button"
              size="sm"
              variant={torchOn ? "default" : "outline"}
              onClick={() => void toggleTorch()}
              className="h-9 gap-1.5 text-[10px]"
            >
              {torchOn ? (
                <FlashlightOff className="h-3.5 w-3.5" />
              ) : (
                <Flashlight className="h-3.5 w-3.5" />
              )}
              {t("torch")}
            </Button>
          ) : null}
          {zoom ? (
            <label className="flex h-9 min-w-[150px] flex-1 items-center gap-2 rounded-lg border border-border/70 bg-card px-2 text-[10px] text-muted-foreground">
              <ZoomIn className="h-3.5 w-3.5 shrink-0" />
              <input
                type="range"
                min={zoom.min}
                max={zoom.max}
                step={zoom.step}
                value={zoom.value}
                onChange={(event) => void applyZoom(Number(event.target.value))}
                className="h-1.5 w-full accent-primary"
                aria-label={t("zoom")}
              />
            </label>
          ) : null}
        </div>
      ) : null}

      {showTip && !manualOverride ? (
        <p className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[10px] leading-5 text-amber-900 dark:text-amber-200">
          {t("lowConfidenceTip")}
        </p>
      ) : null}
      {detectorFailed && status === "ready" ? (
        <p className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[10px] leading-5 text-amber-900 dark:text-amber-200">
          {t("detectorFailed")}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button
          type="button"
          onClick={() => void captureFrame()}
          disabled={status !== "ready" || capturing}
          size="lg"
          className="min-w-40 gap-2"
        >
          {capturing ? <Spinner /> : <Camera className="h-5 w-5" />}
          {capturedCount > 0 ? t("captureNext") : t("capture")}
        </Button>
        {detectorFailed ? (
          <Button type="button" variant="outline" size="sm" onClick={() => retryDetector()}>
            <ScanLine />
            {t("autoDetect")}
          </Button>
        ) : null}
        {status === "ready" ? (
          <Button type="button" variant="ghost" size="sm" onClick={stopCamera}>
            {t("stopCamera")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
