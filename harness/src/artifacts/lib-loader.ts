/* Lazy browser-only loader for spreadsheet libraries.
   Rule: exceljs, papaparse and hyperformula are NEVER imported at app boot.
   They are injected as script tags from /harness/vendor/ only when a spreadsheet
   is created, opened or exported. */

export interface SpreadsheetLibs {
  Papa?: any;
  HyperFormula?: any;
  ExcelJS?: any;
}

const VENDOR = {
  papaparse: '/harness/vendor/papaparse.min.js',
  hyperformula: '/harness/vendor/hyperformula.full.min.js',
  exceljs: '/harness/vendor/exceljs.min.js',
};

const loaded = new Map<string, Promise<boolean>>();
const libs: SpreadsheetLibs = {};

function loadScriptOnce(key: string, src: string): Promise<boolean> {
  if (typeof document === 'undefined') return Promise.resolve(false);
  const existing = loaded.get(key);
  if (existing) return existing;
  const promise = new Promise<boolean>((resolve) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.qtVendor = key;
    script.onload = () => resolve(true);
    script.onerror = () => {
      // Retry next time rather than caching a failure forever.
      loaded.delete(key);
      resolve(false);
    };
    document.head.appendChild(script);
  });
  loaded.set(key, promise);
  return promise;
}

export async function loadPapa(): Promise<any | null> {
  const w = (typeof window !== 'undefined' ? window : globalThis) as unknown as { Papa?: any };
  if (w.Papa || libs.Papa) return w.Papa || libs.Papa;
  const ok = await loadScriptOnce('papaparse', VENDOR.papaparse);
  if (!ok) return null;
  const ww = window as unknown as { Papa?: any };
  libs.Papa = ww.Papa || null;
  return libs.Papa;
}

export async function loadHyperFormula(): Promise<any | null> {
  const w = (typeof window !== 'undefined' ? window : globalThis) as unknown as { HyperFormula?: any };
  if (w.HyperFormula || libs.HyperFormula) return w.HyperFormula || libs.HyperFormula;
  const ok = await loadScriptOnce('hyperformula', VENDOR.hyperformula);
  if (!ok) return null;
  const ww = window as unknown as { HyperFormula?: any };
  libs.HyperFormula = ww.HyperFormula || null;
  return libs.HyperFormula;
}

export async function loadExcelJS(): Promise<any | null> {
  const w = (typeof window !== 'undefined' ? window : globalThis) as unknown as { ExcelJS?: any };
  if (w.ExcelJS || libs.ExcelJS) return w.ExcelJS || libs.ExcelJS;
  const ok = await loadScriptOnce('exceljs', VENDOR.exceljs);
  if (!ok) return null;
  const ww = window as unknown as { ExcelJS?: any };
  libs.ExcelJS = ww.ExcelJS || null;
  return libs.ExcelJS;
}

/** Loads the libraries needed for spreadsheet workflows on demand only. */
export async function ensureSpreadsheetLibs(which: Array<'papaparse' | 'hyperformula' | 'exceljs'> = ['papaparse', 'hyperformula']): Promise<SpreadsheetLibs> {
  await Promise.all(which.map(async (key) => {
    if (key === 'papaparse') await loadPapa();
    else if (key === 'hyperformula') await loadHyperFormula();
    else if (key === 'exceljs') await loadExcelJS();
  }));
  return libs;
}

export function loadedSpreadsheetLibs(): { papaparse: boolean; hyperformula: boolean; exceljs: boolean } {
  return { papaparse: !!libs.Papa, hyperformula: !!libs.HyperFormula, exceljs: !!libs.ExcelJS };
}

export const SPREADSHEET_VENDOR_URLS = { ...VENDOR };
