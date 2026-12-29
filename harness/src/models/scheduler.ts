/* QuiktoolsResourceScheduler — resource-aware, offload-never-delete inference scheduler.
   Separate fields per slot: desiredModelId (user choice), loadedModelId (resident memory), state.
   - Web Locks (`quiktools-gpu-lock`) coordinate GPU use across browser tabs.
   - Every worker message carries a requestId; every job has AbortController + watchdog timers.
   - Offload = UNLOAD (engine.unload/dispose) + worker.terminate(). Cached weights stay on disk. */
import type {
  ChatMessage,
  LoadingState,
  ModelLoadDiagnostics,
  ModelManifest,
  RuntimeKind,
  RuntimeSnapshot,
  SlotId,
  SlotState,
  ToolCall,
} from '../types';
import type { WorkerEvent, WorkerRequest, WorkerToolDef } from './protocol';
import { errorCodeFromMessage } from './protocol';
import { MODEL_MANIFESTS, getManifest, requireManifest, manifestFromLegacy } from './manifest';
import { checkQuotaFor, ensurePersisted, hasBuiltInAiApi, probeBuiltInAiAvailability, probeDevice, refreshStorage } from './device';
import { assessModelCompatibility, checkOriginContext, type ModelCompatibility } from './compatibility';
import {
  deleteMeta, getMeta, listMeta, putMeta, touchMeta, deleteModelCacheFiles,
  scanModelCaches, verifyModelCache, reconcileModelCaches, type CacheReconciliation,
} from './cache-meta';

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
  onStatus?: (s: { status: 'thinking' | 'writing' | 'downloading' | 'idle'; stage: string; stageKind?: string; loadState?: LoadingState }) => void;
  onProgress?: (p: { percent: number; loadedMB: number; totalMB: number; file?: string; networkBytes?: number; cacheBytes?: number; isCachedRead?: boolean; loadState?: LoadingState }) => void;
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
  resolve: (info?: {
    cacheHit?: boolean;
    cacheBackend?: 'cache' | 'indexeddb' | 'none';
    artifactUrls?: string[];
    cachedArtifactCount?: number;
    networkBytes?: number;
    cacheBytes?: number;
    initDurationMs?: number;
    gpuInitDurationMs?: number;
  }) => void;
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

interface BuiltInSession {
  prompt: (input: string, opts?: { signal?: AbortSignal }) => Promise<string>;
  promptStreaming?: (input: string, opts?: { signal?: AbortSignal }) => AsyncIterable<string>;
  clone?: (opts?: { signal?: AbortSignal }) => Promise<BuiltInSession>;
  destroy?: () => void;
}

interface SlotInternal {
  id: SlotId;
  desiredModelId: string | null;
  loadedModelId: string | null;
  state: SlotState;
  loadState: LoadingState;
  cacheHit: boolean;
  actualBytesDownloaded: number;
  diagnostics: ModelLoadDiagnostics | null;
  percent: number;
  stage: string;
  device: string;
  detail: string;
  runtime: RuntimeKind | null;
  preferDevice: 'webgpu' | 'wasm' | '';
  worker: Worker | null;
  loadWaiter: LoadWaiter | null;
  loadCancel: (() => void) | null;
  /** Abort controllers for queued and active load requests on this slot. */
  loadAborts: Set<AbortController>;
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

/** Combine the caller's signal with the scheduler's internal cancel signal. */
function combineAbortSignals(a: AbortSignal | undefined, b: AbortSignal): AbortSignal {
  if (!a) return b;
  const anyFn = (AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }).any;
  if (typeof anyFn === 'function') {
    try { return anyFn([a, b]); } catch { /* fall through */ }
  }
  const ctrl = new AbortController();
  const onAbort = (): void => { try { ctrl.abort(); } catch { /* ignore */ } };
  if (a.aborted || b.aborted) ctrl.abort();
  else {
    a.addEventListener('abort', onAbort, { once: true });
    b.addEventListener('abort', onAbort, { once: true });
  }
  return ctrl.signal;
}

function dtypeFromDeviceString(device: string): string | undefined {
  const m = /\b(q4f16|q4|q8|fp16|fp32|int8|uint8|bnb4)\b/i.exec(String(device || ''));
  return m ? m[1]!.toLowerCase() : undefined;
}

export class QuiktoolsResourceScheduler {
  private readonly slots: Record<SlotId, SlotInternal>;
  private readonly listeners = new Set<(snap: RuntimeSnapshot[]) => void>();
  private readonly opts: SchedulerOptions;
  private localLocks = new Map<string, Promise<unknown>>();
  private builtInSessions = new Map<SlotId, BuiltInSession>();
  private builtInGenAborts = new Map<SlotId, AbortController>();
  private slotQueues: Record<SlotId, Promise<unknown>>;
  private requestSeq = 0;
  private lastProgress = new WeakMap<object, number>();

  constructor(options: SchedulerOptions) {
    this.opts = options;
    const make = (id: SlotId): SlotInternal => ({
      id,
      desiredModelId: null,
      loadedModelId: null,
      state: 'idle',
      loadState: 'READY',
      cacheHit: false,
      actualBytesDownloaded: 0,
      diagnostics: null,
      percent: 0,
      stage: '',
      device: '',
      detail: '',
      runtime: null,
      preferDevice: '',
      worker: null,
      loadWaiter: null,
      loadCancel: null,
      loadAborts: new Set<AbortController>(),
      jobs: new Map(),
      idleTimer: null,
      lastRecoveryAt: 0,
    });
    this.slots = { chat: make('chat'), vision: make('vision'), imggen: make('imggen'), voice: make('voice') };
    this.slotQueues = { chat: Promise.resolve(), vision: Promise.resolve(), imggen: Promise.resolve(), voice: Promise.resolve() };
  }

  /** Serialize load / offload / delete operations per slot so two runs never race. */
  private enqueueSlot<T>(slotId: SlotId, fn: () => Promise<T>): Promise<T> {
    const previous = this.slotQueues[slotId];
    const next = previous.catch(() => {}).then(fn);
    this.slotQueues[slotId] = next.catch(() => {});
    return next;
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
      loadState: s.loadState,
      cacheHit: s.cacheHit,
      actualBytesDownloaded: s.actualBytesDownloaded,
      percent: s.percent,
      stage: s.stage,
      device: s.device,
      detail: s.detail,
    }));
  }

  getSlotState(slot: SlotId): RuntimeSnapshot {
    return this.snapshot(slot)[0]!;
  }

  getSlotDiagnostics(slot: SlotId): ModelLoadDiagnostics | null {
    return this.slots[slot]?.diagnostics || null;
  }

  getDiagnostics(slot?: SlotId): ModelLoadDiagnostics[] {
    const list = slot ? [this.slots[slot]] : SLOT_IDS.map((id) => this.slots[id]);
    return list.map((s) => s.diagnostics).filter((d): d is ModelLoadDiagnostics => Boolean(d));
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

  /** Verify Cache Storage for complete cached model weights (device-level, works for guests too). */
  async isCached(modelId: string): Promise<boolean> {
    const manifest = getManifest(modelId);
    if (manifest?.runtime === 'builtin') return hasBuiltInAiApi();
    if (typeof caches !== 'undefined') {
      try {
        const res = await verifyModelCache(modelId, manifest?.integrity, {
          expectedDownloadBytes: manifest?.downloadBytes,
        });
        return Boolean(res.ok && res.complete !== false);
      } catch {
        // Fall through to metadata fallback only if Cache Storage throws.
      }
    }
    const meta = await getMeta(modelId);
    return Boolean(meta);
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
      const loadState: LoadingState | undefined = msg.loadState
        || (msg.stageKind === 'checking_cache' ? 'CHECKING_CACHE'
          : msg.stageKind === 'cache_hit' ? 'CACHE_HIT'
          : msg.stageKind === 'loading_cache' ? 'LOADING_FROM_CACHE'
          : msg.stageKind === 'verifying' ? 'VERIFYING'
          : msg.stageKind === 'initializing_gpu' || msg.stageKind === 'initializing' ? 'INITIALIZING_GPU'
          : msg.stageKind === 'downloading' ? 'DOWNLOADING'
          : undefined);
      if (msg.status === 'downloading' || loadState === 'DOWNLOADING') {
        this.setSlot(slot, {
          stage: stage || 'Downloading model weights…',
          percent: slot.percent,
          ...(loadState ? { loadState } : { loadState: 'DOWNLOADING' }),
        });
      } else if (msg.status === 'thinking' || msg.status === 'idle') {
        if (slot.state === 'loading' || slot.state === 'running' || slot.state === 'recovering') {
          this.setSlot(slot, {
            stage: stage || slot.stage,
            ...(loadState ? { loadState } : {}),
          });
        }
      }
      if (msg.device) slot.device = msg.device;
      if (slot.loadWaiter) {
        slot.loadWaiter.onStatus?.({ status: msg.status, stage, stageKind: msg.stageKind, loadState });
      }
      if (msg.requestId) {
        const job = slot.jobs.get(msg.requestId);
        if (job) job.onStatus?.({ status: msg.status, stage, stageKind: msg.stageKind, loadState });
      }
      return;
    }

    if (msg.type === 'PROGRESS') {
      const last = this.lastProgress.get(msg as object) || 0;
      this.lastProgress.set(msg as object, now);
      void last;
      const inferredState: LoadingState = msg.loadState
        || (msg.isCachedRead || slot.cacheHit ? 'LOADING_FROM_CACHE' : 'DOWNLOADING');
      const netBytes = Number(msg.networkBytes) || 0;
      if (netBytes > slot.actualBytesDownloaded) slot.actualBytesDownloaded = netBytes;
      if (slot.state === 'loading') {
        this.setSlot(slot, {
          percent: Math.max(0, Math.min(100, msg.percent)),
          loadState: inferredState,
        });
      } else {
        slot.percent = msg.percent;
      }
      this.resetLoadWatchdog(slot);
      const progressPayload = {
        percent: msg.percent,
        loadedMB: msg.loadedMB,
        totalMB: msg.totalMB,
        file: msg.file,
        networkBytes: msg.networkBytes,
        cacheBytes: msg.cacheBytes,
        isCachedRead: Boolean(msg.isCachedRead || slot.cacheHit),
        loadState: inferredState,
      };
      if (slot.loadWaiter) slot.loadWaiter.onProgress?.(progressPayload);
      if (msg.requestId) {
        const job = slot.jobs.get(msg.requestId);
        if (job) job.onProgress?.(progressPayload);
      }
      return;
    }

    if (msg.type === 'READY') {
      const waiter = slot.loadWaiter;
      if (waiter && (!msg.requestId || msg.requestId === waiter.requestId)) {
        slot.loadWaiter = null;
        slot.loadCancel = null;
        this.clearLoadWatchdog(slot);
        const readyNetBytes = typeof msg.networkBytes === 'number' ? msg.networkBytes : slot.actualBytesDownloaded;
        const cacheHit = typeof msg.cacheHit === 'boolean' ? msg.cacheHit : (slot.cacheHit || readyNetBytes === 0);
        this.setSlot(slot, {
          loadedModelId: msg.modelId,
          state: 'ready',
          loadState: 'READY',
          cacheHit,
          actualBytesDownloaded: readyNetBytes,
          percent: 100,
          stage: 'Ready',
          device: msg.device || msg.backend,
          detail: '',
        });
        waiter.resolve({
          cacheHit,
          cacheBackend: msg.cacheBackend || 'cache',
          artifactUrls: msg.artifactUrls,
          cachedArtifactCount: msg.cachedArtifactCount,
          networkBytes: readyNetBytes,
          cacheBytes: msg.cacheBytes,
          initDurationMs: msg.initDurationMs,
          gpuInitDurationMs: msg.gpuInitDurationMs,
        });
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

  load(slotId: SlotId, options: LoadOptions): Promise<{ modelId: string; runtime: RuntimeKind; device: string; manifest: ModelManifest }> {
    const slot = this.slots[slotId];
    const ctrl = new AbortController();
    slot.loadAborts.add(ctrl);
    return this.enqueueSlot(slotId, async () => {
      if (ctrl.signal.aborted) {
        if (slot.state === 'loading') this.setSlot(slot, { state: 'offloaded', stage: 'Download cancelled', percent: 0, detail: '' });
        throw createAbortError('Cancelled');
      }
      return this.loadInternal(slotId, options, ctrl.signal);
    }).finally(() => {
      slot.loadAborts.delete(ctrl);
    });
  }

  private async loadInternal(
    slotId: SlotId,
    options: LoadOptions,
    internalSignal: AbortSignal,
  ): Promise<{ modelId: string; runtime: RuntimeKind; device: string; manifest: ModelManifest }> {
    const slot = this.slots[slotId];
    const signal = combineAbortSignals(options.signal, internalSignal);
    if (signal.aborted) throw createAbortError('Cancelled');
    const resolved = await this.resolveRuntime(options.modelId, options.runtime, options.preferDevice, options.fallbackModelId);
    const { modelId, runtime, manifest } = resolved;
    const prefer = resolved.preferDevice;
    slot.desiredModelId = slot.desiredModelId || options.modelId;
    if (signal.aborted) throw createAbortError('Cancelled');

    if (slot.loadedModelId === modelId && (slot.worker || this.builtInSessions.has(slotId)) && (slot.state === 'ready' || slot.state === 'running') && !options.force) {
      if (slot.desiredModelId !== modelId) slot.desiredModelId = modelId;
      await touchMeta(modelId);
      return { modelId, runtime, device: slot.device, manifest };
    }

    // Switching models: offload the resident one first (never deletes cache).
    if (slot.worker || this.builtInSessions.has(slotId) || slot.loadedModelId || slot.loadWaiter) {
      await this.offloadInternal(slotId, 'switch-model');
    }
    if (signal.aborted) throw createAbortError('Cancelled');

    if (runtime === 'builtin') {
      return this.loadBuiltInModel(slot, options.modelId, manifest, options, signal);
    }

    const loadStartedAt = Date.now();
    const originInfo = checkOriginContext();
    this.setSlot(slot, {
      desiredModelId: options.modelId,
      state: 'loading',
      loadState: 'CHECKING_CACHE',
      cacheHit: false,
      actualBytesDownloaded: 0,
      percent: 0,
      stage: 'Checking storage…',
      device: '',
      detail: '',
      runtime,
      preferDevice: prefer,
    });
    options.onStatus?.({ status: 'thinking', stage: 'Checking storage…', stageKind: 'checking_cache', loadState: 'CHECKING_CACHE' });

    const existingMeta = await getMeta(modelId);
    const cached = await this.isCached(modelId);
    const deviceCaps = await probeDevice();
    const compat = assessModelCompatibility(manifest, deviceCaps, { cached, preferDevice: prefer });
    if (!cached && compat.verdict === 'blocked') {
      this.setSlot(slot, { state: 'failed', loadState: 'ERROR', stage: 'Model incompatible', detail: compat.reason });
      throw new SchedulerError('compatibility', compat.reason);
    }
    let persistedStatus = deviceCaps.persisted;
    if (!cached) {
      const quota = await checkQuotaFor(manifest);
      if (!quota.ok) {
        this.setSlot(slot, { state: 'failed', loadState: 'ERROR', stage: 'Insufficient storage', detail: quota.message || 'Not enough storage.' });
        throw new SchedulerError('quota', quota.message || 'Not enough storage for this model.');
      }
      persistedStatus = await ensurePersisted();
      if (!persistedStatus) {
        this.notice('Persistent storage was not granted by this browser; cached models remain in normal browser storage and may be evicted under disk pressure.', 'warn');
      }
    }

    const url = this.workerForRuntime(slotId, runtime);
    if (!url) throw new SchedulerError('runtime', 'No worker is configured for this model type.');
    const worker = this.spawnWorker(slot, url);
    const requestId = this.nextRequestId('load');
    const initialLoadState: LoadingState = cached ? 'LOADING_FROM_CACHE' : 'DOWNLOADING';
    if (cached) {
      options.onStatus?.({ status: 'thinking', stage: 'Cached model found. Loading cached model…', stageKind: 'cache_hit', loadState: 'CACHE_HIT' });
    }
    this.setSlot(slot, {
      desiredModelId: options.modelId,
      state: 'loading',
      loadState: initialLoadState,
      cacheHit: cached,
      percent: 0,
      stage: cached ? 'Loading cached model…' : 'Downloading model…',
      device: '',
      detail: '',
      runtime,
      preferDevice: prefer,
    });
    options.onStatus?.({
      status: cached ? 'thinking' : 'downloading',
      stage: cached ? 'Loading cached model…' : 'Downloading model…',
      stageKind: cached ? 'loading_cache' : 'downloading',
      loadState: initialLoadState,
    });

    type ReadyTelemetry = {
      cacheHit?: boolean;
      cacheBackend?: 'cache' | 'indexeddb' | 'none';
      artifactUrls?: string[];
      cachedArtifactCount?: number;
      networkBytes?: number;
      cacheBytes?: number;
      initDurationMs?: number;
      gpuInitDurationMs?: number;
    };
    const needsGpuLock = runtime === 'webllm' || prefer !== 'wasm';
    const runLoad = (): Promise<ReadyTelemetry | undefined> => new Promise<ReadyTelemetry | undefined>((resolve, reject) => {
      if (signal.aborted) { reject(createAbortError('Cancelled')); return; }
      slot.loadWaiter = { requestId, resolve, reject, onStatus: options.onStatus, onProgress: options.onProgress };
      slot.loadedModelId = modelId;
      const cancelThisLoad = (): void => {
        if (slot.loadCancel !== cancelThisLoad) return;
        slot.loadCancel = null;
        try { worker.postMessage({ type: 'STOP', requestId: this.nextRequestId('stop') } satisfies WorkerRequest); } catch { /* ignore */ }
        terminateWorker(worker);
        if (slot.worker === worker) slot.worker = null;
        const waiter = slot.loadWaiter;
        slot.loadWaiter = null;
        this.clearLoadWatchdog(slot);
        slot.loadedModelId = null;
        waiter?.reject(new SchedulerError('stopped', 'cancelled'));
      };
      slot.loadCancel = cancelThisLoad;
      const onAbort = (): void => { cancelThisLoad(); };
      signal.addEventListener('abort', onAbort, { once: true });
      const cleanupAbort = (): void => { signal.removeEventListener('abort', onAbort); };
      const done = (fn: () => void): void => { cleanupAbort(); fn(); };
      slot.loadWaiter.resolve = (info) => done(() => resolve(info));
      slot.loadWaiter.reject = (err) => done(() => reject(err));

      this.resetLoadWatchdog(slot);
      try {
        worker.postMessage({
          type: 'LOAD',
          requestId,
          modelId,
          runtime,
          preferDevice: prefer,
          preferredDtype: existingMeta?.dtype,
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
      const telemetry = needsGpuLock
        ? await this.withGpuLock(signal, runLoad)
        : await this.withLocalMutex(`slot:${slotId}`, runLoad);
      // Verify downloaded/cached files before recording installation metadata.
      let verifiedAt: string | undefined;
      let verifiedBytes: number | undefined;
      let verifiedUrls: string[] = telemetry?.artifactUrls || [];
      let verifiedCount = telemetry?.cachedArtifactCount || verifiedUrls.length;
      let cacheBackend: 'cache' | 'indexeddb' | 'none' = telemetry?.cacheBackend || (typeof caches !== 'undefined' ? 'cache' : 'indexeddb');
      if (typeof caches !== 'undefined') {
        if (!cached) {
          options.onStatus?.({ status: 'thinking', stage: 'Verifying files…', stageKind: 'verifying', loadState: 'VERIFYING' });
        }
        const verification = await verifyModelCache(modelId, manifest.integrity, { expectedDownloadBytes: manifest.downloadBytes }).catch(() => null);
        if (verification && verification.exists && !verification.ok) {
          this.notice(`Model verification warning for ${manifest.displayName}: ${verification.reason || 'incomplete cache'}.`, 'warn');
        } else if (verification && verification.ok) {
          verifiedAt = new Date().toISOString();
          verifiedBytes = verification.verifiedBytes;
          if (!verifiedUrls.length && verification.artifactUrls?.length) verifiedUrls = verification.artifactUrls;
          if (!verifiedCount && verification.files) verifiedCount = verification.files;
          if (verification.cacheBackend) cacheBackend = verification.cacheBackend;
        }
      }
      const storageAfter = await refreshStorage().catch(() => ({ quota: deviceCaps.storageQuota, usage: deviceCaps.storageUsage, free: deviceCaps.storageFree }));
      const totalInitMs = telemetry?.initDurationMs ?? Math.max(0, Date.now() - loadStartedAt);
      const effectiveHit = telemetry?.cacheHit ?? cached;
      const actualNetBytes = effectiveHit ? 0 : Math.max(0, telemetry?.networkBytes ?? verifiedBytes ?? 0);
      slot.cacheHit = effectiveHit;
      slot.actualBytesDownloaded = actualNetBytes;
      slot.diagnostics = {
        origin: originInfo.origin,
        modelId,
        modelVersion: manifest.version || '1.0',
        artifactUrls: verifiedUrls.length ? verifiedUrls : (manifest.artifactLocation ? [manifest.artifactLocation] : []),
        cacheBackend,
        cacheHit: effectiveHit,
        cachedArtifactCount: verifiedCount,
        estimatedStorageUsage: storageAfter.usage,
        storageQuota: storageAfter.quota,
        persisted: persistedStatus,
        actualBytesDownloaded: actualNetBytes,
        cachedBytesRead: effectiveHit ? (telemetry?.cacheBytes ?? verifiedBytes ?? manifest.downloadBytes) : 0,
        initDurationMs: totalInitMs,
        gpuInitDurationMs: telemetry?.gpuInitDurationMs ?? 0,
        loadState: 'READY',
        updatedAt: new Date().toISOString(),
      };
      // READY handler set state to ready and loadedModelId. Mark installed only now.
      const now = new Date().toISOString();
      await putMeta({
        modelId,
        version: manifest.version,
        runtime,
        bytes: verifiedBytes || manifest.downloadBytes,
        installedAt: existingMeta?.installedAt || now,
        lastUsedAt: now,
        device: slot.device || existingMeta?.device,
        dtype: dtypeFromDeviceString(slot.device) || existingMeta?.dtype,
        ...(verifiedAt ? { verifiedAt, verifiedBytes } : {}),
      });
      this.scheduleIdleOffload(slotId);
      return { modelId, runtime, device: slot.device, manifest };
    } catch (err) {
      this.clearLoadWatchdog(slot);
      const rawName = String((err as { name?: string })?.name || '');
      const rawMessage = String((err as Error)?.message || err || 'Model load failed.');
      const isQuotaErr = rawName === 'QuotaExceededError' || /quotaexceeded|insufficient storage/i.test(rawMessage);
      const error = err instanceof SchedulerError
        ? err
        : new SchedulerError(
          signal.aborted || rawName === 'AbortError' ? 'stopped' : (isQuotaErr ? 'quota' : errorCodeFromMessage(rawMessage)),
          isQuotaErr ? 'Browser storage quota was exceeded while caching this model. Free space or try a smaller model.' : rawMessage,
        );
      if (slot.worker === worker) { terminateWorker(worker); slot.worker = null; }
      slot.loadWaiter = null;
      slot.loadCancel = null;
      slot.loadedModelId = null;
      slot.diagnostics = {
        origin: originInfo.origin,
        modelId,
        modelVersion: manifest.version || '1.0',
        artifactUrls: manifest.artifactLocation ? [manifest.artifactLocation] : [],
        cacheBackend: typeof caches !== 'undefined' ? 'cache' : 'indexeddb',
        cacheHit: cached,
        cachedArtifactCount: 0,
        estimatedStorageUsage: deviceCaps.storageUsage,
        storageQuota: deviceCaps.storageQuota,
        persisted: persistedStatus,
        actualBytesDownloaded: slot.actualBytesDownloaded,
        cachedBytesRead: 0,
        initDurationMs: Math.max(0, Date.now() - loadStartedAt),
        gpuInitDurationMs: 0,
        loadState: 'ERROR',
        lastError: error.message,
        updatedAt: new Date().toISOString(),
      };
      if (error.code === 'stopped') {
        this.setSlot(slot, { state: 'offloaded', loadState: 'ERROR', stage: 'Download cancelled', percent: 0, detail: '' });
      } else {
        this.setSlot(slot, { state: 'failed', loadState: 'ERROR', stage: 'Model could not start', detail: error.message });
        // Never mark a model installed after a failed initialization.
      }
      throw error;
    }
  }

  /** Cancel every queued or active model load on a slot immediately. */
  abortLoad(slotId: SlotId): void {
    const slot = this.slots[slotId];
    if (slot.loadAborts.size) {
      const list = Array.from(slot.loadAborts);
      slot.loadAborts.clear();
      for (const ctrl of list) {
        try { ctrl.abort(); } catch { /* ignore */ }
      }
    }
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

  private async loadBuiltInModel(
    slot: SlotInternal,
    desiredId: string,
    manifest: ModelManifest,
    options: LoadOptions,
    signal: AbortSignal,
  ): Promise<{ modelId: string; runtime: RuntimeKind; device: string; manifest: ModelManifest }> {
    if (!hasBuiltInAiApi()) {
      const msg = 'Chrome Built-in AI (Gemini Nano) is not available in this browser.';
      this.setSlot(slot, { desiredModelId: desiredId, state: 'failed', loadState: 'ERROR', stage: 'Chrome Built-in AI unavailable', detail: msg });
      throw new SchedulerError('compatibility', msg);
    }
    this.setSlot(slot, {
      desiredModelId: desiredId,
      state: 'loading',
      loadState: 'CHECKING_CACHE',
      cacheHit: true,
      actualBytesDownloaded: 0,
      percent: 10,
      stage: 'Checking Chrome Built-in AI…',
      device: 'chrome · gemini-nano',
      detail: '',
      runtime: 'builtin',
      preferDevice: '',
    });
    options.onStatus?.({ status: 'thinking', stage: 'Checking Chrome Built-in AI…', stageKind: 'checking_cache', loadState: 'CHECKING_CACHE' });
    const avail = await probeBuiltInAiAvailability();
    if (avail === 'unavailable') {
      const msg = 'Gemini Nano is currently unavailable in Chrome. Enable Chrome Built-in AI flags or choose a downloadable model.';
      this.setSlot(slot, { state: 'failed', loadState: 'ERROR', stage: 'Chrome Built-in AI unavailable', detail: msg });
      throw new SchedulerError('compatibility', msg);
    }
    if (signal.aborted) throw createAbortError('Cancelled');

    const g = globalThis as unknown as {
      LanguageModel?: { create: (opts?: Record<string, unknown>) => Promise<BuiltInSession> };
      ai?: { languageModel?: { create: (opts?: Record<string, unknown>) => Promise<BuiltInSession> } };
    };
    const api = g.LanguageModel && typeof g.LanguageModel.create === 'function'
      ? g.LanguageModel
      : g.ai?.languageModel;
    if (!api || typeof api.create !== 'function') {
      throw new SchedulerError('compatibility', 'Chrome Prompt API is unavailable.');
    }

    const session = await api.create({
      signal,
      monitor: (m: { addEventListener?: (ev: string, cb: (e: { loaded?: number; total?: number }) => void) => void }) => {
        if (m && typeof m.addEventListener === 'function') {
          m.addEventListener('downloadprogress', (e) => {
            const total = Number(e?.total) || 1;
            const loaded = Number(e?.loaded) || 0;
            const pct = Math.min(99, Math.max(0, Math.round((loaded / total) * 100)));
            this.setSlot(slot, { state: 'loading', loadState: 'DOWNLOADING', percent: pct, stage: 'Preparing Gemini Nano…' });
            options.onProgress?.({ percent: pct, loadedMB: 0, totalMB: 0, file: 'Gemini Nano (Chrome)', loadState: 'DOWNLOADING' });
          });
        }
      },
    });
    if (signal.aborted) {
      try { session.destroy?.(); } catch { /* ignore */ }
      throw createAbortError('Cancelled');
    }
    this.builtInSessions.set(slot.id, session);
    this.setSlot(slot, {
      desiredModelId: desiredId,
      loadedModelId: manifest.id,
      state: 'ready',
      loadState: 'READY',
      cacheHit: true,
      actualBytesDownloaded: 0,
      percent: 100,
      stage: 'Ready (Chrome Built-in AI)',
      device: 'chrome · gemini-nano',
      detail: 'Gemini Nano · 0 MB download',
      runtime: 'builtin',
    });
    options.onStatus?.({ status: 'idle', stage: 'Ready (Chrome Built-in AI)', loadState: 'READY' });
    this.scheduleIdleOffload(slot.id);
    return { modelId: manifest.id, runtime: 'builtin', device: 'chrome · gemini-nano', manifest };
  }

  private async generateWithBuiltInAi(slot: SlotInternal, req: GenerateRequest): Promise<GenerateResult> {
    const baseSession = this.builtInSessions.get(slot.id);
    if (!baseSession) throw new SchedulerError('load', 'Chrome Built-in AI session is not ready.');
    const requestId = this.nextRequestId('gen');
    const ctrl = new AbortController();
    const signal = combineAbortSignals(req.signal, ctrl.signal);
    this.builtInGenAborts.set(slot.id, ctrl);
    this.setSlot(slot, { state: 'running', stage: 'Thinking…' });

    const g = globalThis as unknown as {
      LanguageModel?: { create: (opts?: Record<string, unknown>) => Promise<BuiltInSession> };
      ai?: { languageModel?: { create: (opts?: Record<string, unknown>) => Promise<BuiltInSession> } };
    };
    const isModernPromptApi = Boolean(g.LanguageModel && typeof g.LanguageModel.create === 'function');
    let tempSession: BuiltInSession | null = null;
    try {
      const systemMsg = req.messages.find((m) => m.role === 'system')?.content || '';
      const turns = req.messages.filter((m) => m.role !== 'system');
      const lastUser = turns[turns.length - 1]?.content || '';
      const prior = turns.slice(0, -1);

      let activeSession = baseSession;
      if (isModernPromptApi && g.LanguageModel) {
        const initialPrompts: Array<{ role: string; content: string }> = [];
        if (systemMsg) initialPrompts.push({ role: 'system', content: systemMsg });
        for (const t of prior) {
          if (t.role === 'user' || t.role === 'assistant') {
            initialPrompts.push({ role: t.role, content: t.content });
          }
        }
        tempSession = await g.LanguageModel.create({
          ...(initialPrompts.length ? { initialPrompts } : {}),
          signal,
        });
        activeSession = tempSession;
      }

      const promptInput = isModernPromptApi
        ? lastUser
        : [
            systemMsg ? `System: ${systemMsg}` : '',
            ...prior.map((t) => `${t.role === 'assistant' ? 'Assistant' : 'User'}: ${t.content}`),
            `User: ${lastUser}`,
          ].filter(Boolean).join('\n\n');

      let fullText = '';
      let stopped = false;
      if (typeof activeSession.promptStreaming === 'function') {
        const stream = activeSession.promptStreaming(promptInput, { signal });
        for await (const chunk of stream) {
          if (signal.aborted) { stopped = true; break; }
          const part = String(chunk || '');
          if (!part) continue;
          if (!isModernPromptApi && part.startsWith(fullText)) {
            const delta = part.slice(fullText.length);
            fullText = part;
            if (delta) req.onChunk?.(delta);
          } else {
            fullText += part;
            req.onChunk?.(part);
          }
        }
      } else {
        fullText = String(await activeSession.prompt(promptInput, { signal }) || '');
        if (fullText) req.onChunk?.(fullText);
      }
      this.setSlot(slot, { state: 'ready', stage: 'Ready (Chrome Built-in AI)' });
      return { requestId, text: fullText, stopped, device: 'chrome · gemini-nano' };
    } catch (err) {
      if (signal.aborted || (err as { name?: string })?.name === 'AbortError') {
        this.setSlot(slot, { state: 'ready', stage: 'Ready (Chrome Built-in AI)' });
        return { requestId, text: '', stopped: true, device: 'chrome · gemini-nano' };
      }
      const msg = String((err as Error)?.message || err || 'Chrome Built-in AI generation failed.');
      this.setSlot(slot, { state: 'ready', stage: 'Needs attention', detail: msg });
      throw new SchedulerError(errorCodeFromMessage(msg), msg);
    } finally {
      this.builtInGenAborts.delete(slot.id);
      if (tempSession) {
        try { tempSession.destroy?.(); } catch { /* ignore */ }
      }
      this.scheduleIdleOffload(slot.id);
    }
  }

  async generate(slotId: SlotId, req: GenerateRequest): Promise<GenerateResult> {
    const slot = this.slots[slotId];
    const targetModelId = req.modelId || slot.desiredModelId || 'onnx-community/Qwen3-0.6B-ONNX';
    const manifest = getManifest(targetModelId);
    const runtime = req.runtime || (manifest ? manifest.runtime : undefined);
    const wantWasm = req.preferDevice === 'wasm';
    const currentWasm = slot.preferDevice === 'wasm' || slot.device.includes('wasm');
    const modeMismatch = req.preferDevice ? (wantWasm !== currentWasm && !slot.device.includes('onnx · webgpu') && !slot.device.includes('webllm')) || (wantWasm && slot.runtime !== 'transformers') : false;
    const hasResident = Boolean(slot.worker || this.builtInSessions.has(slotId));
    const needsLoad = !hasResident || slot.loadedModelId !== targetModelId || (runtime !== 'builtin' && modeMismatch);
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
    if (slot.runtime === 'builtin' && this.builtInSessions.has(slotId)) {
      return this.generateWithBuiltInAi(slot, req);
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
    const builtInAbort = this.builtInGenAborts.get(slotId);
    if (builtInAbort) {
      try { builtInAbort.abort(); } catch { /* ignore */ }
    }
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
      const t = slot.idleTimer as unknown as { unref?: () => void };
      if (typeof t?.unref === 'function') t.unref();
      return;
    }
    slot.idleTimer = setTimeout(() => { void this.offload(slotId, 'idle'); }, IDLE_OFFLOAD_MS);
    const t = slot.idleTimer as unknown as { unref?: () => void };
    if (typeof t?.unref === 'function') t.unref();
  }

  /** Release GPU/RAM memory. Cached weights on disk are NEVER touched. */
  async offload(slotId: SlotId, reason = 'user'): Promise<void> {
    // Cancel queued/active loads first, then queue the release behind any running operation.
    this.abortLoad(slotId);
    return this.enqueueSlot(slotId, () => this.offloadInternal(slotId, reason));
  }

  private async offloadInternal(slotId: SlotId, reason = 'user'): Promise<void> {
    const slot = this.slots[slotId];
    if (slot.idleTimer) { clearTimeout(slot.idleTimer); slot.idleTimer = null; }
    if (slot.loadWaiter) {
      this.setSlot(slot, { state: 'unloading', stage: 'Cancelling model load…' });
      slot.loadCancel?.();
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
    if (this.builtInSessions.has(slotId)) {
      const s = this.builtInSessions.get(slotId);
      this.builtInSessions.delete(slotId);
      try { s?.destroy?.(); } catch { /* ignore */ }
      slot.loadedModelId = null;
      slot.device = '';
      this.setSlot(slot, { state: 'offloaded', percent: 0, stage: 'Offloaded', device: '' });
      return;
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
    // 1. Release any slot that holds or is loading this model.
    for (const id of SLOT_IDS) {
      const slot = this.slots[id];
      if (slot.loadedModelId === modelId || slot.desiredModelId === modelId) {
        this.abortLoad(id);
        await this.offload(id, 'delete-model');
        if (slot.desiredModelId === modelId) {
          slot.desiredModelId = null;
        }
        if (slot.diagnostics && slot.diagnostics.modelId === modelId) {
          slot.diagnostics = null;
        }
      }
    }
    // 2. For WebLLM, ask a temporary worker to clear its internal cache index too.
    if (runtime === 'webllm' && this.opts.workerUrls.llm) {
      try {
        const worker = new Worker(this.opts.workerUrls.llm);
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
          const timer = setTimeout(finish, 4000);
          worker.onmessage = (ev: MessageEvent) => {
            const data = ev.data as WorkerEvent;
            if (data && (data.type === 'UNLOADED' || data.type === 'ERROR') && data.requestId === requestId) finish();
          };
          worker.onerror = finish;
          worker.postMessage({ type: 'DELETE_CACHE', requestId, modelId } satisfies WorkerRequest);
        });
      } catch {
        /* fall through to direct cache sweep */
      }
    }
    // 3. Direct Cache Storage sweep for this model's files.
    try {
      await deleteModelCacheFiles(modelId);
    } catch {
      /* ignore */
    }
    // 4. Remove device metadata.
    await deleteMeta(modelId);
    for (const id of SLOT_IDS) {
      const slot = this.slots[id];
      if (!slot.loadedModelId && !slot.desiredModelId) {
        this.setSlot(slot, { state: 'idle', loadState: 'READY', cacheHit: false, actualBytesDownloaded: 0, stage: 'Model removed from this device', percent: 0 });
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

  /** Detect models whose browser cache was evicted and models with newer manifest versions. */
  async reconcileCaches(): Promise<CacheReconciliation> {
    const report = await reconcileModelCaches(MODEL_MANIFESTS);
    if (report.evicted.length) {
      for (const ev of report.evicted) {
        const chatSlot = this.slots.chat;
        if (!chatSlot.loadedModelId && chatSlot.desiredModelId === ev.modelId) {
          this.setSlot(chatSlot, { state: 'idle', stage: 'Cached model was cleared by your browser', detail: 'Re-download to continue using AI.' });
        }
      }
    }
    return report;
  }

  /** Pick an existing cached + compatible chat model on subsequent visits so it can auto-load without re-downloading. */
  async pickAutoLoadModel(preferredId?: string): Promise<{ modelId: string; manifest: ModelManifest; compatibility: ModelCompatibility } | null> {
    const device = await probeDevice();
    const reconciliation = await this.reconcileCaches();
    const installedSorted = reconciliation.installed
      .slice()
      .sort((a, b) => String(b.lastUsedAt || '').localeCompare(String(a.lastUsedAt || '')));
    const candidates: string[] = [];
    if (preferredId) candidates.push(preferredId);
    for (const meta of installedSorted) {
      if (!candidates.includes(meta.modelId)) candidates.push(meta.modelId);
    }
    for (const m of MODEL_MANIFESTS) {
      if (m.task === 'chat' && !candidates.includes(m.id)) candidates.push(m.id);
    }
    for (const id of candidates) {
      const manifest = getManifest(id);
      if (!manifest || manifest.task !== 'chat') continue;
      const cached = await this.isCached(id);
      if (!cached) continue;
      const compatibility = assessModelCompatibility(manifest, device, { cached: true });
      if (compatibility.allowed) return { modelId: id, manifest, compatibility };
    }
    return null;
  }
}
