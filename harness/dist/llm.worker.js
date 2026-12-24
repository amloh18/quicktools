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

  // harness/src/workers/llm.worker.ts
  var WEBLLM_URLS = [
    "https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.79/+esm",
    "https://esm.run/@mlc-ai/web-llm"
  ];
  var scope = self;
  function post(event) {
    scope.postMessage(event);
  }
  var libPromise = null;
  var engine = null;
  var appConfig = null;
  var loadedModelId = "";
  var loadedModelLoading = false;
  var abortGenerate = false;
  var cancelLoad = false;
  var activeGeneration = null;
  async function loadLib() {
    if (!libPromise) {
      libPromise = (async () => {
        let lastErr = null;
        for (const url of WEBLLM_URLS) {
          try {
            const mod = await import(
              /* @vite-ignore */
              url
            );
            if (mod && (mod.CreateMLCEngine || mod.CreateWebGPUEngine)) return mod;
          } catch (err) {
            lastErr = err;
          }
        }
        libPromise = null;
        throw lastErr || new Error("Could not load the WebLLM runtime from the CDN.");
      })();
    }
    return libPromise;
  }
  function buildAppConfig(lib) {
    const base = lib.prebuiltAppConfig || {};
    return { ...base, cacheBackend: "cache" };
  }
  function detectDeviceLost(message, err) {
    const text = `${message} ${String(err?.name || "")}`;
    return /device.*lost|gpudevice|device_lost|device is lost|invalid adapter/i.test(text);
  }
  async function inspectWebLlmCache(modelId) {
    const urls = [];
    let bytes = 0;
    let count = 0;
    if (typeof caches === "undefined") return { urls, bytes, count };
    const slug = modelId.split("/").pop()?.toLowerCase() || modelId.toLowerCase();
    try {
      for (const key of await caches.keys()) {
        if (!/webllm|mlc/i.test(key)) continue;
        const cache = await caches.open(key);
        const reqs = await cache.keys();
        for (const req of reqs) {
          const u = String(req.url || "");
          if (!u.toLowerCase().includes(slug)) continue;
          count += 1;
          if (urls.length < 64) urls.push(u);
          try {
            const res = await cache.match(req);
            if (res) {
              const len = Number(res.headers.get("content-length"));
              if (Number.isFinite(len) && len > 0) bytes += len;
              else bytes += (await res.clone().blob()).size;
            }
          } catch {
          }
        }
      }
    } catch {
    }
    return { urls, bytes, count };
  }
  async function ensureBackendLoaded(lib, wasCached, preBytes) {
    const Create = lib.CreateMLCEngine || lib.CreateWebGPUEngine;
    if (typeof Create !== "function") throw new Error("WebLLM engine constructor is unavailable.");
    appConfig = buildAppConfig(lib);
    loadedModelLoading = true;
    let gpuStartAt = 0;
    let verifyingEmitted = false;
    try {
      const created = await Create(loadedModelId, {
        appConfig,
        initProgressCallback: (report) => {
          if (cancelLoad) return;
          const pct = Math.min(99, Math.max(0, Math.round((Number(report && report.progress) || 0) * 100)));
          const text = String(report && report.text || "");
          const isGpuInit = /compil|shader|gpu|finish\s*loading|init/i.test(text);
          const isCachePhase = wasCached || /from cache|cached|loading model/i.test(text);
          if (isGpuInit) {
            if (!gpuStartAt) {
              gpuStartAt = Date.now();
              if (!wasCached && !verifyingEmitted) {
                verifyingEmitted = true;
                post({ type: "STATUS", status: "thinking", stage: "Verifying files\u2026", stageKind: "verifying", loadState: "VERIFYING" });
              }
            }
            if (pct > 0 && pct < 100) {
              post({
                type: "PROGRESS",
                percent: pct,
                loadedMB: 0,
                totalMB: 0,
                networkBytes: 0,
                cacheBytes: preBytes,
                isCachedRead: true,
                loadState: "INITIALIZING_GPU",
                file: text
              });
            }
            post({
              type: "STATUS",
              status: "thinking",
              stage: text.slice(0, 90) || "Initializing GPU\u2026",
              stageKind: "initializing_gpu",
              loadState: "INITIALIZING_GPU"
            });
            return;
          }
          if (isCachePhase) {
            if (pct > 0 && pct < 100) {
              post({
                type: "PROGRESS",
                percent: pct,
                loadedMB: +(preBytes > 0 ? preBytes * (pct / 100) / 1048576 : 0).toFixed(1),
                totalMB: +(preBytes > 0 ? preBytes / 1048576 : 0).toFixed(1),
                networkBytes: 0,
                cacheBytes: Math.round(preBytes * (pct / 100)),
                isCachedRead: true,
                loadState: "LOADING_FROM_CACHE",
                file: text
              });
            }
            post({
              type: "STATUS",
              status: "thinking",
              stage: "Loading cached model\u2026",
              stageKind: "loading_cache",
              loadState: "LOADING_FROM_CACHE"
            });
            return;
          }
          if (/download|fetch|param/i.test(text)) {
            if (pct > 0 && pct < 100) {
              post({
                type: "PROGRESS",
                percent: pct,
                loadedMB: 0,
                totalMB: 0,
                isCachedRead: false,
                loadState: "DOWNLOADING",
                file: text
              });
            }
            post({
              type: "STATUS",
              status: "downloading",
              stage: text.slice(0, 90) || "Downloading model weights\u2026",
              stageKind: "downloading",
              loadState: "DOWNLOADING"
            });
            return;
          }
          post({
            type: "STATUS",
            status: "thinking",
            stage: text.slice(0, 90) || "Initializing GPU\u2026",
            stageKind: "initializing_gpu",
            loadState: "INITIALIZING_GPU"
          });
        }
      });
      if (cancelLoad) {
        try {
          if (typeof created.unload === "function") await created.unload();
        } catch {
        }
        throw Object.assign(new Error("cancelled"), { code: "stopped" });
      }
      engine = created;
      const gpuInitDurationMs = gpuStartAt ? Math.max(0, Date.now() - gpuStartAt) : 0;
      return { gpuInitDurationMs };
    } catch (err) {
      engine = null;
      throw err;
    } finally {
      loadedModelLoading = false;
    }
  }
  async function handleLoad(req) {
    cancelLoad = false;
    const startedAt = Date.now();
    if (engine && loadedModelId === req.modelId && !loadedModelLoading) {
      const info = await inspectWebLlmCache(loadedModelId);
      post({
        type: "READY",
        requestId: req.requestId,
        modelId: loadedModelId,
        backend: "webllm",
        device: "webllm \xB7 webgpu",
        cacheHit: true,
        cacheBackend: "cache",
        artifactUrls: info.urls,
        cachedArtifactCount: info.count,
        networkBytes: 0,
        cacheBytes: info.bytes,
        initDurationMs: 0,
        gpuInitDurationMs: 0
      });
      return;
    }
    if (engine) {
      try {
        if (typeof engine.unload === "function") await engine.unload();
      } catch {
      }
      engine = null;
      loadedModelId = "";
    }
    try {
      post({
        type: "STATUS",
        requestId: req.requestId,
        status: "thinking",
        stage: "Checking storage\u2026",
        stageKind: "checking_cache",
        loadState: "CHECKING_CACHE"
      });
      const lib = await loadLib();
      const useConfig = buildAppConfig(lib);
      let cached = false;
      try {
        if (typeof lib.hasModelInCache === "function") cached = await lib.hasModelInCache(req.modelId, useConfig);
      } catch {
      }
      const preInfo = await inspectWebLlmCache(req.modelId);
      loadedModelId = req.modelId;
      if (cached) {
        post({
          type: "STATUS",
          requestId: req.requestId,
          status: "thinking",
          stage: "Cached model found. Loading cached model\u2026",
          stageKind: "loading_cache",
          loadState: "LOADING_FROM_CACHE"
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
      const { gpuInitDurationMs } = await ensureBackendLoaded(lib, cached, preInfo.bytes);
      const postInfo = await inspectWebLlmCache(req.modelId);
      const networkBytes = cached ? 0 : Math.max(0, postInfo.bytes - preInfo.bytes);
      const initDurationMs = Math.max(0, Date.now() - startedAt);
      post({
        type: "PROGRESS",
        requestId: req.requestId,
        percent: 100,
        loadedMB: +(postInfo.bytes / 1048576).toFixed(1),
        totalMB: +(postInfo.bytes / 1048576).toFixed(1),
        networkBytes,
        cacheBytes: cached ? postInfo.bytes : preInfo.bytes,
        isCachedRead: cached,
        loadState: "READY"
      });
      post({
        type: "READY",
        requestId: req.requestId,
        modelId: loadedModelId,
        backend: "webllm",
        device: "webllm \xB7 webgpu",
        cacheHit: cached,
        cacheBackend: "cache",
        artifactUrls: postInfo.urls,
        cachedArtifactCount: postInfo.count,
        networkBytes,
        cacheBytes: cached ? postInfo.bytes : preInfo.bytes,
        initDurationMs,
        gpuInitDurationMs
      });
    } catch (err) {
      const message = String(err?.message || err || "WebLLM could not start.");
      const code = err?.code || (detectDeviceLost(message, err) ? "device_lost" : errorCodeFromMessage(message));
      loadedModelId = "";
      engine = null;
      post({ type: "ERROR", requestId: req.requestId, code, message });
    }
  }
  async function handleGenerate(req) {
    if (!engine) {
      post({ type: "ERROR", requestId: req.requestId, code: "load", message: "The model is not loaded. Load it first." });
      return;
    }
    abortGenerate = false;
    activeGeneration = req.requestId;
    const maxTokens = Math.max(16, Math.min(4096, Number(req.maxTokens) || 512));
    const temperature = Number(req.temperature);
    const doSample = !!req.doSample && Number.isFinite(temperature) && temperature > 0.05;
    const tools = Array.isArray(req.tools) ? req.tools : [];
    const nativeTools = tools.filter((t) => Boolean(t && t.function && t.function.name));
    const toolAcc = /* @__PURE__ */ new Map();
    let raw = "";
    let sentLen = 0;
    try {
      const createOpts = {
        messages: req.messages,
        stream: true,
        max_tokens: maxTokens,
        temperature: doSample ? Math.min(1.2, Math.max(0.05, temperature)) : 0,
        top_p: doSample ? 0.92 : 1,
        frequency_penalty: 0.12,
        extra_body: { enable_thinking: false }
      };
      if (nativeTools.length) {
        createOpts.tools = nativeTools;
        createOpts.tool_choice = "auto";
      }
      post({ type: "STATUS", requestId: req.requestId, status: "thinking", stage: "Thinking\u2026", device: "webllm \xB7 webgpu" });
      const stream = await engine.chat.completions.create(createOpts);
      let firstToken = true;
      for await (const chunk of stream) {
        if (abortGenerate) break;
        const choice = chunk.choices?.[0];
        const delta = choice && choice.delta ? choice.delta : {};
        const piece = typeof delta.content === "string" ? delta.content : "";
        if (piece) {
          if (firstToken) {
            firstToken = false;
            post({ type: "STATUS", requestId: req.requestId, status: "writing", device: "webllm \xB7 webgpu" });
          }
          raw += piece;
          if (raw.length > sentLen) {
            const out = raw.slice(sentLen);
            sentLen = raw.length;
            post({ type: "CHUNK", requestId: req.requestId, text: out });
          }
        }
        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const index = typeof tc.index === "number" ? tc.index : toolAcc.size;
            const existing = toolAcc.get(index) || {
              id: tc.id || `call_${index}_${Date.now().toString(36)}`,
              type: "function",
              function: { name: "", arguments: "" }
            };
            if (tc.id) existing.id = tc.id;
            if (tc.function && tc.function.name) existing.function.name += tc.function.name;
            if (tc.function && typeof tc.function.arguments === "string") existing.function.arguments += tc.function.arguments;
            toolAcc.set(index, existing);
          }
        }
      }
    } catch (err) {
      const message = String(err?.message || err || "The model did not finish.");
      const code = detectDeviceLost(message, err) ? "device_lost" : errorCodeFromMessage(message);
      activeGeneration = null;
      post({ type: "ERROR", requestId: req.requestId, code, message });
      return;
    }
    if (abortGenerate) {
      try {
        if (engine && typeof engine.interruptGenerate === "function") engine.interruptGenerate();
      } catch {
      }
    }
    const toolCalls = Array.from(toolAcc.values()).filter((c) => c.function.name);
    activeGeneration = null;
    post({
      type: "DONE",
      requestId: req.requestId,
      text: raw,
      toolCalls: toolCalls.length ? toolCalls : void 0,
      stopped: abortGenerate || void 0
    });
  }
  async function handleUnload(req) {
    abortGenerate = true;
    cancelLoad = true;
    try {
      if (engine && typeof engine.interruptGenerate === "function") engine.interruptGenerate();
    } catch {
    }
    try {
      if (engine) {
        if (typeof engine.unload === "function") await engine.unload();
        else if (typeof engine.resetChat === "function") await engine.resetChat();
      }
    } catch {
    }
    engine = null;
    loadedModelId = "";
    post({ type: "UNLOADED", requestId: req.requestId });
  }
  async function handleDeleteCache(req) {
    try {
      if (engine && loadedModelId === req.modelId) {
        try {
          if (typeof engine.unload === "function") await engine.unload();
        } catch {
        }
        engine = null;
        loadedModelId = "";
      }
      let lib = null;
      try {
        lib = await loadLib();
      } catch {
        lib = null;
      }
      if (lib && typeof lib.deleteModelAllInfoInCache === "function") {
        await lib.deleteModelAllInfoInCache(req.modelId, buildAppConfig(lib));
      }
      if (typeof caches !== "undefined") {
        const slug = req.modelId.split("/").pop()?.toLowerCase() || req.modelId.toLowerCase();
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
      post({ type: "UNLOADED", requestId: req.requestId });
    } catch (err) {
      post({ type: "ERROR", requestId: req.requestId, code: "delete", message: String(err?.message || err) });
    }
  }
  async function handleCacheInfo(req) {
    let cached = false;
    try {
      const lib = await loadLib();
      if (typeof lib.hasModelInCache === "function") cached = await lib.hasModelInCache(req.modelId, buildAppConfig(lib));
    } catch {
    }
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
        if (activeGeneration) {
          post({ type: "ERROR", requestId: data.requestId, code: "busy", message: "This worker is already generating." });
        } else {
          void handleGenerate(data);
        }
        break;
      case "STOP":
        abortGenerate = true;
        try {
          if (engine && typeof engine.interruptGenerate === "function") engine.interruptGenerate();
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
