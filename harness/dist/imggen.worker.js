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

  // harness/src/workers/imggen.worker.ts
  var TRANSFORMERS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5/dist/transformers.min.js";
  var scope = self;
  function post(event) {
    scope.postMessage(event);
  }
  var libPromise = null;
  var pipe = null;
  var loadedModelId = "";
  var loadedDevice = "";
  var cancelLoad = false;
  var abortTask = false;
  async function loadLib() {
    if (!libPromise) {
      libPromise = import(
        /* @vite-ignore */
        TRANSFORMERS_URL
      );
      libPromise.catch(() => {
        libPromise = null;
      });
    }
    return libPromise;
  }
  async function detectWebGpu() {
    try {
      const gpu = navigator.gpu;
      if (gpu && typeof gpu.requestAdapter === "function") return Boolean(await gpu.requestAdapter());
    } catch {
    }
    return false;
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
          return u.includes(slug) && (u.includes(".onnx") || u.includes("/onnx/") || u.includes("model") || u.includes("config.json"));
        })) return true;
      }
    } catch {
    }
    return false;
  }
  var fileProgress = /* @__PURE__ */ new Map();
  var cachedLoad = false;
  function handleProgress(info) {
    if (!info || cancelLoad || cachedLoad) return;
    if (info.status === "progress" && info.file) {
      const loaded = Number(info.loaded) || 0;
      const total = Number(info.total) || 0;
      fileProgress.set(info.file, { loaded, total });
      let l = 0;
      let t = 0;
      fileProgress.forEach((e) => {
        l += e.loaded;
        t += e.total;
      });
      const percent = t > 0 ? Math.min(99, Math.round(l / t * 100)) : 0;
      post({ type: "PROGRESS", percent, loadedMB: +(l / 1048576).toFixed(1), totalMB: +(t / 1048576).toFixed(1), file: info.file });
    }
  }
  async function disposePipe() {
    if (pipe) {
      try {
        if (typeof pipe.dispose === "function") await pipe.dispose();
      } catch {
      }
      pipe = null;
    }
    loadedModelId = "";
    loadedDevice = "";
  }
  async function handleLoad(req) {
    cancelLoad = false;
    if (pipe && loadedModelId === req.modelId) {
      post({ type: "READY", requestId: req.requestId, modelId: loadedModelId, backend: "onnx", device: loadedDevice });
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
      post({ type: "ERROR", requestId: req.requestId, code: "webgpu", message: "Image generation needs WebGPU. This browser or device does not offer it." });
      return;
    }
    const cached = await isModelCached(req.modelId);
    cachedLoad = cached;
    post({
      type: "STATUS",
      requestId: req.requestId,
      status: cached ? "thinking" : "downloading",
      stage: cached ? "Waking cached image model from disk\u2026" : "Downloading the image model once (about 2.1 GB)\u2026",
      stageKind: cached ? "initializing" : "downloading"
    });
    try {
      fileProgress.clear();
      post({
        type: "STATUS",
        requestId: req.requestId,
        status: cached ? "thinking" : "downloading",
        stage: `${cached ? "Loading cached weights" : "Downloading weights"} (WebGPU \xB7 fp16)\u2026`,
        stageKind: cached ? "initializing" : "downloading"
      });
      const created = await lib.pipeline("text-to-image", req.modelId, {
        device: "webgpu",
        dtype: "fp16",
        progress_callback: handleProgress
      });
      if (cancelLoad) {
        try {
          if (typeof created.dispose === "function") await created.dispose();
        } catch {
        }
        post({ type: "ERROR", requestId: req.requestId, code: "stopped", message: "cancelled" });
        return;
      }
      pipe = created;
      loadedModelId = req.modelId;
      loadedDevice = "imggen \xB7 onnx \xB7 webgpu \xB7 fp16";
      post({ type: "PROGRESS", requestId: req.requestId, percent: 100, loadedMB: 0, totalMB: 0 });
      post({ type: "READY", requestId: req.requestId, modelId: loadedModelId, backend: "onnx", device: loadedDevice });
    } catch (err) {
      const message = String(err?.message || err || "The image model could not start.");
      post({ type: "ERROR", requestId: req.requestId, code: errorCodeFromMessage(message), message });
    }
  }
  async function blobToDataUrl(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    const step = 32768;
    for (let i = 0; i < bytes.length; i += step) {
      binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + step)));
    }
    return `data:${blob.type || "image/png"};base64,${btoa(binary)}`;
  }
  async function handleTask(req) {
    if (!pipe) {
      post({ type: "ERROR", requestId: req.requestId, code: "load", message: "The image model is not loaded. Load it first." });
      return;
    }
    abortTask = false;
    const payload = req.payload || {};
    const prompt = String(payload.prompt || "").trim();
    if (prompt.length < 3) {
      post({ type: "ERROR", requestId: req.requestId, code: "input", message: "Type a prompt for the image." });
      return;
    }
    const steps = Math.max(1, Math.min(8, Math.round(Number(payload.steps) || 2)));
    const width = Math.max(256, Math.min(1024, Math.round((Number(payload.width) || 512) / 8) * 8));
    const height = Math.max(256, Math.min(1024, Math.round((Number(payload.height) || 512) / 8) * 8));
    const timeoutMs = Number(payload.timeoutMs) || 24e4;
    post({ type: "STATUS", requestId: req.requestId, status: "thinking", stage: `Generating ${width}\xD7${height} on WebGPU (${steps} step${steps === 1 ? "" : "s"})\u2026`, device: loadedDevice });
    const timer = setTimeout(() => {
      abortTask = true;
    }, timeoutMs);
    try {
      const output = await pipe(prompt, {
        num_inference_steps: steps,
        guidance_scale: 0,
        width,
        height
      });
      if (abortTask) {
        post({ type: "ERROR", requestId: req.requestId, code: "timeout", message: "Image generation took too long and was cancelled." });
        return;
      }
      let raw = Array.isArray(output) ? output[0] : output;
      if (raw && typeof raw === "object" && Array.isArray(raw.images)) {
        raw = raw.images[0];
      }
      let blob;
      if (raw && typeof raw.toBlob === "function") {
        blob = await raw.toBlob("image/png");
      } else if (raw instanceof Blob) {
        blob = raw;
      } else {
        throw new Error("The image model returned an unexpected image format.");
      }
      const dataUrl = await blobToDataUrl(blob);
      post({
        type: "IMAGE_RESULT",
        requestId: req.requestId,
        result: {
          dataUrl,
          mime: blob.type || "image/png",
          bytes: blob.size,
          width: raw.width || width,
          height: raw.height || height,
          steps,
          prompt
        }
      });
    } catch (err) {
      const message = String(err?.message || err || "Image generation failed.");
      post({ type: "ERROR", requestId: req.requestId, code: errorCodeFromMessage(message), message });
    } finally {
      clearTimeout(timer);
    }
  }
  async function handleUnload(req) {
    abortTask = true;
    cancelLoad = true;
    await disposePipe();
    post({ type: "UNLOADED", requestId: req.requestId });
  }
  async function handleDeleteCache(req) {
    try {
      const slug = req.modelId.split("/").pop()?.toLowerCase() || req.modelId.toLowerCase();
      if (typeof caches !== "undefined") {
        for (const key of await caches.keys()) {
          const cache = await caches.open(key);
          for (const r of await cache.keys()) {
            const u = String(r.url || "").toLowerCase();
            if (u.includes(slug) && (u.includes(".onnx") || u.includes("/onnx/") || u.includes("model") || u.includes("config.json"))) await cache.delete(r);
          }
        }
      }
      post({ type: "UNLOADED", requestId: req.requestId });
    } catch (err) {
      post({ type: "ERROR", requestId: req.requestId, code: "delete", message: String(err?.message || err) });
    }
  }
  scope.onmessage = (event) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    switch (data.type) {
      case "LOAD":
        void handleLoad(data);
        break;
      case "TASK":
        void handleTask(data);
        break;
      case "STOP":
        abortTask = true;
        cancelLoad = true;
        break;
      case "UNLOAD":
        void handleUnload(data);
        break;
      case "DELETE_CACHE":
        void handleDeleteCache(data);
        break;
      case "CACHE_INFO":
        post({ type: "CACHE_INFO", requestId: data.requestId, modelId: data.modelId, cached: false });
        break;
      case "PING":
        post({ type: "STATUS", requestId: data.requestId, status: "idle", stage: "pong" });
        break;
      default:
        break;
    }
  };
})();
