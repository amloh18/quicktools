import type {
  CsvExportOptions,
  ErrorAuditEntry,
  ParsedDataset,
  PrintSheetLayout,
  RunManifestEntry,
} from './types';

/** Detect UTF-8 BOM, UTF-16LE/BE BOM, valid UTF-8, or fallback to Windows-1252. */
export function decodeBytesAuto(bytes: Uint8Array): {
  text: string;
  encoding: ParsedDataset['encoding'];
} {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return {
      text: new TextDecoder('utf-8').decode(bytes.subarray(3)),
      encoding: 'utf-8-bom',
    };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return {
      text: new TextDecoder('utf-16le').decode(bytes.subarray(2)),
      encoding: 'utf-16le',
    };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return {
      text: new TextDecoder('utf-16be').decode(bytes.subarray(2)),
      encoding: 'utf-16be',
    };
  }
  try {
    const strict = new TextDecoder('utf-8', { fatal: true });
    return { text: strict.decode(bytes), encoding: 'utf-8' };
  } catch {
    return {
      text: new TextDecoder('windows-1252').decode(bytes),
      encoding: 'windows-1252',
    };
  }
}

/** Auto-detect CSV delimiter (, vs ; vs tab vs |) while respecting double quotes. */
export function detectDelimiter(sample: string): ',' | ';' | '\t' | '|' {
  const candidates: Array<',' | ';' | '\t' | '|'> = [',', ';', '\t', '|'];
  const lines = String(sample || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((l) => l.trim() !== '')
    .slice(0, 12);
  if (!lines.length) return ',';

  let best: ',' | ';' | '\t' | '|' = ',';
  let bestScore = -1;

  for (const sep of candidates) {
    const counts = lines.map((line) => countSeparatorOutsideQuotes(line, sep));
    const nonZero = counts.filter((c) => c > 0);
    if (!nonZero.length) continue;
    const avg = counts.reduce((a, b) => a + b, 0) / counts.length;
    const variance = counts.reduce((a, b) => a + Math.abs(b - avg), 0);
    const score = avg * 10 - variance;
    if (score > bestScore) {
      bestScore = score;
      best = sep;
    }
  }
  return best;
}

function countSeparatorOutsideQuotes(line: string, sep: string): number {
  let inQuotes = false;
  let count = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') i++;
      else inQuotes = !inQuotes;
    } else if (!inQuotes && ch === sep) {
      count++;
    }
  }
  return count;
}

/** Parse RFC-4180 CSV/TSV (supports quoted newlines) and flag ragged rows. */
export function parseDelimitedText(
  text: string,
  sourceName = 'data.csv',
  encoding: ParsedDataset['encoding'] = 'utf-8',
  forcedDelimiter?: ',' | ';' | '\t' | '|',
): ParsedDataset {
  const delimiter = forcedDelimiter || detectDelimiter(text);
  const src = String(text || '').replace(/\uFEFF/g, '');
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (src[i + 1] === '\n') i++;
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length || row.length) {
    row.push(cell);
    matrix.push(row);
  }

  const nonEmpty = matrix.filter((r) => r.some((v) => String(v || '').trim() !== ''));
  if (!nonEmpty.length) {
    return { sourceName, encoding, delimiter, headers: [], rows: [], raggedRowIndices: [] };
  }

  const rawHeaders = nonEmpty[0].map((h, idx) => String(h || '').trim() || `Column ${idx + 1}`);
  const dataRows = nonEmpty.slice(1);
  const raggedRowIndices: number[] = [];
  const normalizedRows = dataRows.map((r, idx) => {
    if (r.length !== rawHeaders.length) raggedRowIndices.push(idx);
    const padded = rawHeaders.map((_, c) => (r[c] == null ? '' : String(r[c]).trim()));
    if (r.length > rawHeaders.length) {
      for (let extra = rawHeaders.length; extra < r.length; extra++) padded.push(String(r[extra] || '').trim());
    }
    return padded;
  });

  return {
    sourceName,
    encoding,
    delimiter,
    headers: rawHeaders,
    rows: normalizedRows,
    raggedRowIndices,
  };
}

/** Parse a JSON array of flat objects into ParsedDataset. */
export function parseJsonRecords(text: string, sourceName = 'records.json'): ParsedDataset {
  const parsed = JSON.parse(text);
  const arr = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.records)
      ? parsed.records
      : [];
  if (!arr.length) {
    return { sourceName, encoding: 'utf-8', delimiter: 'json', headers: [], rows: [], raggedRowIndices: [] };
  }
  const headerSet = new Set<string>();
  for (const item of arr) {
    if (item && typeof item === 'object') {
      Object.keys(item).forEach((k) => headerSet.add(k));
    }
  }
  const headers = Array.from(headerSet);
  const rows = arr.map((item) =>
    headers.map((h) => {
      const v = item && typeof item === 'object' ? item[h] : '';
      return v == null ? '' : String(v);
    }),
  );
  return { sourceName, encoding: 'utf-8', delimiter: 'json', headers, rows, raggedRowIndices: [] };
}

/** Neutralize Excel/Sheets formula injection if a cell starts with =, +, -, @. */
export function escapeCsvCell(
  value: string,
  delimiter: ',' | ';' | '\t',
  neutralizeFormulas: boolean,
): string {
  let s = String(value == null ? '' : value);
  if (neutralizeFormulas && /^[=+\-@]/.test(s)) {
    s = "'" + s;
  }
  if (s.includes('"') || s.includes('\n') || s.includes('\r') || s.includes(delimiter)) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

/** Serialize headers + rows to RFC-4180 CSV with optional UTF-8 BOM & formula neutralization. */
export function buildCsv(
  headers: string[],
  rows: string[][],
  options: CsvExportOptions = { delimiter: ',', includeBom: true, neutralizeFormulas: true },
): string {
  const lines = [
    headers.map((h) => escapeCsvCell(h, options.delimiter, false)).join(options.delimiter),
    ...rows.map((r) =>
      headers
        .map((_, idx) => escapeCsvCell(r[idx] ?? '', options.delimiter, options.neutralizeFormulas))
        .join(options.delimiter),
    ),
  ];
  const body = lines.join('\r\n');
  return options.includeBom ? '\uFEFF' + body : body;
}

export function buildManifestCsv(entries: RunManifestEntry[]): string {
  const headers = ['index', 'record_key', 'output_name', 'sequence_id', 'status', 'message'];
  const rows = entries.map((e) => [
    String(e.index + 1),
    e.recordKey,
    e.outputName,
    e.sequenceId || '',
    e.status,
    e.message || '',
  ]);
  return buildCsv(headers, rows, { delimiter: ',', includeBom: true, neutralizeFormulas: true });
}

export function buildErrorsJson(errors: ErrorAuditEntry[]): string {
  return JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      errorCount: errors.length,
      errors,
    },
    null,
    2,
  );
}

/** Extract {{token}} / {token} placeholders from a custom HTML/text template. */
export function extractTemplateTokens(template: string): string[] {
  const tokens = new Set<string>();
  const re = /\{\{?\s*([a-zA-Z0-9_.:-]+)\s*\}\}?/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(template))) {
    tokens.add(match[1]);
  }
  return Array.from(tokens);
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Render template HTML with embedded non-Latin font fallback stack & print-sheet wrapper. */
export function renderPrintDocumentHtml(
  templateHtml: string,
  records: Array<Record<string, string>>,
  layout: PrintSheetLayout = '1up',
): string {
  const renderedCards = records.map((rec) => {
    const filled = templateHtml.replace(/\{\{?\s*([a-zA-Z0-9_.:-]+)\s*\}\}?/g, (_, key) => {
      return escapeHtml(rec[key] ?? '');
    });
    return `<article class="qd-sheet-card">${filled}</article>`;
  });

  const gridCols = layout === '4up' ? 2 : layout === '2up' ? 1 : 1;
  const cardHeight = layout === '4up' ? '132mm' : layout === '2up' ? '136mm' : '277mm';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: "Noto Sans", "Noto Sans Devanagari", "Noto Sans CJK SC", "Noto Sans Arabic", system-ui, -apple-system, sans-serif;
    color: #111827;
    background: #ffffff;
  }
  .qd-sheet-grid {
    display: grid;
    grid-template-columns: repeat(${gridCols}, minmax(0, 1fr));
    gap: ${layout === '1up' ? '0' : '6mm'};
  }
  .qd-sheet-card {
    min-height: ${cardHeight};
    padding: 8mm;
    border: ${layout === '1up' ? 'none' : '1px dashed #cbd5e1'};
    overflow-wrap: anywhere;
    word-break: break-word;
    page-break-inside: avoid;
  }
</style>
</head>
<body>
  <div class="qd-sheet-grid">${renderedCards.join('\n')}</div>
</body>
</html>`;
}

/** Pure browser CRC32 Store ZIP builder so large batches stream without heavy external ZIP dependencies. */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildStoreZip(entries: Array<{ name: string; bytes: Uint8Array }>): Blob {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const now = new Date();
  const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | (Math.floor(now.getSeconds() / 2) & 31);
  const dosDay = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const data = entry.bytes;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDay, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, data);

    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true);
    dir.setUint16(4, 20, true);
    dir.setUint16(6, 20, true);
    dir.setUint16(8, 0x0800, true);
    dir.setUint16(12, dosTime, true);
    dir.setUint16(14, dosDay, true);
    dir.setUint32(16, crc, true);
    dir.setUint32(20, data.length, true);
    dir.setUint32(24, data.length, true);
    dir.setUint16(28, nameBytes.length, true);
    dir.setUint32(42, offset, true);
    central.push(new Uint8Array(dir.buffer), nameBytes);

    offset += 30 + nameBytes.length + data.length;
  }

  const centralSize = central.reduce((sum, c) => sum + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}

/** Extract plain text from a client-side DOCX ZIP payload using native DecompressionStream. */
export async function extractDocxText(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let eocdOffset = -1;
  for (let i = Math.max(0, bytes.length - 65557); i <= bytes.length - 22; i++) {
    if (view.getUint32(i, true) === 0x06054b50) eocdOffset = i;
  }
  if (eocdOffset < 0) throw new Error('Invalid DOCX container');

  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cursor = cdOffset;
  const dec = new TextDecoder();

  for (let n = 0; n < totalEntries && cursor + 46 <= bytes.length; n++) {
    if (view.getUint32(cursor, true) !== 0x02014b50) break;
    const compMethod = view.getUint16(cursor + 10, true);
    const compSize = view.getUint32(cursor + 20, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);
    const fileName = dec.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    if (fileName !== 'word/document.xml') continue;
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressed = bytes.subarray(dataStart, dataStart + compSize);

    let xmlBytes: Uint8Array;
    if (compMethod === 0) {
      xmlBytes = compressed;
    } else if (compMethod === 8 && typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(compressed);
      writer.close();
      xmlBytes = new Uint8Array(await new Response(ds.readable).arrayBuffer());
    } else {
      throw new Error('Unsupported DOCX compression');
    }

    const xml = dec.decode(xmlBytes);
    return xml
      .replace(/<w:p\b[^>]*>/g, '\n')
      .replace(/<w:tab\/>/g, '\t')
      .replace(/<[^>]+>/g, '')
      .replace(/\n{2,}/g, '\n')
      .trim();
  }
  return '';
}
