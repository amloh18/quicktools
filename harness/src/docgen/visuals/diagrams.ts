/* Deterministic diagram geometry + SVG rendering (no model coordinates). */
import type { DiagramSpec } from '../core/ir';
import type { DocumentTheme } from '../design/theme';
import { getDocumentTheme } from '../design/theme';
import { escapeHtml } from '../../util/misc';
import { estimateTextWidth } from '../engines/document/measure';

export interface DiagramBox {
  id: string;
  label: string;
  detail?: string;
  x: number; y: number; w: number; h: number;
  shape: 'rect' | 'ellipse' | 'diamond' | 'trapezoid';
}

export interface DiagramGeometry {
  type: DiagramSpec['type'];
  width: number;
  height: number;
  boxes: DiagramBox[];
  connectors: Array<{ from: number; to: number; points: Array<{ x: number; y: number }>; arrow: boolean }>;
  overlaps: Array<[number, number]>;
  truncated: boolean;
}

function boxesOverlap(a: DiagramBox, b: DiagramBox): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function layoutDiagram(spec: DiagramSpec, width = 640, height = 360): DiagramGeometry {
  const nodes = spec.nodes.slice(0, 24);
  const pad = 14;
  const boxes: DiagramBox[] = [];
  const connectors: DiagramGeometry['connectors'] = [];
  const w = Math.max(160, width);
  const h = Math.max(120, height);
  const n = nodes.length || 1;
  const base = (i: number, x: number, y: number, bw: number, bh: number, shape: DiagramBox['shape'] = 'rect'): DiagramBox => ({
    id: nodes[i]?.id || `node_${i + 1}`, label: nodes[i]?.label || '', ...(nodes[i]?.detail ? { detail: nodes[i]!.detail } : {}), x, y, w: bw, h: bh, shape,
  });
  switch (spec.type) {
    case 'process': {
      const gap = 18;
      const cols = Math.min(n, 4);
      const rows = Math.ceil(n / cols);
      const bw = (w - pad * 2 - gap * (cols - 1)) / cols;
      const bh = Math.min(84, (h - pad * 2 - gap * (rows - 1)) / rows);
      for (let i = 0; i < n; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = pad + col * (bw + gap);
        const y = pad + row * (bh + gap) + Math.max(0, (h - pad * 2 - rows * bh - (rows - 1) * gap) / 2);
        boxes.push(base(i, x, y, bw, bh));
        if (i > 0) connectors.push({ from: i - 1, to: i, points: [], arrow: true });
      }
      break;
    }
    case 'funnel': {
      const gap = 8;
      const bh = Math.min(62, (h - pad * 2 - gap * (n - 1)) / n);
      const totalH = n * bh + (n - 1) * gap;
      const topY = (h - totalH) / 2;
      for (let i = 0; i < n; i++) {
        const ratio = 1 - (i / Math.max(1, n)) * 0.62;
        const bw = Math.max(60, (w - pad * 2) * ratio);
        boxes.push(base(i, (w - bw) / 2, topY + i * (bh + gap), bw, bh, 'trapezoid'));
      }
      break;
    }
    case 'cycle': {
      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.max(30, Math.min(w, h) / 2 - 54);
      const bw = Math.min(150, Math.max(74, (2 * Math.PI * radius) / n * 0.82));
      const bh = 46;
      for (let i = 0; i < n; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI * 2) / n;
        boxes.push(base(i, cx + Math.cos(angle) * radius - bw / 2, cy + Math.sin(angle) * radius - bh / 2, bw, bh, 'ellipse'));
        connectors.push({ from: i, to: (i + 1) % n, points: [], arrow: true });
      }
      break;
    }
    case 'hierarchy': {
      const levels: number[][] = [];
      let start = 0;
      let count = 1;
      while (start < n) {
        const end = Math.min(n, start + count);
        levels.push(Array.from({ length: end - start }, (_, i) => start + i));
        start = end;
        count *= 2;
      }
      const levelH = (h - pad * 2) / Math.max(1, levels.length);
      const bh = Math.min(54, levelH - 18);
      levels.forEach((level, li) => {
        const bw = Math.min(140, (w - pad * 2 - 12 * Math.max(0, level.length - 1)) / Math.max(1, level.length));
        const total = level.length * bw + (level.length - 1) * 12;
        level.forEach((nodeIdx, ni) => {
          boxes.push(base(nodeIdx, (w - total) / 2 + ni * (bw + 12), pad + li * levelH + Math.max(0, (levelH - bh) / 2), bw, bh));
          if (li > 0) {
            const parent = levels[li - 1]![Math.min(levels[li - 1]!.length - 1, Math.floor(ni / 2))]!;
            connectors.push({ from: parent, to: nodeIdx, points: [], arrow: false });
          }
        });
      });
      break;
    }
    case 'quadrant': {
      const cells = [[pad, pad], [w / 2 + 6, pad], [pad, h / 2 + 6], [w / 2 + 6, h / 2 + 6]];
      const bw = (w - pad * 2 - 12) / 2 - 10;
      const bh = (h - pad * 2 - 12) / 2 - 10;
      for (let i = 0; i < n; i++) {
        const q = Math.floor(i / Math.ceil(n / 4));
        const within = i % Math.ceil(n / 4);
        const cell = cells[Math.min(3, q)]!;
        const offset = Math.min(within, 2);
        boxes.push(base(i, cell[0]! + 5 + offset * 8, cell[1]! + 5 + offset * 8, Math.max(48, bw - offset * 16), Math.max(34, bh - offset * 16)));
      }
      break;
    }
    case 'timeline': {
      const colW = Math.min(210, (w - pad * 2 - 26) / Math.max(1, Math.ceil(n / 2)));
      const rowH = (h - pad * 2) / Math.max(1, Math.ceil(n / 2));
      const bh = Math.min(62, rowH - 16);
      for (let i = 0; i < n; i++) {
        const row = Math.floor(i / 2);
        const right = i % 2 === 1;
        const bw = Math.max(70, colW - 10);
        const x = right ? w - pad - bw : pad;
        boxes.push(base(i, x, pad + row * rowH + Math.max(0, (rowH - bh) / 2), bw, bh));
        if (i > 0) connectors.push({ from: i - 1, to: i, points: [], arrow: true });
      }
      break;
    }
    case 'hub_spoke': {
      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.max(36, Math.min(w, h) / 2 - 54);
      const hubW = Math.min(140, w * 0.26);
      const hubH = Math.min(64, h * 0.22);
      if (n > 0) boxes.push(base(0, cx - hubW / 2, cy - hubH / 2, hubW, hubH, 'ellipse'));
      const outer = n - 1;
      const bw = Math.min(120, Math.max(58, (2 * Math.PI * radius) / Math.max(1, outer) * 0.75));
      const bh = 40;
      for (let i = 1; i < n; i++) {
        const angle = -Math.PI / 2 + ((i - 1) * Math.PI * 2) / Math.max(1, outer);
        boxes.push(base(i, cx + Math.cos(angle) * radius - bw / 2, cy + Math.sin(angle) * radius - bh / 2, bw, bh));
        connectors.push({ from: 0, to: i, points: [], arrow: false });
      }
      break;
    }
  }
  const overlaps: Array<[number, number]> = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      if (boxesOverlap(boxes[i]!, boxes[j]!)) overlaps.push([i, j]);
    }
  }
  return { type: spec.type, width: w, height: h, boxes, connectors, overlaps, truncated: spec.nodes.length > 24 };
}

export function validateDiagramSpec(spec: DiagramSpec | undefined | null): { ok: boolean; issues: string[] } {
  const issues: string[] = [];
  if (!spec) return { ok: false, issues: ['Diagram data is required.'] };
  if (!['process', 'funnel', 'cycle', 'hierarchy', 'quadrant', 'timeline', 'hub_spoke'].includes(spec.type)) issues.push(`Unsupported diagram type "${spec.type}".`);
  if (!Array.isArray(spec.nodes) || !spec.nodes.length) issues.push('Diagram needs at least one node.');
  else if (spec.nodes.some((n) => !n || typeof n.label !== 'string' || !n.label.trim())) issues.push('Every diagram node needs a non-empty label.');
  if (spec.nodes && spec.nodes.length > 24) issues.push('Diagrams support at most 24 nodes.');
  if (spec.type === 'hub_spoke' && spec.nodes && spec.nodes.length < 2) issues.push('A hub-and-spoke diagram needs a hub and at least one spoke.');
  return { ok: issues.length === 0, issues };
}

function wrapLabel(label: string, maxWidth: number, fontSize: number): string[] {
  const words = label.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (estimateTextWidth(next, fontSize) > maxWidth && cur) { lines.push(cur); cur = word; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}

function shapePath(box: DiagramBox): string {
  const { x, y, w, h } = box;
  if (box.shape === 'ellipse') {
    const rx = w / 2, ry = h / 2;
    return `<ellipse cx="${(x + rx).toFixed(1)}" cy="${(y + ry).toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}"`;
  }
  if (box.shape === 'diamond') {
    return `<polygon points="${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}"`;
  }
  if (box.shape === 'trapezoid') {
    const inset = Math.min(w * 0.16, 28);
    return `<polygon points="${x + inset},${y} ${x + w - inset},${y} ${x + w},${y + h} ${x},${y + h}"`;
  }
  return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="7"`;
}

export function renderDiagramSvg(spec: DiagramSpec, opts: { width?: number; height?: number; theme?: DocumentTheme } = {}): string {
  const valid = validateDiagramSpec(spec);
  if (!valid.ok) {
    return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Diagram unavailable" viewBox="0 0 400 80"><rect width="400" height="80" rx="6" fill="#f7f6f2" stroke="#d9d5ca"/><text x="200" y="45" text-anchor="middle" font-size="12" fill="#5c584f">Diagram data is invalid: ${escapeHtml(valid.issues[0] || '')}</text></svg>`;
  }
  const theme = opts.theme || getDocumentTheme('classic');
  const geo = layoutDiagram(spec, opts.width || 640, opts.height || 360);
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(spec.title || `${spec.type} diagram`)}" viewBox="0 0 ${geo.width} ${geo.height}" width="${geo.width}" height="${geo.height}" font-family="Arial, Helvetica, sans-serif">`);
  parts.push(`<rect width="${geo.width}" height="${geo.height}" fill="${theme.background}"/>`);
  if (spec.type === 'quadrant') {
    parts.push(`<line x1="${geo.width / 2}" y1="14" x2="${geo.width / 2}" y2="${geo.height - 14}" stroke="${theme.border}" stroke-width="1"/>`);
    parts.push(`<line x1="14" y1="${geo.height / 2}" x2="${geo.width - 14}" y2="${geo.height / 2}" stroke="${theme.border}" stroke-width="1"/>`);
  }
  geo.connectors.forEach((c) => {
    const a = geo.boxes[c.from];
    const b = geo.boxes[c.to];
    if (!a || !b) return;
    const ax = a.x + a.w / 2, ay = a.y + a.h / 2;
    const bx = b.x + b.w / 2, by = b.y + b.h / 2;
    const sx = c.from === 0 && spec.type === 'hub_spoke' ? ax : ax + Math.sign(bx - ax) * (a.w / 2);
    const sy = c.from === 0 && spec.type === 'hub_spoke' ? ay : ay + Math.sign(by - ay) * (a.h / 2);
    const ex = bx - Math.sign(bx - sx) * (b.w / 2);
    const ey = by - Math.sign(by - sy) * (b.h / 2);
    const startX = spec.type === 'hub_spoke' ? ax + Math.sign(ex - ax) * (a.w / 2) : sx;
    const startY = spec.type === 'hub_spoke' ? ay + Math.sign(ey - ay) * (a.h / 2) : sy;
    parts.push(`<line x1="${startX.toFixed(1)}" y1="${startY.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${theme.muted}" stroke-width="1.6" marker-end="url(#dg-arrow)"/>`);
  });
  parts.push(`<defs><marker id="dg-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="${theme.muted}"/></marker></defs>`);
  geo.boxes.forEach((box, i) => {
    const fill = i === 0 ? theme.accent : theme.surface;
    const textFill = i === 0 ? theme.accentText : theme.text;
    const fontSize = Math.max(9, Math.min(13, Math.min(box.w / 12, box.h / 3.2)));
    parts.push(`${shapePath(box)} fill="${fill}" stroke="${i === 0 ? theme.accent : theme.border}" stroke-width="1.2"/>`);
    const lines = wrapLabel(box.label, Math.max(30, box.w - 12), fontSize);
    const totalH = lines.length * fontSize * 1.2;
    const startY = box.y + (box.h - totalH) / 2 + fontSize;
    lines.forEach((line, li) => {
      parts.push(`<text x="${(box.x + box.w / 2).toFixed(1)}" y="${(startY + li * fontSize * 1.2).toFixed(1)}" text-anchor="middle" font-size="${fontSize.toFixed(1)}" fill="${textFill}">${escapeHtml(line)}</text>`);
    });
  });
  if (spec.title) parts.push(`<text x="${geo.width / 2}" y="12" text-anchor="middle" font-size="11" font-weight="700" fill="${theme.text}">${escapeHtml(spec.title)}</text>`);
  parts.push('</svg>');
  return parts.join('');
}
