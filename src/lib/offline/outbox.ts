import { nanoid } from "nanoid";
import type { InsulinTypeInput, InsulinTypeUpdateInput, ReadingInput } from "@/types/domain";
import { idbDelete, idbGetAllByAccount, idbPut, idbClearByAccount, OFFLINE_STORES } from "@/lib/offline/db";

export type OutboxOperation =
  | { kind: "insulinType:create"; patientId: string; clientId: string; localId: string; input: InsulinTypeInput }
  | { kind: "reading:create"; patientId: string; clientId: string; input: ReadingInput }
  | { kind: "reading:update"; patientId: string; readingId: string; input: ReadingInput }
  | { kind: "reading:delete"; patientId: string; readingId: string }
  | { kind: "insulinType:update"; patientId: string; typeId: string; input: InsulinTypeUpdateInput }
  | { kind: "insulinType:delete"; patientId: string; typeId: string };

export interface OutboxItem {
  id: string;
  accountId: string;
  createdAt: number;
  attempts: number;
  nextAttemptAt: number;
  status: "pending" | "needs_review";
  error?: string | null;
  operation: OutboxOperation;
}

export const QUEUED_EVENT = "sukrify:queued";
export const OUTBOX_CHANGED_EVENT = "sukrify:outbox-changed";
export const DUPLICATES_EVENT = "sukrify:duplicates";
export const OUTBOX_ERROR_EVENT = "sukrify:outbox-error";
export const SYNC_NOW_EVENT = "sukrify:sync-now";

const CHANNEL_NAME = "sukrify-outbox";
const SYNC_TAG = "sukrify-outbox";

let accountId: string | null = null;
let channel: BroadcastChannel | null = null;

export function getOfflineAccountId(): string | null {
  return accountId;
}

export function setOfflineAccountId(id: string | null): void {
  accountId = id;
}

export function newClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `c_${nanoid(22)}`;
}

export function tempReadingId(clientId: string): string {
  return `tmp_${clientId}`;
}

export function tempInsulinTypeId(clientId: string): string {
  return `ltmp_${clientId}`;
}

export function isTempId(id: string): boolean {
  return id.startsWith("tmp_") || id.startsWith("ltmp_");
}

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  if (!channel) channel = new BroadcastChannel(CHANNEL_NAME);
  return channel;
}

function emitOutboxChanged(origin: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(OUTBOX_CHANGED_EVENT, { detail: { accountId, origin } }),
  );
  getChannel()?.postMessage({ type: "changed", accountId });
}

export function emitQueued(operation: OutboxOperation): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(QUEUED_EVENT, { detail: operation }));
}

export function subscribeOutbox(listener: (accountId: string | null) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onLocal = () => listener(accountId);
  window.addEventListener(OUTBOX_CHANGED_EVENT, onLocal);
  const broadcast = getChannel();
  const onMessage = (event: MessageEvent) => {
    if (event.data?.type === "changed") listener(event.data.accountId ?? null);
  };
  broadcast?.addEventListener("message", onMessage);
  return () => {
    window.removeEventListener(OUTBOX_CHANGED_EVENT, onLocal);
    broadcast?.removeEventListener("message", onMessage);
  };
}

export async function registerBackgroundSync(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const sync = (registration as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    }).sync;
    await sync?.register(SYNC_TAG);
  } catch {
    // Background Sync is a progressive enhancement; the in-app retry still runs.
  }
}

export async function listOutbox(account: string): Promise<OutboxItem[]> {
  const items = await idbGetAllByAccount<OutboxItem>(OFFLINE_STORES.outbox, account);
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function countOutbox(account: string): Promise<number> {
  return (await listOutbox(account)).length;
}

export async function outboxSummary(account: string): Promise<{ pending: number; needsReview: number }> {
  const items = await listOutbox(account);
  return {
    pending: items.filter((item) => item.status === "pending").length,
    needsReview: items.filter((item) => item.status === "needs_review").length,
  };
}

async function putItem(item: OutboxItem): Promise<void> {
  await idbPut(OFFLINE_STORES.outbox, item);
  void registerBackgroundSync();
  emitOutboxChanged("queue");
}

export async function removeOutboxItem(id: string): Promise<void> {
  await idbDelete(OFFLINE_STORES.outbox, id);
  emitOutboxChanged("sync");
}

export async function markOutboxItem(
  item: OutboxItem,
  patch: Partial<Pick<OutboxItem, "attempts" | "nextAttemptAt" | "status" | "error">>,
): Promise<void> {
  await idbPut(OFFLINE_STORES.outbox, { ...item, ...patch });
  emitOutboxChanged("sync");
}

export async function clearOutbox(account: string): Promise<void> {
  await idbClearByAccount(OFFLINE_STORES.outbox, account);
  emitOutboxChanged("clear");
}

async function findItem(
  account: string,
  predicate: (item: OutboxItem) => boolean,
): Promise<OutboxItem | null> {
  const items = await listOutbox(account);
  return items.find(predicate) ?? null;
}

function createItem(account: string, operation: OutboxOperation): OutboxItem {
  const now = Date.now();
  return {
    id: `ob_${nanoid(18)}`,
    accountId: account,
    createdAt: now,
    attempts: 0,
    nextAttemptAt: 0,
    status: "pending",
    error: null,
    operation,
  };
}

/**
 * Adds an operation to the per-account outbox. Repeated edits/creates are
 * coalesced so a long offline session uploads the final state only.
 */
export async function enqueueOperation(
  account: string,
  operation: OutboxOperation,
): Promise<OutboxItem> {
  if (operation.kind === "reading:update") {
    const pendingDelete = await findItem(
      account,
      (item) =>
        item.operation.kind === "reading:delete" &&
        item.operation.readingId === operation.readingId,
    );
    if (pendingDelete) return pendingDelete;

    const existingCreate = isTempId(operation.readingId)
      ? await findItem(
          account,
          (item) =>
            item.operation.kind === "reading:create" &&
            tempReadingId(item.operation.clientId) === operation.readingId,
        )
      : null;
    if (existingCreate?.operation.kind === "reading:create") {
      const updated: OutboxItem = {
        ...existingCreate,
        operation: { ...existingCreate.operation, input: operation.input },
        status: "pending",
        error: null,
      };
      await putItem(updated);
      return updated;
    }

    const existingUpdate = await findItem(
      account,
      (item) =>
        item.operation.kind === "reading:update" &&
        item.operation.readingId === operation.readingId,
    );
    if (existingUpdate?.operation.kind === "reading:update") {
      const updated: OutboxItem = {
        ...existingUpdate,
        operation: { ...existingUpdate.operation, input: operation.input },
        status: "pending",
        error: null,
      };
      await putItem(updated);
      return updated;
    }
  }

  if (operation.kind === "reading:delete") {
    const existingCreate = isTempId(operation.readingId)
      ? await findItem(
          account,
          (item) =>
            item.operation.kind === "reading:create" &&
            tempReadingId(item.operation.clientId) === operation.readingId,
        )
      : null;
    if (existingCreate) {
      await removeOutboxItem(existingCreate.id);
      return existingCreate;
    }
    const updates = await listOutbox(account);
    for (const item of updates) {
      if (
        item.operation.kind === "reading:update" &&
        item.operation.readingId === operation.readingId
      ) {
        await removeOutboxItem(item.id);
      }
    }
  }

  if (operation.kind === "insulinType:update") {
    if (isTempId(operation.typeId)) {
      const createItem = await findItem(
        account,
        (item) =>
          item.operation.kind === "insulinType:create" &&
          item.operation.localId === operation.typeId,
      );
      if (createItem?.operation.kind === "insulinType:create") {
        const merged: OutboxItem = {
          ...createItem,
          operation: {
            ...createItem.operation,
            input: {
              name: operation.input.name?.trim() || createItem.operation.input.name,
              kind: operation.input.kind ?? createItem.operation.input.kind,
            },
          },
          status: "pending",
          error: null,
        };
        await putItem(merged);
        return merged;
      }
    }
    const existing = await findItem(
      account,
      (item) =>
        item.operation.kind === "insulinType:update" &&
        item.operation.typeId === operation.typeId,
    );
    if (existing?.operation.kind === "insulinType:update") {
      const merged = {
        ...existing.operation.input,
        ...operation.input,
      };
      const updated: OutboxItem = {
        ...existing,
        operation: { ...existing.operation, input: merged },
        status: "pending",
        error: null,
      };
      await putItem(updated);
      return updated;
    }
  }

  if (operation.kind === "insulinType:delete") {
    const existing = await findItem(
      account,
      (item) =>
        (item.operation.kind === "insulinType:update" ||
          item.operation.kind === "insulinType:create") &&
        (item.operation.kind === "insulinType:create"
          ? item.operation.localId === operation.typeId
          : item.operation.typeId === operation.typeId),
    );
    if (existing) {
      await removeOutboxItem(existing.id);
      if (isTempId(operation.typeId)) return existing;
    }
  }

  const item = createItem(account, operation);
  await putItem(item);
  emitQueued(operation);
  return item;
}
