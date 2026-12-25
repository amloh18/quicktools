import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../dist/harness.test.mjs';

const WORKER_URLS = { llm: '/workers/llm.js', onnx: '/workers/onnx.js', vision: '/workers/vision.js', imggen: '/workers/imggen.js', voice: '/workers/voice.js' };

function installBrowserMocks() {
  const prev = {
    Worker: globalThis.Worker,
    navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
    caches: Object.getOwnPropertyDescriptor(globalThis, 'caches'),
  };
  const store = new Map();
  const cacheStorage = {
    async keys() { return []; },
    async open() {
      return {
        async keys() { return []; },
        async match() { return undefined; },
        async put() {},
        async delete() { return true; },
      };
    },
    async delete() { return true; },
    async has() { return false; },
    async match() { return undefined; },
  };
  Object.defineProperty(globalThis, 'caches', { value: cacheStorage, configurable: true, writable: true });
  const nav = {
    hardwareConcurrency: 16,
    deviceMemory: 16,
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    gpu: {
      requestAdapter: async () => ({
        features: { has: () => true },
        limits: { maxBufferSize: 2 * 1024 * 1024 * 1024 },
      }),
    },
    storage: {
      estimate: async () => ({ quota: 20 * 1024 ** 3, usage: 100 * 1024 ** 2 }),
      persist: async () => true,
      persisted: async () => true,
    },
  };
  Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true, writable: true });
  H.resetDeviceProbeCache();
  return {
    restore() {
      if (prev.Worker === undefined) delete globalThis.Worker; else globalThis.Worker = prev.Worker;
      if (prev.navigator) Object.defineProperty(globalThis, 'navigator', prev.navigator); else delete globalThis.navigator;
      if (prev.caches) Object.defineProperty(globalThis, 'caches', prev.caches); else delete globalThis.caches;
      H.resetDeviceProbeCache();
      store.clear();
    },
  };
}

/** Worker script with controllable behaviours per model. */
function installFakeWorkers(behaviour) {
  const queue = [];
  globalThis.Worker = class FakeWorker {
    constructor(url) {
      this.url = url;
      this.terminated = false;
      this.onmessage = null;
      this.onerror = null;
      this.onmessageerror = null;
      this.generations = 0;
      queue.push(this);
    }
    postMessage(msg) {
      queueMicrotask(() => {
        if (this.terminated) return;
        if (msg.type === 'LOAD') {
          if (behaviour.throwOnLoad?.(msg)) {
            this.onerror?.({ message: 'Worker failed to start.' });
            return;
          }
          this.workerModel = msg.modelId;
          this.onmessage?.({ data: { type: 'READY', requestId: msg.requestId, modelId: msg.modelId, backend: 'onnx', device: 'onnx · wasm', cacheHit: true, artifactUrls: [], cachedArtifactCount: 1, initDurationMs: 5 } });
        } else if (msg.type === 'GENERATE') {
          this.generations += 1;
          this.activeRequestId = msg.requestId;
          const action = behaviour.onGenerate?.(this, msg) || { text: 'OK' };
          if (action.crash) { this.onerror?.({ message: 'Worker crashed mid-generation' }); return; }
          if (action.error) { this.onmessage?.({ data: { type: 'ERROR', requestId: msg.requestId, message: action.error, code: action.code } }); return; }
          if (action.hang) return;
          this.onmessage?.({ data: { type: 'CHUNK', requestId: msg.requestId, text: action.text } });
          this.onmessage?.({ data: { type: 'DONE', requestId: msg.requestId, text: action.text, stopped: Boolean(action.stopped) } });
        } else if (msg.type === 'ABORT' || msg.type === 'STOP') {
          this.onmessage?.({ data: { type: 'DONE', requestId: msg.targetRequestId || this.activeRequestId || msg.requestId, text: 'partial', stopped: true } });
        } else if (msg.type === 'UNLOAD') {
          this.onmessage?.({ data: { type: 'UNLOADED', requestId: msg.requestId } });
        }
      });
    }
    terminate() { this.terminated = true; }
  };
  return queue;
}

test('scheduler recovers from a worker crash by reloading on the fallback model', async () => {
  const env = installBrowserMocks();
  const notices = [];
  const fallbackId = 'onnx-community/Qwen3-0.6B-ONNX';
  let crashed = false;
  const workers = installFakeWorkers({
    onGenerate(worker) {
      if (worker.workerModel !== fallbackId) {
        crashed = true;
        return { crash: true };
      }
      return { text: 'Recovered answer.' };
    },
  });
  try {
    const scheduler = new H.QuiktoolsResourceScheduler({ workerUrls: WORKER_URLS, onNotice: (message, kind) => notices.push({ message, kind }) });
    const modelId = 'onnx-community/Qwen2.5-1.5B-Instruct';
    const loaded = await scheduler.load('chat', { modelId });
    assert.equal(loaded.modelId, modelId);

    await assert.rejects(
      () => scheduler.generate('chat', { modelId, messages: [{ role: 'user', content: 'hello' }] }),
      (err) => { assert.equal(err.code, 'worker'); return true; },
      'the crashed generation fails once',
    );
    assert.equal(crashed, true);
    // Recovery reloads the fallback model in the background.
    let slot = scheduler.getSlotState('chat');
    for (let i = 0; i < 40 && slot.loadedModelId !== fallbackId; i++) {
      await new Promise((r) => setTimeout(r, 10));
      slot = scheduler.getSlotState('chat');
    }
    assert.equal(slot.loadedModelId, fallbackId, 'reloaded on the fallback model');
    assert.equal(slot.state, 'ready');
    assert.equal(workers.length >= 2, true, 'a fresh worker was spawned for the fallback');
    assert.ok(notices.some((n) => /Switched to/i.test(n.message)), 'user is told about the fallback switch');

    const res = await scheduler.generate('chat', { modelId: fallbackId, messages: [{ role: 'user', content: 'hello again' }] });
    assert.equal(res.text, 'Recovered answer.');
    assert.equal(res.stopped, false);
  } finally {
    env.restore();
  }
});

test('scheduler surfaces worker error codes and keeps the slot usable afterwards', async () => {
  const env = installBrowserMocks();
  let mode = 'error';
  installFakeWorkers({
    onGenerate() {
      if (mode === 'error') return { error: 'Out of memory while generating.', code: 'out_of_memory' };
      return { text: 'Second try worked.' };
    },
  });
  try {
    const scheduler = new H.QuiktoolsResourceScheduler({ workerUrls: WORKER_URLS });
    const modelId = 'onnx-community/Qwen3-0.6B-ONNX';
    await scheduler.load('chat', { modelId });
    await assert.rejects(
      () => scheduler.generate('chat', { modelId, messages: [{ role: 'user', content: 'hi' }] }),
      (err) => {
        assert.equal(err.code, 'out_of_memory');
        assert.match(String(err.message), /Out of memory|memory/i);
        return true;
      },
    );
    let slot = scheduler.getSlotState('chat');
    const recoverable = ['ready', 'recovering', 'failed'];
    assert.ok(recoverable.includes(slot.state), `unexpected state ${slot.state}`);
    if (slot.state !== 'recovering') {
      assert.match(String(slot.detail || slot.stage || ''), /Out of memory|memory/i);
    }
    mode = 'ok';
    for (let i = 0; i < 40 && scheduler.getSlotState('chat').state !== 'ready'; i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    const res = await scheduler.generate('chat', { modelId, messages: [{ role: 'user', content: 'hi again' }] });
    assert.equal(res.text, 'Second try worked.');
    slot = scheduler.getSlotState('chat');
    assert.equal(slot.state, 'ready');
  } finally {
    env.restore();
  }
});

test('scheduler rejects pre-aborted signals and stop() settles an in-flight generation as stopped', async () => {
  const env = installBrowserMocks();
  let hangMode = true;
  installFakeWorkers({ onGenerate: () => (hangMode ? { hang: true } : { text: 'Finished after stop.' }) });
  try {
    const scheduler = new H.QuiktoolsResourceScheduler({ workerUrls: WORKER_URLS });
    const modelId = 'onnx-community/Qwen3-0.6B-ONNX';
    await scheduler.load('chat', { modelId });

    const pre = new AbortController();
    pre.abort();
    await assert.rejects(() => scheduler.generate('chat', { modelId, messages: [{ role: 'user', content: 'x' }], signal: pre.signal }));

    const pending = scheduler.generate('chat', { modelId, messages: [{ role: 'user', content: 'long task' }] });
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(scheduler.getSlotState('chat').state, 'running');
    scheduler.stop('chat');
    const result = await pending;
    assert.equal(result.stopped, true);
    assert.equal(scheduler.getSlotState('chat').state, 'ready');

    hangMode = false;
    const after = await scheduler.generate('chat', { modelId, messages: [{ role: 'user', content: 'next' }] });
    assert.equal(after.text, 'Finished after stop.');
    assert.equal(after.stopped, false);
  } finally {
    env.restore();
  }
});

test('errorCodeFromMessage maps common failures to stable codes', () => {
  assert.equal(typeof H.errorCodeFromMessage, 'function');
  assert.equal(H.errorCodeFromMessage('QuotaExceededError: not enough space'), 'quota');
  assert.equal(H.errorCodeFromMessage('The operation was aborted'), 'stopped');
  assert.equal(H.errorCodeFromMessage('WebGPU out of memory'), 'oom');
  assert.equal(H.errorCodeFromMessage('GPUDevice lost'), 'device_lost');
  assert.equal(H.errorCodeFromMessage('Failed to fetch model'), 'network');
  assert.equal(H.errorCodeFromMessage('something unexpected'), 'runtime');
});

test('scheduler offloads on request without deleting cached weights and reloads cleanly', async () => {
  const env = installBrowserMocks();
  const workers = installFakeWorkers({ onGenerate: () => ({ text: 'cached answer' }) });
  try {
    const scheduler = new H.QuiktoolsResourceScheduler({ workerUrls: WORKER_URLS });
    const modelId = 'onnx-community/Qwen3-0.6B-ONNX';
    const loaded1 = await scheduler.load('chat', { modelId });
    assert.equal(loaded1.modelId, modelId);
    await scheduler.offload('chat', 'test-offload');
    const slot = scheduler.getSlotState('chat');
    assert.equal(slot.state, 'offloaded');
    assert.equal(slot.loadedModelId, null);
    assert.equal(workers[0].terminated, true, 'worker is terminated on offload');
    // Next load succeeds on a new worker using the existing cache (no deletion).
    const loaded2 = await scheduler.load('chat', { modelId });
    assert.equal(loaded2.modelId, modelId);
    const res = await scheduler.generate('chat', { modelId, messages: [{ role: 'user', content: 'again' }] });
    assert.equal(res.text, 'cached answer');
    assert.equal(workers.length >= 2, true);
  } finally {
    env.restore();
  }
});
