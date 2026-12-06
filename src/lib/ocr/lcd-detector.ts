import type { Quad } from "@/lib/ocr/geometry";
import { recordOcrDiagnostic } from "@/lib/ocr/diagnostics";

export interface LcdFrameQuality {
  sharpness: number;
  glare: number;
  motionPx: number;
  motion: number;
  coverage: number;
}

export interface LcdFrameTiming {
  draw: number;
  detect: number;
  track: number;
  warp: number;
}

export interface LcdTrackResult {
  corners: Quad | null;
  status: "locked" | "searching";
  mode: "detected" | "tracking" | "searching" | "locked";
  fps: number;
  processingMs: number;
  warped: { buffer: ArrayBuffer; width: number; height: number } | null;
  quality: LcdFrameQuality;
  timing?: LcdFrameTiming;
}

export interface LcdWarpResult {
  blob: Blob;
  ocrBlob: Blob;
  width: number;
  height: number;
  quality?: { sharpness: number; glare: number };
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
  timer: number;
}

export class LcdWorkerClient {
  private worker: Worker | null = null;
  private requestId = 0;
  private readyLogged = false;
  private pending = new Map<number, Pending>();

  private getWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker("/ocr/opencv-lcd.worker.js");
    worker.addEventListener("message", (event) => {
      const data = event.data as { id?: number; error?: string };
      if (typeof data?.id !== "number") return;
      const request = this.pending.get(data.id);
      if (!request) return;
      this.pending.delete(data.id);
      window.clearTimeout(request.timer);
      if (!this.readyLogged) {
        this.readyLogged = true;
        recordOcrDiagnostic({ stage: "opencv", message: "worker ready" });
      }
      if (data.error) {
        recordOcrDiagnostic({ stage: "opencv", message: "worker error", error: data.error });
        request.reject(new Error(data.error));
      }
      else request.resolve(data);
    });
    worker.addEventListener("error", (event) => {
      for (const request of this.pending.values()) {
        window.clearTimeout(request.timer);
        request.reject(event.error ?? new Error("OpenCV worker crashed"));
      }
      this.pending.clear();
      worker.terminate();
      if (this.worker === worker) this.worker = null;
    });
    this.worker = worker;
    return worker;
  }

  private resetWorker(reason: string) {
    this.worker?.terminate();
    this.worker = null;
    for (const request of this.pending.values()) {
      window.clearTimeout(request.timer);
      request.reject(new Error(reason));
    }
    this.pending.clear();
  }

  private request<T>(
    message: Record<string, unknown>,
    transfer: Transferable[],
    timeoutMs = 20_000,
  ): Promise<T> {
    const worker = this.getWorker();
    const id = ++this.requestId;
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        reject(new Error("OpenCV worker timed out"));
        // Restart the worker so one wedged frame cannot stall the live loop.
        recordOcrDiagnostic({ stage: "opencv", message: "worker timed out; restarting" });
        this.resetWorker("OpenCV worker reset after timeout");
      }, timeoutMs);
      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        timer,
      });
      worker.postMessage({ ...message, id }, transfer);
    });
  }

  detectBitmap(
    bitmap: ImageBitmap,
    options: {
      decode: boolean;
      detectWidth?: number;
      warpWidth?: number;
      preferTrack?: boolean;
    },
  ): Promise<LcdTrackResult> {
    return this.request<LcdTrackResult>(
      {
        type: "frame",
        bitmap,
        decode: options.decode,
        detectWidth: options.detectWidth,
        warpWidth: options.warpWidth,
        preferTrack: options.preferTrack,
      },
      [bitmap],
    );
  }

  detectFrame(image: ImageData, warp: boolean): Promise<LcdTrackResult> {
    return this.request<LcdTrackResult>(
      {
        type: "detect",
        width: image.width,
        height: image.height,
        data: image.data.buffer,
        warp,
        warpWidth: 960,
      },
      [image.data.buffer],
    );
  }

  warmup(): Promise<void> {
    const image = new ImageData(64, 64);
    return this.detectFrame(image, false)
      .then(() => undefined)
      .catch(() => undefined);
  }

  detectImage(bitmap: ImageBitmap): Promise<{ corners: Quad | null; score: number }> {
    return this.request<{ corners: Quad | null; score: number }>(
      { type: "detect-image", bitmap },
      [bitmap],
      25_000,
    );
  }

  warpImage(bitmap: ImageBitmap, corners: Quad, targetWidth = 900): Promise<LcdWarpResult> {
    return this.request<LcdWarpResult>(
      { type: "warp", bitmap, corners, targetWidth },
      [bitmap],
      25_000,
    );
  }

  reset(): Promise<void> {
    return this.request<{ ok: true }>({ type: "reset" }, []).then(() => undefined);
  }

  dispose() {
    this.resetWorker("OpenCV worker disposed");
  }
}
