import React, { useState } from 'react';
import type { HistoryEntry } from '../state/writingMachine';

interface HistoryDrawerProps {
  history: HistoryEntry[];
  onRestore: (entry: HistoryEntry) => void;
  onDelete: (id: string) => void;
}

export function HistoryDrawer({ history, onRestore, onDelete }: HistoryDrawerProps) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const filtered = history.filter((h) => !q || `${h.tool} ${h.mode} ${h.source} ${h.output}`.toLowerCase().includes(q));

  return (
    <div className="flex flex-col gap-2.5">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search recent runs…"
        aria-label="Search writing history"
        className="w-full h-8 px-2.5 rounded-lg border border-[var(--ax-line)] bg-[var(--ax-surface-2)] text-xs text-[var(--ax-ink)]"
      />
      {filtered.length === 0 ? (
        <p className="text-xs text-[var(--ax-muted)] m-0">No runs saved yet. Rewrites and analyses autosave locally.</p>
      ) : (
        filtered.map((item) => (
          <div key={item.id} className="p-2.5 rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface-2)] flex flex-col gap-1.5">
            <small className="text-[10.5px] text-[var(--ax-muted)]">
              {item.tool} · {item.mode} · {new Date(item.createdAt).toLocaleString()}
            </small>
            <p className="text-xs text-[var(--ax-ink)] m-0 line-clamp-2">{item.output || item.source}</p>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onRestore(item)}
                className="px-2.5 py-1 rounded-lg border border-[var(--ax-line)] bg-[var(--ax-surface)] text-[11px] font-semibold"
              >
                Restore
              </button>
              <button
                type="button"
                onClick={() => onDelete(item.id)}
                className="px-2.5 py-1 rounded-lg text-[11px] text-[var(--ax-muted)] hover:text-[var(--ax-bad)]"
              >
                Delete
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

export default HistoryDrawer;
