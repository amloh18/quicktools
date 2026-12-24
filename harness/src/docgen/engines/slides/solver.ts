/* Deterministic slide zone solver: wrap text, try approved variations, reduce font within
   readability floors, then report actionable overflow. Never moves user text to another slide. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { DeckIR, Slide, MediaSlot, ChartSpec, DiagramSpec } from '../../core/ir';
import { getDocumentTheme, slideTypography, type SlideTypography } from '../../design/theme';
import { canvasFor, clampGeometry, ptToVirtual, type SlideCanvas } from './canvas';
import {
  ARCHETYPE_IDS, getArchetype, validateZoneContent, type SlideArchetype, type ZoneDefinition, type ZoneGeometry,
} from './archetypes';
import { ESTIMATE_MEASURER, wrapText, measurerForBrowser, type TextMeasurer } from '../document/measure';
import { validateChartSpec } from '../../visuals/charts';
import { layoutDiagram, validateDiagramSpec } from '../../visuals/diagrams';

export interface SlideDiagnostic {
  code: string;
  slideId: string;
  slideIndex: number;
  zone?: string;
  message: string;
  fitStatus?: 'ok' | 'warning' | 'error';
  actualLines?: number;
  maximumLines?: number;
  estimatedExcessLines?: number;
  suggestion?: string;
  severity: 'info' | 'warning' | 'error';
}

export interface ZoneLayout {
  zoneId: string;
  label: string;
  contentType: string;
  geometry: ZoneGeometry;
  padding: number;
  alignment: 'left' | 'center' | 'right';
  targetFontSize: number;
  minimumFontSize: number;
  fontSize: number;
  lineHeight: number;
  lines: string[];
  items?: Array<{ lines: string[]; marker: string }>;
  kpis?: Array<{ label: string; value: string; note?: string }>;
  chart?: ChartSpec;
  diagram?: DiagramSpec;
  image?: MediaSlot;
  wordCount: number;
  fitStatus: 'ok' | 'warning' | 'error';
  variation?: string;
  manualOverride?: boolean;
}

export interface SlideLayout {
  slideId: string;
  index: number;
  layoutId: string;
  cover: boolean;
  canvas: SlideCanvas;
  zones: Record<string, ZoneLayout>;
  diagnostic: SlideDiagnostic[];
  overflow: boolean;
  fitStatus: 'ok' | 'warning' | 'error';
  wordCount: number;
  speakerNotes: string;
}

export interface DeckLayout {
  deckId: string;
  title: string;
  themeId: string;
  density: string;
  canvas: SlideCanvas;
  slides: SlideLayout[];
  diagnostics: SlideDiagnostic[];
  overflow: boolean;
  titleFont: string;
  bodyFont: string;
}

function countWords(text: string): number {
  return String(text || '').trim().split(/\s+/).filter(Boolean).length;
}

function unwrapTitle(content: unknown): { title: string; subtitle?: string } {
  if (typeof content === 'string') return { title: content };
  if (content && typeof content === 'object') {
    const obj = content as { text?: unknown; subtitle?: unknown };
    return { title: String(obj.text || ''), ...(typeof obj.subtitle === 'string' ? { subtitle: obj.subtitle } : {}) };
  }
  return { title: '' };
}

function unwrapItems(content: unknown): string[] {
  if (Array.isArray(content)) return content.map((x) => String(x ?? ''));
  if (content && typeof content === 'object') {
    const obj = content as { items?: unknown };
    if (Array.isArray(obj.items)) return obj.items.map((x) => String(x ?? ''));
  }
  if (typeof content === 'string') return content.split(/\n+/).map((s) => s.trim()).filter(Boolean);
  return [];
}

function wrapLines(text: string, width: number, fontPt: number, measurer: TextMeasurer, weight: number, family: string): string[] {
  return wrapText(text, Math.max(8, width), ptToVirtual(fontPt), measurer, weight, family).map((l) => l.text);
}

function fitsText(blocks: string[][], availW: number, availH: number, fontPt: number, lineHeight: number): boolean {
  const lineH = ptToVirtual(fontPt) * lineHeight;
  let totalLines = 0;
  for (const lines of blocks) totalLines += Math.max(1, lines.length);
  if (totalLines * lineH > availH + 1e-6) return false;
  const linePx = ptToVirtual(fontPt);
  for (const lines of blocks) {
    for (const line of lines) {
      // Approximate width check uses stored width? Re-measured by caller via width arrays.
      if (line.length * linePx > availW * 2) return false;
    }
  }
  return true;
}

function geometryForZone(
  def: ZoneDefinition, slide: Slide, archetype: SlideArchetype, canvas: SlideCanvas, variationId?: string,
): { geometry: ZoneGeometry; manualOverride: boolean; variation?: string } {
  const zoneState = slide.zones[def.id];
  if (zoneState?.manualOverride && zoneState.geometry) {
    return { geometry: clampGeometry(zoneState.geometry, canvas), manualOverride: true };
  }
  let geom = { ...def.geometry };
  let variation: string | undefined;
  if (variationId) {
    const v = archetype.variations.find((x) => x.id === variationId);
    if (v?.zoneGeometry?.[def.id]) {
      geom = { ...geom, ...v.zoneGeometry[def.id] } as ZoneGeometry;
      variation = v.id;
    }
  }
  // Scale geometry from the 1280x720 reference canvas to 4:3 if needed.
  const scaleX = canvas.width / 1280;
  const scaleY = canvas.height / 720;
  return { geometry: clampGeometry({ x: geom.x * scaleX, y: geom.y * scaleY, w: geom.w * scaleX, h: geom.h * scaleY }, canvas), manualOverride: false, variation };
}

interface ZoneSolveResult { layout: ZoneLayout; diagnostics: SlideDiagnostic[] }

function solveTextZone(
  def: ZoneDefinition, contentType: string, content: unknown, geom: ZoneGeometry, slide: Slide, index: number,
  typo: SlideTypography, measurer: TextMeasurer, family: string, variation?: string, manualOverride?: boolean,
): ZoneSolveResult {
  const diagnostics: SlideDiagnostic[] = [];
  const pad = def.padding;
  const availW = Math.max(8, geom.w - pad * 2);
  const availH = Math.max(8, geom.h - pad * 2);
  const isTitle = contentType === 'title';
  const isCaption = def.id === 'caption' || def.id === 'footer' || def.id === 'eyebrow' || def.id === 'number' || def.id === 'source';
  const target = isTitle ? Math.max(typo.titleTarget, def.targetFontSize - 2) : def.targetFontSize;
  let maxPt = Math.max(def.targetFontSize, target);
  const minPt = def.minimumFontSize;
  if (isCaption) {
    maxPt = Math.max(def.targetFontSize, typo.captionTarget);
  }
  if (isTitle) maxPt = Math.min(Math.max(def.targetFontSize, target), 40);

  let base: ZoneLayout;
  let blocks: Array<{ lines: string[]; marker: string }> = [];
  let wordCount = 0;
  let rawBlocks: string[][] = [];
  let isBullets = false;

  if (contentType === 'title') {
    const t = unwrapTitle(content);
    const main = wrapLines(t.title, availW, maxPt, measurer, 700, family);
    rawBlocks = [main];
    if (t.subtitle) rawBlocks.push(wrapLines(t.subtitle, availW, Math.max(minPt, maxPt * 0.58), measurer, 400, family));
    wordCount = countWords(t.title) + countWords(t.subtitle || '');
    blocks = rawBlocks.map((lines) => ({ lines, marker: '' }));
  } else if (contentType === 'bullets') {
    isBullets = true;
    const items = unwrapItems(content);
    const markerW = 20;
    items.forEach((item, i) => {
      const lines = wrapLines(item, availW - markerW, maxPt, measurer, 400, family);
      rawBlocks.push(lines);
      wordCount += countWords(item);
      lines.forEach((ln, li) => blocks.push({ lines: [ln], marker: li === 0 ? '•' : '' }));
    });
  } else {
    const text = typeof content === 'string' ? content : String((content as any)?.text || '');
    const lines = wrapLines(text, availW, maxPt, measurer, 400, family);
    rawBlocks = [lines];
    blocks = [{ lines, marker: '' }];
    wordCount = countWords(text);
  }

  const fitsAt = (fontPt: number): { ok: boolean; lines: string[][]; actualLines: number; maxLines: number } => {
    // Re-wrap for the candidate font size to account for real line breaks.
    let lines: string[][] = [];
    if (contentType === 'title') {
      const t = unwrapTitle(content);
      lines.push(wrapLines(t.title, availW, fontPt, measurer, 700, family));
      if (t.subtitle) lines.push(wrapLines(t.subtitle, availW, Math.max(minPt, fontPt * 0.58), measurer, 400, family));
    } else if (contentType === 'bullets') {
      lines = unwrapItems(content).map((item) => wrapLines(item, availW - 20, fontPt, measurer, 400, family));
    } else {
      const text = typeof content === 'string' ? content : String((content as any)?.text || '');
      const scale = fontPt / maxPt;
      // Continuation blocks (title subtitle) scale linearly.
      const sub = rawBlocks.slice(1);
      const main = wrapLines(text, availW, fontPt, measurer, 400, family);
      lines = [main, ...sub.map((b) => b)];
      void scale;
    }
    const lineH = ptToVirtual(fontPt) * typo.lineHeight;
    const actualLines = lines.reduce((a, b) => a + Math.max(1, b.length), 0);
    const maxLines = Math.max(0, Math.floor(availH / lineH + 1e-6));
    return { ok: actualLines <= maxLines, lines, actualLines, maxLines };
  };

  let chosenPt = maxPt;
  let chosen = fitsAt(maxPt);
  let chosenVariation = variation;
  let chosenGeometry = geom;

  if (!chosen.ok) {
    // Try approved layout variations (only when the zone is not manually positioned).
    if (!manualOverride) {
      for (const v of slideVariationsFor(slide.layoutId)) {
        const zoneState = slide.zones[def.id];
        if (zoneState?.manualOverride) break;
        const archetype = getArchetype(slide.layoutId);
        if (!archetype) break;
        void archetype;
        const vGeomRaw = v.zoneGeometry?.[def.id];
        if (!vGeomRaw) continue;
        const merged = {
          x: (vGeomRaw.x ?? def.geometry.x), y: (vGeomRaw.y ?? def.geometry.y),
          w: (vGeomRaw.w ?? def.geometry.w), h: (vGeomRaw.h ?? def.geometry.h),
        };
        const canvas = canvasFor('16:9');
        const vGeom = clampGeometry({ x: merged.x * (canvas.width / 1280), y: merged.y * (canvas.height / 720), w: merged.w * (canvas.width / 1280), h: merged.h * (canvas.height / 720) }, canvas);
        const oldW = availW;
        const oldH = availH;
        // Temporarily evaluate fit in the variation geometry.
        const vAvailW = Math.max(8, vGeom.w - pad * 2);
        const vAvailH = Math.max(8, vGeom.h - pad * 2);
        const lineH = ptToVirtual(chosenPt) * typo.lineHeight;
        const candidateLines = contentType === 'title'
          ? [wrapLines(unwrapTitle(content).title, vAvailW, chosenPt, measurer, 700, family)]
          : contentType === 'bullets'
            ? unwrapItems(content).map((item) => wrapLines(item, vAvailW - 20, chosenPt, measurer, 400, family))
            : [wrapLines(String(content || ''), vAvailW, chosenPt, measurer, 400, family)];
        const total = candidateLines.reduce((a, b) => a + Math.max(1, b.length), 0);
        if (total * lineH <= vAvailH + 1e-6) {
          chosen = fitsAt(chosenPt);
          chosenGeometry = vGeom;
          chosenVariation = v.id;
          void oldW; void oldH;
          break;
        }
      }
    }
  }

  if (!chosen.ok) {
    // Reduce font size within the readability floor.
    let pt = maxPt;
    while (pt > minPt + 1e-6) {
      pt = Math.max(minPt, Math.round((pt - 0.5) * 2) / 2);
      const attempt = fitsAt(pt);
      if (attempt.ok) { chosen = attempt; chosenPt = pt; break; }
      if (pt <= minPt) break;
    }
  }

  const final = fitsAt(chosenPt);
  let fitStatus: ZoneLayout['fitStatus'] = 'ok';
  if (!final.ok) {
    fitStatus = 'error';
    const lineH = ptToVirtual(minPt) * typo.lineHeight;
    const maxLines = Math.max(0, Math.floor(availH / lineH + 1e-6));
    diagnostics.push({
      code: 'OVERFLOW_CRITICAL', slideId: slide.id, slideIndex: index, zone: def.id,
      fitStatus: 'warning', // matches the diagnostic contract; severity marks it critical
      severity: 'error',
      actualLines: final.actualLines, maximumLines: maxLines,
      estimatedExcessLines: Math.max(0, final.actualLines - maxLines),
      message: `Zone "${def.id}" needs ${final.actualLines} lines but the layout allows ${maxLines} at the ${minPt} pt minimum.`,
      suggestion: 'Shorten the content or split this slide.',
    });
  } else if (chosenPt < maxPt - 0.25) {
    fitStatus = 'warning';
    diagnostics.push({
      code: 'FONT_REDUCED', slideId: slide.id, slideIndex: index, zone: def.id,
      fitStatus: 'warning', severity: 'info',
      message: `Zone "${def.id}" was reduced from ${maxPt} pt to ${chosenPt} pt to fit.`,
      suggestion: 'Shorten this zone if you want the original text size.',
    });
  }

  if (wordCount > def.maxWords) {
    if (fitStatus === 'ok') fitStatus = 'warning';
    diagnostics.push({
      code: 'ZONE_WORD_LIMIT', slideId: slide.id, slideIndex: index, zone: def.id,
      fitStatus: 'warning', severity: 'warning',
      message: `Zone "${def.id}" has ${wordCount} words; the budget is ${def.maxWords}.`,
      suggestion: `Cut about ${wordCount - def.maxWords} words from "${def.id}".`,
    });
  }

  // Recompute final wrapped lines for rendering.
  let finalBlocks: Array<{ lines: string[]; marker: string }> = [];
  if (contentType === 'title') {
    const t = unwrapTitle(content);
    const main = wrapLines(t.title, availW, chosenPt, measurer, 700, family);
    finalBlocks = main.map((l) => ({ lines: [l], marker: '' }));
    if (t.subtitle) {
      wrapLines(t.subtitle, availW, Math.max(minPt, chosenPt * 0.58), measurer, 400, family).forEach((l) => finalBlocks.push({ lines: [l], marker: '' }));
    }
  } else if (contentType === 'bullets') {
    unwrapItems(content).forEach((item) => {
      wrapLines(item, availW - 20, chosenPt, measurer, 400, family).forEach((ln, li) => finalBlocks.push({ lines: [ln], marker: li === 0 ? '•' : '' }));
    });
  } else {
    const text = typeof content === 'string' ? content : String((content as any)?.text || '');
    wrapLines(text, availW, chosenPt, measurer, 400, family).forEach((l) => finalBlocks.push({ lines: [l], marker: '' }));
  }

  const layout: ZoneLayout = {
    zoneId: def.id, label: def.label, contentType, geometry: chosenGeometry, padding: pad,
    alignment: def.alignment, targetFontSize: maxPt, minimumFontSize: minPt, fontSize: chosenPt,
    lineHeight: typo.lineHeight,
    lines: finalBlocks.map((b) => `${b.marker ? `${b.marker} ` : ''}${b.lines[0] || ''}`),
    ...(isBullets ? { items: finalBlocks } : {}),
    wordCount, fitStatus,
    ...(chosenVariation ? { variation: chosenVariation } : {}),
    ...(manualOverride ? { manualOverride: true } : {}),
  };
  void blocks; void fitsText;
  return { layout, diagnostics };
}

function slideVariationsFor(layoutId: string) {
  return getArchetype(layoutId)?.variations || [];
}

function solveKpiZone(def: ZoneDefinition, content: unknown, geom: ZoneGeometry, slide: Slide, index: number, measurer: TextMeasurer, family: string): ZoneSolveResult {
  const diagnostics: SlideDiagnostic[] = [];
  const itemsRaw = Array.isArray(content) ? content : (content && typeof content === 'object' ? (content as any).items || [] : []);
  const items = (Array.isArray(itemsRaw) ? itemsRaw : []).map((k: any) => ({
    label: String(k?.label || ''), value: String(k?.value ?? ''), ...(k?.note ? { note: String(k.note) } : {}),
  }));
  const count = Math.max(1, items.length);
  const gap = 14;
  const cardW = (geom.w - gap * Math.max(0, count - 1)) / count;
  const pad = 12;
  let fontSize = Math.max(def.targetFontSize, 26);
  const minPt = def.minimumFontSize;
  let fits = true;
  const valueVirtualAt = (pt: number) => ptToVirtual(pt);
  const measureKpi = (pt: number): boolean => {
    for (const k of items) {
      if (measurer.width(k.value, valueVirtualAt(pt), 700, family) > cardW - pad * 2) return false;
      if (measurer.width(k.label, ptToVirtual(12), 600, family) > cardW - pad * 2) return false;
    }
    return true;
  };
  while (!measureKpi(fontSize) && fontSize > minPt + 0.5) fontSize -= 1;
  if (!measureKpi(fontSize)) {
    fits = false;
    diagnostics.push({
      code: 'KPI_OVERFLOW', slideId: slide.id, slideIndex: index, zone: def.id,
      fitStatus: 'warning', severity: 'error',
      message: `KPI values do not fit in ${count} card${count === 1 ? '' : 's'} at ${minPt} pt.`,
      suggestion: 'Shorten the KPI values or use fewer metrics.',
    });
  }
  const wordCount = items.reduce((a, k) => a + countWords(k.label) + countWords(k.value) + countWords(k.note || ''), 0);
  if (wordCount > def.maxWords) {
    diagnostics.push({
      code: 'ZONE_WORD_LIMIT', slideId: slide.id, slideIndex: index, zone: def.id,
      fitStatus: 'warning', severity: 'warning',
      message: `Zone "${def.id}" has ${wordCount} words; the budget is ${def.maxWords}.`,
      suggestion: 'Shorten the KPI labels or notes.',
    });
  }
  const layout: ZoneLayout = {
    zoneId: def.id, label: def.label, contentType: 'kpis', geometry: geom, padding: pad,
    alignment: def.alignment, targetFontSize: def.targetFontSize, minimumFontSize: minPt,
    fontSize, lineHeight: 1.2, lines: items.map((k) => `${k.value} ${k.label}`), kpis: items, wordCount,
    fitStatus: fits ? (wordCount > def.maxWords ? 'warning' : 'ok') : 'error',
  };
  return { layout, diagnostics };
}

function solveVisualZone(
  def: ZoneDefinition, contentType: string, content: unknown, geom: ZoneGeometry, slide: Slide, index: number,
  variation?: string, manualOverride?: boolean,
): ZoneSolveResult {
  const diagnostics: SlideDiagnostic[] = [];
  const layout: ZoneLayout = {
    zoneId: def.id, label: def.label, contentType, geometry: geom, padding: def.padding, alignment: def.alignment,
    targetFontSize: def.targetFontSize, minimumFontSize: def.minimumFontSize, fontSize: def.targetFontSize,
    lineHeight: 1.2, lines: [], wordCount: 0, fitStatus: 'ok',
    ...(variation ? { variation } : {}), ...(manualOverride ? { manualOverride: true } : {}),
  };
  if (contentType === 'chart') {
    const v = validateChartSpec(content as ChartSpec);
    if (!v.ok || !v.normalized) {
      layout.fitStatus = 'error';
      diagnostics.push({ code: 'INVALID_CHART', slideId: slide.id, slideIndex: index, zone: def.id, fitStatus: 'error', severity: 'error', message: v.issues[0]?.message || 'Chart data is invalid.', suggestion: 'Fix the chart labels/series so every series matches the labels.' });
    } else {
      layout.chart = v.normalized;
      layout.lines = [v.normalized.type];
      layout.wordCount = countWords(v.normalized.labels.join(' ')) + countWords(v.normalized.series.map((s) => s.name).join(' '));
    }
  } else if (contentType === 'diagram') {
    const d = content as DiagramSpec;
    const v = validateDiagramSpec(d);
    if (!v.ok) {
      layout.fitStatus = 'error';
      diagnostics.push({ code: 'INVALID_DIAGRAM', slideId: slide.id, slideIndex: index, zone: def.id, fitStatus: 'error', severity: 'error', message: v.issues[0] || 'Diagram data is invalid.', suggestion: 'Provide nodes with labels for a supported diagram type.' });
    } else {
      layout.diagram = d;
      const geo = layoutDiagram(d, Math.max(80, geom.w - def.padding * 2), Math.max(60, geom.h - def.padding * 2));
      layout.wordCount = d.nodes.reduce((a, n) => a + countWords(n.label) + countWords(n.detail || ''), 0);
      if (geo.overlaps.length) {
        layout.fitStatus = 'warning';
        diagnostics.push({ code: 'DIAGRAM_OVERLAP', slideId: slide.id, slideIndex: index, zone: def.id, fitStatus: 'warning', severity: 'warning', message: `${geo.overlaps.length} diagram node pair(s) overlap in zone "${def.id}".`, suggestion: 'Use fewer nodes or shorten node labels.' });
      }
    }
  } else if (contentType === 'image') {
    layout.image = content as MediaSlot;
    layout.wordCount = countWords((content as MediaSlot)?.caption || '');
  }
  return { layout, diagnostics };
}

export interface SolveOptions { measurer?: TextMeasurer; fontFamily?: string; bodyFamily?: string }

export function solveSlide(slide: Slide, index: number, deck: DeckIR, opts: SolveOptions = {}): SlideLayout {
  const archetype = getArchetype(slide.layoutId);
  const canvas = canvasFor(deck.slideSize);
  const theme = getDocumentTheme(deck.themeId);
  const typo = slideTypography(deck.density);
  const measurer = opts.measurer || ESTIMATE_MEASURER;
  const family = opts.fontFamily || theme.fontHeading;
  const bodyFamily = opts.bodyFamily || theme.fontBody;
  const diagnostics: SlideDiagnostic[] = [];
  if (!archetype) {
    return {
      slideId: slide.id, index, layoutId: slide.layoutId, cover: false, canvas, zones: {},
      diagnostic: [{ code: 'UNKNOWN_LAYOUT', slideId: slide.id, slideIndex: index, severity: 'error', fitStatus: 'error', message: `Unknown slide archetype "${slide.layoutId}". Allowed: ${ARCHETYPE_IDS.join(', ')}.`, suggestion: 'Use one of the listed archetype ids.' }],
      overflow: true, fitStatus: 'error', wordCount: 0, speakerNotes: slide.speakerNotes,
    };
  }
  const zones: Record<string, ZoneLayout> = {};
  const zoneIds = new Set(archetype.zones.map((z) => z.id));
  for (const unknown of Object.keys(slide.zones)) {
    if (!zoneIds.has(unknown)) {
      diagnostics.push({ code: 'UNKNOWN_ZONE', slideId: slide.id, slideIndex: index, zone: unknown, severity: 'warning', fitStatus: 'warning', message: `Zone "${unknown}" is not part of archetype "${archetype.id}".`, suggestion: `Allowed zone ids: ${Array.from(zoneIds).join(', ')}.` });
    }
  }
  let totalWords = 0;
  let hasError = false;
  let hasWarning = false;
  for (const def of archetype.zones) {
    const zState = slide.zones[def.id];
    const g = geometryForZone(def, slide, archetype, canvas);
    if (!zState || zState.content === undefined || zState.content === null || (typeof zState.content === 'string' && !zState.content.trim()) || (Array.isArray(zState.content) && !zState.content.length)) {
      if (def.required) {
        hasError = true;
        diagnostics.push({ code: 'MISSING_ZONE', slideId: slide.id, slideIndex: index, zone: def.id, severity: 'error', fitStatus: 'error', message: `Required zone "${def.id}" is missing on slide "${slide.id}".`, suggestion: `Fill "${def.id}" with ${def.acceptedTypes.join(' or ')}.` });
      }
      continue;
    }
    const valid = validateZoneContent(def.acceptedTypes, zState.content);
    if (!valid.ok || !valid.contentType) {
      hasError = true;
      diagnostics.push({ code: 'INVALID_ZONE_CONTENT', slideId: slide.id, slideIndex: index, zone: def.id, severity: 'error', fitStatus: 'error', message: `Zone "${def.id}" has invalid content (${valid.error || 'bad type'}).`, suggestion: `Provide ${def.acceptedTypes.join(' or ')}.` });
      continue;
    }
    const type = valid.contentType;
    let res: ZoneSolveResult;
    if (type === 'kpis') {
      res = solveKpiZone(def, zState.content, g.geometry, slide, index, measurer, bodyFamily);
    } else if (type === 'chart' || type === 'diagram' || type === 'image') {
      res = solveVisualZone(def, type, zState.content, g.geometry, slide, index, g.variation, g.manualOverride);
    } else {
      res = solveTextZone(def, type, zState.content, g.geometry, slide, index, typo, measurer, type === 'title' ? family : bodyFamily, g.variation, g.manualOverride);
    }
    zones[def.id] = res.layout;
    totalWords += res.layout.wordCount;
    res.diagnostics.forEach((d) => diagnostics.push(d));
    if (res.layout.fitStatus === 'error') hasError = true;
    if (res.layout.fitStatus === 'warning') hasWarning = true;
    if (def.expectsCaption && type === 'chart') {
      const cap = slide.zones['caption'];
      const capText = cap && typeof cap.content === 'string' ? cap.content.trim() : '';
      const chartSource = (res.layout.chart && res.layout.chart.source) || '';
      if (!capText && !chartSource) {
        hasWarning = true;
        diagnostics.push({ code: 'MISSING_SOURCE', slideId: slide.id, slideIndex: index, zone: def.id, severity: 'warning', fitStatus: 'warning', message: `Chart slide "${slide.id}" has no source or caption.`, suggestion: 'Add the data source to the chart or caption zone.' });
      }
    }
  }
  return {
    slideId: slide.id, index, layoutId: slide.layoutId, cover: Boolean(archetype.cover), canvas, zones,
    diagnostic: diagnostics, overflow: hasError, fitStatus: hasError ? 'error' : hasWarning ? 'warning' : 'ok',
    wordCount: totalWords, speakerNotes: slide.speakerNotes,
  };
}

export function solveDeck(deck: DeckIR, opts: SolveOptions = {}): DeckLayout {
  const theme = getDocumentTheme(deck.themeId);
  const canvas = canvasFor(deck.slideSize);
  const slides: SlideLayout[] = [];
  const diagnostics: SlideDiagnostic[] = [];
  deck.slideOrder.forEach((sid, index) => {
    const slide = deck.slidesById[sid];
    if (!slide) return;
    const solved = solveSlide(slide, index, deck, opts);
    slides.push(solved);
    solved.diagnostic.forEach((d) => diagnostics.push(d));
  });
  return {
    deckId: deck.deckId, title: deck.metadata.title, themeId: deck.themeId, density: deck.density, canvas,
    slides, diagnostics, overflow: slides.some((s) => s.overflow),
    titleFont: opts.fontFamily || theme.fontHeading, bodyFont: opts.bodyFamily || theme.fontBody,
  };
}

export async function solveDeckPrepared(deck: DeckIR, opts: SolveOptions = {}): Promise<DeckLayout> {
  if (opts.measurer) return solveDeck(deck, opts);
  const measurer = typeof document !== 'undefined' ? measurerForBrowser() : ESTIMATE_MEASURER;
  return solveDeck(deck, { ...opts, measurer });
}

export interface DeckInspect {
  ok: boolean;
  slides: number;
  overflowCount: number;
  diagnostics: Array<{ code: string; slide: number; zone?: string; severity: string; message: string; suggestion?: string; actualLines?: number; maximumLines?: number; estimatedExcessLines?: number }>;
}

export function inspectDeckLayout(layout: DeckLayout): DeckInspect {
  return {
    ok: !layout.overflow,
    slides: layout.slides.length,
    overflowCount: layout.slides.filter((s) => s.overflow).length,
    diagnostics: layout.diagnostics.slice(0, 40).map((d) => ({
      code: d.code, slide: d.slideIndex + 1, ...(d.zone ? { zone: d.zone } : {}), severity: d.severity,
      message: d.message, ...(d.suggestion ? { suggestion: d.suggestion } : {}),
      ...(d.actualLines !== undefined ? { actualLines: d.actualLines } : {}),
      ...(d.maximumLines !== undefined ? { maximumLines: d.maximumLines } : {}),
      ...(d.estimatedExcessLines !== undefined ? { estimatedExcessLines: d.estimatedExcessLines } : {}),
    })),
  };
}
