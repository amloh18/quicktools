/* ============================================================
   QuikTools — Local AI Engine, Contextual Modal & Local AI Page
   Uses ai-worker.js (Transformers.js) for 100% on-device inference.
   ============================================================ */
'use strict';
(function () {
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const clampNum = (v, min, max) => Math.min(max, Math.max(min, v));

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
      { id: 'portal', label: 'Portal preset advisor', cta: 'Get setup', max: 80, maxIn: 500, placeholder: 'Type a portal rule, e.g. “passport photo under 100 KB, 35×45 mm, JPG only”…', system: 'You are an upload-portal photo advisor for QuikTools Image Studio. Available tools: Resize (35x45 mm 300 dpi, 2x2 in 300 dpi, 600x600 px, 1920x1080); Compress to size with KB or MB target and JPG/PNG/WebP; Pad to fit; Crop ratio; Passport sheet 4x6 or A4; Convert format. Reply in at most 4 short lines. Use only these line starts: Tool:, Size:, Target:, Format:. Use exact values.', build: (u) => withExamples(['Requirement: passport photo under 100 KB, 35x45 mm, JPG only\nOutput:\nTool: Compress to size\nSize: 35x45 mm, 300 dpi\nTarget: 100 KB\nFormat: JPG'], `Requirement: ${u}\nOutput:`) },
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
    loadState: 'READY',
    cacheHit: false,
    actualBytesDownloaded: 0,
    cacheLoadedMB: 0,
    persisted: null,
    storageWarning: '',
    modelMissing: false,
    cacheVerified: false,
    storageHealth: null,
    progress: 0,
    progressText: '',
    loadedMB: 0,
    totalMB: 0,
    stage: '',
    ready: false,
    device: '',
    modelId: 'onnx-community/Qwen3-0.6B-ONNX',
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
      loadState: state.loadState,
      cacheHit: state.cacheHit,
      actualBytesDownloaded: state.actualBytesDownloaded,
      cacheLoadedMB: state.cacheLoadedMB,
      persisted: state.persisted,
      storageWarning: state.storageWarning,
      modelMissing: state.modelMissing,
      cacheVerified: state.cacheVerified,
      progress: state.progress,
      progressText: state.progressText,
      loadedMB: state.loadedMB,
      totalMB: state.totalMB,
      stage: state.stage,
      ready: state.ready,
      device: state.device,
      modelId: state.modelId,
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
    if (el.closest('#qdAiSidebar')) return false;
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

  /* ---------------- Right-hand sliding sidebar ---------------- */
  let sidebarHost = null;
  let sidebarUnsub = null;

  function activeChatHost() {
    if (document.body.classList.contains('ai-sidebar-open') && ui.panel && document.contains(ui.panel)) {
      return ui.panel;
    }
    return document.querySelector('.lai-page') || (ui.panel && document.contains(ui.panel) ? ui.panel : null);
  }

  function syncChatUiFromStore(curPage, snap) {
    if (!curPage) return;
    const setupIdx = laiState.messages.findIndex((m) => m && m.widget && m.widget.kind === 'first-time-setup' && m.widget.downloading);
    if (setupIdx >= 0) {
      const w = laiState.messages[setupIdx].widget;
      if (snap.ready && snap.modelId === w.modelId) {
        laiState.activeMsgIdx = setupIdx;
        sendChatMessage(curPage, w.prompt, w.context, { reuseLastAssistant: true, skipSuperpower: true, skipSetupPrompt: true });
        return;
      }
      const box = curPage.querySelector(`[data-setup-widget="${setupIdx}"]`);
      if (box) {
        const pctEl = box.querySelector('[data-lai-setup-pct]');
        const stgEl = box.querySelector('[data-lai-setup-stage]');
        const barEl = box.querySelector('[data-lai-setup-bar]');
        if (pctEl) pctEl.textContent = `${Number(snap.progress || 0)}%`;
        if (stgEl) stgEl.textContent = snap.stage || (snap.loadState === 'DOWNLOADING' ? 'Downloading…' : 'Preparing model…');
        if (barEl) barEl.style.width = `${Math.max(4, Number(snap.progress || 0))}%`;
        return;
      }
    }
    if (laiState.running || laiState.editingIdx >= 0 || curPage.querySelector('.lai-sign-pad-box, .lai-text-edit-box')) return;
    const focused = document.activeElement;
    const focusId = focused && curPage.contains(focused) ? focused.id : '';
    const selStart = focusId === 'laiPrompt' || focusId === 'laiContext' ? focused.selectionStart : null;
    const selEnd = focusId === 'laiPrompt' || focusId === 'laiContext' ? focused.selectionEnd : null;
    renderLocalAiPage(curPage);
    if (focusId === 'laiPrompt' || focusId === 'laiContext') {
      const restored = $(`#${focusId}`, curPage);
      if (restored) {
        try {
          restored.focus({ preventScroll: true });
          if (selStart != null && selEnd != null) restored.setSelectionRange(selStart, selEnd);
        } catch (err) { /* ignore */ }
      }
    }
  }

  function buildSidebarDom() {
    if (ui.panel && document.contains(ui.panel)) return ui.panel;
    const panel = document.createElement('div');
    panel.id = 'qdAiSidebar';
    panel.className = 'rd-panel qd-ai-sidebar';
    panel.innerHTML = `
      <div class="rd-head qd-ai-head">
        <span class="qd-ai-head-ico" data-ai-mascot-ico>${pipHtml('qd-ai-dlg-pip')}</span>
        <div class="qd-ai-head-copy">
          <b id="qdAiDialogTitle">Quik</b>
          <small id="qdAiModelLabel">Private · 100% in-browser</small>
        </div>
        <span class="qd-ai-spacer"></span>
        <div class="qd-ai-head-actions">
          <div class="page-actions lai-toolbar-actions" id="laiToolbarActions"></div>
          <a class="btn mini ghost" href="#/local-ai" data-ai="studio" title="Open full Quik chat view">Full view</a>
          <button class="icon-btn" type="button" data-ai="close" aria-label="Close Quik" title="Close">✕</button>
        </div>
      </div>
      <div id="laiBody" class="qd-ai-chat-host"></div>`;

    ui = {
      panel,
      mascotIco: $('[data-ai-mascot-ico]', panel),
      actions: {},
    };
    panel.addEventListener('click', (e) => {
      const actBtn = e.target.closest('[data-ai]');
      if (!actBtn) return;
      const act = actBtn.dataset.ai;
      if (act === 'close' || act === 'studio') closePanel();
    });
    bindLocalAiPage(panel);
    checkOfflineReady(laiState.modelId);
    return panel;
  }

  function mountSidebar(host) {
    if (!host) return;
    sidebarHost = host;
    const panel = buildSidebarDom();
    if (panel.parentElement !== host) {
      host.replaceChildren(panel);
    }
    state.open = true;
    void autoDetectAndLoadCachedModel(panel);
    renderLocalAiPage(panel);
    ensureDeviceAssessed(panel);
    if (sidebarUnsub) sidebarUnsub();
    sidebarUnsub = subscribe((snap) => {
      if (!document.body.classList.contains('ai-sidebar-open') || !document.contains(panel)) return;
      syncChatUiFromStore(panel, snap);
    });
  }

  function onSidebarClose() {
    state.open = false;
    if (sidebarUnsub) {
      sidebarUnsub();
      sidebarUnsub = null;
    }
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

  let statusCardEl = null;

  function storageHealthApi() {
    return window.QuikHarness && window.QuikHarness.storageHealth ? window.QuikHarness.storageHealth : null;
  }

  function chromeGuideHtml(isChrome) {
    if (!isChrome) {
      return `
        <div class="qt-onboard-chrome-guide">
          <p><b>How to keep cached AI models in your browser</b></p>
          <p>1. Allow this site to store on-device website data in your browser privacy/storage settings.</p>
          <p>2. Avoid "clear site data on close" or private/incognito sessions if you want the model to stay available on future visits.</p>
          <p>Quiktools cannot directly read or change your browser settings; even with temporary storage, you can continue using AI whenever needed.</p>
        </div>`;
    }
    return `
      <div class="qt-onboard-chrome-guide">
        <p><b>Recommended Chrome setting</b></p>
        <p>Open <b>Chrome → Settings → Privacy and security → Site settings → Additional content settings → On-device site data</b> and choose <b>"Allow sites to save data on your device"</b>.</p>
        <p>These settings can cause stored models to be removed: <b>"Delete data sites have saved to your device when you close all windows"</b> or <b>"Don't allow sites to save data on your device"</b>.</p>
        <p>Browsers do not expose which exact setting you selected, and denying persistent storage does not mean site data is disabled — Quiktools works either way.</p>
      </div>`;
  }

  function openStorageOnboardingModal(opts) {
    const o = opts || {};
    const sh = storageHealthApi();
    const isChrome = sh && typeof sh.detectIsChrome === 'function' ? sh.detectIsChrome() : /Chrome|CriOS/i.test(navigator.userAgent || '');
    const showRecoveryCopy = Boolean(o.missing);
    const root = $('#modalRoot') || document.body;
    const prev = document.getElementById('qtStorageOnboardWrap');
    if (prev) prev.remove();

    const backdrop = document.createElement('div');
    backdrop.id = 'qtStorageOnboardWrap';
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal qt-onboard-modal" role="dialog" aria-modal="true" aria-labelledby="qtOnboardTitle" tabindex="-1">
        <div class="modal-head">
          <h2 id="qtOnboardTitle">${showRecoveryCopy ? 'Model cache missing — keep your AI model on this device' : 'Keep your AI model on this device'}</h2>
          <button class="icon-btn" type="button" data-qt-ob="close" aria-label="Close">✕</button>
        </div>
        <div class="modal-body">
          <p>${showRecoveryCopy
            ? 'Your previously downloaded AI model could not be found in browser storage. You can re-download it now and check Chrome site data settings so it stays saved across restarts.'
            : 'Quiktools stores your downloaded AI model in your browser so you don’t have to download it again.'}</p>
          <p>For the best experience, allow Chrome to save website data on your device and avoid automatically clearing Quiktools site data when closing your browser.</p>
          <div id="qtObGuideSlot" hidden>${chromeGuideHtml(isChrome)}</div>
          <div class="modal-actions" style="margin-top:14px;display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end">
            <button class="btn ghost" type="button" data-qt-ob="guide">${isChrome ? 'How to configure Chrome' : 'Storage settings help'}</button>
            <button class="btn ghost" type="button" data-qt-ob="dismiss">Not now</button>
            <button class="btn primary" type="button" data-qt-ob="continue">${showRecoveryCopy ? 'Re-download model' : 'Continue to download'}</button>
          </div>
        </div>
      </div>`;
    root.appendChild(backdrop);
    if (sh && typeof sh.setOnboardingState === 'function' && sh.getOnboardingState() === 'NOT_SHOWN') {
      sh.setOnboardingState('SHOWN');
    }

    const close = (nextState) => {
      if (sh && nextState && typeof sh.setOnboardingState === 'function') sh.setOnboardingState(nextState);
      backdrop.remove();
    };
    backdrop.addEventListener('click', async (ev) => {
      const actEl = ev.target.closest('[data-qt-ob]');
      const act = actEl ? actEl.dataset.qtOb : '';
      if (ev.target === backdrop || act === 'close' || act === 'dismiss') {
        close('DISMISSED');
        return;
      }
      if (act === 'guide') {
        const slot = $('#qtObGuideSlot', backdrop);
        if (slot) slot.hidden = !slot.hidden;
        return;
      }
      if (act === 'continue') {
        let pState = 'COMPLETED';
        if (sh && typeof sh.requestPersistenceOnDownload === 'function' && o.modelId) {
          const reqRes = await sh.requestPersistenceOnDownload(o.modelId).catch(() => null);
          if (reqRes && !reqRes.persisted) pState = 'STORAGE_WARNING';
        }
        close(pState);
        if (typeof o.onContinue === 'function') o.onContinue();
      }
    });
  }

  function closeStatusCard() {
    if (statusCardEl) {
      statusCardEl.remove();
      statusCardEl = null;
    }
  }

  function openStatusCard() {
    if (statusCardEl && document.contains(statusCardEl)) {
      closeStatusCard();
      return;
    }
    const card = document.createElement('div');
    card.id = 'qdAiStatusPopover';
    card.className = 'qt-float-status-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Local AI storage and runtime status');
    const mod = (typeof laiModelDef === 'function' ? laiModelDef(state.modelId) : null);
    const modelName = (mod && mod.label) || state.modelId || 'Local AI';
    const sh = storageHealthApi();
    const isChrome = sh && typeof sh.detectIsChrome === 'function' ? sh.detectIsChrome() : true;
    const h = state.storageHealth;
    const downloadedStr = state.modelMissing
      ? 'Model cache missing'
      : state.status === 'downloading'
        ? `Downloading (${state.progress || 0}%)`
        : state.offlineReady || state.ready
          ? 'Saved on this browser'
          : 'Not downloaded';
    const verifiedStr = state.cacheVerified || (h && h.cacheStatus === 'complete')
      ? 'Verified'
      : (h && h.cacheStatus === 'partial' ? 'Partial files' : 'Not verified');
    const persistStr = state.persisted === true
      ? 'Granted'
      : state.persisted === false
        ? 'Storage not persistent'
        : (h && h.storageApiAvailable === false ? 'Storage unavailable' : 'Checking…');
    const runtimeStr = state.ready
      ? 'Ready'
      : state.loadState === 'LOADING_FROM_CACHE'
        ? 'Loading from browser storage'
        : state.loadState === 'INITIALIZING_GPU'
          ? 'Initializing GPU'
          : state.loadState === 'VERIFYING'
            ? 'Verifying files'
            : state.loadState === 'DOWNLOADING'
              ? 'Downloading'
              : (state.status === 'error' ? 'Needs attention' : 'Idle');

    card.innerHTML = `
      <h4><span>Model status</span><button type="button" class="icon-btn" data-qt-sc="close" aria-label="Close">✕</button></h4>
      <div class="qt-float-status-rows">
        <div class="qt-float-status-row"><span>Model</span><b>${escHtml(modelName)}</b></div>
        <div class="qt-float-status-row"><span>Storage</span><b>${escHtml(downloadedStr)}</b></div>
        <div class="qt-float-status-row"><span>Cache check</span><b>${escHtml(verifiedStr)}</b></div>
        <div class="qt-float-status-row"><span>Persistence</span><b>${escHtml(persistStr)}</b></div>
        <div class="qt-float-status-row"><span>Runtime</span><b>${escHtml(runtimeStr)}</b></div>
      </div>
      ${state.storageWarning ? `<p style="margin:0 0 8px;color:var(--ax-muted);font-size:11.5px">${escHtml(state.storageWarning)}</p>` : ''}
      ${state.lastError ? `<details style="margin:0 0 8px;font-size:11px"><summary>Status details</summary><p style="margin:4px 0 0">${escHtml(state.lastError)}</p></details>` : ''}
      <div style="display:flex;flex-wrap:wrap;gap:6px">
        <button type="button" class="btn mini primary" data-qt-sc="models">Models &amp; Storage</button>
        ${(state.persisted === false || state.modelMissing) ? `<button type="button" class="btn mini ghost" data-qt-sc="guide">${isChrome ? 'Chrome storage help' : 'Storage help'}</button>` : ''}
      </div>`;
    document.body.appendChild(card);
    statusCardEl = card;
    card.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-qt-sc]');
      if (!btn) return;
      const act = btn.dataset.qtSc;
      if (act === 'close') { closeStatusCard(); return; }
      if (act === 'models') {
        closeStatusCard();
        if (window.QuikHarness && window.QuikHarness.ui && typeof window.QuikHarness.ui.openStorageSidebar === 'function') {
          window.QuikHarness.ui.openStorageSidebar();
        }
        return;
      }
      if (act === 'guide') {
        closeStatusCard();
        openStorageOnboardingModal({
          modelId: state.modelId,
          missing: state.modelMissing,
          onContinue: () => ensureLoaded({ modelId: state.modelId, force: true }),
        });
      }
    });
  }

  function ensureFloatProgress() {
    /* The floating mascot was removed. Runtime state lives in the chat box dot and the header status. */
    return null;
  }

  function syncFloatProgress() {
    return;
    const st = state.status;
    const ls = state.loadState;
    const activePhase = st === 'downloading' || st === 'thinking' || st === 'writing' || st === 'error';
    const hasPersistentBadge = state.ready || state.offlineReady || state.modelMissing || state.persisted === false || location.hash.startsWith('#/local-ai');
    const visible = activePhase || hasPersistentBadge;
    wrap.hidden = !visible;
    if (!visible) return;

    const ring = $('#qdAiFloatRing', wrap);
    const textEl = $('#qdAiFloatText', wrap);
    const cancelBtn = $('[data-ai-float="cancel"]', wrap);
    const pip = $('.pet', wrap);

    if (ring) {
      ring.dataset.state = st;
      const pct = (st === 'downloading' || ls === 'LOADING_FROM_CACHE' || ls === 'DOWNLOADING')
        ? Math.max(2, state.progress || 0)
        : 100;
      ring.style.setProperty('--ai-progress', `${pct}%`);
    }
    if (pip) {
      pip.classList.toggle('is-happy', st === 'writing');
      pip.dataset.mood = st === 'thinking' ? 'focused' : st === 'writing' ? 'happy' : 'calm';
    }
    if (cancelBtn) cancelBtn.hidden = !(st === 'downloading' || ls === 'DOWNLOADING' || ls === 'LOADING_FROM_CACHE');
    if (textEl) {
      if (st === 'downloading' && ls === 'DOWNLOADING') {
        const mb = state.loadedMB ? ` · ${state.loadedMB}${state.totalMB ? '/' + state.totalMB : ''} MB` : '';
        textEl.textContent = `Downloading ${state.progress || 0}%${mb}`;
      } else if (st === 'thinking') {
        if (ls === 'CHECKING_CACHE') {
          textEl.textContent = 'Checking storage…';
        } else if (ls === 'CACHE_HIT') {
          textEl.textContent = 'Saved on this browser…';
        } else if (ls === 'LOADING_FROM_CACHE') {
          const pct = state.progress > 0 && state.progress < 100 ? ` ${state.progress}%` : '';
          const mb = state.cacheLoadedMB ? ` · ${state.cacheLoadedMB}${state.totalMB ? '/' + state.totalMB : ''} MB` : '';
          textEl.textContent = `Loading from browser storage${pct}${mb}`;
        } else if (ls === 'VERIFYING') {
          textEl.textContent = 'Verifying files…';
        } else if (ls === 'INITIALIZING_GPU') {
          textEl.textContent = 'Initializing GPU…';
        } else {
          textEl.textContent = state.stage || 'Loading local AI…';
        }
      } else if (st === 'writing') {
        textEl.textContent = 'Writing locally…';
      } else if (st === 'error') {
        textEl.textContent = 'Storage or AI warning';
      } else if (state.modelMissing) {
        textEl.textContent = 'Model cache missing';
      } else if (state.storageHealth && !state.storageHealth.storageApiAvailable) {
        textEl.textContent = 'Storage unavailable';
      } else if (state.ready) {
        textEl.textContent = state.persisted === false ? 'Ready (temp storage)' : 'Ready';
      } else if (state.offlineReady) {
        textEl.textContent = state.persisted === false ? 'Storage not persistent' : 'Saved on this browser';
      } else {
        textEl.textContent = 'Not downloaded';
      }
    }
  }

  function setStatus(status, stage) {
    state.status = status;
    if (stage != null) state.stage = stage;
    if (ui.mascotIco) ui.mascotIco.dataset.state = status;
    syncFloatProgress();
    try { syncMascotFromStatus(status); } catch (err) { /* mascot is decorative */ }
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

  /** Keeps the mascot state in sync with inference state (respecting an open sidebar form). */
  function syncMascotFromStatus(status) {
    if (!qhMascot || !qhMascot()) return;
    if (status === 'downloading' || status === 'loading') { dsSetMascot('waking_model'); return; }
    if (status === 'thinking' || status === 'writing' || status === 'running') { dsSetMascot('thinking'); return; }
    if (status === 'error') { dsSetMascot('recovering'); return; }
    if (status === 'idle' || status === 'ready') {
      let formOpen = false;
      try {
        formOpen = !!((laiState.docSession && laiState.docSession.active) || (qhSheets() && qhSheets().session && qhSheets().session.hasActive()));
      } catch (err) { formOpen = false; }
      if (formOpen && !laiState.running) dsSetMascot('waiting_for_user');
      else if (!laiState.running) dsSetMascot('idle');
    }
  }

  function ensureLoaded(opts) {
    const targetModel = (opts && opts.modelId) || state.modelId || 'onnx-community/Qwen3-0.6B-ONNX';
    const modDef = (typeof laiModelDef === 'function' ? laiModelDef(targetModel) : null);
    const targetEngine = (opts && opts.engine) || (modDef && modDef.engine) || (targetModel === 'chrome-built-in-gemini-nano' ? 'builtin' : /-MLC$/i.test(targetModel) ? 'webllm' : 'onnx');
    const targetFallback = (opts && opts.fallbackModelId) || (modDef && modDef.fallbackId) || 'onnx-community/Qwen3-0.6B-ONNX';
    const targetDevice = (opts && opts.preferDevice) || undefined;
    if (state.ready && state.modelId === targetModel && (!targetDevice || String(state.device || '').includes(targetDevice))) {
      return true;
    }
    const modelChanged = state.modelId !== targetModel;
    if (modelChanged) {
      state.ready = false;
      state.offlineReady = false;
      state.cacheHit = false;
      state.loadState = 'CHECKING_CACHE';
      state.progress = 0;
      state.loadedMB = 0;
      state.cacheLoadedMB = 0;
      state.totalMB = 0;
      state.actualBytesDownloaded = 0;
    }
    state.modelId = targetModel;
    const w = ensureWorker();
    if (!w) return false;
    const first = !state.loadAsked || (opts && opts.force) || modelChanged;
    state.loadAsked = true;

    const beginLoad = (isCached) => {
      if (state.ready && state.modelId === targetModel) return;
      state.progress = 0;
      state.loadedMB = 0;
      state.cacheLoadedMB = 0;
      if (isCached) {
        state.cacheHit = true;
        state.loadState = 'LOADING_FROM_CACHE';
        hideProgress();
        setStatus('thinking', targetEngine === 'builtin' ? 'Connecting to Chrome Built-in AI…' : targetEngine === 'webllm' ? 'Loading cached WebLLM model…' : 'Loading cached model…');
        if (ui.state && !state.running) ui.state.textContent = targetEngine === 'builtin' ? 'Connecting to Chrome Built-in AI…' : 'Loading cached local AI into memory…';
      } else {
        state.cacheHit = false;
        state.loadState = 'DOWNLOADING';
        setStatus('downloading', 'Downloading local AI to browser cache…');
        showProgress(0, 'Downloading local AI to browser cache…', 0, 0);
        if (ui.state && !state.running) ui.state.textContent = 'Downloading local AI to browser cache…';
      }
      if (first || (opts && opts.force)) {
        try {
          w.postMessage({
            type: 'load',
            modelId: targetModel,
            engine: targetEngine,
            fallbackModelId: targetFallback,
            preferDevice: targetDevice,
          });
        } catch (err) { /* ignore */ }
      }
    };

    if (state.offlineReady && !(opts && opts.modelId)) {
      beginLoad(true);
    } else {
      state.loadState = 'CHECKING_CACHE';
      setStatus('thinking', 'Checking storage…');
      checkOfflineReady(targetModel).then((cached) => beginLoad(cached)).catch(() => beginLoad(false));
    }
    return true;
  }

  function cancelDownload() {
    state.loadAsked = false;
    state.ready = false;
    state.cacheHit = false;
    state.loadState = 'READY';
    state.running = false;
    state.done = true;
    state.progress = 0;
    state.loadedMB = 0;
    state.cacheLoadedMB = 0;
    state.totalMB = 0;
    state.actualBytesDownloaded = 0;
    if (ticker) { clearInterval(ticker); ticker = 0; }
    try { if (worker) worker.postMessage({ type: 'cancel_download' }); } catch (err) { /* ignore */ }
    try {
      const h = window.QuikHarness;
      if (h && h.scheduler && typeof h.scheduler.abortLoad === 'function') h.scheduler.abortLoad('chat');
    } catch (err) { /* ignore */ }
    if (laiAgentAbort) { try { laiAgentAbort.abort(); } catch (err) { /* ignore */ } laiAgentAbort = null; }
    if (typeof clearWatchdog === 'function') clearWatchdog();
    if (typeof stopStreamingFlags === 'function') stopStreamingFlags();
    laiState.running = false;
    let resetSetup = false;
    laiState.messages.forEach((m) => {
      if (m && m.widget && m.widget.kind === 'first-time-setup' && m.widget.downloading) {
        m.widget.downloading = false;
        resetSetup = true;
      }
    });
    hideProgress();
    setStatus('idle', 'Download cancelled.');
    if (ui.state) ui.state.textContent = 'Download cancelled.';
    updateButtons();
    if (activeRunCallbacks && activeRunCallbacks.onCancel) activeRunCallbacks.onCancel();
    activeRunCallbacks = null;
    if (resetSetup || laiState.messages.length) {
      const host = activeChatHost();
      if (host && document.contains(host) && !host.querySelector('.lai-sign-pad-box, .lai-text-edit-box')) renderLocalAiPage(host);
    }
    emit();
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
      // The harness facade speaks the same protocol as ai-worker.js, but runs the
      // model inside the resource scheduler (Web Locks, offload-not-delete, quota checks).
      const harness = window.QuikHarness;
      worker = (harness && typeof harness.createChatWorker === 'function' && harness.createChatWorker()) || new Worker('/js/tools/ai-worker.js?v=20261221z10');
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
      if (msg.loadState) state.loadState = msg.loadState;
      if (msg.status === 'downloading') {
        state.loadState = 'DOWNLOADING';
        state.cacheHit = false;
        setStatus('downloading', msg.stage || 'Downloading local AI files (cached after first download)…');
        showProgress(state.progress, state.stage);
        if (ui.state) ui.state.textContent = 'Preparing local AI. You can type now; download runs in the background.';
      } else if (msg.status === 'checking_cache' || msg.status === 'cache_hit' || msg.status === 'loading_cache' || msg.status === 'verifying' || msg.status === 'initializing_gpu') {
        if (msg.status === 'checking_cache') state.loadState = 'CHECKING_CACHE';
        else if (msg.status === 'cache_hit') { state.loadState = 'CACHE_HIT'; state.cacheHit = true; }
        else if (msg.status === 'loading_cache') { state.loadState = 'LOADING_FROM_CACHE'; state.cacheHit = true; }
        else if (msg.status === 'verifying') state.loadState = 'VERIFYING';
        else if (msg.status === 'initializing_gpu') state.loadState = 'INITIALIZING_GPU';
        setStatus('thinking', msg.stage || 'Loading cached model…');
        if (ui.state) ui.state.textContent = msg.stage || 'Loading cached model…';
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
      const explicitDownloading = msg.loadState === 'DOWNLOADING' || msg.isCachedRead === false;
      const explicitCached = msg.isCachedRead === true
        || msg.loadState === 'LOADING_FROM_CACHE'
        || msg.loadState === 'CACHE_HIT'
        || msg.loadState === 'INITIALIZING_GPU'
        || msg.loadState === 'VERIFYING';
      const fromCache = !explicitDownloading && Boolean(
        explicitCached
        || (state.cacheHit && state.loadState !== 'DOWNLOADING')
      );
      if (fromCache) {
        state.cacheHit = true;
        state.loadState = (msg.loadState && msg.loadState !== 'DOWNLOADING') ? msg.loadState : 'LOADING_FROM_CACHE';
        state.cacheLoadedMB = Number(msg.loadedMB) || 0;
        if (msg.totalMB != null) state.totalMB = Number(msg.totalMB) || state.totalMB;
        state.progress = Math.max(0, Math.min(100, Number(msg.percent) || 0));
        setStatus('thinking', state.loadState === 'INITIALIZING_GPU' ? 'Initializing GPU…' : 'Loading cached model…');
        syncFloatProgress();
      } else {
        state.cacheHit = false;
        state.loadState = 'DOWNLOADING';
        if (msg.networkBytes) state.actualBytesDownloaded = Math.max(state.actualBytesDownloaded || 0, Number(msg.networkBytes) || 0);
        setStatus('downloading', 'Downloading local AI files…');
        showProgress(msg.percent, 'Downloading local AI files…', msg.loadedMB, msg.totalMB);
      }
    } else if (msg.type === 'ready') {
      state.ready = true;
      state.loadState = 'READY';
      state.modelMissing = false;
      state.cacheVerified = true;
      if (msg.model) state.modelId = msg.model;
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
      checkOfflineReady(state.modelId);
      const shReady = storageHealthApi();
      if (shReady && typeof shReady.checkStorageHealth === 'function') {
        void shReady.checkStorageHealth(state.modelId, { isReady: true }).then((rep) => {
          state.storageHealth = rep;
          state.persisted = rep.persisted;
          state.cacheVerified = rep.cacheStatus === 'complete';
          state.storageWarning = rep.persisted === false
            ? 'Persistent storage was not granted; cached models use temporary browser storage.'
            : '';
          syncFloatProgress();
          // Post contextual confirmation only on first save completion (never repeat on subsequent reloads)
          if (!state.cacheHit && rep.cacheStatus === 'complete' && !shReady.hasChatNoticeBeenShown('saved:' + state.modelId)) {
            shReady.markChatNoticeShown('saved:' + state.modelId);
            if (rep.persisted === false) {
              dsPostAssistant('Your browser is using temporary storage. The model may need to be downloaded again if website data is cleared.', { noApply: true });
            } else {
              dsPostAssistant('Your model is saved. It will be reused on subsequent visits.', { noApply: true });
            }
          }
        }).catch(() => {});
      }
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
    try {
      const h = window.QuikHarness;
      if (h && h.scheduler) {
        if (typeof h.scheduler.abortLoad === 'function') h.scheduler.abortLoad('chat');
        if (typeof h.scheduler.offload === 'function') h.scheduler.offload('chat', 'user');
      }
    } catch (err) { /* ignore */ }
    state.running = false; state.done = true; state.ready = false; state.loadAsked = false;
    state.cacheHit = false; state.loadState = 'READY'; state.progress = 0;
    state.loadedMB = 0; state.cacheLoadedMB = 0; state.totalMB = 0; state.actualBytesDownloaded = 0;
    state.device = ''; state.lastError = ''; state.errorCode = '';
    if (ticker) { clearInterval(ticker); ticker = 0; }
    hideProgress();
    setStatus('idle', 'Memory freed. Cached files stay on this device.');
    try { dsSetMascot('offloaded'); } catch (err2) { /* ignore */ }
    if (ui.error) ui.error.textContent = '';
    const lbl = $('#qdAiModelLabel');
    if (lbl) lbl.textContent = 'Private helper · ready to type';
    if (ui.state) ui.state.textContent = 'Memory freed. Cached files stay on this device.';
    updateButtons();
    activeRunCallbacks = null;
    emit();
  }

  function hardResetWorker() {
    if (laiAgentAbort) { try { laiAgentAbort.abort(); } catch (err) { /* ignore */ } laiAgentAbort = null; }
    activeRunCallbacks = null;
    if (ticker) { clearInterval(ticker); ticker = 0; }
    state.pending = '';
    state.running = false;
    state.stopped = true;
    state.done = true;
    state.ready = false;
    state.loadAsked = false;
    state.cacheHit = false;
    state.loadState = 'READY';
    state.progress = 0;
    state.loadedMB = 0;
    state.cacheLoadedMB = 0;
    state.totalMB = 0;
    state.actualBytesDownloaded = 0;
    state.device = '';
    state.lastError = '';
    state.errorCode = '';
    if (worker) {
      try { worker.terminate(); } catch (err) { /* ignore */ }
      worker = null;
    }
    workerFailed = false;
    hideProgress();
    setStatus('idle', 'Local AI engine restarted.');
    updateButtons();
    emit();
  }

  async function checkOfflineReady(modelId) {
    let ready = false;
    const targetId = String(modelId || state.modelId || 'onnx-community/Qwen3-0.6B-ONNX');
    try {
      const h = window.QuikHarness;
      if (h && h.scheduler && typeof h.scheduler.isCached === 'function') {
        ready = await h.scheduler.isCached(targetId);
      } else if (typeof caches !== 'undefined') {
        const slug = targetId.split('/').pop().toLowerCase();
        const isMlc = /-MLC$/i.test(targetId);
        const modDef = (typeof laiModelDef === 'function' ? laiModelDef(targetId) : null);
        const minExpected = modDef && modDef.sizeMB ? Math.max(10 * 1024 * 1024, Math.floor(modDef.sizeMB * 1048576 * 0.15)) : 10 * 1024 * 1024;
        const keys = await caches.keys();
        let totalWeightBytes = 0;
        for (const key of keys) {
          const cache = await caches.open(key);
          const reqs = await cache.keys();
          for (const r of reqs) {
            const u = String(r.url || '').toLowerCase();
            if (!u.includes(slug)) continue;
            const isWeight = isMlc
              ? ((key.includes('webllm') || u.includes('mlc')) && u.includes(slug))
              : (/\.onnx(?:_data)?(?:\?|$)/.test(u) || /\.bin(?:\?|$)/.test(u));
            if (!isWeight) continue;
            const res = await cache.match(r);
            const len = res ? Number(res.headers.get('content-length') || 0) : 0;
            totalWeightBytes += len > 0 ? len : (res ? (await res.clone().blob()).size : 0);
          }
        }
        ready = totalWeightBytes >= minExpected;
      }
      if (!ready && /-MLC$/i.test(targetId) && typeof caches === 'undefined' && typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
        const dbs = await indexedDB.databases();
        if (dbs.some((db) => /webllm/i.test(String(db.name || '')))) ready = true;
      }
    } catch (err) { ready = false; }
    state.offlineReady = ready;
    if (ready && ui.badge) {
      ui.badge.innerHTML = targetId === 'chrome-built-in-gemini-nano'
        ? '<span aria-hidden="true">✓</span><span>Chrome Built-in AI (Gemini Nano) ready — 0 MB download.</span>'
        : '<span aria-hidden="true">✓</span><span>AI files cached on this device. Runs 100% offline in your browser.</span>';
    }
    emit();
    return ready;
  }

  /* ---------------- External run harness (used by WritingUI & Chat) ---------------- */
  function run(opts, callbacks) {
    if (state.running) stop();
    activeRunCallbacks = callbacks || {};
    state.target = null;
    resetOutput();
    const targetModel = (opts && opts.modelId) || state.modelId || 'onnx-community/Qwen3-0.6B-ONNX';
    const modDef = (typeof laiModelDef === 'function' ? laiModelDef(targetModel) : null);
    const targetEngine = (opts && opts.engine) || (modDef && modDef.engine) || (targetModel === 'chrome-built-in-gemini-nano' ? 'builtin' : /-MLC$/i.test(targetModel) ? 'webllm' : 'onnx');
    const targetFallback = (opts && opts.fallbackModelId) || (modDef && modDef.fallbackId) || 'onnx-community/Qwen3-0.6B-ONNX';
    state.modelId = targetModel;
    const reqId = `req_${++reqSeq}_${Date.now()}`;
    state.activeReqId = reqId;
    state.running = true;
    state.stopped = false;
    state.done = false;
    state.lastPrompt = opts.prompt || '';
    if (!state.loadAsked || !state.ready) {
      ensureLoaded({ modelId: targetModel, engine: targetEngine, fallbackModelId: targetFallback, preferDevice: opts.preferDevice });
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
        history: Array.isArray(opts.history) ? opts.history : [],
        maxTokens: opts.maxTokens || 380,
        temperature: opts.temperature,
        doSample: !!opts.doSample,
        repetitionPenalty: opts.repetitionPenalty || 1.06,
        prefill: opts.prefill || '',
        balanced: !!opts.balanced,
        modelId: targetModel,
        engine: targetEngine,
        fallbackModelId: targetFallback,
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
        const askModel = (opts && opts.modelId) || state.modelId || 'onnx-community/Qwen3-0.6B-ONNX';
        const askDef = (typeof laiModelDef === 'function' ? laiModelDef(askModel) : null);
        if (!state.loadAsked && !state.ready) {
          ensureLoaded({ modelId: askModel, preferDevice: opts && opts.preferDevice });
        }
        w.postMessage({
          type: 'generate',
          requestId: reqId,
          prompt,
          system: (opts && opts.system) || 'You are a careful assistant. Reply with only the requested text.',
          maxTokens: (opts && opts.maxTokens) || 180,
          temperature: (opts && opts.temperature != null) ? opts.temperature : 0,
          doSample: !!(opts && opts.doSample),
          prefill: '',
          balanced: false,
          modelId: askModel,
          engine: (opts && opts.engine) || (askDef && askDef.engine) || (/-MLC$/i.test(askModel) ? 'webllm' : 'onnx'),
          fallbackModelId: (opts && opts.fallbackModelId) || (askDef && askDef.fallbackId) || 'onnx-community/Qwen3-0.6B-ONNX',
          preferDevice: opts && opts.preferDevice,
        });
      } catch (err) { fail(err); }
    });
  }

  /* ---------------- open / close / public API ---------------- */
  function mapTaskToChatMode(taskId) {
    const id = String(taskId || '').toLowerCase();
    if (id === 'summarize') return 'summarize';
    if (['draft', 'formal', 'clause', 'placeholders', 'rewrite', 'filename', 'alt', 'portal'].includes(id)) return 'draft';
    if (['clean', 'grammar'].includes(id)) return 'clean';
    if (['fields', 'mapcsv'].includes(id)) return 'extract';
    return 'ask';
  }

  function openPanel(opts) {
    const panel = buildSidebarDom();
    const o = opts || {};
    const hasContextualOpts = !!(o.task || o.input != null || o.context != null || o.module);
    const module = o.module || currentModule();
    state.sessionModule = o.module ? o.module : null;
    if (o.task) state.task = resolveTask(module, o.task);
    else state.task = chipList(module)[0];
    state.extraContext = String(o.context || '');
    state.targetEl = o.targetEl || null;
    state.forcedSel = Array.isArray(o.selection) ? o.selection : null;

    if (hasContextualOpts) {
      if (o.task) laiState.mode = mapTaskToChatMode(state.task && state.task.id);
      if (o.input != null) laiState.prompt = String(o.input);
      else if (o.task && state.task && state.task.label) laiState.prompt = state.task.label;
      const ctxVal = o.context != null ? String(o.context) : (o.module ? String(moduleContext(module) || '').slice(0, 3000) : '');
      if (ctxVal) {
        laiState.context = ctxVal;
        laiState.showContext = true;
      }
      saveLaiPrefs();
    }

    if (window.QDRightSidebar && typeof window.QDRightSidebar.setMode === 'function') {
      window.QDRightSidebar.setMode('ai');
    } else {
      const host = $('#docsSidebar');
      if (host) {
        mountSidebar(host);
        document.body.classList.add('docs-sidebar-open', 'ai-sidebar-open');
        host.setAttribute('aria-hidden', 'false');
      }
    }
    renderLocalAiPage(panel);
    state.open = true;
    const promptEl = $('#laiPrompt', panel);
    if (promptEl && !laiState.running) {
      try { promptEl.focus({ preventScroll: true }); if (o.focus && o.focus.select) promptEl.select(); } catch (err) { /* ignore */ }
    }
    if (o.autoGenerate) {
      sendChatMessage(panel, laiState.prompt || (state.task && state.task.label) || '', laiState.context || '');
    }
  }

  function closePanel() {
    onSidebarClose();
    if (window.QDRightSidebar && typeof window.QDRightSidebar.setMode === 'function') {
      if (window.QDRightSidebar.getMode() === 'ai') window.QDRightSidebar.setMode('none');
    } else {
      document.body.classList.remove('docs-sidebar-open', 'ai-sidebar-open');
      const host = $('#docsSidebar');
      if (host) host.setAttribute('aria-hidden', 'true');
    }
  }

  document.addEventListener('focusin', (e) => {
    if (isEditable(e.target)) {
      lastEditable = e.target;
      try { lastEditableSel = [e.target.selectionStart, e.target.selectionEnd]; } catch (err) { lastEditableSel = null; }
    }
  });

  /* Pick the cached or hardware-recommended chat model at boot so every tool
     (writing suite, prompt generator, bulk, guide) uses the same good model. */
  let preferredModelSynced = false;
  async function syncPreferredModel() {
    if (preferredModelSynced) return;
    try {
      const h = window.QuikHarness;
      if (!h || !h.scheduler || typeof h.scheduler.pickAutoLoadModel !== 'function') return;
      await ensureDeviceAssessed();
      const picked = await h.scheduler.pickAutoLoadModel(state.modelId);
      let nextId = '';
      if (picked && picked.modelId) {
        nextId = picked.modelId;
        state.offlineReady = true;
      } else {
        const savedPrefs = readLaiPrefs();
        if (!savedPrefs.modelId && h.compatibility && typeof h.compatibility.recommendDefault === 'function') {
          const rec = await h.compatibility.recommendDefault();
          if (rec && rec.id && laiModelDef(rec.id) && laiModelDef(rec.id).id === rec.id) nextId = rec.id;
        }
      }
      if (nextId && nextId !== state.modelId && !state.loadAsked && !state.running) {
        state.modelId = nextId;
        laiState.modelId = nextId;
        emit();
      }
      preferredModelSynced = true;
    } catch (err) { /* ignore */ }
  }

  const bootLocalAi = () => {
    checkOfflineReady();
    setTimeout(() => { void syncPreferredModel(); }, 0);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootLocalAi);
  else bootLocalAi();

  window.LocalAI = {
    open: openPanel,
    close: closePanel,
    mountSidebar,
    onSidebarClose,
    mountChatSidebar: (host, mode) => mountChatSidebar(host, mode),
    onChatSidebarClose: () => onChatSidebarClose(),
    noteChatStudioOpen: () => noteChatStudioOpen(),
    openChatConversation: (id) => openChatConversation(id),
    newChat: () => startFreshChat(fullPageHost()),
    mountDocSidebar: (host) => dsRenderSidebar(host),
    openDocumentInSidebar: (id) => openDocumentInSidebar(id),
    onDocumentDeleted: (id) => onDocumentDeleted(id),
    onDocSidebarClose: () => {
      if (laiState.docSession) laiState.docSession.sidebarPanel = '';
    },
    startFromLanding(prompt) {
      const p = String(prompt || '').trim();
      if (p) laiState.landingPrompt = p;
      if (location.hash !== '#/local-ai') location.hash = '#/local-ai';
      else {
        const curPage = activeChatHost();
        if (curPage && p) { laiState.landingPrompt = ''; sendChatMessage(curPage, p, ''); }
      }
    },
    openFlowDocGuide(item) {
      if (!item || !item.title) return;
      laiState.flowDocGuide = {
        id: item.id || '',
        title: String(item.title),
        category: String(item.groupLabel || item.category || 'Flow document'),
        desc: String(item.desc || ''),
        guidance: String(item.guidance || 'Share the recipient, purpose, dates, and key facts you want included.'),
      };
      if (location.hash !== '#/local-ai') location.hash = '#/local-ai';
      else {
        const curPage = activeChatHost();
        if (curPage) applyFlowDocGuide(curPage);
      }
    },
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
    get models() { return LAI_MODELS; },
    checkOfflineReady,
    syncPreferredModel,
    parseJsonRows,
    cleanModelText,
    csvEscape,
  };

  /* ============================================================
     Dedicated "Local AI without hassle" Chat Workbench (#/local-ai)
     ============================================================ */
  const LAI_PREFS_KEY = 'quiktools-local-ai-prefs-v1';
  const LAI_DEFAULT_MODEL = 'onnx-community/Qwen3-0.6B-ONNX';

  const FALLBACK_LAI_MODELS = [
    { id: 'onnx-community/Qwen3-0.6B-ONNX', engine: 'onnx', category: 'lite', label: 'Qwen3 0.6B (Fast · Universal)', params: '0.6B', paramB: 0.6, size: '~400 MB', sizeMB: 420, minRamGB: 2, recRamGB: 4, minBufferMB: 256, note: 'Runs on CPU (WASM) & WebGPU', intendedUse: 'Fast tool selection, simple requests, short summaries.' },
    { id: 'Qwen3-0.6B-q4f16_1-MLC', engine: 'webllm', category: 'lite', fallbackId: 'onnx-community/Qwen3-0.6B-ONNX', label: 'Qwen3 0.6B Turbo (WebLLM)', params: '0.6B', paramB: 0.6, size: '~420 MB', sizeMB: 440, minRamGB: 2, recRamGB: 4, minBufferMB: 256, note: 'Fastest WebGPU throughput', intendedUse: 'Fastest WebGPU throughput for quick formatting and simple chats.' },
    { id: 'onnx-community/Qwen2.5-1.5B-Instruct', engine: 'onnx', category: 'lite', label: 'Qwen2.5 1.5B (CPU / GPU ONNX)', params: '1.5B', paramB: 1.5, size: '~1.0 GB', sizeMB: 1024, minRamGB: 4, recRamGB: 8, minBufferMB: 512, note: 'Mid-size universal ONNX', intendedUse: 'Simple workflows, rewriting and short summaries.' },
    { id: 'Qwen3-1.7B-q4f16_1-MLC', engine: 'webllm', category: 'lite', fallbackId: 'onnx-community/Qwen2.5-1.5B-Instruct', label: 'Qwen3 1.7B (WebLLM GPU)', params: '1.7B', paramB: 1.7, size: '~1.1 GB', sizeMB: 1126, minRamGB: 4, recRamGB: 8, minBufferMB: 512, note: 'Balanced quality & speed', intendedUse: 'Balanced Lite tier for fast tool use and rewriting.' },
    { id: 'Qwen2.5-3B-Instruct-q4f16_1-MLC', engine: 'webllm', category: 'standard', fallbackId: 'onnx-community/Qwen2.5-3B-Instruct', label: 'Qwen2.5 3B (WebLLM GPU)', params: '3B', paramB: 3.0, size: '~1.9 GB', sizeMB: 1945, minRamGB: 6, recRamGB: 8, minBufferMB: 1024, note: 'Strong writing & extraction', intendedUse: 'Recommended default · Documents, presentation outlines and multi-step workflows.' },
    { id: 'Qwen3-4B-q4f16_1-MLC', engine: 'webllm', category: 'standard', fallbackId: 'onnx-community/Qwen3-4B-ONNX', label: 'Qwen3 4B Pro (WebLLM GPU)', params: '4B', paramB: 4.0, size: '~2.5 GB', sizeMB: 2560, minRamGB: 8, recRamGB: 12, minBufferMB: 1024, note: 'Deep reasoning (WebGPU)', intendedUse: 'Higher-accuracy Standard tier for complex multi-step workflows.' },
    { id: 'Qwen2.5-7B-Instruct-q4f16_1-MLC', engine: 'webllm', category: 'advanced', fallbackId: 'onnx-community/Qwen2.5-3B-Instruct', label: 'Qwen2.5 7B Flagship (WebLLM)', params: '7B', paramB: 7.0, size: '~4.3 GB', sizeMB: 4400, minRamGB: 8, recRamGB: 16, minBufferMB: 2048, note: 'Large model (12–16+ GB RAM & GPU)', intendedUse: 'Optional Advanced tier for long-form writing and complex planning.' },
  ];

  function buildLaiModels() {
    try {
      const h = window.QuikHarness;
      const list = h && h.models && typeof h.models.chat === 'function' ? h.models.chat() : null;
      if (Array.isArray(list) && list.length) {
        return list.map((m) => {
          const mb = Math.round(Number(m.downloadBytes || 0) / 1048576);
          const isBuiltIn = m.runtime === 'builtin';
          const size = isBuiltIn ? '0 MB (Built-in)' : (mb >= 1000 ? `~${(mb / 1024).toFixed(1)} GB` : `~${mb} MB`);
          const paramB = Number(m.parameterCountB || 0.6);
          return {
            id: m.id,
            engine: isBuiltIn ? 'builtin' : m.runtime === 'webllm' ? 'webllm' : 'onnx',
            category: m.category || 'lite',
            fallbackId: m.fallbackModelId || '',
            label: m.displayName,
            params: paramB >= 1 ? `${paramB}B` : `${paramB}B`,
            paramB,
            size,
            sizeMB: isBuiltIn ? 0 : (mb || 420),
            minRamGB: m.minRamGB || 2,
            recRamGB: m.recRamGB || 4,
            minBufferMB: m.minBufferMB || 256,
            note: m.note || '',
            intendedUse: m.intendedUse || m.note || '',
          };
        });
      }
    } catch (err) { /* fall back to built-in list */ }
    return FALLBACK_LAI_MODELS;
  }

  const LAI_MODELS = buildLaiModels();

  const LAI_MODES = [
    {
      id: 'ask',
      label: 'Ask anything',
      placeholder: 'Ask a question, brainstorm ideas, or chat privately…',
      samplePrompt: 'Give me a 5-point checklist for onboarding a remote employee cleanly.',
      sampleContext: '',
      system: 'You are a helpful, direct local assistant. Answer clearly in plain English using short paragraphs or bullet points. Do not invent facts.',
      buildPrompt: (p, c) => (c ? `${p}\n\nContext:\n${c}` : p),
    },
    {
      id: 'summarize',
      label: 'Summarize',
      placeholder: 'How should I summarize it? e.g. "3 key bullets and next steps"…',
      contextPlaceholder: 'Paste notes, an email thread, or an article to summarize…',
      samplePrompt: 'Summarize into 3 short bullets and list next steps.',
      sampleContext: 'Team met on Monday to review the Q2 launch. Design finalized the landing page layout and fixed the heading spacing. Engineering shipped the local AI tool with browser caching so users need zero setup. Marketing will publish the updated terms and privacy page before Friday.',
      system: 'You summarize text accurately into short, clear bullet points using only the supplied content.',
      buildPrompt: (p, c) => (c ? `${p || 'Summarize concisely'}\n\nText:\n${c}` : `Summarize this text concisely:\n\n${p}`),
    },
    {
      id: 'draft',
      label: 'Draft email',
      placeholder: 'What should the email say? e.g. "Polite follow-up for the signed PDF by Friday"…',
      contextPlaceholder: 'Optional background or email you are replying to…',
      samplePrompt: 'Write a short, polite follow-up asking for the signed offer letter by Friday.',
      sampleContext: '',
      system: 'You draft clear, polite, concise emails and messages. Return only the ready-to-send message without extra commentary.',
      buildPrompt: (p, c) => (c ? `Instruction: ${p}\n\nContext:\n${c}` : `Draft a clear message for this request:\n${p}`),
    },
    {
      id: 'clean',
      label: 'Clean & format',
      placeholder: 'Optional rule, e.g. "Fix grammar and turn into bullets"…',
      contextPlaceholder: 'Paste rough notes, messy OCR text, or unformatted lines…',
      samplePrompt: 'Fix grammar, remove messy line breaks, and make it easy to scan.',
      sampleContext: 'inv no 2049   client: northstar studio\nitems: website redesign 1200, copywriting 400\nstatus: pending payment due may 15',
      system: 'You clean up messy text, fix grammar and spacing, and keep every number, name, and date exact. Return only the cleaned result.',
      buildPrompt: (p, c) => `${c ? `${p || 'Clean and format this text'}\n\n${c}` : `Clean and format this text:\n\n${p}`}`,
    },
    {
      id: 'extract',
      label: 'Extract facts',
      placeholder: 'What should we extract? e.g. "Names, dates, and amounts"…',
      contextPlaceholder: 'Paste an invoice, contract paragraph, receipt, or message…',
      samplePrompt: 'Extract person, company, date, and total amount as a clean list.',
      sampleContext: 'Agreement signed on 14 March 2026 between Acme Logistics and Priya Nair (Operations Lead). Monthly retainer set at $2,400 due on the 1st of each month.',
      system: 'You extract requested facts from the text as a clean key-value list. Use only facts present in the text.',
      buildPrompt: (p, c) => (c ? `Extract: ${p || 'Key names, dates, amounts, and action items'}.\n\nSource text:\n${c}` : `Extract key names, dates, amounts, and action items:\n\n${p}`),
    },
    {
      id: 'translate',
      label: 'Translate',
      placeholder: 'Target language, e.g. "Spanish", "French", "Hindi", "German"…',
      contextPlaceholder: 'Paste the text you want to translate…',
      samplePrompt: 'Translate to Spanish in natural, everyday phrasing.',
      sampleContext: 'Everything you create stays private on your device. Nothing is uploaded to our servers.',
      system: 'You translate text accurately and naturally. Return only the translation.',
      buildPrompt: (p, c) => (c ? `${p || 'Translate to clear English'}:\n\n${c}` : p),
    },
  ];

  const LENGTH_OPTS = [
    { id: 'concise', label: 'Concise', tokens: 200, hint: 'Keep the reply short and concise.' },
    { id: 'balanced', label: 'Balanced', tokens: 380, hint: '' },
    { id: 'detailed', label: 'Detailed', tokens: 680, hint: 'Give a thorough, well-structured answer.' },
  ];

  const TONE_OPTS = [
    { id: 'natural', label: 'Natural tone', hint: '' },
    { id: 'professional', label: 'Professional', hint: 'Use a polished, professional tone.' },
    { id: 'direct', label: 'Direct', hint: 'Be direct with zero fluff.' },
    { id: 'friendly', label: 'Friendly', hint: 'Use a warm, helpful tone.' },
  ];

  const TEMP_OPTS = [
    { id: 'precise', label: 'Precise', doSample: false, temp: 0 },
    { id: 'balanced', label: 'Balanced', doSample: true, temp: 0.45 },
    { id: 'creative', label: 'Creative', doSample: true, temp: 0.8 },
  ];

  function readLaiPrefs() {
    try {
      const harness = window.QuikHarness;
      if (harness && harness.prefs && typeof harness.prefs.get === 'function') {
        const saved = harness.prefs.get('localAi', null);
        return saved && typeof saved === 'object' ? saved : {};
      }
      const raw = JSON.parse(localStorage.getItem(LAI_PREFS_KEY) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch (err) { return {}; }
  }

  function saveLaiPrefs() {
    const payload = {
      modelId: laiState.modelId,
      preferDevice: laiState.preferDevice,
      length: laiState.length,
      tone: laiState.tone,
      creativity: laiState.creativity,
      webMode: laiState.webMode,
      systemPrompt: laiState.systemPrompt || '',
    };
    try {
      const harness = window.QuikHarness;
      if (harness && harness.prefs && typeof harness.prefs.set === 'function') {
        // Guest prefs go to the ephemeral store (sessionStorage); logged-in prefs persist to the account store.
        harness.prefs.setMany({ localAi: payload, modelId: payload.modelId, preferDevice: payload.preferDevice, length: payload.length, tone: payload.tone, creativity: payload.creativity });
        return;
      }
      localStorage.setItem(LAI_PREFS_KEY, JSON.stringify(payload));
    } catch (err) { /* ignore */ }
  }

  const initPrefs = readLaiPrefs();
  const hasChromeBuiltIn = typeof globalThis !== 'undefined'
    && (typeof globalThis.LanguageModel !== 'undefined' || Boolean(globalThis.ai && globalThis.ai.languageModel))
    && LAI_MODELS.some((m) => m.id === 'chrome-built-in-gemini-nano');
  const laiState = {
    mode: 'ask',
    modelId: LAI_MODELS.some((m) => m.id === initPrefs.modelId)
      ? initPrefs.modelId
      : (hasChromeBuiltIn ? 'chrome-built-in-gemini-nano' : LAI_DEFAULT_MODEL),
    preferDevice: initPrefs.preferDevice === 'wasm' ? 'wasm' : '',
    length: LENGTH_OPTS.some((l) => l.id === initPrefs.length) ? initPrefs.length : 'balanced',
    tone: TONE_OPTS.some((t) => t.id === initPrefs.tone) ? initPrefs.tone : 'natural',
    creativity: TEMP_OPTS.some((c) => c.id === initPrefs.creativity) ? initPrefs.creativity : 'precise',
    webMode: ['auto', 'on', 'off'].includes(initPrefs.webMode) ? initPrefs.webMode : 'auto',
    prompt: '',
    context: '',
    showContext: false,
    messages: [],
    running: false,
    activeMsgIdx: -1,
    editingIdx: -1,
    editPromptDraft: '',
    editContextDraft: '',
    error: '',
    banner: null,
    confirmPrompt: null,
    docSession: null,
    docSuggestion: null,
    lastFinished: null,
    sheetSel: null,
    sheetMsg: '',
    sheetMsgKind: 'ok',
    sheetRowDraft: {},
    stampDraft: null,
    confirmedWarnModelId: '',
    deviceCap: {
      ramGB: (typeof navigator !== 'undefined' && typeof navigator.deviceMemory === 'number') ? navigator.deviceMemory : null,
      cores: (typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number') ? navigator.hardwareConcurrency : null,
      hasGpu: null,
      checkedGpu: false,
      maxBufferMB: 0,
      freeMB: null,
      checked: false,
    },
    autoRetriedWasm: false,
    fixAttempts: 0,
    unsub: null,
    conversations: [],
    historyQuery: '',
    activeConvId: '',
    renamingId: '',
    systemPrompt: typeof initPrefs.systemPrompt === 'string' ? initPrefs.systemPrompt : '',
    autoScroll: true,
  };
  state.modelId = laiState.modelId;

  let laiWatchdogTimer = 0;
  let laiWatchRun = null;

  function laiModelDef(id) {
    return LAI_MODELS.find((m) => m.id === id) || LAI_MODELS[0];
  }

  function laiModeDef(id) {
    return LAI_MODES.find((m) => m.id === id) || LAI_MODES[0];
  }

  function evaluateModelForDevice(mod, capOverride) {
    const m = typeof mod === 'string' ? laiModelDef(mod) : (mod || laiModelDef(laiState.modelId));
    try {
      const h = window.QuikHarness;
      if (!capOverride && h && h.compatibility && typeof h.compatibility.assessModelSync === 'function') {
        const res = h.compatibility.assessModelSync(m.id, { cached: state.offlineReady && state.modelId === m.id, preferDevice: laiState.preferDevice });
        if (res) {
          const level = res.verdict === 'blocked' ? 'blocked' : (res.verdict === 'caution' ? 'warn' : 'ok');
          return { level, tag: res.badge, reason: res.reason, category: res.category };
        }
      }
    } catch (err) { /* fall back to local check */ }
    const cap = capOverride || laiState.deviceCap || {};
    const ram = typeof cap.ramGB === 'number' && cap.ramGB > 0 ? cap.ramGB : null;
    const cores = typeof cap.cores === 'number' && cap.cores > 0 ? cap.cores : null;

    if (cap.freeMB != null && cap.freeMB < (m.sizeMB || 420) * 1.15) {
      return {
        level: 'blocked',
        tag: 'Low storage',
        reason: `Only ~${(cap.freeMB / 1024).toFixed(1)} GB of browser cache space is free, but ${m.label} needs ${m.size}. Switch to Qwen3 0.6B (~400 MB) or free disk space.`,
      };
    }

    if (ram !== null && ram <= 2 && m.paramB > 1) {
      return {
        level: 'blocked',
        tag: 'Too large for 2 GB RAM',
        reason: `This device reports ${ram} GB RAM. ${m.params} (${m.size}) exceeds safe browser memory limits and will crash the tab. Use Qwen3 0.6B instead.`,
      };
    }

    if (ram !== null && ram <= 4 && m.paramB >= 3) {
      return {
        level: 'blocked',
        tag: `Too large for ${ram} GB RAM`,
        reason: `This device reports ${ram} GB RAM. Downloading ${m.params} (${m.size}) is blocked to prevent out-of-memory crashes. Please use Qwen3 0.6B (~400 MB).`,
      };
    }

    if (m.paramB >= 4 && cap.checkedGpu && !cap.hasGpu) {
      return {
        level: 'blocked',
        tag: 'Requires WebGPU',
        reason: `${m.params} (${m.size}) requires WebGPU hardware acceleration, which is unavailable in this browser. Choose Qwen3 0.6B or 1.5B ONNX instead.`,
      };
    }

    if (cap.hasGpu && cap.maxBufferMB > 0 && m.minBufferMB && cap.maxBufferMB < m.minBufferMB) {
      return {
        level: 'blocked',
        tag: 'GPU limit exceeded',
        reason: `Your GPU max buffer limit (${cap.maxBufferMB} MB) is smaller than the ${m.minBufferMB} MB required for ${m.params}. Use Qwen3 0.6B or 1.7B instead.`,
      };
    }

    if (ram !== null && ram <= 4 && m.paramB >= 1.5) {
      return {
        level: 'warn',
        tag: `Tight on ${ram} GB RAM`,
        reason: `Your device reports ${ram} GB RAM. ${m.params} (${m.size}) may run slowly or run out of memory — we suggest Qwen3 0.6B instead.`,
      };
    }

    if (m.paramB >= 7) {
      const ramText = ram ? `${ram}+ GB reported RAM` : 'unknown RAM';
      return {
        level: 'warn',
        tag: 'Very heavy (7B)',
        reason: `Qwen2.5 7B (${m.size}) requires 12–16+ GB system/GPU memory (${ramText} detected). Unless you have a dedicated high-VRAM GPU, we suggest 0.6B or 1.7B.`,
      };
    }

    if (m.paramB >= 3 && (ram === null || (cores !== null && cores <= 4))) {
      return {
        level: 'warn',
        tag: 'Heavy model',
        reason: `${m.params} (${m.size}) is a large download (${ram ? `${ram} GB RAM` : 'RAM unreported'}${cores ? `, ${cores} CPU threads` : ''}). Smaller models like Qwen3 0.6B load much faster.`,
      };
    }

    if (m.engine === 'webllm' && cap.checkedGpu && !cap.hasGpu && m.paramB > 0.6) {
      return {
        level: 'warn',
        tag: 'No WebGPU',
        reason: `WebGPU is unavailable here, so ${m.label} will fall back to slower CPU mode. Qwen3 0.6B ONNX is recommended.`,
      };
    }

    return {
      level: 'ok',
      tag: m.paramB <= 0.6 ? 'Recommended' : 'Compatible',
      reason: '',
    };
  }

  function deviceSummaryText() {
    const c = laiState.deviceCap || {};
    const parts = [];
    parts.push(c.ramGB ? `${c.ramGB}${c.ramGB >= 8 ? '+' : ''} GB RAM` : 'RAM unknown');
    if (c.cores) parts.push(`${c.cores} cores`);
    if (c.checkedGpu) parts.push(c.hasGpu ? 'WebGPU ready' : 'CPU mode');
    if (c.freeMB != null) parts.push(`${(c.freeMB / 1024).toFixed(1)} GB cache free`);
    return parts.join(' · ');
  }

  let deviceAssessPromise = null;
  async function ensureDeviceAssessed(pageToRefresh) {
    if (laiState.deviceCap.checked) return laiState.deviceCap;
    if (deviceAssessPromise) return deviceAssessPromise;
    deviceAssessPromise = (async () => {
      const cap = laiState.deviceCap;
      try {
        if (typeof navigator !== 'undefined' && navigator.gpu && typeof navigator.gpu.requestAdapter === 'function') {
          const adp = await navigator.gpu.requestAdapter();
          cap.checkedGpu = true;
          if (adp) {
            cap.hasGpu = true;
            if (adp.limits && adp.limits.maxBufferSize) {
              cap.maxBufferMB = Math.round(Number(adp.limits.maxBufferSize) / 1048576);
            }
          } else {
            cap.hasGpu = false;
          }
        } else {
          cap.checkedGpu = true;
          cap.hasGpu = false;
        }
      } catch (err) {
        cap.checkedGpu = true;
        cap.hasGpu = false;
      }
      try {
        if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
          const est = await navigator.storage.estimate();
          if (est && typeof est.quota === 'number') {
            cap.freeMB = Math.max(0, Math.round((est.quota - (est.usage || 0)) / 1048576));
          }
        }
      } catch (err) { /* ignore storage estimate errors */ }
      cap.checked = true;
      if (pageToRefresh && document.contains(pageToRefresh) && !laiState.running && laiState.editingIdx < 0 && !pageToRefresh.querySelector('.lai-sign-pad-box, .lai-text-edit-box')) {
        renderLocalAiPage(pageToRefresh);
      }
      return cap;
    })();
    return deviceAssessPromise;
  }

  async function canStartModelDownload(modelId) {
    await ensureDeviceAssessed();
    const mod = laiModelDef(modelId);
    const cached = await checkOfflineReady(mod.id);
    const check = evaluateModelForDevice(mod);
    if (check.level === 'blocked') {
      return { allowed: false, level: 'blocked', check, mod, cached };
    }
    if (check.level === 'warn' && !cached && laiState.confirmedWarnModelId !== mod.id) {
      return { allowed: false, level: 'warn', check, mod, cached };
    }
    return { allowed: true, level: check.level, check, mod, cached };
  }

  let autoLoadPromise = null;
  async function autoDetectAndLoadCachedModel(pageToRefresh) {
    if (autoLoadPromise) return autoLoadPromise;
    autoLoadPromise = (async () => {
      try {
        const h = window.QuikHarness;
        await ensureDeviceAssessed(pageToRefresh);
        if (h && h.scheduler && typeof h.scheduler.pickAutoLoadModel === 'function') {
          const picked = await h.scheduler.pickAutoLoadModel(laiState.modelId);
          if (picked && picked.modelId) {
            laiState.modelId = picked.modelId;
            state.modelId = picked.modelId;
            state.offlineReady = true;
            state.modelMissing = false;
            state.cacheVerified = true;
            const shHit = storageHealthApi();
            if (shHit && typeof shHit.checkStorageHealth === 'function') {
              void shHit.checkStorageHealth(picked.modelId, { activeLoadState: state.loadState, isReady: state.ready }).then((rep) => {
                state.storageHealth = rep;
                state.persisted = rep.persisted;
                state.storageWarning = rep.persisted === false
                  ? 'Persistent storage was not granted; cached models may be cleared under disk pressure.'
                  : '';
                syncFloatProgress();
              }).catch(() => {});
            }
            emit();
            const slot = h.scheduler.getSlotState ? h.scheduler.getSlotState('chat') : null;
            if (!state.ready && !state.loadAsked && (!slot || (slot.state !== 'loading' && slot.state !== 'ready' && slot.state !== 'running'))) {
              // Returning visitor: silently warm cached model from disk (zero network download).
              ensureLoaded({ modelId: picked.modelId });
            }
            if (pageToRefresh && document.contains(pageToRefresh) && !laiState.running) renderLocalAiPage(pageToRefresh);
            return picked;
          }
          // Detect missing previously downloaded model cache and post contextual recovery message once
          const shMiss = storageHealthApi();
          if (shMiss && typeof shMiss.checkStorageHealth === 'function') {
            const rep = await shMiss.checkStorageHealth(laiState.modelId).catch(() => null);
            if (rep) {
              state.storageHealth = rep;
              state.persisted = rep.persisted;
              state.cacheVerified = rep.cacheStatus === 'complete';
              state.modelMissing = rep.recoveryAction === 'download_full' || rep.recoveryAction === 'repair_partial';
              state.storageWarning = rep.warningMessage || '';
              syncFloatProgress();
              if (state.modelMissing && !shMiss.hasChatNoticeBeenShown('missing:' + laiState.modelId)) {
                shMiss.markChatNoticeShown('missing:' + laiState.modelId);
                dsPostAssistant('Your previously downloaded AI model could not be found in browser storage. You may need to check your browser\'s data retention settings.', {
                  noApply: true,
                  widget: {
                    kind: 'action-chips',
                    chips: [
                      { label: 'Re-download model', act: 'open-storage-models', primary: true },
                    ],
                  },
                });
              }
            }
          }
          // First visit (no cached model): pick recommended tier for hardware if user has no explicit preference yet
          const savedPrefs = readLaiPrefs();
          if (!savedPrefs.modelId && h.compatibility && typeof h.compatibility.recommendDefault === 'function') {
            const rec = await h.compatibility.recommendDefault();
            if (rec && rec.id && laiModelDef(rec.id)) {
              laiState.modelId = rec.id;
              state.modelId = rec.id;
              if (pageToRefresh && document.contains(pageToRefresh) && !laiState.running) renderLocalAiPage(pageToRefresh);
            }
          }
        } else {
          await checkOfflineReady(laiState.modelId);
        }
      } catch (err) { /* ignore auto-detect failure */ }
      return null;
    })().finally(() => { autoLoadPromise = null; });
    return autoLoadPromise;
  }

  window.addEventListener('qd:ai-model-selected', (ev) => {
    const id = ev && ev.detail && ev.detail.modelId;
    if (id && laiModelDef(id)) {
      const changed = laiState.modelId !== id;
      laiState.modelId = id;
      state.modelId = id;
      if (changed) {
        state.ready = false;
        state.cacheHit = false;
        state.modelMissing = false;
        state.progress = 0;
        state.loadedMB = 0;
        state.cacheLoadedMB = 0;
      }
      saveLaiPrefs();
      void checkOfflineReady(id);
      const host = activeChatHost();
      if (host && !laiState.running) renderLocalAiPage(host);
    }
  });

  window.addEventListener('qd:ai-model-deleted', (ev) => {
    const id = ev && ev.detail && ev.detail.modelId;
    if (!id) return;
    if (state.modelId === id || laiState.modelId === id) {
      state.ready = false;
      state.offlineReady = false;
      state.cacheHit = false;
      state.cacheVerified = false;
      state.loadAsked = false;
      state.progress = 0;
      state.loadedMB = 0;
      state.cacheLoadedMB = 0;
      state.totalMB = 0;
      state.status = 'idle';
      state.loadState = 'READY';
    }
    void (async () => {
      const h = window.QuikHarness;
      const picked = (h && h.scheduler && typeof h.scheduler.pickAutoLoadModel === 'function')
        ? await h.scheduler.pickAutoLoadModel().catch(() => null)
        : null;
      const nextId = picked && picked.modelId ? picked.modelId : LAI_DEFAULT_MODEL;
      laiState.modelId = nextId;
      state.modelId = nextId;
      saveLaiPrefs();
      await checkOfflineReady(nextId);
      syncFloatProgress();
      const host = activeChatHost();
      if (host && !laiState.running) renderLocalAiPage(host);
    })();
  });

  function clearWatchdog() {
    if (laiWatchdogTimer) { clearInterval(laiWatchdogTimer); laiWatchdogTimer = 0; }
    laiWatchRun = null;
  }

  async function gatherDiagnostics() {
    const ai = getState();
    const m = laiModelDef(laiState.modelId);
    let hasGpu = false;
    let gpuNote = 'Not available in this browser';
    try {
      if (navigator.gpu && typeof navigator.gpu.requestAdapter === 'function') {
        const adp = await navigator.gpu.requestAdapter();
        if (adp) { hasGpu = true; gpuNote = 'Adapter detected'; }
        else gpuNote = 'No GPU adapter returned';
      }
    } catch (err) { gpuNote = 'GPU check threw an error'; }
    const cached = await checkOfflineReady(laiState.modelId);
    const mem = navigator.deviceMemory ? `${navigator.deviceMemory} GB` : 'Unknown';
    return {
      model: m.label,
      modelId: m.id,
      params: m.params,
      engine: laiState.preferDevice === 'wasm' ? 'CPU (WASM)' : (ai.device || 'Auto (WebGPU / WASM)'),
      cached,
      ready: ai.ready,
      hasGpu,
      gpuNote,
      mem,
    };
  }

  async function clearModelCaches() {
    if (typeof caches === 'undefined') return 0;
    let removed = 0;
    try {
      const keys = await caches.keys();
      for (const k of keys) {
        if (/transformers|huggingface|onnx|qwen|webllm|mlc/i.test(k)) {
          if (await caches.delete(k)) removed++;
        } else {
          const c = await caches.open(k);
          const reqs = await c.keys();
          for (const r of reqs) {
            if (/huggingface|onnx|qwen|transformers|webllm|mlc/i.test(r.url || '')) {
              if (await c.delete(r)) removed++;
            }
          }
        }
      }
      if (typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
        const dbs = await indexedDB.databases();
        for (const db of dbs) {
          if (/webllm|mlc/i.test(String(db.name || ''))) {
            indexedDB.deleteDatabase(db.name);
            removed++;
          }
        }
      }
    } catch (err) { /* ignore */ }
    state.offlineReady = false;
    unloadModel();
    return removed;
  }

  function stopStreamingFlags() {
    laiState.messages.forEach((m) => { if (m && m.streaming) m.streaming = false; });
  }

  function setLaiBanner(kind, text) {
    laiState.banner = text ? { kind: kind || 'info', text } : null;
  }

  function latestUserMessage() {
    for (let i = laiState.messages.length - 1; i >= 0; i--) {
      if (laiState.messages[i] && laiState.messages[i].role === 'user') return laiState.messages[i];
    }
    return null;
  }

  async function applyAutoFixAndRetry(page, reason) {
    clearWatchdog();
    stopStreamingFlags();
    const activeMsg = laiState.messages[laiState.activeMsgIdx];
    const lastUser = latestUserMessage();
    laiState.running = false;
    hardResetWorker();

    if (!laiState.autoRetriedWasm && laiState.preferDevice !== 'wasm') {
      laiState.autoRetriedWasm = true;
      laiState.fixAttempts += 1;
      laiState.preferDevice = 'wasm';
      saveLaiPrefs();
      if (activeMsg && activeMsg.role === 'assistant') activeMsg.text = '';
      setLaiBanner('info', 'Graphics acceleration paused — switched to reliable CPU mode and retrying your message.');
      renderLocalAiPage(page);
      if (lastUser) sendChatMessage(page, lastUser.prompt, lastUser.context, { reuseLastAssistant: true, keepFixState: true });
      return;
    }

    if (laiState.modelId !== LAI_DEFAULT_MODEL && laiState.modelId !== 'chrome-built-in-gemini-nano') {
      laiState.fixAttempts += 1;
      laiState.modelId = LAI_DEFAULT_MODEL;
      state.modelId = LAI_DEFAULT_MODEL;
      saveLaiPrefs();
      await checkOfflineReady(LAI_DEFAULT_MODEL);
      if (activeMsg && activeMsg.role === 'assistant') activeMsg.text = '';
      setLaiBanner('info', 'This larger model slowed down here — switched to fast Qwen3 0.6B and retrying now.');
      renderLocalAiPage(page);
      if (lastUser) sendChatMessage(page, lastUser.prompt, lastUser.context, { reuseLastAssistant: true, keepFixState: true });
      return;
    }

    if (laiState.fixAttempts < 2) {
      laiState.fixAttempts += 1;
      unloadModel();
      if (activeMsg && activeMsg.role === 'assistant') activeMsg.text = '';
      setLaiBanner('info', 'Restarted the Local AI runtime (kept your cached model files on disk) and retrying now.');
      renderLocalAiPage(page);
      if (lastUser) sendChatMessage(page, lastUser.prompt, lastUser.context, { reuseLastAssistant: true, keepFixState: true });
      return;
    }

    if (activeMsg && activeMsg.role === 'assistant' && !String(activeMsg.text || '').trim()) {
      laiState.messages.splice(laiState.activeMsgIdx, 1);
      laiState.activeMsgIdx = -1;
    }
    const friendlyDetail = /oom|memory/i.test(String(reason || ''))
      ? 'Device memory ran low while running this model. Close a few heavy tabs or try a shorter prompt.'
      : 'Local AI paused after automatic retries. Try a shorter prompt or give it another send in a moment.';
    setLaiBanner('warn', friendlyDetail);
    renderLocalAiPage(page);
  }

  async function runManualTroubleshoot(page) {
    if (laiState.running || laiState.messages.some((m) => m.streaming)) {
      await applyAutoFixAndRetry(page, 'manual-recovery');
      return;
    }
    setLaiBanner('info', 'Checking Local AI engine and model health…');
    renderLocalAiPage(page);

    const d = await gatherDiagnostics();
    const cur = getState();

    if (cur.status === 'error') {
      hardResetWorker();
      ensureLoaded({ modelId: laiState.modelId, preferDevice: laiState.preferDevice || undefined, force: true });
      setLaiBanner('ok', 'Restarted the Local AI engine while keeping your cached model files intact.');
      renderLocalAiPage(page);
      return;
    }

    if (!d.hasGpu && laiState.preferDevice !== 'wasm') {
      laiState.preferDevice = 'wasm';
      saveLaiPrefs();
      hardResetWorker();
      setLaiBanner('ok', 'Switched automatically to CPU (WASM) mode because WebGPU is unavailable here.');
      renderLocalAiPage(page);
      return;
    }

    if (d.params !== '0.6B' && d.mem !== 'Unknown' && parseFloat(d.mem) <= 4) {
      laiState.modelId = LAI_DEFAULT_MODEL;
      state.modelId = LAI_DEFAULT_MODEL;
      saveLaiPrefs();
      hardResetWorker();
      setLaiBanner('ok', 'Switched to Qwen3 0.6B automatically so responses stay fast within your device memory.');
      renderLocalAiPage(page);
      return;
    }

    if (!d.cached) {
      ensureLoaded({ modelId: laiState.modelId, preferDevice: laiState.preferDevice || undefined, force: true });
      setLaiBanner('info', `${d.model} was not cached yet — downloading offline files now so replies start smoothly.`);
      renderLocalAiPage(page);
      return;
    }

    if (!d.ready) {
      ensureLoaded({ modelId: laiState.modelId, preferDevice: laiState.preferDevice || undefined });
      setLaiBanner('ok', `${d.model} is cached offline — warming up the engine now for fast replies.`);
      renderLocalAiPage(page);
      return;
    }

    setLaiBanner('ok', `Everything looks healthy — ${d.model} (${d.engine}) is loaded and ready.`);
    renderLocalAiPage(page);
  }

  async function handleAutoTroubleshoot(page, reason) {
    await applyAutoFixAndRetry(page, reason);
  }

  function startWatchdog(page, opts) {
    clearWatchdog();
    const now = Date.now();
    laiWatchRun = {
      startedAt: now,
      lastActivityAt: now,
      lastProgress: state.progress || 0,
      lastLoadedMB: Math.max(state.loadedMB || 0, state.cacheLoadedMB || 0),
      lastLoadState: state.loadState || '',
      gotToken: false,
      wasCachedOrReady: !!(opts && opts.wasCachedOrReady),
    };
    laiWatchdogTimer = setInterval(() => {
      if (!laiState.running || !laiWatchRun) { clearWatchdog(); return; }
      const t = Date.now();
      const curState = getState();
      const curMB = Math.max(curState.loadedMB || 0, curState.cacheLoadedMB || 0);
      const isLoadingPhase = curState.status === 'downloading'
        || curState.loadState === 'DOWNLOADING'
        || curState.loadState === 'LOADING_FROM_CACHE'
        || curState.loadState === 'INITIALIZING_GPU'
        || curState.loadState === 'VERIFYING';
      if (curState.progress > laiWatchRun.lastProgress || curMB > laiWatchRun.lastLoadedMB || curState.loadState !== laiWatchRun.lastLoadState) {
        laiWatchRun.lastProgress = curState.progress;
        laiWatchRun.lastLoadedMB = curMB;
        laiWatchRun.lastLoadState = curState.loadState;
        laiWatchRun.lastActivityAt = t;
      }
      const idleMs = t - laiWatchRun.lastActivityAt;
      const isWasm = laiState.preferDevice === 'wasm' || String(curState.device || '').startsWith('wasm');
      const readyFirstTokenLimit = isWasm ? 45000 : 22000;
      if (!laiWatchRun.gotToken) {
        if ((curState.status === 'downloading' || curState.loadState === 'DOWNLOADING') && idleMs > 60000) {
          handleAutoTroubleshoot(page, 'download-stalled');
        } else if (curState.ready && idleMs > readyFirstTokenLimit) {
          handleAutoTroubleshoot(page, 'first-token-timeout');
        } else if (!curState.ready && !isLoadingPhase && curState.status === 'thinking' && idleMs > 65000) {
          handleAutoTroubleshoot(page, 'init-timeout');
        } else if (!curState.ready && isLoadingPhase && idleMs > 120000) {
          handleAutoTroubleshoot(page, 'init-timeout');
        }
      } else if (idleMs > 30000) {
        handleAutoTroubleshoot(page, 'stream-stalled');
      }
    }, 2000);
  }

  function scrollChatToBottom(page, force) {
    const thread = $('#laiThread', page);
    if (!thread) return;
    if (force !== true && laiState.autoScroll === false) return;
    thread.scrollTop = thread.scrollHeight;
    const btn = $('.lai-scroll-bottom', page);
    if (btn) btn.hidden = true;
  }

  function autoGrowPrompt(page) {
    const ta = page && page.querySelector('#laiPrompt');
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(220, Math.max(46, ta.scrollHeight)) + 'px';
  }

  function buildChatTranscriptText() {
    const lines = ['QuikTools Local AI chat', new Date().toLocaleString(), ''];
    const msgs = Array.isArray(laiState.messages) ? laiState.messages : [];
    const modLabel = laiModelDef(laiState.modelId).label || 'Local AI';
    let count = 0;
    msgs.forEach((msg) => {
      if (!msg) return;
      if (msg.widget && msg.widget.kind === 'first-time-setup') return;
      if (msg.role === 'user') {
        const prompt = String(msg.prompt || '').trim();
        if (!prompt) return;
        lines.push('You:');
        lines.push(prompt);
        lines.push('');
        count += 1;
      } else if (msg.role === 'assistant' && !msg.streaming) {
        const text = String(msg.text || '').trim();
        if (!text) return;
        lines.push(`Quik (${msg.modelLabel || modLabel}):`);
        lines.push(text);
        lines.push('');
        count += 1;
      }
    });
    return count ? `${lines.join('\n').trim()}\n` : '';
  }

  function downloadChatTranscript() {
    const text = buildChatTranscriptText();
    if (!text) {
      if (typeof toast === 'function') toast('No chat messages to download yet.', 'info');
      return;
    }
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const name = `quiktools-local-ai-chat-${new Date().toISOString().slice(0, 10)}.txt`;
    try {
      if (typeof window.downloadBlob === 'function') window.downloadBlob(blob, name);
      else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
    } catch (err) {
      if (typeof toast === 'function') toast('The download could not start.', 'bad');
    }
  }

  function icoSvg(name, fallback) {
    return typeof window.icon === 'function' ? window.icon(name) : (fallback || '');
  }

  const ENGINE_OPTS = [
    { id: '', label: 'Auto (WebLLM / WASM)' },
    { id: 'webgpu', label: 'WebGPU (WebLLM)' },
    { id: 'wasm', label: 'CPU (WASM)' },
  ];

  function laiEngineLabel(val) {
    const found = ENGINE_OPTS.find((o) => o.id === (val || ''));
    return found ? found.label : ENGINE_OPTS[0].label;
  }

  function laiPopoverSupported() {
    return typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');
  }

  function isLaiPopoverOpen(pop) {
    if (!pop) return false;
    if (laiPopoverSupported()) {
      try { return pop.matches(':popover-open'); } catch (err) { return false; }
    }
    return pop.classList.contains('is-open');
  }

  function positionPopoverFallback(pop, trigger) {
    if (!pop || !trigger || !pop.isConnected) return;
    const rect = trigger.getBoundingClientRect();
    const vw = Math.max(0, document.documentElement.clientWidth || window.innerWidth || 0);
    const vh = Math.max(0, window.innerHeight || document.documentElement.clientHeight || 0);
    if (!vw || !vh) return;
    const pad = 10;
    const gap = 8;
    const preferTop = pop.dataset.laiPopover === 'compose';
    const maxW = Math.max(180, vw - pad * 2);
    const maxH = Math.max(160, vh - pad * 2);
    pop.style.position = 'fixed';
    pop.style.inset = 'auto';
    pop.style.margin = '0';
    pop.style.maxHeight = `${Math.round(maxH)}px`;
    const computedW = parseFloat(window.getComputedStyle(pop).width) || 316;
    const width = Math.min(computedW, maxW);
    pop.style.width = `${Math.round(width)}px`;
    const height = Math.min(pop.offsetHeight || pop.scrollHeight || 260, maxH);
    let left = rect.right - width;
    if (left < pad) left = rect.left;
    left = Math.max(pad, Math.min(left, vw - width - pad));
    let top;
    if (preferTop) {
      top = rect.top - height - gap;
      if (top < pad) top = rect.bottom + gap;
      if (top + height > vh - pad) top = Math.max(pad, vh - height - pad);
    } else {
      top = rect.bottom + gap;
      if (top + height > vh - pad) top = rect.top - height - gap;
      if (top < pad) top = Math.max(pad, Math.min(rect.bottom + gap, vh - height - pad));
    }
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }

  function openLaiPopover(pop, trigger) {
    if (!pop) return;
    if (laiPopoverSupported()) {
      try {
        if (!pop.matches(':popover-open')) pop.showPopover();
      } catch (err) { /* ignore */ }
    } else {
      pop.classList.add('is-open');
      if (trigger) trigger.setAttribute('aria-expanded', 'true');
    }
    if (trigger) {
      positionPopoverFallback(pop, trigger);
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => { if (isLaiPopoverOpen(pop)) positionPopoverFallback(pop, trigger); });
      }
    }
  }

  function closeLaiPopover(pop, trigger) {
    if (!pop) return;
    if (laiPopoverSupported()) {
      try {
        if (pop.matches(':popover-open')) pop.hidePopover();
      } catch (err) { /* ignore */ }
    } else {
      pop.classList.remove('is-open');
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
    }
  }

  function formatRamLabel(mb) {
    if (!Number.isFinite(mb) || mb <= 0) return '0 MB';
    if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
    return `${Math.round(mb)} MB`;
  }

  function laiMemoryUsageText(ai) {
    const modelId = (ai && ai.modelId) || laiState.modelId;
    let modelMemMB = 0;
    try {
      const h = window.QuikHarness;
      const m = h && h.models && typeof h.models.get === 'function' ? h.models.get(modelId) : null;
      if (m && Number.isFinite(Number(m.estimatedRuntimeMemoryMB))) modelMemMB = Number(m.estimatedRuntimeMemoryMB);
    } catch (err) { /* ignore */ }
    if (!modelMemMB) {
      const def = laiModelDef(modelId);
      if (def && def.sizeMB) modelMemMB = Math.round(def.sizeMB * 1.5);
    }
    let heapMB = 0;
    try {
      const pm = typeof performance !== 'undefined' ? performance.memory : null;
      if (pm && Number.isFinite(pm.usedJSHeapSize)) heapMB = pm.usedJSHeapSize / 1048576;
    } catch (err) { /* ignore */ }
    const usedMB = Math.max(0, modelMemMB + heapMB);
    const totalGB = (typeof navigator !== 'undefined' && typeof navigator.deviceMemory === 'number' && navigator.deviceMemory > 0)
      ? navigator.deviceMemory
      : (laiState.deviceCap && laiState.deviceCap.ramGB) || 0;
    if (!usedMB && !totalGB) return 'Free memory';
    if (totalGB > 0) return `Free memory · ${formatRamLabel(usedMB)} / ${totalGB} GB`;
    return `Free memory · ${formatRamLabel(usedMB)}`;
  }

  function buildPrepareFixBtnHtml(ai) {
    if (ai.status === 'downloading') {
      return `<button class="btn mini" type="button" data-lai="cancel-dl" aria-label="Cancel download" title="Cancel download">${icoSvg('close', '×')}<span class="lai-btn-text">Cancel (${Number(ai.progress || 0)}%)</span></button>`;
    }
    if (ai.status === 'error') {
      return `<button class="btn mini primary" type="button" data-lai="troubleshoot" aria-label="Fix" title="Fix the problem">${icoSvg('bolt', '')}<span class="lai-btn-text">Fix</span></button>`;
    }
    if (!ai.ready) {
      return `<button class="btn mini primary" type="button" data-lai="preload" aria-label="Prepare offline model" title="Download and prepare the offline model">${icoSvg('download', '')}<span class="lai-btn-text">Prepare offline model</span></button>`;
    }
    const memText = laiMemoryUsageText(ai);
    return `<button class="btn mini ghost" type="button" data-lai="unload" aria-label="${escHtml(memText)}" title="Click to free model memory (${escHtml(memText)})">${icoSvg('layers', '')}<span class="lai-btn-text" data-lai-mem-label>${escHtml(memText)}</span></button>`;
  }

  if (typeof window !== 'undefined') {
    setInterval(() => {
      if (!state.ready) return;
      const host = activeChatHost();
      if (!host) return;
      const el = host.querySelector('[data-lai-mem-label]');
      if (!el) return;
      const txt = laiMemoryUsageText(getState());
      if (el.textContent !== txt) el.textContent = txt;
    }, 2000);
  }

  function buildHeaderActionsHtml(ai, mod, dotState, dotLabel, active, inSidebar) {
    const idPrefix = inSidebar ? 'laiSb' : 'laiPg';
    const cardId = `${idPrefix}MoreCard`;
    const btnId = `${idPrefix}MoreBtn`;
    const selCheck = evaluateModelForDevice(mod);
    const showNote = selCheck.level === 'blocked' || selCheck.level === 'warn';
    const curEngineLabel = laiEngineLabel(laiState.preferDevice);

    const sideMode = window.QDRightSidebar && typeof window.QDRightSidebar.getMode === 'function' ? window.QDRightSidebar.getMode() : '';
    const sideOpen = sideMode === 'chat-history' || sideMode === 'chat-controls';
    return `
      ${!inSidebar ? `<button class="btn mini ghost lai-history-btn" type="button" data-lai="toggle-history" aria-label="Chat history" aria-expanded="${sideOpen ? 'true' : 'false'}" title="Open chat history"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg><span class="lai-btn-text">Chats</span></button>` : ''}
      ${inSidebar
        ? (ai.status === 'downloading'
          ? `<button class="btn mini" type="button" data-lai="cancel-dl" aria-label="Cancel download" title="Cancel download">${icoSvg('close', '×')}<span class="lai-btn-text">Cancel (${Number(ai.progress || 0)}%)</span></button>`
          : (ai.status === 'error' ? `<button class="btn mini primary" type="button" data-lai="troubleshoot" aria-label="Fix" title="Fix the problem">${icoSvg('bolt', '')}<span class="lai-btn-text">Fix</span></button>` : ''))
        : buildPrepareFixBtnHtml(ai)}
      ${(!inSidebar || active) ? `<button class="btn mini ghost" type="button" data-lai="new-chat" aria-label="New chat" title="Start a new chat">${icoSvg('plus', '+')}<span class="lai-btn-text">New chat</span></button>` : ''}
      <button id="${btnId}" class="btn mini ghost lai-more-btn" type="button" popovertarget="${cardId}" aria-expanded="false" aria-controls="${cardId}" aria-label="More options: troubleshoot, docs catalogue, privacy, model, engine">
        ${icoSvg('sliders', '⋯')}
        ${icoSvg('chevron', '⌄')}
      </button>
      <div id="${cardId}" popover="auto" class="lai-expand-card" data-lai-popover="header" aria-label="Local AI options and tools">
        <ul class="lai-card-list">
          <li class="lai-card-li">
            <details class="lai-card-details" data-lai-details="model">
              <summary class="lai-card-row lai-card-summary">
                <span class="lai-card-row-ico">${icoSvg('layers', '')}</span>
                <span class="lai-card-row-copy">
                  <b>Model</b>
                  <small>${escHtml(mod.label)} · ${escHtml(mod.size)}</small>
                </span>
                <span class="lai-card-chev">${icoSvg('chevron', '⌄')}</span>
              </summary>
              <div class="lai-card-sublist" role="radiogroup" aria-label="Select local AI model">
                ${LAI_MODELS.map((item) => {
                  const ev = evaluateModelForDevice(item);
                  const selected = item.id === laiState.modelId;
                  const tagCls = ev.level === 'blocked' ? 'is-bad' : (ev.level === 'warn' ? 'is-warn' : '');
                  return `
                    <button type="button" role="radio" aria-checked="${selected ? 'true' : 'false'}" class="lai-card-opt ${selected ? 'is-on' : ''}" data-lai-pick-opt="model" data-val="${escHtml(item.id)}">
                      <span class="lai-card-opt-main">
                        <b>${escHtml(item.label)}</b>
                        <small>${escHtml(item.size)}${ev.level !== 'ok' ? ` · <span class="lai-card-tag ${tagCls}">${escHtml(ev.tag)}</span>` : ''}</small>
                      </span>
                      <span class="lai-card-check" aria-hidden="true">${selected ? icoSvg('check', '✓') : ''}</span>
                    </button>`;
                }).join('')}
              </div>
              ${showNote ? `<div class="lai-device-note lai-card-note ${selCheck.level === 'blocked' ? 'is-bad' : 'is-warn'}" role="status">
                <span>${escHtml(selCheck.reason)}</span>
                <span class="lai-doc-bar-btns">
                  <button type="button" class="btn mini primary" data-lai="use-safe-model">Switch to Qwen3 0.6B</button>
                  ${selCheck.level === 'warn' && laiState.confirmedWarnModelId !== mod.id ? `<button type="button" class="btn mini" data-lai="confirm-warn-model">Download anyway</button>` : ''}
                </span>
              </div>` : ''}
            </details>
          </li>
          <li class="lai-card-li">
            <details class="lai-card-details" data-lai-details="engine">
              <summary class="lai-card-row lai-card-summary">
                <span class="lai-card-row-ico">${icoSvg('bolt', '')}</span>
                <span class="lai-card-row-copy">
                  <b>Engine</b>
                  <small>${escHtml(curEngineLabel)}</small>
                </span>
                <span class="lai-card-chev">${icoSvg('chevron', '⌄')}</span>
              </summary>
              <div class="lai-card-sublist" role="radiogroup" aria-label="Execution engine">
                ${ENGINE_OPTS.map((opt) => {
                  const selected = opt.id === (laiState.preferDevice || '');
                  return `
                    <button type="button" role="radio" aria-checked="${selected ? 'true' : 'false'}" class="lai-card-opt ${selected ? 'is-on' : ''}" data-lai-pick-opt="engine" data-val="${escHtml(opt.id)}">
                      <span class="lai-card-opt-main"><b>${escHtml(opt.label)}</b></span>
                      <span class="lai-card-check" aria-hidden="true">${selected ? icoSvg('check', '✓') : ''}</span>
                    </button>`;
                }).join('')}
              </div>
            </details>
          </li>
          <li class="lai-card-sep" role="separator"></li>
          <li class="lai-card-li">
            <button type="button" class="lai-card-row" data-lai="troubleshoot">
              <span class="lai-card-row-ico">${icoSvg('settings', '')}</span>
              <span class="lai-card-row-copy">
                <b>Troubleshoot</b>
                <small>Check engine health &amp; auto-fix</small>
              </span>
            </button>
          </li>
          <li class="lai-card-li">
            <button type="button" class="lai-card-row" data-lai="download-chat" data-lai-close-pop="1">
              <span class="lai-card-row-ico">${icoSvg('download', '')}</span>
              <span class="lai-card-row-copy">
                <b>Download chat</b>
                <small>Save this conversation as a .txt file</small>
              </span>
            </button>
          </li>
          <li class="lai-card-li">
            <a class="lai-card-row" href="#/services" data-lai-close-pop="1">
              <span class="lai-card-row-ico">${icoSvg('grid', '')}</span>
              <span class="lai-card-row-copy">
                <b>Docs Catalogue</b>
                <small>Browse all document templates</small>
              </span>
            </a>
          </li>
          <li class="lai-card-li">
            <a class="lai-card-row" href="#/terms" data-lai-close-pop="1">
              <span class="lai-card-row-ico">${icoSvg('shield', '')}</span>
              <span class="lai-card-row-copy">
                <b>Privacy</b>
                <small>100% on-device data policy</small>
              </span>
            </a>
          </li>
        </ul>
      </div>`;
  }

  function buildComposeOptionsCardHtml(idPrefix, dotState, dotLabel) {
    const cardId = `${idPrefix}OptsCard`;
    const btnId = `${idPrefix}OptsBtn`;
    const mod = laiModelDef(laiState.modelId);
    const toneObj = TONE_OPTS.find((o) => o.id === laiState.tone) || TONE_OPTS[0];
    const statusState = dotState === 'ready' ? 'ready' : (dotState === 'error' ? 'error' : 'idle');
    return `
      <button type="button" class="lai-compose-model-btn" data-lai="runtime-status" aria-label="Model: ${escHtml(mod.label)}. Open Models and Storage." title="${escHtml(dotLabel || 'Open Models & Storage')}">
        <span class="lai-runtime-dot is-${statusState}" aria-hidden="true"></span>
        <span class="lai-compose-model-name">${escHtml(mod.label)}</span>
      </button>
      <div class="lai-chev-wrap">
        <button id="${btnId}" class="lai-chev-btn" type="button" popovertarget="${cardId}" aria-expanded="false" aria-controls="${cardId}" title="Model settings and tone">
          <span class="lai-chev-text">${escHtml(toneObj.label)}</span>
          ${icoSvg('chevron', '⌄')}
        </button>
        <div id="${cardId}" popover="auto" class="lai-chev-card" data-lai-popover="compose" aria-label="Model settings and tone">
          <div class="lai-chev-head">Model settings &amp; tone</div>
          <div class="lai-chev-sec">
            <span class="lai-chev-label">Tone</span>
            <div class="lai-chev-pills" role="group" aria-label="Response tone">
              ${TONE_OPTS.map((o) => `<button type="button" class="lai-chev-pill ${o.id === laiState.tone ? 'is-on' : ''}" aria-pressed="${o.id === laiState.tone ? 'true' : 'false'}" data-lai-pick-opt="tone" data-val="${escHtml(o.id)}">${escHtml(o.label)}</button>`).join('')}
            </div>
          </div>
          <div class="lai-chev-sec">
            <span class="lai-chev-label">Length</span>
            <div class="lai-chev-pills" role="group" aria-label="Response length">
              ${LENGTH_OPTS.map((o) => `<button type="button" class="lai-chev-pill ${o.id === laiState.length ? 'is-on' : ''}" aria-pressed="${o.id === laiState.length ? 'true' : 'false'}" data-lai-pick-opt="length" data-val="${escHtml(o.id)}">${escHtml(o.label)}</button>`).join('')}
            </div>
          </div>
          <div class="lai-chev-sec">
            <span class="lai-chev-label">Style</span>
            <div class="lai-chev-pills" role="group" aria-label="Creativity">
              ${TEMP_OPTS.map((o) => `<button type="button" class="lai-chev-pill ${o.id === laiState.creativity ? 'is-on' : ''}" aria-pressed="${o.id === laiState.creativity ? 'true' : 'false'}" data-lai-pick-opt="creativity" data-val="${escHtml(o.id)}">${escHtml(o.label)}</button>`).join('')}
            </div>
          </div>
        </div>
      </div>`;
  }

  function buildOptionControlsHtml(compact) {
    const m = laiModeDef(laiState.mode);
    const selMod = laiModelDef(laiState.modelId);
    const selCheck = evaluateModelForDevice(selMod);
    const aiNow = getState();
    const isDownloaded = Boolean((aiNow.ready || aiNow.offlineReady) && aiNow.modelId === selMod.id);
    const showNote = selCheck.level === 'blocked'
      || (selCheck.level === 'warn' && !isDownloaded && laiState.confirmedWarnModelId !== selMod.id);
    return `
      <div class="lai-filters-bar ${compact ? 'is-compact' : ''}">
        <div class="lai-modes" role="tablist" aria-label="Task filter">
          ${LAI_MODES.map((item) => `
            <button type="button" role="tab" aria-selected="${item.id === m.id ? 'true' : 'false'}" class="lai-mode-chip ${item.id === m.id ? 'is-on' : ''}" data-lai-mode="${item.id}">
              ${escHtml(item.label)}
            </button>`).join('')}
        </div>
        ${showNote ? `<div class="lai-device-note ${selCheck.level === 'blocked' ? 'is-bad' : 'is-warn'}" role="status">
          <span><b>Device check (${escHtml(deviceSummaryText())}):</b> ${escHtml(selCheck.reason)}</span>
          <span class="lai-doc-bar-btns">
            <button type="button" class="btn mini primary" data-lai="use-safe-model">Switch to Qwen3 0.6B</button>
            ${selCheck.level === 'warn' && laiState.confirmedWarnModelId !== selMod.id ? `<button type="button" class="btn mini" data-lai="confirm-warn-model">Download anyway</button>` : ''}
          </span>
        </div>` : ''}
      </div>`;
  }

  function resolveConfirmPrompt(ok) {
    const pending = laiState.confirmPrompt;
    if (!pending) return;
    laiState.confirmPrompt = null;
    try { pending.resolve(Boolean(ok)); } catch (err) { /* ignore */ }
    const host = activeChatHost();
    if (host) renderLocalAiPage(host);
  }

  function confirmAboveChat(page, req) {
    if (laiState.confirmPrompt) resolveConfirmPrompt(false);
    return new Promise((resolve) => {
      laiState.confirmPrompt = {
        title: (req && req.title) || 'Confirm',
        message: (req && req.message) || '',
        confirmLabel: (req && req.confirmLabel) || 'Allow',
        cancelLabel: (req && req.cancelLabel) || 'Cancel',
        resolve,
      };
      if (laiWatchRun) laiWatchRun.lastActivityAt = Date.now();
      renderLocalAiPage(page || activeChatHost());
    });
  }

  function renderBannersHtml() {
    if (!laiState.banner && !laiState.error && !laiState.confirmPrompt) return '';
    const cp = laiState.confirmPrompt;
    return `<div class="lai-banner-stack">
      ${cp ? `<div class="lai-confirm-banner" role="alertdialog" aria-label="${escHtml(cp.title)}">
        <div class="lai-confirm-copy">
          <b>${escHtml(cp.title)}</b>
          ${cp.message ? `<p>${escHtml(cp.message)}</p>` : ''}
        </div>
        <div class="lai-confirm-btns">
          <button type="button" class="btn mini ghost" data-lai="confirm-no">${escHtml(cp.cancelLabel)}</button>
          <button type="button" class="btn mini primary" data-lai="confirm-yes">${escHtml(cp.confirmLabel)}</button>
        </div>
      </div>` : ''}
      ${laiState.banner ? `<div class="lai-status-banner is-${escHtml(laiState.banner.kind || 'info')}" role="status">
        <span class="lai-status-dot" aria-hidden="true"></span>
        <span class="lai-status-text">${escHtml(laiState.banner.text)}</span>
        <button type="button" class="lai-banner-close" data-lai="dismiss-banner" aria-label="Dismiss notice">${icoSvg('close', '×')}</button>
      </div>` : ''}
      ${laiState.error ? `<div class="lai-error" role="alert">
        <span>${escHtml(laiState.error)}</span>
        <button type="button" class="lai-banner-close" data-lai="dismiss-error" aria-label="Dismiss error">${icoSvg('close', '×')}</button>
      </div>` : ''}
    </div>`;
  }

  function renderChatWidgetHtml(msg, idx) {
    const w = msg.widget;
    if (!w) return '';
    const page = activeChatHost();

    if (w.kind === 'action-chips') {
      const chips = Array.isArray(w.chips) ? w.chips : [];
      if (!chips.length) return '';
      return `<div class="lai-widget-chips">${chips.map((c) => `
        <button type="button" class="btn mini ${c.primary ? 'primary' : ''}" data-lai-doc-act="${escHtml(c.act)}" ${c.val ? `data-lai-doc-val="${escHtml(c.val)}"` : ''}>
          ${c.icon ? icoSvg(c.icon, '') : ''}${escHtml(c.label)}
        </button>`).join('')}</div>`;
    }

    if (w.kind === 'conflict') {
      return `<div class="lai-widget-card">
        <p class="lai-widget-note">One document can be edited at a time in chat.</p>
        <div class="lai-widget-chips">
          <button type="button" class="btn mini primary" data-lai-doc-act="keep-current">Keep ${escHtml(w.currentLabel || 'current document')}</button>
          <button type="button" class="btn mini" data-lai-doc-act="switch-new" data-lai-doc-val="${escHtml(w.newType || 'invoice')}">Finish &amp; start ${escHtml(w.newLabel || 'new document')}</button>
        </div>
      </div>`;
    }

    if (w.kind === 'signature-pad') {
      if (w.done) {
        return `<div class="lai-widget-done">${icoSvg('check', '✓')} <span>Signature by <b>${escHtml(w.signer || 'Authorised signatory')}</b> applied to document.</span>
          <button type="button" class="btn mini ghost" data-lai-doc-act="open-preview">Preview</button>
          <button type="button" class="btn mini ghost" data-lai-doc-act="open-sign">Redraw</button>
        </div>`;
      }
      const savedSig = window.QDDocStudio && window.QDDocStudio.savedSignature();
      const wsBrand = window.QDDocStudio && window.QDDocStudio.ws().brand;
      const defSigner = w.signer || (wsBrand && wsBrand.signatoryName) || '';
      return `<div class="lai-sign-pad-box" data-sign-widget="${idx}">
        <div class="lai-sign-pad-head">
          <span>Draw your signature below</span>
          <div class="lai-sign-inks" role="group" aria-label="Signature ink colour">
            ${[['#14315c', 'Navy'], ['#161605', 'Black'], ['#0f766e', 'Teal']].map(([col, lbl]) => `
              <button type="button" class="lai-sign-ink ${(w.ink || '#14315c') === col ? 'is-on' : ''}" data-lai-sign-ink="${col}" data-msg-idx="${idx}" style="background:${col}" title="${lbl}" aria-label="${lbl} ink"></button>`).join('')}
          </div>
        </div>
        <canvas class="lai-sign-canvas" data-lai-sign-canvas="${idx}" height="144"></canvas>
        <div class="lai-sign-pad-meta">
          <input type="text" class="lai-sign-name" data-lai-sign-name="${idx}" value="${escHtml(defSigner)}" placeholder="Signer name (e.g. Ananya Rao)" aria-label="Signer name" />
          <div class="lai-sign-pad-btns">
            <button type="button" class="btn mini ghost" data-lai-sign-clear="${idx}">Clear</button>
            ${savedSig && savedSig.image ? `<button type="button" class="btn mini" data-lai-sign-saved="${idx}">Use saved</button>` : ''}
            <button type="button" class="btn mini primary" data-lai-sign-apply="${idx}">Apply signature</button>
            <button type="button" class="btn mini ghost" data-lai-sign-cancel="${idx}">Cancel</button>
          </div>
        </div>
      </div>`;
    }

    if (w.kind === 'text-edit') {
      if (w.done) {
        return `<div class="lai-widget-done">${icoSvg('check', '✓')} <span>Updated document header &amp; body content.</span>
          <button type="button" class="btn mini ghost" data-lai-doc-act="open-preview">View preview</button>
          <button type="button" class="btn mini ghost" data-lai-doc-act="edit-text">Edit again</button>
        </div>`;
      }
      return `<div class="lai-text-edit-box" data-text-edit-widget="${idx}">
        <label class="lai-te-field">
          <span>${escHtml(w.headerLabel || 'Header / Subject')}</span>
          <input type="text" data-lai-te-header="${idx}" value="${escHtml(w.headerVal || '')}" placeholder="Document title or subject…" />
        </label>
        <label class="lai-te-field">
          <span>${escHtml(w.bodyLabel || 'Body text')}</span>
          <textarea rows="5" data-lai-te-body="${idx}" placeholder="Edit body text or invoice notes…">${escHtml(w.bodyVal || '')}</textarea>
        </label>
        <div class="lai-widget-chips">
          <button type="button" class="btn mini primary" data-lai-te-save="${idx}">Save changes</button>
          <button type="button" class="btn mini" data-lai-doc-act="open-sidebar" data-lai-doc-val="details">Open full form sidebar</button>
          <button type="button" class="btn mini ghost" data-lai-te-cancel="${idx}">Cancel</button>
        </div>
      </div>`;
    }

    if (w.kind === 'subtool') {
      return `<div class="lai-widget-chips">
        <a class="btn mini primary" href="${escHtml(w.href || '#/services')}">${escHtml(w.btnLabel || 'Open tool')} →</a>
        ${w.secondaryHref ? `<a class="btn mini" href="${escHtml(w.secondaryHref)}">${escHtml(w.secondaryLabel || 'Open')}</a>` : ''}
      </div>`;
    }

    if (w.kind === 'first-time-setup') {
      const aiNow = getState();
      const chosenId = w.modelId || laiState.modelId;
      const chosenMod = laiModelDef(chosenId);
      const chosenCheck = evaluateModelForDevice(chosenMod);
      const busy = !!w.downloading && !aiNow.ready;
      const pct = Number(aiNow.progress || 0);
      return `<div class="lai-setup-box" data-setup-widget="${idx}">
        <div class="lai-setup-head">
          <b>First-time offline AI setup</b>
          <span>Device: ${escHtml(deviceSummaryText())} · Zero uploads</span>
        </div>
        ${busy ? `
          <div class="lai-setup-prog-row">
            <span data-lai-setup-stage>${escHtml(aiNow.stage || 'Preparing model…')}</span>
            <b data-lai-setup-pct>${pct}%</b>
          </div>
          <div class="lai-progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
            <div class="lai-progress-fill" data-lai-setup-bar style="width:${Math.max(4, pct)}%"></div>
          </div>
          <div class="lai-widget-chips">
            <button type="button" class="btn mini ghost" data-lai-setup-cancel="${idx}">Cancel</button>
          </div>
        ` : `
          <div class="lai-setup-models">
            ${LAI_MODELS.map((mod) => {
              const ev = evaluateModelForDevice(mod);
              const catLabel = mod.category === 'advanced' ? 'Advanced' : mod.category === 'standard' ? 'Standard' : 'Lite';
              return `
              <button type="button" class="lai-setup-mod ${mod.id === chosenId ? 'is-on' : ''} is-${ev.level}" data-lai-setup-pick="${escHtml(mod.id)}" data-msg-idx="${idx}">
                <b>${escHtml(mod.label)}</b>
                <small>${escHtml(catLabel)} · ${escHtml(mod.size)} · ${escHtml(mod.intendedUse || mod.note)}</small>
                <span class="lai-setup-tag is-${ev.level}">${escHtml(ev.tag)}</span>
              </button>`;
            }).join('')}
          </div>
          ${chosenCheck.level !== 'ok' ? `<div class="lai-device-note ${chosenCheck.level === 'blocked' ? 'is-bad' : 'is-warn'}">
            <span>${escHtml(chosenCheck.reason)}</span>
            <button type="button" class="btn mini" data-lai-setup-pick="${escHtml(LAI_DEFAULT_MODEL)}" data-msg-idx="${idx}">Use Qwen3 0.6B</button>
          </div>` : ''}
          <div class="lai-widget-chips">
            <button type="button" class="btn mini primary" data-lai-setup-start="${idx}" ${chosenCheck.level === 'blocked' ? 'disabled title="Blocked on this device"' : ''}>${chosenCheck.level === 'warn' && laiState.confirmedWarnModelId !== chosenMod.id ? 'Download anyway' : 'Download once & answer'}</button>
            <button type="button" class="btn mini" data-lai-setup-doc="invoice">Create an invoice instead</button>
            <button type="button" class="btn mini ghost" data-lai-setup-cancel="${idx}">Dismiss</button>
          </div>
        `}
      </div>`;
    }

    void page;
    return '';
  }

  /* ---------------- Client-side live web lookup (keyless, zero-server) ---------------- */
  function laiPrivacyMode() {
    try {
      const h = window.QuikHarness;
      if (h && h.privacy && typeof h.privacy.get === 'function') return h.privacy.get();
    } catch (err) { /* ignore */ }
    return 'local-first';
  }

  /** Air-gapped privacy mode always forces web lookup Off. */
  function laiWebModeEffective() {
    if (laiPrivacyMode() === 'air-gapped') return 'off';
    return ['auto', 'on', 'off'].includes(laiState.webMode) ? laiState.webMode : 'auto';
  }

  function laiWebPillHtml() {
    const air = laiPrivacyMode() === 'air-gapped';
    const mode = laiWebModeEffective();
    const label = mode === 'on' ? 'On' : mode === 'off' ? 'Off' : 'Auto';
    const titles = {
      auto: 'Web: Auto — fetch live web data when the question needs it. Sends only the short search query.',
      on: 'Web: On — always check live web data for questions. Sends only the short search query.',
      off: 'Web: Off — answer from the local model only. No internet requests.',
    };
    const title = air ? 'Web: Off (forced) — Privacy Mode is Air-gapped. No internet requests.' : titles[mode];
    return `<button class="btn mini ghost lai-web-pill" type="button" data-lai="web-toggle" data-web-mode="${mode}" ${air ? 'disabled' : ''} aria-label="Web lookup: ${label}. Click to change." title="${escHtml(title)}">${icoSvg('globe', '')}<span class="lai-web-dot" data-mode="${mode}" aria-hidden="true"></span><span class="lai-btn-text">Web: ${label}</span></button>`;
  }

  function renderWebExtrasHtml(msg) {
    if (!msg || msg.streaming) return '';
    const note = msg.webNote ? `<div class="lai-web-note" role="note">${escHtml(msg.webNote)}</div>` : '';
    const list = Array.isArray(msg.sources) ? msg.sources : [];
    if (!list.length) return note;
    const chips = list.map((s, i) => {
      const url = /^https?:\/\//i.test(String((s && s.url) || '')) ? String(s.url) : '';
      if (!url) return '';
      const n = Number(s.index) || i + 1;
      let domain = String((s && s.domain) || '');
      if (!domain) { try { domain = new URL(url).hostname.replace(/^www\./, ''); } catch (err) { domain = url; } }
      const title = String((s && s.title) || domain || url);
      return `<a class="lai-web-source" href="${escHtml(url)}" target="_blank" rel="noopener noreferrer" title="${escHtml(title)}"><span class="lai-web-source-n">[${n}]</span><span class="lai-web-source-d">${escHtml(domain)}</span></a>`;
    }).join('');
    if (!chips) return note;
    return `${note}<div class="lai-web-sources" aria-label="Live web sources"><span class="lai-web-sources-label">Live sources</span>${chips}</div>`;
  }

  function renderMessageBubbleHtml(msg, idx, mod) {
    const isEditing = laiState.editingIdx === idx;
    if (msg.role === 'user') {
      return `<div class="lai-msg is-user" data-lai-msg-idx="${idx}">
        <div class="lai-bubble is-user ${isEditing ? 'is-editing' : ''}">
          <div class="lai-msg-meta">
            <span class="lai-msg-role">You</span>
            <div class="lai-msg-hover-actions">
              <button type="button" class="lai-icon-btn" data-lai-copy="${idx}" title="Copy message" aria-label="Copy message">${icoSvg('copy', 'Copy')}</button>
              <button type="button" class="lai-icon-btn" data-lai-edit="${idx}" title="Edit message" aria-label="Edit message">${icoSvg('edit', 'Edit')}</button>
            </div>
          </div>
          ${Array.isArray(msg.attachments) && msg.attachments.length ? renderAttachThumbsHtml(msg.attachments, { removable: false }) : ''}
          ${isEditing ? `<div class="lai-inline-editor">
            <textarea class="lai-inline-textarea" rows="3" data-lai-edit-input aria-label="Edit your message">${escHtml(laiState.editPromptDraft)}</textarea>
            ${msg.context || laiState.editContextDraft ? `<textarea class="lai-inline-textarea is-ctx" rows="2" data-lai-edit-ctx placeholder="Attached context…" aria-label="Edit attached context">${escHtml(laiState.editContextDraft)}</textarea>` : ''}
            <div class="lai-inline-edit-btns">
              <button type="button" class="btn mini primary" data-lai="save-edit-resend">Save &amp; resend</button>
              <button type="button" class="btn mini" data-lai="save-edit">Save</button>
              <button type="button" class="btn mini ghost" data-lai="cancel-edit">Cancel</button>
            </div>
          </div>` : `<p>${escHtml(msg.prompt || msg.context)}</p>
            ${msg.context && msg.prompt ? `<details class="lai-msg-ctx"><summary>Attached context (${msg.context.length} chars)</summary><pre>${escHtml(msg.context)}</pre></details>` : ''}`}
        </div>
      </div>`;
    }

    const canApplyAiText = !msg.streaming && !msg.widget && !msg.noApply && msg.text && laiState.docSession && laiState.docSession.active;
    const replyActions = !msg.streaming ? `<div class="lai-msg-actions" role="group" aria-label="Reply actions">
      <button type="button" class="lai-action-btn" data-lai-copy="${idx}" title="Copy reply" aria-label="Copy reply">${icoSvg('copy', 'Copy')}<span>Copy</span></button>
      ${!msg.widget ? `<button type="button" class="lai-action-btn" data-lai-regen="${idx}" title="Regenerate reply" aria-label="Regenerate reply">${icoSvg('rotate', 'Retry')}<span>Regenerate</span></button>` : ''}
      ${!msg.widget ? `<button type="button" class="lai-action-btn" data-lai-edit="${idx}" title="Edit reply" aria-label="Edit reply">${icoSvg('edit', 'Edit')}<span>Edit</span></button>` : ''}
      ${msg.text ? `<button type="button" class="lai-action-btn" data-lai-save="${idx}" title="Download reply" aria-label="Download reply">${icoSvg('download', 'Save')}<span>Save</span></button>` : ''}
    </div>` : '';
    return `<div class="lai-msg is-assistant" data-lai-msg-idx="${idx}">
      <span class="lai-msg-avatar" aria-hidden="true">${pipHtml('lai-msg-pip')}</span>
      <div class="lai-bubble is-assistant ${isEditing ? 'is-editing' : ''}">
        <div class="lai-msg-meta">
          <b>${escHtml(msg.modelLabel || mod.label)}</b>
          ${msg.streaming ? '<span class="lai-msg-writing">Writing…</span>' : ''}
        </div>
        ${isEditing ? `<div class="lai-inline-editor">
          <textarea class="lai-inline-textarea" rows="5" data-lai-edit-input aria-label="Edit reply">${escHtml(laiState.editPromptDraft)}</textarea>
          <div class="lai-inline-edit-btns">
            <button type="button" class="btn mini primary" data-lai="save-edit">Save</button>
            <button type="button" class="btn mini ghost" data-lai="cancel-edit">Cancel</button>
          </div>
        </div>` : `${chatExtrasHtml(msg, idx)}<div class="lai-msg-text ${msg.streaming ? 'is-writing' : ''}" data-lai-msg-text="${idx}">${formatChatHtml(msg.text || (msg.streaming ? '' : '…'), !!msg.streaming, msg)}</div>${renderWebExtrasHtml(msg)}${renderChatWidgetHtml(msg, idx)}${canApplyAiText ? `<div class="lai-widget-chips"><button type="button" class="btn mini" data-lai-apply-doc="${idx}">${icoSvg('check', '✓')} Apply to ${escHtml(laiState.docSession.label)}</button></div>` : ''}${replyActions}`}
      </div>
    </div>`;
  }

  function splitThinkingAndAnswer(raw, isStreaming) {
    let text = String(raw || '').replace(/\r\n?/g, '\n');
    const thoughts = [];

    // 1. Extract closed <think>...</think> blocks
    text = text.replace(/<think>([\s\S]*?)<\/think>/gi, (_, inner) => {
      const cleaned = String(inner || '').trim();
      if (cleaned) thoughts.push(cleaned);
      return '\n';
    });

    // 2. Extract unclosed <think>... at the end while streaming
    text = text.replace(/<think>([\s\S]*)$/i, (_, inner) => {
      const cleaned = String(inner || '').trim();
      if (cleaned) thoughts.push(cleaned);
      return '';
    });

    // 3. Strip leaked internal/prompt tags (<final_answer>, <answer>, <untrusted_web_results...>)
    text = text
      .replace(/<\/?(?:final_answer|answer|think)\b[^>]*>/gi, '')
      .replace(/<untrusted_web_results\b[^>]*>[\s\S]*?(?:<\/untrusted_web_results>|$)/gi, '')
      .replace(/<\/?untrusted_web_results\b[^>]*>/gi, '');

    // 4. Separate meta-reasoning self-talk lines ("Alright, ...", "Wait, ...", "Okay...", "Hmm...") into inline thought
    const metaRe = /^(?:alright[,.\s]|wait[,.\s]|okay[,.\s]|hmm[,.\s]|let me think\b|now focus on\b|now i'?m confident\b|i think (?:i can|so)\b|but wait\b|so let'?s confirm\b)/i;
    const lines = text.split('\n');
    const kept = [];
    for (const line of lines) {
      const tr = line.trim();
      if (tr && metaRe.test(tr) && !tr.includes('|')) {
        thoughts.push(tr);
      } else {
        kept.push(line);
      }
    }

    const answer = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const thoughtLines = thoughts
      .join('\n')
      .split('\n')
      .map((l) => l.trim().replace(/\s+/g, ' '))
      .filter(Boolean);
    const fullThought = thoughtLines.join('\n');
    const latestThought = thoughtLines.length ? thoughtLines[thoughtLines.length - 1] : '';

    return {
      latestThought,
      fullThought,
      answer,
      showInlineThought: Boolean(latestThought),
    };
  }

  function inlineChatMd(escaped) {
    return escaped
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^\n*](?:[\s\S]*?[^\n*])?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^\n*]+)\*/g, '<em>$1</em>')
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  }

  function formatChatHtml(raw, isStreaming, msgMeta) {
    const parsed = splitThinkingAndAnswer(raw, Boolean(isStreaming));
    const activityLines = [];
    if (msgMeta && Array.isArray(msgMeta.activity)) {
      for (const st of msgMeta.activity) {
        if (!st) continue;
        const line = [st.label || st.tool, st.summary].filter(Boolean).join(' → ').trim();
        if (line) activityLines.push(line);
      }
    }
    if (msgMeta && msgMeta.webStatus) {
      activityLines.push(String(msgMeta.webStatus).trim());
    }
    const mergedThoughts = activityLines.concat(
      parsed.fullThought ? parsed.fullThought.split('\n').filter(Boolean) : [],
    );
    const latestMerged = mergedThoughts.length ? mergedThoughts[mergedThoughts.length - 1] : '';
    const hasMergedBlock = Boolean(latestMerged);
    const thinkLabel = isStreaming ? 'Thinking' : 'Thought';
    const thinkHtml = hasMergedBlock
      ? `<details class="lai-think-details">
          <summary class="lai-think-inline" title="${escHtml(latestMerged)}">
            ${isStreaming ? '<span class="lai-think-dot" aria-hidden="true"></span>' : ''}
            <span class="lai-think-label">${thinkLabel}</span>
            <span class="lai-think-line">${escHtml(latestMerged)}</span>
            <span class="lai-think-chev" aria-hidden="true">${icoSvg('chevron', '⌄')}</span>
          </summary>
          <div class="lai-think-body">${escHtml(mergedThoughts.join('\n'))}</div>
        </details>`
      : '';

    const answerRaw = parsed.answer;
    if (!answerRaw) {
      return thinkHtml || (isStreaming ? '<span class="lai-think-inline"><span class="lai-think-dot" aria-hidden="true"></span><span class="lai-think-label">Thinking…</span></span>' : '');
    }

    const codeBlocks = [];
    let s = escHtml(answerRaw);
    s = s.replace(/```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g, (m, lang, code) => {
      const idx = codeBlocks.length;
      const label = escHtml(lang || 'code');
      const clean = code.replace(/\n$/, '');
      codeBlocks.push(`<div class="lai-code"><div class="lai-code-head"><span class="lai-code-lang">${label}</span><button type="button" class="lai-code-copy" data-lai-code-copy>Copy</button></div><pre><code>${clean}</code></pre></div>`);
      return `\u0000CODE${idx}\u0000`;
    });

    // Render Markdown tables cleanly
    const blocks = [];
    const lines = s.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const cur = lines[i].trim();
      if (cur.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
        const splitRow = (row) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => inlineChatMd(c.trim()));
        const headers = splitRow(cur);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim().includes('|') && !lines[i].trim().startsWith('#')) {
          rows.push(splitRow(lines[i]));
          i += 1;
        }
        i -= 1;
        blocks.push(
          `<div class="lai-table-wrap"><table class="lai-table"><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`,
        );
        continue;
      }
      if (/^#{1,4}\s+(.+)$/.test(cur)) {
        blocks.push(`<strong class="lai-h">${inlineChatMd(cur.replace(/^#{1,4}\s+/, ''))}</strong>`);
      } else if (/^[-*]\s+(.+)$/.test(cur)) {
        blocks.push(`<div class="lai-li-row"><span class="lai-li">•</span><span>${inlineChatMd(cur.replace(/^[-*]\s+/, ''))}</span></div>`);
      } else if (/^\d+\.\s+(.+)$/.test(cur)) {
        const numMatch = /^(\d+\.)\s+(.+)$/.exec(cur);
        blocks.push(`<div class="lai-li-row"><span class="lai-li">${numMatch[1]}</span><span>${inlineChatMd(numMatch[2])}</span></div>`);
      } else if (/^&gt;\s*(.+)$/.test(cur)) {
        blocks.push(`<blockquote class="lai-quote">${inlineChatMd(cur.replace(/^&gt;\s*/, ''))}</blockquote>`);
      } else if (cur.startsWith('\u0000CODE')) {
        blocks.push(cur);
      } else if (cur) {
        blocks.push(`<p class="lai-p">${inlineChatMd(cur)}</p>`);
      }
    }

    let out = blocks.join('');
    out = out.replace(/\u0000CODE(\d+)\u0000/g, (m, i) => codeBlocks[Number(i)] || '');
    return `${thinkHtml}${out}`;
  }

  /* ============================================================
     Superpower Document Chat Controller & Sidebar Studio
     ============================================================ */
  function dsBridge() { return window.QDDocStudio || null; }

  function dsResolveRecord() {
    const sess = laiState.docSession;
    if (!sess || !sess.active) return null;
    if (sess.engine === 'emailsig' && window.EmailSigUI) {
      return { engine: 'emailsig', sig: window.EmailSigUI.get() };
    }
    if (sess.engine === 'invoice' && window.InvoiceEngine) {
      const st = InvoiceEngine.load();
      const inv = InvoiceEngine.invoiceById(st, sess.id);
      if (!inv) return null;
      return { engine: 'invoice', inv, st };
    }
    const b = dsBridge();
    const doc = b ? b.getDoc(sess.id) : null;
    if (!doc) return null;
    return { engine: 'doc', doc };
  }

  function dsOpenPreviewModal(recOpt) {
    const rec = recOpt || dsResolveRecord();
    const b = dsBridge();
    if (!rec || !b) return;
    if (rec.engine === 'emailsig' && typeof b.openEmailSigPreview === 'function') {
      b.openEmailSigPreview(rec.sig);
    } else if (rec.engine === 'invoice' && typeof b.openInvoicePreview === 'function') {
      b.openInvoicePreview(rec.inv, rec.st);
    } else if (rec.doc && typeof b.openPdfExport === 'function') {
      b.openPdfExport(rec.doc);
    }
  }

  function dsOpenSidebar(panel) {
    if (!laiState.docSession) return;
    if (panel === 'preview') {
      dsOpenPreviewModal();
      return;
    }
    laiState.docSession.sidebarPanel = panel || 'templates';
    if (window.QDRightSidebar && typeof window.QDRightSidebar.setMode === 'function') {
      window.QDRightSidebar.setMode('doc-studio');
    } else {
      const host = $('#docsSidebar');
      if (host) { dsRenderSidebar(host); document.body.classList.add('docs-sidebar-open', 'doc-studio-sidebar'); host.setAttribute('aria-hidden', 'false'); }
    }
  }

  function openDocumentInSidebar(id) {
    const b = dsBridge();
    const doc = b && typeof b.getDoc === 'function' ? b.getDoc(id) : null;
    if (!doc) return false;
    const ws = b.ws ? b.ws() : null;
    if (ws) ws.activeDocId = doc.id;
    if (typeof b.save === 'function') b.save();
    laiState.docSession = dsEnsureSessionExtras({
      active: true, engine: 'doc', id: doc.id, type: doc.type, label: b.docTitle ? b.docTitle(doc) : 'Document',
      sidebarPanel: 'details', step: 'edit',
      completed: { templates: true, branding: true, details: false, signed: false, stamped: false },
    });
    document.body.dataset.studioKind = 'doc';
    if (window.QDRightSidebar && typeof window.QDRightSidebar.setMode === 'function') {
      window.QDRightSidebar.setMode('doc-studio');
    } else {
      const host = $('#docsSidebar');
      if (host) { dsRenderSidebar(host); document.body.classList.add('docs-sidebar-open', 'doc-studio-sidebar'); host.setAttribute('aria-hidden', 'false'); }
    }
    dsSetMascot('waiting_for_user');
    return true;
  }

  function onDocumentDeleted(id) {
    const sess = laiState.docSession;
    if (sess && sess.active && sess.engine === 'doc' && sess.id === id) {
      laiState.docSession = null;
      if (window.QDRightSidebar && typeof window.QDRightSidebar.getMode === 'function' && window.QDRightSidebar.getMode() === 'doc-studio') {
        window.QDRightSidebar.setMode('none');
      }
    }
  }

  function dsCloseSidebar() {
    if (laiState.docSession) laiState.docSession.sidebarPanel = '';
    if (window.QDRightSidebar && typeof window.QDRightSidebar.getMode === 'function') {
      if (window.QDRightSidebar.getMode() === 'doc-studio') window.QDRightSidebar.setMode('none');
    } else {
      document.body.classList.remove('docs-sidebar-open', 'doc-studio-sidebar');
      const host = $('#docsSidebar');
      if (host) host.setAttribute('aria-hidden', 'true');
    }
    try {
      const sheetOpen = qhSheets && qhSheets() && qhSheets().session && qhSheets().session.hasActive();
      if (!sheetOpen && !laiState.running) dsSetMascot('idle');
    } catch (err) { /* ignore */ }
    const page = activeChatHost();
    if (page && !laiState.running && laiState.editingIdx < 0 && !page.querySelector('.lai-sign-pad-box, .lai-text-edit-box')) {
      renderLocalAiPage(page);
    }
  }

  function dsRefreshPreviewIfOpen() {
    /* Document preview lives in the Save document modal rather than the sidebar. */
  }

  function dsPostAssistant(text, opts) {
    const o = opts || {};
    const msg = {
      role: 'assistant',
      modelLabel: o.label || 'QuikTools Studio',
      text: text || '',
      streaming: false,
      widget: o.widget || null,
      isPreviewAck: !!o.isPreviewAck,
      noApply: !!o.noApply,
      at: new Date().toISOString(),
    };
    laiState.messages.push(msg);
    const page = activeChatHost();
    if (page) renderLocalAiPage(page);
    persistChatState();
    return laiState.messages.length - 1;
  }

  function dsRecordTitle() {
    const rec = dsResolveRecord();
    if (!rec) return laiState.docSession ? laiState.docSession.label : 'Document';
    if (rec.engine === 'emailsig') return `Email Signature${rec.sig && rec.sig.name ? ' · ' + rec.sig.name : ''}`;
    if (rec.engine === 'invoice') return `${rec.inv.kind === 'bill' ? 'Bill' : 'Invoice'} · ${rec.inv.number || 'Draft'}`;
    const b = dsBridge();
    return b ? b.docTitle(rec.doc) : 'Document';
  }

  /* ============================================================
     Universal Document Engine + Spreadsheet Studio + Mascot glue
     ============================================================ */
  function qh() { return window.QuikHarness || null; }
  function qhDocs() { const h = qh(); return h && h.documents ? h.documents : null; }
  function qhSheets() { const h = qh(); return h && h.spreadsheets ? h.spreadsheets : null; }
  function qhDocgen() { const h = qh(); return h && h.docgen ? h.docgen : null; }

  function dgOpenHost(host) {
    if (window.QDRightSidebar && typeof window.QDRightSidebar.setMode === 'function') {
      window.QDRightSidebar.setMode('doc-studio');
    }
    host = host || $('#docsSidebar');
    if (host) {
      dsRenderSidebar(host);
      document.body.classList.add('docs-sidebar-open', 'doc-studio-sidebar');
      host.setAttribute('aria-hidden', 'false');
    }
  }

  function dgCloseHost(host) {
    if (window.QDRightSidebar && typeof window.QDRightSidebar.getMode === 'function') {
      if (window.QDRightSidebar.getMode() === 'doc-studio') window.QDRightSidebar.setMode('none');
    }
    document.body.classList.remove('docs-sidebar-open', 'doc-studio-sidebar');
    host = host || $('#docsSidebar');
    if (host) host.setAttribute('aria-hidden', 'true');
  }

  function bindDocgenSidebarEvents(host) {
    if (!host || host.dataset.dgBound) return;
    host.dataset.dgBound = '1';
    host.addEventListener('click', (e) => {
      const dg = qhDocgen();
      if (!dg || !dg.session || !dg.session.hasActive()) return;
      const t = e.target;
      if (!t || !t.closest) return;
      const sess = dg.session;
      const snap = sess.getSnapshot();
      const rerender = () => dsRenderSidebar(host);
      const tab = t.closest('[data-dg-tab]');
      if (tab) { laiState.docgenPanel = tab.dataset.dgTab || 'preview'; rerender(); return; }
      const actEl = t.closest('[data-dg-act]');
      if (actEl) {
        const act = actEl.dataset.dgAct;
        if (act === 'undo') { if (!sess.undo() && typeof toast === 'function') toast('Nothing to undo yet.'); return; }
        if (act === 'redo') { if (!sess.redo() && typeof toast === 'function') toast('Nothing to redo yet.'); return; }
        if (act === 'close') { sess.close(); dgCloseHost(host); return; }
      }
      const expBtn = t.closest('[data-dg-export]');
      if (expBtn) {
        laiState.docgenMessage = '';
        try {
          const res = dg.exportActive(expBtn.dataset.dgExport);
          if (!res || !res.ok || !res.artifact) {
            laiState.docgenMessage = (res && res.error) || 'The export could not be generated.';
            laiState.docgenMessageKind = 'bad';
            rerender();
            return;
          }
          const h = qh();
          if (h && h.ui && typeof h.ui.registerArtifacts === 'function') h.ui.registerArtifacts([res.artifact]);
          if (h && h.ui && typeof h.ui.downloadArtifactById === 'function') h.ui.downloadArtifactById(res.artifact.id);
          laiState.docgenMessage = res.warnings && res.warnings.length
            ? `Exported ${res.artifact.downloadName}. ${res.warnings.length} warning(s): ${res.warnings.slice(0, 2).map((w) => w.code).join(', ')}.`
            : `Exported ${res.artifact.downloadName}.`;
          laiState.docgenMessageKind = res.warnings && res.warnings.length ? 'ok' : 'ok';
        } catch (err) {
          laiState.docgenMessage = 'The export failed: ' + String((err && err.message) || err);
          laiState.docgenMessageKind = 'bad';
        }
        rerender();
        return;
      }
      const themeBtn = t.closest('[data-dg-theme-pick]');
      if (themeBtn) {
        const r = sess.dispatch({ operation: 'OP_SET_THEME', payload: { themeId: themeBtn.dataset.dgThemePick }, source: 'user' });
        laiState.docgenMessage = r && r.status !== 'REJECTED' ? 'Theme updated. Layout re-checked.' : ((r && r.issues && r.issues[0] && r.issues[0].hint) || 'Could not change the theme.');
        laiState.docgenMessageKind = r && r.status !== 'REJECTED' ? 'ok' : 'bad';
        rerender();
        return;
      }
      const densBtn = t.closest('[data-dg-density]');
      if (densBtn) {
        const r = sess.dispatch({ operation: 'OP_SET_DENSITY', payload: { density: densBtn.dataset.dgDensity }, source: 'user' });
        laiState.docgenMessage = r && r.status !== 'REJECTED' ? 'Density updated.' : 'Could not change density.';
        laiState.docgenMessageKind = r && r.status !== 'REJECTED' ? 'ok' : 'bad';
        rerender();
        return;
      }
      const lockBlockBtn = t.closest('[data-dg-lock-block]');
      if (lockBlockBtn && snap.kind === 'document' && snap.document) {
        const b = snap.document.blocksById[lockBlockBtn.dataset.dgLockBlock];
        if (b) {
          sess.dispatch({ operation: 'OP_LOCK_BLOCK', targetId: b.id, payload: { locked: !b.locked }, source: 'user' });
          laiState.docgenMessage = b.locked ? 'Block unlocked.' : 'Block locked. AI edits will be rejected until you unlock it.';
          laiState.docgenMessageKind = 'ok';
          rerender();
        }
        return;
      }
      const resetBlockBtn = t.closest('[data-dg-reset-block]');
      if (resetBlockBtn) {
        const r = sess.dispatch({ operation: 'OP_RESET_BLOCK_OVERRIDE', targetId: resetBlockBtn.dataset.dgResetBlock, payload: {}, source: 'user' });
        laiState.docgenMessage = r && r.status !== 'REJECTED' ? 'Manual override reset.' : 'Could not reset the override.';
        laiState.docgenMessageKind = r && r.status !== 'REJECTED' ? 'ok' : 'bad';
        rerender();
        return;
      }
      const lockZoneBtn = t.closest('[data-dg-lock-zone]');
      if (lockZoneBtn && snap.kind === 'deck' && snap.deck) {
        const sl = snap.deck.slidesById[lockZoneBtn.dataset.dgLockZone];
        const zid = lockZoneBtn.dataset.dgZone;
        if (sl && zid) {
          const z = sl.zones[zid];
          sess.dispatch({ operation: 'OP_LOCK_ZONE', targetId: sl.id, payload: { zoneId: zid, locked: !(z && z.locked) }, source: 'user' });
          laiState.docgenMessage = z && z.locked ? 'Zone unlocked.' : 'Zone locked. AI edits will be rejected until you unlock it.';
          laiState.docgenMessageKind = 'ok';
          rerender();
        }
        return;
      }
    });
  }
  function qhMascot() { const h = qh(); return h && h.mascot ? h.mascot : null; }
  function qhIntent() { const h = qh(); return h && h.intent ? h.intent : null; }
  function dsSetMascot(state, opts) {
    const m = qhMascot();
    if (!m) return;
    const fn = m.setState || m.setMascotState;
    if (typeof fn === 'function') fn(state, opts || {});
  }
  function dsPulseMascot(state) {
    const m = qhMascot();
    if (!m) return;
    const fn = m.pulse || m.pulseMascotState || m.setState || m.setMascotState;
    if (typeof fn === 'function') fn(state, {});
  }
  function dsSyncMascot() {
    const m = qhMascot();
    if (!m) return;
    const fn = m.sync || m.syncMascotHosts;
    if (typeof fn === 'function') fn();
  }

  function dsEnsureSessionExtras(sess) {
    if (!sess) return null;
    if (!Array.isArray(sess.touched)) sess.touched = [];
    if (!Array.isArray(sess.aiFilled)) sess.aiFilled = [];
    if (!Array.isArray(sess.conflicts)) sess.conflicts = [];
    if (!sess.undo) {
      const docs = qhDocs();
      if (docs && typeof docs.UndoStack === 'function') {
        try { sess.undo = new docs.UndoStack(10); } catch (err) { sess.undo = null; }
      }
    }
    return sess;
  }

  function dsCanonicalCtx() {
    const rec = dsResolveRecord();
    const b = dsBridge();
    const ws = b ? b.ws() : null;
    const brand = (ws && ws.brand) || {};
    let person = {};
    try {
      if (rec && rec.engine === 'doc' && ws) {
        const team = ws.team || [];
        person = team.find((p) => p.id === rec.doc.employeeId) || team[0] || {};
      } else if (rec && rec.engine === 'invoice' && rec.st) {
        person = InvoiceEngine.customerById(rec.st, rec.inv.customerId) || {};
      }
    } catch (err) { person = {}; }
    return { brand, person };
  }

  function dsBrandKeyToBp(brandKey) {
    const map = {
      name: 'issuer.name', legalName: 'issuer.legalName', address: 'issuer.address', city: 'issuer.city',
      email: 'issuer.email', phone: 'issuer.phone', website: 'issuer.website', gstin: 'issuer.gstin',
      pan: 'issuer.pan', cin: 'issuer.cin', signatoryName: 'issuer.signatory', signatoryRole: 'issuer.signatoryRole',
    };
    return map[brandKey] || '';
  }

  /** Wraps the active document / invoice in the shared DocumentBlueprint schema. */
  function dsBlueprint() {
    const sess = dsEnsureSessionExtras(laiState.docSession);
    const rec = dsResolveRecord();
    const docs = qhDocs();
    if (!sess || !rec || !docs || rec.engine === 'emailsig') return null;
    const ctx = dsCanonicalCtx();
    let bp = null;
    try {
      if (rec.engine === 'invoice') {
        bp = docs.blueprintFromInvoice(rec.inv, InvoiceEngine.customerById(rec.st, rec.inv.customerId) || null, ctx);
      } else if (rec.doc.type === 'custom' && rec.doc.blueprint) {
        const v = docs.validateDocumentBlueprint(rec.doc.blueprint);
        bp = v.ok ? v.blueprint : docs.buildDocumentBlueprint({
          id: rec.doc.id, docType: 'custom', title: (rec.doc.blueprint && rec.doc.blueprint.title) || rec.doc.subject || 'Custom document',
          fields: (rec.doc.blueprint && rec.doc.blueprint.fields) || [], values: (rec.doc.blueprint && rec.doc.blueprint.values) || {},
          sections: (rec.doc.blueprint && rec.doc.blueprint.sections) || [],
        }, ctx);
      } else {
        const b = dsBridge();
        bp = docs.blueprintFromLegacyDoc(rec.doc, b ? b.findType(rec.doc.type) : null, ctx);
      }
    } catch (err) { bp = null; }
    if (bp) bp.userTouchedFields = Array.from(new Set([].concat(bp.userTouchedFields || [], sess.touched || [])));
    return bp;
  }

  function dsNoteFieldTouched(key) {
    const sess = dsEnsureSessionExtras(laiState.docSession);
    if (!sess || !key) return;
    if (!sess.touched.includes(key)) sess.touched.push(key);
  }

  function dsMissingItems(bp) {
    const docs = qhDocs();
    if (!bp || !docs) return [];
    let out = [];
    try { out = (docs.validateForExport(bp).missing || []).slice(); } catch (err) { out = []; }
    try {
      (docs.missingPlaceholders(bp) || []).forEach((m) => { if (!out.some((x) => x.key === m.key)) out.push(m); });
    } catch (err) { /* ignore */ }
    return out;
  }

  function dsConflictBannerHtml(sess) {
    const list = (sess && sess.conflicts) || [];
    if (!list.length) return '';
    const esc = (x) => escHtml(String(x == null ? '' : x));
    return `<div class="ds-sec ds-conflict-sec">
      <h4>Your edits are protected (${list.length})</h4>
      <p class="ds-hint">You edited ${list.length === 1 ? 'this field' : 'these fields'} in the sidebar. Choose which value to keep.</p>
      ${list.map((c) => `<div class="ds-conflict-row">
        <div class="ds-conflict-info"><b>${esc(c.label || c.key)}</b><small>Yours: ${esc(c.current)} · AI: ${esc(c.proposed)}</small></div>
        <span class="ds-conflict-toggle">
          <button type="button" class="btn mini primary" data-ds-conflict="${esc(c.key)}" data-ds-choice="mine">Keep mine</button>
          <button type="button" class="btn mini" data-ds-conflict="${esc(c.key)}" data-ds-choice="ai">Use AI</button>
        </span>
      </div>`).join('')}
    </div>`;
  }

  /** Details form for a dynamic or custom document blueprint (reuses existing form components). */
  function dsCustomDetailsHtml(doc, bp) {
    const esc = (x) => escHtml(String(x == null ? '' : x));
    const vals = bp.values || {};
    const fields = (bp.fields || []).filter((f) => {
      if (f.tab === 'branding' || f.tab === 'stamp') return false;
      if (f.visibleWhen && f.visibleWhen.fieldId) {
        if (vals[f.visibleWhen.fieldId] !== f.visibleWhen.equals) return false;
      }
      return true;
    });
    const renderField = (f) => {
      const rawVal = vals[f.key] != null ? vals[f.key] : '';
      const val = /\{\{[^}]+\}\}/.test(String(rawVal)) ? '' : rawVal;
      const ph = f.placeholder || f.label;
      const req = f.required ? ' <em class="ds-req">*</em>' : '';
      const label = `<span>${esc(f.label)}${req}</span>`;
      const help = f.helpText ? `<small class="ds-hint">${esc(f.helpText)}</small>` : '';
      if (f.type === 'checkbox') {
        return `<label class="check-pill span2"><input type="checkbox" data-ds-bp-chk="${esc(f.key)}" ${val ? 'checked' : ''} /> <span>${esc(f.label)}</span></label>`;
      }
      if (f.type === 'select' && Array.isArray(f.options)) {
        const optsHtml = f.options.map((o) => {
          const ov = typeof o === 'string' ? o : o.value;
          const ol = typeof o === 'string' ? o : o.label;
          return `<option value="${esc(ov)}" ${String(val) === String(ov) ? 'selected' : ''}>${esc(ol)}</option>`;
        }).join('');
        return `<label class="field">${label}<select data-ds-bp="${esc(f.key)}">${optsHtml}</select>${help}</label>`;
      }
      if (f.type === 'textarea' || f.type === 'table') {
        const rows = Math.min(8, Math.max(2, String(val || '').split('\n').length + 1));
        return `<label class="field span2">${label}<textarea rows="${rows}" data-ds-bp="${esc(f.key)}" placeholder="${esc(ph)}">${esc(val)}</textarea>${help}</label>`;
      }
      const inputType = f.type === 'date' ? 'date' : (f.type === 'number' || f.type === 'currency' ? 'number' : 'text');
      const step = f.type === 'currency' ? ' step="any"' : '';
      return `<label class="field">${label}<input type="${inputType}"${step} data-ds-bp="${esc(f.key)}" value="${esc(val)}" placeholder="${esc(ph)}" />${help}</label>`;
    };

    const groups = new Map();
    fields.forEach((f) => {
      const g = f.group || (bp.mode === 'dynamic' ? 'Document details' : (bp.title || 'Document details'));
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(f);
    });

    const groupsHtml = Array.from(groups.entries()).map(([gName, gFields]) => `
      <div class="ds-sec">
        <h4>${esc(gName)}</h4>
        <div class="grid2">${gFields.map(renderField).join('')}</div>
      </div>`).join('');

    const hasBodyTab = doc && doc.type !== 'payslip' && doc.type !== 'marksheet' && doc.type !== 'cv';
    return `
      ${groupsHtml || `<div class="ds-sec"><h4>${esc(bp.title || 'Custom document')}</h4><p class="ds-hint">Fill the fields above or switch to the Body tab to edit text.</p></div>`}
      <div class="ds-foot-cta">
        <button type="button" class="btn primary block-btn" data-ds-act="${hasBodyTab ? 'goto-body' : 'goto-preview'}">${hasBodyTab ? 'Save details &amp; edit body →' : 'Save &amp; view preview →'}</button>
      </div>`;
  }

  /** Adds data-field-key attributes plus AI filled / user touched ring classes after a sidebar paint. */
  function dsDecorateSidebar(host, bp) {
    const sess = dsEnsureSessionExtras(laiState.docSession);
    if (!host || !sess) return;
    const ai = new Set(sess.aiFilled || []);
    const touched = new Set([].concat(sess.touched || [], (bp && bp.userTouchedFields) || []));
    const mark = (el, key) => {
      if (!el || !key) return;
      if (!el.dataset.fieldKey) el.dataset.fieldKey = key;
      const isAi = ai.has(key);
      el.classList.toggle('ds-field-ai', isAi);
      el.classList.toggle('ds-field-touched', touched.has(key) && !isAi);
      const wrap = el.closest('.field') || el.closest('label');
      if (wrap && wrap !== el) {
        wrap.classList.toggle('ds-field-ai', isAi);
        wrap.classList.toggle('ds-field-touched', touched.has(key) && !isAi);
      }
    };
    host.querySelectorAll('[data-ds-doc]').forEach((el) => mark(el, el.dataset.dsDoc));
    host.querySelectorAll('[data-ds-field]').forEach((el) => mark(el, el.dataset.dsField));
    host.querySelectorAll('[data-ds-person]').forEach((el) => mark(el, 'recipient.' + el.dataset.dsPerson));
    host.querySelectorAll('[data-ds-bp]').forEach((el) => mark(el, el.dataset.dsBp));
    host.querySelectorAll('[data-ds-brand]').forEach((el) => mark(el, dsBrandKeyToBp(el.dataset.dsBrand)));
    if (ai.size) {
      const body = host.querySelector('.ds-body');
      if (body && !body.querySelector('.ds-ai-note')) {
        body.insertAdjacentHTML('afterbegin', `<div class="ds-ai-note">${icoSvg('spark', '')} <span><b>AI filled ${ai.size} field${ai.size === 1 ? '' : 's'}</b> — give ${ai.size === 1 ? 'it' : 'them'} a quick check, then Save &amp; continue.</span></div>`);
      }
    }
  }

  function dsSnapshotRecord() {
    const rec = dsResolveRecord();
    if (!rec) return null;
    try {
      if (rec.engine === 'invoice') return JSON.stringify({ engine: 'invoice', id: rec.inv.id, inv: rec.inv, customers: rec.st.customers || [] });
      if (rec.engine === 'doc') return JSON.stringify({ engine: 'doc', id: rec.doc.id, doc: rec.doc });
    } catch (err) { /* ignore unserializable */ }
    return null;
  }

  function dsPushUndo() {
    const sess = dsEnsureSessionExtras(laiState.docSession);
    if (!sess || !sess.undo) return;
    const snap = dsSnapshotRecord();
    if (snap) sess.undo.push(snap);
  }

  function dsRestoreSnapshot(snapStr) {
    const rec = dsResolveRecord();
    if (!rec || !snapStr) return false;
    try {
      const snap = JSON.parse(snapStr);
      if (snap.engine === 'invoice' && rec.engine === 'invoice') {
        if (!snap.inv || snap.inv.id !== rec.inv.id) return false;
        Object.keys(rec.inv).forEach((k) => { if (!(k in snap.inv)) delete rec.inv[k]; });
        Object.assign(rec.inv, snap.inv);
        if (Array.isArray(snap.customers)) rec.st.customers = snap.customers;
        InvoiceEngine.persist();
        return true;
      }
      if (snap.engine === 'doc' && rec.engine === 'doc') {
        const b = dsBridge();
        if (!b || !snap.doc || snap.doc.id !== rec.doc.id) return false;
        const doc = b.getDoc(rec.doc.id);
        if (!doc) return false;
        Object.keys(doc).forEach((k) => { if (!(k in snap.doc)) delete doc[k]; });
        Object.assign(doc, JSON.parse(JSON.stringify(snap.doc)));
        b.save();
        return true;
      }
    } catch (err) { /* ignore corrupt snapshot */ }
    return false;
  }

  function dsUndoDoc() {
    const sess = dsEnsureSessionExtras(laiState.docSession);
    if (!sess || !sess.undo || !sess.undo.canUndo()) {
      if (typeof toast === 'function') toast('Nothing to undo yet.');
      return false;
    }
    const snap = sess.undo.pop();
    if (!dsRestoreSnapshot(snap)) return false;
    sess.aiFilled = [];
    sess.conflicts = [];
    if (typeof toast === 'function') toast('Undone.');
    const host = $('#docsSidebar');
    if (host) dsRenderSidebar(host);
    dsRefreshPreviewIfOpen();
    return true;
  }

  /** Writes blueprint value changes back to the legacy document / invoice / Branding / People stores. */
  function dsWriteBlueprint(bp, changedKeys) {
    const rec = dsResolveRecord();
    const docs = qhDocs();
    const b = dsBridge();
    if (!rec || !docs) return;
    const keys = (changedKeys || []).slice();
    if (!keys.length) return;
    if (rec.engine === 'invoice') {
      keys.forEach((key) => {
        const f = (bp.fields || []).find((x) => x.key === key);
        if (!f) return;
        const v = bp.values ? bp.values[key] : '';
        const ck = f.canonicalKey || '';
        if (ck.indexOf('invoice.') === 0) { rec.inv[ck.slice(8)] = v; rec.inv.updatedAt = new Date().toISOString(); return; }
        if (ck.indexOf('customer.') === 0) {
          let cust = InvoiceEngine.customerById(rec.st, rec.inv.customerId);
          if (!cust) {
            cust = { id: 'cust_' + Date.now().toString(36), name: '', taxId: '', email: '', phone: '', address: '', city: '', state: '', postal: '' };
            rec.st.customers.push(cust);
            rec.inv.customerId = cust.id;
          }
          cust[ck.slice(9)] = v;
        }
      });
      const up = docs.splitBlueprintUpdates(bp, keys, bp.values || bp.values);
      if (Object.keys(up.brand || {}).length && b) b.applyBrand(up.brand);
      InvoiceEngine.persist();
      return;
    }
    const up = docs.splitBlueprintUpdates(bp, keys, bp.values);
    Object.assign(rec.doc, up.record || {});
    if (up.fields && Object.keys(up.fields).length) rec.doc.fields = Object.assign({}, rec.doc.fields || {}, up.fields);
    if (up.brand && Object.keys(up.brand).length && b) b.applyBrand(up.brand);
    if (up.person && Object.keys(up.person).length && b) {
      const ws = b.ws();
      const team = (ws && ws.team) || [];
      let person = team.find((p) => p.id === rec.doc.employeeId) || team[0];
      if (person) Object.assign(person, up.person);
    }
    rec.doc.updatedAt = new Date().toISOString();
    if (b) b.save();
  }

  /** Zero-token chat -> form auto-fill. Returns true when the message carried field values. */
  function dsTryChatAutofill(text) {
    const sess = dsEnsureSessionExtras(laiState.docSession);
    const rec = dsResolveRecord();
    const docs = qhDocs();
    if (!sess || !rec || !docs || rec.engine === 'emailsig') return false;
    const bp = dsBlueprint();
    if (!bp) return false;
    let ext = null;
    try { ext = docs.extractDocumentPatchFromText(text, bp); } catch (err) { ext = null; }
    if (!ext || !ext.patch) return false;
    dsPushUndo();
    const res = docs.applyDocumentPatch(bp, ext.patch, { force: false });
    const conflicts = res.conflicts || [];
    if (!res.ok || (!res.changedFields.length && !res.changedSections.length && !conflicts.length)) return false;
    const nextBp = res.blueprint;
    if (rec.engine === 'doc' && rec.doc.type === 'custom') {
      const b = dsBridge();
      rec.doc.blueprint = nextBp;
      rec.doc.blueprint.userTouchedFields = Array.from(new Set([].concat(nextBp.userTouchedFields || [], sess.touched || [])));
      rec.doc.subject = nextBp.values.subject || nextBp.title || rec.doc.subject;
      rec.doc.updatedAt = new Date().toISOString();
      if (b) b.save();
    } else {
      dsWriteBlueprint(nextBp, res.changedFields);
    }
    sess.aiFilled = Array.from(new Set([].concat(sess.aiFilled || [], res.changedFields || [])));
    conflicts.forEach((c) => {
      if (!sess.conflicts.some((x) => x.key === c.key)) sess.conflicts.push(c);
    });
    const firstKey = res.changedFields[0] || (conflicts[0] && conflicts[0].key) || '';
    const firstField = firstKey ? bp.fields.find((f) => f.key === firstKey) : null;
    const tab = firstField ? (firstField.tab === 'body' ? 'details' : firstField.tab) : 'details';
    dsOpenSidebar(tab || 'details');
    dsPulseMascot('autofilled_review');
    const bits = [];
    if (res.changedFields.length) bits.push(`${res.changedFields.length} field${res.changedFields.length === 1 ? '' : 's'} filled from chat`);
    if (conflicts.length) bits.push(`${conflicts.length} kept your value (choose below)`);
    dsPostAssistant(`${bits.join(' · ') || 'Fields updated'} in the sidebar — check ${res.changedFields.length === 1 ? 'it' : 'them'} once before saving.`, {
      widget: {
        kind: 'action-chips',
        chips: [
          { label: 'Review in sidebar', act: 'open-sidebar', val: tab || 'details', primary: true, icon: 'sliders' },
          { label: 'Preview & save', act: 'open-preview', icon: 'doc' },
        ],
      },
    });
    return true;
  }

  /** Export validation guard: jumps to the first missing required field instead of exporting blanks. */
  function dsGuardExport() {
    const rec = dsResolveRecord();
    const docs = qhDocs();
    if (!rec || rec.engine !== 'doc' || !docs) return true;
    const bp = dsBlueprint();
    if (!bp) return true;
    let v = null;
    try { v = docs.validateForExport(bp); } catch (err) { return true; }
    const intentApi = qhIntent();
    if (bp.mode === 'dynamic' && intentApi && typeof intentApi.validateDynamicDocument === 'function') {
      try {
        const dv = intentApi.validateDynamicDocument(bp);
        if (dv && dv.unresolvedTokens && dv.unresolvedTokens.length) {
          if (typeof toast === 'function') toast(`Resolve template placeholders (${dv.unresolvedTokens[0]}) before exporting.`, 'bad');
          return false;
        }
      } catch (err) { /* ignore */ }
    }
    if (!v || v.ok) return true;
    const first = v.first || (v.missing && v.missing[0]);
    if (!first) return true;
    if (laiState.docSession) {
      laiState.docSession.sidebarPanel = first.tab === 'branding' ? 'branding' : (first.tab === 'stamp' ? 'stamp' : 'details');
    }
    dsOpenSidebar(laiState.docSession ? laiState.docSession.sidebarPanel : 'details');
    if (typeof toast === 'function') toast(`Add "${first.label}" before exporting.`, 'bad');
    dsSetMascot('waiting_for_user');
    setTimeout(() => {
      const host = document.getElementById('docsSidebar');
      if (!host) return;
      let el = null;
      try { el = host.querySelector(`[data-field-key="${String(first.key).replace(/"/g, '')}"]`); } catch (err) { el = null; }
      if (!el) el = host.querySelector('.ds-body input, .ds-body textarea, .ds-body select');
      if (el) {
        try { el.scrollIntoView({ block: 'center' }); } catch (err) { /* ignore */ }
        el.focus();
        if (el.select) { try { el.select(); } catch (err) { /* ignore */ } }
      }
    }, 70);
    return false;
  }

  function dsPostPostFinishChips() {
    const docs = qhDocs();
    if (!docs || typeof docs.postFinishChips !== 'function') return;
    let chips = [];
    try { chips = docs.postFinishChips(); } catch (err) { chips = []; }
    if (!chips.length) return;
    dsPostAssistant('Saved. What would you like to do next?', { widget: { kind: 'action-chips', chips } });
  }

  function dsFinishCurrentDocument() {
    const rec = dsResolveRecord();
    const title = dsRecordTitle();
    if (rec && rec.engine === 'doc' && rec.doc) laiState.lastFinished = { engine: 'doc', id: rec.doc.id, type: rec.doc.type, title };
    else if (rec && rec.engine === 'invoice' && rec.inv) laiState.lastFinished = { engine: 'invoice', id: rec.inv.id, title };
    dsCloseSidebar();
    laiState.docSession = null;
    document.body.dataset.studioKind = 'doc';
    dsSetMascot('idle');
    const docs = qhDocs();
    let chips = [];
    try { chips = docs ? docs.postFinishChips() : []; } catch (err) { chips = []; }
    dsPostAssistant(`Finished ${title} and saved it to your workspace. What next?`, { widget: { kind: 'action-chips', chips } });
  }

  function dsLastFinishedBlueprint() {
    const b = dsBridge();
    const docs = qhDocs();
    const lf = laiState.lastFinished;
    if (!b || !docs || !lf || lf.engine !== 'doc') return { doc: null, bp: null };
    const doc = b.getDoc(lf.id);
    if (!doc) return { doc: null, bp: null };
    const ws = b.ws();
    const ctx = { brand: (ws && ws.brand) || {}, person: ((ws && ws.team) || [])[0] || {} };
    let bp = null;
    try {
      if (doc.type === 'custom' && doc.blueprint) bp = doc.blueprint;
      else bp = docs.blueprintFromLegacyDoc(doc, b.findType(doc.type), ctx);
    } catch (err) { bp = null; }
    return { doc, bp, ctx };
  }

  function dsDownloadDataUrl(dataUrl, name) {
    try {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = name || 'download';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) { if (typeof toast === 'function') toast('The download could not start.', 'bad'); }
  }

  function openSheetPrintWindow(html) {
    try {
      const w = window.open('', '_blank');
      if (w) {
        w.document.open();
        w.document.write(html);
        w.document.close();
        w.focus();
        setTimeout(() => { try { w.print(); } catch (err) { /* ignore */ } }, 250);
        return;
      }
    } catch (err) { /* fall back to printRoot below */ }
    const root = document.getElementById('printRoot');
    if (root) {
      root.innerHTML = html;
      document.body.classList.add('printing');
      window.print();
      setTimeout(() => { document.body.classList.remove('printing'); root.innerHTML = ''; }, 800);
    }
  }

  async function sheetExportAction(format) {
    const api = qhSheets();
    if (!api || !api.session || !api.session.hasActive()) return;
    const snap = api.session.snapshot();
    const bp = snap.active;
    if (format === 'bulk') {
      const table = api.activeTable(bp);
      if (!table) { if (typeof toast === 'function') toast('The active sheet has no rows to send.', 'bad'); return; }
      try { if (window.QDBulkUI && typeof window.QDBulkUI.openDataset === 'function') window.QDBulkUI.openDataset({ name: table.name, headers: table.headers, rows: table.rows }); } catch (err) { /* ignore */ }
      if (location.hash !== '#/bulk') location.hash = '#/bulk';
      dsPostAssistant(`Sent ${table.rows.length} rows from "${bp.title}" to Create in Bulk. Pick a document template there to generate one document per row.`);
      return;
    }
    let res = null;
    try { res = await api.io.buildSheetExport(bp, format); } catch (err) { res = { ok: false, error: String((err && err.message) || err || 'Export failed.') }; }
    if (!res || !res.ok) { if (typeof toast === 'function') toast((res && res.error) || 'Export failed.', 'bad'); return; }
    if (format === 'pdf') {
      openSheetPrintWindow(res.text || '');
      dsPostAssistant('Opened a print-ready page for "' + bp.title + '". Use Print → Save as PDF.');
      return;
    }
    if (res.dataUrl) dsDownloadDataUrl(res.dataUrl, res.name);
    if (typeof toast === 'function') toast(`Downloaded ${res.name}.`);
    dsPostAssistant(`Exported "${bp.title}" as ${res.name}.`);
  }

  function bindSheetSidebarEvents(host) {
    const apiNow = () => qhSheets();
    const afterChange = () => dsSyncMascot();

    host.addEventListener('keydown', (e) => {
      if (e.target && e.target.id === 'ssFormulaInput' && e.key === 'Enter') {
        e.preventDefault();
        const btn = host.querySelector('[data-ss-act="commit-cell"]');
        if (btn) btn.click();
      }
    });

    host.addEventListener('input', (e) => {
      const el = e.target;
      if (!el || !el.dataset || !el.dataset.ssRowField) return;
      laiState.sheetRowDraft = Object.assign({}, laiState.sheetRowDraft || {}, { [el.dataset.ssRowField]: el.value });
    });

    host.addEventListener('change', (e) => {
      const api = apiNow();
      if (!api || !api.session || !api.session.hasActive()) return;
      if (!host.querySelector('.ss-panel')) return;
      const el = e.target;
      if (!el || !el.dataset) return;
      const sess = api.session;
      const snap = sess.snapshot();
      const bp = snap.active;
      const sheet = api.engine.resolveSheet(bp, bp.activeSheetId);
      const say = (m, kind) => { laiState.sheetMsg = m; laiState.sheetMsgKind = kind || 'ok'; dsRenderSidebar(host); };
      if (el.id === 'ssImportFile' && el.files && el.files[0]) {
        const file = el.files[0];
        laiState.sheetMsg = `Importing ${file.name}…`;
        laiState.sheetMsgKind = 'ok';
        dsRenderSidebar(host);
        void api.importFile(file).then((res) => {
          laiState.sheetSel = null;
          if (res && res.ok) { laiState.sheetMsg = `Imported ${file.name}. Formulas and values were read on this device.`; laiState.sheetMsgKind = 'ok'; }
          else { laiState.sheetMsg = (res && res.error) || 'The file could not be imported.'; laiState.sheetMsgKind = 'bad'; }
          dsRenderSidebar(host);
        });
        return;
      }
      if (el.dataset.ssColHead && sheet) {
        const res = sess.patch({ ops: [{ op: 'rename_column', column: el.dataset.ssColHead, header: el.value }] }, { source: 'user' });
        if (!res.ok) say(res.error || 'Could not rename the column.', 'bad');
        return;
      }
      if (el.dataset.ssColType && sheet) {
        const res = sess.patch({ ops: [{ op: 'format_column', column: el.dataset.ssColType, type: el.value }] }, { source: 'user' });
        if (!res.ok) say(res.error || 'Could not change the column type.', 'bad');
        return;
      }
      if (el.dataset.ssColFormat && sheet) {
        const res = sess.patch({ ops: [{ op: 'format_column', column: el.dataset.ssColFormat, format: el.value }] }, { source: 'user' });
        if (!res.ok) say(res.error || 'Could not set the column format.', 'bad');
        return;
      }
      if (el.dataset.ssColWidth && sheet) {
        const w = Number(el.value);
        if (!Number.isFinite(w)) return;
        const res = sess.patch({ ops: [{ op: 'format_column', column: el.dataset.ssColWidth, width: Math.max(30, Math.min(600, w)) }] }, { source: 'user' });
        if (!res.ok) say(res.error || 'Could not set the column width.', 'bad');
      }
    });

    host.addEventListener('click', (e) => {
      const api = apiNow();
      if (!api || !api.session || !api.session.hasActive()) return;
      if (!host.querySelector('.ss-panel')) return;
      const sess = api.session;
      const t = e.target;
      const tab = t.closest('[data-ss-tab]');
      if (tab) { laiState.sheetMsg = ''; sess.setPanel(tab.dataset.ssTab); return; }
      const sheetBtn = t.closest('[data-ss-sheet]');
      if (sheetBtn) { laiState.sheetSel = null; sess.setSheet(sheetBtn.dataset.ssSheet); return; }
      const cell = t.closest('[data-ss-cell]');
      if (cell) {
        const snap = sess.snapshot();
        laiState.sheetSel = { sheetId: snap.active.activeSheetId, colKey: cell.dataset.ssCell, rowIdx: Number(cell.dataset.ssRow) };
        laiState.sheetMsg = '';
        dsRenderSidebar(host);
        requestAnimationFrame(() => { const inp = host.querySelector('#ssFormulaInput'); if (inp && !inp.disabled) { try { inp.focus(); } catch (err) { /* ignore */ } } });
        return;
      }
      const tpl = t.closest('[data-ss-tpl]');
      if (tpl) {
        laiState.sheetSel = null;
        const opened = sess.openTemplate(tpl.dataset.ssTpl);
        laiState.sheetMsg = opened ? 'Template loaded. The previous workbook is on the Undo stack.' : 'That template could not be opened.';
        laiState.sheetMsgKind = opened ? 'ok' : 'bad';
        dsRenderSidebar(host);
        return;
      }
      const expBtn = t.closest('[data-ss-export]');
      if (expBtn) { void sheetExportAction(expBtn.dataset.ssExport); return; }
      const moveBtn = t.closest('[data-ss-col-move]');
      if (moveBtn) {
        const snap = sess.snapshot();
        const next = api.engine.reorderSheetColumns(snap.active, snap.active.activeSheetId, moveBtn.dataset.ssColMove, Number(moveBtn.dataset.ssDir) < 0 ? -1 : 1);
        sess.replaceActive(next);
        return;
      }
      const ruleDel = t.closest('[data-ss-rule-del]');
      if (ruleDel) {
        const snap = sess.snapshot();
        sess.replaceActive(api.engine.removeConditionalRule(snap.active, snap.active.activeSheetId, Number(ruleDel.dataset.ssRuleDel)));
        return;
      }
      const actEl = t.closest('[data-ss-act]');
      if (!actEl) return;
      const act = actEl.dataset.ssAct;
      const snap = sess.snapshot();
      const bp = snap.active;
      const sheet = api.engine.resolveSheet(bp, bp.activeSheetId);
      const readVal = (sel) => { const el = host.querySelector(sel); return el ? el.value : ''; };
      const say = (m, kind) => { laiState.sheetMsg = m; laiState.sheetMsgKind = kind || 'ok'; dsRenderSidebar(host); };
      if (act === 'close') { sess.close(); return; }
      if (act === 'undo') { if (!sess.undo() && typeof toast === 'function') toast('Nothing to undo yet.'); return; }
      if (act === 'commit-cell') {
        const input = host.querySelector('#ssFormulaInput');
        if (!input || !laiState.sheetSel || input.disabled) return;
        const sel = laiState.sheetSel;
        const res = sess.setCell(sel.sheetId, sel.colKey, sel.rowIdx, input.value);
        if (!res.ok && typeof toast === 'function') toast(res.error || 'Could not update the cell.', 'bad');
        return;
      }
      if (act === 'add-sheet') {
        const res = sess.patch({ ops: [{ op: 'add_sheet', name: `Sheet ${bp.sheets.length + 1}`, columns: [{ key: 'item', header: 'Item', type: 'text' }], rows: [] }] }, { source: 'user' });
        if (res.ok) {
          const added = res.blueprint.sheets[res.blueprint.sheets.length - 1];
          laiState.sheetSel = null;
          sess.setSheet(added.id);
          laiState.sheetMsg = `Added sheet "${added.name}".`;
          laiState.sheetMsgKind = 'ok';
          dsRenderSidebar(host);
        } else say(res.error || 'Could not add the sheet.', 'bad');
        return;
      }
      if (act === 'new-blank') { laiState.sheetSel = null; laiState.sheetMsg = ''; api.openBlank('New spreadsheet'); return; }
      if (act === 'add-column') {
        const header = String(readVal('#ssAddColHeader') || '').trim();
        if (!header) { say('Enter a column header first.', 'bad'); return; }
        const type = readVal('#ssAddColType') || 'text';
        const format = String(readVal('#ssAddColFormat') || '').trim();
        const col = { key: api.engine.slugKey(header), header, type };
        if (format) col.format = format;
        const res = sess.patch({ ops: [{ op: 'add_column', column: col }] }, { source: 'user' });
        if (res.ok) { laiState.sheetMsg = `Added column "${header}".`; laiState.sheetMsgKind = 'ok'; dsRenderSidebar(host); }
        else say(res.error || 'Could not add the column.', 'bad');
        return;
      }
      if (act === 'apply-col-formula') {
        const colKey = actEl.dataset.ssCol;
        const fxEl = host.querySelector(`[data-ss-col-fx="${colKey}"]`);
        const formula = fxEl ? fxEl.value.trim() : '';
        if (!/^=/.test(formula)) { say('Enter a formula that starts with "=" (use {row} for the row number).', 'bad'); return; }
        const res = sess.patch({ ops: [{ op: 'set_column_formula', column: colKey, formula }] }, { source: 'user' });
        if (res.ok) { laiState.sheetMsg = 'Column formula applied.'; laiState.sheetMsgKind = 'ok'; dsRenderSidebar(host); }
        else say(res.error || 'The formula could not be applied.', 'bad');
        return;
      }
      if (act === 'add-rule') {
        const columnKey = readVal('#ssRuleColumn');
        const operator = readVal('#ssRuleOperator');
        const rawVal = readVal('#ssRuleValue');
        const tone = readVal('#ssRuleTone') || 'accent';
        const value = operator === 'empty' ? '' : (rawVal.trim() !== '' && Number.isFinite(Number(rawVal)) ? Number(rawVal) : rawVal);
        const res = sess.patch({ ops: [{ op: 'add_conditional_rule', rule: { columnKey, operator, value, tone } }] }, { source: 'user' });
        if (res.ok) { laiState.sheetMsg = 'Highlight rule added.'; laiState.sheetMsgKind = 'ok'; dsRenderSidebar(host); }
        else say(res.error || 'Could not add the rule.', 'bad');
        return;
      }
      if (act === 'add-row') {
        const row = {};
        sheet.columns.forEach((c) => { const inp = host.querySelector(`[data-ss-row-field="${c.key}"]`); if (inp) row[c.key] = inp.value; });
        sheet.columns.forEach((c) => {
          const raw = String(row[c.key] == null ? '' : row[c.key]);
          if (raw.trim() === '' || /^=/.test(raw.trim())) return;
          if (c.type === 'number' || c.type === 'currency' || c.type === 'percent') {
            const n = Number(raw.replace(/[,₹$%\s]/g, ''));
            if (Number.isFinite(n)) row[c.key] = (c.type === 'percent' && raw.indexOf('%') >= 0) ? n / 100 : n;
          }
        });
        if (!Object.values(row).some((v) => String(v == null ? '' : v).trim() !== '')) { say('Fill at least one field before adding the row.', 'bad'); return; }
        const res = sess.patch({ ops: [{ op: 'append_rows', rows: [row] }] }, { source: 'user' });
        laiState.sheetRowDraft = {};
        laiState.sheetSel = null;
        if (res.ok) { laiState.sheetMsg = 'Row added. Formulas recalculated.'; laiState.sheetMsgKind = 'ok'; dsRenderSidebar(host); }
        else say(res.error || 'Could not add the row.', 'bad');
        return;
      }
      if (act === 'clear-row') { laiState.sheetRowDraft = {}; dsRenderSidebar(host); return; }
      if (act === 'paste-table') {
        const area = host.querySelector('#ssPasteArea');
        const text = area ? area.value : '';
        if (!text.trim()) { say('Paste a CSV or TSV table first.', 'bad'); return; }
        const hdrEl = host.querySelector('#ssPasteHeader');
        const hasHeader = hdrEl ? hdrEl.checked : true;
        const delim = text.indexOf('\t') >= 0 && text.indexOf(',') < 0 ? '\t' : undefined;
        void api.io.parseCsvText(text, delim).then((rowsIn) => {
          const rows = (rowsIn || []).filter((r) => Array.isArray(r) && r.some((c) => String(c == null ? '' : c).trim() !== ''));
          if (!rows.length) { say('No rows found in the pasted text.', 'bad'); return; }
          const headers = hasHeader ? rows[0].map((h, i) => String(h == null ? '' : h).trim() || `Column ${i + 1}`) : rows[0].map((_h, i) => `Column ${i + 1}`);
          const bodyRows = (hasHeader ? rows.slice(1) : rows).slice(0, 500);
          const fresh = sess.snapshot();
          const sh = api.engine.resolveSheet(fresh.active, fresh.active.activeSheetId);
          const ops = [];
          const keys = [];
          const taken = new Set(sh.columns.map((c) => c.key));
          headers.forEach((h, i) => {
            let col = sh.columns.find((c) => c.header.toLowerCase() === h.toLowerCase() || c.key.toLowerCase() === api.engine.slugKey(h).toLowerCase());
            if (!col) {
              const key = api.engine.uniqueKey(api.engine.slugKey(h), taken);
              keys.push(key);
              ops.push({ op: 'add_column', column: { key, header: h.slice(0, 120), type: api.engine.inferColumnType(bodyRows.map((r) => String(r[i] == null ? '' : r[i]))) } });
            } else {
              keys.push(col.key);
            }
          });
          const mapped = bodyRows.map((r) => { const obj = {}; keys.forEach((k, i) => { const v = r[i]; obj[k] = v == null ? '' : String(v).trim(); }); return obj; });
          if (mapped.length) ops.push({ op: 'append_rows', rows: mapped });
          if (!ops.length) { say('Nothing to import.', 'bad'); return; }
          const res = sess.patch({ ops }, { source: 'user' });
          if (res.ok) { laiState.sheetSel = null; laiState.sheetMsg = `Imported ${mapped.length} pasted row${mapped.length === 1 ? '' : 's'}.`; laiState.sheetMsgKind = 'ok'; dsRenderSidebar(host); }
          else say(res.error || 'Could not import the pasted table.', 'bad');
        });
      }
    });
    afterChange();
  }

  function tryHandleSheetPrompt(page, text, low) {
    const api = qhSheets();
    if (!api || !api.session || !api.templates) return false;
    const active = api.session.hasActive();
    const hasSheetWord = /\b(spreadsheet|sheet|sheets|excel|xlsx|workbook|tracker|ledger|budget|payroll|inventory|attendance|pipeline|expense tracker)\b/.test(low);
    const createVerb = /\b(create|make|open|start|new|build|use|set\s*up|generate|show\s*me)\b/.test(low);
    let tpl = null;
    if (hasSheetWord) { try { tpl = api.templates.findSheetTemplate(text); } catch (err) { tpl = null; } }
    const pushUser = () => { laiState.prompt = ''; laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: '', at: new Date().toISOString() }); };
    if (tpl && createVerb) {
      pushUser();
      const bp = api.openTemplate(tpl.id);
      if (bp) {
        dsPostAssistant(`Created "${tpl.name}" spreadsheet in the sidebar with live formulas. Edit cells in Preview, or ask me to add rows, set formulas or audit it.`, {
          widget: { kind: 'action-chips', chips: [{ label: 'Preview ready in sidebar →', act: 'open-sidebar', val: 'preview', primary: true, icon: 'doc' }, { label: 'Undo', act: 'sheet-undo' }] },
        });
        dsPulseMascot('preview_ready');
      }
      return true;
    }
    if (createVerb && /\b(spreadsheet|workbook|excel|sheet)\b/.test(low) && !/\b(import|upload|attach)\b/.test(low)) {
      pushUser();
      const bp = api.openBlank('New spreadsheet');
      if (bp) {
        dsPostAssistant('Created a blank spreadsheet in the sidebar. Use the Data tab to add rows, or ask me to add columns and formulas.', {
          widget: { kind: 'action-chips', chips: [{ label: 'Open data form', act: 'open-sidebar', val: 'data', primary: true, icon: 'edit' }, { label: 'Undo', act: 'sheet-undo' }] },
        });
      }
      return true;
    }
    if (!active) return false;
    const snap = api.session.snapshot();
    if (tpl && /\btemplate\b/.test(low)) {
      pushUser();
      laiState.sheetSel = null;
      api.session.openTemplate(tpl.id);
      dsPostAssistant(`Switched to the ${tpl.name} template in the sidebar. The previous workbook is on the Undo stack.`);
      return true;
    }
    if (/\b(preview|show\s+(?:the\s+)?(?:sheet|spreadsheet)|show\s+preview)\b/.test(low)) {
      pushUser();
      api.session.setPanel('preview');
      let pill = { text: api.pillText(snap.active), chips: [{ label: 'Preview ready in sidebar →', act: 'open-sidebar', val: 'preview', primary: true, icon: 'doc' }] };
      dsPostAssistant(pill.text, { widget: { kind: 'action-chips', chips: pill.chips } });
      dsPulseMascot('preview_ready');
      return true;
    }
    if (/^\s*(undo|undo last change)\s*$/i.test(text) || /\bundo\b.*\b(sheet|spreadsheet|change|edit)\b/.test(low)) {
      pushUser();
      const ok = api.session.undo();
      dsPostAssistant(ok ? 'Undid the last spreadsheet change.' : 'Nothing to undo in this sheet yet.');
      return true;
    }
    if (/\baudit\b/.test(low) || /\b(check|find)\b.*\b(formula\s*errors?|errors?)\b/.test(low)) {
      pushUser();
      let summary = '';
      try { summary = api.engine.auditSheet(snap.active).summary; } catch (err) { summary = 'Could not audit the sheet.'; }
      dsPostAssistant(summary);
      return true;
    }
    if (/\b(send|push|use|export)\b.*\b(create\s+in\s+bulk|bulk)\b/.test(low)) { pushUser(); void sheetExportAction('bulk'); return true; }
    const exp = low.match(/\bexport\b.*\b(xlsx|excel|csv|pdf)\b/);
    if (exp) { pushUser(); void sheetExportAction(exp[1] === 'excel' ? 'xlsx' : exp[1]); return true; }
    return false;
  }

  // Keep the shared right sidebar in sync whenever the spreadsheet session changes (tools, templates, imports).
  (function initSheetBridge() {
    const api = qhSheets();
    if (!api || !api.session || typeof api.session.subscribe !== 'function') return;
    let wasActive = false;
    api.session.subscribe((snap) => {
      const isActive = !!(snap && snap.active);
      if (isActive) {
        wasActive = true;
        document.body.dataset.studioKind = 'sheet';
        if (window.QDRightSidebar && window.QDRightSidebar.getMode() !== 'doc-studio') {
          window.QDRightSidebar.setMode('doc-studio');
        } else {
          const host = $('#docsSidebar');
          if (host) dsRenderSidebar(host);
        }
        const page = activeChatHost();
        if (page) renderLocalAiPage(page);
      } else if (wasActive) {
        wasActive = false;
        laiState.sheetSel = null;
        laiState.sheetMsg = '';
        if (laiState.docSession && laiState.docSession.active) {
          const nextTab = (laiState.docSession.sidebarPanel && laiState.docSession.sidebarPanel !== 'preview') ? laiState.docSession.sidebarPanel : 'templates';
          dsOpenSidebar(nextTab);
        } else {
          document.body.dataset.studioKind = 'doc';
          if (window.QDRightSidebar && window.QDRightSidebar.getMode() === 'doc-studio') window.QDRightSidebar.setMode('none');
          dsSetMascot('idle');
        }
        const page = activeChatHost();
        if (page) renderLocalAiPage(page);
      }
    });
  })();

  function dsStartNewDocument(page, spec) {
    const isEmailSig = spec.engine === 'emailsig';
    const isInvoice = spec.engine === 'invoice';
    if (spec.type === 'custom') {
      const docs = qhDocs();
      const b = dsBridge();
      if (!docs || !b || typeof b.createCustomDoc !== 'function') { setLaiBanner('warn', 'Document engine is still initializing.'); return; }
      const ws = b.ws();
      const ctx = { brand: (ws && ws.brand) || {}, person: ((ws && ws.team) || [])[0] || {} };
      let bp = spec.blueprint || null;
      if (!bp) {
        try { bp = docs.buildCustomBlueprintFromPrompt(spec.customPrompt || spec.prompt || spec.label || 'Custom document', ctx, { title: spec.label || undefined }); } catch (err) { bp = null; }
      }
      if (!bp) { setLaiBanner('warn', 'Could not build that document.'); return; }
      const doc = b.createCustomDoc(bp);
      if (!doc) return;
      laiState.docSession = dsEnsureSessionExtras({
        active: true, engine: 'doc', id: doc.id, type: 'custom', label: bp.title || 'Custom document',
        sidebarPanel: 'details', step: 'edit', completed: { templates: false, branding: false, details: false, signed: false, stamped: false },
      });
      document.body.dataset.studioKind = 'doc';
      dsOpenSidebar('details');
      dsSetMascot('waiting_for_user');
      const missingReq = (bp.fields || []).filter((f) => f.required && (bp.values?.[f.key] == null || String(bp.values[f.key]).trim() === ''));
      const missingList = missingReq.slice(0, 4).map((f) => f.label.toLowerCase());
      const missingExtra = missingReq.length > 4 ? ', and any additional details' : '';
      const askHint = missingReq.length
        ? `To complete it, please share the ${missingList.join(', ')}${missingExtra} (reply in chat or fill the Details panel).`
        : 'Review the draft in the sidebar or ask me to adjust the tone, length, or details.';
      dsPostAssistant(`Prepared ${dsRecordTitle()} with tailored fields in the Details panel. ${askHint}`, {
        widget: {
          kind: 'action-chips',
          chips: [
            { label: 'Preview & save', act: 'open-preview', primary: true, icon: 'doc' },
            { label: 'Open details', act: 'open-sidebar', val: 'details', icon: 'sliders' },
          ],
        },
      });
      return;
    }
    if (isEmailSig && window.EmailSigUI) {
      const sig = window.EmailSigUI.get();
      laiState.docSession = {
        active: true,
        engine: 'emailsig',
        id: 'emailsig',
        type: 'emailsig',
        label: 'Email Signature',
        sidebarPanel: 'templates',
        step: 'templates',
        completed: { templates: false, branding: false, details: false, signed: false, stamped: false },
      };
      void sig;
    } else if (isInvoice && window.InvoiceEngine) {
      const st = InvoiceEngine.load();
      const inv = InvoiceEngine.makeInvoice(st, spec.kind || 'invoice');
      if (!inv.items.length) {
        const it = InvoiceEngine.blankItem(InvoiceEngine.region(inv.regionId));
        it.description = 'Consulting / Service fee';
        it.rate = 5000;
        inv.items.push(it);
      }
      if (!inv.customerId && st.customers && st.customers[0]) inv.customerId = st.customers[0].id;
      st.invoices.push(inv);
      InvoiceEngine.persist();
      laiState.docSession = {
        active: true,
        engine: 'invoice',
        id: inv.id,
        type: inv.kind === 'bill' ? 'bill' : 'invoice',
        label: inv.kind === 'bill' ? 'Purchase Bill' : 'Tax Invoice',
        sidebarPanel: 'templates',
        step: 'templates',
        completed: { templates: false, branding: false, details: false, signed: false, stamped: false },
      };
    } else {
      const b = dsBridge();
      if (!b) { setLaiBanner('warn', 'Document engine is still initializing.'); return; }
      const doc = b.createDoc(spec.type || 'joining');
      if (!doc) return;
      if (doc.type === 'cv' && spec.prompt) {
        const rawP = String(spec.prompt || '');
        const emailM = rawP.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/);
        const phoneM = rawP.match(/(?:\+?\d[\d\s()-]{7,18}\d)/);
        const nameM = rawP.match(/\b(?:cv|curriculum\s*vitae)\s+(?:for|of)\s+([A-Z][a-zA-Z.'-]*(?:\s+[A-Z][a-zA-Z.'-]*){0,3})/);
        doc.fields = doc.fields || {};
        if (nameM && nameM[1]) doc.fields.fullName = nameM[1].trim();
        if (emailM) doc.fields.email = emailM[0].trim();
        if (phoneM) doc.fields.phone = phoneM[0].trim();
        b.save();
      }
      const startPanel = doc.type === 'cv' ? 'details' : 'templates';
      laiState.docSession = {
        active: true,
        engine: 'doc',
        id: doc.id,
        type: doc.type,
        label: b.docTitle(doc),
        sidebarPanel: startPanel,
        step: startPanel,
        completed: { templates: false, branding: false, details: false, signed: false, stamped: false },
      };
    }

    const startedInAiSidebar = document.body.classList.contains('ai-sidebar-open') && document.body.dataset.view !== 'local-ai';
    if (laiState.docSession.type === 'cv') {
      dsPostAssistant(
        `Started ${dsRecordTitle()} with the form-based CV template.\n\nFill your header, career objective, education & awards, experience, and skills in the sidebar (or type updates like "set full name to …" or "set objective to …"). Click Preview anytime to inspect, zoom, and export to PDF.`,
        {
          widget: {
            kind: 'action-chips',
            chips: [
              { label: 'Edit CV form in sidebar', act: 'open-sidebar', val: 'details', primary: true, icon: 'sliders' },
              { label: 'Preview & save', act: 'open-preview', icon: 'doc' },
            ],
          },
        },
      );
      if (!startedInAiSidebar) dsOpenSidebar('details');
      return;
    }
    dsPostAssistant(
      `Started ${dsRecordTitle()} (one document at a time).\n\nStep 1: Select your document layout, letterhead, accent & spacing in the sidebar, then click "Use selected & continue to Branding".`,
      {
        widget: {
          kind: 'action-chips',
          chips: [
            { label: 'Choose template in sidebar', act: 'open-sidebar', val: 'templates', primary: true, icon: 'brand' },
            { label: 'Skip to branding', act: 'open-sidebar', val: 'branding' },
          ],
        },
      },
    );
    if (!startedInAiSidebar) dsOpenSidebar('templates');
  }

  function dsPrintOrPdfInvoice(inv, st) {
    const html = InvoiceEngine.invoiceHTML(inv, st);
    const root = document.getElementById('printRoot');
    if (root) {
      root.innerHTML = html;
      document.body.classList.add('printing');
      const prevTitle = document.title;
      document.title = `${inv.number || 'Invoice'} — ${InvoiceEngine.partyLabel(st, inv)}`;
      const done = () => {
        document.title = prevTitle;
        document.body.classList.remove('printing');
        root.innerHTML = '';
        window.removeEventListener('afterprint', done);
      };
      window.addEventListener('afterprint', done);
      setTimeout(() => window.print(), 80);
    }
  }

  function dsDownloadInvoiceHtml(inv, st) {
    const html = InvoiceEngine.invoiceHTML(inv, st);
    let css = '';
    for (const sheet of Array.from(document.styleSheets)) {
      try { css += Array.from(sheet.cssRules).map((r) => r.cssText).join('\n') + '\n'; } catch (e) { /* skip cross-origin */ }
    }
    const full = `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>${escHtml(inv.number || 'Invoice')}</title><style>html,body{background:#e8ecf2;margin:0;padding:24px}${css}body.export .doc-scale{max-width:794px;margin:0 auto}@media print{html,body{background:#fff;padding:0}}</style></head><body class="export"><div class="doc-scale">${html}</div></body></html>`;
    const blob = new Blob([full], { type: 'text/html;charset=utf-8' });
    const fname = `${String(inv.number || 'invoice').replace(/[^\w.-]+/g, '-')}.html`;
    if (typeof window.downloadBlob === 'function') window.downloadBlob(blob, fname);
    if (typeof toast === 'function') toast('Invoice downloaded. Open & Print → Save as PDF anytime.');
  }

  let dsMiniRO = null;

  function dsSyncMiniSheets(host) {
    if (!host) return;
    host.querySelectorAll('.ds-tpl-thumb, .ds-lh-thumb-wrap').forEach((wrap) => {
      const mini = wrap.querySelector('.ds-mini-sheet');
      if (!mini) return;
      const w = wrap.clientWidth;
      if (w > 10) mini.style.setProperty('--ds-mini-scale', (w / 794).toFixed(4));
    });
  }

  function dsObserveMiniSheets(host) {
    if (dsMiniRO) { try { dsMiniRO.disconnect(); } catch (e) { /* ignore */ } dsMiniRO = null; }
    requestAnimationFrame(() => dsSyncMiniSheets(host));
    const grid = host && host.querySelector('.ds-body');
    if (grid && typeof ResizeObserver === 'function') {
      dsMiniRO = new ResizeObserver(() => dsSyncMiniSheets(host));
      dsMiniRO.observe(grid);
    }
  }

  function dsRenderSidebar(host) {
    host = host || $('#docsSidebar');
    const dg = qhDocgen();
    if (dg && dg.session && typeof dg.session.hasActive === 'function' && dg.session.hasActive()) {
      if (!host) return;
      const dgSnap = dg.session.getSnapshot();
      const prevBodyEl = host.querySelector('.dg-body');
      const prevScroll = prevBodyEl ? prevBodyEl.scrollTop : 0;
      try {
        host.innerHTML = dg.renderSidebar(dgSnap, {
          panel: laiState.docgenPanel || 'preview',
          message: laiState.docgenMessage || '',
          messageKind: laiState.docgenMessageKind || 'ok',
        });
      } catch (err) {
        host.innerHTML = '<div class="rd-panel ds-panel ss-panel"><div class="ds-body"><p class="ds-hint">The document panel could not be drawn. Close and reopen it.</p></div></div>';
      }
      document.body.dataset.studioKind = 'docgen';
      const nextBodyEl = host.querySelector('.dg-body');
      if (nextBodyEl && prevScroll > 0) nextBodyEl.scrollTop = prevScroll;
      bindDocgenSidebarEvents(host);
      if (!laiState.running) dsSetMascot('waiting_for_user', { copy: 'Waiting on your document edits →' });
      dsSyncMascot();
      return;
    }
    const sheetsApi = qhSheets();
    if (sheetsApi && sheetsApi.session && typeof sheetsApi.session.hasActive === 'function' && sheetsApi.session.hasActive()) {
      if (!host) return;
      const snap = sheetsApi.session.snapshot();
      if (!snap.active) return;
      const prevBodyEl = host.querySelector('.ds-body');
      const prevScroll = prevBodyEl ? prevBodyEl.scrollTop : 0;
      if (laiState.sheetSel && laiState.sheetSel.sheetId !== snap.active.activeSheetId) laiState.sheetSel = null;
      try {
        host.innerHTML = sheetsApi.renderSidebar(snap, {
          panel: snap.panel,
          selected: laiState.sheetSel || null,
          message: laiState.sheetMsg || '',
          messageKind: laiState.sheetMsgKind || 'ok',
          rowDraft: laiState.sheetRowDraft || {},
        });
      } catch (err) {
        host.innerHTML = '<div class="rd-panel ds-panel ss-panel"><div class="ds-body"><p class="ds-hint">The spreadsheet panel could not be drawn. Close and reopen the sheet.</p></div></div>';
      }
      document.body.dataset.studioKind = 'sheet';
      const nextBodyEl = host.querySelector('.ds-body');
      if (nextBodyEl && prevScroll > 0) nextBodyEl.scrollTop = prevScroll;
      if (!host.dataset.ssBound) {
        host.dataset.ssBound = '1';
        bindSheetSidebarEvents(host);
      }
      if (!laiState.running) dsSetMascot('waiting_for_user', { copy: 'Waiting on your sheet edits →' });
      dsSyncMascot();
      return;
    }
    const sess = laiState.docSession;
    const rec = dsResolveRecord();
    if (!host || !sess || !rec) { dsCloseSidebar(); return; }
    dsEnsureSessionExtras(sess);
    document.body.dataset.studioKind = 'doc';
    const panel = (sess.sidebarPanel && sess.sidebarPanel !== 'preview') ? sess.sidebarPanel : 'templates';
    sess.sidebarPanel = panel;
    const prevPanelEl = host.querySelector('.ds-panel');
    const samePanel = prevPanelEl && prevPanelEl.dataset.dsPanel === panel;
    const prevBody = samePanel ? host.querySelector('.ds-body') : null;
    const prevScroll = prevBody ? prevBody.scrollTop : 0;
    const prevHostScroll = samePanel ? host.scrollTop : 0;
    const winX = window.scrollX || 0;
    const winY = window.scrollY || 0;
    let dsFocusSel = '';
    let dsSs = null; let dsSe = null;
    const dsAct = document.activeElement;
    if (samePanel && dsAct && host.contains(dsAct)) {
      if (dsAct.id) dsFocusSel = '#' + CSS.escape(dsAct.id);
      else if (dsAct.dataset && dsAct.dataset.dsBp) dsFocusSel = `[data-ds-bp="${CSS.escape(dsAct.dataset.dsBp)}"]`;
      else if (dsAct.dataset && dsAct.dataset.dsBpChk) dsFocusSel = `[data-ds-bp-chk="${CSS.escape(dsAct.dataset.dsBpChk)}"]`;
      else if (dsAct.dataset && dsAct.dataset.dsDoc) dsFocusSel = `[data-ds-doc="${CSS.escape(dsAct.dataset.dsDoc)}"]`;
      else if (dsAct.dataset && dsAct.dataset.dsDocChk) dsFocusSel = `[data-ds-doc-chk="${CSS.escape(dsAct.dataset.dsDocChk)}"]`;
      else if (dsAct.dataset && dsAct.dataset.dsField) dsFocusSel = `[data-ds-field="${CSS.escape(dsAct.dataset.dsField)}"]`;
      else if (dsAct.dataset && dsAct.dataset.dsPerson) dsFocusSel = `[data-ds-person="${CSS.escape(dsAct.dataset.dsPerson)}"]`;
      else if (dsAct.dataset && dsAct.dataset.dsInv) dsFocusSel = `[data-ds-inv="${CSS.escape(dsAct.dataset.dsInv)}"]`;
      else if (dsAct.dataset && dsAct.dataset.dsInvChk) dsFocusSel = `[data-ds-inv-chk="${CSS.escape(dsAct.dataset.dsInvChk)}"]`;
      else if (dsAct.dataset && dsAct.dataset.dsCvArr && dsAct.dataset.dsCvIdx != null && dsAct.dataset.dsCvK) {
        dsFocusSel = `[data-ds-cv-arr="${CSS.escape(dsAct.dataset.dsCvArr)}"][data-ds-cv-idx="${CSS.escape(dsAct.dataset.dsCvIdx)}"][data-ds-cv-k="${CSS.escape(dsAct.dataset.dsCvK)}"]`;
      } else if (dsAct.dataset && dsAct.dataset.dsEs) dsFocusSel = `[data-ds-es="${CSS.escape(dsAct.dataset.dsEs)}"]`;
      else if (dsAct.hasAttribute('data-ds-bp-body')) dsFocusSel = '[data-ds-bp-body]';
      else if (dsAct.hasAttribute('data-ds-inv-cust-pick')) dsFocusSel = '[data-ds-inv-cust-pick]';
      try { if (typeof dsAct.selectionStart === 'number') { dsSs = dsAct.selectionStart; dsSe = dsAct.selectionEnd; } } catch (err) { /* ignore */ }
    }
    const b = dsBridge();
    const ws = b ? b.ws() : null;
    const brand = (ws && ws.brand) || {};
    const titleText = dsRecordTitle();

    const hasBodyTab = rec.engine === 'doc' && !['payslip', 'marksheet', 'cv'].includes(rec.doc.type);
    const tabs = rec.engine === 'emailsig'
      ? [['templates', 'Layouts'], ['branding', 'Branding'], ['details', 'Details']]
      : hasBodyTab
        ? [['templates', 'Templates'], ['branding', 'Branding'], ['details', 'Details'], ['body', 'Body'], ['stamp', 'Stamp']]
        : [['templates', 'Templates'], ['branding', 'Branding'], ['details', 'Details'], ['stamp', 'Stamp']];

    let bodyHtml = '';
    if (panel === 'templates' && rec.engine === 'emailsig' && window.EmailSigUI) {
      const sig = rec.sig;
      const layouts = window.EmailSigUI.layouts();
      const swatches = window.EmailSigUI.swatches();
      bodyHtml = `
        <div class="ds-sec">
          <h4>Email signature layouts (${layouts.length})</h4>
          <p class="ds-hint">Select a layout and accent colour below, then click Continue to Branding.</p>
          <div class="ds-tpl-grid ds-es-tpl-list">
            ${layouts.map(([id, label]) => `<button type="button" class="ds-tpl-card ${sig.layout === id ? 'is-on' : ''}" data-ds-es-layout="${escHtml(id)}">
              <span class="ds-es-thumb"><span class="ds-es-thumb-inner">${window.EmailSigUI.renderHtml({ ...sig, layout: id })}</span></span>
              <b>${escHtml(label)}</b>
            </button>`).join('')}
          </div>
        </div>
        <div class="ds-sec">
          <h4>Accent colour</h4>
          <div class="ds-preset-row">
            ${swatches.map(([lbl, hex]) => `<button type="button" class="btn mini ${sig.accent === hex ? 'primary' : ''}" data-ds-es-accent="${escHtml(hex)}" title="${escHtml(lbl)}"><i style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${hex};margin-right:4px"></i>${escHtml(lbl)}</button>`).join('')}
          </div>
        </div>
        <div class="ds-foot-cta">
          <button type="button" class="btn primary block-btn" data-ds-act="tpl-done">Use selected &amp; continue to Branding →</button>
        </div>`;
    } else if (panel === 'templates') {
      const lhs = b ? b.letterheads() : [];
      const curLh = brand.letterhead || 'classic';
      const tones = [['', 'Brand'], ['ink', 'Ink'], ['teal', 'Teal'], ['plum', 'Plum'], ['forest', 'Forest'], ['amber', 'Amber']];
      const curTone = rec.engine === 'invoice' ? (rec.inv.tone || '') : ((rec.doc.templateOpts && rec.doc.templateOpts.tone) || '');
      const curDensity = rec.engine === 'invoice' ? (rec.inv.density || '') : ((rec.doc.templateOpts && rec.doc.templateOpts.density) || '');
      let docTplsHtml = '';
      if (rec.engine === 'doc' && b) {
        const tpls = b.templatesFor(rec.doc.type);
        const curTpl = rec.doc.template || Object.keys(tpls)[0];
        docTplsHtml = `
          <div class="ds-sec">
            <h4>Document layout (${Object.keys(tpls).length})</h4>
            <p class="ds-hint">Previewed with sample details — pick layout, letterhead, accent &amp; spacing below before continuing.</p>
            <div class="ds-tpl-grid">
              ${Object.keys(tpls).map((k) => `<button type="button" class="ds-tpl-card ${k === curTpl ? 'is-on' : ''}" data-ds-tpl="${escHtml(k)}">
                <span class="ds-tpl-thumb"><span class="ds-mini-sheet">${b.renderMockTemplateHtml(rec.doc, { template: k, tone: curTone, density: curDensity, letterhead: curLh })}</span></span>
                <b>${escHtml(tpls[k].label)}</b>
              </button>`).join('')}
            </div>
          </div>`;
      }
      bodyHtml = `
        ${docTplsHtml}
        <div class="ds-sec">
          <h4>Letterhead template (${lhs.length})</h4>
          <p class="ds-hint">Shown with mock details — select a letterhead, then pick Accent &amp; spacing below.</p>
          <div class="ds-tpl-grid">
            ${lhs.map((d) => `<button type="button" class="ds-tpl-card ${d.id === curLh ? 'is-on' : ''}" data-ds-lh="${escHtml(d.id)}">
              <span class="ds-lh-thumb-wrap"><span class="ds-mini-sheet">${b ? b.renderMockLetterheadHtml(d.id, { engine: rec.engine, subject: rec.engine === 'doc' ? (rec.doc.subject || '') : '', tone: curTone, density: curDensity }) : ''}</span></span>
              <b>${escHtml(d.label)}</b>
              <small>${escHtml(d.note)}</small>
            </button>`).join('')}
          </div>
        </div>
        <div class="ds-sec">
          <h4>Accent &amp; spacing</h4>
          <div class="ds-row">
            <div class="tpl-swatches">
              ${tones.map(([v, lbl]) => `<button type="button" class="tpl-swatch sw-${v || 'brand'} ${curTone === v ? 'on' : ''}" data-ds-tone="${v}" title="${lbl}" aria-label="${lbl}"></button>`).join('')}
            </div>
            <div class="seg-mini">
              <button type="button" class="${curDensity === '' ? 'on' : ''}" data-ds-density="">Roomy</button>
              <button type="button" class="${curDensity === 'compact' ? 'on' : ''}" data-ds-density="compact">Compact</button>
            </div>
          </div>
        </div>
        <div class="ds-foot-cta">
          <button type="button" class="btn primary block-btn" data-ds-act="tpl-done">Use selected &amp; continue to Branding →</button>
        </div>`;
    } else if (panel === 'branding') {
      bodyHtml = `
        <div class="ds-sec">
          <h4>Organisation &amp; identity</h4>
          <div class="grid2">
            <label class="field span2"><span>Company / Issuer name</span><input data-ds-brand="name" value="${escHtml(brand.name || '')}" /></label>
            <label class="field span2"><span>Tagline</span><input data-ds-brand="tagline" value="${escHtml(brand.tagline || '')}" /></label>
            <label class="field span2"><span>Address</span><textarea rows="2" data-ds-brand="address">${escHtml(brand.address || '')}</textarea></label>
            <label class="field"><span>City</span><input data-ds-brand="city" value="${escHtml(brand.city || '')}" /></label>
            <label class="field"><span>Phone</span><input data-ds-brand="phone" value="${escHtml(brand.phone || '')}" /></label>
            <label class="field"><span>Email</span><input data-ds-brand="email" value="${escHtml(brand.email || '')}" /></label>
            <label class="field"><span>Website</span><input data-ds-brand="website" value="${escHtml(brand.website || '')}" /></label>
            <label class="field"><span>GSTIN / Tax ID</span><input data-ds-brand="gstin" value="${escHtml(brand.gstin || '')}" /></label>
            <label class="field"><span>CIN / Reg. ID</span><input data-ds-brand="cin" value="${escHtml(brand.cin || '')}" /></label>
          </div>
        </div>
        <div class="ds-sec">
          <h4>Signatory &amp; style</h4>
          <div class="grid2">
            <label class="field"><span>Signatory name</span><input data-ds-brand="signatoryName" value="${escHtml(brand.signatoryName || '')}" /></label>
            <label class="field"><span>Signatory role</span><input data-ds-brand="signatoryRole" value="${escHtml(brand.signatoryRole || '')}" /></label>
            <label class="field span2"><span>Footer note</span><input data-ds-brand="footerNote" value="${escHtml(brand.footerNote || '')}" placeholder="Optional footer note…" /></label>
            <label class="field"><span>Accent colour</span>
              <input type="color" data-ds-brand="accent" value="${escHtml(brand.accent || '#14315c')}" />
            </label>
            <label class="field"><span>Logo image</span>
              <input type="file" accept="image/*" id="dsBrandLogoFile" />
            </label>
          </div>
          ${brand.logo ? `<div class="ds-logo-prev"><img src="${escHtml(brand.logo)}" alt="Logo" /><button type="button" class="btn mini ghost" data-ds-act="clear-logo">Remove logo</button></div>` : ''}
        </div>
        <div class="ds-foot-cta">
          <button type="button" class="btn primary block-btn" data-ds-act="brand-done">Save branding &amp; continue →</button>
        </div>`;
    } else if (panel === 'details') {
      if (rec.engine === 'emailsig' && window.EmailSigUI) {
        const sig = rec.sig;
        const fonts = window.EmailSigUI.fonts();
        bodyHtml = `
          <div class="ds-sec">
            <h4>Person &amp; role</h4>
            <div class="grid2">
              <label class="field span2"><span>Full name</span><input data-ds-es="name" value="${escHtml(sig.name || '')}" /></label>
              <label class="field"><span>Role / title</span><input data-ds-es="role" value="${escHtml(sig.role || '')}" /></label>
              <label class="field"><span>Company</span><input data-ds-es="company" value="${escHtml(sig.company || '')}" /></label>
              <label class="field span2"><span>Tagline</span><input data-ds-es="tagline" value="${escHtml(sig.tagline || '')}" /></label>
            </div>
          </div>
          <div class="ds-sec">
            <h4>Contact details</h4>
            <div class="grid2">
              <label class="field"><span>Email</span><input data-ds-es="email" value="${escHtml(sig.email || '')}" /></label>
              <label class="field"><span>Phone</span><input data-ds-es="phone" value="${escHtml(sig.phone || '')}" /></label>
              <label class="field span2"><span>Website</span><input data-ds-es="website" value="${escHtml(sig.website || '')}" /></label>
              <label class="field span2"><span>Address</span><input data-ds-es="address" value="${escHtml(sig.address || '')}" /></label>
            </div>
          </div>
          <div class="ds-sec">
            <h4>Social &amp; CTA button</h4>
            <div class="grid2">
              <label class="field span2"><span>LinkedIn URL</span><input data-ds-es="linkedin" value="${escHtml(sig.linkedin || '')}" /></label>
              <label class="field"><span>X / Twitter</span><input data-ds-es="x" value="${escHtml(sig.x || '')}" /></label>
              <label class="field"><span>GitHub</span><input data-ds-es="github" value="${escHtml(sig.github || '')}" /></label>
              <label class="field"><span>CTA Button label</span><input data-ds-es="ctaText" value="${escHtml(sig.ctaText || '')}" placeholder="Book a call" /></label>
              <label class="field"><span>CTA Button URL</span><input data-ds-es="ctaUrl" value="${escHtml(sig.ctaUrl || '')}" placeholder="https://…" /></label>
              <label class="field span2"><span>Font family</span>
                <select data-ds-es="font">${fonts.map(([v, l]) => `<option value="${escHtml(v)}" ${sig.font === v ? 'selected' : ''}>${escHtml(l)}</option>`).join('')}</select>
              </label>
            </div>
            <div class="ds-checks">
              <label class="check-pill"><input type="checkbox" data-ds-es-chk="showPhoto" ${sig.showPhoto ? 'checked' : ''} /> <span>Photo</span></label>
              <label class="check-pill"><input type="checkbox" data-ds-es-chk="showLogo" ${sig.showLogo ? 'checked' : ''} /> <span>Logo</span></label>
              <label class="check-pill"><input type="checkbox" data-ds-es-chk="showAddress" ${sig.showAddress ? 'checked' : ''} /> <span>Address</span></label>
            </div>
          </div>
          <div class="ds-foot-cta">
            <button type="button" class="btn primary block-btn" data-ds-act="goto-preview">Save &amp; preview signature →</button>
          </div>`;
      } else if (rec.engine === 'invoice') {
        const inv = rec.inv;
        const st = rec.st;
        const reg = InvoiceEngine.region(inv.regionId);
        const t = InvoiceEngine.totals(inv, st);
        const cust = InvoiceEngine.customerById(st, inv.customerId) || { id: '', name: '', taxId: '', email: '', phone: '', address: '' };
        bodyHtml = `
          <div class="ds-sec">
            <h4>Header &amp; dates</h4>
            <div class="grid2">
              <label class="field span2"><span>Header title</span><input data-ds-inv="headerTitle" value="${escHtml(inv.headerTitle || (inv.kind === 'bill' ? 'BILL' : (reg.taxSystem === 'gst' ? 'TAX INVOICE' : 'INVOICE')))}" /></label>
              <label class="field"><span>Invoice no.</span><input data-ds-inv="number" value="${escHtml(inv.number || '')}" /></label>
              <label class="field"><span>Date</span><input type="date" data-ds-inv="date" value="${escHtml(inv.date || '')}" /></label>
              <label class="field"><span>Due date</span><input type="date" data-ds-inv="dueDate" value="${escHtml(inv.dueDate || '')}" /></label>
              <label class="field"><span>PO / Ref</span><input data-ds-inv="poNumber" value="${escHtml(inv.poNumber || '')}" /></label>
            </div>
            <div class="ds-checks">
              <label class="check-pill"><input type="checkbox" data-ds-inv-chk="showHeader" ${inv.showHeader !== false ? 'checked' : ''} /> <span>Header</span></label>
              <label class="check-pill"><input type="checkbox" data-ds-inv-chk="showFooter" ${inv.showFooter !== false ? 'checked' : ''} /> <span>Footer</span></label>
            </div>
          </div>
          <div class="ds-sec">
            <h4>Customer / Bill to</h4>
            ${st.customers && st.customers.length ? `<label class="field"><span>Saved customers</span>
              <select data-ds-inv-cust-pick>
                <option value="">+ New / Custom customer</option>
                ${st.customers.map((c) => `<option value="${escHtml(c.id)}" ${c.id === inv.customerId ? 'selected' : ''}>${escHtml(c.name || 'Unnamed')}</option>`).join('')}
              </select>
            </label>` : ''}
            <div class="grid2">
              <label class="field span2"><span>Customer name</span><input data-ds-cust="name" value="${escHtml(cust.name || '')}" placeholder="Client or company name" /></label>
              <label class="field"><span>Tax ID / GSTIN</span><input data-ds-cust="taxId" value="${escHtml(cust.taxId || '')}" /></label>
              <label class="field"><span>Email</span><input data-ds-cust="email" value="${escHtml(cust.email || '')}" /></label>
              <label class="field span2"><span>Billing address</span><input data-ds-cust="address" value="${escHtml(cust.address || '')}" /></label>
            </div>
          </div>
          <div class="ds-sec">
            <h4>Line items <small id="dsInvTotalBadge">${escHtml(InvoiceEngine.money(t.netPayable, t.currency))}</small></h4>
            <div class="ds-items">
              ${(inv.items || []).map((it, i) => `<div class="ds-item-card">
                <div class="ds-item-top">
                  <input type="text" data-ds-item="${i}" data-k="description" value="${escHtml(it.description || '')}" placeholder="Description" />
                  <button type="button" class="icon-btn" data-ds-del-item="${i}" aria-label="Remove line item">${icoSvg('close', '×')}</button>
                </div>
                <div class="ds-item-grid">
                  <label><span>Qty</span><input type="number" step="any" data-ds-item="${i}" data-k="qty" value="${it.qty ?? 1}" /></label>
                  <label><span>Rate</span><input type="number" step="any" data-ds-item="${i}" data-k="rate" value="${it.rate ?? 0}" /></label>
                  <label><span>Tax %</span><input type="number" step="any" data-ds-item="${i}" data-k="taxRate" value="${it.taxRate ?? reg.defaultRate}" /></label>
                  <label><span>HSN</span><input type="text" data-ds-item="${i}" data-k="hsn" value="${escHtml(it.hsn || '')}" /></label>
                </div>
              </div>`).join('')}
            </div>
            <button type="button" class="btn mini block-btn" data-ds-act="add-inv-item">+ Add line item</button>
          </div>
          <div class="ds-sec">
            <h4>Terms &amp; notes</h4>
            <div class="grid2">
              <label class="field span2"><span>Payment terms</span><textarea rows="2" data-ds-inv="terms">${escHtml(inv.terms || '')}</textarea></label>
              <label class="field span2"><span>Notes</span><textarea rows="2" data-ds-inv="notes">${escHtml(inv.notes || '')}</textarea></label>
            </div>
          </div>
          <div class="ds-foot-cta">
            <button type="button" class="btn primary block-btn" data-ds-act="goto-preview">Save &amp; view preview →</button>
          </div>`;
      } else {
        const doc = rec.doc;
        const td = b ? b.findType(doc.type) : {};
        const team = (ws && ws.team) || [];
        const person = team.find((p) => p.id === doc.employeeId) || team[0] || {};
        const papers = b ? b.papers() : { a4: { label: 'A4' } };
        const fields = Array.isArray(td.fields) ? td.fields : [];
        const isCv = doc.type === 'cv';
        const cvData = isCv ? (doc.cv && typeof doc.cv === 'object' ? doc.cv : { education: [], experience: [], skills: [] }) : null;
        if (isCv && !doc.cv) doc.cv = cvData;
        const cvEdu = isCv && Array.isArray(cvData.education) ? cvData.education : [];
        const cvExp = isCv && Array.isArray(cvData.experience) ? cvData.experience : [];
        const cvSkills = isCv && Array.isArray(cvData.skills) ? cvData.skills : [];
        bodyHtml = `
          ${isCv ? '' : `<div class="ds-sec">
            <h4>Header &amp; recipient</h4>
            <div class="grid2">
              ${team.length ? `<label class="field span2"><span>Person / Recipient</span>
                <select data-ds-doc="employeeId">
                  ${team.map((p) => `<option value="${escHtml(p.id)}" ${p.id === doc.employeeId ? 'selected' : ''}>${escHtml(p.name || 'Unnamed')} (${escHtml(p.designation || 'Staff')})</option>`).join('')}
                </select>
              </label>` : ''}
              <label class="field span2"><span>Recipient name</span><input data-ds-person="name" value="${escHtml(person.name || '')}" /></label>
              <label class="field"><span>Designation</span><input data-ds-person="designation" value="${escHtml(person.designation || '')}" /></label>
              <label class="field"><span>Department</span><input data-ds-person="department" value="${escHtml(person.department || '')}" /></label>
              <label class="field span2"><span>Header / Subject</span><input data-ds-doc="subject" value="${escHtml(doc.subject || td.subject || '')}" /></label>
              <label class="field"><span>${doc.type === 'payslip' ? 'Pay period' : 'Issue date'}</span>
                <input type="${doc.type === 'payslip' ? 'month' : 'date'}" data-ds-doc="${doc.type === 'payslip' ? 'period' : 'date'}" value="${escHtml(doc.type === 'payslip' ? (doc.period || '') : (doc.date || ''))}" />
              </label>
              <label class="field"><span>Reference no.</span><input data-ds-doc="refNo" value="${escHtml(doc.refNo || '')}" /></label>
              <label class="field"><span>Place</span><input data-ds-doc="place" value="${escHtml(doc.place || '')}" /></label>
              <label class="field"><span>Paper</span>
                <select data-ds-doc="paper">
                  ${Object.keys(papers).map((k) => `<option value="${k}" ${(doc.paper || 'a4') === k ? 'selected' : ''}>${escHtml(papers[k].label)}</option>`).join('')}
                </select>
              </label>
            </div>
            <div class="ds-checks">
              <label class="check-pill"><input type="checkbox" data-ds-doc-chk="showHeader" ${doc.showHeader !== false ? 'checked' : ''} /> <span>Header</span></label>
              <label class="check-pill"><input type="checkbox" data-ds-doc-chk="showFooter" ${doc.showFooter !== false ? 'checked' : ''} /> <span>Footer</span></label>
            </div>
          </div>`}
          ${fields.length ? `<div class="ds-sec">
            <h4>${isCv ? 'Header &amp; career objective' : 'Document particulars'}</h4>
            <div class="grid2">
              ${fields.map((f) => {
                const rawV = (doc.fields && doc.fields[f.k] != null) ? doc.fields[f.k] : (f.def || '');
                const v = /\{\{[^}]+\}\}/.test(String(rawV)) ? '' : rawV;
                const ph = f.ph && !/\{\{[^}]+\}\}/.test(String(f.ph)) ? f.ph : f.label;
                if (f.type === 'select' && Array.isArray(f.options)) {
                  return `<label class="field"><span>${escHtml(f.label)}</span><select data-ds-field="${escHtml(f.k)}">${f.options.map((o) => `<option value="${escHtml(o)}" ${String(v) === String(o) ? 'selected' : ''}>${escHtml(o)}</option>`).join('')}</select></label>`;
                }
                if (f.type === 'textarea') {
                  return `<label class="field span2"><span>${escHtml(f.label)}</span><textarea rows="3" data-ds-field="${escHtml(f.k)}" placeholder="${escHtml(ph)}">${escHtml(v)}</textarea></label>`;
                }
                return `<label class="field${isCv && f.k === 'address' ? ' span2' : ''}"><span>${escHtml(f.label)}</span><input type="${escHtml(f.type === 'date' ? 'date' : (f.type === 'number' ? 'number' : 'text'))}" data-ds-field="${escHtml(f.k)}" value="${escHtml(v)}" placeholder="${escHtml(ph)}" /></label>`;
              }).join('')}
            </div>
          </div>` : ''}
          ${isCv ? `
            <div class="ds-sec">
              <h4>Education and awards</h4>
              <div class="cv-ed-list">
                ${cvEdu.map((item, i) => `
                  <div class="cv-ed-card">
                    <div class="cv-ed-card-head">
                      <span>Education #${i + 1}</span>
                      <button type="button" class="drop" data-ds-cv-del="education" data-ds-cv-idx="${i}" title="Remove">✕</button>
                    </div>
                    <div class="grid2">
                      <label class="field span2"><span>Degree / institution</span><input data-ds-cv-arr="education" data-ds-cv-idx="${i}" data-ds-cv-k="title" value="${escHtml(item.title || '')}" /></label>
                      <label class="field span2"><span>Period</span><input data-ds-cv-arr="education" data-ds-cv-idx="${i}" data-ds-cv-k="period" value="${escHtml(item.period || '')}" /></label>
                      <label class="field span2"><span>Grades &amp; awards (prefix bullets with "- ")</span><textarea rows="2" data-ds-cv-arr="education" data-ds-cv-idx="${i}" data-ds-cv-k="details">${escHtml(item.details || '')}</textarea></label>
                    </div>
                  </div>`).join('') || '<p class="ds-hint">No education entries yet.</p>'}
              </div>
              <button type="button" class="btn mini block-btn" data-ds-cv-add="education">+ Add education / award</button>
            </div>
            <div class="ds-sec">
              <h4>Relevant experience</h4>
              <div class="cv-ed-list">
                ${cvExp.map((item, i) => `
                  <div class="cv-ed-card">
                    <div class="cv-ed-card-head">
                      <span>Experience #${i + 1}</span>
                      <button type="button" class="drop" data-ds-cv-del="experience" data-ds-cv-idx="${i}" title="Remove">✕</button>
                    </div>
                    <div class="grid2">
                      <label class="field span2"><span>Organisation &amp; role</span><input data-ds-cv-arr="experience" data-ds-cv-idx="${i}" data-ds-cv-k="title" value="${escHtml(item.title || '')}" /></label>
                      <label class="field span2"><span>Period</span><input data-ds-cv-arr="experience" data-ds-cv-idx="${i}" data-ds-cv-k="period" value="${escHtml(item.period || '')}" /></label>
                      <label class="field span2"><span>Bullets (one per line)</span><textarea rows="3" data-ds-cv-arr="experience" data-ds-cv-idx="${i}" data-ds-cv-k="bullets">${escHtml(item.bullets || '')}</textarea></label>
                    </div>
                  </div>`).join('') || '<p class="ds-hint">No experience entries yet.</p>'}
              </div>
              <button type="button" class="btn mini block-btn" data-ds-cv-add="experience">+ Add experience</button>
            </div>
            <div class="ds-sec">
              <h4>Additional skills &amp; interests</h4>
              <div class="cv-ed-list">
                ${cvSkills.map((item, i) => `
                  <div class="cv-skill-row-ed">
                    <input data-ds-cv-arr="skills" data-ds-cv-idx="${i}" data-ds-cv-k="label" value="${escHtml(item.label || '')}" placeholder="Category" />
                    <input data-ds-cv-arr="skills" data-ds-cv-idx="${i}" data-ds-cv-k="value" value="${escHtml(item.value || '')}" placeholder="Details" />
                    <button type="button" class="drop" data-ds-cv-del="skills" data-ds-cv-idx="${i}" title="Remove">✕</button>
                  </div>`).join('') || '<p class="ds-hint">No skills or interests yet.</p>'}
              </div>
              <button type="button" class="btn mini block-btn" data-ds-cv-add="skills">+ Add skill / interest</button>
            </div>
          ` : ''}
          <div class="ds-foot-cta">
            <button type="button" class="btn primary block-btn" data-ds-act="${hasBodyTab ? 'goto-body' : 'goto-preview'}">${hasBodyTab ? 'Save details &amp; edit body →' : 'Save &amp; view preview →'}</button>
          </div>`;
      }
    } else if (panel === 'body' && rec.engine === 'doc') {
      const doc = rec.doc;
      const bp = doc.type === 'custom' && doc.blueprint ? doc.blueprint : null;
      const sections = (bp && bp.sections) || [];
      const bodySec = sections.find((s) => s.id === 'body');
      const syncedBody = bodySec ? bodySec.bodyTemplate : sections.map((s) => s.bodyTemplate || '').join('\n\n');
      const rawShownBody = (doc.body && String(doc.body).trim()) ? doc.body : syncedBody;
      const shownBody = String(rawShownBody || '').replace(/\{\{[a-zA-Z0-9_.-]+\}\}/g, '').trim();
      const td = b ? b.findType(doc.type) : {};
      const subjectVal = (bp && bp.values && bp.values.subject != null ? bp.values.subject : '') || doc.subject || td.subject || bp?.title || '';
      const hasSubjectBp = bp && Array.isArray(bp.fields) && bp.fields.some((f) => f.key === 'subject');
      const hasManualBodyLock = bp && Array.isArray(bp.userTouchedFields) && bp.userTouchedFields.includes('__body_manual__');
      bodyHtml = `
        <div class="ds-sec">
          <h4>Header &amp; body</h4>
          <p class="ds-hint">${bp && bp.mode === 'dynamic'
            ? 'Synced from Details until you edit directly below or in chat. Your manual edits stay protected.'
            : 'Edit the document subject and body paragraphs directly here or through the Edit body step in chat.'}</p>
          <div class="grid2">
            <label class="field span2"><span>Header / Subject</span>
              <input type="text" ${hasSubjectBp ? 'data-ds-bp="subject"' : 'data-ds-doc="subject"'} value="${escHtml(subjectVal)}" placeholder="Document subject…" />
            </label>
            <label class="field span2"><span>Body text</span>
              <textarea rows="12" class="ds-body-ta" ${bp ? 'data-ds-bp-body' : 'data-ds-doc="body"'} placeholder="Edit document body…">${escHtml(shownBody || '')}</textarea>
            </label>
          </div>
          <div class="ds-row" style="margin-top:8px">
            <button type="button" class="btn mini primary" data-ds-act="ai-draft-body">${icoSvg('sparkle', '')} Draft body with AI</button>
            <button type="button" class="btn mini" data-ds-act="edit-in-chat">${icoSvg('edit', '')} Edit body in chat</button>
            ${bp && bp.mode === 'dynamic' ? `<button type="button" class="btn mini ghost" data-ds-act="reset-body-sync" ${hasManualBodyLock ? '' : 'title="Re-generate body prose from Details fields"'}>Sync from details</button>` : ''}
          </div>
        </div>
        <div class="ds-foot-cta">
          <button type="button" class="btn primary block-btn" data-ds-act="goto-preview">Save &amp; view preview →</button>
        </div>`;
    } else if (panel === 'stamp') {
      const targetDoc = rec.engine === 'invoice' ? rec.inv : rec.doc;
      const placedIds = new Set((targetDoc.stamps || []).map((p) => p.stampId));
      const stamps = b ? b.stamps() : [];
      const presets = b ? b.stampPresets() : [];
      if (!laiState.stampDraft && b) laiState.stampDraft = b.defaultStampDraft();
      const draft = laiState.stampDraft || { top: brand.name || 'OFFICIAL SEAL', center: 'APPROVED', footer: brand.city || '', ink: '#1d4ed8', shape: 'round', date: true };
      bodyHtml = `
        <div class="ds-sec">
          <h4>Quick stamp presets</h4>
          <div class="ds-preset-row">
            ${presets.map((p) => `<button type="button" class="btn mini" style="border-color:${p.ink};color:${p.ink}" data-ds-preset="${escHtml(p.center)}" data-ds-ink="${escHtml(p.ink)}">${escHtml(p.center)}</button>`).join('')}
          </div>
        </div>
        ${stamps.length ? `<div class="ds-sec">
          <h4>Saved stamps</h4>
          <div class="ds-stamp-list">
            ${stamps.filter((s) => s.kind !== 'signature').map((s) => {
              const on = placedIds.has(s.id);
              return `<div class="ds-stamp-row ${on ? 'is-on' : ''}">
                <img src="${escHtml(s.dataUrl)}" alt="${escHtml(s.name)}" />
                <span><b>${escHtml(s.name)}</b><small>${on ? 'Applied on document' : 'Click to place'}</small></span>
                <button type="button" class="btn mini ${on ? 'ghost' : 'primary'}" data-ds-toggle-stamp="${escHtml(s.id)}">${on ? 'Remove' : 'Apply'}</button>
              </div>`;
            }).join('') || '<p class="ds-hint">Create a custom stamp below or pick a preset above.</p>'}
          </div>
        </div>` : ''}
        <div class="ds-sec">
          <h4>Custom stamp maker</h4>
          <div class="ds-stamp-preview-wrap"><canvas id="dsStampPreviewCanvas" width="140" height="140"></canvas></div>
          <div class="grid2">
            <label class="field span2"><span>Top text</span><input data-ds-sd="top" value="${escHtml(draft.top || '')}" /></label>
            <label class="field"><span>Center word</span><input data-ds-sd="center" value="${escHtml(draft.center || 'APPROVED')}" /></label>
            <label class="field"><span>Bottom text</span><input data-ds-sd="footer" value="${escHtml(draft.footer || '')}" /></label>
            <label class="field"><span>Shape</span>
              <select data-ds-sd="shape">
                <option value="round" ${draft.shape === 'round' ? 'selected' : ''}>Round seal</option>
                <option value="rect" ${draft.shape === 'rect' ? 'selected' : ''}>Rectangle</option>
              </select>
            </label>
            <label class="field"><span>Ink</span><input type="color" data-ds-sd="ink" value="${escHtml(draft.ink || '#1d4ed8')}" /></label>
          </div>
          <label class="check-pill" style="margin-top:6px"><input type="checkbox" data-ds-sd-chk="date" ${draft.date ? 'checked' : ''} /> <span>Print current date</span></label>
          <div class="ds-row" style="margin-top:10px">
            <button type="button" class="btn primary" data-ds-act="make-apply-stamp">Create &amp; apply</button>
            <label class="btn mini ghost" for="dsStampUpload">Upload image</label>
            <input type="file" id="dsStampUpload" accept="image/*" hidden />
          </div>
        </div>
        <div class="ds-foot-cta">
          <button type="button" class="btn primary block-btn" data-ds-act="goto-preview">Done &amp; preview →</button>
        </div>`;
    }

    // Universal document layer: custom docs share this sidebar; missing-field chips, conflicts and AI rings are layered on top.
    const bpForSidebar = rec.engine === 'emailsig' ? null : dsBlueprint();
    if (panel === 'details' && rec.engine === 'doc' && rec.doc.type === 'custom' && rec.doc.blueprint) {
      bodyHtml = dsConflictBannerHtml(sess) + dsCustomDetailsHtml(rec.doc, bpForSidebar || rec.doc.blueprint);
    } else if (panel === 'details' && rec.engine !== 'emailsig' && (sess.conflicts || []).length) {
      bodyHtml = dsConflictBannerHtml(sess) + bodyHtml;
    }

    host.innerHTML = `
      <div class="rd-panel ds-panel" data-ds-panel="${escHtml(panel)}">
        <div class="rd-head ds-head">
          <div class="rd-title">
            <h2 title="${escHtml(titleText)}">${escHtml(titleText)}</h2>
          </div>
          <button type="button" class="btn mini primary" data-ds-act="goto-preview" title="Open Save &amp; Preview modal">Preview</button>
          <button type="button" class="btn mini ghost ds-undo-btn" data-ds-act="undo" ${sess.undo && sess.undo.canUndo() ? '' : 'disabled'} title="Undo the last change (10 steps)">Undo</button>
          <button type="button" class="btn mini ghost" data-chat-side-tab="history" title="Back to chat history">Chats</button>
          <button type="button" class="btn mini ghost" data-ds-act="back-to-chat" title="Back to Quik chat">Chat</button>
          <button type="button" class="icon-btn" data-ds-act="close" aria-label="Close panel">${icoSvg('close', '×')}</button>
        </div>
        <div class="ds-tabs" role="tablist" aria-label="Document studio sections">
          ${tabs.map(([id, lbl]) => `<button type="button" role="tab" aria-selected="${id === panel}" class="ds-tab ${id === panel ? 'is-on' : ''}" data-ds-tab="${id}">${escHtml(lbl)}</button>`).join('')}
        </div>
        <div class="ds-body">
          ${bodyHtml}
        </div>
      </div>`;

    if (prevScroll > 0) {
      const nextBody = host.querySelector('.ds-body');
      if (nextBody) nextBody.scrollTop = prevScroll;
    }
    if (prevHostScroll > 0) host.scrollTop = prevHostScroll;
    if (samePanel) {
      if (dsFocusSel) {
        const nextFocus = host.querySelector(dsFocusSel);
        if (nextFocus && typeof nextFocus.focus === 'function') {
          try { nextFocus.focus({ preventScroll: true }); } catch (err) { nextFocus.focus(); }
          if (dsSs != null && typeof nextFocus.setSelectionRange === 'function') {
            try { nextFocus.setSelectionRange(dsSs, dsSe); } catch (err) { /* ignore */ }
          }
        }
      }
      if (prevScroll > 0) {
        const nextBody2 = host.querySelector('.ds-body');
        if (nextBody2) nextBody2.scrollTop = prevScroll;
      }
      window.scrollTo(winX, winY);
    }

    if (panel === 'templates') {
      dsObserveMiniSheets(host);
    } else if (panel === 'stamp' && b && typeof b.drawStamp === 'function') {
      const cv = host.querySelector('#dsStampPreviewCanvas');
      if (cv) b.drawStamp(cv, laiState.stampDraft || b.defaultStampDraft());
    }

    dsDecorateSidebar(host, bpForSidebar);
    if (!laiState.running) dsSetMascot('waiting_for_user', { copy: 'Waiting while you check the sidebar →' });
    dsSyncMascot();

    if (!host.dataset.dsBound) {
      host.dataset.dsBound = '1';
      bindDocSidebarEvents(host);
    }
  }

  function bindDocSidebarEvents(host) {
    host.addEventListener('click', (e) => {
      if (!host.querySelector('.ds-panel')) return;
      const b = dsBridge();
      const rec = dsResolveRecord();

      const tabBtn = e.target.closest('[data-ds-tab]');
      if (tabBtn && laiState.docSession) {
        laiState.docSession.sidebarPanel = tabBtn.dataset.dsTab;
        dsRenderSidebar(host);
        return;
      }

      const missBtn = e.target.closest('[data-ds-missing]');
      if (missBtn && laiState.docSession) {
        const tab = missBtn.dataset.dsMissingTab || 'details';
        laiState.docSession.sidebarPanel = tab === 'body' ? 'details' : tab;
        dsRenderSidebar(host);
        const wantKey = missBtn.dataset.dsMissing || '';
        requestAnimationFrame(() => {
          let el = null;
          try { el = host.querySelector(`[data-field-key="${String(wantKey).replace(/"/g, '')}"]`); } catch (err) { el = null; }
          if (!el) el = host.querySelector('.ds-body input, .ds-body textarea, .ds-body select');
          if (el) {
            try { el.scrollIntoView({ block: 'center' }); } catch (err) { /* ignore */ }
            el.focus();
            if (el.select) { try { el.select(); } catch (err) { /* ignore */ } }
          }
        });
        return;
      }

      const conflictBtn = e.target.closest('[data-ds-conflict]');
      if (conflictBtn && laiState.docSession) {
        const sessC = dsEnsureSessionExtras(laiState.docSession);
        const docsC = qhDocs();
        const key = conflictBtn.dataset.dsConflict;
        const choice = conflictBtn.dataset.dsChoice === 'ai' ? 'ai' : 'mine';
        const item = (sessC.conflicts || []).find((c) => c.key === key);
        const bpC = dsBlueprint();
        if (item && bpC && docsC) {
          const nextBp = docsC.resolvePatchConflict(bpC, key, choice, item.proposed);
          if (rec && rec.engine === 'doc' && rec.doc.type === 'custom') {
            rec.doc.blueprint = nextBp;
            rec.doc.updatedAt = new Date().toISOString();
            if (b) b.save();
          } else {
            dsWriteBlueprint(nextBp, [key]);
          }
          if (choice === 'ai' && !sessC.aiFilled.includes(key)) sessC.aiFilled.push(key);
          if (choice === 'mine' && !sessC.touched.includes(key)) sessC.touched.push(key);
        }
        sessC.conflicts = (sessC.conflicts || []).filter((c) => c.key !== key);
        if (typeof toast === 'function') toast(choice === 'ai' ? 'Kept the AI value for that field.' : 'Kept your value for that field.');
        dsRenderSidebar(host);
        return;
      }

      const tplBtn = e.target.closest('[data-ds-tpl]');
      if (tplBtn && rec && rec.engine === 'doc' && b) {
        const tplId = tplBtn.dataset.dsTpl;
        const sessT = dsEnsureSessionExtras(laiState.docSession);
        dsPushUndo();
        // Lossless switch: field values live outside the template, canonical Branding/People values stay bound.
        rec.doc.template = tplId;
        if (rec.doc.type === 'custom' && rec.doc.blueprint) {
          rec.doc.blueprint = Object.assign({}, rec.doc.blueprint, { templateId: tplId, version: (rec.doc.blueprint.version || 0) + 1 });
        }
        rec.doc.updatedAt = new Date().toISOString();
        b.save();
        if (sessT && sessT.aiFilled) sessT.aiFilled = [];
        dsRenderSidebar(host);
        if (typeof toast === 'function') toast('Template switched. Your filled fields and branding are kept.');
        return;
      }

      const lhBtn = e.target.closest('[data-ds-lh]');
      if (lhBtn && b) {
        b.applyBrand({ letterhead: lhBtn.dataset.dsLh });
        if (rec && rec.engine === 'doc') rec.doc.updatedAt = new Date().toISOString();
        dsRenderSidebar(host);
        return;
      }

      const esLayoutBtn = e.target.closest('[data-ds-es-layout]');
      if (esLayoutBtn && window.EmailSigUI) {
        window.EmailSigUI.set({ layout: esLayoutBtn.dataset.dsEsLayout });
        dsRenderSidebar(host);
        return;
      }

      const esAccentBtn = e.target.closest('[data-ds-es-accent]');
      if (esAccentBtn && window.EmailSigUI) {
        window.EmailSigUI.set({ accent: esAccentBtn.dataset.dsEsAccent });
        dsRenderSidebar(host);
        return;
      }

      const toneBtn = e.target.closest('[data-ds-tone]');
      if (toneBtn && rec) {
        const val = toneBtn.dataset.dsTone || '';
        if (rec.engine === 'invoice') {
          rec.inv.tone = val;
          InvoiceEngine.persist();
        } else {
          rec.doc.templateOpts = { ...(rec.doc.templateOpts || {}), tone: val };
          if (b) b.save();
        }
        dsRenderSidebar(host);
        return;
      }

      const densBtn = e.target.closest('[data-ds-density]');
      if (densBtn && rec) {
        const val = densBtn.dataset.dsDensity || '';
        if (rec.engine === 'invoice') {
          rec.inv.density = val;
          InvoiceEngine.persist();
        } else {
          rec.doc.templateOpts = { ...(rec.doc.templateOpts || {}), density: val };
          if (b) b.save();
        }
        dsRenderSidebar(host);
        return;
      }

      const delItemBtn = e.target.closest('[data-ds-del-item]');
      if (delItemBtn && rec && rec.engine === 'invoice') {
        const idx = Number(delItemBtn.dataset.dsDelItem);
        rec.inv.items.splice(idx, 1);
        InvoiceEngine.persist();
        dsRenderSidebar(host);
        return;
      }

      const presetBtn = e.target.closest('[data-ds-preset]');
      if (presetBtn && b && rec) {
        const label = presetBtn.dataset.dsPreset || 'APPROVED';
        const ink = presetBtn.dataset.dsInk || '#1d4ed8';
        const targetObj = rec.engine === 'invoice' ? rec.inv : rec.doc;
        const existing = (b.stamps() || []).find((s) => String(s.name || '').toUpperCase() === label.toUpperCase());
        const stamp = existing || b.createStamp({ ...(b.defaultStampDraft()), center: label, ink }, label);
        b.placeStampOnDoc(targetObj, stamp.id);
        if (rec.engine === 'invoice') InvoiceEngine.persist();
        if (laiState.docSession) laiState.docSession.completed.stamped = true;
        if (typeof toast === 'function') toast(`Applied "${label}" stamp.`);
        dsRenderSidebar(host);
        return;
      }

      const stampToggle = e.target.closest('[data-ds-toggle-stamp]');
      if (stampToggle && b && rec) {
        const sid = stampToggle.dataset.dsToggleStamp;
        const targetObj = rec.engine === 'invoice' ? rec.inv : rec.doc;
        const on = (targetObj.stamps || []).some((p) => p.stampId === sid);
        if (on) b.removeStampFromDoc(targetObj, sid);
        else b.placeStampOnDoc(targetObj, sid);
        if (rec.engine === 'invoice') InvoiceEngine.persist();
        if (laiState.docSession && !on) laiState.docSession.completed.stamped = true;
        dsRenderSidebar(host);
        return;
      }

      const cvAddBtn = e.target.closest('[data-ds-cv-add]');
      if (cvAddBtn && rec && rec.engine === 'doc' && b) {
        const sec = cvAddBtn.dataset.dsCvAdd;
        rec.doc.cv = rec.doc.cv && typeof rec.doc.cv === 'object' ? rec.doc.cv : { education: [], experience: [], skills: [] };
        if (sec === 'education') {
          rec.doc.cv.education = Array.isArray(rec.doc.cv.education) ? rec.doc.cv.education : [];
          rec.doc.cv.education.push({ title: '', period: '', details: '' });
        } else if (sec === 'experience') {
          rec.doc.cv.experience = Array.isArray(rec.doc.cv.experience) ? rec.doc.cv.experience : [];
          rec.doc.cv.experience.push({ title: '', period: '', bullets: '' });
        } else if (sec === 'skills') {
          rec.doc.cv.skills = Array.isArray(rec.doc.cv.skills) ? rec.doc.cv.skills : [];
          rec.doc.cv.skills.push({ label: '', value: '' });
        }
        rec.doc.updatedAt = new Date().toISOString();
        b.save();
        dsRenderSidebar(host);
        return;
      }

      const cvDelBtn = e.target.closest('[data-ds-cv-del]');
      if (cvDelBtn && rec && rec.engine === 'doc' && b) {
        const sec = cvDelBtn.dataset.dsCvDel;
        const idx = Number(cvDelBtn.dataset.dsCvIdx);
        const arr = rec.doc.cv && rec.doc.cv[sec];
        if (Array.isArray(arr) && idx >= 0 && idx < arr.length) {
          arr.splice(idx, 1);
          rec.doc.updatedAt = new Date().toISOString();
          b.save();
          dsRenderSidebar(host);
        }
        return;
      }

      const actBtn = e.target.closest('[data-ds-act]');
      if (!actBtn) return;
      const act = actBtn.dataset.dsAct;
      if (act === 'close') { dsCloseSidebar(); return; }
      if (act === 'undo') { dsUndoDoc(); return; }
      if (act === 'tpl-done') { dsOnTemplateChosen(); return; }
      if (act === 'brand-done') { dsOnBrandingCaptured(); return; }
      if (act === 'clear-logo' && b) { b.applyBrand({ logo: '' }); dsRenderSidebar(host); return; }
      if (act === 'add-inv-item' && rec && rec.engine === 'invoice') {
        const reg = InvoiceEngine.region(rec.inv.regionId);
        rec.inv.items.push(InvoiceEngine.blankItem(reg));
        InvoiceEngine.persist();
        dsRenderSidebar(host);
        return;
      }
      if (act === 'goto-body') {
        if (laiState.docSession) laiState.docSession.completed.details = true;
        dsOpenSidebar('body');
        const nextHost = document.getElementById('docsSidebar');
        const ta = nextHost && nextHost.querySelector('.ds-body-ta');
        if (ta) setTimeout(() => ta.focus(), 40);
        return;
      }
      if (act === 'goto-stamp') {
        dsOpenSidebar('stamp');
        return;
      }
      if (act === 'reset-body-sync' && rec && rec.engine === 'doc' && rec.doc.blueprint && b) {
        dsPushUndo();
        let bpSync = rec.doc.blueprint;
        bpSync.userTouchedFields = (bpSync.userTouchedFields || []).filter((k) => k !== '__body_manual__');
        const intentApiR = qhIntent();
        if (intentApiR && typeof intentApiR.syncDynamicBlueprintContent === 'function') {
          bpSync = intentApiR.syncDynamicBlueprintContent(bpSync, { forceBody: true });
          rec.doc.blueprint = bpSync;
        }
        rec.doc.body = '';
        rec.doc.updatedAt = new Date().toISOString();
        b.save();
        dsRenderSidebar(host);
        if (typeof toast === 'function') toast('Body re-synced from Details.');
        return;
      }
      if (act === 'goto-preview') {
        if (laiState.docSession) {
          laiState.docSession.completed.details = true;
          const sessG = dsEnsureSessionExtras(laiState.docSession);
          if (sessG && sessG.aiFilled) sessG.aiFilled = [];
        }
        dsOpenPreviewModal(rec);
        dsPulseMascot('preview_ready');
        dsPostAssistant(`Checkpoint saved · ${dsRecordTitle()} — opened Save & preview modal.`, {
          widget: { kind: 'action-chips', chips: [{ label: 'Open preview & save →', act: 'open-preview', primary: true, icon: 'doc' }, { label: 'Finish document', act: 'finish-doc' }] },
        });
        return;
      }
      if (act === 'make-apply-stamp' && b && rec) {
        const draft = laiState.stampDraft || b.defaultStampDraft();
        const stamp = b.createStamp(draft, draft.center || 'Custom seal');
        const targetObj = rec.engine === 'invoice' ? rec.inv : rec.doc;
        b.placeStampOnDoc(targetObj, stamp.id);
        if (rec.engine === 'invoice') InvoiceEngine.persist();
        if (laiState.docSession) laiState.docSession.completed.stamped = true;
        if (typeof toast === 'function') toast('Custom stamp created and applied.');
        dsRenderSidebar(host);
        return;
      }
      if (act === 'export-pdf' && rec) {
        if (!dsGuardExport(host)) return;
        if (rec.engine === 'emailsig' && window.EmailSigUI) window.EmailSigUI.downloadHtml();
        else if (rec.engine === 'invoice') dsDownloadInvoiceHtml(rec.inv, rec.st);
        else if (b && rec.doc) b.openPdfExport(rec.doc);
        dsPostPostFinishChips();
        return;
      }
      if (act === 'es-copy-rich' && window.EmailSigUI) { window.EmailSigUI.copyRich(); return; }
      if (act === 'es-copy-html' && window.EmailSigUI) { window.EmailSigUI.copyHtml(); return; }
      if (act === 'print-doc' && rec) {
        if (!dsGuardExport(host)) return;
        if (rec.engine === 'invoice') dsPrintOrPdfInvoice(rec.inv, rec.st);
        else if (b) b.printDoc(rec.doc);
        return;
      }
      if (act === 'back-to-chat') {
        openPanel({ sidebar: true });
        return;
      }
      if (act === 'edit-in-chat') {
        dsOpenInlineTextEditor();
        if (document.body.dataset.view !== 'local-ai') openPanel({ sidebar: true });
        return;
      }
      if (act === 'ai-draft-body') {
        const hostPage = activeChatHost();
        if (document.body.dataset.view !== 'local-ai') openPanel({ sidebar: true });
        const targetPage = activeChatHost() || hostPage;
        if (targetPage) dsRunAiBodyDraft(targetPage, 'Draft and update the document body using all filled details.', '');
        return;
      }
      if (act === 'sign-in-chat') {
        dsOpenInlineSignPad();
        if (document.body.dataset.view !== 'local-ai') openPanel({ sidebar: true });
        return;
      }
    });

    host.addEventListener('input', (e) => {
      if (!host.querySelector('.ds-panel')) return;
      const el = e.target;
      const b = dsBridge();
      const rec = dsResolveRecord();

      if (el.dataset.dsBrand && b) {
        dsNoteFieldTouched(dsBrandKeyToBp(el.dataset.dsBrand));
        b.applyBrand({ [el.dataset.dsBrand]: el.value });
        if (rec && rec.engine === 'emailsig' && window.EmailSigUI) {
          const map = { name: 'company', address: 'address', phone: 'phone', email: 'email', website: 'website', tagline: 'tagline', signatoryName: 'name', signatoryRole: 'role', accent: 'accent' };
          if (map[el.dataset.dsBrand]) window.EmailSigUI.set({ [map[el.dataset.dsBrand]]: el.value });
        }
        return;
      }
      if (el.dataset.dsEs && window.EmailSigUI) {
        window.EmailSigUI.set({ [el.dataset.dsEs]: el.value });
        return;
      }
      if (el.dataset.dsInv && rec && rec.engine === 'invoice') {
        if (['number', 'date', 'dueDate', 'poNumber', 'notes', 'terms'].includes(el.dataset.dsInv)) dsNoteFieldTouched('invoice.' + el.dataset.dsInv);
        rec.inv[el.dataset.dsInv] = el.value;
        rec.inv.updatedAt = new Date().toISOString();
        InvoiceEngine.persist();
        return;
      }
      if (el.dataset.dsCust && rec && rec.engine === 'invoice') {
        let cust = InvoiceEngine.customerById(rec.st, rec.inv.customerId);
        if (!cust) {
          cust = { id: 'cust_' + Date.now().toString(36), name: '', taxId: '', email: '', phone: '', address: '', city: '', state: '', postal: '' };
          rec.st.customers.push(cust);
          rec.inv.customerId = cust.id;
        }
        cust[el.dataset.dsCust] = el.value;
        InvoiceEngine.persist();
        return;
      }
      if (el.dataset.dsItem !== undefined && rec && rec.engine === 'invoice') {
        const it = rec.inv.items[Number(el.dataset.dsItem)];
        if (it) {
          const k = el.dataset.k;
          it[k] = (k === 'qty' || k === 'rate' || k === 'taxRate') ? Number(el.value || 0) : el.value;
          InvoiceEngine.persist();
          const t = InvoiceEngine.totals(rec.inv, rec.st);
          const badge = host.querySelector('#dsInvTotalBadge');
          if (badge) badge.textContent = InvoiceEngine.money(t.netPayable, t.currency);
        }
        return;
      }
      if (el.dataset.dsBp && rec && rec.engine === 'doc' && rec.doc.blueprint) {
        const keyBp = el.dataset.dsBp;
        let bpDoc = rec.doc.blueprint;
        bpDoc.values = bpDoc.values || {};
        bpDoc.values[keyBp] = el.value;
        if (!Array.isArray(bpDoc.userTouchedFields)) bpDoc.userTouchedFields = [];
        if (!bpDoc.userTouchedFields.includes(keyBp)) bpDoc.userTouchedFields.push(keyBp);
        dsNoteFieldTouched(keyBp);
        const sessBp = dsEnsureSessionExtras(laiState.docSession);
        if (sessBp && sessBp.aiFilled) sessBp.aiFilled = sessBp.aiFilled.filter((k) => k !== keyBp);
        if ((keyBp === 'subject' || keyBp === 'complaint_subject') && el.value) { rec.doc.subject = el.value; }
        if (keyBp === 'date' || keyBp === 'letter_date') rec.doc.date = el.value;
        if (keyBp === 'refNo') rec.doc.refNo = el.value;
        if (keyBp === 'place' || keyBp === 'railway_station') rec.doc.place = el.value;
        const intentApi = qhIntent();
        if (bpDoc.mode === 'dynamic' && intentApi && typeof intentApi.syncDynamicBlueprintContent === 'function') {
          bpDoc = intentApi.syncDynamicBlueprintContent(bpDoc);
          rec.doc.blueprint = bpDoc;
          const bodySec = (bpDoc.sections || []).find((s) => s.id === 'body');
          const bodyTa = host.querySelector('[data-ds-bp-body]');
          if (bodySec && bodyTa && !bpDoc.userTouchedFields.includes('__body_manual__')) {
            bodyTa.value = bodySec.bodyTemplate;
          }
        }
        rec.doc.updatedAt = new Date().toISOString();
        if (b) b.save();
        return;
      }
      if (el.hasAttribute('data-ds-bp-body') && rec && rec.engine === 'doc') {
        rec.doc.body = el.value;
        if (rec.doc.blueprint) {
          const bpB = rec.doc.blueprint;
          if (!Array.isArray(bpB.userTouchedFields)) bpB.userTouchedFields = [];
          if (!bpB.userTouchedFields.includes('__body_manual__')) bpB.userTouchedFields.push('__body_manual__');
          const bSec = (bpB.sections || []).find((s) => s.id === 'body');
          if (bSec) bSec.bodyTemplate = el.value;
        }
        rec.doc.updatedAt = new Date().toISOString();
        if (b) b.save();
        return;
      }
      if (el.dataset.dsDoc && rec && rec.engine === 'doc' && b) {
        dsNoteFieldTouched(el.dataset.dsDoc);
        rec.doc[el.dataset.dsDoc] = el.value;
        rec.doc.updatedAt = new Date().toISOString();
        b.save();
        return;
      }
      if (el.dataset.dsPerson && rec && rec.engine === 'doc' && b) {
        dsNoteFieldTouched('recipient.' + el.dataset.dsPerson);
        const ws = b.ws();
        const person = (ws.team || []).find((p) => p.id === rec.doc.employeeId) || ws.team[0];
        if (person) { person[el.dataset.dsPerson] = el.value; b.save(); }
        return;
      }
      if (el.dataset.dsCvArr && rec && rec.engine === 'doc' && b) {
        const sec = el.dataset.dsCvArr;
        const idx = Number(el.dataset.dsCvIdx);
        const k = el.dataset.dsCvK;
        rec.doc.cv = rec.doc.cv && typeof rec.doc.cv === 'object' ? rec.doc.cv : { education: [], experience: [], skills: [] };
        const arr = Array.isArray(rec.doc.cv[sec]) ? rec.doc.cv[sec] : [];
        if (arr[idx] && k) {
          arr[idx][k] = el.value;
          rec.doc.updatedAt = new Date().toISOString();
          b.save();
        }
        return;
      }
      if (el.dataset.dsField && rec && rec.engine === 'doc' && b) {
        dsNoteFieldTouched(el.dataset.dsField);
        rec.doc.fields = rec.doc.fields || {};
        rec.doc.fields[el.dataset.dsField] = el.value;
        rec.doc.updatedAt = new Date().toISOString();
        b.save();
        return;
      }
      if (el.dataset.dsSd && b) {
        laiState.stampDraft = { ...(laiState.stampDraft || b.defaultStampDraft()), [el.dataset.dsSd]: el.value };
        const cv = host.querySelector('#dsStampPreviewCanvas');
        if (cv) b.drawStamp(cv, laiState.stampDraft);
      }
    });

    host.addEventListener('change', (e) => {
      if (!host.querySelector('.ds-panel')) return;
      const el = e.target;
      const b = dsBridge();
      const rec = dsResolveRecord();

      if (el.id === 'dsBrandLogoFile' && el.files && el.files[0] && b) {
        const reader = new FileReader();
        reader.onload = () => {
          b.applyBrand({ logo: String(reader.result || '') });
          dsRenderSidebar(host);
        };
        reader.readAsDataURL(el.files[0]);
        return;
      }
      if (el.id === 'dsStampUpload' && el.files && el.files[0] && b && rec) {
        const file = el.files[0];
        const reader = new FileReader();
        reader.onload = () => {
          const stamp = b.addUploadedStamp(file.name.replace(/\.[^.]+$/, ''), String(reader.result || ''), 'round');
          b.placeStampOnDoc(rec.engine === 'invoice' ? rec.inv : rec.doc, stamp.id);
          if (rec.engine === 'invoice') InvoiceEngine.persist();
          if (laiState.docSession) laiState.docSession.completed.stamped = true;
          dsRenderSidebar(host);
        };
        reader.readAsDataURL(file);
        return;
      }
      if (el.dataset.dsInvChk && rec && rec.engine === 'invoice') {
        rec.inv[el.dataset.dsInvChk] = !!el.checked;
        InvoiceEngine.persist();
        return;
      }
      if (el.dataset.dsDocChk && rec && rec.engine === 'doc' && b) {
        rec.doc[el.dataset.dsDocChk] = !!el.checked;
        b.save();
        return;
      }
      if (el.dataset.dsEsChk && window.EmailSigUI) {
        window.EmailSigUI.set({ [el.dataset.dsEsChk]: !!el.checked });
        return;
      }
      if (el.dataset.dsEs && window.EmailSigUI) {
        window.EmailSigUI.set({ [el.dataset.dsEs]: el.value });
        return;
      }
      if (el.dataset.dsSdChk && b) {
        laiState.stampDraft = { ...(laiState.stampDraft || b.defaultStampDraft()), [el.dataset.dsSdChk]: !!el.checked };
        const cv = host.querySelector('#dsStampPreviewCanvas');
        if (cv) b.drawStamp(cv, laiState.stampDraft);
        return;
      }
      if (el.hasAttribute('data-ds-inv-cust-pick') && rec && rec.engine === 'invoice') {
        rec.inv.customerId = el.value || '';
        InvoiceEngine.persist();
        dsRenderSidebar(host);
        return;
      }
      if (el.dataset.dsBpChk && rec && rec.engine === 'doc' && rec.doc.blueprint) {
        const keyChk = el.dataset.dsBpChk;
        let bpChk = rec.doc.blueprint;
        bpChk.values = bpChk.values || {};
        bpChk.values[keyChk] = !!el.checked;
        if (!Array.isArray(bpChk.userTouchedFields)) bpChk.userTouchedFields = [];
        if (!bpChk.userTouchedFields.includes(keyChk)) bpChk.userTouchedFields.push(keyChk);
        const intentApi = qhIntent();
        if (bpChk.mode === 'dynamic' && intentApi && typeof intentApi.syncDynamicBlueprintContent === 'function') {
          bpChk = intentApi.syncDynamicBlueprintContent(bpChk);
          rec.doc.blueprint = bpChk;
        }
        rec.doc.updatedAt = new Date().toISOString();
        if (b) b.save();
        dsRenderSidebar(host);
        return;
      }
      if (el.tagName === 'SELECT' && el.dataset.dsBp && rec && rec.engine === 'doc' && rec.doc.blueprint) {
        const keySel = el.dataset.dsBp;
        let bpSel = rec.doc.blueprint;
        bpSel.values = bpSel.values || {};
        bpSel.values[keySel] = el.value;
        const intentApi = qhIntent();
        if (bpSel.mode === 'dynamic' && intentApi && typeof intentApi.syncDynamicBlueprintContent === 'function') {
          bpSel = intentApi.syncDynamicBlueprintContent(bpSel);
          rec.doc.blueprint = bpSel;
        }
        rec.doc.updatedAt = new Date().toISOString();
        if (b) b.save();
        dsRenderSidebar(host);
        return;
      }
      if (el.dataset.dsDoc === 'employeeId' && rec && rec.engine === 'doc' && b) {
        rec.doc.employeeId = el.value;
        b.save();
        dsRenderSidebar(host);
      }
    });
  }

  function dsOnTemplateChosen() {
    if (!laiState.docSession) return;
    laiState.docSession.completed.templates = true;
    laiState.docSession.step = 'branding';
    dsCloseSidebar();
    dsPostAssistant(
      'Template applied! Now fill or confirm your branding details (company name, address, contact, tax IDs, logo) in the sidebar.',
      {
        widget: {
          kind: 'action-chips',
          chips: [
            { label: 'Fill branding in sidebar', act: 'open-sidebar', val: 'branding', primary: true, icon: 'brand' },
            { label: 'Keep current branding', act: 'skip-branding' },
          ],
        },
      },
    );
    setTimeout(() => dsOpenSidebar('branding'), 140);
  }

  function dsOnBrandingCaptured() {
    if (!laiState.docSession) return;
    const b = dsBridge();
    const brand = (b && b.ws().brand) || {};
    laiState.docSession.completed.branding = true;
    laiState.docSession.step = 'edit';
    dsCloseSidebar();
    const bits = [brand.name, brand.city, brand.gstin ? `Tax ID: ${brand.gstin}` : '', brand.email].filter(Boolean).join(' · ');
    dsPostAssistant(
      `Captured branding (${bits || 'saved'}). Next, what would you like to customize or add?`,
      {
        widget: {
          kind: 'action-chips',
          chips: [
            { label: 'Edit details & items (Sidebar)', act: 'open-sidebar', val: 'details', primary: true, icon: 'sliders' },
            { label: 'Edit header & body', act: 'edit-text', icon: 'edit' },
            { label: 'Add signature (Pad)', act: 'open-sign', icon: 'signature' },
            { label: 'Add stamp (Sidebar)', act: 'open-sidebar', val: 'stamp', icon: 'stamp' },
            { label: 'Preview & save', act: 'open-preview', icon: 'doc' },
          ],
        },
      },
    );
  }

  function dsOpenInlineSignPad() {
    if (!laiState.docSession) return;
    const b = dsBridge();
    const brand = (b && b.ws().brand) || {};
    dsPostAssistant(
      `Draw your signature below to apply it directly to ${dsRecordTitle()}:`,
      { widget: { kind: 'signature-pad', ink: '#14315c', signer: brand.signatoryName || '', done: false } },
    );
  }

  function dsOpenInlineTextEditor(opts) {
    const rec = dsResolveRecord();
    if (!rec) return;
    const o = opts || {};
    const b = dsBridge();
    const prefillBody = o.bodyVal != null ? String(o.bodyVal) : null;
    if (rec.engine === 'emailsig' && window.EmailSigUI) {
      const sig = rec.sig || {};
      dsPostAssistant(
        `Edit role/title and tagline for ${dsRecordTitle()}:`,
        {
          widget: {
            kind: 'text-edit',
            headerLabel: 'Role / title',
            headerVal: sig.role || '',
            bodyLabel: 'Tagline',
            bodyVal: prefillBody != null ? prefillBody : (sig.tagline || ''),
            done: false,
          },
        },
      );
    } else if (rec.engine === 'invoice') {
      const reg = InvoiceEngine.region(rec.inv.regionId);
      dsPostAssistant(
        `Edit header title and notes/terms for ${dsRecordTitle()}:`,
        {
          widget: {
            kind: 'text-edit',
            headerLabel: 'Invoice header title',
            headerVal: rec.inv.headerTitle || (rec.inv.kind === 'bill' ? 'BILL' : (reg.taxSystem === 'gst' ? 'TAX INVOICE' : 'INVOICE')),
            bodyLabel: 'Invoice notes',
            bodyVal: prefillBody != null ? prefillBody : (rec.inv.notes || ''),
            done: false,
          },
        },
      );
    } else if (rec.doc.type === 'cv') {
      const f = rec.doc.fields || {};
      dsPostAssistant(
        `Edit full name and career objective for ${dsRecordTitle()}:`,
        {
          widget: {
            kind: 'text-edit',
            headerLabel: 'Full name',
            headerVal: f.fullName || '',
            bodyLabel: 'Career objective',
            bodyVal: prefillBody != null ? prefillBody : (f.objective || ''),
            done: false,
          },
        },
      );
    } else {
      const td = b ? b.findType(rec.doc.type) : {};
      const usesNote = rec.doc.type === 'payslip' || rec.doc.type === 'marksheet';
      const bpTe = rec.doc.type === 'custom' && rec.doc.blueprint ? rec.doc.blueprint : null;
      const bodySecTe = bpTe && Array.isArray(bpTe.sections) ? bpTe.sections.find((s) => s.id === 'body') : null;
      const fallbackBodyTe = bodySecTe ? bodySecTe.bodyTemplate : ((bpTe && Array.isArray(bpTe.sections)) ? bpTe.sections.map((s) => s.bodyTemplate || '').join('\n\n') : '');
      const currentHeaderVal = (bpTe && bpTe.values && bpTe.values.subject != null ? String(bpTe.values.subject) : '') || rec.doc.subject || td.subject || bpTe?.title || '';
      const currentBodyVal = prefillBody != null
        ? prefillBody
        : (usesNote ? (rec.doc.note || '') : ((rec.doc.body && String(rec.doc.body).trim()) ? rec.doc.body : fallbackBodyTe));
      if (!usesNote && rec.doc.type !== 'cv') dsOpenSidebar('body');
      dsPostAssistant(
        `Edit header and ${usesNote ? 'footer note' : 'body text'} for ${dsRecordTitle()} (also synced in the Body sidebar tab):`,
        {
          widget: {
            kind: 'text-edit',
            headerLabel: 'Document header / subject',
            headerVal: currentHeaderVal,
            bodyLabel: usesNote ? 'Footer note' : 'Body text',
            bodyVal: currentBodyVal,
            done: false,
          },
        },
      );
    }
    const page = activeChatHost();
    if (page) {
      requestAnimationFrame(() => {
        const boxes = page.querySelectorAll('[data-lai-te-body]');
        const lastBox = boxes[boxes.length - 1];
        if (lastBox && (o.focus === 'body' || prefillBody != null)) {
          lastBox.focus();
          const len = lastBox.value.length;
          try { lastBox.setSelectionRange(len, len); } catch (e) { /* ignore */ }
        }
      });
    }
  }

  /** Idempotent repeat preview (0 LLM tokens): opens the Save document preview modal
      and posts only a compact pill in chat. */
  function dsAckPreviewInSidebar() {
    dsOpenPreviewModal();
    dsPulseMascot('preview_ready');
    const title = dsRecordTitle();
    let text = `Preview ready: ${title}.`;
    let chips = [{ label: 'Open preview & save →', act: 'open-preview', primary: true, icon: 'doc' }];
    const docs = qhDocs();
    if (docs && typeof docs.previewPillMessage === 'function') {
      try { const pill = docs.previewPillMessage(title); text = pill.text; chips = pill.chips; } catch (err) { /* keep fallback */ }
    }
    const last = laiState.messages[laiState.messages.length - 1];
    if (last && last.isPreviewAck) {
      last.text = text;
      last.widget = { kind: 'action-chips', chips };
      const page = activeChatHost();
      if (page) renderLocalAiPage(page);
      persistChatState();
      return;
    }
    dsPostAssistant(text, { isPreviewAck: true, widget: { kind: 'action-chips', chips } });
  }

  /* Match all subtools and document types cleanly */
  const SUBTOOL_ROUTES = [
    { re: /\b(pdf\s*studio|merge\s*pdf|split\s*pdf|reorder\s*pdf|annotate\s*pdf)\b/i, href: '#/pdftools', label: 'PDF Studio', nav: true },
    { re: /\b(scan|ocr|camera\s*scan)\b/i, href: '#/scan', label: 'Scan & OCR', nav: true },
    { re: /\b(image\s*studio|collage|resize\s*image|crop\s*image|stitch\s*image|remove\s*background|bg\s*remover)\b/i, href: '#/imagestudio', label: 'Image Studio', nav: true },
    { re: /\b(bulk|csv|excel\s*batch|batch\s*documents?)\b/i, href: '#/bulk', label: 'Create in Bulk', nav: true },
    { re: /\b(guided\s*setup|document\s*pack|visa\s*pack)\b/i, href: '#/guide', label: 'Guided Setup', nav: true },
    { re: /\b(open|launch|show)\s*(the\s+)?email\s*signature\b/i, href: '#/emailsig', label: 'Email Signature Builder', nav: true },
    { re: /\b(file\s*tools?|compress\s*pdf|protect\s*pdf|pdf\s*password|metadata|exif)\b/i, href: '#/filetools', label: 'File Tools', nav: true },
    { re: /\b(writing\s*tools?|paraphras|grammar\s*check)\b/i, href: '#/writing', label: 'Writing Studio', nav: true },
    { re: /\b(?:open|go\s+to|launch|show|manage|view|switch\s+to)\s+(?:the\s+)?(people(?:\s*(?:&|and)\s*roster)?|roster|team\s*members?|employees(?:\s*list)?)\b|^\s*(?:people\s*(?:&|and)\s*roster|team\s*roster|roster)\s*$/i, href: '#/team', label: 'People & Roster', nav: true },
    { re: /\b(all\s*invoices|invoice\s*list|receivables|payables|reconcil)\b/i, href: '#/invoices', label: 'Invoicing & Books', nav: true },
    { re: /\b(all\s*documents|saved\s*documents|open\s*docs)\b/i, sidebar: 'docs', label: 'Saved Documents Sidebar' },
    { re: /\b(sessions|backups?|snapshots?)\b/i, sidebar: 'sessions', label: 'Sessions & Backups Sidebar' },
    { re: /\b(catalogue|service\s*list|all\s*templates)\b/i, href: '#/services', label: 'Docs Catalogue', nav: true },
  ];

  function matchRequestedDocType(text) {
    const low = String(text || '').toLowerCase().trim();
    const createVerb = /\b(create|make|generate|prepare|build|draft|new|start|issue|write)\b/i.test(low);
    const explicitDocNoun = /\b(document|doc|template|printable|pdf)\b/i.test(low);
    const explicitDocVerb = /\b(create|make|generate|prepare|build|draft|new|start|issue|write|open)\s+(?:me\s+)?(?:a|an|the|new)?\s*(?:[\w-]+\s+){0,3}(?:document|doc|template|printable|pdf)\b/i.test(low);
    const specificTemplateNoun = /\b(cv|curriculum\s*vitae|resume|invoice|tax invoice|gst invoice|sales invoice|vat invoice|purchase\s*bill|vendor\s*bill|proforma|email\s*signature|payslip|salary slip|offer\s+letter|joining\s+letter|relieving\s+letter|experience\s+letter|resignation\s+letter|cover\s+letter|recommendation\s+letter|nda|non-disclosure|marksheet|degree\s+certificate|award\s+certificate|id\s+card)\b/i.test(low);
    if (!explicitDocVerb && !(createVerb && specificTemplateNoun)) return null;

    if (/\b(cv|curriculum\s*vitae)\b/i.test(low)) {
      return { engine: 'doc', type: 'cv', label: 'CV (Curriculum Vitae)', prompt: text };
    }
    if (/\bproforma\b/i.test(low)) return { engine: 'doc', type: 'proformaInvoice', label: 'Proforma Invoice' };
    if (/\bemail\s*signature\b/i.test(low)) {
      return { engine: 'emailsig', type: 'emailsig', label: 'Email Signature' };
    }
    if (/\b(invoice|tax invoice|gst invoice|sales invoice|vat invoice)\b/i.test(low) && !/\b(all|list)\b/i.test(low)) {
      return { engine: 'invoice', kind: 'invoice', type: 'invoice', label: 'Tax Invoice' };
    }
    if (/\b(purchase\s*bill|vendor\s*bill)\b/i.test(low) || (createVerb && /\bbill\b/i.test(low))) {
      return { engine: 'invoice', kind: 'bill', type: 'bill', label: 'Purchase Bill' };
    }

    const b = dsBridge();
    const list = b ? b.types() : [];
    const tokens = low.split(/\W+/).filter((w) => w.length > 2 && !['create', 'make', 'generate', 'build', 'want', 'need', 'please', 'document', 'for', 'the', 'new', 'can', 'you'].includes(w));
    let best = null;
    let bestScore = 0;
    for (const item of list) {
      const lbl = String(item.label || '').toLowerCase();
      const hay = `${item.id} ${lbl} ${item.aliases || ''} ${item.desc || ''}`.toLowerCase();
      let score = 0;
      if (lbl && low.includes(lbl)) score += 10;
      for (const tok of tokens) {
        if (lbl.includes(tok)) score += 4;
        else if (hay.includes(tok)) score += 2;
      }
      if (score > bestScore) { bestScore = score; best = item; }
    }
    if (best && bestScore >= 4 && (explicitDocNoun || specificTemplateNoun)) {
      return { engine: 'doc', type: best.id, label: best.label };
    }
    // Unknown document type → build a custom DocumentBlueprint only when user explicitly asks for a document.
    const docsApi = qhDocs();
    if (docsApi && typeof docsApi.customDocTitleFromPrompt === 'function' && explicitDocVerb) {
      return { engine: 'doc', type: 'custom', label: docsApi.customDocTitleFromPrompt(text), customPrompt: text };
    }
    return null;
  }

  function dsCollectFilledDetailsContext(rec) {
    if (!rec) return '';
    const lines = [];
    const b = dsBridge();
    const brand = (b && b.ws && b.ws().brand) || {};
    if (brand.name) lines.push(`Sender organization: ${brand.name}`);
    if (brand.city || brand.address) lines.push(`Organization address: ${[brand.address, brand.city].filter(Boolean).join(', ')}`);
    if (rec.engine === 'invoice' && rec.inv) {
      const inv = rec.inv;
      if (inv.headerTitle) lines.push(`Document title: ${inv.headerTitle}`);
      if (inv.number) lines.push(`Invoice number: ${inv.number}`);
      if (inv.date) lines.push(`Date: ${inv.date}`);
      if (inv.clientName) lines.push(`Client: ${inv.clientName}`);
      if (inv.clientAddress) lines.push(`Client address: ${inv.clientAddress}`);
      if (inv.notes) lines.push(`Current notes: ${inv.notes}`);
      return lines.join('\n');
    }
    const doc = rec.doc;
    if (!doc) return '';
    const bp = doc.type === 'custom' && doc.blueprint ? doc.blueprint : null;
    const isUnresolved = (v) => /\{\{[^{}]+\}\}/.test(String(v || ''));
    const cleanVal = (v) => {
      const s = String(v == null ? '' : v).trim();
      return s && !isUnresolved(s) ? s : '';
    };
    const title = (bp && bp.title) || doc.subject || doc.type || 'Document';
    lines.push(`Document title: ${title}`);
    if (cleanVal(doc.subject)) lines.push(`Subject / Header: ${cleanVal(doc.subject)}`);
    if (cleanVal(doc.date)) lines.push(`Date: ${cleanVal(doc.date)}`);
    if (cleanVal(doc.refNo)) lines.push(`Reference No.: ${cleanVal(doc.refNo)}`);
    if (cleanVal(doc.place)) lines.push(`Place: ${cleanVal(doc.place)}`);
    if (cleanVal(doc.customName || doc.toName)) lines.push(`Recipient Name: ${cleanVal(doc.customName || doc.toName)}`);
    if (cleanVal(doc.customDesignation)) lines.push(`Recipient Designation: ${cleanVal(doc.customDesignation)}`);
    if (cleanVal(doc.customDepartment)) lines.push(`Recipient Department: ${cleanVal(doc.customDepartment)}`);
    const fMap = doc.fields || {};
    Object.keys(fMap).forEach((k) => {
      if (k === 'body') return;
      const v = cleanVal(fMap[k]);
      if (v) lines.push(`${k}: ${v}`);
    });
    if (bp && Array.isArray(bp.fields)) {
      bp.fields.forEach((f) => {
        const val = cleanVal(bp.values && bp.values[f.key] != null ? bp.values[f.key] : '');
        if (val) lines.push(`${f.label || f.key}: ${val}`);
      });
    } else if (bp && bp.values) {
      Object.keys(bp.values).forEach((k) => {
        if (k === 'body' || k === 'bodyTemplate') return;
        const val = cleanVal(bp.values[k]);
        if (val) lines.push(`${k}: ${val}`);
      });
    }
    const cf = doc.customFields || {};
    Object.keys(cf).forEach((k) => {
      const v = cleanVal(cf[k]);
      if (v) lines.push(`${k}: ${v}`);
    });
    const currentBody = cleanVal(doc.body) || (bp && Array.isArray(bp.sections) ? cleanVal((bp.sections.find((s) => s.id === 'body') || {}).bodyTemplate) : '');
    if (currentBody) lines.push(`Current body:\n${currentBody}`);
    return lines.join('\n');
  }

  function dsApplyBodyTextToRecord(rec, newBody, newSubject) {
    if (!rec) return;
    const b = dsBridge();
    const bodyClean = String(newBody || '').trim();
    const subjClean = newSubject != null ? String(newSubject).trim() : '';
    if (rec.engine === 'invoice' && rec.inv) {
      if (bodyClean) rec.inv.notes = bodyClean;
      if (subjClean) rec.inv.headerTitle = subjClean;
      InvoiceEngine.persist();
    } else if (rec.doc) {
      dsPushUndo();
      if (rec.doc.type === 'cv') {
        rec.doc.fields = rec.doc.fields || {};
        if (bodyClean) rec.doc.fields.objective = bodyClean;
      } else {
        const usesNote = rec.doc.type === 'payslip' || rec.doc.type === 'marksheet';
        if (subjClean) rec.doc.subject = subjClean;
        if (usesNote) {
          if (bodyClean) rec.doc.note = bodyClean;
        } else if (bodyClean) {
          rec.doc.body = bodyClean;
          if (rec.doc.blueprint) {
            const bp = rec.doc.blueprint;
            bp.values = bp.values || {};
            if (subjClean) bp.values.subject = subjClean;
            if (!Array.isArray(bp.userTouchedFields)) bp.userTouchedFields = [];
            if (!bp.userTouchedFields.includes('__body_manual__')) bp.userTouchedFields.push('__body_manual__');
            const bSec = Array.isArray(bp.sections) ? bp.sections.find((s) => s.id === 'body') : null;
            if (bSec) bSec.bodyTemplate = bodyClean;
            const hSec = subjClean && Array.isArray(bp.sections) ? bp.sections.find((s) => s.id === 'header') : null;
            if (hSec) hSec.heading = subjClean;
          }
        }
      }
      rec.doc.updatedAt = new Date().toISOString();
      if (b) b.save();
    }
    const host = document.getElementById('docsSidebar');
    if (host && document.body.classList.contains('doc-studio-sidebar')) dsRenderSidebar(host);
  }

  function dsRunAiBodyDraft(page, userInstruction, extraCtx) {
    const rec = dsResolveRecord();
    if (!rec) return false;
    const filledDetails = dsCollectFilledDetailsContext(rec);
    const instr = String(userInstruction || 'Update and refine the document body using all filled details.').trim();
    const curPage = page || activeChatHost();
    const mod = laiModelDef(laiState.modelId);
    const len = LENGTH_OPTS.find((l) => l.id === laiState.length) || LENGTH_OPTS[2] || LENGTH_OPTS[1];
    const tone = TONE_OPTS.find((t) => t.id === laiState.tone) || TONE_OPTS[1] || TONE_OPTS[0];
    const temp = TEMP_OPTS.find((t) => t.id === laiState.creativity) || TEMP_OPTS[0];

    // If model is NOT downloaded yet, fall back gracefully with deterministic detail sync + AI offer (never paste raw instruction text!)
    if (!state.ready && !state.offlineReady) {
      let syncedOk = false;
      if (rec.doc && rec.doc.blueprint && rec.doc.blueprint.mode === 'dynamic') {
        const intentApiR = qhIntent();
        if (intentApiR && typeof intentApiR.syncDynamicBlueprintContent === 'function') {
          let bpSync = rec.doc.blueprint;
          bpSync.userTouchedFields = (bpSync.userTouchedFields || []).filter((k) => k !== '__body_manual__');
          bpSync = intentApiR.syncDynamicBlueprintContent(bpSync, { forceBody: true });
          const bSec = Array.isArray(bpSync.sections) ? bpSync.sections.find((s) => s.id === 'body') : null;
          if (bSec && bSec.bodyTemplate) {
            rec.doc.blueprint = bpSync;
            dsApplyBodyTextToRecord(rec, bSec.bodyTemplate);
            syncedOk = true;
          }
        }
      }
      dsOpenSidebar('body');
      dsPostAssistant(
        syncedOk
          ? `Updated the body text for ${dsRecordTitle()} using the filled Details in the sidebar. For free-form AI rewriting/expansion, download a local AI model first.`
          : `To draft or rewrite the body using AI, pick and download a local AI model first.`,
        {
          widget: {
            kind: 'first-time-setup',
            modelId: laiState.modelId,
            prompt: instr,
            context: filledDetails,
            downloading: false,
          },
        },
      );
      return true;
    }

    const msgIdx = laiState.messages.length;
    laiState.messages.push({
      role: 'assistant',
      modelLabel: mod.label,
      text: '',
      streaming: true,
      at: new Date().toISOString(),
    });
    laiState.activeMsgIdx = msgIdx;
    laiState.running = true;
    if (curPage) renderLocalAiPage(curPage);
    startWatchdog(curPage, { wasCachedOrReady: state.ready || state.offlineReady });

    const sysPrompt = [
      'You are an expert business and formal document writer.',
      'Write or update ONLY the complete document body prose (salutation, clear body paragraphs, closing, and signature name/place) using the Filled Document Details provided.',
      'Strict rules: Use ALL relevant names, addresses, dates, recipients, subjects, and details present in Filled Document Details. Never invent missing people, IDs, dates, or reference numbers. Never leave {{placeholders}}. Return ONLY the document body prose without commentary or markdown code fences.',
      tone.hint,
    ].filter(Boolean).join(' ');
    const fullPrompt = `User request: ${instr}\n\nFilled Document Details:\n${filledDetails || '(No extra fields filled yet)'}${extraCtx ? `\n\nExtra context:\n${extraCtx}` : ''}\n\nWrite the complete updated document body:`;

    run(
      {
        prompt: fullPrompt,
        system: sysPrompt,
        history: [],
        maxTokens: Math.max(420, len.tokens || 420),
        doSample: temp.doSample,
        temperature: temp.temp,
        modelId: laiState.modelId,
        engine: mod.engine || 'onnx',
        fallbackModelId: mod.fallbackId || LAI_DEFAULT_MODEL,
        preferDevice: laiState.preferDevice || undefined,
      },
      {
        onChunk: (text) => {
          if (laiWatchRun) {
            laiWatchRun.gotToken = true;
            laiWatchRun.lastActivityAt = Date.now();
          }
          const m = laiState.messages[msgIdx];
          if (m) {
            m.text = text;
            if (curPage) {
              const el = $(`[data-lai-msg-text="${msgIdx}"]`, curPage);
              if (el) {
                const wasOpen = Boolean(el.querySelector('.lai-think-details[open]'));
                el.innerHTML = formatChatHtml(text, true, curMsg);
                if (wasOpen) {
                  const det = el.querySelector('.lai-think-details');
                  if (det) det.open = true;
                }
                scrollChatToBottom(curPage);
              }
            }
          }
        },
        onDone: (finalText) => {
          clearWatchdog();
          laiState.running = false;
          stopStreamingFlags();
          const cleaned = cleanModelText(String(finalText || ''), true)
            .replace(/^```[a-z]*\s*/i, '')
            .replace(/\s*```$/i, '')
            .trim();
          const m = laiState.messages[msgIdx];
          if (cleaned) {
            dsApplyBodyTextToRecord(rec, cleaned);
            dsOpenSidebar('body');
          }
          if (m) {
            m.streaming = false;
            m.text = cleaned
              ? `Updated document body from your filled Details:\n\n${cleaned}`
              : 'Could not generate new body text. Check your filled Details and try again.';
            if (cleaned) {
              m.widget = {
                kind: 'action-chips',
                chips: [
                  { label: 'Edit body tab', act: 'open-sidebar', val: 'body', icon: 'edit' },
                  { label: 'Preview & save', act: 'open-preview', primary: true, icon: 'doc' },
                ],
              };
            }
          }
          persistChatState();
          const h = activeChatHost();
          if (h) renderLocalAiPage(h);
        },
        onError: (err) => {
          clearWatchdog();
          laiState.running = false;
          stopStreamingFlags();
          const m = laiState.messages[msgIdx];
          if (m) {
            m.streaming = false;
            m.text = String((err && err.message) || 'Could not update the body right now.');
          }
          persistChatState();
          const h = activeChatHost();
          if (h) renderLocalAiPage(h);
        },
        onCancel: () => {
          clearWatchdog();
          laiState.running = false;
          stopStreamingFlags();
          persistChatState();
          const h = activeChatHost();
          if (h) renderLocalAiPage(h);
        },
      },
    );
    return true;
  }

  function tryHandleSuperpowerPrompt(page, p, c) {
    const text = String(p || '').trim();
    const low = text.toLowerCase();
    const sess = laiState.docSession && laiState.docSession.active ? laiState.docSession : null;

    // Explicit PDF studio / subtools (check before doc-export "pdf"), but do not hijack document creation prompts
    const explicitNavVerb = /\b(open|go\s+to|launch|show|switch\s+to|view|pdf\s*studio|image\s*studio|file\s*tools|writing\s*tools|all\s*invoices|all\s*documents)\b/i.test(text);
    const isDocWriteIntent = /\b(create|make|write|draft|compose|prepare|generate)\b/i.test(text)
      && /\b(document|doc|letter|invitation|invite|notice|memo|proposal|report|email|certificate|marksheet|payslip|invoice|cv|resume)\b/i.test(text);
    if (explicitNavVerb || !isDocWriteIntent) {
      for (const st of SUBTOOL_ROUTES) {
        if (st.re.test(text)) {
          laiState.prompt = '';
          laiState.context = '';
          laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
          if (st.sidebar && window.QDRightSidebar) {
            window.QDRightSidebar.setMode(st.sidebar);
            dsPostAssistant(`Opened the ${st.label} right beside your chat.`, { widget: null });
          } else {
            dsPostAssistant(`Opening ${st.label} now.`, { widget: { kind: 'subtool', href: st.href, btnLabel: `Open ${st.label}` } });
            location.hash = st.href;
          }
          return true;
        }
      }
    }

    // Spreadsheet studio commands (template creation, preview, audit, export, bulk handoff)
    if (tryHandleSheetPrompt(page, text, low)) return true;

    // Active-document actions before checking new doc creation
    if (sess) {
      // Chat-to-form auto-fill (0 LLM tokens): known field labels compile into a strict patch.
      if (recHasChatFields(text)) {
        laiState.prompt = '';
        laiState.context = '';
        laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
        if (dsTryChatAutofill(text)) return true;
        laiState.messages.pop();
      }
      if (/^\s*(finish|done|complete|close doc|close document|exit document)\s*$/i.test(text) || /^\s*(finish|complete)\s+(the\s+)?(doc(ument)?|invoice|it)\s*$/i.test(text)) {
        laiState.prompt = '';
        laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
        dsFinishCurrentDocument();
        return true;
      }

      if (/\b(preview|show\s+preview|show\s+document|show\s+invoice|view\s+preview)\b/i.test(low)) {
        laiState.prompt = '';
        laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
        dsAckPreviewInSidebar();
        return true;
      }

      if (/\b(signature|sign\b|draw signature|add sign)\b/i.test(low)) {
        laiState.prompt = '';
        laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
        dsOpenInlineSignPad();
        return true;
      }

      if (/\b(stamp|seal)\b/i.test(low)) {
        laiState.prompt = '';
        laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
        const b = dsBridge();
        const rec = dsResolveRecord();
        const presetMatch = b && (b.stampPresets() || []).find((pr) => low.includes(pr.center.toLowerCase()));
        if (presetMatch && rec) {
          const existing = (b.stamps() || []).find((s) => String(s.name || '').toUpperCase() === presetMatch.center);
          const stamp = existing || b.createStamp({ ...(b.defaultStampDraft()), center: presetMatch.center, ink: presetMatch.ink }, presetMatch.center);
          b.placeStampOnDoc(rec.engine === 'invoice' ? rec.inv : rec.doc, stamp.id);
          if (rec.engine === 'invoice') InvoiceEngine.persist();
          sess.completed.stamped = true;
          dsOpenSidebar('stamp');
          dsPostAssistant(`Added the ${presetMatch.center} stamp and opened Stamps in the sidebar so you can adjust or preview it.`);
        } else {
          dsOpenSidebar('stamp');
          dsPostAssistant('Opened the Stamp tool in the sidebar — pick a preset, create a custom seal, or upload an image stamp.');
        }
        return true;
      }

      if (/\b(template|templates|letterhead|layout|design)\b/i.test(low)) {
        laiState.prompt = '';
        laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
        dsOpenSidebar('templates');
        dsPostAssistant('Opened Templates in the sidebar — select your layout, letterhead, accent & spacing, then click Continue.');
        return true;
      }

      if (/\b(brand|branding|company\s*details?|gstin|logo)\b/i.test(low)) {
        laiState.prompt = '';
        laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
        dsOpenSidebar('branding');
        dsPostAssistant('Opened Branding details in the sidebar — fill or confirm your details and click Save.');
        return true;
      }

      const inlineCvSet = (sess.type === 'cv') && text.match(/^(?:set|change|update|replace)\s+(?:my\s+|the\s+)?(full\s*name|name|phone(?:\s*number)?|email(?:\s*address)?|address|career\s*objective|objective)\s*(?:to|:)\s*([\s\S]+)$/i);
      if (inlineCvSet && inlineCvSet[2] && inlineCvSet[2].trim()) {
        const recCv = dsResolveRecord();
        const bCv = dsBridge();
        if (recCv && recCv.doc) {
          const rawK = inlineCvSet[1].toLowerCase().replace(/\s+/g, '');
          const mapK = { fullname: 'fullName', name: 'fullName', phonenumber: 'phone', phone: 'phone', emailaddress: 'email', email: 'email', address: 'address', careerobjective: 'objective', objective: 'objective' };
          const key = mapK[rawK] || 'objective';
          recCv.doc.fields = recCv.doc.fields || {};
          recCv.doc.fields[key] = inlineCvSet[2].trim();
          recCv.doc.updatedAt = new Date().toISOString();
          if (bCv) bCv.save();
          laiState.prompt = '';
          laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
          dsOpenSidebar('details');
          dsPostAssistant(`Updated CV ${key === 'fullName' ? 'full name' : key} in the sidebar form.`, {
            widget: { kind: 'action-chips', chips: [{ label: 'Edit CV form', act: 'open-sidebar', val: 'details', primary: true, icon: 'sliders' }, { label: 'Preview & save', act: 'open-preview', icon: 'doc' }] },
          });
          return true;
        }
      }

      const isMetaBodyInstruction = /\b(details?|filled|ai|using|from\s+details|shorter|longer|formal|polite|concise|professional|urgent|rewrite|draft|generate|improve)\b/i.test(low);
      const inlineBodySet = !isMetaBodyInstruction && text.match(/^(?:set|change|update|replace|write)\s+(?:the\s+)?(?:doc(?:ument)?\s+)?(?:body(?:\s*text)?|notes?|content)\s*(?:to|:)\s*([\s\S]{15,})$/i);
      if (inlineBodySet && inlineBodySet[1] && inlineBodySet[1].trim() && (/\bdear\b/i.test(inlineBodySet[1]) || inlineBodySet[1].trim().length > 80)) {
        laiState.prompt = '';
        laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
        dsOpenInlineTextEditor({ focus: 'body', bodyVal: inlineBodySet[1].trim() });
        return true;
      }

      if (/\b(update|draft|generate|rewrite|write|refine|make|improve|shorten|lengthen|edit)\b[\s\S]*\b(body(\s*text)?|letter\s*body|content|draft)\b/i.test(low)
        || /\b(use\s+(?:the\s+)?(?:filled\s+)?details|from\s+(?:the\s+)?details)\b/i.test(low)) {
        laiState.prompt = '';
        laiState.context = '';
        laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
        dsRunAiBodyDraft(page, text, c);
        return true;
      }

      if ((/\b(edit|change|update|modify|set|replace)\s+(the\s+)?(doc(ument)?\s*)?(header|subject|title|notes?|terms?)\b/i.test(low) || /^\s*(body(\s*text)?|edit\s*body|header(\s*text)?)\s*$/i.test(low)) && !/\b(with\s*ai|rewrite|draft)\b/i.test(low)) {
        laiState.prompt = '';
        laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
        dsOpenInlineTextEditor({ focus: /\b(body|content|notes?|text)\b/i.test(low) ? 'body' : 'header' });
        return true;
      }

      if (/\b(edit\s*(details|form|items|line|customer|client|fields|amount|date)|fill\s*(form|details)|add\s*item)\b/i.test(low)) {
        laiState.prompt = '';
        laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
        dsOpenSidebar('details');
        dsPostAssistant('Opened Details & Form in the sidebar so you can edit multiple fields cleanly without crowding the chat.');
        return true;
      }

      if (/\b(download|export|save\s*pdf|print)\b/i.test(low)) {
        laiState.prompt = '';
        laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
        const rec = dsResolveRecord();
        const b = dsBridge();
        if (rec) {
          if (!dsGuardExport()) { dsPostAssistant('Add the missing fields highlighted in the sidebar before exporting.'); return true; }
          if (/\bprint\b/i.test(low)) {
            if (rec.engine === 'invoice') dsPrintOrPdfInvoice(rec.inv, rec.st);
            else if (b && rec.doc) b.printDoc(rec.doc);
          } else {
            if (rec.engine === 'emailsig' && window.EmailSigUI) window.EmailSigUI.downloadHtml();
            else if (rec.engine === 'invoice') dsDownloadInvoiceHtml(rec.inv, rec.st);
            else if (b && rec.doc) b.openPdfExport(rec.doc);
          }
          dsPostPostFinishChips();
        }
        return true;
      }
    }

    // Check document creation / intent-first routing (before rigid catalogue template hijacking)
    const intentApi = qhIntent();
    if (intentApi && typeof intentApi.analyzeRequestIntent === 'function') {
      const bCtx = dsBridge();
      const recCtx = dsResolveRecord();
      const activeDocSummary = recCtx && recCtx.engine === 'doc' && recCtx.doc
        ? {
            id: recCtx.doc.id,
            title: recCtx.doc.blueprint ? recCtx.doc.blueprint.title : (recCtx.doc.subject || sess?.label),
            documentType: recCtx.doc.blueprint ? recCtx.doc.blueprint.docType : recCtx.doc.type,
            purpose: recCtx.doc.blueprint ? recCtx.doc.blueprint.purpose : undefined,
            recipient: recCtx.doc.blueprint ? recCtx.doc.blueprint.recipient : undefined,
          }
        : (sess ? { id: sess.id, title: sess.label, documentType: sess.type } : null);
      const existingDocsSummary = bCtx && bCtx.ws && Array.isArray(bCtx.ws().docs)
        ? bCtx.ws().docs.map((d) => ({
            id: d.id,
            title: d.blueprint ? d.blueprint.title : (d.subject || d.type),
            documentType: d.blueprint ? d.blueprint.docType : d.type,
          }))
        : [];

      const recentMessages = laiState.messages
        .filter((m) => m.role === 'user')
        .slice(-4)
        .map((m) => String(m.prompt || '').trim())
        .filter(Boolean);
      const recentAssistantMessages = laiState.messages
        .filter((m) => m.role === 'assistant')
        .slice(-3)
        .map((m) => String(m.text || '').trim())
        .filter(Boolean);
      const intent = intentApi.analyzeRequestIntent(text, {
        activeDocument: activeDocSummary,
        existingDocuments: existingDocsSummary,
        pendingIntent: laiState.pendingDocIntent || null,
        activePill: laiState.mode,
        recentMessages,
        recentAssistantMessages,
      });

      // Rule A: Ask for missing purpose/recipient BEFORE choosing or opening any form
      if (intent.needsClarification && intent.clarificationQuestion) {
        laiState.pendingDocIntent = intent;
        laiState.prompt = '';
        laiState.context = '';
        laiState.showContext = false;
        laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
        dsPostAssistant(intent.clarificationQuestion, { noApply: true });
        return true;
      }
      laiState.pendingDocIntent = null;

      // Continue existing document in workspace (Rule B)
      if (intent.existingDocumentAction === 'continue_existing' && bCtx && bCtx.ws && Array.isArray(bCtx.ws().docs)) {
        const docsList = bCtx.ws().docs;
        const targetTitle = String(intent.targetDocumentTitle || text || '').toLowerCase();
        const foundDoc = docsList.find((d) => {
          const ttl = String((d.blueprint && d.blueprint.title) || d.subject || d.type || '').toLowerCase();
          return (targetTitle && (ttl.includes(targetTitle) || targetTitle.includes(ttl)))
            || (intent.documentType && (d.type === intent.documentType || (d.blueprint && d.blueprint.docType === intent.documentType)));
        }) || (recCtx && recCtx.doc);
        if (foundDoc) {
          laiState.prompt = '';
          laiState.context = '';
          laiState.showContext = false;
          laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
          laiState.docSession = dsEnsureSessionExtras({
            active: true,
            engine: 'doc',
            id: foundDoc.id,
            type: foundDoc.type || 'custom',
            label: (foundDoc.blueprint && foundDoc.blueprint.title) || foundDoc.subject || foundDoc.type || 'Document',
            sidebarPanel: 'details',
            step: 'edit',
            completed: { templates: false, branding: false, details: false, signed: false, stamped: false },
          });
          document.body.dataset.studioKind = 'doc';
          dsOpenSidebar('details');
          dsPostAssistant(`Resumed ${dsRecordTitle()}. Your previous details are preserved in the sidebar.`, {
            widget: { kind: 'action-chips', chips: [{ label: 'Preview & save', act: 'open-preview', primary: true, icon: 'doc' }] },
          });
          return true;
        }
      }

      // Edit active dynamic document (Rule B)
      if (intent.intent === 'edit_document' && intent.existingDocumentAction === 'modify_existing' && recCtx && recCtx.engine === 'doc' && recCtx.doc && recCtx.doc.blueprint && bCtx) {
        laiState.prompt = '';
        laiState.context = '';
        laiState.showContext = false;
        laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
        dsPushUndo();
        const edited = intentApi.editDynamicBlueprint(recCtx.doc.blueprint, text);
        recCtx.doc.blueprint = edited.blueprint;
        if (!Array.isArray(edited.blueprint.userTouchedFields) || !edited.blueprint.userTouchedFields.includes('__body_manual__')) {
          recCtx.doc.body = '';
        }
        recCtx.doc.updatedAt = new Date().toISOString();
        bCtx.save();
        dsOpenSidebar('details');
        const host = document.getElementById('docsSidebar');
        if (host) dsRenderSidebar(host);
        dsPostAssistant(`Updated ${dsRecordTitle()}: ${edited.summary}.`, {
          widget: { kind: 'action-chips', chips: [{ label: 'Preview & save', act: 'open-preview', primary: true, icon: 'doc' }, { label: 'Open details', act: 'open-sidebar', val: 'details', icon: 'sliders' }] },
        });
        return true;
      }

      // Create new dynamic document independently of any unrelated open document (Rule B)
      if (intent.intent === 'create_document' && intent.existingDocumentAction === 'create_new') {
        const def = intentApi.generateDocumentDefinition(intent);
        const dynBp = intentApi.buildDynamicBlueprint(def);
        const validation = intentApi.validateDynamicDocument(dynBp, intent);
        if (validation.ok || validation.unresolvedTokens.length === 0) {
          laiState.prompt = '';
          laiState.context = '';
          laiState.showContext = false;
          laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
          dsStartNewDocument(page, { engine: 'doc', type: 'custom', label: dynBp.title, blueprint: dynBp });
          return true;
        }
      }

      // Natural language non-creation utilities bypass template matching cleanly (pills stay optional)
      if (['summarize', 'extract_information', 'translate', 'format_content'].includes(intent.intent)) {
        return false;
      }
    }

    // Check document creation request fallback (catalogue docs: CV, payslip, etc.)
    const docMatch = matchRequestedDocType(text);
    if (docMatch) {
      laiState.prompt = '';
      laiState.context = '';
      laiState.showContext = false;
      laiState.messages.push({ role: 'user', mode: laiState.mode, prompt: text, context: c, at: new Date().toISOString() });
      if (sess) {
        dsPostAssistant(
          `You already have ${dsRecordTitle()} open. Keep editing it or finish and switch to a new ${docMatch.label}?`,
          {
            widget: {
              kind: 'conflict',
              currentLabel: dsRecordTitle(),
              newType: docMatch.engine === 'invoice' ? (docMatch.kind === 'bill' ? 'bill' : 'invoice') : docMatch.type,
              newLabel: docMatch.label,
            },
          },
        );
      } else {
        dsStartNewDocument(page, docMatch);
      }
      return true;
    }

    return false;
  }

  /* Interactive Signature Pad binding directly inside chat */
  const chatSignPads = new Map();

  function setupChatSignPads(page) {
    const canvases = Array.from(page.querySelectorAll('.lai-sign-canvas[data-lai-sign-canvas]'));
    canvases.forEach((canvas) => {
      const idx = Number(canvas.dataset.laiSignCanvas);
      if (canvas.dataset.bound === '1') return;
      canvas.dataset.bound = '1';
      const ratio = window.devicePixelRatio || 1;
      const w = Math.max(260, Math.round(canvas.clientWidth || 420));
      const h = Math.max(120, Math.round(canvas.clientHeight || 144));
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      const ctx = canvas.getContext('2d');
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const msg = laiState.messages[idx];
      const padState = {
        canvas, ctx, w, h, ratio,
        ink: (msg && msg.widget && msg.widget.ink) || '#14315c',
        drawing: false, last: null, mid: null, inked: false,
      };
      chatSignPads.set(idx, padState);
      const pos = (ev) => {
        const r = canvas.getBoundingClientRect();
        return {
          x: ((ev.clientX - r.left) / Math.max(1, r.width)) * w,
          y: ((ev.clientY - r.top) / Math.max(1, r.height)) * h,
          t: performance.now(),
        };
      };
      canvas.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        padState.drawing = true;
        padState.last = pos(ev);
        padState.mid = padState.last;
        padState.inked = true;
        canvas.dataset.inked = '1';
        ctx.beginPath();
        ctx.fillStyle = padState.ink;
        ctx.arc(padState.last.x, padState.last.y, 1.4, 0, Math.PI * 2);
        ctx.fill();
        try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      });
      canvas.addEventListener('pointermove', (ev) => {
        if (!padState.drawing) return;
        ev.preventDefault();
        const p = pos(ev);
        const speed = Math.hypot(p.x - padState.last.x, p.y - padState.last.y) / Math.max(1, p.t - padState.last.t);
        const lw = clampNum(3.2 - speed * 0.05, 1.2, 3.2);
        const mid = { x: (padState.last.x + p.x) / 2, y: (padState.last.y + p.y) / 2 };
        ctx.beginPath();
        ctx.moveTo(padState.mid.x, padState.mid.y);
        ctx.quadraticCurveTo(padState.last.x, padState.last.y, mid.x, mid.y);
        ctx.lineWidth = lw;
        ctx.strokeStyle = padState.ink;
        ctx.stroke();
        padState.mid = mid;
        padState.last = p;
      });
      const stopDraw = () => { padState.drawing = false; };
      canvas.addEventListener('pointerup', stopDraw);
      canvas.addEventListener('pointercancel', stopDraw);
      canvas.addEventListener('lostpointercapture', stopDraw);
      canvas.addEventListener('pointerleave', (ev) => {
        if (!canvas.hasPointerCapture || !canvas.hasPointerCapture(ev.pointerId)) stopDraw();
      });
    });
  }

  function trimChatSignCanvas(canvas) {
    const w = canvas.width;
    const h = canvas.height;
    const data = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 10) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return '';
    const padPx = Math.round(Math.min(w, h) * 0.06);
    minX = Math.max(0, minX - padPx);
    minY = Math.max(0, minY - padPx);
    maxX = Math.min(w - 1, maxX + padPx);
    maxY = Math.min(h - 1, maxY + padPx);
    const out = document.createElement('canvas');
    out.width = maxX - minX + 1;
    out.height = maxY - minY + 1;
    out.getContext('2d').drawImage(canvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }

  function recHasChatFields(text) {
    const docs = qhDocs();
    if (!docs || !laiState.docSession || !laiState.docSession.active) return false;
    const bp = dsBlueprint();
    if (!bp) return false;
    try { return !!docs.extractDocumentPatchFromText(text, bp); } catch (err) { return false; }
  }

  function laiDocBarHtml() {
    const sheetsApi = qhSheets();
    if (sheetsApi && sheetsApi.session && sheetsApi.session.hasActive()) {
      const snap = sheetsApi.session.snapshot();
      const bpS = snap.active;
      const spS = snap.panel || 'preview';
      const sbOpenS = window.QDRightSidebar && window.QDRightSidebar.getMode() === 'doc-studio';
      const tabsS = [['preview', 'Preview'], ['templates', 'Templates'], ['structure', 'Structure'], ['data', 'Data'], ['export', 'Export']];
      return `
        <div class="lai-doc-bar" role="region" aria-label="Active spreadsheet studio">
          <div class="lai-doc-bar-info">
            <span class="lai-doc-bar-dot" aria-hidden="true"></span>
            <b>${escHtml(bpS.title)}</b>
            <small>1 active sheet</small>
          </div>
          <div class="lai-doc-bar-btns">
            ${tabsS.map(([id, lbl]) => `<button type="button" class="btn mini ${sbOpenS && spS === id ? 'primary' : ''}" data-lai-doc-act="sheet-tab" data-lai-doc-val="${id}">${lbl}</button>`).join('')}
            <button type="button" class="btn mini" data-lai-doc-act="sheet-undo">Undo</button>
            <button type="button" class="btn mini ghost" data-lai-doc-act="sheet-close">Close</button>
          </div>
        </div>`;
    }
    const sess = laiState.docSession;
    if (!sess || !sess.active) {
      if (laiState.docSuggestion) {
        const sug = laiState.docSuggestion;
        return `
          <div class="lai-doc-bar is-suggestion" role="region" aria-label="Document suggestion">
            <div class="lai-doc-bar-info">
              <span class="lai-doc-bar-dot" aria-hidden="true"></span>
              <b>Document: ${escHtml(sug.title)}</b>
              <small>Create a formatted document from this?</small>
            </div>
            <div class="lai-doc-bar-btns">
              <button type="button" class="btn mini primary" data-lai-doc-act="accept-doc-suggestion">Start document</button>
              <button type="button" class="btn mini ghost" data-lai-doc-act="dismiss-doc-suggestion" aria-label="Dismiss document suggestion" title="Dismiss">✕</button>
            </div>
          </div>`;
      }
      return '';
    }
    const rec = dsResolveRecord();
    if (!rec) { laiState.docSession = null; return ''; }
    const sp = sess.sidebarPanel || '';
    const sbOpen = window.QDRightSidebar && window.QDRightSidebar.getMode() === 'doc-studio';
    return `
      <div class="lai-doc-bar" role="region" aria-label="Active document studio">
        <div class="lai-doc-bar-info">
          <span class="lai-doc-bar-dot" aria-hidden="true"></span>
          <b>${escHtml(dsRecordTitle())}</b>
          <small>1 active doc</small>
        </div>
        <div class="lai-doc-bar-btns">
          <button type="button" class="btn mini" data-lai-doc-act="open-preview">Preview</button>
          <button type="button" class="btn mini ${sbOpen && sp === 'templates' ? 'primary' : ''}" data-lai-doc-act="toggle-sidebar" data-lai-doc-val="templates">Templates</button>
          <button type="button" class="btn mini ${sbOpen && sp === 'branding' ? 'primary' : ''}" data-lai-doc-act="toggle-sidebar" data-lai-doc-val="branding">Branding</button>
          <button type="button" class="btn mini ${sbOpen && sp === 'details' ? 'primary' : ''}" data-lai-doc-act="toggle-sidebar" data-lai-doc-val="details">Details</button>
          <button type="button" class="btn mini" data-lai-doc-act="edit-text">Edit body</button>
          <button type="button" class="btn mini" data-lai-doc-act="open-sign">Sign</button>
          <button type="button" class="btn mini ${sbOpen && sp === 'stamp' ? 'primary' : ''}" data-lai-doc-act="toggle-sidebar" data-lai-doc-val="stamp">Stamp</button>
          <button type="button" class="btn mini" data-lai-doc-act="export-pdf">PDF / Save</button>
          <button type="button" class="btn mini ghost" data-lai-doc-act="finish-doc">Finish</button>
        </div>
      </div>`;
  }

  function renderLocalAiPage(page) {
    const target = $('#laiBody', page) || page;
    const toolbarActions = $('#laiToolbarActions', page);
    const prevThread = page.querySelector('#laiThread');
    const prevMsgCount = prevThread ? Number(prevThread.dataset.msgCount || 0) : 0;
    const hadScrolledUp = prevThread ? (prevThread.scrollHeight - prevThread.scrollTop - prevThread.clientHeight > 60) : false;
    const prevThreadTop = prevThread ? prevThread.scrollTop : 0;
    const winX = window.scrollX || 0;
    const winY = window.scrollY || 0;
    const prevHeaderPop = page.querySelector('[data-lai-popover="header"]');
    const prevComposePop = page.querySelector('[data-lai-popover="compose"]');
    const wasHeaderOpen = prevHeaderPop ? (laiPopoverSupported() ? prevHeaderPop.matches(':popover-open') : prevHeaderPop.classList.contains('is-open')) : false;
    const wasComposeOpen = prevComposePop ? (laiPopoverSupported() ? prevComposePop.matches(':popover-open') : prevComposePop.classList.contains('is-open')) : false;
    const openDetailsKeys = wasHeaderOpen
      ? Array.from(prevHeaderPop.querySelectorAll('details[open][data-lai-details]')).map((d) => d.dataset.laiDetails)
      : [];

    const ai = getState();
    const m = laiModeDef(laiState.mode);
    const mod = laiModelDef(laiState.modelId);
    const active = laiState.messages.length > 0;
    const configuredOk = ai.status !== 'error' && (ai.ready || (ai.offlineReady && ai.status !== 'downloading'));
    const dotState = ai.status === 'error'
      ? 'error'
      : configuredOk
        ? 'ready'
        : (ai.status || 'idle');

    const dotLabel = ai.ready
      ? `Ready: ${mod.label}`
      : (ai.status === 'downloading' || (ai.status === 'thinking' && ai.loadState && ai.loadState !== 'READY'))
        ? (ai.loadState === 'CHECKING_CACHE'
          ? `Checking storage: ${mod.label}`
          : ai.loadState === 'CACHE_HIT'
            ? `Cached model found: ${mod.label}`
            : ai.loadState === 'LOADING_FROM_CACHE'
              ? `Loading cached ${mod.label} (${ai.progress || 0}%)`
              : ai.loadState === 'VERIFYING'
                ? `Verifying files: ${mod.label}`
                : ai.loadState === 'INITIALIZING_GPU'
                  ? `Initializing GPU: ${mod.label}`
                  : ai.status === 'downloading'
                    ? `Downloading ${mod.label} (${ai.progress || 0}%)`
                    : (ai.stage || `Preparing ${mod.label}`))
        : ai.offlineReady
          ? `Cached offline: ${mod.label}`
          : `Not loaded: ${mod.label}`;

    const inSidebar = page.classList.contains('qd-ai-sidebar');
    const idPrefix = inSidebar ? 'laiSb' : 'laiPg';
    if (inSidebar) {
      const subEl = $('#qdAiModelLabel', page);
      if (subEl) subEl.textContent = dotLabel;
    }

    if (toolbarActions) {
      toolbarActions.innerHTML = buildHeaderActionsHtml(ai, mod, dotState, dotLabel, active, inSidebar);
    }

    const progressHtml = '';

    const needsCtxBox = m.id !== 'ask' || laiState.showContext || !!laiState.context;
    const composeHtml = `
      <div class="lai-compose-box ${active ? 'is-docked' : 'is-centered'}">
        <div class="lai-ac-menu" id="laiAcMenu" role="listbox" aria-label="Tools and files" hidden></div>
        ${laiAttachBarHtml()}
        <input type="file" id="laiAttachInput" multiple hidden accept=".pdf,.csv,.xlsx,.xls,.txt,.md,.json,image/*" />
        ${needsCtxBox ? `
          <div class="lai-ctx-wrap">
            <div class="lai-ctx-head">
              <label for="laiContext">Source text / context</label>
              ${m.id === 'ask' ? '<button class="lai-link-btn" type="button" data-lai="hide-ctx">Hide</button>' : ''}
            </div>
            <textarea id="laiContext" class="lai-textarea lai-textarea-ctx" rows="3" placeholder="${escHtml(m.contextPlaceholder || 'Paste source text, notes, or a draft here…')}">${escHtml(laiState.context)}</textarea>
          </div>` : ''}
        <div class="lai-compose-row">
          <textarea id="laiPrompt" class="lai-chat-input" rows="${active ? 2 : 3}" placeholder="${escHtml(m.placeholder)}">${escHtml(laiState.prompt)}</textarea>
          <div class="lai-compose-btns">
            <div class="lai-compose-left">
              <button class="btn mini ghost lai-min-btn" type="button" data-lai="attach" aria-label="Attach a file" title="Attach a PDF, CSV, XLSX, text file or image (read on this device)">${icoSvg('upload', '+')}<span class="lai-btn-text">Attach</span></button>
              ${!needsCtxBox ? `<button class="btn mini ghost lai-min-btn" type="button" data-lai="show-ctx" aria-label="Add context" title="Paste source text or notes">${icoSvg('edit', '+')}<span class="lai-btn-text">Context</span></button>` : ''}
              ${laiWebPillHtml()}
              ${!active ? `<button class="btn mini ghost lai-min-btn" type="button" data-lai="sample" aria-label="Use an example prompt" title="Use an example prompt">${icoSvg('sparkle', '')}<span class="lai-btn-text">Example</span></button>` : ''}
            </div>
            <div class="lai-compose-right">
              ${buildComposeOptionsCardHtml(idPrefix, dotState, dotLabel)}
              ${laiState.running
                ? `<button class="btn mini lai-stop-btn" type="button" data-lai="stop" aria-label="Stop" title="Stop"><svg class="ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/></svg><span class="lai-btn-text">Stop</span></button>`
                : `<button class="btn primary lai-send-btn" type="button" data-lai="run" aria-label="Send" title="Send"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg><span class="lai-btn-text">Send</span></button>`}
            </div>
          </div>
        </div>
      </div>
      <div class="lai-compose-foot">
        <span>Enter to send · Shift+Enter = new line · Private on device</span>
        <span>Auto-troubleshoot on · <a href="#/terms">Privacy</a></span>
      </div>`;

    const bannersHtml = renderBannersHtml();
    const docBar = laiDocBarHtml();

    if (!active) {
      target.innerHTML = `
        <div class="lai-chat-shell is-idle">
          ${progressHtml}
          <div class="lai-center-stage">
            <div class="lai-hero-head">
              <div class="lai-hero-pip">${pipHtml('lai-pip')}</div>
              <h1>How can I help you today?</h1>
              <p>Ask a question, draft or rewrite text, create an invoice, payslip, offer letter or NDA, or open a tool. Everything runs on this device and stays in this browser.</p>
            </div>
            ${docBar}
            ${bannersHtml}
            ${buildOptionControlsHtml(true)}
            ${composeHtml}
            <div class="lai-starters" aria-label="Quick prompts and tools">
              <button type="button" class="lai-starter" data-lai-starter="ask|I want to create an invoice">Create an invoice</button>
              <button type="button" class="lai-starter" data-lai-starter="ask|Create an email signature">Email signature</button>
              <button type="button" class="lai-starter" data-lai-starter="ask|Create a joining letter">Joining letter</button>
              <button type="button" class="lai-starter" data-lai-starter="ask|Create a payslip">Payslip</button>
              <button type="button" class="lai-starter" data-lai-starter="ask|Open PDF Studio">PDF Studio</button>
              <button type="button" class="lai-starter" data-lai-starter="ask|Paraphrase this in a formal tone: The new update makes the app faster and easier to use.">Paraphrase</button>
              <button type="button" class="lai-starter" data-lai-starter="ask|Humanize this text so it sounds natural: Moreover, the implementation facilitates streamlined operational efficiency.">Humanize</button>
              <button type="button" class="lai-starter" data-lai-starter="ask|Summarize this in bullet points: QuikTools runs fully in your browser. Documents never leave your device. Writing tools, PDF Studio and image generation work offline after the first model download. You can export files as PDF, DOCX, XLSX or CSV.">Summarize</button>
              <button type="button" class="lai-starter" data-lai-starter="ask|Write a prompt for a girl standing in rain at night">Write a prompt</button>
              <button type="button" class="lai-starter" data-lai-starter="ask|Explain WebGPU vs WebAssembly in two simple sentences.">Ask Local AI</button>
            </div>
          </div>
        </div>`;
    } else {
      target.innerHTML = `
        <div class="lai-chat-shell is-active">
          ${progressHtml}
          ${docBar}
          <div class="lai-thread" id="laiThread" aria-live="polite">
            ${laiState.messages.map((msg, idx) => renderMessageBubbleHtml(msg, idx, mod)).join('')}
          </div>
          <button type="button" class="lai-scroll-bottom" data-lai="scroll-bottom" hidden aria-label="Scroll to latest message" title="Scroll to latest">
            <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>
          </button>
          ${bannersHtml}
          ${buildOptionControlsHtml(true)}
          ${composeHtml}
        </div>`;
      setupChatSignPads(page);
      const nextThread = $('#laiThread', page);
      if (nextThread) {
        nextThread.dataset.msgCount = String(laiState.messages.length);
        if (hadScrolledUp && prevMsgCount === laiState.messages.length) {
          nextThread.scrollTop = prevThreadTop;
        } else {
          laiState.autoScroll = true;
          scrollChatToBottom(page, true);
        }
        nextThread.addEventListener('scroll', () => {
          const near = nextThread.scrollHeight - nextThread.scrollTop - nextThread.clientHeight < 120;
          laiState.autoScroll = near;
          const btn = $('.lai-scroll-bottom', page);
          if (btn) btn.hidden = near;
        }, { passive: true });
        const btnNow = $('.lai-scroll-bottom', page);
        if (btnNow) btnNow.hidden = nextThread.scrollHeight - nextThread.scrollTop - nextThread.clientHeight < 120;
      }
      autoGrowPrompt(page);
      window.scrollTo(winX, winY);
    }

    if (!active) autoGrowPrompt(page);

    if (wasHeaderOpen) {
      const nextPop = page.querySelector('[data-lai-popover="header"]');
      const nextBtn = nextPop ? page.querySelector(`[aria-controls="${nextPop.id}"]`) : null;
      openDetailsKeys.forEach((key) => {
        const det = nextPop && nextPop.querySelector(`details[data-lai-details="${key}"]`);
        if (det) det.open = true;
      });
      openLaiPopover(nextPop, nextBtn);
    }
    if (wasComposeOpen) {
      const nextPop = page.querySelector('[data-lai-popover="compose"]');
      const nextBtn = nextPop ? page.querySelector(`[aria-controls="${nextPop.id}"]`) : null;
      openLaiPopover(nextPop, nextBtn);
    }
  }

  /* ---------------- Chat persistence boundary (guest ephemeral vs logged-in store) ---------------- */
  function paintLaiToolbar(page) {
    if (!page || !document.contains(page)) return;
    const toolbar = $('#laiToolbarActions', page);
    if (!toolbar) return;
    const ai = getState();
    const mod = laiModelDef(laiState.modelId);
    const active = laiState.messages.length > 0;
    const configuredOk = ai.status !== 'error' && (ai.ready || (ai.offlineReady && ai.status !== 'downloading'));
    const dotState = ai.status === 'error' ? 'error' : configuredOk ? 'ready' : (ai.status || 'idle');
    const dotLabel = ai.ready
      ? `Ready: ${mod.label}`
      : (ai.status === 'downloading' || (ai.status === 'thinking' && ai.loadState && ai.loadState !== 'READY'))
        ? (ai.loadState === 'CHECKING_CACHE'
          ? `Checking storage: ${mod.label}`
          : ai.loadState === 'CACHE_HIT'
            ? `Cached model found: ${mod.label}`
            : ai.loadState === 'LOADING_FROM_CACHE'
              ? `Loading cached ${mod.label} (${ai.progress || 0}%)`
              : ai.loadState === 'VERIFYING'
                ? `Verifying files: ${mod.label}`
                : ai.loadState === 'INITIALIZING_GPU'
                  ? `Initializing GPU: ${mod.label}`
                  : ai.status === 'downloading'
                    ? `Downloading ${mod.label} (${ai.progress || 0}%)`
                    : (ai.stage || `Preparing ${mod.label}`))
        : ai.offlineReady
          ? `Cached offline: ${mod.label}`
          : `Not loaded: ${mod.label}`;
    const inSidebar = page.classList.contains('qd-ai-sidebar');
    if (inSidebar) {
      const subEl = $('#qdAiModelLabel', page);
      if (subEl) subEl.textContent = dotLabel;
    }
    toolbar.innerHTML = buildHeaderActionsHtml(ai, mod, dotState, dotLabel, active, inSidebar);
  }

  function chatApi() {
    const h = window.QuikHarness;
    return h && h.chat ? h.chat : null;
  }

  function chatSidebarModeNow() {
    return window.QDRightSidebar && typeof window.QDRightSidebar.getMode === 'function' ? window.QDRightSidebar.getMode() : chatSideMode;
  }

  function fullPageHost() {
    return document.querySelector('.lai-page') || null;
  }

  function chatHost() {
    return fullPageHost() || activeChatHost();
  }

  function serializableChatMessages() {
    return laiState.messages
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && !m.streaming && !(m.widget && (m.widget.kind === 'first-time-setup' || m.widget.downloading)))
      .map((m) => ({
        role: m.role,
        text: m.text || '',
        prompt: m.prompt || '',
        context: m.context ? String(m.context).slice(0, 4000) : '',
        mode: m.mode || '',
        modelLabel: m.modelLabel || '',
        attachments: Array.isArray(m.attachments) && m.attachments.length ? m.attachments.map((a) => ({ ...a, thumbUrl: undefined })) : undefined,
        activity: Array.isArray(m.activity) ? m.activity : undefined,
        artifacts: Array.isArray(m.artifacts) ? m.artifacts : undefined,
        sources: Array.isArray(m.sources) && m.sources.length ? m.sources : undefined,
        webNote: m.webNote || undefined,
        options: Array.isArray(m.options) && m.options.length ? m.options : undefined,
        at: m.at || new Date().toISOString(),
      }));
  }

  function persistChatState() {
    const api = chatApi();
    if (!api || typeof api.persist !== 'function') return;
    try {
      void api.persist(serializableChatMessages()).then(() => {
        if (typeof api.activeConversationId === 'function') laiState.activeConvId = api.activeConversationId() || laiState.activeConvId;
        return refreshConversations(false);
      }).then(() => refreshChatSidebar()).catch(() => {});
    } catch (err) { /* persistence must never break chat */ }
  }

  async function refreshConversations(rerenderSidebar) {
    const api = chatApi();
    if (!api || typeof api.listConversations !== 'function') { laiState.conversations = []; return; }
    try {
      const list = await api.listConversations();
      laiState.conversations = Array.isArray(list) ? list : [];
      if (typeof api.activeConversationId === 'function') {
        const activeId = api.activeConversationId();
        if (activeId) laiState.activeConvId = activeId;
      }
    } catch (err) { /* keep the previous list */ }
    if (rerenderSidebar !== false) refreshChatSidebar();
  }

  async function restoreChatState(page) {
    await refreshConversations(false);
    const api = chatApi();
    if (!api || typeof api.load !== 'function') return;
    try {
      const saved = await api.load();
      if (laiState.messages.length || laiState.running) { refreshChatSidebar(); return; }
      if (typeof api.activeConversationId === 'function') laiState.activeConvId = api.activeConversationId() || '';
      if (!Array.isArray(saved) || !saved.length) { refreshChatSidebar(); return; }
      laiState.messages = saved.map((m) => ({ ...m, role: m.role === 'user' ? 'user' : 'assistant', streaming: false, widget: null }));
      laiState.activeMsgIdx = laiState.messages.length - 1;
      const h = window.QuikHarness;
      if (h && h.ui && typeof h.ui.registerStoredArtifacts === 'function') h.ui.registerStoredArtifacts(laiState.messages);
      const target = page && document.contains(page) ? page : chatHost();
      if (target) renderLocalAiPage(target);
      refreshChatSidebar();
    } catch (err) { /* ignore restore errors */ }
  }

  function relativeChatTime(iso) {
    const t = new Date(iso || Date.now()).getTime();
    if (!Number.isFinite(t)) return '';
    const diff = Date.now() - t;
    if (diff < 60000) return 'just now';
    if (diff < 3600000) return Math.max(1, Math.round(diff / 60000)) + 'm ago';
    if (diff < 86400000) return Math.round(diff / 3600000) + 'h ago';
    const d = new Date(t);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function filteredConversations() {
    const q = String(laiState.historyQuery || '').trim().toLowerCase();
    let list = (laiState.conversations || []).slice().sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    if (q) {
      list = list.filter((c) => {
        if (String(c.title || '').toLowerCase().includes(q)) return true;
        return (c.messages || []).some((m) => m && m.role === 'user' && String(m.prompt || m.text || '').toLowerCase().includes(q));
      });
    }
    return list;
  }

  function chatHistoryRowHtml(c) {
    const id = escHtml(String(c.id || ''));
    const activeId = chatSidebarModeNow() && laiState.activeConvId ? laiState.activeConvId : laiState.activeConvId;
    const isActive = c.id === activeId;
    const count = Array.isArray(c.messages) ? c.messages.length : 0;
    const title = String(c.title || 'New chat');
    const renaming = laiState.renamingId === c.id;
    return `<div class="chat-hist-row${isActive ? ' is-active' : ''}" data-chat-row="${id}">
      ${renaming
        ? `<input type="text" class="chat-hist-rename" data-chat-rename-input="${id}" value="${escHtml(title)}" maxlength="80" aria-label="Rename chat" />`
        : `<button type="button" class="chat-hist-open" data-chat-open="${id}" title="${escHtml(title)}">
            <span class="chat-hist-title">${escHtml(title)}</span>
            <small>${count} message${count === 1 ? '' : 's'} · ${escHtml(relativeChatTime(c.updatedAt || c.createdAt))}</small>
          </button>`}
      <div class="chat-hist-actions">
        <button type="button" class="chat-hist-act" data-chat-act="rename" data-chat-id="${id}" title="Rename chat" aria-label="Rename chat">
          <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
        </button>
        <button type="button" class="chat-hist-act" data-chat-act="delete" data-chat-id="${id}" title="Delete chat" aria-label="Delete chat">
          <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>
        </button>
      </div>
    </div>`;
  }

  function chatHistoryListHtml() {
    const list = filteredConversations();
    if (!list.length) {
      return laiState.historyQuery
        ? `<div class="chat-hist-empty"><b>No chats found</b><small>Try a different search.</small></div>`
        : `<div class="chat-hist-empty"><b>No chats yet</b><small>Start a conversation and it will appear here. Guest chats stay in this tab; signed-in chats stay in this browser.</small></div>`;
    }
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const day = 86400000;
    const groups = [
      { label: 'Today', items: [] },
      { label: 'Yesterday', items: [] },
      { label: 'Previous 7 days', items: [] },
      { label: 'Older', items: [] },
    ];
    list.forEach((c) => {
      const t = new Date(c.updatedAt || c.createdAt || Date.now()).getTime();
      if (t >= todayStart) groups[0].items.push(c);
      else if (t >= todayStart - day) groups[1].items.push(c);
      else if (t >= todayStart - day * 7) groups[2].items.push(c);
      else groups[3].items.push(c);
    });
    return groups.filter((g) => g.items.length).map((g) => `<div class="chat-hist-group">
      <h3>${g.label}</h3>
      ${g.items.map(chatHistoryRowHtml).join('')}
    </div>`).join('');
  }

  function chatControlsBodyHtml() {
    const air = laiPrivacyMode() === 'air-gapped';
    const webMode = laiWebModeEffective();
    const curMode = laiModeDef(laiState.mode);
    return `<div class="chat-side-scroll chat-ctrl-body">
      <section class="chat-ctrl-sec">
        <h4>Model</h4>
        <div class="chat-ctrl-models" role="radiogroup" aria-label="Local model">
          ${LAI_MODELS.map((item) => {
            const on = item.id === laiState.modelId;
            return `<button type="button" role="radio" aria-checked="${on ? 'true' : 'false'}" class="chat-ctrl-model${on ? ' is-on' : ''}" data-chat-ctrl="model" data-val="${escHtml(item.id)}">
              <b>${escHtml(item.label)}</b>
              <small>${escHtml(item.size)}</small>
            </button>`;
          }).join('')}
        </div>
      </section>
      <section class="chat-ctrl-sec">
        <h4>Chat mode</h4>
        <select class="chat-ctrl-select" data-chat-ctrl-select="mode" aria-label="Chat mode">
          ${LAI_MODES.map((item) => `<option value="${escHtml(item.id)}" ${item.id === curMode.id ? 'selected' : ''}>${escHtml(item.label)}</option>`).join('')}
        </select>
      </section>
      <section class="chat-ctrl-sec">
        <h4>Tone</h4>
        <div class="chat-ctrl-pills" role="group" aria-label="Response tone">
          ${TONE_OPTS.map((o) => `<button type="button" class="chat-ctrl-pill${o.id === laiState.tone ? ' is-on' : ''}" aria-pressed="${o.id === laiState.tone ? 'true' : 'false'}" data-chat-ctrl="tone" data-val="${escHtml(o.id)}">${escHtml(o.label)}</button>`).join('')}
        </div>
      </section>
      <section class="chat-ctrl-sec">
        <h4>Response length</h4>
        <div class="chat-ctrl-pills" role="group" aria-label="Response length">
          ${LENGTH_OPTS.map((o) => `<button type="button" class="chat-ctrl-pill${o.id === laiState.length ? ' is-on' : ''}" aria-pressed="${o.id === laiState.length ? 'true' : 'false'}" data-chat-ctrl="length" data-val="${escHtml(o.id)}">${escHtml(o.label)}</button>`).join('')}
        </div>
      </section>
      <section class="chat-ctrl-sec">
        <h4>Style</h4>
        <div class="chat-ctrl-pills" role="group" aria-label="Creativity">
          ${TEMP_OPTS.map((o) => `<button type="button" class="chat-ctrl-pill${o.id === laiState.creativity ? ' is-on' : ''}" aria-pressed="${o.id === laiState.creativity ? 'true' : 'false'}" data-chat-ctrl="creativity" data-val="${escHtml(o.id)}">${escHtml(o.label)}</button>`).join('')}
        </div>
      </section>
      <section class="chat-ctrl-sec">
        <h4>Web access</h4>
        <div class="chat-ctrl-pills" role="group" aria-label="Web access">
          ${['auto', 'on', 'off'].map((v) => `<button type="button" class="chat-ctrl-pill${webMode === v ? ' is-on' : ''}" aria-pressed="${webMode === v ? 'true' : 'false'}" data-chat-ctrl="web" data-val="${v}" ${air && v !== 'off' ? 'disabled' : ''}>${v === 'auto' ? 'Auto' : v === 'on' ? 'On' : 'Off'}</button>`).join('')}
        </div>
        <p class="chat-ctrl-hint">${air ? 'Air-gapped mode forces web access Off.' : 'Auto looks up live facts only when needed. Local-first asks before every lookup and sends only the short query.'}</p>
      </section>
      <section class="chat-ctrl-sec">
        <h4>System prompt</h4>
        <textarea class="chat-ctrl-textarea" data-chat-system-prompt rows="4" maxlength="2000" placeholder="Add instructions for the assistant (optional)…" aria-label="System prompt">${escHtml(laiState.systemPrompt || '')}</textarea>
        <p class="chat-ctrl-hint">Stored on this device and sent with each request.</p>
      </section>
      <section class="chat-ctrl-sec">
        <h4>Privacy</h4>
        <p class="chat-ctrl-hint">${escHtml(laiPrivacyMode() === 'air-gapped' ? 'Air-gapped: no network tools are available.' : 'Local-first: chats stay on this device. Web lookup asks first.')} This chat is ${laiPrivacyMode() === 'air-gapped' ? 'air-gapped' : 'local-first'}.</p>
      </section>
    </div>`;
  }

  function updateChatSideButtons() {
    const open = chatSidebarModeNow() === 'chat-history' || chatSidebarModeNow() === 'chat-controls';
    const page = fullPageHost();
    if (!page) return;
    page.querySelectorAll('[data-lai="toggle-history"]').forEach((btn) => btn.setAttribute('aria-expanded', open ? 'true' : 'false'));
  }

  function mountChatSidebar(host, mode) {
    host = host || $('#docsSidebar');
    if (!host) return;
    chatSideMode = mode === 'chat-controls' ? 'chat-controls' : 'chat-history';
    const activeTab = chatSideMode === 'chat-controls' ? 'controls' : 'history';
    host.innerHTML = `<div class="rd-panel chat-side-panel">
      <div class="rd-head chat-side-head">
        <div class="chat-side-tabs" role="tablist" aria-label="Chat sidebar sections">
          <button type="button" role="tab" aria-selected="${activeTab === 'history' ? 'true' : 'false'}" class="chat-side-tab${activeTab === 'history' ? ' is-on' : ''}" data-chat-side-tab="history">Chats</button>
          <button type="button" role="tab" aria-selected="${activeTab === 'controls' ? 'true' : 'false'}" class="chat-side-tab${activeTab === 'controls' ? ' is-on' : ''}" data-chat-side-tab="controls">Controls</button>
        </div>
        <div class="rd-head-actions">
          ${activeTab === 'history' ? `<button type="button" class="btn mini primary" data-chat-side="new" title="Start a new chat">${icoSvg('plus', '+')}<span>New</span></button>` : ''}
          <button type="button" class="icon-btn" data-chat-side="close" aria-label="Close sidebar" title="Close">✕</button>
        </div>
      </div>
      ${activeTab === 'history'
        ? `<div class="rd-search-wrap chat-side-search"><label class="rd-search">${icoSvg('search', 'Search')}<input type="search" data-chat-search value="${escHtml(laiState.historyQuery || '')}" placeholder="Search chats…" autocomplete="off" aria-label="Search chats" /></label></div>
           <div class="rd-list chat-history-list" data-chat-list>${chatHistoryListHtml()}</div>`
        : chatControlsBodyHtml()}
    </div>`;
    updateChatSideButtons();
    if (activeTab === 'history') {
      void refreshConversations(false).then(() => {
        if (chatSidebarModeNow() !== chatSideMode || !document.contains(host)) return;
        if (laiState.renamingId) return;
        const listEl = host.querySelector('[data-chat-list]');
        if (listEl && !listEl.querySelector('[data-chat-rename-input]')) listEl.innerHTML = chatHistoryListHtml();
      });
    }
  }

  function refreshChatSidebar() {
    const mode = chatSidebarModeNow();
    if (mode !== 'chat-history' && mode !== 'chat-controls') return;
    const host = $('#docsSidebar');
    if (!host || !document.contains(host)) return;
    const prev = document.activeElement;
    const restoringSearch = !!(prev && prev.matches && prev.matches('[data-chat-search]'));
    const caret = restoringSearch ? prev.selectionStart : null;
    mountChatSidebar(host, mode);
    if (restoringSearch) {
      const inp = host.querySelector('[data-chat-search]');
      if (inp) { inp.focus(); if (caret != null) inp.setSelectionRange(caret, caret); }
    }
  }

  async function stopActiveReply() {
    clearWatchdog();
    if (!laiState.running && !laiAgentAbort) return;
    if (laiAgentAbort) { try { laiAgentAbort.abort(); } catch (err) { /* ignore */ } }
    try { stop(); } catch (err) { /* ignore */ }
    stopStreamingFlags();
    laiState.running = false;
    try { if (laiTurnPromise) await laiTurnPromise; } catch (err) { /* ignore */ }
  }

  function hydrateConversation(rec) {
    laiState.messages = (Array.isArray(rec && rec.messages) ? rec.messages : []).map((m) => ({
      ...m, role: m.role === 'user' ? 'user' : 'assistant', streaming: false, widget: null,
    }));
    laiState.activeMsgIdx = laiState.messages.length - 1;
    laiState.editingIdx = -1;
    laiState.error = '';
    laiState.allowAutoScroll = true;
    laiState.autoScroll = true;
    setLaiBanner('', '');
    const h = window.QuikHarness;
    if (h && h.ui && typeof h.ui.registerStoredArtifacts === 'function') h.ui.registerStoredArtifacts(laiState.messages);
  }

  async function openChatConversation(id) {
    const api = chatApi();
    if (!api || typeof api.openConversation !== 'function') return;
    if (laiState.running) await stopActiveReply();
    const rec = await api.openConversation(id);
    if (!rec) { if (typeof toast === 'function') toast('That chat could not be found.', 'bad'); await refreshConversations(false); refreshChatSidebar(); return; }
    laiState.activeConvId = rec.id;
    hydrateConversation(rec);
    const page = fullPageHost();
    if (page) renderLocalAiPage(page);
    await refreshConversations(false);
    refreshChatSidebar();
    if (window.matchMedia && window.matchMedia('(max-width: 1024px)').matches && window.QDRightSidebar) {
      window.QDRightSidebar.setMode('none');
    }
  }

  async function startFreshChat(host) {
    clearWatchdog();
    if (laiState.running) await stopActiveReply();
    laiState.running = false;
    stopStreamingFlags();
    try { if (typeof dsCloseSidebar === 'function') dsCloseSidebar(); } catch (err) { /* ignore */ }
    laiState.docSession = null;
    laiState.messages = [];
    laiState.activeMsgIdx = -1;
    laiState.editingIdx = -1;
    laiState.prompt = '';
    laiState.context = '';
    laiState.error = '';
    laiState.activeConvId = '';
    laiState.autoScroll = true;
    laiState.renamingId = '';
    setLaiBanner('', '');
    const api = chatApi();
    if (api && typeof api.newChat === 'function') { try { await api.newChat(); } catch (err) { /* ignore */ } }
    if (harnessAttachments() && typeof window.QuikHarness.attachments.clear === 'function') {
      try { window.QuikHarness.attachments.clear(); } catch (err) { /* ignore */ }
    }
    const target = host && document.contains(host) ? host : chatHost();
    if (target) renderLocalAiPage(target);
    await refreshConversations(false);
    refreshChatSidebar();
  }

  async function renameChatRecord(id, title) {
    const api = chatApi();
    if (!api || typeof api.renameConversation !== 'function') return;
    if (laiState.renamingId !== id) return;
    laiState.renamingId = '';
    const val = String(title == null ? '' : title).trim();
    if (!val) { refreshChatSidebar(); return; }
    try { await api.renameConversation(id, val); } catch (err) { /* keep old title */ }
    await refreshConversations(false);
    refreshChatSidebar();
  }

  async function deleteChatRecord(id) {
    const api = chatApi();
    if (!api || typeof api.deleteConversation !== 'function') return;
    const rec = (laiState.conversations || []).find((c) => c.id === id);
    const msg = `Delete "${rec && rec.title ? rec.title : 'this chat'}"? This cannot be undone.`;
    let ok = false;
    try {
      const h = window.QuikHarness;
      if (h && h.ui && typeof h.ui.confirm === 'function') ok = await h.ui.confirm({ title: 'Delete chat?', message: msg, confirmLabel: 'Delete' });
      else ok = window.confirm(msg);
    } catch (err) { ok = false; }
    if (!ok) return;
    const activeId = typeof api.activeConversationId === 'function' ? api.activeConversationId() : laiState.activeConvId;
    const wasActive = id === activeId || id === laiState.activeConvId;
    try { await api.deleteConversation(id); } catch (err) { if (typeof toast === 'function') toast('The chat could not be deleted.', 'bad'); return; }
    laiState.renamingId = '';
    if (wasActive) {
      try { if (typeof dsCloseSidebar === 'function') dsCloseSidebar(); } catch (err) { /* ignore */ }
      laiState.docSession = null;
      laiState.messages = [];
      laiState.activeMsgIdx = -1;
      laiState.editingIdx = -1;
      laiState.activeConvId = '';
      laiState.error = '';
      setLaiBanner('', '');
      if (harnessAttachments() && typeof window.QuikHarness.attachments.clear === 'function') {
        try { window.QuikHarness.attachments.clear(); } catch (err) { /* ignore */ }
      }
      const page = fullPageHost();
      if (page) renderLocalAiPage(page);
    }
    await refreshConversations(false);
    refreshChatSidebar();
    if (typeof toast === 'function') toast('Chat deleted.');
  }

  function onChatSidebarClose() {
    chatSideMode = '';
    updateChatSideButtons();
  }

  function noteChatStudioOpen() {
    chatSideMode = '';
    updateChatSideButtons();
  }

  /* Document-level handlers for the right chat sidebar (works on any page that mounts it). */
  document.addEventListener('click', (e) => {
    const side = e.target.closest && e.target.closest('[data-chat-side], [data-chat-side-tab]');
    if (side) {
      const rb = window.QDRightSidebar;
      if (side.dataset.chatSide === 'close') { if (rb) rb.setMode('none'); return; }
      if (side.dataset.chatSide === 'new') { void startFreshChat(fullPageHost()); return; }
      const tab = side.dataset.chatSideTab;
      if (tab === 'history' || tab === 'controls') {
        if (rb && typeof rb.setMode === 'function') rb.setMode(tab === 'controls' ? 'chat-controls' : 'chat-history');
        return;
      }
    }
    const openConv = e.target.closest && e.target.closest('[data-chat-open]');
    if (openConv) { e.preventDefault(); void openChatConversation(openConv.dataset.chatOpen); return; }
    const actEl = e.target.closest && e.target.closest('[data-chat-act]');
    if (actEl) {
      const id = actEl.dataset.chatId || '';
      if (actEl.dataset.chatAct === 'rename') {
        laiState.renamingId = id;
        refreshChatSidebar();
        const inp = document.querySelector(`[data-chat-rename-input="${CSS.escape(id)}"]`);
        if (inp) { inp.focus(); try { inp.select(); } catch (err) { /* ignore */ } }
      } else if (actEl.dataset.chatAct === 'delete') {
        void deleteChatRecord(id);
      }
      return;
    }
    const ctrl = e.target.closest && e.target.closest('[data-chat-ctrl]');
    if (ctrl) {
      const kind = ctrl.dataset.chatCtrl;
      const val = ctrl.dataset.val || '';
      if (kind === 'model') {
        if (!LAI_MODELS.some((m) => m.id === val)) return;
        laiState.modelId = val;
        state.modelId = val;
        laiState.confirmedWarnModelId = '';
        saveLaiPrefs();
        unloadModel();
        checkOfflineReady(val);
        const page = fullPageHost();
        if (page) renderLocalAiPage(page);
        refreshChatSidebar();
      } else if (kind === 'tone' || kind === 'length' || kind === 'creativity') {
        laiState[kind] = val;
        saveLaiPrefs();
        const page = fullPageHost();
        if (page) renderLocalAiPage(page);
        refreshChatSidebar();
      } else if (kind === 'web') {
        if (laiPrivacyMode() === 'air-gapped') { if (typeof toast === 'function') toast('Web lookup is forced Off in Air-gapped privacy mode.', 'info'); return; }
        if (!['auto', 'on', 'off'].includes(val)) return;
        laiState.webMode = val;
        saveLaiPrefs();
        const page = fullPageHost();
        if (page) renderLocalAiPage(page);
        refreshChatSidebar();
      }
      return;
    }
  });

  document.addEventListener('change', (e) => {
    const sel = e.target;
    if (!sel || !sel.matches) return;
    if (sel.matches('[data-chat-ctrl-select="mode"]')) {
      laiState.mode = sel.value;
      laiState.error = '';
      const page = fullPageHost();
      if (page) renderLocalAiPage(page);
      return;
    }
    if (sel.matches('[data-chat-system-prompt]')) {
      laiState.systemPrompt = sel.value;
      saveLaiPrefs();
    }
  });

  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!el || !el.matches) return;
    if (el.matches('[data-chat-search]')) {
      laiState.historyQuery = el.value;
      const host = el.closest('.rd-panel');
      const list = host && host.querySelector('[data-chat-list]');
      if (list) list.innerHTML = chatHistoryListHtml();
      return;
    }
    if (el.matches('[data-chat-system-prompt]')) {
      laiState.systemPrompt = el.value;
      return;
    }
    if (el.matches('[data-chat-rename-input]')) return;
  });

  document.addEventListener('keydown', (e) => {
    const el = e.target;
    if (!el || !el.matches || !el.matches('[data-chat-rename-input]')) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      void renameChatRecord(el.dataset.chatRenameInput, el.value);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      laiState.renamingId = '';
      refreshChatSidebar();
    }
  });

  document.addEventListener('focusout', (e) => {
    const el = e.target;
    if (el && el.matches && el.matches('[data-chat-rename-input]')) {
      if (!el.isConnected) return;
      const id = el.dataset.chatRenameInput;
      if (laiState.renamingId === id) void renameChatRecord(id, el.value);
    }
  });

  document.addEventListener('quiktools:regenerate', (ev) => {
    const prompt = ev && ev.detail && ev.detail.prompt;
    if (!prompt || laiState.running) return;
    const host = activeChatHost();
    if (host) sendChatMessage(host, String(prompt), '');
  });

  try {
    const privacyApi = window.QuikHarness && window.QuikHarness.privacy;
    if (privacyApi && typeof privacyApi.subscribe === 'function') {
      privacyApi.subscribe(() => {
        const host = activeChatHost();
        if (host) renderLocalAiPage(host);
      });
    }
  } catch (err) { /* privacy pill sync is optional */ }

  try {
    const dgApi = qhDocgen();
    if (dgApi && dgApi.session && typeof dgApi.session.subscribe === 'function') {
      let dgWasActive = false;
      dgApi.session.subscribe((snap) => {
        const active = !!(snap && snap.kind);
        if (active && !dgWasActive) {
          laiState.docgenMessage = '';
          dgOpenHost();
        } else if (!active && dgWasActive) {
          const host = $('#docsSidebar');
          if (host) dsRenderSidebar(host);
          laiState.docgenPanel = 'preview';
        }
        dgWasActive = active;
      });
    }
  } catch (err) { /* docgen sidebar sync is optional */ }

  try {
    const hSched = window.QuikHarness && window.QuikHarness.scheduler;
    if (hSched && typeof hSched.subscribe === 'function') {
      let prevChatKey = '';
      hSched.subscribe((snaps) => {
        const chatSnap = Array.isArray(snaps) ? snaps.find((s) => s && s.slot === 'chat') : null;
        if (!chatSnap) return;
        const activeTarget = chatSnap.loadedModelId || chatSnap.desiredModelId;
        if (activeTarget && laiModelDef(activeTarget) && laiState.modelId !== activeTarget && !laiState.running) {
          laiState.modelId = activeTarget;
          state.modelId = activeTarget;
        }
        const key = `${chatSnap.state}:${chatSnap.loadState || ''}:${chatSnap.loadedModelId || ''}:${chatSnap.desiredModelId || ''}:${chatSnap.percent || 0}`;
        if (key === prevChatKey) return;
        prevChatKey = key;
        if (chatSnap.state === 'loading') {
          const isCachedLoad = chatSnap.cacheHit === true || chatSnap.loadState === 'LOADING_FROM_CACHE' || chatSnap.loadState === 'CACHE_HIT' || chatSnap.loadState === 'INITIALIZING_GPU' || chatSnap.loadState === 'CHECKING_CACHE' || chatSnap.loadState === 'VERIFYING';
          state.ready = false;
          state.cacheHit = isCachedLoad;
          state.loadState = chatSnap.loadState || (isCachedLoad ? 'LOADING_FROM_CACHE' : 'DOWNLOADING');
          state.progress = Math.max(0, Math.min(100, Number(chatSnap.percent) || 0));
          state.status = state.loadState === 'DOWNLOADING' ? 'downloading' : 'thinking';
          state.stage = chatSnap.stage || (state.loadState === 'DOWNLOADING' ? 'Downloading model…' : 'Loading cached model…');
          syncFloatProgress();
          const host = activeChatHost();
          if (host) paintLaiToolbar(host);
          emit();
        } else if (chatSnap.state === 'ready') {
          state.ready = true;
          state.offlineReady = true;
          state.loadState = 'READY';
          state.cacheHit = Boolean(chatSnap.cacheHit);
          if (chatSnap.device) state.device = chatSnap.device;
          if (!laiState.running) {
            state.status = 'idle';
            state.stage = 'Ready';
          }
          syncFloatProgress();
          const host = activeChatHost();
          if (host) paintLaiToolbar(host);
          emit();
        } else if ((chatSnap.state === 'idle' || chatSnap.state === 'offloaded') && !laiState.running) {
          state.ready = false;
          state.progress = 0;
          state.status = 'idle';
          state.loadState = 'READY';
          syncFloatProgress();
          const host = activeChatHost();
          if (host) paintLaiToolbar(host);
          emit();
        }
      });
    }
  } catch (err) { /* scheduler sync is optional */ }

  if (window.QuikHarness && typeof window.QuikHarness.onAuthChange === 'function') {
    window.QuikHarness.onAuthChange(() => {
      // Logout/login switches the storage adapter: clear the visible user chat, keep device-level models.
      laiState.messages = [];
      laiState.docSession = null;
      laiState.lastFinished = null;
      laiState.sheetSel = null;
      laiState.sheetMsg = '';
      laiState.docgenMsg = '';
      laiState.docgenPanel = 'preview';
      try { if (qhDocgen() && qhDocgen().session && qhDocgen().session.hasActive()) qhDocgen().session.clearView(); } catch (err) { /* ignore */ }
      laiState.error = '';
      try { if (qhSheets && qhSheets() && qhSheets().session && qhSheets().session.hasActive()) qhSheets().session.clearView(); } catch (err) { /* ignore */ }
      try { dsSetMascot('idle'); } catch (err) { /* ignore */ }
      const host = activeChatHost();
      if (host) renderLocalAiPage(host);
    });
  }

  function collectChatHistory(upToExclusive) {
    const end = typeof upToExclusive === 'number' ? upToExclusive : laiState.messages.length;
    const raw = [];
    for (let i = Math.max(0, end - 8); i < end; i++) {
      const item = laiState.messages[i];
      if (!item || item.widget || item.streaming) continue;
      if (item.role === 'user') {
        const txt = [item.prompt, item.context].filter(Boolean).join('\n\n').trim();
        if (txt) raw.push({ role: 'user', content: txt.slice(0, 1200) });
      } else if (item.role === 'assistant' && item.text) {
        raw.push({ role: 'assistant', content: String(item.text).slice(0, 1400) });
      }
    }
    return raw.slice(-6);
  }

  /* ---------------- Agentic chat harness (fast path + composite workflows + tool calling) ---------------- */
  let laiAgentAbort = null;
  let laiTurnPromise = null;
  let chatSideMode = '';

  function harnessAgentAvailable() {
    const h = window.QuikHarness;
    return !!(h && h.agent && typeof h.agent.run === 'function');
  }

  function harnessAttachments() {
    const h = window.QuikHarness;
    return h && h.attachments && typeof h.attachments.list === 'function' ? h.attachments : null;
  }

  function attachMetaText(m) {
    if (m.error) return 'could not read';
    if (m.kind === 'pdf') return (m.pages || 1) + (m.pages === 1 ? ' page' : ' pages') + (m.ocrPages && m.ocrPages.length ? ' · OCR' : '');
    if (m.rows != null) return m.rows + (m.rows === 1 ? ' row' : ' rows');
    if (m.width && m.height) return m.width + '×' + m.height;
    return m.kind || 'file';
  }

  function attachExtLabel(m) {
    const rawExt = String(m && m.name || '').split('.').pop() || '';
    if (rawExt && rawExt !== m.name && rawExt.length <= 5) return rawExt.toUpperCase();
    if (m && m.kind === 'image') return 'IMG';
    if (m && m.kind && m.kind !== 'other') return String(m.kind).toUpperCase();
    return 'FILE';
  }

  function renderAttachThumbsHtml(list, opts) {
    if (!Array.isArray(list) || !list.length) return '';
    const removable = Boolean(opts && opts.removable);
    return `<div class="qt-attach-bar">${list.map((m) => {
      const meta = attachMetaText(m);
      const tip = m.error || (meta ? `${m.name} (${meta})` : m.name);
      const preview = m.thumbUrl
        ? `<img class="qt-attach-thumb-img" src="${escHtml(m.thumbUrl)}" alt="${escHtml(m.name)}" />`
        : `<span class="qt-attach-file-tile"><span class="qt-attach-ext">${escHtml(attachExtLabel(m))}</span><span class="qt-attach-name">${escHtml(m.name)}</span></span>`;
      const removeBtn = removable
        ? `<button type="button" class="qt-attach-remove" data-lai="detach" data-att-id="${escHtml(m.id)}" aria-label="Remove ${escHtml(m.name)}">✕</button>`
        : '';
      return `<div class="qt-attach-thumb${m.error ? ' is-error' : ''}" title="${escHtml(tip)}">${preview}${removeBtn}</div>`;
    }).join('')}</div>`;
  }

  function snapshotAttachedFiles() {
    const api = harnessAttachments();
    if (!api) return undefined;
    try {
      const list = api.list() || [];
      return list.length ? list.map((m) => ({ ...m })) : undefined;
    } catch (err) {
      return undefined;
    }
  }

  function laiAttachBarHtml() {
    const api = harnessAttachments();
    if (!api) return '';
    let list = [];
    try { list = api.list() || []; } catch (err) { list = []; }
    return renderAttachThumbsHtml(list, { removable: true });
  }

  async function handleAttachFiles(page, files) {
    const api = harnessAttachments();
    if (!api) { toast('Attachments are not ready yet. Reload the page.', 'bad'); return; }
    const list = Array.from(files || []);
    if (!list.length) return;
    setLaiBanner('info', `Reading ${list.length === 1 ? list[0].name : list.length + ' files'} on this device…`);
    renderLocalAiPage(page);
    let records = [];
    try {
      records = await api.ingestFiles(list, {
        onProgress: (p) => { if (p && p.stage && ui.state) ui.state.textContent = p.stage; },
      });
    } catch (err) {
      toast(String((err && err.message) || err || 'The file could not be read.'), 'bad');
    }
    // Spreadsheet attachments (.csv / .xlsx / .tsv) open straight into the Spreadsheet Studio sidebar.
    const sheetFile = list.find((f) => /\.(csv|tsv|xlsx|xls)$/i.test(f.name || ''));
    if (sheetFile) {
      const apiS = qhSheets();
      if (apiS && typeof apiS.importFile === 'function') {
        try {
          const imported = await apiS.importFile(sheetFile);
          if (imported && imported.ok) {
            laiState.sheetMsg = `Opened ${sheetFile.name} in the spreadsheet sidebar.`;
            laiState.sheetMsgKind = 'ok';
            if (typeof toast === 'function') toast(`Opened ${sheetFile.name} in the sidebar. Ask me to sum, sort, audit or export it.`);
            const hst = activeChatHost();
            if (hst) persistChatState();
          } else if (typeof toast === 'function') toast((imported && imported.error) || 'The spreadsheet could not be opened.', 'bad');
        } catch (err) { /* keep the attachment flow working */ }
      }
    }
    const bad = records.filter((r) => r && r.manifest && r.manifest.error);
    const good = records.filter((r) => r && r.manifest && !r.manifest.error);
    if (bad.length) setLaiBanner('warn', `${bad[0].manifest.name}: ${bad[0].manifest.error}`);
    else if (good.length) setLaiBanner('ok', `Attached ${good.length === 1 ? good[0].manifest.name : good.length + ' files'}. They are read on this device only.`);
    else setLaiBanner('', '');
    if (document.contains(page)) renderLocalAiPage(page);
  }

  function chatExtrasHtml(msg, idx) {
    let extras = '';
    try {
      const h = window.QuikHarness;
      if (h && h.ui && typeof h.ui.renderMessageExtras === 'function') extras = h.ui.renderMessageExtras(null, msg.artifacts);
    } catch (err) { /* ignore render errors */ }
    const options = Array.isArray(msg.options) && msg.options.length
      ? `<div class="lai-widget-chips lai-option-chips">${msg.options.map((o) => {
          const value = String((o && o.value) != null ? o.value : '');
          const label = String((o && o.label) || value);
          return `<button type="button" class="btn mini" data-lai-option-msg="${idx}" data-lai-option="${escHtml(value)}" data-lai-option-label="${escHtml(label)}">${escHtml(label)}</button>`;
        }).join('')}</div>`
      : '';
    return `${extras}${options}`;
  }

  async function runChatAgent(page, params) {
    const { p, c, m, mod, history, len, tone, temp } = params;
    const h = window.QuikHarness;
    const controller = new AbortController();
    laiAgentAbort = controller;
    const msgIdx = laiState.activeMsgIdx;
    const getMsg = () => laiState.messages[msgIdx];
    const paintText = () => {
      const msg = getMsg();
      if (!msg) return;
      const el = $(`[data-lai-msg-text="${msgIdx}"]`, page);
      if (el) {
        const wasOpen = Boolean(el.querySelector('.lai-think-details[open]'));
        el.innerHTML = formatChatHtml(msg.text || '', !!msg.streaming, msg);
        if (wasOpen) {
          const det = el.querySelector('.lai-think-details');
          if (det) det.open = true;
        }
        scrollChatToBottom(page);
      }
    };
    const paintWebStatus = () => {
      paintText();
    };
    const refresh = () => { if (page && document.contains(page)) renderLocalAiPage(page); };
    const syncDownloadChrome = () => {
      if (!page || !document.contains(page)) return;
      if (state.status !== 'downloading') { paintLaiToolbar(page); return; }
      let btn = page.querySelector('#laiToolbarActions [data-lai="cancel-dl"]');
      if (!btn) { paintLaiToolbar(page); btn = page.querySelector('#laiToolbarActions [data-lai="cancel-dl"]'); }
      if (btn) btn.textContent = `Cancel (${Number(state.progress || 0)}%)`;
    };
    let lastActivityKey = '';
    try {
      const result = await h.agent.run({
        text: p,
        contextText: c,
        history: history || [],
        mode: m.id,
        modeHint: [laiState.systemPrompt ? `Custom instructions from the user: ${laiState.systemPrompt}` : '', len.hint, tone.hint].filter(Boolean).join(' '),
        modelId: laiState.modelId,
        modelParamB: mod.paramB,
        webMode: laiWebModeEffective(),
        runtime: mod.engine || 'onnx',
        preferDevice: laiState.preferDevice || '',
        fallbackModelId: mod.fallbackId || undefined,
        maxTokens: len.tokens,
        temperature: temp.temp,
        doSample: temp.doSample,
        signal: controller.signal,
        callbacks: {
          onDelta: (text) => {
            const msg = getMsg();
            if (!msg) return;
            msg.text = text;
            if (laiWatchRun) { laiWatchRun.gotToken = true; laiWatchRun.lastActivityAt = Date.now(); }
            paintText();
          },
          onReset: () => {
            const msg = getMsg();
            if (msg) { msg.text = ''; paintText(); }
          },
          onActivity: (steps, artifacts) => {
            const msg = getMsg();
            if (!msg) return;
            msg.activity = steps;
            const serialized = h.ui && typeof h.ui.serializeArtifacts === 'function' ? h.ui.serializeArtifacts(artifacts) : [];
            msg.artifacts = serialized && serialized.length ? serialized : undefined;
            if (h.ui && typeof h.ui.registerArtifacts === 'function') h.ui.registerArtifacts(artifacts || []);
            const key = steps.map((s) => `${s.label}:${s.status}`).join('|') + '#' + (artifacts ? artifacts.length : 0);
            if (key !== lastActivityKey) { lastActivityKey = key; refresh(); }
          },
          onStatus: (st, stage, loadState) => {
            if (laiWatchRun) laiWatchRun.lastActivityAt = Date.now();
            if (loadState) state.loadState = loadState;
            const isNetDownload = st === 'loading' && (!loadState || loadState === 'DOWNLOADING');
            if (isNetDownload) {
              state.loadState = 'DOWNLOADING';
              state.cacheHit = false;
              setStatus('downloading', stage || 'Downloading model…');
              showProgress(state.progress, state.stage);
              syncDownloadChrome();
            } else if (st === 'running') {
              if (loadState === 'CACHE_HIT' || loadState === 'LOADING_FROM_CACHE') state.cacheHit = true;
              setStatus('thinking', stage || (loadState === 'LOADING_FROM_CACHE' ? 'Loading cached model…' : 'Thinking…'));
              syncDownloadChrome();
            } else if (state.status === 'downloading') {
              hideProgress();
              setStatus(st === 'ready' ? 'idle' : 'thinking', stage || '');
              syncDownloadChrome();
            }
            if (ui.state && stage) ui.state.textContent = stage;
          },
          onProgress: (p) => {
            if (laiWatchRun) laiWatchRun.lastActivityAt = Date.now();
            const explicitDownloading = p.loadState === 'DOWNLOADING' || p.isCachedRead === false;
            const explicitCached = p.isCachedRead === true
              || p.loadState === 'LOADING_FROM_CACHE'
              || p.loadState === 'CACHE_HIT'
              || p.loadState === 'INITIALIZING_GPU'
              || p.loadState === 'VERIFYING';
            const fromCache = !explicitDownloading && Boolean(
              explicitCached
              || (state.cacheHit && state.loadState !== 'DOWNLOADING')
            );
            if (fromCache) {
              state.cacheHit = true;
              state.loadState = p.loadState && p.loadState !== 'DOWNLOADING' ? p.loadState : 'LOADING_FROM_CACHE';
              state.cacheLoadedMB = Number(p.loadedMB) || 0;
              if (p.totalMB != null) state.totalMB = Number(p.totalMB) || state.totalMB;
              state.progress = Math.max(0, Math.min(100, Number(p.percent) || 0));
              setStatus('thinking', state.loadState === 'INITIALIZING_GPU' ? 'Initializing GPU…' : 'Loading cached model…');
              syncDownloadChrome();
            } else {
              state.cacheHit = false;
              state.loadState = 'DOWNLOADING';
              if (p.networkBytes) state.actualBytesDownloaded = Math.max(state.actualBytesDownloaded || 0, Number(p.networkBytes) || 0);
              showProgress(p.percent, state.stage || 'Downloading model…', p.loadedMB, p.totalMB);
              setStatus('downloading', state.stage || 'Downloading model…');
              syncDownloadChrome();
            }
          },
          onWebStep: (line) => {
            const msg = getMsg();
            if (!msg) return;
            msg.webStatus = line || '';
            if (laiWatchRun) laiWatchRun.lastActivityAt = Date.now();
            try { dsSetMascot(line ? 'searching_web' : 'thinking'); } catch (err2) { /* mascot is decorative */ }
            paintWebStatus();
          },
          onConfirm: (req) => confirmAboveChat(page, req),
        },
      });
      if (laiWatchRun) { laiWatchRun.gotToken = true; laiWatchRun.lastActivityAt = Date.now(); }
      if (result && result.kind === 'error') throw new Error(result.error || 'The local AI could not complete this request.');
      clearWatchdog();
      laiState.running = false;
      stopStreamingFlags();
      if (state.status === 'downloading') { hideProgress(); setStatus('idle', 'Ready.'); }
      const msg = getMsg();
      if (msg) {
        msg.streaming = false;
        msg.webStatus = '';
        msg.text = String((result && result.text) || msg.text || '').trim() || ((result && result.stopped) ? 'Stopped.' : 'Done.');
        if (result && Array.isArray(result.steps) && result.steps.length) msg.activity = result.steps;
        if (result && Array.isArray(result.sources) && result.sources.length) msg.sources = result.sources;
        else delete msg.sources;
        if (result && result.webNote) msg.webNote = result.webNote;
        else delete msg.webNote;
        const serialized = h.ui && typeof h.ui.serializeArtifacts === 'function' ? h.ui.serializeArtifacts((result && result.artifacts) || []) : [];
        if (serialized.length) {
          msg.artifacts = serialized;
          if (h.ui && typeof h.ui.registerArtifacts === 'function') h.ui.registerArtifacts(result.artifacts);
        }
        if (result && Array.isArray(result.options) && result.options.length) msg.options = result.options;
      }
      try { syncMascotFromStatus('ready'); } catch (err3) { /* mascot is decorative */ }
      persistChatState();
      refresh();
    } catch (err) {
      clearWatchdog();
      if (controller.signal.aborted) {
        laiState.running = false;
        stopStreamingFlags();
        if (state.status === 'downloading') { hideProgress(); setStatus('idle', 'Stopped.'); }
        const msg = getMsg();
        if (msg) { msg.streaming = false; msg.webStatus = ''; if (!msg.text) msg.text = 'Stopped.'; }
        try { syncMascotFromStatus('ready'); } catch (err3) { /* ignore */ }
        persistChatState();
        refresh();
      } else {
        const errMsg = getMsg();
        if (errMsg) errMsg.webStatus = '';
        if (state.status === 'downloading') hideProgress();
        try { syncMascotFromStatus('ready'); } catch (err3) { /* ignore */ }
        handleError('generate', String((err && err.message) || err || 'The local AI could not complete this request.'));
      }
    } finally {
      if (state.status === 'downloading') hideProgress();
      if (laiAgentAbort === controller) laiAgentAbort = null;
    }
  }

  async function sendChatMessage(page, promptOverride, contextOverride, opts) {
    let m = laiModeDef(laiState.mode);
    let mod = laiModelDef(laiState.modelId);
    const len = LENGTH_OPTS.find((l) => l.id === laiState.length) || LENGTH_OPTS[1];
    const tone = TONE_OPTS.find((t) => t.id === laiState.tone) || TONE_OPTS[0];
    const temp = TEMP_OPTS.find((c) => c.id === laiState.creativity) || TEMP_OPTS[0];

    const p = String(promptOverride != null ? promptOverride : laiState.prompt).trim();
    const c = String(contextOverride != null ? contextOverride : laiState.context).trim();
    if (!p && !c) {
      laiState.error = 'Type a message or paste some context first.';
      renderLocalAiPage(page);
      return;
    }

    // Let natural-language intent select the appropriate workflow even when "Ask anything" pill is selected
    const intentApiPre = qhIntent();
    if (m.id === 'ask' && intentApiPre && typeof intentApiPre.analyzeRequestIntent === 'function') {
      try {
        const detected = intentApiPre.analyzeRequestIntent(p, { activePill: m.id });
        const modeMap = {
          summarize: 'summarize',
          extract_information: 'extract',
          translate: 'translate',
          format_content: 'clean',
        };
        if (detected && modeMap[detected.intent]) {
          m = laiModeDef(modeMap[detected.intent]);
        }
      } catch (err) { /* keep default ask mode */ }
    }

    const reuse = opts && opts.reuseLastAssistant;
    const keepFixState = opts && opts.keepFixState;
    laiState.editingIdx = -1;
    if (!reuse && !keepFixState && !(opts && opts.skipSuperpower)) {
      // When files are attached, let the agent harness route the request (it reads attachments and still has the fast path).
      const attNow = harnessAttachments() ? harnessAttachments().list() : [];
      if (!attNow.length && tryHandleSuperpowerPrompt(page, p, c)) {
        laiState.docSuggestion = null;
        return;
      }
      if (!laiState.docSession || !laiState.docSession.active) {
        let sug = null;
        if (intentApiPre && typeof intentApiPre.suggestDocumentCandidate === 'function') {
          try { sug = intentApiPre.suggestDocumentCandidate(p); } catch (err) { sug = null; }
        }
        if (sug) laiState.docSuggestion = sug;
      }
    }
    if (!keepFixState) {
      laiState.autoRetriedWasm = false;
      laiState.fixAttempts = 0;
      setLaiBanner('', '');
    }

    // Check device limits before downloading or running uncached higher-parameter models
    const dlCheck = await canStartModelDownload(laiState.modelId);
    if (!dlCheck.allowed && !reuse && !keepFixState && !(opts && opts.skipSetupPrompt) && !state.ready && dlCheck.cached) {
      if (dlCheck.level === 'blocked') {
        laiState.error = dlCheck.check.reason;
        renderLocalAiPage(page);
        return;
      }
    }
    if (!dlCheck.allowed && !dlCheck.cached && !state.ready) {
      if (dlCheck.level === 'blocked') {
        laiState.error = dlCheck.check.reason;
        setLaiBanner('warn', `Download limit: ${dlCheck.check.reason}`);
        renderLocalAiPage(page);
        return;
      }
    }

    const msgAttachments = snapshotAttachedFiles();

    // First-time visit setup right inside chat when model is neither loaded nor cached yet
    if (!reuse && !keepFixState && !(opts && opts.skipSetupPrompt) && !state.ready) {
      const isCached = state.offlineReady || await checkOfflineReady(laiState.modelId);
      if (!isCached && !state.ready && state.status === 'idle') {
        laiState.prompt = '';
        laiState.context = '';
        laiState.showContext = false;
        laiState.messages.push({ role: 'user', mode: m.id, prompt: p, context: c, attachments: msgAttachments, at: new Date().toISOString() });
        laiState.messages.push({
          role: 'assistant',
          modelLabel: 'QuikTools AI Setup',
          text: `To answer "${p.slice(0, 72)}${p.length > 72 ? '…' : ''}" completely offline, pick a local AI model size below for a quick one-time setup:`,
          streaming: false,
          widget: {
            kind: 'first-time-setup',
            modelId: laiState.modelId,
            prompt: p,
            context: c,
            downloading: false,
          },
          at: new Date().toISOString(),
        });
        renderLocalAiPage(page);
        return;
      }
    }

    if (!reuse) {
      laiState.messages.push({ role: 'user', mode: m.id, prompt: p, context: c, attachments: msgAttachments, at: new Date().toISOString() });
      laiState.messages.push({ role: 'assistant', modelLabel: mod.label, text: '', streaming: true, at: new Date().toISOString() });
      laiState.activeMsgIdx = laiState.messages.length - 1;
      laiState.prompt = '';
      laiState.context = '';
      laiState.showContext = false;
    } else if (laiState.activeMsgIdx >= 0 && laiState.messages[laiState.activeMsgIdx]) {
      stopStreamingFlags();
      laiState.messages[laiState.activeMsgIdx].widget = null;
      laiState.messages[laiState.activeMsgIdx].streaming = true;
      laiState.messages[laiState.activeMsgIdx].text = '';
      laiState.messages[laiState.activeMsgIdx].modelLabel = mod.label;
    } else {
      laiState.messages.push({ role: 'assistant', modelLabel: mod.label, text: '', streaming: true, at: new Date().toISOString() });
      laiState.activeMsgIdx = laiState.messages.length - 1;
    }

    const history = collectChatHistory(Math.max(0, laiState.activeMsgIdx - 1));
    const recForCtx = (laiState.docSession && laiState.docSession.active) ? dsResolveRecord() : null;
    const filledDocDetails = recForCtx ? dsCollectFilledDetailsContext(recForCtx) : '';
    const effectiveCtx = [c, filledDocDetails ? `Active document filled Details:\n${filledDocDetails}` : ''].filter(Boolean).join('\n\n');
    const docContextHint = (laiState.docSession && laiState.docSession.active)
      ? ` The user is currently building "${dsRecordTitle()}" inside QuikTools. Use the Active document filled Details if provided; keep replies concise and accurate.`
      : '';
    const sysParts = [m.system + docContextHint, laiState.systemPrompt ? `Custom instructions from the user: ${laiState.systemPrompt}` : '', len.hint, tone.hint].filter(Boolean).join(' ');
    const promptText = m.buildPrompt(p || m.label, effectiveCtx);
    laiState.error = '';
    laiState.running = true;
    laiState.autoScroll = true;
    renderLocalAiPage(page);
    startWatchdog(page, { wasCachedOrReady: state.ready || state.offlineReady });

    if (harnessAgentAvailable() && !(opts && opts.noAgent)) {
      laiTurnPromise = runChatAgent(page, { p, c: effectiveCtx, m, mod, history, len, tone, temp });
      return laiTurnPromise;
    }

    run(
      {
        prompt: promptText,
        system: sysParts,
        history,
        maxTokens: len.tokens,
        doSample: temp.doSample,
        temperature: temp.temp,
        modelId: laiState.modelId,
        engine: mod.engine || 'onnx',
        fallbackModelId: mod.fallbackId || LAI_DEFAULT_MODEL,
        preferDevice: laiState.preferDevice || undefined,
      },
      {
        onChunk: (text) => {
          if (laiWatchRun) {
            laiWatchRun.gotToken = true;
            laiWatchRun.lastActivityAt = Date.now();
          }
          const msg = laiState.messages[laiState.activeMsgIdx];
          if (msg) {
            msg.text = text;
            const el = $(`[data-lai-msg-text="${laiState.activeMsgIdx}"]`, page);
            if (el) {
              const wasOpen = Boolean(el.querySelector('.lai-think-details[open]'));
              el.innerHTML = formatChatHtml(text, true, msg);
              if (wasOpen) {
                const det = el.querySelector('.lai-think-details');
                if (det) det.open = true;
              }
              scrollChatToBottom(page);
            }
          }
        },
        onDone: (finalText) => {
          clearWatchdog();
          laiState.running = false;
          stopStreamingFlags();
          const msg = laiState.messages[laiState.activeMsgIdx];
          if (msg) {
            msg.streaming = false;
            msg.text = String(finalText || msg.text || '').trim();
          }
          if (laiState.banner && laiState.banner.kind === 'info') {
            setLaiBanner('ok', 'Recovered automatically — response complete.');
          }
          persistChatState();
          const host = activeChatHost();
          if (host) renderLocalAiPage(host);
        },
        onError: (err) => {
          clearWatchdog();
          const errMsg = (err && err.message) || 'Local AI could not complete that request.';
          const host = activeChatHost();
          if (host) {
            applyAutoFixAndRetry(host, errMsg);
          } else {
            laiState.running = false;
            stopStreamingFlags();
          }
        },
        onCancel: () => {
          clearWatchdog();
          laiState.running = false;
          stopStreamingFlags();
          persistChatState();
          const host = activeChatHost();
          if (host) renderLocalAiPage(host);
        },
      },
    );
  }

  function bindLocalAiPage(page) {
    page.addEventListener('dragover', (e) => {
      if (!e.dataTransfer) return;
      const types = Array.from(e.dataTransfer.types || []);
      if (!types.includes('Files')) return;
      e.preventDefault();
      page.classList.add('is-dragging');
    });
    page.addEventListener('dragleave', (e) => {
      if (e.target === page || !page.contains(e.relatedTarget)) page.classList.remove('is-dragging');
    });
    page.addEventListener('drop', (e) => {
      page.classList.remove('is-dragging');
      if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
      e.preventDefault();
      handleAttachFiles(page, e.dataTransfer.files);
    });
    page.addEventListener('input', (e) => {
      if (e.target.id === 'laiPrompt') {
        laiState.prompt = e.target.value;
        autoGrowPrompt(page);
        updateMentionMenu(page, e.target);
      }
      else if (e.target.id === 'laiContext') laiState.context = e.target.value;
      else if (e.target.matches('[data-lai-edit-input]')) laiState.editPromptDraft = e.target.value;
      else if (e.target.matches('[data-lai-edit-ctx]')) laiState.editContextDraft = e.target.value;
    });

    /* ---------------- / Tools & @ Files Autocomplete Menu ---------------- */
    let acItems = [];
    let acActiveIdx = 0;
    let acTrigger = null; // { kind: '/' | '@', start: number, end: number }

    function collectSlashItems(query) {
      const q = String(query || '').toLowerCase();
      const items = [
        { kind: 'cmd', id: '/commands', label: '/commands', desc: 'List all local tools & slash commands', badge: 'Command' },
        { kind: 'cmd', id: '/tools', label: '/tools', desc: 'Search the local tool catalogue', badge: 'Command' },
        { kind: 'cmd', id: '/save', label: '/save', desc: 'Save a summary of this chat to session memory', badge: 'Memory' },
        { kind: 'cmd', id: '/sessions', label: '/sessions', desc: 'List saved chat sessions', badge: 'Memory' },
        { kind: 'cmd', id: '/resume', label: '/resume', desc: 'Resume a saved session in this chat', badge: 'Memory' },
        { kind: 'cmd', id: '/memory', label: '/memory', desc: 'Show active session memory', badge: 'Memory' },
      ];
      try {
        const h = window.QuikHarness;
        const priv = laiPrivacyMode();
        const tools = h && h.registry && typeof h.registry.list === 'function' ? h.registry.list() : [];
        for (const t of tools) {
          if (!t || t.name === 'tools.discover') continue;
          if (priv === 'air-gapped' && t.permission === 'external_network') continue;
          const cmd = `/${String(t.name).replace(/\./g, '-').toLowerCase()}`;
          items.push({
            kind: 'tool',
            id: cmd,
            label: cmd,
            desc: String(t.description || '').split(/[.!?](\s|$)/)[0].slice(0, 90),
            badge: (t.domains && t.domains[0]) || 'tool',
          });
        }
      } catch (err) { /* ignore */ }
      return (q ? items.filter((x) => x.label.toLowerCase().includes(q) || x.desc.toLowerCase().includes(q) || x.badge.toLowerCase().includes(q)) : items).slice(0, 12);
    }

    function collectStorageFileItems(query) {
      const q = String(query || '').toLowerCase();
      const items = [];
      try {
        const att = harnessAttachments();
        if (att) {
          for (const a of att.list()) {
            const name = a && a.manifest && a.manifest.name;
            if (name) items.push({ kind: 'attached', id: a.manifest.id, label: name, desc: attachMetaText(a.manifest) || 'Attached', badge: 'Attached' });
          }
        }
      } catch (err) { /* ignore */ }
      try {
        const b = dsBridge();
        const docs = (b && b.ws && b.ws().docs) || [];
        for (const d of docs) {
          const title = (d.blueprint && d.blueprint.title) || d.subject || d.type || 'Untitled document';
          items.push({
            kind: 'doc',
            id: d.id,
            label: title,
            desc: [d.type, d.date].filter(Boolean).join(' · ') || 'Saved document',
            badge: 'Document',
            record: d,
          });
        }
      } catch (err) { /* ignore */ }
      try {
        if (window.InvoiceEngine && typeof window.InvoiceEngine.load === 'function') {
          const st = window.InvoiceEngine.load();
          const list = (st && st.invoices) || [];
          for (const inv of list) {
            const title = `${inv.number || inv.id}${inv.clientName ? ` — ${inv.clientName}` : ''}`;
            items.push({
              kind: 'invoice',
              id: inv.id,
              label: title,
              desc: [inv.kind === 'bill' ? 'Purchase Bill' : 'Invoice', inv.date].filter(Boolean).join(' · '),
              badge: inv.kind === 'bill' ? 'Bill' : 'Invoice',
              record: inv,
            });
          }
        }
      } catch (err) { /* ignore */ }
      return (q ? items.filter((x) => x.label.toLowerCase().includes(q) || x.desc.toLowerCase().includes(q) || x.badge.toLowerCase().includes(q)) : items).slice(0, 12);
    }

    function closeMentionMenu() {
      acItems = [];
      acActiveIdx = 0;
      acTrigger = null;
      const menu = page.querySelector('#laiAcMenu');
      if (menu) { menu.hidden = true; menu.innerHTML = ''; }
    }

    function renderMentionMenu() {
      const menu = page.querySelector('#laiAcMenu');
      if (!menu) return;
      if (!acItems.length) {
        menu.hidden = false;
        menu.innerHTML = `<div class="lai-ac-empty">${acTrigger && acTrigger.kind === '@' ? 'No saved documents or files in storage yet.' : 'No matching tools.'}</div>`;
        return;
      }
      menu.hidden = false;
      menu.innerHTML = acItems.map((it, idx) => `
        <button type="button" role="option" aria-selected="${idx === acActiveIdx ? 'true' : 'false'}" class="lai-ac-item${idx === acActiveIdx ? ' is-active' : ''}" data-lai-ac-idx="${idx}">
          <span class="lai-ac-main">
            <b>${escHtml(it.label)}</b>
            <small>${escHtml(it.desc || '')}</small>
          </span>
          <span class="lai-ac-badge">${escHtml(it.badge || '')}</span>
        </button>`).join('');
    }

    function updateMentionMenu(targetPage, ta) {
      if (!ta) return;
      const pos = typeof ta.selectionStart === 'number' ? ta.selectionStart : ta.value.length;
      const before = ta.value.slice(0, pos);
      const m = /(?:^|\s)([/@])([^\s/@]*)$/.exec(before);
      if (!m) { closeMentionMenu(); return; }
      const kind = m[1];
      const query = m[2] || '';
      const start = before.length - m[0].length + (m[0].length - query.length - 1);
      acTrigger = { kind, start, end: pos };
      acItems = kind === '/' ? collectSlashItems(query) : collectStorageFileItems(query);
      acActiveIdx = 0;
      renderMentionMenu();
    }

    async function applyMentionItem(idx) {
      const it = acItems[idx];
      const ta = page.querySelector('#laiPrompt');
      const trig = acTrigger;
      if (!it || !ta || !trig) { closeMentionMenu(); return; }

      if (it.kind === 'cmd' || it.kind === 'tool') {
        const insert = `${it.label} `;
        const nextVal = ta.value.slice(0, trig.start) + insert + ta.value.slice(trig.end);
        ta.value = nextVal;
        laiState.prompt = nextVal;
        const caret = trig.start + insert.length;
        try { ta.setSelectionRange(caret, caret); } catch (err) { /* ignore */ }
        autoGrowPrompt(page);
        closeMentionMenu();
        ta.focus();
        return;
      }

      // @ storage file / document / invoice -> attach into chat & insert @label
      const insert = `@${it.label} `;
      const nextVal = ta.value.slice(0, trig.start) + insert + ta.value.slice(trig.end);
      ta.value = nextVal;
      laiState.prompt = nextVal;
      const caret = trig.start + insert.length;
      try { ta.setSelectionRange(caret, caret); } catch (err) { /* ignore */ }
      autoGrowPrompt(page);
      closeMentionMenu();

      if (it.kind === 'doc' || it.kind === 'invoice') {
        try {
          const att = harnessAttachments();
          if (att && typeof att.add === 'function' && typeof File === 'function') {
            const payload = JSON.stringify(it.record, null, 2);
            const safeSlug = String(it.label || 'document').replace(/[^a-z0-9._-]+/gi, '-').slice(0, 48);
            const file = new File([payload], `${safeSlug}.json`, { type: 'application/json' });
            await att.add(file);
            renderLocalAiPage(page);
            const restored = page.querySelector('#laiPrompt');
            if (restored) {
              restored.focus();
              try { restored.setSelectionRange(caret, caret); } catch (err) { /* ignore */ }
            }
          }
        } catch (err) { /* ignore attach error */ }
      }
      ta.focus();
    }

    page.addEventListener('click', (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest('[data-lai-ac-idx]') : null;
      if (!btn) {
        if (acTrigger && (!ev.target || !ev.target.closest || !ev.target.closest('.lai-compose-box'))) closeMentionMenu();
        return;
      }
      ev.preventDefault();
      void applyMentionItem(Number(btn.dataset.laiAcIdx));
    });

    function applyLaiOption(opt, val) {
      if (opt === 'model') {
        laiState.modelId = val || LAI_DEFAULT_MODEL;
        state.modelId = laiState.modelId;
        saveLaiPrefs();
        unloadModel();
        checkOfflineReady(laiState.modelId);
        ensureDeviceAssessed(page).then(() => {
          const check = evaluateModelForDevice(laiState.modelId);
          if (check.level === 'blocked') {
            setLaiBanner('warn', check.reason);
          } else if (check.level === 'warn') {
            setLaiBanner('info', check.reason);
          } else if (laiState.banner && /RAM|storage|WebGPU|GPU|heavy/i.test(laiState.banner.text || '')) {
            setLaiBanner('', '');
          }
          if (document.contains(page)) renderLocalAiPage(page);
        });
        renderLocalAiPage(page);
      } else if (opt === 'length') {
        laiState.length = val;
        saveLaiPrefs();
      } else if (opt === 'tone') {
        laiState.tone = val;
        saveLaiPrefs();
      } else if (opt === 'creativity') {
        laiState.creativity = val;
        saveLaiPrefs();
      } else if (opt === 'engine') {
        laiState.preferDevice = val || '';
        saveLaiPrefs();
        unloadModel();
        renderLocalAiPage(page);
      }
    }

    page.addEventListener('change', (e) => {
      if (e.target && e.target.id === 'laiAttachInput') {
        const files = e.target.files;
        try { e.target.value = ''; } catch (err) { /* ignore */ }
        if (files && files.length) handleAttachFiles(page, files);
        return;
      }
      const opt = e.target.dataset && e.target.dataset.laiOpt;
      if (opt) applyLaiOption(opt, e.target.value);
    });

    page.addEventListener('toggle', (e) => {
      const target = e.target;
      if (target && target.matches && target.matches('details[data-lai-details]')) {
        const pop = target.closest('[data-lai-popover]');
        const trigger = pop ? page.querySelector(`[aria-controls="${pop.id}"]`) : null;
        if (pop && trigger) {
          const place = () => { if (isLaiPopoverOpen(pop)) positionPopoverFallback(pop, trigger); };
          place();
          if (typeof requestAnimationFrame === 'function') requestAnimationFrame(place);
        }
        return;
      }
      const pop = target;
      if (!pop || !pop.dataset || !pop.dataset.laiPopover) return;
      const isOpen = e.newState === 'open' || (laiPopoverSupported() && pop.matches(':popover-open'));
      const trigger = page.querySelector(`[aria-controls="${pop.id}"]`);
      if (trigger) trigger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      if (isOpen && trigger) {
        const place = () => { if (isLaiPopoverOpen(pop)) positionPopoverFallback(pop, trigger); };
        place();
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(place);
      }
    }, true);

    if (!laiPopoverSupported()) {
      document.addEventListener('click', (ev) => {
        if (!document.contains(page)) return;
        page.querySelectorAll('[data-lai-popover].is-open').forEach((pop) => {
          const trigger = page.querySelector(`[aria-controls="${pop.id}"]`);
          if (!pop.contains(ev.target) && (!trigger || !trigger.contains(ev.target))) {
            closeLaiPopover(pop, trigger);
          }
        });
      });
      page.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Escape') return;
        page.querySelectorAll('[data-lai-popover].is-open').forEach((pop) => {
          const trigger = page.querySelector(`[aria-controls="${pop.id}"]`);
          closeLaiPopover(pop, trigger);
          if (trigger) trigger.focus();
        });
      });
    }

    const repositionOpenPopovers = () => {
      if (!document.contains(page)) return;
      page.querySelectorAll('[data-lai-popover]').forEach((pop) => {
        if (!isLaiPopoverOpen(pop)) return;
        const trigger = page.querySelector(`[aria-controls="${pop.id}"]`);
        if (trigger) positionPopoverFallback(pop, trigger);
      });
    };
    window.addEventListener('resize', repositionOpenPopovers, { passive: true });
    window.addEventListener('scroll', repositionOpenPopovers, { capture: true, passive: true });
    if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
      window.visualViewport.addEventListener('resize', repositionOpenPopovers, { passive: true });
    }

    page.addEventListener('keydown', (e) => {
      if (e.target.matches('[data-lai-edit-input], [data-lai-edit-ctx]')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          laiState.editingIdx = -1;
          renderLocalAiPage(page);
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          const msg = laiState.messages[laiState.editingIdx];
          if (msg && msg.role === 'user') saveInlineEdit(page, true);
          else saveInlineEdit(page, false);
          return;
        }
      }
      if (e.target.id === 'laiPrompt' && acTrigger) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (acItems.length) { acActiveIdx = (acActiveIdx + 1) % acItems.length; renderMentionMenu(); }
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (acItems.length) { acActiveIdx = (acActiveIdx - 1 + acItems.length) % acItems.length; renderMentionMenu(); }
          return;
        }
        if ((e.key === 'Enter' || e.key === 'Tab') && acItems.length) {
          e.preventDefault();
          void applyMentionItem(acActiveIdx);
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          closeMentionMenu();
          return;
        }
      }
      if (e.target.id === 'laiPrompt' && e.key === 'Enter' && !e.shiftKey) {
        if (e.isComposing || e.keyCode === 229) return;
        e.preventDefault();
        if (laiState.running) return;
        sendChatMessage(page);
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && e.target.id === 'laiContext') {
        e.preventDefault();
        sendChatMessage(page);
      }
    });

    function saveInlineEdit(targetPage, resendAfter) {
      const idx = laiState.editingIdx;
      const msg = laiState.messages[idx];
      if (!msg) { laiState.editingIdx = -1; renderLocalAiPage(targetPage); return; }
      const nextText = String(laiState.editPromptDraft || '').trim();
      if (msg.role === 'user') {
        if (!nextText && !String(laiState.editContextDraft || '').trim()) {
          laiState.error = 'Edited message cannot be empty.';
          renderLocalAiPage(targetPage);
          return;
        }
        msg.prompt = nextText;
        msg.context = String(laiState.editContextDraft || '').trim();
        laiState.editingIdx = -1;
        if (resendAfter) {
          clearWatchdog();
          if (laiState.running) hardResetWorker();
          laiState.messages = laiState.messages.slice(0, idx + 1);
          laiState.activeMsgIdx = -1;
          sendChatMessage(targetPage, msg.prompt, msg.context, { reuseLastAssistant: true, skipSuperpower: true });
          return;
        }
      } else {
        msg.text = nextText;
        laiState.editingIdx = -1;
      }
      persistChatState();
      renderLocalAiPage(targetPage);
    }

    page.addEventListener('click', (e) => {
      const popTrigger = e.target.closest('[popovertarget]');
      if (popTrigger) {
        const pop = page.querySelector(`#${CSS.escape(popTrigger.getAttribute('popovertarget'))}`);
        if (pop) {
          if (!laiPopoverSupported()) {
            if (pop.classList.contains('is-open')) closeLaiPopover(pop, popTrigger);
            else openLaiPopover(pop, popTrigger);
            return;
          }
          // Native popovers open after the click default action; position on the next task too.
          setTimeout(() => {
            if (isLaiPopoverOpen(pop)) positionPopoverFallback(pop, popTrigger);
          }, 0);
        } else if (!laiPopoverSupported()) {
          return;
        }
      }

      const closePopLink = e.target.closest('[data-lai-close-pop]');
      if (closePopLink) {
        const pop = closePopLink.closest('[data-lai-popover]');
        if (pop) closeLaiPopover(pop, page.querySelector(`[aria-controls="${pop.id}"]`));
      }

      const pickBtn = e.target.closest('[data-lai-pick-opt]');
      if (pickBtn) {
        const opt = pickBtn.dataset.laiPickOpt;
        const val = pickBtn.dataset.val ?? '';
        applyLaiOption(opt, val);
        if (opt === 'tone' || opt === 'length' || opt === 'creativity') {
          const pop = pickBtn.closest('[data-lai-popover="compose"]');
          if (pop) {
            pop.querySelectorAll(`[data-lai-pick-opt="${opt}"]`).forEach((btn) => {
              const on = (btn.dataset.val ?? '') === val;
              btn.classList.toggle('is-on', on);
              btn.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
          }
          if (opt === 'tone') {
            const toneObj = TONE_OPTS.find((o) => o.id === val) || TONE_OPTS[0];
            const labelEl = page.querySelector('.lai-chev-text');
            if (labelEl) labelEl.textContent = toneObj.label;
          }
        }
        return;
      }

      const docActBtn = e.target.closest('[data-lai-doc-act]');
      if (docActBtn) {
        const dAct = docActBtn.dataset.laiDocAct;
        const val = docActBtn.dataset.laiDocVal || '';
        const sess = laiState.docSession;
        const rec = dsResolveRecord();
        const b = dsBridge();
        const sheetsApi = qhSheets();
        if (dAct.indexOf('sheet-') === 0 && sheetsApi && sheetsApi.session) {
          if (dAct === 'sheet-tab') { sheetsApi.session.setPanel(val || 'preview'); if (window.QDRightSidebar && window.QDRightSidebar.getMode() !== 'doc-studio') window.QDRightSidebar.setMode('doc-studio'); }
          else if (dAct === 'sheet-undo') { sheetsApi.session.undo(); }
          else if (dAct === 'sheet-close') { sheetsApi.session.close(); }
          renderLocalAiPage(page);
          return;
        }
        if (dAct === 'open-preview') {
          dsOpenPreviewModal(rec);
          return;
        }
        if (dAct === 'open-sidebar') {
          const shApi = qhSheets();
          if (shApi && shApi.session && shApi.session.hasActive()) {
            const map = { preview: 'preview', templates: 'templates', structure: 'structure', data: 'data', export: 'export', details: 'data', branding: 'preview', stamp: 'preview' };
            laiState.sheetMsg = '';
            shApi.session.setPanel(map[val] || 'preview');
            if (window.QDRightSidebar && window.QDRightSidebar.getMode() !== 'doc-studio') window.QDRightSidebar.setMode('doc-studio');
          } else if (val === 'preview') {
            dsOpenPreviewModal(rec);
          } else dsOpenSidebar(val || 'templates');
          renderLocalAiPage(page);
          return;
        }
        if (dAct === 'toggle-sidebar') {
          const shApiT = qhSheets();
          if (shApiT && shApiT.session && shApiT.session.hasActive()) {
            const mapT = { preview: 'preview', templates: 'templates', structure: 'structure', data: 'data', export: 'export', details: 'data' };
            const target = mapT[val] || 'preview';
            const isOpenSame = window.QDRightSidebar && window.QDRightSidebar.getMode() === 'doc-studio' && shApiT.session.getPanel() === target;
            if (isOpenSame) { if (window.QDRightSidebar) window.QDRightSidebar.setMode('none'); }
            else { laiState.sheetMsg = ''; shApiT.session.setPanel(target); if (window.QDRightSidebar && window.QDRightSidebar.getMode() !== 'doc-studio') window.QDRightSidebar.setMode('doc-studio'); }
            renderLocalAiPage(page);
            return;
          }
          if (val === 'preview') {
            dsOpenPreviewModal(rec);
            return;
          }
          const isOpenSame = window.QDRightSidebar && window.QDRightSidebar.getMode() === 'doc-studio' && sess && sess.sidebarPanel === val;
          if (isOpenSame) dsCloseSidebar();
          else dsOpenSidebar(val || 'templates');
          renderLocalAiPage(page);
          return;
        }
        if (dAct === 'skip-branding') { dsOnBrandingCaptured(); return; }
        if (dAct === 'open-storage-models') {
          if (window.QuikHarness && window.QuikHarness.ui && typeof window.QuikHarness.ui.openStorageSidebar === 'function') {
            window.QuikHarness.ui.openStorageSidebar();
          }
          return;
        }
        if (dAct === 'open-sign') { dsOpenInlineSignPad(); return; }
        if (dAct === 'edit-text') { dsOpenInlineTextEditor(); return; }
        if (dAct === 'accept-doc-suggestion') {
          const sug = laiState.docSuggestion;
          laiState.docSuggestion = null;
          if (sug) {
            const intentApiSug = qhIntent();
            let bpSug = null;
            if (intentApiSug && typeof intentApiSug.buildDynamicDocumentFromRequest === 'function') {
              try {
                const resSug = intentApiSug.buildDynamicDocumentFromRequest(`Create a document about ${sug.prompt}`);
                if (resSug && resSug.blueprint) bpSug = resSug.blueprint;
              } catch (err) { bpSug = null; }
            }
            dsStartNewDocument(page, {
              engine: 'doc',
              type: 'custom',
              label: (bpSug && bpSug.title) || sug.title || 'Custom Document',
              blueprint: bpSug || undefined,
              customPrompt: sug.prompt,
            });
          } else {
            renderLocalAiPage(page);
          }
          return;
        }
        if (dAct === 'dismiss-doc-suggestion') {
          laiState.docSuggestion = null;
          renderLocalAiPage(page);
          return;
        }
        if (dAct === 'keep-current') { dsPostAssistant(`Continuing with ${dsRecordTitle()}.`); return; }
        if (dAct === 'switch-new') {
          dsCloseSidebar();
          laiState.docSession = null;
          if (val === 'emailsig') dsStartNewDocument(page, { engine: 'emailsig', type: 'emailsig', label: 'Email Signature' });
          else if (val === 'invoice' || val === 'bill') dsStartNewDocument(page, { engine: 'invoice', kind: val, label: val === 'bill' ? 'Purchase Bill' : 'Tax Invoice' });
          else {
            const td = b ? b.findType(val) : null;
            dsStartNewDocument(page, { engine: 'doc', type: val, label: (td && td.label) || val });
          }
          return;
        }
        if (dAct === 'export-pdf' && rec) {
          if (!dsGuardExport()) return;
          if (rec.engine === 'emailsig' && window.EmailSigUI) window.EmailSigUI.downloadHtml();
          else if (rec.engine === 'invoice') dsDownloadInvoiceHtml(rec.inv, rec.st);
          else if (b && rec.doc) b.openPdfExport(rec.doc);
          dsPostPostFinishChips();
          return;
        }
        if (dAct === 'finish-doc') {
          dsFinishCurrentDocument();
          return;
        }
        if (dAct === 'post-download-pdf') {
          const lf = laiState.lastFinished;
          if (lf && b && lf.engine === 'doc') {
            const d = b.getDoc(lf.id);
            if (d) b.openPdfExport(d);
          } else dsPostAssistant('Open a document first, then use Download PDF.');
          return;
        }
        if (dAct === 'post-cover-email') {
          const docsE = qhDocs();
          const lfInfo = dsLastFinishedBlueprint();
          if (docsE && lfInfo.bp) {
            try {
              const draft = docsE.coverEmailDraft(lfInfo.bp, lfInfo.ctx || {});
              dsPostAssistant(`Cover email draft — ${lfInfo.bp.title}\n\nSubject: ${draft.subject}\n\n${draft.body}`);
            } catch (err) { dsPostAssistant('Could not draft the cover email for that document.'); }
          } else dsPostAssistant('Open a document first, then draft a cover email.');
          return;
        }
        if (dAct === 'post-duplicate') {
          const docsD = qhDocs();
          const lfInfo = dsLastFinishedBlueprint();
          if (docsD && lfInfo.doc) {
            const srcDoc = lfInfo.doc;
            if (srcDoc.type === 'custom' && srcDoc.blueprint) {
              try {
                const dupBp = docsD.duplicateBlueprintWithNewDetails(srcDoc.blueprint);
                const newDoc = b.createCustomDoc(dupBp);
                if (newDoc) {
                  laiState.docSession = dsEnsureSessionExtras({
                    active: true, engine: 'doc', id: newDoc.id, type: 'custom', label: dupBp.title || 'Custom document',
                    sidebarPanel: 'details', step: 'edit', completed: { templates: false, branding: false, details: false, signed: false, stamped: false },
                  });
                  dsOpenSidebar('details');
                  dsPulseMascot('preview_ready');
                  dsPostAssistant(`Duplicated "${srcDoc.blueprint.title || srcDoc.subject}" with new details. Branding, template and contact details are kept; transaction fields are cleared.`);
                }
              } catch (err) { dsPostAssistant('Could not duplicate that document.'); }
            } else {
              const fresh = b.createDoc(srcDoc.type);
              if (fresh) {
                fresh.template = srcDoc.template || fresh.template;
                fresh.templateOpts = JSON.parse(JSON.stringify(srcDoc.templateOpts || {}));
                fresh.showHeader = srcDoc.showHeader;
                fresh.showFooter = srcDoc.showFooter;
                b.save();
                laiState.docSession = dsEnsureSessionExtras({
                  active: true, engine: 'doc', id: fresh.id, type: fresh.type, label: b.docTitle(fresh),
                  sidebarPanel: 'details', step: 'edit', completed: { templates: false, branding: false, details: false, signed: false, stamped: false },
                });
                dsOpenSidebar('details');
                dsPostAssistant('Created a fresh copy with the same template and branding. Fill the new details in the sidebar.');
              }
            }
          } else dsPostAssistant('The last finished document is no longer available. Start a new document from the catalogue or chat.');
          return;
        }
        return;
      }

      /* Apply AI-generated reply directly into active document body / notes */
      const applyDocBtn = e.target.closest('[data-lai-apply-doc]');
      if (applyDocBtn) {
        const msg = laiState.messages[Number(applyDocBtn.dataset.laiApplyDoc)];
        const rec = dsResolveRecord();
        const b = dsBridge();
        if (msg && msg.text && rec) {
          if (rec.engine === 'invoice') {
            rec.inv.notes = msg.text;
            InvoiceEngine.persist();
          } else if (rec.doc.type === 'cv') {
            rec.doc.fields = rec.doc.fields || {};
            rec.doc.fields.objective = msg.text;
            rec.doc.updatedAt = new Date().toISOString();
            if (b) b.save();
          } else {
            rec.doc.body = msg.text;
            rec.doc.updatedAt = new Date().toISOString();
            if (b) b.save();
          }
          if (typeof toast === 'function') toast(`Applied text to ${dsRecordTitle()}.`);
          dsOpenPreviewModal(rec);
        }
        return;
      }

      /* Inline First-Time Setup actions inside chat */
      const setupPick = e.target.closest('[data-lai-setup-pick]');
      if (setupPick) {
        const idx = Number(setupPick.dataset.msgIdx);
        const modId = setupPick.dataset.laiSetupPick || LAI_DEFAULT_MODEL;
        laiState.modelId = modId;
        state.modelId = modId;
        saveLaiPrefs();
        if (laiState.messages[idx] && laiState.messages[idx].widget) {
          laiState.messages[idx].widget.modelId = modId;
        }
        renderLocalAiPage(page);
        return;
      }

      const setupStart = e.target.closest('[data-lai-setup-start]');
      if (setupStart) {
        const idx = Number(setupStart.dataset.laiSetupStart);
        const msg = laiState.messages[idx];
        const w = msg && msg.widget;
        if (!w) return;
        const chosen = laiModelDef(w.modelId || laiState.modelId);
        ensureDeviceAssessed(page).then(async () => {
          const ev = evaluateModelForDevice(chosen);
          const cached = await checkOfflineReady(chosen.id);
          if (ev.level === 'blocked') {
            laiState.error = ev.reason;
            renderLocalAiPage(page);
            return;
          }
          if (ev.level === 'warn' && !cached && laiState.confirmedWarnModelId !== chosen.id) {
            laiState.confirmedWarnModelId = chosen.id;
          }
          const startNow = () => {
            laiState.modelId = chosen.id;
            state.modelId = chosen.id;
            saveLaiPrefs();
            w.downloading = true;
            laiState.activeMsgIdx = idx;
            renderLocalAiPage(page);
            ensureLoaded({
              modelId: chosen.id,
              engine: chosen.engine,
              fallbackModelId: chosen.fallbackId,
              preferDevice: laiState.preferDevice || undefined,
              force: true,
            });
          };
          const sh = storageHealthApi();
          if (!cached && sh && typeof sh.getOnboardingState === 'function' && sh.getOnboardingState() === 'NOT_SHOWN') {
            openStorageOnboardingModal({
              modelId: chosen.id,
              onContinue: startNow,
            });
            return;
          }
          if (!cached && sh && typeof sh.requestPersistenceOnDownload === 'function') {
            await sh.requestPersistenceOnDownload(chosen.id).catch(() => {});
          }
          startNow();
        });
        return;
      }

      const setupDoc = e.target.closest('[data-lai-setup-doc]');
      if (setupDoc) {
        dsStartNewDocument(page, { engine: 'invoice', kind: 'invoice', label: 'Tax Invoice' });
        return;
      }

      const setupCancel = e.target.closest('[data-lai-setup-cancel]');
      if (setupCancel) {
        const idx = Number(setupCancel.dataset.laiSetupCancel);
        cancelDownload();
        laiState.messages.splice(idx, 1);
        renderLocalAiPage(page);
        return;
      }

      /* Signature Pad inside chat events */
      const inkBtn = e.target.closest('[data-lai-sign-ink]');
      if (inkBtn) {
        const idx = Number(inkBtn.dataset.msgIdx);
        const stPad = chatSignPads.get(idx);
        if (stPad) stPad.ink = inkBtn.dataset.laiSignInk || '#14315c';
        const m = laiState.messages[idx];
        if (m && m.widget) m.widget.ink = stPad ? stPad.ink : '#14315c';
        page.querySelectorAll(`[data-sign-widget="${idx}"] .lai-sign-ink`).forEach((el) => {
          el.classList.toggle('is-on', el === inkBtn);
        });
        return;
      }

      const clearSignBtn = e.target.closest('[data-lai-sign-clear]');
      if (clearSignBtn) {
        const idx = Number(clearSignBtn.dataset.laiSignClear);
        const stPad = chatSignPads.get(idx);
        if (stPad) {
          stPad.ctx.save();
          stPad.ctx.setTransform(1, 0, 0, 1, 0, 0);
          stPad.ctx.clearRect(0, 0, stPad.canvas.width, stPad.canvas.height);
          stPad.ctx.restore();
          stPad.inked = false;
          stPad.canvas.dataset.inked = '0';
        }
        return;
      }

      const savedSignBtn = e.target.closest('[data-lai-sign-saved]');
      if (savedSignBtn) {
        const idx = Number(savedSignBtn.dataset.laiSignSaved);
        const b = dsBridge();
        const saved = b && b.savedSignature();
        const rec = dsResolveRecord();
        if (saved && saved.image && b && rec) {
          const nameInput = page.querySelector(`[data-lai-sign-name="${idx}"]`);
          const signer = String((nameInput && nameInput.value) || saved.name || 'Authorised signatory').trim();
          const targetObj = rec.engine === 'invoice' ? rec.inv : rec.doc;
          b.applySignatureToDoc(targetObj, signer, saved.image, rec.engine === 'invoice');
          b.applyBrand({ signature: saved.image, signatoryName: signer });
          if (laiState.messages[idx] && laiState.messages[idx].widget) {
            laiState.messages[idx].widget = { kind: 'signature-pad', done: true, signer };
          }
          if (laiState.docSession) laiState.docSession.completed.signed = true;
          if (typeof toast === 'function') toast('Applied saved signature.');
          renderLocalAiPage(page);
          dsRefreshPreviewIfOpen();
        }
        return;
      }

      const applySignBtn = e.target.closest('[data-lai-sign-apply]');
      if (applySignBtn) {
        const idx = Number(applySignBtn.dataset.laiSignApply);
        const stPad = chatSignPads.get(idx);
        if (!stPad || !stPad.inked) {
          if (typeof toast === 'function') toast('Draw your signature inside the box first.', 'bad');
          return;
        }
        const imgUrl = trimChatSignCanvas(stPad.canvas);
        const nameInput = page.querySelector(`[data-lai-sign-name="${idx}"]`);
        const signer = String((nameInput && nameInput.value) || 'Authorised signatory').trim();
        const b = dsBridge();
        const rec = dsResolveRecord();
        if (imgUrl && b && rec) {
          const targetObj = rec.engine === 'invoice' ? rec.inv : rec.doc;
          b.applySignatureToDoc(targetObj, signer, imgUrl, rec.engine === 'invoice');
          b.applyBrand({ signature: imgUrl, signatoryName: signer });
          if (laiState.docSession) laiState.docSession.completed.signed = true;
        }
        if (laiState.messages[idx] && laiState.messages[idx].widget) {
          laiState.messages[idx].widget = { kind: 'signature-pad', done: true, signer };
        }
        if (typeof toast === 'function') toast('Signature applied to your document.');
        renderLocalAiPage(page);
        dsRefreshPreviewIfOpen();
        return;
      }

      const cancelSignBtn = e.target.closest('[data-lai-sign-cancel]');
      if (cancelSignBtn) {
        const idx = Number(cancelSignBtn.dataset.laiSignCancel);
        laiState.messages.splice(idx, 1);
        renderLocalAiPage(page);
        return;
      }

      /* Inline quick text edit save / cancel inside chat */
      const teSaveBtn = e.target.closest('[data-lai-te-save]');
      if (teSaveBtn) {
        const idx = Number(teSaveBtn.dataset.laiTeSave);
        const hdr = page.querySelector(`[data-lai-te-header="${idx}"]`);
        const body = page.querySelector(`[data-lai-te-body="${idx}"]`);
        const rec = dsResolveRecord();
        const b = dsBridge();
        if (rec) {
          const hVal = hdr ? hdr.value.trim() : '';
          const bVal = body ? body.value : '';
          if (rec.engine === 'emailsig' && window.EmailSigUI) {
            const patch = { tagline: bVal };
            if (hVal) patch.role = hVal;
            window.EmailSigUI.set(patch);
          } else if (rec.engine === 'invoice') {
            if (hVal) rec.inv.headerTitle = hVal;
            rec.inv.notes = bVal;
            InvoiceEngine.persist();
          } else if (rec.doc.type === 'cv') {
            rec.doc.fields = rec.doc.fields || {};
            if (hVal) rec.doc.fields.fullName = hVal;
            rec.doc.fields.objective = bVal;
            rec.doc.updatedAt = new Date().toISOString();
            if (b) b.save();
          } else {
            const usesNote = rec.doc.type === 'payslip' || rec.doc.type === 'marksheet';
            if (hVal) rec.doc.subject = hVal;
            if (usesNote) rec.doc.note = bVal;
            else {
              rec.doc.body = bVal;
              if (rec.doc.blueprint) {
                const bpSave = rec.doc.blueprint;
                bpSave.values = bpSave.values || {};
                if (hVal) bpSave.values.subject = hVal;
                if (!Array.isArray(bpSave.userTouchedFields)) bpSave.userTouchedFields = [];
                if (!bpSave.userTouchedFields.includes('__body_manual__')) bpSave.userTouchedFields.push('__body_manual__');
                const bSecSave = Array.isArray(bpSave.sections) ? bpSave.sections.find((s) => s.id === 'body') : null;
                if (bSecSave) bSecSave.bodyTemplate = bVal;
                const hSecSave = hVal && Array.isArray(bpSave.sections) ? bpSave.sections.find((s) => s.id === 'header') : null;
                if (hSecSave) hSecSave.bodyTemplate = hVal;
              }
            }
            if (laiState.docSession) laiState.docSession.completed.body = true;
            rec.doc.updatedAt = new Date().toISOString();
            if (b) b.save();
            const hostSb = document.getElementById('docsSidebar');
            if (hostSb && !usesNote && rec.doc.type !== 'cv') dsOpenSidebar('body');
          }
        }
        if (laiState.messages[idx] && laiState.messages[idx].widget) {
          laiState.messages[idx].widget = { kind: 'text-edit', done: true };
        }
        if (typeof toast === 'function') toast('Header and body text saved.');
        renderLocalAiPage(page);
        dsRefreshPreviewIfOpen();
        return;
      }

      const teCancelBtn = e.target.closest('[data-lai-te-cancel]');
      if (teCancelBtn) {
        const idx = Number(teCancelBtn.dataset.laiTeCancel);
        laiState.messages.splice(idx, 1);
        renderLocalAiPage(page);
        return;
      }

      const modeBtn = e.target.closest('[data-lai-mode]');
      if (modeBtn) {
        laiState.mode = modeBtn.dataset.laiMode;
        laiState.error = '';
        renderLocalAiPage(page);
        return;
      }

      const starterBtn = e.target.closest('[data-lai-starter]');
      if (starterBtn) {
        const [mId, text] = String(starterBtn.dataset.laiStarter || '').split('|');
        if (mId) laiState.mode = mId;
        sendChatMessage(page, text || '', '');
        return;
      }

      const optionBtn = e.target.closest('[data-lai-option]');
      if (optionBtn) {
        const choice = String(optionBtn.dataset.laiOptionLabel || optionBtn.dataset.laiOption || '').trim();
        if (choice) sendChatMessage(page, choice, '');
        return;
      }

      const codeCopyBtn = e.target.closest('[data-lai-code-copy]');
      if (codeCopyBtn) {
        const codeEl = codeCopyBtn.closest('.lai-code') && codeCopyBtn.closest('.lai-code').querySelector('code');
        const codeText = codeEl ? codeEl.textContent || '' : '';
        if (codeText && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(codeText).then(() => {
            codeCopyBtn.textContent = 'Copied';
            setTimeout(() => { if (document.contains(codeCopyBtn)) codeCopyBtn.textContent = 'Copy'; }, 1400);
          }).catch(() => {});
        }
        return;
      }

      const copyBtn = e.target.closest('[data-lai-copy]');
      if (copyBtn) {
        const item = laiState.messages[Number(copyBtn.dataset.laiCopy)];
        const copyText = item
          ? (item.role === 'user'
            ? [item.prompt, item.context].filter(Boolean).join('\n\n')
            : item.text)
          : '';
        if (copyText && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(copyText).then(() => {
            if (typeof toast === 'function') toast(item.role === 'user' ? 'Copied message.' : 'Copied reply.');
          }).catch(() => {});
        }
        return;
      }

      const editBtn = e.target.closest('[data-lai-edit]');
      if (editBtn) {
        const idx = Number(editBtn.dataset.laiEdit);
        const item = laiState.messages[idx];
        if (!item || item.streaming) return;
        laiState.editingIdx = idx;
        laiState.editPromptDraft = item.role === 'user' ? (item.prompt || '') : (item.text || '');
        laiState.editContextDraft = item.role === 'user' ? (item.context || '') : '';
        laiState.error = '';
        renderLocalAiPage(page);
        const input = $('[data-lai-edit-input]', page);
        if (input) {
          input.focus();
          const len = input.value.length;
          input.setSelectionRange(len, len);
        }
        return;
      }

      const saveBtn = e.target.closest('[data-lai-save]');
      if (saveBtn) {
        const item = laiState.messages[Number(saveBtn.dataset.laiSave)];
        if (item && item.text) {
          const blob = new Blob([item.text], { type: 'text/plain;charset=utf-8' });
          const name = `quiktools-local-ai-${new Date().toISOString().slice(0, 10)}.txt`;
          if (typeof window.downloadBlob === 'function') window.downloadBlob(blob, name);
        }
        return;
      }

      const regenBtn = e.target.closest('[data-lai-regen]');
      if (regenBtn) {
        const idx = Number(regenBtn.dataset.laiRegen);
        const prevUser = laiState.messages.slice(0, idx).reverse().find((x) => x.role === 'user');
        if (prevUser) {
          laiState.activeMsgIdx = idx;
          sendChatMessage(page, prevUser.prompt, prevUser.context, { reuseLastAssistant: true, skipSuperpower: true });
        }
        return;
      }

      const actBtn = e.target.closest('[data-lai]');
      if (!actBtn) return;
      const act = actBtn.dataset.lai;
      if (act === 'run') { if (!laiState.running) sendChatMessage(page); }
      else if (act === 'stop') {
        void stopActiveReply().then(() => {
          const target = fullPageHost() || page;
          if (target && document.contains(target)) renderLocalAiPage(target);
        });
      } else if (act === 'new-chat') {
        void startFreshChat(page);
      } else if (act === 'toggle-history') {
        const rb = window.QDRightSidebar;
        if (rb && typeof rb.getMode === 'function' && typeof rb.setMode === 'function') {
          const cur = rb.getMode();
          rb.setMode(cur === 'chat-history' || cur === 'chat-controls' ? 'none' : 'chat-history');
        }
      } else if (act === 'scroll-bottom') {
        laiState.autoScroll = true;
        scrollChatToBottom(page, true);
      } else if (act === 'download-chat') {
        downloadChatTranscript();
      } else if (act === 'confirm-yes') {
        if (laiWatchRun) laiWatchRun.lastActivityAt = Date.now();
        resolveConfirmPrompt(true);
      } else if (act === 'confirm-no') {
        resolveConfirmPrompt(false);
      } else if (act === 'dismiss-banner') {
        setLaiBanner('', '');
        renderLocalAiPage(page);
      } else if (act === 'dismiss-error') {
        laiState.error = '';
        renderLocalAiPage(page);
      } else if (act === 'cancel-edit') {
        laiState.editingIdx = -1;
        renderLocalAiPage(page);
      } else if (act === 'save-edit') {
        saveInlineEdit(page, false);
      } else if (act === 'save-edit-resend') {
        saveInlineEdit(page, true);
      } else if (act === 'web-toggle') {
        if (laiPrivacyMode() === 'air-gapped') {
          if (typeof toast === 'function') toast('Web lookup is forced Off in Air-gapped privacy mode.', 'info');
          return;
        }
        const order = ['auto', 'on', 'off'];
        const next = order[(order.indexOf(laiState.webMode) + 1) % order.length];
        laiState.webMode = next;
        saveLaiPrefs();
        renderLocalAiPage(page);
        if (typeof toast === 'function') {
          const msg = next === 'auto' ? 'Web: Auto — live lookup only when the question needs it.'
            : next === 'on' ? 'Web: On — live lookup for every question (sends only the short query).'
            : 'Web: Off — local model only, no internet requests.';
          toast(msg, 'info');
        }
      } else if (act === 'show-ctx') { laiState.showContext = true; renderLocalAiPage(page); }
      else if (act === 'hide-ctx') { laiState.showContext = false; laiState.context = ''; renderLocalAiPage(page); }
      else if (act === 'attach') {
        const inp = $('#laiAttachInput', page);
        if (inp) inp.click();
      } else if (act === 'detach') {
        const id = btn.dataset.attId || '';
        const api = harnessAttachments();
        if (api && id) api.remove(id);
        renderLocalAiPage(page);
      }
      else if (act === 'sample') {
        const m = laiModeDef(laiState.mode);
        laiState.prompt = m.samplePrompt || '';
        laiState.context = m.sampleContext || '';
        if (laiState.context) laiState.showContext = true;
        laiState.error = '';
        renderLocalAiPage(page);
      } else if (act === 'preload') {
        canStartModelDownload(laiState.modelId).then((res) => {
          if (!res.allowed) {
            if (res.level === 'blocked') laiState.error = res.check.reason;
            setLaiBanner(res.level === 'blocked' ? 'warn' : 'info', res.check.reason);
            renderLocalAiPage(page);
            return;
          }
          ensureLoaded({ modelId: laiState.modelId, preferDevice: laiState.preferDevice || undefined, force: true });
        });
      } else if (act === 'use-safe-model') {
        laiState.modelId = LAI_DEFAULT_MODEL;
        state.modelId = LAI_DEFAULT_MODEL;
        laiState.confirmedWarnModelId = '';
        laiState.error = '';
        saveLaiPrefs();
        unloadModel();
        checkOfflineReady(LAI_DEFAULT_MODEL);
        setLaiBanner('ok', 'Switched to Qwen3 0.6B (~400 MB) — fast and safe for your device.');
        renderLocalAiPage(page);
      } else if (act === 'confirm-warn-model') {
        const curMod = laiModelDef(laiState.modelId);
        const ev = evaluateModelForDevice(curMod);
        if (ev.level === 'blocked') {
          laiState.error = ev.reason;
          renderLocalAiPage(page);
          return;
        }
        laiState.confirmedWarnModelId = curMod.id;
        setLaiBanner('info', `Confirmed download of ${curMod.label}.`);
        ensureLoaded({ modelId: curMod.id, engine: curMod.engine, fallbackModelId: curMod.fallbackId, preferDevice: laiState.preferDevice || undefined, force: true });
      } else if (act === 'cancel-dl') { cancelDownload(); }
      else if (act === 'unload') { unloadModel(); }
      else if (act === 'toggle-device') {
        laiState.preferDevice = laiState.preferDevice === 'wasm' ? '' : 'wasm';
        saveLaiPrefs();
        unloadModel();
        if (typeof toast === 'function') toast(laiState.preferDevice === 'wasm' ? 'Switched Local AI to CPU (WASM) mode.' : 'Switched Local AI to automatic WebGPU mode.');
        renderLocalAiPage(page);
      } else if (act === 'runtime-status') {
        if (window.QuikHarness && window.QuikHarness.ui && typeof window.QuikHarness.ui.openStorageSidebar === 'function') {
          window.QuikHarness.ui.openStorageSidebar();
        } else {
          openStatusCard();
        }
      } else if (act === 'troubleshoot') {
        const pop = actBtn.closest('[data-lai-popover]');
        if (pop) closeLaiPopover(pop, page.querySelector(`[aria-controls="${pop.id}"]`));
        runManualTroubleshoot(page);
      }
    });
  }

  let laiScanner = null;

  function createScannerBg(container) {
    if (!container) return null;
    const canvas = document.createElement('canvas');
    canvas.className = 'scanner-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(canvas);

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
    });
    if (!gl) return { update() {}, destroy() { canvas.remove(); } };

    const MAX_PINGS = 6;
    const INTRO_SECONDS = 2;
    const DIRECTIONS = { vertical: 0, horizontal: 1, diagonal: 2 };

    const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

    const FRAGMENT = `#version 300 es
precision highp float;

uniform vec2 uResolution;
uniform float uWave;
uniform float uSweep;
uniform float uSweepWidth;
uniform float uTrail;
uniform float uScale;
uniform float uFrequency;
uniform float uRipple;
uniform float uDensity;
uniform float uLineWidth;
uniform float uGlow;
uniform float uDirection;
uniform float uSpread;
uniform float uBrightness;
uniform float uVignette;
uniform float uOpacity;
uniform float uScanline;
uniform float uRatio;
uniform float uGrain;
uniform float uTime;
uniform vec2 uMouse;
uniform float uPresence;
uniform float uMouseRadius;
uniform float uMouseStrength;
uniform float uAttract;
uniform vec3 uPings[${MAX_PINGS}];
uniform float uIntro;
uniform float uLightMode;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;

out vec4 fragColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float signal(vec2 p, float t) {
  float w = sin(p.x * 1.3 + t * 0.7);
  w += sin(p.y * 1.7 - t * 0.52) * 0.8;
  w += sin((p.x + p.y) * 0.9 + t * 0.91) * 0.6;
  w += sin((p.x - p.y) * 1.53 - t * 0.63) * 0.42;
  return w * 0.35;
}

float smoother(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

vec2 axes(vec2 p) {
  if (uDirection < 0.5) return vec2(p.y, p.x);
  if (uDirection < 1.5) return vec2(p.x, -p.y);
  return vec2((p.x + p.y) * 0.70710678, (p.x - p.y) * 0.70710678);
}

float coverage(float lc, float width) {
  float fw = max(fwidth(lc), 1e-5);
  float dist = abs(fract(lc + 0.5) - 0.5) / fw;
  float crowd = smoothstep(0.2, 0.55, fw);
  float cover = clamp(width * 0.5 + 0.5 - dist, 0.0, 1.0) * min(width, 1.0);
  return mix(cover, min(width * fw, 1.0), crowd);
}

void main() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - uResolution) / uResolution.y;
  vec2 p = uv / max(uScale, 0.001);
  vec2 ax = axes(p);

  float sig = signal(p * uFrequency, uWave);
  float coord = ax.x + sig * uRipple;

  vec2 mp = uMouse / max(uScale, 0.001);
  vec2 md = p - mp;
  float radius = max(uMouseRadius / max(uScale, 0.001), 0.01);
  float lens = exp(-dot(md, md) / (radius * radius)) * uPresence;
  float mouseAxis = axes(mp).x + signal(mp * uFrequency, uWave) * uRipple;
  coord -= (coord - mouseAxis) * lens * uMouseStrength * mix(0.55, -0.9, uAttract);

  float pingLight = 0.0;
  for (int i = 0; i < ${MAX_PINGS}; i++) {
    vec3 ping = uPings[i];
    if (ping.z < 0.0) continue;
    float d = length(uv - ping.xy);
    float age = ping.z;
    float r = age * 1.1;
    float w = 0.12 + age * 0.1;
    float band = exp(-((d - r) * (d - r)) / (w * w));
    float fade = exp(-age * 0.9) * smoothstep(0.0, 0.12, age);
    coord += band * fade * 0.018 / max(uScale, 0.001);
    pingLight += band * fade;
  }

  float u = fract(uSweep - coord / max(uSweepWidth, 0.05));
  float tail = mix(11.0, 1.8, clamp(uTrail, 0.0, 1.0));
  float lead = smoothstep(0.84, 1.0, u);
  lead *= lead;
  float sweep = max(exp(-u * tail), lead);
  float head = max(exp(-u * 26.0), lead * lead * lead);

  float introFront = mix(-1.6, 1.6, smoother(uIntro)) / max(uScale, 0.001);
  float reveal = 1.0 - smoothstep(introFront - 0.05, introFront + 0.3, coord);
  float introHead = exp(-abs(coord - introFront) * 14.0) * (1.0 - uIntro) * step(0.0001, 1.0 - uIntro);
  reveal = mix(reveal, 1.0, step(0.9999, uIntro));

  float lit = clamp(sweep * 0.86 + lens * uMouseStrength * 0.7 + pingLight * 0.9 + introHead, 0.0, 1.6);
  float hot = clamp(head + introHead + pingLight * 0.35, 0.0, 1.0);

  float lc = coord * uDensity;
  float width = uLineWidth * (1.0 + lit * 1.4 + hot * 0.9);
  float thread = 0.62 + 0.38 * hash(vec2(floor(lc + 0.5), 3.7));
  float split = uSpread * (0.5 + lit * 1.3) * max(fwidth(lc), 1e-5);
  float cg = coverage(lc, width);
  float cr = coverage(lc + split, width);
  float cb = coverage(lc - split, width);

  float fw = max(fwidth(lc), 1e-5);
  float dist = abs(fract(lc + 0.5) - 0.5) / fw;
  float crowd = smoothstep(0.2, 0.55, fw);
  float halo = exp(-dist / (3.0 + uGlow * 9.0)) * (1.0 - crowd) * uGlow * lit * 1.15;

  float base = 0.11 * reveal;
  float level = (base + lit * (1.0 - base)) * thread * uBrightness;

  vec3 tone = mix(uColor1, uColor2, smoothstep(0.05, 0.75, lit));
  tone = mix(tone, uColor3, hot);
  vec3 haloTone = mix(uColor1, uColor2, 0.65);

  float vx = smoother((1.0 - abs(uv.x / (uResolution.x / uResolution.y))) / 0.6);
  float vy = smoother((1.0 - abs(uv.y)) / 0.6);
  float vignette = mix(1.0, vx * vy, uVignette);

  vec3 cover3 = vec3(cr, cg, cb);
  float alphaLine = max(max(cr, cg), cb) * level;
  vec3 colLine = tone * cover3 * level;

  float grain = (hash(gl_FragCoord.xy + fract(uTime) * 91.7) - 0.5) * uGrain;
  float scan = 1.0 - uScanline * 0.55 * (0.5 + 0.5 * cos(gl_FragCoord.y * 6.2831853 / (3.0 * uRatio)));

  if (uLightMode > 0.5) {
    float ink = clamp(alphaLine * vignette * scan, 0.0, 1.0);
    float wash = clamp(halo * 0.28 * vignette, 0.0, 1.0);
    float alpha = clamp(ink + wash * (1.0 - ink) + grain * 0.5 * ink, 0.0, 1.0) * uOpacity;
    vec3 col = (tone * ink + haloTone * wash * (1.0 - ink)) / max(ink + wash * (1.0 - ink), 1e-4);
    fragColor = vec4(col * alpha, alpha);
    return;
  }

  vec3 col = (colLine + haloTone * halo) * vignette * scan;
  float alpha = clamp(max(alphaLine, halo) * vignette * scan + grain * max(alphaLine, 0.04), 0.0, 1.0);
  col = clamp(col + grain * 0.6 * alpha, 0.0, 1.0);
  col = min(col, vec3(alpha));
  fragColor = vec4(col * uOpacity, alpha * uOpacity);
}`;

    const clampNum = (v, min, max) => Math.min(max, Math.max(min, v));
    const compile = (type, source) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, source);
      gl.compileShader(sh);
      if (gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return sh;
      gl.deleteShader(sh);
      return null;
    };
    const linkProgram = () => {
      const v = compile(gl.VERTEX_SHADER, VERTEX);
      const f = compile(gl.FRAGMENT_SHADER, FRAGMENT);
      const prog = gl.createProgram();
      if (!v || !f || !prog) return null;
      gl.attachShader(prog, v);
      gl.attachShader(prog, f);
      gl.linkProgram(prog);
      gl.deleteShader(v);
      gl.deleteShader(f);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl.deleteProgram(prog); return null; }
      const uniforms = {};
      const total = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < total; i++) {
        const info = gl.getActiveUniform(prog, i);
        if (info) uniforms[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(prog, info.name);
      }
      return { program: prog, uniforms };
    };
    const toRgb = (hex) => {
      let h = String(hex || '#ffffff').replace('#', '').trim();
      if (h.length === 3 || h.length === 4) h = h.slice(0, 3).split('').map((c) => c + c).join('');
      const n = parseInt(h.slice(0, 6), 16);
      if (Number.isNaN(n)) return [1, 1, 1];
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    };

    const shader = linkProgram();
    if (!shader) return { update() {}, destroy() { canvas.remove(); } };
    const u = shader.uniforms;
    const vao = gl.createVertexArray();
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const cfg = {
      color1: '#716d7e',
      color2: '#001c0c',
      color3: '#988383',
      speed: 0,
      sweepSpeed: 0,
      sweepWidth: 1.6,
      trail: 0.5,
      scale: 1.5,
      frequency: 2.2,
      ripple: 0.37,
      bandDensity: 11,
      lineWidth: 1.0,
      glow: 0.35,
      direction: DIRECTIONS.vertical,
      colorSpread: 0.55,
      brightness: 0.78,
      vignette: 0.45,
      scanline: 0.35,
      grain: 0.025,
      opacity: 0.08,
      mouseInteraction: false,
      mouseRadius: 0.5,
      mouseStrength: 0,
      attract: false,
      clickEffect: 'none',
      lightMode: true,
    };

    const view = { width: 1, height: 1, ratio: 1 };
    const mouse = { x: 0, y: 0 };
    const pings = new Float32Array(MAX_PINGS * 3);
    for (let k = 0; k < MAX_PINGS; k++) pings[k * 3 + 2] = -1;
    let wave = 0;
    let sweep = -0.39;
    let clock = 0;
    let introClock = 1;
    let raf = 0;
    let last = 0;
    let visible = true;
    let quiet = 0;

    const draw = () => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(shader.program);
      gl.uniform2f(u.uResolution, canvas.width, canvas.height);
      gl.uniform1f(u.uWave, wave);
      gl.uniform1f(u.uSweep, sweep);
      gl.uniform1f(u.uSweepWidth, cfg.sweepWidth);
      gl.uniform1f(u.uTrail, cfg.trail);
      gl.uniform1f(u.uScale, cfg.scale);
      gl.uniform1f(u.uFrequency, cfg.frequency);
      gl.uniform1f(u.uRipple, cfg.ripple);
      gl.uniform1f(u.uDensity, cfg.bandDensity);
      gl.uniform1f(u.uLineWidth, cfg.lineWidth * view.ratio);
      gl.uniform1f(u.uGlow, cfg.glow);
      gl.uniform1f(u.uDirection, cfg.direction);
      gl.uniform1f(u.uSpread, cfg.colorSpread);
      gl.uniform1f(u.uBrightness, cfg.brightness);
      gl.uniform1f(u.uVignette, cfg.vignette);
      gl.uniform1f(u.uOpacity, cfg.opacity);
      gl.uniform1f(u.uScanline, cfg.scanline);
      gl.uniform1f(u.uRatio, view.ratio);
      gl.uniform1f(u.uGrain, cfg.grain);
      gl.uniform1f(u.uTime, clock);
      gl.uniform2f(u.uMouse, mouse.x, mouse.y);
      gl.uniform1f(u.uPresence, 0);
      gl.uniform1f(u.uMouseRadius, cfg.mouseRadius);
      gl.uniform1f(u.uMouseStrength, cfg.mouseStrength);
      gl.uniform1f(u.uAttract, cfg.attract ? 1 : 0);
      gl.uniform3fv(u.uPings, pings);
      gl.uniform1f(u.uIntro, introClock);
      gl.uniform1f(u.uLightMode, cfg.lightMode ? 1 : 0);
      gl.uniform3fv(u.uColor1, toRgb(cfg.color1));
      gl.uniform3fv(u.uColor2, toRgb(cfg.color2));
      gl.uniform3fv(u.uColor3, toRgb(cfg.color3));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const wake = () => {
      quiet = 0;
      if (!raf && visible && !document.hidden) {
        last = 0;
        raf = requestAnimationFrame(frame);
      }
    };

    const resize = () => {
      view.width = Math.max(1, container.clientWidth);
      view.height = Math.max(1, container.clientHeight);
      view.ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(view.width * view.ratio));
      canvas.height = Math.max(1, Math.round(view.height * view.ratio));
      draw();
      wake();
    };

    function frame(now) {
      raf = 0;
      if (!visible || document.hidden) return;
      const dt = last ? clampNum((now - last) / 1000, 0, 1 / 20) : 1 / 60;
      last = now;
      clock += dt;
      if (!reduce) {
        wave += dt * cfg.speed;
        sweep += dt * cfg.sweepSpeed;
      }
      if (introClock < 1) introClock = Math.min(1, introClock + dt / INTRO_SECONDS);
      const busy = (!reduce && (cfg.speed !== 0 || cfg.sweepSpeed !== 0)) || introClock < 1;
      draw();
      quiet = busy ? 0 : quiet + dt;
      if (quiet < 0.5) raf = requestAnimationFrame(frame);
    }

    const onVisibility = () => { if (!document.hidden) wake(); };

    const ro = new ResizeObserver(resize);
    ro.observe(container);
    const io = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      if (visible) wake();
    });
    io.observe(container);
    document.addEventListener('visibilitychange', onVisibility);
    resize();

    return {
      update(isAnimating) {
        cfg.speed = isAnimating ? 0.25 : 0;
        cfg.sweepSpeed = isAnimating ? 0.07 : 0;
        cfg.opacity = isAnimating ? 0.22 : 0.08;
        draw();
        if (isAnimating) wake();
      },
      destroy() {
        cancelAnimationFrame(raf);
        ro.disconnect();
        io.disconnect();
        document.removeEventListener('visibilitychange', onVisibility);
        gl.deleteVertexArray(vao);
        gl.deleteProgram(shader.program);
        canvas.remove();
      },
    };
  }

  function syncLaiScanner() {
    if (!laiScanner) return;
    const ai = getState();
    const active = !!(laiState.running || ai.status === 'thinking' || ai.status === 'writing' || ai.status === 'downloading');
    laiScanner.update(active);
  }

  function applyFlowDocGuide(page) {
    const g = laiState.flowDocGuide;
    if (!g || !g.title) return;
    laiState.flowDocGuide = null;
    laiState.pendingDocIntent = {
      intent: 'create_document',
      documentFamily: 'flow_document',
      artifactType: 'formal_letter',
      documentType: 'custom_formal_letter',
      purpose: g.title,
      recipient: null,
      tone: 'formal',
      requestedAction: `Create ${g.title}`,
      existingDocumentAction: 'create_new',
      knownInformation: {},
      missingCriticalInformation: ['recipient', 'key_details'],
      needsClarification: true,
      confidence: 0.92,
    };
    laiState.mode = 'ask';
    laiState.messages.push({
      role: 'assistant',
      modelLabel: 'QuikTools Flow Composer',
      text: `Ready to create a ${g.title} (${g.category}).\n\nWhat to share in chat: ${g.guidance}\n\nYour document will be composed as a flexible flow document (optional header, tailored body blocks, and optional footer) with a matching sidebar form.`,
      streaming: false,
      at: new Date().toISOString(),
    });
    if (page) renderLocalAiPage(page);
    setTimeout(() => {
      const ta = page && page.querySelector('#laiPromptInput, textarea');
      if (ta) {
        ta.placeholder = `Describe your ${g.title} details (e.g. recipient, purpose, dates)…`;
        ta.focus();
      }
    }, 50);
  }

  window.LocalAIUI = {
    handles(view) { return view === 'local-ai'; },
    mount(route, app) {
      if (laiScanner) { laiScanner.destroy(); laiScanner = null; }
      if (window.QDRightSidebar && typeof window.QDRightSidebar.getMode === 'function' && window.QDRightSidebar.getMode() === 'ai') {
        window.QDRightSidebar.setMode('none');
      }
      void autoDetectAndLoadCachedModel();
      app.innerHTML = `
        <div class="page lai-page" data-no-shell="1">
          <div class="page-surface lai-surface">
            <div class="scanner-container lai-scanner-bg" id="laiScannerBg" aria-hidden="true"></div>
            <div class="page-toolbar">
              <nav class="crumbs" aria-label="Breadcrumb">
                <a class="crumb" href="#/local-ai">Home</a>
                <span class="crumb-sep" aria-hidden="true">›</span>
                <span class="crumb is-current" aria-current="page">Local AI</span>
              </nav>
              <div class="page-tools">
                <div class="page-actions lai-toolbar-actions" id="laiToolbarActions"></div>
              </div>
            </div>
            <div id="laiBody"></div>
          </div>
        </div>`;
      window.dispatchEvent(new CustomEvent('qd:toolbar'));
      const page = app.querySelector('.lai-page');
      const bgHost = $('#laiScannerBg', page);
      laiScanner = createScannerBg(bgHost);
      bindLocalAiPage(page);
      renderLocalAiPage(page);
      ensureDeviceAssessed(page);
      syncLaiScanner();
      restoreChatState(page);
      if (laiState.flowDocGuide) {
        setTimeout(() => {
          const cur = document.querySelector('.lai-page');
          if (cur) applyFlowDocGuide(cur);
        }, 40);
      }
      if (laiState.landingPrompt) {
        const q = laiState.landingPrompt;
        laiState.landingPrompt = '';
        setTimeout(() => {
          const cur = document.querySelector('.lai-page');
          if (cur) sendChatMessage(cur, q, '');
        }, 40);
      }
      if (laiState.unsub) laiState.unsub();
      laiState.unsub = subscribe((snap) => {
        if (document.body.dataset.view !== 'local-ai') {
          if (laiScanner) { laiScanner.destroy(); laiScanner = null; }
          return;
        }
        syncLaiScanner();
        const curPage = app.querySelector('.lai-page');
        syncChatUiFromStore(curPage, snap);
      });
      window.scrollTo(0, 0);
    },
  };

  /* ============================================================
     Workspace bottom-right floating prompt: "Give QuikTools wings"
     ============================================================ */
  const NUDGE_KEY = 'qd.ai-nudge-v1';
  let nudgeEl = null;
  let nudgeTimer = 0;

  function nudgeDismissed() {
    try {
      const raw = JSON.parse(localStorage.getItem(NUDGE_KEY) || '{}');
      return !!(raw && raw.until && Date.now() < Number(raw.until));
    } catch (err) { return false; }
  }

  function dismissNudge(days) {
    try {
      const ms = (days || 3) * 24 * 60 * 60 * 1000;
      localStorage.setItem(NUDGE_KEY, JSON.stringify({ until: Date.now() + ms }));
    } catch (err) { /* ignore */ }
    if (nudgeEl) {
      const el = nudgeEl;
      nudgeEl = null;
      el.classList.add('is-out');
      setTimeout(() => el.remove(), 220);
    }
  }

  function isWorkspaceView() {
    const view = String((document.body && document.body.dataset.view) || '').trim();
    return Boolean(view && !['home', 'local-ai', 'login', 'signup', 'share', 'join'].includes(view));
  }

  async function maybeShowAiNudge() {
    if (/nointro=1/.test(location.search) || nudgeEl || nudgeDismissed() || !isWorkspaceView()) return;
    if (state.ready || state.status !== 'idle') return;
    const cached = await checkOfflineReady();
    if (cached || state.ready || state.status !== 'idle' || !isWorkspaceView() || nudgeEl) return;
    if (!document.body) return;

    const el = document.createElement('aside');
    el.id = 'qdAiNudge';
    el.className = 'qd-ai-nudge';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Download offline AI model');
    el.innerHTML = `
      <button class="qd-ai-nudge-close" type="button" aria-label="Dismiss" data-ai-nudge="close">×</button>
      <div class="qd-ai-nudge-pet" aria-hidden="true">${pipHtml('qd-ai-nudge-pip')}</div>
      <div class="qd-ai-nudge-copy">
        <b>Give QuikTools wings</b>
        <p>Right now Quik is borrowing brainpower from thin air. Grab the tiny offline AI once so writing, summaries &amp; smart tools fly with zero Wi-Fi and zero cloud snooping.</p>
        <div class="qd-ai-nudge-actions">
          <button class="btn primary mini" type="button" data-ai-nudge="download">Download offline AI</button>
          <button class="btn ghost mini" type="button" data-ai-nudge="later">Maybe later</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    nudgeEl = el;
    requestAnimationFrame(() => el.classList.add('is-on'));

    el.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ai-nudge]');
      if (!btn) return;
      const act = btn.dataset.aiNudge;
      if (act === 'download') {
        dismissNudge(30);
        ensureLoaded();
        if (typeof toast === 'function') toast('Downloading local AI once — it will stay in your browser cache.');
      } else {
        dismissNudge(3);
      }
    });
  }

  function scheduleAiNudge() {
    clearTimeout(nudgeTimer);
    if (!isWorkspaceView()) {
      if (nudgeEl) { nudgeEl.remove(); nudgeEl = null; }
      return;
    }
    nudgeTimer = setTimeout(maybeShowAiNudge, 1400);
  }

  window.addEventListener('hashchange', () => {
    const view = (location.hash || '#/').replace(/^#\/?/, '').split('/')[0] || 'home';
    if (view !== 'local-ai') {
      const rb = window.QDRightSidebar;
      if (rb && typeof rb.getMode === 'function' && typeof rb.setMode === 'function') {
        const mode = rb.getMode();
        if (mode === 'chat-history' || mode === 'chat-controls') rb.setMode('none');
      }
    }
  });
  window.addEventListener('hashchange', scheduleAiNudge);
  window.addEventListener('qd:render', scheduleAiNudge);
  if (window.MutationObserver && document.body) {
    new MutationObserver(() => scheduleAiNudge()).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scheduleAiNudge);
  else scheduleAiNudge();
})();
