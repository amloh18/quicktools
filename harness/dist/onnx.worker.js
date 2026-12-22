"use strict";
(() => {
  // harness/src/models/protocol.ts
  function errorCodeFromMessage(message) {
    const text = String(message || "");
    if (/device.*lost|gpu.*lost|gpudevicelost/i.test(text)) return "device_lost";
    if (/out of memory|oom|allocat|buffer.*size|memory/i.test(text)) return "oom";
    if (/quota|storage/i.test(text)) return "quota";
    if (/cancelled|canceled|aborted|stopped/i.test(text)) return "stopped";
    if (/network|fetch|download|load.*failed|failed to fetch|import/i.test(text)) return "network";
    return "runtime";
  }

  // harness/src/workers/onnx.worker.ts
  var TRANSFORMERS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5/dist/transformers.min.js";
  var scope = self;
  function post(event) {
    scope.postMessage(event);
  }
  var tfPromise = null;
  var generator = null;
  var loadedModelId = "";
  var loadedDevice = "";
  var abortGenerate = false;
  var cancelLoad = false;
  var fileProgress = /* @__PURE__ */ new Map();
  async function loadLib() {
    if (!tfPromise) {
      tfPromise = import(
        /* @vite-ignore */
        TRANSFORMERS_URL
      );
      tfPromise.catch(() => {
        tfPromise = null;
      });
    }
    return tfPromise;
  }
  async function detectHardware() {
    let hasWebGpu = false;
    let hasF16 = false;
    try {
      const gpu = navigator.gpu;
      if (gpu && typeof gpu.requestAdapter === "function") {
        const adapter = await gpu.requestAdapter();
        if (adapter) {
          hasWebGpu = true;
          hasF16 = Boolean(adapter.features && adapter.features.has("shader-f16"));
        }
      }
    } catch {
    }
    const crossOrigin = scope.crossOriginIsolated;
    const threads = crossOrigin ? Math.min(4, Number(navigator.hardwareConcurrency) || 4) : 1;
    return { hasWebGpu, hasF16, threads };
  }
  async function isModelCached(modelId) {
    const slug = modelId.split("/").pop()?.toLowerCase() || modelId.toLowerCase();
    try {
      if (typeof caches === "undefined") return false;
      for (const key of await caches.keys()) {
        const cache = await caches.open(key);
        const reqs = await cache.keys();
        if (reqs.some((r) => {
          const u = String(r.url || "").toLowerCase();
          return u.includes(slug) && (u.includes(".onnx") || u.includes("/onnx/") || u.includes("model"));
        })) return true;
      }
    } catch {
    }
    return false;
  }
  function summarizeProgress() {
    let loaded = 0;
    let total = 0;
    let progSum = 0;
    let count = 0;
    fileProgress.forEach((e) => {
      loaded += e.loaded || 0;
      total += e.total || 0;
      progSum += e.progress || 0;
      count += 1;
    });
    let percent = 0;
    if (total > 0) percent = Math.min(99, Math.round(loaded / total * 100));
    else if (count > 0 && progSum > 0) percent = Math.min(99, Math.round(progSum / count));
    if (loaded > 0 && percent === 0) percent = 1;
    return { percent, loaded, total };
  }
  function handleProgress(info) {
    if (!info || cancelLoad) return;
    if (info.status === "initiate" || info.status === "download") {
      if (info.file && !fileProgress.has(info.file)) fileProgress.set(info.file, { loaded: 0, total: 0, progress: 0 });
      return;
    }
    if ((info.status === "progress" || info.status === "done") && info.file) {
      const prev = fileProgress.get(info.file) || { loaded: 0, total: 0, progress: 0 };
      const loaded = Number(info.loaded) || 0;
      const total = Number(info.total) || 0;
      const prog = info.status === "done" ? 100 : typeof info.progress === "number" ? info.progress : total > 0 ? loaded / total * 100 : 0;
      fileProgress.set(info.file, {
        loaded: info.status === "done" ? total || prev.total || loaded : loaded,
        total: total || prev.total,
        progress: prog
      });
      const p = summarizeProgress();
      post({
        type: "PROGRESS",
        percent: p.percent,
        loadedMB: +(p.loaded / 1048576).toFixed(1),
        totalMB: +(p.total / 1048576).toFixed(1),
        file: info.file
      });
    }
  }
  async function disposeGenerator() {
    if (generator) {
      try {
        if (typeof generator.dispose === "function") await generator.dispose();
      } catch {
      }
      generator = null;
    }
    loadedModelId = "";
    loadedDevice = "";
  }
  async function handleLoad(req) {
    cancelLoad = false;
    if (generator && loadedModelId === req.modelId) {
      post({ type: "READY", requestId: req.requestId, modelId: loadedModelId, backend: "onnx", device: loadedDevice });
      return;
    }
    if (generator) await disposeGenerator();
    const lib = await loadLib();
    const env = lib.env;
    if (env) {
      env.allowLocalModels = false;
      env.useBrowserCache = true;
    }
    const hw = await detectHardware();
    if (env && env.backends && env.backends.onnx && env.backends.onnx.wasm) {
      env.backends.onnx.wasm.numThreads = hw.threads;
    }
    const cached = await isModelCached(req.modelId);
    post({
      type: "STATUS",
      requestId: req.requestId,
      status: cached ? "thinking" : "downloading",
      stage: cached ? "Waking cached model from disk\u2026" : "Downloading model weights to browser cache\u2026",
      stageKind: cached ? "initializing" : "downloading"
    });
    const attempts = [];
    if (req.preferDevice !== "wasm" && hw.hasWebGpu) {
      attempts.push({ device: "webgpu", dtype: hw.hasF16 ? "q4f16" : "q4" });
      if (hw.hasF16) attempts.push({ device: "webgpu", dtype: "q4" });
    }
    attempts.push({ device: "wasm", dtype: "q8" });
    let lastError = null;
    for (const attempt of attempts) {
      if (cancelLoad) break;
      try {
        fileProgress.clear();
        post({
          type: "STATUS",
          requestId: req.requestId,
          status: cached ? "thinking" : "downloading",
          stage: cached ? `Loading cached weights (${attempt.device.toUpperCase()} \xB7 ${attempt.dtype})\u2026` : `Downloading weights (${attempt.device.toUpperCase()} \xB7 ${attempt.dtype})\u2026`,
          stageKind: cached ? "initializing" : "downloading"
        });
        const loaded = await lib.pipeline("text-generation", req.modelId, {
          device: attempt.device,
          dtype: attempt.dtype,
          progress_callback: handleProgress
        });
        if (cancelLoad) {
          try {
            if (typeof loaded.dispose === "function") await loaded.dispose();
          } catch {
          }
          throw Object.assign(new Error("cancelled"), { code: "stopped" });
        }
        generator = loaded;
        loadedModelId = req.modelId;
        loadedDevice = `onnx \xB7 ${attempt.device} \xB7 ${attempt.dtype}`;
        post({ type: "PROGRESS", requestId: req.requestId, percent: 100, loadedMB: 0, totalMB: 0 });
        post({ type: "READY", requestId: req.requestId, modelId: loadedModelId, backend: "onnx", device: loadedDevice });
        return;
      } catch (err) {
        lastError = err;
        if (cancelLoad || err?.code === "stopped") {
          cancelLoad = false;
          post({ type: "ERROR", requestId: req.requestId, code: "stopped", message: "cancelled" });
          return;
        }
      }
    }
    const message = String(lastError?.message || lastError || "The local AI could not start.");
    post({ type: "ERROR", requestId: req.requestId, code: errorCodeFromMessage(message), message });
  }
  function stripThinking(text, done) {
    let out = String(text || "");
    out = out.replace(/[\s\S]*?<\/think>/gi, "");
    if (!done) {
      const open = out.search(/<think>/i);
      if (open >= 0) out = out.slice(0, open);
      out = out.replace(/<\/?(?:t(?:h(?:i(?:n(?:k)?)?)?)?)?$/i, "");
    } else {
      out = out.replace(/<\/?think>/gi, "");
    }
    return out.replace(/^\s+/, "");
  }
  function trimStops(text) {
    return String(text || "").replace(/<\|im_end\|>[\s\S]*$/i, "").replace(/<\|endoftext\|>[\s\S]*$/i, "").replace(/<\|eot_id\|>[\s\S]*$/i, "").replace(/\n(?:User|Human|System)\s*:[\s\S]*$/i, "").trimEnd();
  }
  function buildChatPrompt(tokenizer, messages, prefill) {
    const tail = String(prefill || "");
    if (tokenizer && typeof tokenizer.apply_chat_template === "function") {
      for (const options of [
        { tokenize: false, add_generation_prompt: true, enable_thinking: false },
        { tokenize: false, add_generation_prompt: true }
      ]) {
        try {
          const rendered = tokenizer.apply_chat_template(messages, options);
          if (typeof rendered === "string" && rendered.trim()) return rendered + tail;
        } catch {
        }
      }
    }
    return messages.map((m) => `${m.role === "system" ? "System" : m.role === "assistant" ? "Assistant" : m.role === "tool" ? "Tool" : "User"}: ${m.content}`).join("\n") + "\nAssistant:" + tail;
  }
  function isJsonBalanced(text) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    let opened = false;
    let closed = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (esc) {
        esc = false;
        continue;
      }
      if (inStr) {
        if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') {
        inStr = true;
        continue;
      }
      if (ch === "[" || ch === "{") {
        depth++;
        opened = true;
      } else if (ch === "]" || ch === "}") {
        depth--;
        closed = true;
        if (depth < 0) return true;
      }
    }
    return opened && closed && depth === 0;
  }
  async function handleGenerate(req) {
    if (!generator) {
      post({ type: "ERROR", requestId: req.requestId, code: "load", message: "The model is not loaded. Load it first." });
      return;
    }
    abortGenerate = false;
    const lib = await loadLib();
    const model = generator;
    const maxTokens = Math.max(16, Math.min(2048, Number(req.maxTokens) || 380));
    const prefill = String(req.prefill || "");
    const temperature = Number(req.temperature);
    const doSample = !!req.doSample && Number.isFinite(temperature) && temperature > 0.05;
    const repetitionPenalty = Number(req.repetitionPenalty) || 1.06;
    const promptText = buildChatPrompt(model.tokenizer, req.messages || [], prefill);
    let raw = "";
    let sentLen = 0;
    let firstToken = true;
    let finishedEarly = false;
    const stopNow = () => {
      if (model.model && typeof model.model.interrupt === "function") {
        try {
          model.model.interrupt();
        } catch {
        }
      }
    };
    post({ type: "STATUS", requestId: req.requestId, status: "thinking", stage: "Thinking\u2026", device: loadedDevice });
    try {
      const streamer = new lib.TextStreamer(model.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (piece) => {
          if (abortGenerate || finishedEarly) return;
          const text = String(piece || "");
          if (!text) return;
          if (firstToken) {
            firstToken = false;
            post({ type: "STATUS", requestId: req.requestId, status: "writing", device: loadedDevice });
          }
          raw += text;
          const cleanNow = stripThinking(raw, false);
          if (cleanNow.length > sentLen) {
            const delta = cleanNow.slice(sentLen);
            sentLen = cleanNow.length;
            post({ type: "CHUNK", requestId: req.requestId, text: delta });
          }
          if (req.balanced && isJsonBalanced(cleanNow)) {
            finishedEarly = true;
            stopNow();
          }
        },
        token_callback_function: () => {
          if (abortGenerate || finishedEarly) stopNow();
        }
      });
      const genOpts = {
        max_new_tokens: maxTokens,
        do_sample: doSample,
        repetition_penalty: repetitionPenalty,
        streamer
      };
      if (doSample) genOpts.temperature = Math.min(1.2, Math.max(0.1, temperature));
      await model(promptText, genOpts);
      const finalText = trimStops(stripThinking(raw, true));
      if (abortGenerate && !finishedEarly) {
        post({ type: "DONE", requestId: req.requestId, text: finalText, stopped: true });
        return;
      }
      post({ type: "DONE", requestId: req.requestId, text: finalText });
    } catch (err) {
      if (abortGenerate) {
        post({ type: "DONE", requestId: req.requestId, text: trimStops(stripThinking(raw, true)), stopped: true });
        return;
      }
      const message = String(err?.message || err || "The local AI did not finish.");
      post({ type: "ERROR", requestId: req.requestId, code: errorCodeFromMessage(message), message });
    }
  }
  async function handleUnload(req) {
    abortGenerate = true;
    cancelLoad = true;
    try {
      if (generator && generator.model && typeof generator.model.interrupt === "function") generator.model.interrupt();
    } catch {
    }
    await disposeGenerator();
    post({ type: "UNLOADED", requestId: req.requestId });
  }
  async function handleDeleteCache(req) {
    try {
      const slug = req.modelId.split("/").pop()?.toLowerCase() || req.modelId.toLowerCase();
      if (typeof caches !== "undefined") {
        for (const key of await caches.keys()) {
          const cache = await caches.open(key);
          const requests = await cache.keys();
          for (const r of requests) {
            const u = String(r.url || "").toLowerCase();
            if (u.includes(slug) && (u.includes(".onnx") || u.includes("/onnx/") || u.includes("model") || u.includes("tokenizer"))) {
              await cache.delete(r);
            }
          }
        }
      }
      post({ type: "UNLOADED", requestId: req.requestId });
    } catch (err) {
      post({ type: "ERROR", requestId: req.requestId, code: "delete", message: String(err?.message || err) });
    }
  }
  async function handleCacheInfo(req) {
    const cached = await isModelCached(req.modelId);
    post({ type: "CACHE_INFO", requestId: req.requestId, modelId: req.modelId, cached });
  }
  scope.onmessage = (event) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    switch (data.type) {
      case "LOAD":
        void handleLoad(data);
        break;
      case "GENERATE":
        void handleGenerate(data);
        break;
      case "STOP":
        abortGenerate = true;
        try {
          if (generator && generator.model && typeof generator.model.interrupt === "function") generator.model.interrupt();
        } catch {
        }
        break;
      case "UNLOAD":
        void handleUnload(data);
        break;
      case "DELETE_CACHE":
        void handleDeleteCache(data);
        break;
      case "CACHE_INFO":
        void handleCacheInfo(data);
        break;
      case "PING":
        post({ type: "STATUS", requestId: data.requestId, status: "idle", stage: "pong" });
        break;
      default:
        break;
    }
  };
})();
