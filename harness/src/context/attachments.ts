/* Attachment ingestion pipeline (runs in the browser, all local):
   - PDF: text extraction first, OCR fallback only for pages with no text layer.
   - CSV / XLSX: headers, row count, first rows into the manifest; rows kept for deterministic tools.
   - TXT / MD / JSON: plain text chunks.
   - Images: dimensions + metadata; passed to Image Studio tools.
   Every record is stored with indexed chunks (by page for PDFs) for BM25 retrieval. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { AttachmentChunk, AttachmentManifestEntry, AttachmentRecord } from '../types';
import { chunkText, kindFromFile, rowsToChunks } from './attachment-utils';
import { parseCsvRows } from './csv';
import { newId } from '../util/misc';
import { getPdfEngine } from '../tools/legacy';

const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
const XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
const MAX_OCR_PAGES = 12;

export interface IngestProgress {
  stage: string;
  percent?: number;
}

export interface IngestOptions {
  signal?: AbortSignal;
  onProgress?: (p: IngestProgress) => void;
}

/* ------------------------------ lazy libraries ------------------------------ */

const scriptPromises = new Map<string, Promise<void>>();

function loadScript(src: string): Promise<void> {
  const existing = scriptPromises.get(src);
  if (existing) return existing;
  const promise = new Promise<void>((resolve, reject) => {
    if (typeof document === 'undefined') { reject(new Error('No DOM available')); return; }
    const found = document.querySelector(`script[src="${src}"]`) as HTMLScriptElement | null;
    if (found && (found.dataset.qtLoaded === '1')) { resolve(); return; }
    const el = document.createElement('script');
    el.src = src;
    el.async = true;
    el.onload = () => { el.dataset.qtLoaded = '1'; resolve(); };
    el.onerror = () => { scriptPromises.delete(src); reject(new Error(`Could not load ${src}`)); };
    document.head.appendChild(el);
  });
  scriptPromises.set(src, promise);
  return promise;
}

let ocrWorker: any = null;
let ocrWorkerPromise: Promise<any> | null = null;

async function getOcrWorker(): Promise<any> {
  if (ocrWorker) return ocrWorker;
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = (async () => {
      await loadScript(TESSERACT_URL);
      const Tesseract = (window as unknown as { Tesseract?: any }).Tesseract;
      if (!Tesseract || typeof Tesseract.createWorker !== 'function') throw new Error('The OCR library is not available.');
      // createWorker(lang, oem, options) in Tesseract.js v5 (loads about 5 MB on first use).
      const worker = await Tesseract.createWorker('eng', 1);
      ocrWorker = worker;
      return worker;
    })().catch((err) => {
      ocrWorkerPromise = null;
      throw err;
    });
  }
  return ocrWorkerPromise;
}

export async function terminateOcrWorker(): Promise<void> {
  const worker = ocrWorker;
  ocrWorker = null;
  ocrWorkerPromise = null;
  if (worker && typeof worker.terminate === 'function') {
    try { await worker.terminate(); } catch { /* ignore */ }
  }
}

function abortError(): Error {
  const err = new Error('Cancelled');
  err.name = 'AbortError';
  return err;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal && signal.aborted) throw abortError();
}

/* -------------------------------- PDF -------------------------------- */

async function ingestPdf(file: File, manifest: AttachmentManifestEntry, opts: IngestOptions): Promise<AttachmentRecord> {
  const engine = getPdfEngine();
  if (!engine) {
    manifest.error = 'The PDF engine is not loaded yet. Open PDF Studio once, then attach the file again.';
    return { manifest, chunks: [], file };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  opts.onProgress?.({ stage: `Reading ${file.name}…` });
  const reader = await engine.openReader(bytes);
  const pages = Number(reader.numPages) || 0;
  manifest.pages = pages;
  if (pages > 0 && typeof engine.renderPage === 'function') {
    try {
      const { canvas } = await engine.renderPage(reader, 1, 0.35);
      try {
        manifest.thumbUrl = squareThumbFromSource(canvas, canvas.width, canvas.height);
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    } catch {
      /* Page 1 thumbnail is optional; fall back to file-type tile */
    }
  }
  const chunks: AttachmentChunk[] = [];
  const ocrPages: number[] = [];
  let fullText = '';
  try {
    for (let page = 1; page <= pages; page++) {
      throwIfAborted(opts.signal);
      let text = '';
      try { text = String((await engine.textOf(reader, page)) || '').replace(/\u000c/g, '').trim(); } catch { text = ''; }
      if (text.length < 20 && ocrPages.length < MAX_OCR_PAGES) {
        // OCR fallback only for scanned / image-only pages.
        opts.onProgress?.({ stage: `OCR on page ${page} of ${file.name}…`, percent: pages ? Math.round((page / pages) * 100) : undefined });
        try {
          const { canvas } = await engine.renderPage(reader, page, 1.7);
          try {
            const worker = await getOcrWorker();
            const result = await worker.recognize(canvas);
            const ocrText = String((result && result.data && result.data.text) || '').trim();
            if (ocrText) { text = ocrText; ocrPages.push(page); }
          } finally {
            canvas.width = 0;
            canvas.height = 0;
          }
        } catch {
          /* OCR is optional; keep whatever text we have */
        }
      }
      if (text) {
        fullText += `${page > 1 ? '\n\n' : ''}${text}`;
        chunkText(text, 900, 100).forEach((piece, idx) => {
          chunks.push({ attachmentId: manifest.id, source: manifest.name, page, text: piece, tokens: undefined });
          void idx;
        });
      }
      opts.onProgress?.({ stage: `Indexed page ${page} of ${pages}…`, percent: pages ? Math.round((page / pages) * 100) : undefined });
    }
  } finally {
    try { if (typeof reader.destroy === 'function') await reader.destroy(); } catch { /* ignore */ }
  }
  if (ocrPages.length) manifest.ocrPages = ocrPages;
  if (!fullText) manifest.error = 'No text layer was found and OCR returned nothing. The PDF may be blank, protected or an unsupported scan.';
  else if (pages > ocrPages.length && ocrPages.length >= MAX_OCR_PAGES) manifest.error = `OCR stopped after ${MAX_OCR_PAGES} image-only pages.`;
  return { manifest, chunks, text: fullText, file };
}

/* ------------------------------ CSV / XLSX ------------------------------ */

async function parseSpreadsheet(file: File, kind: 'csv' | 'xlsx'): Promise<string[][]> {
  if (kind === 'csv') {
    const text = await file.text();
    return parseCsvRows(text, 5000);
  }
  await loadScript(XLSX_URL);
  const XLSX = (window as unknown as { XLSX?: any }).XLSX;
  if (!XLSX) throw new Error('The spreadsheet reader is not available.');
  const book = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
  const sheetName = book.SheetNames && book.SheetNames[0];
  if (!sheetName) throw new Error('The workbook has no sheets.');
  const sheet = book.Sheets[sheetName];
  const json = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' }) as unknown[][];
  return json.map((row) => (Array.isArray(row) ? row.map((c) => String(c == null ? '' : c)) : []));
}

async function ingestTable(file: File, manifest: AttachmentManifestEntry, kind: 'csv' | 'xlsx'): Promise<AttachmentRecord> {
  optsProgress(manifest, `Parsing ${file.name}…`);
  let table: string[][];
  try {
    table = await parseSpreadsheet(file, kind);
  } catch (err) {
    manifest.error = String((err as Error)?.message || err || 'The file could not be parsed.');
    return { manifest, chunks: [], file };
  }
  const rows = table.filter((r) => Array.isArray(r) && r.some((c) => String(c || '').trim()));
  if (!rows.length) {
    manifest.error = 'The file has no rows.';
    return { manifest, chunks: [], rows: [], file };
  }
  const headers = rows[0]!.map((h, i) => String(h || '').trim() || `Column ${i + 1}`);
  const dataRows = rows.slice(1).map((r) => headers.map((_, i) => String(r[i] == null ? '' : r[i])));
  manifest.columns = headers.slice(0, 40);
  manifest.rows = dataRows.length;
  const chunks: AttachmentChunk[] = rowsToChunks(headers, dataRows, 8).map((text) => ({
    attachmentId: manifest.id,
    source: manifest.name,
    text,
  }));
  const text = [headers, ...dataRows].map((r) => r.join(',')).join('\n');
  optsProgress(manifest, `Parsed ${dataRows.length} rows from ${file.name}`);
  return { manifest, chunks, text, rows: [headers, ...dataRows], file };
}

let progressSink: ((stage: string) => void) | null = null;
function optsProgress(_manifest: AttachmentManifestEntry, stage: string): void {
  try { progressSink?.(stage); } catch { /* ignore */ }
}

/* -------------------------------- Images -------------------------------- */

function squareThumbFromSource(source: CanvasImageSource, width: number, height: number): string | undefined {
  if (typeof document === 'undefined' || !width || !height) return undefined;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  const cropSide = Math.min(width, height);
  const sx = Math.max(0, (width - cropSide) / 2);
  const sy = Math.max(0, (height - cropSide) / 2);
  ctx.drawImage(source, sx, sy, cropSide, cropSide, 0, 0, size, size);
  try {
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function ingestImage(file: File, manifest: AttachmentManifestEntry): Promise<AttachmentRecord> {
  try {
    const bitmap = await createImageBitmap(file);
    manifest.width = bitmap.width;
    manifest.height = bitmap.height;
    try {
      manifest.thumbUrl = squareThumbFromSource(bitmap, bitmap.width, bitmap.height);
    } catch {
      /* Thumbnail generation is optional */
    }
    try { bitmap.close(); } catch { /* ignore */ }
  } catch {
    manifest.error = 'The image could not be decoded in this browser.';
  }
  const description = [
    `Image attachment: ${manifest.name}`,
    manifest.width && manifest.height ? `${manifest.width}x${manifest.height} pixels` : '',
    manifest.type || 'image',
    `${Math.round(manifest.size / 1024)} KB`,
  ].filter(Boolean).join(', ');
  return {
    manifest,
    chunks: [{ attachmentId: manifest.id, source: manifest.name, text: description }],
    text: description,
    file,
  };
}

/* ------------------------------- Plain text ------------------------------- */

async function ingestText(file: File, manifest: AttachmentManifestEntry): Promise<AttachmentRecord> {
  const text = (await file.text()).slice(0, 2000000);
  const chunks: AttachmentChunk[] = chunkText(text, 900, 120).map((piece) => ({
    attachmentId: manifest.id,
    source: manifest.name,
    text: piece,
  }));
  if (!text.trim()) manifest.error = 'The file is empty.';
  return { manifest, chunks, text, file };
}

/* -------------------------------- entry -------------------------------- */

export async function ingestFile(file: File, opts: IngestOptions = {}): Promise<AttachmentRecord> {
  progressSink = (stage) => opts.onProgress?.({ stage });
  const kind = kindFromFile(file.name, file.type);
  const manifest: AttachmentManifestEntry = {
    id: newId('att'),
    name: file.name,
    type: file.type || 'application/octet-stream',
    size: file.size,
    kind,
  };
  try {
    opts.onProgress?.({ stage: `Preparing ${file.name}…` });
    if (kind === 'pdf') return await ingestPdf(file, manifest, opts);
    if (kind === 'csv' || kind === 'xlsx') return await ingestTable(file, manifest, kind);
    if (kind === 'image') return await ingestImage(file, manifest);
    if (kind === 'text') return await ingestText(file, manifest);
    manifest.error = 'Unsupported file type. Attach a PDF, CSV, XLSX, TXT/MD/JSON or an image.';
    return { manifest, chunks: [], file };
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    manifest.error = String((err as Error)?.message || err || 'The file could not be read.');
    return { manifest, chunks: [], file };
  } finally {
    progressSink = null;
  }
}
