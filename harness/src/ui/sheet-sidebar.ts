/* Spreadsheet studio inside the shared right sidebar chrome (same .ds-panel markup).
   Pure HTML renderer: all interactions are delegated in local-ai.js via data-ss-* hooks. */
import type { SheetColumn, SheetTab, SpreadsheetBlueprint } from '../artifacts/spreadsheet-model';
import { columnLetter } from '../artifacts/spreadsheet-model';
import { evaluateSheet, formatCellDisplay, isFormulaError, type Scalar } from '../artifacts/formula';
import { sheetManifest, auditSheet, resolveSheet, resolveColumn } from '../artifacts/spreadsheet-engine';
import { templateSummaries, SHEET_TEMPLATES } from '../artifacts/sheet-templates';
import type { SheetPanel, SheetSessionSnapshot } from '../artifacts/sheet-session';
import { waitingFooterHtml } from './mascot';
import { escapeHtml } from '../util/misc';

export interface SheetSidebarUi {
  panel?: SheetPanel;
  /** Selected cell from local-ai.js state. */
  selected?: { sheetId: string; colKey: string; rowIdx: number } | null;
  message?: string;
  messageKind?: 'ok' | 'bad';
  rowDraft?: Record<string, string>;
}

const MAX_RENDER_ROWS = 200;

const ICON = {
  close: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  undo: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
  download: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7 11l5 5 5-5"/><path d="M4 21h16"/></svg>',
};

function rawCell(row: Record<string, unknown>, key: string): string {
  const v = row[key];
  if (v === null || v === undefined) return '';
  return String(v);
}

function ruleMatches(value: Scalar, rule: { operator: string; value: string | number }): boolean {
  if (rule.operator === 'empty') return value === null || value === undefined || value === '';
  const a = typeof value === 'number' ? value : (value !== null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : NaN);
  const b = typeof rule.value === 'number' ? rule.value : Number(rule.value);
  const numeric = Number.isFinite(a) && Number.isFinite(b);
  if (rule.operator === 'contains') return String(value ?? '').toLowerCase().includes(String(rule.value).toLowerCase());
  if (rule.operator === '=') return numeric ? a === b : String(value ?? '').toLowerCase() === String(rule.value).toLowerCase();
  if (!numeric) return false;
  if (rule.operator === '>') return a > b;
  return a < b;
}

function toneForCell(sheet: SheetTab, col: SheetColumn, value: Scalar): string {
  const rules = sheet.conditionalRules || [];
  for (const rule of rules) {
    if (rule.columnKey !== col.key) continue;
    if (ruleMatches(value, rule)) return ` tone-${rule.tone}`;
  }
  return '';
}

function headHtml(bp: SpreadsheetBlueprint, panel: SheetPanel, canUndo: boolean): string {
  const tabs: Array<[SheetPanel, string]> = [
    ['preview', 'Preview'], ['templates', 'Templates'], ['structure', 'Structure'], ['data', 'Data'], ['export', 'Export'],
  ];
  return `
    <div class="rd-head ds-head ss-head">
      <div class="rd-title">
        <h2>${escapeHtml(bp.title)}</h2>
        <small class="ss-sub">Spreadsheet · ${bp.sheets.length} sheet${bp.sheets.length === 1 ? '' : 's'}</small>
      </div>
      <button type="button" class="btn mini ghost ss-undo" data-ss-act="undo" ${canUndo ? '' : 'disabled'} title="Undo the last change (10 steps)">${ICON.undo} Undo</button>
      <button type="button" class="btn mini ghost" data-ds-act="back-to-chat" title="Back to Quik chat">Chat</button>
      <button type="button" class="icon-btn" data-ss-act="close" aria-label="Close spreadsheet panel">${ICON.close}</button>
    </div>
    <div class="ds-tabs" role="tablist" aria-label="Spreadsheet studio sections">
      ${tabs.map(([id, lbl]) => `<button type="button" role="tab" aria-selected="${id === panel}" class="ds-tab ${id === panel ? 'is-on' : ''}" data-ss-tab="${id}">${escapeHtml(lbl)}</button>`).join('')}
    </div>`;
}

function sheetPills(bp: SpreadsheetBlueprint, activeId: string): string {
  if (bp.sheets.length < 2) return '';
  return `<div class="ss-sheet-pills" role="tablist" aria-label="Sheets">
    ${bp.sheets.map((s) => `<button type="button" role="tab" aria-selected="${s.id === activeId}" class="ss-sheet-pill ${s.id === activeId ? 'is-on' : ''}" data-ss-sheet="${escapeHtml(s.id)}">${escapeHtml(s.name)}</button>`).join('')}
    <button type="button" class="ss-sheet-pill ss-sheet-add" data-ss-act="add-sheet" title="Add a new sheet">+ Sheet</button>
  </div>`;
}

/* ------------------------------- Preview tab ------------------------------- */

function previewHtml(bp: SpreadsheetBlueprint, snap: SheetSessionSnapshot, ui: SheetSidebarUi): string {
  const sheet = resolveSheet(bp, bp.activeSheetId) || bp.sheets[0]!;
  const evalRes = evaluateSheet(sheet);
  const aiSet = new Set(snap.aiCells);
  const selected = ui.selected && ui.selected.sheetId === sheet.id ? ui.selected : null;
  const selColIdx = selected ? sheet.columns.findIndex((c) => c.key === selected.colKey) : -1;
  const selRaw = selected && selColIdx >= 0 ? rawCell(sheet.rows[selected.rowIdx] || {}, selected.colKey) : '';
  const selAddr = selected && selColIdx >= 0 ? `${columnLetter(selColIdx)}${selected.rowIdx + 2}` : '';
  const visibleRows = Math.min(sheet.rows.length, MAX_RENDER_ROWS);
  const totalRowIdx = sheet.rows.length - 1;
  const conflictCount = snap.conflicts.length;

  const colgroup = `<colgroup><col style="width:34px" />${sheet.columns.map((c) => `<col style="width:${Math.max(70, Math.min(260, c.width || 110))}px" />`).join('')}</colgroup>`;
  const headerCells = sheet.columns.map((c, i) => `<th class="ss-col-h" title="${escapeHtml(c.key)} · ${escapeHtml(c.type)}"><span class="ss-col-letter">${columnLetter(i)}</span>${escapeHtml(c.header)}${c.type === 'formula' ? '<i class="ss-fx-badge" title="Formula column">ƒx</i>' : ''}</th>`).join('');

  let bodyRows = '';
  for (let r = 0; r < visibleRows; r++) {
    const sheetRow = r + 2;
    const isTotal = r === totalRowIdx && sheet.rows.length > 2 && sheet.columns.some((col, c) => {
      const v = evalRes.a1[`${columnLetter(c)}${sheetRow}`];
      return typeof v === 'string' && /^total$/i.test(v.trim());
    });
    const cells = sheet.columns.map((col, c) => {
      const addr = `${columnLetter(c)}${sheetRow}`;
      const value = evalRes.a1[addr];
      const raw = rawCell(sheet.rows[r] || {}, col.key);
      const isFormula = typeof raw === 'string' && raw.trim().startsWith('=');
      const err = isFormulaError(value);
      const tone = err ? ' tone-danger' : toneForCell(sheet, col, value ?? null);
      const isAi = aiSet.has(`${sheet.name}!${addr}`);
      const isSel = selected && selected.colKey === col.key && selected.rowIdx === r;
      const display = formatCellDisplay(value ?? null, col);
      const title = isFormula ? ` title="${escapeHtml(raw)}"` : '';
      return `<td class="ss-cell${isFormula ? ' is-formula' : ''}${err ? ' ss-err' : ''}${tone}${isAi ? ' ss-ai-cell' : ''}${isSel ? ' is-sel' : ''}" data-ss-cell="${escapeHtml(col.key)}" data-ss-row="${r}" data-ss-addr="${addr}"${title}>${escapeHtml(display)}${isAi ? '<i class="ss-ai-dot" aria-label="AI edited"></i>' : ''}</td>`;
    }).join('');
    bodyRows += `<tr class="${isTotal ? 'ss-total-row' : ''}" data-ss-row="${r}"><th class="ss-rownum">${sheetRow}</th>${cells}</tr>`;
  }
  if (!visibleRows) {
    bodyRows = `<tr><td class="ss-empty-cell" colspan="${sheet.columns.length + 1}">No rows yet. Use the Data tab to add a row, paste a CSV table or import a file.</td></tr>`;
  }

  const errBanner = evalRes.errors.length
    ? `<div class="ss-note ss-note-bad">${evalRes.errors.length} formula error${evalRes.errors.length === 1 ? '' : 's'}: ${evalRes.errors.slice(0, 3).map((e) => `${escapeHtml(e.cell)} ${escapeHtml(e.error)}`).join(', ')}</div>`
    : '';
  const conflictBanner = conflictCount
    ? `<div class="ss-note ss-note-warn">${conflictCount} protected cell${conflictCount === 1 ? '' : 's'} were not changed because you edited them. Ask in chat to confirm an overwrite.</div>`
    : '';

  return `
    <div class="ss-preview-bar">
      <span class="ss-selected-ref" id="ssSelectedRef">${selAddr || 'Select a cell'}</span>
      <span class="ss-fx-label">ƒx</span>
      <input type="text" id="ssFormulaInput" class="ss-formula-input" data-ss-formula spellcheck="false" autocomplete="off"
        placeholder="${selected ? 'Value or =FORMULA (for example =SUM(C2:C10))' : 'Click a cell to edit its value or formula'}"
        value="${escapeHtml(selRaw)}" ${selected ? '' : 'disabled'} />
      <button type="button" class="btn mini primary" data-ss-act="commit-cell" ${selected ? '' : 'disabled'}>Apply</button>
      <span class="ss-ai-legend" title="Cells edited by AI get a highlight ring; your own edits are protected"><i class="ss-ai-dot"></i> AI edited</span>
    </div>
    ${sheetPills(bp, sheet.id)}
    ${errBanner}${conflictBanner}
    <div class="ss-grid-wrap" tabindex="0" aria-label="Spreadsheet grid">
      <table class="ss-grid">
        ${colgroup}
        <thead><tr><th class="ss-corner"></th>${headerCells}</tr></thead>
        <tbody>${bodyRows}</tbody>
      </table>
    </div>
    <div class="ss-grid-foot">
      <span>${sheet.rows.length} data row${sheet.rows.length === 1 ? '' : 's'}${sheet.rows.length > MAX_RENDER_ROWS ? ` · showing the first ${MAX_RENDER_ROWS}` : ''} · values calculated live with Excel formulas</span>
      <span>${bp.userTouchedCells.length ? `${bp.userTouchedCells.length} cell${bp.userTouchedCells.length === 1 ? '' : 's'} protected` : 'No protected cells yet'}</span>
    </div>
    <div class="ds-foot-cta ss-foot-row">
      <button type="button" class="btn mini" data-ss-tab="data">+ Add row</button>
      <button type="button" class="btn mini" data-ss-tab="structure">Columns &amp; rules</button>
      <button type="button" class="btn mini" data-ss-tab="export">${ICON.download} Export</button>
    </div>`;
}

/* ------------------------------ Templates tab ------------------------------ */

function templatesHtml(bp: SpreadsheetBlueprint): string {
  const cards = templateSummaries();
  return `
    <div class="ds-sec">
      <h4>Starter templates (${cards.length})</h4>
      <p class="ds-hint">Formulas, totals and conditional highlights are built in. Picking a template replaces the open workbook — use Undo to go back.</p>
      <div class="ss-tpl-grid">
        ${cards.map((t) => {
          const cols = (SHEET_TEMPLATES.find((x) => x.id === t.id)?.columns || []).slice(0, 4).map((c) => escapeHtml(c.header)).join(' · ');
          return `<button type="button" class="ss-tpl-card ${bp.templateId === t.id ? 'is-on' : ''}" data-ss-tpl="${escapeHtml(t.id)}">
            <b>${escapeHtml(t.name)}</b>
            <small>${escapeHtml(t.description)}</small>
            <em>${cols}</em>
          </button>`;
        }).join('')}
      </div>
    </div>
    <div class="ds-sec">
      <h4>Start from scratch</h4>
      <div class="ds-row">
        <button type="button" class="btn mini" data-ss-act="new-blank">+ New blank sheet</button>
      </div>
    </div>`;
}

/* ------------------------------ Structure tab ------------------------------ */

function structureHtml(bp: SpreadsheetBlueprint): string {
  const sheet = resolveSheet(bp, bp.activeSheetId) || bp.sheets[0]!;
  const evalRes = evaluateSheet(sheet);
  const types: Array<[SheetColumn['type'], string]> = [
    ['text', 'Text'], ['number', 'Number'], ['currency', 'Currency'], ['percent', 'Percent'], ['date', 'Date'], ['formula', 'Formula'],
  ];
  const formatHints: Record<string, string> = {
    currency: '₹#,##0.00', percent: '0.0%', date: 'yyyy-mm-dd', number: '#,##0.00', text: 'Text', formula: 'Formula',
  };
  const colRows = sheet.columns.map((col, i) => {
    const formulaCount = col.type === 'formula' || sheet.rows.some((r) => typeof r[col.key] === 'string' && String(r[col.key]).trim().startsWith('='));
    let emptyFormulaCells = 0;
    if (col.type === 'formula') {
      sheet.rows.forEach((r, rIdx) => {
        const v = r[col.key];
        if ((v === undefined || v === null || v === '') && !(rIdx === sheet.rows.length - 1 && sheet.rows.length > 2 && sheet.columns.some((c) => /^total$/i.test(String(r[c.key] || '').trim())))) emptyFormulaCells += 1;
      });
    }
    return `<div class="ss-col-row" data-ss-col-row="${escapeHtml(col.key)}">
      <div class="ss-col-top">
        <span class="ss-col-letter">${columnLetter(i)}</span>
        <input type="text" class="ss-col-head-in" data-ss-col-head="${escapeHtml(col.key)}" value="${escapeHtml(col.header)}" aria-label="Column header ${columnLetter(i)}" />
        <div class="ss-col-move">
          <button type="button" class="btn mini ghost" data-ss-col-move="${escapeHtml(col.key)}" data-ss-dir="-1" title="Move left" ${i === 0 ? 'disabled' : ''}>←</button>
          <button type="button" class="btn mini ghost" data-ss-col-move="${escapeHtml(col.key)}" data-ss-dir="1" title="Move right" ${i === sheet.columns.length - 1 ? 'disabled' : ''}>→</button>
        </div>
      </div>
      <div class="ss-col-meta">
        <label><span>Type</span>
          <select data-ss-col-type="${escapeHtml(col.key)}">${types.map(([v, l]) => `<option value="${v}" ${col.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        </label>
        <label><span>Format</span>
          <input type="text" data-ss-col-format="${escapeHtml(col.key)}" value="${escapeHtml(col.format || '')}" placeholder="${escapeHtml(formatHints[col.type] || '')}" />
        </label>
        <label><span>Width</span>
          <input type="number" min="30" max="600" step="10" data-ss-col-width="${escapeHtml(col.key)}" value="${col.width || 110}" />
        </label>
      </div>
      <div class="ss-col-tags">
        <small>${col.type === 'formula' ? `Formula column · ${colRows_formulaInfo(sheet, col, evalRes)}` : 'Editable data column'}${formulaCount && col.type !== 'formula' ? ' · contains formulas' : ''}${emptyFormulaCells ? ` · ${emptyFormulaCells} empty formula cell${emptyFormulaCells === 1 ? '' : 's'}` : ''}</small>
      </div>
    </div>`;
  }).join('');

  const rules = sheet.conditionalRules || [];
  const rulesHtml = rules.length
    ? rules.map((rule, idx) => {
      const col = resolveColumn(sheet, rule.columnKey);
      return `<div class="ss-rule-row">
        <span class="ss-rule-chip tone-${rule.tone}">${escapeHtml(col ? col.header : rule.columnKey)} ${escapeHtml(rule.operator)} ${escapeHtml(rule.operator === 'empty' ? '' : String(rule.value))}</span>
        <small>${rule.tone}</small>
        <button type="button" class="btn mini ghost" data-ss-rule-del="${idx}" aria-label="Remove rule">Remove</button>
      </div>`;
    }).join('')
    : '<p class="ds-hint">No conditional rules yet. Add one below to highlight values in the grid.</p>';

  const numCols = sheet.columns.filter((c) => c.type === 'formula').slice(0, 3);
  return `
    <div class="ds-sec">
      <h4>Columns (${sheet.columns.length})</h4>
      <p class="ds-hint">Rename, reorder, change type or display format. Headers are saved into the sheet immediately.</p>
      <div class="ss-col-list">${colRows}</div>
    </div>
    <div class="ds-sec">
      <h4>Add column</h4>
      <div class="grid2">
        <label class="field"><span>Header</span><input type="text" id="ssAddColHeader" placeholder="For example: Tax %" /></label>
        <label class="field"><span>Type</span>
          <select id="ssAddColType">${types.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
        </label>
        <label class="field span2"><span>Format (optional)</span><input type="text" id="ssAddColFormat" placeholder="₹#,##0.00 · 0.0% · yyyy-mm-dd" /></label>
      </div>
      <button type="button" class="btn primary block-btn" data-ss-act="add-column">+ Add column</button>
    </div>
    <div class="ds-sec">
      <h4>Column formulas</h4>
      <p class="ds-hint">Set an Excel formula for every data row of a formula column. Use {row} for the row number, for example <code>=C{row}*1.18</code>.</p>
      ${numCols.length ? numCols.map((c) => {
        const sample = sheet.rows.find((r) => typeof r[c.key] === 'string' && String(r[c.key]).trim().startsWith('='));
        const formula = sample ? String(sample[c.key]) : '';
        return `<div class="ss-fx-row">
          <label class="field"><span>${escapeHtml(c.header)}</span><input type="text" data-ss-col-fx="${escapeHtml(c.key)}" value="${escapeHtml(formula)}" placeholder="=B{row}*C{row}" /></label>
          <button type="button" class="btn mini" data-ss-act="apply-col-formula" data-ss-col="${escapeHtml(c.key)}">Fill column</button>
        </div>`;
      }).join('') : '<p class="ds-hint">Add a Formula column to set a column formula.</p>'}
    </div>
    <div class="ds-sec">
      <h4>Conditional highlight rules (${rules.length})</h4>
      <div class="ss-rule-list">${rulesHtml}</div>
      <div class="grid2 ss-rule-form">
        <label class="field"><span>Column</span>
          <select id="ssRuleColumn">${sheet.columns.map((c) => `<option value="${escapeHtml(c.key)}">${escapeHtml(c.header)}</option>`).join('')}</select>
        </label>
        <label class="field"><span>Condition</span>
          <select id="ssRuleOperator">
            <option value=">">Greater than (&gt;)</option>
            <option value="<">Less than (&lt;)</option>
            <option value="=">Equals (=)</option>
            <option value="contains">Contains</option>
            <option value="empty">Is empty</option>
          </select>
        </label>
        <label class="field"><span>Value</span><input type="text" id="ssRuleValue" placeholder="For example: 5000" /></label>
        <label class="field"><span>Tone</span>
          <select id="ssRuleTone">
            <option value="positive">Positive (green)</option>
            <option value="warning">Warning (amber)</option>
            <option value="danger">Danger (red)</option>
            <option value="accent">Accent (blue)</option>
          </select>
        </label>
      </div>
      <button type="button" class="btn primary block-btn" data-ss-act="add-rule">+ Add highlight rule</button>
    </div>`;
}

function colRows_formulaInfo(sheet: SheetTab, col: SheetColumn, evalRes: ReturnType<typeof evaluateSheet>): string {
  const idx = sheet.columns.findIndex((c) => c.key === col.key);
  const letter = columnLetter(idx);
  let count = 0;
  sheet.rows.forEach((r, rIdx) => {
    const raw = r[col.key];
    if (typeof raw === 'string' && raw.trim().startsWith('=')) count += 1;
  });
  if (!count) return 'no formulas yet';
  const first = evalRes.a1[`${letter}2`];
  const last = evalRes.a1[`${letter}${sheet.rows.length + 1}`];
  return `${count} formula row${count === 1 ? '' : 's'} · first ${first === undefined ? '—' : String(first)}${last !== undefined && sheet.rows.length > 1 ? `, last ${String(last)}` : ''}`;
}

/* --------------------------------- Data tab -------------------------------- */

function dataHtml(bp: SpreadsheetBlueprint, ui: SheetSidebarUi): string {
  const sheet = resolveSheet(bp, bp.activeSheetId) || bp.sheets[0]!;
  const draft = ui.rowDraft || {};
  const audit = auditSheet(bp, sheet.id);
  const inputs = sheet.columns.map((col) => {
    const val = draft[col.key] !== undefined ? draft[col.key] : '';
    const type = col.type === 'date' ? 'date' : (col.type === 'number' || col.type === 'currency' || col.type === 'percent' ? 'text' : 'text');
    const ph = col.type === 'formula' ? '=FORMULA (for example =C{row}*1.18) or leave blank' : (col.format || col.header);
    return `<label class="field ${col.type === 'text' || col.type === 'formula' ? 'span2' : ''}"><span>${escapeHtml(col.header)}${col.type === 'formula' ? ' <i class="ss-fx-badge">ƒx</i>' : ''}</span>
      <input type="${type}" inputmode="${col.type === 'number' || col.type === 'currency' || col.type === 'percent' ? 'decimal' : 'text'}" data-ss-row-field="${escapeHtml(col.key)}" value="${escapeHtml(val)}" placeholder="${escapeHtml(ph)}" autocomplete="off" />
    </label>`;
  }).join('');
  return `
    <div class="ds-sec">
      <h4>Quick add a row</h4>
      <p class="ds-hint">Fill one row at a time — the same simple form style as documents. Formulas apply immediately.</p>
      <div class="grid2">${inputs}</div>
      <div class="ds-row ss-row-actions">
        <button type="button" class="btn primary" data-ss-act="add-row">+ Add row to sheet</button>
        <button type="button" class="btn mini ghost" data-ss-act="clear-row">Clear form</button>
      </div>
    </div>
    <div class="ds-sec">
      <h4>Paste CSV / TSV table</h4>
      <p class="ds-hint">Paste rows copied from any spreadsheet or CSV file. With "First row is headers" on, columns are matched or added automatically.</p>
      <label class="field"><span>Table text</span>
        <textarea id="ssPasteArea" rows="5" placeholder="Item,Qty,Rate,Amount&#10;Chair,2,1500,=B{row}*C{row}"></textarea>
      </label>
      <label class="check-pill ss-inline-check"><input type="checkbox" id="ssPasteHeader" checked /> <span>First row is headers</span></label>
      <button type="button" class="btn primary block-btn" data-ss-act="paste-table">Import pasted rows</button>
    </div>
    <div class="ds-sec">
      <h4>Import a file (.xlsx, .xls, .csv, .tsv)</h4>
      <p class="ds-hint">Files are read on this device. Excel and CSV readers load only when you import.</p>
      <label class="btn mini primary ss-file-btn" for="ssImportFile">${ICON.download} Choose file…</label>
      <input type="file" id="ssImportFile" accept=".xlsx,.xls,.csv,.tsv,.txt" hidden />
    </div>
    <div class="ds-sec">
      <h4>Sheet health</h4>
      ${audit.ok && audit.issues.length ? `<ul class="ss-audit-list">${audit.issues.slice(0, 6).map((i) => `<li>${escapeHtml(i.message)}</li>`).join('')}</ul>${audit.issues.length > 6 ? `<p class="ds-hint">+ ${audit.issues.length - 6} more. Ask in chat: "audit formulas".</p>` : ''}` : '<p class="ds-hint">Audit passed — no broken formulas, missing totals or duplicate rows found.</p>'}
    </div>`;
}

/* -------------------------------- Export tab ------------------------------- */

function exportHtml(bp: SpreadsheetBlueprint, snap: SheetSessionSnapshot): string {
  const sheet = resolveSheet(bp, bp.activeSheetId) || bp.sheets[0]!;
  const m = sheetManifest(bp);
  const manifestText = `Sheet "${sheet.name}" · ${m.rowCount} rows · ${m.columns.map((c) => `${c.letter}:${c.header} (${c.type})`).join(', ')}`;
  return `
    <div class="ds-sec">
      <h4>Export this workbook</h4>
      <p class="ds-hint">All files are generated on this device. .xlsx keeps live Excel formulas, column widths and number formats; .csv contains calculated values.</p>
      <div class="ss-export-grid">
        <button type="button" class="ss-export-card" data-ss-export="xlsx">
          <b>.xlsx · Excel workbook</b>
          <small>Live formulas, styled header, frozen header row, currency and percent formats.</small>
        </button>
        <button type="button" class="ss-export-card" data-ss-export="csv">
          <b>.csv · Calculated values</b>
          <small>One click download for the active sheet, ready for other tools.</small>
        </button>
        <button type="button" class="ss-export-card" data-ss-export="pdf">
          <b>Print / PDF</b>
          <small>Opens a clean print-ready table. Use Print → Save as PDF.</small>
        </button>
        <button type="button" class="ss-export-card ss-export-bulk" data-ss-export="bulk">
          <b>Send to Create in Bulk →</b>
          <small>Uses the ${m.rowCount} row${m.rowCount === 1 ? '' : 's'} and ${m.columns.length} column${m.columns.length === 1 ? '' : 's'} to generate one document per row.</small>
        </button>
      </div>
    </div>
    <div class="ds-sec">
      <h4>Storage</h4>
      <div class="ss-note ${snap.persistence === 'account' ? 'ss-note-ok' : 'ss-note-warn'}">${escapeHtml(snap.persistence === 'account' ? 'Saved to your account. Workbooks load again when you sign in on this device.' : 'Guest session only — workbooks stay in this tab and are cleared when it closes. Sign in to keep them.')}</div>
    </div>
    <div class="ds-sec">
      <h4>What the local model sees (manifest)</h4>
      <p class="ds-hint">The model never receives the full table. It only gets this compact manifest plus tool results.</p>
      <pre class="ss-manifest-pre">${escapeHtml(manifestText)}</pre>
    </div>`;
}

/** Full inner HTML for the shared right sidebar when a spreadsheet is active. */
export function renderSheetSidebarHtml(snap: SheetSessionSnapshot, ui: SheetSidebarUi = {}): string {
  const bp = snap.active;
  if (!bp) return '';
  const panel = ui.panel || snap.panel || 'preview';
  let body = '';
  if (panel === 'templates') body = templatesHtml(bp);
  else if (panel === 'structure') body = structureHtml(bp);
  else if (panel === 'data') body = dataHtml(bp, ui);
  else if (panel === 'export') body = exportHtml(bp, snap);
  else body = previewHtml(bp, snap, ui);

  const message = ui.message
    ? `<div class="ss-note ${ui.messageKind === 'bad' ? 'ss-note-bad' : 'ss-note-ok'}">${escapeHtml(ui.message)}</div>`
    : '';
  return `
    <div class="rd-panel ds-panel ss-panel" data-ds-panel="sheet-${escapeHtml(panel)}" data-ss-panel="${escapeHtml(panel)}">
      ${headHtml(bp, panel, snap.canUndo)}
      <div class="ds-body ss-body">
        ${message}
        ${body}
      </div>
      ${waitingFooterHtml('sheet')}
    </div>`;
}

/** Compact chat pill used when a workbook opens or repeats a preview. */
export function sheetPillText(bp: SpreadsheetBlueprint): string {
  return `Spreadsheet ready in sidebar: ${bp.title} · ${bp.sheets.length} sheet${bp.sheets.length === 1 ? '' : 's'}.`;
}
