/* Deterministic orchestration helpers for small models and local/offline generation.
   The plan builders turn a prompt into semantic outlines without layout coordinates.
   Materializers apply engine-owned IDs and commands; layout repair only splits content
   into continuation slides and never deletes text. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { CommandBus, OP, type EngineCommand, type CommandReceipt, type EngineState } from '../core/commands';
import { createDocumentIR, createDeckIR, type DocumentIR, type DeckIR } from '../core/ir';
import { createIdAllocator } from '../core/ids';
import { paginateDocument, inspectDocumentLayout, type DocumentLayout } from '../engines/document/paginator';
import { solveDeck, inspectDeckLayout, type DeckLayout } from '../engines/slides/solver';
import { getArchetype } from '../engines/slides/archetypes';
import { THEME_IDS } from '../design/theme';

export interface PlanBlock {
  type: string;
  text?: string;
  level?: 1 | 2 | 3;
  items?: string[];
  tone?: 'info' | 'warn' | 'success';
  table?: { headers: string[]; rows: string[][]; caption?: string; source?: string };
  media?: { aspectRatio: number; fit: 'cover' | 'contain'; query?: string; caption?: string; loading?: boolean };
  chart?: { type: 'bar' | 'line' | 'pie' | 'donut' | 'area'; labels: string[]; series: Array<{ name: string; values: number[] }>; units?: string; source?: string; highlightIndex?: number };
  diagram?: { type: 'process' | 'funnel' | 'cycle' | 'hierarchy' | 'quadrant' | 'timeline' | 'hub_spoke'; nodes: Array<{ id?: string; label: string; detail?: string }>; title?: string };
}

export interface DocumentPlan {
  title: string;
  themeId: string;
  density: 'compact' | 'comfortable' | 'spacious';
  tocEnabled: boolean;
  prompt: string;
  sections: Array<{ heading: string; blocks: PlanBlock[] }>;
}

export interface DeckPlanSlide {
  layoutId: string;
  zones: Record<string, { contentType: string; content: unknown }>;
  speakerNotes?: string;
}

export interface DeckPlan {
  title: string;
  themeId: string;
  density: 'compact' | 'comfortable' | 'spacious';
  slideSize: '16:9' | '4:3';
  prompt: string;
  slides: DeckPlanSlide[];
}

export interface MaterializeResult<T> {
  ok: boolean;
  ir?: T;
  receipts: CommandReceipt[];
  commands: number;
  error?: string;
  rejected?: CommandReceipt;
}

/* ------------------------------ Text helpers ------------------------------ */

export function splitWords(text: string): string[] {
  return String(text || '').trim().split(/\s+/).filter(Boolean);
}

export function shortText(text: string, maxWords: number, maxChars = 140): string {
  const words = splitWords(text);
  let out = words.slice(0, maxWords).join(' ');
  if (out.length > maxChars) out = out.slice(0, maxChars - 1).trimEnd() + '…';
  return out;
}

function stripBulletMarker(line: string): string {
  return line.replace(/^\s*(?:[-*•–—]|\d+[.)])\s+/, '').replace(/\s+/g, ' ').trim();
}

function isBulletLine(line: string): boolean {
  return /^\s*(?:[-*•–—]|\d+[.)])\s+/.test(line);
}

function sentenceSplit(text: string): string[] {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const parts = clean.match(/[^.!?।]+[.!?।]+|[^.!?।]+$/g) || [clean];
  return parts.map((s) => s.trim()).filter(Boolean);
}

export function deriveTopic(prompt: string): string {
  let text = String(prompt || '').replace(/\r\n?/g, '\n').trim();
  const firstLine = text.split('\n').find((l) => l.trim()) || text;
  let s = firstLine.trim();
  const about = /\b(?:about|on|covering|titled|called|named)\s+(.{2,120})$/i.exec(s.replace(/[:\n].*$/, ''));
  if (about) {
    let topic = about[1]!.replace(/^["'“”]|["'“”]$/g, '').replace(/\s+(?:with|using|in|as|for)\s+.*$/i, '').trim();
    if (topic.length >= 2) return cleanTopic(topic);
  }
  s = s.replace(/^(?:please\s+)?(?:can you\s+|could you\s+)?(?:create|make|generate|write|draft|prepare|build|compose|design|turn|convert|summarize)\s+(?:me\s+)?/i, '');
  s = s.replace(/^(?:a|an|the)\s+/i, '');
  s = s.replace(/^(?:\d[\d,]*[- ]word\s+)?(?:short\s+|detailed\s+|professional\s+|formal\s+|simple\s+)?(?:presentation|slide\s*deck|slides?|deck|pitch\s*deck|keynote|powerpoint|pptx|document|report|memo|proposal|white\s*paper|whitepaper|manual|guide|article|brief|handbook|policy|specification)\b/i, '');
  s = s.replace(/^(?:about|on|covering|titled|called|named)\s+/i, '');
  s = s.replace(/\b(?:with|using)\s+.*$/i, '').replace(/^[\s:—-]+|[\s:.,—]+$/g, '');
  return cleanTopic(s || firstLine);
}

function cleanTopic(text: string): string {
  let s = String(text || '').replace(/\s+/g, ' ').replace(/^["'“”]+|["'“”]+$/g, '').trim();
  if (!s) s = 'Untitled';
  if (s.length > 72) s = s.slice(0, 70).trimEnd() + '…';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function hasDeckIntent(text: string): boolean {
  return /\b(presentation|slide\s*deck|slides?|deck|pitch\s*deck|keynote|powerpoint|pptx)\b/i.test(text);
}
function hasDocIntent(text: string): boolean {
  return /\b(document|report|memo|proposal|white\s*paper|whitepaper|manual|guide|article|brief|handbook|policy|specification)\b/i.test(text);
}

export function detectRequestKind(prompt: string): 'document' | 'deck' {
  const s = String(prompt || '');
  const first = s.split('\n').find((l) => l.trim()) || s;
  const deck = hasDeckIntent(first) || hasDeckIntent(s.slice(0, 240));
  const doc = hasDocIntent(first);
  if (deck && !doc) return 'deck';
  if (doc && !deck) return 'document';
  if (deck && doc) return hasDeckIntent(first) && !hasDocIntent(first) ? 'deck' : /\b(turn|convert|summari[sz]e|condense)\b/i.test(first) && hasDeckIntent(first) ? 'deck' : 'document';
  return s.length < 240 && /\b(one[- ]line|sentence|brief)\b/i.test(s) ? 'document' : 'document';
}

/** Pulls pasted source text from a prompt, keeping the instruction line separate. */
export function extractPastedSource(prompt: string): { instruction: string; source: string } {
  const raw = String(prompt || '').replace(/\r\n?/g, '\n').trim();
  if (raw.length < 80 || !raw.includes('\n')) return { instruction: raw, source: '' };
  const lines = raw.split('\n');
  const first = lines[0]!.trim();
  const rest = lines.slice(1).join('\n').trim();
  const instructionLike = /^(?:please\s+)?(?:create|make|generate|write|draft|prepare|build|compose|design|turn|convert|summari[sz]e)\b/i.test(first) || /:\s*$/.test(first) || hasDeckIntent(first) || hasDocIntent(first);
  if (rest.length < 60) return { instruction: raw, source: '' };
  if (!instructionLike && rest.length < 160) return { instruction: raw, source: '' };
  const looksInstruction = instructionLike || rest.length < 160 || raw.length < 220;
  if (looksInstruction) return { instruction: first, source: rest };
  return { instruction: '', source: raw };
}

interface SourceSection { heading: string; paragraphs: string[]; bullets: string[] }

function parseSourceSections(source: string): SourceSection[] {
  const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n');
  const hasMarkdown = lines.some((l) => /^#{1,4}\s+\S/.test(l));
  const sections: SourceSection[] = [];
  let current: SourceSection | null = null;
  const pushSection = () => { if (current && (current.paragraphs.length || current.bullets.length)) sections.push(current); };

  const flushParagraph = (buf: string[]) => {
    if (!buf.length) return;
    const text = buf.join(' ').replace(/\s+/g, ' ').trim();
    buf.length = 0;
    if (!text) return;
    if (!current) current = { heading: '', paragraphs: [], bullets: [] };
    // Split very long paragraphs into paragraph-sized chunks so DOCX/PDF text stays readable.
    if (text.length > 1200) {
      const sentences = sentenceSplit(text);
      let chunk = '';
      for (const sen of sentences) {
        if ((chunk + ' ' + sen).trim().length > 1000 && chunk) { current.paragraphs.push(chunk.trim()); chunk = ''; }
        chunk = (chunk + ' ' + sen).trim();
      }
      if (chunk) current.paragraphs.push(chunk.trim());
    } else current.paragraphs.push(text);
  };

  let paraBuf: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trim();
    if (!trimmed) { flushParagraph(paraBuf); continue; }
    const heading = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (heading) {
      flushParagraph(paraBuf);
      pushSection();
      current = { heading: heading[2]!.replace(/[#*_`]/g, '').trim().slice(0, 160) || 'Section', paragraphs: [], bullets: [] };
      continue;
    }
    if (hasMarkdown) {
      if (isBulletLine(line)) { flushParagraph(paraBuf); if (!current) current = { heading: 'Overview', paragraphs: [], bullets: [] }; current.bullets.push(stripBulletMarker(line)); }
      else paraBuf.push(trimmed);
      continue;
    }
    // Plain text: paragraph breaks define sections; bullet lines stay as lists.
    if (isBulletLine(line)) { flushParagraph(paraBuf); if (!current) current = { heading: '', paragraphs: [], bullets: [] }; current.bullets.push(stripBulletMarker(line)); }
    else paraBuf.push(trimmed);
  }
  flushParagraph(paraBuf);
  pushSection();

  if (hasMarkdown) return sections;

  // No markdown headings: group paragraphs/bullets into readable sections.
  const flat: SourceSection = sections.length === 1 ? sections[0]! : { heading: '', paragraphs: sections.flatMap((s) => s.paragraphs), bullets: sections.flatMap((s) => s.bullets) };
  const headings = ['Overview', 'Key Points', 'Details', 'Analysis', 'Recommendations', 'Next Steps'];
  const out: SourceSection[] = [];
  const paras = flat.paragraphs;
  if (paras.length <= 3 && flat.bullets.length <= 12) {
    out.push({ heading: headings[0]!, paragraphs: paras, bullets: flat.bullets });
    return out;
  }
  const groupSize = Math.max(1, Math.ceil((paras.length + Math.ceil(flat.bullets.length / 6)) / 5));
  let pi = 0; let bi = 0; let hi = 0;
  while (pi < paras.length || bi < flat.bullets.length) {
    const sec: SourceSection = { heading: headings[Math.min(hi, headings.length - 1)]! + (hi >= headings.length ? ` ${hi + 1}` : ''), paragraphs: [], bullets: [] };
    let count = 0;
    while (pi < paras.length && count < groupSize) { sec.paragraphs.push(paras[pi++]!); count += 1; }
    let bcount = 0;
    while (bi < flat.bullets.length && bcount < 8) { sec.bullets.push(flat.bullets[bi++]!); bcount += 1; }
    out.push(sec);
    hi += 1;
  }
  return out.length ? out : [{ heading: 'Overview', paragraphs: flat.paragraphs, bullets: flat.bullets }];
}

function sourceWords(source: string): number {
  return splitWords(source).length;
}

function makeTable(headers: string[], rows: string[][], caption?: string): PlanBlock {
  return { type: 'table', table: { headers, rows, ...(caption ? { caption } : {}), source: 'Illustrative placeholders — replace with verified figures.' } };
}

function sampleChart(topic: string, kind: 'bar' | 'line' = 'bar'): PlanBlock {
  return {
    type: 'chart',
    chart: {
      type: kind, labels: ['Q1', 'Q2', 'Q3', 'Q4'],
      series: [{ name: 'Current year', values: [42, 55, 61, 72] }, { name: 'Previous year', values: [36, 44, 52, 58] }],
      source: `Illustrative trend for ${shortText(topic, 7)}.`,
    },
  };
}

/* --------------------------- Document plan builder -------------------------- */

export function buildDocumentPlanFromPrompt(prompt: string, opts: { themeId?: string; density?: 'compact' | 'comfortable' | 'spacious' } = {}): DocumentPlan {
  const { instruction, source } = extractPastedSource(prompt);
  const topic = deriveTopic(instruction || prompt);
  const lower = prompt.toLowerCase();
  const words = sourceWords(source);
  const sw = sourceWords(source);
  const themeId = opts.themeId && THEME_IDS.includes(opts.themeId as any) ? opts.themeId : (/\b(minimal|mono|black|elegant)\b/.test(lower) ? 'ink' : /\b(green|nature|eco)\b/.test(lower) ? 'forest' : /\b(modern|blue|clean)\b/.test(lower) ? 'modern' : /\b(teal|aqua)\b/.test(lower) ? 'teal' : /\b(purple|plum|violet)\b/.test(lower) ? 'plum' : 'classic');
  const density = opts.density || (/\b(compact|dense|short)\b/.test(lower) ? 'compact' : /\b(spacious|airy)\b/.test(lower) ? 'spacious' : 'comfortable');
  const sections: DocumentPlan['sections'] = [];

  if (source) {
    const parsed = parseSourceSections(source);
    parsed.forEach((sec, idx) => {
      const heading = sec.heading || (idx === 0 ? 'Overview' : `Section ${idx + 1}`);
      const blocks: PlanBlock[] = [];
      sec.paragraphs.forEach((p) => blocks.push({ type: 'paragraph', text: p }));
      if (sec.bullets.length) blocks.push({ type: 'bullets', items: sec.bullets });
      if (!blocks.length) blocks.push({ type: 'paragraph', text: `${heading} is covered in this section.` });
      sections.push({ heading: shortText(heading, 12, 120), blocks });
    });
    // Wide tables / financial content asked for with pasted text.
    if (/\b(table|financial|budget|revenue|expense|cost|quarter)\b/.test(lower)) {
      sections.push({
        heading: 'Financial Summary',
        blocks: [
          makeTable(['Item', 'Q1', 'Q2', 'Q3', 'Q4', 'Total'], [
            ['Revenue', '—', '—', '—', '—', '—'],
            ['Direct costs', '—', '—', '—', '—', '—'],
            ['Operating costs', '—', '—', '—', '—', '—'],
            ['Margin', '—', '—', '—', '—', '—'],
          ], 'Quarterly summary'),
        ],
      });
    }
    if (/\b(chart|graph|trend)\b/.test(lower)) sections.push({ heading: 'Trend Chart', blocks: [sampleChart(topic, /\bline\b/.test(lower) ? 'line' : 'bar')] });
  } else {
    const oneLine = /\b(one[- ]line|sentence|short note|quick note|brief)\b/.test(lower);
    sections.push({
      heading: 'Overview',
      blocks: [
        { type: 'paragraph', text: `${topic} is summarised here with a clear purpose, scope and set of outcomes. This document keeps the key facts together so readers can act on them quickly.` },
        ...(oneLine ? [] : [{ type: 'bullets' as const, items: [`Purpose: explain ${shortText(topic, 8, 60)}`, 'Scope: what is included and excluded', 'Outcome: the decision or next action'] }]),
      ],
    });
    if (!oneLine) {
      sections.push({
        heading: 'Key Points',
        blocks: [
          { type: 'paragraph', text: `The main points for ${shortText(topic, 8, 60)} are grouped below. Use them as the basis for review and discussion.` },
          { type: 'bullets', items: ['Start with the problem and the people affected', 'State the evidence and the main assumptions', 'Agree the measure of success before work starts'] },
          { type: 'callout', tone: 'info', text: 'Keep this section short. Move detail into the sections that follow.' },
        ],
      });
      sections.push({
        heading: 'Details',
        blocks: [
          { type: 'paragraph', text: `This section records the working detail for ${shortText(topic, 8, 60)}. It covers the approach, the sequence of work and the owner for each step.` },
          { type: 'numbers', items: ['Confirm the goal and constraints', 'Collect the facts and open questions', 'Choose the option that meets the constraints', 'Record the decision and the owner'] },
          { type: 'quote', text: 'Clear writing turns a good plan into shared action.' },
        ],
      });
      if (/\b(financial|budget|revenue|expense|cost|quarter|sales|report)\b/.test(lower)) {
        sections.push({ heading: 'Financial Summary', blocks: [makeTable(['Item', 'Q1', 'Q2', 'Q3', 'Q4'], [['Revenue', '—', '—', '—', '—'], ['Costs', '—', '—', '—', '—'], ['Margin', '—', '—', '—', '—']], 'Quarterly overview')] });
      }
      if (/\b(chart|graph|data|trend|metric|kpi)\b/.test(lower)) {
        sections.push({ heading: 'Trend Chart', blocks: [sampleChart(topic, /\bline\b/.test(lower) ? 'line' : 'bar'), { type: 'bullets', items: ['Replace the illustrative values with measured data', 'Add the source and date under the chart'] }] });
      }
      if (/\b(diagram|process|workflow|steps|timeline)\b/.test(lower)) {
        sections.push({ heading: 'Process', blocks: [{ type: 'diagram', diagram: { type: 'process', title: 'Main steps', nodes: [{ label: 'Prepare' }, { label: 'Build' }, { label: 'Review' }, { label: 'Share' }] } }] });
      }
      sections.push({
        heading: 'Next Steps',
        blocks: [
          { type: 'paragraph', text: 'Agree the next action, the owner and the due date. Review progress at the next check-in.' },
          { type: 'bullets', items: ['Owner: name one person for each action', 'Date: set a clear due date', 'Review: check progress and update this document'] },
        ],
      });
    }
  }

  // Cover a long source document with a bounded TOC when requested or when the source is long.
  const tocEnabled = /\b(table of contents|toc|contents page)\b/.test(lower) || (sw > 600 && sections.length >= 4);
  if (/\b(infographic|chart|visual|report)\b/.test(lower) && !sections.some((s) => s.blocks.some((b) => b.chart))) {
    sections[sections.length - 1]!.blocks.push(sampleChart(topic));
  }
  if (/\b(image|photo|picture)\b/.test(lower) && !sections.some((s) => s.blocks.some((b) => b.type === 'image'))) {
    sections[sections.length - 1]!.blocks.push({ type: 'image', media: { aspectRatio: 16 / 9, fit: 'cover', query: shortText(topic, 6), caption: shortText(topic, 8) } });
  }
  void words;
  return { title: topic, themeId, density, tocEnabled, prompt, sections };
}

/* ----------------------------- Deck plan builder --------------------------- */

function slideTitleFor(topic: string, suffix?: string): string {
  const base = shortText(topic, 7, 52);
  return suffix ? shortText(`${base} — ${suffix}`, 10, 64) : base;
}

function bulletFromSentence(sentence: string): string {
  const s = sentence.replace(/\s+/g, ' ').replace(/^[-*•]\s*/, '').trim();
  if (s.length <= 88) return s;
  return s.slice(0, 84).trimEnd().replace(/[,;:.]?$/, '') + '…';
}

export function buildDeckPlanFromPrompt(prompt: string, opts: { themeId?: string; density?: 'compact' | 'comfortable' | 'spacious' } = {}): DeckPlan {
  const { instruction, source } = extractPastedSource(prompt);
  const topic = deriveTopic(instruction || prompt);
  const lower = prompt.toLowerCase();
  const themeId = opts.themeId && THEME_IDS.includes(opts.themeId as any) ? opts.themeId : (/\b(dark|midnight|navy)\b/.test(lower) ? 'ink' : /\b(modern|blue|clean)\b/.test(lower) ? 'modern' : /\b(green|nature|eco)\b/.test(lower) ? 'forest' : /\b(teal|aqua)\b/.test(lower) ? 'teal' : /\b(purple|plum|violet)\b/.test(lower) ? 'plum' : 'classic');
  const density = opts.density || (/\b(compact|dense|short)\b/.test(lower) ? 'compact' : /\b(spacious|airy)\b/.test(lower) ? 'spacious' : 'comfortable');
  const slides: DeckPlanSlide[] = [];
  const cover = (title: string, subtitle?: string): DeckPlanSlide => ({
    layoutId: 'title_hero',
    zones: {
      title: { contentType: 'title', content: shortText(title, 10, 70) },
      ...(subtitle ? { subtitle: { contentType: 'text', content: shortText(subtitle, 18, 130) } } : {}),
    },
  });
  const bulletSlide = (title: string, bullets: string[], notes?: string): DeckPlanSlide => ({
    layoutId: 'bullet_spotlight',
    zones: {
      title: { contentType: 'title', content: shortText(title, 10, 66) },
      bullets: { contentType: 'bullets', content: bullets.map((b) => bulletFromSentence(b)).slice(0, 12) },
    },
    ...(notes ? { speakerNotes: notes } : {}),
  });

  if (source) {
    const sections = parseSourceSections(source);
    const isLong = sourceWords(source) >= 600;
    const sentences: string[] = [];
    const headings: Array<{ index: number; heading: string }> = [];
    sections.forEach((sec) => {
      if (sec.heading && sections.length > 1) headings.push({ index: sentences.length, heading: sec.heading });
      sec.paragraphs.forEach((p) => sentenceSplit(p).forEach((s) => sentences.push(s)));
      sec.bullets.forEach((b) => { if (b.trim()) sentences.push(b); });
    });
    if (!sentences.length) sentences.push(topic);
    slides.push(cover(topic, isLong ? `Key points from a ${sourceWords(source).toLocaleString()}-word summary` : shortText(sentences[0] || topic, 16, 120)));

    // Choose a chunk size that keeps the deck within the 80-slide schema limit without dropping text.
    let chunk = isLong ? 6 : 5;
    const dividerCount = headings.length + 1;
    const estimate = () => 1 + dividerCount + Math.ceil(sentences.length / chunk) + 1;
    while (estimate() > 78 && chunk < 12) chunk += 1;
    const addDividers = headings.length > 0 && estimate() + headings.length <= 80 && headings.length > 1 && sentences.length / chunk > 4;
    const headingAt = new Map<number, string>();
    if (addDividers) headings.forEach((h) => { if (!headingAt.has(h.index)) headingAt.set(h.index, h.heading); });

    let idx = 0;
    let added = 0;
    if (addDividers) {
      slides.push({ layoutId: 'bullet_spotlight', zones: { title: { contentType: 'title', content: 'Agenda' }, bullets: { contentType: 'bullets', content: headings.slice(0, 6).map((h) => shortText(h.heading, 8, 70)) } } });
    }
    while (idx < sentences.length) {
      const heading = headingAt.get(idx);
      if (heading && added > 0) {
        slides.push({ layoutId: 'section_divider', zones: { title: { contentType: 'title', content: shortText(heading, 9, 64) }, subtitle: { contentType: 'text', content: `Part ${Math.floor(added / Math.max(1, Math.ceil(sentences.length / chunk / Math.max(1, headings.length)))) + 1}` } } });
      }
      const part = sentences.slice(idx, idx + chunk);
      idx += chunk;
      const titleBase = heading || topic;
      const partNo = Math.floor(idx / chunk);
      slides.push(bulletSlide(added === 0 && !heading ? slideTitleFor(topic, 'Key points') : `${shortText(titleBase, 7, 52)}${idx < sentences.length ? ` (${Math.floor(idx / chunk)})` : ''}`, part, `Cover the points on this slide in plain language.`));
      added += 1;
      if (slides.length >= 78) break;
    }
    // Preserve any remaining sentences by putting them on continuation bullet slides up to the schema cap.
    while (idx < sentences.length && slides.length < 80) {
      const part = sentences.slice(idx, idx + Math.min(12, Math.max(chunk, 8)));
      idx += part.length;
      slides.push(bulletSlide(slideTitleFor(topic, 'Continued'), part));
    }
  } else {
    const topicShort = slideTitleFor(topic);
    const oneLine = /\b(one[- ]line|single slide|one slide)\b/.test(lower);
    slides.push(cover(topic, 'A clear, concise overview'));
    if (!oneLine) {
      slides.push({
        layoutId: 'bullet_spotlight',
        zones: {
          title: { contentType: 'title', content: 'Agenda' },
          bullets: { contentType: 'bullets', content: ['Context and purpose', 'Key points and evidence', 'Plan and next steps'] },
        },
        speakerNotes: 'Set the expectation for the next few minutes.',
      });
      slides.push({
        layoutId: 'bullet_spotlight',
        zones: {
          title: { contentType: 'title', content: 'Key Points' },
          bullets: { contentType: 'bullets', content: [`${shortText(topicShort, 6, 48)} matters now`, 'Three priorities guide the work', 'Clear measures keep progress visible', 'Risks are tracked and owned'] },
        },
        speakerNotes: 'Pause after each point and invite questions.',
      });
      slides.push({
        layoutId: 'two_column_compare',
        zones: {
          title: { contentType: 'title', content: 'Current vs Target' },
          left: { contentType: 'bullets', content: ['Manual, slow handoffs', 'Unclear ownership', 'Limited reporting'] },
          right: { contentType: 'bullets', content: ['Simple shared workflow', 'One owner per action', 'Live progress measures'] },
        },
      });
      slides.push({
        layoutId: 'timeline_vertical',
        zones: {
          title: { contentType: 'title', content: 'Roadmap' },
          timeline: { contentType: 'diagram', content: { type: 'timeline', nodes: [{ label: 'Discover', detail: 'Confirm the problem' }, { label: 'Design', detail: 'Agree the approach' }, { label: 'Build', detail: 'Deliver in small steps' }, { label: 'Launch', detail: 'Review and improve' }] } },
          caption: { contentType: 'text', content: 'Illustrative timeline' },
        },
      });
      slides.push({
        layoutId: 'process_steps_h',
        zones: {
          title: { contentType: 'title', content: 'How It Works' },
          steps: { contentType: 'diagram', content: { type: 'process', nodes: [{ label: 'Plan' }, { label: 'Create' }, { label: 'Review' }, { label: 'Share' }] } },
        },
      });
      if (/\b(chart|graph|data|metric|kpi|financial|budget|revenue|sales|trend|report)\b/.test(lower)) {
        slides.push({
          layoutId: 'chart_left_insight_right',
          zones: {
            title: { contentType: 'title', content: 'Trend Overview' },
            chart: { contentType: 'chart', content: { type: /\bline\b/.test(lower) ? 'line' : 'bar', labels: ['Q1', 'Q2', 'Q3', 'Q4'], series: [{ name: 'Current year', values: [42, 55, 61, 72] }, { name: 'Previous year', values: [36, 44, 52, 58] }], source: `Illustrative data for ${shortText(topic, 6, 48)}.` } },
            insights: { contentType: 'bullets', content: ['Growth is steady across quarters', 'Second half leads the year', 'Replace sample values with real data'] },
            caption: { contentType: 'text', content: 'Illustrative data — replace with verified figures.' },
          },
        });
      }
      if (/\b(metric|kpi|financial|budget|revenue|sales|report|result)\b/.test(lower)) {
        slides.push({
          layoutId: 'kpi_row_with_narrative',
          zones: {
            title: { contentType: 'title', content: 'Key Metrics' },
            kpis: { contentType: 'kpis', content: [{ label: 'Reach', value: '72%', note: 'Illustrative' }, { label: 'Growth', value: '+18%', note: 'Illustrative' }, { label: 'Quality', value: '94%', note: 'Illustrative' }] },
            narrative: { contentType: 'bullets', content: ['Values are examples', 'Replace with measured results', 'Add the source and date'] },
          },
        });
      }
      if (/\b(image|photo|picture|cover)\b/.test(lower)) {
        slides.push({
          layoutId: 'split_image_full_bleed',
          zones: {
            image: { contentType: 'image', content: { aspectRatio: 8 / 9, fit: 'cover', query: shortText(topic, 6), caption: shortText(topic, 8), loading: true } },
            title: { contentType: 'title', content: shortText(topic, 6, 48) },
            body: { contentType: 'bullets', content: ['Reserve a stable image slot', 'Replace the placeholder when ready'] },
          },
        });
      }
    }
    slides.push(cover('Key Takeaways', oneLine ? shortText(topic, 6, 60) : 'A clear plan with owners, dates and measures'));
    // Avoid more than two consecutive identical non-cover layouts when the source is tiny.
    if (slides.length === 2) slides[1] = bulletSlide(topicShort, [shortText(topic, 10, 80)], 'Key message for this slide.');
  }

  return { title: topic, themeId, density, slideSize: '16:9', prompt, slides };
}

/* ------------------------------ Materializers ------------------------------ */

function freshBus(initial: EngineState): CommandBus { return new CommandBus(initial); }

export function materializeDocumentPlan(plan: DocumentPlan): MaterializeResult<DocumentIR> {
  const docId = `doc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const draft = createDocumentIR({ documentId: docId, title: plan.title, themeId: plan.themeId, density: plan.density, tocEnabled: plan.tocEnabled });
  const bus = freshBus({ kind: 'document', ir: draft });
  const allocator = createIdAllocator(docId, []);
  const receipts: CommandReceipt[] = [];
  let commands = 0;
  const send = (partial: Omit<EngineCommand, 'documentId' | 'expectedRevision' | 'commandId'>) => {
    commands += 1;
    const r = bus.dispatch({ commandId: `${docId}_c${commands}`, documentId: docId, expectedRevision: bus.revision(), ...partial });
    receipts.push(r);
    return r;
  };
  for (const sec of plan.sections) {
    const secId = allocator.next('sec');
    let r = send({ operation: OP.ADD_SECTION, payload: { heading: sec.heading, id: secId }, source: 'ai' });
    if (r.status === 'REJECTED') return { ok: false, receipts, commands, rejected: r, error: r.issues[0]?.hint };
    const blocks = sec.blocks.slice();
    const firstIsHeading = blocks[0] && blocks[0].type === 'heading' && (blocks[0].level || 1) === 1;
    if (!firstIsHeading) {
      r = send({ operation: OP.ADD_BLOCK, payload: { sectionId: secId, type: 'heading', text: sec.heading, level: 1 }, source: 'ai' });
      if (r.status === 'REJECTED') return { ok: false, receipts, commands, rejected: r, error: r.issues[0]?.hint };
    }
    for (const block of blocks) {
      r = send({ operation: OP.ADD_BLOCK, payload: { ...block, sectionId: secId }, source: 'ai' });
      if (r.status === 'REJECTED') return { ok: false, receipts, commands, rejected: r, error: r.issues[0]?.hint };
    }
  }
  const state = bus.getState();
  return { ok: true, ir: (state as { kind: 'document'; ir: DocumentIR }).ir, receipts, commands };
}

export function materializeDeckPlan(plan: DeckPlan): MaterializeResult<DeckIR> {
  const deckId = `deck_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const draft = createDeckIR({ deckId, title: plan.title, themeId: plan.themeId, density: plan.density, slideSize: plan.slideSize });
  const bus = freshBus({ kind: 'deck', ir: draft });
  const receipts: CommandReceipt[] = [];
  let commands = 0;
  const send = (partial: Omit<EngineCommand, 'documentId' | 'expectedRevision' | 'commandId'>) => {
    commands += 1;
    const r = bus.dispatch({ commandId: `${deckId}_c${commands}`, documentId: deckId, expectedRevision: bus.revision(), ...partial });
    receipts.push(r);
    return r;
  };
  for (const slide of plan.slides) {
    if (!getArchetype(slide.layoutId)) return { ok: false, receipts, commands, error: `Unknown archetype ${slide.layoutId}`, rejected: { status: 'REJECTED', operation: 'OP_ADD_SLIDE', commandId: '', revision: bus.revision(), createdIds: [], updatedIds: [], issues: [{ code: 'UNKNOWN_LAYOUT', hint: `Unknown archetype ${slide.layoutId}` }] } as CommandReceipt };
    const zones: Record<string, any> = {};
    for (const [zid, z] of Object.entries(slide.zones)) zones[zid] = { contentType: z.contentType, content: z.content };
    const r = send({ operation: OP.ADD_SLIDE, payload: { layoutId: slide.layoutId, zones, speakerNotes: slide.speakerNotes || '' }, source: 'ai' });
    if (r.status === 'REJECTED') return { ok: false, receipts, commands, rejected: r, error: r.issues[0]?.hint };
  }
  const state = bus.getState();
  return { ok: true, ir: (state as { kind: 'deck'; ir: DeckIR }).ir, receipts, commands };
}

/* --------------------------- Deterministic rescue -------------------------- */

/** Split overflowing bullet slides into continuation slides. Never drops bullets. */
export function rescueDeckOverflow(deck: DeckIR, maxRescues = 20): { deck: DeckIR; rescues: number } {
  let current: DeckIR = JSON.parse(JSON.stringify(deck)) as DeckIR;
  let rescues = 0;
  for (let pass = 0; pass < maxRescues && current.slideOrder.length < 92; pass++) {
    const layout = solveDeck(current);
    const bad = layout.slides.find((s) => s.overflow);
    if (!bad) break;
    const slide = current.slidesById[bad.slideId];
    if (!slide) break;
    const failedZoneId = bad.diagnostic.find((d) => d.severity === 'error' && d.zone)?.zone;
    const zone = failedZoneId ? slide.zones[failedZoneId] : null;
    if (!zone || zone.locked || zone.manualOverride) break;
    const items = Array.isArray(zone.content) ? zone.content.map(String) : (zone.content && typeof zone.content === 'object' && Array.isArray((zone.content as any).items)) ? (zone.content as any).items.map(String) : null;
    if (!items || items.length < 2) break;
    const half = Math.ceil(items.length / 2);
    const left = items.slice(0, half);
    const right = items.slice(half);
    const origTitle = slide.zones.title?.content;
    const titleText = typeof origTitle === 'string' ? origTitle : (origTitle && typeof origTitle === 'object' && typeof (origTitle as any).text === 'string' ? (origTitle as any).text : 'Continued');
    const at = current.slideOrder.indexOf(slide.id);
    // Update original slide with the first half.
    const newZones = { ...slide.zones, [failedZoneId!]: { ...zone, content: left } };
    const newSlidesById: DeckIR['slidesById'] = { ...current.slidesById, [slide.id]: { ...slide, zones: newZones } };
    const allocator = createIdAllocator(current.deckId, [...Object.keys(current.slidesById)]);
    const contId = allocator.next('slide');
    const contZones: DeckIR['slidesById'][string]['zones'] = {};
    for (const [zid, z] of Object.entries(slide.zones)) {
      if (zid === failedZoneId) contZones[zid] = { ...z, content: right };
      else if (zid === 'title') contZones[zid] = { ...z, content: shortText(`${titleText} (cont.)`, 10, 66) };
      else if (z.content === null || z.content === undefined) contZones[zid] = { ...z };
    }
    newSlidesById[contId] = { id: contId, layoutId: slide.layoutId, zones: contZones, speakerNotes: slide.speakerNotes ? `${slide.speakerNotes}` : '' };
    const order = current.slideOrder.slice();
    order.splice(at + 1, 0, contId);
    current = { ...current, slideOrder: order, slidesById: newSlidesById, revision: current.revision + 1 };
    rescues += 1;
  }
  return { deck: current, rescues };
}

/* --------------------------- Pipeline entry point --------------------------- */

export interface DocgenPipelineResult {
  kind: 'document' | 'deck';
  document?: DocumentIR;
  deck?: DeckIR;
  documentLayout?: DocumentLayout;
  deckLayout?: DeckLayout;
  diagnostics: Array<{ code: string; target?: string; message: string; severity: string; suggestion?: string }>;
  unresolvedOverflow: number;
  rescues: number;
  plan: DocumentPlan | DeckPlan;
}

export function runDeterministicPipeline(prompt: string, opts: { kind?: 'document' | 'deck'; themeId?: string; density?: 'compact' | 'comfortable' | 'spacious'; tocEnabled?: boolean } = {}): DocgenPipelineResult {
  const kind = opts.kind || detectRequestKind(prompt);
  if (kind === 'document') {
    const plan = buildDocumentPlanFromPrompt(prompt, opts);
    if (opts.tocEnabled !== undefined) plan.tocEnabled = opts.tocEnabled;
    const mat = materializeDocumentPlan(plan);
    if (!mat.ok || !mat.ir) {
      return { kind, plan, diagnostics: [{ code: 'BUILD_FAILED', message: mat.error || 'Could not build document.', severity: 'error' }], unresolvedOverflow: 1, rescues: 0 };
    }
    const layout = paginateDocument(mat.ir);
    const diag = inspectDocumentLayout(layout);
    const diagnostics = diag.warnings.map((w) => ({ code: typeof w === 'string' ? 'LAYOUT_WARNING' : (w as any).code || 'LAYOUT_WARNING', message: typeof w === 'string' ? w : (w as any).message || JSON.stringify(w), severity: 'warning', ...(typeof w === 'object' && w && (w as any).suggestion ? { suggestion: (w as any).suggestion } : {}) }));
    return { kind, document: mat.ir, documentLayout: layout, plan, diagnostics, unresolvedOverflow: diag.overflows, rescues: 0 };
  }
  const plan = buildDeckPlanFromPrompt(prompt, opts);
  const mat = materializeDeckPlan(plan);
  if (!mat.ok || !mat.ir) {
    return { kind: 'deck', plan, diagnostics: [{ code: 'BUILD_FAILED', message: mat.error || 'Could not build deck.', severity: 'error' }], unresolvedOverflow: 1, rescues: 0 };
  }
  const { deck, rescues } = rescueDeckOverflow(mat.ir);
  const solved = solveDeck(deck);
  const diag = inspectDeckLayout(solved);
  const diagnostics = solved.diagnostics.filter((d) => d.severity !== 'info' || d.code === 'FONT_REDUCED').map((d) => ({ code: d.code, target: `slide ${d.slideIndex + 1}${d.zone ? `:${d.zone}` : ''}`, message: d.message, severity: d.severity, ...(d.suggestion ? { suggestion: d.suggestion } : {}) }));
  return { kind: 'deck', deck, deckLayout: solved, plan, diagnostics, unresolvedOverflow: diag.overflowCount, rescues };
}

export { hasDeckIntent, hasDocIntent, parseSourceSections };
