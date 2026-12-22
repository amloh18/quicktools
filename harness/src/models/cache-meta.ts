/* Device-scoped model metadata (IndexedDB `quiktools_device_meta`).
   Not tied to auth: shared by guests and logged-in users on this device.
   `installed` is written only after worker initialization succeeds.
   Deletion happens only through deleteModel() from the explicit Delete button. */
import type { RuntimeKind } from '../types';

export interface ModelMetaEntry {
  modelId: string;
  version: string;
  runtime: RuntimeKind;
  bytes: number;
  installedAt: string;
  lastUsedAt: string;
}

const DB_NAME = 'quiktools_device_meta';
const DB_VERSION = 1;
const STORE = 'models';
const memFallback = new Map<string, ModelMetaEntry>();
let dbPromise: Promise<IDBDatabase> | null = null;
let dbBroken = false;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const pending = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'modelId' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
    req.onblocked = () => reject(new Error('IndexedDB blocked'));
  }).catch((err: unknown) => {
    dbBroken = true;
    throw err;
  });
  dbPromise = pending;
  return pending;
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then((db) => new Promise<T>((resolve, reject) => {
    try {
      const t = db.transaction(STORE, mode);
      const req = run(t.objectStore(STORE));
      req.onsuccess = () => resolve(req.result as T);
      req.onerror = () => reject(req.error || new Error('device meta request failed'));
    } catch (err) {
      reject(err);
    }
  }));
}

export async function getMeta(modelId: string): Promise<ModelMetaEntry | null> {
  if (dbBroken) return memFallback.get(modelId) || null;
  try {
    const value = await tx<ModelMetaEntry | undefined>('readonly', (s) => s.get(modelId));
    return value || memFallback.get(modelId) || null;
  } catch {
    return memFallback.get(modelId) || null;
  }
}

export async function listMeta(): Promise<ModelMetaEntry[]> {
  if (dbBroken) return Array.from(memFallback.values());
  try {
    const values = await tx<ModelMetaEntry[]>('readonly', (s) => s.getAll());
    return Array.isArray(values) ? values : Array.from(memFallback.values());
  } catch {
    return Array.from(memFallback.values());
  }
}

export async function putMeta(entry: ModelMetaEntry): Promise<void> {
  memFallback.set(entry.modelId, entry);
  if (dbBroken) return;
  try {
    await tx('readwrite', (s) => s.put(entry));
  } catch {
    /* fallback map already holds the entry */
  }
}

export async function touchMeta(modelId: string): Promise<void> {
  const existing = await getMeta(modelId);
  if (!existing) return;
  existing.lastUsedAt = new Date().toISOString();
  await putMeta(existing);
}

/** Explicit delete path only. Called from the Models & Storage modal. */
export async function deleteMeta(modelId: string): Promise<void> {
  memFallback.delete(modelId);
  if (dbBroken) return;
  try {
    await tx('readwrite', (s) => s.delete(modelId));
  } catch {
    /* ignore */
  }
}

export async function cacheSize(): Promise<{ quota: number; usage: number; free: number } | null> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      const quota = Number(est.quota) || 0;
      const usage = Number(est.usage) || 0;
      return { quota, usage, free: Math.max(0, quota - usage) };
    }
  } catch {
    /* ignore */
  }
  return null;
}
