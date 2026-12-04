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

async function load(): Promise<boolean> {
  try {
    const ort = await import("onnxruntime-web");
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    ort.env.wasm.wasmPaths = "/onnx/";
    const manifestResponse = await fetch(DIGIT_MODELS_MANIFEST_URL, { cache: "no-store" });
    if (!manifestResponse.ok) throw new Error("manifest");
    const entry = activeModelEntry((await manifestResponse.json()) as DigitModelsManifest);
    if (!entry) throw new Error("active model missing");
    const response = await fetch(`${DIGIT_MODEL_FILES_BASE}${entry.labels}`, {
      cache: "force-cache",
    });
    if (!response.ok) throw new Error("labels");
    labels = (await response.json()) as DigitModelLabels;
    session = await ort.InferenceSession.create(`${DIGIT_MODEL_FILES_BASE}${entry.model}`, {
      executionProviders: ["wasm"],
    });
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
  running = true;
  try {
    const ready = await prepareDigitModel();
    if (!ready || !session || !labels) return null;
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
    const outputName = session.outputNames[0]!;
    const results = await session.run({ [session.inputNames[0]!]: tensor } as never);
    const output = results[outputName]!;
    const logits = output.data as Float32Array;
    const classCount = labels.classes.length;
    const predictions = cells.map((_, index) =>
      predictionsFromLogits(
        labels!,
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
