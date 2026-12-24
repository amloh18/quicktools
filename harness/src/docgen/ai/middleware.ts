/* Forgiving tool middleware: normalize safe aliases and values BEFORE strict Zod validation.
   Unknown fields are never dropped, so unsupported fields still fail validation. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { resolveIcon } from '../visuals/icons';
import { THEME_IDS } from '../design/theme';
import type { CommandReceipt, CommandIssue } from '../core/commands';

export type ToolReceiptStatus = 'SUCCESS' | 'WARNING' | 'REJECTED';
export interface ToolReceipt {
  status: ToolReceiptStatus;
  revision: number;
  createdIds: string[];
  updatedIds: string[];
  issues: Array<{ code: string; targetId?: string; hint: string }>;
}

export function normalizeWhitespace(text: unknown): string {
  return String(text ?? '').replace(/\r\n?/g, '\n').split('\n').map((line) => line.replace(/[ \t]+/g, ' ').trim()).join('\n').trim();
}

export function coerceNumber(value: unknown): unknown {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '' && /^-?\d+(\.\d+)?$/.test(value.trim())) return Number(value.trim());
  return value;
}

export function normalizeThemeId(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const raw = value.trim().toLowerCase().replace(/[\s_-]+/g, '');
  const aliases: Record<string, string> = {
    default: 'classic', business: 'classic', navy: 'classic', corporate: 'classic', professional: 'classic',
    blue: 'modern', clean: 'modern', contemporary: 'modern', monochrome: 'ink', black: 'ink', minimal: 'ink',
    green: 'forest', nature: 'forest', purple: 'plum', violet: 'plum', aqua: 'teal', cyan: 'teal',
  };
  if (THEME_IDS.includes(raw as any)) return raw;
  return aliases[raw] || value.trim().toLowerCase();
}

export function normalizeDensity(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const raw = value.trim().toLowerCase();
  const map: Record<string, string> = { normal: 'comfortable', default: 'comfortable', tight: 'compact', dense: 'compact', small: 'compact', loose: 'spacious', airy: 'spacious', large: 'spacious' };
  return ['compact', 'comfortable', 'spacious'].includes(raw) ? raw : map[raw] || raw;
}

export function normalizeBlockType(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const raw = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  const map: Record<string, string> = {
    title: 'heading', h1: 'heading', h2: 'heading', h3: 'heading', header: 'heading', headline: 'heading',
    text: 'paragraph', body: 'paragraph', para: 'paragraph', content: 'paragraph',
    bullet: 'bullets', bullet_list: 'bullets', list: 'bullets', unordered_list: 'bullets',
    numbered_list: 'numbers', number_list: 'numbers', ordered_list: 'numbers', numberedlist: 'numbers', list_item: 'bullets',
    blockquote: 'quote', call_out: 'callout', note: 'callout', info_box: 'callout', alert: 'callout',
    hr: 'divider', separator: 'divider', line: 'divider', rule: 'divider',
    image_slot: 'image', picture: 'image', photo: 'image', media: 'image', figure: 'image',
    graph: 'chart', chart_block: 'chart', process: 'diagram', diagram_block: 'diagram', flow: 'diagram',
    data_table: 'table', tabular: 'table',
  };
  return map[raw] || raw;
}

export function normalizeChartType(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const raw = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  const map: Record<string, string> = { column: 'bar', column_chart: 'bar', bargraph: 'bar', bar_chart: 'bar', line_chart: 'line', linegraph: 'line', doughnut: 'donut', donut_chart: 'donut', doughnut_chart: 'donut', pie_chart: 'pie', area_chart: 'area' };
  return map[raw] || raw;
}

export function normalizeDiagramType(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const raw = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  const map: Record<string, string> = {
    process_steps: 'process', steps: 'process', workflow: 'process', flow: 'process', horizontal_process: 'process',
    funnel_chart: 'funnel', funnel_stages: 'funnel', cycle_diagram: 'cycle', circular: 'cycle', loop: 'cycle',
    tree: 'hierarchy', org_chart: 'hierarchy', pyramid: 'hierarchy', quadrant_2x2: 'quadrant', matrix: 'quadrant', '2x2': 'quadrant',
    timeline_vertical: 'timeline', roadmap: 'timeline', chronology: 'timeline', hub_and_spoke: 'hub_spoke', hub: 'hub_spoke', star: 'hub_spoke', mindmap: 'hub_spoke',
  };
  return map[raw] || raw;
}

export function normalizeTable(table: unknown): unknown {
  if (!table || typeof table !== 'object' || Array.isArray(table)) return table;
  const t = table as Record<string, unknown>;
  const out: Record<string, unknown> = { ...t };
  if (Array.isArray(out.headers)) out.headers = out.headers.map((h) => normalizeWhitespace(h));
  if (Array.isArray(out.rows)) {
    out.rows = out.rows.map((row) => {
      if (Array.isArray(row)) return row.map((c) => (c == null ? '' : String(c)));
      if (row && typeof row === 'object') {
        const headers = Array.isArray(out.headers) ? out.headers.map((h) => String(h)) : [];
        return headers.map((h) => {
          const val = (row as Record<string, unknown>)[h];
          if (val !== undefined) return val == null ? '' : String(val);
          const key = Object.keys(row as Record<string, unknown>).find((k) => k.toLowerCase() === h.toLowerCase());
          const v = key ? (row as Record<string, unknown>)[key] : '';
          return v == null ? '' : String(v);
        });
      }
      return [String(row ?? '')];
    });
  }
  return out;
}

export function normalizeMediaSlot(media: unknown): unknown {
  if (!media || typeof media !== 'object' || Array.isArray(media)) return media;
  const m = media as Record<string, unknown>;
  const out: Record<string, unknown> = { ...m };
  if (typeof out.aspectRatio === 'string') {
    const raw = out.aspectRatio.trim();
    const ratio = /^(\d+(?:\.\d+)?)\s*[:/x]\s*(\d+(?:\.\d+)?)$/i.exec(raw);
    if (ratio) out.aspectRatio = Number(ratio[1]) / Number(ratio[2]);
    else if (/^\d+(\.\d+)?$/.test(raw)) out.aspectRatio = Number(raw);
  }
  if (typeof out.fit === 'string') {
    const f = out.fit.trim().toLowerCase();
    out.fit = f === 'fill' || f === 'crop' || f === 'cover' ? 'cover' : f === 'fit' || f === 'contain' || f === 'inside' ? 'contain' : f;
  }
  return out;
}

export function normalizeChart(chart: unknown): unknown {
  if (!chart || typeof chart !== 'object' || Array.isArray(chart)) return chart;
  const c = chart as Record<string, unknown>;
  const out: Record<string, unknown> = { ...c };
  if (out.type !== undefined) out.type = normalizeChartType(out.type);
  if (Array.isArray(out.series)) {
    out.series = out.series.map((s) => {
      if (!s || typeof s !== 'object') return s;
      const ss = s as Record<string, unknown>;
      const vals = Array.isArray(ss.values) ? ss.values.map((v) => {
        if (typeof v === 'number') return v;
        if (typeof v === 'string') {
          const n = Number(v.replace(/[₹$€£,\s%]/g, ''));
          return Number.isFinite(n) && v.trim() !== '' ? n : v;
        }
        return v;
      }) : ss.values;
      return { ...ss, values: vals };
    });
  }
  return out;
}

export function normalizeDiagram(diagram: unknown): unknown {
  if (!diagram || typeof diagram !== 'object' || Array.isArray(diagram)) return diagram;
  const d = diagram as Record<string, unknown>;
  const out: Record<string, unknown> = { ...d };
  if (out.type !== undefined) out.type = normalizeDiagramType(out.type);
  if (Array.isArray(out.nodes)) {
    out.nodes = out.nodes.map((n) => (typeof n === 'string' ? { label: normalizeWhitespace(n) } : n));
  }
  return out;
}

export function normalizeBlockInput(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const b = raw as Record<string, unknown>;
  const out: Record<string, unknown> = { ...b };
  if (out.type !== undefined) out.type = normalizeBlockType(out.type);
  if (typeof out.text === 'string') out.text = normalizeWhitespace(out.text);
  if (out.level !== undefined) {
    if (typeof out.level === 'string') {
      const m = /^h?([123])$/i.exec(out.level.trim());
      if (m) out.level = Number(m[1]);
    }
    out.level = coerceNumber(out.level);
  }
  if (typeof out.items === 'string') out.items = out.items.split(/\n+/).map((s) => normalizeWhitespace(s)).filter(Boolean);
  if (Array.isArray(out.items)) out.items = out.items.map((i) => normalizeWhitespace(i));
  if (out.table !== undefined) out.table = normalizeTable(out.table);
  if (out.media !== undefined) out.media = normalizeMediaSlot(out.media);
  if (out.chart !== undefined) out.chart = normalizeChart(out.chart);
  if (out.diagram !== undefined) out.diagram = normalizeDiagram(out.diagram);
  if (out.type === 'image' && out.media && typeof out.media === 'object' && (out.media as any).fit === undefined) {
    out.media = { ...(out.media as Record<string, unknown>), fit: 'cover' };
  }
  return out;
}

const CONTENT_TYPE_ALIASES: Record<string, string> = {
  heading: 'title', headline: 'title', string: 'text', body: 'text', paragraph: 'text', text_block: 'text',
  list: 'bullets', bullet_list: 'bullets', bullets_list: 'bullets', points: 'bullets', key_points: 'bullets',
  metrics: 'kpis', kpi: 'kpis', stats: 'kpis', numbers: 'kpis',
  graph: 'chart', graph_data: 'chart', flow: 'diagram', flowchart: 'diagram', picture: 'image', photo: 'image', media: 'image',
};

export function normalizeZoneContentType(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const raw = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return CONTENT_TYPE_ALIASES[raw] || raw;
}

export function normalizeZoneEntry(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const z = raw as Record<string, unknown>;
  const out: Record<string, unknown> = { ...z };
  if (out.contentType !== undefined) out.contentType = normalizeZoneContentType(out.contentType);
  let ct = String(out.contentType || '');
  if ((!ct || ct === 'text') && out.content && typeof out.content === 'object' && !Array.isArray(out.content)) {
    const obj = out.content as Record<string, unknown>;
    const diagramTypes = ['process', 'funnel', 'cycle', 'hierarchy', 'quadrant', 'timeline', 'hub_spoke'];
    if (Array.isArray(obj.labels) && Array.isArray(obj.series) && typeof obj.type === 'string' && ['bar', 'line', 'pie', 'donut', 'area'].includes(normalizeChartType(obj.type) as string)) { ct = 'chart'; out.contentType = 'chart'; out.content = normalizeChart(obj); }
    else if (Array.isArray(obj.nodes) && typeof obj.type === 'string' && diagramTypes.includes(normalizeDiagramType(obj.type) as string)) { ct = 'diagram'; out.contentType = 'diagram'; out.content = normalizeDiagram(obj); }
    else if (typeof obj.aspectRatio === 'number') { ct = 'image'; out.contentType = 'image'; out.content = normalizeMediaSlot(obj); }
  }
  if (out.content && typeof out.content === 'object' && !Array.isArray(out.content)) {
    const obj = out.content as Record<string, unknown>;
    if (ct === 'chart') out.content = normalizeChart(obj);
    else if (ct === 'diagram') out.content = normalizeDiagram(obj);
    else if (ct === 'image') out.content = normalizeMediaSlot(obj);
    else if (ct === 'kpis' && Array.isArray(obj.items)) out.content = { ...obj, items: obj.items.map((k: any) => ({ ...k, value: k?.value != null && typeof k.value !== 'object' ? String(k.value) : k?.value })) };
  }
  if (Array.isArray(out.content) && ct === 'kpis') {
    out.content = out.content.map((k: any) => ({ ...k, value: k?.value != null && typeof k.value !== 'object' ? String(k.value) : k?.value }));
  }
  if (typeof out.content === 'string') out.content = normalizeWhitespace(out.content) || out.content;
  if (ct === 'bullets' && typeof out.content === 'string') {
    out.content = out.content.split(/\n+/).map((s) => s.replace(/^[-*•]\s*/, '').trim()).filter(Boolean);
  }
  if (Array.isArray(out.content) && ct === 'bullets') out.content = out.content.map((i) => normalizeWhitespace(i)).filter(Boolean);
  if (out.content && typeof out.content === 'object' && !Array.isArray(out.content) && typeof (out.content as any).text === 'string') {
    out.content = { ...(out.content as Record<string, unknown>), text: normalizeWhitespace((out.content as any).text) };
  }
  return out;
}

export function normalizeZones(zones: unknown): unknown {
  if (!zones || typeof zones !== 'object' || Array.isArray(zones)) return zones;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(zones as Record<string, unknown>)) {
    const key = String(k).trim().toLowerCase().replace(/[\s-]+/g, '_');
    out[key] = normalizeZoneEntry(v);
  }
  return out;
}

/** Tool-specific forgiving normalization. Unknown keys are kept so strict Zod rejects them. */
export function normalizeToolArgs(toolName: string, rawArgs: unknown): unknown {
  if (!rawArgs || typeof rawArgs !== 'object' || Array.isArray(rawArgs)) return rawArgs;
  const args = { ...(rawArgs as Record<string, unknown>) };
  if (args.themeId !== undefined) args.themeId = normalizeThemeId(args.themeId);
  if (args.density !== undefined) args.density = normalizeDensity(args.density);
  if (args.icon !== undefined && typeof args.icon === 'string') args.icon = resolveIcon(args.icon).icon;
  if (args.aspectRatio !== undefined && typeof args.aspectRatio === 'string') {
    const raw = args.aspectRatio.trim();
    const m = /^(\d+(?:\.\d+)?)\s*[:/x]\s*(\d+(?:\.\d+)?)$/i.exec(raw);
    if (m) args.aspectRatio = Number(m[1]) / Number(m[2]);
  }
  if (args.fit !== undefined && typeof args.fit === 'string') {
    const f = args.fit.trim().toLowerCase();
    args.fit = ['fill', 'crop', 'cover'].includes(f) ? 'cover' : ['fit', 'contain', 'inside'].includes(f) ? 'contain' : f;
  }
  if (args.idempotencyKey !== undefined && typeof args.idempotencyKey === 'number') args.idempotencyKey = String(args.idempotencyKey);
  if (Array.isArray(args.sections)) {
    args.sections = args.sections.map((sec) => {
      if (!sec || typeof sec !== 'object') return sec;
      const s = { ...(sec as Record<string, unknown>) };
      if (typeof s.heading === 'string') s.heading = normalizeWhitespace(s.heading);
      if (Array.isArray(s.blocks)) s.blocks = s.blocks.map(normalizeBlockInput);
      return s;
    });
  }
  if (Array.isArray(args.blocks)) args.blocks = args.blocks.map(normalizeBlockInput);
  if (args.block && typeof args.block === 'object') args.block = normalizeBlockInput(args.block);
  if (args.patch && typeof args.patch === 'object' && !Array.isArray(args.patch)) {
    const p = { ...(args.patch as Record<string, unknown>) };
    if (typeof p.text === 'string') p.text = normalizeWhitespace(p.text);
    if (typeof p.items === 'string') p.items = p.items.split(/\n+/).map((s) => normalizeWhitespace(s)).filter(Boolean);
    if (Array.isArray(p.items)) p.items = p.items.map((i) => normalizeWhitespace(i));
    if (p.level !== undefined) p.level = coerceNumber(p.level);
    if (p.table !== undefined) p.table = normalizeTable(p.table);
    if (p.media !== undefined) p.media = normalizeMediaSlot(p.media);
    if (p.chart !== undefined) p.chart = normalizeChart(p.chart);
    if (p.diagram !== undefined) p.diagram = normalizeDiagram(p.diagram);
    args.patch = p;
  }
  if (args.table && typeof args.table === 'object') args.table = normalizeTable(args.table);
  if (args.chart !== undefined) args.chart = normalizeChart(args.chart);
  if (args.diagram !== undefined) args.diagram = normalizeDiagram(args.diagram);
  if (args.image !== undefined) args.image = normalizeMediaSlot(args.image);
  if (args.zones !== undefined) args.zones = normalizeZones(args.zones);
  if (args.slide && typeof args.slide === 'object' && !Array.isArray(args.slide)) {
    const s = { ...(args.slide as Record<string, unknown>) };
    if (s.zones !== undefined) s.zones = normalizeZones(s.zones);
    args.slide = s;
  }
  if (Array.isArray(args.slides)) {
    args.slides = args.slides.map((sl) => {
      if (!sl || typeof sl !== 'object') return sl;
      const s = { ...(sl as Record<string, unknown>) };
      if (s.zones !== undefined) s.zones = normalizeZones(s.zones);
      if (s.layoutId !== undefined && typeof s.layoutId === 'string') s.layoutId = s.layoutId.trim().toLowerCase().replace(/[\s-]+/g, '_');
      return s;
    });
  }
  if (args.layoutId !== undefined && typeof args.layoutId === 'string') args.layoutId = args.layoutId.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (args.zoneId !== undefined && typeof args.zoneId === 'string') args.zoneId = args.zoneId.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (args.contentType !== undefined) args.contentType = normalizeZoneContentType(args.contentType);
  if (args.contentType === 'bullets' && typeof args.content === 'string') args.content = args.content.split(/\n+/).map((s) => s.replace(/^[-*•]\s*/, '').trim()).filter(Boolean);
  if (args.content && typeof args.content === 'object' && !Array.isArray(args.content)) {
    const ct = String(args.contentType || '');
    if (ct === 'chart') args.content = normalizeChart(args.content);
    else if (ct === 'diagram') args.content = normalizeDiagram(args.content);
    else if (ct === 'image') args.content = normalizeMediaSlot(args.content);
  }
  if (typeof args.heading === 'string') args.heading = normalizeWhitespace(args.heading);
  if (typeof args.title === 'string') args.title = normalizeWhitespace(args.title);
  if (typeof args.caption === 'string') args.caption = normalizeWhitespace(args.caption);
  if (typeof args.query === 'string') args.query = normalizeWhitespace(args.query);
  if (typeof args.speakerNotes === 'string') args.speakerNotes = normalizeWhitespace(args.speakerNotes);
  if (typeof args.source === 'string') args.source = normalizeWhitespace(args.source);
  // Table shorthand for doc_add_table: headers/rows live at the top level.
  if (toolName === 'doc_add_table' && args.headers !== undefined && args.rows !== undefined && args.table === undefined) {
    args.table = normalizeTable({ headers: args.headers, rows: args.rows, ...(args.caption ? { caption: args.caption } : {}), ...(args.source ? { source: args.source } : {}) });
    delete args.headers; delete args.rows;
  }
  if (args.tocEnabled !== undefined) args.tocEnabled = args.tocEnabled === 'true' ? true : args.tocEnabled === 'false' ? false : Boolean(args.tocEnabled);
  void toolName;
  return args;
}

export function applyForgivingNormalizer<T>(normalizer: ((raw: unknown) => unknown) | undefined, raw: unknown): unknown {
  if (!normalizer) return raw;
  try { return normalizer(raw); } catch { return raw; }
}

export function receiptFromCommand(receipt: CommandReceipt): ToolReceipt {
  return {
    status: receipt.status,
    revision: receipt.revision,
    createdIds: receipt.createdIds.slice(),
    updatedIds: receipt.updatedIds.slice(),
    issues: receipt.issues.map((i: CommandIssue) => ({ code: i.code, ...(i.targetId ? { targetId: i.targetId } : {}), hint: i.hint })),
  };
}

export function rejectedReceipt(code: string, hint: string, revision = 0, targetId?: string): ToolReceipt {
  return { status: 'REJECTED', revision, createdIds: [], updatedIds: [], issues: [{ code, ...(targetId ? { targetId } : {}), hint }] };
}

export function receiptSummary(receipt: ToolReceipt, createdLabel = 'created', updatedLabel = 'updated'): string {
  if (receipt.status === 'REJECTED') {
    return `REJECTED: ${receipt.issues.map((i) => i.hint).join(' ') || 'The operation was not applied.'}`;
  }
  const bits: string[] = [];
  if (receipt.createdIds.length) bits.push(`${createdLabel}: ${receipt.createdIds.join(', ')}`);
  if (receipt.updatedIds.length) bits.push(`${updatedLabel}: ${receipt.updatedIds.slice(0, 8).join(', ')}${receipt.updatedIds.length > 8 ? '…' : ''}`);
  const warn = receipt.issues.length ? ` Notes: ${receipt.issues.map((i) => `${i.code}${i.targetId ? ` (${i.targetId})` : ''}: ${i.hint}`).join('; ')}` : '';
  return `${receipt.status} at revision ${receipt.revision}${bits.length ? ` · ${bits.join(' · ')}` : ''}.${warn}`;
}
