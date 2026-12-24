/* Document preview/print renderer. Renders only the canonical page tree (no independent layout). */
import type { DocumentIR, MediaAsset } from '../../core/ir';
import { getDocumentTheme, pickFontFamily, detectScript } from '../../design/theme';
import type { DocumentLayout, PageFragment, PageLayout } from './paginator';
import { renderChartSvg } from '../../visuals/charts';
import { renderDiagramSvg } from '../../visuals/diagrams';
import { renderMediaSlotHtml } from '../../visuals/media';
import { escapeHtml } from '../../../util/misc';

export interface DocumentRenderOptions {
  assets?: Record<string, MediaAsset>;
  showDiagnostics?: boolean;
  forPrint?: boolean;
}

function fontFamilyFor(ir: DocumentIR): { body: string; heading: string } {
  return {
    body: pickFontFamily(detectScript(JSON.stringify(ir.blocksById).slice(0, 2000) + ir.metadata.title), 'body', getDocumentTheme(ir.themeId)),
    heading: pickFontFamily(detectScript(JSON.stringify(ir.blocksById).slice(0, 2000) + ir.metadata.title), 'heading', getDocumentTheme(ir.themeId)),
  };
}

function fragmentHtml(ir: DocumentIR, frag: PageFragment, assets: Record<string, MediaAsset>, fonts: { body: string; heading: string }): string {
  const theme = getDocumentTheme(ir.themeId);
  const block = ir.blocksById[frag.blockId];
  const b = frag.bounds;
  const meta = frag.meta || {};
  const pos = `left:${b.x.toFixed(2)}pt;top:${b.y.toFixed(2)}pt;width:${b.width.toFixed(2)}pt;`;
  const fontSize = Number(meta.fontSize || 10.5);
  const lineHeight = Number(meta.lineHeight || 1.42);
  const esc = escapeHtml;

  if (frag.kind === 'toc') {
    if (meta.heading) {
      return `<div class="dg-frag dg-toc-heading" style="${pos}height:${b.height.toFixed(2)}pt;font-family:${esc(fonts.heading)};font-size:${Number(meta.fontSize || 16)}pt;font-weight:700;line-height:${lineHeight}">${(frag.lines || []).map(esc).join('<br/>')}</div>`;
    }
    return `<div class="dg-frag dg-toc-lines" style="${pos}height:${b.height.toFixed(2)}pt;font-family:${esc(fonts.body)};font-size:${fontSize}pt;line-height:${lineHeight};white-space:pre">${(frag.lines || []).map(esc).join('<br/>')}</div>`;
  }
  if (frag.kind === 'heading') {
    const level = Number(meta.level || 1);
    const spaceBefore = Number(meta.spaceBefore || 0);
    return `<div class="dg-frag dg-h${level}" data-dg-block="${esc(frag.blockId)}" style="${pos}padding-top:${spaceBefore.toFixed(2)}pt;font-family:${esc(fonts.heading)};font-size:${fontSize}pt;font-weight:700;line-height:${lineHeight};color:${theme.text}">${(frag.lines || []).map(esc).join('<br/>')}</div>`;
  }
  if (frag.kind === 'paragraph' || frag.kind === 'quote') {
    const indent = Number(meta.indent || 0);
    const extra = frag.kind === 'quote' ? 'border-left:2.5pt solid ' + theme.accent + ';padding-left:8pt;color:' + theme.muted + ';' : '';
    return `<div class="dg-frag dg-${frag.kind}" data-dg-block="${esc(frag.blockId)}" style="${pos}padding-left:${indent + (frag.kind === 'quote' ? 8 : 0)}pt;font-family:${esc(fonts.body)};font-size:${fontSize}pt;line-height:${lineHeight};${extra}">${(frag.lines || []).map(esc).join('<br/>')}</div>`;
  }
  if (frag.kind === 'bullets' || frag.kind === 'numbers') {
    const indent = Number(meta.indent || 16);
    const markers = (meta.markers || []) as string[];
    const lines = frag.lines || [];
    const html = lines.map((line, i) => {
      const mk = markers[i] || '';
      const marker = mk ? `<span class="dg-marker">${esc(mk)}</span>` : '<span class="dg-marker"></span>';
      return `<div class="dg-li">${marker}<span>${esc(line)}</span></div>`;
    }).join('');
    return `<div class="dg-frag dg-list" data-dg-block="${esc(frag.blockId)}" style="${pos}padding-left:4pt;font-family:${esc(fonts.body)};font-size:${fontSize}pt;line-height:${lineHeight}">${html}</div>`;
  }
  if (frag.kind === 'callout') {
    const tone = meta.tone === 'warn' ? '#fef3c7' : meta.tone === 'success' ? '#e7f6ec' : theme.surface;
    const border = meta.tone === 'warn' ? '#d97706' : meta.tone === 'success' ? '#1f6b3a' : theme.accent;
    return `<div class="dg-frag dg-callout" data-dg-block="${esc(frag.blockId)}" style="${pos}font-family:${esc(fonts.body)};font-size:${fontSize}pt;line-height:${lineHeight};background:${tone};border-left:3pt solid ${border};padding:8pt 9pt;box-sizing:border-box">${(frag.lines || []).map(esc).join('<br/>')}</div>`;
  }
  if (frag.kind === 'divider') {
    return `<div class="dg-frag dg-divider" data-dg-block="${esc(frag.blockId)}" style="${pos}height:${b.height.toFixed(2)}pt"><hr style="border:0;border-top:1pt solid ${theme.border};margin:6pt 0" /></div>`;
  }
  if (frag.kind === 'table' && block?.table) {
    const t = block.table;
    const colWidths = (meta.columnWidths || []) as number[];
    const cellFont = Number(meta.fontSize || 9.8);
    const rowLines = (meta.rowLines || []) as string[][][];
    const rowHeights = (meta.rowHeights || []) as number[];
    const headerLines = (meta.headerLines || []) as string[][];
    const rowStart = frag.rowStart || 0;
    const rowEnd = frag.rowEnd || 0;
    const colgroup = `<colgroup>${colWidths.map((w) => `<col style="width:${w.toFixed(2)}pt" />`).join('')}</colgroup>`;
    const th = t.headers.map((_, c) => `<th>${(headerLines[c] || ['']).map(esc).join('<br/>')}</th>`).join('');
    let rows = '';
    for (let r = rowStart; r < rowEnd; r++) {
      const h = rowHeights[r] || 16;
      const cells = t.headers.map((_, c) => `<td style="height:${Math.max(10, h - 6).toFixed(2)}pt">${((rowLines[r] && rowLines[r]![c]) || ['']).map(esc).join('<br/>')}</td>`).join('');
      rows += `<tr>${cells}</tr>`;
    }
    return `<div class="dg-frag dg-table-wrap" data-dg-block="${esc(frag.blockId)}" style="${pos}font-family:${esc(fonts.body)};font-size:${cellFont}pt;line-height:${lineHeight}"><table class="dg-table">${colgroup}<thead><tr>${th}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  if (frag.kind === 'image') {
    const media = block?.media;
    if (!media) return '';
    const aspect = Number(meta.aspectRatio || media.aspectRatio || 16 / 9);
    const caption = media.caption || '';
    const capH = caption ? 16 : 0;
    const boxH = Math.max(10, b.height - Number(meta.spaceAfter || 0) - capH);
    const boxW = Math.min(b.width, boxH * aspect);
    const left = b.x + Math.max(0, (b.width - boxW) / 2);
    const asset = media.assetId ? assets[media.assetId] : undefined;
    const slotHtml = renderMediaSlotHtml(media, { asset: asset || null });
    return `<div class="dg-frag dg-image" data-dg-block="${esc(frag.blockId)}" style="left:${left.toFixed(2)}pt;top:${b.y.toFixed(2)}pt;width:${boxW.toFixed(2)}pt;height:${boxH.toFixed(2)}pt">${slotHtml}${caption ? `<div class="dg-caption" style="font-size:${Number(ir.density === 'compact' ? 8 : 8.5)}pt;color:${theme.muted};font-family:${esc(fonts.body)}">${esc(caption)}</div>` : ''}</div>`;
  }
  if ((frag.kind === 'chart' || frag.kind === 'diagram')) {
    const caption = String(meta.caption || '');
    const spaceAfter = Number(meta.spaceAfter || 0);
    const capH = caption ? 15 : 0;
    const boxH = Math.max(20, b.height - spaceAfter - capH);
    const content = frag.kind === 'chart' && block?.chart
      ? renderChartSvg(block.chart, { width: Math.round(b.width), height: Math.round(boxH), theme })
      : frag.kind === 'diagram' && block?.diagram
        ? renderDiagramSvg(block.diagram, { width: Math.round(b.width), height: Math.round(boxH), theme })
        : '';
    const svg = content.replace(/width="\d+" height="\d+"/, 'width="100%" height="100%" style="display:block"');
    return `<div class="dg-frag dg-visual" data-dg-block="${esc(frag.blockId)}" style="${pos}height:${boxH.toFixed(2)}pt">${svg}${caption ? `<div class="dg-caption" style="font-size:8.5pt;color:${theme.muted};font-family:${esc(fonts.body)}">${esc(caption)}</div>` : ''}</div>`;
  }
  return '';
}

export function renderPageHtml(ir: DocumentIR, page: PageLayout, layout: DocumentLayout, opts: DocumentRenderOptions = {}, fonts?: { body: string; heading: string }): string {
  const assets = opts.assets || ir.assetsById || {};
  const f = fonts || fontFamilyFor(ir);
  const theme = getDocumentTheme(ir.themeId);
  const W = layout.pageSize.width;
  const H = layout.pageSize.height;
  const pages = layout.pages.length;
  const header = ir.headerText
    ? `<div class="dg-running dg-running-head" style="left:${ir.pageSetup.margins.left}pt;top:${Math.max(14, ir.pageSetup.margins.top / 2)}pt;width:${layout.contentSize.width}pt;font-family:${escapeHtml(f.body)}">${escapeHtml(ir.headerText.replace(/\{page\}/g, String(page.pageIndex + 1)).replace(/\{pages\}/g, String(pages)).replace(/\{title\}/g, ir.metadata.title))}</div>`
    : '';
  const footer = ir.footerText
    ? `<div class="dg-running dg-running-foot" style="left:${ir.pageSetup.margins.left}pt;bottom:${Math.max(14, ir.pageSetup.margins.bottom / 2)}pt;width:${layout.contentSize.width}pt;font-family:${escapeHtml(f.body)}">${escapeHtml(ir.footerText.replace(/\{page\}/g, String(page.pageIndex + 1)).replace(/\{pages\}/g, String(pages)).replace(/\{title\}/g, ir.metadata.title))}</div>`
    : '';
  const frags = page.fragments.map((fr) => fragmentHtml(ir, fr, assets, f)).join('');
  const warn = opts.showDiagnostics && page.warnings.length
    ? `<div class="dg-page-warn">${page.warnings.map((w) => `<span>${escapeHtml(w)}</span>`).join('')}</div>`
    : '';
  return `<section class="dg-page" data-dg-page="${page.pageIndex + 1}" style="width:${W.toFixed(2)}pt;height:${H.toFixed(2)}pt;background:${theme.background};color:${theme.text}">${header}${frags}${footer}${warn}</section>`;
}

export function renderDocumentHtml(ir: DocumentIR, layout: DocumentLayout, opts: DocumentRenderOptions = {}): string {
  const theme = getDocumentTheme(ir.themeId);
  const f = fontFamilyFor(ir);
  const pages = layout.pages.map((p) => renderPageHtml(ir, p, layout, opts, f)).join('');
  const diag = opts.showDiagnostics && layout.warnings.length
    ? `<div class="dg-doc-diag" data-dg-warning-count="${layout.warnings.length}">${layout.warnings.map((w) => `<div class="dg-diag-chip is-${w.severity}">${escapeHtml(w.code)}: ${escapeHtml(w.message)}</div>`).join('')}</div>`
    : '';
  return `<div class="dg-doc" data-dg-doc="${escapeHtml(ir.documentId)}" data-dg-theme="${escapeHtml(ir.themeId)}" data-dg-density="${escapeHtml(ir.density)}" style="font-family:${escapeHtml(f.body)};--dg-accent:${theme.accent};--dg-muted:${theme.muted}">${diag}<div class="dg-pages">${pages}</div></div>`;
}

export function documentPrintCss(layout: DocumentLayout): string {
  return `@page{size:${layout.pageSize.width.toFixed(2)}pt ${layout.pageSize.height.toFixed(2)}pt;margin:0}html,body{margin:0;padding:0;background:#fff}.dg-pages{display:block}.dg-page{position:relative;overflow:hidden;page-break-after:always;break-after:page;box-sizing:border-box}.dg-page:last-child{page-break-after:auto;break-after:auto}.dg-frag{position:absolute;box-sizing:border-box;overflow:visible;white-space:normal;word-break:break-word}.dg-li{display:flex;gap:4pt;align-items:flex-start}.dg-marker{display:inline-block;min-width:12pt;font-weight:700}.dg-table{width:100%;border-collapse:collapse;table-layout:fixed}.dg-table th,.dg-table td{border:0.6pt solid #d4d4d4;padding:2.5pt 4pt;text-align:left;vertical-align:top;overflow-wrap:break-word}.dg-table th{background:#f4f4f0;font-weight:700}.dg-running{position:absolute;font-size:8pt;color:#6b665b}.dg-running-foot{text-align:center}.dg-media img{max-width:100%}`;
}

export function renderDocumentPrintDocument(ir: DocumentIR, layout: DocumentLayout, opts: DocumentRenderOptions = {}): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>${escapeHtml(ir.metadata.title)}</title><style>${documentPrintCss(layout)}.dg-doc-preview{padding:18px;background:#e8ecf2}.dg-pages{display:flex;flex-direction:column;gap:16px;align-items:center}.dg-page{box-shadow:0 2px 12px rgba(0,0,0,.14)}@media print{.dg-doc-preview{padding:0;background:#fff}.dg-pages{display:block}.dg-page{box-shadow:none}}</style></head><body><div class="dg-doc-preview">${renderDocumentHtml(ir, layout, opts)}</div></body></html>`;
}
