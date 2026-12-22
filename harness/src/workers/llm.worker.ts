/// <reference lib="webworker" />
/* Quiktools chat LLM worker — WebLLM only (WebGPU).
   Protocol: LOAD / GENERATE / STOP / UNLOAD / DELETE_CACHE / CACHE_INFO / PING.
   UNLOAD calls engine.unload() and NEVER deletes cached weights.
   DELETE_CACHE is the only path that removes downloaded weights. */
import type { WorkerEvent, WorkerRequest, WorkerToolDef } from '../models/protocol';
import { errorCodeFromMessage } from '../models/protocol';
import type { ToolCall } from '../types';

const WEBLLM_URLS = [
  'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.79/+esm',
  'https://esm.run/@mlc-ai/web-llm',
];

interface MlcEngine {
  chat: { completions: { create: (opts: Record<string, unknown>) => Promise<AsyncIterable<unknown>> } };
  unload?: () => Promise<void>;
  interruptGenerate?: () => void;
  resetChat?: () => Promise<void>;
}

interface WebLlmLib {
  CreateMLCEngine?: (modelId: string, opts: Record<string, unknown>) => Promise<MlcEngine>;
  CreateWebGPUEngine?: (modelId: string, opts: Record<string, unknown>) => Promise<MlcEngine>;
  prebuiltAppConfig?: Record<string, unknown>;
  hasModelInCache?: (modelId: string, appConfig?: Record<string, unknown>) => Promise<boolean>;
  deleteModelAllInfoInCache?: (modelId: string, appConfig?: Record<string, unknown>) => Promise<void>;
}

const scope = self as unknown as DedicatedWorkerGlobalScope;

function post(event: WorkerEvent): void {
  scope.postMessage(event);
}

let libPromise: Promise<WebLlmLib> | null = null;
let engine: MlcEngine | null = null;
let appConfig: Record<string, unknown> | null = null;
let loadedModelId = '';
let loadedModelLoading = false;
let abortGenerate = false;
let cancelLoad = false;
let activeGeneration: string | null = null;

async function loadLib(): Promise<WebLlmLib> {
  if (!libPromise) {
    libPromise = (async () => {
      let lastErr: unknown = null;
      for (const url of WEBLLM_URLS) {
        try {
          const mod = (await import(/* @vite-ignore */ url)) as WebLlmLib;
          if (mod && (mod.CreateMLCEngine || mod.CreateWebGPUEngine)) return mod;
        } catch (err) {
          lastErr = err;
        }
      }
      libPromise = null;
      throw lastErr || new Error('Could not load the WebLLM runtime from the CDN.');
    })();
  }
  return libPromise;
}

function buildAppConfig(lib: WebLlmLib): Record<string, unknown> {
  const base = lib.prebuiltAppConfig || {};
  // One cache backend only: Cache API ('cache'). Never duplicate weights in IndexedDB.
  return { ...base, cacheBackend: 'cache' };
}

function detectDeviceLost(message: string, err: unknown): boolean {
  const text = `${message} ${String((err as { name?: string })?.name || '')}`;
  return /device.*lost|gpudevice|device_lost|device is lost|invalid adapter/i.test(text);
}

async function ensureBackendLoaded(lib: WebLlmLib): Promise<void> {
  const Create = lib.CreateMLCEngine || lib.CreateWebGPUEngine;
  if (typeof Create !== 'function') throw new Error('WebLLM engine constructor is unavailable.');
  appConfig = buildAppConfig(lib);
  loadedModelLoading = true;
  try {
    const created = await Create(loadedModelId, {
      appConfig,
      initProgressCallback: (report: { progress?: number; text?: string }) => {
        if (cancelLoad) return;
        const pct = Math.min(99, Math.max(0, Math.round((Number(report && report.progress) || 0) * 100)));
        const text = String((report && report.text) || '');
        if (pct > 0 && pct < 100) {
          post({ type: 'PROGRESS', percent: pct, loadedMB: 0, totalMB: 0, file: text });
        }
        if (/download|fetch/i.test(text)) {
          post({ type: 'STATUS', status: 'downloading', stage: text.slice(0, 90) || 'Downloading model weights…', stageKind: 'downloading' });
        } else if (/cach|load/i.test(text)) {
          post({ type: 'STATUS', status: 'thinking', stage: text.slice(0, 90) || 'Caching weights locally…', stageKind: 'caching' });
        } else if (/compil|shader|gpu|init/i.test(text)) {
          post({ type: 'STATUS', status: 'thinking', stage: text.slice(0, 90) || 'Initializing GPU…', stageKind: 'initializing' });
        }
      },
    });
    if (cancelLoad) {
      try { if (typeof created.unload === 'function') await created.unload(); } catch { /* ignore */ }
      throw Object.assign(new Error('cancelled'), { code: 'stopped' });
    }
    engine = created;
  } catch (err) {
    engine = null;
    throw err;
  } finally {
    loadedModelLoading = false;
  }
}

async function handleLoad(req: Extract<WorkerRequest, { type: 'LOAD' }>): Promise<void> {
  cancelLoad = false;
  if (engine && loadedModelId === req.modelId && !loadedModelLoading) {
    post({ type: 'READY', requestId: req.requestId, modelId: loadedModelId, backend: 'webllm', device: 'webllm · webgpu' });
    return;
  }
  if (engine) {
    try { if (typeof engine.unload === 'function') await engine.unload(); } catch { /* ignore */ }
    engine = null;
    loadedModelId = '';
  }
  try {
    const lib = await loadLib();
    const useConfig = buildAppConfig(lib);
    let cached = false;
    try {
      if (typeof lib.hasModelInCache === 'function') cached = await lib.hasModelInCache(req.modelId, useConfig);
    } catch { /* treat as not cached */ }
    loadedModelId = req.modelId;
    post({
      type: 'STATUS',
      requestId: req.requestId,
      status: cached ? 'thinking' : 'downloading',
      stage: cached ? 'Waking cached model from disk…' : 'Downloading model weights to browser cache…',
      stageKind: cached ? 'initializing' : 'downloading',
    });
    await ensureBackendLoaded(lib);
    post({ type: 'PROGRESS', requestId: req.requestId, percent: 100, loadedMB: 0, totalMB: 0 });
    post({ type: 'READY', requestId: req.requestId, modelId: loadedModelId, backend: 'webllm', device: 'webllm · webgpu' });
  } catch (err) {
    const message = String((err as Error)?.message || err || 'WebLLM could not start.');
    const code = (err as { code?: string })?.code || (detectDeviceLost(message, err) ? 'device_lost' : errorCodeFromMessage(message));
    loadedModelId = '';
    engine = null;
    post({ type: 'ERROR', requestId: req.requestId, code, message });
  }
}

interface StreamDelta {
  content?: string;
  tool_calls?: Array<{ index?: number; id?: string; function?: { name?: string; arguments?: string } }>;
}

async function handleGenerate(req: Extract<WorkerRequest, { type: 'GENERATE' }>): Promise<void> {
  if (!engine) {
    post({ type: 'ERROR', requestId: req.requestId, code: 'load', message: 'The model is not loaded. Load it first.' });
    return;
  }
  abortGenerate = false;
  activeGeneration = req.requestId;
  const maxTokens = Math.max(16, Math.min(4096, Number(req.maxTokens) || 512));
  const temperature = Number(req.temperature);
  const doSample = !!req.doSample && Number.isFinite(temperature) && temperature > 0.05;
  const tools = Array.isArray(req.tools) ? req.tools : [];
  const nativeTools = tools.filter((t): t is WorkerToolDef => Boolean(t && t.function && t.function.name));

  const toolAcc = new Map<number, ToolCall>();
  let raw = '';
  let sentLen = 0;

  try {
    const createOpts: Record<string, unknown> = {
      messages: req.messages,
      stream: true,
      max_tokens: maxTokens,
      temperature: doSample ? Math.min(1.2, Math.max(0.05, temperature)) : 0,
      top_p: doSample ? 0.92 : 1,
      frequency_penalty: 0.12,
      extra_body: { enable_thinking: false },
    };
    if (nativeTools.length) {
      createOpts.tools = nativeTools;
      createOpts.tool_choice = 'auto';
    }
    post({ type: 'STATUS', requestId: req.requestId, status: 'thinking', stage: 'Thinking…', device: 'webllm · webgpu' });
    const stream = await engine.chat.completions.create(createOpts);
    let firstToken = true;
    for await (const chunk of stream) {
      if (abortGenerate) break;
      const choice = (chunk as { choices?: Array<{ delta?: StreamDelta }> }).choices?.[0];
      const delta = choice && choice.delta ? choice.delta : {};
      const piece = typeof delta.content === 'string' ? delta.content : '';
      if (piece) {
        if (firstToken) {
          firstToken = false;
          post({ type: 'STATUS', requestId: req.requestId, status: 'writing', device: 'webllm · webgpu' });
        }
        raw += piece;
        if (raw.length > sentLen) {
          const out = raw.slice(sentLen);
          sentLen = raw.length;
          post({ type: 'CHUNK', requestId: req.requestId, text: out });
        }
      }
      if (Array.isArray(delta.tool_calls)) {
        for (const tc of delta.tool_calls) {
          const index = typeof tc.index === 'number' ? tc.index : toolAcc.size;
          const existing = toolAcc.get(index) || {
            id: tc.id || `call_${index}_${Date.now().toString(36)}`,
            type: 'function' as const,
            function: { name: '', arguments: '' },
          };
          if (tc.id) existing.id = tc.id;
          if (tc.function && tc.function.name) existing.function.name += tc.function.name;
          if (tc.function && typeof tc.function.arguments === 'string') existing.function.arguments += tc.function.arguments;
          toolAcc.set(index, existing);
        }
      }
    }
  } catch (err) {
    const message = String((err as Error)?.message || err || 'The model did not finish.');
    const code = detectDeviceLost(message, err) ? 'device_lost' : errorCodeFromMessage(message);
    activeGeneration = null;
    post({ type: 'ERROR', requestId: req.requestId, code, message });
    return;
  }
  if (abortGenerate) {
    try { if (engine && typeof engine.interruptGenerate === 'function') engine.interruptGenerate(); } catch { /* ignore */ }
  }
  const toolCalls = Array.from(toolAcc.values()).filter((c) => c.function.name);
  activeGeneration = null;
  post({
    type: 'DONE',
    requestId: req.requestId,
    text: raw,
    toolCalls: toolCalls.length ? toolCalls : undefined,
    stopped: abortGenerate || undefined,
  });
}

async function handleUnload(req: Extract<WorkerRequest, { type: 'UNLOAD' }>): Promise<void> {
  abortGenerate = true;
  cancelLoad = true;
  try {
    if (engine && typeof engine.interruptGenerate === 'function') engine.interruptGenerate();
  } catch { /* ignore */ }
  try {
    if (engine) {
      if (typeof engine.unload === 'function') await engine.unload();
      else if (typeof engine.resetChat === 'function') await engine.resetChat();
    }
  } catch { /* release best-effort; worker is terminated right after */ }
  engine = null;
  loadedModelId = '';
  post({ type: 'UNLOADED', requestId: req.requestId });
}

async function handleDeleteCache(req: Extract<WorkerRequest, { type: 'DELETE_CACHE' }>): Promise<void> {
  // Explicit user action only.
  try {
    if (engine && loadedModelId === req.modelId) {
      try { if (typeof engine.unload === 'function') await engine.unload(); } catch { /* ignore */ }
      engine = null;
      loadedModelId = '';
    }
    let lib: WebLlmLib | null = null;
    try { lib = await loadLib(); } catch { lib = null; }
    if (lib && typeof lib.deleteModelAllInfoInCache === 'function') {
      await lib.deleteModelAllInfoInCache(req.modelId, buildAppConfig(lib));
    }
    if (typeof caches !== 'undefined') {
      const slug = req.modelId.split('/').pop()?.toLowerCase() || req.modelId.toLowerCase();
      const keys = await caches.keys();
      for (const key of keys) {
        if (!/webllm|mlc/i.test(key)) continue;
        const cache = await caches.open(key);
        const requests = await cache.keys();
        for (const r of requests) {
          if (String(r.url).toLowerCase().includes(slug)) await cache.delete(r);
        }
      }
    }
    post({ type: 'UNLOADED', requestId: req.requestId });
  } catch (err) {
    post({ type: 'ERROR', requestId: req.requestId, code: 'delete', message: String((err as Error)?.message || err) });
  }
}

async function handleCacheInfo(req: Extract<WorkerRequest, { type: 'CACHE_INFO' }>): Promise<void> {
  let cached = false;
  try {
    const lib = await loadLib();
    if (typeof lib.hasModelInCache === 'function') cached = await lib.hasModelInCache(req.modelId, buildAppConfig(lib));
  } catch { /* fall through */ }
  post({ type: 'CACHE_INFO', requestId: req.requestId, modelId: req.modelId, cached });
}

scope.onmessage = (event: MessageEvent) => {
  const data = event.data as WorkerRequest;
  if (!data || typeof data !== 'object') return;
  switch (data.type) {
    case 'LOAD':
      void handleLoad(data);
      break;
    case 'GENERATE':
      if (activeGeneration) {
        post({ type: 'ERROR', requestId: data.requestId, code: 'busy', message: 'This worker is already generating.' });
      } else {
        void handleGenerate(data);
      }
      break;
    case 'STOP':
      abortGenerate = true;
      try { if (engine && typeof engine.interruptGenerate === 'function') engine.interruptGenerate(); } catch { /* ignore */ }
      break;
    case 'UNLOAD':
      void handleUnload(data);
      break;
    case 'DELETE_CACHE':
      void handleDeleteCache(data);
      break;
    case 'CACHE_INFO':
      void handleCacheInfo(data);
      break;
    case 'PING':
      post({ type: 'STATUS', requestId: data.requestId, status: 'idle', stage: 'pong' });
      break;
    default:
      break;
  }
};
