/* ============================================================
   QuickDoc — local AI worker
   Runs Transformers.js entirely inside this Web Worker.
   No prompt, file, or generated token is sent to a server.
   Model weights download on first use, then stay in Cache Storage.
   ============================================================ */
'use strict';

const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5/dist/transformers.min.js';
const DEFAULT_MODEL_ID = 'onnx-community/Qwen3-0.6B-ONNX';

let generator = null;
let loadedModelId = '';
let loading = null;
let aborted = false;
let downloadCancelled = false;
let activeDevice = '';
let libPromise = null;
let loadingFromCache = false;
const fileProgress = new Map();

function post(message) {
  self.postMessage(message);
}

async function isModelCached(modelId) {
  try {
    if (typeof caches === 'undefined') return false;
    const slug = String(modelId || DEFAULT_MODEL_ID).split('/').pop().toLowerCase();
    const keys = await caches.keys();
    for (const key of keys) {
      const cache = await caches.open(key);
      const reqs = await cache.keys();
      const hasWeights = reqs.some((r) => {
        const u = String(r.url || '').toLowerCase();
        return u.includes(slug) && (u.includes('.onnx') || u.includes('/onnx/') || u.includes('model'));
      });
      if (hasWeights) return true;
    }
  } catch (err) { /* ignore */ }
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
  if (total > 0) {
    percent = Math.min(99, Math.round((loaded / total) * 100));
  } else if (count > 0 && progSum > 0) {
    percent = Math.min(99, Math.round(progSum / count));
  }
  if (loaded > 0 && percent === 0) percent = 1;
  return { loaded, total, percent };
}

function handleProgress(info) {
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

async function loadLib() {
  if (!libPromise) libPromise = import(TRANSFORMERS_URL);
  return libPromise;
}

async function detectAttempts(preferDevice) {
  const attempts = [];
  if (preferDevice !== 'wasm') {
    try {
      if (typeof navigator !== 'undefined' && navigator.gpu && typeof navigator.gpu.requestAdapter === 'function') {
        const adapter = await navigator.gpu.requestAdapter();
        if (adapter) {
          attempts.push({ device: 'webgpu', dtype: 'q4f16' });
          attempts.push({ device: 'webgpu', dtype: 'q4' });
        }
      }
    } catch (err) { /* WebGPU is optional */ }
  }
  attempts.push({ device: 'wasm', dtype: 'q8' });
  return attempts;
}

async function ensureModel(modelId, preferDevice) {
  const targetModel = modelId || DEFAULT_MODEL_ID;
  if (generator && loadedModelId === targetModel) return generator;
  if (loading) return loading;
  downloadCancelled = false;
  loading = (async () => {
    fileProgress.clear();
    loadingFromCache = await isModelCached(targetModel);
    post({
      type: 'status',
      status: loadingFromCache ? 'thinking' : 'downloading',
      stage: loadingFromCache ? 'Loading cached local AI…' : 'Downloading local AI to browser cache…',
    });
    const lib = await loadLib();
    const { pipeline, env } = lib;
    if (env) {
      env.allowLocalModels = false;
      env.useBrowserCache = true;
    }
    const attempts = await detectAttempts(preferDevice);
    let lastError = null;
    for (const attempt of attempts) {
      if (aborted || downloadCancelled) {
        const err = new Error('cancelled');
        err.code = 'stopped';
        throw err;
      }
      try {
        if (!loadingFromCache) {
          post({
            type: 'status',
            status: 'downloading',
            stage: `Downloading local AI (${attempt.device.toUpperCase()} · ${attempt.dtype})…`,
          });
        } else {
          post({
            type: 'status',
            status: 'thinking',
            stage: `Loading cached AI (${attempt.device.toUpperCase()} · ${attempt.dtype})…`,
          });
        }
        const model = await pipeline('text-generation', targetModel, {
          device: attempt.device,
          dtype: attempt.dtype,
          progress_callback: handleProgress,
        });
        if (aborted || downloadCancelled) {
          try { if (typeof model.dispose === 'function') await model.dispose(); } catch (e) { /* ignore */ }
          const err = new Error('cancelled');
          err.code = 'stopped';
          throw err;
        }
        generator = model;
        loadedModelId = targetModel;
        activeDevice = `${attempt.device} · ${attempt.dtype}`;
        post({ type: 'ready', model: targetModel, device: activeDevice });
        return model;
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

function buildChatPrompt(tokenizer, system, user, prefill) {
  const messages = [
    { role: 'system', content: system || 'You are a concise, accurate writing assistant. Reply with only the requested output.' },
    { role: 'user', content: user || '' },
  ];
  const tail = String(prefill || '');
  if (tokenizer && typeof tokenizer.apply_chat_template === 'function') {
    for (const options of [
      { tokenize: false, add_generation_prompt: true, enable_thinking: false },
      { tokenize: false, add_generation_prompt: true },
    ]) {
      try {
        const rendered = tokenizer.apply_chat_template(messages, options);
        if (typeof rendered === 'string' && rendered.trim()) return rendered + tail;
      } catch (err) { /* try the next template */ }
    }
  }
  return `System: ${messages[0].content}\nUser: ${messages[1].content}\nAssistant:` + tail;
}

function trimStops(text) {
  return String(text || '')
    .replace(/<\|im_end\|>[\s\S]*$/i, '')
    .replace(/<\|endoftext\|>[\s\S]*$/i, '')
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

async function generate(request) {
  const reqId = request && request.requestId ? String(request.requestId) : '';
  aborted = false;
  downloadCancelled = false;
  let model;
  try {
    model = await ensureModel(request && request.modelId, request && request.preferDevice);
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
  let lib;
  try {
    lib = await loadLib();
  } catch (err) {
    post({ type: 'error', code: 'load', message: 'The local AI library did not load.', requestId: reqId });
    return;
  }
  const { TextStreamer } = lib;
  const maxTokens = Math.max(16, Math.min(768, Number(request && request.maxTokens) || 280));
  const prefill = String((request && request.prefill) || '');
  const wantBalanced = !!(request && request.balanced);
  const temperature = Number(request && request.temperature);
  const doSample = !!(request && request.doSample) && Number.isFinite(temperature) && temperature > 0.05;
  const repetitionPenalty = Number(request && request.repetitionPenalty) || 1.06;
  const promptText = buildChatPrompt(model.tokenizer, request.system, request.prompt, prefill);
  let raw = prefill;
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
      post({ type: 'chunk', text, requestId: reqId });
      if (wantBalanced && isJsonBalanced(raw)) {
        finishedEarly = true;
        post({ type: 'done', text: trimStops(stripThinking(raw, true)), requestId: reqId });
        stopNow();
      }
    },
    token_callback_function: () => {
      if (aborted || finishedEarly) stopNow();
    },
  });

  try {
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
  } catch (err) {
    if (finishedEarly) return;
    if (aborted) {
      post({ type: 'done', text: trimStops(stripThinking(raw, true)), stopped: true, requestId: reqId });
      return;
    }
    const message = String((err && err.message) || err || 'The local AI did not finish.');
    let code = 'generate';
    if (/memory|out of memory|allocat|abort/i.test(message)) code = 'oom';
    post({ type: 'error', code, message, requestId: reqId });
  }
}

async function unload() {
  aborted = true;
  downloadCancelled = true;
  if (generator) {
    try { if (typeof generator.dispose === 'function') await generator.dispose(); } catch (err) { /* ignore */ }
  }
  generator = null;
  loadedModelId = '';
  activeDevice = '';
  fileProgress.clear();
  post({ type: 'status', status: 'idle', stage: 'Memory freed. Cached files stay on this device.' });
}

self.onmessage = async (event) => {
  const data = event.data || {};
  if (data.type === 'generate') { await generate(data); return; }
  if (data.type === 'stop' || data.type === 'cancel_download') {
    aborted = true;
    if (data.type === 'cancel_download') downloadCancelled = true;
    if (generator && generator.model && typeof generator.model.interrupt === 'function') {
      try { generator.model.interrupt(); } catch (err) { /* ignore */ }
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
      await ensureModel(data.modelId, data.preferDevice);
    } catch (err) {
      if (err && err.code !== 'stopped') {
        post({ type: 'error', code: err.code || 'load', message: String(err.message || err) });
      }
    }
  }
};
