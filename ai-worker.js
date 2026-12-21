/* ============================================================
   QuikTools — Hybrid Local AI Worker (WebLLM + Transformers.js)
   Runs MLC WebLLM (WebGPU) and Transformers.js ONNX (WebGPU/WASM)
   entirely inside this Web Worker. Zero server uploads.
   ============================================================ */
'use strict';

const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5/dist/transformers.min.js';
const WEBLLM_URLS = [
  'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.79/+esm',
  'https://esm.run/@mlc-ai/web-llm',
];
const DEFAULT_MODEL_ID = 'onnx-community/Qwen3-0.6B-ONNX';

let onnxGenerator = null;
let mlcEngine = null;
let loadedBackend = ''; // 'webllm' | 'onnx'
let loadedModelId = '';
let loadedPreferDevice = '';
let loading = null;
let aborted = false;
let downloadCancelled = false;
let activeDevice = '';
let tfLibPromise = null;
let webllmLibPromise = null;
let loadingFromCache = false;
const fileProgress = new Map();

function post(message) {
  self.postMessage(message);
}

function isWebLlmModelId(modelId) {
  return /-MLC$/i.test(String(modelId || '').trim());
}

async function detectHardware() {
  let hasWebGpu = false;
  let hasF16 = false;
  let maxBufferMB = 0;
  try {
    if (typeof navigator !== 'undefined' && navigator.gpu && typeof navigator.gpu.requestAdapter === 'function') {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        hasWebGpu = true;
        hasF16 = Boolean(adapter.features && adapter.features.has('shader-f16'));
        const lim = adapter.limits || {};
        if (lim.maxBufferSize) maxBufferMB = Math.round(Number(lim.maxBufferSize) / 1048576);
      }
    }
  } catch (err) { /* WebGPU optional */ }
  return {
    hasWebGpu,
    hasF16,
    maxBufferMB,
    threads: (typeof self !== 'undefined' && self.crossOriginIsolated)
      ? Math.min(4, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4)
      : 1,
  };
}

async function isModelCached(modelId) {
  const target = String(modelId || DEFAULT_MODEL_ID);
  const slug = target.split('/').pop().toLowerCase();
  try {
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      for (const key of keys) {
        const cache = await caches.open(key);
        const reqs = await cache.keys();
        const hit = reqs.some((r) => {
          const u = String(r.url || '').toLowerCase();
          if (isWebLlmModelId(target)) {
            return (key.includes('webllm') || u.includes('mlc')) && u.includes(slug);
          }
          return u.includes(slug) && (u.includes('.onnx') || u.includes('/onnx/') || u.includes('model'));
        });
        if (hit) return true;
      }
    }
  } catch (err) { /* ignore */ }
  if (isWebLlmModelId(target)) {
    try {
      if (typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
        const dbs = await indexedDB.databases();
        if (dbs.some((db) => /webllm/i.test(String(db.name || '')))) {
          // Check Cache API or prebuilt metadata handled during load; treat webllm DB presence when model matches
          const lib = await loadWebLlmLib().catch(() => null);
          if (lib && typeof lib.hasModelInCache === 'function') {
            return await lib.hasModelInCache(target);
          }
        }
      }
    } catch (err) { /* ignore */ }
  }
  return false;
}

function summarizeProgress() {
  let loaded = 0;
  let total = 0;
  let progSum = 0;
  let count = 0;
  fileProgress.forEach((entry) => {
    loaded += entry.loaded || 0;
    total += entry.total || 0;
    progSum += entry.progress || 0;
    count += 1;
  });
  let percent = 0;
  if (total > 0) percent = Math.min(99, Math.round((loaded / total) * 100));
  else if (count > 0 && progSum > 0) percent = Math.min(99, Math.round(progSum / count));
  if (loaded > 0 && percent === 0) percent = 1;
  return { loaded, total, percent };
}

function handleOnnxProgress(info) {
  if (!info || downloadCancelled || loadingFromCache) return;
  if (info.status === 'initiate' || info.status === 'download') {
    if (info.file && !fileProgress.has(info.file)) {
      fileProgress.set(info.file, { loaded: 0, total: 0, progress: 0 });
    }
  } else if (info.status === 'progress' && info.file) {
    const loaded = Number(info.loaded) || 0;
    const total = Number(info.total) || 0;
    const prog = typeof info.progress === 'number'
      ? info.progress
      : (total > 0 ? (loaded / total) * 100 : 0);
    fileProgress.set(info.file, { loaded, total, progress: prog });
    const p = summarizeProgress();
    post({
      type: 'progress',
      percent: p.percent,
      loadedMB: +(p.loaded / 1048576).toFixed(1),
      totalMB: +(p.total / 1048576).toFixed(1),
      file: info.file,
    });
  } else if (info.status === 'done' && info.file) {
    const entry = fileProgress.get(info.file) || { loaded: 0, total: 0, progress: 100 };
    entry.loaded = entry.total || entry.loaded;
    entry.progress = 100;
    fileProgress.set(info.file, entry);
    const p = summarizeProgress();
    post({
      type: 'progress',
      percent: p.percent,
      loadedMB: +(p.loaded / 1048576).toFixed(1),
      totalMB: +(p.total / 1048576).toFixed(1),
      file: info.file,
    });
  } else if (info.status === 'ready') {
    post({ type: 'progress', percent: 100, loadedMB: 0, totalMB: 0, file: '' });
  }
}

async function loadTfLib() {
  if (!tfLibPromise) tfLibPromise = import(TRANSFORMERS_URL);
  return tfLibPromise;
}

async function loadWebLlmLib() {
  if (!webllmLibPromise) {
    webllmLibPromise = (async () => {
      let lastErr = null;
      for (const url of WEBLLM_URLS) {
        try { return await import(url); } catch (err) { lastErr = err; }
      }
      webllmLibPromise = null;
      throw lastErr || new Error('Could not load WebLLM runtime.');
    })();
  }
  return webllmLibPromise;
}

async function disposeActiveEngines() {
  if (mlcEngine) {
    try { if (typeof mlcEngine.unload === 'function') await mlcEngine.unload(); } catch (e) { /* ignore */ }
    mlcEngine = null;
  }
  if (onnxGenerator) {
    try { if (typeof onnxGenerator.dispose === 'function') await onnxGenerator.dispose(); } catch (e) { /* ignore */ }
    onnxGenerator = null;
  }
  loadedBackend = '';
  loadedModelId = '';
  loadedPreferDevice = '';
  activeDevice = '';
}

async function ensureWebLlmEngine(targetModel, targetPref, cached) {
  const lib = await loadWebLlmLib();
  const CreateMLCEngine = lib.CreateMLCEngine || lib.CreateWebGPUEngine;
  if (typeof CreateMLCEngine !== 'function') {
    throw new Error('WebLLM engine constructor is unavailable.');
  }
  const appConfig = lib.prebuiltAppConfig
    ? { ...lib.prebuiltAppConfig, useIndexedDBCache: true }
    : undefined;

  post({
    type: 'status',
    status: cached ? 'thinking' : 'downloading',
    stage: cached ? 'Compiling cached WebLLM shaders…' : 'Downloading WebLLM weights to browser cache…',
  });

  const engine = await CreateMLCEngine(targetModel, {
    appConfig,
    chatOpts: { context_window_size: 4096 },
    initProgressCallback: (report) => {
      if (downloadCancelled || aborted) return;
      const pct = Math.min(99, Math.max(0, Math.round((Number(report && report.progress) || 0) * 100)));
      const text = String((report && report.text) || '');
      if (pct > 0 && pct < 100) {
        post({ type: 'progress', percent: pct, loadedMB: 0, totalMB: 0, file: text });
      }
      if (/loading|compil|shader|gpu/i.test(text)) {
        post({ type: 'status', status: 'thinking', stage: text.slice(0, 76) });
      } else if (text) {
        post({ type: 'status', status: cached ? 'thinking' : 'downloading', stage: text.slice(0, 76) });
      }
    },
  });

  if (aborted || downloadCancelled) {
    try { if (typeof engine.unload === 'function') await engine.unload(); } catch (e) { /* ignore */ }
    const err = new Error('cancelled');
    err.code = 'stopped';
    throw err;
  }

  mlcEngine = engine;
  loadedBackend = 'webllm';
  loadedModelId = targetModel;
  loadedPreferDevice = targetPref || 'webgpu';
  activeDevice = 'webllm · webgpu';
  post({ type: 'progress', percent: 100, loadedMB: 0, totalMB: 0, file: '' });
  post({ type: 'ready', model: targetModel, device: activeDevice });
  return { backend: 'webllm', engine };
}

async function detectOnnxAttempts(preferDevice, hw) {
  const attempts = [];
  if (preferDevice !== 'wasm' && hw.hasWebGpu) {
    attempts.push({ device: 'webgpu', dtype: hw.hasF16 ? 'q4f16' : 'q4' });
    if (hw.hasF16) attempts.push({ device: 'webgpu', dtype: 'q4' });
  }
  attempts.push({ device: 'wasm', dtype: 'q8' });
  return attempts;
}

async function ensureOnnxModel(targetModel, targetPref, cached, hw) {
  const lib = await loadTfLib();
  const { pipeline, env } = lib;
  if (env) {
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    try {
      if (env.backends && env.backends.onnx && env.backends.onnx.wasm) {
        env.backends.onnx.wasm.numThreads = hw.threads;
      }
    } catch (e) { /* ignore */ }
  }
  const attempts = await detectOnnxAttempts(targetPref, hw);
  let lastError = null;
  for (const attempt of attempts) {
    if (aborted || downloadCancelled) {
      const err = new Error('cancelled');
      err.code = 'stopped';
      throw err;
    }
    try {
      post({
        type: 'status',
        status: cached ? 'thinking' : 'downloading',
        stage: cached
          ? `Loading cached AI (${attempt.device.toUpperCase()} · ${attempt.dtype})…`
          : `Downloading local AI (${attempt.device.toUpperCase()} · ${attempt.dtype})…`,
      });
      const model = await pipeline('text-generation', targetModel, {
        device: attempt.device,
        dtype: attempt.dtype,
        progress_callback: handleOnnxProgress,
      });
      if (aborted || downloadCancelled) {
        try { if (typeof model.dispose === 'function') await model.dispose(); } catch (e) { /* ignore */ }
        const err = new Error('cancelled');
        err.code = 'stopped';
        throw err;
      }
      onnxGenerator = model;
      loadedBackend = 'onnx';
      loadedModelId = targetModel;
      loadedPreferDevice = targetPref || attempt.device;
      activeDevice = `onnx · ${attempt.device} · ${attempt.dtype}`;
      post({ type: 'ready', model: targetModel, device: activeDevice });
      return { backend: 'onnx', model, lib };
    } catch (err) {
      lastError = err;
      if (aborted || downloadCancelled) {
        const stopErr = new Error('cancelled');
        stopErr.code = 'stopped';
        throw stopErr;
      }
    }
  }
  const message = String((lastError && lastError.message) || lastError || 'The local AI could not start.');
  const err = new Error(message);
  if (/memory|out of memory|allocat|abort/i.test(message)) err.code = 'oom';
  throw err;
}

async function ensureModel(request) {
  const req = request || {};
  let targetModel = req.modelId || DEFAULT_MODEL_ID;
  const targetPref = req.preferDevice || '';
  const wantWebLlm = (req.engine === 'webllm' || isWebLlmModelId(targetModel)) && targetPref !== 'wasm';

  if (wantWebLlm && loadedBackend === 'webllm' && mlcEngine && loadedModelId === targetModel) {
    return { backend: 'webllm', engine: mlcEngine };
  }
  if (!wantWebLlm && loadedBackend === 'onnx' && onnxGenerator && loadedModelId === targetModel && (!targetPref || loadedPreferDevice === targetPref)) {
    const lib = await loadTfLib();
    return { backend: 'onnx', model: onnxGenerator, lib };
  }

  if (loadedModelId && (loadedModelId !== targetModel || (targetPref && loadedPreferDevice !== targetPref))) {
    await disposeActiveEngines();
  }
  if (loading) return loading;

  downloadCancelled = false;
  loading = (async () => {
    fileProgress.clear();
    const hw = await detectHardware();

    // If WebLLM requested (or preferDevice === 'wasm' switched mid-session), validate GPU availability
    if (wantWebLlm) {
      if (!hw.hasWebGpu) {
        const fb = req.fallbackModelId || DEFAULT_MODEL_ID;
        const cachedFb = await isModelCached(fb);
        loadingFromCache = cachedFb;
        return ensureOnnxModel(fb, 'wasm', cachedFb, hw);
      }
      const cachedMlc = await isModelCached(targetModel);
      loadingFromCache = cachedMlc;
      try {
        return await ensureWebLlmEngine(targetModel, targetPref, cachedMlc);
      } catch (err) {
        if (err && err.code === 'stopped') throw err;
        // Clean fallback to ONNX if WebLLM failed to allocate / compile
        const message = String((err && err.message) || err || 'WebLLM initialization failed');
        if (/memory|oom|buffer|device|adapter|quota/i.test(message) && req.fallbackModelId) {
          await disposeActiveEngines();
          const fb = req.fallbackModelId;
          const cachedFb = await isModelCached(fb);
          loadingFromCache = cachedFb;
          return ensureOnnxModel(fb, 'wasm', cachedFb, hw);
        }
        throw err;
      }
    }

    // If CPU WASM explicitly chosen while modelId is a -MLC WebLLM ID, switch cleanly to its ONNX fallback
    if (isWebLlmModelId(targetModel) && targetPref === 'wasm') {
      targetModel = req.fallbackModelId || DEFAULT_MODEL_ID;
    }
    const cached = await isModelCached(targetModel);
    loadingFromCache = cached;
    return ensureOnnxModel(targetModel, targetPref, cached, hw);
  })();

  try {
    return await loading;
  } finally {
    loading = null;
    loadingFromCache = false;
  }
}

function stripThinking(text, done) {
  let out = String(text || '');
  out = out.replace(/<think>[\s\S]*?<\/think>/gi, '');
  if (!done) {
    const open = out.search(/<think>/i);
    if (open >= 0) out = out.slice(0, open);
    out = out.replace(/<\/?(?:t(?:h(?:i(?:n(?:k)?)?)?)?)?$/i, '');
  } else {
    out = out.replace(/<\/?think>/gi, '');
  }
  return out.replace(/^\s+/, '');
}

function buildMessagesArray(request) {
  const msgs = [
    {
      role: 'system',
      content: (request && request.system) || 'You are a concise, accurate writing assistant. Reply with only the requested output.',
    },
  ];
  const hist = Array.isArray(request && request.history) ? request.history : [];
  for (const h of hist) {
    if (!h || !h.content) continue;
    if (h.role === 'user' || h.role === 'assistant') {
      msgs.push({ role: h.role, content: String(h.content) });
    }
  }
  msgs.push({ role: 'user', content: String((request && request.prompt) || '') });
  return msgs;
}

function buildOnnxChatPrompt(tokenizer, messages, prefill) {
  const tail = String(prefill || '');
  if (tokenizer && typeof tokenizer.apply_chat_template === 'function') {
    for (const options of [
      { tokenize: false, add_generation_prompt: true, enable_thinking: false },
      { tokenize: false, add_generation_prompt: true },
    ]) {
      try {
        const rendered = tokenizer.apply_chat_template(messages, options);
        if (typeof rendered === 'string' && rendered.trim()) return rendered + tail;
      } catch (err) { /* try next template */ }
    }
  }
  return messages.map((m) => `${m.role === 'system' ? 'System' : (m.role === 'assistant' ? 'Assistant' : 'User')}: ${m.content}`).join('\n') + '\nAssistant:' + tail;
}

function trimStops(text) {
  return String(text || '')
    .replace(/<\|im_end\|>[\s\S]*$/i, '')
    .replace(/<\|endoftext\|>[\s\S]*$/i, '')
    .replace(/<\|eot_id\|>[\s\S]*$/i, '')
    .replace(/\n(?:User|Human|System)\s*:[\s\S]*$/i, '')
    .replace(/\nOutput\s*:[\s\S]*$/i, '')
    .trimEnd();
}

function isJsonBalanced(text) {
  let depth = 0, inStr = false, esc = false, opened = false, closed = false;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (esc) { esc = false; continue; }
    if (inStr) {
      if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (ch === '[' || ch === '{') { depth++; opened = true; }
    else if (ch === ']' || ch === '}') { depth--; closed = true; if (depth < 0) return true; }
  }
  return opened && closed && depth === 0;
}

async function generateWithWebLlm(engine, request, reqId) {
  const maxTokens = Math.max(16, Math.min(2048, Number(request && request.maxTokens) || 512));
  const prefill = String((request && request.prefill) || '');
  const wantBalanced = !!(request && request.balanced);
  const temperature = Number(request && request.temperature);
  const doSample = !!(request && request.doSample) && Number.isFinite(temperature) && temperature > 0.05;
  const messages = buildMessagesArray(request);

  let raw = prefill;
  let sentLen = prefill.length;
  let firstToken = true;
  let finishedEarly = false;

  if (prefill) post({ type: 'chunk', text: prefill, requestId: reqId });

  const stream = await engine.chat.completions.create({
    messages,
    stream: true,
    max_tokens: maxTokens,
    temperature: doSample ? Math.min(1.2, Math.max(0.1, temperature)) : 0,
    top_p: doSample ? 0.92 : 1,
    frequency_penalty: 0.15,
    extra_body: { enable_thinking: false },
  });

  for await (const chunk of stream) {
    if (aborted || finishedEarly) break;
    const piece = String((chunk && chunk.choices && chunk.choices[0] && chunk.choices[0].delta && chunk.choices[0].delta.content) || '');
    if (!piece) continue;
    if (firstToken) {
      firstToken = false;
      post({ type: 'status', status: 'writing', device: activeDevice, requestId: reqId });
    }
    raw += piece;
    const cleanNow = stripThinking(raw, false);
    if (cleanNow.length > sentLen) {
      const delta = cleanNow.slice(sentLen);
      sentLen = cleanNow.length;
      post({ type: 'chunk', text: delta, requestId: reqId });
    }
    if (wantBalanced && isJsonBalanced(cleanNow)) {
      finishedEarly = true;
      try { if (typeof engine.interruptGenerate === 'function') engine.interruptGenerate(); } catch (e) { /* ignore */ }
      post({ type: 'done', text: trimStops(stripThinking(raw, true)), requestId: reqId });
      return;
    }
  }

  if (aborted) {
    post({ type: 'done', text: trimStops(stripThinking(raw, true)), stopped: true, requestId: reqId });
    return;
  }
  post({ type: 'done', text: trimStops(stripThinking(raw, true)), requestId: reqId });
}

async function generateWithOnnx(model, lib, request, reqId) {
  const { TextStreamer } = lib;
  const maxTokens = Math.max(16, Math.min(2048, Number(request && request.maxTokens) || 380));
  const prefill = String((request && request.prefill) || '');
  const wantBalanced = !!(request && request.balanced);
  const temperature = Number(request && request.temperature);
  const doSample = !!(request && request.doSample) && Number.isFinite(temperature) && temperature > 0.05;
  const repetitionPenalty = Number(request && request.repetitionPenalty) || 1.06;
  const messages = buildMessagesArray(request);
  const promptText = buildOnnxChatPrompt(model.tokenizer, messages, prefill);

  let raw = prefill;
  let sentLen = prefill.length;
  let firstToken = true;
  let finishedEarly = false;

  if (prefill) post({ type: 'chunk', text: prefill, requestId: reqId });

  const stopNow = () => {
    if (model && model.model && typeof model.model.interrupt === 'function') {
      try { model.model.interrupt(); } catch (err) { /* ignore */ }
    }
  };

  const streamer = new TextStreamer(model.tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function: (piece) => {
      if (aborted || finishedEarly) return;
      const text = String(piece || '');
      if (!text) return;
      if (firstToken) {
        firstToken = false;
        post({ type: 'status', status: 'writing', device: activeDevice, requestId: reqId });
      }
      raw += text;
      const cleanNow = stripThinking(raw, false);
      if (cleanNow.length > sentLen) {
        const delta = cleanNow.slice(sentLen);
        sentLen = cleanNow.length;
        post({ type: 'chunk', text: delta, requestId: reqId });
      }
      if (wantBalanced && isJsonBalanced(cleanNow)) {
        finishedEarly = true;
        post({ type: 'done', text: trimStops(stripThinking(raw, true)), requestId: reqId });
        stopNow();
      }
    },
    token_callback_function: () => {
      if (aborted || finishedEarly) stopNow();
    },
  });

  const genOpts = {
    max_new_tokens: maxTokens,
    do_sample: doSample,
    repetition_penalty: repetitionPenalty,
    streamer,
  };
  if (doSample) genOpts.temperature = Math.min(1.2, Math.max(0.1, temperature));
  await model(promptText, genOpts);
  if (finishedEarly) return;
  if (aborted) {
    post({ type: 'done', text: trimStops(stripThinking(raw, true)), stopped: true, requestId: reqId });
    return;
  }
  post({ type: 'done', text: trimStops(stripThinking(raw, true)), requestId: reqId });
}

async function generate(request) {
  const reqId = request && request.requestId ? String(request.requestId) : '';
  aborted = false;
  downloadCancelled = false;
  let loaded;
  try {
    loaded = await ensureModel(request);
  } catch (err) {
    const code = err && err.code;
    if (code === 'stopped') {
      post({ type: 'done', text: '', stopped: true, requestId: reqId });
      return;
    }
    post({
      type: 'error',
      code: code || 'load',
      message: String((err && err.message) || 'The local AI could not load.'),
      requestId: reqId,
    });
    return;
  }
  if (aborted) {
    post({ type: 'done', text: '', stopped: true, requestId: reqId });
    return;
  }

  post({ type: 'status', status: 'thinking', stage: 'Thinking…', device: activeDevice, requestId: reqId });
  try {
    if (loaded.backend === 'webllm') {
      await generateWithWebLlm(loaded.engine, request, reqId);
    } else {
      await generateWithOnnx(loaded.model, loaded.lib, request, reqId);
    }
  } catch (err) {
    if (aborted) {
      post({ type: 'done', text: '', stopped: true, requestId: reqId });
      return;
    }
    const message = String((err && err.message) || err || 'The local AI did not finish.');
    let code = 'generate';
    if (/memory|out of memory|allocat|abort|buffer/i.test(message)) code = 'oom';
    post({ type: 'error', code, message, requestId: reqId });
  }
}

async function unload() {
  aborted = true;
  downloadCancelled = true;
  await disposeActiveEngines();
  fileProgress.clear();
  post({ type: 'status', status: 'idle', stage: 'Memory freed. Cached files stay on this device.' });
}

self.onmessage = async (event) => {
  const data = event.data || {};
  if (data.type === 'generate') { await generate(data); return; }
  if (data.type === 'stop' || data.type === 'cancel_download') {
    aborted = true;
    if (data.type === 'cancel_download') downloadCancelled = true;
    if (loadedBackend === 'webllm' && mlcEngine && typeof mlcEngine.interruptGenerate === 'function') {
      try { mlcEngine.interruptGenerate(); } catch (e) { /* ignore */ }
    }
    if (onnxGenerator && onnxGenerator.model && typeof onnxGenerator.model.interrupt === 'function') {
      try { onnxGenerator.model.interrupt(); } catch (e) { /* ignore */ }
    }
    if (data.type === 'cancel_download') {
      post({ type: 'status', status: 'idle', stage: 'Download cancelled.' });
    }
    return;
  }
  if (data.type === 'unload') { await unload(); return; }
  if (data.type === 'load') {
    aborted = false;
    downloadCancelled = false;
    try {
      await ensureModel(data);
    } catch (err) {
      if (err && err.code !== 'stopped') {
        post({ type: 'error', code: err.code || 'load', message: String(err.message || err) });
      }
    }
  }
};
