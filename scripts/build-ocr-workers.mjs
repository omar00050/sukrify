import { mkdir } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";

const root = process.cwd();
const outputDir = path.join(root, "public", "ocr");
await mkdir(outputDir, { recursive: true });

await Promise.all([
  build({
    entryPoints: [path.join(root, "src", "workers", "seven-segment.worker.ts")],
    outfile: path.join(outputDir, "seven-segment.worker.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "es2020",
    sourcemap: false,
    minify: false,
    legalComments: "none",
    alias: {
      "@": path.join(root, "src"),
    },
    logLevel: "warning",
  }),
  build({
    entryPoints: [path.join(root, "scripts", "workers", "opencv-lcd.worker.js")],
    outfile: path.join(outputDir, "opencv-lcd.worker.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "es2020",
    sourcemap: false,
    minify: false,
    legalComments: "none",
    logLevel: "warning",
  }),
]);

console.log("Built OCR workers in public/ocr");
