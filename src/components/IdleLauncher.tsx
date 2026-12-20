import React, { useState } from 'react';
import { WRITING_TOOLS, type WritingToolId } from '../state/writingMachine';

interface IdleLauncherProps {
  activeTool: WritingToolId;
  sourceText: string;
  importedFileName: string;
  modelReady: boolean;
  offlineCached: boolean;
  deviceLabel: string;
  onSourceChange: (text: string) => void;
  onImportFile: (file: File) => void;
  onSelectQuickTool: (tool: WritingToolId) => void;
  onLaunch: () => void;
  onStarterClick: (tool: WritingToolId, prompt: string) => void;
}

const STARTERS: Array<{ tool: WritingToolId; title: string; prompt: string }> = [
  { tool: 'paraphraser', title: 'Paraphrase & polish', prompt: 'Rewrite this launch announcement so it sounds clear, confident, and ready for our newsletter.' },
  { tool: 'humanizer', title: 'Humanize AI drafts', prompt: 'Furthermore, utilizing this comprehensive solution facilitates optimal results across today\'s rapidly evolving digital landscape.' },
  { tool: 'summarizer', title: 'Summarize long notes', prompt: 'Summarize these meeting notes into three crisp action items and a two-sentence executive brief.' },
];

export function IdleLauncher({
  activeTool,
  sourceText,
  importedFileName,
  modelReady,
  offlineCached,
  deviceLabel,
  onSourceChange,
  onImportFile,
  onSelectQuickTool,
  onLaunch,
  onStarterClick,
}: IdleLauncherProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const cacheStatus = modelReady
    ? `Model active (${deviceLabel || 'local'})`
    : offlineCached
      ? 'Offline model cached'
      : 'Downloads on demand';

  return (
    <div className="flex-1 flex flex-col items-center px-6 py-10 gap-5 bg-[var(--ax-bg)]">
      <div className="text-center max-w-[680px]">
        <h1 className="m-0 mb-2 text-[clamp(28px,3.6vw,40px)] font-extrabold tracking-tight text-[var(--ax-ink)]">
          Create something great today
        </h1>
        <p className="m-0 text-[15px] text-[var(--ax-muted)]">
          Write, design, build, and polish with 100% local in-browser AI tools for every task.
        </p>
      </div>

      <div className="w-full max-w-[780px] rounded-[22px] border border-[var(--ax-accent-line)] bg-[var(--ax-surface)] shadow-md overflow-hidden">
        <div className="p-4 pb-3">
          <textarea
            value={sourceText}
            onChange={(e) => onSourceChange(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                onLaunch();
              }
            }}
            placeholder="Write, paste, upload, or start with an action below"
            className="w-full min-h-[82px] border-0 bg-transparent text-[var(--ax-ink)] text-sm leading-relaxed resize-none focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2 mt-2">
            <div className="flex items-center gap-2">
              <label
                htmlFor="wt-idle-file"
                title="Import .txt, .md, .docx, PDF, or image"
                className="w-8 h-8 rounded-full border border-[var(--ax-line-strong)] bg-[var(--ax-surface-2)] text-[var(--ax-ink)] grid place-items-center text-lg cursor-pointer hover:border-[var(--ax-accent)]"
              >
                +
              </label>
              <input
                id="wt-idle-file"
                type="file"
                accept=".txt,.md,.csv,.docx,.pdf,image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onImportFile(f);
                  e.target.value = '';
                }}
              />
              <span className="text-[11px] text-[var(--ax-muted)]">
                {importedFileName ? `Attached: ${importedFileName}` : 'Supports .txt, .md, .docx, PDF & OCR'}
              </span>
            </div>

            <button
              type="button"
              onClick={onLaunch}
              aria-label="Open workspace"
              className="w-9 h-9 rounded-full bg-[var(--ax-accent)] text-white grid place-items-center cursor-pointer hover:brightness-105"
            >
              →
            </button>
          </div>
        </div>

        <div className="flex items-center justify-center flex-wrap gap-2 px-4 py-3 border-t border-[var(--ax-line)] bg-[var(--ax-accent-soft)]">
          {[
            { id: 'paraphraser' as WritingToolId, label: 'Paraphraser' },
            { id: 'grammar' as WritingToolId, label: 'Grammar' },
            { id: 'humanizer' as WritingToolId, label: 'AI Humanizer' },
            { id: 'ai_detector' as WritingToolId, label: 'AI Detector' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectQuickTool(p.id)}
              className={`px-3.5 py-1.5 rounded-full border text-xs font-semibold transition ${
                activeTool === p.id
                  ? 'border-[var(--ax-accent)] bg-[var(--ax-accent)] text-white'
                  : 'border-[var(--ax-line)] bg-[var(--ax-surface)] text-[var(--ax-ink)]'
              }`}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            className="px-3.5 py-1.5 rounded-full border border-[var(--ax-line)] bg-[var(--ax-surface)] text-[var(--ax-ink)] text-xs font-semibold"
          >
            {moreOpen ? '− Less' : '+ More'}
          </button>
        </div>

        {moreOpen && (
          <div className="flex flex-wrap justify-center gap-1.5 px-4 py-3 border-t border-[var(--ax-line)] bg-[var(--ax-surface-2)]">
            {WRITING_TOOLS.filter((t) => !['paraphraser', 'grammar', 'humanizer', 'ai_detector'].includes(t.id)).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectQuickTool(t.id)}
                className="px-3 py-1 rounded-full border border-[var(--ax-line)] bg-[var(--ax-surface)] text-[var(--ax-ink)] text-xs font-semibold"
              >
                {t.short}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="w-full max-w-[780px] text-center">
        <span className="block text-xs text-[var(--ax-muted)] mb-2.5">Need an idea? Try one of these…</span>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
          {STARTERS.map((s) => (
            <button
              key={s.title}
              type="button"
              onClick={() => onStarterClick(s.tool, s.prompt)}
              className="p-3.5 rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface)] hover:border-[var(--ax-accent-line)] transition flex flex-col gap-1"
            >
              <span className="text-xs font-bold text-[var(--ax-ink)]">{s.title}</span>
              <small className="text-[11.5px] text-[var(--ax-muted)] truncate">{s.prompt}</small>
            </button>
          ))}
        </div>
      </div>

      <p className="text-[11.5px] text-[var(--ax-muted)] m-0 text-center">
        Everything runs locally in your browser via WebGPU/WASM. Files never leave your device.
      </p>

      {/* Ad-Safe Fixed-Height Slot (prevents CLS) */}
      <div
        aria-label="Advertisement"
        className="w-full max-w-[780px] min-h-[96px] rounded-xl border border-dashed border-[var(--ax-line)] bg-[var(--ax-surface)] grid place-items-center text-xs text-[var(--ax-muted)]"
      >
        <span>Ad-safe slot (96px fixed height)</span>
      </div>

      <div className="w-full max-w-[780px] text-center pt-4 border-t border-[var(--ax-line)]">
        <h2 className="m-0 mb-1.5 text-2xl font-bold text-[var(--ax-ink)]">
          The only local AI writing studio you need
        </h2>
        <p className="m-0 text-sm text-[var(--ax-muted)]">
          Bring your ideas to life with private on-device AI that writes with you, not for you.
        </p>
      </div>

      <p className="m-0 text-[11.5px] text-[var(--ax-muted)] text-center flex items-center justify-center flex-wrap gap-1.5">
        <span>🔒 100% local · No uploads · Free ad-supported</span>
        <span aria-hidden="true">·</span>
        <span>★ 4.7 · On-device WebGPU / WASM</span>
        <span aria-hidden="true">·</span>
        <span>{cacheStatus}</span>
      </p>
    </div>
  );
}

export default IdleLauncher;
