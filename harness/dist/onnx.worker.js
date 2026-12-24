"use strict";
(() => {
  // harness/src/models/protocol.ts
  function errorCodeFromMessage(message) {
    const text = String(message || "");
    if (/device.*lost|gpu.*lost|gpudevicelost/i.test(text)) return "device_lost";
    if (/out of memory|oom|allocat|buffer.*size|memory/i.test(text)) return "oom";
    if (/quotaexceeded|quota|insufficient storage|storage/i.test(text)) return "quota";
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
  var currentAttemptCached = false;
  var currentCachedSuffixes = /* @__PURE__ */ new Set();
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
  function modelSlug(modelId) {
    return String(modelId || "").split("/").pop()?.toLowerCase() || String(modelId || "").toLowerCase();
  }
  function isWeightUrl(url) {
    return /\.onnx(?:_data)?(?:\?|$)/i.test(String(url || ""));
  }
  function detectDtype(url) {
    const u = String(url || "").toLowerCase();
    const token = (name) => new RegExp(`(?:^|[_.\\-/])${name}(?=[_.\\-/]|$)`).test(u);
    if (token("q4f16")) return "q4f16";
    if (token("q4")) return "q4";
    if (token("q8") || token("quantized")) return "q8";
    if (token("int8")) return "int8";
    if (token("uint8")) return "uint8";
    if (token("fp16")) return "fp16";
    if (token("fp32")) return "fp32";
    if (token("bnb4")) return "bnb4";
    return "";
  }
  var MIN_COMPLETE_WEIGHT_BYTES = 10 * 1024 * 1024;
  function urlMatchesCachedFile(fileName, cachedSuffixes) {
    const norm = String(fileName || "").replace(/^\/+/, "").toLowerCase();
    if (!norm) return false;
    if (cachedSuffixes.has(norm)) return true;
    const base = norm.split("/").pop() || norm;
    for (const suffix of cachedSuffixes) {
      if (suffix === norm || suffix.endsWith("/" + norm) || suffix.endsWith("/" + base) || suffix === base) return true;
    }
    return false;
  }
  async function listModelFiles(modelId) {
    const out = [];
    if (typeof caches === "undefined") return out;
    const slug = modelSlug(modelId);
    try {
      for (const key of await caches.keys()) {
        const cache = await caches.open(key);
        const reqs = await cache.keys();
        for (const request of reqs) {
          const url = String(request.url || "");
          const low = url.toLowerCase();
          if (!low.includes(slug)) continue;
          if (!/huggingface|mlc|onnx|transformers/i.test(low) && !/transformers|webllm|mlc/i.test(key)) continue;
          let bytes = 0;
          try {
            const res = await cache.match(request);
            if (res) {
              const len = Number(res.headers.get("content-length"));
              if (Number.isFinite(len) && len > 0) bytes = len;
              else bytes = (await res.clone().blob()).size;
            }
          } catch {
          }
          out.push({ cacheName: key, url, request, bytes });
        }
      }
    } catch {
    }
    return out;
  }
  async function readCacheInfo(modelId) {
    const files = await listModelFiles(modelId);
    const dtypes = /* @__PURE__ */ new Set();
    const partialDtypes = /* @__PURE__ */ new Set();
    const dtypeBytes = /* @__PURE__ */ new Map();
    const cachedSuffixes = /* @__PURE__ */ new Set();
    let weights = 0;
    let weightBytes = 0;
    let totalBytes = 0;
    for (const file of files) {
      totalBytes += file.bytes;
      try {
        const pathname = new URL(file.url).pathname.toLowerCase();
        cachedSuffixes.add(pathname.replace(/^\/+/, ""));
        const base = pathname.split("/").pop();
        if (base) cachedSuffixes.add(base);
      } catch {
        const low = file.url.toLowerCase();
        cachedSuffixes.add(low.split("/").pop() || low);
      }
      if (!isWeightUrl(file.url)) continue;
      weights += 1;
      weightBytes += file.bytes;
      const dtype = detectDtype(file.url) || "default";
      dtypeBytes.set(dtype, (dtypeBytes.get(dtype) || 0) + file.bytes);
    }
    for (const [dtype, bytes] of dtypeBytes) {
      if (bytes >= MIN_COMPLETE_WEIGHT_BYTES) {
        if (dtype !== "default") dtypes.add(dtype);
      } else if (bytes > 0 && dtype !== "default") {
        partialDtypes.add(dtype);
      }
    }
    return { files, dtypes, partialDtypes, dtypeBytes, cachedSuffixes, weights, weightBytes, totalBytes };
  }
  async function deleteCacheFiles(files, predicate) {
    const byCache = /* @__PURE__ */ new Map();
    for (const file of files) {
      if (!predicate(file)) continue;
      const list = byCache.get(file.cacheName) || [];
      list.push(file.request);
      byCache.set(file.cacheName, list);
    }
    let removed = 0;
    for (const [cacheName, requests] of byCache) {
      try {
        const cache = await caches.open(cacheName);
        for (const req of requests) {
          if (await cache.delete(req)) removed += 1;
        }
      } catch {
      }
    }
    return removed;
  }
  async function deleteDtypeEntries(modelId, dtypes, includeUntagged) {
    const files = await listModelFiles(modelId);
    await deleteCacheFiles(files, (f) => {
      if (!isWeightUrl(f.url)) return false;
      const dtype = detectDtype(f.url);
      return dtype ? dtypes.includes(dtype) : includeUntagged;
    });
  }
  async function isModelCached(modelId) {
    const info = await readCacheInfo(modelId);
    return info.weights > 0 && info.weightBytes >= MIN_COMPLETE_WEIGHT_BYTES;
  }
  function buildAttempts(hw, preferDevice) {
    const attempts = [];
    if (preferDevice !== "wasm" && hw.hasWebGpu) {
      if (hw.hasF16) attempts.push({ device: "webgpu", dtype: "q4f16" });
      attempts.push({ device: "webgpu", dtype: "q4" });
    }
    attempts.push({ device: "wasm", dtype: "q8" });
    return attempts;
  }
  function summarizeProgress() {
    let loaded = 0;
    let total = 0;
    let progSum = 0;
    let count = 0;
    let networkBytes = 0;
    let cacheBytes = 0;
    let hasNetworkProgress = false;
    fileProgress.forEach((e) => {
      loaded += e.loaded || 0;
      total += e.total || 0;
      progSum += e.progress || 0;
      count += 1;
      if (e.fromCache) {
        cacheBytes += e.loaded || 0;
      } else {
        networkBytes += e.loaded || 0;
        if ((e.loaded || 0) > 0 || (e.total || 0) > 0) hasNetworkProgress = true;
      }
    });
    let percent = 0;
    if (total > 0) percent = Math.min(99, Math.round(loaded / total * 100));
    else if (count > 0 && progSum > 0) percent = Math.min(99, Math.round(progSum / count));
    if (loaded > 0 && percent === 0) percent = 1;
    const isCachedRead = currentAttemptCached || !hasNetworkProgress && cacheBytes > 0;
    return { percent, loaded, total, networkBytes, cacheBytes, isCachedRead };
  }
  function handleProgress(info) {
    if (!info || cancelLoad) return;
    if (info.status === "initiate" || info.status === "download") {
      if (info.file && !fileProgress.has(info.file)) {
        const fromCache = currentAttemptCached || urlMatchesCachedFile(info.file, currentCachedSuffixes);
        fileProgress.set(info.file, { loaded: 0, total: 0, progress: 0, fromCache });
      }
      return;
    }
    if ((info.status === "progress" || info.status === "done") && info.file) {
      const fromCache = currentAttemptCached || urlMatchesCachedFile(info.file, currentCachedSuffixes);
      const prev = fileProgress.get(info.file) || { loaded: 0, total: 0, progress: 0, fromCache };
      const loaded = Number(info.loaded) || 0;
      const total = Number(info.total) || 0;
      const prog = info.status === "done" ? 100 : typeof info.progress === "number" ? info.progress : total > 0 ? loaded / total * 100 : 0;
      fileProgress.set(info.file, {
        loaded: info.status === "done" ? total || prev.total || loaded : loaded,
        total: total || prev.total,
        progress: prog,
        fromCache: prev.fromCache || fromCache
      });
      const p = summarizeProgress();
      post({
        type: "PROGRESS",
        percent: p.percent,
        loadedMB: +(p.loaded / 1048576).toFixed(1),
        totalMB: +(p.total / 1048576).toFixed(1),
        networkBytes: p.networkBytes,
        cacheBytes: p.cacheBytes,
        isCachedRead: p.isCachedRead,
        loadState: p.isCachedRead ? "LOADING_FROM_CACHE" : "DOWNLOADING",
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
    const loadStartedAt = Date.now();
    if (generator && loadedModelId === req.modelId) {
      const info = await readCacheInfo(loadedModelId);
      post({
        type: "READY",
        requestId: req.requestId,
        modelId: loadedModelId,
        backend: "onnx",
        device: loadedDevice,
        cacheHit: true,
        cacheBackend: "cache",
        artifactUrls: info.files.map((f) => f.url).slice(0, 64),
        cachedArtifactCount: info.files.length,
        networkBytes: 0,
        cacheBytes: info.totalBytes,
        initDurationMs: 0,
        gpuInitDurationMs: 0
      });
      return;
    }
    try {
      if (generator) await disposeGenerator();
      post({
        type: "STATUS",
        requestId: req.requestId,
        status: "thinking",
        stage: "Checking storage\u2026",
        stageKind: "checking_cache",
        loadState: "CHECKING_CACHE"
      });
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
      const cache = await readCacheInfo(req.modelId);
      currentCachedSuffixes = cache.cachedSuffixes;
      const available = buildAttempts(hw, req.preferDevice);
      const ordered = [];
      const add = (attempt) => {
        if (!attempt) return;
        if (ordered.some((a) => a.device === attempt.device && a.dtype === attempt.dtype)) return;
        ordered.push(attempt);
      };
      if (req.preferredDtype) add(available.find((a) => a.dtype === req.preferredDtype));
      for (const attempt of available) if (cache.dtypes.has(attempt.dtype)) add(attempt);
      for (const attempt of available) add(attempt);
      const untaggedComplete = () => (cache.dtypeBytes.get("default") || 0) >= MIN_COMPLETE_WEIGHT_BYTES;
      const isAttemptCached = (dtype) => cache.dtypes.has(dtype) || untaggedComplete();
      const first = ordered[0];
      const firstCached = Boolean(first && isAttemptCached(first.dtype));
      if (firstCached) {
        post({
          type: "STATUS",
          requestId: req.requestId,
          status: "thinking",
          stage: "Cached model found. Loading cached model\u2026",
          stageKind: "cache_hit",
          loadState: "CACHE_HIT"
        });
      } else {
        post({
          type: "STATUS",
          requestId: req.requestId,
          status: "downloading",
          stage: "Downloading model weights to browser cache\u2026",
          stageKind: "downloading",
          loadState: "DOWNLOADING"
        });
      }
      const queue = ordered.map((attempt) => ({ attempt, fresh: false }));
      const triedFresh = /* @__PURE__ */ new Set();
      let lastError = null;
      for (let i = 0; i < queue.length; i++) {
        if (cancelLoad) break;
        const item = queue[i];
        const attempt = item.attempt;
        const isCachedAttempt = !item.fresh && isAttemptCached(attempt.dtype);
        currentAttemptCached = isCachedAttempt;
        try {
          fileProgress.clear();
          post({
            type: "STATUS",
            requestId: req.requestId,
            status: isCachedAttempt ? "thinking" : "downloading",
            stage: isCachedAttempt ? `Loading cached model (${attempt.device.toUpperCase()} \xB7 ${attempt.dtype})\u2026` : `Downloading weights (${attempt.device.toUpperCase()} \xB7 ${attempt.dtype})\u2026`,
            stageKind: isCachedAttempt ? "loading_cache" : "downloading",
            loadState: isCachedAttempt ? "LOADING_FROM_CACHE" : "DOWNLOADING"
          });
          const attemptStartAt = Date.now();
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
          const gpuStartAt = Date.now();
          if (!isCachedAttempt) {
            post({
              type: "STATUS",
              requestId: req.requestId,
              status: "thinking",
              stage: "Verifying files\u2026",
              stageKind: "verifying",
              loadState: "VERIFYING"
            });
          }
          post({
            type: "STATUS",
            requestId: req.requestId,
            status: "thinking",
            stage: attempt.device === "webgpu" ? "Initializing GPU\u2026" : "Initializing model\u2026",
            stageKind: "initializing_gpu",
            loadState: "INITIALIZING_GPU"
          });
          generator = loaded;
          loadedModelId = req.modelId;
          loadedDevice = `onnx \xB7 ${attempt.device} \xB7 ${attempt.dtype}`;
          try {
            if (cache.partialDtypes.size > 0) {
              await deleteDtypeEntries(req.modelId, Array.from(cache.partialDtypes).filter((d) => d !== attempt.dtype), false);
            }
          } catch {
          }
          const progSummary = summarizeProgress();
          const postCache = await readCacheInfo(req.modelId);
          const networkBytes = isCachedAttempt ? 0 : Math.max(progSummary.networkBytes, Math.max(0, postCache.totalBytes - cache.totalBytes));
          const initDurationMs = Math.max(0, Date.now() - loadStartedAt);
          const gpuInitDurationMs = attempt.device === "webgpu" ? Math.max(1, Date.now() - attemptStartAt) : Math.max(0, Date.now() - gpuStartAt);
          post({
            type: "PROGRESS",
            requestId: req.requestId,
            percent: 100,
            loadedMB: +(postCache.totalBytes / 1048576).toFixed(1),
            totalMB: +(postCache.totalBytes / 1048576).toFixed(1),
            networkBytes,
            cacheBytes: isCachedAttempt ? postCache.totalBytes : progSummary.cacheBytes,
            isCachedRead: isCachedAttempt,
            loadState: "READY"
          });
          post({
            type: "READY",
            requestId: req.requestId,
            modelId: loadedModelId,
            backend: "onnx",
            device: loadedDevice,
            cacheHit: isCachedAttempt,
            cacheBackend: "cache",
            artifactUrls: postCache.files.map((f) => f.url).slice(0, 64),
            cachedArtifactCount: postCache.files.length,
            networkBytes,
            cacheBytes: isCachedAttempt ? postCache.totalBytes : progSummary.cacheBytes,
            initDurationMs,
            gpuInitDurationMs
          });
          return;
        } catch (err) {
          lastError = err;
          if (cancelLoad || err?.code === "stopped") {
            cancelLoad = false;
            try {
              await disposeGenerator();
            } catch {
            }
            post({ type: "ERROR", requestId: req.requestId, code: "stopped", message: "cancelled" });
            return;
          }
          if (isCachedAttempt) {
            const onlyUntagged = cache.dtypes.size === 0;
            try {
              await deleteDtypeEntries(req.modelId, [attempt.dtype], onlyUntagged);
            } catch {
            }
            if (onlyUntagged) cache.weights = 0;
            cache.dtypes.delete(attempt.dtype);
            if (!triedFresh.has(attempt.dtype)) {
              triedFresh.add(attempt.dtype);
              queue.splice(i + 1, 0, { attempt, fresh: true });
            }
          }
        }
      }
      if (cancelLoad) {
        cancelLoad = false;
        post({ type: "ERROR", requestId: req.requestId, code: "stopped", message: "cancelled" });
        return;
      }
      const message = String(lastError?.message || lastError || "The local AI could not start.");
      post({ type: "ERROR", requestId: req.requestId, code: errorCodeFromMessage(message), message });
    } catch (err) {
      const message = String(err?.message || err || "The local AI could not start.");
      const code = cancelLoad ? "stopped" : errorCodeFromMessage(message);
      cancelLoad = false;
      post({ type: "ERROR", requestId: req.requestId, code, message });
    }
  }
  function stripThinking(text, done) {
    let out = String(text || "");
    out = out.replace(/[\s\S]*?<\/think>/gi, "");
    if (!done) {
      const open = out.search(/<think/i);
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
      if (generator && loadedModelId === req.modelId) await disposeGenerator();
      const files = await listModelFiles(req.modelId);
      await deleteCacheFiles(files, () => true);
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
