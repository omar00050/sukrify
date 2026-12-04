import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let tempDir: string;
let dbPath: string;
let storeModule: typeof import("@/lib/ocr/sample-store") | null = null;

async function loadStore() {
  storeModule = await import("@/lib/ocr/sample-store");
  return storeModule;
}

function sample(image = "aGVsbG8taW1hZ2U=") {
  return {
    imageBase64: image,
    mimeType: "image/jpeg" as const,
    labels: { value: "136", date: "12-02", time: "12:29", ampm: "PM" as const },
    source: "rule" as const,
    corrected: false,
  };
}

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ocr-samples-"));
  dbPath = path.join(tempDir, "ocr-samples.db");
  process.env.OCR_SAMPLES_DB_PATH = dbPath;
  vi.resetModules();
});

afterEach(async () => {
  await storeModule?.closeSampleStore().catch(() => undefined);
  storeModule = null;
  delete process.env.OCR_SAMPLES_DB_PATH;
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    fs.rmSync(`${dbPath}${suffix}`, { force: true });
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("OCR sample store (good.db SQLite file)", () => {
  it("stores base64 strings under flat keys in its own dedicated table", async () => {
    const store = await loadStore();
    expect(await store.saveSample(sample())).toBe(true);

    const Database = (await import("better-sqlite3")).default;
    const db = new Database(dbPath, { readonly: true });
    const rows = db
      .prepare("SELECT key, value FROM ocr_samples")
      .all() as Array<{ key: string; value: string }>;
    db.close();

    expect(rows).toHaveLength(2);
    const indexRow = rows.find((row) => row.key === "index");
    expect(indexRow).toBeTruthy();
    const index = JSON.parse(indexRow!.value) as Array<{ id: string; createdAt: string; corrected: boolean }>;
    expect(index).toHaveLength(1);
    expect(index[0]!.corrected).toBe(false);

    const sampleRow = rows.find((row) => row.key === `sample:${index[0]!.id}`);
    expect(sampleRow).toBeTruthy();
    const value = JSON.parse(sampleRow!.value) as Record<string, unknown>;
    expect(typeof value.image).toBe("string");
    expect(value.image).toBe("aGVsbG8taW1hZ2U=");
    // No Buffer JSON shape and no nested dot keys.
    expect(sampleRow!.value.includes('"type":"Buffer"')).toBe(false);
    expect(rows.every((row) => row.key === "index" || row.key.startsWith("sample:"))).toBe(true);
  });

  it("counts, iterates and deletes through the index", async () => {
    const store = await loadStore();
    expect(await store.saveSample({ ...sample(), corrected: true })).toBe(true);
    expect(await store.saveSample(sample())).toBe(true);

    expect(await store.sampleCounts()).toEqual({ total: 2, corrected: 1 });
    const samples = [];
    for await (const entry of store.iterateSamples()) samples.push(entry);
    expect(samples).toHaveLength(2);
    expect(samples.some((entry) => entry.corrected)).toBe(true);

    expect(await store.deleteAllSamples()).toBe(2);
    expect(await store.sampleCounts()).toEqual({ total: 0, corrected: 0 });
  });

  it("skips saving without throwing when the file cannot be opened", async () => {
    const blocker = path.join(tempDir, "blocker");
    fs.writeFileSync(blocker, "not a directory");
    process.env.OCR_SAMPLES_DB_PATH = path.join(blocker, "ocr-samples.db");
    vi.resetModules();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const store = await loadStore();
    expect(await store.saveSample(sample())).toBe(false);
    expect(await store.sampleCounts()).toBeNull();
    warn.mockRestore();
    expect(fs.existsSync(process.env.OCR_SAMPLES_DB_PATH)).toBe(false);
  });
});
