import test from 'node:test';
import assert from 'node:assert/strict';

import * as h from '../dist/harness.test.mjs';

function makeMemoryCacheStorage() {
  const stores = new Map();
  const makeCache = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const map = stores.get(name);
    return {
      async keys() {
        return Array.from(map.keys()).map((url) => ({ url }));
      },
      async match(req) {
        const u = typeof req === 'string' ? req : String(req?.url || '');
        return map.get(u) || undefined;
      },
      async put(req, res) {
        const u = typeof req === 'string' ? req : String(req?.url || '');
        map.set(u, res);
      },
      async delete(req) {
        const u = typeof req === 'string' ? req : String(req?.url || '');
        return map.delete(u);
      },
    };
  };
  return {
    stores,
    caches: {
      async keys() { return Array.from(stores.keys()); },
      async open(name) { return makeCache(name); },
      async delete(name) { return stores.delete(name); },
    },
  };
}

function fakeResponse(byteLength, status = 200) {
  const bytes = new Uint8Array(Math.min(byteLength, 2048));
  return {
    status,
    headers: new Map([['content-length', String(byteLength)]]),
    clone() { return this; },
    async blob() { return { size: byteLength }; },
    async arrayBuffer() { return bytes.buffer; },
  };
}

function installFakeWorkerClass(modeState) {
  const prevWorker = globalThis.Worker;
  const spawned = [];
  class FakeWorker {
    constructor(url) {
      this.url = url;
      this.onmessage = null;
      this.onerror = null;
      this.onmessageerror = null;
      this.terminated = false;
      spawned.push(this);
    }
    postMessage(msg) {
      queueMicrotask(async () => {
        if (this.terminated) return;
        if (msg.type === 'LOAD') {
          const isCachedBefore = await modeState.onLoadCheck(msg.modelId);
          if (!isCachedBefore) {
            if (modeState.failWithQuota) {
              this.onmessage?.({ data: { type: 'ERROR', requestId: msg.requestId, code: 'quota', message: 'QuotaExceededError: Storage full' } });
              return;
            }
            // Populate Cache Storage on first download
            const cache = await globalThis.caches.open('transformers-cache');
            const weightUrl = `https://huggingface.co/${msg.modelId}/resolve/main/onnx/model_q4f16.onnx_data`;
            await cache.put(weightUrl, fakeResponse(410 * 1024 * 1024));
            this.onmessage?.({ data: { type: 'PROGRESS', percent: 50, loadedMB: 205, totalMB: 410, networkBytes: 205 * 1024 * 1024, cacheBytes: 0, isCachedRead: false, loadState: 'DOWNLOADING', file: 'onnx/model_q4f16.onnx_data' } });
            this.onmessage?.({
              type: 'READY',
              data: undefined,
            });
            this.onmessage?.({
              data: {
                type: 'READY',
                requestId: msg.requestId,
                modelId: msg.modelId,
                backend: 'onnx',
                device: 'onnx · webgpu · q4f16',
                cacheHit: false,
                cacheBackend: 'cache',
                artifactUrls: [weightUrl],
                cachedArtifactCount: 1,
                networkBytes: 410 * 1024 * 1024,
                cacheBytes: 0,
                initDurationMs: 1200,
                gpuInitDurationMs: 150,
              },
            });
          } else {
            // Simulate cached read progress + WebLLM-like "Fetching param cache" stage
            const weightUrl = `https://huggingface.co/${msg.modelId}/resolve/main/onnx/model_q4f16.onnx_data`;
            this.onmessage?.({ data: { type: 'STATUS', requestId: msg.requestId, status: 'thinking', stage: 'Loading cached model…', stageKind: 'loading_cache', loadState: 'LOADING_FROM_CACHE' } });
            this.onmessage?.({ data: { type: 'PROGRESS', percent: 55, loadedMB: 225, totalMB: 410, networkBytes: 0, cacheBytes: 225 * 1024 * 1024, isCachedRead: true, loadState: 'LOADING_FROM_CACHE', file: 'Fetching param cache [55%]' } });
            this.onmessage?.({ data: { type: 'STATUS', requestId: msg.requestId, status: 'thinking', stage: 'Initializing GPU…', stageKind: 'initializing_gpu', loadState: 'INITIALIZING_GPU' } });
            this.onmessage?.({
              data: {
                type: 'READY',
                requestId: msg.requestId,
                modelId: msg.modelId,
                backend: 'onnx',
                device: 'onnx · webgpu · q4f16',
                cacheHit: true,
                cacheBackend: 'cache',
                artifactUrls: [weightUrl],
                cachedArtifactCount: 1,
                networkBytes: 0,
                cacheBytes: 410 * 1024 * 1024,
                initDurationMs: 180,
                gpuInitDurationMs: 95,
              },
            });
          }
        } else if (msg.type === 'UNLOAD') {
          this.onmessage?.({ data: { type: 'UNLOADED', requestId: msg.requestId } });
        } else if (msg.type === 'DELETE_CACHE') {
          this.onmessage?.({ data: { type: 'UNLOADED', requestId: msg.requestId } });
        }
      });
    }
    terminate() { this.terminated = true; }
  }
  globalThis.Worker = FakeWorker;
  return {
    spawned,
    restore() { globalThis.Worker = prevWorker; },
  };
}

test('Caching lifecycle: first download vs cached reload distinguishes states, bytes, and diagnostics', async () => {
  const mem = makeMemoryCacheStorage();
  const prevCaches = globalThis.caches;
  const prevStorage = globalThis.navigator?.storage;
  globalThis.caches = mem.caches;
  let persistCalls = 0;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      hardwareConcurrency: 8,
      deviceMemory: 8,
      storage: {
        async estimate() { return { quota: 10 * 1024 ** 3, usage: 100 * 1024 ** 2 }; },
        async persisted() { return persistCalls > 0; },
        async persist() { persistCalls += 1; return true; },
      },
    },
  });
  h.resetDeviceProbeCache();

  const workerHook = installFakeWorkerClass({
    async onLoadCheck(modelId) {
      const res = await h.verifyModelCache(modelId, undefined, { expectedDownloadBytes: 420 * 1024 * 1024 });
      return res.ok;
    },
  });

  try {
    const modelId = 'onnx-community/Qwen3-0.6B-ONNX';
    await h.deleteMeta(modelId);

    // 1. First visit: empty cache -> CHECKING_CACHE -> DOWNLOADING -> VERIFYING -> READY
    const scheduler1 = new h.QuiktoolsResourceScheduler({
      workerUrls: { llm: '/llm.js', onnx: '/onnx.js', vision: '/v.js', imggen: '/i.js' },
    });
    const firstStates = [];
    const firstProgress = [];
    await scheduler1.load('chat', {
      modelId,
      onStatus: (s) => firstStates.push(s.loadState || s.status),
      onProgress: (p) => firstProgress.push(p),
    });

    assert.ok(firstStates.includes('CHECKING_CACHE'));
    assert.ok(firstStates.includes('DOWNLOADING'));
    assert.ok(firstStates.includes('VERIFYING'));
    assert.equal(persistCalls, 1, 'persist() requested on explicit first download');
    assert.equal(firstProgress.some((p) => p.isCachedRead === false), true);
    const diag1 = scheduler1.getSlotDiagnostics('chat');
    assert.ok(diag1);
    assert.equal(diag1.cacheHit, false);
    assert.equal(diag1.persisted, true);
    assert.equal(diag1.cachedArtifactCount, 1);
    assert.ok(diag1.actualBytesDownloaded >= 400 * 1024 * 1024);
    assert.equal(diag1.loadState, 'READY');

    // 2. Navigation / re-calling load for same resident model reuses the existing worker
    const countBeforeNav = workerHook.spawned.length;
    await scheduler1.load('chat', { modelId });
    assert.equal(workerHook.spawned.length, countBeforeNav, 'must reuse active worker without spawning another');

    // 3. Reload / subsequent visit with fresh scheduler instance -> Cache Hit, ZERO network bytes, NEVER DOWNLOADING!
    const scheduler2 = new h.QuiktoolsResourceScheduler({
      workerUrls: { llm: '/llm.js', onnx: '/onnx.js', vision: '/v.js', imggen: '/i.js' },
    });
    const picked = await scheduler2.pickAutoLoadModel();
    assert.ok(picked && picked.modelId === modelId);

    const reloadStates = [];
    const reloadProgress = [];
    const legacyWorker = h.createLegacyChatWorker(scheduler2);
    const legacyEvents = [];
    legacyWorker.onmessage = (ev) => legacyEvents.push(ev.data);
    legacyWorker.postMessage({ type: 'load', modelId });
    await new Promise((r) => setTimeout(r, 30));

    assert.ok(legacyEvents.some((e) => e.type === 'status' && e.status === 'checking_cache'));
    assert.ok(legacyEvents.some((e) => e.type === 'status' && (e.status === 'cache_hit' || e.status === 'loading_cache')));
    assert.ok(legacyEvents.some((e) => e.type === 'status' && e.status === 'initializing_gpu'));
    assert.equal(legacyEvents.some((e) => e.type === 'status' && e.status === 'downloading'), false, 'cached reload must NEVER emit downloading status');
    assert.ok(legacyEvents.some((e) => e.type === 'progress' && e.isCachedRead === true));
    assert.ok(legacyEvents.some((e) => e.type === 'ready' && e.model === modelId));

    const diag2 = scheduler2.getSlotDiagnostics('chat');
    assert.ok(diag2);
    assert.equal(diag2.cacheHit, true);
    assert.equal(diag2.actualBytesDownloaded, 0);
    assert.ok(diag2.cachedBytesRead >= 400 * 1024 * 1024);

    // Also test direct runtime load for reload callbacks
    await scheduler2.offload('chat', 'test-reload');
    // Verify offload never deletes cache files!
    assert.equal(await scheduler2.isCached(modelId), true, 'offload must keep cached files on disk');

    await scheduler2.load('chat', {
      modelId,
      onStatus: (s) => reloadStates.push(s.loadState || s.status),
      onProgress: (p) => reloadProgress.push(p),
    });
    assert.ok(reloadStates.includes('CHECKING_CACHE'));
    assert.ok(reloadStates.includes('CACHE_HIT'));
    assert.ok(reloadStates.includes('LOADING_FROM_CACHE'));
    assert.ok(reloadStates.includes('INITIALIZING_GPU'));
    assert.equal(reloadStates.includes('DOWNLOADING'), false);
    assert.equal(reloadProgress.some((p) => p.isCachedRead === false), false);
    void firstProgress;

    // 4. Logout / session expiry does NOT delete cached model artifacts
    const memStore = new h.EphemeralMemoryStore('test-logout-guest');
    const prefs = new h.PrefsStore(memStore, 'user-123');
    prefs.set('modelId', modelId);
    prefs.clearView();
    await prefs.rebind(memStore, null);
    assert.equal(await scheduler2.isCached(modelId), true, 'logout must preserve cached weights');

    // 5. Explicit delete removes cached artifacts & metadata cleanly
    await scheduler1.offload('chat', 'test-cleanup');
    await scheduler2.deleteModel(modelId);
    assert.equal(await scheduler2.isCached(modelId), false);
    assert.equal((await h.listMeta()).some((m) => m.modelId === modelId), false);
  } finally {
    workerHook.restore();
    globalThis.caches = prevCaches;
    if (prevStorage) {
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { storage: prevStorage } });
    }
    h.resetDeviceProbeCache();
  }
});

test('Partial cache (e.g. 8.7 MB stub) is not falsely treated as fully cached or [On disk]', async () => {
  const mem = makeMemoryCacheStorage();
  const prevCaches = globalThis.caches;
  globalThis.caches = mem.caches;
  try {
    const cache = await globalThis.caches.open('transformers-cache');
    const modelId = 'onnx-community/Qwen3-0.6B-ONNX';
    // Only small onnx graph header + tokenizer (~8.7 MB), missing 410 MB .onnx_data weights
    await cache.put(`https://huggingface.co/${modelId}/resolve/main/onnx/model_q4f16.onnx`, fakeResponse(8 * 1024 * 1024));
    await cache.put(`https://huggingface.co/${modelId}/resolve/main/tokenizer.json`, fakeResponse(700 * 1024));

    const manifest = h.getManifest(modelId);
    const inv = await h.scanModelCaches([manifest]);
    assert.ok(inv.byModel[modelId]);
    assert.equal(inv.byModel[modelId].partial, true);

    const ver = await h.verifyModelCache(modelId, manifest.integrity, { expectedDownloadBytes: manifest.downloadBytes });
    assert.equal(ver.ok, false);
    assert.equal(ver.complete, false);

    const row = h.modelRowState(manifest, { [modelId]: inv.byModel[modelId].bytes }, [], { [modelId]: true });
    assert.equal(row.cached, false);
    assert.equal(row.partial, true);

    assert.equal(h.slotPillText([{ slot: 'chat', desiredModelId: modelId, loadedModelId: null, state: 'loading', loadState: 'LOADING_FROM_CACHE', percent: 45, stage: '', device: '', detail: '' }]).text, 'Loading cached 45%');
    assert.equal(h.slotPillText([{ slot: 'chat', desiredModelId: modelId, loadedModelId: null, state: 'loading', loadState: 'DOWNLOADING', percent: 28, stage: '', device: '', detail: '' }]).text, 'Downloading 28%');
  } finally {
    globalThis.caches = prevCaches;
  }
});

test('Insufficient storage, QuotaExceededError, denied persistence, evicted cache, and origin check', async () => {
  const mem = makeMemoryCacheStorage();
  const prevCaches = globalThis.caches;
  globalThis.caches = mem.caches;
  h.resetDeviceProbeCache();

  // Persistent storage denied + tight storage quota (only 200 MB free)
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      hardwareConcurrency: 8,
      deviceMemory: 8,
      storage: {
        async estimate() { return { quota: 500 * 1024 ** 2, usage: 300 * 1024 ** 2 }; },
        async persisted() { return false; },
        async persist() { return false; },
      },
    },
  });

  const notices = [];
  const scheduler = new h.QuiktoolsResourceScheduler({
    workerUrls: { llm: '/llm.js', onnx: '/onnx.js', vision: '/v.js', imggen: '/i.js' },
    onNotice: (msg, kind) => notices.push({ msg, kind }),
  });
  const modelId = 'onnx-community/Qwen3-0.6B-ONNX';

  const workerHook = installFakeWorkerClass({
    failWithQuota: true,
    async onLoadCheck() { return false; },
  });
  try {
    await assert.rejects(
      () => scheduler.load('chat', { modelId }),
      (err) => err && (err.code === 'quota' || err.code === 'compatibility') && /storage|free/i.test(err.message || ''),
    );
    const errDiag = scheduler.getSlotDiagnostics('chat');
    assert.equal(errDiag, null); // Quota check fails cleanly before spawning worker

    // Now simulate adequate estimate but worker encounters QuotaExceededError during download & persistence is denied
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        hardwareConcurrency: 8,
        deviceMemory: 8,
        storage: {
          async estimate() { return { quota: 10 * 1024 ** 3, usage: 100 * 1024 ** 2 }; },
          async persisted() { return false; },
          async persist() { return false; },
        },
      },
    });
    h.resetDeviceProbeCache();
    await assert.rejects(
      () => scheduler.load('chat', { modelId }),
      (err) => err && (err.code === 'quota' || err.code === 'compatibility') && /storage|free/i.test(err.message || ''),
    );
    assert.ok(notices.some((n) => n.kind === 'warn' && /persistent storage/i.test(n.msg)));
    const diagErr = scheduler.getSlotDiagnostics('chat');
    assert.ok(diagErr);
    assert.equal(diagErr.persisted, false);
    assert.equal(diagErr.loadState, 'ERROR');
    assert.match(diagErr.lastError || '', /QuotaExceededError/i);

    // Evicted cache reconciliation: write meta entry with nothing in Cache Storage -> reconcile detects eviction
    await h.putMeta({
      modelId,
      version: '1.0',
      runtime: 'transformers',
      bytes: 420 * 1024 ** 2,
      installedAt: new Date().toISOString(),
      lastUsedAt: new Date().toISOString(),
    });
    const rec = await scheduler.reconcileCaches();
    assert.equal(rec.evicted.some((e) => e.modelId === modelId), true);
    assert.equal(rec.installed.some((e) => e.modelId === modelId), false);

    // Origin consistency report
    const originInfo = h.checkOriginContext();
    assert.ok(typeof originInfo.origin === 'string');
    assert.ok(Array.isArray(originInfo.warnings));

    // Storage Health Manager & Onboarding State Machine
    h.resetOnboardingForTest();
    assert.equal(h.getOnboardingState(), 'NOT_SHOWN');
    const healthFresh = await h.checkStorageHealth(modelId);
    assert.equal(healthFresh.cacheStatus, 'missing');
    assert.equal(healthFresh.modelState, 'NOT_DOWNLOADED');
    assert.equal(healthFresh.shouldShowOnboarding, true);

    // If metadata says previously installed but Cache Storage is missing -> CACHE_MISS
    await h.putMeta({
      modelId,
      version: '1.0',
      runtime: 'transformers',
      bytes: 420 * 1024 ** 2,
      installedAt: new Date().toISOString(),
      lastUsedAt: new Date().toISOString(),
    });
    const healthMiss = await h.checkStorageHealth(modelId);
    assert.equal(healthMiss.cacheStatus, 'missing');
    assert.equal(healthMiss.modelState, 'CACHE_MISS');
    assert.equal(healthMiss.recoveryAction, 'download_full');
    await h.deleteMeta(modelId);

    h.setOnboardingState('DISMISSED');
    assert.equal(h.getOnboardingState(), 'DISMISSED');
    const healthAfterDismiss = await h.checkStorageHealth(modelId);
    assert.equal(healthAfterDismiss.shouldShowOnboarding, false, 'must not nag repeatedly after dismissal');

    const persistRes = await h.requestPersistenceOnDownload(modelId);
    assert.equal(persistRes.persisted, false);
    assert.equal(persistRes.quotaOk, true);

    // Delete + switch to another model works cleanly without leaving stale desiredModelId
    await scheduler.deleteModel(modelId);
    assert.equal(scheduler.getSlotState('chat').desiredModelId, null);
  } finally {
    workerHook.restore();
    globalThis.caches = prevCaches;
    h.resetDeviceProbeCache();
  }
});
