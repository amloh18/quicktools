/**
 * useLocalAi — React hook for the QuickDoc local AI worker.
 * The shipped static app uses local-ai.js (same protocol). This hook is for a
 * React/TS host and expects `src/workers/ai.worker.ts` to be bundled by Vite.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type AiStatus = 'idle' | 'downloading' | 'thinking' | 'writing' | 'error';
export type AiProgress = { percent: number; loadedMB: number; totalMB: number };

export type GenerateOptions = {
  system: string;
  prompt: string;
  maxTokens?: number;
  module?: 'docs' | 'image' | 'ocr' | 'bulk' | 'general';
};

function cleanModelText(raw: string, done: boolean): string {
  let out = raw.replace(/[\s\S]*?<\/think>/gi, '');
  if (!done) {
    const open = out.search(/\u003cthink\u003e/i);
    if (open >= 0) out = out.slice(0, open);
    out = out.replace(/<\/?(?:t(?:h(?:i(?:n(?:k)?)?)?)?)?$/i, '');
  } else out = out.replace(/<\/?think>/gi, '');
  return out.replace(/^\s+/, '');
}

export function useLocalAi() {
  const workerRef = useRef<Worker | null>(null);
  const [status, setStatus] = useState<AiStatus>('idle');
  const [progress, setProgress] = useState<AiProgress>({ percent: 0, loadedMB: 0, totalMB: 0 });
  const [output, setOutput] = useState('');
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [device, setDevice] = useState('');
  const [isOfflineReady, setOfflineReady] = useState(false);
  const rawRef = useRef('');
  const doneRef = useRef(false);
  const showTimer = useRef<number | null>(null);
  const pendingRef = useRef('');
  const shownRef = useRef('');
  const optsRef = useRef<GenerateOptions | null>(null);
  const onChunkRef = useRef<((text: string) => void) | null>(null);
  const onDoneRef = useRef<((text: string) => void) | null>(null);

  const checkOfflineReady = useCallback(async () => {
    let ready = false;
    try {
      if (typeof caches !== 'undefined') {
        for (const key of await caches.keys()) {
          const cache = await caches.open(key);
          const reqs = await cache.keys();
          if (reqs.some((r) => /qwen3-0\.6b/i.test(r.url))) { ready = true; break; }
        }
      }
    } catch { ready = false; }
    setOfflineReady(ready);
    return ready;
  }, []);

  const stopTicker = useCallback(() => {
    if (showTimer.current != null) { window.clearInterval(showTimer.current); showTimer.current = null; }
  }, []);

  const finish = useCallback(() => {
    stopTicker();
    const text = shownRef.current;
    setOutput(text);
    setStatus('idle');
    onDoneRef.current?.(text);
  }, [stopTicker]);

  const startTicker = useCallback(() => {
    if (showTimer.current != null) return;
    showTimer.current = window.setInterval(() => {
      if (!pendingRef.current) {
        if (doneRef.current) finish();
        return;
      }
      const take = doneRef.current ? Math.max(4, Math.ceil(pendingRef.current.length / 6)) : Math.max(2, Math.ceil(pendingRef.current.length / 14));
      shownRef.current += pendingRef.current.slice(0, take);
      pendingRef.current = pendingRef.current.slice(take);
      setOutput(shownRef.current);
      onChunkRef.current?.(shownRef.current);
      if (doneRef.current && !pendingRef.current) finish();
    }, 20);
  }, [finish]);

  const ensureWorker = useCallback(() => {
    if (workerRef.current) return workerRef.current;
    const w = new Worker(new URL('../workers/ai.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent) => {
      const msg = ev.data || {};
      if (msg.type === 'status') {
        if (msg.status === 'downloading') setStatus('downloading');
        else if (msg.status === 'thinking') setStatus('thinking');
        else if (msg.status === 'writing') setStatus('writing');
        else if (msg.status === 'idle') { setStatus('idle'); setProgress({ percent: 0, loadedMB: 0, totalMB: 0 }); }
      } else if (msg.type === 'progress') {
        setStatus('downloading');
        setProgress({ percent: msg.percent || 0, loadedMB: msg.loadedMB || 0, totalMB: msg.totalMB || 0 });
      } else if (msg.type === 'ready') {
        setDevice(msg.device || '');
        setStatus('thinking');
        void checkOfflineReady();
      } else if (msg.type === 'chunk') {
        rawRef.current += String(msg.text || '');
        const clean = cleanModelText(rawRef.current, false);
        if (clean.length < shownRef.current.length) { shownRef.current = clean; pendingRef.current = ''; onChunkRef.current?.(clean); }
        else if (clean.length > shownRef.current.length + pendingRef.current.length) pendingRef.current += clean.slice(shownRef.current.length + pendingRef.current.length);
      } else if (msg.type === 'done') {
        rawRef.current = String(msg.text || rawRef.current);
        const clean = cleanModelText(rawRef.current, true);
        doneRef.current = true;
        if (clean.length < shownRef.current.length) { shownRef.current = clean; pendingRef.current = ''; onChunkRef.current?.(clean); }
        else if (clean.length > shownRef.current.length + pendingRef.current.length) pendingRef.current += clean.slice(shownRef.current.length + pendingRef.current.length);
        startTicker();
      } else if (msg.type === 'error') {
        stopTicker();
        setError({ code: msg.code || 'error', message: msg.message || 'The local model failed.' });
        setStatus('error');
      }
    };
    w.onerror = (ev) => { setError({ code: 'worker', message: ev.message || 'The AI worker stopped.' }); setStatus('error'); };
    workerRef.current = w;
    return w;
  }, [checkOfflineReady, startTicker, stopTicker]);

  const generate = useCallback((options: GenerateOptions, callbacks?: { onChunk?: (text: string) => void; onDone?: (text: string) => void }) => {
    optsRef.current = options;
    onChunkRef.current = callbacks?.onChunk || null;
    onDoneRef.current = callbacks?.onDone || null;
    stopTicker();
    rawRef.current = ''; shownRef.current = ''; pendingRef.current = ''; doneRef.current = false;
    setOutput(''); setError(null); setStatus('thinking');
    ensureWorker().postMessage({ type: 'generate', ...options, maxTokens: Math.max(32, Math.min(768, options.maxTokens || 256)) });
    startTicker();
  }, [ensureWorker, startTicker, stopTicker]);

  const stop = useCallback(() => {
    workerRef.current?.postMessage({ type: 'stop' });
    doneRef.current = true;
    if (!pendingRef.current) finish();
  }, [finish]);

  const regenerate = useCallback(() => {
    if (optsRef.current) generate(optsRef.current);
  }, [generate]);

  const unload = useCallback(() => {
    workerRef.current?.postMessage({ type: 'unload' });
    stopTicker();
    setStatus('idle'); setProgress({ percent: 0, loadedMB: 0, totalMB: 0 }); setError(null);
  }, [stopTicker]);

  useEffect(() => {
    void checkOfflineReady();
    return () => { stopTicker(); workerRef.current?.terminate(); workerRef.current = null; };
  }, [checkOfflineReady, stopTicker]);

  return useMemo(() => ({ status, progress, output, error, device, isOfflineReady, generate, stop, unload, regenerate, checkOfflineReady }), [status, progress, output, error, device, isOfflineReady, generate, stop, unload, regenerate, checkOfflineReady]);
}

export default useLocalAi;
