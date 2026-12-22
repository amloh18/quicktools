/* Active spreadsheet session shared by chat, sidebar UI and agent tools.
   Persistence boundary: guests stay in sessionStorage (ephemeral, cleared on tab close);
   logged-in users persist in user-scoped localStorage namespaced by userId. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { SheetCellValue, SpreadsheetBlueprint } from './spreadsheet-model';
import { cloneSpreadsheet, validateSpreadsheetBlueprint, columnLetter } from './spreadsheet-model';
import {
  applySheetPatch, blueprintFromRows, resolveSheet, sheetManifest, type SheetConflict, type SheetPatchResult,
} from './spreadsheet-engine';
import { templateBlueprint } from './sheet-templates';
import { evaluateSheet } from './formula';
import { blueprintFromCsvText, blueprintFromFile } from './spreadsheet-io';
import { UndoStack, UNDO_LIMIT } from './undo';

export type SheetPanel = 'preview' | 'templates' | 'structure' | 'data' | 'export';

export interface SheetSessionAuth {
  isLoggedIn: boolean;
  userId: string | null;
}

export interface SheetSessionSnapshot {
  active: SpreadsheetBlueprint | null;
  panel: SheetPanel;
  aiCells: string[];
  conflicts: SheetConflict[];
  canUndo: boolean;
  persistence: 'guest' | 'account';
}

const GUEST_KEY = 'qt_guest_sheets_v1';
const USER_KEY_PREFIX = 'quiktools_user_sheets_v1:';
const MAX_SAVED_SHEETS = 30;

let active: SpreadsheetBlueprint | null = null;
let panel: SheetPanel = 'preview';
let aiCells = new Set<string>();
let conflicts: SheetConflict[] = [];
const undoStack = new UndoStack<string>(UNDO_LIMIT);
const listeners = new Set<(snap: SheetSessionSnapshot) => void>();

export function currentSheetAuth(): SheetSessionAuth {
  try {
    const w = (globalThis as any).window;
    const h = w && w.QuikHarness;
    if (h && typeof h.getAuth === 'function') {
      const a = h.getAuth();
      return { isLoggedIn: !!(a && a.isLoggedIn), userId: a && a.userId ? String(a.userId) : null };
    }
  } catch { /* treat as guest */ }
  return { isLoggedIn: false, userId: null };
}

function persistenceFor(auth: SheetSessionAuth): 'guest' | 'account' {
  return auth.isLoggedIn && auth.userId ? 'account' : 'guest';
}

function storeKey(auth: SheetSessionAuth): string {
  return persistenceFor(auth) === 'account' ? `${USER_KEY_PREFIX}${auth.userId}` : GUEST_KEY;
}

function readRaw(auth: SheetSessionAuth): string | null {
  try {
    if (persistenceFor(auth) === 'account') {
      if (typeof localStorage === 'undefined') return null;
      return localStorage.getItem(storeKey(auth));
    }
    if (typeof sessionStorage === 'undefined') return null;
    return sessionStorage.getItem(GUEST_KEY);
  } catch {
    return null;
  }
}

function writeRaw(auth: SheetSessionAuth, value: string): boolean {
  try {
    if (persistenceFor(auth) === 'account') {
      if (typeof localStorage === 'undefined') return false;
      localStorage.setItem(storeKey(auth), value);
      return true;
    }
    if (typeof sessionStorage === 'undefined') return false;
    sessionStorage.setItem(GUEST_KEY, value);
    return true;
  } catch {
    return false;
  }
}

export function loadSavedSheets(auth: SheetSessionAuth = currentSheetAuth()): SpreadsheetBlueprint[] {
  const raw = readRaw(auth);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: SpreadsheetBlueprint[] = [];
    parsed.forEach((item) => {
      const v = validateSpreadsheetBlueprint(item);
      if (v.ok && v.blueprint) out.push(v.blueprint);
    });
    return out.slice(0, MAX_SAVED_SHEETS);
  } catch {
    return [];
  }
}

function saveSheets(list: SpreadsheetBlueprint[], auth: SheetSessionAuth = currentSheetAuth()): boolean {
  const clean = list.slice(0, MAX_SAVED_SHEETS);
  return writeRaw(auth, JSON.stringify(clean));
}

function persistActive(): boolean {
  if (!active) return false;
  const auth = currentSheetAuth();
  const list = loadSavedSheets(auth).filter((b) => b.id !== active!.id);
  return saveSheets([cloneSpreadsheet(active), ...list], auth);
}

function snapshot(): SheetSessionSnapshot {
  return {
    active: active ? cloneSpreadsheet(active) : null,
    panel,
    aiCells: Array.from(aiCells),
    conflicts: conflicts.slice(),
    canUndo: undoStack.canUndo(),
    persistence: persistenceFor(currentSheetAuth()),
  };
}

function emit(): void {
  const snap = snapshot();
  listeners.forEach((fn) => {
    try { fn(snap); } catch { /* listener errors must not break the session */ }
  });
}

function failedResult(error: string, blueprint: SpreadsheetBlueprint | null): SheetPatchResult {
  return {
    ok: false,
    error,
    blueprint: blueprint ? cloneSpreadsheet(blueprint) : {
      id: 'sheet_none', kind: 'spreadsheet', title: 'No spreadsheet', activeSheetId: 'none', sheets: [], userTouchedCells: [], version: 0,
    },
    changedCells: [],
    changedSheets: [],
    conflicts: [],
    skipped: [],
  };
}

export interface ActiveSheetTable {
  name: string;
  title: string;
  headers: string[];
  rows: string[][];
}

/** Evaluated table for the Create in Bulk handoff (headers + values). */
export function activeSheetTable(bp: SpreadsheetBlueprint | null = active, sheetRef?: string): ActiveSheetTable | null {
  if (!bp) return null;
  const sheet = resolveSheet(bp, sheetRef);
  if (!sheet) return null;
  const evalRes = evaluateSheet(sheet);
  const headers = sheet.columns.map((c) => c.header);
  const rows: string[][] = [];
  for (let r = 0; r < sheet.rows.length; r++) {
    const sheetRow = r + 2;
    const row = sheet.columns.map((col, c) => {
      const v = evalRes.a1[`${columnLetter(c)}${sheetRow}`];
      return v === null || v === undefined ? '' : String(typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);
    });
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  return { name: `${bp.title} · ${sheet.name}`, title: bp.title, headers, rows };
}

export const sheetSession = {
  getActive(): SpreadsheetBlueprint | null {
    return active ? cloneSpreadsheet(active) : null;
  },
  getPanel(): SheetPanel {
    return panel;
  },
  setPanel(next: SheetPanel): void {
    panel = next;
    emit();
  },
  subscribe(fn: (snap: SheetSessionSnapshot) => void): () => void {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },
  snapshot,
  canUndo(): boolean {
    return undoStack.canUndo();
  },
  undoDepth(): number {
    return undoStack.size();
  },
  persistenceLabel(): string {
    return persistenceFor(currentSheetAuth()) === 'account'
      ? 'Saved to your account'
      : 'Guest session only — sign in to keep workbooks';
  },
  open(bp: SpreadsheetBlueprint, opts: { pushUndo?: boolean; panel?: SheetPanel } = {}): SpreadsheetBlueprint | null {
    const v = validateSpreadsheetBlueprint(bp);
    if (!v.ok || !v.blueprint) return null;
    if (active && opts.pushUndo !== false) undoStack.push(JSON.stringify(active));
    active = cloneSpreadsheet(v.blueprint);
    panel = opts.panel || 'preview';
    aiCells = new Set();
    conflicts = [];
    persistActive();
    emit();
    return cloneSpreadsheet(active);
  },
  openTemplate(templateId: string, title?: string): SpreadsheetBlueprint | null {
    const bp = templateBlueprint(templateId);
    if (!bp) return null;
    if (title) bp.title = title.slice(0, 160);
    return sheetSession.open(bp, { pushUndo: true, panel: 'preview' });
  },
  openFromRows(title: string, rows: string[][], opts: { sheetName?: string; templateId?: string } = {}): SpreadsheetBlueprint | null {
    const bp = blueprintFromRows(title, rows, opts);
    return sheetSession.open(bp, { pushUndo: true, panel: 'preview' });
  },
  async importCsvText(text: string, title = 'Imported sheet'): Promise<SpreadsheetBlueprint | null> {
    const bp = await blueprintFromCsvText(title, text);
    return sheetSession.open(bp, { pushUndo: true, panel: 'preview' });
  },
  async importFile(file: File): Promise<{ ok: boolean; blueprint?: SpreadsheetBlueprint | null; error?: string }> {
    const res = await blueprintFromFile(file);
    if (!res.ok || !res.blueprint) return { ok: false, error: res.error || 'The spreadsheet could not be imported.' };
    const bp = sheetSession.open(res.blueprint, { pushUndo: true, panel: 'preview' });
    return { ok: !!bp, blueprint: bp };
  },
  patch(rawPatch: unknown, opts: { force?: boolean; source?: 'ai' | 'user' | 'tool' } = {}): SheetPatchResult {
    if (!active) return failedResult('No spreadsheet is open. Call sheet.create first.', null);
    // A user edit is always allowed on protected cells; AI/tool patches must respect protection.
    const result = applySheetPatch(active, rawPatch, { force: !!opts.force || opts.source === 'user' });
    if (!result.ok) return result;
    if (result.changedCells.length || result.changedSheets.length) {
      undoStack.push(JSON.stringify(active));
    }
    let next = result.blueprint;
    if (opts.source === 'user' && result.changedCells.length) {
      const touched = new Set(next.userTouchedCells);
      result.changedCells.forEach((c) => touched.add(c));
      next = { ...next, userTouchedCells: Array.from(touched) };
    }
    active = cloneSpreadsheet(next);
    if (opts.source === 'user') {
      aiCells = new Set();
    } else if (result.changedCells.length) {
      aiCells = new Set(result.changedCells);
    }
    conflicts = result.conflicts;
    persistActive();
    emit();
    return { ...result, blueprint: cloneSpreadsheet(active) };
  },
  /** User edit of one cell from the grid or row form. Marks the cell as user touched. */
  setCell(sheetRef: string | undefined, columnKey: string, dataRow0: number, value: SheetCellValue): SheetPatchResult {
    if (!active) return failedResult('No spreadsheet is open.', null);
    const sheet = resolveSheet(active, sheetRef) || active.sheets[0]!;
    return sheetSession.patch({
      sheetId: sheet.id,
      ops: [{ op: 'update_cells', cells: [{ row: dataRow0 + 1, column: columnKey, value }] }],
    }, { source: 'user' });
  },
  /** Replaces the active blueprint in place (used by Structure tab column reorder / rule edits). */
  replaceActive(next: SpreadsheetBlueprint, opts: { pushUndo?: boolean } = {}): SpreadsheetBlueprint | null {
    const v = validateSpreadsheetBlueprint(next);
    if (!v.ok || !v.blueprint) return null;
    if (active && opts.pushUndo !== false) undoStack.push(JSON.stringify(active));
    active = cloneSpreadsheet(v.blueprint);
    persistActive();
    emit();
    return cloneSpreadsheet(active);
  },
  setSheet(sheetId: string): void {
    if (!active) return;
    if (!active.sheets.some((s) => s.id === sheetId)) return;
    active = { ...cloneSpreadsheet(active), activeSheetId: sheetId };
    conflicts = [];
    persistActive();
    emit();
  },
  clearHighlights(): void {
    if (!aiCells.size && !conflicts.length) return;
    aiCells = new Set();
    emit();
  },
  undo(): boolean {
    if (!active) return false;
    const snap = undoStack.pop();
    if (!snap) return false;
    try {
      const parsed = JSON.parse(snap);
      const v = validateSpreadsheetBlueprint(parsed);
      if (!v.ok || !v.blueprint) return false;
      active = cloneSpreadsheet(v.blueprint);
      aiCells = new Set();
      conflicts = [];
      persistActive();
      emit();
      return true;
    } catch {
      return false;
    }
  },
  close(): void {
    if (!active) return;
    active = null;
    panel = 'preview';
    aiCells = new Set();
    conflicts = [];
    undoStack.clear();
    emit();
  },
  /** Called on login/logout: clears the visible workbook and undo stack without touching models. */
  clearView(): void {
    active = null;
    panel = 'preview';
    aiCells = new Set();
    conflicts = [];
    undoStack.clear();
    emit();
  },
  hasActive(): boolean {
    return !!active;
  },
  async loadLatestSaved(): Promise<SpreadsheetBlueprint | null> {
    const list = loadSavedSheets();
    if (!list.length) return null;
    return sheetSession.open(list[0]!, { pushUndo: false, panel: 'preview' });
  },
  saveNow(): boolean {
    return persistActive();
  },
  manifestOfActive(): ReturnType<typeof sheetManifest> | null {
    return active ? sheetManifest(active) : null;
  },
};

export type SheetSession = typeof sheetSession;
