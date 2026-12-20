import React, { useMemo } from 'react';
import {
  splitSentences,
  WRITING_MODES,
  WRITING_TOOLS,
  type TextStats,
  type WritingContextState,
  type WritingModeId,
} from '../state/writingMachine';
import MascotIcon from './MascotIcon';

interface SplitEditorProps {
  state: WritingContextState;
  sourceStats: TextStats;
  outputStats: TextStats;
  onSourceChange: (text: string) => void;
  onImportFile: (file: File) => void;
  onRunPrimary: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onCancelDownload: () => void;
  onUnloadModel: () => void;
  onRetryWasm: () => void;
  onSentenceChange: (idx: number) => void;
  onGoIdle: () => void;
  onCompareModesChange: (left: WritingModeId, right: WritingModeId) => void;
  onRunCompare: () => void;
  onExitCompare: (adoptText?: string, adoptMode?: WritingModeId) => void;
}

export function SplitEditor({
  state,
  sourceStats,
  outputStats,
  onSourceChange,
  onImportFile,
  onRunPrimary,
  onPause,
  onResume,
  onStop,
  onCancelDownload,
  onUnloadModel,
  onRetryWasm,
  onSentenceChange,
  onGoIdle,
  onCompareModesChange,
  onRunCompare,
  onExitCompare,
}: SplitEditorProps) {
  const activeTool = WRITING_TOOLS.find((t) => t.id === state.tool) || WRITING_TOOLS[0];
  const isBusy = state.machine === 'streaming' || state.machine === 'downloading_model';
  const isPaused = state.machine === 'paused';
  const mascotState =
    state.machine === 'error' || state.machine === 'oom_recovery'
      ? 'error'
      : state.machine === 'downloading_model'
        ? 'downloading'
        : state.machine === 'streaming'
          ? 'writing'
          : 'idle';

  const outSentences = useMemo(() => splitSentences(state.outputText), [state.outputText]);
  const srcSentences = useMemo(() => splitSentences(state.sourceText), [state.sourceText]);
  const navTotal = Math.max(outSentences.length, srcSentences.length);
  const currentSent = navTotal ? Math.min(state.activeSentence + 1, navTotal) : 0;

  const srcWordSet = useMemo(
    () => new Set(state.sourceText.toLowerCase().split(/\s+/).map((w) => w.replace(/[^a-z0-9]/g, '')).filter(Boolean)),
    [state.sourceText],
  );

  const exportText = (ext: 'txt' | 'md') => {
    const content = state.outputText || state.sourceText;
    if (!content.trim()) return;
    const blob = new Blob([content], { type: ext === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `writing-${state.tool}-${new Date().toISOString().slice(0, 10)}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  if (state.machine === 'comparing') {
    return (
      <div className="flex-1 flex flex-col p-4 gap-3 bg-[var(--ax-bg)]">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <strong className="text-sm text-[var(--ax-ink)]">Compare Modes Side-by-Side</strong>
          <div className="flex gap-2">
            <button type="button" onClick={onRunCompare} className="px-3 py-1.5 rounded-lg border border-[var(--ax-line)] bg-[var(--ax-surface)] text-xs font-semibold">
              Re-run comparison
            </button>
            <button type="button" onClick={() => onExitCompare()} className="px-3 py-1.5 rounded-lg border border-[var(--ax-line)] text-xs font-semibold">
              Back to Split Editor
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 flex-1">
          {([
            { side: 'left', mode: state.compareLeftMode, text: state.compareLeftOut },
            { side: 'right', mode: state.compareRightMode, text: state.compareRightOut },
          ] as const).map((col) => (
            <div key={col.side} className="rounded-2xl border border-[var(--ax-line)] bg-[var(--ax-surface)] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[var(--ax-line)] bg-[var(--ax-surface-2)]">
                <select
                  value={col.mode}
                  onChange={(e) => {
                    const next = e.target.value as WritingModeId;
                    onCompareModesChange(
                      col.side === 'left' ? next : state.compareLeftMode,
                      col.side === 'right' ? next : state.compareRightMode,
                    );
                  }}
                  className="h-8 rounded-lg border border-[var(--ax-line)] bg-[var(--ax-surface)] px-2 text-xs font-semibold"
                >
                  {WRITING_MODES.filter((m) => m.id !== 'custom').map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!col.text}
                  onClick={() => onExitCompare(col.text, col.mode)}
                  className="px-2.5 py-1 rounded-lg border border-[var(--ax-line)] text-xs font-semibold disabled:opacity-40"
                >
                  Use this
                </button>
              </div>
              <div className="p-4 text-sm leading-relaxed whitespace-pre-wrap text-[var(--ax-ink)]">
                {col.text || 'Generating…'}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 overflow-hidden flex flex-col p-3.5 gap-2.5 bg-[var(--ax-bg)]">
      {(state.machine === 'error' || state.machine === 'oom_recovery') && (
        <div role="alert" className="flex items-center justify-between gap-3 flex-wrap px-4 py-2.5 rounded-xl border border-[var(--ax-bad-line)] bg-[var(--ax-bad-soft)] text-[var(--ax-bad)] text-xs font-semibold">
          <span>{state.errorMsg}</span>
          <div className="flex gap-2">
            <button type="button" onClick={onUnloadModel} className="px-2.5 py-1 rounded-lg border border-[var(--ax-line)] bg-[var(--ax-surface)] text-[var(--ax-ink)]">
              Unload model weights
            </button>
            <button type="button" onClick={onRetryWasm} className="px-2.5 py-1 rounded-lg bg-[var(--ax-accent)] text-white">
              Retry with WASM
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 rounded-2xl border border-[var(--ax-line)] bg-[var(--ax-surface)] shadow-sm overflow-hidden">
        {/* Left Source Pane */}
        <section aria-label="Source text" className="min-h-0 overflow-hidden flex flex-col border-b lg:border-b-0 lg:border-r border-[var(--ax-line)]">
          <div className="h-12 flex items-center justify-between gap-2 px-3.5 border-b border-[var(--ax-line)] bg-[var(--ax-surface-2)] text-xs">
            <strong className="text-[var(--ax-ink)] truncate">{activeTool.label} · Input</strong>
            <div className="flex items-center gap-1 shrink-0">
              <label htmlFor="wt-split-import" title="Import file" aria-label="Import file" className="w-7 h-7 rounded-lg grid place-items-center cursor-pointer text-[var(--ax-muted)] hover:bg-[var(--ax-surface)] hover:text-[var(--ax-ink)]">
                ↑
              </label>
              <input
                id="wt-split-import"
                type="file"
                accept=".txt,.md,.csv,.docx,.pdf,image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onImportFile(f);
                  e.target.value = '';
                }}
              />
              <button type="button" title="Load sample" aria-label="Load sample" onClick={() => onSourceChange(activeTool.sample)} className="w-7 h-7 rounded-lg grid place-items-center text-[var(--ax-muted)] hover:bg-[var(--ax-surface)] hover:text-[var(--ax-ink)]">
                ✦
              </button>
              <button
                type="button"
                title="Paste"
                aria-label="Paste"
                onClick={async () => {
                  try {
                    const clip = await navigator.clipboard.readText();
                    if (clip) onSourceChange(clip);
                  } catch { /* ignore */ }
                }}
                className="w-7 h-7 rounded-lg grid place-items-center text-[var(--ax-muted)] hover:bg-[var(--ax-surface)] hover:text-[var(--ax-ink)]"
              >
                ⎘
              </button>
              <button type="button" title="Clear text" aria-label="Clear text" onClick={() => onSourceChange('')} className="w-7 h-7 rounded-lg grid place-items-center text-[var(--ax-muted)] hover:bg-[var(--ax-surface)] hover:text-[var(--ax-ink)]">
                ✕
              </button>
              <button type="button" title="Back to launcher" aria-label="Back to launcher" onClick={onGoIdle} className="w-7 h-7 rounded-lg grid place-items-center text-[var(--ax-muted)] hover:bg-[var(--ax-surface)] hover:text-[var(--ax-ink)]">
                ⌂
              </button>
            </div>
          </div>

          <div className="flex-1 p-4 overflow-y-auto flex flex-col gap-3">
            <textarea
              value={state.sourceText}
              onChange={(e) => onSourceChange(e.target.value)}
              placeholder="Write or paste your text here…"
              className="flex-1 min-h-[220px] w-full border-0 bg-transparent text-[var(--ax-ink)] text-[15px] leading-relaxed resize-none focus:outline-none"
            />
          </div>

          <div className="h-[54px] shrink-0 flex items-center justify-between gap-2 px-3.5 border-t border-[var(--ax-line)] bg-[var(--ax-surface)]">
            <span className="text-xs font-semibold text-[var(--ax-muted)] tabular-nums">
              {sourceStats.wordCount} words · {sourceStats.chars} chars
            </span>
            <button
              type="button"
              disabled={isBusy}
              onClick={onRunPrimary}
              className="h-[34px] px-5 rounded-full bg-[var(--ax-accent)] text-white text-[13px] font-bold inline-flex items-center justify-center disabled:opacity-50"
            >
              {activeTool.cta}
            </button>
          </div>
        </section>

        {/* Right Output Pane */}
        <section aria-label="AI output" className="min-h-0 overflow-hidden flex flex-col">
          <div className="h-12 flex items-center justify-between gap-2 px-3.5 border-b border-[var(--ax-line)] bg-[var(--ax-surface-2)] text-xs">
            <div className="flex items-center gap-2 font-bold text-[var(--ax-ink)] min-w-0">
              <MascotIcon state={mascotState} progress={state.downloadProgress.percent} size={28} />
              <span className="truncate">{isBusy ? 'Streaming locally…' : isPaused ? 'Paused' : 'Output'}</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {isBusy && (
                <button type="button" title="Pause" aria-label="Pause" onClick={onPause} className="w-7 h-7 rounded-lg grid place-items-center text-[var(--ax-muted)] hover:bg-[var(--ax-surface)] hover:text-[var(--ax-ink)]">
                  ❚❚
                </button>
              )}
              {isPaused && (
                <button type="button" title="Resume" aria-label="Resume" onClick={onResume} className="w-7 h-7 rounded-lg bg-[var(--ax-accent)] text-white grid place-items-center">
                  ▶
                </button>
              )}
              {(isBusy || isPaused) && (
                <button type="button" title="Stop" aria-label="Stop" onClick={onStop} className="w-7 h-7 rounded-lg grid place-items-center text-[var(--ax-muted)] hover:bg-[var(--ax-surface)] hover:text-[var(--ax-ink)]">
                  ■
                </button>
              )}
              <button
                type="button"
                title="Regenerate"
                aria-label="Regenerate"
                disabled={isBusy || !state.sourceText.trim()}
                onClick={onRunPrimary}
                className="w-7 h-7 rounded-lg grid place-items-center text-[var(--ax-muted)] hover:bg-[var(--ax-surface)] hover:text-[var(--ax-ink)] disabled:opacity-35"
              >
                ↻
              </button>
              <button
                type="button"
                title="Copy output"
                aria-label="Copy output"
                disabled={!state.outputText}
                onClick={() => navigator.clipboard?.writeText(state.outputText)}
                className="w-7 h-7 rounded-lg grid place-items-center text-[var(--ax-muted)] hover:bg-[var(--ax-surface)] hover:text-[var(--ax-ink)] disabled:opacity-35"
              >
                ⎘
              </button>
              <button
                type="button"
                title="Download .txt"
                disabled={!state.outputText}
                onClick={() => exportText('txt')}
                className="h-7 px-2 rounded-lg text-[11px] font-semibold text-[var(--ax-muted)] hover:bg-[var(--ax-surface)] hover:text-[var(--ax-ink)] disabled:opacity-35"
              >
                ↓.txt
              </button>
              <button
                type="button"
                title="Download .md"
                disabled={!state.outputText}
                onClick={() => exportText('md')}
                className="h-7 px-2 rounded-lg text-[11px] font-semibold text-[var(--ax-muted)] hover:bg-[var(--ax-surface)] hover:text-[var(--ax-ink)] disabled:opacity-35"
              >
                ↓.md
              </button>
            </div>
          </div>

          <div className="flex-1 p-4 overflow-y-auto flex flex-col gap-3.5 text-[15px] leading-relaxed text-[var(--ax-ink)] whitespace-pre-wrap break-words">
            {state.analysis && (
              <div className="mb-1 p-3 rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface-2)]">
                <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                  <span>{state.analysis.label}</span>
                  <span>{state.analysis.score}%</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {state.analysis.issues.map((iss, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => onSentenceChange(iss.sentenceIndex)}
                      className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${
                        iss.severity === 'high'
                          ? 'border-[var(--ax-bad-line)] bg-[var(--ax-bad-soft)] text-[var(--ax-bad)]'
                          : 'border-[var(--ax-warn-line)] bg-[var(--ax-warn-soft)] text-[var(--ax-warn)]'
                      }`}
                    >
                      {iss.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {!state.outputText && !state.analysis ? (
              <>
                <span className="text-[var(--ax-muted)]">Your output streams here in real time from the local AI worker.</span>
                {!isBusy && !isPaused && (
                  <aside
                    aria-label="Advertisement"
                    className="mt-auto p-3 rounded-xl border border-dashed border-[var(--ax-line-strong)] bg-[var(--ax-surface-2)]"
                  >
                    <div className="flex items-center justify-between gap-2 mb-2 text-[10px] font-bold uppercase tracking-wider text-[var(--ax-muted)]">
                      <span>Sponsored · Advertisement</span>
                      <span className="normal-case tracking-normal font-normal">Clears automatically when output generates</span>
                    </div>
                    <div className="min-h-[90px] grid place-items-center text-xs text-[var(--ax-muted)]">
                      Ad space
                    </div>
                  </aside>
                )}
              </>
            ) : (state.tool === 'paraphraser' || state.tool === 'humanizer') ? (
              outSentences.map((sent, sIdx) => (
                <span
                  key={sIdx}
                  className={sIdx === state.activeSentence ? 'rounded bg-[var(--ax-accent-soft)] outline outline-2 outline-[var(--ax-accent-line)] px-1 mr-1' : 'mr-1'}
                >
                  {sent.split(/(\s+)/).map((tok, tIdx) => {
                    if (/^\s+$/.test(tok)) return tok;
                    const norm = tok.toLowerCase().replace(/[^a-z0-9]/g, '');
                    if (!norm || srcWordSet.has(norm)) return tok;
                    return norm.length >= 6 ? (
                      <span key={tIdx} title="Synonym phrasing" className="text-[var(--ax-warn)] underline decoration-wavy">
                        {tok}
                      </span>
                    ) : (
                      <span key={tIdx} title="Changed wording" className="text-[var(--ax-accent-strong)] bg-[var(--ax-accent-soft)] rounded px-0.5">
                        {tok}
                      </span>
                    );
                  })}
                </span>
              ))
            ) : (
              state.outputText
            )}
          </div>

          <div className="h-[54px] shrink-0 flex items-center justify-between gap-2 px-3.5 border-t border-[var(--ax-line)] bg-[var(--ax-surface)]">
            <span className="text-xs font-semibold text-[var(--ax-muted)] tabular-nums">
              {outputStats.wordCount} words
            </span>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ax-ink-2)]">
              <button
                type="button"
                aria-label="Previous sentence"
                disabled={currentSent <= 1}
                onClick={() => onSentenceChange(Math.max(0, state.activeSentence - 1))}
                className="w-7 h-7 rounded-lg border border-[var(--ax-line)] bg-[var(--ax-surface)] grid place-items-center disabled:opacity-40"
              >
                ▲
              </button>
              <span>{currentSent} / {navTotal} sentences</span>
              <button
                type="button"
                aria-label="Next sentence"
                disabled={currentSent >= navTotal}
                onClick={() => onSentenceChange(Math.min(Math.max(0, navTotal - 1), state.activeSentence + 1))}
                className="w-7 h-7 rounded-lg border border-[var(--ax-line)] bg-[var(--ax-surface)] grid place-items-center disabled:opacity-40"
              >
                ▼
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Floating bottom-right Pip progress ring (shown only while downloading/active) */}
      {(state.machine === 'downloading_model' || state.machine === 'streaming') && (
        <div role="status" className="fixed right-5 bottom-5 z-50 flex items-center gap-2.5">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-[var(--ax-line-strong)] bg-[var(--ax-surface)] shadow-lg text-xs font-bold">
            <span>
              {state.machine === 'downloading_model'
                ? `Downloading AI ${state.downloadProgress.percent}%${state.downloadProgress.loadedMB ? ` · ${state.downloadProgress.loadedMB} MB` : ''}`
                : 'Writing locally…'}
            </span>
            {state.machine === 'downloading_model' && (
              <button
                type="button"
                onClick={onCancelDownload}
                aria-label="Cancel download"
                className="w-5 h-5 rounded-full border border-[var(--ax-line)] grid place-items-center text-[10px]"
              >
                ✕
              </button>
            )}
          </div>
          <MascotIcon
            state={state.machine === 'downloading_model' ? 'downloading' : 'writing'}
            progress={state.downloadProgress.percent}
            size={56}
          />
        </div>
      )}
    </div>
  );
}

export default SplitEditor;
