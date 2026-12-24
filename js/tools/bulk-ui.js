(function () {
  const esc = (s) => (typeof escapeHtml === 'function'
    ? escapeHtml(s)
    : String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));

  const pipHero = (say) => (typeof window.mascotSvg === 'function' ? window.mascotSvg('', say || '') : '<span class="bulk-pip-fallback">Quik</span>');
  const pipMini = () => (typeof window.mascotSvg === 'function' ? window.mascotSvg('bulk-pip-mini', '') : '<span class="bulk-pip-fallback">Quik</span>');
  const ico = (name) => (typeof window.icon === 'function' ? window.icon(name) : '');

  const ui = {
    mode: null, // null | 'files_to_csv' | 'records_to_docs' | 'template_sequence'
    /* Mode 1: Files -> CSV */
    files: [],
    selectedFileId: null,
    extractPreviewTab: 'grid', // 'grid' | 'file'
    extraCsvColumns: [],
    removedCsvColumns: [],
    aiPatternCols: [],
    ocrLang: 'eng',
    csvOpts: { delimiter: ',', includeBom: true, neutralizeFormulas: true },
    fileBusy: false,
    pendingPwFileId: null,
    /* Mode 2 & 3: Records -> Docs / Template + Sequence */
    templateMode: 'catalog', // 'catalog' | 'custom'
    types: ['completionCertificate'],
    template: '',
    customHtml: `<div style="border:2px solid #0f172a;padding:28px;border-radius:12px;">
  <div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#1d4ed8;font-weight:700;">Certificate of Achievement</div>
  <h1 style="margin:14px 0 6px;font-size:28px;">{{name}}</h1>
  <p style="margin:0 0 18px;color:#475569;font-size:14px;">{{designation}} · {{department}}</p>
  <div style="display:flex;justify-content:space-between;font-size:12px;color:#334155;border-top:1px solid #e2e8f0;padding-top:12px;">
    <span>Certificate No: <strong>{{code}}</strong></span>
    <span>Issued On: <strong>{{date}}</strong></span>
  </div>
</div>`,
    dataset: null,
    mappingModalOpen: false,
    pasteOpen: false,
    pasteText: '',
    mappings: [],
    mappingOverrides: {},
    transformOverrides: {},
    sequenceRule: {
      enabled: false,
      targetField: 'r:refNo',
      prefix: 'CERT-2026-',
      suffix: '',
      startNumber: 1,
      zeroPad: 4,
      step: 1,
      scope: 'per_row',
      groupByHeader: '',
      resumeFrom: null,
      existingIds: [],
    },
    date: new Date().toISOString().slice(0, 10),
    filenamePattern: '{name}_{doctype}',
    printLayout: '1up', // '1up' | '2up' | '4up'
    previewIndex: 0,
    aiState: 'idle', // 'idle' | 'thinking' | 'writing'
    run: {
      active: false,
      paused: false,
      cancelled: false,
      label: '',
      done: 0,
      total: 0,
      lastSequenceNumber: null,
    },
    result: null,
  };

  let rootEl = null;

  function defaultTargets() {
    if (ui.templateMode === 'custom') {
      return QDBulk.extractTokens(ui.customHtml).map((k) => ({
        id: k,
        key: k,
        label: k.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        required: /^name$/i.test(k),
      }));
    }
    return QDBulk.targetsFor(ui.types, 'sheet');
  }

  function refreshMappings() {
    if (!ui.dataset || !ui.dataset.headers.length) { ui.mappings = []; return; }
    const mapped = QDBulk.autoMapWithConfidence(ui.dataset.headers, defaultTargets(), ui.mappingOverrides);
    mapped.forEach((m) => {
      if (ui.transformOverrides[m.targetId]) m.transform = { ...m.transform, ...ui.transformOverrides[m.targetId] };
    });
    ui.mappings = mapped;
  }

  function buildTargetMappingDict() {
    const dict = {};
    ui.mappings.forEach((m) => { if (m.sourceColumn) dict[m.targetId] = m.sourceColumn; });
    return dict;
  }

  function transformedDatasetRows() {
    if (!ui.dataset) return [];
    const colIndexByTarget = new Map();
    ui.mappings.forEach((m) => {
      if (!m.sourceColumn) return;
      const idx = ui.dataset.headers.indexOf(m.sourceColumn);
      if (idx >= 0) colIndexByTarget.set(idx, m.transform);
    });
    return ui.dataset.rows.map((row) =>
      row.map((cell, cIdx) => (colIndexByTarget.has(cIdx) ? QDBulk.applyTransform(cell, colIndexByTarget.get(cIdx)) : cell)),
    );
  }

  function computeQuality() {
    if (!ui.dataset) return null;
    const tokens = ui.templateMode === 'custom'
      ? QDBulk.extractTokens(ui.customHtml)
      : defaultTargets().map((t) => (t.id || '').replace(/^[pfr]:/, ''));
    const existingIds = [];
    const seqCol = ui.mappings.find((m) => m.targetId === ui.sequenceRule.targetField);
    if (seqCol && seqCol.sourceColumn) {
      const idx = ui.dataset.headers.indexOf(seqCol.sourceColumn);
      if (idx >= 0) ui.dataset.rows.forEach((r) => { if (r[idx]) existingIds.push(r[idx]); });
    }
    return QDBulk.inspectBatchQuality(
      ui.dataset.rows,
      ui.dataset.headers,
      ui.mappings,
      tokens,
      ui.dataset.raggedRowIndices,
      { ...ui.sequenceRule, existingIds },
    );
  }

  function resolvedRecordObjects(quality) {
    if (!ui.dataset) return [];
    return ui.dataset.rows.map((row, rIdx) => {
      const flat = {};
      const values = {};
      ui.mappings.forEach((m) => {
        if (!m.sourceColumn) return;
        const cIdx = ui.dataset.headers.indexOf(m.sourceColumn);
        const val = QDBulk.applyTransform(cIdx >= 0 ? row[cIdx] : '', m.transform);
        values[m.targetId] = val;
        flat[m.targetId] = val;
        flat[m.targetId.replace(/^[pfr]:/, '')] = val;
      });
      if (ui.sequenceRule.enabled && quality && quality.ids && quality.ids[rIdx]) {
        const tf = ui.sequenceRule.targetField;
        values[tf] = quality.ids[rIdx];
        flat[tf] = quality.ids[rIdx];
        flat[tf.replace(/^[pfr]:/, '')] = quality.ids[rIdx];
      }
      return { index: rIdx, row, values, flat, name: flat.name || flat.recipient || ('Record ' + (rIdx + 1)), selected: true };
    });
  }

  /* ---------------- Top-Level Render ---------------- */

  function activeModeTitle() {
    if (ui.mode === 'files_to_csv') return 'Files → CSV';
    if (ui.mode === 'records_to_docs' || ui.mode === 'template_sequence') return 'Generate Documents';
    return 'Create in bulk';
  }

  function render() {
    if (!rootEl) return;
    const hadPage = Boolean(rootEl.querySelector('.bulk-page'));
    const winX = window.scrollX || 0;
    const winY = window.scrollY || 0;
    let focusSel = '';
    let ss = null; let se = null;
    const act = document.activeElement;
    if (hadPage && act && rootEl.contains(act)) {
      if (act.id) focusSel = '#' + CSS.escape(act.id);
      else if (act.dataset && act.dataset.mapTarget) focusSel = `[data-map-target="${CSS.escape(act.dataset.mapTarget)}"]`;
      else if (act.dataset && act.dataset.trTarget) focusSel = `[data-tr-target="${CSS.escape(act.dataset.trTarget)}"]`;
      try { if (typeof act.selectionStart === 'number') { ss = act.selectionStart; se = act.selectionEnd; } } catch (e) { /* ignore */ }
    }
    let body = '';
    if (!ui.mode) body = renderModeHub();
    else if (ui.mode === 'files_to_csv') body = renderFilesToCsvView();
    else body = renderRecordsToDocsView();

    const crumbHead = ui.mode ? renderBreadcrumbHead(activeModeTitle()) : '';
    rootEl.innerHTML = `<div class="page bulk-page">${crumbHead}${body}${renderMappingModal()}${renderPasswordModal()}</div>`;
    if (window.QDShell && typeof QDShell.enhanceAll === 'function') QDShell.enhanceAll();
    if (window.QDAds && typeof QDAds.refresh === 'function') QDAds.refresh();
    bind();
    if (hadPage) {
      if (focusSel) {
        const nextEl = rootEl.querySelector(focusSel);
        if (nextEl) {
          try { nextEl.focus({ preventScroll: true }); } catch (e) { nextEl.focus(); }
          if (ss != null && typeof nextEl.setSelectionRange === 'function') try { nextEl.setSelectionRange(ss, se); } catch (e) { /* ignore */ }
        }
      }
      window.scrollTo(winX, winY);
    }
  }

  function renderBreadcrumbHead(title) {
    return `
      <header class="page-head bulk-head">
        <h1>${esc(title)}</h1>
        <div class="page-actions bulk-crumb-actions">
          <div class="bulk-mode-pills" role="tablist" aria-label="Switch bulk mode">
            <button type="button" class="bulk-pill-tab ${ui.mode === 'files_to_csv' ? 'on' : ''}" data-pick-mode="files_to_csv">${ico('layers')}<span>Files → CSV</span></button>
            <button type="button" class="bulk-pill-tab ${ui.mode !== 'files_to_csv' ? 'on' : ''}" data-pick-mode="records_to_docs">${ico('file')}<span>Generate Docs</span></button>
          </div>
          ${ui.mode !== 'files_to_csv' && ui.dataset ? `
            <button class="btn mini ghost" type="button" data-ai-map-cols>
              ${ico('spark')}<span>${ui.aiState === 'idle' ? 'AI Auto-Map' : 'Quik ' + ui.aiState + '…'}</span>
            </button>
          ` : ''}
          ${ui.mode === 'files_to_csv' && ui.files.length ? `
            <button class="btn mini ghost" type="button" data-ai-clean-files>
              ${ico('spark')}<span>${ui.aiState === 'idle' ? 'AI Clean Rows' : 'Quik ' + ui.aiState + '…'}</span>
            </button>
          ` : ''}
          <button class="btn mini ghost" type="button" data-back-hub>Hub</button>
        </div>
      </header>
    `;
  }

  /* ---------------- Screen 0: Mascot + Option Tiles Hub ---------------- */

  function renderModeHub() {
    const teamCount = window.ws && Array.isArray(ws.team) ? ws.team.length : 0;
    const hist = QDBulk.history();
    return `
      <section class="bulk-hub-shell" aria-label="Bulk Studio">
        <div class="bulk-hub-hero">
          <div class="bulk-hero-pet">${pipHero("Drop files or a CSV — I'll map and build the batch.")}</div>
          <p class="kicker">Create in bulk</p>
          <h1>What would you like to batch today?</h1>
          <p class="lede">Turn folders of documents into clean CSV tables, or generate personalized certificates, letters, slips, and badges in one local pass.</p>
        </div>

        <div class="bulk-workflow-tiles" aria-label="Bulk workflows">
          <button class="bulk-workflow-tile" type="button" data-pick-mode="files_to_csv">
            <div class="bulk-tile-top">
              <span class="bulk-tile-ico">${ico('layers')}</span>
              <span class="bulk-tile-tag">Extractor</span>
            </div>
            <strong>Files → CSV</strong>
            <p>Drop multiple PDFs, scanned images (OCR), DOCX, or TXT files. Discover patterns with AI, edit CSV cells, and export.</p>
            <div class="bulk-tile-foot">
              <span>PDF · OCR · DOCX → CSV</span>
              <span class="bulk-tile-go">Open →</span>
            </div>
          </button>

          <button class="bulk-workflow-tile" type="button" data-pick-mode="records_to_docs">
            <div class="bulk-tile-top">
              <span class="bulk-tile-ico">${ico('file')}</span>
              <span class="bulk-tile-tag">Generator + Sequence</span>
            </div>
            <strong>Records &amp; People → Documents</strong>
            <p>Upload CSV/TSV/XLSX/JSON, paste rows, or pick QuikTools People (${teamCount} ready). Auto-map fields, generate serials, or use custom <code>{{tokens}}</code>.</p>
            <div class="bulk-tile-foot">
              <span>CSV · People · 0001 → PDF / ZIP</span>
              <span class="bulk-tile-go">Open →</span>
            </div>
          </button>
        </div>

        <div class="bulk-presets-wrap">
          <span class="bulk-presets-label">Quick start options</span>
          <div class="bulk-preset-tiles" aria-label="Quick start presets">
            <button type="button" class="bulk-preset-tile" data-preset="certificates">
              <span class="bpt-ico">${ico('award') || ico('spark')}</span>
              <b>Batch Certificates</b>
              <small>Auto serial CERT-2026-0001 + completion date</small>
            </button>
            <button type="button" class="bulk-preset-tile" data-preset="offers">
              <span class="bpt-ico">${ico('briefcase') || ico('file')}</span>
              <b>Offer / Joining Pack</b>
              <small>CSV or roster → named letters &amp; slips</small>
            </button>
            <button type="button" class="bulk-preset-tile" data-preset="ocr_csv">
              <span class="bpt-ico">${ico('scan') || ico('layers')}</span>
              <b>Scans &amp; PDFs → CSV</b>
              <small>OCR invoices, forms &amp; letters into one sheet</small>
            </button>
            <button type="button" class="bulk-preset-tile" data-preset="print_4up">
              <span class="bpt-ico">${ico('grid') || ico('copy')}</span>
              <b>4-up Badges &amp; Cards</b>
              <small>Print-ready 4-up sheet with cut guides</small>
            </button>
          </div>
        </div>

        <p class="bulk-inline-meta">
          <span>🔒 100% local · Zero uploads · Works offline</span>
          <span>•</span>
          <span>Unicode Indic / CJK fonts &amp; CSV formula guard built in</span>
        </p>

        <div class="ad-slot bulk-ad-slot" data-ad-slot="page" aria-label="Advertisement"></div>
      </section>

      ${hist.length ? `
        <section class="bulk-step bulk-history">
          <div class="bulk-card-head"><h3>Recent batches</h3><span class="hint">${hist.length} saved run(s)</span></div>
          ${hist.slice(0, 5).map((h) => `
            <div class="bulk-hist-row">
              <div><strong>${esc(h.title || 'Batch')}</strong><div class="hint">${esc(h.count)} items · ${esc((h.at || '').slice(0, 10))}</div></div>
              <button class="btn mini ghost" type="button" data-del-hist="${esc(h.id)}">Remove</button>
            </div>
          `).join('')}
        </section>
      ` : ''}
    `;
  }

  /* ---------------- View 1: Files -> CSV ---------------- */

  function excelColLetter(n) {
    let s = '';
    let idx = n;
    while (idx >= 0) {
      s = String.fromCharCode(65 + (idx % 26)) + s;
      idx = Math.floor(idx / 26) - 1;
    }
    return s;
  }

  function activeCsvHeaders(doneFiles) {
    const schema = typeof QDBulk.discoverBatchSchema === 'function'
      ? QDBulk.discoverBatchSchema(doneFiles)
      : { columns: ['file_name', 'layout_group'] };
    const colSet = new Set(schema.columns);
    (ui.aiPatternCols || []).forEach((k) => colSet.add(k));
    (ui.extraCsvColumns || []).forEach((k) => colSet.add(k));
    (doneFiles || []).forEach((f) => Object.keys(f.fields || {}).forEach((k) => colSet.add(k)));
    const removed = new Set(ui.removedCsvColumns || []);
    return Array.from(colSet).filter((c) => !removed.has(c));
  }

  function renderFilesToCsvView() {
    const groups = new Map();
    ui.files.forEach((f) => {
      const k = f.status === 'done' ? f.fingerprint : f.status.toUpperCase();
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(f);
    });
    const doneFiles = ui.files.filter((f) => f.status === 'done');
    const headers = activeCsvHeaders(doneFiles);
    const activeFile = ui.files.find((f) => f.id === ui.selectedFileId) || doneFiles[0] || ui.files[0] || null;

    return `
      <div class="bulk-workspace">
        <!-- Top Full-Width Files View (1-Row Horizontal Carousel) -->
        <section class="bulk-step bulk-top-files">
          ${ui.files.length === 0 ? `
            <div class="bulk-drop-grid">
              <label class="bulk-drop" for="bulkMultiFiles" data-file-drop>
                ${ico('upload') || ico('layers')}
                <b>Drop PDFs, scanned images, DOCX, or TXT files</b>
                <span>Multiple layouts supported — files become cards in a 1-row carousel</span>
                <input id="bulkMultiFiles" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.txt,.md" hidden />
              </label>

              <div class="bulk-side-tiles">
                <div class="bulk-mini-tile">
                  <b>OCR Language</b>
                  <select id="bulkOcrLang" aria-label="OCR language">
                    <option value="eng" ${ui.ocrLang === 'eng' ? 'selected' : ''}>English</option>
                    <option value="hin" ${ui.ocrLang === 'hin' ? 'selected' : ''}>Hindi (Devanagari)</option>
                    <option value="spa" ${ui.ocrLang === 'spa' ? 'selected' : ''}>Spanish</option>
                    <option value="fra" ${ui.ocrLang === 'fra' ? 'selected' : ''}>French</option>
                    <option value="deu" ${ui.ocrLang === 'deu' ? 'selected' : ''}>German</option>
                    <option value="chi_sim" ${ui.ocrLang === 'chi_sim' ? 'selected' : ''}>Chinese Simplified</option>
                  </select>
                </div>
                <div class="bulk-mini-tile">
                  <b>Batch status</b>
                  <small>0 files loaded</small>
                </div>
              </div>
            </div>
          ` : `
            <div class="bulk-card-head">
              <div class="bulk-group-pills">
                ${Array.from(groups.entries()).map(([g, list]) => `
                  <span class="bulk-badge">${esc(g)} · ${list.length}</span>
                `).join('')}
              </div>
              <div class="bulk-row-btns">
                <label class="bulk-ocr-compact">
                  <span>OCR:</span>
                  <select id="bulkOcrLang" aria-label="OCR language">
                    <option value="eng" ${ui.ocrLang === 'eng' ? 'selected' : ''}>English</option>
                    <option value="hin" ${ui.ocrLang === 'hin' ? 'selected' : ''}>Hindi</option>
                    <option value="spa" ${ui.ocrLang === 'spa' ? 'selected' : ''}>Spanish</option>
                    <option value="fra" ${ui.ocrLang === 'fra' ? 'selected' : ''}>French</option>
                    <option value="deu" ${ui.ocrLang === 'deu' ? 'selected' : ''}>German</option>
                    <option value="chi_sim" ${ui.ocrLang === 'chi_sim' ? 'selected' : ''}>Chinese</option>
                  </select>
                </label>
                <button class="btn mini ghost" type="button" data-carousel-prev aria-label="Scroll files left">‹</button>
                <span class="hint">${ui.files.length} file(s)</span>
                <button class="btn mini ghost" type="button" data-carousel-next aria-label="Scroll files right">›</button>
              </div>
            </div>

            <div class="bulk-files-carousel" id="bulkFilesCarousel" role="list" aria-label="Uploaded files carousel">
              <label class="bulk-carousel-card bulk-carousel-drop" for="bulkMultiFiles" data-file-drop role="listitem">
                <div class="bulk-cc-drop-ico">${ico('plus') || ico('upload') || ico('layers')}</div>
                <strong class="bulk-cc-name">+ Drop PDF / Files</strong>
                <small class="hint">Add PDF, image, DOCX or TXT</small>
                <input id="bulkMultiFiles" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.txt,.md" hidden />
              </label>

              ${ui.files.map((f) => {
                const isActive = activeFile && activeFile.id === f.id;
                const badgeCls = f.status === 'done' ? 'ok' : f.status === 'error' ? 'bad' : 'warn';
                return `
                  <article class="bulk-carousel-card ${isActive ? 'is-active' : ''}" role="listitem" data-select-file="${esc(f.id)}">
                    <div class="bulk-cc-head">
                      <span class="bulk-pill ${badgeCls}">${esc(f.status === 'done' ? (f.ocrUsed ? 'OCR' : 'Text') : f.status)}</span>
                      <span class="bulk-badge">${esc(f.status === 'done' ? f.fingerprint : '—')}</span>
                    </div>
                    <strong class="bulk-cc-name" title="${esc(f.fileName)}">${esc(f.fileName)}</strong>
                    <small class="hint">${esc(f.status === 'done' ? `${f.pageCount || 1}p · ${Object.keys(f.fields || {}).length} fields` : (f.errorMessage || 'Waiting'))}</small>
                    <div class="bulk-row-btns bulk-cc-actions">
                      ${f.status === 'needs_password' ? `<button class="btn mini primary" type="button" data-unlock-file="${esc(f.id)}">Unlock</button>` : ''}
                      ${f.status === 'error' ? `<button class="btn mini ghost" type="button" data-retry-file="${esc(f.id)}">Retry</button>` : ''}
                      <button class="btn mini ghost" type="button" data-remove-file="${esc(f.id)}">Remove</button>
                    </div>
                  </article>
                `;
              }).join('')}
            </div>
          `}
        </section>

        <!-- Bottom Full-Width Preview & Proper CSV Cells -->
        ${doneFiles.length || activeFile ? `
          <section class="bulk-step bulk-bottom-preview">
            <div class="bulk-card-head">
              <div>
                <h3>CSV Preview (${doneFiles.length} row(s) × ${headers.length} columns)</h3>
                <span class="hint">${ui.aiPatternCols.length ? `AI pattern matched ${ui.aiPatternCols.length} field(s)` : 'Click AI Find Pattern to auto-discover fields across all files'}</span>
              </div>
              <div class="bulk-row-btns">
                <button class="btn mini primary" type="button" data-ai-clean-files ${doneFiles.length ? '' : 'disabled'}>
                  ${ico('spark')}<span>${ui.aiState === 'idle' ? 'AI Find Pattern & Fill CSV' : 'Quik ' + ui.aiState + '…'}</span>
                </button>
                <div class="bulk-seg">
                  <button type="button" class="${ui.extractPreviewTab === 'grid' ? 'on' : ''}" data-ext-tab="grid">CSV Cells</button>
                  <button type="button" class="${ui.extractPreviewTab === 'file' ? 'on' : ''}" data-ext-tab="file">Selected File Text</button>
                </div>
              </div>
            </div>

            ${ui.extractPreviewTab === 'file' && activeFile ? `
              <div class="bulk-file-preview-box">
                <div class="bulk-card-head">
                  <strong>${esc(activeFile.fileName)}</strong>
                  <span class="bulk-badge">${esc(activeFile.fingerprint)}</span>
                </div>
                <pre class="bulk-raw-preview">${esc(activeFile.rawText || activeFile.errorMessage || 'No text extracted.')}</pre>
              </div>
            ` : `
              <div class="bulk-csv-toolbar">
                <div class="bulk-add-col-wrap">
                  <input id="bulkNewColName" type="text" placeholder="Add column (e.g. certificate_no)" />
                  <button class="btn mini ghost" type="button" data-add-csv-col>+ Column</button>
                </div>
                <span class="hint">Spreadsheet cells update live for export</span>
              </div>

              <div class="bulk-table-wrap bulk-csv-wrap">
                <table class="bulk-csv-sheet" aria-label="CSV spreadsheet preview">
                  <thead>
                    <tr>
                      <th class="bulk-csv-rownum">#</th>
                      ${headers.map((h, cIdx) => `
                        <th>
                          <div class="bulk-csv-th">
                            <span class="bulk-csv-colletter">${excelColLetter(cIdx)}</span>
                            <span class="bulk-csv-colname">${esc(h)}</span>
                            ${h !== 'file_name' && h !== 'layout_group' ? `<button type="button" class="bulk-csv-delcol" data-del-csv-col="${esc(h)}" title="Hide column" aria-label="Remove column ${esc(h)}">×</button>` : ''}
                          </div>
                        </th>
                      `).join('')}
                    </tr>
                  </thead>
                  <tbody>
                    ${doneFiles.map((f, rIdx) => `
                      <tr class="${activeFile && activeFile.id === f.id ? 'is-active-row' : ''}">
                        <td class="bulk-csv-rownum">${rIdx + 1}</td>
                        ${headers.map((h) => {
                          if (h === 'layout_group') return `<td class="bulk-csv-td is-locked"><span class="bulk-csv-chip">${esc(f.fingerprint)}</span></td>`;
                          const val = f.fields[h] || '';
                          const aiHit = f.aiFilled && f.aiFilled[h] ? '1' : '0';
                          return `<td class="bulk-csv-td ${val ? '' : 'is-empty'}"><input class="bulk-csv-cell" data-ai-filled="${aiHit}" data-edit-file="${esc(f.id)}" data-edit-field="${esc(h)}" value="${esc(val)}" placeholder="—" aria-label="Row ${rIdx + 1} ${esc(h)}" /></td>`;
                        }).join('')}
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            `}

            <div class="bulk-export-bar">
              <label class="bulk-check"><input type="checkbox" id="csvBom" ${ui.csvOpts.includeBom ? 'checked' : ''} /> <span>Excel UTF-8 BOM</span></label>
              <label class="bulk-check"><input type="checkbox" id="csvFormula" ${ui.csvOpts.neutralizeFormulas ? 'checked' : ''} /> <span>Formula guard (=, +, -, @)</span></label>
              <label class="bulk-inline-field">
                <span>Delimiter</span>
                <select id="csvDelim">
                  <option value="," ${ui.csvOpts.delimiter === ',' ? 'selected' : ''}>Comma (,)</option>
                  <option value=";" ${ui.csvOpts.delimiter === ';' ? 'selected' : ''}>Semicolon (;)</option>
                  <option value="	" ${ui.csvOpts.delimiter === '\t' ? 'selected' : ''}>Tab (TSV)</option>
                </select>
              </label>
              <div class="bulk-row-btns ml-auto">
                <button class="btn primary" type="button" data-export-files-csv ${doneFiles.length ? '' : 'disabled'}>Export CSV</button>
                <button class="btn ghost" type="button" data-export-files-zip ${doneFiles.length ? '' : 'disabled'}>Export ZIP + Audit</button>
              </div>
            </div>
          </section>
        ` : ''}
      </div>
    `;
  }

  /* ---------------- View 2 & 3: Records -> Docs / Template + Sequence ---------------- */

  function renderRecordsToDocsView() {
    const quality = computeQuality();
    const records = resolvedRecordObjects(quality);
    const catalog = QDBulk.catalog();
    const hasErrors = quality && quality.issues.some((i) => i.severity === 'error');
    const previewIdx = Math.min(Math.max(0, ui.previewIndex), Math.max(0, records.length - 1));
    const currentRec = records[previewIdx] || null;
    const isSeqMode = ui.mode === 'template_sequence';
    const teamCount = window.ws && Array.isArray(ws.team) ? ws.team.length : 0;
    const catIds = catalog.map((c) => c.id || c.type).filter(Boolean);
    if (ui.templateMode === 'catalog' && catIds.length && !catIds.includes(ui.types[0])) {
      ui.types = [catIds.includes('completionCertificate') ? 'completionCertificate' : catIds[0]];
      refreshMappings();
    }

    return `
      <div class="bulk-workspace">
        <div class="bulk-process-split">
          <!-- Left Column: All Steps Vertical -->
          <div class="bulk-steps-col">
            <section class="bulk-step">
              <div class="bulk-card-head">
                <h3>1. Choose Data Source</h3>
                ${ui.dataset ? `<span class="bulk-badge">${esc(ui.dataset.encoding || 'utf-8')} · ${esc(ui.dataset.delimiter === '\t' ? 'TSV' : ui.dataset.delimiter)}</span>` : ''}
              </div>

              <div class="bulk-opt-tiles">
                <label class="bulk-opt-tile" for="bulkSheetInput">
                  <span class="bot-ico">${ico('upload') || ico('file')}</span>
                  <b>Upload Sheet</b>
                  <small>CSV, TSV, XLSX, JSON</small>
                  <input id="bulkSheetInput" type="file" accept=".csv,.tsv,.xlsx,.xls,.ods,.json,.txt" hidden />
                </label>

                <button type="button" class="bulk-opt-tile ${ui.pasteOpen ? 'on' : ''}" data-toggle-paste>
                  <span class="bot-ico">${ico('edit') || ico('copy')}</span>
                  <b>Paste Rows</b>
                  <small>Spreadsheet or JSON</small>
                </button>

                <button type="button" class="bulk-opt-tile ${ui.dataset && ui.dataset.name === 'QuikTools People Roster' ? 'on' : ''}" data-load-roster ${teamCount ? '' : 'disabled'}>
                  <span class="bot-ico">${ico('users') || ico('user')}</span>
                  <b>People Roster</b>
                  <small>${teamCount ? teamCount + ' person(s)' : 'No saved people'}</small>
                </button>
              </div>

              ${ui.pasteOpen ? `
                <div class="bulk-paste-box">
                  <textarea id="bulkPasteArea" rows="4" placeholder="Paste CSV, TSV, or JSON array...">${esc(ui.pasteText)}</textarea>
                  <button class="btn mini primary" type="button" data-apply-paste>Load pasted records</button>
                </div>
              ` : ''}
              ${ui.dataset ? `<p class="hint bulk-mt">${esc(ui.dataset.name)}: <strong>${ui.dataset.rows.length}</strong> rows × <strong>${ui.dataset.headers.length}</strong> columns.</p>` : ''}
            </section>

            <section class="bulk-step">
              <div class="bulk-card-head">
                <h3>2. Choose Template</h3>
                <div class="bulk-seg">
                  <button type="button" class="${ui.templateMode === 'catalog' ? 'on' : ''}" data-tpl-mode="catalog">Catalog</button>
                  <button type="button" class="${ui.templateMode === 'custom' ? 'on' : ''}" data-tpl-mode="custom">Custom {{token}}</button>
                </div>
              </div>

              ${ui.templateMode === 'catalog' ? `
                <div class="bulk-opt-tiles compact">
                  ${['completionCertificate', 'offerLetter', 'salaryRevision', 'appreciationCertificate'].map((tid) => {
                    const info = catalog.find((c) => (c.id || c.type) === tid);
                    if (!info) return '';
                    const val = info.id || info.type;
                    return `<button type="button" class="bulk-opt-tile ${ui.types[0] === val ? 'on' : ''}" data-quick-type="${esc(val)}"><b>${esc(info.label)}</b><small>${esc(info.prefix || val)}</small></button>`;
                  }).join('')}
                </div>
                <label class="bulk-inline-field full bulk-mt">
                  <span>All document templates</span>
                  <select id="bulkCatalogType">
                    ${catalog.map((t) => {
                      const val = t.id || t.type;
                      return `<option value="${esc(val)}" ${ui.types[0] === val ? 'selected' : ''}>${esc(t.label)}</option>`;
                    }).join('')}
                  </select>
                </label>
              ` : `
                <div class="bulk-source-btns">
                  <label class="btn mini ghost" for="bulkTplUpload">Upload .html / .txt / .docx<input id="bulkTplUpload" type="file" accept=".html,.htm,.txt,.docx" hidden /></label>
                  <span class="hint">Tokens: ${QDBulk.extractTokens(ui.customHtml).map((t) => `<code>{{${esc(t)}}}</code>`).join(' ') || 'none'}</span>
                </div>
                <textarea id="bulkCustomHtml" class="bulk-code-box" rows="4">${esc(ui.customHtml)}</textarea>
              `}
            </section>

            ${ui.dataset ? `
              <section class="bulk-step">
                <div class="bulk-card-head">
                  <h3>3. Auto-Mapping Review &amp; Sequence Generator</h3>
                  <div class="bulk-row-btns">
                    <button class="btn mini ghost" type="button" data-open-map-modal>Popup Mapper</button>
                    <label class="bulk-check"><input type="checkbox" id="seqEnable" ${ui.sequenceRule.enabled ? 'checked' : ''} /> <span>Auto-increment IDs</span></label>
                  </div>
                </div>

                ${ui.sequenceRule.enabled ? `
                  <div class="bulk-seq-grid">
                    <label><span>Target field</span>
                      <select id="seqTarget">
                        <option value="r:refNo" ${ui.sequenceRule.targetField === 'r:refNo' ? 'selected' : ''}>Ref / Certificate No.</option>
                        <option value="p:code" ${ui.sequenceRule.targetField === 'p:code' ? 'selected' : ''}>Employee / Student Code</option>
                        ${ui.mappings.map((m) => `<option value="${esc(m.targetId)}" ${ui.sequenceRule.targetField === m.targetId ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
                      </select>
                    </label>
                    <label><span>Prefix</span><input id="seqPrefix" value="${esc(ui.sequenceRule.prefix)}" /></label>
                    <label><span>Suffix</span><input id="seqSuffix" value="${esc(ui.sequenceRule.suffix)}" /></label>
                    <label><span>Start #</span><input id="seqStart" type="number" value="${esc(ui.sequenceRule.resumeFrom != null ? ui.sequenceRule.resumeFrom : ui.sequenceRule.startNumber)}" /></label>
                    <label><span>Zero-pad</span><input id="seqPad" type="number" min="0" max="12" value="${esc(ui.sequenceRule.zeroPad)}" /></label>
                    <label><span>Step</span><input id="seqStep" type="number" min="1" value="${esc(ui.sequenceRule.step)}" /></label>
                    <label><span>Scope</span>
                      <select id="seqScope">
                        <option value="per_row" ${ui.sequenceRule.scope === 'per_row' ? 'selected' : ''}>Every row</option>
                        <option value="skip_blank" ${ui.sequenceRule.scope === 'skip_blank' ? 'selected' : ''}>Skip blank rows</option>
                        <option value="group_by" ${ui.sequenceRule.scope === 'group_by' ? 'selected' : ''}>Reset per column</option>
                      </select>
                    </label>
                    ${ui.sequenceRule.scope === 'group_by' ? `
                      <label><span>Group column</span>
                        <select id="seqGroupCol">
                          <option value="">— Select —</option>
                          ${ui.dataset.headers.map((h) => `<option value="${esc(h)}" ${ui.sequenceRule.groupByHeader === h ? 'selected' : ''}>${esc(h)}</option>`).join('')}
                        </select>
                      </label>
                    ` : ''}
                  </div>
                  ${quality && quality.dryRun.enabled ? `
                    <div class="bulk-dry-run">
                      <span>Dry-run: <strong>${esc(quality.dryRun.firstId || '—')}</strong> → <strong>${esc(quality.dryRun.lastId || '—')}</strong> (${quality.dryRun.totalGenerated} IDs)</span>
                      ${quality.dryRun.collisions.length ? `<span class="bulk-pill bad">${quality.dryRun.collisions.length} collision(s)</span>` : '<span class="bulk-pill ok">0 collisions</span>'}
                      ${ui.sequenceRule.resumeFrom != null ? `<button class="btn mini ghost" type="button" data-reset-resume>Reset resume (${ui.sequenceRule.resumeFrom})</button>` : ''}
                    </div>
                  ` : ''}
                ` : ''}

                <div class="bulk-table-wrap">
                  <table class="bulk-table">
                    <thead><tr><th>Target</th><th>Confidence</th><th>Source Column</th><th>Transform</th><th>Sample Preview</th></tr></thead>
                    <tbody>
                      ${ui.mappings.map((m) => {
                        const firstRaw = m.sourceColumn ? (ui.dataset.rows[0] && ui.dataset.rows[0][ui.dataset.headers.indexOf(m.sourceColumn)]) || '' : '';
                        const transformed = m.sourceColumn ? QDBulk.applyTransform(firstRaw, m.transform) : '';
                        const cls = m.confidence === 'High' ? 'ok' : m.confidence === 'Review' ? 'warn' : 'muted';
                        return `
                          <tr>
                            <td><strong>${esc(m.label)}</strong>${m.required ? ' <span class="bulk-req">*</span>' : ''}</td>
                            <td><span class="bulk-pill ${cls}" title="${esc(m.reason)}">${esc(m.confidence)}</span></td>
                            <td>
                              <select class="bulk-map-select" data-map-target="${esc(m.targetId)}">
                                <option value="">— Unmapped —</option>
                                ${ui.dataset.headers.map((h) => `<option value="${esc(h)}" ${m.sourceColumn === h ? 'selected' : ''}>${esc(h)}</option>`).join('')}
                              </select>
                            </td>
                            <td>
                              <select class="bulk-tr-select" data-tr-target="${esc(m.targetId)}">
                                <option value="trim" ${m.transform.kind === 'trim' ? 'selected' : ''}>Trim</option>
                                <option value="uppercase" ${m.transform.kind === 'uppercase' ? 'selected' : ''}>UPPERCASE</option>
                                <option value="lowercase" ${m.transform.kind === 'lowercase' ? 'selected' : ''}>lowercase</option>
                                <option value="titlecase" ${m.transform.kind === 'titlecase' ? 'selected' : ''}>Title Case</option>
                                <option value="date_iso" ${m.transform.kind === 'date_iso' ? 'selected' : ''}>ISO Date</option>
                                <option value="currency" ${m.transform.kind === 'currency' ? 'selected' : ''}>Currency</option>
                                <option value="regex" ${m.transform.kind === 'regex' ? 'selected' : ''}>Regex extract</option>
                                <option value="fallback" ${m.transform.kind === 'fallback' ? 'selected' : ''}>Default fallback</option>
                              </select>
                            </td>
                            <td class="hint">${esc(transformed || '—')}</td>
                          </tr>
                        `;
                      }).join('')}
                    </tbody>
                  </table>
                </div>
              </section>

              <section class="bulk-step">
                <div class="bulk-card-head">
                  <h3>4. Quality, Drift &amp; Overflow</h3>
                  <span class="bulk-pill ${hasErrors ? 'bad' : quality.issues.length ? 'warn' : 'ok'}">${hasErrors ? 'Blocked (fix errors)' : quality.issues.length + ' notices'}</span>
                </div>
                ${quality.hasNonLatin ? '<p class="bulk-notice info">Non-Latin script detected (Indic / CJK / Arabic): Unicode font stack active.</p>' : ''}
                ${quality.issues.length ? `
                  <ul class="bulk-issue-list">
                    ${quality.issues.slice(0, 8).map((iss) => `<li class="iss-${esc(iss.severity)}">${esc(iss.message)}</li>`).join('')}
                    ${quality.issues.length > 8 ? `<li class="hint">+ ${quality.issues.length - 8} more notice(s)</li>` : ''}
                  </ul>
                ` : '<p class="hint">All rows, required fields, tokens, and serial numbers passed cleanly.</p>'}
              </section>
            ` : ''}
          </div>

          <!-- Right Column: 5. Output Sheet Layout & Export above Full-Height Internal-Scroll Preview -->
          <div class="bulk-preview-col" aria-label="Export and live preview">
            <section class="bulk-step bulk-export-top">
              <div class="bulk-card-head">
                <h3>5. Output Sheet Layout &amp; Export</h3>
                <span class="hint">${records.length} ready record(s)</span>
              </div>

              <div class="bulk-export-controls">
                <div class="bulk-layout-pills" role="group" aria-label="Output sheet layout">
                  <button type="button" class="bulk-pill-tab ${ui.printLayout === '1up' ? 'on' : ''}" data-pick-layout="1up">1-up Page</button>
                  <button type="button" class="bulk-pill-tab ${ui.printLayout === '2up' ? 'on' : ''}" data-pick-layout="2up">2-up Sheet</button>
                  <button type="button" class="bulk-pill-tab ${ui.printLayout === '4up' ? 'on' : ''}" data-pick-layout="4up">4-up Sheet</button>
                </div>

                <div class="bulk-row-btns ml-auto">
                  ${ui.templateMode === 'catalog' ? `<button class="btn mini ghost" type="button" data-save-docs ${!records.length || hasErrors ? 'disabled' : ''}>Save to Docs</button>` : ''}
                  <button class="btn mini" type="button" data-export-docs="pdf" ${!records.length || hasErrors ? 'disabled' : ''}>Export PDF (${ui.printLayout})</button>
                  <button class="btn mini primary" type="button" data-export-docs="zip" ${!records.length || hasErrors ? 'disabled' : ''}>Export ZIP + Manifest</button>
                </div>
              </div>

              ${ui.run.active || ui.run.cancelled ? `
                <div class="bulk-progress">
                  <div class="bulk-card-head">
                    <strong>${esc(ui.run.cancelled ? 'Cancelled (resume number saved)' : ui.run.paused ? 'Paused' : ui.run.label)}</strong>
                    <span>${ui.run.done} / ${ui.run.total}</span>
                  </div>
                  <div class="bulk-bar"><i style="width:${ui.run.total ? Math.round((ui.run.done / ui.run.total) * 100) : 0}%"></i></div>
                  <div class="bulk-row-btns bulk-mt">
                    ${ui.run.active ? `
                      <button class="btn mini" type="button" data-pause-run>${ui.run.paused ? 'Resume' : 'Pause'}</button>
                      <button class="btn mini ghost" type="button" data-cancel-run>Cancel</button>
                    ` : ''}
                  </div>
                </div>
              ` : ''}

              ${ui.result ? `
                <div class="bulk-result">
                  <strong>Exported ${ui.result.docsCount} document(s).</strong>
                  <div class="bulk-row-btns">
                    <button class="btn mini ghost" type="button" data-dl-manifest>run_manifest.csv</button>
                    <button class="btn mini ghost" type="button" data-dl-errors>errors.json</button>
                  </div>
                </div>
              ` : ''}
            </section>

            <section class="bulk-step bulk-preview-pane">
              <div class="bulk-card-head">
                <h3>Live Preview</h3>
                <div class="bulk-row-btns">
                  <button class="btn mini ghost" type="button" data-prev-rec ${previewIdx <= 0 ? 'disabled' : ''}>‹</button>
                  <span class="hint">${records.length ? (previewIdx + 1) + ' / ' + records.length : '0 / 0'}</span>
                  <button class="btn mini ghost" type="button" data-next-rec ${previewIdx >= records.length - 1 ? 'disabled' : ''}>›</button>
                </div>
              </div>

              ${records.length ? `
                <div class="bulk-files-carousel bulk-rec-strip" aria-label="Records carousel">
                  ${records.slice(0, 60).map((r, idx) => `
                    <button type="button" class="bulk-carousel-chip ${idx === previewIdx ? 'is-active' : ''}" data-pick-rec="${idx}">
                      <b>${esc(r.name)}</b>
                      <small>${esc(r.flat.refNo || r.flat.code || ('#' + (idx + 1)))}</small>
                    </button>
                  `).join('')}
                </div>
              ` : ''}

              ${currentRec
                ? renderPreviewCard(currentRec, true)
                : (ui.templateMode === 'custom'
                  ? renderPreviewCard({ flat: { name: 'Asha Rao', code: 'CERT-2026-0001', designation: 'Senior Engineer', department: 'Platform', date: ui.date } }, true)
                  : '<div class="bulk-live-preview is-pane is-empty"><p class="hint">Upload a CSV/XLSX/JSON, paste rows, or load People to preview rendered documents here.</p></div>')}
            </section>
          </div>
        </div>
      </div>
    `;
  }

  function renderPreviewCard(rec, fullHeight) {
    if (ui.templateMode === 'custom') {
      const html = ui.customHtml.replace(/\{\{?\s*([a-zA-Z0-9_.:-]+)\s*\}\}?/g, (_, k) => esc(rec.flat[k] || rec.flat[k.replace(/^[pfr]:/, '')] || ''));
      return `<div class="bulk-live-preview ${fullHeight ? 'is-pane' : ''}">${html}</div>`;
    }
    try {
      const items = QDBulk.buildDocs({
        types: ui.types,
        headers: ui.dataset ? ui.dataset.headers : [],
        mapping: buildTargetMappingDict(),
        records: [{ ...rec, selected: true, errors: [], warnings: [] }],
        date: ui.date,
        template: ui.template,
        refStart: ui.sequenceRule.startNumber,
        filenamePattern: ui.filenamePattern,
      });
      if (items[0] && window.QDWorkspace && typeof QDWorkspace.render === 'function') {
        const fake = items[0].doc;
        if (rec.flat.refNo) fake.refNo = rec.flat.refNo;
        if (rec.flat.code && fake.employeeData) fake.employeeData.code = rec.flat.code;
        return `<div class="bulk-live-preview ${fullHeight ? 'is-pane' : 'bulk-scaled'}">${QDWorkspace.render(fake)}</div>`;
      }
      return `<div class="bulk-live-preview ${fullHeight ? 'is-pane' : ''}"><pre>${esc(JSON.stringify(rec.flat, null, 2))}</pre></div>`;
    } catch (err) {
      return `
        <div class="bulk-live-preview ${fullHeight ? 'is-pane' : ''} is-empty">
          <div class="bulk-preview-fallback">
            <strong>Preview needs column mapping</strong>
            <p class="hint">${esc((err && err.message) || 'Map required columns to render this template.')}</p>
            ${ui.dataset ? '<button class="btn mini primary" type="button" data-open-map-modal>Map columns in popup</button>' : ''}
          </div>
        </div>
      `;
    }
  }

  function renderMappingModal() {
    if (!ui.mappingModalOpen || !ui.dataset) return '';
    const unmappedCount = ui.mappings.filter((m) => m.confidence !== 'High').length;
    return `
      <div class="bulk-modal-backdrop" role="presentation">
        <dialog open class="bulk-map-dialog" aria-label="Map CSV columns">
          <div class="bulk-map-dialog-head">
            <div>
              <h3>Map Spreadsheet Columns</h3>
              <p class="hint">${esc(ui.dataset.name)} · ${ui.dataset.rows.length} rows × ${ui.dataset.headers.length} columns · ${unmappedCount} column(s) need review</p>
            </div>
            <div class="bulk-row-btns">
              <button class="btn mini ghost" type="button" data-ai-map-cols>${ui.aiState === 'idle' ? 'AI Auto-Map' : 'Quik ' + ui.aiState + '…'}</button>
              <button class="btn mini ghost" type="button" data-close-map-modal aria-label="Close mapping popup">×</button>
            </div>
          </div>

          <div class="bulk-map-dialog-body">
            <table class="bulk-table">
              <thead><tr><th>Target Field</th><th>Confidence</th><th>CSV Column</th><th>Transform</th><th>Row 1 Value</th></tr></thead>
              <tbody>
                ${ui.mappings.map((m) => {
                  const firstRaw = m.sourceColumn ? (ui.dataset.rows[0] && ui.dataset.rows[0][ui.dataset.headers.indexOf(m.sourceColumn)]) || '' : '';
                  const transformed = m.sourceColumn ? QDBulk.applyTransform(firstRaw, m.transform) : '';
                  const cls = m.confidence === 'High' ? 'ok' : m.confidence === 'Review' ? 'warn' : 'muted';
                  return `
                    <tr>
                      <td><strong>${esc(m.label)}</strong>${m.required ? ' <span class="bulk-req">*</span>' : ''}</td>
                      <td><span class="bulk-pill ${cls}" title="${esc(m.reason)}">${esc(m.confidence)}</span></td>
                      <td>
                        <select class="bulk-map-select" data-map-target="${esc(m.targetId)}">
                          <option value="">— Unmapped —</option>
                          ${ui.dataset.headers.map((h) => `<option value="${esc(h)}" ${m.sourceColumn === h ? 'selected' : ''}>${esc(h)}</option>`).join('')}
                        </select>
                      </td>
                      <td>
                        <select class="bulk-tr-select" data-tr-target="${esc(m.targetId)}">
                          <option value="trim" ${m.transform.kind === 'trim' ? 'selected' : ''}>Trim</option>
                          <option value="uppercase" ${m.transform.kind === 'uppercase' ? 'selected' : ''}>UPPERCASE</option>
                          <option value="lowercase" ${m.transform.kind === 'lowercase' ? 'selected' : ''}>lowercase</option>
                          <option value="titlecase" ${m.transform.kind === 'titlecase' ? 'selected' : ''}>Title Case</option>
                          <option value="date_iso" ${m.transform.kind === 'date_iso' ? 'selected' : ''}>ISO Date</option>
                          <option value="currency" ${m.transform.kind === 'currency' ? 'selected' : ''}>Currency</option>
                          <option value="regex" ${m.transform.kind === 'regex' ? 'selected' : ''}>Regex extract</option>
                          <option value="fallback" ${m.transform.kind === 'fallback' ? 'selected' : ''}>Default fallback</option>
                        </select>
                      </td>
                      <td class="hint">${esc(transformed || '—')}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          <div class="bulk-map-dialog-foot">
            <span class="hint">Changes update validation &amp; live preview immediately.</span>
            <button class="btn primary" type="button" data-close-map-modal>Apply Mapping &amp; Preview</button>
          </div>
        </dialog>
      </div>
    `;
  }

  function renderPasswordModal() {
    if (!ui.pendingPwFileId) return '';
    const f = ui.files.find((x) => x.id === ui.pendingPwFileId);
    if (!f) return '';
    return `
      <dialog open class="bulk-pw-dialog">
        <form method="dialog" class="bulk-pw-form">
          <h3>Password-Protected PDF</h3>
          <p class="hint">Enter password once to extract <strong>${esc(f.fileName)}</strong>. Passwords are never saved.</p>
          <input id="bulkPdfPw" type="password" autocomplete="off" placeholder="PDF password" />
          <div class="bulk-row-btns">
            <button class="btn primary" type="button" data-submit-pw>Unlock once</button>
            <button class="btn ghost" type="button" data-skip-pw>Skip file</button>
          </div>
        </form>
      </dialog>
    `;
  }

  /* ---------------- Actions & Handlers ---------------- */

  function applyPreset(preset) {
    if (preset === 'certificates') {
      ui.mode = 'template_sequence';
      ui.templateMode = 'catalog';
      ui.types = ['completionCertificate'];
      ui.sequenceRule.enabled = true;
      ui.sequenceRule.prefix = 'CERT-2026-';
      ui.printLayout = '1up';
      if (!ui.dataset && window.ws && Array.isArray(ws.team) && ws.team.length) loadTeamRoster();
    } else if (preset === 'offers') {
      ui.mode = 'records_to_docs';
      ui.templateMode = 'catalog';
      ui.types = ['offerLetter'];
      ui.sequenceRule.enabled = false;
      ui.printLayout = '1up';
    } else if (preset === 'ocr_csv') {
      ui.mode = 'files_to_csv';
    } else if (preset === 'print_4up') {
      ui.mode = 'records_to_docs';
      ui.templateMode = 'custom';
      ui.printLayout = '4up';
      ui.sequenceRule.enabled = true;
      ui.sequenceRule.prefix = 'BADGE-';
      if (!ui.dataset && window.ws && Array.isArray(ws.team) && ws.team.length) loadTeamRoster();
    }
    refreshMappings();
    render();
  }

  async function processFilesList(fileList) {
    ui.fileBusy = true;
    const queue = Array.from(fileList || []).map((file, idx) => ({
      id: 'f_' + Date.now() + '_' + idx,
      file,
      fileName: file.name,
      pageCount: 1,
      ocrUsed: false,
      fingerprint: 'PENDING',
      status: 'processing',
      rawText: '',
      fields: { file_name: file.name },
      errorMessage: '',
    }));
    ui.files = ui.files.concat(queue);
    render();

    let cursor = 0;
    async function worker() {
      while (cursor < queue.length) {
        const entry = queue[cursor++];
        try {
          const out = await QDBulk.extractFileToRecord(entry.file, { ocrLang: ui.ocrLang, allowOcr: true });
          Object.assign(entry, { status: 'done', ...out });
        } catch (err) {
          if (err && err.code === 'PASSWORD_REQUIRED') {
            entry.status = 'needs_password';
            entry.errorMessage = 'Password required';
            if (!ui.pendingPwFileId) ui.pendingPwFileId = entry.id;
          } else {
            entry.status = 'error';
            entry.errorMessage = (err && err.message) || 'Unreadable file';
          }
        }
        render();
      }
    }
    await Promise.all([worker(), worker()]);
    ui.fileBusy = false;
    if (typeof QDBulk.discoverBatchSchema === 'function') {
      QDBulk.discoverBatchSchema(ui.files);
    }
    render();
    if (window.LocalAI && LocalAI.ready && ui.files.some((f) => f.status === 'done' && f.rawText)) {
      runAiCleanup('files');
    }
  }

  async function retryFileWithPassword(id, password) {
    const entry = ui.files.find((f) => f.id === id);
    if (!entry || !entry.file) { ui.pendingPwFileId = null; render(); return; }
    ui.pendingPwFileId = null;
    entry.status = 'processing';
    render();
    try {
      const out = await QDBulk.extractFileToRecord(entry.file, { ocrLang: ui.ocrLang, password, allowOcr: true });
      Object.assign(entry, { status: 'done', errorMessage: '', ...out });
    } catch (err) {
      entry.status = err && err.code === 'PASSWORD_REQUIRED' ? 'needs_password' : 'error';
      entry.errorMessage = (err && err.message) || 'Could not unlock PDF';
    }
    render();
  }

  async function runAiCleanup(kind) {
    if (!window.LocalAI || typeof LocalAI.ask !== 'function') {
      if (typeof toast === 'function') toast('Local AI is not ready yet.');
      return;
    }
    ui.aiState = 'thinking';
    render();
    try {
      if (kind === 'map' && ui.dataset) {
        const unmapped = ui.mappings.filter((m) => m.confidence === 'Unmapped');
        if (!unmapped.length) { ui.aiState = 'idle'; render(); return; }
        ui.aiState = 'writing';
        render();
        const prompt = `Map source headers ${JSON.stringify(ui.dataset.headers)} to targets ${JSON.stringify(unmapped.map((u) => u.targetId))}. Reply ONLY JSON object {targetId: sourceHeader}.`;
        const reply = await LocalAI.ask(prompt, { maxTokens: 240 });
        const m = String(reply || '').match(/\{[\s\S]*\}/);
        if (m) {
          const obj = JSON.parse(m[0]);
          Object.entries(obj).forEach(([k, v]) => {
            if (ui.dataset.headers.includes(v)) ui.mappingOverrides[k] = v;
          });
          refreshMappings();
        }
      } else if (kind === 'files' && ui.files.length) {
        const done = ui.files.filter((x) => x.status === 'done' && x.rawText);
        if (!done.length) { ui.aiState = 'idle'; render(); return; }

        // Pass 1: Discover recurring pattern columns across ALL uploaded files together
        const samples = done.slice(0, 6).map((f, i) => `File ${i + 1} (${f.fileName}):\n${f.rawText.slice(0, 420)}`).join('\n---\n');
        const schemaPrompt = `Analyze these extracted documents and find the common repeating CSV columns across all of them. Reply ONLY with a JSON array of 3 to 8 clean snake_case column names (e.g. ["name","id","date","department","amount"]).\n\n${samples}`;
        const schemaReply = await LocalAI.ask(schemaPrompt, { maxTokens: 160 });
        const arrMatch = String(schemaReply || '').match(/\[[\s\S]*?\]/);
        let patternCols = ['name', 'id', 'date', 'email', 'amount'];
        if (arrMatch) {
          try {
            const parsed = JSON.parse(arrMatch[0]);
            const clean = parsed.map((k) => String(k || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')).filter((k) => k && k !== 'file_name' && k !== 'layout_group');
            if (clean.length) patternCols = Array.from(new Set(clean)).slice(0, 10);
          } catch (err) { /* keep defaults */ }
        }
        ui.aiPatternCols = patternCols;
        patternCols.forEach((c) => { if (!ui.extraCsvColumns.includes(c)) ui.extraCsvColumns.push(c); });

        // Pass 2: Extract matching pattern fields for EVERY added file into CSV cells
        ui.aiState = 'writing';
        render();
        for (const f of done) {
          const fillPrompt = `Extract values for ONLY these JSON columns ${JSON.stringify(patternCols)} from this document text. Use "" if absent. Reply ONLY with a JSON object.\n\nFile: ${f.fileName}\n${f.rawText.slice(0, 1100)}`;
          const reply = await LocalAI.ask(fillPrompt, { maxTokens: 240 });
          const m = String(reply || '').match(/\{[\s\S]*\}/);
          if (m) {
            try {
              const extra = JSON.parse(m[0]);
              f.aiFilled = f.aiFilled || {};
              patternCols.forEach((col) => {
                const v = extra[col];
                if (v != null && String(v).trim() !== '' && String(v).trim() !== 'null') {
                  f.fields[col] = String(v).trim();
                  f.aiFilled[col] = true;
                }
              });
            } catch (err) { /* keep deterministic fields */ }
          }
          render();
        }
      }
    } catch (err) { /* preserve deterministic mappings */ }
    ui.aiState = 'idle';
    render();
  }

  function loadTeamRoster() {
    const list = (window.ws && Array.isArray(ws.team)) ? ws.team : [];
    if (!list.length) return;
    const headers = ['name', 'code', 'designation', 'department', 'email', 'phone', 'doj'];
    const rows = list.map((p) => headers.map((h) => String(p[h] || '')));
    ui.dataset = { name: 'QuikTools People Roster', encoding: 'utf-8', delimiter: ',', headers, rows, raggedRowIndices: [] };
    ui.mappingOverrides = {};
    refreshMappings();
    render();
  }

  async function exportDocsBatch(mode) {
    if (!ui.dataset || ui.run.active) return;
    const quality = computeQuality();
    const records = resolvedRecordObjects(quality);
    if (!records.length) return;

    const total = records.length;
    ui.run = { active: true, paused: false, cancelled: false, label: mode === 'zip' ? 'Building chunked ZIP…' : 'Rendering PDF sheets…', done: 0, total, lastSequenceNumber: null };
    ui.result = null;
    render();

    const batchItems = [];
    const manifest = [];
    const errors = [];
    const baseStart = ui.sequenceRule.resumeFrom != null ? Number(ui.sequenceRule.resumeFrom) : Number(ui.sequenceRule.startNumber);

    try {
      const transformedRows = transformedDatasetRows();
      let catalogItems = [];
      if (ui.templateMode === 'catalog') {
        catalogItems = QDBulk.buildDocs({
          types: ui.types,
          headers: ui.dataset.headers,
          mapping: buildTargetMappingDict(),
          records: records.map((r, idx) => ({ ...r, row: transformedRows[idx], errors: [], warnings: [] })),
          date: ui.date,
          template: ui.template,
          refStart: baseStart,
          filenamePattern: ui.filenamePattern,
          batchId: 'batch_' + Date.now().toString(36),
        });
      }

      for (let i = 0; i < total; i++) {
        const rec = records[i];
        const cat = catalogItems[i];
        if (cat && ui.sequenceRule.enabled && quality.ids[i] && ui.sequenceRule.targetField === 'r:refNo') {
          cat.doc.refNo = quality.ids[i];
        }
        batchItems.push({
          doc: cat ? cat.doc : null,
          customHtml: ui.templateMode === 'custom' ? ui.customHtml : null,
          flatValues: rec.flat,
          filename: (cat ? cat.filename : (QDBulk.fileToken(rec.name) + '-' + (i + 1) + '.pdf')),
          sequenceId: (quality && quality.ids[i]) || (cat && cat.doc.refNo) || '',
          recordKey: rec.flat.code || rec.flat.email || ('row-' + (i + 1)),
        });
      }

      if (mode === 'pdf') {
        const blob = await QDBulk.printSheetsPdf(
          batchItems,
          { layout: ui.printLayout, shouldPause: () => ui.run.paused, shouldCancel: () => ui.run.cancelled },
          (done, tot, name) => {
            ui.run.done = done;
            ui.run.lastSequenceNumber = baseStart + done * ui.sequenceRule.step;
            manifest.push({ index: done - 1, recordKey: batchItems[done - 1].recordKey, outputName: name, sequenceId: batchItems[done - 1].sequenceId, status: 'ok' });
            render();
          },
        );
        downloadBlob(blob, `bulk-${ui.printLayout}.pdf`);
      } else {
        const entries = [];
        const enc = new TextEncoder();
        for (let i = 0; i < batchItems.length; i++) {
          if (ui.run.cancelled) throw new Error('CANCELLED');
          while (ui.run.paused) {
            if (ui.run.cancelled) throw new Error('CANCELLED');
            await new Promise((r) => setTimeout(r, 120));
          }
          const item = batchItems[i];
          try {
            if (item.doc) {
              const single = await QDBulk.docPdfEntries([item]);
              entries.push(single[0]);
            } else {
              const blob = await QDBulk.printSheetsPdf([item], { layout: ui.printLayout });
              entries.push({ name: item.filename, bytes: new Uint8Array(await blob.arrayBuffer()) });
            }
            manifest.push({ index: i, recordKey: item.recordKey, outputName: item.filename, sequenceId: item.sequenceId, status: 'ok' });
          } catch (rowErr) {
            errors.push({ index: i, sourceName: item.recordKey, code: 'RENDER_ERROR', message: rowErr.message || 'Render error', recoverable: true, timestamp: new Date().toISOString() });
            manifest.push({ index: i, recordKey: item.recordKey, outputName: item.filename, sequenceId: item.sequenceId, status: 'error', message: rowErr.message });
          }
          ui.run.done = i + 1;
          ui.run.lastSequenceNumber = baseStart + (i + 1) * ui.sequenceRule.step;
          render();
          await new Promise((r) => setTimeout(r, 0));
        }
        entries.push({ name: 'run_manifest.csv', bytes: enc.encode(QDBulk.buildManifestCsv(manifest)) });
        entries.push({ name: 'errors.json', bytes: enc.encode(QDBulk.buildErrorsJson(errors)) });
        downloadBlob(QDBulk.zip(entries), 'bulk-studio-batch.zip');
      }

      QDBulk.addHistory({ id: 'hist_' + Date.now(), title: ui.dataset.name, count: batchItems.length });
      ui.result = { docsCount: batchItems.length, manifest, errors, action: mode };
      ui.run.active = false;
    } catch (err) {
      if (err && err.message === 'CANCELLED') {
        ui.run.active = false;
        ui.run.cancelled = true;
        if (ui.run.lastSequenceNumber != null) ui.sequenceRule.resumeFrom = ui.run.lastSequenceNumber;
        ui.result = { docsCount: manifest.length, manifest, errors, action: 'cancelled' };
      } else {
        ui.run.active = false;
        if (typeof toast === 'function') toast(err.message || 'Batch export failed.', 'bad');
      }
    }
    render();
  }

  function exportFilesCsvOrZip(asZip) {
    const done = ui.files.filter((f) => f.status === 'done');
    if (!done.length) return;
    const headers = activeCsvHeaders(done);
    const rows = done.map((f) => headers.map((h) => (h === 'layout_group' ? f.fingerprint : f.fields[h] || '')));
    const csv = QDBulk.buildCsv(headers, rows, ui.csvOpts);
    if (!asZip) {
      downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'extracted-files.csv');
      return;
    }
    const enc = new TextEncoder();
    const manifest = ui.files.map((f, idx) => ({ index: idx, recordKey: f.fileName, outputName: 'extracted-files.csv', status: f.status === 'done' ? 'ok' : 'error', message: f.errorMessage || '' }));
    const errors = ui.files.filter((f) => f.status !== 'done').map((f, idx) => ({ index: idx, sourceName: f.fileName, code: f.status.toUpperCase(), message: f.errorMessage || f.status, recoverable: true, timestamp: new Date().toISOString() }));
    const blob = QDBulk.zip([
      { name: 'extracted-files.csv', bytes: enc.encode(csv) },
      { name: 'run_manifest.csv', bytes: enc.encode(QDBulk.buildManifestCsv(manifest)) },
      { name: 'errors.json', bytes: enc.encode(QDBulk.buildErrorsJson(errors)) },
    ]);
    downloadBlob(blob, 'extracted-files-bundle.zip');
  }

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------------- Event Binding ---------------- */

  function bind() {
    if (!rootEl) return;

    rootEl.querySelectorAll('[data-pick-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.mode = btn.dataset.pickMode === 'template_sequence' ? 'records_to_docs' : btn.dataset.pickMode;
        if (btn.dataset.pickMode === 'template_sequence') ui.sequenceRule.enabled = true;
        render();
      });
    });

    rootEl.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
    });

    rootEl.querySelectorAll('[data-back-hub]').forEach((b) => b.addEventListener('click', () => { ui.mode = null; ui.result = null; render(); }));
    rootEl.querySelectorAll('[data-del-hist]').forEach((b) => b.addEventListener('click', () => { QDBulk.removeHistory(b.dataset.delHist); render(); }));

    /* Files -> CSV listeners */
    const multiIn = rootEl.querySelector('#bulkMultiFiles');
    if (multiIn) multiIn.addEventListener('change', (e) => { if (e.target.files.length) processFilesList(e.target.files); });
    rootEl.querySelectorAll('[data-file-drop]').forEach((dz) => {
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('over'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('over'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('over');
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
          processFilesList(e.dataTransfer.files);
        }
      });
    });
    const ocrSel = rootEl.querySelector('#bulkOcrLang');
    if (ocrSel) ocrSel.addEventListener('change', (e) => { ui.ocrLang = e.target.value; });
    rootEl.querySelectorAll('[data-remove-file]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); ui.files = ui.files.filter((f) => f.id !== b.dataset.removeFile); if (ui.selectedFileId === b.dataset.removeFile) ui.selectedFileId = null; render(); }));
    rootEl.querySelectorAll('[data-retry-file]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const f = ui.files.find((x) => x.id === b.dataset.retryFile);
      if (f && f.file) processFilesList([f.file]);
    }));
    rootEl.querySelectorAll('[data-unlock-file]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); ui.pendingPwFileId = b.dataset.unlockFile; render(); }));
    rootEl.querySelectorAll('[data-select-file]').forEach((card) => card.addEventListener('click', () => {
      ui.selectedFileId = card.dataset.selectFile;
      render();
    }));
    rootEl.querySelectorAll('[data-ext-tab]').forEach((b) => b.addEventListener('click', () => {
      ui.extractPreviewTab = b.dataset.extTab;
      render();
    }));
    const carEl = rootEl.querySelector('#bulkFilesCarousel');
    rootEl.querySelector('[data-carousel-prev]')?.addEventListener('click', () => { if (carEl) carEl.scrollBy({ left: -260, behavior: 'smooth' }); });
    rootEl.querySelector('[data-carousel-next]')?.addEventListener('click', () => { if (carEl) carEl.scrollBy({ left: 260, behavior: 'smooth' }); });
    rootEl.querySelectorAll('[data-pick-rec]').forEach((b) => b.addEventListener('click', () => {
      ui.previewIndex = Number(b.dataset.pickRec) || 0;
      render();
    }));
    rootEl.querySelectorAll('[data-edit-file]').forEach((inp) => inp.addEventListener('change', () => {
      const f = ui.files.find((x) => x.id === inp.dataset.editFile);
      if (f) f.fields[inp.dataset.editField] = inp.value;
    }));
    const bom = rootEl.querySelector('#csvBom');
    if (bom) bom.addEventListener('change', (e) => { ui.csvOpts.includeBom = e.target.checked; });
    const fg = rootEl.querySelector('#csvFormula');
    if (fg) fg.addEventListener('change', (e) => { ui.csvOpts.neutralizeFormulas = e.target.checked; });
    const delSel = rootEl.querySelector('#csvDelim');
    if (delSel) delSel.addEventListener('change', (e) => { ui.csvOpts.delimiter = e.target.value; });
    rootEl.querySelector('[data-export-files-csv]')?.addEventListener('click', () => exportFilesCsvOrZip(false));
    rootEl.querySelector('[data-export-files-zip]')?.addEventListener('click', () => exportFilesCsvOrZip(true));
    rootEl.querySelectorAll('[data-ai-clean-files]').forEach((b) => b.addEventListener('click', () => runAiCleanup('files')));
    rootEl.querySelector('[data-add-csv-col]')?.addEventListener('click', () => {
      const inp = rootEl.querySelector('#bulkNewColName');
      const key = String((inp && inp.value) || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
      if (!key) return;
      ui.removedCsvColumns = ui.removedCsvColumns.filter((c) => c !== key);
      if (!ui.extraCsvColumns.includes(key)) ui.extraCsvColumns.push(key);
      render();
    });
    rootEl.querySelectorAll('[data-del-csv-col]').forEach((b) => b.addEventListener('click', () => {
      const col = b.dataset.delCsvCol;
      if (col && !ui.removedCsvColumns.includes(col)) ui.removedCsvColumns.push(col);
      render();
    }));

    /* Password modal */
    rootEl.querySelector('[data-submit-pw]')?.addEventListener('click', () => {
      const pw = (rootEl.querySelector('#bulkPdfPw') || {}).value || '';
      retryFileWithPassword(ui.pendingPwFileId, pw);
    });
    rootEl.querySelector('[data-skip-pw]')?.addEventListener('click', () => {
      const f = ui.files.find((x) => x.id === ui.pendingPwFileId);
      if (f) f.status = 'error';
      ui.pendingPwFileId = null;
      render();
    });

    /* Records -> Docs listeners */
    const sheetIn = rootEl.querySelector('#bulkSheetInput');
    if (sheetIn) sheetIn.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        ui.dataset = await QDBulk.parseRecordsInput(file);
        ui.mappingOverrides = {};
        refreshMappings();
        ui.previewIndex = 0;
        ui.mappingModalOpen = ui.mappings.some((m) => m.confidence !== 'High');
        render();
      } catch (err) {
        if (typeof toast === 'function') toast(err.message || 'Could not parse dataset.', 'bad');
      }
    });

    rootEl.querySelector('[data-toggle-paste]')?.addEventListener('click', () => { ui.pasteOpen = !ui.pasteOpen; render(); });
    rootEl.querySelector('[data-apply-paste]')?.addEventListener('click', async () => {
      ui.pasteText = (rootEl.querySelector('#bulkPasteArea') || {}).value || '';
      try {
        ui.dataset = await QDBulk.parseRecordsInput(ui.pasteText, 'pasted-records');
        ui.mappingOverrides = {};
        refreshMappings();
        ui.pasteOpen = false;
        ui.mappingModalOpen = ui.mappings.some((m) => m.confidence !== 'High');
        render();
      } catch (err) {
        if (typeof toast === 'function') toast(err.message || 'Could not parse pasted records.', 'bad');
      }
    });
    rootEl.querySelectorAll('[data-open-map-modal]').forEach((b) => b.addEventListener('click', () => { ui.mappingModalOpen = true; render(); }));
    rootEl.querySelectorAll('[data-close-map-modal]').forEach((b) => b.addEventListener('click', () => { ui.mappingModalOpen = false; render(); }));
    rootEl.querySelector('[data-load-roster]')?.addEventListener('click', loadTeamRoster);

    rootEl.querySelectorAll('[data-tpl-mode]').forEach((b) => b.addEventListener('click', () => {
      ui.templateMode = b.dataset.tplMode;
      ui.mappingOverrides = {};
      refreshMappings();
      render();
    }));

    rootEl.querySelectorAll('[data-quick-type]').forEach((b) => b.addEventListener('click', () => {
      ui.types = [b.dataset.quickType];
      ui.mappingOverrides = {};
      refreshMappings();
      render();
    }));

    const catSel = rootEl.querySelector('#bulkCatalogType');
    if (catSel) catSel.addEventListener('change', (e) => {
      ui.types = [e.target.value];
      ui.mappingOverrides = {};
      refreshMappings();
      render();
    });

    const tplUp = rootEl.querySelector('#bulkTplUpload');
    if (tplUp) tplUp.addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      if (/\.docx$/i.test(f.name)) {
        const txt = await QDBulk.extractDocxText(await f.arrayBuffer());
        ui.customHtml = `<div style="white-space:pre-wrap;font-size:14px;line-height:1.55;">${esc(txt)}</div>`;
      } else {
        ui.customHtml = QDBulk.decodeBytesAuto(new Uint8Array(await f.arrayBuffer())).text;
      }
      refreshMappings();
      render();
    });

    const customArea = rootEl.querySelector('#bulkCustomHtml');
    if (customArea) customArea.addEventListener('change', (e) => {
      ui.customHtml = e.target.value;
      refreshMappings();
      render();
    });

    /* Sequence listeners */
    const seqEnable = rootEl.querySelector('#seqEnable');
    if (seqEnable) seqEnable.addEventListener('change', (e) => { ui.sequenceRule.enabled = e.target.checked; render(); });
    [
      ['#seqTarget', 'targetField', String],
      ['#seqPrefix', 'prefix', String],
      ['#seqSuffix', 'suffix', String],
      ['#seqStart', 'startNumber', Number],
      ['#seqPad', 'zeroPad', Number],
      ['#seqStep', 'step', Number],
      ['#seqScope', 'scope', String],
      ['#seqGroupCol', 'groupByHeader', String],
    ].forEach(([sel, key, conv]) => {
      const el = rootEl.querySelector(sel);
      if (el) el.addEventListener('change', (e) => {
        ui.sequenceRule[key] = conv(e.target.value);
        if (key === 'startNumber') ui.sequenceRule.resumeFrom = null;
        render();
      });
    });
    rootEl.querySelector('[data-reset-resume]')?.addEventListener('click', () => { ui.sequenceRule.resumeFrom = null; render(); });

    /* Mapping & Transform dropdowns */
    rootEl.querySelectorAll('.bulk-map-select').forEach((sel) => sel.addEventListener('change', () => {
      ui.mappingOverrides[sel.dataset.mapTarget] = sel.value;
      refreshMappings();
      render();
    }));
    rootEl.querySelectorAll('.bulk-tr-select').forEach((sel) => sel.addEventListener('change', () => {
      const t = sel.dataset.trTarget;
      ui.transformOverrides[t] = { ...(ui.transformOverrides[t] || {}), kind: sel.value };
      refreshMappings();
      render();
    }));

    rootEl.querySelector('[data-ai-map-cols]')?.addEventListener('click', () => runAiCleanup('map'));
    rootEl.querySelector('[data-prev-rec]')?.addEventListener('click', () => { ui.previewIndex = Math.max(0, ui.previewIndex - 1); render(); });
    rootEl.querySelector('[data-next-rec]')?.addEventListener('click', () => { ui.previewIndex++; render(); });

    rootEl.querySelectorAll('[data-pick-layout]').forEach((b) => b.addEventListener('click', () => {
      ui.printLayout = b.dataset.pickLayout;
      render();
    }));

    rootEl.querySelectorAll('[data-export-docs]').forEach((b) => b.addEventListener('click', () => exportDocsBatch(b.dataset.exportDocs)));
    rootEl.querySelector('[data-pause-run]')?.addEventListener('click', () => { ui.run.paused = !ui.run.paused; render(); });
    rootEl.querySelector('[data-cancel-run]')?.addEventListener('click', () => { ui.run.cancelled = true; });
    rootEl.querySelector('[data-dl-manifest]')?.addEventListener('click', () => {
      if (ui.result) downloadBlob(new Blob([QDBulk.buildManifestCsv(ui.result.manifest)], { type: 'text/csv;charset=utf-8' }), 'run_manifest.csv');
    });
    rootEl.querySelector('[data-dl-errors]')?.addEventListener('click', () => {
      if (ui.result) downloadBlob(new Blob([QDBulk.buildErrorsJson(ui.result.errors)], { type: 'application/json;charset=utf-8' }), 'errors.json');
    });
    rootEl.querySelector('[data-save-docs]')?.addEventListener('click', () => {
      if (!ui.dataset || ui.templateMode !== 'catalog' || !window.QDWorkspace) return;
      const quality = computeQuality();
      const records = resolvedRecordObjects(quality);
      const items = QDBulk.buildDocs({
        types: ui.types,
        headers: ui.dataset.headers,
        mapping: buildTargetMappingDict(),
        records: records.map((r) => ({ ...r, errors: [], warnings: [] })),
        date: ui.date,
        template: ui.template,
        refStart: ui.sequenceRule.startNumber,
        filenamePattern: ui.filenamePattern,
      });
      QDWorkspace.addDocs(items.map((x) => x.doc));
      if (typeof toast === 'function') toast(`Saved ${items.length} document(s) to My Documents.`);
    });
  }

  function mount(route, container) {
    rootEl = container;
    render();
  }

  /** Cross-tool bridge: load rows from the Spreadsheet Studio into Create in Bulk. */
  function openDataset(input) {
    const src = input || {};
    const headers = (Array.isArray(src.headers) ? src.headers : []).map((h) => String(h == null ? '' : h).trim()).filter((h, i, all) => h !== '' || all.indexOf(h) === i);
    const rawRows = Array.isArray(src.rows) ? src.rows : [];
    if (!headers.length || !rawRows.length) return false;
    const rows = rawRows.map((r) => {
      if (Array.isArray(r)) return headers.map((_h, i) => (r[i] == null ? '' : String(r[i])));
      return headers.map((h) => (r && r[h] != null ? String(r[h]) : ''));
    });
    ui.dataset = { name: String(src.name || 'Spreadsheet rows'), encoding: 'utf-8', delimiter: ',', headers, rows, raggedRowIndices: [] };
    ui.selectedFileId = null;
    ui.mode = 'records_to_docs';
    ui.previewIndex = 0;
    ui.pasteOpen = false;
    try { refreshMappings(); } catch (err) { /* mappings refresh is best-effort */ }
    if (rootEl) render();
    return true;
  }

  window.QDBulkUI = {
    handles(view) { return view === 'bulk'; },
    mount,
    onAction() { return false; },
    openDataset,
    _state: () => ui,
    _exportZip: () => exportDocsBatch('zip'),
  };
})();
