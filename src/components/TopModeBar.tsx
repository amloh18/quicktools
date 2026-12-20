import React from 'react';
import {
  WRITING_LANGUAGES,
  WRITING_MODES,
  type WritingMachineState,
  type WritingModeId,
} from '../state/writingMachine';

interface TopModeBarProps {
  machine: WritingMachineState;
  mode: WritingModeId;
  synonyms: 1 | 2 | 3;
  language: string;
  customInstruction: string;
  legendOpen: boolean;
  modelReady: boolean;
  offlineCached: boolean;
  deviceLabel: string;
  onSelectMode: (mode: WritingModeId) => void;
  onSynonymsChange: (val: 1 | 2 | 3) => void;
  onLanguageChange: (lang: string) => void;
  onCustomInstructionChange: (val: string) => void;
  onToggleLegend: () => void;
}

export function TopModeBar({
  machine,
  mode,
  synonyms,
  language,
  customInstruction,
  legendOpen,
  modelReady,
  offlineCached,
  deviceLabel,
  onSelectMode,
  onSynonymsChange,
  onLanguageChange,
  onCustomInstructionChange,
  onToggleLegend,
}: TopModeBarProps) {
  if (machine === 'idle') return null;

  const synLabel = synonyms === 1 ? 'Minimal' : synonyms === 3 ? 'High' : 'Balanced';

  return (
    <header className="border-b border-[var(--ax-line)] bg-[var(--ax-surface)]">
      <div className="flex items-center justify-between gap-3 px-4 py-1.5 flex-wrap">
        <div role="tablist" aria-label="Writing modes" className="flex items-center gap-0.5 overflow-x-auto flex-1 min-w-0">
          {WRITING_MODES.map((m) => {
            const selected = m.id === mode;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={selected}
                title={m.tip}
                onClick={() => onSelectMode(m.id)}
                className={`relative shrink-0 px-2.5 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  selected
                    ? 'text-[var(--ax-accent-strong)]'
                    : 'text-[var(--ax-muted)] hover:text-[var(--ax-ink)] hover:bg-[var(--ax-surface-2)]'
                }`}
              >
                {m.label}
                {selected && (
                  <span aria-hidden="true" className="absolute inset-x-2 bottom-0.5 border-b-[2.5px] border-[var(--ax-accent)] rounded" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ax-ink-2)]">
            <span>Synonyms:</span>
            <input
              type="range"
              min={1}
              max={3}
              step={1}
              value={synonyms}
              aria-label="Synonym intensity"
              aria-valuetext={synLabel}
              onChange={(e) => onSynonymsChange((Number(e.target.value) as 1 | 2 | 3) || 2)}
              style={{ accentColor: 'var(--ax-accent)' }}
              className="w-20 cursor-pointer"
            />
            <span className="text-[11px] text-[var(--ax-muted)] min-w-[52px]">{synLabel}</span>
          </label>

          <select
            aria-label="Language"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value)}
            className="h-8 rounded-lg border border-[var(--ax-line)] bg-[var(--ax-surface-2)] text-[var(--ax-ink)] px-2.5 text-xs font-semibold"
          >
            {WRITING_LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>{l.label}</option>
            ))}
          </select>

          <button
            type="button"
            aria-expanded={legendOpen}
            onClick={onToggleLegend}
            className={`h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 ${
              legendOpen
                ? 'border-[var(--ax-accent-line)] bg-[var(--ax-accent-soft)] text-[var(--ax-accent-strong)]'
                : 'border-[var(--ax-line)] bg-[var(--ax-surface)] text-[var(--ax-ink-2)]'
            }`}
          >
            <span>Legend</span>
            <span aria-hidden="true">ⓘ</span>
          </button>
        </div>
      </div>

      {mode === 'custom' && (
        <div className="flex items-center gap-2 px-4 py-2 border-t border-[var(--ax-line)] bg-[var(--ax-surface-2)]">
          <label htmlFor="wt-custom-instr" className="text-xs font-bold text-[var(--ax-muted)] whitespace-nowrap">
            Custom instruction
          </label>
          <input
            id="wt-custom-instr"
            type="text"
            value={customInstruction}
            onChange={(e) => onCustomInstructionChange(e.target.value)}
            placeholder="e.g. Rewrite as a crisp executive memo under 80 words…"
            className="flex-1 h-8 px-3 rounded-lg border border-[var(--ax-line-strong)] bg-[var(--ax-surface)] text-[var(--ax-ink)] text-xs"
          />
        </div>
      )}
    </header>
  );
}

export default TopModeBar;
