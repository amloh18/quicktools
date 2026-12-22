/* Deterministic Excel-style formula evaluator (fallback + Node tests).
   The browser upgrades live values with lazy HyperFormula; this engine guarantees
   formula-first math everywhere and flags #DIV/0!, #REF!, #VALUE!, #NAME?, #N/A and #NUM!. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { SheetColumn, SheetTab, SpreadsheetBlueprint, SheetCellValue } from './spreadsheet-model';
import { columnLetter, columnIndexFromLetter, cellAddress, dataRowToSheetRow } from './spreadsheet-model';

export type FormulaErrorCode = '#DIV/0!' | '#REF!' | '#VALUE!' | '#NAME?' | '#N/A' | '#NUM!';

const ERROR_CODES = new Set<string>(['#DIV/0!', '#REF!', '#VALUE!', '#NAME?', '#N/A', '#NUM!']);

export type Scalar = string | number | boolean | null;
export interface RangeValue {
  __range: true;
  rows: Scalar[][];
  sheetName: string;
}
export type EvalValue = Scalar | RangeValue;

export function isFormulaError(v: unknown): v is FormulaErrorCode {
  return typeof v === 'string' && ERROR_CODES.has(v.toUpperCase());
}

export function errorCode(v: unknown): FormulaErrorCode | null {
  return isFormulaError(v) ? (String(v).toUpperCase() as FormulaErrorCode) : null;
}

function isRange(v: EvalValue): v is RangeValue {
  return typeof v === 'object' && v !== null && (v as RangeValue).__range === true;
}

function flatten(v: EvalValue): Scalar[] {
  if (isRange(v)) return v.rows.flat();
  return [v];
}

function firstScalar(v: EvalValue): Scalar {
  if (!isRange(v)) return v;
  for (const row of v.rows) for (const cell of row) if (cell !== null && cell !== '') return cell;
  return v.rows[0] && v.rows[0][0] !== undefined ? v.rows[0][0] : null;
}

function toNumber(v: EvalValue): number | FormulaErrorCode {
  const s = firstScalar(v);
  if (isFormulaError(s)) return s as FormulaErrorCode;
  if (s === null || s === '') return 0;
  if (typeof s === 'number') return Number.isFinite(s) ? s : '#NUM!';
  if (typeof s === 'boolean') return s ? 1 : 0;
  const cleaned = String(s).replace(/,/g, '').trim();
  if (cleaned === '') return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : '#VALUE!';
}

function toText(v: EvalValue): string | FormulaErrorCode {
  const s = firstScalar(v);
  if (isFormulaError(s)) return s as FormulaErrorCode;
  if (s === null) return '';
  if (typeof s === 'boolean') return s ? 'TRUE' : 'FALSE';
  return String(s);
}

function truthy(v: EvalValue): boolean | FormulaErrorCode {
  const s = firstScalar(v);
  if (isFormulaError(s)) return s as FormulaErrorCode;
  if (typeof s === 'boolean') return s;
  if (typeof s === 'number') return s !== 0;
  if (s === null || s === '') return false;
  const low = String(s).trim().toLowerCase();
  if (low === 'true') return true;
  if (low === 'false') return false;
  const n = Number(low);
  return Number.isFinite(n) ? n !== 0 : true;
}

/** Comparable values: numbers if both numeric, otherwise case-insensitive text. */
function compareValues(a: Scalar, b: Scalar): number {
  if (isFormulaError(a)) return String(a).localeCompare(String(b));
  if (isFormulaError(b)) return String(a).localeCompare(String(b));
  const na = typeof a === 'number' ? a : (typeof a === 'string' && a.trim() !== '' && Number.isFinite(Number(a)) ? Number(a) : NaN);
  const nb = typeof b === 'number' ? b : (typeof b === 'string' && b.trim() !== '' && Number.isFinite(Number(b)) ? Number(b) : NaN);
  const aNum = (a === null || a === '') ? 0 : (typeof a === 'number' || (typeof a === 'string' && a.trim() !== '' && Number.isFinite(Number(a))));
  const bNum = (b === null || b === '') ? 0 : (typeof b === 'number' || (typeof b === 'string' && b.trim() !== '' && Number.isFinite(Number(b))));
  if (aNum && bNum && !Number.isNaN(na) && !Number.isNaN(nb)) {
    if (na < nb) return -1;
    if (na > nb) return 1;
    return 0;
  }
  const sa = a === null ? '' : String(a).toLowerCase();
  const sb = b === null ? '' : String(b).toLowerCase();
  if (sa < sb) return -1;
  if (sa > sb) return 1;
  return 0;
}

function matchesCriteria(value: Scalar, criteria: Scalar): boolean {
  if (criteria === null || criteria === undefined) return value === null || value === '';
  if (typeof criteria === 'string') {
    const m = criteria.match(/^(>=|<=|<>|>|<|=)?([\s\S]*)$/);
    const op = (m && m[1]) || '=';
    const operandRaw = m && m[2] !== undefined ? m[2] : '';
    const operandNum = operandRaw.trim() !== '' && Number.isFinite(Number(operandRaw)) ? Number(operandRaw) : null;
    const operand: Scalar = operandNum !== null ? operandNum : operandRaw;
    if (op === '=' || op === '<>' || op === '') {
      let eq = false;
      if (typeof operand === 'string' && /[*?]/.test(operand)) {
        const re = new RegExp('^' + operand.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
        eq = re.test(String(value ?? ''));
      } else {
        const av = (value === null) ? '' : value;
        if (typeof operand === 'number') eq = Number(av) === operand && String(av).trim() !== '';
        else eq = String(av).toLowerCase() === String(operand).toLowerCase();
      }
      return op === '<>' ? !eq : eq;
    }
    const cmp = compareValues(value, operand);
    if (op === '>') return cmp > 0;
    if (op === '<') return cmp < 0;
    if (op === '>=') return cmp >= 0;
    if (op === '<=') return cmp <= 0;
    return false;
  }
  return compareValues(value, criteria) === 0;
}

function numericList(args: EvalValue[]): Array<number | FormulaErrorCode> {
  const out: Array<number | FormulaErrorCode> = [];
  const push = (v: Scalar, fromRange: boolean): void => {
    if (isFormulaError(v)) { out.push(v as FormulaErrorCode); return; }
    if (typeof v === 'number') { out.push(v); return; }
    if (typeof v === 'boolean') { out.push(v ? 1 : 0); return; }
    if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v.replace(/,/g, '')))) {
      out.push(Number(v.replace(/,/g, '')));
      return;
    }
    if (!fromRange && typeof v === 'string') out.push('#VALUE!');
  };
  args.forEach((a) => {
    if (isRange(a)) a.rows.flat().forEach((v) => push(v, true));
    else push(a, false);
  });
  return out;
}

function sumArgs(args: EvalValue[]): number | FormulaErrorCode {
  let total = 0;
  for (const v of numericList(args)) {
    if (typeof v === 'string') return v;
    total += v;
  }
  return total;
}

function roundTo(x: number, digits: number, mode: 'round' | 'up' | 'down'): number {
  const f = Math.pow(10, digits);
  const scaled = x * f;
  const eps = 1e-9;
  let r: number;
  if (mode === 'up') r = Math.sign(scaled) * Math.ceil(Math.abs(scaled) - eps);
  else if (mode === 'down') r = Math.sign(scaled) * Math.floor(Math.abs(scaled) + eps);
  else r = Math.round(scaled + Math.sign(scaled) * eps);
  return r / f;
}

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseDateLike(v: Scalar): Date | null {
  if (typeof v === 'number') {
    // Excel serial date (days since 1899-12-30)
    const ms = Math.round((v - 25569) * 86400 * 1000);
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof v !== 'string' || !v.trim()) return null;
  const s = v.trim();
  const d = new Date(/^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) + 'T00:00:00' : s);
  return Number.isNaN(d.getTime()) ? null : d;
}

const FUNCTIONS: Record<string, (args: EvalValue[]) => EvalValue> = {
  SUM: (args) => sumArgs(args),
  PRODUCT: (args) => {
    let p = 1; let any = false;
    for (const v of numericList(args)) { if (typeof v === 'string') return v; p *= v; any = true; }
    return any ? p : 0;
  },
  AVERAGE: (args) => {
    const list = numericList(args);
    let total = 0; let count = 0;
    for (const v of list) { if (typeof v === 'string') return v; total += v; count += 1; }
    return count ? total / count : '#DIV/0!';
  },
  MIN: (args) => {
    const list = numericList(args).filter((v): v is number => typeof v === 'number');
    const err = numericList(args).find((v) => typeof v === 'string');
    if (err) return err as FormulaErrorCode;
    return list.length ? Math.min(...list) : 0;
  },
  MAX: (args) => {
    const raw = numericList(args);
    const err = raw.find((v) => typeof v === 'string');
    if (err) return err as FormulaErrorCode;
    const list = raw.filter((v): v is number => typeof v === 'number');
    return list.length ? Math.max(...list) : 0;
  },
  MEDIAN: (args) => {
    const raw = numericList(args);
    const err = raw.find((v) => typeof v === 'string');
    if (err) return err as FormulaErrorCode;
    const list = raw.filter((v): v is number => typeof v === 'number').sort((a, b) => a - b);
    if (!list.length) return '#NUM!';
    const mid = Math.floor(list.length / 2);
    return list.length % 2 ? list[mid]! : (list[mid - 1]! + list[mid]!) / 2;
  },
  COUNT: (args) => numericList(args).filter((v) => typeof v === 'number').length,
  COUNTA: (args) => flattenArgs(args).filter((v) => v !== null && v !== '').length,
  COUNTIF: (args) => {
    const range = args[0];
    const criteria = args[1] !== undefined ? firstScalar(args[1]) : null;
    if (!range || !isRange(range)) return '#VALUE!';
    return flatten(range).filter((v) => !isFormulaError(v) && matchesCriteria(v, criteria)).length;
  },
  SUMIF: (args) => {
    const range = args[0];
    const criteria = args[1] !== undefined ? firstScalar(args[1]) : null;
    if (!range || !isRange(range)) return '#VALUE!';
    const cells = flatten(range);
    const sumCells = args[2] !== undefined ? flatten(args[2]) : cells;
    let total = 0;
    cells.forEach((v, i) => {
      if (isFormulaError(v) || !matchesCriteria(v, criteria)) return;
      const target = sumCells[i];
      if (isFormulaError(target)) return;
      if (typeof target === 'number') total += target;
      else if (typeof target === 'string' && target.trim() !== '' && Number.isFinite(Number(target))) total += Number(target);
    });
    return total;
  },
  IF: (args) => {
    const cond = args[0] !== undefined ? truthy(args[0]) : false;
    if (typeof cond === 'string') return cond as FormulaErrorCode;
    return cond ? (args[1] !== undefined ? firstScalar(args[1]) : true) : (args[2] !== undefined ? firstScalar(args[2]) : false);
  },
  IFERROR: (args) => {
    const v = args[0] !== undefined ? firstScalar(args[0]) : null;
    if (isFormulaError(v)) return args[1] !== undefined ? firstScalar(args[1]) : '';
    return v;
  },
  AND: (args) => {
    const vals = flattenArgs(args);
    if (!vals.length) return '#VALUE!';
    for (const v of vals) {
      const t = truthy(v);
      if (typeof t === 'string') return t as FormulaErrorCode;
      if (!t) return false;
    }
    return true;
  },
  OR: (args) => {
    const vals = flattenArgs(args);
    if (!vals.length) return '#VALUE!';
    let any = false;
    for (const v of vals) {
      const t = truthy(v);
      if (typeof t === 'string') return t as FormulaErrorCode;
      if (t) any = true;
    }
    return any;
  },
  NOT: (args) => {
    const t = args[0] !== undefined ? truthy(args[0]) : false;
    return typeof t === 'string' ? t : !t;
  },
  ABS: (args) => { const n = args[0] !== undefined ? toNumber(args[0]) : 0; return typeof n === 'number' ? Math.abs(n) : n; },
  INT: (args) => { const n = args[0] !== undefined ? toNumber(args[0]) : 0; return typeof n === 'number' ? Math.floor(n) : n; },
  ROUND: (args) => {
    const n = args[0] !== undefined ? toNumber(args[0]) : 0;
    const d = args[1] !== undefined ? toNumber(args[1]) : 0;
    if (typeof n !== 'number') return n;
    if (typeof d !== 'number') return d;
    return roundTo(n, Math.trunc(d), 'round');
  },
  ROUNDUP: (args) => {
    const n = args[0] !== undefined ? toNumber(args[0]) : 0;
    const d = args[1] !== undefined ? toNumber(args[1]) : 0;
    if (typeof n !== 'number') return n;
    if (typeof d !== 'number') return d;
    return roundTo(n, Math.trunc(d), 'up');
  },
  ROUNDDOWN: (args) => {
    const n = args[0] !== undefined ? toNumber(args[0]) : 0;
    const d = args[1] !== undefined ? toNumber(args[1]) : 0;
    if (typeof n !== 'number') return n;
    if (typeof d !== 'number') return d;
    return roundTo(n, Math.trunc(d), 'down');
  },
  MOD: (args) => {
    const a = args[0] !== undefined ? toNumber(args[0]) : 0;
    const b = args[1] !== undefined ? toNumber(args[1]) : 0;
    if (typeof a !== 'number') return a;
    if (typeof b !== 'number') return b;
    if (b === 0) return '#DIV/0!';
    return a - b * Math.floor(a / b);
  },
  POWER: (args) => {
    const a = args[0] !== undefined ? toNumber(args[0]) : 0;
    const b = args[1] !== undefined ? toNumber(args[1]) : 0;
    if (typeof a !== 'number') return a;
    if (typeof b !== 'number') return b;
    const r = Math.pow(a, b);
    return Number.isFinite(r) ? r : '#NUM!';
  },
  SQRT: (args) => {
    const a = args[0] !== undefined ? toNumber(args[0]) : 0;
    if (typeof a !== 'number') return a;
    return a < 0 ? '#NUM!' : Math.sqrt(a);
  },
  CONCAT: (args) => {
    let out = '';
    for (const v of flattenArgs(args)) {
      if (isFormulaError(v)) return v as FormulaErrorCode;
      if (v !== null) out += String(v);
    }
    return out;
  },
  CONCATENATE: (args) => FUNCTIONS.CONCAT!(args),
  LEN: (args) => { const t = args[0] !== undefined ? toText(args[0]) : ''; return typeof t === 'number' ? t : t.length; },
  UPPER: (args) => { const t = args[0] !== undefined ? toText(args[0]) : ''; return isFormulaError(t) ? t : t.toUpperCase(); },
  LOWER: (args) => { const t = args[0] !== undefined ? toText(args[0]) : ''; return isFormulaError(t) ? t : t.toLowerCase(); },
  TRIM: (args) => { const t = args[0] !== undefined ? toText(args[0]) : ''; return isFormulaError(t) ? t : t.trim().replace(/\s+/g, ' '); },
  TODAY: () => isoDate(new Date()),
  NOW: () => new Date().toISOString().slice(0, 19).replace('T', ' '),
  DATE: (args) => {
    const y = args[0] !== undefined ? toNumber(args[0]) : 0;
    const m = args[1] !== undefined ? toNumber(args[1]) : 1;
    const d = args[2] !== undefined ? toNumber(args[2]) : 1;
    if (typeof y !== 'number') return y;
    if (typeof m !== 'number') return m;
    if (typeof d !== 'number') return d;
    const dt = new Date(y, m - 1, d);
    return Number.isNaN(dt.getTime()) ? '#VALUE!' : isoDate(dt);
  },
  YEAR: (args) => { const dt = parseDateLike(args[0] !== undefined ? firstScalar(args[0]) : null); return dt ? dt.getFullYear() : '#VALUE!'; },
  MONTH: (args) => { const dt = parseDateLike(args[0] !== undefined ? firstScalar(args[0]) : null); return dt ? dt.getMonth() + 1 : '#VALUE!'; },
  DAY: (args) => { const dt = parseDateLike(args[0] !== undefined ? firstScalar(args[0]) : null); return dt ? dt.getDate() : '#VALUE!'; },
  ISBLANK: (args) => { const v = args[0] !== undefined ? firstScalar(args[0]) : null; return v === null || v === ''; },
  VLOOKUP: (args) => {
    const lookup = args[0] !== undefined ? firstScalar(args[0]) : null;
    const table = args[1];
    const colIdx = args[2] !== undefined ? toNumber(args[2]) : 1;
    const approx = args[3] !== undefined ? truthy(args[3]) : false;
    if (!table || !isRange(table)) return '#VALUE!';
    if (typeof colIdx !== 'number') return colIdx;
    if (colIdx < 1) return '#VALUE!';
    const rows = table.rows;
    let matchRow: Scalar[] | null = null;
    if (approx === true) {
      for (const row of rows) {
        if (compareValues(row[0] ?? null, lookup) <= 0) matchRow = row;
        else break;
      }
    } else {
      matchRow = rows.find((row) => compareValues(row[0] ?? null, lookup) === 0) || null;
    }
    if (!matchRow) return '#N/A';
    const val = matchRow[colIdx - 1];
    return val === undefined ? '#REF!' : val;
  },
  XLOOKUP: (args) => {
    const lookup = args[0] !== undefined ? firstScalar(args[0]) : null;
    const lookupRange = args[1];
    const returnRange = args[2];
    const notFound = args[3] !== undefined ? firstScalar(args[3]) : '#N/A';
    if (!lookupRange || !isRange(lookupRange) || !returnRange || !isRange(returnRange)) return '#VALUE!';
    const keys = flatten(lookupRange);
    const values = flatten(returnRange);
    const idx = keys.findIndex((k) => compareValues(k, lookup) === 0);
    if (idx < 0) return notFound;
    return values[idx] !== undefined ? values[idx]! : '#REF!';
  },
};

function flattenArgs(args: EvalValue[]): Scalar[] {
  const out: Scalar[] = [];
  args.forEach((a) => { if (isRange(a)) out.push(...a.rows.flat()); else out.push(a); });
  return out;
}

/* --------------------------------- Tokenizer ------------------------------- */

type TokenType = 'num' | 'str' | 'bool' | 'err' | 'ident' | 'func' | 'ref' | 'op' | 'lparen' | 'rparen' | 'comma' | 'colon' | 'eof';

interface Token {
  type: TokenType;
  value: string;
  sheet?: string;
  col?: number;
  row?: number;
}

function tokenize(source: string): Token[] {
  const s = String(source || '');
  const tokens: Token[] = [];
  let i = 0;
  const isIdentStart = (ch: string) => /[A-Za-z_]/.test(ch);
  const isIdentChar = (ch: string) => /[A-Za-z0-9_.]/.test(ch);
  while (i < s.length) {
    const ch = s[i]!;
    if (/\s/.test(ch)) { i += 1; continue; }
    if (ch === '"') {
      let j = i + 1; let out = '';
      while (j < s.length) {
        if (s[j] === '"') {
          if (s[j + 1] === '"') { out += '"'; j += 2; continue; }
          break;
        }
        out += s[j]; j += 1;
      }
      if (j >= s.length) throw new Error('Unterminated string');
      tokens.push({ type: 'str', value: out });
      i = j + 1;
      continue;
    }
    if (ch === '#') {
      const m = s.slice(i).match(/^#[A-Za-z0-9\/!?]+/);
      if (!m) throw new Error('Bad error literal');
      tokens.push({ type: 'err', value: m[0].toUpperCase() });
      i += m[0].length;
      continue;
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(s[i + 1] || ''))) {
      const m = s.slice(i).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
      const text = m ? m[0] : ch;
      tokens.push({ type: 'num', value: text });
      i += text.length;
      continue;
    }
    if (ch === "'") {
      // Quoted sheet name 'My Sheet'!A1
      let j = i + 1; let name = '';
      while (j < s.length) {
        if (s[j] === "'") {
          if (s[j + 1] === "'") { name += "'"; j += 2; continue; }
          break;
        }
        name += s[j]; j += 1;
      }
      if (j >= s.length || s[j + 1] !== '!') throw new Error('Bad sheet reference');
      j += 2;
      const refMatch = s.slice(j).match(/^([A-Za-z]{1,3})(\d{1,7})/);
      if (!refMatch) throw new Error('Bad cell reference');
      tokens.push({ type: 'ref', value: refMatch[0], sheet: name, col: columnIndexFromLetter(refMatch[1]!), row: Number(refMatch[2]) });
      i = j + refMatch[0].length;
      continue;
    }
    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < s.length && isIdentChar(s[j]!)) j += 1;
      let word = s.slice(i, j);
      // Sheet prefix: Sheet2!A1
      if (s[j] === '!') {
        const refMatch = s.slice(j + 1).match(/^([A-Za-z]{1,3})(\d{1,7})/);
        if (!refMatch) throw new Error('Bad cell reference');
        tokens.push({ type: 'ref', value: refMatch[0], sheet: word, col: columnIndexFromLetter(refMatch[1]!), row: Number(refMatch[2]) });
        i = j + 1 + refMatch[0].length;
        continue;
      }
      // Cell ref: letters followed by digits only.
      const refMatch = word.match(/^([A-Za-z]{1,3})(\d{1,7})$/);
      if (refMatch) {
        tokens.push({ type: 'ref', value: word, col: columnIndexFromLetter(refMatch[1]!), row: Number(refMatch[2]) });
        i = j;
        continue;
      }
      if (s[j] === '(') {
        tokens.push({ type: 'func', value: word.toUpperCase() });
        i = j;
        continue;
      }
      const upper = word.toUpperCase();
      if (upper === 'TRUE' || upper === 'FALSE') {
        tokens.push({ type: 'bool', value: upper });
        i = j;
        continue;
      }
      tokens.push({ type: 'ident', value: upper });
      i = j;
      continue;
    }
    const two = s.slice(i, i + 2);
    if (two === '<=' || two === '>=' || two === '<>') {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if ('+-*/^&%=<>'.includes(ch)) { tokens.push({ type: 'op', value: ch }); i += 1; continue; }
    if (ch === '(') { tokens.push({ type: 'lparen', value: ch }); i += 1; continue; }
    if (ch === ')') { tokens.push({ type: 'rparen', value: ch }); i += 1; continue; }
    if (ch === ',') { tokens.push({ type: 'comma', value: ch }); i += 1; continue; }
    if (ch === ':') { tokens.push({ type: 'colon', value: ch }); i += 1; continue; }
    throw new Error(`Unexpected character ${ch}`);
  }
  tokens.push({ type: 'eof', value: '' });
  return tokens;
}

/* ---------------------------------- Parser --------------------------------- */

interface EvalContext {
  resolveCell: (sheetName: string, col: number, row: number) => Scalar | FormulaErrorCode;
  resolveRange: (sheetName: string, startCol: number, startRow: number, endCol: number, endRow: number) => RangeValue;
  currentSheet: string;
}

class Parser {
  private pos = 0;
  constructor(private readonly tokens: Token[], private readonly ctx: EvalContext) {}

  private peek(): Token { return this.tokens[this.pos]!; }
  private next(): Token { return this.tokens[this.pos++]!; }
  private expect(type: TokenType): Token {
    const t = this.peek();
    if (t.type !== type) throw new Error(`Expected ${type}`);
    this.pos += 1;
    return t;
  }

  parse(): EvalValue {
    const value = this.parseComparison();
    if (this.peek().type !== 'eof') throw new Error('Unexpected token');
    return value;
  }

  private parseComparison(): EvalValue {
    let left = this.parseConcat();
    for (;;) {
      const t = this.peek();
      if (t.type !== 'op' || !['=', '<>', '<', '>', '<=', '>='].includes(t.value)) break;
      this.next();
      const right = this.parseConcat();
      left = this.compareOp(t.value, left, right);
    }
    return left;
  }

  private compareOp(op: string, left: EvalValue, right: EvalValue): EvalValue {
    const a = firstScalar(left);
    const b = firstScalar(right);
    if (isFormulaError(a)) return a as FormulaErrorCode;
    if (isFormulaError(b)) return b as FormulaErrorCode;
    const cmp = compareValues(a, b);
    if (op === '=') return cmp === 0;
    if (op === '<>') return cmp !== 0;
    if (op === '<') return cmp < 0;
    if (op === '>') return cmp > 0;
    if (op === '<=') return cmp <= 0;
    return cmp >= 0;
  }

  private parseConcat(): EvalValue {
    let left = this.parseAdditive();
    while (this.peek().type === 'op' && this.peek().value === '&') {
      this.next();
      const right = this.parseAdditive();
      const a = toText(left);
      if (isFormulaError(a)) return a as FormulaErrorCode;
      const b = toText(right);
      if (isFormulaError(b)) return b as FormulaErrorCode;
      left = String(a) + String(b);
    }
    return left;
  }

  private parseAdditive(): EvalValue {
    let left = this.parseMultiplicative();
    while (this.peek().type === 'op' && (this.peek().value === '+' || this.peek().value === '-')) {
      const op = this.next().value;
      const right = this.parseMultiplicative();
      const a = toNumber(left);
      if (typeof a === 'string') return a as FormulaErrorCode;
      const b = toNumber(right);
      if (typeof b === 'string') return b as FormulaErrorCode;
      left = op === '+' ? a + b : a - b;
    }
    return left;
  }

  private parseMultiplicative(): EvalValue {
    let left = this.parsePower();
    while (this.peek().type === 'op' && (this.peek().value === '*' || this.peek().value === '/')) {
      const op = this.next().value;
      const right = this.parsePower();
      const a = toNumber(left);
      if (typeof a === 'string') return a as FormulaErrorCode;
      const b = toNumber(right);
      if (typeof b === 'string') return b as FormulaErrorCode;
      if (op === '/') {
        if (b === 0) return '#DIV/0!';
        left = a / b;
      } else {
        left = a * b;
      }
    }
    return left;
  }

  private parsePower(): EvalValue {
    let left = this.parseUnary();
    while (this.peek().type === 'op' && this.peek().value === '^') {
      this.next();
      const right = this.parseUnary();
      const a = toNumber(left);
      if (typeof a === 'string') return a as FormulaErrorCode;
      const b = toNumber(right);
      if (typeof b === 'string') return b as FormulaErrorCode;
      const r = Math.pow(a, b);
      left = Number.isFinite(r) ? r : '#NUM!';
    }
    return left;
  }

  private parseUnary(): EvalValue {
    const t = this.peek();
    if (t.type === 'op' && (t.value === '+' || t.value === '-')) {
      this.next();
      const v = this.parseUnary();
      const n = toNumber(v);
      if (typeof n === 'string') return n as FormulaErrorCode;
      return t.value === '-' ? -n : n;
    }
    return this.parsePostfix();
  }

  private parsePostfix(): EvalValue {
    let v = this.parsePrimary();
    while (this.peek().type === 'op' && this.peek().value === '%') {
      this.next();
      const n = toNumber(v);
      if (typeof n === 'string') return n as FormulaErrorCode;
      v = n / 100;
    }
    return v;
  }

  private parsePrimary(): EvalValue {
    const t = this.peek();
    if (t.type === 'num') { this.next(); return Number(t.value); }
    if (t.type === 'str') { this.next(); return t.value; }
    if (t.type === 'bool') { this.next(); return t.value === 'TRUE'; }
    if (t.type === 'err') { this.next(); return isFormulaError(t.value) ? (t.value as FormulaErrorCode) : '#VALUE!'; }
    if (t.type === 'lparen') {
      this.next();
      const v = this.parseComparison();
      this.expect('rparen');
      return v;
    }
    if (t.type === 'ref') {
      this.next();
      const sheetName = t.sheet || this.ctx.currentSheet;
      const startCol = t.col!;
      const startRow = t.row!;
      if (this.peek().type === 'colon') {
        this.next();
        const end = this.peek();
        if (end.type !== 'ref') throw new Error('Bad range');
        this.next();
        return this.ctx.resolveRange(sheetName, Math.min(startCol, end.col!), Math.min(startRow, end.row!), Math.max(startCol, end.col!), Math.max(startRow, end.row!));
      }
      return this.ctx.resolveCell(sheetName, startCol, startRow);
    }
    if (t.type === 'func') {
      this.next();
      this.expect('lparen');
      const args: EvalValue[] = [];
      if (this.peek().type !== 'rparen') {
        for (;;) {
          args.push(this.parseComparison());
          if (this.peek().type === 'comma') { this.next(); continue; }
          break;
        }
      }
      this.expect('rparen');
      const fn = FUNCTIONS[t.value];
      if (!fn) return '#NAME?';
      return fn(args);
    }
    if (t.type === 'ident') {
      this.next();
      const lower = t.value;
      if (lower === 'PI') return Math.PI;
      return '#NAME?';
    }
    throw new Error('Unexpected token in formula');
  }
}

/* ------------------------------- Public API -------------------------------- */

export function evaluateFormula(expression: string, ctx: EvalContext): Scalar {
  const src = String(expression || '').replace(/^=/, '').trim();
  if (!src) return null;
  try {
    const tokens = tokenize(src);
    const parser = new Parser(tokens, ctx);
    const value = parser.parse();
    return firstScalar(value);
  } catch {
    // Unknown function names get #NAME?; other syntax issues get #VALUE!.
    if (/\b[A-Za-z_][A-Za-z0-9_.]*\s*\(/.test(src) && !Object.keys(FUNCTIONS).some((fn) => new RegExp(`\\b${fn}\\s*\\(`, 'i').test(src))) return '#NAME?';
    return '#VALUE!';
  }
}

export interface SheetEvalResult {
  sheetId: string;
  sheetName: string;
  /** A1 keys relative to the sheet name, e.g. Sheet1!C4. */
  values: Record<string, Scalar>;
  /** Header row (index 0) + data rows (index 1..n), evaluated. */
  grid: Scalar[][];
  /** A1 keys (without sheet prefix) mapped to evaluated values, e.g. C4. */
  a1: Record<string, Scalar>;
  errors: Array<{ sheetId: string; sheet: string; cell: string; formula: string; error: FormulaErrorCode }>;
  formulaColumns: string[];
}

type SheetLookup = (name: string) => SheetTab | null;

function runSheetEval(sheet: SheetTab, getSheet: SheetLookup | null): SheetEvalResult {
  const cache = new Map<string, Scalar>();
  const visiting = new Set<string>();
  const errors: Array<{ sheetId: string; sheet: string; cell: string; formula: string; error: FormulaErrorCode }> = [];
  const resolvers = new Map<string, { cell: (col: number, sheetRow: number) => Scalar | FormulaErrorCode; range: (c1: number, r1: number, c2: number, r2: number) => RangeValue }>();

  const resolverFor = (tab: SheetTab) => {
    const found = resolvers.get(tab.name);
    if (found) return found;

    const resolveCell = (col: number, sheetRow: number): Scalar | FormulaErrorCode => {
      if (col < 0 || col >= tab.columns.length) return '#REF!';
      if (sheetRow < 1) return '#REF!';
      const header = tab.columns[col]!;
      if (sheetRow === 1) return header.header;
      const rowIdx = sheetRow - 2;
      if (rowIdx >= tab.rows.length) return null;
      const key = `${columnLetter(col)}${sheetRow}`;
      const cacheKey = `${tab.name}!${key}`;
      if (cache.has(cacheKey)) return cache.get(cacheKey)!;
      const raw = tab.rows[rowIdx]![header.key];
      let value: Scalar;
      if (typeof raw === 'string' && raw.trim().startsWith('=')) {
        if (visiting.has(cacheKey)) {
          value = '#REF!';
        } else {
          visiting.add(cacheKey);
          value = evaluateFormula(raw, {
            currentSheet: tab.name,
            resolveCell: (sheetName, c, r) => {
              const target = sheetName && sheetName.toLowerCase() !== tab.name.toLowerCase() ? (getSheet ? getSheet(sheetName) : null) : tab;
              if (!target) return '#REF!';
              return resolverFor(target).cell(c, r);
            },
            resolveRange: (sheetName, c1, r1, c2, r2) => {
              const target = sheetName && sheetName.toLowerCase() !== tab.name.toLowerCase() ? (getSheet ? getSheet(sheetName) : null) : tab;
              if (!target) return { __range: true, rows: [], sheetName: tab.name };
              return resolverFor(target).range(c1, r1, c2, r2);
            },
          });
          visiting.delete(cacheKey);
          if (isFormulaError(value)) {
            errors.push({ sheetId: tab.id, sheet: tab.name, cell: `${tab.name}!${key}`, formula: raw, error: value as FormulaErrorCode });
          }
        }
      } else if (raw === undefined || raw === '') {
        value = null;
      } else {
        value = raw;
      }
      cache.set(cacheKey, value);
      return value;
    };

    const resolveRange = (c1: number, r1: number, c2: number, r2: number): RangeValue => {
      const rows: Scalar[][] = [];
      const maxCol = Math.min(c2, tab.columns.length - 1);
      for (let r = r1; r <= r2; r++) {
        const row: Scalar[] = [];
        for (let c = c1; c <= maxCol; c++) {
          const v = resolveCell(c, r);
          row.push(isFormulaError(v) ? (v as FormulaErrorCode) : v);
        }
        rows.push(row);
      }
      return { __range: true, rows, sheetName: tab.name };
    };

    const entry = { cell: resolveCell, range: resolveRange };
    resolvers.set(tab.name, entry);
    return entry;
  };

  const resolveCell = (col: number, sheetRow: number): Scalar | FormulaErrorCode => resolverFor(sheet).cell(col, sheetRow);

  const grid: Scalar[][] = [];
  const a1: Record<string, Scalar> = {};
  const values: Record<string, Scalar> = {};
  // Header row
  const headerRow: Scalar[] = [];
  sheet.columns.forEach((col, c) => {
    headerRow.push(col.header);
    a1[`${columnLetter(c)}1`] = col.header;
    values[cellAddress(sheet.name, c, 1)] = col.header;
  });
  grid.push(headerRow);
  for (let r = 0; r < sheet.rows.length; r++) {
    const sheetRow = dataRowToSheetRow(r);
    const outRow: Scalar[] = [];
    sheet.columns.forEach((col, c) => {
      const v = resolveCell(c, sheetRow);
      const scalar: Scalar = isFormulaError(v) ? (v as string) : (v as Scalar);
      outRow.push(scalar);
      const key = `${columnLetter(c)}${sheetRow}`;
      a1[key] = scalar;
      values[`${sheet.name}!${key}`] = scalar;
    });
    grid.push(outRow);
  }
  // Evaluate formula cells that are not part of the grid pass? resolveCell already computed all grid cells.
  const formulaColumns = sheet.columns.filter((c) => c.type === 'formula').map((c) => c.key);
  // De-duplicate circular errors (a cycle can be reported from each leg).
  const seenErrors = new Set<string>();
  const uniqueErrors = errors.filter((e) => {
    if (seenErrors.has(e.cell)) return false;
    seenErrors.add(e.cell);
    return true;
  });
  return { sheetId: sheet.id, sheetName: sheet.name, values, grid, a1, errors: uniqueErrors, formulaColumns };
}

export function evaluateSheet(sheet: SheetTab): SheetEvalResult {
  return runSheetEval(sheet, null);
}

export interface WorkbookEvalResult {
  sheets: Record<string, SheetEvalResult>;
  errors: Array<{ sheetId: string; sheet: string; cell: string; formula: string; error: FormulaErrorCode }>;
}

/** Evaluates every sheet in a workbook. Cross-sheet refs resolve against other sheets. */
export function evaluateWorkbook(bp: SpreadsheetBlueprint): WorkbookEvalResult {
  const results: Record<string, SheetEvalResult> = {};
  const byName = new Map<string, SheetTab>();
  bp.sheets.forEach((s) => byName.set(s.name.toLowerCase(), s));
  const getSheet: SheetLookup = (name) => byName.get(String(name || '').toLowerCase()) || null;
  bp.sheets.forEach((sheet) => {
    results[sheet.id] = runSheetEval(sheet, getSheet);
  });
  const errors = bp.sheets.flatMap((s) => results[s.id]!.errors);
  return { sheets: results, errors };
}

/* ----------------------------- Display formatting -------------------------- */

export function formatCellDisplay(value: Scalar, column?: SheetColumn | null): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (typeof value !== 'number') return String(value);
  if (!column) return String(Math.round(value * 1e6) / 1e6);
  const format = column.format || '';
  if (column.type === 'percent') {
    const digits = decimalDigits(format) || 0;
    return `${(value * 100).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
  }
  if (column.type === 'currency') {
    const sym = currencySymbol(format);
    const digits = /0\.00/.test(format) ? 2 : (decimalDigits(format) || 0);
    return `${sym}${value.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
  }
  if (column.type === 'date') {
    const m = String(format || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return m[0];
    return String(value);
  }
  if (column.type === 'formula' || column.type === 'number') {
    const digits = decimalDigits(format);
    if (digits > 0) return value.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    return String(Math.round(value * 1e6) / 1e6);
  }
  return String(value);
}

function decimalDigits(format: string): number {
  const m = String(format || '').match(/\.(0+)/);
  return m && m[1] ? m[1].length : 0;
}

export function currencySymbol(format: string): string {
  const s = String(format || '');
  if (s.includes('₹')) return '₹';
  if (s.includes('€')) return '€';
  if (s.includes('£')) return '£';
  if (s.includes('$')) return '$';
  if (s.includes('¥')) return '¥';
  return '';
}

/** Orders two evaluated cell values for sorting (numbers before text). */
export function sortCompare(a: Scalar, b: Scalar): number {
  if (a === null || a === '') return (b === null || b === '') ? 0 : 1;
  if (b === null || b === '') return -1;
  return compareValues(a, b);
}

export function usedRangeText(sheet: SheetTab, limit = 20): string {
  const evalRes = evaluateSheet(sheet);
  return evalRes.grid.slice(0, limit).map((row) => row.map((cell) => (cell === null ? '' : String(cell))).join('\t')).join('\n');
}

export type { SheetCellValue };
