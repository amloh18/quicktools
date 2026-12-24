/* Local client-side PDF compiler. Consumes the canonical page tree / solved slide layout.
   No document content leaves the device. Complex visuals are simplified and reported. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { DocumentIR, DeckIR, MediaAsset } from '../core/ir';
import type { DocumentLayout, PageFragment } from '../engines/document/paginator';
import type { DeckLayout, SlideLayout } from '../engines/slides/solver';
import { getDocumentTheme, parseHexColor } from '../design/theme';
import { ptToVirtual } from '../engines/slides/canvas';
import { layoutChart } from '../visuals/charts';
import { layoutDiagram } from '../visuals/diagrams';

export interface ExportWarning { code: string; message: string }

export interface PdfExportResult {
  ok: boolean;
  bytes?: Uint8Array;
  pageCount: number;
  warnings: ExportWarning[];
  error?: string;
  needsPrintFallback?: boolean;
}

export function isPdfTextSafe(text: string): boolean {
  for (const ch of String(text || '')) {
    const code = ch.codePointAt(0) || 0;
    if (code === 10 || code === 13 || code === 9) continue;
    if (code > 255) return false;
  }
  return true;
}

function escPdf(text: string): string {
  let out = '';
  for (const ch of String(text ?? '')) {
    const code = ch.codePointAt(0) ?? 0;
    if (code > 255) { out += '?'; continue; }
    if (ch === '(' || ch === ')' || ch === '\\') out += `\\${ch}`;
    else if (code < 32) out += ' ';
    else if (code > 126) out += `\\${code.toString(8).padStart(3, '0')}`;
    else out += ch;
  }
  return out;
}

function rgb(hex: string): [number, number, number] {
  const c = parseHexColor(hex) || [0, 0, 0];
  return [c[0] / 255, c[1] / 255, c[2] / 255];
}

class PdfBuilder {
  private objects: string[] = [];

  add(content: string): number {
    this.objects.push(content);
    return this.objects.length;
  }

  toBytes(): Uint8Array {
    const chunks: string[] = ['%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'];
    const offsets: number[] = [0];
    let length = chunks[0]!.length;
    this.objects.forEach((obj, i) => {
      offsets.push(length);
      const s = `${i + 1} 0 obj\n${obj}\nendobj\n`;
      chunks.push(s);
      length += s.length;
    });
    const xrefPos = length;
    let xref = `xref\n0 ${this.objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i < offsets.length; i++) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    const trailer = `trailer\n<< /Size ${this.objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
    chunks.push(xref, trailer);
    const all = chunks.join('');
    const bytes = new Uint8Array(all.length);
    for (let i = 0; i < all.length; i++) bytes[i] = all.charCodeAt(i) & 0xff;
    return bytes;
  }
}

class Content {
  parts: string[] = [];
  fillColor(hex: string): void { const [r, g, b] = rgb(hex); this.parts.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`); }
  strokeColor(hex: string): void { const [r, g, b] = rgb(hex); this.parts.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`); }
  rect(x: number, y: number, w: number, h: number, fill?: string, stroke?: string, lw = 0.6): void {
    this.parts.push('q');
    if (fill) { this.fillColor(fill); this.parts.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`); }
    if (stroke) { this.strokeColor(stroke); this.parts.push(`${lw} w ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`); }
    this.parts.push('Q');
  }
  line(x1: number, y1: number, x2: number, y2: number, color: string, lw = 0.7): void {
    this.parts.push('q'); this.strokeColor(color); this.parts.push(`${lw} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`);
  }
  text(x: number, y: number, text: string, size: number, color: string, bold = false): void {
    if (!text) return;
    this.parts.push(`BT ${bold ? '/F2' : '/F1'} ${size.toFixed(2)} Tf`); this.fillColor(color);
    this.parts.push(`1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escPdf(text)}) Tj ET`);
  }
  textWidthApprox(text: string, size: number): number { return String(text).length * size * 0.52; }
  toString(): string { return this.parts.join('\n'); }
}

function buildPdf(pagesContent: Array<{ width: number; height: number; content: Content }>): Uint8Array {
  const pdf = new PdfBuilder();
  const catalogId = pdf.add(''); // placeholder
  const pagesId = pdf.add(''); // placeholder
  const f1 = pdf.add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = pdf.add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const pageIds: number[] = [];
  pagesContent.forEach((p) => {
    const stream = p.content.toString();
    const contentId = pdf.add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = pdf.add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${p.width.toFixed(2)} ${p.height.toFixed(2)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageIds.push(pageId);
  });
  const pagesObj = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  const catObj = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  // PdfBuilder add() is append-only; rebuild by patching in toBytes order.
  const patched = new PdfBuilder();
  const objects: string[] = [];
  // Reconstruct directly to keep reserved object numbers.
  const all: Record<number, string> = { [catalogId]: catObj, [pagesId]: pagesObj, [f1]: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', [f2]: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>' };
  pagesContent.forEach((p, i) => {
    const stream = p.content.toString();
    const contentId = f2 + 1 + i * 2;
    const pageId = contentId + 1;
    all[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    all[pageId] = `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${p.width.toFixed(2)} ${p.height.toFixed(2)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${contentId} 0 R >>`;
  });
  void pdf; void patched; void objects;
  const count = f2 + pagesContent.length * 2;
  const chunks: string[] = ['%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'];
  const offsets: number[] = [0];
  let length = chunks[0]!.length;
  for (let id = 1; id <= count; id++) {
    offsets[id] = length;
    const body = `${id} 0 obj\n${all[id] || '<< >>'}\nendobj\n`;
    chunks.push(body);
    length += body.length;
  }
  const xrefPos = length;
  let xref = `xref\n0 ${count + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= count; i++) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  chunks.push(xref, `trailer\n<< /Size ${count + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);
  const str = chunks.join('');
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) bytes[i] = str.charCodeAt(i) & 0xff;
  return bytes;
}

/* ------------------------------ Document -> PDF ----------------------------- */

export function exportDocumentPdf(ir: DocumentIR, layout: DocumentLayout, opts: { assets?: Record<string, MediaAsset> } = {}): PdfExportResult {
  const warnings: ExportWarning[] = [];
  const theme = getDocumentTheme(ir.themeId);
  const assets = opts.assets || ir.assetsById || {};
  const allText = [
    ir.metadata.title, ir.headerText, ir.footerText,
    ...Object.values(ir.blocksById).flatMap((b) => [b.text || '', (b.items || []).join(' '), ...(b.table ? [...b.table.headers, ...b.table.rows.flat()] : []), b.media?.caption || '', b.chart?.labels.join(' ') || '', b.chart?.series.map((s) => s.name).join(' ') || '', b.diagram ? b.diagram.nodes.map((n) => n.label).join(' ') : '']),
  ].join(' ');
  if (!isPdfTextSafe(allText)) {
    return {
      ok: false, pageCount: layout.pages.length, warnings: [{ code: 'NON_LATIN_TEXT', message: 'This document has characters outside Basic Latin. Use the print-ready HTML export and Print → Save as PDF so the browser can embed the correct font.' }],
      error: 'PDF text compiler only embeds Latin-1 characters. Use browser print for multilingual text.',
      needsPrintFallback: true,
    };
  }
  let visualWarned = false;
  const reportOnce = (code: string, message: string): void => {
    if (warnings.some((w) => w.code === code)) return;
    warnings.push({ code, message });
  };
  const pagesContent = layout.pages.map((page) => {
    const W = layout.pageSize.width;
    const H = layout.pageSize.height;
    const c = new Content();
    c.rect(0, 0, W, H, theme.background);
    const pages = layout.pages.length;
    if (ir.headerText) {
      const text = ir.headerText.replace(/\{page\}/g, String(page.pageIndex + 1)).replace(/\{pages\}/g, String(pages)).replace(/\{title\}/g, ir.metadata.title);
      c.text(ir.pageSetup.margins.left, H - Math.max(14, ir.pageSetup.margins.top / 2), text, 8, theme.muted);
    }
    if (ir.footerText) {
      const text = ir.footerText.replace(/\{page\}/g, String(page.pageIndex + 1)).replace(/\{pages\}/g, String(pages)).replace(/\{title\}/g, ir.metadata.title);
      const w = c.textWidthApprox(text, 8);
      c.text(ir.pageSetup.margins.left + (layout.contentSize.width - w) / 2, Math.max(14, ir.pageSetup.margins.bottom / 2), text, 8, theme.muted);
    }
    page.fragments.forEach((frag) => drawDocFragment(c, ir, frag, H, theme, assets, reportOnce, visualWarned));
    void visualWarned;
    return { width: W, height: H, content: c };
  });
  const bytes = buildPdf(pagesContent);
  return { ok: true, bytes, pageCount: layout.pages.length, warnings };
}

function drawDocFragment(c: Content, ir: DocumentIR, frag: PageFragment, pageH: number, theme: ReturnType<typeof getDocumentTheme>, assets: Record<string, MediaAsset>, reportOnce: (code: string, msg: string) => void, visualWarned: boolean): void {
  const b = frag.bounds;
  const meta = frag.meta || {};
  const fontSize = Number(meta.fontSize || 10.5);
  const lh = fontSize * Number(meta.lineHeight || 1.42);
  const lines = frag.lines || [];
  const baselineFor = (i: number, extraTop = 0): number => pageH - (b.y + extraTop + i * lh + fontSize * 0.82);

  if (frag.kind === 'heading') {
    const sb = Number(meta.spaceBefore || 0);
    lines.forEach((line, i) => c.text(b.x, baselineFor(i, sb), line, fontSize, theme.text, true));
    return;
  }
  if (frag.kind === 'toc') {
    if (meta.heading) lines.forEach((line, i) => c.text(b.x, baselineFor(i), line, Number(meta.fontSize || 16), theme.text, true));
    else lines.forEach((line, i) => c.text(b.x, baselineFor(i), line.replace(/\s+/g, ' '), fontSize, theme.muted));
    return;
  }
  if (frag.kind === 'paragraph' || frag.kind === 'quote') {
    const indent = Number(meta.indent || 0);
    if (frag.kind === 'quote') c.rect(b.x, pageH - b.y - b.height + 2, 2.5, Math.max(2, b.height - 4 - Number(meta.spaceAfter || 0)), theme.accent);
    lines.forEach((line, i) => c.text(b.x + indent + (frag.kind === 'quote' ? 8 : 0), baselineFor(i), line, fontSize, frag.kind === 'quote' ? theme.muted : theme.text));
    return;
  }
  if (frag.kind === 'bullets' || frag.kind === 'numbers') {
    const markers = (meta.markers || []) as string[];
    lines.forEach((line, i) => {
      const mk = markers[i] || '';
      if (mk) c.text(b.x + 4, baselineFor(i), mk, fontSize, theme.accent, true);
      c.text(b.x + 4 + 16, baselineFor(i), line, fontSize, theme.text);
    });
    return;
  }
  if (frag.kind === 'callout') {
    const pad = Number(meta.pad || 8);
    const spaceAfter = Number(meta.spaceAfter || 0);
    const bg = meta.tone === 'warn' ? '#fef3c7' : meta.tone === 'success' ? '#e7f6ec' : theme.surface;
    const border = meta.tone === 'warn' ? '#d97706' : meta.tone === 'success' ? '#1f6b3a' : theme.accent;
    const boxH = Math.max(8, b.height - spaceAfter);
    c.rect(b.x, pageH - b.y - boxH, b.width, boxH, bg);
    c.rect(b.x, pageH - b.y - boxH, 3, boxH, border);
    lines.forEach((line, i) => c.text(b.x + pad + 4, baselineFor(i, pad), line, fontSize, theme.text));
    return;
  }
  if (frag.kind === 'divider') {
    c.line(b.x, pageH - b.y - b.height / 2, b.x + b.width, pageH - b.y - b.height / 2, theme.border, 1);
    return;
  }
  if (frag.kind === 'table' && ir.blocksById[frag.blockId]?.table) {
    const table = ir.blocksById[frag.blockId]!.table!;
    const colWidths = (meta.columnWidths || []) as number[];
    const cellFont = Number(meta.fontSize || 9.5);
    const cellLh = cellFont * Number(meta.lineHeight || 1.42);
    const headerLines = (meta.headerLines || []) as string[][];
    const rowLines = (meta.rowLines || []) as string[][][];
    const rowHeights = (meta.rowHeights || []) as number[];
    const headerH = Number(meta.headerHeight || 16);
    const drawRow = (yTop: number, height: number, cells: string[][], isHeader: boolean): void => {
      let x = b.x;
      const bg = isHeader ? theme.surface : undefined;
      if (bg) c.rect(b.x, pageH - yTop - height, b.width, height, bg);
      cells.forEach((cellLines, ci) => {
        const cw = colWidths[ci] || b.width / cells.length;
        c.rect(x, pageH - yTop - height, cw, height, undefined, theme.border, 0.5);
        cellLines.forEach((line, li) => c.text(x + 4, pageH - (yTop + 3 + li * cellLh + cellFont * 0.82), line, cellFont, theme.text, isHeader));
        x += cw;
      });
    };
    let yTop = b.y;
    drawRow(yTop, headerH, table.headers.map((_, ci) => headerLines[ci] || ['']), true);
    yTop += headerH;
    const start = frag.rowStart || 0;
    const end = frag.rowEnd || 0;
    for (let r = start; r < end; r++) {
      const rh = rowHeights[r] || 16;
      drawRow(yTop, rh, table.headers.map((_, ci) => (rowLines[r] && rowLines[r]![ci]) || ['']), false);
      yTop += rh;
    }
    return;
  }
  if (frag.kind === 'image') {
    const media = ir.blocksById[frag.blockId]?.media;
    if (!media) return;
    const spaceAfter = Number(meta.spaceAfter || 0);
    const capH = media.caption ? 14 : 0;
    const boxH = Math.max(10, b.height - spaceAfter - capH);
    const aspect = Number(meta.aspectRatio || media.aspectRatio || 16 / 9);
    const boxW = Math.min(b.width, boxH * aspect);
    const x = b.x + (b.width - boxW) / 2;
    const asset = media.assetId ? assets[media.assetId] : undefined;
    c.rect(x, pageH - b.y - boxH, boxW, boxH, theme.surface, theme.border, 0.8);
    if (asset && asset.dataUrl) {
      reportOnce('IMAGE_OMITTED_IN_PDF', 'Images are not rasterised by the built-in PDF compiler. Use the print-ready HTML export for exact images.');
      c.text(x + 10, pageH - b.y - boxH / 2, `[Image: ${media.caption || asset.name || media.query || 'attached'}]`, 9, theme.muted);
    } else {
      c.text(x + 10, pageH - b.y - boxH / 2, media.query ? `[Image placeholder: ${media.query}]` : '[Image placeholder]', 9, theme.muted);
    }
    if (media.caption) c.text(x, pageH - (b.y + boxH + 10), media.caption, 8.5, theme.muted);
    return;
  }
  if (frag.kind === 'chart' && ir.blocksById[frag.blockId]?.chart) {
    const chart = ir.blocksById[frag.blockId]!.chart!;
    const spaceAfter = Number(meta.spaceAfter || 0);
    const capH = meta.caption ? 13 : 0;
    const h = Math.max(20, b.height - spaceAfter - capH);
    if (!visualWarned) reportOnce('VISUAL_SIMPLIFIED_IN_PDF', 'Charts and diagrams are drawn as simplified vector shapes in the built-in PDF compiler. Use browser print for exact SVG preview fidelity.');
    const geo = layoutChart(chart, b.width, h, theme);
    const yBase = pageH - b.y - h;
    c.rect(b.x, yBase, b.width, h, theme.background);
    const colors = theme.chart;
    if (chart.type === 'pie' || chart.type === 'donut') {
      c.text(b.x + 6, yBase + h - 14, `${chart.type} chart`, 9, theme.muted);
      chart.labels.forEach((label, i) => {
        const y = yBase + h - 28 - i * 12;
        c.rect(b.x + 8, y, 8, 8, colors[i % colors.length]);
        const val = chart.series[0]?.values[i];
        c.text(b.x + 20, y, `${label}: ${val ?? ''}`, 8.5, theme.text);
      });
    } else {
      geo.ticks.forEach((t) => c.line(b.x + geo.plot.x, yBase + h - t.y, b.x + geo.plot.x + geo.plot.width, yBase + h - t.y, theme.border, 0.4));
      (geo.bars || []).forEach((bar) => {
        c.rect(b.x + geo.plot.x + bar.x - geo.plot.x, yBase + h - bar.y - bar.height, bar.width, bar.height, colors[bar.seriesIndex % colors.length]);
      });
      const seriesGroups = new Map<number, Array<{ x: number; y: number }>>();
      (geo.points || []).forEach((p) => {
        const arr = seriesGroups.get(p.seriesIndex) || [];
        arr.push(p); seriesGroups.set(p.seriesIndex, arr);
      });
      seriesGroups.forEach((pts, si) => {
        for (let i = 1; i < pts.length; i++) {
          c.line(b.x + pts[i - 1]!.x, yBase + h - pts[i - 1]!.y, b.x + pts[i]!.x, yBase + h - pts[i]!.y, colors[si % colors.length], 1.4);
        }
      });
    }
    if (meta.caption) c.text(b.x, pageH - (b.y + b.height - 9), String(meta.caption), 8.5, theme.muted);
    return;
  }
  if (frag.kind === 'diagram' && ir.blocksById[frag.blockId]?.diagram) {
    const diagram = ir.blocksById[frag.blockId]!.diagram!;
    const spaceAfter = Number(meta.spaceAfter || 0);
    const capH = meta.caption ? 13 : 0;
    const h = Math.max(20, b.height - spaceAfter - capH);
    if (!visualWarned) reportOnce('VISUAL_SIMPLIFIED_IN_PDF', 'Charts and diagrams are drawn as simplified vector shapes in the built-in PDF compiler. Use browser print for exact SVG preview fidelity.');
    const geo = layoutDiagram(diagram, b.width, h);
    const yBase = pageH - b.y - h;
    geo.boxes.forEach((box, i) => {
      c.rect(b.x + box.x, yBase + h - box.y - box.h, box.w, box.h, i === 0 ? theme.accent : theme.surface, i === 0 ? theme.accent : theme.border, 0.8);
      const fs = Math.max(7, Math.min(10, box.w / 13));
      c.text(b.x + box.x + 5, yBase + h - box.y - box.h / 2 + 2, box.label.slice(0, 40), fs, i === 0 ? theme.accentText : theme.text, true);
    });
    if (meta.caption) c.text(b.x, pageH - (b.y + b.height - 9), String(meta.caption), 8.5, theme.muted);
  }
}

/* -------------------------------- Deck -> PDF ------------------------------- */

export function exportDeckPdf(deck: DeckIR, layout: DeckLayout): PdfExportResult {
  const warnings: ExportWarning[] = [];
  const theme = getDocumentTheme(deck.themeId);
  const allText = deck.metadata.title + ' ' + layout.slides.flatMap((s) => [
    s.speakerNotes,
    ...Object.values(s.zones).flatMap((z) => [
      ...z.lines,
      ...(z.kpis || []).flatMap((k) => [k.label, k.value, k.note || '']),
      ...(z.chart ? [...z.chart.labels, ...z.chart.series.map((x) => x.name)] : []),
      ...(z.diagram ? z.diagram.nodes.map((n) => n.label) : []),
      ...(z.image?.caption ? [z.image.caption] : []),
    ]),
  ]).join(' ');
  if (!isPdfTextSafe(allText)) {
    return {
      ok: false, pageCount: layout.slides.length,
      warnings: [{ code: 'NON_LATIN_TEXT', message: 'This deck has characters outside Basic Latin. Use the print-ready HTML export and Print → Save as PDF so the browser can embed the correct font.' }],
      error: 'PDF text compiler only embeds Latin-1 characters. Use browser print for multilingual text.',
      needsPrintFallback: true,
    };
  }
  const pageW = deck.slideSize === '4:3' ? 720 : 960;
  const pageH = 540;
  const scale = pageW / layout.canvas.width;
  const warned = new Set<string>();
  const reportOnce = (code: string, msg: string): void => { if (!warned.has(code)) { warned.add(code); warnings.push({ code, message: msg }); } };
  const pagesContent = layout.slides.map((slide) => {
    const c = new Content();
    const colors = slide.cover
      ? { text: theme.coverText, muted: theme.coverText, accent: theme.accentText, surface: theme.coverBackground, border: theme.coverText }
      : { text: theme.text, muted: theme.muted, accent: theme.accent, surface: theme.surface, border: theme.border };
    c.rect(0, 0, pageW, pageH, slide.cover ? theme.coverBackground : theme.background);
    if (!slide.cover) c.rect(0, pageH - 8 * scale, pageW, 8 * scale, theme.accent);
    Object.values(slide.zones).forEach((z) => {
      const g = z.geometry;
      const x = g.x * scale, yBottom = pageH - (g.y + g.h) * scale;
      const w = g.w * scale, h = g.h * scale;
      const pad = z.padding * scale;
      const fontPt = ptToVirtual(z.fontSize) * scale;
      const lh = fontPt * z.lineHeight;
      if (z.contentType === 'chart' && z.chart) {
        reportOnce('VISUAL_SIMPLIFIED_IN_PDF', 'Charts and diagrams are drawn as simplified vector shapes in the built-in PDF compiler. Use browser print for exact preview fidelity.');
        const geo = layoutChart(z.chart, w - pad * 2, h - pad * 2, theme);
        const ox = x + pad, oy = yBottom + pad;
        const ch = h - pad * 2;
        (geo.bars || []).forEach((bar) => c.rect(ox + geo.plot.x + bar.x - geo.plot.x, oy + ch - bar.y - bar.height, bar.width, bar.height, theme.chart[bar.seriesIndex % theme.chart.length]!));
        const groups = new Map<number, Array<{ x: number; y: number }>>();
        (geo.points || []).forEach((p) => { const arr = groups.get(p.seriesIndex) || []; arr.push(p); groups.set(p.seriesIndex, arr); });
        groups.forEach((pts, si) => {
          for (let i = 1; i < pts.length; i++) c.line(ox + pts[i - 1]!.x, oy + ch - pts[i - 1]!.y, ox + pts[i]!.x, oy + ch - pts[i]!.y, theme.chart[si % theme.chart.length]!, 1.4);
        });
        if (z.chart.type === 'pie' || z.chart.type === 'donut') {
          z.chart.labels.forEach((label, i) => {
            const yy = oy + ch - 16 - i * 13;
            c.rect(ox + 8, yy, 8, 8, theme.chart[i % theme.chart.length]);
            c.text(ox + 20, yy, `${label}: ${z.chart!.series[0]?.values[i] ?? ''}`, 8.5, colors.text);
          });
        }
      } else if (z.contentType === 'diagram' && z.diagram) {
        reportOnce('VISUAL_SIMPLIFIED_IN_PDF', 'Charts and diagrams are drawn as simplified vector shapes in the built-in PDF compiler. Use browser print for exact preview fidelity.');
        const geo = layoutDiagram(z.diagram, Math.max(20, g.w - z.padding * 2), Math.max(20, g.h - z.padding * 2));
        geo.boxes.forEach((box, i) => {
          c.rect(x + pad + box.x * scale, pageH - (g.y + z.padding) * scale - scale * (box.y + box.h), box.w * scale, box.h * scale, i === 0 ? colors.accent : colors.surface, colors.border, 0.7);
          c.text(x + pad + box.x * scale + 4, pageH - (g.y + z.padding) * scale - scale * (box.y + box.h / 2) + 2, box.label.slice(0, 32), Math.max(6, Math.min(9, box.w * scale / 14)), i === 0 ? (slide.cover ? theme.coverText : theme.accentText) : colors.text, true);
        });
      } else if (z.contentType === 'image' && z.image) {
        const asset = z.image.assetId ? deck.assetsById[z.image.assetId] : undefined;
        c.rect(x, yBottom, w, h, theme.surface, theme.border, 0.8);
        if (asset && asset.dataUrl) {
          reportOnce('IMAGE_OMITTED_IN_PDF', 'Images are not rasterised by the built-in PDF compiler. Use the print-ready HTML export for exact images.');
          c.text(x + 10, yBottom + h / 2, `[Image: ${z.image.caption || asset.name || 'attached'}]`, 9, colors.muted);
        } else {
          c.text(x + 10, yBottom + h / 2, z.image.query ? `[Image: ${z.image.query}]` : '[Image placeholder]', 9, colors.muted);
        }
      } else if (z.contentType === 'kpis' && z.kpis) {
        const gap = 14 * scale;
        const count = z.kpis.length;
        const cardW = (g.w * scale - gap * (count - 1)) / count;
        z.kpis.forEach((k, i) => {
          const cx = x + i * (cardW + gap);
          c.rect(cx, yBottom, cardW, h, colors.surface, colors.border, 0.7);
          c.text(cx + 10, yBottom + h - 14, k.label.slice(0, 34), 8, colors.muted, true);
          c.text(cx + 10, yBottom + h - 16 - ptToVirtual(z.fontSize) * scale, k.value, ptToVirtual(z.fontSize) * scale * 0.9, colors.accent, true);
          if (k.note) c.text(cx + 10, yBottom + 14, k.note.slice(0, 40), 7.5, colors.muted);
        });
      } else {
        // Text / title / bullets.
        let yTop = pageH - (g.y * scale + pad);
        const availH = h - pad * 2;
        const totalH = z.lines.length * lh;
        if (slide.cover && z.contentType === 'title') yTop = pageH - (g.y * scale + pad + Math.max(0, (availH - totalH) / 2));
        z.lines.forEach((line, i) => {
          const isBullet = z.contentType === 'bullets';
          const text = isBullet ? line.replace(/^•\s*/, '') : line;
          const tx = x + pad + (isBullet ? 16 * scale : 0);
          if (isBullet) c.text(x + pad, yTop - i * lh - fontPt * 0.82, '•', fontPt, colors.accent, true);
          c.text(tx, yTop - i * lh - fontPt * 0.82, text, fontPt, z.zoneId === 'caption' || z.zoneId === 'footer' ? colors.muted : colors.text, z.contentType === 'title');
        });
      }
    });
    if (slide.speakerNotes) {
      // Speaker notes are carried in the HTML export; PDF pages stay clean.
    }
    return { width: pageW, height: pageH, content: c };
  });
  const bytes = buildPdf(pagesContent);
  return { ok: true, bytes, pageCount: layout.slides.length, warnings };
}
