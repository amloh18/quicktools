/// <reference lib="webworker" />
/* Quiktools voice worker — Canary 180M Flash ONNX model caching and lifecycle.
   UNLOAD releases worker state and NEVER deletes cached weights. */
import type { WorkerEvent, WorkerRequest } from '../models/protocol';
import { errorCodeFromMessage } from '../models/protocol';

const VOICE_CACHE_NAME = 'quiktools-voice-v1';
const FALLBACK_FILES = ['config.json', 'vocab.txt', 'encoder-model.int8.onnx', 'decoder-model.int8.onnx'];
const scope = self as unknown as DedicatedWorkerGlobalScope;

function post(event: WorkerEvent): void {
  scope.postMessage(event);
}

let loadedModelId = '';
let cancelLoad = false;

interface HfTreeItem {
  type?: string;
  path?: string;
  size?: number;
}

async function resolveModelFiles(modelId: string): Promise<Array<{ path: string; size: number }>> {
  try {
    const res = await fetch(`https://huggingface.co/api/models/${modelId}/tree/main`);
    if (res.ok) {
      const entries = (await res.json()) as HfTreeItem[];
      if (Array.isArray(entries)) {
        const files = entries.filter((e) => e && e.type === 'file' && typeof e.path === 'string');
        const hasInt8 = files.some((f) => /\.int8\.onnx$/i.test(f.path || ''));
        const picked = files.filter((f) => {
          const p = f.path || '';
          if (/\.(json|txt)$/i.test(p) && /(config|vocab|tokenizer)/i.test(p)) return true;
          if (hasInt8) return /\.int8\.onnx$/i.test(p);
          return /\.onnx$/i.test(p);
        });
        if (picked.length) return picked.map((f) => ({ path: f.path!, size: Number(f.size) || 0 }));
      }
    }
  } catch {
    /* fall back to known Canary 180M Flash filenames */
  }
  return FALLBACK_FILES.map((path) => ({ path, size: 0 }));
}

async function isVoiceCached(modelId: string): Promise<boolean> {
  const slug = modelId.split('/').pop()?.toLowerCase() || modelId.toLowerCase();
  try {
    if (typeof caches === 'undefined') return false;
    for (const key of await caches.keys()) {
      const cache = await caches.open(key);
      for (const r of await cache.keys()) {
        const u = String(r.url || '').toLowerCase();
        if (u.includes(slug) && u.includes('.onnx')) return true;
      }
    }
  } catch {
    /* ignore */
  }
  return false;
}

async function handleLoad(req: Extract<WorkerRequest, { type: 'LOAD' }>): Promise<void> {
  cancelLoad = false;
  if (loadedModelId === req.modelId) {
    post({ type: 'READY', requestId: req.requestId, modelId: loadedModelId, backend: 'onnx', device: 'voice · onnx · wasm' });
    return;
  }
  try {
    const cachedAlready = await isVoiceCached(req.modelId);
    if (cachedAlready) {
      post({ type: 'STATUS', requestId: req.requestId, status: 'thinking', stage: 'Waking cached voice model from disk…', stageKind: 'initializing' });
      loadedModelId = req.modelId;
      post({ type: 'PROGRESS', requestId: req.requestId, percent: 100, loadedMB: 0, totalMB: 0 });
      post({ type: 'READY', requestId: req.requestId, modelId: loadedModelId, backend: 'onnx', device: 'voice · onnx · wasm' });
      return;
    }

    post({ type: 'STATUS', requestId: req.requestId, status: 'downloading', stage: 'Preparing voice model download…', stageKind: 'downloading' });
    const files = await resolveModelFiles(req.modelId);
    if (cancelLoad) {
      post({ type: 'ERROR', requestId: req.requestId, code: 'stopped', message: 'cancelled' });
      return;
    }
    const totalBytes = files.reduce((sum, f) => sum + (f.size || 0), 0);
    let loadedTotal = 0;
    const cache = typeof caches !== 'undefined' ? await caches.open(VOICE_CACHE_NAME) : null;

    for (const file of files) {
      if (cancelLoad) {
        post({ type: 'ERROR', requestId: req.requestId, code: 'stopped', message: 'cancelled' });
        return;
      }
      const url = `https://huggingface.co/${req.modelId}/resolve/main/${file.path}`;
      const existing = cache ? await cache.match(url) : null;
      if (existing) {
        loadedTotal += file.size || 0;
        continue;
      }
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Failed to fetch ${file.path} (HTTP ${res.status})`);
      const contentLen = Number(res.headers.get('content-length')) || file.size || 0;
      const denom = totalBytes > 0 ? totalBytes : Math.max(contentLen, 1);

      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const chunks: Uint8Array[] = [];
        let fileLoaded = 0;
        while (true) {
          if (cancelLoad) {
            try { await reader.cancel(); } catch { /* ignore */ }
            post({ type: 'ERROR', requestId: req.requestId, code: 'stopped', message: 'cancelled' });
            return;
          }
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            fileLoaded += value.byteLength;
            const curLoaded = loadedTotal + fileLoaded;
            const pct = Math.min(99, Math.round((curLoaded / Math.max(denom, curLoaded)) * 100));
            post({
              type: 'PROGRESS',
              requestId: req.requestId,
              percent: pct,
              loadedMB: +(curLoaded / 1048576).toFixed(1),
              totalMB: +(Math.max(denom, curLoaded) / 1048576).toFixed(1),
              file: file.path,
            });
          }
        }
        loadedTotal += fileLoaded;
        if (cache) {
          const blob = new Blob(chunks as BlobPart[], { type: res.headers.get('content-type') || 'application/octet-stream' });
          await cache.put(url, new Response(blob, { status: 200, headers: { 'Content-Type': blob.type } }));
        }
      } else {
        const blob = await res.blob();
        loadedTotal += blob.size;
        if (cache) await cache.put(url, new Response(blob, { status: 200, headers: { 'Content-Type': blob.type } }));
      }
    }

    loadedModelId = req.modelId;
    post({ type: 'PROGRESS', requestId: req.requestId, percent: 100, loadedMB: +(loadedTotal / 1048576).toFixed(1), totalMB: +(loadedTotal / 1048576).toFixed(1) });
    post({ type: 'READY', requestId: req.requestId, modelId: loadedModelId, backend: 'onnx', device: 'voice · onnx · wasm' });
  } catch (err) {
    const message = String((err as Error)?.message || err || 'Could not download the voice model.');
    post({ type: 'ERROR', requestId: req.requestId, code: errorCodeFromMessage(message), message });
  }
}

async function handleUnload(req: Extract<WorkerRequest, { type: 'UNLOAD' }>): Promise<void> {
  cancelLoad = true;
  loadedModelId = '';
  post({ type: 'UNLOADED', requestId: req.requestId });
}

async function handleDeleteCache(req: Extract<WorkerRequest, { type: 'DELETE_CACHE' }>): Promise<void> {
  const slug = req.modelId.split('/').pop()?.toLowerCase() || req.modelId.toLowerCase();
  try {
    if (typeof caches !== 'undefined') {
      for (const key of await caches.keys()) {
        const cache = await caches.open(key);
        for (const r of await cache.keys()) {
          const u = String(r.url || '').toLowerCase();
          if (u.includes(slug)) await cache.delete(r);
        }
      }
    }
    post({ type: 'UNLOADED', requestId: req.requestId });
  } catch (err) {
    post({ type: 'ERROR', requestId: req.requestId, code: 'delete', message: String((err as Error)?.message || err) });
  }
}

scope.onmessage = (event: MessageEvent) => {
  const data = event.data as WorkerRequest;
  if (!data || typeof data !== 'object') return;
  switch (data.type) {
    case 'LOAD':
      void handleLoad(data);
      break;
    case 'STOP':
      cancelLoad = true;
      break;
    case 'UNLOAD':
      void handleUnload(data);
      break;
    case 'DELETE_CACHE':
      void handleDeleteCache(data);
      break;
  }
};
