import type { Quad } from "@/lib/ocr/geometry";

export interface LcdFrameQuality {
  sharpness: number;
  glare: number;
  motionPx: number;
  motion: number;
  coverage: number;
}

export interface LcdTrackResult {
  corners: Quad | null;
  status: "locked" | "searching";
  mode: "detected" | "tracking" | "searching" | "locked";
  fps: number;
  processingMs: number;
  warped: { buffer: ArrayBuffer; width: number; height: number } | null;
  quality: LcdFrameQuality;
}

export interface LcdWarpResult {
  blob: Blob;
  ocrBlob: Blob;
  width: number;
  height: number;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
  timer: number;
}

export class LcdWorkerClient {
  private worker: Worker | null = null;
  private requestId = 0;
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
      if (data.error) request.reject(new Error(data.error));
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

  private request<T>(
    message: Record<string, unknown>,
    transfer: Transferable[],
    timeoutMs = 20_000,
  ): Promise<T> {
    const worker = this.getWorker();
    const id = ++this.requestId;
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("OpenCV worker timed out"));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        timer,
      });
      worker.postMessage({ ...message, id }, transfer);
    });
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
    this.worker?.terminate();
    this.worker = null;
    for (const request of this.pending.values()) {
      window.clearTimeout(request.timer);
      request.reject(new Error("OpenCV worker disposed"));
    }
    this.pending.clear();
  }
}
