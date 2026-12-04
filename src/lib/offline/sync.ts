import { nanoid } from "nanoid";
import type { InsulinTypeDTO, OwnerPatient, ReadingDTO, ReadingInput } from "@/types/domain";
import { getClientId } from "@/lib/data/client-id";
import {
  cachePatient,
  readCachedPatient,
  replaceInsulinType,
  replaceReading,
  updateCachedLists,
  updateCachedPatient,
} from "@/lib/offline/cache";
import {
  DUPLICATES_EVENT,
  OUTBOX_ERROR_EVENT,
  listOutbox,
  markOutboxItem,
  removeOutboxItem,
  type OutboxItem,
  type OutboxOperation,
} from "@/lib/offline/outbox";

const LOCK_KEY = "sukrify.sync.lock";
const LOCK_TTL_MS = 30_000;
const TAB_ID = nanoid(10);
const MAX_BACKOFF_MS = 60_000;

let syncing = false;
let currentAccountId: string | null = null;
let backoffMs = 2_000;
let retryAt = 0;
let retryTimer: number | null = null;

class SyncHttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.name = "SyncHttpError";
    this.status = status;
    this.code = code;
  }
}

class NetworkFailure extends Error {}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        "content-type": "application/json",
        "x-sukrify-client-id": getClientId(),
        ...init.headers,
      },
      cache: "no-store",
      credentials: "same-origin",
    });
  } catch {
    throw new NetworkFailure("network_error");
  }
  if (!response.ok) {
    let code = "internal_error";
    try {
      const payload = (await response.json()) as { error?: string };
      code = payload.error ?? code;
    } catch {
      // Keep the generic code; the status is enough for decisions.
    }
    throw new SyncHttpError(response.status, code);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function acquireLock(): boolean {
  try {
    const now = Date.now();
    const raw = window.localStorage.getItem(LOCK_KEY);
    const parsed = raw ? (JSON.parse(raw) as { tab?: string; expires?: number }) : null;
    if (parsed?.tab && parsed.tab !== TAB_ID && (parsed.expires ?? 0) > now) return false;
    window.localStorage.setItem(
      LOCK_KEY,
      JSON.stringify({ tab: TAB_ID, expires: now + LOCK_TTL_MS }),
    );
    return true;
  } catch {
    // No storage access: syncing in this tab is still better than not syncing.
    return true;
  }
}

function releaseLock(): void {
  try {
    const raw = window.localStorage.getItem(LOCK_KEY);
    const parsed = raw ? (JSON.parse(raw) as { tab?: string }) : null;
    if (parsed?.tab === TAB_ID) window.localStorage.removeItem(LOCK_KEY);
  } catch {
    // Ignore storage failures.
  }
}

function priority(operation: OutboxOperation["kind"]): number {
  if (operation === "insulinType:create") return 0;
  if (operation === "reading:create") return 1;
  if (operation.endsWith("update")) return 2;
  return 3;
}

function resolveInsulinIds(
  input: ReadingInput,
  insulinIds: Map<string, string>,
): ReadingInput | null {
  for (const dose of input.insulinDoses ?? []) {
    if (dose.insulinTypeId.startsWith("ltmp_")) {
      const resolved = insulinIds.get(dose.insulinTypeId);
      if (!resolved) return null;
    }
  }
  return {
    ...input,
    insulinDoses: (input.insulinDoses ?? []).map((dose) => ({
      ...dose,
      insulinTypeId: dose.insulinTypeId.startsWith("ltmp_")
        ? (insulinIds.get(dose.insulinTypeId) as string)
        : dose.insulinTypeId,
    })),
  };
}

async function applyReadingCreates(
  patientId: string,
  inputs: Array<{ clientId: string; input: ReadingInput }>,
): Promise<void> {
  const payload = await api<{
    readings: ReadingDTO[];
    duplicates: Array<{ clientId: string | null; kind: "exact" | "possible" }>;
  }>(`/api/patients/${encodeURIComponent(patientId)}/readings`, {
    method: "POST",
    body: JSON.stringify({ readings: inputs.map(({ clientId, input }) => ({ ...input, clientId })) }),
  });
  const duplicateClientIds = new Set(
    payload.duplicates
      .map((entry) => entry.clientId)
      .filter((value): value is string => Boolean(value)),
  );
  await updateCachedPatient(patientId, (patient) => {
    let next: OwnerPatient = patient;
    for (const reading of payload.readings) {
      const tempId = reading.clientId ? `tmp_${reading.clientId}` : null;
      const duplicateWarning = Boolean(reading.clientId && duplicateClientIds.has(reading.clientId));
      if (tempId) {
        next = { ...next, readings: next.readings.filter((item) => item.id !== tempId) };
      }
      next = replaceReading(next, {
        ...reading,
        pendingSync: false,
        duplicateWarning: duplicateWarning || undefined,
      });
    }
    return next;
  });
  await updateCachedLists((lists) => ({
    ...lists,
    patients: lists.patients.map((entry) =>
      entry.id === patientId ? { ...entry, updatedAt: new Date().toISOString() } : entry,
    ),
  }));
  if (duplicateClientIds.size > 0 && typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(DUPLICATES_EVENT, {
        detail: { patientId, count: duplicateClientIds.size },
      }),
    );
  }
}

async function applyInsulinCreate(
  patientId: string,
  localId: string,
  clientId: string,
  input: { name: string; kind: string },
): Promise<InsulinTypeDTO> {
  const payload = await api<{ insulinType: InsulinTypeDTO }>(
    `/api/patients/${encodeURIComponent(patientId)}/insulin-types`,
    { method: "POST", body: JSON.stringify({ ...input, clientId }) },
  );
  const serverType = payload.insulinType;
  await updateCachedPatient(patientId, (patient) => {
    const insulinTypes = patient.insulinTypes.map((type) =>
      type.id === localId ? { ...serverType, pendingSync: false } : type,
    );
    const readings = patient.readings.map((reading) => ({
      ...reading,
      insulinDoses: reading.insulinDoses.map((dose) =>
        dose.insulinTypeId === localId
          ? {
              ...dose,
              insulinTypeId: serverType.id,
              insulinType: { id: serverType.id, name: serverType.name, kind: serverType.kind },
            }
          : dose,
      ),
    }));
    return { ...patient, insulinTypes, readings };
  });
  await updateCachedLists((lists) => ({
    ...lists,
    patients: lists.patients.map((entry) =>
      entry.id === patientId
        ? {
            ...entry,
            insulinTypes: entry.insulinTypes.map((type) =>
              type.id === localId ? { ...serverType, pendingSync: false } : type,
            ),
          }
        : entry,
    ),
  }));
  return serverType;
}

function needsReview(item: OutboxItem, code: string): Promise<void> {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OUTBOX_ERROR_EVENT, { detail: { code } }));
  }
  return markOutboxItem(item, { status: "needs_review", error: code });
}

/**
 * Uploads the outbox in per-patient order: insulin types first, then reading
 * creates, then edits, then deletes. Server-side client ids make every retry
 * idempotent, so an interrupted chunk can be replayed safely.
 */
export async function syncNow(accountId?: string | null): Promise<void> {
  const account = accountId ?? currentAccountId;
  if (!account || syncing) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  if (Date.now() < retryAt) return;
  if (!acquireLock()) return;
  syncing = true;
  try {
    const items = await listOutbox(account);
    if (items.length === 0) {
      backoffMs = 2_000;
      return;
    }
    const insulinIds = new Map<string, string>();
    const processed = new Set<string>();
    let uploadedSomething = false;
    const ordered = [...items].sort((a, b) => {
      const patientCompare = a.operation.patientId.localeCompare(b.operation.patientId);
      if (patientCompare !== 0) return patientCompare;
      const priorityCompare = priority(a.operation.kind) - priority(b.operation.kind);
      if (priorityCompare !== 0) return priorityCompare;
      return a.createdAt - b.createdAt;
    });

    for (let index = 0; index < ordered.length; index += 1) {
      const item = ordered[index]!;
      const operation = item.operation;
      if (processed.has(item.id)) continue;
      if (item.status === "needs_review") continue;
      if (Date.now() < item.nextAttemptAt) continue;
      try {
        if (operation.kind === "insulinType:create") {
          const serverType = await applyInsulinCreate(
            operation.patientId,
            operation.localId,
            operation.clientId,
            operation.input,
          );
          insulinIds.set(operation.localId, serverType.id);
          processed.add(item.id);
          uploadedSomething = true;
          await removeOutboxItem(item.id);
          continue;
        }
        if (operation.kind === "reading:create") {
          const batch: Array<{ clientId: string; input: ReadingInput; item: OutboxItem }> = [];
          for (let cursor = index; cursor < ordered.length; cursor += 1) {
            const candidate = ordered[cursor]!;
            if (processed.has(candidate.id)) continue;
            if (candidate.status === "needs_review") continue;
            if (
              candidate.operation.kind !== "reading:create" ||
              candidate.operation.patientId !== operation.patientId
            ) {
              if (candidate.operation.patientId !== operation.patientId) break;
              continue;
            }
            const resolved = resolveInsulinIds(candidate.operation.input, insulinIds);
            if (!resolved) {
              processed.add(candidate.id);
              await needsReview(candidate, "invalid_insulin_type");
              continue;
            }
            batch.push({ clientId: candidate.operation.clientId, input: resolved, item: candidate });
            if (batch.length >= 100) break;
          }
          if (batch.length > 0) {
            try {
              await applyReadingCreates(
                operation.patientId,
                batch.map(({ clientId, input }) => ({ clientId, input })),
              );
              for (const entry of batch) {
                processed.add(entry.item.id);
                uploadedSomething = true;
                await removeOutboxItem(entry.item.id);
              }
            } catch (error) {
              if (error instanceof SyncHttpError && (error.status === 400 || error.status === 409)) {
                for (const entry of batch) {
                  processed.add(entry.item.id);
                  await needsReview(entry.item, error.code);
                }
                continue;
              }
              throw error;
            }
          }
          continue;
        }
        if (operation.kind === "reading:update") {
          if (operation.readingId.startsWith("tmp_")) {
            await removeOutboxItem(item.id);
            continue;
          }
          const resolved = resolveInsulinIds(operation.input, insulinIds);
          if (!resolved) {
            await needsReview(item, "invalid_insulin_type");
            continue;
          }
          try {
            const payload = await api<{ reading: ReadingDTO }>(
              `/api/patients/${encodeURIComponent(operation.patientId)}/readings/${encodeURIComponent(operation.readingId)}`,
              { method: "PATCH", body: JSON.stringify(resolved) },
            );
            await updateCachedPatient(operation.patientId, (patient) =>
              replaceReading(patient, payload.reading),
            );
          } catch (error) {
            if (!(error instanceof SyncHttpError) || error.status !== 404) throw error;
            await updateCachedPatient(operation.patientId, (patient) => ({
              ...patient,
              readings: patient.readings.filter((reading) => reading.id !== operation.readingId),
            }));
          }
          processed.add(item.id);
          uploadedSomething = true;
          await removeOutboxItem(item.id);
          continue;
        }
        if (operation.kind === "reading:delete") {
          if (!operation.readingId.startsWith("tmp_")) {
            try {
              await api(
                `/api/patients/${encodeURIComponent(operation.patientId)}/readings/${encodeURIComponent(operation.readingId)}`,
                { method: "DELETE" },
              );
            } catch (error) {
              if (!(error instanceof SyncHttpError) || error.status !== 404) throw error;
            }
          }
          await updateCachedPatient(operation.patientId, (patient) => ({
            ...patient,
            readings: patient.readings.filter((reading) => reading.id !== operation.readingId),
          }));
          processed.add(item.id);
          uploadedSomething = true;
          await removeOutboxItem(item.id);
          continue;
        }
        if (operation.kind === "insulinType:update") {
          if (operation.typeId.startsWith("ltmp_")) {
            await removeOutboxItem(item.id);
            continue;
          }
          try {
            const payload = await api<{ insulinType: InsulinTypeDTO }>(
              `/api/patients/${encodeURIComponent(operation.patientId)}/insulin-types/${encodeURIComponent(operation.typeId)}`,
              { method: "PATCH", body: JSON.stringify(operation.input) },
            );
            await updateCachedPatient(operation.patientId, (patient) =>
              replaceInsulinType(patient, payload.insulinType),
            );
          } catch (error) {
            if (!(error instanceof SyncHttpError) || error.status !== 404) throw error;
          }
          processed.add(item.id);
          uploadedSomething = true;
          await removeOutboxItem(item.id);
          continue;
        }
        if (operation.kind === "insulinType:delete") {
          if (!operation.typeId.startsWith("ltmp_")) {
            try {
              const payload = await api<{ insulinType: InsulinTypeDTO }>(
                `/api/patients/${encodeURIComponent(operation.patientId)}/insulin-types/${encodeURIComponent(operation.typeId)}`,
                { method: "DELETE" },
              );
              await updateCachedPatient(operation.patientId, (patient) =>
                replaceInsulinType(patient, payload.insulinType),
              );
            } catch (error) {
              if (!(error instanceof SyncHttpError)) throw error;
              if (error.status === 400 || error.status === 409) {
                await needsReview(item, error.code);
                continue;
              }
              if (error.status !== 404) throw error;
            }
          }
          processed.add(item.id);
          uploadedSomething = true;
          await removeOutboxItem(item.id);
          continue;
        }
      } catch (error) {
        if (error instanceof NetworkFailure) {
          backoffMs = Math.min(backoffMs * 2, MAX_BACKOFF_MS);
          retryAt = Date.now() + backoffMs;
          scheduleRetry(account);
          return;
        }
        if (error instanceof SyncHttpError) {
          if (error.status === 401 || error.status === 403 || error.status === 429) {
            retryAt = Date.now() + Math.max(backoffMs, 10_000);
            scheduleRetry(account);
            return;
          }
          await needsReview(item, error.code);
          continue;
        }
        await needsReview(item, "internal_error");
      }
    }
    if (uploadedSomething && typeof window !== "undefined") {
      window.dispatchEvent(new Event("sukrify:synced"));
    }
    backoffMs = 2_000;
    retryAt = 0;
  } finally {
    syncing = false;
    releaseLock();
  }
}

function scheduleRetry(account: string): void {
  if (typeof window === "undefined") return;
  if (retryTimer) window.clearTimeout(retryTimer);
  const delay = Math.max(1_000, retryAt - Date.now());
  retryTimer = window.setTimeout(() => {
    retryTimer = null;
    void syncNow(account);
  }, delay);
}

export function setSyncAccount(accountId: string | null): void {
  currentAccountId = accountId;
}

export function requestSyncNow(): void {
  retryAt = 0;
  backoffMs = 2_000;
  void syncNow(currentAccountId);
}

/** Clears the "needs attention" state so the user can retry after fixing it. */
export async function retryOutbox(accountId?: string | null): Promise<void> {
  const account = accountId ?? currentAccountId;
  if (!account) return;
  const items = await listOutbox(account);
  for (const item of items) {
    if (item.status === "needs_review") {
      await markOutboxItem(item, { status: "pending", error: null, nextAttemptAt: 0 });
    }
  }
  requestSyncNow();
}
