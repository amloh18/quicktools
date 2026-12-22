/// <reference lib="webworker" />
/* Quiktools vision worker — Transformers.js on WebGPU with WASM fallback.
   Phase 3 models: RMBG-1.4 background removal and Swin2SR 2x upscale.
   UNLOAD calls pipeline.dispose() and NEVER deletes cached weights. */
import type { WorkerEvent, WorkerRequest } from '../models/protocol';
import { errorCodeFromMessage } from '../models/protocol';

const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5/dist/transformers.min.js';
const scope = self as unknown as DedicatedWorkerGlobalScope;

interface RawImageLike {
  toBlob?: (type?: string, quality?: number) => Promise<Blob>;
  width?: number;
  height?: number;
}
interface VisionPipeline {
  (input: unknown, opts?: Record<string, unknown>): Promise<unknown>;
  dispose?: () => Promise<void> | void;
}
interface VisionLib {
  pipeline: (task: string, modelId: string, opts?: Record<string, unknown>) => Promise<VisionPipeline>;
  RawImage?: { fromBlob?: (blob: Blob) => Promise<unknown> };
  env?: { allowLocalModels?: boolean; useBrowserCache?: boolean; backends?: { onnx?: { wasm?: { numThreads?: number } } } };
}

function post(event: WorkerEvent): void {
  scope.postMessage(event);
}

let libPromise: Promise<VisionLib> | null = null;
let pipe: VisionPipeline | null = null;
let loadedModelId = '';
let loadedDevice = '';
let loadedTaskType = '';
let cancelLoad = false;
let abortTask = false;

async function loadLib(): Promise<VisionLib> {
  if (!libPromise) {
    libPromise = import(/* @vite-ignore */ TRANSFORMERS_URL) as Promise<VisionLib>;
    libPromise.catch(() => { libPromise = null; });
  }
  return libPromise;
}

function taskTypeForModel(modelId: string): string {
  if (/rmbg|bria/i.test(modelId)) return 'background-removal';
  return 'image-to-image';
}

async function detectHardware(): Promise<{ hasWebGpu: boolean; threads: number }> {
  let hasWebGpu = false;
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    if (gpu && typeof gpu.requestAdapter === 'function') {
      hasWebGpu = Boolean(await gpu.requestAdapter());
    }
  } catch { /* optional */ }
  const crossOrigin = (scope as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated;
  const threads = crossOrigin ? Math.min(4, Number(navigator.hardwareConcurrency) || 4) : 1;
  return { hasWebGpu, threads };
}

async function isModelCached(modelId: string): Promise<boolean> {
  const slug = modelId.split('/').pop()?.toLowerCase() || modelId.toLowerCase();
  try {
    if (typeof caches === 'undefined') return false;
    for (const key of await caches.keys()) {
      const cache = await caches.open(key);
      const reqs = await cache.keys();
      if (reqs.some((r) => {
        const u = String(r.url || '').toLowerCase();
        return u.includes(slug) && (u.includes('.onnx') || u.includes('/onnx/') || u.includes('model') || u.includes('config.json'));
      })) return true;
    }
  } catch { /* ignore */ }
  return false;
}

const fileProgress = new Map<string, { loaded: number; total: number; progress: number }>();
let cachedLoad = false;

function handleProgress(info: { status?: string; file?: string; loaded?: number; total?: number; progress?: number }): void {
  if (!info || cancelLoad || cachedLoad) return;
  if (info.status === 'progress' && info.file) {
    const loaded = Number(info.loaded) || 0;
    const total = Number(info.total) || 0;
    const prog = typeof info.progress === 'number' ? info.progress : (total > 0 ? (loaded / total) * 100 : 0);
    fileProgress.set(info.file, { loaded, total, progress: prog });
    let l = 0; let t = 0; let sum = 0; let n = 0;
    fileProgress.forEach((e) => { l += e.loaded; t += e.total; sum += e.progress; n += 1; });
    const percent = t > 0 ? Math.min(99, Math.round((l / t) * 100)) : Math.min(99, Math.round(sum / Math.max(1, n)));
    post({ type: 'PROGRESS', percent, loadedMB: +(l / 1048576).toFixed(1), totalMB: +(t / 1048576).toFixed(1), file: info.file });
  }
}

async function disposePipe(): Promise<void> {
  if (pipe) {
    try { if (typeof pipe.dispose === 'function') await pipe.dispose(); } catch { /* ignore */ }
    pipe = null;
  }
  loadedModelId = '';
  loadedDevice = '';
  loadedTaskType = '';
}

async function handleLoad(req: Extract<WorkerRequest, { type: 'LOAD' }>): Promise<void> {
  cancelLoad = false;
  if (pipe && loadedModelId === req.modelId) {
    post({ type: 'READY', requestId: req.requestId, modelId: loadedModelId, backend: 'onnx', device: loadedDevice });
    return;
  }
  if (pipe) await disposePipe();
  const lib = await loadLib();
  const env = lib.env;
  if (env) {
    env.allowLocalModels = false;
    env.useBrowserCache = true;
  }
  const hw = await detectHardware();
  if (env && env.backends && env.backends.onnx && env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = hw.threads;
  const cached = await isModelCached(req.modelId);
  cachedLoad = cached;
  const taskType = taskTypeForModel(req.modelId);
  post({
    type: 'STATUS',
    requestId: req.requestId,
    status: cached ? 'thinking' : 'downloading',
    stage: cached ? 'Waking cached vision model from disk…' : 'Downloading vision model to browser cache…',
    stageKind: cached ? 'initializing' : 'downloading',
  });
  const attempts: Array<{ device: 'webgpu' | 'wasm'; dtype: string }> = [];
  if (req.preferDevice !== 'wasm' && hw.hasWebGpu) {
    attempts.push({ device: 'webgpu', dtype: 'fp16' });
    attempts.push({ device: 'webgpu', dtype: 'q8' });
  }
  attempts.push({ device: 'wasm', dtype: 'q8' });
  let lastError: unknown = null;
  for (const attempt of attempts) {
    if (cancelLoad) break;
    try {
      fileProgress.clear();
      post({
        type: 'STATUS',
        requestId: req.requestId,
        status: cached ? 'thinking' : 'downloading',
        stage: `${cached ? 'Loading cached weights' : 'Downloading weights'} (${attempt.device.toUpperCase()} · ${attempt.dtype})…`,
        stageKind: cached ? 'initializing' : 'downloading',
      });
      const created = await lib.pipeline(taskType, req.modelId, {
        device: attempt.device,
        dtype: attempt.dtype,
        progress_callback: handleProgress,
      });
      if (cancelLoad) {
        try { if (typeof created.dispose === 'function') await created.dispose(); } catch { /* ignore */ }
        post({ type: 'ERROR', requestId: req.requestId, code: 'stopped', message: 'cancelled' });
        return;
      }
      pipe = created;
      loadedModelId = req.modelId;
      loadedTaskType = taskType;
      loadedDevice = `vision · onnx · ${attempt.device} · ${attempt.dtype}`;
      post({ type: 'PROGRESS', requestId: req.requestId, percent: 100, loadedMB: 0, totalMB: 0 });
      post({ type: 'READY', requestId: req.requestId, modelId: loadedModelId, backend: 'onnx', device: loadedDevice });
      return;
    } catch (err) {
      lastError = err;
      if (cancelLoad) break;
    }
  }
  const message = String((lastError as Error)?.message || lastError || 'The vision model could not start.');
  post({ type: 'ERROR', requestId: req.requestId, code: errorCodeFromMessage(message), message });
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + step)) as number[]);
  }
  return `data:${blob.type || 'image/png'};base64,${btoa(binary)}`;
}

async function outputToBlob(lib: VisionLib, output: unknown): Promise<Blob> {
  let out: unknown = Array.isArray(output) ? output[0] : output;
  if (out && typeof (out as { toBlob?: unknown }).toBlob === 'function') {
    return (out as RawImageLike).toBlob!('image/png');
  }
  if (out instanceof Blob) return out;
  // Some pipelines return a dict with an image array.
  if (out && typeof out === 'object' && Array.isArray((out as { images?: unknown[] }).images)) {
    const first = (out as { images: unknown[] }).images[0];
    if (first && typeof (first as RawImageLike).toBlob === 'function') return (first as RawImageLike).toBlob!('image/png');
  }
  void lib;
  throw new Error('The vision model returned an unexpected image format.');
}

async function handleTask(req: Extract<WorkerRequest, { type: 'TASK' }>): Promise<void> {
  if (!pipe) {
    post({ type: 'ERROR', requestId: req.requestId, code: 'load', message: 'The vision model is not loaded. Load it first.' });
    return;
  }
  abortTask = false;
  const payload = req.payload || {};
  const imageDataUrl = String(payload.imageDataUrl || '');
  const timeoutMs = Number(payload.timeoutMs) || 180000;
  if (!imageDataUrl.startsWith('data:image/')) {
    post({ type: 'ERROR', requestId: req.requestId, code: 'input', message: 'No image data was provided for the vision task.' });
    return;
  }
  post({ type: 'STATUS', requestId: req.requestId, status: 'thinking', stage: 'Running the vision model locally…', device: loadedDevice });
  const timer = setTimeout(() => { abortTask = true; }, timeoutMs);
  try {
    const lib = await loadLib();
    const sourceBlob = await (await fetch(imageDataUrl)).blob();
    let input: unknown = sourceBlob;
    if (loadedTaskType === 'background-removal' && lib.RawImage && typeof lib.RawImage.fromBlob === 'function') {
      input = await lib.RawImage.fromBlob(sourceBlob);
    }
    const output = await pipe(input);
    if (abortTask) {
      post({ type: 'ERROR', requestId: req.requestId, code: 'timeout', message: 'The vision task took too long and was cancelled.' });
      return;
    }
    const blob = await outputToBlob(lib, output);
    const dataUrl = await blobToDataUrl(blob);
    post({ type: 'IMAGE_RESULT', requestId: req.requestId, result: { dataUrl, mime: blob.type || 'image/png', bytes: blob.size } });
  } catch (err) {
    const message = String((err as Error)?.message || err || 'The vision task failed.');
    post({ type: 'ERROR', requestId: req.requestId, code: errorCodeFromMessage(message), message });
  } finally {
    clearTimeout(timer);
  }
}

async function handleUnload(req: Extract<WorkerRequest, { type: 'UNLOAD' }>): Promise<void> {
  abortTask = true;
  cancelLoad = true;
  await disposePipe();
  post({ type: 'UNLOADED', requestId: req.requestId });
}

async function handleDeleteCache(req: Extract<WorkerRequest, { type: 'DELETE_CACHE' }>): Promise<void> {
  // Explicit user action only.
  try {
    const slug = req.modelId.split('/').pop()?.toLowerCase() || req.modelId.toLowerCase();
    if (typeof caches !== 'undefined') {
      for (const key of await caches.keys()) {
        const cache = await caches.open(key);
        for (const r of await cache.keys()) {
          const u = String(r.url || '').toLowerCase();
          if (u.includes(slug) && (u.includes('.onnx') || u.includes('/onnx/') || u.includes('model') || u.includes('config.json'))) await cache.delete(r);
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
    case 'TASK':
      void handleTask(data);
      break;
    case 'STOP':
      abortTask = true;
      cancelLoad = true;
      break;
    case 'UNLOAD':
      void handleUnload(data);
      break;
    case 'DELETE_CACHE':
      void handleDeleteCache(data);
      break;
    case 'CACHE_INFO':
      post({ type: 'CACHE_INFO', requestId: data.requestId, modelId: data.modelId, cached: false });
      break;
    case 'PING':
      post({ type: 'STATUS', requestId: data.requestId, status: 'idle', stage: 'pong' });
      break;
    default:
      break;
  }
};
