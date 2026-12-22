/* Lazy spreadsheet import / export (exceljs, papaparse, hyperformula loaded on demand).
   Formula-first: xlsx cells with "=..." are written as live Excel formulas. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { SheetColumn, SheetCellValue, SheetTab, SpreadsheetBlueprint } from './spreadsheet-model';
import { columnLetter } from './spreadsheet-model';
import { evaluateSheet, formatCellDisplay, isFormulaError } from './formula';
import { parseCsvRows } from '../context/csv';
import { bytesToBase64, bytesToDataUrl, safeFileName } from '../util/misc';
import { loadPapa, loadExcelJS } from './lib-loader';
import { blueprintFromRows, slugKey, sheetToCsv, resolveSheet } from './spreadsheet-engine';

export interface FileImportResult {
  ok: boolean;
  rows: string[][];
  name: string;
  error?: string;
}

/** Parses CSV/TSV with lazy PapaParse, falling back to the built-in RFC-4180 parser. */
export async function parseCsvText(text: string, delimiter?: string): Promise<string[][]> {
  const Papa = await loadPapa();
  if (Papa && typeof Papa.parse === 'function') {
    try {
      const res = Papa.parse(String(text || ''), {
        delimiter: delimiter || '',
        skipEmptyLines: 'greedy',
        worker: false,
      });
      if (Array.isArray(res.data)) return res.data.map((r: unknown[]) => r.map((c) => (c == null ? '' : String(c))));
    } catch { /* fall back below */ }
  }
  if (delimiter === '\t') {
    return parseCsvRows(String(text || '').replace(/\t/g, ','), 50000);
  }
  return parseCsvRows(text, 50000);
}

/** Imports a .xlsx/.xls workbook (first sheet) or .csv/.tsv file into a 2D table. */
export async function importSpreadsheetFile(file: File): Promise<FileImportResult> {
  const name = file.name || 'import';
  const low = name.toLowerCase();
  try {
    if (low.endsWith('.csv') || low.endsWith('.tsv') || low.endsWith('.txt')) {
      const text = await file.text();
      const rows = await parseCsvText(text, low.endsWith('.tsv') ? '\t' : undefined);
      return { ok: true, rows, name };
    }
    if (low.endsWith('.xlsx') || low.endsWith('.xls')) {
      const ExcelJS = await loadExcelJS();
      if (!ExcelJS) return { ok: false, rows: [], name, error: 'The .xlsx reader is still loading. Check your connection and try again.' };
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      const ws = wb.worksheets && wb.worksheets[0];
      if (!ws) return { ok: false, rows: [], name, error: 'The workbook has no sheets.' };
      const rows: string[][] = [];
      ws.eachRow({ includeEmpty: false }, (row: any) => {
        const vals: string[] = [];
        const count = Math.max(row.cellCount || 0, row.actualCellCount || 0);
        for (let c = 1; c <= count; c++) {
          const cell = row.getCell(c);
          let v: any = cell.value;
          if (v && typeof v === 'object') {
            if (Array.isArray(v.richText)) v = v.richText.map((t: any) => t.text).join('');
            else if (v.formula !== undefined || v.sharedFormula !== undefined) v = `=${v.formula || v.sharedFormula || ''}`;
            else if (v.text !== undefined) v = v.text;
            else if (v.result !== undefined) v = v.result;
            else if (v instanceof Date) v = v.toISOString().slice(0, 10);
          }
          vals.push(v == null ? '' : String(v));
        }
        rows.push(vals);
      });
      return { ok: true, rows, name };
    }
    return { ok: false, rows: [], name, error: 'Use a .xlsx, .xls, .csv or .tsv file.' };
  } catch (err) {
    return { ok: false, rows: [], name, error: String((err as Error)?.message || err || 'The file could not be read.') };
  }
}

export async function blueprintFromCsvText(title: string, text: string, delimiter?: string): Promise<SpreadsheetBlueprint> {
  const rows = await parseCsvText(text, delimiter);
  return blueprintFromRows(title, rows, { sheetName: 'Imported' });
}

export async function blueprintFromFile(file: File): Promise<{ ok: boolean; blueprint?: SpreadsheetBlueprint; error?: string; name: string }> {
  const result = await importSpreadsheetFile(file);
  if (!result.ok) return { ok: false, error: result.error, name: result.name };
  const base = result.name.replace(/\.[^.]+$/, '') || 'Imported sheet';
  const bp = blueprintFromRows(base, result.rows, { sheetName: base.slice(0, 40) || 'Sheet1' });
  return { ok: true, blueprint: bp, name: result.name };
}

/* --------------------------------- XLSX out -------------------------------- */

function numberFormatFor(col: SheetColumn): string | undefined {
  if (col.type === 'currency') return '#,##0.00';
  if (col.type === 'percent') return '0.0%';
  if (col.type === 'date') return 'yyyy-mm-dd';
  if (col.type === 'number' || col.type === 'formula') {
    if (col.format && /0\.0+/.test(col.format)) return /\.00/.test(col.format) ? '#,##0.00' : '#,##0.0';
  }
  return undefined;
}

function ruleMatches(value: any, rule: { operator: string; value: string | number }): boolean {
  if (rule.operator === 'empty') return value === null || value === undefined || value === '';
  const s = value === null || value === undefined ? '' : value;
  if (rule.operator === 'contains') return String(s).toLowerCase().includes(String(rule.value).toLowerCase());
  const a = typeof s === 'number' ? s : Number(s);
  const b = typeof rule.value === 'number' ? rule.value : Number(rule.value);
  const numeric = Number.isFinite(a) && Number.isFinite(b);
  if (rule.operator === '=') return numeric ? a === b : String(s).toLowerCase() === String(rule.value).toLowerCase();
  if (!numeric) return false;
  if (rule.operator === '>') return a > b;
  return a < b;
}

const TONE_FILL: Record<string, string> = {
  positive: 'FFE7F6EC',
  warning: 'FFFEF3C7',
  danger: 'FFFDE8E6',
  accent: 'FFE9EDFF',
};

export interface XlsxExportResult {
  ok: boolean;
  bytes?: Uint8Array;
  error?: string;
}

/** Builds a styled .xlsx workbook with live formulas, widths, frozen header and formats. */
export async function buildXlsx(bp: SpreadsheetBlueprint): Promise<XlsxExportResult> {
  const ExcelJS = await loadExcelJS();
  if (!ExcelJS) return { ok: false, error: 'The .xlsx writer is not available in this environment.' };
  try {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Quiktools';
    wb.created = new Date();
    bp.sheets.forEach((sheet) => {
      const ws = wb.addWorksheet(sheet.name.slice(0, 31) || 'Sheet', {
        views: sheet.freezeHeaderRow === false ? [] : [{ state: 'frozen', ySplit: 1 }],
      });
      const evalRes = evaluateSheet(sheet);
      ws.columns = sheet.columns.map((col, idx) => ({
        header: col.header,
        key: `${col.key}__${idx}`,
        width: Math.max(9, Math.round((col.width || 110) / 8)),
      }));
      const header = ws.getRow(1);
      header.font = { bold: true, color: { argb: 'FF1B1B1B' } };
      header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F1EC' } };
      header.alignment = { vertical: 'middle' };
      sheet.rows.forEach((row, rIdx) => {
        const sheetRow = rIdx + 2;
        const excelRow = ws.getRow(sheetRow);
        sheet.columns.forEach((col, cIdx) => {
          const raw = row[col.key];
          const cell = excelRow.getCell(cIdx + 1);
          if (typeof raw === 'string' && raw.trim().startsWith('=')) {
            cell.value = { formula: raw.trim().slice(1) };
          } else if (typeof raw === 'number') {
            cell.value = raw;
          } else if (typeof raw === 'boolean') {
            cell.value = raw;
          } else {
            cell.value = raw == null ? '' : String(raw);
          }
          const fmt = numberFormatFor(col);
          if (fmt && (typeof raw === 'number' || (typeof raw === 'string' && raw.startsWith('=')) || col.type === 'date')) {
            cell.numFmt = fmt;
          }
          // Static conditional highlight so styled xlsx matches the sidebar preview.
          const rules = sheet.conditionalRules || [];
          if (rules.length) {
            const evaluated = evalRes.a1[`${columnLetter(cIdx)}${sheetRow}`];
            for (const rule of rules) {
              if (rule.columnKey !== col.key) continue;
              if (ruleMatches(evaluated, rule)) {
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TONE_FILL[rule.tone] || TONE_FILL.accent! } };
                break;
              }
            }
          }
        });
      });
    });
    const buffer = await wb.xlsx.writeBuffer();
    return { ok: true, bytes: new Uint8Array(buffer as ArrayBuffer) };
  } catch (err) {
    return { ok: false, error: String((err as Error)?.message || err || 'Could not build the .xlsx file.') };
  }
}

export interface SheetFileArtifact {
  ok: boolean;
  format: 'xlsx' | 'csv' | 'pdf';
  name: string;
  mime: string;
  dataUrl?: string;
  text?: string;
  error?: string;
}

/** Builds an exportable artifact for .xlsx (live formulas), .csv (values) or print-ready HTML. */
export async function buildSheetExport(bp: SpreadsheetBlueprint, format: 'xlsx' | 'csv' | 'pdf', sheetRef?: string): Promise<SheetFileArtifact> {
  const sheet = resolveSheet(bp, sheetRef);
  const base = safeFileName(`${bp.title}${sheet && bp.sheets.length > 1 ? `-${sheet.name}` : ''}`, 'spreadsheet');
  if (format === 'csv') {
    const res = sheetToCsv(bp, sheetRef);
    if (!res.ok) return { ok: false, format, name: `${base}.csv`, mime: 'text/csv', error: res.error };
    const csv = '\uFEFF' + res.csv;
    const bytes = new TextEncoder().encode(csv);
    return { ok: true, format, name: `${base}.csv`, mime: 'text/csv;charset=utf-8', dataUrl: bytesToDataUrl(bytes, 'text/csv') };
  }
  if (format === 'pdf') {
    const { sheetPrintHtml } = await import('./spreadsheet-engine');
    const res = sheetPrintHtml(bp, sheetRef);
    if (!res.ok) return { ok: false, format, name: `${base}.pdf`, mime: 'text/html', error: res.error };
    return { ok: true, format, name: `${base}.pdf`, mime: 'text/html;charset=utf-8', text: res.html };
  }
  const res = await buildXlsx(bp);
  if (!res.ok || !res.bytes) return { ok: false, format, name: `${base}.xlsx`, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', error: res.error };
  return {
    ok: true,
    format,
    name: `${base}.xlsx`,
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    dataUrl: `data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,${bytesToBase64(res.bytes)}`,
  };
}

/** Recalculates every cell with lazy-loaded HyperFormula, falling back to the built-in engine. */
export async function evaluateSheetWithHyperFormula(bp: SpreadsheetBlueprint, sheetRef?: string): Promise<{ values: Record<string, string | number | boolean | null>; errors: Array<{ cell: string; error: string }>; engine: 'hyperformula' | 'builtin' }> {
  const sheet = resolveSheet(bp, sheetRef) || bp.sheets[0]!;
  const builtin = evaluateSheet(sheet);
  const fallback = {
    values: builtin.a1,
    errors: builtin.errors.map((e) => ({ cell: e.cell, error: e.error })),
    engine: 'builtin' as const,
  };
  try {
    const { loadHyperFormula } = await import('./lib-loader');
    const HF = await loadHyperFormula();
    if (!HF) return fallback;
    const matrix: any[][] = [];
    matrix.push(sheet.columns.map((c) => c.header));
    sheet.rows.forEach((row) => {
      matrix.push(sheet.columns.map((c) => {
        const raw = row[c.key];
        if (typeof raw === 'string' && raw.trim().startsWith('=')) return raw.trim();
        return raw == null ? null : raw;
      }));
    });
    const hf = HF.buildFromSheets({ [sheet.name.slice(0, 31) || 'Sheet1']: matrix }, { licenseKey: 'gpl-v3' });
    const sheetId = hf.getSheetId(sheet.name.slice(0, 31) || 'Sheet1');
    const values: Record<string, string | number | boolean | null> = {};
    const errors: Array<{ cell: string; error: string }> = [];
    const maxCols = sheet.columns.length;
    const maxRows = matrix.length;
    for (let c = 0; c < maxCols; c++) {
      for (let r = 0; r < maxRows; r++) {
        const addr = `${columnLetter(c)}${r + 1}`;
        let v: any;
        try { v = hf.getCellValue({ sheet: sheetId, col: c, row: r }); } catch { v = null; }
        if (v && typeof v === 'object' && v.type) {
          const code = String(v.type).toUpperCase();
          const errText = code === 'DIV_BY_ZERO' ? '#DIV/0!' : code === 'REF_INVALID' || code === 'CYCLE' ? '#REF!' : code === 'NAME' ? '#NAME?' : code === 'NA' ? '#N/A' : code === 'NUM' ? '#NUM!' : '#VALUE!';
          values[addr] = errText;
          if (r >= 1) errors.push({ cell: `${sheet.name}!${addr}`, error: errText });
        } else {
          values[addr] = v === undefined ? null : v;
        }
      }
    }
    try { hf.destroy(); } catch { /* ignore */ }
    return { values, errors, engine: 'hyperformula' };
  } catch {
    return fallback;
  }
}

export { formatCellDisplay, isFormulaError };
