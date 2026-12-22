/* Local-first spreadsheet engine: strict Zod patch ops, dirty-cell protection,
   compact manifest context, deterministic query/audit and CSV helpers. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { z } from 'zod';
import type {
  ConditionalRule, SheetCellValue, SheetColumn, SheetTab, SpreadsheetBlueprint,
} from './spreadsheet-model';
import {
  sheetColumnSchema, sheetRowSchema, conditionalRuleSchema, cloneSheetTab, cloneSpreadsheet,
  columnLetter, columnIndexFromLetter, validateSpreadsheetBlueprint,
} from './spreadsheet-model';
import { evaluateSheet, sortCompare, isFormulaError, type Scalar } from './formula';
import { csvEscapeCell, parseCsvRows } from '../context/csv';

export const SHEET_SLUG_RE = /^[A-Za-z][A-Za-z0-9_]*$/;

const cellInputSchema = z.union([z.string().max(4000), z.number(), z.boolean(), z.null()]);

const updateCellSchema = z.object({
  cell: z.string().trim().regex(/^[A-Za-z]{1,3}\d{1,7}$/, 'Use A1 notation like C4.').optional(),
  row: z.number().int().min(1).max(100000).optional(),
  column: z.string().trim().min(1).max(60).optional(),
  value: cellInputSchema,
}).strict().refine((c) => Boolean(c.cell || (c.row !== undefined && c.column)), {
  message: 'Each cell needs "cell" (A1) or both "row" (1-based data row) and "column".',
});

export const sheetOpSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('add_sheet'),
    name: z.string().trim().min(1).max(60),
    columns: z.array(sheetColumnSchema).min(1).max(40).optional(),
    rows: z.array(sheetRowSchema).max(1000).optional(),
  }).strict(),
  z.object({
    op: z.literal('add_column'),
    sheetId: z.string().trim().min(1).max(80).optional(),
    column: sheetColumnSchema,
    index: z.number().int().min(0).max(60).optional(),
    defaultValue: cellInputSchema.optional(),
  }).strict(),
  z.object({
    op: z.literal('rename_column'),
    sheetId: z.string().trim().min(1).max(80).optional(),
    column: z.string().trim().min(1).max(60),
    header: z.string().trim().min(1).max(120),
  }).strict(),
  z.object({
    op: z.literal('append_rows'),
    sheetId: z.string().trim().min(1).max(80).optional(),
    rows: z.array(sheetRowSchema).min(1).max(500),
  }).strict(),
  z.object({
    op: z.literal('update_cells'),
    sheetId: z.string().trim().min(1).max(80).optional(),
    cells: z.array(updateCellSchema).min(1).max(1000),
  }).strict(),
  z.object({
    op: z.literal('delete_rows'),
    sheetId: z.string().trim().min(1).max(80).optional(),
    rows: z.array(z.number().int().min(1).max(100000)).min(1).max(500),
  }).strict(),
  z.object({
    op: z.literal('set_column_formula'),
    sheetId: z.string().trim().min(1).max(80).optional(),
    column: z.string().trim().min(1).max(60),
    formula: z.string().trim().min(2).max(500).regex(/^=/, 'Formula must start with "=".'),
    startRow: z.number().int().min(1).max(100000).optional(),
    endRow: z.number().int().min(1).max(100000).optional(),
  }).strict(),
  z.object({
    op: z.literal('sort_rows'),
    sheetId: z.string().trim().min(1).max(80).optional(),
    column: z.string().trim().min(1).max(60),
    direction: z.enum(['asc', 'desc']),
  }).strict(),
  z.object({
    op: z.literal('format_column'),
    sheetId: z.string().trim().min(1).max(80).optional(),
    column: z.string().trim().min(1).max(60),
    type: z.enum(['text', 'number', 'currency', 'percent', 'date', 'formula']).optional(),
    format: z.string().max(40).optional(),
    width: z.number().int().min(30).max(600).optional(),
  }).strict(),
  z.object({
    op: z.literal('add_conditional_rule'),
    sheetId: z.string().trim().min(1).max(80).optional(),
    rule: conditionalRuleSchema,
  }).strict(),
]);

export type SheetOp = z.infer<typeof sheetOpSchema>;

export const sheetPatchSchema = z.object({
  sheetId: z.string().trim().min(1).max(80).optional(),
  ops: z.array(sheetOpSchema).min(1).max(40),
}).strict();

export type SheetPatch = z.infer<typeof sheetPatchSchema>;

export function validateSheetPatch(input: unknown): { ok: boolean; patch?: SheetPatch; error?: string } {
  const parsed = sheetPatchSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
  return { ok: true, patch: parsed.data as SheetPatch };
}

/* --------------------------------- helpers --------------------------------- */

export function slugKey(raw: string, fallbackPrefix = 'col'): string {
  let s = String(raw || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!s || !/^[a-z]/.test(s)) s = `${fallbackPrefix}_${s || 'x'}`;
  return s.slice(0, 40);
}

export function uniqueKey(base: string, taken: Set<string>): string {
  let key = base;
  let n = 2;
  while (taken.has(key)) { key = `${base}_${n}`; n += 1; }
  taken.add(key);
  return key;
}

export function resolveSheet(bp: SpreadsheetBlueprint, ref?: string | null): SheetTab | null {
  if (!bp.sheets.length) return null;
  if (!ref) return bp.sheets.find((s) => s.id === bp.activeSheetId) || bp.sheets[0] || null;
  const q = String(ref).trim().toLowerCase();
  return bp.sheets.find((s) => s.id.toLowerCase() === q || s.name.toLowerCase() === q) || null;
}

export function resolveColumn(sheet: SheetTab, ref: string): SheetColumn | null {
  const q = String(ref || '').trim();
  if (!q) return null;
  const exact = sheet.columns.find((c) => c.key === q);
  if (exact) return exact;
  const low = q.toLowerCase();
  const byKey = sheet.columns.find((c) => c.key.toLowerCase() === low);
  if (byKey) return byKey;
  const byHeader = sheet.columns.find((c) => c.header.toLowerCase() === low);
  if (byHeader) return byHeader;
  if (/^[A-Za-z]{1,3}$/.test(q)) {
    const idx = columnIndexFromLetter(q);
    if (idx >= 0 && idx < sheet.columns.length) return sheet.columns[idx]!;
  }
  const partial = sheet.columns.find((c) => c.header.toLowerCase().includes(low) || c.key.toLowerCase().includes(low));
  return partial || null;
}

export function columnIndexOf(sheet: SheetTab, ref: string): number {
  const col = resolveColumn(sheet, ref);
  return col ? sheet.columns.findIndex((c) => c.key === col.key) : -1;
}

export function userCellKey(sheetName: string, colIdx: number, dataRow0: number): string {
  return `${sheetName}!${columnLetter(colIdx)}${dataRow0 + 2}`;
}

function parseA1(cell: string): { colIdx: number; sheetRow: number } | null {
  const m = String(cell || '').trim().match(/^([A-Za-z]{1,3})(\d{1,7})$/);
  if (!m) return null;
  return { colIdx: columnIndexFromLetter(m[1]!), sheetRow: Number(m[2]) };
}

function blankRow(sheet: SheetTab): Record<string, SheetCellValue> {
  const row: Record<string, SheetCellValue> = {};
  sheet.columns.forEach((c) => { row[c.key] = ''; });
  return row;
}

function normalizeRowForSheet(sheet: SheetTab, incoming: Record<string, SheetCellValue>): Record<string, SheetCellValue> {
  const out: Record<string, SheetCellValue> = {};
  const taken = new Set(sheet.columns.map((c) => c.key));
  const extras: Array<[string, SheetCellValue]> = [];
  sheet.columns.forEach((col) => {
    if (Object.prototype.hasOwnProperty.call(incoming, col.key)) { out[col.key] = incoming[col.key] ?? ''; return; }
    const headerMatch = Object.keys(incoming).find((k) => k.toLowerCase() === col.header.toLowerCase());
    if (headerMatch !== undefined) { out[col.key] = incoming[headerMatch] ?? ''; return; }
    out[col.key] = '';
  });
  Object.keys(incoming).forEach((k) => {
    if (sheet.columns.some((c) => c.key === k || c.header.toLowerCase() === k.toLowerCase())) return;
    extras.push([k, incoming[k] ?? '']);
  });
  extras.forEach(([k, v]) => {
    if (!SHEET_SLUG_RE.test(k)) {
      const key = uniqueKey(slugKey(k), taken);
      sheet.columns.push({ key, header: k.slice(0, 120), type: 'text' });
      out[key] = v;
    } else {
      out[k] = v;
    }
  });
  return out;
}

function remapTouched(bp: SpreadsheetBlueprint, sheetName: string, map: Map<number, number>): void {
  const prefix = `${sheetName}!`;
  const next: string[] = [];
  bp.userTouchedCells.forEach((key) => {
    if (!key.startsWith(prefix)) { next.push(key); return; }
    const parsed = parseA1(key.slice(prefix.length));
    if (!parsed) return;
    const oldIdx = parsed.sheetRow - 2;
    const newIdx = map.get(oldIdx);
    if (newIdx === undefined) return;
    next.push(`${prefix}${columnLetter(parsed.colIdx)}${newIdx + 2}`);
  });
  bp.userTouchedCells = Array.from(new Set(next));
}

function normalizeSheetColumns(columns: Array<z.infer<typeof sheetColumnSchema>>): SheetColumn[] {
  const taken = new Set<string>();
  return columns.map((c) => ({
    key: uniqueKey(SHEET_SLUG_RE.test(c.key) ? c.key : slugKey(c.key), taken),
    header: c.header,
    type: c.type,
    ...(c.format ? { format: c.format } : {}),
    ...(c.width ? { width: c.width } : {}),
  }));
}

/* ------------------------------ Create helpers ----------------------------- */

export function createBlankSpreadsheet(
  title: string,
  sheetName = 'Sheet1',
  columns?: Array<Partial<SheetColumn> & { header: string }>,
  rows?: Array<Record<string, SheetCellValue>>,
): SpreadsheetBlueprint {
  const defaultColumns: Array<Partial<SheetColumn> & { header: string }> = [
    { header: 'Item', type: 'text' },
    { header: 'Quantity', type: 'number' },
    { header: 'Unit Price', type: 'number' },
    { header: 'Amount', type: 'number' },
  ];
  const rawCols = (columns && columns.length ? columns : defaultColumns).map((c: any, i: number) => ({
    key: SHEET_SLUG_RE.test(String(c.key || '')) ? String(c.key) : slugKey(String(c.header || c.key || `column ${i + 1}`)),
    header: String(c.header || c.key || `Column ${i + 1}`).slice(0, 120),
    type: (['text', 'number', 'currency', 'percent', 'date', 'formula'].includes(c.type) ? c.type : 'text') as SheetColumn['type'],
    ...(c.format ? { format: String(c.format).slice(0, 40) } : {}),
    ...(c.width ? { width: Math.max(30, Math.min(600, Number(c.width))) } : {}),
  }));
  const taken = new Set<string>();
  const cols: SheetColumn[] = rawCols.map((c: SheetColumn) => ({ ...c, key: uniqueKey(c.key, taken) }));
  const tab: SheetTab = {
    id: slugKey(sheetName, 'sheet') || 'sheet1',
    name: sheetName || 'Sheet1',
    columns: cols,
    rows: [],
    freezeHeaderRow: true,
  };
  (rows || []).forEach((r) => tab.rows.push(normalizeRowForSheet(tab, r)));
  const bp: SpreadsheetBlueprint = {
    id: `sheet_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'spreadsheet',
    title: String(title || 'Spreadsheet').slice(0, 160),
    activeSheetId: tab.id,
    sheets: [tab],
    userTouchedCells: [],
    version: 0,
  };
  return bp;
}

export function inferColumnType(values: string[]): SheetColumn['type'] {
  const nonEmpty = values.map((v) => String(v ?? '').trim()).filter(Boolean);
  if (!nonEmpty.length) return 'text';
  if (nonEmpty.every((v) => /^\d{4}-\d{2}-\d{2}$/.test(v))) return 'date';
  if (nonEmpty.every((v) => /^-?\d[\d,]*(\.\d+)?%?$/.test(v))) {
    return nonEmpty.some((v) => v.endsWith('%')) ? 'percent' : 'number';
  }
  return 'text';
}

/** Builds a spreadsheet blueprint from a 2D table (CSV/XLSX first row = headers). */
export function blueprintFromRows(title: string, table: string[][], opts: { headerRow?: boolean; sheetName?: string; templateId?: string } = {}): SpreadsheetBlueprint {
  const rows = table.filter((r) => Array.isArray(r) && r.some((c) => String(c == null ? '' : c).trim() !== ''));
  if (!rows.length) return createBlankSpreadsheet(title, opts.sheetName || 'Sheet1');
  const hasHeader = opts.headerRow !== false;
  const width = Math.max(...rows.map((r) => r.length));
  const headers: string[] = [];
  const first = hasHeader ? rows[0]! : [];
  const taken = new Set<string>();
  const columns: SheetColumn[] = [];
  for (let c = 0; c < width; c++) {
    const header = String(first[c] ?? '').trim() || `Column ${c + 1}`;
    headers.push(header);
    const body = (hasHeader ? rows.slice(1) : rows).map((r) => String(r[c] ?? ''));
    const type = inferColumnType(body);
    columns.push({ key: uniqueKey(slugKey(header), taken), header: header.slice(0, 120), type });
  }
  const bodyRows = hasHeader ? rows.slice(1) : rows;
  const tab: SheetTab = {
    id: slugKey(opts.sheetName || title || 'sheet', 'sheet'),
    name: (opts.sheetName || 'Sheet1').slice(0, 60),
    columns,
    rows: bodyRows.slice(0, 50000).map((r) => {
      const out: Record<string, SheetCellValue> = {};
      columns.forEach((col, c) => {
        const raw = String(r[c] ?? '').trim();
        if (raw === '') { out[col.key] = ''; return; }
        if (col.type === 'number' || col.type === 'percent') {
          const n = Number(raw.replace(/[,%]/g, ''));
          out[col.key] = Number.isFinite(n) ? (col.type === 'percent' && raw.endsWith('%') ? n / 100 : n) : raw;
        } else {
          out[col.key] = raw;
        }
      });
      return out;
    }),
    freezeHeaderRow: true,
  };
  return {
    id: `sheet_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'spreadsheet',
    title: String(title || 'Spreadsheet').slice(0, 160),
    ...(opts.templateId ? { templateId: opts.templateId } : {}),
    activeSheetId: tab.id,
    sheets: [tab],
    userTouchedCells: [],
    version: 0,
  };
}

/* ------------------------------ Patch applying ----------------------------- */

export interface SheetConflict {
  sheetId: string;
  sheet: string;
  cell: string;
  columnKey: string;
  row: number;
  current: SheetCellValue;
  proposed: SheetCellValue;
}

export interface SheetPatchResult {
  ok: boolean;
  error?: string;
  blueprint: SpreadsheetBlueprint;
  changedCells: string[];
  changedSheets: string[];
  conflicts: SheetConflict[];
  skipped: string[];
}

export interface SheetPatchOptions {
  force?: boolean;
}

function sameCellValue(a: SheetCellValue | undefined, b: SheetCellValue | undefined): boolean {
  const av = a === undefined ? '' : a;
  const bv = b === undefined ? '' : b;
  if (typeof av === 'number' || typeof bv === 'number') {
    return typeof av === 'number' && typeof bv === 'number' ? av === bv : String(av) === String(bv);
  }
  return String(av ?? '') === String(bv ?? '');
}

/** Applies strict Zod-validated patch ops. Respects userTouchedCells unless force is true. */
export function applySheetPatch(bp: SpreadsheetBlueprint, rawPatch: unknown, opts: SheetPatchOptions = {}): SheetPatchResult {
  const check = validateSheetPatch(rawPatch);
  if (!check.ok || !check.patch) {
    return { ok: false, error: check.error || 'Invalid spreadsheet patch.', blueprint: bp, changedCells: [], changedSheets: [], conflicts: [], skipped: [] };
  }
  const patch = check.patch;
  const next = cloneSpreadsheet(bp);
  const changedCells: string[] = [];
  const changedSheets: string[] = [];
  const conflicts: SheetConflict[] = [];
  const skipped: string[] = [];
  const touched = new Set(next.userTouchedCells);
  const seenSheets = new Set<string>();

  const sheetFor = (opSheetId?: string): SheetTab | null => resolveSheet(next, opSheetId || patch.sheetId || next.activeSheetId);
  const markSheet = (sheet: SheetTab): void => { if (!seenSheets.has(sheet.id)) { seenSheets.add(sheet.id); changedSheets.push(sheet.id); } };

  for (const op of patch.ops) {
    if (op.op === 'add_sheet') {
      const name = op.name.trim().slice(0, 60) || `Sheet ${next.sheets.length + 1}`;
      const takenIds = new Set(next.sheets.map((s) => s.id));
      const takenNames = new Set(next.sheets.map((s) => s.name.toLowerCase()));
      let finalName = name;
      let n = 2;
      while (takenNames.has(finalName.toLowerCase())) { finalName = `${name} ${n}`; n += 1; }
      const id = uniqueKey(slugKey(finalName, 'sheet'), takenIds);
      const columns = op.columns && op.columns.length ? normalizeSheetColumns(op.columns) : [{ key: 'item', header: 'Item', type: 'text' as const }];
      const tab: SheetTab = { id, name: finalName, columns, rows: [], freezeHeaderRow: true };
      (op.rows || []).forEach((r) => tab.rows.push(normalizeRowForSheet(tab, r as Record<string, SheetCellValue>)));
      next.sheets.push(tab);
      if (!next.activeSheetId || !next.sheets.some((s) => s.id === next.activeSheetId)) next.activeSheetId = tab.id;
      markSheet(tab);
      continue;
    }

    const sheet = sheetFor('sheetId' in op ? op.sheetId : undefined);
    if (!sheet) { skipped.push(`${op.op}: sheet not found`); continue; }

    if (op.op === 'add_column') {
      const taken = new Set(sheet.columns.map((c) => c.key));
      const key = uniqueKey(SHEET_SLUG_RE.test(op.column.key) ? op.column.key : slugKey(op.column.key), taken);
      if (sheet.columns.some((c) => c.key === op.column.key) && key !== op.column.key) {
        // key collision resolved with a suffix
      }
      const col: SheetColumn = {
        key,
        header: op.column.header,
        type: op.column.type,
        ...(op.column.format ? { format: op.column.format } : {}),
        ...(op.column.width ? { width: op.column.width } : {}),
      };
      const index = op.index !== undefined ? Math.max(0, Math.min(sheet.columns.length, op.index)) : sheet.columns.length;
      sheet.columns.splice(index, 0, col);
      const defVal: SheetCellValue = op.defaultValue !== undefined ? op.defaultValue : '';
      sheet.rows.forEach((r) => { r[col.key] = defVal; });
      markSheet(sheet);
      continue;
    }

    if (op.op === 'rename_column') {
      const col = resolveColumn(sheet, op.column);
      if (!col) { skipped.push(`rename_column: unknown column ${op.column}`); continue; }
      col.header = op.header;
      markSheet(sheet);
      continue;
    }

    if (op.op === 'append_rows') {
      op.rows.forEach((incoming) => {
        const beforeCols = sheet.columns.length;
        const normalized = normalizeRowForSheet(sheet, incoming as Record<string, SheetCellValue>);
        sheet.rows.push(normalized);
        if (sheet.columns.length !== beforeCols) {
          // Backfill newly auto-created columns for earlier rows.
          const existingKeys = new Set(Object.keys(normalized));
          void existingKeys;
          sheet.rows.forEach((r) => {
            sheet.columns.forEach((c) => { if (r[c.key] === undefined) r[c.key] = ''; });
          });
        }
      });
      markSheet(sheet);
      continue;
    }

    if (op.op === 'update_cells') {
      op.cells.forEach((cellSpec) => {
        let colIdx = -1;
        let dataRow = -1;
        if (cellSpec.cell) {
          const parsed = parseA1(cellSpec.cell);
          if (!parsed) { skipped.push(`update_cells: bad cell ${cellSpec.cell}`); return; }
          if (parsed.sheetRow < 2) { skipped.push(`update_cells: header cell ${cellSpec.cell}`); return; }
          colIdx = parsed.colIdx;
          dataRow = parsed.sheetRow - 2;
        } else {
          colIdx = columnIndexOf(sheet, cellSpec.column!);
          dataRow = (cellSpec.row || 1) - 1;
        }
        if (colIdx < 0 || colIdx >= sheet.columns.length) { skipped.push(`update_cells: unknown column ${cellSpec.column || cellSpec.cell}`); return; }
        if (dataRow < 0) { skipped.push(`update_cells: bad row for ${cellSpec.cell || cellSpec.row}`); return; }
        if (dataRow > 100000) { skipped.push('update_cells: row out of range'); return; }
        while (sheet.rows.length <= dataRow) sheet.rows.push(blankRow(sheet));
        const col = sheet.columns[colIdx]!;
        const key = userCellKey(sheet.name, colIdx, dataRow);
        const current = sheet.rows[dataRow]![col.key] ?? '';
        const proposed = cellSpec.value ?? '';
        if (sameCellValue(current, proposed)) return;
        if (touched.has(key) && !opts.force) {
          conflicts.push({ sheetId: sheet.id, sheet: sheet.name, cell: key, columnKey: col.key, row: dataRow + 1, current, proposed });
          return;
        }
        if (opts.force) touched.delete(key);
        sheet.rows[dataRow]![col.key] = proposed;
        changedCells.push(key);
        markSheet(sheet);
      });
      continue;
    }

    if (op.op === 'delete_rows') {
      const deleteSet = new Set(op.rows.map((r) => r - 1).filter((idx) => idx >= 0 && idx < sheet.rows.length));
      if (!deleteSet.size) { skipped.push('delete_rows: no matching rows'); continue; }
      const map = new Map<number, number>();
      let newIdx = 0;
      for (let i = 0; i < sheet.rows.length; i++) {
        if (deleteSet.has(i)) continue;
        map.set(i, newIdx);
        newIdx += 1;
      }
      sheet.rows = sheet.rows.filter((_r, i) => !deleteSet.has(i));
      remapTouched(next, sheet.name, map);
      next.userTouchedCells = Array.from(new Set(next.userTouchedCells));
      touched.clear();
      next.userTouchedCells.forEach((k) => touched.add(k));
      markSheet(sheet);
      continue;
    }

    if (op.op === 'set_column_formula') {
      const col = resolveColumn(sheet, op.column);
      if (!col) { skipped.push(`set_column_formula: unknown column ${op.column}`); continue; }
      const colIdx = sheet.columns.findIndex((c) => c.key === col.key);
      const startRow = Math.max(1, op.startRow || 1);
      const endRow = Math.min(sheet.rows.length, op.endRow || sheet.rows.length);
      if (col.type !== 'formula') col.type = 'formula';
      for (let dataRow = startRow - 1; dataRow < endRow; dataRow++) {
        const sheetRow = dataRow + 2;
        const formula = op.formula.includes('{row}') ? op.formula.replace(/\{row\}/g, String(sheetRow)) : op.formula;
        const key = userCellKey(sheet.name, colIdx, dataRow);
        const current = sheet.rows[dataRow]![col.key] ?? '';
        if (sameCellValue(current, formula)) continue;
        if (touched.has(key) && !opts.force) {
          conflicts.push({ sheetId: sheet.id, sheet: sheet.name, cell: key, columnKey: col.key, row: dataRow + 1, current, proposed: formula });
          continue;
        }
        if (opts.force) touched.delete(key);
        sheet.rows[dataRow]![col.key] = formula;
        changedCells.push(key);
        markSheet(sheet);
      }
      continue;
    }

    if (op.op === 'sort_rows') {
      const col = resolveColumn(sheet, op.column);
      if (!col) { skipped.push(`sort_rows: unknown column ${op.column}`); continue; }
      const evalRes = evaluateSheet(sheet);
      const colIdx = sheet.columns.findIndex((c) => c.key === col.key);
      const letter = columnLetter(colIdx);
      const keyed = sheet.rows.map((row, idx) => ({
        row,
        idx,
        value: evalRes.a1[`${letter}${idx + 2}`] ?? null,
      }));
      keyed.sort((a, b) => {
        const cmp = sortCompare(a.value, b.value);
        if (cmp !== 0) return op.direction === 'desc' ? -cmp : cmp;
        return a.idx - b.idx;
      });
      const map = new Map<number, number>();
      keyed.forEach((item, newIdx) => map.set(item.idx, newIdx));
      sheet.rows = keyed.map((k) => k.row);
      remapTouched(next, sheet.name, map);
      next.userTouchedCells = Array.from(new Set(next.userTouchedCells));
      touched.clear();
      next.userTouchedCells.forEach((k) => touched.add(k));
      markSheet(sheet);
      continue;
    }

    if (op.op === 'format_column') {
      const col = resolveColumn(sheet, op.column);
      if (!col) { skipped.push(`format_column: unknown column ${op.column}`); continue; }
      if (op.type) col.type = op.type;
      if (op.format !== undefined) col.format = op.format;
      if (op.width !== undefined) col.width = op.width;
      markSheet(sheet);
      continue;
    }

    if (op.op === 'add_conditional_rule') {
      const col = resolveColumn(sheet, op.rule.columnKey);
      if (!col) { skipped.push(`add_conditional_rule: unknown column ${op.rule.columnKey}`); continue; }
      const rule: ConditionalRule = { ...op.rule, columnKey: col.key };
      const rules = (sheet.conditionalRules || []).filter((r) => !(r.columnKey === rule.columnKey && r.operator === rule.operator && r.value === rule.value));
      rules.push(rule);
      sheet.conditionalRules = rules.slice(0, 60);
      markSheet(sheet);
      continue;
    }
  }

  next.userTouchedCells = Array.from(touched);
  if (next.sheets.length && !next.sheets.some((s) => s.id === next.activeSheetId)) next.activeSheetId = next.sheets[0]!.id;
  if (changedCells.length || changedSheets.length) next.version += 1;
  const validated = validateSpreadsheetBlueprint(next);
  if (!validated.ok || !validated.blueprint) {
    return { ok: false, error: validated.error || 'The spreadsheet patch produced an invalid workbook.', blueprint: bp, changedCells: [], changedSheets: [], conflicts: [], skipped: [] };
  }
  return { ok: true, blueprint: validated.blueprint, changedCells, changedSheets, conflicts, skipped };
}

/** Structural UI helpers (version bump, no formula recalculation needed). */
export function reorderSheetColumns(bp: SpreadsheetBlueprint, sheetId: string, columnKey: string, direction: -1 | 1): SpreadsheetBlueprint {
  const next = cloneSpreadsheet(bp);
  const sheet = resolveSheet(next, sheetId);
  if (!sheet) return bp;
  const idx = sheet.columns.findIndex((c) => c.key === columnKey);
  const target = idx + direction;
  if (idx < 0 || target < 0 || target >= sheet.columns.length) return bp;
  const [col] = sheet.columns.splice(idx, 1);
  sheet.columns.splice(target, 0, col!);
  next.version += 1;
  return next;
}

export function removeConditionalRule(bp: SpreadsheetBlueprint, sheetId: string, ruleIndex: number): SpreadsheetBlueprint {
  const next = cloneSpreadsheet(bp);
  const sheet = resolveSheet(next, sheetId);
  if (!sheet || !sheet.conditionalRules) return bp;
  sheet.conditionalRules.splice(ruleIndex, 1);
  next.version += 1;
  return next;
}

export function removeUserTouchedCells(bp: SpreadsheetBlueprint, cells: string[]): SpreadsheetBlueprint {
  const remove = new Set(cells);
  return { ...cloneSpreadsheet(bp), userTouchedCells: bp.userTouchedCells.filter((c) => !remove.has(c)) };
}

/* --------------------------- Manifest-only context ------------------------ */

export interface SheetManifest {
  title: string;
  activeSheet: { id: string; name: string };
  sheetNames: string[];
  columns: Array<{ letter: string; key: string; header: string; type: SheetColumn['type']; format?: string }>;
  rowCount: number;
  formulaColumns: string[];
  errorCells: Array<{ cell: string; error: string }>;
  sampleRows: Array<Record<string, Scalar>>;
}

/** Compact context for small local models: never includes the full table. */
export function sheetManifest(bp: SpreadsheetBlueprint): SheetManifest {
  const sheet = resolveSheet(bp) || bp.sheets[0]!;
  const evalRes = evaluateSheet(sheet);
  const columns = sheet.columns.map((c, i) => ({
    letter: columnLetter(i),
    key: c.key,
    header: c.header,
    type: c.type,
    ...(c.format ? { format: c.format } : {}),
  }));
  const sampleRows: Array<Record<string, Scalar>> = [];
  const count = Math.min(5, sheet.rows.length);
  for (let r = 0; r < count; r++) {
    const out: Record<string, Scalar> = {};
    sheet.columns.forEach((col, c) => {
      out[col.key] = evalRes.a1[`${columnLetter(c)}${r + 2}`] ?? null;
    });
    sampleRows.push(out);
  }
  return {
    title: bp.title,
    activeSheet: { id: sheet.id, name: sheet.name },
    sheetNames: bp.sheets.map((s) => s.name),
    columns,
    rowCount: sheet.rows.length,
    formulaColumns: evalRes.formulaColumns,
    errorCells: evalRes.errors.map((e) => ({ cell: e.cell, error: e.error })),
    sampleRows,
  };
}

/** One-line summary used in tool results (stays tiny even for 10k rows). */
export function manifestSummary(m: SheetManifest): string {
  const cols = m.columns.map((c) => `${c.letter}:${c.header}(${c.type})`).join(', ');
  return `Sheet "${m.activeSheet.name}" · ${m.rowCount} data rows · columns ${cols}${m.errorCells.length ? ` · formula errors ${m.errorCells.length}` : ''}.`;
}

/* -------------------------------- Query tool ------------------------------- */

const queryFilterSchema = z.object({
  column: z.string().trim().min(1).max(60),
  operator: z.enum(['=', '!=', '>', '<', '>=', '<=', 'contains', 'empty', 'not_empty']),
  value: z.union([z.string().max(200), z.number(), z.boolean()]).optional(),
}).strict();

export const sheetQuerySchema = z.object({
  sheetId: z.string().trim().min(1).max(80).optional(),
  sheetName: z.string().trim().min(1).max(80).optional(),
  where: z.array(queryFilterSchema).max(10).optional(),
  groupBy: z.string().trim().min(1).max(60).optional(),
  aggregate: z.array(z.object({
    column: z.string().trim().min(1).max(60),
    op: z.enum(['sum', 'avg', 'min', 'max', 'count']),
    as: z.string().trim().min(1).max(60).optional(),
  }).strict()).max(10).optional(),
  sort: z.object({
    column: z.string().trim().min(1).max(60),
    direction: z.enum(['asc', 'desc']),
  }).strict().optional(),
  limit: z.number().int().min(1).max(200).optional(),
}).strict();

export type SheetQuery = z.infer<typeof sheetQuerySchema>;

function compareForFilter(cell: Scalar, op: string, target: Scalar): boolean {
  const cellEmpty = cell === null || cell === '';
  if (op === 'empty') return cellEmpty;
  if (op === 'not_empty') return !cellEmpty;
  if (op === 'contains') return String(cell ?? '').toLowerCase().includes(String(target ?? '').toLowerCase());
  const aNum = typeof cell === 'number' ? cell : (cell !== null && cell !== '' && Number.isFinite(Number(cell)) ? Number(cell) : NaN);
  const bNum = typeof target === 'number' ? target : (target !== undefined && target !== null && target !== '' && Number.isFinite(Number(target)) ? Number(target) : NaN);
  const bothNum = Number.isFinite(aNum) && Number.isFinite(bNum);
  if (op === '=') return bothNum ? aNum === bNum : String(cell ?? '').toLowerCase() === String(target ?? '').toLowerCase();
  if (op === '!=') return bothNum ? aNum !== bNum : String(cell ?? '').toLowerCase() !== String(target ?? '').toLowerCase();
  const cmp = bothNum ? (aNum < bNum ? -1 : aNum > bNum ? 1 : 0) : String(cell ?? '').toLowerCase().localeCompare(String(target ?? '').toLowerCase());
  if (op === '>') return cmp > 0;
  if (op === '<') return cmp < 0;
  if (op === '>=') return cmp >= 0;
  return cmp <= 0;
}

export interface SheetQueryResult {
  ok: boolean;
  error?: string;
  summary: string;
  data?: Record<string, unknown>;
}

/** Deterministic filter/group-by/sum/avg/min/max over the full dataset (evaluated values). */
export function querySheet(bp: SpreadsheetBlueprint, rawQuery: unknown): SheetQueryResult {
  const parsed = sheetQuerySchema.safeParse(rawQuery);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '), summary: 'Invalid query.' };
  const query = parsed.data;
  const sheet = resolveSheet(bp, query.sheetName || query.sheetId || bp.activeSheetId);
  if (!sheet) return { ok: false, error: 'sheet_not_found', summary: `Sheet "${query.sheetName || query.sheetId || ''}" was not found. Sheets: ${bp.sheets.map((s) => s.name).join(', ')}.` };
  const evalRes = evaluateSheet(sheet);
  const colByRef = (ref: string): SheetColumn | null => resolveColumn(sheet, ref);
  const letterOf = (col: SheetColumn): string => columnLetter(sheet.columns.findIndex((c) => c.key === col.key));
  const cellFor = (rowIdx0: number, col: SheetColumn): Scalar => evalRes.a1[`${letterOf(col)}${rowIdx0 + 2}`] ?? null;

  let records = sheet.rows.map((_row, idx) => idx);
  const resolvedFilters: Array<{ col: SheetColumn; operator: string; value: Scalar }> = [];
  for (const f of query.where || []) {
    const col = colByRef(f.column);
    if (!col) return { ok: false, error: 'unknown_column', summary: `Column "${f.column}" was not found. Columns: ${sheet.columns.map((c) => `${c.key} (${c.header})`).join(', ')}.` };
    resolvedFilters.push({ col, operator: f.operator, value: (f.value === undefined ? null : f.value) as Scalar });
  }
  if (resolvedFilters.length) {
    records = records.filter((idx) => resolvedFilters.every((f) => compareForFilter(cellFor(idx, f.col), f.operator, f.value)));
  }

  const aggregates = query.aggregate || [];
  const aggCols: Array<{ col: SheetColumn; op: string; as: string }> = [];
  for (const a of aggregates) {
    const col = colByRef(a.column);
    if (!col) return { ok: false, error: 'unknown_column', summary: `Column "${a.column}" was not found.` };
    aggCols.push({ col, op: a.op, as: a.as || `${a.op}_${col.key}` });
  }

  // Rows whose label cell reads TOTAL / SUBTOTAL / GRAND TOTAL are already computed totals:
  // exclude them from aggregates so sums are not doubled.
  const isTotalRowIdx = (idx: number): boolean => sheet.columns.some((col) => {
    const v = cellFor(idx, col);
    return typeof v === 'string' && /^(?:total|subtotal|grand total)$/i.test(v.trim());
  });
  const computeAggs = (rowIdxs: number[]): Record<string, number | string | null> => {
    const out: Record<string, number | string | null> = {};
    const effRows = rowIdxs.filter((idx) => !isTotalRowIdx(idx));
    aggCols.forEach(({ col, op, as }) => {
      const vals = effRows.map((idx) => cellFor(idx, col)).filter((v) => v !== null && v !== '' && !isFormulaError(v));
      if (op === 'count') { out[as] = vals.length; return; }
      const nums = vals.map((v) => (typeof v === 'number' ? v : Number(v))).filter((n) => Number.isFinite(n));
      if (!nums.length) { out[as] = op === 'sum' ? 0 : null; return; }
      if (op === 'sum') out[as] = Math.round(nums.reduce((s, n) => s + n, 0) * 1e6) / 1e6;
      else if (op === 'avg') out[as] = Math.round((nums.reduce((s, n) => s + n, 0) / nums.length) * 1e6) / 1e6;
      else if (op === 'min') out[as] = Math.min(...nums);
      else out[as] = Math.max(...nums);
    });
    return out;
  };

  const limit = query.limit || 20;

  if (query.groupBy) {
    const gcol = colByRef(query.groupBy);
    if (!gcol) return { ok: false, error: 'unknown_column', summary: `Group column "${query.groupBy}" was not found. Columns: ${sheet.columns.map((c) => c.key).join(', ')}.` };
    const groups = new Map<string, number[]>();
    records.forEach((idx) => {
      const raw = cellFor(idx, gcol);
      const key = raw === null || raw === '' ? '(blank)' : String(raw);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(idx);
    });
    const outGroups = Array.from(groups.entries()).map(([key, idxs]) => ({
      [gcol.header]: key,
      count: idxs.length,
      ...computeAggs(idxs),
    }));
    if (query.sort) {
      const scol = colByRef(query.sort.column);
      if (scol) {
        const sortKey = aggregates.some((a) => a.column === query.sort!.column) ? query.sort!.column : scol.header;
        outGroups.sort((a, b) => {
          const av = (a as Record<string, unknown>)[sortKey] as Scalar ?? (a as Record<string, unknown>)[scol.key] as Scalar ?? null;
          const bv = (b as Record<string, unknown>)[sortKey] as Scalar ?? (b as Record<string, unknown>)[scol.key] as Scalar ?? null;
          const cmp = sortCompare(av, bv);
          return query.sort!.direction === 'desc' ? -cmp : cmp;
        });
      }
    }
    const limited = outGroups.slice(0, limit);
    return {
      ok: true,
      summary: `Grouped ${records.length} rows by ${gcol.header}: ${limited.length} group(s)${outGroups.length > limited.length ? ` (showing ${limited.length})` : ''}.`,
      data: { sheet: sheet.name, rowCount: sheet.rows.length, matched: records.length, groupBy: gcol.header, groups: limited },
    };
  }

  let sortedRecords = records.slice();
  if (query.sort) {
    const scol = colByRef(query.sort.column);
    if (!scol) return { ok: false, error: 'unknown_column', summary: `Sort column "${query.sort.column}" was not found.` };
    sortedRecords.sort((a, b) => {
      const cmp = sortCompare(cellFor(a, scol), cellFor(b, scol));
      return query.sort!.direction === 'desc' ? -cmp : cmp;
    });
  }

  const data: Record<string, unknown> = { sheet: sheet.name, rowCount: sheet.rows.length, matched: sortedRecords.length };
  if (aggCols.length) {
    if (!query.groupBy && (sortedRecords.length <= 1 || !query.sort)) {
      data.aggregates = computeAggs(sortedRecords);
    } else {
      data.aggregates = computeAggs(sortedRecords);
    }
  }
  if (!aggCols.length || data.aggregates === undefined) {
    data.columns = sheet.columns.map((c) => c.header);
    data.rows = sortedRecords.slice(0, limit).map((idx) => {
      const obj: Record<string, Scalar> = {};
      sheet.columns.forEach((col) => { obj[col.header] = cellFor(idx, col); });
      return obj;
    });
  } else if (query.sort) {
    data.rows = sortedRecords.slice(0, limit).map((idx) => {
      const obj: Record<string, Scalar> = {};
      sheet.columns.forEach((col) => { obj[col.header] = cellFor(idx, col); });
      return obj;
    });
  } else if (sortedRecords.length <= 20 && !query.where && !query.aggregate) {
    data.rows = sortedRecords.map((idx) => {
      const obj: Record<string, Scalar> = {};
      sheet.columns.forEach((col) => { obj[col.header] = cellFor(idx, col); });
      return obj;
    });
  }
  const aggText = data.aggregates && typeof data.aggregates === 'object' ? ` Aggregates: ${JSON.stringify(data.aggregates)}.` : '';
  return {
    ok: true,
    summary: `Queried "${sheet.name}": ${sortedRecords.length} of ${sheet.rows.length} rows matched.${aggText}`,
    data,
  };
}

/* -------------------------------- Audit tool ------------------------------- */

export interface SheetAuditIssue {
  kind: 'formula_error' | 'missing_total' | 'empty_formula' | 'duplicate_rows';
  sheetId: string;
  sheet: string;
  cell?: string;
  message: string;
}

export interface SheetAuditResult {
  ok: boolean;
  sheetId?: string;
  sheetName: string;
  issues: SheetAuditIssue[];
  errorCells: Array<{ cell: string; error: string }>;
  summary: string;
}

const TOTAL_HEADER_RE = /(amount|total|value|subtotal|gst|tax|paid|price|cost|net|gross|closing|stock|salary|basic|weighted|hours)/i;

export function auditSheet(bp: SpreadsheetBlueprint, sheetRef?: string): SheetAuditResult {
  const targetSheets = sheetRef ? [resolveSheet(bp, sheetRef)].filter((s): s is SheetTab => Boolean(s)) : bp.sheets;
  if (!targetSheets.length) return { ok: false, sheetName: '', issues: [], errorCells: [], summary: `Sheet "${sheetRef}" was not found.` };
  const issues: SheetAuditIssue[] = [];
  const errorCells: Array<{ cell: string; error: string }> = [];

  targetSheets.forEach((sheet) => {
    const evalRes = evaluateSheet(sheet);
    evalRes.errors.forEach((e) => {
      errorCells.push({ cell: e.cell, error: e.error });
      issues.push({ kind: 'formula_error', sheetId: sheet.id, sheet: sheet.name, cell: e.cell, message: `${e.cell} has ${e.error} in ${e.formula}` });
    });

    // Empty cells in formula columns
    sheet.columns.forEach((col, cIdx) => {
      if (col.type !== 'formula') return;
      sheet.rows.forEach((row, rIdx) => {
        const v = row[col.key];
        if (v === undefined || v === null || v === '') {
          const cell = `${sheet.name}!${columnLetter(cIdx)}${rIdx + 2}`;
          issues.push({ kind: 'empty_formula', sheetId: sheet.id, sheet: sheet.name, cell, message: `${cell} (${col.header}) has no formula.` });
        }
      });
    });

    // Duplicate rows (by evaluated non-formula cells, ignoring total rows and blanks)
    const seen = new Map<string, number>();
    sheet.rows.forEach((row, rIdx) => {
      const sheetRow = rIdx + 2;
      const cells = sheet.columns.map((col, c) => evalRes.a1[`${columnLetter(c)}${sheetRow}`] ?? null);
      const nonEmpty = cells.filter((v) => v !== null && v !== '');
      if (!nonEmpty.length) return;
      if (cells.some((v) => typeof v === 'string' && /^total$/i.test(v.trim()))) return;
      if (sheet.columns.some((col) => col.type === 'formula') && cells.every((v) => typeof v === 'string' && /^=/.test(v))) return;
      const sig = JSON.stringify(cells);
      if (seen.has(sig)) {
        issues.push({ kind: 'duplicate_rows', sheetId: sheet.id, sheet: sheet.name, cell: `${sheet.name}!A${sheetRow}`, message: `Row ${rIdx + 1} duplicates data row ${seen.get(sig)! + 1}.` });
      } else {
        seen.set(sig, rIdx);
      }
    });

    // Missing totals for numeric columns that look like money/quantity columns
    if (sheet.rows.length >= 2) {
      const lastIdx = sheet.rows.length - 1;
      const lastRowIsTotal = sheet.columns.some((col) => {
        const v = evalRes.a1[`${columnLetter(sheet.columns.findIndex((c) => c.key === col.key))}${lastIdx + 2}`];
        return typeof v === 'string' && /total/i.test(v);
      }) || sheet.rows[lastIdx] && Object.values(sheet.rows[lastIdx]!).some((v) => typeof v === 'string' && /^total$/i.test(v.trim()));
      sheet.columns.forEach((col, cIdx) => {
        if (col.type !== 'number' && col.type !== 'currency' && col.type !== 'formula') return;
        if (!TOTAL_HEADER_RE.test(col.header)) return;
        const letter = columnLetter(cIdx);
        let numericCount = 0;
        let hasTotalFormula = false;
        for (let rIdx = 0; rIdx < sheet.rows.length; rIdx++) {
          const raw = sheet.rows[rIdx]![col.key];
          const evaluated = evalRes.a1[`${letter}${rIdx + 2}`];
          if (typeof raw === 'string' && /^=\s*(SUM|SUBTOTAL|ROUND\s*\(\s*SUM)\s*\(/i.test(raw)) hasTotalFormula = true;
          if (typeof evaluated === 'number' && !(lastRowIsTotal && rIdx === lastIdx)) numericCount += 1;
        }
        if (numericCount >= 1 && !hasTotalFormula && !lastRowIsTotal) {
          issues.push({ kind: 'missing_total', sheetId: sheet.id, sheet: sheet.name, cell: `${sheet.name}!${letter}${sheet.rows.length + 1}`, message: `Column ${letter} (${col.header}) has no SUM total. Add a formula with set_column_formula or append a TOTAL row.` });
        }
      });
    }
  });

  const counts: Record<string, number> = {};
  issues.forEach((i) => { counts[i.kind] = (counts[i.kind] || 0) + 1; });
  const parts = Object.entries(counts).map(([k, n]) => `${n} ${k.replace(/_/g, ' ')}`);
  const summary = issues.length
    ? `Audit found ${issues.length} issue(s): ${parts.join(', ')}.`
    : 'Audit passed: no formula errors, missing totals, empty formula cells or duplicate rows.';
  return { ok: true, sheetId: targetSheets[0]!.id, sheetName: targetSheets[0]!.name, issues, errorCells, summary };
}

/* ----------------------------------- CSV ----------------------------------- */

export function sheetToCsv(bp: SpreadsheetBlueprint, sheetRef?: string, opts: { raw?: boolean } = {}): { ok: boolean; csv: string; sheetName: string; error?: string } {
  const sheet = resolveSheet(bp, sheetRef);
  if (!sheet) return { ok: false, csv: '', sheetName: '', error: 'Sheet not found.' };
  const evalRes = evaluateSheet(sheet);
  const lines: string[] = [];
  lines.push(sheet.columns.map((c) => csvEscapeCell(c.header)).join(','));
  sheet.rows.forEach((row, rIdx) => {
    const cells = sheet.columns.map((col, cIdx) => {
      if (opts.raw) return csvEscapeCell(row[col.key] ?? '');
      const v = evalRes.a1[`${columnLetter(cIdx)}${rIdx + 2}`] ?? '';
      return csvEscapeCell(v);
    });
    lines.push(cells.join(','));
  });
  return { ok: true, csv: lines.join('\r\n'), sheetName: sheet.name };
}

export function rowsFromCsvText(text: string): string[][] {
  return parseCsvRows(String(text || ''), 50000);
}

/** Plain HTML table for print-ready PDF export. */
export function sheetPrintHtml(bp: SpreadsheetBlueprint, sheetRef?: string): { ok: boolean; html: string; error?: string } {
  const sheet = resolveSheet(bp, sheetRef);
  if (!sheet) return { ok: false, html: '', error: 'Sheet not found.' };
  const evalRes = evaluateSheet(sheet);
  const head = `<tr>${sheet.columns.map((c, i) => `<th><small>${columnLetter(i)}</small> ${escapeHtmlText(c.header)}</th>`).join('')}</tr>`;
  const body = sheet.rows.map((_row, rIdx) => {
    const cells = sheet.columns.map((col, cIdx) => {
      const v = evalRes.a1[`${columnLetter(cIdx)}${rIdx + 2}`];
      const cls = typeof v === 'number' ? 'num' : (isFormulaError(v) ? 'err' : '');
      return `<td class="${cls}">${escapeHtmlText(v === null || v === undefined ? '' : String(typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v))}</td>`;
    }).join('');
    return `<tr>${cells}</tr>`;
  }).join('');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>${escapeHtmlText(bp.title)} — ${escapeHtmlText(sheet.name)}</title>
<style>body{font-family:Arial,Helvetica,sans-serif;margin:22px;color:#1b1b1b}h1{font-size:18px;margin:0 0 4px}small{font-size:9px;color:#888}table{border-collapse:collapse;width:100%;font-size:11px;margin-top:12px}th,td{border:1px solid #d5d5d5;padding:5px 7px;text-align:left;vertical-align:top}th{background:#f2f2ef;font-weight:700}td.num{text-align:right;font-variant-numeric:tabular-nums}td.err{color:#b91c1c;font-weight:700}.foot{margin-top:10px;font-size:9px;color:#888}</style></head>
<body><h1>${escapeHtmlText(bp.title)}</h1><div class="foot">Sheet: ${escapeHtmlText(sheet.name)} · ${sheet.rows.length} rows · generated locally by Quiktools</div>
<table><thead>${head}</thead><tbody>${body}</tbody></table></body></html>`;
  return { ok: true, html };
}

function escapeHtmlText(v: string): string {
  return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

export function blueprintSummary(bp: SpreadsheetBlueprint): string {
  const sheet = resolveSheet(bp) || bp.sheets[0]!;
  return `${bp.title} · ${sheet.name} · ${sheet.rows.length} rows · ${sheet.columns.length} columns`;
}

export function sheetTouchedCount(bp: SpreadsheetBlueprint): number {
  return bp.userTouchedCells.length;
}

export function touchCellInBlueprint(bp: SpreadsheetBlueprint, sheetRef: string, cellKey: string, value: SheetCellValue): SpreadsheetBlueprint {
  const result = applySheetPatch(bp, {
    sheetId: sheetRef,
    ops: [{
      op: 'update_cells',
      cells: [{ cell: cellKey, value }],
    }],
  }, { force: true });
  const next = result.ok ? result.blueprint : cloneSpreadsheet(bp);
  if (!next.userTouchedCells.includes(cellKey)) next.userTouchedCells.push(cellKey);
  return next;
}

export { cloneSheetTab };
