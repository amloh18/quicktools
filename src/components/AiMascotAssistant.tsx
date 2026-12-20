/**
 * AiMascotAssistant — floating mascot + drawer for a React/TS host.
 * The shipped static app renders the same UI from local-ai.js / local-ai.css.
 *
 * Integration examples:
 *  - Document Generator: <AiMascotAssistant module="docs" chips={DOC_CHIPS} onAccept={(text) => setBody(text)} />
 *  - Image Studio:       <AiMascotAssistant module="image" chips={IMAGE_CHIPS} onAccept={(text) => setCaption(text)} />
 *  - OCR Generator:      <AiMascotAssistant module="ocr" initialContext={ocrText} onAccept={(text) => setOcrText(text)} />
 *  - Bulk Export to CSV: <AiMascotAssistant module="bulk" onJson={(rows) => setRows(rows)} />
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useLocalAi from '../hooks/useLocalAi';

export type AiChip = { id: string; label: string; system: string; prompt: string; maxTokens?: number; json?: boolean };
export type AiModule = 'docs' | 'image' | 'ocr' | 'bulk' | 'general';

type Props = {
  module: AiModule;
  chips: AiChip[];
  initialContext?: string;
  defaultOpen?: boolean;
  onChunk?: (visibleText: string) => void;
  onAccept?: (text: string) => void;
  onJson?: (rows: Record<string, unknown>[]) => void;
};

function parseJsonRows(text: string): Record<string, unknown>[] | null {
  let s = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const a = s.indexOf('['), b = s.lastIndexOf(']');
  if (a >= 0 && b > a) s = s.slice(a, b + 1);
  s = s.replace(/,\s*([}\]])/g, '$1');
  try {
    const data = JSON.parse(s);
    const list = Array.isArray(data) ? data : (Array.isArray(data?.rows) ? data.rows : [data]);
    return list.filter((x: unknown) => x && typeof x === 'object') as Record<string, unknown>[];
  } catch { return null; }
}

const MASCOT = (
  <svg viewBox="0 0 48 48" aria-hidden="true" width="36" height="36">
    <rect x="7" y="10" width="34" height="28" rx="11" fill="#fff" stroke="currentColor" strokeWidth="2.2" />
    <circle cx="18.5" cy="23" r="2.3" fill="currentColor" /><circle cx="29.5" cy="23" r="2.3" fill="currentColor" />
    <path d="M18 29.8c1.7 2 3.7 3 6 3s4.3-1 6-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export function AiMascotAssistant({ module, chips, initialContext = '', defaultOpen = false, onChunk, onAccept, onJson }: Props) {
  const { status, progress, output, error, isOfflineReady, generate, stop, unload, regenerate, checkOfflineReady } = useLocalAi();
  const [open, setOpen] = useState(defaultOpen);
  const [chipId, setChipId] = useState(chips[0]?.id || '');
  const [input, setInput] = useState('');
  const [raw, setRaw] = useState('');
  const outputRef = useRef(output);
  outputRef.current = output;
  const chip = useMemo(() => chips.find((c) => c.id === chipId) || chips[0], [chips, chipId]);

  useEffect(() => { void checkOfflineReady(); }, [checkOfflineReady]);
  useEffect(() => { if (error) setOpen(true); }, [error]);

  const run = useCallback(() => {
    if (!chip) return;
    const prompt = `${chip.prompt}\n\n${input || initialContext}`.trim();
    setRaw('');
    generate({ system: chip.system, prompt, maxTokens: chip.maxTokens || 320, module }, {
      onChunk: (text) => { setRaw(text); onChunk?.(text); },
      onDone: (text) => {
        setRaw(text);
        if (chip.json && onJson) {
          const rows = parseJsonRows(text);
          if (rows) onJson(rows);
        }
      },
    });
  }, [chip, generate, initialContext, input, module, onChunk, onJson]);

  const running = status === 'thinking' || status === 'writing' || status === 'downloading';
  const badge = isOfflineReady
    ? 'Model cached. Runs 100% offline in your browser — files never leave your device.'
    : 'Runs 100% offline in your browser — files never leave your device.';

  return (
    <>
      <button
        type="button"
        className="qd-ai-mascot"
        data-state={status === 'idle' ? 'idle' : status}
        title={status === 'downloading' ? `Downloading model · ${progress.percent}% (${progress.loadedMB} MB)` : status === 'error' ? 'Local AI error' : 'Local AI assistant'}
        aria-label="Open local AI assistant"
        onClick={() => setOpen((v) => !v)}
      >
        {MASCOT}
        {status === 'downloading' && <span className="qd-ai-ring" style={{ ['--ai-progress' as string]: `${progress.percent}%` }} />}
      </button>

      {open && (
        <section className="qd-ai-panel is-open" role="dialog" aria-label="Local AI assistant">
          <div className="qd-ai-head">
            <span className="qd-ai-head-ico">{MASCOT}</span>
            <div><b>Writing tool</b><small>Private helper · ready to type</small></div>
            <span className="qd-ai-spacer" />
            <button className="qd-ai-close" type="button" onClick={() => setOpen(false)} aria-label="Close assistant">✕</button>
          </div>
          <div className="qd-ai-badge" role="status">🔒 {badge}</div>
          <div className="qd-ai-body">
            {status === 'downloading' && (
              <div className="qd-ai-progress is-on">
                <div className="qd-ai-progress-top"><span>Downloading model files (one time, then cached)…</span><span>{progress.percent}% · {progress.loadedMB} MB</span></div>
                <div className="qd-ai-bar"><i style={{ width: `${progress.percent}%` }} /></div>
              </div>
            )}
            <div className="qd-ai-chips">
              {chips.map((c) => (
                <button key={c.id} type="button" className={`qd-ai-chip ${c.id === chipId ? 'is-on' : ''}`} onClick={() => setChipId(c.id)}>{c.label}</button>
              ))}
            </div>
            <textarea className="qd-ai-input" rows={3} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Add a short note or paste messy text…" />
            <div className={`qd-ai-output ${status === 'writing' ? 'is-writing' : ''}`} aria-live="polite">{output}</div>
            <div className="qd-ai-actions">
              <button className="btn primary mini" type="button" disabled={running || !chip} onClick={run}>Generate</button>
              <button className="btn mini" type="button" disabled={!running} onClick={stop}>Pause / Stop</button>
              <button className="btn mini" type="button" disabled={!output || running} onClick={() => onAccept?.(output)}>Accept</button>
              <button className="btn mini ghost" type="button" disabled={running || !raw} onClick={regenerate}>Regenerate</button>
              <button className="btn mini ghost" type="button" disabled={!output} onClick={() => navigator.clipboard?.writeText(output)}>Copy</button>
              <span className="qd-ai-spacer" />
              <button className="btn mini ghost" type="button" onClick={unload}>Unload</button>
            </div>
            {error && (
              <div className="qd-ai-error" role="alert">
                {error.code === 'oom' ? 'Not enough memory to keep the model loaded. Close other tabs or use a desktop browser.' : error.message}
                <div><button className="btn mini" type="button" onClick={unload}>Unload model and free memory</button></div>
              </div>
            )}
            <div className="qd-ai-state">Runs in a Web Worker. Canvas and editor stay responsive.</div>
          </div>
        </section>
      )}
    </>
  );
}

export default AiMascotAssistant;
