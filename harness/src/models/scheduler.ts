/* QuiktoolsResourceScheduler — resource-aware, offload-never-delete inference scheduler.
   Separate fields per slot: desiredModelId (user choice), loadedModelId (resident memory), state.
   - Web Locks (`quiktools-gpu-lock`) coordinate GPU use across browser tabs.
   - Every worker message carries a requestId; every job has AbortController + watchdog timers.
   - Offload = UNLOAD (engine.unload/dispose) + worker.terminate(). Cached weights stay on disk. */
import type {
  ChatMessage,
  ModelManifest,
  RuntimeKind,
  RuntimeSnapshot,
  SlotId,
  SlotState,
  ToolCall,
} from '../types';
import type { WorkerEvent, WorkerRequest, WorkerToolDef } from './protocol';
import { errorCodeFromMessage } from './protocol';
import { getManifest, requireManifest, manifestFromLegacy } from './manifest';
import { checkQuotaFor, ensurePersisted, probeDevice, refreshStorage } from './device';
import { deleteMeta, getMeta, listMeta, putMeta, touchMeta } from './cache-meta';

export const GPU_LOCK_NAME = 'quiktools-gpu-lock';

export interface SchedulerWorkerUrls {
  llm: string;
  onnx: string;
  vision: string;
  imggen: string;
  voice?: string;
}

export interface SchedulerOptions {
  workerUrls: SchedulerWorkerUrls;
  onNotice?: (message: string, kind?: 'info' | 'warn' | 'error') => void;
  loadIdleTimeoutMs?: number;
  generateFirstTokenMs?: number;
  generateStallMs?: number;
  offloadAckMs?: number;
  lockWaitTimeoutMs?: number;
}

export interface LoadOptions {
  modelId: string;
  runtime?: RuntimeKind;
  preferDevice?: 'webgpu' | 'wasm' | '';
  contextWindow?: number;
  fallbackModelId?: string;
  /** Force a reload even when the same model is loaded. */
  force?: boolean;
  signal?: AbortSignal;
  onStatus?: (s: { status: 'thinking' | 'writing' | 'downloading' | 'idle'; stage: string; stageKind?: string }) => void;
  onProgress?: (p: { percent: number; loadedMB: number; totalMB: number; file?: string }) => void;
}

export interface GenerateRequest {
  modelId?: string;
  runtime?: RuntimeKind;
  preferDevice?: 'webgpu' | 'wasm' | '';
  fallbackModelId?: string;
  messages: ChatMessage[];
  tools?: WorkerToolDef[];
  maxTokens?: number;
  temperature?: number;
  doSample?: boolean;
  repetitionPenalty?: number;
  prefill?: string;
  balanced?: boolean;
  signal?: AbortSignal;
  firstTokenMs?: number;
  stallMs?: number;
  onStatus?: LoadOptions['onStatus'];
  onProgress?: LoadOptions['onProgress'];
  onChunk?: (text: string) => void;
}

export interface GenerateResult {
  requestId: string;
  text: string;
  toolCalls?: ToolCall[];
  stopped: boolean;
  device: string;
}

export interface TaskRequest {
  modelId?: string;
  runtime?: RuntimeKind;
  preferDevice?: 'webgpu' | 'wasm' | '';
  fallbackModelId?: string;
  payload: Record<string, unknown>;
  signal?: AbortSignal;
  timeoutMs?: number;
  onStatus?: LoadOptions['onStatus'];
  onProgress?: LoadOptions['onProgress'];
}

export class SchedulerError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'SchedulerError';
    this.code = code;
  }
}

interface LoadWaiter {
  requestId: string;
  resolve: () => void;
  reject: (err: Error) => void;
  onStatus?: LoadOptions['onStatus'];
  onProgress?: LoadOptions['onProgress'];
}

interface JobWaiter {
  kind: 'generate' | 'task';
  requestId: string;
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  onStatus?: LoadOptions['onStatus'];
  onProgress?: LoadOptions['onProgress'];
  onChunk?: (text: string) => void;
  firstTokenTimer: ReturnType<typeof setTimeout> | null;
  stallTimer: ReturnType<typeof setTimeout> | null;
  gotFirst: boolean;
  promise?: Promise<unknown>;
}

interface SlotInternal {
  id: SlotId;
  desiredModelId: string | null;
  loadedModelId: string | null;
  state: SlotState;
  percent: number;
  stage: string;
  device: string;
  detail: string;
  runtime: RuntimeKind | null;
  preferDevice: 'webgpu' | 'wasm' | '';
  worker: Worker | null;
  loadWaiter: LoadWaiter | null;
  loadCancel: (() => void) | null;
  jobs: Map<string, JobWaiter>;
  idleTimer: ReturnType<typeof setTimeout> | null;
  lastRecoveryAt: number;
}

const SLOT_IDS: SlotId[] = ['chat', 'vision', 'imggen', 'voice'];
const IDLE_OFFLOAD_MS = 20 * 60 * 1000;

function createAbortError(message = 'Cancelled'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

function terminateWorker(worker: Worker | null): void {
  if (!worker) return;
  try { worker.terminate(); } catch { /* already gone */ }
}

export class QuiktoolsResourceScheduler {
  private readonly slots: Record<SlotId, SlotInternal>;
  private readonly listeners = new Set<(snap: RuntimeSnapshot[]) => void>();
  private readonly opts: SchedulerOptions;
  private localLocks = new Map<string, Promise<unknown>>();
  private requestSeq = 0;
  private lastProgress = new WeakMap<object, number>();

  constructor(options: SchedulerOptions) {
    this.opts = options;
    const make = (id: SlotId): SlotInternal => ({
      id,
      desiredModelId: null,
      loadedModelId: null,
      state: 'idle',
      percent: 0,
      stage: '',
      device: '',
      detail: '',
      runtime: null,
      preferDevice: '',
      worker: null,
      loadWaiter: null,
      loadCancel: null,
      jobs: new Map(),
      idleTimer: null,
      lastRecoveryAt: 0,
    });
    this.slots = { chat: make('chat'), vision: make('vision'), imggen: make('imggen'), voice: make('voice') };
  }

  nextRequestId(prefix = 'req'): string {
    this.requestSeq += 1;
    return `${prefix}_${this.requestSeq}_${Date.now().toString(36)}`;
  }

  subscribe(listener: (snap: RuntimeSnapshot[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  snapshot(slot?: SlotId): RuntimeSnapshot[] {
    const list = slot ? [this.slots[slot]] : SLOT_IDS.map((id) => this.slots[id]);
    return list.map((s) => ({
      slot: s.id,
      desiredModelId: s.desiredModelId,
      loadedModelId: s.loadedModelId,
      state: s.state,
      percent: s.percent,
      stage: s.stage,
      device: s.device,
      detail: s.detail,
    }));
  }

  getSlotState(slot: SlotId): RuntimeSnapshot {
    return this.snapshot(slot)[0]!;
  }

  private emit(): void {
    const snap = this.snapshot();
    this.listeners.forEach((fn) => {
      try { fn(snap); } catch { /* listener errors must not break the scheduler */ }
    });
  }

  private notice(message: string, kind: 'info' | 'warn' | 'error' = 'info'): void {
    try { this.opts.onNotice?.(message, kind); } catch { /* ignore */ }
  }

  private setSlot(slot: SlotInternal, patch: Partial<SlotInternal>): void {
    Object.assign(slot, patch);
    this.emit();
  }

  /* ------------------------- Web Locks / mutex ------------------------- */

  private async withLocalMutex<T>(name: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.localLocks.get(name) || Promise.resolve();
    let release: () => void = () => {};
    const current = new Promise<void>((resolve) => { release = resolve; });
    this.localLocks.set(name, previous.then(() => current));
    await previous.catch(() => {});
    try {
      return await fn();
    } finally {
      release();
    }
  }

  private async withGpuLock<T>(signal: AbortSignal | undefined, fn: () => Promise<T>): Promise<T> {
    const locks = (navigator as unknown as { locks?: LockManager }).locks;
    const lockName = GPU_LOCK_NAME;
    const run = () => this.withLocalMutex(lockName, fn);
    if (!locks || typeof locks.request !== 'function') return run();
    if (signal?.aborted) throw createAbortError();
    const request: LockOptions = { mode: 'exclusive' };
    if (signal) request.signal = signal;
    return locks.request(lockName, request, () => run()) as Promise<T>;
  }

  /* --------------------------- model helpers --------------------------- */

  resolveManifest(modelId: string, runtime?: RuntimeKind, fallbackModelId?: string): ModelManifest {
    const known = getManifest(modelId);
    if (known) return known;
    return manifestFromLegacy({ id: modelId, engine: runtime === 'webllm' ? 'webllm' : runtime, fallbackId: fallbackModelId });
  }

  private workerForRuntime(slot: SlotId, runtime: RuntimeKind): string {
    const urls = this.opts.workerUrls;
    if (slot === 'vision') return urls.vision || urls.onnx;
    if (slot === 'imggen') return urls.imggen || urls.onnx;
    if (slot === 'voice') return urls.voice || urls.onnx;
    if (runtime === 'webllm') return urls.llm;
    return urls.onnx;
  }

  /** Scan Cache Storage for a model slug (device-level, works for guests too). */
  async isCached(modelId: string): Promise<boolean> {
    const manifest = getManifest(modelId);
    const meta = await getMeta(modelId);
    if (meta) return true;
    const slug = modelId.split('/').pop()?.toLowerCase() || modelId.toLowerCase();
    const isWebLlm = (manifest && manifest.runtime === 'webllm') || /-MLC$/i.test(modelId);
    try {
      if (typeof caches === 'undefined') return false;
      const keys = await caches.keys();
      for (const key of keys) {
        const cache = await caches.open(key);
        const reqs = await cache.keys();
        const hit = reqs.some((r) => {
          const u = String(r.url || '').toLowerCase();
          if (isWebLlm) return (key.toLowerCase().includes('webllm') || u.includes('/mlc')) && u.includes(slug);
          return u.includes(slug) && (u.includes('.onnx') || u.includes('/onnx/') || u.includes('model') || u.includes('tokenizer') || u.includes('config.json'));
        });
        if (hit) return true;
      }
    } catch {
      /* cache API optional */
    }
    return false;
  }

  setDesiredModel(slotId: SlotId, modelId: string | null): void {
    const slot = this.slots[slotId];
    if (slot.desiredModelId === modelId) return;
    this.setSlot(slot, { desiredModelId: modelId });
  }

  /* ------------------------------ spawning ------------------------------ */

  private spawnWorker(slot: SlotInternal, url: string): Worker {
    terminateWorker(slot.worker);
    const worker = new Worker(url);
    slot.worker = worker;
    worker.onmessage = (ev: MessageEvent) => this.onWorkerMessage(slot, worker, ev.data as WorkerEvent);
    worker.onerror = (ev: ErrorEvent) => this.onWorkerCrash(slot, worker, (ev && ev.message) || 'The AI worker crashed.');
    worker.onmessageerror = () => this.onWorkerCrash(slot, worker, 'The AI worker sent a message that could not be read.');
    return worker;
  }

  private onWorkerCrash(slot: SlotInternal, worker: Worker, message: string): void {
    if (slot.worker !== worker) return;
    const wasLoaded = slot.loadedModelId;
    slot.worker = null;
    terminateWorker(worker);
    const err = new SchedulerError('worker', message);
    if (slot.loadWaiter) {
      const waiter = slot.loadWaiter;
      slot.loadWaiter = null;
      slot.loadCancel = null;
      waiter.reject(err);
    }
    slot.jobs.forEach((job) => {
      this.clearJobTimers(job);
      job.reject(err);
    });
    slot.jobs.clear();
    if (wasLoaded) {
      slot.loadedModelId = null;
      this.setSlot(slot, { state: 'recovering', stage: 'Recovering AI worker…', detail: message });
      void this.recoverSlot(slot, wasLoaded, 'worker', message);
    } else if (slot.state !== 'unloading' && slot.state !== 'offloaded') {
      this.setSlot(slot, { state: 'failed', stage: 'AI worker stopped', detail: message });
    }
  }

  /* --------------------------- worker messages --------------------------- */

  private onWorkerMessage(slot: SlotInternal, worker: Worker, msg: WorkerEvent): void {
    if (slot.worker !== worker || !msg || typeof msg !== 'object') return;
    const now = Date.now();
    if (msg.type === 'STATUS') {
      const stage = msg.stage || '';
      if (msg.status === 'downloading') {
        this.setSlot(slot, { stage: stage || 'Downloading model weights…', percent: slot.state === 'loading' ? slot.percent : slot.percent });
      } else if (msg.status === 'thinking' || msg.status === 'idle') {
        if (slot.state === 'loading' || slot.state === 'running' || slot.state === 'recovering') {
          this.setSlot(slot, { stage: stage || slot.stage });
        }
      }
      if (msg.device) slot.device = msg.device;
      if (slot.loadWaiter) slot.loadWaiter.onStatus?.({ status: msg.status, stage, stageKind: msg.stageKind });
      if (msg.requestId) {
        const job = slot.jobs.get(msg.requestId);
        if (job) job.onStatus?.({ status: msg.status, stage, stageKind: msg.stageKind });
      }
      return;
    }

    if (msg.type === 'PROGRESS') {
      const last = this.lastProgress.get(msg as object) || 0;
      this.lastProgress.set(msg as object, now);
      void last;
      if (slot.state === 'loading') this.setSlot(slot, { percent: Math.max(0, Math.min(100, msg.percent)) });
      else slot.percent = msg.percent;
      this.resetLoadWatchdog(slot);
      if (slot.loadWaiter) slot.loadWaiter.onProgress?.({ percent: msg.percent, loadedMB: msg.loadedMB, totalMB: msg.totalMB, file: msg.file });
      if (msg.requestId) {
        const job = slot.jobs.get(msg.requestId);
        if (job) job.onProgress?.({ percent: msg.percent, loadedMB: msg.loadedMB, totalMB: msg.totalMB, file: msg.file });
      }
      return;
    }

    if (msg.type === 'READY') {
      const waiter = slot.loadWaiter;
      if (waiter && (!msg.requestId || msg.requestId === waiter.requestId)) {
        slot.loadWaiter = null;
        slot.loadCancel = null;
        this.clearLoadWatchdog(slot);
        this.setSlot(slot, {
          loadedModelId: msg.modelId,
          state: 'ready',
          percent: 100,
          stage: 'Ready',
          device: msg.device || msg.backend,
          detail: '',
        });
        waiter.resolve();
      }
      return;
    }

    if (msg.type === 'CHUNK') {
      const job = slot.jobs.get(msg.requestId);
      if (!job) return;
      if (!job.gotFirst) {
        job.gotFirst = true;
        if (job.firstTokenTimer) { clearTimeout(job.firstTokenTimer); job.firstTokenTimer = null; }
      }
      this.resetStallTimer(slot, job);
      if (job.onChunk) {
        try { job.onChunk(msg.text); } catch { /* consumer errors are isolated */ }
      }
      return;
    }

    if (msg.type === 'DONE') {
      const job = slot.jobs.get(msg.requestId);
      if (!job) return;
      this.clearJobTimers(job);
      slot.jobs.delete(msg.requestId);
      if (job.kind === 'generate') {
        job.resolve({
          requestId: msg.requestId,
          text: msg.text || '',
          toolCalls: msg.toolCalls,
          stopped: Boolean(msg.stopped),
          device: slot.device,
        } satisfies GenerateResult);
      } else {
        job.resolve({ text: msg.text || '', stopped: Boolean(msg.stopped) });
      }
      if (slot.jobs.size === 0 && slot.state === 'running') this.setSlot(slot, { state: 'ready', stage: 'Ready' });
      return;
    }

    if (msg.type === 'IMAGE_RESULT') {
      const job = slot.jobs.get(msg.requestId);
      if (!job) return;
      this.clearJobTimers(job);
      slot.jobs.delete(msg.requestId);
      job.resolve(msg.result);
      if (slot.jobs.size === 0 && slot.state === 'running') this.setSlot(slot, { state: 'ready', stage: 'Ready' });
      return;
    }

    if (msg.type === 'ERROR') {
      const error = new SchedulerError(msg.code || 'runtime', msg.message || 'The local AI failed.');
      if (slot.loadWaiter && (!msg.requestId || msg.requestId === slot.loadWaiter.requestId)) {
        const waiter = slot.loadWaiter;
        slot.loadWaiter = null;
        slot.loadCancel = null;
        this.clearLoadWatchdog(slot);
        waiter.reject(error);
        return;
      }
      const job = msg.requestId ? slot.jobs.get(msg.requestId) : undefined;
      if (job) {
        this.clearJobTimers(job);
        slot.jobs.delete(job.requestId);
        job.reject(error);
        if (slot.jobs.size === 0) this.setSlot(slot, { state: slot.loadedModelId ? 'ready' : 'failed', stage: 'Needs attention', detail: error.message });
      }
      return;
    }

    if (msg.type === 'UNLOADED') {
      return;
    }

    if (msg.type === 'CACHE_INFO') {
      return;
    }
  }

  /* ------------------------------- load -------------------------------- */

  private clearLoadWatchdog(slot: SlotInternal): void {
    const holder = slot as unknown as { _loadTimer?: ReturnType<typeof setTimeout> };
    if (holder._loadTimer) { clearTimeout(holder._loadTimer); holder._loadTimer = undefined; }
  }

  private resetLoadWatchdog(slot: SlotInternal): void {
    this.clearLoadWatchdog(slot);
    const waiter = slot.loadWaiter;
    if (!waiter) return;
    const timeout = this.opts.loadIdleTimeoutMs || 180000;
    const holder = slot as unknown as { _loadTimer?: ReturnType<typeof setTimeout> };
    holder._loadTimer = setTimeout(() => {
      if (!slot.loadWaiter) return;
      const fail = slot.loadWaiter;
      slot.loadWaiter = null;
      slot.loadCancel = null;
      slot.loadCancel = null;
      fail.reject(new SchedulerError('timeout', 'The model did not respond for too long. Check your connection and try again.'));
    }, timeout);
  }

  private clearJobTimers(job: JobWaiter): void {
    if (job.firstTokenTimer) { clearTimeout(job.firstTokenTimer); job.firstTokenTimer = null; }
    if (job.stallTimer) { clearTimeout(job.stallTimer); job.stallTimer = null; }
  }

  private resetStallTimer(slot: SlotInternal, job: JobWaiter): void {
    if (job.stallTimer) clearTimeout(job.stallTimer);
    job.stallTimer = setTimeout(() => {
      if (!slot.jobs.has(job.requestId)) return;
      slot.jobs.delete(job.requestId);
      this.clearJobTimers(job);
      try { slot.worker?.postMessage({ type: 'STOP', requestId: this.nextRequestId('stop') } satisfies WorkerRequest); } catch { /* ignore */ }
      job.reject(new SchedulerError('timeout', 'The model stopped responding and the request was cancelled.'));
    }, Math.max(5000, this.opts.generateStallMs || 60000));
  }

  /** Resolve the runtime + model to actually run (handles WASM-only mode and missing WebGPU). */
  private async resolveRuntime(
    modelId: string,
    runtime: RuntimeKind | undefined,
    preferDevice: 'webgpu' | 'wasm' | '' | undefined,
    fallbackModelId?: string,
  ): Promise<{ modelId: string; runtime: RuntimeKind; manifest: ModelManifest; preferDevice: 'webgpu' | 'wasm' | '' }> {
    let manifest = this.resolveManifest(modelId, runtime, fallbackModelId);
    let targetId = manifest.id;
    let targetRuntime = manifest.runtime;
    let prefer: 'webgpu' | 'wasm' | '' = preferDevice || '';
    const device = await probeDevice();
    const fallbackId = fallbackModelId || manifest.fallbackModelId || 'onnx-community/Qwen3-0.6B-ONNX';

    if (targetRuntime === 'webllm' && (prefer === 'wasm' || !device.hasWebGpu)) {
      // WebLLM needs WebGPU. Fall back to the ONNX sibling.
      targetId = fallbackId;
      manifest = this.resolveManifest(targetId, 'transformers', fallbackModelId);
      targetRuntime = manifest.runtime === 'webllm' ? 'transformers' : manifest.runtime;
      if (!device.hasWebGpu) prefer = 'wasm';
    }
    if (manifest.task !== 'chat' && manifest.runtime === 'webllm') targetRuntime = 'transformers';
    return { modelId: targetId, runtime: targetRuntime, manifest, preferDevice: prefer };
  }

  async load(slotId: SlotId, options: LoadOptions): Promise<{ modelId: string; runtime: RuntimeKind; device: string; manifest: ModelManifest }> {
    const slot = this.slots[slotId];
    const resolved = await this.resolveRuntime(options.modelId, options.runtime, options.preferDevice, options.fallbackModelId);
    const { modelId, runtime, manifest } = resolved;
    const prefer = resolved.preferDevice;
    slot.desiredModelId = slot.desiredModelId || options.modelId;

    if (slot.loadWaiter && slot.loadedModelId === modelId && slot.state === 'loading') {
      // A load for the same model is already running: wait for it.
      await new Promise<void>((resolve, reject) => {
        const check = (): void => {
          if (!slot.loadWaiter) { resolve(); return; }
          setTimeout(check, 60);
        };
        if (options.signal) {
          if (options.signal.aborted) { reject(createAbortError()); return; }
          options.signal.addEventListener('abort', () => reject(createAbortError()), { once: true });
        }
        void check;
        if (slot.loadWaiter) {
          const oldResolve = slot.loadWaiter.resolve;
          const oldReject = slot.loadWaiter.reject;
          slot.loadWaiter.resolve = () => { oldResolve(); resolve(); };
          slot.loadWaiter.reject = (err) => { oldReject(err); reject(err); };
        } else resolve();
      });
      return { modelId, runtime, device: slot.device, manifest };
    }

    if (slot.loadedModelId === modelId && slot.worker && (slot.state === 'ready' || slot.state === 'running') && !options.force) {
      if (slot.desiredModelId !== modelId) slot.desiredModelId = modelId;
      await touchMeta(modelId);
      return { modelId, runtime, device: slot.device, manifest };
    }

    // Switching models: offload the resident one first (never deletes cache).
    if (slot.worker || slot.loadedModelId) {
      await this.offload(slotId, 'switch-model');
    }
    if (options.signal?.aborted) throw createAbortError();

    const cached = await this.isCached(modelId);
    if (!cached) {
      const quota = await checkQuotaFor(manifest);
      if (!quota.ok) throw new SchedulerError('quota', quota.message || 'Not enough storage for this model.');
      const persisted = await ensurePersisted();
      if (!persisted) {
        this.notice('The browser did not grant persistent storage. Your cached models may be removed if disk space runs low.', 'warn');
      }
    }

    const url = this.workerForRuntime(slotId, runtime);
    if (!url) throw new SchedulerError('runtime', 'No worker is configured for this model type.');
    const worker = this.spawnWorker(slot, url);
    const requestId = this.nextRequestId('load');
    this.setSlot(slot, {
      desiredModelId: options.modelId,
      state: 'loading',
      percent: 0,
      stage: cached ? 'Waking cached model from disk…' : 'Preparing model download…',
      device: '',
      detail: '',
      runtime,
      preferDevice: prefer,
    });

    const needsGpuLock = runtime === 'webllm' || prefer !== 'wasm';
    const runLoad = (): Promise<void> => new Promise<void>((resolve, reject) => {
      if (options.signal?.aborted) { reject(createAbortError()); return; }
      slot.loadWaiter = { requestId, resolve, reject, onStatus: options.onStatus, onProgress: options.onProgress };
      slot.loadedModelId = modelId;
      slot.loadCancel = () => {
        try { worker.postMessage({ type: 'STOP', requestId: this.nextRequestId('stop') } satisfies WorkerRequest); } catch { /* ignore */ }
        terminateWorker(worker);
        if (slot.worker === worker) slot.worker = null;
        const waiter = slot.loadWaiter;
        slot.loadWaiter = null;
        slot.loadCancel = null;
        this.clearLoadWatchdog(slot);
        slot.loadedModelId = null;
        slot.state = 'offloaded';
        waiter?.reject(new SchedulerError('stopped', 'cancelled'));
      };
      const onAbort = (): void => { slot.loadCancel?.(); };
      if (options.signal) options.signal.addEventListener('abort', onAbort, { once: true });
      const cleanupAbort = (): void => { if (options.signal) options.signal.removeEventListener('abort', onAbort); };
      const done = (fn: () => void): void => { cleanupAbort(); fn(); };
      slot.loadWaiter.resolve = () => done(resolve);
      slot.loadWaiter.reject = (err) => done(() => reject(err));

      this.resetLoadWatchdog(slot);
      try {
        worker.postMessage({
          type: 'LOAD',
          requestId,
          modelId,
          runtime,
          preferDevice: prefer,
          contextWindow: options.contextWindow || manifest.defaultContextTokens || 4096,
        } satisfies WorkerRequest);
      } catch (err) {
        slot.loadWaiter = null;
        slot.loadCancel = null;
        this.clearLoadWatchdog(slot);
        reject(new SchedulerError('worker', String((err as Error)?.message || err)));
      }
    });

    try {
      if (needsGpuLock) await this.withGpuLock(options.signal, runLoad);
      else await this.withLocalMutex(`slot:${slotId}`, runLoad);
      // READY handler set state to ready and loadedModelId. Mark installed only now.
      await putMeta({
        modelId,
        version: manifest.version,
        runtime,
        bytes: manifest.downloadBytes,
        installedAt: new Date().toISOString(),
        lastUsedAt: new Date().toISOString(),
      });
      this.scheduleIdleOffload(slotId);
      return { modelId, runtime, device: slot.device, manifest };
    } catch (err) {
      this.clearLoadWatchdog(slot);
      const error = err instanceof SchedulerError ? err : new SchedulerError(errorCodeFromMessage(String((err as Error)?.message || err)), String((err as Error)?.message || err || 'Model load failed.'));
      if (slot.worker === worker) { terminateWorker(worker); slot.worker = null; }
      slot.loadWaiter = null;
      slot.loadCancel = null;
      slot.loadedModelId = null;
      if (error.code === 'stopped') {
        this.setSlot(slot, { state: 'offloaded', stage: 'Download cancelled', percent: 0, detail: '' });
      } else {
        this.setSlot(slot, { state: 'failed', stage: 'Model could not start', detail: error.message });
        // Never mark a model installed after a failed initialization.
      }
      throw error;
    }
  }

  abortLoad(slotId: SlotId): void {
    const slot = this.slots[slotId];
    slot.loadCancel?.();
  }

  /* ----------------------------- generate ------------------------------ */

  private ensureWorkerReady(slot: SlotInternal): Worker {
    if (!slot.worker) throw new SchedulerError('load', 'The model is not loaded.');
    return slot.worker;
  }

  private buildJob(
    slot: SlotInternal,
    kind: 'generate' | 'task',
    requestId: string,
    opts: { firstTokenMs: number; stallMs: number; onStatus?: LoadOptions['onStatus']; onProgress?: LoadOptions['onProgress']; onChunk?: (t: string) => void },
  ): JobWaiter & { promise: Promise<unknown> } {
    let resolveFn: (value: unknown) => void = () => {};
    let rejectFn: (err: Error) => void = () => {};
    const promise = new Promise<unknown>((resolve, reject) => { resolveFn = resolve; rejectFn = reject; });
    const job: JobWaiter = {
      kind,
      requestId,
      resolve: resolveFn,
      reject: rejectFn,
      onStatus: opts.onStatus,
      onProgress: opts.onProgress,
      onChunk: opts.onChunk,
      firstTokenTimer: null,
      stallTimer: null,
      gotFirst: false,
    };
    job.firstTokenTimer = setTimeout(() => {
      if (!slot.jobs.has(requestId)) return;
      slot.jobs.delete(requestId);
      this.clearJobTimers(job);
      try { slot.worker?.postMessage({ type: 'STOP', requestId: this.nextRequestId('stop') } satisfies WorkerRequest); } catch { /* ignore */ }
      job.reject(new SchedulerError('timeout', 'The model took too long to start answering. Try again or pick a smaller model.'));
    }, Math.max(10000, opts.firstTokenMs));
    job.promise = promise;
    return job as JobWaiter & { promise: Promise<unknown> };
  }

  async generate(slotId: SlotId, req: GenerateRequest): Promise<GenerateResult> {
    const slot = this.slots[slotId];
    const targetModelId = req.modelId || slot.desiredModelId || 'onnx-community/Qwen3-0.6B-ONNX';
    const manifest = getManifest(targetModelId);
    const runtime = req.runtime || (manifest ? manifest.runtime : undefined);
    const wantWasm = req.preferDevice === 'wasm';
    const currentWasm = slot.preferDevice === 'wasm' || slot.device.includes('wasm');
    const modeMismatch = req.preferDevice ? (wantWasm !== currentWasm && !slot.device.includes('onnx · webgpu') && !slot.device.includes('webllm')) || (wantWasm && slot.runtime !== 'transformers') : false;
    const needsLoad = !slot.worker || slot.loadedModelId !== targetModelId || modeMismatch;
    if (needsLoad) {
      await this.load(slotId, {
        modelId: targetModelId,
        runtime,
        preferDevice: req.preferDevice,
        fallbackModelId: req.fallbackModelId,
        signal: req.signal,
        onStatus: req.onStatus,
        onProgress: req.onProgress,
      });
    }
    return this.generateLoaded(slotId, req);
  }

  /** Generate on the already-loaded model. */
  async generateLoaded(slotId: SlotId, req: GenerateRequest): Promise<GenerateResult> {
    const slot = this.slots[slotId];
    if (req.signal?.aborted) throw createAbortError();
    if (slot.loadWaiter) {
      // Wait for an in-flight load to settle.
      await new Promise<void>((resolve, reject) => {
        const tick = (): void => {
          if (slot.loadWaiter) { setTimeout(tick, 50); return; }
          if (slot.worker && slot.loadedModelId) resolve();
          else reject(new SchedulerError('load', 'The model is not ready.'));
        };
        tick();
      });
    }
    const worker = this.ensureWorkerReady(slot);
    if (slot.jobs.size > 0) {
      // One generation at a time per slot.
      const active = slot.jobs.values().next().value as (JobWaiter & { promise?: Promise<unknown> }) | undefined;
      if (active) {
        try { worker.postMessage({ type: 'STOP', requestId: this.nextRequestId('stop'), targetRequestId: active.requestId } satisfies WorkerRequest); } catch { /* ignore */ }
        await (active.promise || Promise.resolve()).catch(() => {});
      }
    }
    if (req.signal?.aborted) throw createAbortError();

    if (slot.idleTimer) { clearTimeout(slot.idleTimer); slot.idleTimer = null; }
    const requestId = this.nextRequestId('gen');
    const manifest = getManifest(slot.loadedModelId || '');
    const isGpu = slot.runtime === 'webllm' || slot.device.includes('webgpu');
    const firstTokenMs = req.firstTokenMs || this.opts.generateFirstTokenMs || (isGpu ? 60000 : 100000);
    const stallMs = req.stallMs || this.opts.generateStallMs || 60000;

    const job = this.buildJob(slot, 'generate', requestId, {
      firstTokenMs,
      stallMs,
      onStatus: req.onStatus,
      onProgress: req.onProgress,
      onChunk: req.onChunk,
    });
    slot.jobs.set(requestId, job);
    this.setSlot(slot, { state: 'running', stage: 'Thinking…' });

    const onAbort = (): void => {
      try { worker.postMessage({ type: 'STOP', requestId: this.nextRequestId('stop'), targetRequestId: requestId } satisfies WorkerRequest); } catch { /* ignore */ }
    };
    if (req.signal) req.signal.addEventListener('abort', onAbort, { once: true });

    const run = async (): Promise<GenerateResult> => {
      try {
        worker.postMessage({
          type: 'GENERATE',
          requestId,
          messages: req.messages.map((m) => ({ role: m.role, content: m.content })),
          tools: req.tools,
          maxTokens: req.maxTokens,
          temperature: req.temperature,
          doSample: req.doSample,
          repetitionPenalty: req.repetitionPenalty,
          prefill: req.prefill,
          balanced: req.balanced,
        } satisfies WorkerRequest);
      } catch (err) {
        slot.jobs.delete(requestId);
        this.clearJobTimers(job);
        throw new SchedulerError('worker', String((err as Error)?.message || err));
      }
      try {
        const result = (await job.promise) as GenerateResult;
        if (req.signal?.aborted && !result.stopped) result.stopped = true;
        return result;
      } finally {
        if (req.signal) req.signal.removeEventListener('abort', onAbort);
      }
    };

    try {
      // GPU runs are serialized across tabs with the Web Lock; CPU runs use a local mutex only.
      const result = isGpu ? await this.withGpuLock(undefined, run) : await this.withLocalMutex(`slot:${slotId}`, run);
      if (!req.balanced) await touchMeta(slot.loadedModelId || '').catch(() => {});
      void manifest;
      return result;
    } catch (err) {
      const error = err instanceof SchedulerError ? err : new SchedulerError(errorCodeFromMessage(String((err as Error)?.message || err)), String((err as Error)?.message || err || 'Generation failed.'));
      if (['oom', 'device_lost', 'worker'].includes(error.code) && slot.loadedModelId) {
        const modelId = slot.loadedModelId;
        slot.loadedModelId = null;
        terminateWorker(slot.worker);
        slot.worker = null;
        this.setSlot(slot, { state: 'recovering', stage: 'Recovering after a GPU error…', detail: error.message });
        const recovered = await this.recoverSlot(slot, modelId, error.code, error.message);
        if (recovered) {
          // Retry once on the fallback runtime.
          return this.generateLoaded(slotId, { ...req, runtime: undefined, preferDevice: slot.preferDevice });
        }
      }
      if (slot.jobs.size === 0 && slot.state === 'running') {
        this.setSlot(slot, { state: slot.loadedModelId ? 'ready' : 'failed', stage: slot.loadedModelId ? 'Ready' : 'Needs attention', detail: error.message });
      }
      throw error;
    } finally {
      this.scheduleIdleOffload(slotId);
    }
  }

  stop(slotId: SlotId): void {
    const slot = this.slots[slotId];
    try { slot.worker?.postMessage({ type: 'STOP', requestId: this.nextRequestId('stop') } satisfies WorkerRequest); } catch { /* ignore */ }
    slot.jobs.forEach((job) => {
      // Give the worker a moment to emit DONE(stopped). If it does not, reject.
      const timer = setTimeout(() => {
        if (!slot.jobs.has(job.requestId)) return;
        slot.jobs.delete(job.requestId);
        this.clearJobTimers(job);
        job.reject(new SchedulerError('stopped', 'Stopped'));
      }, 800);
      const originalResolve = job.resolve;
      job.resolve = (value: unknown) => { clearTimeout(timer); originalResolve(value); };
      const originalReject = job.reject;
      job.reject = (err: Error) => { clearTimeout(timer); originalReject(err); };
    });
  }

  /* --------------------------- vision / tasks -------------------------- */

  async runTask(slotId: SlotId, req: TaskRequest): Promise<unknown> {
    const slot = this.slots[slotId];
    const targetModelId = req.modelId || slot.desiredModelId;
    if (!targetModelId) throw new SchedulerError('model', 'No model is selected for this task.');
    if (!slot.worker || slot.loadedModelId !== targetModelId) {
      await this.load(slotId, {
        modelId: targetModelId,
        runtime: req.runtime,
        preferDevice: req.preferDevice,
        fallbackModelId: req.fallbackModelId,
        signal: req.signal,
        onStatus: req.onStatus,
        onProgress: req.onProgress,
      });
    }
    if (req.signal?.aborted) throw createAbortError();
    const worker = this.ensureWorkerReady(slot);
    const requestId = this.nextRequestId('task');
    const job = this.buildJob(slot, 'task', requestId, {
      firstTokenMs: req.timeoutMs || 180000,
      stallMs: req.timeoutMs || 180000,
      onStatus: req.onStatus,
      onProgress: req.onProgress,
    });
    slot.jobs.set(requestId, job);
    this.setSlot(slot, { state: 'running', stage: 'Running local task…' });
    const onAbort = (): void => {
      try { worker.postMessage({ type: 'STOP', requestId: this.nextRequestId('stop'), targetRequestId: requestId } satisfies WorkerRequest); } catch { /* ignore */ }
    };
    if (req.signal) req.signal.addEventListener('abort', onAbort, { once: true });
    const run = async (): Promise<unknown> => {
      worker.postMessage({ type: 'TASK', requestId, payload: req.payload } satisfies WorkerRequest);
      try {
        return await job.promise;
      } finally {
        if (req.signal) req.signal.removeEventListener('abort', onAbort);
      }
    };
    const isGpu = slot.runtime === 'webllm' || slot.device.includes('webgpu') || slot.id === 'imggen';
    try {
      return isGpu ? await this.withGpuLock(undefined, run) : await this.withLocalMutex(`slot:${slotId}`, run);
    } catch (err) {
      const error = err instanceof SchedulerError ? err : new SchedulerError(errorCodeFromMessage(String((err as Error)?.message || err)), String((err as Error)?.message || err || 'Task failed.'));
      if (slot.jobs.size === 0 && slot.state === 'running') {
        this.setSlot(slot, { state: slot.loadedModelId ? 'ready' : 'failed', stage: 'Ready', detail: error.message });
      }
      throw error;
    } finally {
      if (slot.idleTimer) clearTimeout(slot.idleTimer);
      slot.idleTimer = null;
      this.scheduleIdleOffload(slotId);
    }
  }

  /* ----------------------------- offloading ---------------------------- */

  private scheduleIdleOffload(slotId: SlotId): void {
    const slot = this.slots[slotId];
    if (slot.idleTimer) clearTimeout(slot.idleTimer);
    if (!slot.loadedModelId || slot.jobs.size > 0 || slot.loadWaiter) { slot.idleTimer = null; return; }
    if (slotId === 'imggen') {
      // Image generation is exclusive: release the GPU as soon as the job ends.
      slot.idleTimer = setTimeout(() => { void this.offload(slotId, 'idle'); }, 2500);
      return;
    }
    slot.idleTimer = setTimeout(() => { void this.offload(slotId, 'idle'); }, IDLE_OFFLOAD_MS);
  }

  /** Release GPU/RAM memory. Cached weights on disk are NEVER touched. */
  async offload(slotId: SlotId, reason = 'user'): Promise<void> {
    const slot = this.slots[slotId];
    if (slot.idleTimer) { clearTimeout(slot.idleTimer); slot.idleTimer = null; }
    if (slot.loadWaiter) {
      const cancel = slot.loadCancel;
      slot.loadCancel = null;
      this.setSlot(slot, { state: 'unloading', stage: 'Cancelling model load…' });
      cancel?.();
    }
    // Stop any active job and wait for it to settle (bounded).
    if (slot.jobs.size > 0) {
      const pending = Array.from(slot.jobs.values());
      this.stop(slotId);
      await Promise.race([
        Promise.allSettled(pending.map((j) => j.promise)),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]);
    }
    if (!slot.worker && !slot.loadedModelId) {
      if (slot.state !== 'offloaded' && slot.state !== 'idle') this.setSlot(slot, { state: 'offloaded', percent: 0, stage: 'Offloaded from GPU (cached on disk — instant wake)', device: '' });
      return;
    }
    this.setSlot(slot, { state: 'unloading', stage: 'Releasing GPU memory…' });
    const worker = slot.worker;
    if (worker) {
      try {
        await new Promise<void>((resolve) => {
          const requestId = this.nextRequestId('unload');
          let settled = false;
          const finish = (): void => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            worker.onmessage = null;
            resolve();
          };
          const timer = setTimeout(finish, this.opts.offloadAckMs || 1500);
          const prevOnMessage = worker.onmessage;
          worker.onmessage = (ev: MessageEvent) => {
            const data = ev.data as WorkerEvent;
            if (data && data.type === 'UNLOADED' && (!data.requestId || data.requestId === requestId)) { finish(); return; }
            if (prevOnMessage) prevOnMessage.call(worker, ev);
          };
          try { worker.postMessage({ type: 'UNLOAD', requestId } satisfies WorkerRequest); } catch { finish(); }
        });
      } finally {
        // Always terminate the worker so its JS heap and WebGPU device handles are released.
        terminateWorker(worker);
      }
    }
    if (slot.worker === worker) slot.worker = null;
    const prevLoaded = slot.loadedModelId;
    this.setSlot(slot, {
      loadedModelId: null,
      state: 'offloaded',
      percent: 0,
      device: '',
      stage: reason === 'exclusive' ? 'Offloaded from GPU for an exclusive task (cached on disk — instant wake)' : 'Offloaded from GPU (cached on disk — instant wake)',
      detail: '',
    });
    if (prevLoaded) void touchMeta(prevLoaded).catch(() => {});
  }

  /* --------------------------- conflict policy -------------------------- */

  /** Prepare the vision slot. Offloads the chat LLM when it is large or memory would not fit. */
  async prepareVisionSlot(): Promise<void> {
    const chat = this.slots.chat;
    const device = await probeDevice();
    const chatManifest = chat.loadedModelId ? getManifest(chat.loadedModelId) : null;
    const visionManifest = getManifest('briaai/RMBG-1.4');
    const chatNeed = chatManifest ? chatManifest.estimatedRuntimeMemoryMB : 0;
    const visionNeed = visionManifest ? visionManifest.estimatedRuntimeMemoryMB : 520;
    if (chat.loadedModelId) {
      // Small chat LLM (<=1.7B) may coexist on mid/high tiers when the sum fits the budget.
      const smallChat = chatNeed <= 2200;
      const fits = smallChat && device.tier !== 'low' && chatNeed + visionNeed <= device.vramBudgetMB;
      if (!fits) await this.offload('chat', 'exclusive');
    }
  }

  /** Image generation is strictly exclusive on WebGPU: offload chat and vision first. */
  async prepareExclusiveSlot(target: SlotId): Promise<void> {
    for (const id of SLOT_IDS) {
      if (id === target) continue;
      if (this.slots[id].worker || this.slots[id].loadedModelId) await this.offload(id, 'exclusive');
    }
  }

  /* ------------------------------ recovery ------------------------------ */

  private async recoverSlot(slot: SlotInternal, modelId: string, code: string, message: string): Promise<boolean> {
    const now = Date.now();
    if (now - slot.lastRecoveryAt < 45000) {
      this.setSlot(slot, { state: 'failed', stage: 'Model stopped', detail: message });
      return false;
    }
    slot.lastRecoveryAt = now;
    terminateWorker(slot.worker);
    slot.worker = null;
    this.setSlot(slot, { state: 'recovering', stage: 'Recovering local AI…', detail: message });
    const manifest = this.resolveManifest(modelId);
    const fallbackId = manifest.fallbackModelId || 'onnx-community/Qwen3-0.6B-ONNX';
    const fallback = this.resolveManifest(fallbackId, 'transformers');
    const reasonText = code === 'device_lost'
      ? 'The GPU device was lost.'
      : code === 'oom'
        ? 'The GPU ran out of memory.'
        : 'The AI worker stopped.';
    try {
      await this.load(slot.id, {
        modelId: fallback.id,
        runtime: fallback.runtime,
        preferDevice: fallback.backends.includes('webgpu') && (await probeDevice()).hasWebGpu ? 'webgpu' : 'wasm',
        force: true,
      });
      this.notice(`${reasonText} Switched to ${fallback.displayName} (CPU-safe) — your chats and files are intact.`, 'warn');
      return fallback.id !== modelId;
    } catch (err) {
      this.setSlot(slot, {
        state: 'failed',
        stage: 'Local AI stopped',
        detail: String((err as Error)?.message || err || message),
      });
      this.notice(`${reasonText} The fallback model could not start. Open Models & Storage to try again.`, 'error');
      return false;
    }
  }

  /* --------------------------- delete (explicit) ------------------------ */

  /** Delete a model's downloaded weights. ONLY call from the explicit Delete button. */
  async deleteModel(modelId: string): Promise<void> {
    const manifest = getManifest(modelId);
    const runtime: RuntimeKind = manifest ? manifest.runtime : (/-MLC$/i.test(modelId) ? 'webllm' : 'transformers');
    // 1. Release any slot that holds it.
    for (const id of SLOT_IDS) {
      const slot = this.slots[id];
      if (slot.loadedModelId === modelId || slot.desiredModelId === modelId) {
        await this.offload(id, 'delete-model');
      }
    }
    // 2. Ask a temporary worker to call the runtime's own delete API.
    const url = runtime === 'webllm'
      ? this.opts.workerUrls.llm
      : (manifest && manifest.task === 'voice_asr'
        ? this.opts.workerUrls.voice || this.opts.workerUrls.onnx
        : (manifest && manifest.task === 'chat' ? this.opts.workerUrls.onnx : this.opts.workerUrls.vision || this.opts.workerUrls.onnx));
    if (url) {
      try {
        const worker = new Worker(url);
        await new Promise<void>((resolve) => {
          const requestId = this.nextRequestId('del');
          let settled = false;
          const finish = (): void => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            terminateWorker(worker);
            resolve();
          };
          const timer = setTimeout(finish, 20000);
          worker.onmessage = (ev: MessageEvent) => {
            const data = ev.data as WorkerEvent;
            if (data && (data.type === 'UNLOADED' || data.type === 'ERROR') && data.requestId === requestId) finish();
          };
          worker.onerror = finish;
          worker.postMessage({ type: 'DELETE_CACHE', requestId, modelId } satisfies WorkerRequest);
        });
      } catch {
        /* fall through to the direct cache sweep */
      }
    }
    // 3. Direct Cache Storage sweep for this model's files.
    try {
      if (typeof caches !== 'undefined') {
        const slug = modelId.split('/').pop()?.toLowerCase() || modelId.toLowerCase();
        for (const key of await caches.keys()) {
          const cache = await caches.open(key);
          const reqs = await cache.keys();
          for (const r of reqs) {
            const u = String(r.url || '').toLowerCase();
            const matches = runtime === 'webllm'
              ? (u.includes(slug) && (key.toLowerCase().includes('webllm') || u.includes('/mlc')))
              : u.includes(slug) && (u.includes('.onnx') || u.includes('/onnx/') || u.includes('model') || u.includes('tokenizer') || u.includes('vocab') || u.includes('config.json'));
            if (matches) await cache.delete(r);
          }
        }
      }
    } catch {
      /* ignore */
    }
    // 4. Remove device metadata.
    await deleteMeta(modelId);
    for (const id of SLOT_IDS) {
      const slot = this.slots[id];
      if (!slot.loadedModelId && slot.desiredModelId === modelId && slot.state !== 'offloaded') {
        this.setSlot(slot, { state: 'offloaded', stage: 'Model removed from this device', percent: 0 });
      }
    }
    await refreshStorage();
    this.emit();
  }

  async storageSummary(): Promise<{ quota: number; usage: number; free: number; persisted: boolean; installed: Awaited<ReturnType<typeof listMeta>> }> {
    const storage = await refreshStorage();
    const device = await probeDevice();
    const installed = await listMeta();
    return { ...storage, persisted: device.persisted, installed };
  }
}
