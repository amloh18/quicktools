import React, { useState } from 'react';
import {
  WRITING_TONES,
  type AnalysisResult,
  type HistoryEntry,
  type RightDrawerTab,
  type TextStats,
} from '../state/writingMachine';
import HistoryDrawer from './HistoryDrawer';
import StatsPanel from './StatsPanel';

interface RightDrawerProps {
  activeTab: RightDrawerTab;
  tone: string;
  preferDevice: 'auto' | 'wasm';
  modelReady: boolean;
  offlineCached: boolean;
  deviceLabel: string;
  stats: TextStats;
  sourceText: string;
  analysis: AnalysisResult | null;
  history: HistoryEntry[];
  onToggleTab: (tab: RightDrawerTab) => void;
  onToneChange: (tone: string) => void;
  onPreferDeviceChange: (device: 'auto' | 'wasm') => void;
  onPreloadModel: () => void;
  onUnloadModel: () => void;
  onClearHistory: () => void;
  onRestoreHistory: (entry: HistoryEntry) => void;
  onDeleteHistory: (id: string) => void;
  onJumpToSentence: (idx: number) => void;
}

const ITEMS: Array<{ id: Exclude<RightDrawerTab, ''>; label: string; glyph: string }> = [
  { id: 'history', label: 'History', glyph: '◷' },
  { id: 'compare', label: 'Compare Modes', glyph: '⇄' },
  { id: 'stats', label: 'Statistics', glyph: '▥' },
  { id: 'tone', label: 'Tone', glyph: '☺' },
  { id: 'settings', label: 'Settings', glyph: '⚙' },
  { id: 'feedback', label: 'Feedback', glyph: '✉' },
];

export function RightDrawer({
  activeTab,
  tone,
  preferDevice,
  modelReady,
  offlineCached,
  deviceLabel,
  stats,
  sourceText,
  analysis,
  history,
  onToggleTab,
  onToneChange,
  onPreferDeviceChange,
  onPreloadModel,
  onUnloadModel,
  onClearHistory,
  onRestoreHistory,
  onDeleteHistory,
  onJumpToSentence,
}: RightDrawerProps) {
  const [feedback, setFeedback] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const activeTitle = ITEMS.find((i) => i.id === activeTab)?.label || '';

  return (
    <div className="flex shrink-0 border-l border-[var(--ax-line)] bg-[var(--ax-surface)]">
      {activeTab && (
        <aside aria-label={activeTitle} className="w-[300px] border-r border-[var(--ax-line)] flex flex-col">
          <div className="flex items-center justify-between px-3.5 py-3 border-b border-[var(--ax-line)]">
            <b className="text-[13px] text-[var(--ax-ink)]">{activeTitle}</b>
            <button
              type="button"
              aria-label="Close panel"
              onClick={() => onToggleTab('')}
              className="w-7 h-7 rounded-lg border border-[var(--ax-line)] text-[var(--ax-muted)] grid place-items-center"
            >
              ✕
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3.5 flex flex-col gap-3">
            {activeTab === 'history' && (
              <HistoryDrawer history={history} onRestore={onRestoreHistory} onDelete={onDeleteHistory} />
            )}
            {activeTab === 'stats' && (
              <StatsPanel stats={stats} sourceText={sourceText} analysis={analysis} onJumpToSentence={onJumpToSentence} />
            )}
            {activeTab === 'tone' && (
              <div className="flex flex-col gap-2.5">
                <p className="text-xs text-[var(--ax-muted)] m-0">Active tone injects into the local prompt harness.</p>
                <div className="flex flex-wrap gap-1.5">
                  {WRITING_TONES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => onToneChange(t)}
                      className={`px-3 py-1 rounded-full border text-xs font-semibold ${
                        tone === t
                          ? 'border-[var(--ax-accent)] bg-[var(--ax-accent)] text-white'
                          : 'border-[var(--ax-line)] bg-[var(--ax-surface-2)] text-[var(--ax-ink)]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {activeTab === 'settings' && (
              <div className="flex flex-col gap-3">
                <div className="p-2.5 rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface-2)]">
                  <small className="block text-[10.5px] text-[var(--ax-muted)]">Model status</small>
                  <b className="text-xs text-[var(--ax-ink)]">
                    {modelReady ? `Loaded (${deviceLabel})` : offlineCached ? 'Cached on device' : 'Not downloaded yet'}
                  </b>
                </div>
                <label className="text-xs font-semibold text-[var(--ax-ink-2)] flex flex-col gap-1">
                  <span>Compute backend</span>
                  <select
                    value={preferDevice}
                    onChange={(e) => onPreferDeviceChange(e.target.value as 'auto' | 'wasm')}
                    className="h-8 rounded-lg border border-[var(--ax-line)] bg-[var(--ax-surface-2)] px-2 text-xs"
                  >
                    <option value="auto">Auto (WebGPU q4f16 → WASM q8)</option>
                    <option value="wasm">WASM q8 (Low-RAM fallback)</option>
                  </select>
                </label>
                <button type="button" onClick={onPreloadModel} className="px-3 py-1.5 rounded-lg bg-[var(--ax-accent)] text-white text-xs font-semibold">
                  {modelReady ? 'Model ready' : 'Download model to cache'}
                </button>
                <button type="button" onClick={onUnloadModel} className="px-3 py-1.5 rounded-lg border border-[var(--ax-line)] text-xs font-semibold">
                  Unload model weights
                </button>
                <button type="button" onClick={onClearHistory} className="px-3 py-1.5 rounded-lg text-xs text-[var(--ax-muted)]">
                  Clear local history
                </button>
              </div>
            )}
            {activeTab === 'feedback' && (
              <div className="flex flex-col gap-2.5">
                <p className="text-xs text-[var(--ax-muted)] m-0">Feedback stays locally in your browser.</p>
                <textarea
                  rows={4}
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="Share what worked or what could be improved…"
                  className="w-full p-2.5 rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface)] text-xs text-[var(--ax-ink)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!feedback.trim()) return;
                    try {
                      const list = JSON.parse(localStorage.getItem('quickdoc-writing-feedback-v1') || '[]');
                      list.push({ note: feedback.trim(), at: new Date().toISOString() });
                      localStorage.setItem('quickdoc-writing-feedback-v1', JSON.stringify(list));
                    } catch { /* ignore */ }
                    setFeedback('');
                    setSavedNotice(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[var(--ax-accent)] text-white text-xs font-semibold"
                >
                  Save feedback locally
                </button>
                {savedNotice && <small className="text-[11px] text-[var(--ax-ok)]">Saved locally on this device.</small>}
              </div>
            )}
          </div>
        </aside>
      )}

      <div aria-label="Writing utilities" className="w-[54px] flex flex-col items-center py-2.5 px-1 gap-1.5">
        {ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={item.label}
              onClick={() => onToggleTab(item.id)}
              className={`w-11 min-h-[48px] px-1 py-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-semibold ${
                active
                  ? 'bg-[var(--ax-accent-soft)] text-[var(--ax-accent-strong)]'
                  : 'text-[var(--ax-muted)] hover:bg-[var(--ax-surface-2)] hover:text-[var(--ax-ink)]'
              }`}
            >
              <span className="text-sm leading-none">{item.glyph}</span>
              <span>{item.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default RightDrawer;
