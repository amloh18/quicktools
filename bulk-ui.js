/* ============================================================
   QuickDoc tools — Create in bulk
   One document, one spreadsheet: choose the template, bring the
   rows, pick the fields, map the columns, import and preview.
   ============================================================ */
'use strict';

(function () {
  const ui = {
    type: 'courseCompletion',
    fieldKeys: null,
    fileName: '',
    headers: [],
    rows: [],
    mapping: {},
    records: [],
    sampleRow: 0,
    template: '',
    date: '',
    refStart: 1,
    filenamePattern: '{name}_{doctype}',
    saveLibrary: true,
    busy: '',
    progress: 0,
    progressNote: '',
    error: '',
    result: null,
    typeSearch: '',
  };
  let controller = null;
  let mounted = false;

  const esc = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const hasData = () => ui.headers.length > 0;
  const typeInfo = () => QDBulk.catalog().find((t) => t.id === ui.type) || { id: ui.type, label: ui.type, group: '', groupLabel: '' };
  const selectedTypes = () => (QDBulk.catalog().some((t) => t.id === ui.type) ? [ui.type] : []);
  const allFields = () => QDBulk.docFields(ui.type);
  const today = () => new Date().toISOString().slice(0, 10);

  function chosenFieldKeys() {
    if (!Array.isArray(ui.fieldKeys)) return allFields().map((f) => f.k);
    const known = new Set(allFields().map((f) => f.k));
    return ui.fieldKeys.filter((k) => known.has(k));
  }

  function ensureDefaults() {
    if (!ui.date) ui.date = today();
  }

  function catalogGroups() {
    const groups = [];
    QDBulk.catalog().forEach((t) => {
      let group = groups.find((g) => g.id === t.group);
      if (!group) { group = { id: t.group, label: t.groupLabel || t.group, types: [] }; groups.push(group); }
      group.types.push(t);
    });
    return groups.filter((g) => g.types.length);
  }

  function filteredTypes(groups) {
    const q = ui.typeSearch.trim().toLowerCase();
    if (!q) return groups;
    return groups.map((g) => ({ ...g, types: g.types.filter((t) => (t.label + ' ' + t.id).toLowerCase().includes(q)) })).filter((g) => g.types.length);
  }

  function mappingTargets() {
    return QDBulk.targetsFor(selectedTypes(), 'sheet', chosenFieldKeys());
  }

  function revalidate() {
    ui.records = hasData()
      ? QDBulk.validate(ui.rows, ui.headers, ui.mapping, selectedTypes(), chosenFieldKeys())
      : [];
    const firstValid = ui.records.find((r) => r.selected);
    ui.sampleRow = firstValid ? firstValid.index : 0;
    return ui.records;
  }

  function remap() {
    if (!hasData()) return;
    const saved = QDBulk.findSavedMapping(ui.headers, selectedTypes(), 'sheet');
    ui.mapping = saved && Object.keys(saved).length
      ? saved
      : QDBulk.guessMapping(ui.headers, selectedTypes(), 'sheet', chosenFieldKeys());
    revalidate();
  }

  /* ---------------- painting ---------------- */

  function paint(preserveScroll) {
    const y = preserveScroll ? window.scrollY : 0;
    const app = document.getElementById('app');
    if (!app) return;
    app.innerHTML = view();
    if (preserveScroll) window.scrollTo(0, y);
    bindOnce(app);
  }

  function view() {
    const info = typeInfo();
    return `<div class="page bulk-page">
      <header class="page-head bulk-head">
        <div>
          <p class="kicker">Create in bulk</p>
          <h1>One spreadsheet. ${hasData() ? 'Every row becomes a document.' : 'Every row, one document.'}</h1>
          <p class="lede">Choose the document you need, upload a CSV or Excel file, pick the fields and map the columns. Every row becomes its own PDF — nothing is sent anywhere; the file stays in this browser.</p>
        </div>
        <div class="page-actions">
          <a class="btn" href="#/documents">${icon('docs')} Library</a>
          <a class="btn ghost" href="#/guide">Guided setup</a>
        </div>
      </header>

      ${ui.busy ? busyBanner() : ''}
      ${ui.error ? `<div class="bulk-alert bad">${esc(ui.error)}</div>` : ''}

      <div class="bulk-steps">
        ${typeStep()}
        ${uploadStep()}
        ${hasData() ? fieldsStep() : ''}
        ${hasData() ? previewStep() : ''}
        ${ui.result ? resultStep() : ''}
      </div>

      ${historyStep()}
      <p class="bulk-footnote">${icon('shield')} ${esc(info.label)} is rendered with the same template and validation as a single document.</p>
    </div>`;
  }

  function busyBanner() {
    return `<div class="bulk-progress" role="status">
      <div class="bulk-progress-head"><b>${esc(ui.busy)}</b><span>${Math.round(ui.progress * 100)}%</span></div>
      <div class="bulk-bar"><i style="width:${Math.max(2, Math.round(ui.progress * 100))}%"></i></div>
      <p id="bulkProgressNote">${esc(ui.progressNote || 'Keep this tab open while the batch is prepared.')}</p>
    </div>`;
  }

  function typeStep() {
    const groups = catalogGroups();
    return `<section class="bulk-step">
      <div class="bulk-step-head">
        <span class="bulk-step-no">1</span>
        <div><h2>Choose the document</h2><p>One template per batch. Every row produces that document for one person.</p></div>
        ${ui.type ? `<span class="bulk-count-pill">${esc(typeInfo().label)}</span>` : ''}
      </div>
      <label class="bulk-type-search">${icon('search')}
        <input type="search" id="bulkTypeSearch" data-bulk-input="type-search" value="${esc(ui.typeSearch)}" placeholder="Search documents — certificate, offer letter, receipt…" autocomplete="off" />
      </label>
      <div class="bulk-type-list" id="bulkTypeList">
        ${filteredTypes(groups).map((g) => `<div class="bulk-type-group">
          <span class="bulk-type-group-label">${esc(g.label)}</span>
          <div class="bulk-type-options">
            ${g.types.map((t) => `<label class="bulk-type ${ui.type === t.id ? 'on' : ''}">
              <input type="radio" name="bulkType" data-bulk-type="${t.id}" ${ui.type === t.id ? 'checked' : ''} />
              <span>${esc(t.label)}</span>
            </label>`).join('')}
          </div>
        </div>`).join('') || `<p class="hint">No template matches that search.</p>`}
      </div>
    </section>`;
  }

  function uploadStep() {
    return `<section class="bulk-step">
      <div class="bulk-step-head">
        <span class="bulk-step-no">2</span>
        <div><h2>Bring the data</h2><p>CSV, XLSX or XLS. Column names are detected automatically.</p></div>
        ${hasData() ? `<span class="bulk-count-pill">${ui.rows.length} row${ui.rows.length === 1 ? '' : 's'}</span>` : ''}
      </div>
      <label class="bulk-drop" id="bulkDrop">
        ${icon('upload')}
        <b>${hasData() ? esc(ui.fileName || 'Spreadsheet loaded') : 'Choose a spreadsheet or drop it here'}</b>
        <span>${hasData() ? `${ui.headers.length} columns · ${ui.rows.length} records` : 'First row should be the column names — Name, Course, Date, Grade…'}</span>
        <input type="file" id="bulkFile" accept=".csv,.txt,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" hidden />
      </label>
      <div class="bulk-upload-foot">
        <a class="btn mini ghost" href="${sampleCsvUrl()}" download="quickdoc-sample-row.csv">${icon('download')} Sample CSV</a>
        ${hasData() ? `<button class="btn mini ghost" type="button" data-bulk-action="clear-file">Clear file</button>` : ''}
        <span class="hint">Your file is read in this tab and never uploaded.</span>
      </div>
    </section>`;
  }

  function sampleCsvUrl() {
    const csv = 'Name,Course,Date,Grade\nAarav Patel,Data Science,2026-11-08,A\nMira Shah,Python,2026-11-08,A+\nRohan Mehta,Web Design,2026-11-08,B\n';
    return 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
  }

  function fieldsStep() {
    const targets = mappingTargets();
    const person = targets.filter((t) => t.id.startsWith('p:'));
    const fields = targets.filter((t) => t.id.startsWith('f:'));
    const records = targets.filter((t) => t.id.startsWith('r:'));
    const columns = ['', ...ui.headers];
    const chosen = new Set(chosenFieldKeys());
    const all = allFields();
    const row = (t) => `<label class="bulk-map-row">
      <span class="bulk-map-label">${esc(t.label)}${t.type === 'date' ? ' <small>date</small>' : ''}</span>
      <select data-bulk-map="${t.id}">
        ${columns.map((h) => `<option value="${esc(h)}" ${(ui.mapping[t.id] || '') === h ? 'selected' : ''}>${h ? esc(h) : '— not mapped —'}</option>`).join('')}
      </select>
    </label>`;
    const mappedCount = Object.values(ui.mapping).filter(Boolean).length;
    return `<section class="bulk-step">
      <div class="bulk-step-head">
        <span class="bulk-step-no">3</span>
        <div><h2>Choose the fields, then map the columns</h2><p>Tick only what this document should print. Name is required; a date and the rest are optional.</p></div>
        <span class="bulk-count-pill">${mappedCount} mapped</span>
      </div>

      <div class="bulk-fieldpick">
        <div class="bulk-fieldpick-head">
          <h3>Fields in this document <span>${chosen.size} of ${all.length}</span></h3>
          <div class="bulk-fieldpick-actions">
            <button class="btn mini ghost" type="button" data-bulk-action="fields-all">All</button>
            <button class="btn mini ghost" type="button" data-bulk-action="fields-none">None</button>
          </div>
        </div>
        <div class="bulk-fieldpick-list">
          ${all.length ? all.map((f) => `<label class="bulk-fieldcheck ${chosen.has(f.k) ? 'on' : ''}">
            <input type="checkbox" data-bulk-field="${esc(f.k)}" ${chosen.has(f.k) ? 'checked' : ''} />
            <span>${esc(f.label || f.k)}${f.type === 'date' ? ' <small>date</small>' : ''}</span>
          </label>`).join('') : '<p class="hint">This document has no extra fields.</p>'}
        </div>
      </div>

      <div class="bulk-map-grid">
        ${person.length ? `<div class="bulk-map-col"><h3>Person</h3>${person.map(row).join('')}</div>` : ''}
        ${records.length ? `<div class="bulk-map-col"><h3>Document</h3>${records.map(row).join('')}</div>` : ''}
        ${fields.length ? `<div class="bulk-map-col"><h3>Chosen fields</h3>${fields.map(row).join('')}</div>` : ''}
      </div>
    </section>`;
  }

  function previewStep() {
    const selected = ui.records.filter((r) => r.selected);
    const errors = ui.records.filter((r) => r.errors.length);
    const dups = ui.records.filter((r) => r.duplicate);
    const shown = ui.records.slice(0, 12);
    const count = selected.length;
    return `<section class="bulk-step">
      <div class="bulk-step-head">
        <span class="bulk-step-no">4</span>
        <div><h2>Review, then import</h2><p>Uncheck anything you do not want. Invalid rows never block the rest of the batch.</p></div>
        <span class="bulk-count-pill">${count} of ${ui.records.length} ready</span>
      </div>
      <div class="bulk-checks">
        <button class="btn mini ghost" type="button" data-bulk-action="select-valid">Select all valid</button>
        <button class="btn mini ghost" type="button" data-bulk-action="select-none">Select none</button>
        ${errors.length ? `<span class="bulk-chip bad">${errors.length} with errors</span>` : ''}
        ${dups.length ? `<span class="bulk-chip warn">${dups.length} duplicate${dups.length === 1 ? '' : 's'}</span>` : ''}
      </div>
      <div class="bulk-table">
        <div class="bulk-trow bulk-thead"><span></span><span>Row</span><span>${esc(typeInfo().label)} for</span><span>Status</span></div>
        ${shown.map((r) => `<div class="bulk-trow ${r.selected ? 'on' : ''}">
          <span><input type="checkbox" data-bulk-row="${r.index}" ${r.selected ? 'checked' : ''} aria-label="Use row ${r.index + 1}" /></span>
          <span>Row ${r.index + 1}</span>
          <span class="bulk-primary">${esc(r.name || r.values['p:name'] || firstValue(r) || '—')}</span>
          <span>${r.errors.length ? `<b class="bulk-bad">${esc(r.errors[0])}</b>` : r.duplicate ? '<b class="bulk-warn">Duplicate row</b>' : (r.warnings || []).length ? `<b class="bulk-warn">${esc(r.warnings[0])}</b>` : '<b class="bulk-good">Ready</b>'}</span>
        </div>`).join('')}
      </div>
      ${ui.records.length > shown.length ? `<p class="hint">Showing the first ${shown.length} of ${ui.records.length} records. All checked rows are included.</p>` : ''}
      ${ui.type === 'marksheet' ? '<p class="hint"><b>Marksheet:</b> subject rows are not built from a spreadsheet. Generate the batch, then add subjects in each document.</p>' : ''}

      <div class="bulk-sample-wrap">
        <div class="bulk-sample-side">
          <h3>Sample page</h3>
          <p class="hint">Check one record before the whole batch is rendered.</p>
          <label class="field bulk-field"><span>Preview row</span>
            <select data-bulk-input="sample-row">
              ${ui.records.filter((r) => !r.errors.length).slice(0, 30).map((r) => `<option value="${r.index}" ${ui.sampleRow === r.index ? 'selected' : ''}>Row ${r.index + 1}${r.name ? ' — ' + esc(r.name) : ''}</option>`).join('')}
            </select>
          </label>
          <button class="btn mini" type="button" data-bulk-action="sample-pdf" ${selected.length ? '' : 'disabled'}>${icon('download')} Download sample PDF</button>
        </div>
        <div class="bulk-sample">${sampleHtml()}</div>
      </div>

      <div class="bulk-settings">
        ${docSettings()}
      </div>
      <div class="bulk-generate">
        <button class="btn primary" type="button" data-bulk-action="generate" ${count ? '' : 'disabled'}>
          ${icon('bolt')} Import ${count} row${count === 1 ? '' : 's'} → ${count} ${esc(typeInfo().label)}
        </button>
        <span class="hint">PDFs are rendered in this tab, one page at a time.</span>
      </div>
    </section>`;
  }

  function firstValue(record) {
    return Object.values(record.values).find((v) => v);
  }

  function docSettings() {
    return `<div class="bulk-setting-grid">
      <label class="field bulk-field"><span>Document date</span>
        <input type="date" data-bulk-input="date" value="${esc(ui.date)}" />
      </label>
      <label class="field bulk-field"><span>Starting reference no.</span>
        <input type="number" min="1" max="9999" data-bulk-input="ref-start" value="${Number(ui.refStart) || 1}" />
      </label>
      <label class="field bulk-field"><span>Filename pattern</span>
        <input type="text" data-bulk-input="filename" value="${esc(ui.filenamePattern)}" placeholder="{name}_{doctype}" />
      </label>
      <label class="field bulk-field"><span>Design</span>
        <select data-bulk-input="template">
          <option value="">Template default</option>
          ${templateOptions()}
        </select>
      </label>
      <label class="check bulk-save-check"><input type="checkbox" data-bulk-input="save-library" ${ui.saveLibrary ? 'checked' : ''} /> <span>Save generated documents to the library</span></label>
    </div>
    <p class="hint">Tokens: {name} {code} {doctype} {date} {ref} {index} — any mapped header also works.</p>`;
  }

  function templateOptions() {
    if (!ui.type || typeof templatesFor !== 'function') return '';
    const set = templatesFor(ui.type) || {};
    return Object.entries(set).map(([key, tpl]) => `<option value="${esc(key)}" ${ui.template === key ? 'selected' : ''}>${esc(tpl.label || key)}</option>`).join('');
  }

  function sampleHtml() {
    if (!hasData()) return '<p class="hint">Load a spreadsheet to see a sample.</p>';
    const record = ui.records.find((r) => r.index === ui.sampleRow && !r.errors.length) || ui.records.find((r) => !r.errors.length);
    if (!record) return '<p class="hint">No usable row yet — map a name column.</p>';
    let items = [];
    try {
      items = QDBulk.buildDocs({
        types: selectedTypes(), headers: ui.headers, mapping: ui.mapping, records: [{ ...record, selected: true }],
        date: ui.date, template: ui.template, refStart: ui.refStart, filenamePattern: ui.filenamePattern,
      });
    } catch (err) {
      return '<p class="hint">The sample could not be rendered.</p>';
    }
    if (!items.length) return '<p class="hint">The sample could not be rendered.</p>';
    return sheetFrame(items[0].doc, 420);
  }

  /* render one document as a scaled sheet */
  function sheetFrame(doc, width) {
    let html = '';
    try { html = QDWorkspace.render(doc); } catch (err) { return '<p class="hint">The sample could not be rendered.</p>'; }
    const paper = typeof docPaper === 'function' ? docPaper(doc) : 'a4';
    const mm = (PAPERS[paper] || PAPERS.a4).mm;
    const widthPx = Math.round((mm[0] / 210) * 794);
    const heightPx = Math.round(widthPx * (mm[1] / mm[0]));
    const scale = width / widthPx;
    return `<div class="bulk-sample-frame" style="height:${Math.min(560, Math.round(heightPx * scale))}px">
      <div class="bulk-sample-sheet" style="width:${widthPx}px;height:${heightPx}px;transform:scale(${scale})">${html}</div>
    </div>`;
  }

  function resultStep() {
    const r = ui.result;
    if (!r) return '';
    const firstId = r.items[0] && r.items[0].doc.id;
    return `<section class="bulk-step bulk-result">
      <div class="bulk-result-head"><span class="bulk-result-check">✓</span><div><h2>${r.items.length} ${esc(typeInfo().label)}${r.items.length === 1 ? '' : 's'} ready</h2><p>${r.saved ? 'Saved to the library and ready to download.' : 'Generated in this tab. Save the ZIP to keep copies.'}</p></div></div>

      <div class="bulk-preview-gallery">
        ${r.items.slice(0, 8).map((item) => `<div class="bulk-preview-card">
          ${sheetFrame(item.doc, 190)}
          <div class="bulk-preview-meta">
            <b>${esc((item.doc.employeeData && item.doc.employeeData.name) || item.filename)}</b>
            <small>${esc(item.filename)}${item.doc.refNo ? ' · ' + esc(item.doc.refNo) : ''}</small>
          </div>
          ${r.saved ? `<a class="btn mini ghost" href="#/doc/${item.doc.id}">Open</a>` : ''}
        </div>`).join('')}
      </div>
      ${r.items.length > 8 ? `<p class="hint">Previewing the first 8 files. All ${r.items.length} are included in the downloads.</p>` : ''}

      <div class="bulk-result-actions">
        <button class="btn primary" type="button" data-bulk-action="zip">${icon('download')} Download ZIP</button>
        <button class="btn" type="button" data-bulk-action="combined">Combined PDF</button>
        <button class="btn ghost" type="button" data-bulk-action="sample-pdf">Sample PDF</button>
        ${r.saved && firstId ? `<a class="btn ghost" href="#/doc/${firstId}">Open first document →</a>` : ''}
        ${r.saved ? '<a class="btn ghost" href="#/documents">Open library →</a>' : ''}
      </div>
      <p class="hint">Filenames follow <code>${esc(ui.filenamePattern)}</code>. The ZIP also includes a <code>manifest.csv</code> with every record.</p>
    </section>`;
  }

  function historyStep() {
    const list = QDBulk.history();
    if (!list.length) return '';
    return `<section class="bulk-history">
      <div class="bulk-step-head"><span class="bulk-step-no">${icon('clock')}</span><div><h2>Recent batches</h2><p>Reopen a batch or clear its saved copies.</p></div></div>
      <div class="bulk-history-list">
        ${list.map((h) => `<div class="bulk-history-row">
          <div><b>${esc(h.name)}</b><small>${new Date(h.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${h.records} record${h.records === 1 ? '' : 's'} · ${h.docs} document${h.docs === 1 ? '' : 's'}</small></div>
          <span class="bulk-history-types">${(h.types || []).slice(0, 3).map((t) => esc((QDBulk.catalog().find((x) => x.id === t) || {}).label || t)).join(' · ')}${(h.types || []).length > 3 ? ' …' : ''}</span>
          <div class="bulk-history-actions">
            ${h.firstId ? `<a class="btn mini ghost" href="#/doc/${h.firstId}">Open</a>` : ''}
            ${h.docIds && h.docIds.length ? `<button class="btn mini ghost" type="button" data-bulk-action="history-delete" data-batch="${esc(h.id)}">Remove copies</button>` : ''}
          </div>
        </div>`).join('')}
      </div>
    </section>`;
  }

  /* ---------------- events ---------------- */

  function bindOnce(app) {
    if (controller) controller.abort();
    controller = new AbortController();
    const { signal } = controller;
    app.addEventListener('click', onClick, { signal });
    app.addEventListener('change', handleChange, { signal });
    app.addEventListener('input', onInput, { signal });
    app.addEventListener('dragover', (e) => {
      const drop = e.target.closest('#bulkDrop');
      if (!drop) return;
      e.preventDefault();
      drop.classList.add('over');
    }, { signal });
    app.addEventListener('dragleave', (e) => {
      const drop = e.target.closest('#bulkDrop');
      if (drop) drop.classList.remove('over');
    }, { signal });
    app.addEventListener('drop', (e) => {
      const drop = e.target.closest('#bulkDrop');
      if (!drop) return;
      e.preventDefault();
      drop.classList.remove('over');
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) loadFile(file);
    }, { signal });
    mounted = true;
  }

  function onClick(e) {
    const el = e.target.closest('[data-bulk-action]');
    if (!el) return;
    e.preventDefault();
    const action = el.dataset.bulkAction;
    if (action === 'clear-file') {
      ui.fileName = ''; ui.headers = []; ui.rows = []; ui.records = []; ui.mapping = {}; ui.result = null; ui.error = '';
      paint();
      return;
    }
    if (action === 'fields-all' || action === 'fields-none') {
      ui.fieldKeys = action === 'fields-all' ? allFields().map((f) => f.k) : [];
      Object.keys(ui.mapping).forEach((key) => {
        if (key.startsWith('f:') && !ui.fieldKeys.includes(key.slice(2))) delete ui.mapping[key];
      });
      revalidate();
      paint(true);
      return;
    }
    if (action === 'select-valid') {
      ui.records.forEach((r) => { r.selected = !r.errors.length && !r.duplicate; });
      paint(true);
      return;
    }
    if (action === 'select-none') {
      ui.records.forEach((r) => { r.selected = false; });
      paint(true);
      return;
    }
    if (action === 'generate') { generateDocs(); return; }
    if (action === 'zip') exportZip();
    if (action === 'combined') exportCombined();
    if (action === 'sample-pdf') exportSample();
    if (action === 'history-delete') {
      const entry = QDBulk.history().find((h) => h.id === el.dataset.batch);
      if (!entry) return;
      if (!window.confirm(`Remove ${entry.docIds.length} saved document${entry.docIds.length === 1 ? '' : 's'} from this batch? This cannot be undone.`)) return;
      if (QDWorkspace) QDWorkspace.removeDocs(entry.docIds);
      QDBulk.removeHistory(entry.id);
      paint(true);
      if (typeof toast === 'function') toast('Batch copies removed.');
    }
  }

  function onChange(e) {
    if (e.target.matches('select[data-bulk-input], input[type="checkbox"][data-bulk-input]')) return onSelectChange(e);

    const typeBox = e.target.closest('[data-bulk-type]');
    if (typeBox) {
      if (!typeBox.checked) return;
      ui.type = typeBox.dataset.bulkType;
      ui.fieldKeys = null;
      ui.template = '';
      ui.result = null;
      if (hasData()) remap(); else revalidate();
      paint(true);
      return;
    }

    const fieldBox = e.target.closest('[data-bulk-field]');
    if (fieldBox) {
      const key = fieldBox.dataset.bulkField;
      const keys = new Set(chosenFieldKeys());
      if (fieldBox.checked) keys.add(key); else keys.delete(key);
      ui.fieldKeys = allFields().map((f) => f.k).filter((k) => keys.has(k));
      if (!fieldBox.checked) Object.keys(ui.mapping).forEach((id) => {
        if (id === 'f:' + key) delete ui.mapping[id];
      });
      revalidate();
      paint(true);
      return;
    }

    const mapSelect = e.target.closest('[data-bulk-map]');
    if (mapSelect) {
      ui.mapping[mapSelect.dataset.bulkMap] = mapSelect.value;
      revalidate();
      paint(true);
      return;
    }

    const rowBox = e.target.closest('[data-bulk-row]');
    if (rowBox) {
      const index = Number(rowBox.dataset.bulkRow);
      const record = ui.records.find((r) => r.index === index);
      if (record) record.selected = rowBox.checked;
      paint(true);
      return;
    }

    const fileInput = e.target.closest('#bulkFile');
    if (fileInput && fileInput.files && fileInput.files[0]) loadFile(fileInput.files[0]);
  }

  function onInput(e) {
    const el = e.target;
    if (el.dataset.bulkInput === 'type-search') {
      ui.typeSearch = el.value;
      const list = document.getElementById('bulkTypeList');
      if (list) list.innerHTML = filteredTypes(catalogGroups()).map((g) => `<div class="bulk-type-group">
        <span class="bulk-type-group-label">${esc(g.label)}</span>
        <div class="bulk-type-options">${g.types.map((t) => `<label class="bulk-type ${ui.type === t.id ? 'on' : ''}">
          <input type="radio" name="bulkType" data-bulk-type="${t.id}" ${ui.type === t.id ? 'checked' : ''} />
          <span>${esc(t.label)}</span></label>`).join('')}</div>
      </div>`).join('') || `<p class="hint">No template matches that search.</p>`;
      return;
    }
    if (el.dataset.bulkInput === 'date') { ui.date = el.value; return; }
    if (el.dataset.bulkInput === 'ref-start') { ui.refStart = Number(el.value) || 1; return; }
    if (el.dataset.bulkInput === 'filename') { ui.filenamePattern = el.value; return; }
  }

  function onSelectChange(e) {
    const el = e.target;
    if (el.dataset.bulkInput === 'template') {
      ui.template = el.value;
      paint(true);
    }
    if (el.dataset.bulkInput === 'sample-row') {
      ui.sampleRow = Number(el.value);
      paint(true);
    }
    if (el.dataset.bulkInput === 'save-library') {
      ui.saveLibrary = el.checked;
    }
  }

  async function loadFile(file) {
    ui.error = '';
    ui.result = null;
    ui.busy = 'Reading the spreadsheet…';
    ui.progress = .15;
    paint();
    try {
      const table = await QDBulk.readFile(file);
      if (!table.headers.length) throw new Error('No columns found in that file.');
      if (!table.rows.length) throw new Error('No data rows found below the header.');
      ui.fileName = file.name;
      ui.headers = table.headers;
      ui.rows = table.rows;
      remap();
      if (!ui.records.some((r) => !r.errors.length)) {
        ui.error = 'Rows were read, but nothing could be mapped. Choose a column for Full name below.';
      }
    } catch (err) {
      ui.error = err && err.message ? err.message : 'That file could not be read.';
    }
    ui.busy = '';
    paint();
  }

  function progressUpdate(note, ratio) {
    ui.progressNote = note;
    ui.progress = Math.max(0, Math.min(1, ratio));
    const text = document.getElementById('bulkProgressNote');
    if (text) text.textContent = note;
    const bar = document.querySelector('.bulk-bar i');
    if (bar) bar.style.width = Math.round(ui.progress * 100) + '%';
    const pct = document.querySelector('.bulk-progress-head span');
    if (pct) pct.textContent = Math.round(ui.progress * 100) + '%';
  }

  function generationItems() {
    const types = selectedTypes();
    if (!types.length) { if (typeof toast === 'function') toast('Choose the document first.', 'bad'); return null; }
    const selected = ui.records.filter((r) => r.selected);
    if (!selected.length) { if (typeof toast === 'function') toast('Select at least one valid row.', 'bad'); return null; }
    const batchId = 'batch_' + Date.now().toString(36);
    const items = QDBulk.buildDocs({
      types,
      headers: ui.headers,
      mapping: ui.mapping,
      records: selected,
      date: ui.date || today(),
      template: ui.template,
      refStart: ui.refStart,
      filenamePattern: ui.filenamePattern || '{name}_{doctype}',
      batchId,
    });
    return { items, types, selected, batchId };
  }

  async function generateDocs() {
    if (ui.busy) return;
    const built = generationItems();
    if (!built) return;
    const { items, types, selected, batchId } = built;
    ui.error = '';
    ui.result = null;
    ui.busy = 'Preparing documents…';
    ui.progress = .35;
    ui.progressNote = `${items.length} document${items.length === 1 ? '' : 's'} from ${selected.length} row${selected.length === 1 ? '' : 's'}.`;
    paint();
    await new Promise((r) => setTimeout(r, 30));

    let saved = false;
    if (ui.saveLibrary && QDWorkspace) {
      const added = QDWorkspace.addDocs(items.map((i) => i.doc));
      saved = added === items.length;
      if (!saved) ui.error = 'Only part of the batch fit in the library. Keep the ZIP for a full copy.';
    }
    QDBulk.saveMapping(ui.headers, types, 'sheet', ui.mapping);
    const entry = {
      id: batchId,
      name: ui.fileName || 'Spreadsheet batch',
      mode: 'sheet',
      types,
      records: selected.length,
      docs: items.length,
      docIds: saved ? items.map((i) => i.doc.id) : [],
      firstId: saved && items[0] ? items[0].doc.id : '',
      saved,
    };
    QDBulk.addHistory(entry);
    ui.result = { kind: 'docs', items, entry, saved, batchId };
    ui.busy = '';
    paint();
    const node = document.querySelector('.bulk-result');
    if (node) node.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (typeof toast === 'function') toast(`${items.length} document${items.length === 1 ? '' : 's'} ready.`);
  }

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
  }

  async function exportZip() {
    if (ui.busy || !ui.result || ui.result.kind !== 'docs') return;
    const items = ui.result.items;
    ui.busy = 'Rendering PDFs for the ZIP…';
    ui.progress = 0;
    ui.progressNote = 'This runs in your browser — a long batch takes a few minutes.';
    paint();
    try {
      const entries = await QDBulk.docPdfEntries(items, (done, total, name) => {
        progressUpdate(`Rendering ${done} of ${total} — ${name}`, done / (total + 1));
      });
      const manifest = ['filename,type,name,reference,date'].concat(items.map((i, n) =>
        [entries[n].name, i.type, (i.record && i.record.values['p:name']) || i.doc.employeeData.name || '', i.doc.refNo || '', i.doc.date || '']
          .map((v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(','))).join('\n');
      const base = QDBulk.fileToken((ui.fileName || 'quickdoc').replace(/\.[^.]+$/, '')) || 'quickdoc';
      const folder = base + '-' + (ui.date || today());
      entries.forEach((entry) => { entry.name = folder + '/' + entry.name; });
      entries.push({ name: folder + '/manifest.csv', bytes: new TextEncoder().encode(manifest) });
      const blob = QDBulk.zip(entries);
      downloadBlob(blob, base + '-documents.zip');
      if (typeof toast === 'function') toast(`${items.length} PDF${items.length === 1 ? '' : 's'} downloaded in a ZIP.`);
    } catch (err) {
      ui.error = 'The ZIP could not be prepared. Try a combined PDF or a smaller selection.';
    }
    ui.busy = '';
    paint();
  }

  async function exportCombined() {
    if (ui.busy || !ui.result || ui.result.kind !== 'docs') return;
    const items = ui.result.items;
    ui.busy = 'Building one combined PDF…';
    ui.progress = 0;
    paint();
    try {
      const blob = await QDBulk.combinedPdf(items, (done, total, name) => {
        progressUpdate(`Page set ${done} of ${total} — ${name}`, done / (total + 1));
      });
      const base = QDBulk.fileToken((ui.fileName || 'quickdoc').replace(/\.[^.]+$/, '')) || 'quickdoc';
      downloadBlob(blob, base + '-combined.pdf');
      if (typeof toast === 'function') toast('Combined PDF downloaded.');
    } catch (err) {
      ui.error = 'The combined PDF could not be built. Try the ZIP instead.';
    }
    ui.busy = '';
    paint();
  }

  async function exportSample() {
    if (ui.busy) return;
    let items = null;
    if (ui.result && ui.result.kind === 'docs') {
      items = [ui.result.items[0]];
    } else {
      const record = ui.records.find((r) => r.index === ui.sampleRow && !r.errors.length);
      if (!record) { if (typeof toast === 'function') toast('Choose a valid row first.', 'bad'); return; }
      const built = QDBulk.buildDocs({
        types: selectedTypes(), headers: ui.headers, mapping: ui.mapping, records: [{ ...record, selected: true }],
        date: ui.date, template: ui.template, refStart: ui.refStart, filenamePattern: ui.filenamePattern,
      });
      if (!built.length) return;
      items = built;
    }
    if (!items || !items.length) return;
    ui.busy = 'Rendering the sample PDF…';
    ui.progress = .2;
    paint();
    try {
      const entries = await QDBulk.docPdfEntries(items, (done, total) => progressUpdate('Rendering the sample…', done / total));
      downloadBlob(new Blob([entries[0].bytes], { type: 'application/pdf' }), entries[0].name);
      if (typeof toast === 'function') toast('Sample PDF downloaded.');
    } catch (err) {
      ui.error = 'The sample PDF could not be rendered.';
    }
    ui.busy = '';
    paint();
  }

  function handleChange(e) {
    return onChange(e);
  }

  function mount(route, app) {
    ensureDefaults();
    const rebuild = !mounted || !document.querySelector('.bulk-page');
    if (rebuild && app) {
      app.innerHTML = view();
      bindOnce(app);
    }
  }

  window.QDBulkUI = {
    handles(view) { return view === 'bulk'; },
    mount,
    onAction() { return false; },
    _state: () => ui,
    _exportZip: exportZip,
  };
})();
