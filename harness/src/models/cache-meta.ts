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
  /** Last working runtime device string, for example "onnx · webgpu · q4f16". */
  device?: string;
  /** Last working ONNX dtype, for example q4f16. */
  dtype?: string;
  /** Last verification timestamp and verified bytes in Cache Storage. */
  verifiedAt?: string;
  verifiedBytes?: number;
}

export interface ModelCacheUsage {
  modelId: string;
  bytes: number;
  files: number;
}

export interface CacheInventory {
  byModel: Record<string, { bytes: number; files: number; weightBytes?: number; partial?: boolean; artifactUrls?: string[] }>;
  totalBytes: number;
  totalFiles: number;
  scanned: boolean;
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

/** Explicit delete path only. Called from the Models & Storage sidebar. */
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

/** Cache Storage slug for a model id ("org/Name" → "name"). */
export function modelCacheSlug(modelId: string): string {
  return String(modelId || '').split('/').pop()?.toLowerCase() || String(modelId || '').toLowerCase();
}

/** True when a cached URL belongs to model weights (ONNX or WebLLM shards). */
export function isModelWeightUrl(url: string): boolean {
  const u = String(url || '').toLowerCase();
  return /\.onnx(_data)?(?:\?|$)/.test(u)
    || /\.bin(?:\?|$)/.test(u)
    || /\.safetensors(?:\?|$)/.test(u)
    || (u.includes('/mlc') && (u.includes('params_shard') || u.includes('.wasm') || u.includes('.bin')));
}

/** True when cached files constitute a substantial weight payload rather than tiny config/graph stubs. */
export function isCacheSizeComplete(
  totalBytes: number,
  weightBytes: number,
  expectedDownloadBytes?: number,
): boolean {
  if (totalBytes <= 0 || weightBytes <= 0) return false;
  if (!expectedDownloadBytes || expectedDownloadBytes <= 0) return true;
  const minRatio = expectedDownloadBytes >= 100 * 1024 * 1024 ? 0.15 : 0.1;
  const floor = Math.max(1024, Math.floor(expectedDownloadBytes * minRatio));
  return totalBytes >= floor;
}

/** Extract the ONNX dtype token from a cached file URL. */
export function weightDtypeFromUrl(url: string): string {
  const u = String(url || '').toLowerCase();
  const token = (name: string): boolean => new RegExp(`(?:^|[_.\\-/])${name}(?=[_.\\-/]|$)`).test(u);
  if (token('q4f16')) return 'q4f16';
  if (token('q4')) return 'q4';
  if (token('q8') || token('quantized')) return 'q8';
  if (token('int8')) return 'int8';
  if (token('uint8')) return 'uint8';
  if (token('fp16')) return 'fp16';
  if (token('fp32')) return 'fp32';
  if (token('bnb4')) return 'bnb4';
  if (/\.onnx(?:_data)?(?:\?|$)/.test(u)) return 'fp32';
  return '';
}

async function responseBytes(res: Response): Promise<number> {
  const header = Number(res.headers.get('content-length'));
  if (Number.isFinite(header) && header > 0) return header;
  try {
    return (await res.clone().blob()).size;
  } catch {
    return 0;
  }
}

/**
 * Scan Cache Storage for model files and group the real bytes by manifest id.
 * Used by the Models & Storage sidebar so the numbers reflect what is on disk.
 */
export async function scanModelCaches(modelIds: Array<{ id: string; runtime?: RuntimeKind; downloadBytes?: number }>): Promise<CacheInventory> {
  const inventory: CacheInventory = { byModel: {}, totalBytes: 0, totalFiles: 0, scanned: false };
  if (typeof caches === 'undefined' || !Array.isArray(modelIds) || !modelIds.length) return inventory;
  const matchers = modelIds
    .map((m) => ({ id: m.id, slug: modelCacheSlug(m.id), downloadBytes: m.downloadBytes }))
    .filter((m) => m.slug.length > 0)
    .sort((a, b) => b.slug.length - a.slug.length);
  const expectedById = new Map(matchers.map((m) => [m.id, m.downloadBytes]));
  try {
    inventory.scanned = true;
    for (const key of await caches.keys()) {
      const cache = await caches.open(key);
      const reqs = await cache.keys();
      for (const req of reqs) {
        const url = String(req.url || '');
        const low = url.toLowerCase();
        const match = matchers.find((m) => low.includes(m.slug));
        if (!match) continue;
        if (!/huggingface|mlc|onnx|transformers/i.test(low) && !/transformers|webllm|mlc/i.test(key)) continue;
        let bytes = 0;
        try {
          const res = await cache.match(req);
          if (res) bytes = await responseBytes(res);
        } catch { /* skip unreadable entry */ }
        const entry = inventory.byModel[match.id] || { bytes: 0, files: 0, weightBytes: 0, partial: false, artifactUrls: [] };
        entry.bytes += bytes;
        entry.files += 1;
        if (isModelWeightUrl(low)) entry.weightBytes = (entry.weightBytes || 0) + bytes;
        if (entry.artifactUrls && entry.artifactUrls.length < 32) entry.artifactUrls.push(url);
        inventory.byModel[match.id] = entry;
        inventory.totalBytes += bytes;
        inventory.totalFiles += 1;
      }
    }
    for (const [id, entry] of Object.entries(inventory.byModel)) {
      const expected = expectedById.get(id);
      entry.partial = !isCacheSizeComplete(entry.bytes, entry.weightBytes || 0, expected);
    }
    return inventory;
  } catch {
    return inventory;
  }
}

/** Delete every cached file for one model id (used by explicit delete). */
export async function deleteModelCacheFiles(modelId: string): Promise<number> {
  if (typeof caches === 'undefined') return 0;
  const slug = modelCacheSlug(modelId);
  let removed = 0;
  try {
    for (const key of await caches.keys()) {
      const cache = await caches.open(key);
      const reqs = await cache.keys();
      for (const req of reqs) {
        const rawUrl = String(req.url || '');
        let low = rawUrl.toLowerCase();
        try { low = decodeURIComponent(low); } catch { /* keep raw */ }
        if (!low.includes(slug)) continue;
        if (!/huggingface|hf\.co|xethub|mlc|onnx|transformers/i.test(low) && !/transformers|webllm|mlc/i.test(key)) continue;
        if (await cache.delete(req)) removed += 1;
      }
    }
  } catch {
    /* ignore */
  }
  return removed;
}

export interface CacheVerificationResult {
  ok: boolean;
  exists: boolean;
  complete?: boolean;
  files: number;
  weightFiles?: number;
  verifiedBytes: number;
  artifactUrls?: string[];
  cacheBackend?: 'cache' | 'indexeddb' | 'none';
  reason?: string;
}

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const subtle = typeof crypto !== 'undefined' ? crypto.subtle : undefined;
  if (!subtle || typeof subtle.digest !== 'function') return '';
  const digest = await subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Verify cached model files exist, are non-empty, and match any per-file SHA-256 hashes in manifest.integrity. */
export async function verifyModelCache(
  modelId: string,
  integrity?: Record<string, string>,
  opts?: { expectedDownloadBytes?: number },
): Promise<CacheVerificationResult> {
  if (typeof caches === 'undefined') {
    const meta = await getMeta(modelId);
    return {
      ok: Boolean(meta),
      exists: Boolean(meta),
      complete: Boolean(meta),
      files: meta ? 1 : 0,
      weightFiles: meta ? 1 : 0,
      verifiedBytes: meta ? meta.bytes : 0,
      artifactUrls: [],
      cacheBackend: meta ? 'indexeddb' : 'none',
      reason: meta ? undefined : 'Cache Storage unavailable.',
    };
  }
  const slug = modelCacheSlug(modelId);
  const hashEntries = Object.entries(integrity || {}).filter(([k, v]) => k !== 'strategy' && /^[0-9a-f]{64}$/i.test(String(v || '').trim()));
  let files = 0;
  let weightFiles = 0;
  let weightBytes = 0;
  let verifiedBytes = 0;
  let hasWeight = false;
  const artifactUrls: string[] = [];
  try {
    for (const key of await caches.keys()) {
      const cache = await caches.open(key);
      const reqs = await cache.keys();
      for (const req of reqs) {
        const url = String(req.url || '');
        const low = url.toLowerCase();
        if (!low.includes(slug)) continue;
        if (!/huggingface|mlc|onnx|transformers/i.test(low) && !/transformers|webllm|mlc/i.test(key)) continue;
        const res = await cache.match(req);
        if (!res) continue;
        if (res.status && res.status >= 400) {
          return { ok: false, exists: true, complete: false, files, weightFiles, verifiedBytes, artifactUrls, cacheBackend: 'cache', reason: `Cached artifact returned HTTP ${res.status}.` };
        }
        const bytes = await responseBytes(res);
        if (bytes <= 0) {
          return { ok: false, exists: true, complete: false, files, weightFiles, verifiedBytes, artifactUrls, cacheBackend: 'cache', reason: `Cached file ${url.split('/').pop() || ''} is empty.` };
        }
        if (isModelWeightUrl(low) || /params_shard|tokenizer|ndarray-cache/i.test(low)) {
          hasWeight = true;
        }
        if (isModelWeightUrl(low)) {
          weightFiles += 1;
          weightBytes += bytes;
        }
        if (hashEntries.length) {
          const matchedHash = hashEntries.find(([suffix]) => low.includes(suffix.toLowerCase()));
          if (matchedHash) {
            const actual = await sha256Hex(await res.clone().arrayBuffer());
            if (actual && actual.toLowerCase() !== matchedHash[1].toLowerCase()) {
              return { ok: false, exists: true, complete: false, files, weightFiles, verifiedBytes, artifactUrls, cacheBackend: 'cache', reason: `Checksum mismatch for ${matchedHash[0]}.` };
            }
          }
        }
        files += 1;
        verifiedBytes += bytes;
        if (artifactUrls.length < 64) artifactUrls.push(url);
      }
    }
    if (files === 0) {
      return { ok: false, exists: false, complete: false, files: 0, weightFiles: 0, verifiedBytes: 0, artifactUrls: [], cacheBackend: 'cache', reason: 'No cached files found on disk.' };
    }
    if (!hasWeight && verifiedBytes < 1024) {
      return { ok: false, exists: true, complete: false, files, weightFiles, verifiedBytes, artifactUrls, cacheBackend: 'cache', reason: 'Model weights appear incomplete.' };
    }
    if (opts?.expectedDownloadBytes && !isCacheSizeComplete(verifiedBytes, weightBytes, opts.expectedDownloadBytes)) {
      return { ok: false, exists: true, complete: false, files, weightFiles, verifiedBytes, artifactUrls, cacheBackend: 'cache', reason: 'Only partial model files are cached on disk; remaining weight files still need to download.' };
    }
    return { ok: true, exists: true, complete: true, files, weightFiles, verifiedBytes, artifactUrls, cacheBackend: 'cache' };
  } catch (err) {
    return { ok: false, exists: false, complete: false, files, weightFiles, verifiedBytes, artifactUrls, cacheBackend: 'cache', reason: String((err as Error)?.message || err) };
  }
}

export interface CacheReconciliation {
  installed: ModelMetaEntry[];
  evicted: ModelMetaEntry[];
  updatesAvailable: Array<{ modelId: string; installedVersion: string; latestVersion: string }>;
}

/** Detect missing/evicted caches (e.g. cleared by browser under storage pressure) and manifest version updates. */
export async function reconcileModelCaches(
  manifests: Array<{ id: string; version: string; runtime?: RuntimeKind; downloadBytes?: number }>,
): Promise<CacheReconciliation> {
  const metas = await listMeta();
  const inventory = await scanModelCaches(manifests);
  const installed: ModelMetaEntry[] = [];
  const evicted: ModelMetaEntry[] = [];
  const updatesAvailable: Array<{ modelId: string; installedVersion: string; latestVersion: string }> = [];
  const byId = new Map(manifests.map((m) => [m.id, m]));

  for (const meta of metas) {
    const inv = inventory.scanned ? inventory.byModel[meta.modelId] : undefined;
    const onDisk = inventory.scanned ? (inv ? inv.bytes : 0) : meta.bytes;
    if (inventory.scanned && (onDisk <= 0 || inv?.partial)) {
      evicted.push(meta);
      await deleteMeta(meta.modelId);
      continue;
    }
    installed.push(meta);
    const man = byId.get(meta.modelId);
    if (man && man.version && meta.version && man.version !== 'legacy' && meta.version !== man.version) {
      updatesAvailable.push({ modelId: meta.modelId, installedVersion: meta.version, latestVersion: man.version });
    }
  }
  return { installed, evicted, updatesAvailable };
}
