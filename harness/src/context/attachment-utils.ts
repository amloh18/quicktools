/* Pure helpers shared by the attachment pipeline and image tools (testable without DOM). */
import type { AttachmentManifestEntry } from '../types';

export type AttachmentKind = AttachmentManifestEntry['kind'];

export function kindFromFile(name: string, mime: string): AttachmentKind {
  const n = String(name || '').toLowerCase();
  const m = String(mime || '').toLowerCase();
  if (m === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (m.includes('csv') || n.endsWith('.csv')) return 'csv';
  if (n.endsWith('.xlsx') || n.endsWith('.xls') || m.includes('spreadsheet') || m.includes('excel')) return 'xlsx';
  if (m.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|heic)$/i.test(n)) return 'image';
  if (m.startsWith('text/') || /\.(txt|md|markdown|json|log|xml|html?|rtf)$/i.test(n)) return 'text';
  return 'other';
}

/** Split text into overlapping chunks of at most maxChars characters, preferring line breaks. */
export function chunkText(text: string, maxChars = 900, overlap = 120): string[] {
  const src = String(text || '').replace(/\r\n/g, '\n').replace(/\u000c/g, '\n').trim();
  if (!src) return [];
  if (src.length <= maxChars) return [src];
  const chunks: string[] = [];
  let start = 0;
  while (start < src.length) {
    let end = Math.min(src.length, start + maxChars);
    if (end < src.length) {
      const cut = src.lastIndexOf('\n', end);
      if (cut > start + maxChars * 0.55) end = cut;
      else {
        const space = src.lastIndexOf(' ', end);
        if (space > start + maxChars * 0.7) end = space;
      }
    }
    const piece = src.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= src.length) break;
    const next = Math.max(start + 1, end - overlap);
    // Avoid looping forever on very small chunks.
    start = next > start ? next : end;
  }
  return chunks;
}

export function parseAspect(aspect: string | undefined | null): number | null {
  const m = /^(\d{1,2}):(\d{1,2})$/.exec(String(aspect || '').trim());
  if (!m) return null;
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (!w || !h) return null;
  return w / h;
}

/** Center-crop rectangle (in pixels) for the requested aspect ratio. */
export function aspectCropRect(width: number, height: number, aspect: string | number): { x: number; y: number; w: number; h: number } {
  const ratio = typeof aspect === 'number' ? aspect : parseAspect(aspect);
  if (!ratio || ratio <= 0 || width <= 0 || height <= 0) return { x: 0, y: 0, w: width, h: height };
  const current = width / height;
  if (current > ratio) {
    const w = Math.round(height * ratio);
    return { x: Math.round((width - w) / 2), y: 0, w, h: height };
  }
  const h = Math.round(width / ratio);
  return { x: 0, y: Math.round((height - h) / 2), w: width, h };
}

/** Fit within a box while keeping aspect ratio. Both 0/undefined → keep size. */
export function fitDimensions(width: number, height: number, maxWidth?: number, maxHeight?: number, allowUpscale = true): { width: number; height: number } {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const mw = maxWidth && maxWidth > 0 ? maxWidth : 0;
  const mh = maxHeight && maxHeight > 0 ? maxHeight : 0;
  if (!mw && !mh) return { width: w, height: h };
  const scale = Math.min(mw ? mw / w : Infinity, mh ? mh / h : Infinity);
  if (!Number.isFinite(scale) || scale <= 0) return { width: w, height: h };
  if (scale > 1 && !allowUpscale) return { width: w, height: h };
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

/** Turn tabular rows into BM25-friendly chunks (each chunk holds several rows with headers). */
export function rowsToChunks(headers: string[], rows: string[][], rowsPerChunk = 8): string[] {
  const cleanHeaders = headers.map((h, i) => String(h || `Column ${i + 1}`).trim());
  const chunks: string[] = [];
  for (let i = 0; i < rows.length; i += rowsPerChunk) {
    const slice = rows.slice(i, i + rowsPerChunk);
    const lines = slice.map((r, j) => {
      const pairs = cleanHeaders.map((h, k) => `${h}: ${String(r[k] == null ? '' : r[k])}`).filter((p) => !p.endsWith(': '));
      return `Row ${i + j + 1} — ${pairs.join(', ')}`;
    });
    chunks.push(lines.join('\n'));
  }
  if (!rows.length) chunks.push(`Headers: ${cleanHeaders.join(', ')} (no data rows)`);
  return chunks;
}

export function formatBytes(bytes: number): string {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
  return `${(n / 1073741824).toFixed(2)} GB`;
}
