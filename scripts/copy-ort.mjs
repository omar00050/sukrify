import { copyFile, mkdir, access } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const source = path.join(root, "node_modules", "onnxruntime-web", "dist");
const target = path.join(root, "public", "onnx");
const files = [
  "ort-wasm-simd-threaded.wasm",
  "ort-wasm-simd-threaded.mjs",
  "ort-wasm-simd-threaded.jsep.wasm",
  "ort-wasm-simd-threaded.jsep.mjs",
];

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

if (!(await exists(path.join(source, files[0])))) {
  console.error(`onnxruntime-web dist not found at ${source}; run npm install first.`);
  process.exit(1);
}
await mkdir(target, { recursive: true });
for (const file of files) {
  if (!(await exists(path.join(source, file)))) continue;
  await copyFile(path.join(source, file), path.join(target, file));
}
console.log(`Copied ONNX web runtime to public/onnx`);
