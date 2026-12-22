/* Canonical spreadsheet model + strict Zod schemas (guide section 11). */
import { z } from 'zod';

export type SheetColumnType = 'text' | 'number' | 'currency' | 'percent' | 'date' | 'formula';
export type SheetCellValue = string | number | boolean | null;

export interface SheetColumn {
  key: string;
  header: string;
  type: SheetColumnType;
  format?: string;
  width?: number;
}

export interface ConditionalRule {
  columnKey: string;
  operator: '>' | '<' | '=' | 'contains' | 'empty';
  value: string | number;
  tone: 'positive' | 'warning' | 'danger' | 'accent';
}

export interface SheetTab {
  id: string;
  name: string;
  columns: SheetColumn[];
  rows: Array<Record<string, SheetCellValue>>;
  freezeHeaderRow?: boolean;
  conditionalRules?: ConditionalRule[];
}

export interface SpreadsheetBlueprint {
  id: string;
  kind: 'spreadsheet';
  title: string;
  templateId?: string;
  activeSheetId: string;
  sheets: SheetTab[];
  userTouchedCells: string[];
  version: number;
}

/* ------------------------------- Zod schemas ------------------------------- */

export const sheetCellValueSchema = z.union([z.string().max(4000), z.number(), z.boolean(), z.null()]);
export const sheetColumnTypeSchema = z.enum(['text', 'number', 'currency', 'percent', 'date', 'formula']);

export const sheetColumnSchema = z.object({
  key: z.string().trim().min(1).max(60).regex(/^[A-Za-z][A-Za-z0-9_]*$/, 'Column key must start with a letter and use letters, digits or underscore.'),
  header: z.string().trim().min(1).max(120),
  type: sheetColumnTypeSchema,
  format: z.string().max(40).optional(),
  width: z.number().int().min(30).max(600).optional(),
}).strict();

export const conditionalRuleSchema = z.object({
  columnKey: z.string().trim().min(1).max(60),
  operator: z.enum(['>', '<', '=', 'contains', 'empty']),
  value: z.union([z.string().max(200), z.number()]),
  tone: z.enum(['positive', 'warning', 'danger', 'accent']),
}).strict();

export const sheetRowSchema = z.record(z.string().min(1).max(60), sheetCellValueSchema);

export const sheetTabSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(80),
  columns: z.array(sheetColumnSchema).min(1).max(60),
  rows: z.array(sheetRowSchema).max(100000),
  freezeHeaderRow: z.boolean().optional(),
  conditionalRules: z.array(conditionalRuleSchema).max(60).optional(),
}).strict();

export const spreadsheetBlueprintSchema = z.object({
  id: z.string().trim().min(1).max(120),
  kind: z.literal('spreadsheet'),
  title: z.string().trim().min(1).max(160),
  templateId: z.string().trim().min(1).max(80).optional(),
  activeSheetId: z.string().trim().min(1).max(80),
  sheets: z.array(sheetTabSchema).min(1).max(40),
  userTouchedCells: z.array(z.string().trim().min(1).max(160)).max(50000),
  version: z.number().int().min(0).max(10000000),
}).strict();

export function validateSpreadsheetBlueprint(input: unknown): { ok: boolean; blueprint?: SpreadsheetBlueprint; error?: string } {
  const parsed = spreadsheetBlueprintSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
  return { ok: true, blueprint: parsed.data as SpreadsheetBlueprint };
}

export function cloneSheetTab(tab: SheetTab): SheetTab {
  return {
    ...tab,
    columns: tab.columns.map((c) => ({ ...c })),
    rows: tab.rows.map((r) => ({ ...r })),
    ...(tab.freezeHeaderRow !== undefined ? { freezeHeaderRow: tab.freezeHeaderRow } : {}),
    ...(tab.conditionalRules ? { conditionalRules: tab.conditionalRules.map((r) => ({ ...r })) } : {}),
  };
}

export function cloneSpreadsheet(bp: SpreadsheetBlueprint): SpreadsheetBlueprint {
  return {
    ...bp,
    sheets: bp.sheets.map(cloneSheetTab),
    userTouchedCells: bp.userTouchedCells.slice(),
  };
}

export function columnLetter(index: number): string {
  let n = Math.max(0, Math.floor(index));
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

export function columnIndexFromLetter(letter: string): number {
  const s = String(letter || '').toUpperCase().replace(/[^A-Z]/g, '');
  let n = 0;
  for (let i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
  return n - 1;
}

/** Sheet name + A1 address key used by userTouchedCells (for example Sheet1!C4). */
export function cellAddress(sheetName: string, columnIdx: number, sheetRow: number): string {
  return `${sheetName}!${columnLetter(columnIdx)}${sheetRow}`;
}

/** Data row index (0-based) → spreadsheet row number (header row is 1). */
export function dataRowToSheetRow(rowIndex0: number): number {
  return rowIndex0 + 2;
}

export function sheetRowToDataRow(sheetRow: number): number {
  return sheetRow - 2;
}
