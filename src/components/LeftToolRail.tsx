import React from 'react';
import { WRITING_TOOLS, type WritingToolId } from '../state/writingMachine';

interface LeftToolRailProps {
  activeTool: WritingToolId;
  modelReady: boolean;
  offlineCached: boolean;
  deviceLabel: string;
  onSelectTool: (tool: WritingToolId) => void;
  onOpenOfflineSettings: () => void;
}

const TOOL_GLYPHS: Record<WritingToolId, string> = {
  paraphraser: '⇄',
  grammar: 'A✓',
  ai_detector: '⌖',
  plagiarism: '◈',
  humanizer: '☺',
  translate: '文',
  summarizer: '≡',
  citation: '❞',
};

export function LeftToolRail({
  activeTool,
  modelReady,
  offlineCached,
  deviceLabel,
  onSelectTool,
  onOpenOfflineSettings,
}: LeftToolRailProps) {
  return (
    <aside
      aria-label="Writing tools"
      className="flex flex-col items-center w-[80px] shrink-0 py-2.5 px-1.5 border-r border-[var(--ax-line)] bg-[var(--ax-surface)] gap-1 overflow-y-auto"
    >
      {WRITING_TOOLS.map((tool) => {
        const active = tool.id === activeTool;
        return (
          <button
            key={tool.id}
            type="button"
            title={tool.tip}
            aria-current={active ? 'page' : undefined}
            onClick={() => onSelectTool(tool.id)}
            className={`group relative w-[68px] min-h-[52px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 text-[10px] font-semibold leading-tight text-center transition-colors ${
              active
                ? 'bg-[var(--ax-accent-soft)] text-[var(--ax-accent-strong)]'
                : 'text-[var(--ax-muted)] hover:bg-[var(--ax-surface-2)] hover:text-[var(--ax-ink)]'
            }`}
          >
            {active && (
              <span
                aria-hidden="true"
                className="absolute -left-1.5 top-2.5 bottom-2.5 w-[3.5px] rounded-r bg-[var(--ax-accent)]"
              />
            )}
            <span className="text-[15px] leading-none">{TOOL_GLYPHS[tool.id]}</span>
            <span className="line-clamp-2">{tool.short}</span>
          </button>
        );
      })}

      <div className="flex-1 min-h-3" />

      <button
        type="button"
        onClick={onOpenOfflineSettings}
        title={modelReady ? `Model loaded (${deviceLabel})` : offlineCached ? 'Cached in browser' : 'Download local AI'}
        className={`w-[68px] py-2 px-1 rounded-xl border text-[10px] font-bold flex flex-col items-center gap-1 ${
          modelReady || offlineCached
            ? 'border-[var(--ax-accent-line)] bg-[var(--ax-accent-soft)] text-[var(--ax-accent-strong)]'
            : 'border-[var(--ax-line)] bg-[var(--ax-surface-2)] text-[var(--ax-ink-2)]'
        }`}
      >
        <span
          aria-hidden="true"
          className={`w-2 h-2 rounded-full ${modelReady || offlineCached ? 'bg-[var(--ax-accent)]' : 'bg-[var(--ax-warn)]'}`}
        />
        <span>{modelReady ? 'AI Ready' : offlineCached ? 'Cached' : 'Offline AI'}</span>
      </button>
    </aside>
  );
}

export default LeftToolRail;
