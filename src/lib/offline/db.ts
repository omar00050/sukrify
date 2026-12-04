const DB_NAME = "sukrify-offline";
const DB_VERSION = 1;

export const OFFLINE_STORES = {
  outbox: "outbox",
  cache: "cache",
  drafts: "drafts",
} as const;

export type OfflineStore = (typeof OFFLINE_STORES)[keyof typeof OFFLINE_STORES];

let dbPromise: Promise<IDBDatabase> | null = null;

export function hasIndexedDb(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openDatabase(): Promise<IDBDatabase> {
  if (!hasIndexedDb()) return Promise.reject(new Error("indexeddb_unavailable"));
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(OFFLINE_STORES.outbox)) {
        const store = db.createObjectStore(OFFLINE_STORES.outbox, { keyPath: "id" });
        store.createIndex("accountId", "accountId", { unique: false });
      }
      if (!db.objectStoreNames.contains(OFFLINE_STORES.cache)) {
        const store = db.createObjectStore(OFFLINE_STORES.cache, { keyPath: "key" });
        store.createIndex("accountId", "accountId", { unique: false });
      }
      if (!db.objectStoreNames.contains(OFFLINE_STORES.drafts)) {
        db.createObjectStore(OFFLINE_STORES.drafts, { keyPath: "patientId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("indexeddb_error"));
  });
  return dbPromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("indexeddb_error"));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("indexeddb_error"));
    transaction.onabort = () => reject(transaction.error ?? new Error("indexeddb_error"));
  });
}

export async function idbGet<T>(store: OfflineStore, key: string): Promise<T | null> {
  if (!hasIndexedDb()) return null;
  const db = await openDatabase();
  const request = db.transaction(store, "readonly").objectStore(store).get(key);
  const result = await requestResult<T | undefined>(request);
  return result ?? null;
}

export async function idbPut(store: OfflineStore, value: unknown): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openDatabase();
  const transaction = db.transaction(store, "readwrite");
  transaction.objectStore(store).put(value);
  await transactionDone(transaction);
}

export async function idbDelete(store: OfflineStore, key: string): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openDatabase();
  const transaction = db.transaction(store, "readwrite");
  transaction.objectStore(store).delete(key);
  await transactionDone(transaction);
}

export async function idbGetAll<T>(store: OfflineStore): Promise<T[]> {
  if (!hasIndexedDb()) return [];
  const db = await openDatabase();
  const request = db.transaction(store, "readonly").objectStore(store).getAll();
  return requestResult<T[]>(request);
}

export async function idbGetAllByAccount<T>(store: OfflineStore, accountId: string): Promise<T[]> {
  if (!hasIndexedDb()) return [];
  const db = await openDatabase();
  const request = db
    .transaction(store, "readonly")
    .objectStore(store)
    .index("accountId")
    .getAll(accountId);
  return requestResult<T[]>(request);
}

export async function idbClearByAccount(store: OfflineStore, accountId: string): Promise<void> {
  if (!hasIndexedDb()) return;
  const values = await idbGetAllByAccount<{ id: string; key?: string }>(store, accountId);
  const db = await openDatabase();
  const transaction = db.transaction(store, "readwrite");
  const objectStore = transaction.objectStore(store);
  for (const value of values) {
    objectStore.delete(store === OFFLINE_STORES.cache ? (value.key ?? value.id) : value.id);
  }
  await transactionDone(transaction);
}
