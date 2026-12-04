import {
  DIGIT_MODEL_FILES_BASE,
  DIGIT_MODEL_INPUT_HEIGHT,
  DIGIT_MODEL_INPUT_WIDTH,
  DIGIT_MODELS_MANIFEST_URL,
  activeModelEntry,
  classifierVerdict,
  normalizeCell,
  predictionsFromLogits,
  type DigitModelLabels,
  type DigitModelsManifest,
  type DigitModelVerdict,
  type ValueDigitCell,
} from "@/lib/ocr/digit-model/shared";

let sessionPromise: Promise<boolean> | null = null;
let labels: DigitModelLabels | null = null;
let session: import("onnxruntime-web").InferenceSession | null = null;
let running = false;

const MANIFEST_TIMEOUT_MS = 8_000;
const LABELS_TIMEOUT_MS = 8_000;
const SESSION_TIMEOUT_MS = 15_000;
const INFERENCE_TIMEOUT_MS = 6_000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(label)), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function fetchJson(url: string, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { cache: "no-store", signal: controller.signal });
    if (!response.ok) throw new Error("http");
    return await response.json();
  } finally {
    window.clearTimeout(timer);
  }
}

async function load(): Promise<boolean> {
  try {
    const ort = await withTimeout(import("onnxruntime-web"), SESSION_TIMEOUT_MS, "ort import");
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    ort.env.wasm.wasmPaths = "/onnx/";
    const manifest = (await fetchJson(
      DIGIT_MODELS_MANIFEST_URL,
      MANIFEST_TIMEOUT_MS,
    )) as DigitModelsManifest;
    const entry = activeModelEntry(manifest);
    if (!entry) throw new Error("active model missing");
    labels = (await fetchJson(
      `${DIGIT_MODEL_FILES_BASE}${entry.labels}`,
      LABELS_TIMEOUT_MS,
    )) as DigitModelLabels;
    session = await withTimeout(
      ort.InferenceSession.create(`${DIGIT_MODEL_FILES_BASE}${entry.model}`, {
        executionProviders: ["wasm"],
      }),
      SESSION_TIMEOUT_MS,
      "ort session",
    );
    return true;
  } catch {
    session = null;
    labels = null;
    return false;
  }
}

export async function prepareDigitModel(): Promise<boolean> {
  if (!sessionPromise) sessionPromise = load();
  return sessionPromise;
}

export function isDigitModelReady(): boolean {
  return Boolean(session && labels);
}

export async function classifyDigitCells(
  cells: ValueDigitCell[],
): Promise<DigitModelVerdict | null> {
  if (cells.length === 0 || running) return null;
  // The classifier is an optional voter. Never block decoding (live camera or
  // batch) on the first, slow model load; warm it and use it once ready.
  if (!session || !labels) {
    void prepareDigitModel();
    return null;
  }
  running = true;
  try {
    const ort = await import("onnxruntime-web");
    const data = new Float32Array(
      cells.length * DIGIT_MODEL_INPUT_HEIGHT * DIGIT_MODEL_INPUT_WIDTH,
    );
    cells.forEach((cell, index) => {
      data.set(normalizeCell(cell.image), index * DIGIT_MODEL_INPUT_HEIGHT * DIGIT_MODEL_INPUT_WIDTH);
    });
    const tensor = new ort.Tensor("float32", data, [
      cells.length,
      1,
      DIGIT_MODEL_INPUT_HEIGHT,
      DIGIT_MODEL_INPUT_WIDTH,
    ]);
    const inkSession = session;
    const inkLabels = labels;
    const outputName = inkSession.outputNames[0]!;
    const results = await withTimeout(
      inkSession.run({ [inkSession.inputNames[0]!]: tensor } as never),
      INFERENCE_TIMEOUT_MS,
      "digit model inference",
    );
    const output = results[outputName]!;
    const logits = output.data as Float32Array;
    const classCount = inkLabels.classes.length;
    const predictions = cells.map((_, index) =>
      predictionsFromLogits(
        inkLabels,
        logits.subarray(index * classCount, (index + 1) * classCount),
      ),
    );
    return classifierVerdict(
      cells.map((cell) => cell.char),
      predictions,
    );
  } catch {
    return null;
  } finally {
    running = false;
  }
}
