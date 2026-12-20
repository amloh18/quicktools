import React from 'react';

interface LegendPopoverProps {
  open: boolean;
  onClose: () => void;
}

export function LegendPopover({ open, onClose }: LegendPopoverProps) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-label="Highlight legend"
      className="fixed top-[116px] right-[72px] z-50 w-[min(300px,calc(100vw-32px))] p-3.5 rounded-2xl border border-[var(--ax-line-strong)] bg-[var(--ax-surface)] shadow-xl text-xs"
    >
      <div className="flex items-center justify-between mb-2">
        <strong className="text-[13px] text-[var(--ax-ink)]">Highlight Legend</strong>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close legend"
          className="w-7 h-7 rounded-lg border border-[var(--ax-line)] bg-[var(--ax-surface)] text-[var(--ax-muted)] grid place-items-center"
        >
          ✕
        </button>
      </div>
      <div className="divide-y divide-[var(--ax-line)]">
        <div className="flex items-start gap-2.5 py-2">
          <span className="w-3.5 h-3.5 rounded shrink-0 mt-0.5 bg-[var(--ax-accent-soft)] border border-[var(--ax-accent-line)]" />
          <div>
            <b className="text-[var(--ax-ink)]">Changed words</b>
            <p className="text-[var(--ax-muted)] m-0">Phrasing adjusted from your source text</p>
          </div>
        </div>
        <div className="flex items-start gap-2.5 py-2">
          <span className="w-3.5 h-3.5 rounded shrink-0 mt-0.5 border-b-2 border-[var(--ax-warn)]" />
          <div>
            <b className="text-[var(--ax-ink)]">Synonyms</b>
            <p className="text-[var(--ax-muted)] m-0">Substituted vocabulary based on slider level</p>
          </div>
        </div>
        <div className="flex items-start gap-2.5 py-2">
          <span className="w-3.5 h-3.5 rounded shrink-0 mt-0.5 bg-[var(--ax-ok-soft)] border-b-2 border-[var(--ax-ok)]" />
          <div>
            <b className="text-[var(--ax-ink)]">Grammar &amp; mechanics</b>
            <p className="text-[var(--ax-muted)] m-0">Detected spelling, agreement, or passive spans</p>
          </div>
        </div>
        <div className="flex items-start gap-2.5 py-2">
          <span className="w-3.5 h-3.5 rounded shrink-0 mt-0.5 bg-[var(--ax-bad-soft)] border-b-2 border-[var(--ax-bad)]" />
          <div>
            <b className="text-[var(--ax-ink)]">AI-risk / Similarity spans</b>
            <p className="text-[var(--ax-muted)] m-0">Sentences flagged by detector or n-gram check</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default LegendPopover;
