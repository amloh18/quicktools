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

  // harness/src/workers/voice.worker.ts
  var VOICE_CACHE_NAME = "quiktools-voice-v1";
  var FALLBACK_FILES = ["config.json", "vocab.txt", "encoder-model.int8.onnx", "decoder-model.int8.onnx"];
  var scope = self;
  function post(event) {
    scope.postMessage(event);
  }
  var loadedModelId = "";
  var cancelLoad = false;
  async function resolveModelFiles(modelId) {
    try {
      const res = await fetch(`https://huggingface.co/api/models/${modelId}/tree/main`);
      if (res.ok) {
        const entries = await res.json();
        if (Array.isArray(entries)) {
          const files = entries.filter((e) => e && e.type === "file" && typeof e.path === "string");
          const hasInt8 = files.some((f) => /\.int8\.onnx$/i.test(f.path || ""));
          const picked = files.filter((f) => {
            const p = f.path || "";
            if (/\.(json|txt)$/i.test(p) && /(config|vocab|tokenizer)/i.test(p)) return true;
            if (hasInt8) return /\.int8\.onnx$/i.test(p);
            return /\.onnx$/i.test(p);
          });
          if (picked.length) return picked.map((f) => ({ path: f.path, size: Number(f.size) || 0 }));
        }
      }
    } catch {
    }
    return FALLBACK_FILES.map((path) => ({ path, size: 0 }));
  }
  async function isVoiceCached(modelId) {
    const slug = modelId.split("/").pop()?.toLowerCase() || modelId.toLowerCase();
    try {
      if (typeof caches === "undefined") return false;
      for (const key of await caches.keys()) {
        const cache = await caches.open(key);
        for (const r of await cache.keys()) {
          const u = String(r.url || "").toLowerCase();
          if (u.includes(slug) && u.includes(".onnx")) return true;
        }
      }
    } catch {
    }
    return false;
  }
  async function handleLoad(req) {
    cancelLoad = false;
    if (loadedModelId === req.modelId) {
      post({ type: "READY", requestId: req.requestId, modelId: loadedModelId, backend: "onnx", device: "voice \xB7 onnx \xB7 wasm" });
      return;
    }
    try {
      const cachedAlready = await isVoiceCached(req.modelId);
      if (cachedAlready) {
        post({ type: "STATUS", requestId: req.requestId, status: "thinking", stage: "Waking cached voice model from disk\u2026", stageKind: "initializing" });
        loadedModelId = req.modelId;
        post({ type: "PROGRESS", requestId: req.requestId, percent: 100, loadedMB: 0, totalMB: 0 });
        post({ type: "READY", requestId: req.requestId, modelId: loadedModelId, backend: "onnx", device: "voice \xB7 onnx \xB7 wasm" });
        return;
      }
      post({ type: "STATUS", requestId: req.requestId, status: "downloading", stage: "Preparing voice model download\u2026", stageKind: "downloading" });
      const files = await resolveModelFiles(req.modelId);
      if (cancelLoad) {
        post({ type: "ERROR", requestId: req.requestId, code: "stopped", message: "cancelled" });
        return;
      }
      const totalBytes = files.reduce((sum, f) => sum + (f.size || 0), 0);
      let loadedTotal = 0;
      const cache = typeof caches !== "undefined" ? await caches.open(VOICE_CACHE_NAME) : null;
      for (const file of files) {
        if (cancelLoad) {
          post({ type: "ERROR", requestId: req.requestId, code: "stopped", message: "cancelled" });
          return;
        }
        const url = `https://huggingface.co/${req.modelId}/resolve/main/${file.path}`;
        const existing = cache ? await cache.match(url) : null;
        if (existing) {
          loadedTotal += file.size || 0;
          continue;
        }
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Failed to fetch ${file.path} (HTTP ${res.status})`);
        const contentLen = Number(res.headers.get("content-length")) || file.size || 0;
        const denom = totalBytes > 0 ? totalBytes : Math.max(contentLen, 1);
        if (res.body && typeof res.body.getReader === "function") {
          const reader = res.body.getReader();
          const chunks = [];
          let fileLoaded = 0;
          while (true) {
            if (cancelLoad) {
              try {
                await reader.cancel();
              } catch {
              }
              post({ type: "ERROR", requestId: req.requestId, code: "stopped", message: "cancelled" });
              return;
            }
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              chunks.push(value);
              fileLoaded += value.byteLength;
              const curLoaded = loadedTotal + fileLoaded;
              const pct = Math.min(99, Math.round(curLoaded / Math.max(denom, curLoaded) * 100));
              post({
                type: "PROGRESS",
                requestId: req.requestId,
                percent: pct,
                loadedMB: +(curLoaded / 1048576).toFixed(1),
                totalMB: +(Math.max(denom, curLoaded) / 1048576).toFixed(1),
                file: file.path
              });
            }
          }
          loadedTotal += fileLoaded;
          if (cache) {
            const blob = new Blob(chunks, { type: res.headers.get("content-type") || "application/octet-stream" });
            await cache.put(url, new Response(blob, { status: 200, headers: { "Content-Type": blob.type } }));
          }
        } else {
          const blob = await res.blob();
          loadedTotal += blob.size;
          if (cache) await cache.put(url, new Response(blob, { status: 200, headers: { "Content-Type": blob.type } }));
        }
      }
      loadedModelId = req.modelId;
      post({ type: "PROGRESS", requestId: req.requestId, percent: 100, loadedMB: +(loadedTotal / 1048576).toFixed(1), totalMB: +(loadedTotal / 1048576).toFixed(1) });
      post({ type: "READY", requestId: req.requestId, modelId: loadedModelId, backend: "onnx", device: "voice \xB7 onnx \xB7 wasm" });
    } catch (err) {
      const message = String(err?.message || err || "Could not download the voice model.");
      post({ type: "ERROR", requestId: req.requestId, code: errorCodeFromMessage(message), message });
    }
  }
  async function handleUnload(req) {
    cancelLoad = true;
    loadedModelId = "";
    post({ type: "UNLOADED", requestId: req.requestId });
  }
  async function handleDeleteCache(req) {
    const slug = req.modelId.split("/").pop()?.toLowerCase() || req.modelId.toLowerCase();
    try {
      if (typeof caches !== "undefined") {
        for (const key of await caches.keys()) {
          const cache = await caches.open(key);
          for (const r of await cache.keys()) {
            const u = String(r.url || "").toLowerCase();
            if (u.includes(slug)) await cache.delete(r);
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
      case "STOP":
        cancelLoad = true;
        break;
      case "UNLOAD":
        void handleUnload(data);
        break;
      case "DELETE_CACHE":
        void handleDeleteCache(data);
        break;
    }
  };
})();
