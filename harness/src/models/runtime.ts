/* Provider-independent AIModelRuntime interface and scheduler adapter.
   Allows the Quiktools AI harness to work with WebLLM, Transformers.js, ONNX Runtime Web,
   or any future browser-compatible runtime without rewriting harness or tool orchestration. */
import type { ChatMessage, LoadingState, ModelLoadDiagnostics, RuntimeKind, SlotId, SlotState, ToolCall } from '../types';
import type { LoadOptions, QuiktoolsResourceScheduler } from './scheduler';
import type { WorkerToolDef } from './protocol';

export type Message = ChatMessage;

export interface GenerationOptions {
  modelId?: string;
  runtime?: RuntimeKind;
  preferDevice?: 'webgpu' | 'wasm' | '';
  fallbackModelId?: string;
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

export interface GenerationResult {
  requestId: string;
  text: string;
  toolCalls?: ToolCall[];
  stopped: boolean;
  device: string;
}

export interface GenerationChunk {
  delta: string;
  done?: boolean;
  toolCalls?: ToolCall[];
  stopped?: boolean;
  device?: string;
}

export interface RuntimeStatus {
  slot: SlotId;
  state: SlotState;
  loadState?: LoadingState;
  cacheHit?: boolean;
  actualBytesDownloaded?: number;
  modelId: string | null;
  desiredModelId: string | null;
  device: string;
  percent: number;
  stage: string;
  detail: string;
  diagnostics?: ModelLoadDiagnostics;
}

export interface AIModelRuntime {
  initialize(
    modelId: string,
    options?: Pick<GenerationOptions, 'runtime' | 'preferDevice' | 'fallbackModelId' | 'signal' | 'onStatus' | 'onProgress'>,
  ): Promise<void>;
  generate(messages: Message[], options?: GenerationOptions): Promise<GenerationResult>;
  stream(messages: Message[], options?: GenerationOptions): AsyncIterable<GenerationChunk>;
  unload(): Promise<void>;
  getStatus(): RuntimeStatus;
}

export class SchedulerAIModelRuntime implements AIModelRuntime {
  private readonly scheduler: QuiktoolsResourceScheduler;
  private readonly slot: SlotId;

  constructor(scheduler: QuiktoolsResourceScheduler, slot: SlotId = 'chat') {
    this.scheduler = scheduler;
    this.slot = slot;
  }

  async initialize(
    modelId: string,
    options: Pick<GenerationOptions, 'runtime' | 'preferDevice' | 'fallbackModelId' | 'signal' | 'onStatus' | 'onProgress'> = {},
  ): Promise<void> {
    this.scheduler.setDesiredModel(this.slot, modelId);
    await this.scheduler.load(this.slot, {
      modelId,
      runtime: options.runtime,
      preferDevice: options.preferDevice,
      fallbackModelId: options.fallbackModelId,
      signal: options.signal,
      onStatus: options.onStatus,
      onProgress: options.onProgress,
    });
  }

  async generate(messages: Message[], options: GenerationOptions = {}): Promise<GenerationResult> {
    return this.scheduler.generate(this.slot, {
      modelId: options.modelId,
      runtime: options.runtime,
      preferDevice: options.preferDevice,
      fallbackModelId: options.fallbackModelId,
      messages,
      tools: options.tools,
      maxTokens: options.maxTokens,
      temperature: options.temperature,
      doSample: options.doSample,
      repetitionPenalty: options.repetitionPenalty,
      prefill: options.prefill,
      balanced: options.balanced,
      signal: options.signal,
      firstTokenMs: options.firstTokenMs,
      stallMs: options.stallMs,
      onStatus: options.onStatus,
      onProgress: options.onProgress,
      onChunk: options.onChunk,
    });
  }

  async *stream(messages: Message[], options: GenerationOptions = {}): AsyncIterable<GenerationChunk> {
    const queue: GenerationChunk[] = [];
    let wake: (() => void) | null = null;
    let finished = false;
    let failure: unknown = null;

    const push = (chunk: GenerationChunk): void => {
      queue.push(chunk);
      if (wake) {
        const fn = wake;
        wake = null;
        fn();
      }
    };

    const runPromise = this.generate(messages, {
      ...options,
      onChunk: (delta) => {
        options.onChunk?.(delta);
        push({ delta });
      },
    }).then(
      (res) => {
        push({ delta: '', done: true, toolCalls: res.toolCalls, stopped: res.stopped, device: res.device });
        finished = true;
      },
      (err) => {
        failure = err;
        finished = true;
        if (wake) {
          const fn = wake;
          wake = null;
          fn();
        }
      },
    );

    while (!finished || queue.length > 0) {
      if (queue.length > 0) {
        yield queue.shift()!;
        continue;
      }
      await new Promise<void>((resolve) => { wake = resolve; });
    }
    await runPromise.catch(() => {});
    if (failure) throw failure;
  }

  async unload(): Promise<void> {
    await this.scheduler.offload(this.slot, 'runtime-unload');
  }

  getStatus(): RuntimeStatus {
    const snap = this.scheduler.getSlotState(this.slot);
    const diag = typeof this.scheduler.getSlotDiagnostics === 'function' ? this.scheduler.getSlotDiagnostics(this.slot) : null;
    return {
      slot: snap.slot,
      state: snap.state,
      loadState: snap.loadState,
      cacheHit: snap.cacheHit,
      actualBytesDownloaded: snap.actualBytesDownloaded,
      modelId: snap.loadedModelId,
      desiredModelId: snap.desiredModelId,
      device: snap.device,
      percent: snap.percent,
      stage: snap.stage,
      detail: snap.detail,
      diagnostics: diag || undefined,
    };
  }
}

export function createSchedulerRuntime(scheduler: QuiktoolsResourceScheduler, slot: SlotId = 'chat'): AIModelRuntime {
  return new SchedulerAIModelRuntime(scheduler, slot);
}
