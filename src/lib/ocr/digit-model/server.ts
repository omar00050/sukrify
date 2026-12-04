import fs from "node:fs";
import path from "node:path";
import {
  DIGIT_MODEL_INPUT_HEIGHT,
  DIGIT_MODEL_INPUT_WIDTH,
  activeModelEntry,
  classifierVerdict,
  normalizeCell,
  predictionsFromLogits,
  type DigitModelLabels,
  type DigitModelsManifest,
  type DigitModelVerdict,
  type ValueDigitCell,
} from "@/lib/ocr/digit-model/shared";

const MODELS_DIR = path.join(process.cwd(), "public", "models");

let sessionPromise: Promise<boolean> | null = null;
let session: import("onnxruntime-node").InferenceSession | null = null;
let labels: DigitModelLabels | null = null;
let running = false;

async function load(): Promise<boolean> {
  try {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(MODELS_DIR, "models.json"), "utf8"),
    ) as DigitModelsManifest;
    const entry = activeModelEntry(manifest);
    if (!entry) return false;
    labels = JSON.parse(
      fs.readFileSync(path.join(MODELS_DIR, entry.labels), "utf8"),
    ) as DigitModelLabels;
    const ort = await import("onnxruntime-node");
    session = await ort.InferenceSession.create(path.join(MODELS_DIR, entry.model), {
      executionProviders: ["cpu"],
      graphOptimizationLevel: "all",
    });
    return true;
  } catch {
    session = null;
    labels = null;
    return false;
  }
}

export async function prepareDigitModelServer(): Promise<boolean> {
  if (!sessionPromise) sessionPromise = load();
  return sessionPromise;
}

export async function classifyDigitCellsServer(
  cells: ValueDigitCell[],
): Promise<DigitModelVerdict | null> {
  if (cells.length === 0 || running) return null;
  running = true;
  try {
    const ready = await prepareDigitModelServer();
    if (!ready || !session || !labels) return null;
    const ort = await import("onnxruntime-node");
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
    const results = await session.run({ [session.inputNames[0]!]: tensor });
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
