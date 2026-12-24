/* Message protocol shared between the main thread scheduler and dedicated workers. */
import type { LoadingState, ToolCall } from '../types';

export interface WorkerToolDef {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export type WorkerRequest =
  | {
      type: 'LOAD';
      requestId: string;
      modelId: string;
      runtime: 'webllm' | 'transformers' | 'onnx';
      preferDevice?: 'webgpu' | 'wasm' | '';
      /** Last working ONNX dtype for this model on this device (for example q4f16). */
      preferredDtype?: string;
      contextWindow?: number;
    }
  | {
      type: 'GENERATE';
      requestId: string;
      messages: { role: string; content: string }[];
      tools?: WorkerToolDef[];
      maxTokens?: number;
      temperature?: number;
      doSample?: boolean;
      repetitionPenalty?: number;
      prefill?: string;
      balanced?: boolean;
      rawPrompt?: string;
    }
  | {
      type: 'TASK';
      requestId: string;
      /** Vision/image-gen payload, for example image pixels and operation parameters. */
      payload: Record<string, unknown>;
    }
  | { type: 'STOP'; requestId: string; targetRequestId?: string }
  | { type: 'UNLOAD'; requestId: string }
  | { type: 'DELETE_CACHE'; requestId: string; modelId: string }
  | { type: 'CACHE_INFO'; requestId: string; modelId: string }
  | { type: 'PING'; requestId: string };

export type WorkerEvent =
  | {
      type: 'STATUS';
      requestId?: string;
      status: 'thinking' | 'writing' | 'downloading' | 'idle';
      stage?: string;
      stageKind?: 'downloading' | 'caching' | 'initializing' | 'checking_cache' | 'cache_hit' | 'verifying' | 'loading_cache' | 'initializing_gpu';
      loadState?: LoadingState;
      device?: string;
    }
  | {
      type: 'PROGRESS';
      requestId?: string;
      percent: number;
      loadedMB: number;
      totalMB: number;
      networkBytes?: number;
      cacheBytes?: number;
      isCachedRead?: boolean;
      loadState?: LoadingState;
      file?: string;
    }
  | {
      type: 'READY';
      requestId?: string;
      modelId: string;
      backend: string;
      device: string;
      cacheHit?: boolean;
      cacheBackend?: 'cache' | 'indexeddb' | 'none';
      artifactUrls?: string[];
      cachedArtifactCount?: number;
      networkBytes?: number;
      cacheBytes?: number;
      initDurationMs?: number;
      gpuInitDurationMs?: number;
    }
  | { type: 'CHUNK'; requestId: string; text: string }
  | { type: 'DONE'; requestId: string; text: string; toolCalls?: ToolCall[]; stopped?: boolean }
  | { type: 'ERROR'; requestId?: string; code: string; message: string }
  | { type: 'UNLOADED'; requestId?: string }
  | { type: 'CACHE_INFO'; requestId: string; modelId: string; cached: boolean; bytes?: number; files?: number }
  | { type: 'IMAGE_RESULT'; requestId: string; result: unknown };

export function errorCodeFromMessage(message: string): string {
  const text = String(message || '');
  if (/device.*lost|gpu.*lost|gpudevicelost/i.test(text)) return 'device_lost';
  if (/out of memory|oom|allocat|buffer.*size|memory/i.test(text)) return 'oom';
  if (/quotaexceeded|quota|insufficient storage|storage/i.test(text)) return 'quota';
  if (/cancelled|canceled|aborted|stopped/i.test(text)) return 'stopped';
  if (/network|fetch|download|load.*failed|failed to fetch|import/i.test(text)) return 'network';
  return 'runtime';
}
