import { copyFile, mkdir, readdir, readFile, writeFile, access } from "node:fs/promises";
import { constants } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";

const root = process.cwd();
const out = path.join(root, "public", "tesseract");
const langOut = path.join(root, "public", "traineddata");
await mkdir(out, { recursive: true });
await mkdir(langOut, { recursive: true });

await copyFile(
  path.join(root, "node_modules", "tesseract.js", "dist", "worker.min.js"),
  path.join(out, "worker.min.js"),
);

const coreFiles = (await readdir(path.join(root, "node_modules", "tesseract.js-core"))).filter(
  (file) => file.endsWith(".wasm.js"),
);
for (const file of coreFiles) {
  await copyFile(
    path.join(root, "node_modules", "tesseract.js-core", file),
    path.join(out, file),
  );
}

async function exists(file) {
  try {
    await access(file, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

for (const lang of ["eng", "ssd"]) {
  const source = path.join(langOut, `${lang}.traineddata`);
  const gzPath = path.join(langOut, `${lang}.traineddata.gz`);
  if (!(await exists(source))) {
    if (await exists(gzPath)) {
      console.log(`${lang}: compressed model already present, skipping.`);
      continue;
    }
    console.warn(`${lang}: source model missing (${source}).`);
    continue;
  }
  const contents = await readFile(source);
  const compressed = gzipSync(contents, { level: 9 });
  await writeFile(gzPath, compressed);
  console.log(
    `${lang}: ${(contents.length / 1024 / 1024).toFixed(1)} MB -> ${(compressed.length / 1024 / 1024).toFixed(1)} MB`,
  );
}

console.log(`Copied ${coreFiles.length} Tesseract core files.`);
