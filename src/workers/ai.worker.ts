/// <reference lib="webworker" />
/**
 * QuickDoc local AI worker (React/TS host build).
 * Inference is 100% in-browser via @huggingface/transformers.
 * Uses WebGPU q4f16 -> WebGPU q4 -> WASM q8 fallback with Cache Storage persistence.
 */
import { pipeline, TextStreamer, env, type TextGenerationPipeline } from '@huggingface/transformers';

const DEFAULT_MODEL_ID = 'onnx-community/Qwen3-0.6B-ONNX';

type GenerateRequest = {
  type: 'generate';
  requestId?: string;
  system: string;
  prompt: string;
  maxTokens?: number;
  temperature?: number;
  doSample?: boolean;
  repetitionPenalty?: number;
  modelId?: string;
  preferDevice?: 'auto' | 'wasm';
};

let generator: TextGenerationPipeline | null = null;
let loadedModel = '';
let loading: Promise<TextGenerationPipeline> | null = null;
let aborted = false;
let downloadCancelled = false;
let deviceLabel = '';
let loadingFromCache = false;
const files = new Map<string, { loaded: number; total: number; progress: number }>();

function post(message: unknown) {
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(message);
}

async function isModelCached(modelId: string): Promise<boolean> {
  try {
    if (typeof caches === 'undefined') return false;
    const slug = (modelId.split('/').pop() || modelId).toLowerCase();
    for (const key of await caches.keys()) {
      const cache = await caches.open(key);
      const reqs = await cache.keys();
      if (reqs.some((r) => {
        const u = (r.url || '').toLowerCase();
        return u.includes(slug) && (u.includes('.onnx') || u.includes('/onnx/') || u.includes('model'));
      })) return true;
    }
  } catch { /* ignore */ }
  return false;
}

function progress(info: { status?: string; file?: string; loaded?: number; total?: number; progress?: number }) {
  if (downloadCancelled || loadingFromCache) return;
  if (info.status === 'progress' && info.file) {
    const loaded = Number(info.loaded) || 0;
    const total = Number(info.total) || 0;
    const prog = typeof info.progress === 'number' ? info.progress : (total > 0 ? (loaded / total) * 100 : 0);
    files.set(info.file, { loaded, total, progress: prog });
  } else if (info.status === 'done' && info.file) {
    const prev = files.get(info.file) || { loaded: 0, total: 0, progress: 100 };
    files.set(info.file, { loaded: prev.total || prev.loaded, total: prev.total, progress: 100 });
  }
  let loaded = 0;
  let total = 0;
  let progSum = 0;
  files.forEach((v) => {
    loaded += v.loaded;
    total += v.total;
    progSum += v.progress;
  });
  let percent = total > 0
    ? Math.min(99, Math.round((loaded / total) * 100))
    : (files.size > 0 && progSum > 0 ? Math.min(99, Math.round(progSum / files.size)) : 0);
  if (loaded > 0 && percent === 0) percent = 1;
  post({
    type: 'progress',
    percent,
    loadedMB: +(loaded / 1048576).toFixed(1),
    totalMB: +(total / 1048576).toFixed(1),
    file: info.file || '',
  });
}

async function runtimeAttempts(preferDevice?: 'auto' | 'wasm'): Promise<Array<{ device: 'webgpu' | 'wasm'; dtype: 'q4f16' | 'q4' | 'q8' }>> {
  const attempts: Array<{ device: 'webgpu' | 'wasm'; dtype: 'q4f16' | 'q4' | 'q8' }> = [];
  if (preferDevice !== 'wasm') {
    try {
      if (navigator.gpu) {
        const adapter = await navigator.gpu.requestAdapter();
        if (adapter) attempts.push({ device: 'webgpu', dtype: 'q4f16' }, { device: 'webgpu', dtype: 'q4' });
      }
    } catch { /* WebGPU optional */ }
  }
  attempts.push({ device: 'wasm', dtype: 'q8' });
  return attempts;
}

async function ensureModel(modelId?: string, preferDevice?: 'auto' | 'wasm'): Promise<TextGenerationPipeline> {
  const target = modelId || DEFAULT_MODEL_ID;
  if (generator && loadedModel === target) return generator;
  if (loading) return loading;
  downloadCancelled = false;
  loading = (async () => {
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    files.clear();
    loadingFromCache = await isModelCached(target);
    post({
      type: 'status',
      status: loadingFromCache ? 'thinking' : 'downloading',
      stage: loadingFromCache ? 'Loading cached local AI…' : 'Downloading local AI…',
    });
    let lastError: unknown = null;
    for (const attempt of await runtimeAttempts(preferDevice)) {
      if (aborted || downloadCancelled) throw Object.assign(new Error('cancelled'), { code: 'stopped' });
      try {
        post({
          type: 'status',
          status: loadingFromCache ? 'thinking' : 'downloading',
          stage: `${loadingFromCache ? 'Loading cached AI' : 'Downloading local AI'} (${attempt.device.toUpperCase()} · ${attempt.dtype})…`,
        });
        const model = await pipeline('text-generation', target, {
          device: attempt.device,
          dtype: attempt.dtype,
          progress_callback: progress as never,
        });
        generator = model as unknown as TextGenerationPipeline;
        loadedModel = target;
        deviceLabel = `${attempt.device} · ${attempt.dtype}`;
        post({ type: 'ready', model: target, device: deviceLabel });
        return generator;
      } catch (err) {
        lastError = err;
        if (aborted || downloadCancelled) throw Object.assign(new Error('cancelled'), { code: 'stopped' });
      }
    }
    const message = String((lastError as Error)?.message || lastError || 'The model could not start.');
    throw Object.assign(new Error(message), { code: /memory|allocat|abort/i.test(message) ? 'oom' : 'load' });
  })();
  try { return await loading; } finally { loading = null; }
}

function stripThinking(text: string, done: boolean): string {
  let out = text.replace(/<think>[\s\S]*?<\/think>/gi, '');
  if (!done) {
    const open = out.search(/<think>/i);
    if (open >= 0) out = out.slice(0, open);
    out = out.replace(/<\/?(?:t(?:h(?:i(?:n(?:k)?)?)?)?)?$/i, '');
  } else {
    out = out.replace(/<\/?think>/gi, '');
  }
  return out.replace(/^\s+/, '');
}

function buildChat(tokenizer: TextGenerationPipeline['tokenizer'], system: string, user: string): string {
  const messages = [
    { role: 'system', content: system || 'You are a concise, accurate writing assistant. Reply with only the requested output.' },
    { role: 'user', content: user || '' },
  ];
  const apply = (tokenizer as unknown as { apply_chat_template?: (m: unknown, o: unknown) => string }).apply_chat_template;
  if (typeof apply === 'function') {
    for (const opts of [{ tokenize: false, add_generation_prompt: true, enable_thinking: false }, { tokenize: false, add_generation_prompt: true }]) {
      try {
        const text = apply.call(tokenizer, messages, opts);
        if (text && text.trim()) return text;
      } catch { /* try fallback */ }
    }
  }
  return `System: ${messages[0].content}\nUser: ${messages[1].content}\nAssistant:`;
}

async function generate(request: GenerateRequest) {
  const requestId = request.requestId || '';
  aborted = false;
  downloadCancelled = false;
  let model: TextGenerationPipeline;
  try {
    post({ type: 'status', status: 'thinking', stage: 'Preparing the local model…', requestId });
    model = await ensureModel(request.modelId, request.preferDevice);
  } catch (err) {
    const e = err as Error & { code?: string };
    if (e.code === 'stopped') { post({ type: 'done', text: '', stopped: true, requestId }); return; }
    post({ type: 'error', code: e.code || 'load', message: e.message || 'The local model could not load.', requestId });
    return;
  }
  if (aborted) { post({ type: 'done', text: '', stopped: true, requestId }); return; }
  post({ type: 'status', status: 'thinking', stage: 'Thinking…', device: deviceLabel, requestId });
  const input = buildChat(model.tokenizer, request.system, request.prompt);
  const maxTokens = Math.max(32, Math.min(768, Number(request.maxTokens) || 280));
  let raw = '';
  let first = true;
  const streamer = new TextStreamer(model.tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function: (piece: string) => {
      if (aborted) return;
      if (first) { first = false; post({ type: 'status', status: 'writing', device: deviceLabel, requestId }); }
      raw += String(piece || '');
      post({ type: 'chunk', text: String(piece || ''), requestId });
    },
  });
  try {
    const doSample = !!request.doSample && Number(request.temperature) > 0.05;
    await model(input, {
      max_new_tokens: maxTokens,
      do_sample: doSample,
      ...(doSample ? { temperature: Number(request.temperature) } : {}),
      repetition_penalty: request.repetitionPenalty || 1.06,
      streamer,
    });
    post({ type: 'done', text: stripThinking(raw, true), stopped: aborted, requestId });
  } catch (err) {
    if (aborted) { post({ type: 'done', text: stripThinking(raw, true), stopped: true, requestId }); return; }
    const message = String((err as Error)?.message || err || 'Generation failed.');
    post({ type: 'error', code: /memory|allocat|abort/i.test(message) ? 'oom' : 'generate', message, requestId });
  }
}

self.onmessage = async (event: MessageEvent) => {
  const data = event.data || {};
  if (data.type === 'generate') { await generate(data as GenerateRequest); return; }
  if (data.type === 'load') {
    aborted = false;
    downloadCancelled = false;
    try { await ensureModel(data.modelId, data.preferDevice); } catch (err) {
      const e = err as Error & { code?: string };
      if (e.code !== 'stopped') post({ type: 'error', code: e.code || 'load', message: e.message || 'Load failed.' });
    }
    return;
  }
  if (data.type === 'stop' || data.type === 'cancel_download') {
    aborted = true;
    if (data.type === 'cancel_download') downloadCancelled = true;
    return;
  }
  if (data.type === 'unload') {
    aborted = true;
    downloadCancelled = true;
    try { await (generator as unknown as { dispose?: () => Promise<void> })?.dispose?.(); } catch { /* ignore */ }
    generator = null;
    loadedModel = '';
    deviceLabel = '';
    files.clear();
    post({ type: 'status', status: 'idle', stage: 'Model unloaded from memory.' });
  }
};
