import type { BatchDraft } from "@/components/batch/batch-types";
import { idbDelete, idbGet, idbPut, OFFLINE_STORES } from "@/lib/offline/db";

export interface StoredDraftRow {
  draft: Omit<BatchDraft, "imageUrl">;
  blob?: Blob;
  ocrBlob?: Blob;
  fullBlob?: Blob;
}

export interface StoredDrafts {
  patientId: string;
  savedAt: number;
  rows: StoredDraftRow[];
}

export async function saveBatchDrafts(patientId: string, rows: StoredDraftRow[]): Promise<void> {
  if (rows.length === 0) {
    await idbDelete(OFFLINE_STORES.drafts, patientId);
    return;
  }
  await idbPut(OFFLINE_STORES.drafts, {
    patientId,
    savedAt: Date.now(),
    rows,
  } satisfies StoredDrafts);
}

export async function loadBatchDrafts(patientId: string): Promise<StoredDrafts | null> {
  const stored = await idbGet<StoredDrafts>(OFFLINE_STORES.drafts, patientId);
  if (!stored || !Array.isArray(stored.rows) || stored.rows.length === 0) return null;
  return stored;
}

export async function clearBatchDrafts(patientId: string): Promise<void> {
  await idbDelete(OFFLINE_STORES.drafts, patientId);
}
