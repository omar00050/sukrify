import { rm, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";

const root = process.cwd();
const outDir = path.join(root, "dist-server");
const outfile = path.join(outDir, "server.cjs");

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

await build({
  entryPoints: [path.join(root, "server.ts")],
  outfile,
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "node22",
  packages: "external",
  sourcemap: false,
  minify: false,
  legalComments: "none",
  logLevel: "info",
});

const info = await stat(outfile);
console.log(`Compiled server: ${path.relative(root, outfile)} (${(info.size / 1024).toFixed(1)} KB)`);
