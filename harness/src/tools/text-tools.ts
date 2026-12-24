/* Deterministic browser-side text analysis & formatting utility tool.
   Runs locally with zero server calls; complements LLM writing tasks and Writing Studio. */
import type { ToolContext } from './runtime';
import type { ToolDef, ToolResult } from './types';
import { textTransformSchema, type TextTransformArgs } from './schemas';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was', 'one', 'our', 'out',
  'with', 'that', 'this', 'from', 'they', 'have', 'been', 'were', 'said', 'each', 'which', 'their', 'time',
  'will', 'about', 'many', 'then', 'them', 'these', 'some', 'would', 'make', 'like', 'into', 'more', 'very',
  'when', 'what', 'your', 'just', 'know', 'take', 'into', 'year', 'good', 'could', 'than', 'other', 'only',
  'also', 'such', 'there', 'where', 'while', 'should', 'after', 'before', 'because', 'between', 'through',
]);

export function analyzeTextStats(text: string): { words: number; sentences: number; paragraphs: number; characters: number; readingMinutes: number } {
  const s = String(text || '').trim();
  const words = s ? s.split(/\s+/).filter(Boolean).length : 0;
  const sentences = s ? (s.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || []).filter((x) => x.trim().length > 0).length : 0;
  const paragraphs = s ? s.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length : 0;
  return {
    words,
    sentences,
    paragraphs,
    characters: s.length,
    readingMinutes: Math.max(1, Math.ceil(words / 200)),
  };
}

export function extractKeywords(text: string, maxKeywords = 10): string[] {
  const counts = new Map<string, number>();
  const words = String(text || '').toLowerCase().match(/[a-z0-9]{3,}/g) || [];
  for (const w of words) {
    if (STOP_WORDS.has(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, maxKeywords)
    .map(([word]) => word);
}

export async function textTransform(args: TextTransformArgs, ctx: ToolContext): Promise<ToolResult> {
  const raw = String(args.text || '');
  let resultText = raw;
  let data: Record<string, unknown> = {};

  switch (args.op) {
    case 'clean':
    case 'fix_spacing': {
      resultText = raw
        .replace(/\r\n?/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/\s+([,.;:!?])/g, '$1')
        .trim();
      data = { op: args.op, text: resultText };
      break;
    }
    case 'summarize_stats': {
      const stats = analyzeTextStats(raw);
      const keywords = extractKeywords(raw, args.maxKeywords || 8);
      data = { ...stats, keywords };
      resultText = `${stats.words} words, ${stats.sentences} sentences, ${stats.paragraphs} paragraph(s) (~${stats.readingMinutes} min read). Top keywords: ${keywords.join(', ') || 'none'}.`;
      break;
    }
    case 'extract_keywords': {
      const keywords = extractKeywords(raw, args.maxKeywords || 10);
      data = { keywords };
      resultText = keywords.join(', ');
      break;
    }
    case 'format_bullets': {
      const lines = raw
        .split(/\r?\n|(?<=[.!?])\s+/)
        .map((l) => l.replace(/^\s*(?:[-*•–—]|\d+[.)])\s*/, '').trim())
        .filter(Boolean);
      resultText = lines.map((l) => `• ${l}`).join('\n');
      data = { count: lines.length, text: resultText };
      break;
    }
    case 'slugify': {
      resultText = raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120);
      data = { slug: resultText };
      break;
    }
    case 'dedupe_lines': {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const line of raw.split(/\r?\n/)) {
        const key = line.trim();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(line.trimEnd());
      }
      resultText = out.join('\n');
      data = { lines: out.length, text: resultText };
      break;
    }
    case 'sort_lines': {
      const out = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b));
      resultText = out.join('\n');
      data = { lines: out.length, text: resultText };
      break;
    }
  }

  ctx.onStep?.({ label: `Formatted text (${args.op})`, status: 'done' });
  return {
    ok: true,
    summary: resultText,
    data,
  };
}

export const TEXT_TOOLS: ToolDef[] = [
  {
    name: 'text.transform',
    description: 'Run deterministic browser-side text utilities: clean spacing/punctuation, extract keywords, compute word/readability stats, format bullet lists, deduplicate or sort lines, or slugify.',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['text_tools', 'docs'],
    aliases: ['extract keywords', 'clean text', 'format bullets', 'word count'],
    parameters: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['clean', 'summarize_stats', 'extract_keywords', 'format_bullets', 'slugify', 'dedupe_lines', 'sort_lines', 'fix_spacing'] },
        text: { type: 'string', description: 'Text to analyze or format' },
        maxKeywords: { type: 'integer', minimum: 1, maximum: 30 },
      },
      required: ['op', 'text'],
      additionalProperties: false,
    },
    zod: textTransformSchema,
    execute: (args, ctx) => textTransform(args as TextTransformArgs, ctx),
  },
];
