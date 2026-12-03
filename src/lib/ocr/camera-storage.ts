import { clampRect, DEFAULT_CAMERA_CROP, type NormalizedRect } from "@/lib/ocr/canvas";

const CAMERA_KEY = "sukrify.camera.device";
const CROP_PREFIX = "sukrify.camera.crop.";

export function loadSavedCameraId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(CAMERA_KEY);
  } catch {
    return null;
  }
}

export function saveCameraId(deviceId: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (deviceId) window.localStorage.setItem(CAMERA_KEY, deviceId);
    else window.localStorage.removeItem(CAMERA_KEY);
  } catch {
    // Camera persistence is optional.
  }
}

function keyFor(cameraKey: string) {
  return `${CROP_PREFIX}${cameraKey || "default"}`;
}

export function loadCameraCrop(cameraKey: string): NormalizedRect {
  if (typeof window === "undefined") return DEFAULT_CAMERA_CROP;
  try {
    const raw = window.localStorage.getItem(keyFor(cameraKey));
    if (!raw) return DEFAULT_CAMERA_CROP;
    const parsed = JSON.parse(raw) as Partial<NormalizedRect>;
    if (
      typeof parsed.x !== "number" ||
      typeof parsed.y !== "number" ||
      typeof parsed.width !== "number" ||
      typeof parsed.height !== "number"
    ) {
      return DEFAULT_CAMERA_CROP;
    }
    return clampRect({
      x: parsed.x,
      y: parsed.y,
      width: parsed.width,
      height: parsed.height,
    });
  } catch {
    return DEFAULT_CAMERA_CROP;
  }
}

export function saveCameraCrop(cameraKey: string, rect: NormalizedRect) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(keyFor(cameraKey), JSON.stringify(rect));
  } catch {
    // Camera persistence is optional.
  }
}
