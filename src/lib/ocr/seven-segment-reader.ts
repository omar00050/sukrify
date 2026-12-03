import type { SevenSegmentResult } from "@/lib/ocr/seven-segment/decoder";
import type { DateFormat } from "@/types/domain";

interface PendingRequest {
  resolve: (value: { result: SevenSegmentResult; processingMs: number }) => void;
  reject: (reason: unknown) => void;
  timer: number;
}

let worker: Worker | null = null;
let requestId = 0;
const pending = new Map<number, PendingRequest>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker("/ocr/seven-segment.worker.js");
  worker.addEventListener("message", (event) => {
    const data = event.data as {
      id?: number;
      result?: SevenSegmentResult;
      processingMs?: number;
      error?: string;
    };
    if (typeof data?.id !== "number") return;
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    window.clearTimeout(request.timer);
    if (data.error || !data.result) {
      request.reject(new Error(data.error ?? "Seven-segment worker failed"));
      return;
    }
    request.resolve({ result: data.result, processingMs: data.processingMs ?? 0 });
  });
  worker.addEventListener("error", (event) => {
    for (const request of pending.values()) {
      window.clearTimeout(request.timer);
      request.reject(event.error ?? new Error("Seven-segment worker crashed"));
    }
    pending.clear();
    worker?.terminate();
    worker = null;
  });
  return worker;
}

export async function decodeSevenSegmentFrame(
  gray: Uint8Array,
  width: number,
  height: number,
  {
    debug = false,
    timeoutMs = 12_000,
    dateFormat = "MD",
    topRowOnly = false,
  }: {
    debug?: boolean;
    timeoutMs?: number;
    dateFormat?: DateFormat;
    topRowOnly?: boolean;
  } = {},
): Promise<{ result: SevenSegmentResult; processingMs: number }> {
  const instance = getWorker();
  const id = ++requestId;
  const copy = gray.slice();
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      pending.delete(id);
      reject(new Error("Seven-segment worker timed out"));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    instance.postMessage(
      { id, width, height, data: copy.buffer, debug, dateFormat, topRowOnly },
      [copy.buffer],
    );
  });
}

export function disposeSevenSegmentWorker() {
  worker?.terminate();
  worker = null;
  for (const request of pending.values()) {
    window.clearTimeout(request.timer);
    request.reject(new Error("Seven-segment worker disposed"));
  }
  pending.clear();
}
