/* ============================================================
   QuickDoc — Local AI Engine & Contextual Modal
   Uses ai-worker.js (Transformers.js) for 100% on-device inference.
   No floating corner launcher — the full Writing Studio lives at #/writing.
   Contextual invocations (doc draft, OCR cleanup, image advisor, bulk CSV)
   open in a native <dialog> modal or feed the Writing Studio directly.
   ============================================================ */
'use strict';
(function () {
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const MASCOT_SVG = `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <path class="pet-antenna" d="M32 10V4.5"/>
    <circle class="pet-bulb" cx="32" cy="3.6" r="2.6"/>
    <path class="pet-shell" d="M32 8c11.6 0 19.5 7.2 19.5 18v12.5c0 7.6-5.6 12.5-13 12.5H25.5c-7.4 0-13-4.9-13-12.5V26C12.5 15.2 20.4 8 32 8Z"/>
    <path class="pet-belly" d="M22 42.5c0-4.4 4.5-7.5 10-7.5s10 3.1 10 7.5c0 4-3.4 6.5-9.6 6.5S22 47.4 22 42.5Z"/>
    <ellipse class="pet-eye pet-eye-l" cx="25.4" cy="27.5" rx="2.5" ry="3"/>
    <ellipse class="pet-eye pet-eye-r" cx="38.6" cy="27.5" rx="2.5" ry="3"/>
    <path class="pet-mouth" d="M27.5 34.5c1.6 1.8 7.4 1.8 9 0"/>
  </svg>`;

  function pipHtml(cls) {
    if (typeof window.mascotSvg === 'function') return window.mascotSvg(cls || '', '');
    return `<span class="pet ${cls || ''}" data-pet><span class="pet-body">${MASCOT_SVG}</span></span>`;
  }

  function withExamples(examples, task) {
    return `Examples:\n${examples.join('\n---\n')}\n---\n${task}`;
  }

  const TASKS = {
    general: [
      { id: 'rewrite', label: 'Rewrite clearly', cta: 'Rewrite', max: 256, maxIn: 2800, placeholder: 'Paste the text you want to rewrite clearly…', system: 'You rewrite text in clear, simple, professional English. Keep every fact and name. Return only the rewritten text, with no explanation.', build: (u, c) => withExamples(['Input: We gotta send the report soon so please check it.\nOutput: We need to send the report soon, so please review it.'], `Rewrite this text to be clearer and more concise:\n\n${c || u}`) },
      { id: 'summarize', label: 'Summarise', cta: 'Summarise', max: 160, maxIn: 2800, placeholder: 'Paste the text you want to shorten…', system: 'You summarise text in 2 to 4 short sentences of plain English. Give only the summary. Do not add a title or preamble.', build: (u, c) => withExamples(['Input: The team shipped the new portal on Monday. It cuts upload time from ten minutes to two.\nOutput: The team released a new portal on Monday. It cuts upload time from ten minutes to two.'], `Summarise this text:\n\n${c || u}`) },
    ],
    docs: [
      { id: 'draft', label: 'Draft document body', cta: 'Draft body', max: 480, maxIn: 2600, rewrite: true, placeholder: 'Optional instruction, e.g. keep it to four short clauses, or use a formal tone…', system: 'You draft a complete document body from supplied facts. Use plain professional English, short headings and complete clauses. Use only the facts provided. Do not invent names, amounts, dates or promises. Return only the document body. No markdown fences and no commentary.', build: (u, c) => withExamples(['Document: Employment verification letter\nPerson: Asha Rao, Product Designer\nCompany: Northstar Studio, Ahmedabad\nFacts: Joined 4 March 2024. Annual salary ₹9,60,000. Full-time.\nOutput:\nTo Whom It May Concern,\n\nThis letter confirms that Asha Rao is employed by Northstar Studio as a Product Designer. She joined the company on 4 March 2024 and works full time.\n\nHer annual salary is ₹9,60,000. This letter is issued at her request for official purposes.\n\nSincerely,\nNorthstar Studio'], `Write the complete body for this document. Use only the facts below. Add no new names, amounts, dates or promises.${u ? `\nInstruction: ${u}` : ''}\n\nDocument facts:\n${c || u}\n\nDocument body:`) },
      { id: 'clause', label: 'Rewrite clause', cta: 'Rewrite clause', max: 180, maxIn: 1800, selection: true, placeholder: 'Optional instruction, e.g. make this clause tighter or more formal…', system: 'You rewrite one legal or business clause in clear, formal English. Keep every fact, number, date, name and obligation. Do not add new promises. Return only the rewritten clause, with no heading, explanation or quotation marks.', build: (u, c) => withExamples(['Clause: The employee shall be permitted to take 18 days of paid leave in each calendar year, subject to the approval of the reporting manager.\nOutput: The Employee may take 18 days of paid leave in each calendar year, subject to the Reporting Manager\'s approval.'], `Rewrite this clause. Keep every fact, number, date, name and obligation. Return only the clause.${u ? `\nInstruction: ${u}` : ''}\n\nClause:\n${c || u}`) },
      { id: 'formal', label: 'Make formal / concise', cta: 'Make formal', max: 256, maxIn: 2800, rewrite: true, placeholder: 'Optional note. Uses the focused text field when one is available…', system: 'You rewrite text into formal, concise professional language. Keep every fact, number, date and name exact. Return only the rewritten text, with no explanation.', build: (u, c) => withExamples(['Input: Hey, can you send the invoice by Friday? We need it for payment.\nOutput: Please send the invoice by Friday so that we can process the payment.'], `Rewrite this text in formal, concise language. Keep all facts, numbers and names exact.${u ? `\nExtra instruction: ${u}` : ''}\n\nText:\n${c || u}`) },
      { id: 'placeholders', label: 'Fill placeholders', cta: 'Fill placeholders', max: 256, maxIn: 2400, rewrite: true, placeholder: 'Short note with names, dates and terms for [Name], [Date], [Terms]…', system: 'You fill placeholders in a document using only the facts in the note. Keep the document structure and return only the completed text.', build: (u, c) => withExamples(['Input note: Name: Asha Rao. Date: 5 May 2026. Terms: 30 days.\nInput document: Dear [Name], this agreement starts on [Date]. Payment terms: [Terms].\nOutput: Dear Asha Rao, this agreement starts on 5 May 2026. Payment terms: 30 days.'], `Fill every placeholder using only the note. Do not invent facts.\n\nNote:\n${u}\n\nDocument:\n${c || '(No document text was found. Write a short document from the note.)'}`) },
      { id: 'grammar', label: 'Fix grammar & formatting', cta: 'Fix text', max: 256, maxIn: 2800, rewrite: true, placeholder: 'Optional note. Uses the focused text field when one is available…', system: 'You fix grammar, spelling, punctuation and formatting. Remove broken Markdown artifacts and uneven spacing. Keep the meaning, facts, structure and clause numbering. Return only the corrected text.', build: (u, c) => withExamples(['Input: **summary**  we has recieved the payment on 3 may\nOutput: Summary: We have received the payment on 3 May.'], `Fix grammar, Markdown artifacts, broken line breaks and uneven headings in this text. Keep clause numbers. Return only the clean result.\n\n${c || u}`) },
    ],
    image: [
      { id: 'filename', label: 'Smart filename', cta: 'Create filename', max: 24, maxIn: 500, placeholder: 'Describe the photo, e.g. blue running shoes on a white desk…', system: 'You create clean archive-friendly filenames. Reply with one filename only: lowercase letters, numbers and hyphens, 2 to 6 words, no extension, no quotes, no explanation.', build: (u, c) => withExamples(['Input: Blue running shoes on a white desk\nOutput: blue-running-shoes-white-desk'], `Create one filename for this image.\nDescription: ${u || 'processed image'}\nImage facts: ${c || 'none'}`) },
      { id: 'portal', label: 'Portal preset advisor', cta: 'Get setup', max: 80, maxIn: 500, placeholder: 'Type a portal rule, e.g. “passport photo under 100 KB, 35×45 mm, JPG only”…', system: 'You are an upload-portal photo advisor for QuickDoc Image Studio. Available tools: Resize (35x45 mm 300 dpi, 2x2 in 300 dpi, 600x600 px, 1920x1080); Compress to size with KB or MB target and JPG/PNG/WebP; Pad to fit; Crop ratio; Passport sheet 4x6 or A4; Convert format. Reply in at most 4 short lines. Use only these line starts: Tool:, Size:, Target:, Format:. Use exact values.', build: (u) => withExamples(['Requirement: passport photo under 100 KB, 35x45 mm, JPG only\nOutput:\nTool: Compress to size\nSize: 35x45 mm, 300 dpi\nTarget: 100 KB\nFormat: JPG'], `Requirement: ${u}\nOutput:`) },
      { id: 'alt', label: 'Alt text & caption', cta: 'Write caption', max: 72, maxIn: 500, placeholder: 'Short note about the picture: subject, action, setting…', system: 'You write concise, useful alt text and captions. Reply as two short lines: Alt text: ... and Caption: ... No extra text.', build: (u) => withExamples(['Input: A golden retriever running on a beach at sunset\nOutput:\nAlt text: Golden retriever running across a beach at sunset\nCaption: Evening run by the sea.'], `Write alt text and a short caption for this image.\nDetails: ${u || 'processed image'}`) },
    ],
    ocr: [
      { id: 'clean', label: 'Clean & structure', cta: 'Clean text', max: 480, maxIn: 3000, placeholder: 'Optional note for the cleanup…', rewrite: true, fullField: true, system: 'You clean raw OCR text. Fix broken line wraps, spacing, obvious misread characters such as O/0 and l/1 using context, and remove stray headers or footers. Keep all numbers, dates and names exact. Return only the cleaned text.', build: (u, c) => withExamples(['Input: 1NV0ICE N0: 4821\nD ate : 12-04-2026\nT0TAL 1,250\nOutput: Invoice No: 4821\nDate: 12-04-2026\nTotal: 1,250'], `Clean and structure this OCR text. Keep every number, date and name unchanged.${u ? `\nNote: ${u}` : ''}\n\nOCR text:\n${c || u}`) },
      { id: 'fields', label: 'Extract fields', cta: 'Extract fields', max: 280, maxIn: 2800, json: true, fullField: true, prefill: '{"fields":[', balanced: true, placeholder: 'Optional fields to focus on, e.g. Invoice Number, Date, Vendor, Subtotal, Tax, Total…', system: 'You extract structured data from OCR text. Reply with strict valid JSON only. Use one object shaped like {"fields":[{"label":"...","value":"..."}]}. No markdown fences, no comments, no extra text.', build: (u, c) => withExamples(['Input: Invoice No: 4821. Date: 12-04-2026. Total: 1,250.\nOutput: {"fields":[{"label":"Invoice Number","value":"4821"},{"label":"Date","value":"12-04-2026"},{"label":"Total","value":"1,250"}]}'], `Extract key-value fields from this OCR text. Focus on: ${u || 'Invoice Number, Date, Vendor, Subtotal, Tax, Total, names, addresses and reference numbers'}. Return one JSON object with a fields array only.\n\nOCR text:\n${c || u}`) },
    ],
    bulk: [
      { id: 'mapcsv', label: 'AI Map to CSV', cta: 'Make CSV', max: 420, maxIn: 2600, json: true, csvTable: true, prefill: '[', balanced: true, placeholder: 'Paste messy OCR text, invoice lines, bank rows or notes here. One record per line or as it comes.', system: 'You convert messy text into a strict JSON array of uniform objects for CSV export. Use short clear column names. One object per record, same keys in every object. Reply with the JSON array only. No markdown fences, no commentary.', build: (u, c) => withExamples(['Input: Tea 2 40\nCoffee 1 60\nOutput: [{"Item":"Tea","Qty":"2","Price":"40"},{"Item":"Coffee","Qty":"1","Price":"60"}]'], `Convert this text into a JSON array of uniform row objects for a CSV table. Keep all line items, numbers and dates exact. If the text has a header row, use those names as keys. Return the JSON array only.\n\n${u || c}`) },
    ],
  };

  const state = {
    open: false,
    status: 'idle',
    progress: 0,
    progressText: '',
    loadedMB: 0,
    totalMB: 0,
    stage: '',
    ready: false,
    device: '',
    loadAsked: false,
    sessionModule: null,
    task: null,
    lastTask: null,
    lastPrompt: '',
    raw: '',
    shown: '',
    pending: '',
    done: false,
    stopped: false,
    running: false,
    target: null,
    lastError: '',
    errorCode: '',
    offlineReady: false,
    rows: null,
    cols: [],
    extraContext: '',
    targetEl: null,
    forcedSel: null,
    activeReqId: '',
  };

  let worker = null;
  let workerFailed = false;
  let ticker = 0;
  let lastEditable = null;
  let lastEditableSel = null;
  let ui = {};
  let activeRunCallbacks = null;
  let reqSeq = 0;
  const listeners = new Set();

  function emit() {
    const snap = getState();
    listeners.forEach((fn) => {
      try { fn(snap); } catch (err) { /* ignore listener error */ }
    });
  }

  function getState() {
    return {
      status: state.status,
      progress: state.progress,
      progressText: state.progressText,
      loadedMB: state.loadedMB,
      totalMB: state.totalMB,
      stage: state.stage,
      ready: state.ready,
      device: state.device,
      offlineReady: state.offlineReady,
      running: state.running,
      stopped: state.stopped,
      done: state.done,
      raw: state.raw,
      shown: state.shown,
      lastError: state.lastError,
      errorCode: state.errorCode,
    };
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function isEditable(el) {
    if (!el || !el.closest) return false;
    if (el.closest('#qdAiDialog')) return false;
    if (el.matches('textarea')) return !el.readOnly && !el.disabled;
    if (el.matches('input')) return !['checkbox', 'radio', 'file', 'hidden', 'button', 'submit', 'range', 'color'].includes((el.type || '').toLowerCase()) && !el.readOnly && !el.disabled;
    return el.isContentEditable === true || el.matches('[contenteditable="true"]');
  }

  function getEditableText(el) {
    if (!el) return '';
    if (el.isContentEditable || el.matches('[contenteditable="true"]')) return el.innerText || el.textContent || '';
    return el.value || '';
  }

  function currentModule() {
    const hash = (location.hash || '').replace(/^#\/?/, '');
    if (hash.indexOf('imagestudio') === 0) return 'image';
    if (hash.indexOf('scan') === 0) return 'ocr';
    if (hash.indexOf('bulk') === 0) return 'bulk';
    if (hash.indexOf('doc') === 0 || hash.indexOf('document') === 0) return 'docs';
    return 'general';
  }

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function cleanModelText(raw, done) {
    let out = String(raw || '');
    out = out.replace(/[\s\S]*?<\/think>/gi, '');
    if (!done) {
      const open = out.search(/<think>/i);
      if (open >= 0) out = out.slice(0, open);
      out = out.replace(/<\/?(?:t(?:h(?:i(?:n(?:k)?)?)?)?)?$/i, '');
    } else {
      out = out.replace(/<\/?think>/gi, '');
    }
    return out.replace(/^\s+/, '');
  }

  function moduleContext(module) {
    if (module === 'docs' && state.extraContext) return state.extraContext;
    if (module === 'ocr') {
      const ta = $('#ocrText');
      if (ta && ta.value.trim()) return ta.value.trim();
    }
    if (module === 'image' && window.ImageStudioUI && typeof window.ImageStudioUI.getAiContext === 'function') {
      try { return JSON.stringify(window.ImageStudioUI.getAiContext()); } catch (err) { /* ignore */ }
    }
    return getEditableText(lastEditable).trim();
  }

  function resolveTask(module, taskId) {
    const list = TASKS[module] || TASKS.general;
    return list.find((t) => t.id === taskId) || list[0];
  }

  function chipList(module) {
    return TASKS[module] || TASKS.general;
  }

  /* ---------------- Contextual <dialog> (no floating corner button) ---------------- */
  function buildDialog() {
    if ($('#qdAiDialog')) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'qdAiDialog';
    dialog.className = 'qd-ai-dialog';
    dialog.setAttribute('aria-labelledby', 'qdAiDialogTitle');
    dialog.innerHTML = `
      <div class="qd-ai-head">
        <span class="qd-ai-head-ico" data-ai-mascot-ico>${pipHtml('qd-ai-dlg-pip')}</span>
        <div>
          <b id="qdAiDialogTitle">Local AI Assistant</b>
          <small id="qdAiModelLabel">Private helper · 100% in-browser</small>
        </div>
        <span class="qd-ai-spacer"></span>
        <a class="btn mini ghost" href="#/writing" data-ai="studio">Open Writing Studio →</a>
        <button class="qd-ai-close" type="button" data-ai="close" aria-label="Close assistant">✕</button>
      </div>
      <div class="qd-ai-badge" id="qdAiBadge"><span aria-hidden="true">🔒</span><span>Runs 100% offline in your browser — files never leave your device.</span></div>
      <div class="qd-ai-body">
        <div class="qd-ai-progress" id="qdAiProgress">
          <div class="qd-ai-progress-top"><span id="qdAiProgressStage">Preparing local AI…</span><span id="qdAiProgressPct">0%</span></div>
          <div class="qd-ai-bar"><i id="qdAiBar"></i></div>
          <div class="qd-ai-progress-foot">
            <small class="qd-ai-progress-note" id="qdAiProgressNote">One-time download. Cached in your browser.</small>
            <button class="btn mini ghost" type="button" data-ai="cancel-dl">Cancel</button>
          </div>
        </div>
        <div class="qd-ai-chips" id="qdAiChips"></div>
        <div class="qd-ai-field-head"><label for="qdAiInput">Your text or note</label><span>Ctrl + Enter to run</span></div>
        <textarea class="qd-ai-input" id="qdAiInput" rows="4" spellcheck="true" placeholder="Type or paste your text here…"></textarea>
        <div class="qd-ai-actions">
          <button class="btn primary mini qd-ai-run" type="button" data-ai="generate">Generate</button>
          <button class="btn mini" type="button" data-ai="stop" disabled>Stop</button>
          <button class="btn mini" type="button" data-ai="accept" disabled>Accept</button>
          <button class="btn mini ghost" type="button" data-ai="regen" disabled>Regenerate</button>
          <button class="btn mini ghost" type="button" data-ai="copy" disabled>Copy</button>
          <button class="btn mini ghost" type="button" data-ai="csv" hidden>Download CSV</button>
          <span class="qd-ai-spacer"></span>
          <button class="btn mini ghost" type="button" data-ai="unload" title="Free memory used by the model">Free memory</button>
        </div>
        <div class="qd-ai-output-head"><span>Result</span><span id="qdAiResultHint">Live typewriter stream</span></div>
        <div class="qd-ai-output" id="qdAiOutput" aria-live="polite"></div>
        <div class="qd-ai-table-wrap qd-ai-hidden" id="qdAiTableWrap">
          <table class="qd-ai-table" id="qdAiTable"></table>
        </div>
        <div class="qd-ai-error" id="qdAiError"></div>
        <div class="qd-ai-state" id="qdAiState">Ready. Press Ctrl + Enter to run.</div>
      </div>`;
    document.body.appendChild(dialog);

    ui = {
      dialog,
      mascotIco: $('[data-ai-mascot-ico]', dialog),
      chips: $('#qdAiChips', dialog),
      input: $('#qdAiInput', dialog),
      output: $('#qdAiOutput', dialog),
      progress: $('#qdAiProgress', dialog),
      stage: $('#qdAiProgressStage', dialog),
      pct: $('#qdAiProgressPct', dialog),
      bar: $('#qdAiBar', dialog),
      note: $('#qdAiProgressNote', dialog),
      state: $('#qdAiState', dialog),
      error: $('#qdAiError', dialog),
      badge: $('#qdAiBadge', dialog),
      tableWrap: $('#qdAiTableWrap', dialog),
      table: $('#qdAiTable', dialog),
      actions: {},
    };
    $$('[data-ai]', dialog).forEach((b) => { ui.actions[b.dataset.ai] = b; });

    dialog.addEventListener('close', () => { state.open = false; });
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) { closePanel(); return; }
      const chip = e.target.closest('.qd-ai-chip');
      if (chip) { selectTask(chip.dataset.task); ui.input.focus(); return; }
      const actBtn = e.target.closest('[data-ai]');
      if (!actBtn) return;
      const act = actBtn.dataset.ai;
      if (act === 'close') closePanel();
      else if (act === 'studio') closePanel();
      else if (act === 'generate') generateCurrent();
      else if (act === 'stop') stop();
      else if (act === 'cancel-dl') cancelDownload();
      else if (act === 'accept') acceptOutput();
      else if (act === 'regen') regenerate();
      else if (act === 'copy') copyOutput();
      else if (act === 'unload') unloadModel();
      else if (act === 'csv') downloadCsvTable();
      else if (act === 'unload-oom') unloadModel();
    });
    ui.input.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); generateCurrent(); }
    });
    checkOfflineReady();
  }

  function updateRunLabel() {
    if (ui.actions && ui.actions.generate) {
      ui.actions.generate.textContent = (state.task && state.task.cta) || 'Generate';
    }
  }

  function refreshChips() {
    if (!ui.chips) return;
    const module = state.sessionModule || currentModule();
    const chips = chipList(module);
    if (!state.task || !chips.some((t) => t.id === state.task.id)) state.task = chips[0];
    ui.chips.innerHTML = chips.map((t) => `<button class="qd-ai-chip ${state.task && state.task.id === t.id ? 'is-on' : ''}" type="button" data-task="${escHtml(t.id)}">${escHtml(t.label)}</button>`).join('');
    ui.input.placeholder = (state.task && state.task.placeholder) || 'Type or paste your text here…';
    updateRunLabel();
    const targetText = moduleContext(module);
    if (state.running) return;
    if (!state.ready && (state.loadAsked || state.status === 'downloading')) {
      ui.state.textContent = 'Preparing local AI. You can type now; download runs in the background.';
    } else if (state.task && state.task.fullField && !ui.input.value && targetText && module === 'ocr') {
      ui.state.textContent = 'OCR text found. Press ' + ((state.task && state.task.cta) || 'Generate') + ' to process it.';
    } else if (targetText && module !== 'image') {
      ui.state.textContent = `Uses text from your focused field (${targetText.length} characters).`;
    } else if (state.ready) {
      ui.state.textContent = 'Ready. Press Ctrl + Enter to run.';
    } else {
      ui.state.textContent = 'Local AI downloads once to browser cache on first run.';
    }
  }

  function selectTask(taskId) {
    const module = state.sessionModule || currentModule();
    state.task = resolveTask(module, taskId);
    if (!state.running && ui.chips) {
      $$('.qd-ai-chip', ui.chips).forEach((c) => c.classList.toggle('is-on', c.dataset.task === state.task.id));
      ui.input.placeholder = state.task.placeholder || 'Add a short note…';
      ui.error.textContent = '';
      updateRunLabel();
      if (state.task.json) {
        state.rows = null; ui.tableWrap.classList.add('qd-ai-hidden'); ui.actions.csv.hidden = true;
        ui.output.textContent = ''; ui.actions.copy.disabled = true; ui.actions.accept.disabled = true;
      }
    }
  }

  let floatEl = null;

  function ensureFloatProgress() {
    if (floatEl) return floatEl;
    if (!document.body) return null;
    const wrap = document.createElement('div');
    wrap.id = 'qdAiFloatProgress';
    wrap.className = 'qd-ai-float';
    wrap.hidden = true;
    wrap.setAttribute('role', 'status');
    wrap.setAttribute('aria-live', 'polite');
    wrap.innerHTML = `
      <div class="qd-ai-float-pill" id="qdAiFloatPill">
        <span id="qdAiFloatText">Preparing local AI…</span>
        <button type="button" class="qd-ai-float-cancel" data-ai-float="cancel" title="Cancel download" aria-label="Cancel download" hidden>✕</button>
      </div>
      <div class="qd-ai-float-ring" id="qdAiFloatRing" data-state="idle">
        <div class="qd-ai-float-inner">${pipHtml('qd-ai-float-pip')}</div>
      </div>`;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', (e) => {
      if (e.target.closest('[data-ai-float="cancel"]')) {
        cancelDownload();
        return;
      }
      if (!location.hash.startsWith('#/writing')) location.hash = '#/writing';
    });
    floatEl = wrap;
    return floatEl;
  }

  function syncFloatProgress() {
    const wrap = ensureFloatProgress();
    if (!wrap) return;
    const st = state.status;
    const visible = st === 'downloading' || st === 'thinking' || st === 'writing' || st === 'error';
    wrap.hidden = !visible;
    if (!visible) return;

    const ring = $('#qdAiFloatRing', wrap);
    const textEl = $('#qdAiFloatText', wrap);
    const cancelBtn = $('[data-ai-float="cancel"]', wrap);
    const pip = $('.pet', wrap);

    if (ring) {
      ring.dataset.state = st;
      const pct = st === 'downloading' ? Math.max(2, state.progress || 0) : 100;
      ring.style.setProperty('--ai-progress', `${pct}%`);
    }
    if (pip) {
      pip.classList.toggle('is-happy', st === 'writing');
      pip.dataset.mood = st === 'thinking' ? 'focused' : st === 'writing' ? 'happy' : 'calm';
    }
    if (cancelBtn) cancelBtn.hidden = st !== 'downloading';
    if (textEl) {
      if (st === 'downloading') {
        const mb = state.loadedMB ? ` · ${state.loadedMB}${state.totalMB ? '/' + state.totalMB : ''} MB` : '';
        textEl.textContent = `Downloading AI ${state.progress || 0}%${mb}`;
      } else if (st === 'thinking') {
        textEl.textContent = state.stage || 'Loading local AI…';
      } else if (st === 'writing') {
        textEl.textContent = 'Writing locally…';
      } else if (st === 'error') {
        textEl.textContent = 'Local AI error';
      }
    }
  }

  function setStatus(status, stage) {
    state.status = status;
    if (stage != null) state.stage = stage;
    if (ui.mascotIco) ui.mascotIco.dataset.state = status;
    syncFloatProgress();
    emit();
  }

  function showProgress(percent, stage, loadedMB, totalMB) {
    state.progress = Math.max(0, Math.min(100, Number(percent) || 0));
    if (loadedMB != null) state.loadedMB = Number(loadedMB) || 0;
    if (totalMB != null) state.totalMB = Number(totalMB) || 0;
    const mb = loadedMB != null && (loadedMB > 0 || totalMB > 0)
      ? `${loadedMB}${totalMB ? ' / ' + totalMB : ''} MB`
      : '';
    state.progressText = mb;
    if (stage) state.stage = stage;
    if (ui.progress) {
      ui.progress.classList.add('is-on');
      ui.stage.textContent = stage || 'Downloading local AI files (cached after first download)…';
      ui.pct.textContent = state.progress + '%' + (mb ? ' · ' + mb : '');
      ui.bar.style.width = state.progress + '%';
      if (ui.note) ui.note.textContent = mb ? `${mb} downloaded. Cached locally for offline use.` : 'One-time download. Cached locally for offline use.';
    }
    syncFloatProgress();
    emit();
  }

  function hideProgress() {
    if (ui.progress) ui.progress.classList.remove('is-on');
    syncFloatProgress();
  }

  function ensureLoaded(opts) {
    if (state.ready) return true;
    const w = ensureWorker();
    if (!w) return false;
    const first = !state.loadAsked;
    state.loadAsked = true;

    const beginLoad = (isCached) => {
      if (state.ready) return;
      if (isCached) {
        hideProgress();
        setStatus('thinking', 'Loading cached local AI…');
        if (ui.state && !state.running) ui.state.textContent = 'Loading cached local AI into memory…';
      } else if (state.status !== 'downloading') {
        setStatus('downloading', 'Downloading local AI to browser cache…');
        showProgress(state.progress, state.stage);
        if (ui.state && !state.running) ui.state.textContent = 'Downloading local AI to browser cache…';
      }
      if (first || (opts && opts.force)) {
        try {
          w.postMessage({
            type: 'load',
            modelId: (opts && opts.modelId) || undefined,
            preferDevice: (opts && opts.preferDevice) || undefined,
          });
        } catch (err) { /* ignore */ }
      }
    };

    if (state.offlineReady) {
      beginLoad(true);
    } else {
      checkOfflineReady().then((cached) => beginLoad(cached)).catch(() => beginLoad(false));
    }
    return true;
  }

  function cancelDownload() {
    state.loadAsked = false;
    state.running = false;
    state.done = true;
    if (ticker) { clearInterval(ticker); ticker = 0; }
    try { if (worker) worker.postMessage({ type: 'cancel_download' }); } catch (err) { /* ignore */ }
    hideProgress();
    setStatus('idle', 'Download cancelled.');
    if (ui.state) ui.state.textContent = 'Download cancelled.';
    updateButtons();
    if (activeRunCallbacks && activeRunCallbacks.onCancel) activeRunCallbacks.onCancel();
    activeRunCallbacks = null;
  }

  /* ---------------- target + typewriter ---------------- */
  function captureTarget(module, replaceWhole) {
    if (module === 'image' || module === 'bulk') return null;
    let el = state.targetEl || lastEditable;
    if (module === 'ocr' && !state.targetEl) { const ta = $('#ocrText'); if (ta) el = ta; }
    if (!el || !document.contains(el) || !isEditable(el)) return null;
    let start = null, end = null;
    if (!el.isContentEditable) {
      try {
        const len = el.value.length;
        const focused = document.activeElement === el && typeof el.selectionStart === 'number';
        start = focused ? el.selectionStart : (lastEditableSel ? lastEditableSel[0] : len);
        end = focused ? el.selectionEnd : (lastEditableSel ? lastEditableSel[1] : len);
        if (start == null || start > len) start = len;
        if (end == null || end > len) end = start;
      } catch (err) { start = null; end = null; }
    }
    const base = getEditableText(el);
    if (state.forcedSel && el === state.targetEl) {
      start = Math.max(0, Math.min(base.length, state.forcedSel[0]));
      end = Math.max(start, Math.min(base.length, state.forcedSel[1]));
    } else if (replaceWhole) { start = 0; end = el.isContentEditable ? null : base.length; }
    if (module === 'ocr' && !state.forcedSel && el) { start = 0; end = base.length; }
    return { el, base, start, end };
  }

  function applyTextToTarget(text, finalize) {
    const t = state.target;
    if (!t || !t.el || !document.contains(t.el)) return;
    try {
      if (t.el.isContentEditable || t.el.matches('[contenteditable="true"]')) {
        t.el.textContent = text;
      } else {
        const prefix = t.start != null ? t.base.slice(0, t.start) : '';
        const suffix = t.end != null ? t.base.slice(t.end) : '';
        t.el.value = prefix + text + suffix;
      }
      t.el.dispatchEvent(new Event('input', { bubbles: true }));
      if (finalize) t.el.classList.remove('qd-ai-field-busy');
    } catch (err) { /* ignore live write errors */ }
  }

  function resetOutput() {
    if (ticker) { clearInterval(ticker); ticker = 0; }
    state.raw = ''; state.shown = ''; state.pending = ''; state.done = false; state.stopped = false;
    state.lastError = ''; state.errorCode = '';
    if (ui.output) { ui.output.textContent = ''; ui.output.classList.remove('is-writing'); }
    if (ui.tableWrap) { ui.tableWrap.classList.add('qd-ai-hidden'); ui.table.innerHTML = ''; ui.actions.csv.hidden = true; }
    if (ui.actions.accept) { ui.actions.accept.disabled = true; ui.actions.regen.disabled = true; ui.actions.copy.disabled = true; }
    if (ui.error) ui.error.textContent = '';
    if (state.target && state.target.el) state.target.el.classList.remove('qd-ai-field-busy');
  }

  function updateButtons() {
    if (!ui.actions || !ui.actions.stop) return;
    const running = state.running;
    ui.actions.stop.disabled = !running;
    ui.actions.generate.disabled = running;
    ui.actions.regen.disabled = running || !state.lastPrompt;
    ui.actions.copy.disabled = running || !state.shown;
    ui.actions.accept.disabled = running || !state.shown;
  }

  function startTicker() {
    if (ticker) clearInterval(ticker);
    ticker = setInterval(() => {
      if (!state.pending) {
        if (state.done) finishTypewriter();
        return;
      }
      const take = state.done ? Math.max(4, Math.ceil(state.pending.length / 6)) : Math.max(2, Math.ceil(state.pending.length / 14));
      const piece = state.pending.slice(0, take);
      state.pending = state.pending.slice(take);
      state.shown += piece;
      if (ui.output) {
        ui.output.textContent = state.shown;
        ui.output.scrollTop = ui.output.scrollHeight;
      }
      if (ticker % 2 === 0 || state.done) applyTextToTarget(state.shown, false);
      if (activeRunCallbacks && activeRunCallbacks.onChunk) activeRunCallbacks.onChunk(state.shown);
      emit();
      if (!state.pending && state.done) finishTypewriter();
    }, 20);
  }

  function finalizeOutput(task, text) {
    let out = String(text || '').trim();
    out = out.replace(/^(?:Output|Result|Answer)\s*:\s*/i, '').trim();
    out = out.replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/i, '').trim();
    if (!task) return out;
    if (task.id === 'filename') {
      out = (out.split('\n')[0] || '').trim().replace(/^["'`]+|["'`]+$/g, '').replace(/\.[a-z0-9]{2,5}$/i, '');
      out = out.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').split('-').filter(Boolean).slice(0, 6).join('-');
    } else if (task.id === 'portal') {
      out = out.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 4).join('\n');
    } else if (task.id === 'alt') {
      out = out.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 2).join('\n');
    }
    return out;
  }

  function finishTypewriter() {
    if (ticker) { clearInterval(ticker); ticker = 0; }
    if (ui.output) ui.output.classList.remove('is-writing');
    const finalText = activeRunCallbacks ? state.shown : finalizeOutput(state.task, state.shown);
    if (finalText !== state.shown) {
      state.shown = finalText;
      applyTextToTarget(state.shown, true);
    } else {
      applyTextToTarget(state.shown, true);
    }
    if (ui.output) ui.output.textContent = state.shown;
    state.running = false;
    state.done = true;
    updateButtons();

    if (!activeRunCallbacks && state.task && state.task.json) {
      const parsed = parseJsonRows(state.shown);
      if (parsed) {
        if (state.task.csvTable) renderCsvTable(parsed);
        else if (state.task.id === 'fields') renderFieldChips(parsed);
      } else if (state.task.csvTable && ui.error) {
        ui.error.textContent = 'The result was not valid JSON. Press Regenerate, or edit and try again.';
      }
    }

    setStatus('idle', state.stopped ? 'Stopped' : 'Done');
    if (ui.state && !activeRunCallbacks) {
      const module = state.sessionModule || currentModule();
      ui.state.textContent = state.stopped
        ? 'Stopped. You can Accept the text so far or Regenerate.'
        : (module === 'image' && state.task && state.task.id === 'portal'
          ? 'Advice ready. Edit your requirement and regenerate for another option.'
          : 'Done. Accept keeps the text; Regenerate writes a fresh version.');
    }
    const cbs = activeRunCallbacks;
    activeRunCallbacks = null;
    if (cbs && cbs.onDone) cbs.onDone(state.shown, { stopped: state.stopped });
    emit();
  }

  function feedVisible(raw, done) {
    const clean = cleanModelText(raw, done);
    if (clean.length < state.shown.length) {
      state.shown = clean;
      state.pending = '';
      applyTextToTarget(state.shown, false);
    } else if (clean.length > state.shown.length + state.pending.length) {
      state.pending += clean.slice(state.shown.length + state.pending.length);
    }
  }

  /* ---------------- worker ---------------- */
  function ensureWorker() {
    if (worker && !workerFailed) return worker;
    workerFailed = false;
    try {
      worker = new Worker('ai-worker.js?v=20261221b');
      worker.onmessage = onWorkerMessage;
      worker.onerror = (ev) => {
        workerFailed = true;
        handleError('worker', (ev && ev.message) || 'The local AI worker could not start.');
      };
    } catch (err) {
      workerFailed = true;
      handleError('worker', 'This browser blocked the local AI worker.');
    }
    return worker;
  }

  function onWorkerMessage(ev) {
    const msg = ev.data || {};
    if (msg.requestId && state.activeReqId && msg.requestId !== state.activeReqId) {
      /* Ignore stale messages from a previous cancelled request */
      if (msg.type === 'chunk' || msg.type === 'done' || msg.type === 'error') return;
    }

    if (msg.type === 'status') {
      if (msg.status === 'downloading') {
        setStatus('downloading', msg.stage || 'Downloading local AI files (cached after first download)…');
        showProgress(state.progress, state.stage);
        if (ui.state) ui.state.textContent = 'Preparing local AI. You can type now; download runs in the background.';
      } else if (msg.status === 'thinking') {
        setStatus('thinking', msg.stage || 'Working on it…');
        if (ui.state) ui.state.textContent = msg.stage || 'Working on it…';
      } else if (msg.status === 'writing') {
        setStatus('writing', 'Writing…');
        if (ui.state) ui.state.textContent = 'Writing…';
      } else if (msg.status === 'idle') {
        setStatus('idle', msg.stage || 'Ready.');
        if (ui.state) ui.state.textContent = msg.stage || 'Ready.';
      }
      if (msg.device) state.device = msg.device;
    } else if (msg.type === 'progress') {
      setStatus('downloading', 'Downloading local AI files…');
      showProgress(msg.percent, 'Downloading local AI files…', msg.loadedMB, msg.totalMB);
    } else if (msg.type === 'ready') {
      state.ready = true;
      if (msg.device) state.device = msg.device;
      hideProgress();
      setStatus(state.running ? 'thinking' : 'idle', state.running ? 'Thinking…' : 'Local AI ready');
      const lbl = $('#qdAiModelLabel');
      if (lbl) lbl.textContent = `Private helper · ${state.device || 'ready'}`;
      if (ui.state) {
        ui.state.textContent = state.running
          ? 'Local AI is ready. Starting your request…'
          : 'Local AI is ready. Press ' + ((state.task && state.task.cta) || 'Generate') + ' or Ctrl + Enter.';
      }
      checkOfflineReady();
      updateButtons();
      emit();
    } else if (msg.type === 'chunk') {
      if (state.stopped) return;
      state.raw += String(msg.text || '');
      feedVisible(state.raw, false);
      if (ui.output) ui.output.classList.add('is-writing');
    } else if (msg.type === 'done') {
      state.raw = String(msg.text || state.raw);
      state.stopped = !!msg.stopped;
      feedVisible(state.raw, true);
      state.done = true;
      if (state.stopped) {
        if (!state.pending) finishTypewriter();
        else startTicker();
      } else if (!state.running) {
        finishTypewriter();
      } else if (!ticker) {
        startTicker();
      }
    } else if (msg.type === 'error') {
      if (msg.code === 'load' || msg.code === 'oom') state.ready = false;
      if (msg.code === 'oom') {
        handleError('oom', 'Not enough memory to keep the model loaded. Try Free memory, close other tabs, or switch to WASM in Settings.');
      } else if (state.stopped) {
        finishTypewriter();
      } else {
        handleError(msg.code || 'generate', msg.message || 'The local AI could not complete this request.');
      }
    }
  }

  function handleError(code, message) {
    state.running = false;
    state.done = true;
    state.lastError = message;
    state.errorCode = code;
    if (ticker) { clearInterval(ticker); ticker = 0; }
    hideProgress();
    setStatus('error', message);
    if (ui.output) ui.output.classList.remove('is-writing');
    if (ui.error) {
      ui.error.innerHTML = `${escHtml(message)}<div><button class="btn mini" type="button" data-ai="unload-oom">Free memory and retry</button></div>`;
      const b = $('[data-ai="unload-oom"]', ui.error);
      if (b) b.addEventListener('click', unloadModel);
    }
    if (ui.state) ui.state.textContent = code === 'oom' ? 'Out of memory' : 'Could not finish';
    updateButtons();
    const cbs = activeRunCallbacks;
    activeRunCallbacks = null;
    if (cbs && cbs.onError) cbs.onError({ code, message });
    emit();
  }

  function stop() {
    if (!state.running) return;
    state.stopped = true;
    state.done = true;
    try { if (worker) worker.postMessage({ type: 'stop' }); } catch (err) { /* ignore */ }
    if (!ticker) startTicker();
    else if (!state.pending) finishTypewriter();
    if (ui.state) ui.state.textContent = 'Stopping…';
    emit();
  }

  function unloadModel() {
    try { if (worker) worker.postMessage({ type: 'unload' }); } catch (err) { /* ignore */ }
    state.running = false; state.done = true; state.ready = false; state.loadAsked = false; state.progress = 0;
    state.device = ''; state.lastError = ''; state.errorCode = '';
    if (ticker) { clearInterval(ticker); ticker = 0; }
    hideProgress();
    setStatus('idle', 'Memory freed. Cached files stay on this device.');
    if (ui.error) ui.error.textContent = '';
    const lbl = $('#qdAiModelLabel');
    if (lbl) lbl.textContent = 'Private helper · ready to type';
    if (ui.state) ui.state.textContent = 'Memory freed. Cached files stay on this device.';
    updateButtons();
    activeRunCallbacks = null;
    emit();
  }

  async function checkOfflineReady() {
    let ready = false;
    try {
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys();
        for (const key of keys) {
          const cache = await caches.open(key);
          const reqs = await cache.keys();
          if (reqs.some((r) => {
            const u = String(r.url || '').toLowerCase();
            return /qwen3(?:\.5)?-(?:0\.6b|0\.8b)/.test(u) && (u.includes('.onnx') || u.includes('/onnx/') || u.includes('model'));
          })) {
            ready = true;
            break;
          }
        }
      }
    } catch (err) { ready = false; }
    state.offlineReady = ready;
    if (ready && ui.badge) {
      ui.badge.innerHTML = '<span aria-hidden="true">✓</span><span>AI files cached on this device. Runs 100% offline in your browser.</span>';
    }
    emit();
    return ready;
  }

  /* ---------------- External run harness (used by WritingUI) ---------------- */
  function run(opts, callbacks) {
    if (state.running) stop();
    activeRunCallbacks = callbacks || {};
    state.target = null;
    resetOutput();
    const reqId = `req_${++reqSeq}_${Date.now()}`;
    state.activeReqId = reqId;
    state.running = true;
    state.stopped = false;
    state.done = false;
    state.lastPrompt = opts.prompt || '';
    if (!state.loadAsked && !state.ready) {
      ensureLoaded({ modelId: opts.modelId, preferDevice: opts.preferDevice });
    }
    const w = ensureWorker();
    if (!w) return '';
    startTicker();
    try {
      w.postMessage({
        type: 'generate',
        requestId: reqId,
        prompt: opts.prompt,
        system: opts.system,
        maxTokens: opts.maxTokens || 320,
        temperature: opts.temperature,
        doSample: !!opts.doSample,
        repetitionPenalty: opts.repetitionPenalty || 1.06,
        prefill: opts.prefill || '',
        balanced: !!opts.balanced,
        modelId: opts.modelId,
        preferDevice: opts.preferDevice,
      });
    } catch (err) {
      handleError('worker', 'Could not send the request to the local AI worker.');
    }
    emit();
    return reqId;
  }

  /* ---------------- Contextual modal generation ---------------- */
  function generateCurrent() {
    if (state.running) return;
    const module = state.sessionModule || currentModule();
    const task = state.task || resolveTask(module);
    const input = ui.input ? ui.input.value.trim() : '';
    const ctx = moduleContext(module);
    const content = task.fullField && !/^general$/.test(module) ? (module === 'ocr' ? ($('#ocrText') && $('#ocrText').value.trim()) : ctx) : ctx;
    const needsInput = ['draft', 'filename', 'portal', 'alt', 'placeholders'].includes(task.id);
    const needsText = ['formal', 'grammar', 'clean', 'fields', 'mapcsv', 'rewrite', 'summarize'].includes(task.id);
    if ((needsInput && !input && !content) || (needsText && !input && !content)) {
      if (ui.error) {
        ui.error.textContent = task.id === 'clean' || task.id === 'fields'
          ? 'Run OCR first, or paste OCR text into the field below.'
          : 'Add a short note or put some text in the field first.';
      }
      return;
    }
    const maxIn = task.maxIn || 2600;
    const clip = (v, n) => String(v || '').slice(0, n);
    const combined = task.build(clip(input, 900), clip(content, maxIn));
    if (!combined || /^\s*$/.test(combined)) {
      if (ui.error) ui.error.textContent = 'Add a short note or put some text in the field first.';
      return;
    }
    const prompt = clip(combined, maxIn + 1800);
    state.lastTask = task; state.lastPrompt = prompt;
    state.target = captureTarget(module, !!(task.rewrite || task.fullField));
    if (state.target && state.target.el) state.target.el.classList.add('qd-ai-field-busy');
    activeRunCallbacks = null;
    resetOutput();
    const reqId = `dlg_${++reqSeq}_${Date.now()}`;
    state.activeReqId = reqId;
    state.running = true; state.stopped = false;
    if (ui.input) ui.input.blur();
    updateButtons();
    if (ui.state) {
      ui.state.textContent = state.ready ? 'Starting…' : 'Loading local AI first. Your request starts automatically when ready.';
    }
    if (!state.loadAsked && !state.ready) ensureLoaded();
    const w = ensureWorker();
    if (!w) return;
    startTicker();
    try {
      w.postMessage({
        type: 'generate',
        requestId: reqId,
        prompt,
        system: task.system,
        maxTokens: task.max,
        module,
        prefill: task.prefill || '',
        balanced: !!task.balanced,
        taskId: task.id,
      });
    } catch (err) {
      handleError('worker', 'Could not send the request to the local AI worker.');
    }
  }

  function regenerate() {
    if (state.running) return;
    if (state.lastTask && state.lastTask.id === state.task.id) generateCurrent();
  }

  function acceptOutput() {
    if (!state.shown) return;
    const module = state.sessionModule || currentModule();
    if (module === 'image' && state.task && state.task.id === 'portal' && window.ImageStudioUI && typeof window.ImageStudioUI.applyAiAdvice === 'function') {
      try {
        const applied = window.ImageStudioUI.applyAiAdvice(state.shown, ui.input.value);
        if (applied) { ui.state.textContent = applied; if (typeof toast === 'function') toast(applied); return; }
      } catch (err) { /* fall through */ }
    }
    if (state.target && state.target.el && document.contains(state.target.el)) {
      applyTextToTarget(state.shown, true);
      ui.state.textContent = 'Accepted into the text field.';
      if (typeof toast === 'function') toast('Local AI text added to your field.');
    } else {
      copyOutput();
    }
  }

  function copyOutput() {
    if (!state.shown) return;
    const done = () => {
      if (ui.state) ui.state.textContent = 'Copied to the clipboard.';
      if (typeof toast === 'function') toast('Copied AI text.');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(state.shown).then(done).catch(() => fallbackCopy(state.shown, done));
    else fallbackCopy(state.shown, done);
  }

  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (err) { if (ui.state) ui.state.textContent = 'Copy failed.'; }
    ta.remove();
  }

  /* ---------------- strict JSON -> editable CSV ---------------- */
  function normalizeRows(data) {
    if (data && !Array.isArray(data) && typeof data === 'object') {
      if (Array.isArray(data.fields)) return { kind: 'fields', data: data.fields.map((f) => ({ label: String((f && (f.label || f.name)) || ''), value: String((f && (f.value != null ? f.value : f.val)) || '') })) };
      const arr = Array.isArray(data.rows) ? data.rows : Array.isArray(data.data) ? data.data : (Array.isArray(data.items) ? data.items : null);
      if (arr) data = arr; else data = [data];
    }
    if (!Array.isArray(data)) return null;
    if (data.length && data.every((x) => x && typeof x === 'object' && Array.isArray(x.fields) && Object.keys(x).length === 1)) return { kind: 'fields', data: data.flatMap((x) => x.fields) };
    if (!data.length) return { kind: 'table', cols: ['Column 1'], rows: [['']] };
    if (data.every((x) => typeof x !== 'object' || x == null)) return { kind: 'table', cols: ['Value'], rows: data.map((v) => [String(v)]) };
    const cols = [];
    data.forEach((obj) => { if (obj && typeof obj === 'object') Object.keys(obj).forEach((k) => { if (!cols.includes(k)) cols.push(k); }); });
    const rows = data.map((obj) => cols.map((c) => {
      const v = obj && obj[c];
      if (v == null) return '';
      return typeof v === 'object' ? JSON.stringify(v) : String(v);
    }));
    return { kind: 'table', cols, rows };
  }

  function parseJsonRows(text) {
    let s = String(text || '').trim();
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    s = s.replace(/,\s*([}\]])/g, '$1');
    const attempts = [s];
    const firstArr = s.indexOf('['), lastArr = s.lastIndexOf(']');
    if (firstArr >= 0 && lastArr > firstArr) attempts.push(s.slice(firstArr, lastArr + 1));
    const firstObj = s.indexOf('{'), lastObj = s.lastIndexOf('}');
    if (firstObj >= 0 && lastObj > firstObj) attempts.push(s.slice(firstObj, lastObj + 1));
    for (const raw of attempts) {
      for (const candidate of [raw, raw.replace(/([{,]\s*)([A-Za-z_][\w -]*)\s*:/g, '$1"$2":').replace(/'/g, '"')]) {
        try {
          const parsed = normalizeRows(JSON.parse(candidate));
          if (parsed) return parsed;
        } catch (err) { /* try the next repair */ }
      }
    }
    return null;
  }

  function renderCsvTable(parsed) {
    if (!parsed || parsed.kind !== 'table' || !ui.table) return;
    state.cols = parsed.cols; state.rows = parsed.rows;
    const head = `<thead><tr>${parsed.cols.map((c, i) => `<th><div contenteditable="true" data-col="${i}" spellcheck="false">${escHtml(c)}</div></th>`).join('')}</tr></thead>`;
    const body = `<tbody>${parsed.rows.map((row, r) => `<tr>${row.map((cell, c) => `<td><input type="text" data-r="${r}" data-c="${c}" value="${escHtml(cell)}" aria-label="Row ${r + 1} column ${c + 1}" /></td>`).join('')}</tr>`).join('')}</tbody>`;
    ui.table.innerHTML = head + body;
    ui.tableWrap.classList.remove('qd-ai-hidden');
    ui.actions.csv.hidden = false;
    ui.state.textContent = `${parsed.rows.length} row${parsed.rows.length === 1 ? '' : 's'} extracted. Edit any header or cell, then download CSV.`;
  }

  function renderFieldChips(parsed) {
    if (!parsed || parsed.kind !== 'fields') {
      if (parsed && parsed.kind === 'table') renderCsvTable(parsed);
      return;
    }
    renderCsvTable({ kind: 'table', cols: parsed.data.map((f) => String(f.label || '')), rows: [parsed.data.map((f) => String(f.value == null ? '' : f.value))] });
    ui.state.textContent = 'Fields extracted as an editable table. Edit any cell, then download CSV.';
  }

  function csvEscape(value) {
    const s = String(value == null ? '' : value);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function currentTableData() {
    if (!ui.table || !ui.table.tHead) return null;
    const headers = $$('[data-col]', ui.table.tHead).map((el) => (el.textContent || '').trim() || 'Column');
    const rows = $$('tbody tr', ui.table).map((tr) => $$('input', tr).map((inp) => inp.value));
    return { headers, rows };
  }

  function downloadCsvTable() {
    const data = currentTableData();
    if (!data || !data.headers.length) return;
    const lines = [data.headers.map(csvEscape).join(',')].concat(data.rows.map((r) => r.map(csvEscape).join(',')));
    const blob = new Blob(['\uFEFF' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
    const name = `local-ai-rows-${new Date().toISOString().slice(0, 10)}.csv`;
    if (typeof window.downloadBlob === 'function') window.downloadBlob(blob, name);
    else {
      const a = document.createElement('a'); const url = URL.createObjectURL(blob);
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500);
    }
    if (ui.state) ui.state.textContent = `CSV downloaded (${data.rows.length} rows, RFC-4180 UTF-8).`;
  }

  /* One-shot internal request (used by Guided Sets curator) */
  function ask(prompt, opts) {
    return new Promise((resolve, reject) => {
      const w = ensureWorker();
      if (!w) { reject(new Error('The local AI worker is not ready.')); return; }
      let text = '', settled = false, timer = 0;
      const reqId = `ask_${++reqSeq}_${Date.now()}`;
      const previous = w.onmessage;
      const cleanup = () => {
        if (w.onmessage === handler) w.onmessage = previous;
        clearTimeout(timer);
      };
      const done = (value) => { if (settled) return; settled = true; cleanup(); resolve(String(value || '').trim()); };
      const fail = (err) => { if (settled) return; settled = true; cleanup(); reject(err); };
      const handler = (ev) => {
        const msg = (ev && ev.data) || {};
        if (msg.requestId && msg.requestId !== reqId) return;
        if (msg.type === 'chunk') text += String(msg.text || '');
        else if (msg.type === 'done') done(msg.text || text);
        else if (msg.type === 'error') fail(new Error(msg.message || 'The local AI could not answer.'));
      };
      w.onmessage = handler;
      timer = setTimeout(() => done(text), (opts && opts.timeout) || 60000);
      try {
        w.postMessage({ type: 'load' });
        w.postMessage({
          type: 'generate',
          requestId: reqId,
          prompt,
          system: (opts && opts.system) || 'You are a careful assistant. Reply with only the requested text.',
          maxTokens: (opts && opts.maxTokens) || 180,
          prefill: '',
          balanced: false,
        });
      } catch (err) { fail(err); }
    });
  }

  /* ---------------- open / close / public API ---------------- */
  function openPanel(opts) {
    const hasContextTarget = !!(opts && (opts.targetEl || opts.module));
    if (!hasContextTarget) {
      location.hash = '#/writing';
      return;
    }
    buildDialog();
    const module = (opts && opts.module) || currentModule();
    state.sessionModule = opts && opts.module ? opts.module : null;
    if (opts && opts.task) state.task = resolveTask(module, opts.task);
    else state.task = chipList(module)[0];
    if (opts && opts.input != null) ui.input.value = opts.input;
    else if (opts && opts.module && state.sessionModule && state.sessionModule !== currentModule()) ui.input.value = '';
    state.extraContext = String((opts && opts.context) || '');
    state.targetEl = (opts && opts.targetEl) || null;
    state.forcedSel = Array.isArray(opts && opts.selection) ? opts.selection : null;
    refreshChips();
    if (!ui.dialog.open) ui.dialog.showModal();
    state.open = true;
    if (!state.running) {
      try { ui.input.focus({ preventScroll: true }); if (opts && opts.focus && opts.focus.select) ui.input.select(); } catch (err) { /* ignore */ }
    }
    if (!state.ready) ensureLoaded();
    if (opts && opts.autoGenerate) generateCurrent();
  }

  function closePanel() {
    state.open = false;
    if (ui.dialog && ui.dialog.open) ui.dialog.close();
  }

  document.addEventListener('focusin', (e) => {
    if (isEditable(e.target)) {
      lastEditable = e.target;
      try { lastEditableSel = [e.target.selectionStart, e.target.selectionEnd]; } catch (err) { lastEditableSel = null; }
    }
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', checkOfflineReady);
  else checkOfflineReady();

  window.LocalAI = {
    open: openPanel,
    close: closePanel,
    generate: generateCurrent,
    run,
    ensureLoaded,
    cancelDownload,
    stop,
    unload: unloadModel,
    copy: copyOutput,
    subscribe,
    getState,
    get status() { return state.status; },
    get progress() { return state.progress; },
    get output() { return state.shown; },
    get isOfflineReady() { return state.offlineReady; },
    get isRunning() { return state.running; },
    get ready() { return !!state.ready; },
    get device() { return state.device; },
    ask,
    checkOfflineReady,
    parseJsonRows,
    cleanModelText,
    csvEscape,
  };
})();
