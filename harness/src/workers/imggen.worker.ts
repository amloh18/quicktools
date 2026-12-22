/// <reference lib="webworker" />
/* Quiktools experimental image generation worker (SD Turbo via Transformers.js).
   The scheduler gives this slot the GPU alone while a job runs.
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
interface ImageGenPipeline {
  (prompt: string, opts?: Record<string, unknown>): Promise<unknown>;
  dispose?: () => Promise<void> | void;
}
interface TransformersLib {
  pipeline: (task: string, modelId: string, opts?: Record<string, unknown>) => Promise<ImageGenPipeline>;
  RawImage?: { fromBlob?: (blob: Blob) => Promise<unknown> };
  env?: { allowLocalModels?: boolean; useBrowserCache?: boolean };
}

function post(event: WorkerEvent): void {
  scope.postMessage(event);
}

let libPromise: Promise<TransformersLib> | null = null;
let pipe: ImageGenPipeline | null = null;
let loadedModelId = '';
let loadedDevice = '';
let cancelLoad = false;
let abortTask = false;

async function loadLib(): Promise<TransformersLib> {
  if (!libPromise) {
    libPromise = import(/* @vite-ignore */ TRANSFORMERS_URL) as Promise<TransformersLib>;
    libPromise.catch(() => { libPromise = null; });
  }
  return libPromise;
}

async function detectWebGpu(): Promise<boolean> {
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    if (gpu && typeof gpu.requestAdapter === 'function') return Boolean(await gpu.requestAdapter());
  } catch { /* ignore */ }
  return false;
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

const fileProgress = new Map<string, { loaded: number; total: number }>();
let cachedLoad = false;

function handleProgress(info: { status?: string; file?: string; loaded?: number; total?: number }): void {
  if (!info || cancelLoad || cachedLoad) return;
  if (info.status === 'progress' && info.file) {
    const loaded = Number(info.loaded) || 0;
    const total = Number(info.total) || 0;
    fileProgress.set(info.file, { loaded, total });
    let l = 0; let t = 0;
    fileProgress.forEach((e) => { l += e.loaded; t += e.total; });
    const percent = t > 0 ? Math.min(99, Math.round((l / t) * 100)) : 0;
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
}

async function handleLoad(req: Extract<WorkerRequest, { type: 'LOAD' }>): Promise<void> {
  cancelLoad = false;
  if (pipe && loadedModelId === req.modelId) {
    post({ type: 'READY', requestId: req.requestId, modelId: loadedModelId, backend: 'onnx', device: loadedDevice });
    return;
  }
  if (pipe) await disposePipe();
  const lib = await loadLib();
  if (lib.env) {
    lib.env.allowLocalModels = false;
    lib.env.useBrowserCache = true;
  }
  const hasGpu = await detectWebGpu();
  if (!hasGpu) {
    post({ type: 'ERROR', requestId: req.requestId, code: 'webgpu', message: 'Image generation needs WebGPU. This browser or device does not offer it.' });
    return;
  }
  const cached = await isModelCached(req.modelId);
  cachedLoad = cached;
  post({
    type: 'STATUS',
    requestId: req.requestId,
    status: cached ? 'thinking' : 'downloading',
    stage: cached ? 'Waking cached image model from disk…' : 'Downloading the image model once (about 2.1 GB)…',
    stageKind: cached ? 'initializing' : 'downloading',
  });
  try {
    fileProgress.clear();
    post({
      type: 'STATUS',
      requestId: req.requestId,
      status: cached ? 'thinking' : 'downloading',
      stage: `${cached ? 'Loading cached weights' : 'Downloading weights'} (WebGPU · fp16)…`,
      stageKind: cached ? 'initializing' : 'downloading',
    });
    const created = await lib.pipeline('text-to-image', req.modelId, {
      device: 'webgpu',
      dtype: 'fp16',
      progress_callback: handleProgress,
    });
    if (cancelLoad) {
      try { if (typeof created.dispose === 'function') await created.dispose(); } catch { /* ignore */ }
      post({ type: 'ERROR', requestId: req.requestId, code: 'stopped', message: 'cancelled' });
      return;
    }
    pipe = created;
    loadedModelId = req.modelId;
    loadedDevice = 'imggen · onnx · webgpu · fp16';
    post({ type: 'PROGRESS', requestId: req.requestId, percent: 100, loadedMB: 0, totalMB: 0 });
    post({ type: 'READY', requestId: req.requestId, modelId: loadedModelId, backend: 'onnx', device: loadedDevice });
  } catch (err) {
    const message = String((err as Error)?.message || err || 'The image model could not start.');
    post({ type: 'ERROR', requestId: req.requestId, code: errorCodeFromMessage(message), message });
  }
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + step)) as number[]);
  }
  return `data:${blob.type || 'image/png'};base64,${btoa(binary)}`;
}

async function handleTask(req: Extract<WorkerRequest, { type: 'TASK' }>): Promise<void> {
  if (!pipe) {
    post({ type: 'ERROR', requestId: req.requestId, code: 'load', message: 'The image model is not loaded. Load it first.' });
    return;
  }
  abortTask = false;
  const payload = req.payload || {};
  const prompt = String(payload.prompt || '').trim();
  if (prompt.length < 3) {
    post({ type: 'ERROR', requestId: req.requestId, code: 'input', message: 'Type a prompt for the image.' });
    return;
  }
  const steps = Math.max(1, Math.min(8, Math.round(Number(payload.steps) || 2)));
  const width = Math.max(256, Math.min(1024, Math.round((Number(payload.width) || 512) / 8) * 8));
  const height = Math.max(256, Math.min(1024, Math.round((Number(payload.height) || 512) / 8) * 8));
  const timeoutMs = Number(payload.timeoutMs) || 240000;
  post({ type: 'STATUS', requestId: req.requestId, status: 'thinking', stage: `Generating ${width}×${height} on WebGPU (${steps} step${steps === 1 ? '' : 's'})…`, device: loadedDevice });
  const timer = setTimeout(() => { abortTask = true; }, timeoutMs);
  try {
    const output = await pipe(prompt, {
      num_inference_steps: steps,
      guidance_scale: 0,
      width,
      height,
    });
    if (abortTask) {
      post({ type: 'ERROR', requestId: req.requestId, code: 'timeout', message: 'Image generation took too long and was cancelled.' });
      return;
    }
    let raw: unknown = Array.isArray(output) ? output[0] : output;
    if (raw && typeof raw === 'object' && Array.isArray((raw as { images?: unknown[] }).images)) {
      raw = (raw as { images: unknown[] }).images[0];
    }
    let blob: Blob;
    if (raw && typeof (raw as RawImageLike).toBlob === 'function') {
      blob = await (raw as RawImageLike).toBlob!('image/png');
    } else if (raw instanceof Blob) {
      blob = raw;
    } else {
      throw new Error('The image model returned an unexpected image format.');
    }
    const dataUrl = await blobToDataUrl(blob);
    post({
      type: 'IMAGE_RESULT',
      requestId: req.requestId,
      result: {
        dataUrl,
        mime: blob.type || 'image/png',
        bytes: blob.size,
        width: (raw as RawImageLike).width || width,
        height: (raw as RawImageLike).height || height,
        steps,
        prompt,
      },
    });
  } catch (err) {
    const message = String((err as Error)?.message || err || 'Image generation failed.');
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
