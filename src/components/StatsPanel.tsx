import React from 'react';
import { analyzeAiRisk, type AnalysisResult, type TextStats } from '../state/writingMachine';

interface StatsPanelProps {
  stats: TextStats;
  sourceText: string;
  analysis: AnalysisResult | null;
  onJumpToSentence: (idx: number) => void;
}

export function StatsPanel({ stats, sourceText, analysis, onJumpToSentence }: StatsPanelProps) {
  const effectiveAnalysis = analysis || (sourceText.trim() ? analyzeAiRisk(sourceText) : null);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        {[
          ['Words', stats.wordCount],
          ['Sentences', stats.sentenceCount],
          ['Readability Grade', stats.fkGrade],
          ['Flesch Ease', `${stats.fleschEase}/100`],
          ['Read Time', `${stats.readMinutes} min`],
          ['Unique Words', `${stats.lexicalDiversity}%`],
        ].map(([label, value]) => (
          <div key={String(label)} className="p-2.5 rounded-xl border border-[var(--ax-line)] bg-[var(--ax-surface-2)]">
            <small className="block text-[10.5px] text-[var(--ax-muted)]">{label}</small>
            <b className="text-base text-[var(--ax-ink)] tabular-nums">{value}</b>
          </div>
        ))}
      </div>

      {effectiveAnalysis && effectiveAnalysis.issues.length > 0 && (
        <div>
          <strong className="block text-xs mb-1.5 text-[var(--ax-ink)]">Clickable spans</strong>
          <div className="flex flex-wrap gap-1.5">
            {effectiveAnalysis.issues.map((iss, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onJumpToSentence(iss.sentenceIndex)}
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
    </div>
  );
}

export default StatsPanel;
