/* Deterministic chart validation and SVG rendering. The model supplies data only. */
import type { ChartSpec } from '../core/ir';
import type { DocumentTheme } from '../design/theme';
import { getDocumentTheme } from '../design/theme';
import { escapeHtml } from '../../util/misc';
import { estimateTextWidth } from '../engines/document/measure';

export interface ChartIssue { code: string; message: string }

export function validateChartSpec(spec: ChartSpec | undefined | null): { ok: boolean; issues: ChartIssue[]; normalized?: ChartSpec } {
  const issues: ChartIssue[] = [];
  if (!spec || typeof spec !== 'object') return { ok: false, issues: [{ code: 'CHART_MISSING', message: 'Chart data is required.' }] };
  if (!['bar', 'line', 'pie', 'donut', 'area'].includes(spec.type)) issues.push({ code: 'CHART_TYPE', message: `Unsupported chart type "${spec.type}".` });
  if (!Array.isArray(spec.labels) || !spec.labels.length) issues.push({ code: 'CHART_LABELS', message: 'Chart needs at least one label.' });
  if (!Array.isArray(spec.series) || !spec.series.length) issues.push({ code: 'CHART_SERIES', message: 'Chart needs at least one series.' });
  const labels = Array.isArray(spec.labels) ? spec.labels.map((l) => String(l ?? '').trim()) : [];
  if (labels.some((l) => !l)) issues.push({ code: 'CHART_EMPTY_LABEL', message: 'Chart labels must not be empty.' });
  const series = Array.isArray(spec.series) ? spec.series : [];
  for (const s of series) {
    if (!s || typeof s.name !== 'string') { issues.push({ code: 'CHART_SERIES_NAME', message: 'Each series needs a name.' }); continue; }
    if (!Array.isArray(s.values)) { issues.push({ code: 'CHART_VALUES', message: `Series "${s.name}" needs numeric values.` }); continue; }
    if (s.values.length !== labels.length) issues.push({ code: 'CHART_LENGTH_MISMATCH', message: `Series "${s.name}" has ${s.values.length} values for ${labels.length} labels.` });
    if (s.values.some((v) => typeof v !== 'number' || !Number.isFinite(v))) issues.push({ code: 'CHART_BAD_VALUE', message: `Series "${s.name}" contains a non-finite value.` });
  }
  if (spec.type === 'pie' || spec.type === 'donut') {
    if (series.length > 1) issues.push({ code: 'CHART_PIE_SERIES', message: 'Pie and donut charts accept one series.' });
    if (series[0] && series[0].values.some((v) => typeof v === 'number' && v < 0)) issues.push({ code: 'CHART_NEGATIVE_PIE', message: 'Pie and donut values must be zero or positive.' });
    const vals = series[0] && Array.isArray(series[0].values) ? series[0].values : [];
    if (vals.length && vals.every((v) => typeof v === 'number' && v === 0)) issues.push({ code: 'CHART_EMPTY_DATA', message: 'Pie and donut charts need at least one value greater than zero.' });
  }
  if (spec.type === 'bar' && labels.length > 12) issues.push({ code: 'CHART_LABEL_DENSITY', message: 'Many bar labels may overlap; consider fewer categories or a line chart.' });
  if (issues.some((i) => i.code !== 'CHART_LABEL_DENSITY')) return { ok: false, issues };
  const normalized: ChartSpec = {
    type: spec.type, labels, series: series.map((s) => ({ name: s.name, values: s.values.slice() })),
    ...(spec.units ? { units: spec.units } : {}), ...(spec.source ? { source: spec.source } : {}),
    ...(spec.highlightIndex !== undefined ? { highlightIndex: spec.highlightIndex } : {}),
  };
  return { ok: true, issues, normalized };
}

function niceMax(max: number): number {
  if (max <= 0) return 1;
  const exp = Math.floor(Math.log10(max));
  const base = Math.pow(10, exp);
  const n = max / base;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * base;
}

function fmt(v: number): string {
  if (Math.abs(v) >= 1e6) return `${Math.round(v / 1e5) / 10}M`;
  if (Math.abs(v) >= 1e4) return `${Math.round(v / 1e2) / 10}k`;
  if (Number.isInteger(v)) return String(v);
  return (Math.round(v * 100) / 100).toString();
}

export interface ChartRenderOptions {
  width?: number;
  height?: number;
  theme?: DocumentTheme;
  title?: string;
}

export interface ChartGeometry {
  kind: ChartSpec['type'];
  plot: { x: number; y: number; width: number; height: number };
  bars?: Array<{ x: number; y: number; width: number; height: number; seriesIndex: number; labelIndex: number }>;
  points?: Array<{ x: number; y: number; seriesIndex: number; labelIndex: number }>;
  slices?: Array<{ label: string; value: number; startAngle: number; endAngle: number; path: string }>;
  ticks: Array<{ value: number; y: number; label: string }>;
  legend: Array<{ name: string; color: string }>;
}

export function layoutChart(spec: ChartSpec, width: number, height: number, theme: DocumentTheme = getDocumentTheme('classic')): ChartGeometry {
  const pad = { left: 46, right: 16, top: 16, bottom: 34 };
  const plot = { x: pad.left, y: pad.top, width: Math.max(10, width - pad.left - pad.right), height: Math.max(10, height - pad.top - pad.bottom) };
  const colors = theme.chart;
  const legend = spec.series.map((s, i) => ({ name: s.name, color: colors[i % colors.length]! }));
  if (spec.type === 'pie' || spec.type === 'donut') {
    const values = spec.series[0]?.values || [];
    const total = values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const cx = width / 2;
    const cy = height / 2;
    const r = Math.max(8, Math.min(width, height) / 2 - 10);
    const inner = spec.type === 'donut' ? r * 0.58 : 0;
    let angle = -Math.PI / 2;
    const slices: ChartGeometry['slices'] = [];
    values.forEach((v, i) => {
      const frac = Math.max(0, v) / total;
      const next = angle + frac * Math.PI * 2;
      const large = next - angle > Math.PI ? 1 : 0;
      const x1 = cx + Math.cos(angle) * r;
      const y1 = cy + Math.sin(angle) * r;
      const x2 = cx + Math.cos(next) * r;
      const y2 = cy + Math.sin(next) * r;
      let path: string;
      if (inner > 0) {
        const ix1 = cx + Math.cos(next) * inner;
        const iy1 = cy + Math.sin(next) * inner;
        const ix2 = cx + Math.cos(angle) * inner;
        const iy2 = cy + Math.sin(angle) * inner;
        path = `M${x1.toFixed(2)} ${y1.toFixed(2)} A${r.toFixed(2)} ${r.toFixed(2)} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} L${ix1.toFixed(2)} ${iy1.toFixed(2)} A${inner.toFixed(2)} ${inner.toFixed(2)} 0 ${large} 0 ${ix2.toFixed(2)} ${iy2.toFixed(2)} Z`;
      } else {
        path = `M${cx.toFixed(2)} ${cy.toFixed(2)} L${x1.toFixed(2)} ${y1.toFixed(2)} A${r.toFixed(2)} ${r.toFixed(2)} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
      }
      slices.push({ label: spec.labels[i] || String(i + 1), value: v, startAngle: angle, endAngle: next, path });
      angle = next;
    });
    return { kind: spec.type, plot, slices, ticks: [], legend };
  }
  const maxVal = Math.max(0, ...spec.series.flatMap((s) => s.values));
  const minVal = Math.min(0, ...spec.series.flatMap((s) => s.values));
  const top = niceMax(maxVal || 1);
  const bottom = minVal < 0 ? -niceMax(-minVal) : 0;
  const span = top - bottom || 1;
  const yFor = (v: number): number => plot.y + plot.height - ((v - bottom) / span) * plot.height;
  const ticks: ChartGeometry['ticks'] = [];
  for (let i = 0; i <= 4; i++) {
    const value = bottom + (span * i) / 4;
    ticks.push({ value, y: yFor(value), label: fmt(value) });
  }
  if (spec.type === 'bar') {
    const groupCount = Math.max(1, spec.labels.length);
    const groupW = plot.width / groupCount;
    const barW = Math.max(2, (groupW * 0.7) / Math.max(1, spec.series.length));
    const bars: NonNullable<ChartGeometry['bars']> = [];
    spec.series.forEach((s, si) => {
      s.values.forEach((v, li) => {
        const x = plot.x + li * groupW + groupW * 0.15 + si * barW;
        const y = yFor(Math.max(0, v));
        const baseY = yFor(0);
        bars.push({ x, y, width: Math.max(1, barW - 1), height: Math.max(1, Math.abs(baseY - y)), seriesIndex: si, labelIndex: li });
      });
    });
    return { kind: spec.type, plot, bars, ticks, legend };
  }
  const points: NonNullable<ChartGeometry['points']> = [];
  const groupCount = Math.max(1, spec.labels.length);
  const stepX = groupCount > 1 ? plot.width / (groupCount - 1) : 0;
  spec.series.forEach((s, si) => {
    s.values.forEach((v, li) => {
      points.push({ x: plot.x + (groupCount > 1 ? li * stepX : plot.width / 2), y: yFor(v), seriesIndex: si, labelIndex: li });
    });
  });
  return { kind: spec.type, plot, points, ticks, legend };
}

export function renderChartSvg(input: ChartSpec, opts: ChartRenderOptions = {}): string {
  const valid = validateChartSpec(input);
  if (!valid.ok || !valid.normalized) {
    return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Chart unavailable" viewBox="0 0 400 80"><rect width="400" height="80" rx="6" fill="#f7f6f2" stroke="#d9d5ca"/><text x="200" y="45" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#5c584f">Chart data is invalid: ${escapeHtml(valid.issues[0]?.message || '')}</text></svg>`;
  }
  const spec = valid.normalized;
  const theme = opts.theme || getDocumentTheme('classic');
  const width = opts.width || 640;
  const height = opts.height || 360;
  const geo = layoutChart(spec, width, height, theme);
  const colors = theme.chart;
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(opts.title || `${spec.type} chart`)}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="Arial, Helvetica, sans-serif">`);
  parts.push(`<rect width="${width}" height="${height}" fill="${theme.background}"/>`);
  if (spec.type === 'pie' || spec.type === 'donut') {
    const total = (spec.series[0]?.values || []).reduce((a, b) => a + Math.max(0, b), 0) || 1;
    (geo.slices || []).forEach((s, i) => {
      const fill = spec.highlightIndex === i ? theme.accent : colors[i % colors.length]!;
      parts.push(`<path d="${s.path}" fill="${fill}" stroke="${theme.background}" stroke-width="1.5"/>`);
    });
    (geo.slices || []).forEach((s, i) => {
      if (!s.value) return;
      const mid = (s.startAngle + s.endAngle) / 2;
      const r = Math.min(width, height) * 0.34;
      const lx = width / 2 + Math.cos(mid) * r;
      const ly = height / 2 + Math.sin(mid) * r;
      const pct = Math.round((s.value / total) * 100);
      parts.push(`<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="11" fill="#ffffff">${escapeHtml(`${pct}%`)}</text>`);
    });
    const legendY = height - 24;
    let lx = 16;
    spec.labels.forEach((label, i) => {
      parts.push(`<rect x="${lx}" y="${legendY - 9}" width="9" height="9" rx="2" fill="${colors[i % colors.length]}"/>`);
      parts.push(`<text x="${lx + 13}" y="${legendY}" font-size="10" fill="${theme.muted}">${escapeHtml(label)}</text>`);
      lx += 13 + estimateTextWidth(label, 10) + 14;
    });
    parts.push('</svg>');
    return parts.join('');
  }
  // Axes and ticks.
  geo.ticks.forEach((t) => {
    parts.push(`<line x1="${geo.plot.x}" y1="${t.y.toFixed(1)}" x2="${geo.plot.x + geo.plot.width}" y2="${t.y.toFixed(1)}" stroke="${theme.border}" stroke-width="${t.value === 0 ? 1.2 : 0.6}"/>`);
    parts.push(`<text x="${geo.plot.x - 6}" y="${(t.y + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="${theme.muted}">${escapeHtml(t.label)}</text>`);
  });
  const groupCount = Math.max(1, spec.labels.length);
  const groupW = geo.plot.width / groupCount;
  spec.labels.forEach((label, i) => {
    const x = spec.type === 'bar' ? geo.plot.x + i * groupW + groupW / 2 : geo.plot.x + (groupCount > 1 ? i * (geo.plot.width / (groupCount - 1)) : geo.plot.width / 2);
    parts.push(`<text x="${x.toFixed(1)}" y="${geo.plot.y + geo.plot.height + 16}" text-anchor="middle" font-size="9" fill="${theme.muted}">${escapeHtml(label.length > 14 ? `${label.slice(0, 13)}…` : label)}</text>`);
  });
  if (spec.type === 'bar') {
    (geo.bars || []).forEach((b) => {
      const fill = b.seriesIndex === (spec.highlightIndex ?? -1) || b.labelIndex === spec.highlightIndex
        ? theme.accent
        : colors[b.seriesIndex % colors.length]!;
      parts.push(`<rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.width.toFixed(1)}" height="${b.height.toFixed(1)}" rx="1.5" fill="${fill}"/>`);
    });
  } else {
    spec.series.forEach((s, si) => {
      const pts = (geo.points || []).filter((p) => p.seriesIndex === si);
      const color = colors[si % colors.length]!;
      if (spec.type === 'area' && pts.length) {
        const base = geo.plot.y + geo.plot.height;
        const d = `M${pts[0]!.x.toFixed(1)} ${base.toFixed(1)} ` + pts.map((p) => `L${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ` L${pts[pts.length - 1]!.x.toFixed(1)} ${base.toFixed(1)} Z`;
        parts.push(`<path d="${d}" fill="${color}" fill-opacity="0.18" stroke="none"/>`);
      }
      if (pts.length) {
        parts.push(`<polyline points="${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round"/>`);
        pts.forEach((p) => parts.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.6" fill="${color}"/>`));
      }
    });
  }
  // Legend when there are multiple series.
  if (spec.series.length > 1) {
    let lx = geo.plot.x;
    geo.legend.forEach((l) => {
      parts.push(`<rect x="${lx}" y="4" width="8" height="8" rx="2" fill="${l.color}"/>`);
      parts.push(`<text x="${lx + 12}" y="12" font-size="9" fill="${theme.muted}">${escapeHtml(l.name)}</text>`);
      lx += 12 + estimateTextWidth(l.name, 9) + 14;
    });
  }
  parts.push('</svg>');
  return parts.join('');
}
