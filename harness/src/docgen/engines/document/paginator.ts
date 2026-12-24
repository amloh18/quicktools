/* Deterministic two-pass document paginator: measure content, then build a canonical page tree.
   Single and two-column flow, keep-with-next headings, widow/orphan control, table row splitting
   with repeated headers, atomic blocks, bounded TOC convergence. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  pageSizePt, type DocumentIR, type DocumentBlock, type BlockType,
} from '../../core/ir';
import { getDocumentTheme, typographyScale, pickFontFamily, detectScript, type TypographyScale } from '../../design/theme';
import { ESTIMATE_MEASURER, wrapText, measurerForBrowser, waitForFonts, type TextMeasurer } from './measure';

export interface Bounds { x: number; y: number; width: number; height: number }

export interface PageFragment {
  blockId: string;
  fragmentIndex: number;
  kind: BlockType | 'toc';
  bounds: Bounds;
  lineStart?: number;
  lineEnd?: number;
  rowStart?: number;
  rowEnd?: number;
  lines?: string[];
  column?: number;
  /** Extra layout data consumed by the preview renderer. */
  meta?: Record<string, unknown>;
}

export interface PageLayout {
  pageIndex: number;
  fragments: PageFragment[];
  usedHeight: number;
  remainingHeight: number;
  warnings: string[];
  columnCount: number;
}

export interface LayoutWarning {
  code: string;
  pageIndex?: number;
  blockId?: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface TocEntry {
  blockId: string;
  title: string;
  level: number;
  pageIndex: number;
}

export interface DocumentLayout {
  pages: PageLayout[];
  pageSize: { width: number; height: number };
  contentSize: { width: number; columnWidth: number; columnCount: number; gutter: number };
  themeId: string;
  density: string;
  warnings: LayoutWarning[];
  toc: TocEntry[];
  overflow: boolean;
  measurer: string;
  blockCount: number;
}

export interface PaginateOptions {
  measurer?: TextMeasurer;
  /** Maximum TOC convergence passes. */
  maxTocPasses?: number;
  fontFamilyBody?: string;
  fontFamilyHeading?: string;
}

const COLUMN_GUTTER = 22;

interface PaginateContext {
  ir: DocumentIR;
  measurer: TextMeasurer;
  scale: TypographyScale;
  theme: ReturnType<typeof getDocumentTheme>;
  pageSize: { width: number; height: number };
  columnWidth: number;
  columnCount: number;
  contentHeight: number;
  fontBody: string;
  fontHeading: string;
  bodyFont: number;
  lineHeight: number;
  space: number;
}

interface FlowState {
  pages: PageLayout[];
  usedColumns: number[][];
  pageIndex: number;
  col: number;
  y: number;
  warnings: LayoutWarning[];
  tocHeadings: TocEntry[];
  fragmentCounts: Map<string, number>;
}

function newPage(state: FlowState, columnCount: number): void {
  state.pages.push({ pageIndex: state.pages.length, fragments: [], usedHeight: 0, remainingHeight: 0, warnings: [], columnCount });
  state.usedColumns.push(new Array(columnCount).fill(0));
}

function ensurePage(state: FlowState, columnCount: number): void {
  if (!state.pages.length) newPage(state, columnCount);
}

function syncPageMetrics(state: FlowState): void {
  state.pages.forEach((page, i) => {
    const used = state.usedColumns[i] || [0];
    const maxUsed = Math.max(0, ...used);
    page.usedHeight = Math.round(maxUsed * 100) / 100;
  });
}

function advanceColumn(state: FlowState, ctx: PaginateContext): void {
  ensurePage(state, ctx.columnCount);
  if (state.col < ctx.columnCount - 1) {
    state.col += 1;
  } else {
    state.pageIndex += 1;
    state.col = 0;
    newPage(state, ctx.columnCount);
  }
  state.y = 0;
}

function remaining(state: FlowState, ctx: PaginateContext): number {
  return ctx.contentHeight - state.y;
}

function fragmentIndexFor(state: FlowState, blockId: string): number {
  const n = state.fragmentCounts.get(blockId) || 0;
  state.fragmentCounts.set(blockId, n + 1);
  return n;
}

function fragmentX(col: number, ctx: PaginateContext): number {
  return ctx.ir.pageSetup.margins.left + col * (ctx.columnWidth + COLUMN_GUTTER);
}

function addFragment(state: FlowState, ctx: PaginateContext, frag: Omit<PageFragment, 'bounds' | 'fragmentIndex' | 'column'>, height: number): PageFragment {
  ensurePage(state, ctx.columnCount);
  const page = state.pages[state.pageIndex]!;
  const placed: PageFragment = {
    ...frag,
    fragmentIndex: fragmentIndexFor(state, frag.blockId),
    column: state.col,
    bounds: {
      x: Math.round(fragmentX(state.col, ctx) * 100) / 100,
      y: Math.round((ctx.ir.pageSetup.margins.top + state.y) * 100) / 100,
      width: Math.round(ctx.columnWidth * 100) / 100,
      height: Math.round(height * 100) / 100,
    },
  };
  page.fragments.push(placed);
  state.y += height;
  state.usedColumns[state.pageIndex]![state.col] = state.y;
  return placed;
}

function addWarning(state: FlowState, w: LayoutWarning): void {
  state.warnings.push(w);
  if (w.pageIndex !== undefined && state.pages[w.pageIndex]) state.pages[w.pageIndex]!.warnings.push(w.message);
}

function wrapFor(ctx: PaginateContext, text: string, width: number, fontSize: number, weight: number, heading = false): string[] {
  const family = heading ? ctx.fontHeading : ctx.fontBody;
  return wrapText(text, width, fontSize, ctx.measurer, weight, family).map((l) => l.text);
}

function lineBlockHeight(lines: number, fontSize: number, lineHeight: number): number {
  return lines * fontSize * lineHeight;
}

/* ------------------------------ Block measures ------------------------------ */

interface TableMeasure {
  columnWidths: number[];
  headerLines: string[][];
  headerHeight: number;
  rowLines: string[][][];
  rowHeights: number[];
}

function measureTable(ctx: PaginateContext, block: DocumentBlock): TableMeasure {
  const table = block.table!;
  const cols = table.headers.length;
  const fontSize = ctx.bodyFont * 0.94;
  const lineH = fontSize * ctx.lineHeight;
  const padX = 4;
  const padY = 3;
  const maxNatural = table.headers.map((h, c) => {
    let m = ctx.measurer.width(h, fontSize, 700, ctx.fontBody);
    for (const row of table.rows) m = Math.max(m, ctx.measurer.width(String(row[c] ?? ''), fontSize, 400, ctx.fontBody));
    return Math.max(28, Math.min(ctx.columnWidth * 0.6, m + padX * 2 + 2));
  });
  const totalNatural = maxNatural.reduce((a, b) => a + b, 0);
  let columnWidths = totalNatural > ctx.columnWidth
    ? maxNatural.map((w) => (w / totalNatural) * ctx.columnWidth)
    : maxNatural;
  if (totalNatural <= ctx.columnWidth) {
    // Share leftover width proportionally so the table fills the column cleanly.
    const extra = ctx.columnWidth - totalNatural;
    columnWidths = maxNatural.map((w) => w + extra * (w / totalNatural));
  }
  const minCol = Math.max(24, ctx.columnWidth * 0.08);
  columnWidths = columnWidths.map((w) => Math.max(minCol, w));
  const sum = columnWidths.reduce((a, b) => a + b, 0);
  columnWidths = columnWidths.map((w) => (w / sum) * ctx.columnWidth);

  const wrapCell = (text: string, c: number, weight: number): string[] => {
    const width = Math.max(8, columnWidths[c]! - padX * 2);
    return wrapText(String(text ?? ''), width, fontSize, ctx.measurer, weight, ctx.fontBody).map((l) => l.text);
  };
  const headerLines = table.headers.map((h, c) => wrapCell(h, c, 700));
  const headerHeight = Math.max(1, ...headerLines.map((l) => l.length)) * lineH + padY * 2;
  const rowLines = table.rows.map((row) => table.headers.map((_, c) => wrapCell(String(row[c] ?? ''), c, 400)));
  const rowHeights = rowLines.map((cells) => Math.max(1, ...cells.map((l) => l.length)) * lineH + padY * 2);
  return { columnWidths, headerLines, headerHeight, rowLines, rowHeights };
}

function mediaAspect(block: DocumentBlock, ir: DocumentIR): number {
  const slot = block.media;
  if (slot) {
    if (slot.assetId && ir.assetsById[slot.assetId]) {
      const asset = ir.assetsById[slot.assetId]!;
      return asset.aspectRatio || slot.aspectRatio || 16 / 9;
    }
    return slot.aspectRatio || 16 / 9;
  }
  return 16 / 9;
}

function blockCastHeight(ctx: PaginateContext, block: DocumentBlock): number {
  if (block.type === 'chart') return Math.min(ctx.columnWidth * 9 / 16, 300);
  if (block.type === 'diagram') return Math.min(ctx.columnWidth * 0.62, 280);
  return 0;
}

/* ------------------------------- Flow placement ----------------------------- */

function placeHeading(state: FlowState, ctx: PaginateContext, block: DocumentBlock, nextBlock: DocumentBlock | undefined): void {
  const level = block.level || 1;
  const fontSize = level === 1 ? ctx.scale.h1 : level === 2 ? ctx.scale.h2 : ctx.scale.h3;
  const lineH = 1.24;
  const spaceBefore = level === 1 ? ctx.space * 0.2 : ctx.space * 0.7;
  const spaceAfter = ctx.space * (level === 1 ? 0.55 : 0.45);
  const lines = wrapFor(ctx, block.text || '', ctx.columnWidth, fontSize, 700, true);
  const height = lines.length * fontSize * lineH + spaceAfter;
  const keepNeed = nextBlock ? Math.min(Math.max(24, headingKeepHeight(ctx, nextBlock)), ctx.contentHeight * 0.45) : 0;
  const needed = spaceBefore + height + keepNeed;

  if (state.y > 0 && needed > remaining(state, ctx)) {
    advanceColumn(state, ctx);
  }
  if (state.y === 0 && needed > ctx.contentHeight && keepNeed > 0) {
    addWarning(state, {
      code: 'KEEP_WITH_NEXT_NOT_POSSIBLE', blockId: block.id, pageIndex: state.pageIndex,
      message: `Heading "${(block.text || '').slice(0, 60)}" is too tall to keep with the next block on one page.`,
      severity: 'warning',
    });
  }
  const yStart = state.y;
  if (spaceBefore && state.y > 0) state.y = Math.min(ctx.contentHeight, state.y + spaceBefore);
  const frag = addFragment(state, ctx, {
    blockId: block.id, kind: 'heading', lines,
    meta: { level, fontSize, lineHeight: lineH, weight: 700, spaceBefore: yStart > 0 ? spaceBefore : 0, spaceAfter },
  }, height);
  void frag;
  state.tocHeadings.push({ blockId: block.id, title: (block.text || '').trim(), level, pageIndex: state.pageIndex });
}

function headingKeepHeight(ctx: PaginateContext, block: DocumentBlock): number {
  switch (block.type) {
    case 'heading': return (block.level === 3 ? ctx.scale.h3 : ctx.scale.h2) * 1.3 + ctx.space;
    case 'paragraph': case 'quote': return ctx.bodyFont * ctx.lineHeight * 2 + 4;
    case 'bullets': case 'numbers': return ctx.bodyFont * ctx.lineHeight * 2 + 4;
    case 'callout': return ctx.bodyFont * ctx.lineHeight * 2 + 20;
    case 'divider': return 12;
    case 'image': return Math.min(ctx.columnWidth * 0.5, 160);
    case 'chart': case 'diagram': return blockCastHeight(ctx, block);
    case 'table': {
      const m = measureTable(ctx, block);
      return m.headerHeight + (m.rowHeights[0] || ctx.bodyFont * 2);
    }
    default: return 0;
  }
}

function placeParagraphLike(state: FlowState, ctx: PaginateContext, block: DocumentBlock, opts: { fontSize?: number; lineH?: number; indent?: number; prefix?: string; kind?: PageFragment['kind'] } = {}): void {
  const fontSize = opts.fontSize || ctx.bodyFont;
  const lineH = opts.lineH || ctx.lineHeight;
  const indent = opts.indent || 0;
  const width = Math.max(20, ctx.columnWidth - indent);
  const lines = wrapFor(ctx, block.text || '', width, fontSize, 400);
  const lineHeight = fontSize * lineH;
  const spaceAfter = ctx.space * 0.55;
  let start = 0;
  const total = lines.length;
  while (start < total) {
    const rem = remaining(state, ctx);
    let fit = Math.floor(rem / lineHeight + 1e-6);
    if (fit <= 0) {
      if (state.y === 0) {
        fit = 1;
        addWarning(state, {
          code: 'OVERFLOW_CRITICAL', blockId: block.id, pageIndex: state.pageIndex,
          message: `A line of block "${block.id}" is taller than the page content area.`,
          severity: 'critical',
        });
      } else {
        advanceColumn(state, ctx);
        continue;
      }
    }
    let count = Math.min(fit, total - start);
    const left = total - start - count;
    // Widow/orphan control: avoid leaving a single line alone.
    if (total - start > 2 && count >= 2 && left === 1) count -= 1;
    if (count === 1 && total > 2 && state.y > 0) {
      advanceColumn(state, ctx);
      continue;
    }
    if (count <= 0) {
      advanceColumn(state, ctx);
      continue;
    }
    const isLast = start + count >= total;
    const fragLines = lines.slice(start, start + count);
    const height = count * lineHeight + (isLast ? spaceAfter : 0);
    addFragment(state, ctx, {
      blockId: block.id, kind: opts.kind || block.type, lineStart: start, lineEnd: start + count - 1, lines: fragLines,
      meta: { fontSize, lineHeight: lineH, indent, weight: 400, spaceAfter, prefix: opts.prefix || '' },
    }, height);
    start += count;
    if (start < total) advanceColumn(state, ctx);
  }
}

function placeList(state: FlowState, ctx: PaginateContext, block: DocumentBlock, ordered: boolean): void {
  const items = block.items || [];
  const indent = 16;
  const width = Math.max(20, ctx.columnWidth - indent);
  const fontSize = ctx.bodyFont;
  const lineH = ctx.lineHeight;
  const lineHeight = fontSize * lineH;
  const spaceAfter = ctx.space * 0.55;
  interface Line { text: string; itemIndex: number; first: boolean; marker: string }
  const lines: Line[] = [];
  items.forEach((item, i) => {
    const marker = ordered ? `${i + 1}.` : '•';
    const wrapped = wrapFor(ctx, item, width, fontSize, 400);
    wrapped.forEach((text, li) => lines.push({ text, itemIndex: i, first: li === 0, marker }));
  });
  if (!lines.length) return;
  let start = 0;
  while (start < lines.length) {
    const rem = remaining(state, ctx);
    let fit = Math.floor(rem / lineHeight + 1e-6);
    if (fit <= 0) {
      if (state.y === 0) fit = 1;
      else { advanceColumn(state, ctx); continue; }
    }
    let count = Math.min(fit, lines.length - start);
    const left = lines.length - start - count;
    if (lines.length - start > 2 && count >= 2 && left === 1) count -= 1;
    if (count === 1 && lines.length > 2 && state.y > 0 && !lines[start]!.first) {
      advanceColumn(state, ctx);
      continue;
    }
    if (count <= 0) { advanceColumn(state, ctx); continue; }
    const slice = lines.slice(start, start + count);
    const isLast = start + count >= lines.length;
    const height = count * lineHeight + (isLast ? spaceAfter : 0);
    addFragment(state, ctx, {
      blockId: block.id, kind: block.type, lineStart: start, lineEnd: start + count - 1,
      lines: slice.map((l) => l.text),
      meta: {
        fontSize, lineHeight: lineH, indent, ordered, spaceAfter,
        markers: slice.map((l) => (l.first ? l.marker : '')),
        itemStarts: slice.map((l, idx) => (l.first && (idx > 0 || start > 0) ? true : l.first && start === 0 && idx === 0)),
      },
    }, height);
    start += count;
    if (start < lines.length) advanceColumn(state, ctx);
  }
}

function placeQuote(state: FlowState, ctx: PaginateContext, block: DocumentBlock): void {
  const indent = 14;
  const fontSize = ctx.bodyFont;
  const lineHeight = fontSize * ctx.lineHeight;
  const lines = wrapFor(ctx, block.text || '', Math.max(20, ctx.columnWidth - indent), fontSize, 400);
  const spaceAfter = ctx.space * 0.55;
  const wholeHeight = lines.length * lineHeight + spaceAfter + 6;
  // Quotes are atomic: move the whole block to the next page when it fits there.
  if (wholeHeight <= ctx.contentHeight) {
    if (state.y > 0 && wholeHeight > remaining(state, ctx)) advanceColumn(state, ctx);
    addFragment(state, ctx, {
      blockId: block.id, kind: 'quote', lineStart: 0, lineEnd: lines.length - 1, lines,
      meta: { fontSize, lineHeight: ctx.lineHeight, indent, spaceAfter },
    }, wholeHeight);
    return;
  }
  let start = 0;
  while (start < lines.length) {
    const rem = remaining(state, ctx) - 6;
    let fit = Math.floor(rem / lineHeight + 1e-6);
    if (fit <= 0) {
      if (state.y === 0) fit = 1;
      else { advanceColumn(state, ctx); continue; }
    }
    let count = Math.min(fit, lines.length - start);
    const left = lines.length - start - count;
    if (lines.length - start > 2 && count >= 2 && left === 1) count -= 1;
    if (count === 1 && lines.length > 2 && state.y > 0) { advanceColumn(state, ctx); continue; }
    if (count <= 0) { advanceColumn(state, ctx); continue; }
    const isLast = start + count >= lines.length;
    const height = count * lineHeight + (isLast ? spaceAfter : 0) + 6;
    addFragment(state, ctx, {
      blockId: block.id, kind: 'quote', lineStart: start, lineEnd: start + count - 1, lines: lines.slice(start, start + count),
      meta: { fontSize, lineHeight: ctx.lineHeight, indent, spaceAfter },
    }, height);
    start += count;
    if (start < lines.length) advanceColumn(state, ctx);
  }
}

function placeCallout(state: FlowState, ctx: PaginateContext, block: DocumentBlock): void {
  const pad = 9;
  const fontSize = ctx.bodyFont;
  const lineHeight = fontSize * ctx.lineHeight;
  const lines = wrapFor(ctx, block.text || '', Math.max(20, ctx.columnWidth - pad * 2 - 6), fontSize, 400);
  const spaceAfter = ctx.space * 0.55;
  const height = lines.length * lineHeight + pad * 2 + spaceAfter;
  if (state.y > 0 && height > remaining(state, ctx)) advanceColumn(state, ctx);
  if (height > ctx.contentHeight && state.y === 0) {
    addWarning(state, { code: 'OVERFLOW_CRITICAL', blockId: block.id, pageIndex: state.pageIndex, message: `Callout "${block.id}" is taller than the page.`, severity: 'critical' });
  }
  addFragment(state, ctx, {
    blockId: block.id, kind: 'callout', lines,
    meta: { fontSize, lineHeight: ctx.lineHeight, tone: block.tone || 'info', pad, spaceAfter },
  }, Math.min(height, Math.max(height, ctx.contentHeight)));
  if (height > remaining(state, ctx) && state.y > 0) {
    // reported by caller overflow flag; keep warning explicit
  }
}

function placeDivider(state: FlowState, ctx: PaginateContext, block: DocumentBlock): void {
  const height = 12 + ctx.space * 0.3;
  if (state.y > 0 && height > remaining(state, ctx)) advanceColumn(state, ctx);
  addFragment(state, ctx, { blockId: block.id, kind: 'divider' }, height);
}

function placeTable(state: FlowState, ctx: PaginateContext, block: DocumentBlock): void {
  const m = measureTable(ctx, block);
  const spaceAfter = ctx.space * 0.55;
  const totalRows = block.table!.rows.length;
  let row = 0;
  let part = 0;
  if (totalRows === 0) {
    if (m.headerHeight + spaceAfter > remaining(state, ctx) && state.y > 0) advanceColumn(state, ctx);
    addFragment(state, ctx, {
      blockId: block.id, kind: 'table', rowStart: 0, rowEnd: 0,
      meta: { table: block.table, columnWidths: m.columnWidths, headerLines: m.headerLines, headerHeight: m.headerHeight, rowLines: [], rowHeights: [], fontSize: ctx.bodyFont * 0.94, lineHeight: ctx.lineHeight, padY: 3, spaceAfter, repeatHeader: false },
    }, m.headerHeight + spaceAfter);
    return;
  }
  while (row < totalRows) {
    let yCheck = state.y;
    const fresh = state.y === 0;
    if (!fresh && m.headerHeight + m.rowHeights[row]! > remaining(state, ctx)) {
      advanceColumn(state, ctx);
      continue;
    }
    if (state.y === 0 && m.headerHeight + m.rowHeights[row]! > ctx.contentHeight) {
      addWarning(state, {
        code: 'ROW_TOO_TALL', blockId: block.id, pageIndex: state.pageIndex,
        message: `Table row ${row + 1} of block "${block.id}" is taller than the page and cannot split between rows.`,
        severity: 'critical',
      });
    }
    yCheck = state.y + m.headerHeight;
    const startRow = row;
    let height = m.headerHeight;
    while (row < totalRows) {
      const rh = m.rowHeights[row]!;
      if (yCheck + rh > ctx.contentHeight + 1e-6 && row > startRow) break;
      yCheck += rh;
      height += rh;
      row += 1;
    }
    const isLast = row >= totalRows;
    addFragment(state, ctx, {
      blockId: block.id, kind: 'table', rowStart: startRow, rowEnd: row,
      meta: {
        table: block.table, columnWidths: m.columnWidths, headerLines: m.headerLines, headerHeight: m.headerHeight,
        rowLines: m.rowLines, rowHeights: m.rowHeights, fontSize: ctx.bodyFont * 0.94, lineHeight: ctx.lineHeight,
        padY: 3, spaceAfter: isLast ? spaceAfter : 0, repeatHeader: part > 0,
      },
    }, height + (isLast ? spaceAfter : 0));
    part += 1;
    if (!isLast) advanceColumn(state, ctx);
  }
}

function placeAtomicBox(state: FlowState, ctx: PaginateContext, block: DocumentBlock): void {
  const spaceAfter = ctx.space * 0.55;
  let height = blockCastHeight(ctx, block);
  if (block.type === 'image') {
    const aspect = Math.max(0.1, mediaAspect(block, ctx.ir));
    let w = Math.min(ctx.columnWidth, 380);
    let h = w / aspect;
    if (h > ctx.contentHeight) {
      h = ctx.contentHeight;
      w = h * aspect;
      addWarning(state, { code: 'IMAGE_SCALED', blockId: block.id, pageIndex: state.pageIndex, message: `Image slot on "${block.id}" was scaled down to fit the page height.`, severity: 'info' });
    }
    if (!block.media?.assetId || !ctx.ir.assetsById[block.media.assetId]) {
      addWarning(state, { code: 'MEDIA_PENDING', blockId: block.id, pageIndex: state.pageIndex, message: `Image slot on "${block.id}" keeps a stable ${aspect.toFixed(2)}:1 placeholder until an asset arrives.`, severity: 'info' });
    }
    height = h + (block.media?.caption ? ctx.scale.small * 1.5 + 4 : 0);
  }
  if (block.type === 'chart' || block.type === 'diagram') {
    const caption = (block.type === 'chart' ? block.chart?.source : block.diagram?.title) || '';
    if (caption) height += ctx.scale.small * 1.5 + 4;
  }
  const needed = height + spaceAfter;
  if (state.y > 0 && needed > remaining(state, ctx)) advanceColumn(state, ctx);
  if (needed > ctx.contentHeight && state.y === 0) {
    addWarning(state, { code: 'OVERFLOW_CRITICAL', blockId: block.id, pageIndex: state.pageIndex, message: `Block "${block.id}" (${block.type}) is taller than the page content area.`, severity: 'critical' });
  }
  const aspect = block.type === 'image' ? mediaAspect(block, ctx.ir) : block.type === 'chart' ? 16 / 9 : 1.6;
  addFragment(state, ctx, {
    blockId: block.id, kind: block.type,
    meta: {
      aspectRatio: aspect, spaceAfter,
      ...(block.type === 'image' ? { media: block.media } : {}),
      ...(block.type === 'chart' ? { chart: block.chart } : {}),
      ...(block.type === 'diagram' ? { diagram: block.diagram } : {}),
      ...(block.type === 'image' && block.media?.caption ? { caption: block.media.caption } : {}),
      ...(block.type === 'chart' && block.chart?.source ? { caption: block.chart.source } : {}),
      ...(block.type === 'diagram' && block.diagram?.title ? { caption: block.diagram.title } : {}),
    },
  }, height + spaceAfter);
}

function placeToc(state: FlowState, ctx: PaginateContext, entries: TocEntry[]): void {
  if (!entries.length) return;
  const fontSize = ctx.bodyFont * 0.95;
  const lineHeight = fontSize * ctx.lineHeight;
  const lines: string[] = [];
  entries.forEach((e) => {
    const indent = e.level === 1 ? 0 : (e.level - 2) * 10;
    const titleLines = wrapFor(ctx, e.title, Math.max(20, ctx.columnWidth - indent - 24), fontSize, e.level === 1 ? 700 : 400);
    titleLines.forEach((t, idx) => {
      const suffix = idx === titleLines.length - 1 ? ` .... ${e.pageIndex + 1}` : '';
      lines.push(`${' '.repeat(Math.round(indent / 5))}${t}${suffix}`);
    });
  });
  const headingLines = wrapFor(ctx, 'Contents', ctx.columnWidth, ctx.scale.h2, 700, true);
  const headingHeight = headingLines.length * ctx.scale.h2 * 1.24 + ctx.space * 0.5;
  let start = 0;
  const spaceAfter = ctx.space * 0.8;
  while (start < lines.length) {
    const rem = remaining(state, ctx) - (start === 0 ? headingHeight : 0);
    let fit = Math.floor(rem / lineHeight + 1e-6);
    if (fit <= 0) {
      if (state.y === 0 && start === 0) {
        addWarning(state, { code: 'OVERFLOW_CRITICAL', blockId: '__toc__', pageIndex: state.pageIndex, message: 'The table of contents is taller than the page.', severity: 'critical' });
        fit = 1;
      } else { advanceColumn(state, ctx); continue; }
    }
    const count = Math.min(fit, lines.length - start);
    const isLast = start + count >= lines.length;
    if (start === 0) {
      addFragment(state, ctx, { blockId: '__toc__', kind: 'toc', lines: headingLines, meta: { heading: true, fontSize: ctx.scale.h2, lineHeight: 1.24, weight: 700 } }, headingHeight + headingLines.length * 0);
    }
    addFragment(state, ctx, {
      blockId: '__toc__', kind: 'toc', lineStart: start, lineEnd: start + count - 1, lines: lines.slice(start, start + count),
      meta: { fontSize, lineHeight: ctx.lineHeight, spaceAfter: isLast ? spaceAfter : 0, entries: entries.map((e) => ({ ...e })) },
    }, count * lineHeight + (isLast ? spaceAfter : 0));
    start += count;
    if (start < lines.length) advanceColumn(state, ctx);
  }
}

/* --------------------------------- Paginator -------------------------------- */

function paginateInternal(ir: DocumentIR, tocEntries: TocEntry[], opts: PaginateOptions): DocumentLayout {
  const measurer = opts.measurer || ESTIMATE_MEASURER;
  const theme = getDocumentTheme(ir.themeId);
  const scale = typographyScale(ir.density);
  const pageSize = pageSizePt(ir.pageSetup.preset, ir.pageSetup.orientation);
  const margins = ir.pageSetup.margins;
  const contentWidth = Math.max(60, pageSize.width - margins.left - margins.right);
  const contentHeight = Math.max(60, pageSize.height - margins.top - margins.bottom);
  const columnCount = ir.pageSetup.columns === 2 ? 2 : 1;
  const columnWidth = columnCount === 2 ? (contentWidth - COLUMN_GUTTER) / 2 : contentWidth;
  const bodyFont = scale.body;
  const script = detectScript([
    ir.metadata.title,
    ...Object.values(ir.blocksById).map((b) => b.text || (b.items || []).join(' ')),
  ].join(' '));
  const ctx: PaginateContext = {
    ir, measurer, scale, theme, pageSize, columnWidth, columnCount, contentHeight,
    fontBody: opts.fontFamilyBody || pickFontFamily(script, 'body', theme),
    fontHeading: opts.fontFamilyHeading || pickFontFamily(script, 'heading', theme),
    bodyFont, lineHeight: scale.lineHeight, space: scale.space,
  };
  const state: FlowState = {
    pages: [], usedColumns: [], pageIndex: 0, col: 0, y: 0, warnings: [], tocHeadings: [], fragmentCounts: new Map(),
  };
  newPage(state, columnCount);

  if (ir.tocEnabled && tocEntries.length) {
    placeToc(state, ctx, tocEntries);
  }

  const allBlocks: DocumentBlock[] = [];
  for (const sid of ir.sectionOrder) {
    const sec = ir.sectionsById[sid];
    if (!sec) continue;
    for (const bid of sec.blockOrder) {
      const b = ir.blocksById[bid];
      if (b) allBlocks.push(b);
    }
  }

  for (let i = 0; i < allBlocks.length; i++) {
    const block = allBlocks[i]!;
    // Track section page index for renderer headings if needed.
    const nextBlock = allBlocks[i + 1];
    switch (block.type) {
      case 'heading': placeHeading(state, ctx, block, nextBlock); break;
      case 'paragraph': placeParagraphLike(state, ctx, block); break;
      case 'bullets': placeList(state, ctx, block, false); break;
      case 'numbers': placeList(state, ctx, block, true); break;
      case 'quote': placeQuote(state, ctx, block); break;
      case 'callout': placeCallout(state, ctx, block); break;
      case 'divider': placeDivider(state, ctx, block); break;
      case 'table': placeTable(state, ctx, block); break;
      case 'image': case 'chart': case 'diagram': placeAtomicBox(state, ctx, block); break;
      default: break;
    }
  }

  // Remove trailing empty page if any.
  if (state.pages.length > 1) {
    const last = state.pages[state.pages.length - 1]!;
    if (!last.fragments.length) {
      state.pages.pop();
      state.usedColumns.pop();
    }
  }
  syncPageMetrics(state);
  state.pages.forEach((p) => { p.remainingHeight = Math.round((contentHeight - p.usedHeight) * 100) / 100; });
  const overflow = state.warnings.some((w) => w.severity === 'critical');
  return {
    pages: state.pages,
    pageSize,
    contentSize: { width: contentWidth, columnWidth, columnCount, gutter: COLUMN_GUTTER },
    themeId: ir.themeId,
    density: ir.density,
    warnings: state.warnings,
    toc: state.tocHeadings,
    overflow,
    measurer: measurer.kind,
    blockCount: allBlocks.length,
  };
}

/** Paginates a document with bounded TOC convergence (page numbers stabilize within 3 passes). */
export function paginateDocument(ir: DocumentIR, opts: PaginateOptions = {}): DocumentLayout {
  if (!ir.tocEnabled) return paginateInternal(ir, [], opts);
  const maxPasses = Math.max(1, Math.min(5, opts.maxTocPasses || 3));
  // First pass without TOC to learn heading titles/pages.
  let layout = paginateInternal(ir, [], opts);
  let entries: TocEntry[] = layout.toc.map((t) => ({ ...t }));
  let previousKey = '';
  for (let pass = 0; pass < maxPasses; pass++) {
    if (!entries.length) break;
    layout = paginateInternal(ir, entries, opts);
    // Convergence check: heading pages from this layout compared to entries.
    const fresh = layout.toc.map((t) => ({ ...t }));
    // Map freshly computed page numbers back to the same titles/order.
    let changed = false;
    const nextEntries = entries.map((e, idx) => {
      const f = fresh[idx];
      if (!f) return e;
      if (f.pageIndex !== e.pageIndex) changed = true;
      return { ...e, pageIndex: f.pageIndex };
    });
    const key = nextEntries.map((e) => `${e.blockId}:${e.pageIndex}`).join('|');
    if (!changed || key === previousKey) {
      entries = nextEntries;
      layout = paginateInternal(ir, entries, opts);
      break;
    }
    previousKey = key;
    entries = nextEntries;
  }
  return layout;
}

/** Async preparation: waits for fonts and switches to canvas metrics in the browser. */
export async function paginateDocumentPrepared(ir: DocumentIR, opts: PaginateOptions = {}): Promise<DocumentLayout> {
  let measurer = opts.measurer;
  if (!measurer) {
    if (typeof document !== 'undefined') {
      await waitForFonts();
      measurer = measurerForBrowser();
    } else {
      measurer = ESTIMATE_MEASURER;
    }
  }
  return paginateDocument(ir, { ...opts, measurer });
}

/** Compact structural/numeric diagnostics for the model and the UI. */
export interface LayoutDiagnostic {
  ok: boolean;
  pages: number;
  overflows: number;
  warnings: Array<{ code: string; page: number; blockId?: string; message: string }>;
  headingPages: Array<{ blockId: string; page: number; level: number }>;
}

export function inspectDocumentLayout(layout: DocumentLayout): LayoutDiagnostic {
  const warnings = layout.warnings.map((w) => ({ code: w.code, page: (w.pageIndex ?? 0) + 1, ...(w.blockId ? { blockId: w.blockId } : {}), message: w.message }));
  return {
    ok: !layout.overflow,
    pages: layout.pages.length,
    overflows: layout.warnings.filter((w) => w.severity === 'critical').length,
    warnings,
    headingPages: layout.toc.map((t) => ({ blockId: t.blockId, page: t.pageIndex + 1, level: t.level })),
  };
}
