/* Fixed-canvas slide preview renderer. Consumes the solved layout (same geometry as exports). */
import type { DeckIR, MediaAsset } from '../../core/ir';
import { getDocumentTheme } from '../../design/theme';
import { ptToVirtual } from './canvas';
import type { DeckLayout, SlideLayout, ZoneLayout } from './solver';
import { renderChartSvg } from '../../visuals/charts';
import { renderDiagramSvg } from '../../visuals/diagrams';
import { escapeHtml } from '../../../util/misc';
import { fitMediaBox } from '../../visuals/media';

export interface SlideRenderOptions {
  assets?: Record<string, MediaAsset>;
  /** Shows a subtle page label below the canvas. */
  caption?: boolean;
}

function nestSvg(svg: string, x: number, y: number, w: number, h: number): string {
  return svg.replace('<svg ', `<svg x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" preserveAspectRatio="xMidYMid meet" `);
}

function textAnchor(align: 'left' | 'center' | 'right'): string {
  if (align === 'center') return 'middle';
  if (align === 'right') return 'end';
  return 'start';
}

function renderTextZone(zone: ZoneLayout, colors: { text: string; muted: string; accent: string }, options: { centerVertical?: boolean } = {}): string {
  const geom = zone.geometry;
  const pad = zone.padding;
  const fontV = ptToVirtual(zone.fontSize);
  const lineH = fontV * zone.lineHeight;
  const availW = Math.max(8, geom.w - pad * 2);
  const availH = Math.max(8, geom.h - pad * 2);
  const lines = zone.lines || [];
  const totalH = lines.length * lineH;
  const startY = options.centerVertical ? geom.y + pad + Math.max(0, (availH - totalH) / 2) : geom.y + pad;
  const anchor = textAnchor(zone.alignment);
  const x = zone.alignment === 'center' ? geom.x + geom.w / 2 : zone.alignment === 'right' ? geom.x + geom.w - pad : geom.x + pad;
  const isCaption = zone.zoneId === 'caption' || zone.zoneId === 'footer' || zone.zoneId === 'source';
  const isAccent = zone.zoneId === 'eyebrow' || zone.zoneId === 'number';
  const fill = isCaption ? colors.muted : isAccent ? colors.accent : colors.text;
  const weight = zone.contentType === 'title' ? 700 : zone.zoneId === 'eyebrow' || zone.zoneId === 'number' ? 700 : 400;
  const parts: string[] = [];
  if (zone.contentType === 'bullets' && zone.items) {
    let y = startY;
    for (const item of zone.items) {
      const text = item.lines[0] || '';
      if (item.marker) {
        parts.push(`<text x="${(geom.x + pad).toFixed(1)}" y="${(y + fontV * 0.82).toFixed(1)}" font-size="${fontV.toFixed(1)}" font-weight="700" fill="${colors.accent}">${escapeHtml(item.marker)}</text>`);
        parts.push(`<text x="${(geom.x + pad + 20).toFixed(1)}" y="${(y + fontV * 0.82).toFixed(1)}" font-size="${fontV.toFixed(1)}" font-weight="400" fill="${fill}">${escapeHtml(text)}</text>`);
      } else {
        parts.push(`<text x="${(geom.x + pad + 20).toFixed(1)}" y="${(y + fontV * 0.82).toFixed(1)}" font-size="${fontV.toFixed(1)}" font-weight="400" fill="${fill}">${escapeHtml(text)}</text>`);
      }
      y += lineH;
    }
  } else {
    lines.forEach((line, i) => {
      parts.push(`<text x="${x.toFixed(1)}" y="${(startY + i * lineH + fontV * 0.82).toFixed(1)}" text-anchor="${anchor}" font-size="${fontV.toFixed(1)}" font-weight="${weight}" fill="${fill}">${escapeHtml(line)}</text>`);
    });
  }
  return parts.join('');
}

function renderKpiZone(zone: ZoneLayout, colors: { text: string; muted: string; accent: string; surface: string; border: string }): string {
  const items = zone.kpis || [];
  if (!items.length) return '';
  const geom = zone.geometry;
  const gap = 14;
  const count = items.length;
  const cardW = (geom.w - gap * (count - 1)) / count;
  const valueV = ptToVirtual(zone.fontSize);
  const labelV = ptToVirtual(12);
  const parts: string[] = [];
  items.forEach((k, i) => {
    const x = geom.x + i * (cardW + gap);
    parts.push(`<rect x="${x.toFixed(1)}" y="${geom.y.toFixed(1)}" width="${cardW.toFixed(1)}" height="${geom.h.toFixed(1)}" rx="10" fill="${colors.surface}" stroke="${colors.border}" stroke-width="1"/>`);
    parts.push(`<text x="${(x + 12).toFixed(1)}" y="${(geom.y + 12 + labelV).toFixed(1)}" font-size="${labelV.toFixed(1)}" font-weight="600" fill="${colors.muted}">${escapeHtml(k.label.slice(0, 34))}</text>`);
    parts.push(`<text x="${(x + 12).toFixed(1)}" y="${(geom.y + 12 + labelV + 10 + valueV * 0.92).toFixed(1)}" font-size="${valueV.toFixed(1)}" font-weight="700" fill="${colors.accent}">${escapeHtml(k.value)}</text>`);
    if (k.note) {
      parts.push(`<text x="${(x + 12).toFixed(1)}" y="${(geom.y + geom.h - 12).toFixed(1)}" font-size="${ptToVirtual(11).toFixed(1)}" fill="${colors.muted}">${escapeHtml(k.note.slice(0, 40))}</text>`);
    }
  });
  return parts.join('');
}

function renderVisualZone(zone: ZoneLayout, theme: ReturnType<typeof getDocumentTheme>, assets: Record<string, MediaAsset>): string {
  const geom = zone.geometry;
  const pad = zone.padding;
  const x = geom.x + pad;
  const y = geom.y + pad;
  const w = Math.max(10, geom.w - pad * 2);
  const h = Math.max(10, geom.h - pad * 2);
  if (zone.contentType === 'chart' && zone.chart) {
    const svg = renderChartSvg(zone.chart, { width: Math.round(w), height: Math.round(h), theme });
    return nestSvg(svg, x, y, w, h);
  }
  if (zone.contentType === 'diagram' && zone.diagram) {
    const svg = renderDiagramSvg(zone.diagram, { width: Math.round(w), height: Math.round(h), theme });
    return nestSvg(svg, x, y, w, h);
  }
  if (zone.contentType === 'image' && zone.image) {
    const asset = zone.image.assetId ? assets[zone.image.assetId] : undefined;
    if (asset && asset.dataUrl) {
      const box = fitMediaBox({ width: w, height: h }, zone.image.aspectRatio, zone.image.fit);
      return `<image href="${escapeHtml(asset.dataUrl)}" x="${(x + box.x).toFixed(1)}" y="${(y + box.y).toFixed(1)}" width="${box.width.toFixed(1)}" height="${box.height.toFixed(1)}" preserveAspectRatio="xMidYMid slice" />`;
    }
    return `<g><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="8" fill="${theme.surface}" stroke="${theme.border}" stroke-dasharray="6 4" stroke-width="1.5"/>` +
      `<text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 - 6).toFixed(1)}" text-anchor="middle" font-size="14" fill="${theme.muted}">${escapeHtml(zone.image.query ? `Image: ${zone.image.query}` : 'Image placeholder')}</text>` +
      `<text x="${(x + w / 2).toFixed(1)}" y="${(y + h / 2 + 14).toFixed(1)}" text-anchor="middle" font-size="11" fill="${theme.muted}">${escapeHtml(zone.image.loading ? 'Loading image…' : 'Image not available')}</text></g>`;
  }
  return '';
}

export function renderSlideSvg(slide: SlideLayout, deck: DeckIR, assets: Record<string, MediaAsset> = {}): string {
  const theme = getDocumentTheme(deck.themeId);
  const W = slide.canvas.width;
  const H = slide.canvas.height;
  const colors = slide.cover
    ? { text: theme.coverText, muted: theme.coverText, accent: theme.coverText, surface: 'rgba(255,255,255,0.12)', border: 'rgba(255,255,255,0.25)' }
    : { text: theme.text, muted: theme.muted, accent: theme.accent, surface: theme.surface, border: theme.border };
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(`Slide ${slide.index + 1}`)}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${slide.cover ? escapeHtml(theme.fontHeading) : escapeHtml(theme.fontBody)}">`);
  parts.push(`<rect width="${W}" height="${H}" fill="${slide.cover ? theme.coverBackground : theme.background}"/>`);
  if (!slide.cover) {
    parts.push(`<rect x="0" y="0" width="${W}" height="8" fill="${theme.accent}"/>`);
  }
  const orderedZones = Object.values(slide.zones);
  // Visual zones first so text sits above backgrounds; image on split layouts stays behind text order.
  for (const zone of orderedZones) {
    if (zone.contentType === 'image') parts.push(renderVisualZone(zone, theme, assets));
  }
  for (const zone of orderedZones) {
    if (zone.contentType === 'bullets' || zone.contentType === 'text' || zone.contentType === 'title') {
      parts.push(renderTextZone(zone, colors, { centerVertical: slide.cover && zone.contentType === 'title' }));
    } else if (zone.contentType === 'kpis') {
      parts.push(renderKpiZone(zone, colors));
    } else if (zone.contentType === 'chart' || zone.contentType === 'diagram') {
      parts.push(renderVisualZone(zone, theme, assets));
    }
  }
  // Slide number for non-cover slides.
  if (!slide.cover) {
    parts.push(`<text x="${(W - 40).toFixed(1)}" y="${(H - 18).toFixed(1)}" text-anchor="end" font-size="12" fill="${theme.muted}">${slide.index + 1}</text>`);
  }
  parts.push('</svg>');
  return parts.join('');
}

export function renderSlideHtml(slide: SlideLayout, deck: DeckIR, opts: SlideRenderOptions = {}): string {
  const assets = opts.assets || deck.assetsById || {};
  const svg = renderSlideSvg(slide, deck, assets);
  const notes = slide.speakerNotes ? `<details class="dg-notes" data-dg-notes="${escapeHtml(slide.slideId)}"><summary>Speaker notes</summary><p>${escapeHtml(slide.speakerNotes)}</p></details>` : '';
  const diag = slide.diagnostic.length
    ? `<div class="dg-diag" data-dg-diag-count="${slide.diagnostic.length}">${slide.diagnostic.slice(0, 4).map((d) => `<span class="dg-diag-chip is-${d.severity}" title="${escapeHtml(d.message)}">${escapeHtml(d.code)}</span>`).join('')}</div>`
    : '';
  return `<figure class="dg-slide" data-dg-slide="${escapeHtml(slide.slideId)}" data-dg-layout="${escapeHtml(slide.layoutId)}" data-dg-fit="${slide.fitStatus}">${svg}${opts.caption === false ? '' : `<figcaption>Slide ${slide.index + 1} · ${escapeHtml(slide.layoutId)}</figcaption>`}${diag}${notes}</figure>`;
}

export function renderDeckHtml(deck: DeckIR, layout: DeckLayout, opts: SlideRenderOptions = {}): string {
  return `<div class="dg-deck" data-dg-deck="${escapeHtml(deck.deckId)}" data-dg-theme="${escapeHtml(deck.themeId)}">${layout.slides.map((s) => renderSlideHtml(s, deck, opts)).join('')}</div>`;
}

export function renderDeckPrintDocument(deck: DeckIR, layout: DeckLayout): string {
  const W = layout.canvas.width;
  const H = layout.canvas.height;
  const body = layout.slides.map((s) => `<section class="dg-print-slide">${renderSlideSvg(s, deck, deck.assetsById || {})}</section>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>${escapeHtml(deck.metadata.title)}</title><style>@page{size:${(W / 96).toFixed(3)}in ${(H / 96).toFixed(3)}in;margin:0}html,body{margin:0;padding:0;background:#fff}.dg-print-slide{width:${(W / 96).toFixed(3)}in;height:${(H / 96).toFixed(3)}in;page-break-after:always;overflow:hidden}.dg-print-slide:last-child{page-break-after:auto}.dg-print-slide svg{display:block;width:100%;height:100%}</style></head><body>${body}</body></html>`;
}
