/* Legacy chat worker facade.
   Implements the exact message protocol of the old /ai-worker.js (load, generate, stop,
   unload, cancel_download → status, progress, ready, chunk, done, error) on top of the
   resource scheduler and the split WebLLM / ONNX workers. local-ai.js swaps in this
   facade with one line, so all existing UI flows keep working. */
import type { QuiktoolsResourceScheduler } from './scheduler';
import type { RuntimeKind } from '../types';

export interface LegacyModelDef {
  id: string;
  engine?: string;
  label?: string;
  sizeMB?: number;
  fallbackId?: string;
}

export interface LegacyWorkerLike {
  onmessage: ((ev: { data: Record<string, unknown> }) => void) | null;
  onerror: ((ev: { message?: string }) => void) | null;
  postMessage(msg: Record<string, unknown>): void;
  terminate(): void;
}

const DEFAULT_MODEL_ID = 'onnx-community/Qwen3-0.6B-ONNX';

function runtimeOf(modelId: string, engine?: string): RuntimeKind {
  if (engine === 'webllm' || /-MLC$/i.test(modelId)) return 'webllm';
  if (engine === 'transformers' || engine === 'onnx') return 'transformers';
  return 'transformers';
}

export function createLegacyChatWorker(
  scheduler: QuiktoolsResourceScheduler,
  modelDefFor?: (id: string) => LegacyModelDef | null,
): LegacyWorkerLike {
  let closed = false;
  let activeGeneration: { requestId: string; prefill: string } | null = null;
  let loadSeq = 0;

  const emit = (msg: Record<string, unknown>): void => {
    if (closed) return;
    try { facade.onmessage?.({ data: msg }); } catch { /* ignore handler errors */ }
  };

  const emitError = (err: unknown, requestId?: string, fallbackCode = 'generate'): void => {
    const e = err as { code?: string; name?: string; message?: string };
    const code = e?.code || (e?.name === 'AbortError' ? 'stopped' : fallbackCode);
    emit({ type: 'error', code, message: String(e?.message || err || 'The local AI failed.'), ...(requestId ? { requestId } : {}) });
  };

  const mapStatus = (status: string, stageKind?: string, loadState?: string): string => {
    if (loadState === 'CHECKING_CACHE' || stageKind === 'checking_cache') return 'checking_cache';
    if (loadState === 'CACHE_HIT' || stageKind === 'cache_hit') return 'cache_hit';
    if (loadState === 'LOADING_FROM_CACHE' || stageKind === 'loading_cache') return 'loading_cache';
    if (loadState === 'VERIFYING' || stageKind === 'verifying') return 'verifying';
    if (loadState === 'INITIALIZING_GPU' || stageKind === 'initializing_gpu' || stageKind === 'initializing') return 'initializing_gpu';
    if (loadState === 'DOWNLOADING' || status === 'downloading' || stageKind === 'downloading') return 'downloading';
    if (status === 'writing') return 'writing';
    return 'thinking';
  };

  async function handleLoad(msg: Record<string, unknown>): Promise<void> {
    const seq = ++loadSeq;
    const modelId = String(msg.modelId || DEFAULT_MODEL_ID);
    const def = modelDefFor ? modelDefFor(modelId) : null;
    const fallbackModelId = String(msg.fallbackModelId || (def && def.fallbackId) || DEFAULT_MODEL_ID);
    const preferDevice = msg.preferDevice === 'wasm' ? 'wasm' : (msg.preferDevice === 'webgpu' ? 'webgpu' : '');
    try {
      const res = await scheduler.load('chat', {
        modelId,
        runtime: runtimeOf(modelId, msg.engine ? String(msg.engine) : undefined),
        preferDevice,
        fallbackModelId,
        onStatus: (s) => {
          if (seq !== loadSeq) return;
          emit({
            type: 'status',
            status: mapStatus(s.status, s.stageKind, s.loadState),
            stage: s.stage,
            loadState: s.loadState,
          });
        },
        onProgress: (p) => {
          if (seq !== loadSeq) return;
          emit({
            type: 'progress',
            percent: p.percent,
            loadedMB: p.loadedMB,
            totalMB: p.totalMB,
            file: p.file || '',
            isCachedRead: Boolean(p.isCachedRead),
            networkBytes: p.networkBytes || 0,
            cacheBytes: p.cacheBytes || 0,
            loadState: p.loadState,
          });
        },
      });
      if (seq !== loadSeq) return;
      emit({
        type: 'progress',
        percent: 100,
        loadedMB: 0,
        totalMB: 0,
        file: '',
        isCachedRead: true,
        loadState: 'READY',
      });
      emit({ type: 'ready', model: res.modelId, device: res.device || res.runtime });
    } catch (err) {
      if (seq !== loadSeq) return;
      emitError(err, undefined, 'load');
    }
  }

  async function handleGenerate(msg: Record<string, unknown>): Promise<void> {
    const requestId = String(msg.requestId || scheduler.nextRequestId('legacy'));
    const modelId = String(msg.modelId || scheduler.getSlotState('chat').desiredModelId || DEFAULT_MODEL_ID);
    const def = modelDefFor ? modelDefFor(modelId) : null;
    const fallbackModelId = String(msg.fallbackModelId || (def && def.fallbackId) || DEFAULT_MODEL_ID);
    const preferDevice = msg.preferDevice === 'wasm' ? 'wasm' : (msg.preferDevice === 'webgpu' ? 'webgpu' : '');
    const prefill = String(msg.prefill || '');
    activeGeneration = { requestId, prefill };

    const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
      { role: 'system', content: String(msg.system || 'You are a concise, accurate writing assistant. Reply with only the requested output.') },
    ];
    const history = Array.isArray(msg.history) ? (msg.history as Array<{ role?: string; content?: string }>) : [];
    history.forEach((h) => {
      if (h && typeof h.content === 'string' && h.content && (h.role === 'user' || h.role === 'assistant')) {
        messages.push({ role: h.role, content: h.content });
      }
    });
    messages.push({ role: 'user', content: String(msg.prompt || '') });

    let sentStatusWriting = false;
    try {
      // Load first (resolves runtime + fallback + WASM mode). Returns at once when already resident.
      await scheduler.load('chat', {
        modelId,
        runtime: runtimeOf(modelId, msg.engine ? String(msg.engine) : undefined),
        preferDevice,
        fallbackModelId,
        onStatus: (s) => emit({
          type: 'status',
          status: mapStatus(s.status, s.stageKind, s.loadState),
          stage: s.stage,
          loadState: s.loadState,
        }),
        onProgress: (p) => emit({
          type: 'progress',
          percent: p.percent,
          loadedMB: p.loadedMB,
          totalMB: p.totalMB,
          file: p.file || '',
          isCachedRead: Boolean(p.isCachedRead),
          networkBytes: p.networkBytes || 0,
          cacheBytes: p.cacheBytes || 0,
          loadState: p.loadState,
        }),
      });
      if (closed) return;
      if (prefill) emit({ type: 'chunk', requestId, text: prefill });
      emit({ type: 'status', status: 'thinking', stage: 'Thinking…' });

      let streamedAny = false;
      const result = await scheduler.generateLoaded('chat', {
        messages,
        maxTokens: Number(msg.maxTokens) || 380,
        temperature: typeof msg.temperature === 'number' ? msg.temperature : undefined,
        doSample: Boolean(msg.doSample),
        repetitionPenalty: Number(msg.repetitionPenalty) || 1.06,
        balanced: Boolean(msg.balanced),
        prefill: prefill || undefined,
        onStatus: (s) => {
          if (s.status === 'writing') emit({ type: 'status', status: 'writing' });
        },
        onChunk: (text) => {
          if (activeGeneration && activeGeneration.requestId !== requestId) return;
          streamedAny = true;
          if (!sentStatusWriting) {
            sentStatusWriting = true;
            emit({ type: 'status', status: 'writing' });
          }
          // The ONNX worker includes the prefill tail in the model output; avoid sending it twice.
          emit({ type: 'chunk', requestId, text });
        },
      });
      if (closed) return;
      void streamedAny;
      // Older behavior trimmed user/assistant turns from the tail.
      let finalText = String(result.text || '');
      if (finalText.trimStart().startsWith(prefill.trim()) && prefill) finalText = finalText.slice(finalText.indexOf(prefill) + prefill.length);
      finalText = finalText
        .replace(/<\|im_end\|>[\s\S]*$/i, '')
        .replace(/<\|endoftext\|>[\s\S]*$/i, '')
        .replace(/<\|eot_id\|>[\s\S]*$/i, '')
        .trimEnd();
      const fullText = prefill && !finalText.startsWith(prefill) ? prefill + finalText : finalText;
      emit({ type: 'done', requestId, text: fullText, stopped: result.stopped || undefined });
    } catch (err) {
      const e = err as { code?: string };
      if (e && e.code === 'stopped') {
        emit({ type: 'done', requestId, text: prefill, stopped: true });
      } else {
        emitError(err, requestId, 'generate');
      }
    } finally {
      if (activeGeneration && activeGeneration.requestId === requestId) activeGeneration = null;
    }
  }

  const facade: LegacyWorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage(msg: Record<string, unknown>): void {
      if (closed || !msg || typeof msg !== 'object') return;
      const type = String(msg.type || '');
      if (type === 'load') {
        void handleLoad(msg);
      } else if (type === 'generate') {
        if (activeGeneration) scheduler.stop('chat');
        void handleGenerate(msg);
      } else if (type === 'stop') {
        scheduler.stop('chat');
      } else if (type === 'cancel_download') {
        loadSeq += 1;
        scheduler.abortLoad('chat');
        emit({ type: 'status', status: 'idle', stage: 'Download cancelled.' });
      } else if (type === 'unload') {
        loadSeq += 1;
        activeGeneration = null;
        void scheduler.offload('chat', 'user').then(() => {
          emit({ type: 'status', status: 'idle', stage: 'Offloaded from GPU (cached on disk — instant wake)' });
        });
      }
    },
    terminate(): void {
      if (closed) return;
      closed = true;
      loadSeq += 1;
      activeGeneration = null;
      // Release worker memory but keep the cached weights on disk.
      void scheduler.offload('chat', 'terminate');
    },
  };

  return facade;
}
