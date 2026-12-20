import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import {
  analyzeAiRisk,
  analyzeGrammar,
  analyzePlagiarism,
  buildToolPrompt,
  computeTextStats,
  createInitialWritingState,
  writingReducer,
  type HistoryEntry,
  type WritingModeId,
  type WritingToolId,
} from '../state/writingMachine';

const PREFS_KEY = 'quickdoc-writing-prefs-v1';
const HIST_KEY = 'quickdoc-writing-history-v1';

function stripThinking(raw: string, done: boolean): string {
  let out = raw.replace(/<think>[\s\S]*?<\/think>/gi, '');
  if (!done) {
    const open = out.search(/<think>/i);
    if (open >= 0) out = out.slice(0, open);
    out = out.replace(/<\/?(?:t(?:h(?:i(?:n(?:k)?)?)?)?)?$/i, '');
  } else {
    out = out.replace(/<\/?think>/gi, '');
  }
  return out.replace(/^\s+/, '');
}

function loadSavedHistory(): HistoryEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(HIST_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function useWritingEngine() {
  const [state, dispatch] = useReducer(writingReducer, undefined, () => {
    const init = createInitialWritingState(loadSavedHistory());
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
      if (p && typeof p === 'object') {
        return {
          ...init,
          tool: p.tool || init.tool,
          mode: p.mode || init.mode,
          synonyms: p.synonyms || init.synonyms,
          language: p.language || init.language,
          tone: p.tone || init.tone,
          customInstruction: p.customInstruction || '',
          preferDevice: p.preferDevice || 'auto',
        };
      }
    } catch { /* ignore */ }
    return init;
  });

  const workerRef = useRef<Worker | null>(null);
  const rawRef = useRef('');
  const reqSeqRef = useRef(0);
  const activeReqRef = useRef('');
  const compareModeRef = useRef<'none' | 'left' | 'right'>('none');
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({
        tool: state.tool,
        mode: state.mode,
        synonyms: state.synonyms,
        language: state.language,
        tone: state.tone,
        customInstruction: state.customInstruction,
        preferDevice: state.preferDevice,
      }));
    } catch { /* ignore */ }
  }, [state.tool, state.mode, state.synonyms, state.language, state.tone, state.customInstruction, state.preferDevice]);

  useEffect(() => {
    try {
      localStorage.setItem(HIST_KEY, JSON.stringify(state.history));
    } catch { /* ignore */ }
  }, [state.history]);

  const checkOfflineCache = useCallback(async () => {
    let cached = false;
    try {
      if (typeof caches !== 'undefined') {
        for (const key of await caches.keys()) {
          const cache = await caches.open(key);
          const reqs = await cache.keys();
          if (reqs.some((r) => {
            const u = (r.url || '').toLowerCase();
            return /qwen3(?:\.5)?-(?:0\.6b|0\.8b)/.test(u) && (u.includes('.onnx') || u.includes('/onnx/') || u.includes('model'));
          })) {
            cached = true;
            break;
          }
        }
      }
    } catch { cached = false; }
    dispatch({ type: 'SET_OFFLINE_CACHED', cached });
    return cached;
  }, []);

  const ensureWorker = useCallback(() => {
    if (workerRef.current) return workerRef.current;
    const w = new Worker(new URL('../workers/ai.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent) => {
      const msg = ev.data || {};
      if (msg.requestId && activeReqRef.current && msg.requestId !== activeReqRef.current) {
        if (msg.type === 'chunk' || msg.type === 'done' || msg.type === 'error') return;
      }
      if (msg.type === 'progress') {
        dispatch({
          type: 'DOWNLOAD_PROGRESS',
          percent: msg.percent || 0,
          loadedMB: msg.loadedMB || 0,
          totalMB: msg.totalMB || 0,
          stage: msg.file ? `Downloading ${msg.file}…` : 'Downloading local AI…',
        });
      } else if (msg.type === 'ready') {
        dispatch({ type: 'MODEL_READY', device: msg.device || 'local' });
        void checkOfflineCache();
      } else if (msg.type === 'chunk') {
        rawRef.current += String(msg.text || '');
        const clean = stripThinking(rawRef.current, false);
        if (compareModeRef.current === 'left') dispatch({ type: 'COMPARE_UPDATE', side: 'left', text: clean });
        else if (compareModeRef.current === 'right') dispatch({ type: 'COMPARE_UPDATE', side: 'right', text: clean });
        else dispatch({ type: 'STREAM_CHUNK', text: clean });
      } else if (msg.type === 'done') {
        const finalText = stripThinking(String(msg.text || rawRef.current), true);
        if (compareModeRef.current === 'left') {
          dispatch({ type: 'COMPARE_UPDATE', side: 'left', text: finalText });
          compareModeRef.current = 'right';
          const cur = stateRef.current;
          const specB = buildToolPrompt('paraphraser', cur.compareRightMode, cur.sourceText.slice(0, 2200), {
            synonyms: cur.synonyms, language: cur.language, tone: cur.tone, customInstruction: cur.customInstruction,
          });
          rawRef.current = '';
          const reqId = `cmp_r_${++reqSeqRef.current}`;
          activeReqRef.current = reqId;
          w.postMessage({ type: 'generate', requestId: reqId, ...specB, preferDevice: cur.preferDevice });
          return;
        }
        if (compareModeRef.current === 'right') {
          dispatch({ type: 'COMPARE_UPDATE', side: 'right', text: finalText });
          compareModeRef.current = 'none';
          return;
        }
        const cur = stateRef.current;
        const entry: HistoryEntry | undefined = finalText.trim() ? {
          id: `hist_${Date.now()}`,
          tool: cur.tool,
          mode: cur.mode,
          tone: cur.tone,
          source: cur.sourceText,
          output: finalText,
          createdAt: new Date().toISOString(),
        } : undefined;
        dispatch({ type: 'FINISH_STREAM', finalText, entry });
      } else if (msg.type === 'error') {
        compareModeRef.current = 'none';
        dispatch({ type: 'SET_ERROR', code: msg.code || 'error', message: msg.message || 'Local AI failed.' });
      }
    };
    w.onerror = (ev) => dispatch({ type: 'SET_ERROR', code: 'worker', message: ev.message || 'Worker error.' });
    workerRef.current = w;
    return w;
  }, [checkOfflineCache]);

  const runPrimary = useCallback((overrideTool?: WritingToolId) => {
    const cur = stateRef.current;
    const tool = overrideTool || cur.tool;
    const text = cur.sourceText.trim();
    if (!text) return;

    const analysis = tool === 'ai_detector'
      ? analyzeAiRisk(text)
      : tool === 'grammar'
        ? analyzeGrammar(text)
        : tool === 'plagiarism'
          ? analyzePlagiarism(text)
          : null;

    compareModeRef.current = 'none';
    rawRef.current = '';
    dispatch({ type: 'START_STREAM', analysis });
    const spec = buildToolPrompt(tool, cur.mode, text.slice(0, 2800), {
      synonyms: cur.synonyms,
      language: cur.language,
      tone: cur.tone,
      customInstruction: cur.customInstruction,
    });
    const reqId = `run_${++reqSeqRef.current}`;
    activeReqRef.current = reqId;
    ensureWorker().postMessage({ type: 'generate', requestId: reqId, ...spec, preferDevice: cur.preferDevice });
  }, [ensureWorker]);

  const runCompare = useCallback((leftMode?: WritingModeId, rightMode?: WritingModeId) => {
    const cur = stateRef.current;
    const text = cur.sourceText.trim();
    if (!text) return;
    const left = leftMode || cur.compareLeftMode;
    const right = rightMode || cur.compareRightMode;
    if (leftMode && rightMode) dispatch({ type: 'SET_COMPARE_MODES', left, right });
    dispatch({ type: 'START_COMPARE' });
    compareModeRef.current = 'left';
    rawRef.current = '';
    const specA = buildToolPrompt('paraphraser', left, text.slice(0, 2200), {
      synonyms: cur.synonyms, language: cur.language, tone: cur.tone, customInstruction: cur.customInstruction,
    });
    const reqId = `cmp_l_${++reqSeqRef.current}`;
    activeReqRef.current = reqId;
    ensureWorker().postMessage({ type: 'generate', requestId: reqId, ...specA, preferDevice: cur.preferDevice });
  }, [ensureWorker]);

  const preloadModel = useCallback(() => {
    dispatch({ type: 'START_DOWNLOAD' });
    ensureWorker().postMessage({ type: 'load', preferDevice: stateRef.current.preferDevice });
  }, [ensureWorker]);

  const cancelDownload = useCallback(() => {
    workerRef.current?.postMessage({ type: 'cancel_download' });
    dispatch({ type: 'CANCEL_DOWNLOAD' });
  }, []);

  const stop = useCallback(() => {
    workerRef.current?.postMessage({ type: 'stop' });
    dispatch({ type: 'FINISH_STREAM', finalText: stateRef.current.outputText });
  }, []);

  const unloadModel = useCallback(() => {
    workerRef.current?.postMessage({ type: 'unload' });
    dispatch({ type: 'UNLOAD_MODEL' });
  }, []);

  const importFile = useCallback(async (file: File) => {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    let text = '';
    if (ext === 'docx') {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const view = new DataView(buf);
      let eocd = -1;
      for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
        if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
      }
      if (eocd >= 0) {
        const cdOffset = view.getUint32(eocd + 16, true);
        const cdEntries = view.getUint16(eocd + 10, true);
        const dec = new TextDecoder();
        let ptr = cdOffset;
        for (let i = 0; i < cdEntries && ptr + 46 < bytes.length; i++) {
          if (view.getUint32(ptr, true) !== 0x02014b50) break;
          const compMethod = view.getUint16(ptr + 10, true);
          const compSize = view.getUint32(ptr + 20, true);
          const nameLen = view.getUint16(ptr + 28, true);
          const extraLen = view.getUint16(ptr + 30, true);
          const commentLen = view.getUint16(ptr + 32, true);
          const localOffset = view.getUint32(ptr + 42, true);
          const name = dec.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
          ptr += 46 + nameLen + extraLen + commentLen;
          if (name === 'word/document.xml') {
            const lNameLen = view.getUint16(localOffset + 26, true);
            const lExtraLen = view.getUint16(localOffset + 28, true);
            const payload = bytes.subarray(localOffset + 30 + lNameLen + lExtraLen, localOffset + 30 + lNameLen + lExtraLen + compSize);
            const xml = compMethod === 0
              ? dec.decode(payload)
              : await new Response(new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
            const doc = new DOMParser().parseFromString(xml, 'application/xml');
            text = Array.from(doc.getElementsByTagName('w:p'))
              .map((p) => Array.from(p.getElementsByTagName('w:t')).map((t) => t.textContent || '').join(''))
              .filter(Boolean).join('\n\n');
            break;
          }
        }
      }
    } else {
      text = await file.text();
    }
    dispatch({ type: 'SET_SOURCE', text, fileName: file.name });
    dispatch({ type: 'ENTER_WORKSPACE' });
  }, []);

  useEffect(() => {
    void checkOfflineCache();
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, [checkOfflineCache]);

  const sourceStats = useMemo(() => computeTextStats(state.sourceText), [state.sourceText]);
  const outputStats = useMemo(() => computeTextStats(state.outputText), [state.outputText]);

  return {
    state,
    dispatch,
    sourceStats,
    outputStats,
    runPrimary,
    runCompare,
    preloadModel,
    cancelDownload,
    stop,
    unloadModel,
    importFile,
  };
}

export default useWritingEngine;
