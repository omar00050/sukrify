import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { GoodDB, SQLiteDriver } from "good.db";

// Samples live in their own SQLite file (good.db), never in the main sokra.db.
// good.db stores each key as one row (key TEXT PRIMARY KEY, value TEXT) and
// JSON.stringify's every value, so images are base64 strings and keys stay flat
// ("sample:<id>", "index") with nestedIsEnabled disabled.
export const SAMPLE_TOTAL_CAP = 5000;
const TABLE = "ocr_samples";
const INDEX_KEY = "index";

type SampleDatabase = InstanceType<typeof GoodDB>;

export interface StoredSampleLabels {
  value: string | null;
  date: string | null;
  time: string | null;
  ampm: "AM" | "PM" | null;
}

export type SampleSource = "rule" | "classifier" | "server" | "ai";

export interface SampleIndexEntry {
  id: string;
  createdAt: string;
  corrected: boolean;
}

export interface StoredSample extends SampleIndexEntry {
  image: string;
  mimeType: string;
  labels: StoredSampleLabels;
  source: SampleSource;
}

export function sampleDbPath(): string {
  const configured = process.env.OCR_SAMPLES_DB_PATH?.trim();
  if (configured) return path.resolve(configured);
  return path.join(process.cwd(), "prisma", "ocr-samples.db");
}

let dbPromise: Promise<SampleDatabase | null> | null = null;

function createDb(): SampleDatabase | null {
  try {
    const file = sampleDbPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    return new GoodDB(new SQLiteDriver({ path: file }), {
      table: TABLE,
      nestedIsEnabled: false,
    });
  } catch (error) {
    // Only sample saving is skipped; readings and the rest of the app are unaffected.
    console.warn(
      "[ocr-samples] storage unavailable:",
      error instanceof Error ? error.message : "unknown error",
    );
    return null;
  }
}

async function getDb(): Promise<SampleDatabase | null> {
  if (!dbPromise) dbPromise = Promise.resolve(createDb());
  return dbPromise;
}

function isEntry(value: unknown): value is SampleIndexEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === "string" &&
    typeof entry.createdAt === "string" &&
    typeof entry.corrected === "boolean"
  );
}

async function readIndex(db: SampleDatabase): Promise<SampleIndexEntry[]> {
  const value = await db.get(INDEX_KEY);
  return Array.isArray(value) ? value.filter(isEntry) : [];
}

async function writeIndex(db: SampleDatabase, index: SampleIndexEntry[]): Promise<void> {
  await db.set(INDEX_KEY, index);
}

function pickEvictions(
  index: SampleIndexEntry[],
  overflow: number,
): SampleIndexEntry[] {
  // Oldest uncorrected samples first, then the oldest corrected ones.
  const evicted = index.filter((entry) => !entry.corrected).slice(0, overflow);
  if (evicted.length < overflow) {
    const rest = index
      .filter((entry) => entry.corrected)
      .slice(0, overflow - evicted.length);
    evicted.push(...rest);
  }
  return evicted;
}

export async function saveSample(input: {
  imageBase64: string;
  mimeType: "image/jpeg" | "image/png";
  labels: StoredSampleLabels;
  source: SampleSource;
  corrected: boolean;
}): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  const key = `sample:${randomUUID().replace(/-/g, "").slice(0, 20)}`;
  try {
    const index = await readIndex(db);
    const entry: SampleIndexEntry = {
      id: key.slice("sample:".length),
      createdAt: new Date().toISOString(),
      corrected: input.corrected,
    };
    const next = [...index, entry];
    const overflow = next.length - SAMPLE_TOTAL_CAP;
    const evicted = overflow > 0 ? pickEvictions(next, overflow) : [];
    const evictedIds = new Set(evicted.map((item) => item.id));
    const finalIndex = next.filter((item) => !evictedIds.has(item.id));

    await db.set(key, {
      image: input.imageBase64,
      mimeType: input.mimeType,
      labels: input.labels,
      source: input.source,
      corrected: input.corrected,
      createdAt: entry.createdAt,
    });
    try {
      await writeIndex(db, finalIndex);
    } catch (error) {
      // Roll the sample back so the index and samples stay consistent.
      try {
        await db.delete(key);
      } catch {
        // Best-effort rollback; the index was not updated either way.
      }
      throw error;
    }
    for (const gone of evicted) {
      try {
        await db.delete(`sample:${gone.id}`);
      } catch {
        // An orphaned row is invisible to the index; it never affects readings.
      }
    }
    return true;
  } catch (error) {
    console.warn(
      "[ocr-samples] save skipped:",
      error instanceof Error ? error.message : "unknown error",
    );
    return false;
  }
}

export async function closeSampleStore(): Promise<void> {
  const db = await getDb();
  dbPromise = null;
  if (!db) return;
  try {
    const driver = db.driver as unknown as { db?: { close?: () => void } };
    driver.db?.close?.();
  } catch {
    // Closing is best-effort (tests and graceful shutdown).
  }
}

export async function sampleCounts(): Promise<{ total: number; corrected: number } | null> {
  const db = await getDb();
  if (!db) return null;
  try {
    const index = await readIndex(db);
    return { total: index.length, corrected: index.filter((entry) => entry.corrected).length };
  } catch (error) {
    console.warn(
      "[ocr-samples] counts unavailable:",
      error instanceof Error ? error.message : "unknown error",
    );
    return null;
  }
}

export async function* iterateSamples(): AsyncGenerator<StoredSample> {
  const db = await getDb();
  if (!db) return;
  const index = await readIndex(db);
  for (const entry of index) {
    try {
      const value = await db.get(`sample:${entry.id}`);
      if (!value || typeof value.image !== "string") continue;
      const labels = value.labels ?? {};
      yield {
        id: entry.id,
        createdAt: entry.createdAt,
        corrected: entry.corrected,
        image: value.image,
        mimeType: typeof value.mimeType === "string" ? value.mimeType : "image/jpeg",
        labels: {
          value: typeof labels.value === "string" ? labels.value : null,
          date: typeof labels.date === "string" ? labels.date : null,
          time: typeof labels.time === "string" ? labels.time : null,
          ampm: labels.ampm === "AM" || labels.ampm === "PM" ? labels.ampm : null,
        },
        source:
          value.source === "classifier" || value.source === "server" || value.source === "ai"
            ? value.source
            : "rule",
      };
    } catch {
      continue;
    }
  }
}

export async function deleteAllSamples(): Promise<number | null> {
  const db = await getDb();
  if (!db) return null;
  try {
    const index = await readIndex(db);
    for (const entry of index) {
      try {
        await db.delete(`sample:${entry.id}`);
      } catch {
        // Continue; the index reset below hides any leftovers.
      }
    }
    await writeIndex(db, []);
    return index.length;
  } catch (error) {
    console.warn(
      "[ocr-samples] delete failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return null;
  }
}
