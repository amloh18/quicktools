/* ============================================================
   QuickDoc tools — application shell, editor and document pipeline
   ============================================================ */
'use strict';

/* ---------------- tiny DOM helpers ---------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/* the extended catalogue registers itself in data order, then locks in */
window.QDCatalog.finalize();

/* ============================================================
   State
   ============================================================ */
let ws = loadWorkspace();
let saveTimer = null;
let lastSaved = new Date();
let selectedIds = new Set();
let filterState = { q: '', type: 'all', emp: 'all' };
let exportDocs = [];
let exportEffect = '';
let exportFormat = 'pdf';
let exportPaper = 'a4';
let exportQuality = 'standard';
let exportDocIndex = 0;
let drawerTab = '';
let drawerCloseTimer = 0;
let switcherCloseTimer = 0;
let sideTab = 'form';
const collapsedCards = new Set();
let stampMode = false;
let signMode = false;
let stampDraft = null;
let stampScrollTimer = 0;
let serviceFilter = 'all';
const RAIL_KEY = 'quickdoc-ui-v1';

function loadWorkspace() {
  try {
    const raw = localStorage.getItem(APP.storage);
    if (raw) {
      const parsed = JSON.parse(raw);
      const normalized = normalizeWorkspace(parsed);
      if (parsed.brand && parsed.brand.name !== normalized.brand.name) {
        try { localStorage.setItem(APP.storage, JSON.stringify(normalized)); } catch (err) { /* ignore */ }
      }
      return normalized;
    }
  } catch (err) { console.warn('Could not read workspace', err); }
  try {
    const previous = APP.legacyStorage && localStorage.getItem(APP.legacyStorage);
    if (previous) {
      const old = JSON.parse(previous);
      if (old && old.brand && Array.isArray(old.docs)) return normalizeWorkspace(old);
    }
  } catch (err) { /* ignore */ }
  try {
    const legacy = localStorage.getItem(APP.legacy);
    if (legacy) {
      const old = JSON.parse(legacy);
      const migrated = migrateLegacy(old);
      if (migrated) return migrated;
    }
  } catch (err) { /* ignore */ }
  return seedWorkspace();
}

const LEGACY_EMPLOYEE_MAP = { emp_raja: 'emp_mira', emp_rajan: 'emp_jon' };

/* the first demo seed shipped two 2022 payslips and an experience letter
   for Library Artisans; remove just those, never a document someone added */
const isLegacySeedDoc = (d) =>
  (d.type === 'payslip' && d.employeeId === 'emp_raja' && ['2022-01', '2022-02'].includes(d.period)) ||
  (d.type === 'experience' && d.employeeId === 'emp_rajan' && d.refNo === 'LA/EXP/2022/014');

function normalizeWorkspace(data) {
  const seed = seedWorkspace();
  const legacyBrand = !!(data.brand && /library artisans/i.test(String(data.brand.name || '')));
  const savedTeam = Array.isArray(data.team) ? data.team.map(normalizePerson) : [];
  const team = legacyBrand
    ? [...seed.team, ...savedTeam.filter((p) => !LEGACY_EMPLOYEE_MAP[p.id])]
    : (savedTeam.length ? savedTeam : seed.team);

  const out = {
    v: APP.version,
    mode: data.mode === 'individual' ? 'individual' : 'company',
    brand: legacyBrand ? seed.brand : { ...seed.brand, ...(data.brand || {}) },
    team,
    stamps: (Array.isArray(data.stamps) ? data.stamps : [])
      .filter((s) => s && s.id && s.dataUrl)
      .map((s) => ({ id: s.id, name: s.name || 'Stamp', dataUrl: s.dataUrl, kind: s.kind || 'image', createdAt: s.createdAt || new Date().toISOString() })),
    activeStampId: data.activeStampId || '',
    docs: [],
    activeDocId: data.activeDocId || '',
    tombstones: (() => {
      const t = data.tombstones && typeof data.tombstones === 'object' && !Array.isArray(data.tombstones) ? data.tombstones : {};
      const out = {};
      Object.keys(t).forEach((id) => {
        if (id.length > 90 || id === '__proto__' || id === 'constructor' || id === 'prototype') return;
        const at = Date.parse(t[id]);
        if (Number.isFinite(at)) out[id] = new Date(at).toISOString();
      });
      return out;
    })(),
    packs: (Array.isArray(data.packs) ? data.packs : [])
      .filter((p) => p && p.id)
      .map((p) => ({
        id: p.id,
        service: p.service || '',
        journey: p.journey || '',
        label: p.label || 'Document set',
        personId: p.personId || '',
        target: String(p.target || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 16),
        docIds: Array.isArray(p.docIds) ? p.docIds : [],
        forms: (Array.isArray(p.forms) ? p.forms : [])
          .filter((f) => f && f.id && /^https:\/\//i.test(String(f.url || '')))
          .map((f) => ({
            id: String(f.id),
            label: String(f.label || 'Official form'),
            authority: String(f.authority || 'Official source'),
            url: String(f.url),
            notes: String(f.notes || ''),
            category: f.category || 'application',
            links: (Array.isArray(f.links) ? f.links : [])
              .filter((l) => l && /^https:\/\//i.test(String(l.url || '')))
              .map((l) => ({ label: String(l.label || 'Official site'), url: String(l.url) })),
            done: Boolean(f.done),
          })),
        createdAt: p.createdAt || new Date().toISOString(),
        updatedAt: p.updatedAt || p.createdAt || new Date().toISOString(),
      })),
    prefs: {
      ...seed.prefs,
      ...(data.prefs || {}),
      output: {
        quality: (data.prefs && data.prefs.output && data.prefs.output.quality) === 'high' ? 'high' : 'standard',
        margins: (data.prefs && data.prefs.output && ['normal', 'narrow', 'wide', 'none'].includes(data.prefs.output.margins)) ? data.prefs.output.margins : 'normal',
      },
    },
    updatedAt: data.updatedAt || new Date().toISOString(),
  };
  if (!out.stamps.some((s) => s.id === out.activeStampId)) out.activeStampId = out.stamps[0] ? out.stamps[0].id : '';
  out.docs = (Array.isArray(data.docs) ? data.docs : []).filter((d) => d && d.id && DOC_TYPES[d.type]).map((d) => ({
    ...makeDocDefaults(d.type),
    ...d,
    template: (() => {
      const set = typeof templatesFor === 'function' ? templatesFor(d.type) : null;
      if (set && d.template && set[d.template]) return d.template;
      return typeof defaultTemplateKey === 'function' ? defaultTemplateKey(d.type) : 'classic';
    })(),
    templateOpts: (() => {
      const o = d.templateOpts && typeof d.templateOpts === 'object' ? d.templateOpts : {};
      const out = {};
      if (['ink', 'teal', 'plum', 'forest', 'amber'].includes(o.tone)) out.tone = o.tone;
      if (o.density === 'compact') out.density = 'compact';
      return out;
    })(),
    employeeData: d.employeeData && typeof d.employeeData === 'object' ? { ...d.employeeData } : null,
    watermark: d.watermark && String(d.watermark.text || '').trim()
      ? { text: String(d.watermark.text).trim().slice(0, 40), opacity: Math.min(.4, Math.max(.04, Number(d.watermark.opacity) || .1)) }
      : null,
    paper: d.paper && PAPERS[d.paper] ? d.paper : defaultPaper(d.type),
    fields: { ...defaultFields(d.type), ...(d.fields || {}) },
    meta: { title: '', author: '', subject: '', keywords: '', ...(d.meta || {}) },
    annexures: Array.isArray(d.annexures) ? d.annexures : [],
    signatureFields: normalizeSignatureFields(d.signatureFields),
    notes: normalizeDocNotes(d.notes),
    qr: normalizeDocQr(d.qr),
    form: normalizeDocForm(d.form),
    share: d.share && d.share.token ? {
      token: String(d.share.token),
      kind: d.share.kind === 'sign' ? 'sign' : 'view',
      password: Boolean(d.share.password),
      message: String(d.share.message || '').slice(0, 600),
      createdAt: d.share.createdAt || '',
      expiresAt: d.share.expiresAt || '',
    } : null,
    stamps: (Array.isArray(d.stamps) ? d.stamps : [])
      .filter((s) => s && s.stampId && Number.isFinite(+s.x) && Number.isFinite(+s.y))
      .map((s) => ({ id: s.id || uid('stp'), stampId: s.stampId, x: +s.x, y: +s.y, w: +s.w || 24, rot: +s.rot || 0, page: Math.max(0, Math.round(+s.page || 0)) })),
    earnings: Array.isArray(d.earnings) ? d.earnings : DEFAULT_EARNINGS(),
    deductions: Array.isArray(d.deductions) ? d.deductions : DEFAULT_DEDUCTIONS(),
    rows: Array.isArray(d.rows) ? d.rows : [],
    days: { inMonth: daysInMonth(d.period), paid: daysInMonth(d.period), worked: daysInMonth(d.period), lop: 0, ...(d.days || {}) },
  }));
  if (legacyBrand) {
    out.docs = out.docs
      .filter((d) => !isLegacySeedDoc(d))
      .map((d) => ({ ...d, employeeId: LEGACY_EMPLOYEE_MAP[d.employeeId] || d.employeeId }));
  }
  if (!out.docs.some((d) => d.id === out.activeDocId)) out.activeDocId = out.docs[0] ? out.docs[0].id : '';
  return out;
}

function makeDocDefaults(type) {
  const base = {
    refNo: '', date: todayISO(), place: '', subject: '',
    body: typeDef(type).body || '', fields: defaultFields(type),
    template: typeof defaultTemplateKey === 'function' ? defaultTemplateKey(type) : 'classic',
    templateOpts: {},
    meta: { title: '', author: '', subject: '', keywords: '' }, annexures: [], stamps: [],
    signatureFields: [], notes: [], qr: null, form: null, share: null,
  };
  return base;
}

/* ---------------- collaboration fields on a document ---------------- */
function normalizeSignatureFields(list) {
  return (Array.isArray(list) ? list : [])
    .filter((f) => f && (Number.isFinite(+f.x) || f.id))
    .map((f) => ({
      id: String(f.id || uid('sig')),
      label: String(f.label || 'Signature').slice(0, 60),
      x: clamp(+f.x || 64, 2, 95),
      y: clamp(+f.y || 78, 1, 98),
      w: clamp(+f.w || 26, 10, 60),
      signed: Boolean(f.signed && f.signature),
      signer: String(f.signer || '').slice(0, 120),
      signedAt: f.signedAt || '',
      signature: String(f.signature || ''),
    }));
}

function normalizeDocNotes(list) {
  return (Array.isArray(list) ? list : [])
    .filter((n) => n && String(n.body || '').trim())
    .map((n) => ({
      id: String(n.id || uid('note')),
      author: String(n.author || 'You').slice(0, 80),
      body: String(n.body).slice(0, 4000),
      page: Math.max(0, Math.round(+n.page || 0)),
      at: n.at || new Date().toISOString(),
    }));
}

function normalizeDocQr(qr) {
  if (!qr || !qr.enabled) return null;
  return {
    enabled: true,
    caption: String(qr.caption || 'Scan to verify').slice(0, 60),
    text: String(qr.text || '').slice(0, 1200),
    dataUrl: String(qr.dataUrl || ''),
  };
}

function normalizeDocForm(form) {
  if (!form || !Array.isArray(form.fields) || !form.fields.length) return null;
  const types = new Set(['text', 'date', 'email', 'number', 'checkbox', 'signature', 'textarea']);
  return {
    title: String(form.title || 'Fillable form').slice(0, 120),
    fields: form.fields.filter((f) => f && f.label).map((f) => ({
      id: String(f.id || uid('ff')),
      label: String(f.label).slice(0, 120),
      type: types.has(f.type) ? f.type : 'text',
      required: Boolean(f.required),
      help: String(f.help || '').slice(0, 200),
      value: String(f.value || ''),
    })),
    values: (form.values && typeof form.values === 'object') ? form.values : {},
  };
}

function normalizePerson(p) {
  return {
    id: p.id || uid('emp'), name: p.name || '', code: p.code || '', designation: p.designation || '',
    department: p.department || '', employmentType: p.employmentType || 'Full time',
    doj: p.doj || '', dol: p.dol || '', guardian: p.guardian || '',
    location: p.location || '', band: p.band || '', reportingTo: p.reportingTo || '',
    pan: p.pan || '', pfNo: p.pfNo || '', pfUan: p.pfUan || '', esiNo: p.esiNo || '',
    bankName: p.bankName || '', bankAccount: p.bankAccount || '', ifsc: p.ifsc || '',
    email: p.email || '', phone: p.phone || '', address: p.address || '',
  };
}

function migrateLegacy(old) {
  try {
    const seed = seedWorkspace();
    const person = normalizePerson({
      id: 'emp_legacy', name: old.employee && old.employee.name, code: old.employee && old.employee.code,
      designation: old.employee && old.employee.designation, department: old.employee && old.employee.division,
      doj: old.employee && old.employee.doj, pan: old.employee && old.employee.pan,
      pfNo: old.employee && old.employee.pfNo, pfUan: old.employee && old.employee.pfUan,
      esiNo: old.employee && old.employee.esiNo, bankName: old.employee && old.employee.bankName,
      bankAccount: old.employee && old.employee.bankAccount, location: old.employee && old.employee.location,
    });
    const docs = (old.months || []).map((m) => makePayslipDoc(person.id, m.key, {
      days: { inMonth: m.daysInMonth, paid: m.paidDays, worked: m.daysWorked, lop: m.lop },
      earnings: m.earnings, deductions: m.deductions, note: m.note || '',
      template: old.template || 'classic',
    }));
    return normalizeWorkspace({
      mode: 'company',
      brand: { ...seed.brand, name: (old.company && old.company.name) || seed.brand.name, address: (old.company && old.company.address) || seed.brand.address },
      team: [person],
      docs,
      activeDocId: docs.length ? docs[docs.length - 1].id : '',
    });
  } catch (err) {
    return null;
  }
}

function isReadOnly() {
  return !!(window.Cloud && typeof Cloud.isReadOnly === 'function' && Cloud.isReadOnly());
}

/* Deleted document ids are kept so a stale save from another member
   cannot bring the document back. */
function tombstoneDocs(ids) {
  const list = (ids || []).filter(Boolean);
  if (!list.length) return;
  const now = new Date().toISOString();
  const t = ws.tombstones || (ws.tombstones = {});
  list.forEach((id) => { t[String(id).slice(0, 90)] = now; });
  const rows = Object.entries(t).sort((a, b) => b[1].localeCompare(a[1])).slice(0, 1000);
  ws.tombstones = Object.fromEntries(rows);
}

/* The active document gets a new updatedAt only when its content changes,
   so a stale copy of the same document loses the merge. */
let docTouchBaseline = null;
function docTouchSignature(doc) {
  if (!doc) return '';
  const copy = { ...doc };
  delete copy.updatedAt;
  try { return JSON.stringify(copy); } catch (err) { return ''; }
}
function resetDocTouch() {
  const doc = activeDoc();
  docTouchBaseline = doc ? { id: doc.id, sig: docTouchSignature(doc) } : null;
}
function touchChangedDoc() {
  const doc = activeDoc();
  if (!doc) return;
  const sig = docTouchSignature(doc);
  if (!docTouchBaseline || docTouchBaseline.id !== doc.id || docTouchBaseline.sig !== sig) {
    doc.updatedAt = new Date().toISOString();
    docTouchBaseline = { id: doc.id, sig };
  }
}

function saveNow() {
  if (isReadOnly()) { $('#saveState').textContent = 'View only'; return false; }
  clearTimeout(saveTimer);
  touchChangedDoc();
  ws.updatedAt = new Date().toISOString();
  try {
    localStorage.setItem(APP.storage, JSON.stringify(ws));
    lastSaved = new Date();
    $('#saveState').textContent = 'Saved ' + lastSaved.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    if (window.Cloud) Cloud.save(ws);
    return true;
  } catch (err) {
    $('#saveState').textContent = 'Not saved';
    toast('Storage is full — remove a logo, a signature or old sessions.', 'bad');
    return false;
  }
}

function scheduleSave() {
  if (isReadOnly()) {
    const el = $('#saveState');
    if (el) el.textContent = 'View only';
    return;
  }
  touchChangedDoc();
  if (window.Cloud && typeof Cloud.noteEdit === 'function') Cloud.noteEdit();
  $('#saveState').textContent = 'Saving…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 350);
}

const activeDoc = () => ws.docs.find((d) => d.id === ws.activeDocId) || null;

/* ============================================================
   Undo / redo for document edits (in memory for this tab)
   ============================================================ */
const history = { undo: [], redo: [], lastKey: '', lastAt: 0 };
const HISTORY_LIMIT = 40;
const HISTORY_BYTES = 8000000;
const stackBytes = (stack) => stack.reduce((n, item) => n + item.snapshot.length, 0);

function pruneHistory(stack, other) {
  while (stack.length > 1) {
    const overCount = stack.length > HISTORY_LIMIT;
    const overBytes = stackBytes(stack) + stackBytes(other) > HISTORY_BYTES;
    if (!overCount && !overBytes) break;
    stack.shift();
  }
}

function recordHistory(key, path) {
  const doc = activeDoc();
  if (!doc) return;
  const now = Date.now();
  const fullKey = doc.id + '|' + (key || 'edit');
  const last = history.undo[history.undo.length - 1];
  if (fullKey === history.lastKey && last && last.docId === doc.id && now - history.lastAt < 1200) {
    history.lastAt = now;
    return;
  }
  const snapshot = JSON.stringify(doc);
  if (snapshot.length > HISTORY_BYTES / 2) return;
  history.undo.push({ docId: doc.id, key: fullKey, path: path || '', at: now, snapshot });
  history.redo = [];
  pruneHistory(history.undo, history.redo);
  history.lastKey = fullKey;
  history.lastAt = now;
  updateHistoryButtons();
}

function canHistory(direction) {
  const doc = activeDoc();
  if (!doc) return false;
  const stack = direction === 'undo' ? history.undo : history.redo;
  for (let i = stack.length - 1; i >= 0; i--) if (stack[i].docId === doc.id) return true;
  return false;
}

function updateHistoryButtons() {
  const u = $('#undoBtn');
  const r = $('#redoBtn');
  if (u) {
    const on = canHistory('undo');
    u.disabled = !on;
    u.setAttribute('aria-disabled', on ? 'false' : 'true');
  }
  if (r) {
    const on = canHistory('redo');
    r.disabled = !on;
    r.setAttribute('aria-disabled', on ? 'false' : 'true');
  }
}

function applyHistory(direction) {
  const doc = activeDoc();
  if (!doc) return false;
  const from = direction === 'undo' ? history.undo : history.redo;
  const to = direction === 'undo' ? history.redo : history.undo;
  let entry = null;
  while (from.length) {
    const item = from.pop();
    if (item.docId === doc.id) { entry = item; break; }
  }
  if (!entry) { updateHistoryButtons(); return false; }
  to.push({ docId: doc.id, key: entry.key, path: entry.path, at: Date.now(), snapshot: JSON.stringify(doc) });
  pruneHistory(to, from);
  let restored = null;
  try { restored = JSON.parse(entry.snapshot); } catch (err) { restored = null; }
  const idx = ws.docs.findIndex((d) => d.id === doc.id);
  if (!restored || restored.id !== doc.id || idx < 0) { updateHistoryButtons(); return false; }
  ws.docs[idx] = restored;
  history.lastKey = '';
  history.lastAt = 0;
  scheduleSave();
  render();
  const path = entry.path;
  if (path && path.startsWith('doc.')) {
    const field = $$('[data-path]').find((el) => el.dataset.path === path);
    if (field && field.focus) {
      field.focus({ preventScroll: true });
      if (field.setSelectionRange && typeof field.value === 'string') {
        try { field.setSelectionRange(field.value.length, field.value.length); } catch (err) { /* not a text field */ }
      }
    }
  }
  updateHistoryButtons();
  toast(direction === 'undo' ? 'Undid the last change.' : 'Redid the change.');
  return true;
}
const personOf = (doc) => (doc && doc.employeeData && Object.keys(doc.employeeData).length)
  ? doc.employeeData
  : (ws.team.find((p) => p.id === doc.employeeId) || ws.team[0] || { name: '' });

function toast(msg, kind = '') {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'toast show ' + kind;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.className = 'toast ' + kind; }, 2600);
}

/* ============================================================
   Formatting helpers for the UI
   ============================================================ */
const initials = (name) => String(name || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

function personLabel(id) {
  const p = ws.team.find((x) => x.id === id);
  return p ? p.name : 'Unassigned';
}

/* batch documents carry their own person record instead of a roster entry */
function docPerson(doc) {
  if (doc && doc.employeeData && doc.employeeData.name) return doc.employeeData.name;
  return personLabel(doc && doc.employeeId);
}

window.QDWorkspace = {
  catalog() {
    return TYPE_ORDER.map((id) => {
      const t = DOC_TYPES[id] || typeDef(id);
      return {
        id,
        label: t.label,
        group: t.group,
        groupLabel: (GROUPS.find((g) => g.id === t.group) || {}).label || t.group,
        layout: t.layout,
        prefix: t.prefix,
        fields: (t.fields || []).map((f) => ({ k: f.k, label: f.label, type: f.type || 'text', options: f.options || null })),
      };
    });
  },
  snapshot() {
    return { mode: ws.mode, brand: { ...ws.brand }, team: ws.team.map((p) => ({ id: p.id, name: p.name, code: p.code })) };
  },
  docs() {
    return allDocs().map((d) => ({ id: d.id, type: d.type, label: docTypeTitle(d), person: docPerson(d), ref: d.refNo, date: d.date }));
  },
  getDoc(id) { return ws.docs.find((d) => d.id === id) || null; },
  render(doc) { return renderDocument(ws, doc); },
  meta(doc) { return docMeta(ws, doc); },
  addDocs(list) {
    if (isReadOnly()) return 0;
    const room = Math.max(0, 600 - ws.docs.length);
    const take = (list || []).slice(0, room);
    if (!take.length) return 0;
    ws.docs.push(...take);
    if (!ws.activeDocId) ws.activeDocId = take[0].id;
    scheduleSave();
    return take.length;
  },
  removeDocs(ids) {
    if (isReadOnly()) return;
    const set = new Set(ids || []);
    tombstoneDocs(Array.from(set));
    ws.docs = ws.docs.filter((d) => !set.has(d.id));
    if (!ws.docs.some((d) => d.id === ws.activeDocId)) ws.activeDocId = ws.docs[0] ? ws.docs[0].id : '';
    scheduleSave();
  },
  save() { scheduleSave(); },
};

function docSortKey(d) {
  return d.type === 'payslip' ? (d.period || '') : (d.date || '');
}

function allDocs() {
  return [...ws.docs].sort((a, b) => docSortKey(b).localeCompare(docSortKey(a)) || String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

function docsOf(personId) {
  return allDocs().filter((d) => !personId || d.employeeId === personId);
}

function countByType(type) {
  return ws.docs.filter((d) => d.type === type).length;
}

function safeName(s) {
  return String(s || 'document').replace(/[^\w\s.-]/g, '').replace(/\s+/g, '-').slice(0, 80) || 'document';
}

/* ============================================================
   Router
   ============================================================ */
function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  const parts = raw.split('/').filter(Boolean);
  if (!parts.length) return { view: 'home' };
  if (parts[0] === 'doc' && parts[1]) return { view: 'doc', id: parts[1] };
  if (parts[0] === 'share' && parts[1]) return { view: 'share', token: parts[1] };
  if (parts[0] === 'invoice' && parts[1]) return { view: 'invoice', id: parts[1] };
  if (parts[0] === 'new' && parts[1]) return { view: 'new', type: parts[1] };
  if ((parts[0] === 'set' || parts[0] === 'pack') && parts[1]) return { view: 'pack', id: parts[1] };
  if (parts[0] === 'guide') return { view: 'guide', service: parts[1] || '', journey: parts[2] || '' };
  if (parts[0] === 'documents') return { view: 'documents' };
  return { view: parts[0], sub: parts[1] || '' };
}

function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

function render() {
  renderRoute();
  refreshOpenPanel();
  if (window.Cloud && typeof Cloud.paintPresence === 'function') Cloud.paintPresence();
  if (window.Motion) Motion.sync(parseRoute().view);
}

function renderRoute() {
  const route = parseRoute();
  const app = $('#app');
  document.body.classList.remove('switcher-open');
  document.body.dataset.view = route.view;
  document.body.classList.toggle('share-mode', route.view === 'share');
  buildRail(route);

  if (route.view === 'share') {
    renderSharePage(app, route.token);
    return;
  }

  if (window.AuthUI && window.AuthUI.handles(route.view)) {
    window.AuthUI.mount(route, app);
    window.scrollTo(0, 0);
    return;
  }

  if (route.view === 'new') {
    if (isReadOnly()) {
      if (window.toast) window.toast('This workspace is view only.', 'bad');
      location.replace('#/documents');
      return;
    }
    const type = DOC_TYPES[route.type] ? route.type : 'payslip';
    const doc = type === 'payslip'
      ? makePayslipDoc((ws.team[0] || {}).id, currentKey())
      : makeDoc(type, (ws.team[0] || {}).id);
    if (ws.prefs.autoRef) doc.refNo = suggestRef(ws, type);
    if (!doc.place) doc.place = ws.brand.city || '';
    prefillDates(doc);
    ws.docs.push(doc);
    ws.activeDocId = doc.id;
    scheduleSave();
    location.replace('#/doc/' + doc.id);
    return;
  }

  $$('#mainNav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === route.view));
  const workspaceBtn = $('#workspaceNavBtn');
  if (workspaceBtn) workspaceBtn.classList.toggle('active', ['team', 'brand', 'sessions', 'invoices', 'bills', 'invoice', 'receivables', 'payables', 'reconcile', 'regions', 'statement', 'sample', 'guide', 'pack'].includes(route.view));
  const toolsBtn = $('#toolsNavBtn');
  if (toolsBtn) toolsBtn.classList.toggle('active', ['scan', 'filetools', 'pdftools', 'bulk', 'emailsig'].includes(route.view));

  /* branding and sessions are panels over the current page, not separate pages */
  if (route.view === 'brand' || route.view === 'sessions') {
    app.innerHTML = viewDocuments();
    buildRail(route);
    openPanel(route.view);
    window.scrollTo(0, 0);
    return;
  }

  if (window.GuideUI && window.GuideUI.handles(route.view)) {
    window.GuideUI.mount(route, app);
    return;
  }

  if (window.InvoiceUI && window.InvoiceUI.handles(route.view)) {
    window.InvoiceUI.mount(route, app);
    return;
  }

  if (window.FileToolsUI && window.FileToolsUI.handles(route.view)) {
    window.FileToolsUI.mount(route, app);
    return;
  }

  if (window.PDFStudioUI && window.PDFStudioUI.handles(route.view)) {
    window.PDFStudioUI.mount(route, app);
    return;
  }

  if (window.QDBulkUI && window.QDBulkUI.handles(route.view)) {
    window.QDBulkUI.mount(route, app);
    return;
  }

  if (window.EmailSigUI && window.EmailSigUI.handles(route.view)) {
    window.EmailSigUI.mount(route, app);
    window.scrollTo(0, 0);
    return;
  }

  if (route.view === 'doc') {
    const doc = ws.docs.find((d) => d.id === route.id);
    if (!doc) { location.replace('#/documents'); return; }
    ws.activeDocId = doc.id;
    resetDocTouch();
    app.innerHTML = viewWorkspace(doc);
    refreshPreview();
    if (drawerTab === 'stamp') paintStampDraft();
    return;
  }

  if (route.view === 'effects') { location.replace('#/documents'); return; }

  const views = {
    home: viewHome,
    services: viewServices,
    documents: viewDocuments,
    scan: viewScan,
    team: viewTeam,
    brand: viewBrand,
    sessions: viewSessions,
  };
  const fn = views[route.view] || viewHome;
  app.innerHTML = fn();
  if (route.view === 'scan' && window.ScanView) window.ScanView.mount();
  window.scrollTo(0, 0);
}

/* ============================================================
   Shared documents — the public, read-only link page
   ============================================================ */
const shareSession = {
  token: '',
  password: '',
  data: null,
  loading: false,
  error: '',
  reviewer: { name: '', email: '' },
};

function resetShareSession(token) {
  if (shareSession.token === token) return;
  shareSession.token = token;
  shareSession.password = '';
  shareSession.data = null;
  shareSession.loading = false;
  shareSession.error = '';
  shareSession.reviewer = window.QDCollab ? QDCollab.reviewer() : { name: '', email: '' };
}

function renderSharePage(app, token) {
  resetShareSession(token);
  if (shareSession.data) { paintSharePage(app); return; }
  app.innerHTML = shareShell(`
    <div class="share-gate">
      <div class="share-gate-card">
        ${mascotSvg('', 'Opening the shared copy…')}
        <h1>Opening the shared copy…</h1>
        <p class="hint">Checking the link now.</p>
      </div>
    </div>`);
  loadSharePage(token);
}

async function loadSharePage(token, password) {
  shareSession.loading = true;
  try {
    const data = await QDCollab.openShare(token, password || shareSession.password);
    shareSession.data = data;
    if (password) shareSession.password = password;
    shareSession.error = '';
  } catch (err) {
    shareSession.error = (err && err.code) || 'error';
    if (err && err.code === 'password_required') shareSession.password = '';
  } finally {
    shareSession.loading = false;
  }
  paintSharePage($('#app'));
}

function fitShareZoom() {
  const host = $('#sharePreview');
  if (!host) return;
  const paged = host.querySelector('.paged');
  if (!paged) return;
  const base = parseFloat(paged.style.getPropertyValue('--slip-zoom')) || 1;
  const avail = host.clientWidth - 36;
  if (avail < 200) return;
  paged.style.zoom = String(Math.min(1, Math.max(0.45, avail / (SHEET_W * base))));
}

function paintSharePage(app) {
  if (!app) return;
  const y = window.scrollY;
  if (shareSession.data) {
    const data = shareSession.data;
    app.innerHTML = shareDocView(data);
    const host = $('#sharePreview');
    if (host) {
      const doc = data.doc || {};
      const built = buildPagedSheet(doc, docPaper(doc), false, data.workspace || {});
      if (built) {
        host.replaceChildren(built.el);
        fitShareZoom();
      } else {
        host.innerHTML = `<div class="doc-scale share-scale">${renderDocument(data.workspace || {}, doc)}</div>`;
      }
    }
  }
  else if (shareSession.error === 'password_required') app.innerHTML = sharePasswordView();
  else app.innerHTML = shareErrorView();
  window.scrollTo(0, y || 0);
}

function shareShell(inner, brand) {
  const b = brand || {};
  const mono = (b.shortName || b.name || 'Q').slice(0, 2).toUpperCase();
  return `<div class="share-shell">
    <header class="share-top">
      <a class="share-brand" href="#/">
        ${b.logo ? `<img src="${esc(b.logo)}" alt="" />` : `<span class="share-mono">${esc(mono)}</span>`}
        <span><b>${esc(b.name || 'QuickDoc tools')}</b><small>${icon('shield')} Private shared copy</small></span>
      </a>
      <a class="btn mini ghost" href="#/">Open QuickDoc</a>
    </header>
    ${inner}
  </div>`;
}

function sharePasswordView() {
  return shareShell(`
    <div class="share-gate">
      <form class="share-gate-card" data-share-password-form>
        ${mascotSvg('', 'This one is locked.')}
        <span class="share-eyebrow">${icon('fingerprint')} Protected link</span>
        <h1>Enter the password</h1>
        <p class="hint">The sender protected this document. Ask them for the password, then open it here.</p>
        <label class="field"><span>Password</span>
          <input name="password" type="password" autocomplete="off" required autofocus aria-label="Link password" />
        </label>
        <button class="btn primary" type="submit">Unlock document</button>
      </form>
    </div>`);
}

function shareErrorView() {
  const code = shareSession.error;
  const copy = code === 'share_revoked' ? 'The sender revoked this link.'
    : code === 'share_expired' ? 'This link has reached its expiry date.'
    : code === 'share_not_found' ? 'This link does not exist any more.'
    : code === 'network' ? 'The link service is unreachable right now.'
    : 'This link could not be opened.';
  return shareShell(`
    <div class="share-gate">
      <div class="share-gate-card">
        ${mascotSvg('', 'Nothing here.')}
        <span class="share-eyebrow">${icon('shield')} Link closed</span>
        <h1>The link is not available</h1>
        <p class="hint">${esc(copy)} Ask the sender for a fresh link.</p>
        <a class="btn ghost" href="#/">Go to QuickDoc</a>
      </div>
    </div>`);
}

function timeAgo(iso) {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '';
  const mins = Math.round((Date.now() - then) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return mins + ' min ago';
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours + ' hr ago';
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : days + ' days ago';
}

function shareDocView(data) {
  const snap = data.workspace || {};
  const doc = data.doc || {};
  const brand = snap.brand || {};
  const person = (doc.employeeData && doc.employeeData.name) ? doc.employeeData : ((snap.team || [])[0] || {});
  const share = data.share || {};
  const fields = Array.isArray(doc.signatureFields) ? doc.signatureFields : [];
  const signed = fields.filter((f) => f.signed && f.signature).length;
  return shareShell(`
    <div class="share-page">
      <section class="share-sheet-col">
        <div class="share-doc-head">
          <span class="share-eyebrow">${icon('shield')} ${share.kind === 'sign' ? 'Signature requested' : 'View only'} · ${share.hasPassword ? 'Password protected' : 'Private link'}</span>
          <h1>${esc(docTypeTitle(doc))}</h1>
          <p>${esc(person.name || brand.name || '')}${doc.refNo ? ' · ' + esc(doc.refNo) : ''}</p>
          ${share.message ? `<p class="share-message">${esc(share.message)}</p>` : ''}
        </div>
        <div class="preview share-preview" id="sharePreview"></div>
        <p class="share-note">${icon('fingerprint')} Comments and signatures on this page are sent to the sender. The document itself stays with them.</p>
      </section>
      <aside class="share-rail">
        ${share.kind === 'sign' ? `
        <div class="card share-card">
          <div class="panel-title">${icon('signature')} Signatures <span class="pill">${signed}/${fields.length}</span></div>
          <div class="share-sign-list">
            ${fields.map((f) => `<div class="share-sign-row ${f.signed ? 'is-done' : ''}">
              <span class="scr-copy"><b>${esc(f.label || 'Signature')}</b><small>${f.signed ? esc(f.signer || 'Signed') + ' · ' + esc(timeAgo(f.signedAt)) : 'Waiting for a signature'}</small></span>
              ${f.signed ? `<span class="share-check">${icon('check')}</span>` : `<button class="btn mini primary" type="button" data-action="share-sign-field" data-field="${esc(f.id)}">${icon('pen')} Sign</button>`}
            </div>`).join('')}
          </div>
          <p class="hint">Sign in the box, type your name and the sender sees it straight away.</p>
        </div>` : ''}
        <div class="card share-card">
          <div class="panel-title">${icon('comment')} Comments <span class="pill">${data.comments.length}</span></div>
          <form class="share-comment-form" data-share-comment-form>
            <input name="author" value="${esc(shareSession.reviewer.name)}" placeholder="Your name" maxlength="80" required autocomplete="off" aria-label="Your name" />
            <textarea name="body" rows="3" placeholder="Add a review comment or suggestion…" maxlength="4000" required aria-label="Comment"></textarea>
            <button class="btn primary block-btn" type="submit">${icon('comment')} Add comment</button>
          </form>
          <div class="share-comments">
            ${data.comments.length ? data.comments.map((c) => `<div class="share-comment">
              <div class="sc-top"><b>${esc(c.author)}</b><small>${esc(timeAgo(c.at))}</small></div>
              <p>${esc(c.body)}</p>
              ${c.data && c.data.page ? `<span class="sc-page">Page ${(c.data.page || 0) + 1}</span>` : ''}
            </div>`).join('') : '<p class="hint">No comments yet. Yours is the first.</p>'}
          </div>
        </div>
        ${share.owner ? `
        <div class="card share-card">
          <div class="panel-title">${icon('fingerprint')} This is your link</div>
          <p class="hint">You are viewing this as the sender. Guests and reviewers see the same copy without editing tools.</p>
          <div class="share-owner-actions">
            <button class="btn mini" type="button" data-action="share-copy" data-url="${esc(window.QDCollab ? QDCollab.urlFor(share.token) : '')}">${icon('copy')} Copy link</button>
            ${doc.id && ws.docs.some((d) => d.id === doc.id) ? `<a class="btn mini primary" href="#/doc/${esc(doc.id)}">Open in editor</a>` : ''}
            <button class="btn mini ghost danger" type="button" data-action="share-revoke-owner" data-token="${esc(share.token)}">${icon('trash')} Revoke</button>
          </div>
        </div>` : ''}
      </aside>
    </div>`, brand);
}

function copyShareText(text) {
  const value = String(text || '');
  if (!value) return;
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(value).then(() => toast('Link copied.'), () => toast('Copy the link from the field instead.'));
    return;
  }
  const input = document.createElement('input');
  input.value = value;
  document.body.appendChild(input);
  input.select();
  try { document.execCommand('copy'); toast('Link copied.'); } catch (err) { toast('Copy the link from the field instead.'); }
  input.remove();
}

/* ---------------- signature pad ---------------- */
let signPadState = null;
const SIGN_SAVE_KEY = 'quickdoc-my-signature-v1';
const SIGN_INKS = [
  ['#16324f', 'Ink blue'],
  ['#111111', 'Black'],
  ['#1d4ed8', 'Bright blue'],
];
const SIGN_FONTS = {
  script: ['600', '"Snell Roundhand","Apple Chancery","Segoe Script","Brush Script MT",cursive'],
  round: ['600', '"Bradley Hand","Chalkboard SE","Comic Sans MS",cursive'],
  serif: ['italic 600', 'Georgia,"Times New Roman",serif'],
};

function savedSignature() {
  try {
    const raw = JSON.parse(localStorage.getItem(SIGN_SAVE_KEY) || 'null');
    return raw && raw.image ? raw : null;
  } catch (err) { return null; }
}

function rememberSignature(name, image) {
  try {
    localStorage.setItem(SIGN_SAVE_KEY, JSON.stringify({ name, image, savedAt: new Date().toISOString() }));
  } catch (err) { /* storage may be full */ }
}

function openSignaturePad(fieldId, local = false) {
  const data = local ? { doc: activeDoc() } : shareSession.data;
  if (!data || !data.doc) return;
  const field = (data.doc.signatureFields || []).find((f) => f.id === fieldId);
  if (!field) return;
  if (!local && field.signed) return;
  const saved = shareSession.reviewer || {};
  const savedSig = savedSignature();
  const defaultName = saved.name || (local ? (ws.brand.signatoryName || personOf(data.doc).name || '') : '');
  openModal(`
    <div class="modal-head">
      <h2>${icon('signature')} ${field.signed ? 'Replace' : 'Sign'} “${esc(field.label || 'Signature')}”</h2>
      <button class="icon-btn" type="button" data-action="close-modal" aria-label="Close">${icon('close')}</button>
    </div>
    <div class="modal-body">
      <label class="field"><span>Your full name</span>
        <input id="signName" value="${esc(defaultName)}" placeholder="e.g. Asha Mehta" maxlength="120" autocomplete="name" />
      </label>
      <div class="sign-pad-head">
        <div class="sign-pad-modes" role="group" aria-label="Signature mode">
          <button type="button" class="spm on" data-action="sign-pad-mode" data-mode="draw" aria-pressed="true">Draw</button>
          <button type="button" class="spm" data-action="sign-pad-mode" data-mode="type" aria-pressed="false">Type</button>
        </div>
        <div class="sign-pad-inks" role="group" aria-label="Ink colour">
          ${SIGN_INKS.map(([ink, label], i) => `<button type="button" class="sp-ink ${i ? '' : 'on'}" data-action="sign-pad-ink" data-ink="${ink}" style="background:${ink}" title="${label}" aria-label="${label}"></button>`).join('')}
        </div>
        <div class="sign-pad-tools">
          <button class="btn mini ghost" type="button" data-action="sign-pad-undo" title="Undo the last stroke">Undo</button>
          <button class="btn mini ghost" type="button" data-action="sign-pad-clear">Clear</button>
        </div>
      </div>
      <div class="sign-type-row" id="signTypeRow" hidden>
        <input id="signTypeText" placeholder="Type your name as it should appear" maxlength="80" autocomplete="off" aria-label="Type your signature" />
        <select id="signTypeFont" aria-label="Signature style">
          <option value="script">Script</option>
          <option value="round">Round hand</option>
          <option value="serif">Italic serif</option>
        </select>
      </div>
      <div class="sign-pad-wrap">
        <canvas id="signPad" width="880" height="260" aria-label="Signature drawing area"></canvas>
        <span class="sign-pad-rule">Sign above the line</span>
      </div>
      <div class="modal-actions">
        ${savedSig ? `<button class="btn ghost" type="button" data-action="sign-pad-reuse" title="Use the signature saved on this device">Use my saved signature</button>` : ''}
        <button class="btn ghost" type="button" data-action="close-modal">Cancel</button>
        <button class="btn primary" type="button" data-action="sign-pad-save" data-field="${esc(field.id)}" data-local="${local ? '1' : '0'}">${icon('check')} Apply signature</button>
      </div>
    </div>`, 'modal-sign');
  requestAnimationFrame(() => setupSignPad());
}

function setupSignPad() {
  const canvas = $('#signPad');
  if (!canvas) return;
  const ratio = window.devicePixelRatio || 1;
  const w = Math.max(320, Math.round(canvas.clientWidth || 640));
  const h = Math.max(180, Math.round(canvas.clientHeight || 220));
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  canvas.dataset.inked = '0';
  const st = signPadState = {
    ctx, canvas, w, h, ratio, mode: 'draw', ink: SIGN_INKS[0][0],
    drawing: false, last: null, mid: null, strokes: 0, undo: [],
  };
  const pos = (e) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * w,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * h,
      t: performance.now(),
    };
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (st.mode === 'type') return;
    e.preventDefault();
    st.drawing = true;
    pushSignUndo();
    st.last = pos(e);
    st.mid = st.last;
    st.strokes += 1;
    canvas.dataset.inked = '1';
    ctx.beginPath();
    ctx.fillStyle = st.ink;
    ctx.arc(st.last.x, st.last.y, 1.3, 0, Math.PI * 2);
    ctx.fill();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!st.drawing) return;
    e.preventDefault();
    const p = pos(e);
    const speed = Math.hypot(p.x - st.last.x, p.y - st.last.y) / Math.max(1, p.t - st.last.t);
    const width = clamp(3.4 - speed * 0.05, 1.3, 3.4);
    const mid = { x: (st.last.x + p.x) / 2, y: (st.last.y + p.y) / 2 };
    ctx.beginPath();
    ctx.moveTo(st.mid.x, st.mid.y);
    ctx.quadraticCurveTo(st.last.x, st.last.y, mid.x, mid.y);
    ctx.lineWidth = width;
    ctx.strokeStyle = st.ink;
    ctx.stroke();
    st.mid = mid;
    st.last = p;
  });
  const stop = () => { st.drawing = false; };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);
  canvas.addEventListener('pointerleave', (e) => { if (!canvas.hasPointerCapture || !canvas.hasPointerCapture(e.pointerId)) stop(); });
  const typeInput = $('#signTypeText');
  if (typeInput) typeInput.addEventListener('input', paintTypedSignature);
  const fontSelect = $('#signTypeFont');
  if (fontSelect) fontSelect.addEventListener('change', paintTypedSignature);
  const nameEl = $('#signName');
  if (nameEl && !nameEl.value) nameEl.focus();
}

function pushSignUndo() {
  const st = signPadState;
  if (!st) return;
  st.undo.push({ url: st.canvas.toDataURL('image/png'), strokes: st.strokes });
  if (st.undo.length > 12) st.undo.shift();
}

function wipeSignPad(resetUndo = true) {
  const st = signPadState;
  if (!st) return;
  st.ctx.save();
  st.ctx.setTransform(1, 0, 0, 1, 0, 0);
  st.ctx.clearRect(0, 0, st.canvas.width, st.canvas.height);
  st.ctx.restore();
  st.strokes = 0;
  st.last = null;
  st.mid = null;
  st.drawing = false;
  st.canvas.dataset.inked = '0';
  if (resetUndo) st.undo = [];
}

function undoSignPad() {
  const st = signPadState;
  if (!st || !st.undo.length) return;
  const snap = st.undo.pop();
  const img = new Image();
  img.onload = () => {
    if (signPadState !== st) return;
    st.ctx.save();
    st.ctx.setTransform(1, 0, 0, 1, 0, 0);
    st.ctx.clearRect(0, 0, st.canvas.width, st.canvas.height);
    st.ctx.restore();
    st.ctx.drawImage(img, 0, 0, st.w, st.h);
    st.strokes = snap.strokes;
    st.canvas.dataset.inked = snap.strokes > 0 ? '1' : '0';
  };
  img.src = snap.url;
}

function paintTypedSignature() {
  const st = signPadState;
  if (!st || st.mode !== 'type') return;
  const text = String(($('#signTypeText') || {}).value || '').trim();
  const font = SIGN_FONTS[(($('#signTypeFont') || {}).value) || 'script'] || SIGN_FONTS.script;
  wipeSignPad(false);
  if (!text) return;
  let size = 108;
  do {
    st.ctx.font = `${font[0]} ${size}px ${font[1]}`;
    if (st.ctx.measureText(text).width <= st.w - 56) break;
    size -= 4;
  } while (size > 26);
  st.ctx.fillStyle = st.ink;
  st.ctx.textAlign = 'center';
  st.ctx.textBaseline = 'middle';
  st.ctx.fillText(text, st.w / 2, st.h * 0.52);
  st.strokes = 1;
  st.canvas.dataset.inked = '1';
}

function setSignPadMode(mode) {
  const st = signPadState;
  if (!st) return;
  st.mode = mode === 'type' ? 'type' : 'draw';
  $$('.spm').forEach((b) => {
    const on = b.dataset.mode === st.mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const row = $('#signTypeRow');
  if (row) row.hidden = st.mode !== 'type';
  const rule = $('.sign-pad-rule');
  if (rule) rule.hidden = st.mode === 'type';
  wipeSignPad(true);
  if (st.mode === 'type') {
    const input = $('#signTypeText');
    const name = ($('#signName') || {}).value || '';
    if (input) {
      if (!input.value) input.value = name;
      input.focus();
    }
    paintTypedSignature();
  }
}

function setSignPadInk(ink) {
  const st = signPadState;
  if (!st) return;
  st.ink = ink;
  $$('.sp-ink').forEach((b) => b.classList.toggle('on', b.dataset.ink === ink));
  if (st.mode === 'type') paintTypedSignature();
}

function useSavedSignature() {
  const saved = savedSignature();
  const st = signPadState;
  if (!saved || !saved.image || !st) return;
  const img = new Image();
  img.onload = () => {
    if (signPadState !== st) return;
    wipeSignPad(true);
    const maxW = st.w - 56;
    const maxH = st.h - 56;
    const scale = Math.min(maxW / img.width, maxH / img.height, 1);
    const dw = img.width * scale;
    const dh = img.height * scale;
    st.ctx.drawImage(img, (st.w - dw) / 2, (st.h - dh) / 2, dw, dh);
    st.strokes = 1;
    st.canvas.dataset.inked = '1';
    const nameEl = $('#signName');
    if (nameEl && !nameEl.value && saved.name) nameEl.value = saved.name;
  };
  img.src = saved.image;
}

function trimSignatureCanvas(canvas) {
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
  const padPx = Math.round(Math.min(w, h) * 0.05);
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

function signPadImage() {
  const canvas = $('#signPad');
  if (!canvas || canvas.dataset.inked !== '1') return '';
  return trimSignatureCanvas(canvas);
}

async function submitShareComment(form) {
  const author = String((form.elements.author && form.elements.author.value) || '').trim() || 'Reviewer';
  const body = String((form.elements.body && form.elements.body.value) || '').trim();
  if (!body) return;
  const btn = form.querySelector('button[type="submit"]');
  if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
  try {
    const res = await QDCollab.comment(shareSession.token, {
      author, body, password: shareSession.password,
    });
    shareSession.data.comments = [...(shareSession.data.comments || []), res.comment];
    shareSession.reviewer = { ...shareSession.reviewer, name: author };
    QDCollab.rememberReviewer(author, shareSession.reviewer.email);
    paintSharePage($('#app'));
    toast('Comment sent.');
  } catch (err) {
    if (btn) { btn.disabled = false; btn.innerHTML = icon('comment') + ' Add comment'; }
    toast(QDCollab.describe(err), 'bad');
  }
}

async function submitSignature(fieldId) {
  const name = String(($('#signName') || {}).value || '').trim();
  const image = signPadImage();
  if (!name) { toast('Add your name before applying the signature.', 'bad'); return; }
  if (!image) { toast('Draw or type your signature first.', 'bad'); return; }
  const btn = $('[data-action="sign-pad-save"]');
  if (btn && btn.dataset.local === '1') {
    const doc = activeDoc();
    const field = doc && (doc.signatureFields || []).find((f) => f.id === fieldId);
    if (!field) { toast('That signature field is no longer on this document.', 'bad'); return; }
    field.signed = true;
    field.signer = name;
    field.signedAt = new Date().toISOString();
    field.signature = image;
    doc.updatedAt = field.signedAt;
    rememberSignature(name, image);
    scheduleSave();
    closeModal();
    render();
    toast('Signature applied to the document.');
    return;
  }
  if (btn) { btn.disabled = true; btn.textContent = 'Signing…'; }
  try {
    const result = await QDCollab.sign(shareSession.token, {
      fieldId, signer: name, signature: image, password: shareSession.password,
    });
    const fields = shareSession.data.doc.signatureFields || [];
    shareSession.data.doc.signatureFields = fields.map((f) => (f.id === fieldId ? result.field : f));
    shareSession.data.signatures = [...(shareSession.data.signatures || []), result.signature];
    shareSession.reviewer = { ...shareSession.reviewer, name };
    QDCollab.rememberReviewer(name, shareSession.reviewer.email);
    rememberSignature(name, image);
    closeModal();
    paintSharePage($('#app'));
    toast('Signature applied.');
  } catch (err) {
    if (btn) { btn.disabled = false; btn.textContent = 'Apply signature'; }
    toast(err && err.code === 'already_signed' ? 'That field was already signed.' : QDCollab.describe(err), 'bad');
  }
}

function clearSignPad() {
  const st = signPadState;
  if (!st) return;
  pushSignUndo();
  wipeSignPad(false);
  if (st.mode === 'type') {
    const input = $('#signTypeText');
    if (input) input.value = '';
  }
}

/* ---------------- editor: share link modal ---------------- */
function openShareModal(preferredKind) {
  const doc = activeDoc();
  if (!doc) return;
  const existing = doc.share;
  if (existing && existing.token) {
    const link = QDCollab.urlFor(existing.token);
    const qr = QDCollab.qrDataUrl(link, 5, 2);
    openModal(`
      <div class="modal-head">
        <h2>${icon('fingerprint')} Private link</h2>
        <button class="icon-btn" type="button" data-action="close-modal" aria-label="Close">${icon('close')}</button>
      </div>
      <div class="modal-body share-modal-body">
        <div class="share-ready">
          <span class="share-ready-badge">${icon('check')} ${existing.kind === 'sign' ? 'Signature requested' : 'View only'}</span>
          <p class="hint">Anyone with this link${existing.password ? ' and the password' : ''} can open a read-only copy. It expires ${existing.expiresAt ? new Date(existing.expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'in 30 days'}.</p>
          <div class="share-link-row">
            <input readonly value="${esc(link)}" aria-label="Share link" onclick="this.select()" />
            <button class="btn mini primary" type="button" data-action="share-copy-doc">${icon('copy')} Copy</button>
          </div>
          <div class="share-ready-grid">
            ${qr ? `<img class="share-qr" src="${esc(qr)}" alt="QR code for the link" />` : ''}
            <div class="share-ready-copy">
              <b>Scan to open the same copy</b>
              <p>Print the QR or send the link. Reviewers can comment${existing.kind === 'sign' ? ' and sign' : ''} without an account.</p>
              <a class="btn mini ghost" href="#/share/${esc(existing.token)}" target="_blank" rel="noopener">Preview as reviewer →</a>
            </div>
          </div>
          ${doc.share.message ? `<p class="hint">Message: ${esc(doc.share.message)}</p>` : ''}
          <div class="modal-actions">
            <button class="btn ghost danger" type="button" data-action="share-revoke-doc">${icon('trash')} Revoke link</button>
            <button class="btn ghost" type="button" data-action="close-modal">Done</button>
          </div>
        </div>
      </div>`, 'modal-share');
    return;
  }
  const hasSign = (doc.signatureFields || []).length > 0;
  const kind = preferredKind === 'sign' && hasSign ? 'sign' : 'view';
  openModal(`
    <div class="modal-head">
      <h2>${icon('fingerprint')} Share a private copy</h2>
      <button class="icon-btn" type="button" data-action="close-modal" aria-label="Close">${icon('close')}</button>
    </div>
    <div class="modal-body" id="shareModal" data-kind="${kind}">
      <p class="hint">The link opens a read-only copy of this document. Nothing is sent until you create the link.</p>
      <div class="share-kind-pick">
        <button class="share-kind-btn ${kind === 'view' ? 'on' : ''}" type="button" data-action="share-choose-kind" data-kind="view" aria-pressed="${kind === 'view'}">
          ${icon('docs')}<b>View only</b><small>Reviewers read and comment</small>
        </button>
        <button class="share-kind-btn ${kind === 'sign' ? 'on' : ''}" type="button" data-action="share-choose-kind" data-kind="sign" aria-pressed="${kind === 'sign'}" ${hasSign ? '' : 'disabled'}>
          ${icon('signature')}<b>Request signature</b><small>${hasSign ? 'They can sign the marked fields' : 'Add a signature field in the Sign tab first'}</small>
        </button>
      </div>
      <div class="grid2">
        <label class="field"><span>Password (optional)</span>
          <input id="sharePassword" type="text" placeholder="Leave blank for a private link" autocomplete="off" maxlength="120" />
        </label>
        <label class="field"><span>Expires</span>
          <input value="30 days after creation" readonly />
        </label>
        <label class="field span2"><span>Message for the reviewer (optional)</span>
          <textarea id="shareMessage" rows="2" maxlength="600" placeholder="e.g. Please check the dates and sign by Friday."></textarea>
        </label>
      </div>
      <div class="modal-actions">
        <button class="btn ghost" type="button" data-action="close-modal">Cancel</button>
        <button class="btn primary" type="button" data-action="share-create">${icon('copy')} Create link</button>
      </div>
    </div>`, 'modal-share');
}

async function createDocShare(btn) {
  const doc = activeDoc();
  const modal = $('#shareModal');
  if (!doc || !modal) return;
  const kind = modal.dataset.kind === 'sign' ? 'sign' : 'view';
  if (kind === 'sign' && !(doc.signatureFields || []).length) {
    toast('Add a signature field first.', 'bad');
    return;
  }
  const password = String(($('#sharePassword') || {}).value || '');
  const message = String(($('#shareMessage') || {}).value || '');
  btn.disabled = true;
  btn.textContent = 'Creating link…';
  try {
    const res = await QDCollab.createShare({ doc, ws, kind, password, message });
    doc.share = {
      token: res.token,
      kind,
      password: Boolean(password),
      message,
      createdAt: res.createdAt,
      expiresAt: res.expiresAt,
    };
    scheduleSave();
    openShareModal(kind);
    toast('Private link ready.');
  } catch (err) {
    btn.disabled = false;
    btn.innerHTML = icon('copy') + ' Create link';
    toast(QDCollab && QDCollab.describe ? QDCollab.describe(err) : 'The link service is unavailable.', 'bad');
  }
}

/* ---------------- editor: signature fields and notes ---------------- */
function placeSignatureField(page, clientX, clientY) {
  const doc = activeDoc();
  if (!doc) { setSignMode(false); return; }
  const rect = page.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const shift = parseFloat(page.style.getPropertyValue('--shift')) || 0;
  const slip = page.querySelector('.slip');
  const articleH = (slip && slip.offsetHeight) || page.offsetHeight || 1123;
  const sheet = page.closest('.doc-scale');
  const pageH = parseFloat((sheet && sheet.style.getPropertyValue('--page-h')) || '') || page.offsetHeight || 1123;
  const x = clamp(((clientX - rect.left) / rect.width) * 100, 4, 90);
  const yOnPage = clamp((clientY - rect.top) / rect.height, 0, 1);
  const y = clamp(((shift + yOnPage * pageH) / articleH) * 100, 2, 96);
  const label = String(($('#sigFieldLabel') || {}).value || 'Signature').trim() || 'Signature';
  doc.signatureFields = doc.signatureFields || [];
  doc.signatureFields.push({
    id: uid('sig'), label: label.slice(0, 60),
    x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, w: 26,
    signed: false, signer: personOf(doc).name || '', signedAt: '', signature: '',
  });
  scheduleSave();
  setSignMode(false);
  render();
  toast('Signature field placed.');
}

function setSignMode(on) {
  signMode = !!on;
  document.body.classList.toggle('signing', signMode);
  const chip = $('#signChip');
  if (chip) chip.hidden = !signMode;
  $$('[data-action="sign-toggle"]').forEach((btn) => {
    if (btn.closest('.sign-mode-chip')) return;
    btn.classList.toggle('primary', signMode);
    btn.classList.toggle('ghost', !signMode);
    const small = btn.querySelector('small');
    if (small) small.textContent = signMode ? 'Placing — click a page' : 'Click a page to place';
  });
}

function toggleDocQr(doc) {
  if (doc.qr && doc.qr.enabled) {
    doc.qr = null;
    toast('QR removed from the document.');
    return;
  }
  const text = (doc.share && doc.share.token)
    ? QDCollab.urlFor(doc.share.token)
    : [ws.brand.website, doc.refNo, docTypeTitle(doc)].filter(Boolean).join(' · ') || 'QuickDoc document';
  doc.qr = { enabled: true, caption: 'Scan to verify', text, dataUrl: QDCollab.qrDataUrl(text, 6, 2) };
  toast('Verification QR added.');
}

function sideSign(doc) {
  const fields = doc.signatureFields || [];
  const signed = fields.filter((f) => f.signed).length;
  return `
    <div class="panel open-static">
      <div class="panel-title">${icon('signature')} Signature fields <span class="pill">${fields.length}</span></div>
      ${fields.length ? `<div class="side-placed">
        ${fields.map((f) => `<div class="side-placed-row">
          <span>${esc(f.label || 'Signature')}</span>
          <small>${f.signed ? 'Signed · ' + esc(f.signer || '') : 'Waiting'}</small>
          ${f.signed ? `<button class="drop" type="button" data-action="sign-field-clear" data-id="${esc(f.id)}" title="Remove the signature, keep the field">↺</button>` : ''}
          <button class="drop" type="button" data-action="sign-field-remove" data-id="${esc(f.id)}" title="Remove this field">✕</button>
        </div>`).join('')}
      </div>` : '<p class="hint">No fields yet. Add one, then click the page to place it.</p>'}
      <label class="field"><span>Field label</span>
        <input id="sigFieldLabel" placeholder="e.g. Employee signature" maxlength="60" autocomplete="off" />
      </label>
      <button class="btn ${signMode ? 'primary' : 'ghost'} block-btn" type="button" data-action="sign-toggle">${signMode ? 'Done placing' : 'Place a signature field'}</button>
      <button class="btn primary block-btn" type="button" data-action="sign-field-request">${icon('mail')} Request a signature</button>
      <p class="hint">${signed} of ${fields.length} signed. The reviewer signs on the shared page — no account needed.</p>
    </div>
    <div class="panel open-static">
      <div class="panel-title">${icon('fingerprint')} Verified copy</div>
      <p class="hint">Marks this document with a QR that points to ${doc.share && doc.share.token ? 'the private link' : 'your website and reference'}.</p>
      <button class="btn ${doc.qr && doc.qr.enabled ? 'primary' : 'ghost'} block-btn" type="button" data-action="qr-toggle">${icon('qr')} ${doc.qr && doc.qr.enabled ? 'Remove verification QR' : 'Add verification QR'}</button>
    </div>`;
}

function sideNotes(doc) {
  const notes = doc.notes || [];
  return `
    <div class="panel open-static">
      <div class="panel-title">${icon('comment')} Review notes <span class="pill">${notes.length}</span></div>
      <div class="notes-compose">
        <textarea id="noteInput" rows="3" maxlength="4000" placeholder="Note a change, a date to check, or a suggestion…" aria-label="New note"></textarea>
        <button class="btn primary block-btn" type="button" data-action="notes-add">${icon('plus')} Add note</button>
      </div>
      <div class="notes-list">
        ${notes.length ? notes.map((n) => `<div class="note-row">
          <div class="nr-top"><b>${esc(n.author || 'You')}</b><small>${esc(timeAgo(n.at))}</small></div>
          <p>${esc(n.body)}</p>
          <button class="drop" type="button" data-action="note-delete" data-id="${esc(n.id)}" title="Delete note">✕</button>
        </div>`).join('') : '<p class="hint">Notes stay with this document. Share the link to collect comments from someone else.</p>'}
      </div>
    </div>
    <div class="panel open-static">
      <div class="panel-title">${icon('qr')} Verification QR</div>
      ${doc.qr && doc.qr.enabled ? `
        <div class="qr-preview"><img src="${esc(doc.qr.dataUrl)}" alt="QR code" /><small>${esc(doc.qr.caption || 'Scan to verify')}</small></div>
        <label class="field"><span>QR caption</span><input id="qrCaption" value="${esc(doc.qr.caption || '')}" maxlength="60" /></label>
        <label class="field"><span>Encoded text or link</span><input id="qrText" value="${esc(doc.qr.text || '')}" maxlength="1200" /></label>
        <div class="notes-actions">
          <button class="btn mini" type="button" data-action="qr-copy">${icon('check')} Update</button>
          <button class="btn mini ghost" type="button" data-action="qr-toggle">Remove</button>
        </div>` : `
        <p class="hint">Print a QR on the document so a reader can check the reference or open the private link.</p>
        <button class="btn ghost block-btn" type="button" data-action="qr-toggle">${icon('qr')} Add verification QR</button>`}
    </div>
    ${doc.share && doc.share.token ? `
    <div class="panel open-static">
      <div class="panel-title">${icon('fingerprint')} Shared copy</div>
      <p class="hint">${doc.share.kind === 'sign' ? 'Signature request' : 'View-only link'} · expires ${doc.share.expiresAt ? esc(new Date(doc.share.expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) : 'in 30 days'}</p>
      <button class="btn ghost block-btn" type="button" data-action="share-doc">Manage link</button>
    </div>` : ''}`;
}

/* ============================================================
   Landing hub
   ============================================================ */
/* landing work showcase — each card cycles through the templates behind a service */
const WORK_CARDS = [
  {
    title: 'Payroll',
    copy: 'Monthly salary statements with five layouts — one payslip, or the whole roster in a single run.',
    href: '#/new/payslip',
    meta: 'Smart autofill · Batch run · Letterhead',
    tint: 'a',
    floats: ['rupee', 'clock'],
    slides: [
      { label: 'Payslip', sub: 'March 2026', iconName: 'rupee', kind: 'payslip', tag: 'A4' },
      { label: 'Salary Certificate', sub: 'For a home loan', iconName: 'brand', kind: 'certificate', tag: 'A4' },
      { label: 'Batch run', sub: '12 people · one ZIP', iconName: 'docs', kind: 'grid', tag: 'ZIP' },
    ],
  },
  {
    title: 'Employment letters',
    copy: 'Joining, experience, relieving and termination letters on your letterhead, with the fields already filled.',
    href: '#/new/experience',
    meta: 'Smart autofill · Letterhead · One roster',
    tint: 'b',
    floats: ['mail', 'star'],
    slides: [
      { label: 'Joining Letter', sub: 'Offer & onboarding', iconName: 'mail', kind: 'letter', tag: 'A4' },
      { label: 'Experience Letter', sub: 'Tenure & conduct', iconName: 'star', kind: 'letter', tag: 'A4' },
      { label: 'Relieving Letter', sub: 'Exit & clearance', iconName: 'arrowRight', kind: 'letter', tag: 'A4' },
    ],
  },
  {
    title: 'Certificates',
    copy: 'Employment, salary and academic certificates with a seal, signatories and your brand colours.',
    href: '#/new/salaryCertificate',
    meta: 'Letterhead · Seal · Accent colour',
    tint: 'c',
    floats: ['award', 'stamp'],
    slides: [
      { label: 'Employment Certificate', sub: 'Proof of standing', iconName: 'award', kind: 'certificate', tag: 'A4' },
      { label: 'Degree Certificate', sub: 'Award with seal', iconName: 'award', kind: 'certificate', tag: 'A4' },
      { label: 'Marksheet', sub: 'Exam results', iconName: 'grid2', kind: 'grid', tag: 'A4' },
    ],
  },
  {
    title: 'Invoices & billing',
    copy: 'Tax invoices that configure themselves for GST, VAT or sales tax — numbered and reconciled for the region.',
    href: '#/invoices',
    meta: 'Region rules · Letterhead · Numbering',
    tint: 'd',
    floats: ['invoice', 'globe'],
    slides: [
      { label: 'Tax invoice', sub: 'GST · India', iconName: 'invoice', kind: 'invoice', tag: 'A4' },
      { label: 'VAT invoice', sub: 'UK & Europe', iconName: 'invoice', kind: 'invoice', tag: 'A4' },
      { label: 'Sales-tax invoice', sub: 'US & Canada', iconName: 'invoice', kind: 'invoice', tag: 'A4' },
    ],
  },
  {
    title: 'Scan & OCR',
    copy: 'Photograph a page and pull the text out — straightened, cleaned and searchable, all in this tab.',
    href: '#/scan',
    meta: 'OCR · Annexure · Stays on device',
    tint: 'e',
    floats: ['scan', 'doc'],
    slides: [
      { label: 'Phone photo', sub: 'Any angle', iconName: 'scan', kind: 'photo', tag: 'JPG' },
      { label: 'Deskew & crop', sub: 'Clean edges', iconName: 'scan', kind: 'photo', tag: 'PNG' },
      { label: 'Text pulled out', sub: 'Searchable PDF', iconName: 'doc', kind: 'text', tag: 'PDF' },
    ],
  },
  {
    title: 'File tools',
    copy: 'Edit or scrub PDF metadata, apply AES-256 protection, or recover a password you own.',
    href: '#/filetools',
    meta: 'Metadata · AES-256 · Stays on device',
    tint: 'f',
    floats: ['shield', 'check'],
    slides: [
      { label: 'Metadata edit', sub: 'Title, author, dates', iconName: 'doc', kind: 'meta', tag: 'PDF' },
      { label: 'AES-256 lock', sub: 'Bank-grade encryption', iconName: 'shield', kind: 'locked', tag: 'PDF' },
      { label: 'Password recovery', sub: 'Your own file', iconName: 'shield', kind: 'locked', tag: 'PDF' },
    ],
  },
];

function wkArt(kind) {
  const rows = (n) => `<span class="wk-row"><i></i><b></b></span>`.repeat(n);
  switch (kind) {
    case 'letter':
      return `<span class="wk-art wk-lines">${'<i></i>'.repeat(4)}<span class="wk-sign"></span></span>`;
    case 'certificate':
      return `<span class="wk-art wk-cert"><span class="wk-seal"></span><span class="wk-lines"><i></i><i></i></span><span class="wk-sign"></span></span>`;
    case 'grid':
      return `<span class="wk-art wk-grid">${'<span></span>'.repeat(9)}</span>`;
    case 'invoice':
      return `<span class="wk-art wk-rows"><span class="wk-rhead"></span>${rows(3)}<span class="wk-total"><i></i><b></b></span></span>`;
    case 'payslip':
      return `<span class="wk-art wk-rows">${rows(3)}<span class="wk-total"><i></i><b></b></span></span>`;
    case 'photo':
      return `<span class="wk-art wk-photo"><span class="wk-photo-in"></span><span class="wk-scanline"></span><span class="wk-beam"></span></span>`;
    case 'text':
      return `<span class="wk-art wk-lines wk-text">${'<i></i>'.repeat(4)}<b class="wk-mark"></b></span>`;
    case 'meta':
      return `<span class="wk-art wk-rows wk-meta">${rows(3)}</span>`;
    case 'locked':
      return `<span class="wk-art wk-locked">${icon('shield', 'wk-lock')}<span class="wk-lines"><i></i><i></i></span></span>`;
    default:
      return '';
  }
}

function workCardHtml(card, i) {
  return `
  <a class="qd-work-card wk-tint-${card.tint}" href="${esc(card.href)}" data-reveal style="--i:${i};--phase:${(i * 0.37).toFixed(2)}s">
    <div class="wk-stage" aria-hidden="true">
      <span class="wk-blob"></span>
      <span class="wk-float f1">${icon(card.floats[0])}</span>
      <span class="wk-float f2">${icon(card.floats[1])}</span>
      <div class="wk-slides">
        ${card.slides.map((s, k) => `
        <div class="wk-slide" style="--i:${k}">
          <div class="wk-paper">
            <span class="wk-head">
              <span class="wk-ico">${icon(s.iconName)}</span>
              <span class="wk-tag">${esc(s.tag)}</span>
            </span>
            <span class="wk-title"><b>${esc(s.label)}</b><small>${esc(s.sub)}</small></span>
            ${wkArt(s.kind)}
            <span class="wk-foot"><span class="wk-dot"></span><span class="wk-ready">Ready</span></span>
          </div>
        </div>`).join('')}
      </div>
    </div>
    <div class="wk-body">
      <h3>${esc(card.title)}</h3>
      <p>${esc(card.copy)}</p>
      <span class="wk-meta">${esc(card.meta)}</span>
    </div>
  </a>`;
}

function workCardsHtml() {
  return `<div class="qd-work-grid">${WORK_CARDS.map(workCardHtml).join('')}</div>`;
}

function tickerHtml() {
  const types = window.TICKER_TYPES && window.TICKER_TYPES.length ? window.TICKER_TYPES : TYPE_ORDER.slice(0, 18);
  return types.map((t) => `<span class="qd-tick-chip">${typeIcon(t)}${esc(DOC_TYPES[t].label)}</span>`).join('');
}

function featuredSetsHtml() {
  if (!window.GuideUI || typeof window.GuideUI.featured !== 'function') return '';
  return window.GuideUI.featured(6).map((set, i) => `
    <a class="qd-set-card" href="#/guide/${esc(set.service)}/${esc(set.id)}" data-reveal style="--i:${i}">
      <span class="qd-set-thumb">${window.GuideUI.scene(set.id, { size: 'card', say: false })}</span>
      <span class="qd-set-body">
        <span class="qd-set-top">
          <span class="qd-set-icon">${icon(set.icon)}</span>
          <span class="qd-set-tag">${esc(set.serviceLabel)}</span>
        </span>
        <b>${esc(set.label)}</b>
        <p>${esc(set.note)}</p>
        <span class="qd-set-meta">${set.docs} document${set.docs === 1 ? '' : 's'}${set.targets ? ` · ${set.targets} destinations` : ''}</span>
        <span class="qd-set-go">Start this set →</span>
      </span>
    </a>`).join('');
}

const PDF_CHIP_TOOLS = ['editor', 'merge', 'split', 'compress', 'crop', 'fillsign', 'toword', 'rotate'];

function pdfStudioHtml() {
  const studio = window.PDFStudioUI;
  const tools = studio && typeof studio.summary === 'function' ? studio.summary(PDF_CHIP_TOOLS) : [];
  const count = studio && studio.count ? studio.count : 19;
  return `<div class="qd-pdf" data-reveal>
    <div class="qd-pdf-copy">
      <span class="qd-eyebrow">PDF studio</span>
      <h2 id="pdf-title">Already have a PDF?<br />Fix it in this tab.</h2>
      <p>Merge a bundle, drop a blank page, sign the last sheet or shrink a scan. ${count} tools work on the file itself — and anything you make here opens straight in the editor.</p>
      <div class="qd-pdf-chips">
        ${tools.map((tool) => `<a class="qd-pdf-chip" href="#/pdftools/${esc(tool.id)}">${icon(tool.icon)}${esc(tool.label)}</a>`).join('')}
      </div>
      <div class="qd-pdf-actions">
        <a class="btn primary qd-cta" href="#/pdftools">Open the PDF studio</a>
        <a class="qd-link" href="#/documents">Start from a document →</a>
      </div>
      <div class="qd-pdf-points">
        <span><i class="qd-tick">✓</i> ${count} tools, one tab</span>
        <span><i class="qd-tick">✓</i> Never uploaded</span>
        <span><i class="qd-tick">✓</i> Opens your documents</span>
      </div>
    </div>
    <div class="qd-pdf-art" aria-hidden="true">
      <div class="qd-pdf-window">
        <div class="qd-pdf-bar">
          <span class="qd-pdf-dots"><i></i><i></i><i></i></span>
          <span class="qd-pdf-name">offer-letter.pdf</span>
          <span class="qd-pdf-badge">In this tab</span>
        </div>
        <div class="qd-pdf-tools">
          <span class="qd-pdf-tool on">${icon('pen')}<em>Edit</em></span>
          <span class="qd-pdf-tool">${icon('docs')}<em>Merge</em></span>
          <span class="qd-pdf-tool">${icon('layers')}<em>Compress</em></span>
          <span class="qd-pdf-tool">${icon('signature')}<em>Sign</em></span>
          <span class="qd-pdf-tool">${icon('filter')}<em>Crop</em></span>
        </div>
        <div class="qd-pdf-stage">
          <div class="qd-pdf-sheet">
            <span class="qd-pdf-shead"><i></i><i></i></span>
            <span class="qd-pdf-line w82"></span>
            <span class="qd-pdf-line w64"></span>
            <span class="qd-pdf-line w74"></span>
            <span class="qd-pdf-sel">
              <em>Signature</em>
              <svg class="qd-pdf-sig" viewBox="0 0 90 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M3 13c6 0 7-9 12-9 4 0 2 8-1 8-2 0 .5-6.5 4-6.5 3 0 .5 6 3.5 6 2 0 2.4-2 3-3.5"/><path d="M4 16.5h82"/></svg>
              <i style="left:-3px;top:-3px"></i><i style="right:-3px;top:-3px"></i><i style="left:-3px;bottom:-3px"></i><i style="right:-3px;bottom:-3px"></i>
            </span>
            <span class="qd-pdf-line w56"></span>
            <span class="qd-pdf-line w44"></span>
          </div>
          <div class="qd-pdf-thumbs">
            <span class="qd-pdf-thumb on"><i></i><i></i><i></i></span>
            <span class="qd-pdf-thumb"><i></i><i></i></span>
            <span class="qd-pdf-thumb"><i></i><i></i><i></i></span>
          </div>
        </div>
        <div class="qd-pdf-foot"><span class="qd-pdf-dot"></span>Page 2 of 4<b>All local</b></div>
      </div>
      <span class="qd-pdf-float a">${icon('check')}Never uploaded</span>
      <span class="qd-pdf-float b">${icon('layers')}−68% smaller</span>
    </div>
  </div>`;
}

function serviceGroupsHtml() {
  return GROUPS.map((g, gi) => {
    if (g.id === 'tools') {
      return `<section class="group" data-group="tools" data-ord="${gi}">
        <div class="group-head"><h2>${g.label}</h2><p>${g.note}</p><span class="group-count">7 tools</span></div>
        <div class="cards">
          <a class="svc-card tool" href="#/emailsig">
            <span class="svc-icon">✉</span>
            <h3>Email signature</h3>
            <p>Build an HTML and CSS email signature in a visual editor, then copy it into any email app.</p>
            <span class="svc-meta">Live preview · Copy or new tab</span>
          </a>
          <a class="svc-card tool" href="#/scan">
            <span class="svc-icon">⌗</span>
            <h3>Scan &amp; OCR</h3>
            <p>Photograph a page, clean it up, pull out the text and attach it to any document.</p>
            <span class="svc-meta">Camera or file · JPG with EXIF</span>
          </a>
          <a class="svc-card tool" href="#/pdftools">
            <span class="svc-icon">▤</span>
            <h3>PDF studio</h3>
            <p>Edit, merge, split, crop, compress, sign and convert pages without leaving this tab.</p>
            <span class="svc-meta">19 tools · never uploaded</span>
          </a>
          <button class="svc-card tool" data-action="batch-payslips">
            <span class="svc-icon">≡</span>
            <h3>Batch payslips</h3>
            <p>The whole roster for one month, or one person for a year — generated at once.</p>
            <span class="svc-meta">${ws.team.length} people on the roster</span>
          </button>
          <a class="svc-card tool" href="#/brand">
            <span class="svc-icon">✎</span>
            <h3>Branding</h3>
            <p>Logo, signature, round seal, accent colour and the letterhead every document inherits.</p>
            <span class="svc-meta">${ws.brand.logo ? 'Logo set' : 'No logo yet'}</span>
          </a>
          <a class="svc-card tool" href="#/filetools">
            <span class="svc-icon">▣</span>
            <h3>Metadata &amp; protection</h3>
            <p>Edit metadata, clone it between PDFs, protect a file with AES-256, or recover a password you own.</p>
            <span class="svc-meta">PDF · PNG · clone · AES-256</span>
          </a>
          <a class="svc-card tool" href="#/sessions">
            <span class="svc-icon">◷</span>
            <h3>Sessions &amp; backups</h3>
            <p>Autosave is on. Take named snapshots before a payroll run, and roll back in one click.</p>
            <span class="svc-meta">${sessionCount()} saved sessions</span>
          </a>
        </div>
      </section>`;
    }
    const types = TYPE_ORDER.filter((t) => DOC_TYPES[t].group === g.id);
    const cards = types.map((type, i) => {
      const def = DOC_TYPES[type];
      const count = countByType(type);
      const hay = [def.label, def.desc, g.label, type, def.prefix, TYPE_ALIASES[type] || ''].join(' ').toLowerCase();
      return `<button class="svc-card${i >= 8 ? ' svc-extra' : ''}" data-action="new-doc" data-type="${type}" data-idx="${i}" data-label="${esc(def.label)}" data-hay="${esc(hay)}">
        <span class="svc-icon">${typeIcon(type)}</span>
        <h3>${esc(def.label)}</h3>
        <p>${esc(def.desc)}</p>
        <span class="svc-meta">${Object.keys(templatesFor(type)).length} designs${count ? ` · ${count} saved` : ''}</span>
      </button>`;
    }).join('');
    return `<section class="group" data-group="${g.id}" data-ord="${gi}">
      <div class="group-head"><h2>${esc(g.label)}</h2><p>${esc(g.note)}</p><span class="group-count">${types.length} template${types.length === 1 ? '' : 's'}</span></div>
      <div class="cards">${cards}</div>
      ${types.length > 8 ? `<button class="btn ghost block-btn svc-more" type="button" data-action="svc-more">Show all ${types.length} templates</button>` : ''}
    </section>`;
  }).join('');
}

function hasSavedWork() {
  if ((ws.docs || []).length || (ws.packs || []).length) return true;
  if (window.Cloud && Cloud.state && Cloud.state.mode === 'user') return true;
  return readSessions().some((session) => Number(session && session.docs) > 0);
}

function viewHome() {
  return `
  <div class="qd-home">
    <section class="qd-hero">
      <div class="qd-orbit" aria-hidden="true" data-parallax="0.06"><span></span><span></span><span></span></div>
      <a class="qd-announce" href="#/guide" data-reveal style="--i:0">
        <span class="qd-announce-dot"></span>
        New · Guided sets for visas, travel and more
        <span class="qd-arrow">→</span>
      </a>
      <h1 data-reveal style="--i:1">Every document your team signs,<br /><span>made in minutes.</span></h1>
      <p class="qd-hero-lede" data-reveal style="--i:2">Payslips, letters, certificates and region-aware invoices — filled from one roster, dressed in your letterhead and ready to print. The file bench handles the metadata and passwords around them.</p>
      <div class="qd-hero-actions" data-reveal style="--i:3">
        <a class="btn primary qd-cta" href="#/services">Start a document</a>
        <a class="btn qd-cta" href="#/guide">Guided setup</a>
        ${hasSavedWork() ? '<a class="btn qd-cta" href="#/documents">Open my documents</a>' : ''}
      </div>
      <div class="qd-assurance" data-reveal style="--i:4">
        <span><i class="qd-tick">✓</i> No account needed</span>
        <span><i class="qd-tick">✓</i> Every feature as a guest</span>
        <span><i class="qd-tick">✓</i> Sync only if you want it</span>
      </div>
      <div class="qd-hero-pet" data-parallax="0.035">
        ${mascotSvg('pet-hero')}
        <div class="qd-pet-copy"><b>Meet Pip</b><span>Your paper sprite — click for a tip.</span></div>
      </div>
      <div class="qd-ticker" data-reveal style="--i:5" aria-hidden="true">
        <div class="qd-ticker-track">${tickerHtml()}${tickerHtml()}</div>
      </div>
      <div class="qd-scrollhint" aria-hidden="true"><i></i> Scroll to explore</div>
    </section>

    <section class="qd-section">
      <div class="qd-section-head qd-center" data-reveal>
        <span class="qd-eyebrow">How it works</span>
        <h2>The easy way to ship a document,<br />step by step.</h2>
        <p>One roster, one letterhead and one set of rules. QuickDoc fills the rest, so a routine letter takes a minute instead of an afternoon.</p>
      </div>
      <div class="qd-steps" data-reveal>
        <article class="qd-step">
          <div class="qd-step-art qd-art-people">
            <span class="qd-face">MP</span><span class="qd-face">JB</span><span class="qd-face">AC</span>
          </div>
          <span class="qd-step-no">01</span>
          <h3>Bring your people in</h3>
          <p>Names, codes, statutory numbers and bank details live once in the roster and flow into every document.</p>
        </article>
        <article class="qd-step">
          <div class="qd-step-art qd-art-template">
            <span class="qd-paper-mini"><i></i><i></i><i></i></span>
            <span class="qd-paper-mini back"><i></i><i></i></span>
          </div>
          <span class="qd-step-no">02</span>
          <h3>Pick a template</h3>
          <p>Payroll, employment letters, certificates, academia and invoices — already dressed in your letterhead.</p>
        </article>
        <article class="qd-step">
          <div class="qd-step-art qd-art-form">
            <span class="qd-field-line w-70"></span><span class="qd-field-line w-45"></span><span class="qd-field-line w-60"></span>
            <span class="qd-cursor"></span>
          </div>
          <span class="qd-step-no">03</span>
          <h3>Fill it once</h3>
          <p>Amounts, dates and body copy are editable in place. Smart autofill handles the rest and the A4 preview follows as you type.</p>
        </article>
        <article class="qd-step">
          <div class="qd-step-art qd-art-export">
            <span class="qd-pdf-tile">PDF</span>
            <span class="qd-export-arrow">→</span>
            <span class="qd-export-check">✓</span>
          </div>
          <span class="qd-step-no">04</span>
          <h3>Generate the run</h3>
          <p>Print one, generate the whole roster, or take a self-contained HTML file with the metadata and protection inside.</p>
        </article>
      </div>
    </section>

    <section class="qd-section" aria-labelledby="work-title">
      <div class="qd-section-head qd-center" data-reveal>
        <span class="qd-eyebrow">What you can make</span>
        <h2 id="work-title">Start with the work that repeats.</h2>
        <p>Payslips, letters, certificates and invoices — each service carries its own ready templates, one roster and your letterhead. Pick a card and the fields are already in place.</p>
      </div>
      ${workCardsHtml()}
      <div class="qd-more"><a class="qd-link" href="#/services">See every service →</a></div>
    </section>

    <section class="qd-section" aria-labelledby="bulk-title">
      <a class="qd-bulk-banner" href="#/bulk" data-reveal>
        <div class="qd-bulk-banner-copy">
          <span>Create in bulk</span>
          <b id="bulk-title">One spreadsheet. Every document.</b>
          <p>Upload a CSV or Excel file and every row becomes a certificate, letter, receipt or ID card — or a whole pack per person. Preview a single sample, then generate the batch.</p>
        </div>
        <div class="qd-bulk-banner-side">
          <span class="btn primary">Start a batch →</span>
          <div class="qd-bulk-chips"><span>Certificates</span><span>Offer letters</span><span>Receipts</span><span>ID cards</span></div>
        </div>
      </a>
    </section>

    <section class="qd-section" aria-labelledby="pdf-title">
      ${pdfStudioHtml()}
    </section>

    <section class="qd-section" aria-labelledby="featured-title">
      <div class="qd-section-head qd-center" data-reveal>
        <span class="qd-eyebrow">Guided sets</span>
        <h2 id="featured-title">Don't start from a blank page.</h2>
        <p>Pick a real situation — a student visa, a work move, a tax return. Pip lines up every letter, declaration and official form in order, built for your region and destination.</p>
      </div>
      <div class="qd-feature-grid">${featuredSetsHtml()}</div>
      <div class="qd-more qd-feature-more">
        <a class="qd-link" href="#/guide">Browse every guided set →</a>
        <span class="qd-guest-note">Included in guest mode — no account needed.</span>
      </div>
    </section>

    <section class="qd-section" aria-labelledby="balance-title">
      <div class="qd-section-head qd-center" data-reveal>
        <span class="qd-eyebrow">Free by default</span>
        <h2 id="balance-title">Every feature, with or without an account.</h2>
        <p>QuickDoc is login-free. Guest mode is the whole app; an account is only for carrying the same workspace to another device.</p>
      </div>
      <div class="qd-balance" data-reveal>
        <article class="qd-plan is-primary">
          <span class="qd-plan-tag">Guest</span>
          <h3>Everything, no sign-up</h3>
          <p>Start a set, edit documents, use the file bench and download — straight away.</p>
          <ul>
            <li>All templates and guided sets</li>
            <li>Region and destination aware</li>
            <li>Scan, invoices and PDF tools</li>
            <li>Saved on this device</li>
          </ul>
          <a class="btn primary" href="#/services">Start as a guest</a>
        </article>
        <article class="qd-plan">
          <span class="qd-plan-tag">Account · optional</span>
          <h3>The same app, on every device</h3>
          <p>Useful for a company or anyone working from more than one laptop or phone.</p>
          <ul>
            <li>Workspace syncs across devices</li>
            <li>Sets and finished documents follow you</li>
            <li>Sign in with a passkey or password</li>
            <li>Guest work moves into the account</li>
          </ul>
          <a class="btn" href="#/login">Sign in to sync</a>
        </article>
      </div>
    </section>

    <section class="qd-privacy" data-reveal>
      <div class="qd-privacy-copy">
        <span class="qd-eyebrow">Privacy by design</span>
        <h2>Your documents,<br />your call.</h2>
        <p>File tools run in this browser, including encryption. Guest work is saved on this device, and signing in later carries it into the account instead of starting over.</p>
        <div class="qd-privacy-points">
          <div><span>01</span><b>No uploads for file tools</b><p>PDF and PNG work happens locally, including AES-256 protection.</p></div>
          <div><span>02</span><b>Guest by default</b><p>No account, no email — every feature is available from the first click.</p></div>
          <div><span>03</span><b>Sign in only to sync</b><p>An account carries this workspace to another device. Nothing else changes.</p></div>
        </div>
      </div>
      <div class="qd-privacy-art" aria-hidden="true">
        <div class="qp-scene">
          <span class="qp-ring qp-ring-a"></span>
          <span class="qp-ring qp-ring-b"></span>
          <span class="qp-paper">
            <span class="qp-ph"><i></i><i></i><i></i></span>
            <span class="qp-pl w90"></span>
            <span class="qp-pl w70"></span>
            <span class="qp-pl w90"></span>
            <span class="qp-pl w60"></span>
            <span class="qp-pl w80"></span>
            <span class="qp-shield">${icon('shield')}</span>
          </span>
          <span class="qp-chip qp-chip-a"><i>${icon('shield')}</i>AES-256</span>
          <span class="qp-chip qp-chip-b"><i>${icon('fingerprint')}</i>Guest by default</span>
          <span class="qp-chip qp-chip-c"><i>${icon('home')}</i>Stays on this device</span>
          <span class="qp-pip">${mascotSvg('', 'Files never leave this tab.')}</span>
        </div>
      </div>
    </section>
  </div>`;
}

function viewServices() {
  serviceFilter = 'all';
  const categories = GROUPS.filter((g) => TYPE_ORDER.some((t) => DOC_TYPES[t].group === g.id)).length;
  return `
  <div class="page">
    <header class="page-head">
      <div>
        <p class="kicker">Services</p>
        <h1>Everything the studio can make.</h1>
        <p class="lede">${TYPE_ORDER.length} document templates across ${categories} categories, plus invoicing and the file bench. Every template opens with sample wording and fields you can edit immediately.</p>
      </div>
    </header>

    <a class="guide-banner" href="#/guide">
      <span class="guide-banner-pet">${mascotSvg('', "Don't know the template? Tell me the set.")}</span>
      <span class="guide-banner-copy">
        <b>Not sure which documents you need?</b>
        <small>Pip builds a set for a student visa, a work move, a first week abroad — then opens the editor in order. Or pick the documents yourself.</small>
      </span>
      <span class="guide-banner-cta">Start guided setup →</span>
    </a>

    <a class="bulk-banner" href="#/bulk">
      <span class="bulk-banner-copy">
        <b>Making more than one?</b>
        <small>Create in bulk — upload a CSV or Excel file and generate a document for every row, or a whole pack per person.</small>
      </span>
      <span class="bulk-banner-cta">Create in bulk →</span>
    </a>

    <div class="searchbar">
      <input id="svcSearch" type="search" placeholder="Search ${TYPE_ORDER.length} templates — rent agreement, purchase order, visa letter…" autocomplete="off" aria-label="Search services" />
      <span class="search-hint" id="svcResultHint">${TYPE_ORDER.length} templates · ${categories} categories</span>
    </div>
    <div class="svc-suggest" aria-label="Suggested searches">
      <span>Try</span>
      ${['salary slip', 'offer letter', 'rent agreement', 'nda', 'visa', 'purchase order', 'warning', 'rent receipt'].map((s) => `<button type="button" data-action="svc-query" data-q="${esc(s)}">${esc(s)}</button>`).join('')}
    </div>
    ${serviceChipsHtml()}
    <div id="serviceGroups">${serviceGroupsHtml()}${window.InvoiceUI ? window.InvoiceUI.homeSection() : ''}</div>
    <div class="empty-state" id="svcEmpty" hidden>${mascotScene({
      compact: true,
      center: true,
      title: 'Nothing matches that search',
      copy: 'Try a broader word, or ask Pip to show the whole catalogue.',
      actions: '<button class="btn mini" data-action="svc-reset">Clear the filter</button><a class="btn mini ghost" href="#/guide">Guided setup →</a>',
    })}</div>
  </div>`;
}

function serviceChipsHtml() {
  const chips = GROUPS.filter((g) => TYPE_ORDER.some((t) => DOC_TYPES[t].group === g.id)).map((g) => {
    const count = TYPE_ORDER.filter((t) => DOC_TYPES[t].group === g.id).length;
    return `<button class="svc-chip" type="button" data-action="svc-group" data-group="${g.id}" aria-pressed="false">${esc(g.label)} <span>${count}</span></button>`;
  }).join('');
  const invoice = window.InvoiceUI
    ? '<button class="svc-chip" type="button" data-action="svc-group" data-group="invoicing" aria-pressed="false">Invoicing <span>₹</span></button>'
    : '';
  return `<div class="svc-chips" id="svcFilterBar" role="group" aria-label="Filter services by category">
    <button class="svc-chip on" type="button" data-action="svc-group" data-group="all" aria-pressed="true">All services <span>${TYPE_ORDER.length}</span></button>
    ${chips}${invoice}
  </div>`;
}

function searchTerms(q) {
  return String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
}

/* words people actually type for a template, on top of its label and copy */
const TYPE_ALIASES = {
  payslip: 'salary slip wage payroll paysheet pay stub',
  joining: 'appointment offer new hire onboarding welcome',
  relieving: 'exit resignation full and final service',
  experience: 'service certificate work experience tenure',
  termination: 'firing dismissal pink slip',
  employmentCertificate: 'job proof work certificate',
  bonafide: 'genuine student employee proof',
  salaryCertificate: 'income proof ctc loan visa salary',
  marksheet: 'grades result transcript marks report card',
  degree: 'diploma graduation convocation certificate',
  offerLetter: 'job offer appointment hiring',
  offerIntern: 'internship intern trainee',
  employmentContract: 'agreement terms appointment contract',
  mutualNda: 'nda confidentiality non disclosure secret',
  rentAgreement: 'lease tenancy rent house landlord',
  purchaseOrder: 'po order procurement buy',
  quotation: 'quote estimate pricing proposal',
  invoice: 'bill bill of supply tax invoice',
  legalNotice: 'demand notice lawyer claim',
  policeVerification: 'pcc police clearance character',
  visaCoverLetter: 'visa embassy travel letter',
  nocVehicle: 'noc car bike transfer',
  warningLetter: 'warning reprimand discipline',
  promotionLetter: 'promotion raise appraisal',
  salaryStructure: 'ctc breakup compensation components',
  meetingMinutes: 'minutes mom meeting notes',
  officeCircular: 'circular notice announcement office',
  insuranceClaimForm: 'insurance claim mediclaim reimbursement',
  rentReceipt: 'hra rent receipt landlord tax',
  trainingNomination: 'training course nomination learning',
  paymentAdvice: 'vendor payment remittance advice',
  employmentVerification: 'verification employment bank landlord',
  salaryAccountChange: 'bank account salary change',
  leaveTravelConcession: 'ltc travel leave fare',
  internshipOffer: 'internship offer intern stipend',
  offerAcceptance: 'accept offer joining candidate',
  appointmentOrder: 'appointment order posting',
  joiningReport: 'joining report duty reported',
  visaAppointment: 'visa appointment embassy slot',
  insuranceCoverNote: 'health cover policy insurance',
};

function scoreServiceCard(card, terms) {
  if (!terms.length) return 1;
  const label = (card.dataset.label || '').toLowerCase();
  const hay = (card.dataset.hay || '').toLowerCase();
  let score = 0;
  for (const term of terms) {
    const safe = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('(^|[^a-z0-9])' + safe);
    if (!re.test(hay)) return 0;
    if (label === term) score += 14;
    else if (label.startsWith(term)) score += 9;
    else if (new RegExp('(^|[^a-z0-9])' + safe).test(label)) score += 5;
    else if (label.includes(term)) score += 4;
    else score += 1;
  }
  return score;
}

function highlightServiceLabel(card, terms) {
  const h3 = card.querySelector('h3');
  if (!h3) return;
  if (!h3.dataset.plain) h3.dataset.plain = h3.textContent;
  const plain = h3.dataset.plain;
  if (!terms.length) { h3.textContent = plain; return; }
  const marks = terms
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .filter(Boolean);
  if (!marks.length) { h3.textContent = plain; return; }
  const re = new RegExp('(' + marks.join('|') + ')', 'gi');
  h3.innerHTML = esc(plain).replace(re, '<mark>$1</mark>');
}

function matchesQuery(text, terms) {
  if (!terms.length) return true;
  const hay = String(text || '').toLowerCase();
  return terms.every((term) => {
    const safe = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(^|[^a-z0-9])' + safe).test(hay);
  });
}

function filterServices(q, group) {
  if (q === undefined) {
    const input = $('#svcSearch');
    q = input ? input.value : '';
  }
  if (group !== undefined) serviceFilter = group;
  const terms = searchTerms(q);
  const query = terms.join(' ');
  let openGroups = 0;
  let shown = 0;
  let total = 0;
  $$('#serviceGroups .group').forEach((section) => {
    const groupMatch = serviceFilter === 'all' || section.dataset.group === serviceFilter;
    const isInvoice = section.dataset.group === 'invoicing';
    const cards = $$('.svc-card', section);
    const templates = cards.filter((card) => !card.classList.contains('tool'));
    let visible = 0;
    cards.forEach((card) => {
      const score = isInvoice
        ? (groupMatch && matchesQuery(card.textContent, terms) ? 1 : 0)
        : (groupMatch ? scoreServiceCard(card, terms) : 0);
      card.style.display = score ? '' : 'none';
      if (!isInvoice) highlightServiceLabel(card, terms);
      if (score) visible++;
    });
    if (!isInvoice && cards.length) {
      const parent = cards[0].parentElement;
      if (parent) {
        if (terms.length) {
          cards
            .map((card) => ({ card, score: scoreServiceCard(card, terms) }))
            .filter((entry) => entry.score > 0)
            .sort((a, b) => b.score - a.score)
            .forEach((entry) => parent.appendChild(entry.card));
        } else {
          cards
            .slice()
            .sort((a, b) => Number(a.dataset.idx) - Number(b.dataset.idx))
            .forEach((card) => parent.appendChild(card));
        }
      }
    }
    if (templates.length && !isInvoice) {
      total += templates.length;
      shown += templates.filter((card) => groupMatch && scoreServiceCard(card, terms)).length;
      const count = section.querySelector('.group-count');
      if (count) {
        const n = templates.filter((card) => groupMatch && scoreServiceCard(card, terms)).length;
        count.textContent = terms.length || serviceFilter !== 'all'
          ? `${n} of ${templates.length} template${templates.length === 1 ? '' : 's'}`
          : `${templates.length} template${templates.length === 1 ? '' : 's'}`;
      }
    }
    section.style.display = visible ? '' : 'none';
    section.classList.toggle('svc-wide', visible > 0 && (!!query || serviceFilter !== 'all'));
    if (visible) openGroups++;
  });
  const hint = $('#svcResultHint');
  if (hint) {
    hint.textContent = terms.length || serviceFilter !== 'all'
      ? `${shown} of ${total} templates match`
      : `${total} templates · ${GROUPS.filter((g) => TYPE_ORDER.some((t) => DOC_TYPES[t].group === g.id)).length} categories`;
  }
  const empty = $('#svcEmpty');
  if (empty) empty.hidden = openGroups > 0;

  /* discovery: with a query, lift the categories with the strongest matches */
  const container = $('#serviceGroups');
  if (container) {
    const sections = $$('.group', container);
    const bestOf = (section) => Math.max(0, ...$$('.svc-card', section)
      .filter((card) => card.style.display !== 'none')
      .map((card) => scoreServiceCard(card, terms)));
    sections.sort((a, b) => {
      if (!terms.length) {
        const ai = a.dataset.ord === undefined ? 999 : Number(a.dataset.ord);
        const bi = b.dataset.ord === undefined ? 999 : Number(b.dataset.ord);
        return ai - bi;
      }
      const aShown = a.style.display !== 'none';
      const bShown = b.style.display !== 'none';
      if (aShown !== bShown) return aShown ? -1 : 1;
      return bestOf(b) - bestOf(a);
    }).forEach((section) => container.appendChild(section));
  }
}

/* ============================================================
   Documents list
   ============================================================ */
function viewDocuments() {
  const rows = allDocs().filter((d) => {
    if (filterState.type !== 'all' && d.type !== filterState.type) return false;
    if (filterState.emp !== 'all' && d.employeeId !== filterState.emp) return false;
    if (filterState.q) {
      const hay = [docTypeTitle(d), docPerson(d), d.refNo, d.subject, monthLabel(d.period)].join(' ').toLowerCase();
      if (!hay.includes(filterState.q.toLowerCase())) return false;
    }
    return true;
  });
  const types = [...new Set(ws.docs.map((d) => d.type))];

  return `
  <div class="page">
    <header class="page-head">
      <div>
        <p class="kicker">Library</p>
        <h1>Documents</h1>
        <p class="lede">${ws.docs.length} documents across ${ws.team.length} people. Select rows to print or download them together.</p>
      </div>
      <div class="page-actions">
        <a class="btn" href="#/guide">Guided setup</a>
        <button class="btn" data-action="batch-payslips">Batch payslips</button>
        <a class="btn" href="#/bulk">${icon('docs')} Create in bulk</a>
        <button class="btn primary" data-action="new-menu">New document</button>
      </div>
    </header>

    <div class="lib-toolbar">
      <input type="search" id="docSearch" value="${esc(filterState.q)}" placeholder="Search by name, reference, month…" aria-label="Search documents" />
      <select id="docTypeFilter" aria-label="Filter by document type">
        <option value="all">All types</option>
        ${types.map((t) => `<option value="${t}" ${filterState.type === t ? 'selected' : ''}>${esc(typeDef(t).label)}</option>`).join('')}
      </select>
      <select id="docEmpFilter" aria-label="Filter by person">
        <option value="all">Everyone</option>
        ${ws.team.map((p) => `<option value="${p.id}" ${filterState.emp === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
      </select>
      <span class="lib-count">${rows.length} shown</span>
    </div>

    <div class="bulkbar ${selectedIds.size ? 'on' : ''}">
      <label class="check"><input type="checkbox" id="selectAll" ${rows.length && rows.every((d) => selectedIds.has(d.id)) ? 'checked' : ''} /> <span>Select all</span></label>
      <span class="bulk-count">${selectedIds.size} selected</span>
      <div class="bulk-actions">
        <button class="btn mini" data-action="bulk-print" ${selectedIds.size ? '' : 'disabled'}>Print → one PDF</button>
        <button class="btn mini" data-action="bulk-pdf-studio" ${selectedIds.size ? '' : 'disabled'}>PDF studio</button>
        <button class="btn mini" data-action="bulk-zip" ${selectedIds.size ? '' : 'disabled'}>Download ZIP</button>
        <button class="btn mini" data-action="bulk-edit" ${selectedIds.size ? '' : 'disabled'}>Batch edit</button>
        <button class="btn mini danger" data-action="bulk-delete" ${selectedIds.size ? '' : 'disabled'}>Delete</button>
      </div>
    </div>

    <div class="lib-table">
      <div class="lib-row lib-head-row">
        <span></span><span>Document</span><span>Person</span><span>Reference</span><span>Date</span><span></span>
      </div>
      ${rows.length ? rows.map((d) => `
        <div class="lib-row ${selectedIds.has(d.id) ? 'sel' : ''}">
          <span><input type="checkbox" data-select="${d.id}" aria-label="Select ${esc(docTypeTitle(d))} for ${esc(docPerson(d))}" ${selectedIds.has(d.id) ? 'checked' : ''} /></span>
          <span class="lib-doc">
            <a href="#/doc/${d.id}"><b>${esc(docTypeTitle(d))}</b></a>
            <small>${esc(d.subject || typeDef(d.type).label)}</small>
          </span>
          <span>${esc(docPerson(d))}</span>
          <span class="mono">${esc(d.refNo || '—')}</span>
          <span>${esc(fmtDate(d.date, 'short'))}</span>
          <span class="lib-actions">
            <button class="icon-btn" data-action="print-doc" data-id="${d.id}" title="Print preview">${icon('print')}</button>
            <button class="icon-btn" data-action="zip-doc" data-id="${d.id}" title="Download or export">${icon('download')}</button>
            <button class="icon-btn" data-action="dup-doc" data-id="${d.id}" title="Duplicate">${icon('copy')}</button>
            <button class="icon-btn danger" data-action="del-doc" data-id="${d.id}" title="Delete">${icon('trash')}</button>
          </span>
        </div>`).join('') : `<div class="empty-state">${mascotScene({
          compact: true,
          center: true,
          title: 'No documents match',
          copy: 'Try a different search, or make the first one now.',
          actions: '<button class="btn mini" data-action="new-menu">Create one</button><a class="btn mini ghost" href="#/guide">Guided setup</a><button class="btn mini ghost" data-action="clear-doc-filters">Clear filters</button>',
        })}</div>`}
    </div>
  </div>`;
}

/* ============================================================
   Workspace (editor + preview)
   ============================================================ */
/* a range should read like a range when a new document is created */
const DATE_SPANS = {
  rentAgreement: { tenancyEnd: 330 },
  leaseAgreement: { leaseEnd: 330 },
  leaveLicense: { licenceEnd: 330 },
  offerLetter: { joiningDate: 14, expiryDate: 30 },
  offerIntern: { startDate: 14, expiryDate: 30 },
  probationConfirm: { probationEnd: -7 },
  probationExtend: { probationEnd: 30, newEndDate: 90 },
  interviewInvite: { interviewDate: 3 },
  interviewScorecard: { interviewDate: -1 },
  rejectionLetter: { appliedOn: -30 },
  offerWithdrawal: { offerDate: -7 },
  warningLetter: { incidentDate: -7 },
  showCause: { incidentDate: -3 },
  maternityApproval: { toDate: 180 },
  paternityApproval: { toDate: 15 },
  exitInterview: { lastWorkingDay: 14 },
  fullFinalSettlement: { lastWorkingDay: -7 },
  resignationAcceptance: { resignationDate: -60, lastWorkingDay: 0, settlementDate: 30 },
  noticeWaiver: { resignationDate: -30, lastWorkingDay: 7, approvalDate: 0 },
  resignationSimple: { resignationDate: 0, lastWorkingDay: 60 },
  leaveApplication: { leaveFrom: 7, leaveTo: 12 },
  arrearsLetter: { periodFrom: -90, periodTo: -30 },
  pfStatement: { periodFrom: -365, periodTo: 0 },
  serviceCertificate: { serviceFrom: -365, serviceTo: 0 },
  quotation: { validUntil: 30 },
  businessProposal: { validUntil: 30 },
  priceListLetter: { validUntil: 90 },
  renewalNotice: { expiryDate: 30 },
  nocProperty: { validUntil: 90 },
  nocVehicle: { validUntil: 90 },
  authorizationLetter: { validity: 90 },
  employmentContract: { endDate: 365 },
  amcAgreement: { endDate: 365 },
  projectCharter: { endDate: 90 },
  statementOfWork: { endDate: 90 },
  workOrder: { endDate: 90 },
  consultancyContract: { endDate: 90 },
  contractorAgreement: { endDate: 90 },
  pipLetter: { endDate: 90 },
  internshipCertificate: { endDate: 90 },
  secondmentLetter: { endDate: 180 },
  deputationLetter: { endDate: 180 },
  internationalAssignment: { endDate: 180 },
  officeClosure: { closureTo: 3 },
  insuranceClaimForm: { dischargeDate: 3 },
  medicalCertificate: { restTo: 7 },
  consentForMinor: { consentTo: 30 },
  employmentGap: { gapFrom: -180, gapTo: 180 },
  customerApology: { incidentDate: -3 },
  complaintLetter: { incidentDate: -3 },
  apologyPersonal: { incidentDate: -3 },
  accidentReport: { incidentDate: -2 },
  incidentReport: { incidentDate: -1 },
  workersCompClaim: { injuryDate: -14 },
  warrantyCertificate: { purchaseDate: -30 },
};

function dateSpanFor(type, key) {
  const custom = DATE_SPANS[type] || {};
  if (custom[key] !== undefined) return custom[key];
  if (/Since$/.test(key)) return -1825;
  if (/end$|endDate$/i.test(key)) return 90;
  if (/validUntil$|validTo$|validTill$|expiryDate$|supportEndDate$/i.test(key)) return 365;
  if (/toDate$|To$/.test(key)) return 7;
  if (/dueDate$|payoutDate$|paymentDate$|settlementDate$|dischargeDate$|releaseDate$/.test(key)) return 30;
  if (/(?:[Dd]eadline|By)$/.test(key)) return 14;
  if (/reviewDate$/.test(key)) return 90;
  return 0;
}

function addDaysISO(iso, days) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/* dates that almost always come from the roster get filled in once, then stay editable */
function prefillDates(doc) {
  const emp = ws.team.find((p) => p.id === doc.employeeId) || ws.team[0] || {};
  const f = doc.fields || (doc.fields = {});
  if (doc.type === 'joining' && !f.joiningDate) f.joiningDate = emp.doj || todayISO();
  if (doc.type === 'relieving' || doc.type === 'experience') {
    if (!f.lastWorkingDay) f.lastWorkingDay = emp.dol || todayISO();
  }
  if (doc.type === 'relieving' && !f.resignationDate) f.resignationDate = todayISO();
  if (doc.type === 'termination' && !f.effectiveDate) f.effectiveDate = emp.dol || todayISO();
  /* every other date field starts on today so a template prints complete */
  const today = todayISO();
  (typeDef(doc.type).fields || []).forEach((field) => {
    if (field.type === 'date' && !f[field.k]) f[field.k] = addDaysISO(today, dateSpanFor(doc.type, field.k));
  });
}

/* ---------------- smart autofill ---------------- */
const AUTOFILL_FIELD_MAP = {
  reportingTo: 'reportingTo', workLocation: 'location', guardian: 'guardian',
  bankName: 'bankName', bankAccount: 'bankAccount', ifsc: 'ifsc',
  pan: 'pan', pfNo: 'pfNo', pfUan: 'pfUan', esiNo: 'esiNo',
  email: 'email', phone: 'phone', address: 'address', code: 'code',
};

function autofillDoc(doc) {
  if (!doc) return 0;
  const person = personOf(doc) || {};
  const brand = ws.brand || {};
  const fields = doc.fields || (doc.fields = {});
  const defs = typeDef(doc.type).fields || [];
  let filled = 0;

  const put = (key, value) => {
    const next = String(value ?? '').trim();
    if (!next) return;
    if (String(fields[key] ?? '').trim()) return;
    fields[key] = next;
    filled++;
  };

  defs.forEach((f) => {
    const personKey = AUTOFILL_FIELD_MAP[f.k];
    if (personKey && person[personKey]) { put(f.k, person[personKey]); return; }
    if (f.k === 'company' || f.k === 'companyName') { put(f.k, brand.name); return; }
    if (f.k === 'companyAddress') { put(f.k, brand.address); return; }
    if (f.k === 'signatory') { put(f.k, brand.signatoryName); return; }
    if (f.k === 'institution') { put(f.k, brand.name); return; }
    if (f.type === 'date') { put(f.k, todayISO()); return; }
    if (f.def !== undefined) put(f.k, f.def);
  });

  if (!String(doc.subject || '').trim()) {
    doc.subject = typeDef(doc.type).subject || '';
    if (doc.subject) filled++;
  }
  if (!String(doc.place || '').trim() && brand.city) {
    doc.place = brand.city;
    filled++;
  }
  if (!String(doc.refNo || '').trim() && ws.prefs.autoRef) {
    doc.refNo = suggestRef(ws, doc.type);
    if (doc.refNo) filled++;
  }
  scheduleSave();
  render();
  if (filled) toast(`Autofilled ${filled} field${filled === 1 ? '' : 's'} from the roster and brand.`);
  else toast('Everything on this document is already filled.');
  return filled;
}

const SIDE_TABS = [
  ['form', 'Form', 'sliders'],
  ['docs', 'Docs', 'docs'],
  ['people', 'People', 'people'],
  ['stamp', 'Stamp', 'stamp'],
  ['sign', 'Sign', 'signature'],
  ['notes', 'Notes', 'comment'],
];

function sideRailHtml() {
  return SIDE_TABS.map(([key, label, ico]) => `
    <button class="side-tab ${sideTab === key ? 'on' : ''}" type="button" role="tab"
      aria-selected="${sideTab === key}" data-action="side-tab" data-tab="${key}" title="${esc(label)}">
      <span class="side-tab-ico">${icon(ico)}</span>
      <span class="side-tab-label">${esc(label)}</span>
    </button>`).join('');
}

function activeStamp() {
  return (ws.stamps || []).find((s) => s.id === ws.activeStampId) || null;
}

function stampById(id) {
  return (ws.stamps || []).find((s) => s.id === id) || null;
}

function sideDocs(doc) {
  const t = typeDef(doc.type);
  const sameType = allDocs().filter((d) => d.type === doc.type);
  const person = personOf(doc);
  return `
    <div class="panel open-static">
      <button class="side-person-strip" type="button" data-action="side-tab" data-tab="people" title="Switch or add a person">
        <span class="avatar">${esc(initials(person.name))}</span>
        <span class="sps-copy"><b>${esc(person.name || 'Unnamed')}</b><small>${esc(person.designation || '—')}${person.code ? ' · ' + esc(person.code) : ''}</small></span>
        ${icon('swap')}
      </button>
      <div class="panel-title">${typeIcon(doc.type)} ${esc(t.label)}s <span class="pill">${sameType.length}</span></div>
      <ul class="doc-list">
        ${sameType.map((d) => `<li class="${d.id === doc.id ? 'active' : ''}" data-open="${d.id}">
          <div>
            <div class="d-name">${esc(d.type === 'payslip' ? monthLabel(d.period) : (d.subject || t.label))}</div>
            <div class="d-meta">${esc(docPerson(d))}${d.refNo ? ' · ' + esc(d.refNo) : ''}</div>
          </div>
          <div class="d-date">${esc(d.type === 'payslip' ? d.period.slice(5) : fmtDate(d.date, 'short').slice(0, 5))}</div>
        </li>`).join('')}
      </ul>
      <button class="btn ghost block-btn" data-action="new-doc" data-type="${doc.type}">+ New ${esc(t.label.toLowerCase())}</button>
      <a class="btn ghost block-btn" href="#/documents">All documents →</a>
    </div>`;
}

function sidePeople(doc) {
  const person = personOf(doc);
  if (doc.employeeData && Object.keys(doc.employeeData).length) {
    return `<div class="panel open-static">
      <div class="panel-title">Issued to <span class="pill">Batch record</span></div>
      <div class="side-batch-fields">
        <label class="field side-field"><span>Full name</span><input data-path="doc.employeeData.name" value="${esc(person.name || '')}" /></label>
        <label class="field side-field"><span>Designation / role</span><input data-path="doc.employeeData.designation" value="${esc(person.designation || '')}" /></label>
        <label class="field side-field"><span>Code / roll no.</span><input data-path="doc.employeeData.code" value="${esc(person.code || '')}" /></label>
        <label class="field side-field"><span>Department</span><input data-path="doc.employeeData.department" value="${esc(person.department || '')}" /></label>
        <label class="field side-field"><span>Email</span><input type="email" data-path="doc.employeeData.email" value="${esc(person.email || '')}" /></label>
      </div>
      <p class="hint side-batch-note">These details came from your spreadsheet. Edits here apply to this copy only.</p>
      <a class="btn ghost block-btn" href="#/bulk">Create another batch →</a>
    </div>`;
  }
  return `
    <div class="panel open-static">
      <div class="panel-title">Issued to <span class="pill">${ws.team.length}</span></div>
      <label class="field side-field"><span>Person on this document</span>
        <select data-path="doc.employeeId" data-rerender="1">
          ${ws.team.map((p) => `<option value="${p.id}" ${p.id === doc.employeeId ? 'selected' : ''}>${esc(p.name || 'Unnamed')}</option>`).join('')}
        </select>
      </label>
      <div class="person-card">
        <div class="avatar">${esc(initials(person.name))}</div>
        <div>
          <b>${esc(person.name || 'Unnamed')}</b>
          <small>${esc(person.designation || '—')}${person.code ? ' · ' + esc(person.code) : ''}</small>
        </div>
      </div>
      <form class="side-add-person" data-add-person-form>
        <input name="name" placeholder="Add a person's name" required autocomplete="off" aria-label="New person's name" />
        <input name="designation" placeholder="Role (optional)" autocomplete="off" aria-label="New person's role" />
        <button class="btn mini primary" type="submit">${icon('plus')} Add</button>
      </form>
      <a class="btn ghost block-btn" href="#/team">Full roster →</a>
    </div>
    <div class="panel open-static">
      <div class="panel-title">Roster</div>
      <div class="side-roster">
        ${ws.team.map((p) => `
          <div class="side-roster-row ${p.id === doc.employeeId ? 'is-on' : ''}">
            <span class="avatar">${esc(initials(p.name))}</span>
            <span class="srr-copy"><b>${esc(p.name || 'Unnamed')}</b><small>${esc(p.designation || '—')}</small></span>
            <button class="btn mini" type="button" data-action="assign-person" data-id="${p.id}">${p.id === doc.employeeId ? 'On it' : 'Use'}</button>
          </div>`).join('')}
      </div>
    </div>`;
}

function sideStamp(doc) {
  const stamp = activeStamp();
  const placed = (doc.stamps || []).length;
  return `
    <div class="panel open-static">
      <div class="panel-title">Stamp <span class="pill">${(ws.stamps || []).length}</span></div>
      ${stamp ? `
        <button class="side-stamp-hero" type="button" data-action="stamp-mode-toggle" title="Click the page to place this stamp">
          <img src="${esc(stamp.dataUrl)}" alt="" />
          <span class="ssh-copy"><b>${esc(stamp.name)}</b><small>${stampMode ? 'Placing — click a page' : 'Click to start stamping'}</small></span>
        </button>` : `
        <p class="hint">No stamp yet. Create a seal or import an image.</p>`}
      ${(ws.stamps || []).length > 1 ? `<div class="side-stamp-mini">
        ${ws.stamps.map((s) => `<button type="button" class="ssm ${s.id === ws.activeStampId ? 'on' : ''}" data-action="stamp-use" data-id="${s.id}" title="${esc(s.name)}"><img src="${esc(s.dataUrl)}" alt="" /></button>`).join('')}
      </div>` : ''}
      <button class="btn ${stamp ? 'primary' : 'ghost'} block-btn" type="button" data-action="stamp-mode-toggle">${stampMode ? 'Done stamping' : 'Place stamp on document'}</button>
      <button class="btn ghost block-btn" type="button" data-action="drawer" data-tab="stamp">Create or import a stamp</button>
      <p class="hint">Click a page to stamp it. Multi-page documents scroll to the next page after each stamp.</p>
    </div>
    <div class="panel open-static">
      <div class="panel-title">On this document <span class="pill" data-stamp-count>${placed}</span></div>
      ${placed ? `<div class="side-placed">
        ${(doc.stamps || []).map((p, i) => `<div class="side-placed-row"><span>Page ${p.page + 1}</span><small>${esc((stampById(p.stampId) || {}).name || 'Stamp')}</small><button class="drop" type="button" data-action="stamp-remove" data-id="${p.id}" title="Remove this stamp">✕</button></div>`).join('')}
      </div>
      <button class="btn ghost block-btn" type="button" data-action="stamp-clear">Remove all stamps</button>` : '<p class="hint">Stamps you place appear here.</p>'}
    </div>`;
}

function sidebarHtml(doc) {
  return `
      <div class="side-view">
        ${sideTab === 'people' ? sidePeople(doc)
          : sideTab === 'stamp' ? sideStamp(doc)
          : sideTab === 'sign' ? sideSign(doc)
          : sideTab === 'notes' ? sideNotes(doc)
          : sideDocs(doc)}
      </div>
      <div class="panel open-static side-checks">
        <div class="panel-title">Checks</div>
        <div id="issueList"></div>
      </div>`;
}

function viewWorkspace(doc) {
  const t = typeDef(doc.type);
  const sameType = allDocs().filter((d) => d.type === doc.type);
  const formView = sideTab === 'form';
  return `
  <div class="doc-page">
  <div class="layout" data-panel="${formView ? 'form' : 'side'}">
    <aside class="side-rail" role="tablist" aria-label="Editor options">${sideRailHtml()}</aside>
    <aside class="sidebar" ${formView ? 'hidden' : ''}>${sidebarHtml(doc)}</aside>

    <section class="editor" id="editor" ${formView ? '' : 'hidden'}>
      ${editorHtml(doc)}
    </section>

    <section class="preview-wrap">
      <div class="team-live" id="teamLive" hidden></div>
      <div class="preview-head">
        <h2>Preview</h2>
        <div class="preview-tools">
          <span class="stamp-mode-chip" id="stampChip" ${stampMode ? '' : 'hidden'}>
            ${icon('stamp')} <span>Stamping — click a page</span>
            <button type="button" data-action="stamp-mode-toggle">Done</button>
          </span>
          <span class="sign-mode-chip" id="signChip" ${signMode ? '' : 'hidden'}>
            ${icon('signature')} <span>Placing a signature field — click a page</span>
            <button type="button" data-action="sign-toggle">Done</button>
          </span>
          <span class="paper-chip" title="Paper format">${icon('doc')} ${esc(PAPERS[docPaper(doc)].label)}</span>
          <span class="paper-chip" id="previewPageCount" title="Pages"></span>
          <button class="btn mini" data-action="share-doc">${icon('fingerprint')} Share</button>
          <button class="btn mini" data-action="pdf-studio" data-id="${doc.id}">${icon('pen')} PDF studio</button>
          <button class="btn mini" data-action="print-doc" data-id="${doc.id}">${icon('print')} Print</button>
          <button class="btn mini primary" data-action="zip-doc" data-id="${doc.id}">${icon('download')} Download</button>
        </div>
      </div>
      <div class="preview" id="preview"></div>
      <img class="stamp-ghost" id="stampGhost" alt="" hidden />
      <div class="stamp-edit-bar" id="stampEditBar" hidden>
        <span class="seb-title">${icon('stamp')}<b class="seb-name">Stamp</b></span>
        <button type="button" data-action="stamp-sel-size" data-dir="-1" title="Make smaller" aria-label="Make smaller">−</button>
        <button type="button" data-action="stamp-sel-size" data-dir="1" title="Make larger" aria-label="Make larger">+</button>
        <button type="button" data-action="stamp-sel-rotate" data-dir="-1" title="Rotate left" aria-label="Rotate left">⟲</button>
        <button type="button" data-action="stamp-sel-rotate" data-dir="1" title="Rotate right" aria-label="Rotate right">⟳</button>
        <button type="button" data-action="stamp-sel-remove" title="Remove stamp" aria-label="Remove stamp">✕</button>
      </div>
      <div class="zoom-pill" role="group" aria-label="Preview zoom">
        <button type="button" class="zp-btn" data-action="zoom-out" aria-label="Zoom out" title="Zoom out (Ctrl −)">−</button>
        <button type="button" class="zp-val" id="zoomValue" data-action="zoom-reset" title="Fit to width (Ctrl 0)">100%</button>
        <button type="button" class="zp-btn" data-action="zoom-in" aria-label="Zoom in" title="Zoom in (Ctrl +)">+</button>
      </div>
    </section>
    <div id="drawerHost">${drawerTab ? drawerHtml(doc) : ''}</div>
  </div>
  ${window.GuideUI && doc.packId && window.GuideUI.packById(doc.packId) ? window.GuideUI.packRail(doc) : docTilesHtml(doc)}
  <div id="switcherHost"></div>
  </div>`;
}

/* the suggestion rail under the editor: only documents from the same category */
const GROUP_LABELS = { payroll: 'Payroll', letters: 'Employment letters', certificates: 'Certificates', academics: 'Academics', invoicing: 'Invoicing' };

function docGroup(doc) { return typeDef(doc.type).group || 'other'; }

function docTilesHtml(doc) {
  const group = docGroup(doc);
  const list = allDocs().filter((d) => d.id !== doc.id && docGroup(d) === group).slice(0, 12);
  const label = GROUP_LABELS[group] || 'Related documents';
  return `
  <div class="doc-tiles-wrap">
    <div class="dtr-head">
      <span class="dtr-title">More from ${esc(label)}</span>
      <small>${list.length ? `${list.length} related document${list.length === 1 ? '' : 's'}` : 'Nothing else saved in this category yet'}</small>
    </div>
    <div class="doc-tiles" role="list" aria-label="Related documents">
      <a class="doc-tile new" href="#/new/${doc.type}" role="listitem">
        ${icon('plus')}<b>New</b><small>${esc(typeDef(doc.type).label)}</small>
      </a>
      ${list.map((d) => `
        <a class="doc-tile ${d.id === doc.id ? 'is-on' : ''}" href="#/doc/${d.id}" role="listitem" title="${esc(docTypeTitle(d))} — ${esc(docPerson(d))}">
          <span class="dt-thumb">${mockDocHtml(d)}</span>
          <b>${esc(docTypeTitle(d))}</b>
          <small>${esc(docPerson(d))}</small>
          <span class="dt-paper">${esc(PAPERS[docPaper(d)].short)}</span>
        </a>`).join('')}
    </div>
  </div>`;
}

/* a stand-in page, so rails read as documents instead of icons */
function mockDocHtml(doc) {
  const t = typeDef(doc.type);
  const p = PAPERS[docPaper(doc)] || PAPERS.a4;
  const height = Math.round(120 * (p.mm[1] / p.mm[0]));
  const TONE_HEX = { ink: '#1f2937', teal: '#0f766e', plum: '#6d28d9', forest: '#166534', amber: '#b45309' };
  const accent = (doc.templateOpts && TONE_HEX[doc.templateOpts.tone]) || ws.brand.accent || '#c2683f';
  const name = String(personOf(doc).name || '').split(' ')[0];
  const line = (w) => `<i style="width:${w}%"></i>`;
  const body = doc.type === 'payslip'
    ? `<span class="md-rows">${'<span></span>'.repeat(4)}</span><span class="md-total"></span>`
    : t.layout === 'marksheet'
      ? `<span class="md-grid">${'<span></span>'.repeat(9)}</span>`
      : t.layout === 'certificate' || t.layout === 'degree'
        ? `<span class="md-cert"><b></b><em>${esc(name || 'Name')}</em>${line(72)}${line(56)}</span>`
        : `<span class="md-lines">${line(94)}${line(88)}${line(96)}${line(70)}${line(92)}${line(44)}</span>`;
  return `<span class="mock-doc md-${esc(t.layout)} tpl-${esc(doc.template || 'classic')}${doc.templateOpts && doc.templateOpts.density === 'compact' ? ' tpl-dense' : ''}" aria-hidden="true" style="--md-accent:${esc(accent)};height:${height}px">
      <span class="md-head"><b class="md-logo">${esc((ws.brand.shortName || ws.brand.name || 'Q').slice(0, 1).toUpperCase())}</b><span class="md-org"><i></i><i></i></span></span>
      <span class="md-rule"></span>
      <b class="md-title">${esc(docTypeTitle(doc))}</b>
      ${body}
      <span class="md-sign"><i></i><b>${esc(String(ws.brand.signatory || '').split(' ')[0])}</b></span>
    </span>`;
}

/* full-page document rail opened from the heading */
function docSwitcherHtml(doc) {
  const list = allDocs();
  return `
  <div class="switcher-scrim" data-action="close-switcher"></div>
  <section class="doc-switcher" id="docSwitcher" role="dialog" aria-modal="true" aria-labelledby="swTitle">
    <header class="sw-head">
      <div class="sw-copy">
        <span class="sw-eyebrow">${icon('docs')} Documents</span>
        <h2 id="swTitle">Change document</h2>
      </div>
      <label class="sw-search">${icon('search')}
        <input type="search" id="swSearch" placeholder="Search documents…" autocomplete="off" aria-label="Search documents" />
      </label>
      <button class="icon-btn" type="button" data-action="close-switcher" aria-label="Close">${icon('close')}</button>
    </header>
    <div class="sw-rail" id="swRail" role="list">
      <a class="sw-new" href="#/new/${esc(doc.type)}" role="listitem">
        <span class="sw-new-ico">${icon('plus')}</span>
        <b>New</b><small>${esc(typeDef(doc.type).label)}</small>
      </a>
      ${list.map((d) => `
        <a class="sw-doc ${d.id === doc.id ? 'is-on' : ''}" href="#/doc/${d.id}" role="listitem" data-sw-doc data-hay="${esc([docTypeTitle(d), docPerson(d), d.refNo, d.type].join(' ').toLowerCase())}">
          <span class="sw-thumb">${mockDocHtml(d)}</span>
          <span class="sw-meta"><b>${esc(docTypeTitle(d))}</b><small>${esc(docPerson(d))}</small><i>${esc(PAPERS[docPaper(d)].short)}${d.refNo ? ' · ' + esc(d.refNo) : ''}</i></span>
        </a>`).join('') || '<p class="hint">No documents yet.</p>'}
    </div>
    <footer class="sw-foot">
      <span>${list.length} document${list.length === 1 ? '' : 's'} · the open one is highlighted</span>
      <a class="btn mini ghost" href="#/documents">All documents →</a>
    </footer>
  </section>`;
}

function openDocSwitcher() {
  const doc = activeDoc();
  const host = $('#switcherHost');
  if (!doc || !host) return;
  clearTimeout(switcherCloseTimer);
  closeDrawer();
  host.innerHTML = docSwitcherHtml(doc);
  document.body.classList.add('switcher-open');
  const search = $('#swSearch');
  if (search) setTimeout(() => search.focus(), 40);
}

function closeDocSwitcher() {
  const host = $('#switcherHost');
  if (!host) { document.body.classList.remove('switcher-open'); return; }
  clearTimeout(switcherCloseTimer);
  const panel = host.querySelector('.doc-switcher');
  if (!panel) { host.innerHTML = ''; document.body.classList.remove('switcher-open'); return; }
  panel.classList.add('is-closing');
  const scrim = host.querySelector('.switcher-scrim');
  if (scrim) scrim.classList.add('is-closing');
  switcherCloseTimer = setTimeout(() => {
    host.innerHTML = '';
    document.body.classList.remove('switcher-open');
  }, 190);
}

function filterSwitcherDocs(q) {
  const needle = String(q || '').trim().toLowerCase();
  $$('#swRail .sw-doc').forEach((el) => {
    el.hidden = needle.length > 0 && !(el.dataset.hay || '').includes(needle);
  });
}

function editorHtml(doc) {
  const t = typeDef(doc.type);
  const layout = t.layout;
  return `
    <div class="editor-head">
      <div class="eh-copy">
        <h2>${esc(docTypeTitle(doc))}
          <button class="eh-change" type="button" data-action="doc-switcher" aria-haspopup="dialog" title="Change to another document" aria-label="Change to another document">${icon('swap')}</button>
        </h2>
        <p>${esc(t.desc)}</p>
      </div>
      <div class="editor-actions">
        <button class="btn mini hist-btn" id="undoBtn" type="button" data-action="undo" title="Undo (Ctrl+Z)" aria-label="Undo" ${canHistory('undo') ? '' : 'disabled'}><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg></button>
        <button class="btn mini hist-btn" id="redoBtn" type="button" data-action="redo" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" ${canHistory('redo') ? '' : 'disabled'}><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/></svg></button>
        <button class="btn mini" data-action="autofill-doc" title="Fill empty fields from the roster and brand">${icon('sparkle')} <span>Autofill</span></button>
        <button class="btn mini" data-action="drawer" data-tab="people" title="People">${icon('people')} <span>People</span></button>
        <button class="btn mini" data-action="drawer" data-tab="documents" title="Documents">${icon('docs')} <span>Documents</span></button>
        <button class="btn mini" data-action="drawer" data-tab="brand" title="Branding">${icon('brand')} <span>Branding</span></button>
        <button class="btn mini" data-action="drawer" data-tab="stamp" title="Stamps">${icon('stamp')} <span>Stamp</span></button>
        <button class="btn mini only-mobile" data-action="jump-preview" title="Jump to the preview">${icon('doc')} <span>Preview</span></button>
        <button class="btn mini" data-action="dup-doc" data-id="${doc.id}" title="Duplicate this document">${icon('copy')}</button>
        <button class="btn mini danger" data-action="del-doc" data-id="${doc.id}" title="Delete this document">${icon('trash')}</button>
      </div>
    </div>

    ${window.GuideUI ? window.GuideUI.packBar(doc) : ''}

    ${edCard('Document', `
      <div class="grid2">
        <label class="field"><span>Person</span>
          <select data-path="doc.employeeId" data-rerender="1">
            ${ws.team.map((p) => `<option value="${p.id}" ${p.id === doc.employeeId ? 'selected' : ''}>${esc(p.name || 'Unnamed')}</option>`).join('')}
          </select>
        </label>
        <label class="field"><span>${doc.type === 'payslip' ? 'Pay period' : 'Issue date'}</span>
          ${doc.type === 'payslip'
            ? `<input type="month" data-path="doc.period" data-rerender="1" value="${esc(doc.period)}" />`
            : `<input type="date" data-path="doc.date" value="${esc(doc.date)}" />`}
        </label>
        <label class="field"><span>Reference no.</span>
          <span class="input-row">
            <input data-path="doc.refNo" value="${esc(doc.refNo)}" placeholder="auto" />
            <button class="btn mini" data-action="suggest-ref" title="Use the next number for this type">№</button>
          </span>
        </label>
        <label class="field"><span>Place of issue</span>
          <input data-path="doc.place" value="${esc(doc.place)}" placeholder="${esc(ws.brand.city)}" />
        </label>
        <label class="field"><span>Paper format</span>
          <select data-path="doc.paper" data-rerender="1">${paperOptions(docPaper(doc))}</select>
        </label>
      </div>
    `, { icon: 'doc', note: 'Who it is for, when it is issued and the sheet it prints on.', key: 'document' })}

    ${designCard(doc)}
    ${typeCards(doc, layout)}
    ${fillableFieldsCard(doc)}
    ${annexureEditor(doc)}
    ${metadataEditor(doc)}

    <p class="hint">Tokens like <code>{{name}}</code> resolve from the roster and this document when printed. Everything autosaves in this browser.</p>
  `;
}

function edCard(title, body, opts = {}) {
  const key = opts.key || String(title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const collapsed = collapsedCards.has(key);
  return `
  <section class="ed-card${collapsed ? ' collapsed' : ''}" data-card="${esc(key)}">
    <div class="ed-card-head">
      <button class="ed-card-toggle" type="button" data-action="ed-collapse" aria-expanded="${collapsed ? 'false' : 'true'}" title="${collapsed ? 'Expand' : 'Collapse'} this section">
        <span class="ed-card-title">${opts.icon ? icon(opts.icon) : ''}<h3>${esc(title)}</h3></span>
        ${opts.note ? `<p>${esc(opts.note)}</p>` : ''}
        <span class="ed-card-chev" aria-hidden="true"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span>
      </button>
    </div>
    <div class="ed-card-body"><div class="ed-card-inner">${body}</div></div>
  </section>`;
}

/* design picker: every template for this layout, with accent and density choices */
function designCard(doc) {
  const tpls = templatesFor(doc.type);
  const keys = Object.keys(tpls);
  const current = tpls[doc.template] ? doc.template : keys[0];
  const opts = doc.templateOpts || {};
  const tones = [['', 'Brand'], ['ink', 'Ink'], ['teal', 'Teal'], ['plum', 'Plum'], ['forest', 'Forest'], ['amber', 'Amber']];
  return edCard('Design', `
    <div class="tpl-rail" role="radiogroup" aria-label="Document design">
      ${keys.map((k) => `<button type="button" class="tpl-card${k === current ? ' on' : ''}" data-action="set-template" data-template="${esc(k)}" role="radio" aria-checked="${k === current}">
        <span class="tpl-thumb">${mockDocHtml({ ...doc, template: k })}</span>
        <b>${esc(tpls[k].label)}</b>
      </button>`).join('')}
    </div>
    <div class="tpl-options">
      <div class="tpl-opt-row">
        <span class="tpl-opt-label">Accent</span>
        <div class="tpl-swatches" role="radiogroup" aria-label="Accent colour">
          ${tones.map(([v, l]) => `<button type="button" class="tpl-swatch sw-${v || 'brand'}${(opts.tone || '') === v ? ' on' : ''}" data-action="set-doc-style" data-key="tone" data-value="${v}" title="${l}" aria-label="${l} accent" aria-checked="${(opts.tone || '') === v}" role="radio"></button>`).join('')}
        </div>
      </div>
      <div class="tpl-opt-row">
        <span class="tpl-opt-label">Density</span>
        <div class="seg-mini" role="radiogroup" aria-label="Layout density">
          <button type="button" class="${(opts.density || '') === '' ? 'on' : ''}" data-action="set-doc-style" data-key="density" data-value="" aria-checked="${(opts.density || '') === ''}" role="radio">Roomy</button>
          <button type="button" class="${opts.density === 'compact' ? 'on' : ''}" data-action="set-doc-style" data-key="density" data-value="compact" aria-checked="${opts.density === 'compact'}" role="radio">Compact</button>
        </div>
      </div>
    </div>
  `, { icon: 'brand', note: 'Pick a layout, accent colour and density. The preview updates as you choose.', key: 'design' });
}

/* the cards a document type actually needs */
function typeCards(doc, layout) {
  if (doc.type === 'payslip') return payslipCards(doc);
  if (layout === 'marksheet') {
    return edCard('Exam details', fieldEditor(doc), { icon: 'sliders', note: 'Examination, session, roll number and course printed above the table.' })
      + edCard('Subjects & result', marksheetEditor(doc), { icon: 'grid2', note: 'Marks, grades and the result line printed on the sheet.' });
  }
  if (layout === 'letter') {
    return edCard('Letter details', fieldEditor(doc), { icon: 'sliders', note: 'The dates and terms that print inside the letter.' })
      + edCard('Letter text', documentTextEditor(doc), { icon: 'doc', note: 'Every token fills itself from the roster and the brand.' });
  }
  if (layout === 'memo') {
    const fields = fieldEditor(doc);
    return (fields ? edCard('Particulars', fields, { icon: 'sliders', note: 'These values print as a reference block above the text.' }) : '')
      + edCard('Document text', documentTextEditor(doc), { icon: 'doc', note: 'Edit the terms, names and dates; tokens fill themselves.' });
  }
  if (layout === 'certificate') {
    return edCard('Certificate details', fieldEditor(doc), { icon: 'sliders' })
      + edCard('Certificate text', documentTextEditor(doc), { icon: 'doc' });
  }
  if (layout === 'degree') {
    return edCard('Degree details', fieldEditor(doc), { icon: 'award', note: 'The degree, branch and signatories printed on the award.' });
  }
  return '';
}

function payslipCards(doc) {
  const tt = payTotals(doc);
  return edCard('Days & attendance', `
    <div class="grid3">
      <label class="field"><span>Days in month</span><input type="number" min="1" max="31" data-path="doc.days.inMonth" data-num="1" value="${esc(doc.days.inMonth)}" /></label>
      <label class="field"><span>Paid days</span><input type="number" min="0" max="31" step="0.5" data-path="doc.days.paid" data-num="1" value="${esc(doc.days.paid)}" /></label>
      <label class="field"><span>Days worked</span><input type="number" min="0" max="31" step="0.5" data-path="doc.days.worked" data-num="1" value="${esc(doc.days.worked)}" /></label>
    </div>
    <label class="field"><span>LOP days</span><input type="number" min="0" max="31" step="0.5" data-path="doc.days.lop" data-num="1" value="${esc(doc.days.lop)}" /></label>
  `, { icon: 'sessions', note: 'Attendance that decides the paid days.' })
  + edCard('Earnings', `
    <div class="rows">
      ${(doc.earnings || []).map((r, i) => rowHtml('earnings', i, r)).join('')}
    </div>
    <button class="btn ghost block-btn" data-action="add-row" data-row="earnings">+ Add earning head</button>
    <p class="ed-total">Gross <b>₹ <span data-sum="earn">${fmt(tt.earnings)}</span></b></p>
  `, { icon: 'plus' })
  + edCard('Deductions', `
    <div class="rows">
      ${(doc.deductions || []).map((r, i) => rowHtml('deductions', i, r)).join('')}
    </div>
    <button class="btn ghost block-btn" data-action="add-row" data-row="deductions">+ Add deduction head</button>
    <p class="ed-total">Total <b>₹ <span data-sum="ded">${fmt(tt.deductions)}</span></b></p>
  `, { icon: 'minus' })
  + edCard('Net pay', `
    <div class="totals">
      <div><span>Gross earnings</span><span data-sum="gross">₹ ${fmt(tt.earnings)}</span></div>
      <div><span>Total deductions</span><span data-sum="dedTotal">₹ ${fmt(tt.deductions)}</span></div>
      <div class="net"><span>Net pay</span><span data-sum="net">₹ ${fmt(tt.net)}</span></div>
    </div>
    <div class="row-btns">
      <button class="btn mini" data-action="copy-prev">Copy from previous payslip</button>
      <button class="btn mini" data-action="apply-pay-structure">Apply structure to this person's payslips</button>
    </div>
    <label class="field"><span>Footer note (optional)</span>
      <input data-path="doc.note" value="${esc(doc.note || '')}" placeholder="${esc(ws.brand.footerNote || 'Computer generated payslip…')}" />
    </label>
  `, { icon: 'rupee', note: 'Totals update as you type.' })
  + edCard('Payment & authorisation', fieldEditor(doc), { icon: 'check', note: 'How and when the salary was paid; printed beside the authorised signature.' });
}

/* ---------------- editor drawer: people, documents, branding ---------------- */
const DRAWER_TABS = {
  people: ['People', 'people'],
  documents: ['Documents', 'docs'],
  brand: ['Branding', 'brand'],
  stamp: ['Stamp', 'stamp'],
};

function drawerHtml(doc) {
  const tab = DRAWER_TABS[drawerTab] ? drawerTab : 'people';
  const label = DRAWER_TABS[tab][0];
  return `
  <div class="drawer-scrim" data-action="drawer-close"></div>
  <aside class="doc-drawer" id="docDrawer" role="dialog" aria-modal="false" aria-label="${esc(label)} while editing">
    <div class="drawer-head">
      <div class="drawer-tabs" role="tablist">
        ${Object.entries(DRAWER_TABS).map(([key, def]) => `<button class="drawer-tab ${key === tab ? 'on' : ''}" type="button" data-action="drawer" data-tab="${key}" role="tab" aria-selected="${key === tab}">${icon(def[1])} ${esc(def[0])}</button>`).join('')}
      </div>
      <button class="icon-btn" type="button" data-action="drawer-close" aria-label="Close panel">${icon('close')}</button>
    </div>
    <div class="drawer-body">
      ${tab === 'people' ? drawerPeople(doc) : tab === 'documents' ? drawerDocuments(doc) : tab === 'stamp' ? drawerStamp(doc) : drawerBrand(doc)}
    </div>
  </aside>`;
}

function drawerPeople(doc) {
  const person = personOf(doc);
  const fields = [
    ['name', 'Full name'], ['designation', 'Designation'],
    ['code', 'Employee code'], ['department', 'Department'],
  ];
  return `
    <div class="drawer-card">
      <p class="drawer-h">On this document</p>
      <div class="person-card">
        <div class="avatar">${esc(initials(person.name))}</div>
        <div><b>${esc(person.name || 'Unnamed')}</b><small>${esc(person.designation || '—')}${person.code ? ' · ' + esc(person.code) : ''}</small></div>
      </div>
      <p class="hint">Switch the person and every letter, payslip or certificate fills from their record instantly.</p>
    </div>
    <p class="drawer-h">Roster · ${ws.team.length} people</p>
    <div class="drawer-list">
      ${ws.team.map((p) => `
        <div class="drawer-row ${p.id === doc.employeeId ? 'is-on' : ''}">
          <span class="avatar">${esc(initials(p.name))}</span>
          <span class="dr-copy"><b>${esc(p.name || 'Unnamed')}</b><small>${esc(p.designation || '—')} · ${ws.docs.filter((d) => d.employeeId === p.id).length} documents</small></span>
          <button class="btn mini" type="button" data-action="assign-person" data-id="${p.id}">${p.id === doc.employeeId ? 'On it' : 'Use'}</button>
        </div>`).join('')}
    </div>
    <div class="drawer-card">
      <p class="drawer-h">Quick edit · ${esc(person.name || 'person')}</p>
      <div class="grid2">
        ${fields.map(([k, label]) => `<label class="field"><span>${esc(label)}</span><input data-path="team.${person.id}.${k}" value="${esc(person[k] || '')}" /></label>`).join('')}
        <label class="field"><span>Date of joining</span><input type="date" data-path="team.${person.id}.doj" value="${esc(person.doj || '')}" /></label>
        <label class="field"><span>Last working day</span><input type="date" data-path="team.${person.id}.dol" value="${esc(person.dol || '')}" /></label>
      </div>
      <button class="btn ghost block-btn" type="button" data-action="add-person">+ Add a person</button>
    </div>`;
}

function drawerDocuments(doc) {
  const list = allDocs();
  return `
    <label class="field"><span>Find a document</span>
      <input type="search" id="drawerDocSearch" placeholder="Search by title, person, reference…" autocomplete="off" />
    </label>
    <div class="drawer-list" id="drawerDocList">
      ${list.map((d) => `
        <a class="drawer-row ${d.id === doc.id ? 'is-on' : ''}" href="#/doc/${d.id}" data-drawer-doc data-hay="${esc([docTypeTitle(d), docPerson(d), d.refNo].join(' ').toLowerCase())}">
          <span class="dr-ico">${typeIcon(d.type)}</span>
          <span class="dr-copy"><b>${esc(docTypeTitle(d))}</b><small>${esc(docPerson(d))}${d.refNo ? ' · ' + esc(d.refNo) : ''}</small></span>
          <span class="dt-paper">${esc(PAPERS[docPaper(d)].short)}</span>
        </a>`).join('') || '<p class="hint">No documents yet.</p>'}
    </div>
    <a class="btn ghost block-btn" href="#/documents">All documents →</a>
    <button class="btn primary block-btn" type="button" data-action="new-menu">+ New document</button>`;
}

function drawerBrand(doc) {
  const b = ws.brand;
  return `
    <div class="drawer-card">
      <p class="drawer-h">Letterhead</p>
      <div class="grid2">
        <label class="field span2"><span>Legal name</span><input data-path="brand.name" value="${esc(b.name)}" /></label>
        <label class="field"><span>Tagline</span><input data-path="brand.tagline" value="${esc(b.tagline)}" /></label>
        <label class="field"><span>City</span><input data-path="brand.city" value="${esc(b.city)}" /></label>
        <label class="field span2"><span>Address</span><input data-path="brand.address" value="${esc(b.address)}" /></label>
        <label class="field"><span>Phone</span><input data-path="brand.phone" value="${esc(b.phone)}" /></label>
        <label class="field"><span>Email</span><input data-path="brand.email" value="${esc(b.email)}" /></label>
        <label class="field"><span>Signatory</span><input data-path="brand.signatoryName" value="${esc(b.signatoryName)}" /></label>
        <label class="field"><span>Signatory role</span><input data-path="brand.signatoryRole" value="${esc(b.signatoryRole)}" /></label>
        <label class="field span2"><span>Seal text</span><input data-path="brand.sealText" value="${esc(b.sealText)}" /></label>
        <label class="field span2"><span>Accent colour</span>
          <span class="color-row">
            <input type="color" data-path="brand.accent" value="${esc(b.accent || '#14315c')}" />
            <input data-path="brand.accent" value="${esc(b.accent || '#14315c')}" />
          </span>
        </label>
      </div>
      <p class="hint">Every change redraws the preview behind this panel.</p>
    </div>
    <div class="drawer-card">
      <p class="drawer-h">Marks &amp; images</p>
      <div class="upload-grid drawer-uploads">
        ${uploadTile('logo', 'Logo', b.logo)}
        ${uploadTile('signature', 'Signature', b.signature)}
        ${uploadTile('stamp', 'Seal / stamp', b.stamp)}
      </div>
    </div>
    <a class="btn ghost block-btn" href="#/brand">Open the branding page →</a>`;
}

/* ---------------- stamps ---------------- */
const STAMP_PRESETS = [
  { center: 'APPROVED', ink: '#15803d' },
  { center: 'PAID', ink: '#1d4ed8' },
  { center: 'RECEIVED', ink: '#1d4ed8' },
  { center: 'DRAFT', ink: '#64748b' },
  { center: 'CONFIDENTIAL', ink: '#b91c1c' },
  { center: 'CANCELLED', ink: '#b91c1c' },
];

function defaultStampDraft() {
  return {
    top: String(ws.brand.name || 'OFFICIAL SEAL').toUpperCase(),
    center: 'APPROVED',
    footer: String(ws.brand.city || '').toUpperCase(),
    ink: ws.brand.accent || '#1d4ed8',
    shape: 'round',
    date: true,
  };
}

function stampDraftNow() {
  if (!stampDraft) stampDraft = defaultStampDraft();
  return stampDraft;
}

function stampDateLabel() {
  return fmtDate(todayISO(), 'dmy').toUpperCase();
}

function drawStamp(canvas, opts = {}) {
  const o = { ...stampDraftNow(), ...opts };
  const round = o.shape !== 'rect';
  const W = 640;
  const H = round ? 640 : 320;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  const ink = o.ink || '#1d4ed8';
  const label = (v) => String(v || '').toUpperCase();
  const fitSize = (text, weight, size, maxWidth) => {
    let s = size;
    do { ctx.font = `${weight} ${s}px Arial, sans-serif`; } while (ctx.measureText(text).width > maxWidth && s > 10 && (s -= 2));
    return s;
  };
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.globalAlpha = 0.94;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (round) {
    const cx = W / 2;
    const cy = H / 2;
    ctx.lineWidth = 14;
    ctx.beginPath(); ctx.arc(cx, cy, 296, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cy, 270, 0, Math.PI * 2); ctx.stroke();

    const top = label(o.top);
    if (top) {
      const spread = Math.min(2.35, top.length * 0.083 + 0.5);
      ctx.font = '600 29px Arial, sans-serif';
      const chars = [...top];
      const step = spread / Math.max(1, chars.length);
      let angle = -Math.PI / 2 - spread / 2 + step / 2;
      chars.forEach((ch) => {
        ctx.save();
        ctx.translate(cx + Math.cos(angle) * 226, cy + Math.sin(angle) * 226);
        ctx.rotate(angle + Math.PI / 2);
        ctx.fillText(ch, 0, 0);
        ctx.restore();
        angle += step;
      });
    }

    ctx.font = '24px Arial, sans-serif';
    ctx.fillText('◆', cx - 240, cy - 58);
    ctx.fillText('◆', cx + 240, cy - 58);

    const center = label(o.center || 'APPROVED');
    ctx.font = `800 ${fitSize(center, '800', 96, 380)}px Arial, sans-serif`;
    ctx.fillText(center, cx, cy - 6);

    if (o.date) {
      ctx.font = '600 26px Arial, sans-serif';
      ctx.fillText(stampDateLabel(), cx, cy + 64);
    }

    const footer = label(o.footer);
    if (footer) {
      ctx.font = '600 23px Arial, sans-serif';
      ctx.fillText(footer, cx, cy + 146);
    }
  } else {
    ctx.lineWidth = 9;
    ctx.strokeRect(16, 16, W - 32, H - 32);
    ctx.lineWidth = 2;
    ctx.strokeRect(31, 31, W - 62, H - 62);

    const top = label(o.top);
    if (top) {
      ctx.font = `600 ${fitSize(top, '600', 26, W - 120)}px Arial, sans-serif`;
      ctx.fillText(top, W / 2, 82);
    }
    const center = label(o.center || 'APPROVED');
    ctx.font = `800 ${fitSize(center, '800', 78, W - 130)}px Arial, sans-serif`;
    ctx.fillText(center, W / 2, 161);
    if (o.date) {
      ctx.font = '600 22px Arial, sans-serif';
      ctx.fillText(stampDateLabel(), W / 2, 232);
    }
    const footer = label(o.footer);
    if (footer) {
      ctx.font = '600 19px Arial, sans-serif';
      ctx.fillText(footer, W / 2, 264);
    }
  }
  ctx.globalAlpha = 1;
  return canvas;
}

function stampDataUrl(opts) {
  const canvas = document.createElement('canvas');
  /* the date is printed by the sheet on the day the stamp is placed */
  drawStamp(canvas, { ...opts, date: false });
  return canvas.toDataURL('image/png');
}

function readStampForm() {
  const form = $('.stamp-maker');
  if (!form) return stampDraftNow();
  const val = (k) => {
    const el = form.querySelector(`[data-stamp-field="${k}"]`);
    return el ? (el.type === 'checkbox' ? el.checked : el.value) : '';
  };
  stampDraft = {
    top: val('top'),
    center: val('center'),
    footer: val('footer'),
    ink: val('ink') || '#1d4ed8',
    shape: val('shape') === 'rect' ? 'rect' : 'round',
    date: !!val('date'),
  };
  return stampDraft;
}

function paintStampDraft() {
  const canvas = $('#stampCanvas');
  if (canvas) drawStamp(canvas, stampDraftNow());
}

function onStampFieldInput(el) {
  if (el.dataset.stampField === 'ink') {
    const row = el.closest('.color-row') || document;
    $$('[data-stamp-field="ink"]', row).forEach((input) => { if (input !== el) input.value = el.value; });
  }
  readStampForm();
  paintStampDraft();
}

function ensureStarterStamp() {
  if (!ws.prefs) ws.prefs = {};
  if (ws.prefs.stampSeeded) return;
  ws.prefs.stampSeeded = true;
  if (!(ws.stamps || []).length) {
    const draft = defaultStampDraft();
    const stamp = {
      id: uid('stamp'), name: 'Official seal', dataUrl: stampDataUrl(draft), kind: 'made',
      shape: draft.shape, ink: draft.ink, dateOn: !!draft.date,
      createdAt: new Date().toISOString(),
    };
    ws.stamps.push(stamp);
    ws.activeStampId = stamp.id;
  }
  scheduleSave();
}

function addStamp(stamp) {
  ws.stamps.push(stamp);
  ws.activeStampId = stamp.id;
  scheduleSave();
}

function useStamp(id, enterMode = true) {
  if (!stampById(id)) return;
  ws.activeStampId = id;
  scheduleSave();
  if (enterMode) setStampMode(true);
  render();
  toast('Stamp selected — click a page to place it.');
}

function importStampImage() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = () => {
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 700;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        addStamp({
          id: uid('stamp'),
          name: String(file.name || 'Imported stamp').replace(/\.[a-z0-9]+$/i, '').slice(0, 40) || 'Imported stamp',
          dataUrl: canvas.toDataURL('image/png'),
          kind: 'image', shape: 'rect', ink: '', dateOn: false,
          createdAt: new Date().toISOString(),
        });
        setStampMode(true);
        render();
        toast('Stamp imported — click a page to place it.');
      };
      img.onerror = () => toast('That file could not be read as an image.', 'bad');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };
  input.click();
}

function createStampFromDraft() {
  const draft = readStampForm();
  const stamp = {
    id: uid('stamp'),
    name: (String(draft.center || 'Stamp').trim() || 'Stamp') + ' seal',
    dataUrl: stampDataUrl(draft),
    kind: 'made', shape: draft.shape, ink: draft.ink, dateOn: !!draft.date,
    createdAt: new Date().toISOString(),
  };
  addStamp(stamp);
  setStampMode(true);
  render();
  paintStampDraft();
  toast('Stamp saved — click a page in the preview.');
}

function deleteStamp(id) {
  const stamp = stampById(id);
  if (!stamp) return;
  if (!confirm(`Delete "${stamp.name}" and remove it from every document?`)) return;
  ws.stamps = ws.stamps.filter((s) => s.id !== id);
  ws.docs.forEach((d) => { d.stamps = (d.stamps || []).filter((p) => p.stampId !== id); });
  if (ws.activeStampId === id) ws.activeStampId = ws.stamps[0] ? ws.stamps[0].id : '';
  if (!ws.stamps.length) setStampMode(false);
  scheduleSave();
  render();
  toast('Stamp removed.');
}

function setStampMode(on) {
  if (on && !activeStamp()) {
    toast('Create or import a stamp first.', 'bad');
    openDrawer('stamp');
    return;
  }
  stampMode = !!on;
  document.body.classList.toggle('stamping', stampMode);
  if (!stampMode) {
    const ghost = $('#stampGhost');
    if (ghost) ghost.hidden = true;
  }
  const chip = $('#stampChip');
  if (chip) chip.hidden = !stampMode;
  $$('[data-action="stamp-mode-toggle"]').forEach((btn) => {
    if (btn.closest('.stamp-mode-chip')) return;
    if (btn.classList.contains('side-stamp-hero')) {
      const small = btn.querySelector('small');
      if (small) small.textContent = stampMode ? 'Placing — click a page' : 'Click to start stamping';
    } else {
      btn.textContent = stampMode ? 'Done stamping' : 'Place stamp on document';
      btn.classList.toggle('primary', stampMode);
      btn.classList.toggle('ghost', !stampMode);
    }
  });
}

function removeStampPlacement(id) {
  const doc = activeDoc();
  if (!doc) return;
  if (stampSel === id) stampSel = '';
  doc.stamps = (doc.stamps || []).filter((p) => p.id !== id);
  scheduleSave();
  render();
}

function clearStampPlacements() {
  const doc = activeDoc();
  if (!doc || !(doc.stamps || []).length) return;
  stampSel = '';
  doc.stamps = [];
  scheduleSave();
  render();
  toast('All stamps removed from this document.');
}

/* ---------------- moving a placed stamp ---------------- */
let stampSel = '';

function selectedStampPlacement() {
  const doc = activeDoc();
  return doc && stampSel ? (doc.stamps || []).find((p) => p.id === stampSel) : null;
}

function applyStampPlacementStyle(p) {
  $$(`#preview .stamp-mark[data-placement="${p.id}"]`).forEach((m) => {
    m.style.left = p.x + '%';
    m.style.top = p.y + '%';
    m.style.width = p.w + '%';
    m.style.setProperty('--rot', (+p.rot || 0) + 'deg');
  });
}

function paintStampEditBar() {
  const bar = $('#stampEditBar');
  if (!bar) return;
  const p = selectedStampPlacement();
  if (!p) stampSel = '';
  bar.hidden = !p;
  $$('#preview .stamp-mark[data-placement]').forEach((m) => m.classList.toggle('is-picked', !!p && m.dataset.placement === p.id));
  if (!p) return;
  const name = bar.querySelector('.seb-name');
  if (name) name.textContent = (stampById(p.stampId) || {}).name || 'Stamp';
}

function startStampDrag(e) {
  if (parseRoute().view !== 'doc' || stampMode || signMode) return;
  if (e.button !== undefined && e.button !== 0) return;
  const mark = e.target.closest && e.target.closest('#preview .stamp-mark[data-placement]');
  if (!mark) return;
  const doc = activeDoc();
  const placement = doc && (doc.stamps || []).find((p) => p.id === mark.dataset.placement);
  if (!placement) return;
  const slip = mark.closest('.slip');
  if (!slip) return;
  const rect = slip.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  e.preventDefault();
  stampSel = placement.id;
  paintStampEditBar();
  const grabDx = (+placement.x || 50) - ((e.clientX - rect.left) / rect.width) * 100;
  const grabDy = (+placement.y || 50) - ((e.clientY - rect.top) / rect.height) * 100;
  const left = rect.left;
  const top = rect.top;
  const width = rect.width;
  const height = rect.height;
  const startX = e.clientX;
  const startY = e.clientY;
  let moved = false;
  const move = (ev) => {
    if (Math.abs(ev.clientX - startX) > 2 || Math.abs(ev.clientY - startY) > 2) moved = true;
    placement.x = Math.round(clamp(((ev.clientX - left) / width) * 100 + grabDx, 2, 98) * 10) / 10;
    placement.y = Math.round(clamp(((ev.clientY - top) / height) * 100 + grabDy, 1, 99) * 10) / 10;
    applyStampPlacementStyle(placement);
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    document.body.classList.remove('dragging-stamp');
    if (!moved) return;
    const pages = $$('#preview .page-wrap').length || 1;
    const paged = $('#preview .paged');
    const zoom = (previewZoom || 1) * (parseFloat(paged && paged.style.getPropertyValue('--slip-zoom')) || 1);
    const pageH = parseFloat(paged && paged.style.getPropertyValue('--page-h')) || 1123;
    const articlePx = (placement.y / 100) * (height / Math.max(0.1, zoom));
    placement.page = Math.min(pages - 1, Math.max(0, Math.floor(articlePx / pageH)));
    scheduleSave();
    refreshStampPanels();
    paintStampEditBar();
    toast('Stamp moved.');
  };
  document.body.classList.add('dragging-stamp');
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}

function placeStampOnPage(page, clientX, clientY) {
  const doc = activeDoc();
  const stamp = activeStamp();
  if (!doc || !stamp) { setStampMode(false); return; }
  const rect = page.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const pageIndex = Math.max(0, (+page.dataset.page || 1) - 1);
  const shift = parseFloat(page.style.getPropertyValue('--shift')) || 0;
  const slip = page.querySelector('.slip');
  const articleH = (slip && slip.offsetHeight) || page.offsetHeight || 1123;
  const sheet = page.closest('.doc-scale');
  const pageH = parseFloat((sheet && sheet.style.getPropertyValue('--page-h')) || '') || page.offsetHeight || 1123;
  const x = clamp(((clientX - rect.left) / rect.width) * 100, 2, 98);
  const yOnPage = clamp((clientY - rect.top) / rect.height, 0, 1);
  const y = clamp(((shift + yOnPage * pageH) / articleH) * 100, 1, 99);
  const placement = {
    id: uid('stp'),
    stampId: stamp.id,
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    w: 24,
    rot: Math.round((Math.random() * 9 - 4.5) * 10) / 10,
    page: pageIndex,
  };
  doc.stamps = doc.stamps || [];
  doc.stamps.push(placement);
  scheduleSave();
  stampPlacementInPreview(stamp, placement, page);
  refreshStampPanels();
  const wraps = $$('#preview .page-wrap');
  const at = wraps.findIndex((w) => w.contains(page));
  clearTimeout(stampScrollTimer);
  if (at >= 0 && wraps[at + 1]) {
    stampScrollTimer = setTimeout(() => wraps[at + 1].scrollIntoView({ behavior: 'smooth', block: 'center' }), 620);
  } else if (wraps.length > 1) {
    toast('Stamp placed on the last page.');
  }
}

function stampPlacementInPreview(stamp, placement, page) {
  $$('#preview .page .slip').forEach((slip) => {
    let layer = slip.querySelector('.stamp-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'stamp-layer';
      layer.setAttribute('aria-hidden', 'true');
      slip.appendChild(layer);
    }
    const mark = document.createElement('span');
    mark.className = `stamp-mark is-${stamp.shape === 'rect' ? 'rect' : 'round'}` + (slip === page.querySelector('.slip') ? ' stamp-drop' : '');
    mark.dataset.placement = placement.id;
    mark.style.left = placement.x + '%';
    mark.style.top = placement.y + '%';
    mark.style.width = placement.w + '%';
    mark.style.setProperty('--rot', placement.rot + 'deg');
    mark.style.setProperty('--ink', stamp.ink || '#1d4ed8');
    const img = document.createElement('img');
    img.src = stamp.dataUrl;
    img.alt = '';
    img.draggable = false;
    mark.append(img);
    if (stamp.dateOn) {
      const dateEl = document.createElement('b');
      dateEl.className = 'stamp-date';
      dateEl.textContent = stampPrintDate(activeDoc() || {});
      mark.append(dateEl);
    }
    const ripple = document.createElement('i');
    ripple.className = 'stamp-ripple';
    mark.append(ripple);
    layer.append(mark);
  });
}

function refreshStampCounts() {
  const doc = activeDoc();
  if (!doc) return;
  const count = (doc.stamps || []).length;
  $$('[data-stamp-count]').forEach((el) => { el.textContent = String(count); });
}

function refreshStampPanels() {
  const doc = activeDoc();
  if (!doc) return;
  const view = $('.side-view');
  if (view && sideTab === 'stamp') view.innerHTML = sideStamp(doc);
  const host = $('#drawerHost');
  if (host && drawerTab === 'stamp') {
    host.innerHTML = drawerHtml(doc);
    paintStampDraft();
  }
  refreshStampCounts();
}

/* ---------------- stamps drawer ---------------- */
function drawerStamp(doc) {
  const stamps = ws.stamps || [];
  const placed = doc.stamps || [];
  const draft = stampDraftNow();
  return `
    <div class="drawer-card">
      <p class="drawer-h">Stamp library</p>
      <p class="hint">Pick a stamp, then click any page in the preview. Press <b>Esc</b> when you are done.</p>
      <div class="stamp-library">
        ${stamps.map((s) => `
          <div class="stamp-tile ${s.id === ws.activeStampId ? 'is-on' : ''}">
            <button class="st-use" type="button" data-action="stamp-use" data-id="${s.id}" title="Use ${esc(s.name)}">
              <img src="${esc(s.dataUrl)}" alt="" />
              <b>${esc(s.name)}</b>
              <small>${s.id === ws.activeStampId ? 'Selected' : 'Use this stamp'}</small>
            </button>
            <button class="st-del" type="button" data-action="stamp-delete" data-id="${s.id}" title="Delete ${esc(s.name)}">✕</button>
          </div>`).join('') || '<p class="hint">No stamps yet.</p>'}
        <button class="stamp-tile add" type="button" data-action="stamp-import">
          <span class="st-add-ico">${icon('upload')}</span>
          <b>Import an image</b>
          <small>PNG, JPG or WebP</small>
        </button>
      </div>
      <button class="btn ${stampMode ? 'primary' : 'ghost'} block-btn" type="button" data-action="stamp-mode-toggle">${stampMode ? 'Done stamping' : 'Place the selected stamp'}</button>
    </div>
    <div class="drawer-card">
      <p class="drawer-h">Create a stamp</p>
      <div class="stamp-presets" role="group" aria-label="Quick stamp wording">
        ${STAMP_PRESETS.map((p) => `<button type="button" class="stamp-preset" data-action="stamp-preset" data-center="${esc(p.center)}" data-ink="${esc(p.ink)}">${esc(p.center)}</button>`).join('')}
      </div>
      <div class="stamp-maker grid2">
        <label class="field span2"><span>Top text</span><input data-stamp-field="top" value="${esc(draft.top)}" maxlength="40" /></label>
        <label class="field span2"><span>Centre text</span><input data-stamp-field="center" value="${esc(draft.center)}" maxlength="18" /></label>
        <label class="field"><span>Bottom text</span><input data-stamp-field="footer" value="${esc(draft.footer)}" maxlength="30" /></label>
        <label class="field"><span>Ink colour</span>
          <span class="color-row">
            <input type="color" data-stamp-field="ink" value="${esc(draft.ink)}" />
            <input data-stamp-field="ink" value="${esc(draft.ink)}" />
          </span>
        </label>
        <label class="field"><span>Shape</span>
          <select data-stamp-field="shape">
            <option value="round" ${draft.shape === 'round' ? 'selected' : ''}>Round seal</option>
            <option value="rect" ${draft.shape === 'rect' ? 'selected' : ''}>Rectangular</option>
          </select>
        </label>
        <label class="check stamp-date-check"><input type="checkbox" data-stamp-field="date" ${draft.date ? 'checked' : ''} /> <span>Print today's date</span></label>
      </div>
      <canvas id="stampCanvas" class="stamp-canvas" aria-label="Stamp preview"></canvas>
      <button class="btn primary block-btn" type="button" data-action="stamp-create">Save this stamp</button>
    </div>
    <div class="drawer-card">
      <p class="drawer-h">Placed on this document · <b data-stamp-count>${placed.length}</b></p>
      ${placed.length ? `
        <div class="drawer-list stamp-placed-list">
          ${placed.map((p) => `<div class="drawer-row">
            <span class="dr-ico">${icon('stamp')}</span>
            <span class="dr-copy"><b>${esc((stampById(p.stampId) || {}).name || 'Stamp')}</b><small>Page ${p.page + 1}</small></span>
            <button class="drop" type="button" data-action="stamp-remove" data-id="${p.id}" title="Remove stamp">✕</button>
          </div>`).join('')}
        </div>
        <button class="btn ghost block-btn" type="button" data-action="stamp-clear">Remove all stamps</button>` : '<p class="hint">No stamps placed yet.</p>'}
    </div>`;
}

function openDrawer(tab) {
  clearTimeout(drawerCloseTimer);
  drawerTab = DRAWER_TABS[tab] ? tab : 'people';
  const host = $('#drawerHost');
  const doc = activeDoc();
  if (host && doc) {
    host.innerHTML = drawerHtml(doc);
    if (drawerTab === 'stamp') paintStampDraft();
  }
}

function closeDrawer() {
  drawerTab = '';
  const host = $('#drawerHost');
  if (!host) return;
  clearTimeout(drawerCloseTimer);
  const panel = host.querySelector('.doc-drawer');
  if (!panel) { host.innerHTML = ''; return; }
  panel.classList.add('is-closing');
  const scrim = host.querySelector('.drawer-scrim');
  if (scrim) scrim.classList.add('is-closing');
  drawerCloseTimer = setTimeout(() => { if (!drawerTab) host.innerHTML = ''; }, 210);
}

function filterDrawerDocs(q) {
  const query = String(q || '').trim().toLowerCase();
  $$('#drawerDocList .drawer-row').forEach((row) => {
    row.hidden = !!query && !(row.dataset.hay || '').includes(query);
  });
}

function rowHtml(which, index, row) {
  return `<div class="row-item">
    <input data-row="${which}" data-idx="${index}" data-k="label" value="${esc(row.label)}" placeholder="Head name" />
    <input data-row="${which}" data-idx="${index}" data-k="amount" inputmode="decimal" value="${esc(row.amount)}" placeholder="0.00" />
    <button class="drop" data-action="del-row" data-row="${which}" data-idx="${index}" title="Remove head">✕</button>
  </div>`;
}

function marksheetEditor(doc) {
  const t = marksTotals(doc);
  return `
    <h3>Subject marks <span class="sum"><b data-sum="marks">${t.got}</b> / ${t.max || '—'} · <b data-sum="pct">${t.pct.toFixed(2)}%</b></span></h3>
    <div class="rows">
      ${(doc.rows || []).map((r, i) => `<div class="row-item ms-row">
        <input data-row="subjects" data-idx="${i}" data-k="subject" value="${esc(r.subject)}" placeholder="Subject" />
        <input data-row="subjects" data-idx="${i}" data-k="max" inputmode="numeric" value="${esc(r.max)}" placeholder="Max" />
        <input data-row="subjects" data-idx="${i}" data-k="obtained" inputmode="numeric" value="${esc(r.obtained)}" placeholder="Got" />
        <input data-row="subjects" data-idx="${i}" data-k="grade" value="${esc(r.grade)}" placeholder="—" />
        <button class="drop" data-action="del-row" data-row="subjects" data-idx="${i}" title="Remove subject">✕</button>
      </div>`).join('')}
    </div>
    <div class="row-btns">
      <button class="btn mini" data-action="add-row" data-row="subjects">+ Add subject</button>
      <button class="btn mini" data-action="auto-grade">Auto-fill grades</button>
    </div>
    <div class="totals">
      <div><span>Total marks</span><span data-sum="marksTot">${t.got} / ${t.max}</span></div>
      <div><span>Percentage</span><span data-sum="pctTot">${t.pct.toFixed(2)}%</span></div>
      <div class="net"><span>Result</span><span data-sum="result" class="${t.pass ? 'pass' : 'fail'}">${t.pass ? 'PASS' : 'FAIL'}</span></div>
    </div>
    <label class="field"><span>Remarks (optional)</span>
      <textarea rows="2" data-path="doc.body" placeholder="Remarks printed below the marks table">${esc(doc.body || '')}</textarea>
    </label>`;
}

function documentTextEditor(doc) {
  const tokens = tokenList(doc);
  return `
    <h3>Text of the ${typeDef(doc.type).layout === 'letter' ? 'letter' : 'document'}</h3>
    <label class="field"><span>Title / subject</span>
      <input data-path="doc.subject" value="${esc(doc.subject)}" placeholder="${esc(typeDef(doc.type).label)}" />
    </label>
    <div class="field"><span>Body</span>
      <div class="fmt-bar" role="group" aria-label="Text formatting">
        <button class="btn mini ghost" type="button" data-action="fmt-bold" title="Bold"><b>B</b></button>
        <button class="btn mini ghost" type="button" data-action="fmt-italic" title="Italic"><i>I</i></button>
        <button class="btn mini ghost" type="button" data-action="fmt-underline" title="Underline"><u>U</u></button>
        <button class="btn mini ghost" type="button" data-action="fmt-bullets" title="Bulleted list">• List</button>
        <button class="btn mini ghost" type="button" data-action="fmt-numbered" title="Numbered list">1. List</button>
      </div>
      <textarea rows="12" data-path="doc.body" data-cursor="1" spellcheck="true">${esc(doc.body || '')}</textarea>
    </div>
    <p class="hint">Formatting: <b>**bold**</b>, <i>*italic*</i>, <u>__underline__</u>, and lines starting with <b>- </b> or <b>1. </b> become lists.</p>
    <details class="tokens">
      <summary>Insert a field value</summary>
      <div class="token-chips">
        ${tokens.map((k) => `<button class="chip" data-insert="{{${k}}}">{{${k}}}</button>`).join('')}
      </div>
    </details>`;
}

function fieldEditor(doc) {
  const t = typeDef(doc.type);
  const fields = t.fields || [];
  if (!fields.length) return '';
  return `<div class="grid2">
    ${fields.map((f) => {
      const value = doc.fields[f.k] ?? '';
      if (f.type === 'select') {
        return `<label class="field"><span>${esc(f.label)}</span>
          <select data-path="doc.fields.${f.k}" data-rerender="1">
            ${(f.options || []).map((o) => `<option ${o === value ? 'selected' : ''}>${esc(o)}</option>`).join('')}
          </select>
        </label>`;
      }
      const type = f.type === 'date' ? 'date' : f.type === 'number' ? 'number' : 'text';
      const attrs = f.readonly ? 'readonly' : '';
      return `<label class="field"><span>${esc(f.label)}</span>
        <input type="${type}" ${attrs} data-path="doc.fields.${f.k}" ${type === 'number' ? 'data-num="1"' : ''} value="${esc(value)}" placeholder="${esc(f.ph || '')}" />
      </label>`;
    }).join('')}
  </div>`;
}

function annexureEditor(doc) {
  const list = doc.annexures || [];
  return `
  <details class="tokens">
    <summary>Attachments (${list.length})</summary>
    <div class="anx-grid">
      ${list.map((a, i) => `<figure class="anx-item">
        <img src="${esc(a.dataUrl)}" alt="" />
        <figcaption>${esc(a.caption || 'Annexure ' + (i + 1))}
          <button class="drop" data-action="del-annex" data-id="${a.id}" title="Remove">✕</button>
        </figcaption>
      </figure>`).join('') || '<p class="hint">Scanned pages attached here print after the document.</p>'}
    </div>
    <label class="btn ghost block-btn" for="anxInput">+ Attach a scan or photo</label>
    <input type="file" id="anxInput" accept="image/*" hidden />
  </details>`;
}

function applyBodyFormat(action) {
  const ta = $('textarea[data-path="doc.body"]');
  const doc = activeDoc();
  if (!ta || !doc) return;
  const value = ta.value;
  const start = ta.selectionStart ?? value.length;
  const end = ta.selectionEnd ?? value.length;
  const selected = value.slice(start, end);
  let next = value;
  let caret = end;
  const wrap = (mark) => {
    if (selected) {
      next = value.slice(0, start) + mark + selected + mark + value.slice(end);
      caret = start + mark.length + selected.length + mark.length;
    } else {
      next = value.slice(0, start) + mark + mark + value.slice(end);
      caret = start + mark.length;
    }
  };
  if (action === 'fmt-bold') wrap('**');
  else if (action === 'fmt-italic') wrap('*');
  else if (action === 'fmt-underline') wrap('__');
  else if (action === 'fmt-bullets' || action === 'fmt-numbered') {
    const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const lineEnd = selected ? end : (value.indexOf('\n', end) === -1 ? value.length : value.indexOf('\n', end));
    const lines = value.slice(lineStart, lineEnd).split('\n');
    const formatted = lines.map((line, i) => {
      const bare = line.replace(/^(\s*)([-•]|\d+[.)])\s+/, '$1');
      return action === 'fmt-bullets' ? `- ${bare}` : `${i + 1}. ${bare}`;
    }).join('\n');
    next = value.slice(0, lineStart) + formatted + value.slice(lineEnd);
    caret = lineStart + formatted.length;
  }
  ta.value = next;
  doc.body = next;
  doc.updatedAt = new Date().toISOString();
  scheduleSave();
  refreshPreview();
  ta.focus();
  ta.setSelectionRange(caret, caret);
}

function metadataEditor(doc) {
  return `
  <details class="tokens">
    <summary>Document properties</summary>
    <div class="grid2">
      <label class="field"><span>Title (PDF metadata)</span><input data-path="doc.meta.title" value="${esc((doc.meta || {}).title || '')}" placeholder="${esc(docMeta(ws, doc).title)}" /></label>
      <label class="field"><span>Author</span><input data-path="doc.meta.author" value="${esc((doc.meta || {}).author || '')}" placeholder="${esc(ws.brand.name)}" /></label>
      <label class="field"><span>Subject</span><input data-path="doc.meta.subject" value="${esc((doc.meta || {}).subject || '')}" placeholder="${esc(typeDef(doc.type).label)}" /></label>
      <label class="field"><span>Keywords</span><input data-path="doc.meta.keywords" value="${esc((doc.meta || {}).keywords || '')}" placeholder="payslip, 2026, ahmedabad" /></label>
    </div>
    <p class="hint">Browsers write the page title into the PDF's Title field, so that is what gets embedded on print. The title, author, subject and keywords are also saved in the manifest inside every ZIP export. (EXIF is an image format — for JPEG scans this app writes real EXIF; PDFs use these document properties instead.)</p>
    <p class="hint">The paper finish is chosen in the Download dialog and stays with this document${doc.effect ? ` — currently <b>${esc((effectById(doc.effect) || {}).label || '')}</b>` : ''}.</p>
  </details>`;
}

/* ---------------- paged sheets ---------------- */
/* every sheet is laid out on A4 geometry; the paper only changes the final zoom */
const SHEET_W = 794;
const MM_TO_PX = 96 / 25.4;

function pageGeometry(paperKey) {
  const p = PAPERS[paperKey] || PAPERS.a4;
  return { pageH: Math.round(SHEET_W * (p.mm[1] / p.mm[0])), zoom: p.zoom, label: p.label };
}

/* one measured render, then clone the sheet into paper-height windows */
function buildPagedSheet(doc, paper, flat, workspace) {
  const { pageH, zoom } = pageGeometry(paper || docPaper(doc));
  const source = workspace
    ? {
      ...ws,
      ...workspace,
      brand: workspace.brand || ws.brand,
      team: Array.isArray(workspace.team) ? workspace.team : ws.team,
      stamps: Array.isArray(workspace.stamps) ? workspace.stamps : (ws.stamps || []),
    }
    : ws;
  const stage = document.createElement('div');
  stage.className = 'export-stage';
  stage.setAttribute('aria-hidden', 'true');
  stage.innerHTML = renderDocument(source, { ...doc, paper: paper || docPaper(doc) });
  document.body.appendChild(stage);
  const slip = stage.querySelector('.slip');
  if (!slip) { stage.remove(); return null; }
  slip.classList.add('export-flat');
  /* stamps are absolute overlays: they must not lengthen the paginated sheet */
  const stampLayerEl = slip.querySelector('.stamp-layer');
  if (stampLayerEl) stampLayerEl.style.display = 'none';
  const top = slip.getBoundingClientRect().top;
  const total = Math.max(slip.scrollHeight, Math.round(slip.getBoundingClientRect().height));
  /* every block edge can end a page; long paragraphs add their line boxes so
     a break lands between lines, never through the middle of one */
  const edgeSet = new Set();
  const headingBottoms = new Set();
  const headingTops = [];
  slip.querySelectorAll('p, tr, li, h1, h2, h3, h4, .kv, .sig, .seal, .lh, .doc-meta, .totals, .ms-table, .cert-body > *, .l-body > *').forEach((n) => {
    const r = n.getBoundingClientRect();
    const bottom = Math.round(r.bottom - top);
    if (bottom > 24) edgeSet.add(bottom);
    if (/^H[1-4]$/.test(n.tagName)) {
      headingBottoms.add(bottom);
      headingTops.push(Math.round(r.top - top));
    }
    if ((n.tagName === 'P' || n.tagName === 'LI') && r.height > 34) {
      const range = document.createRange();
      range.selectNodeContents(n);
      Array.from(range.getClientRects()).forEach((box) => {
        if (box.height < 2 || box.width < 1) return;
        const b = Math.round(box.bottom - top);
        if (b > 24) edgeSet.add(b);
      });
    }
  });
  const edges = Array.from(edgeSet).sort((a, b) => a - b);
  const breaks = [0];
  let start = 0;
  while (start + pageH < total - 8 && breaks.length < 40) {
    const limit = start + pageH;
    const candidates = edges.filter((e) => e > start + pageH * 0.45 && e <= limit + 1);
    let next = candidates.length ? Math.max(...candidates) : limit;
    /* never leave a heading alone at the foot of a page */
    if (headingBottoms.has(next)) {
      const before = headingTops.filter((v) => v > start + pageH * 0.2 && v < next);
      if (before.length) next = Math.max(...before);
    }
    if (next <= start) next = limit;
    breaks.push(Math.min(next, total));
    start = next;
  }
  if (stampLayerEl) stampLayerEl.style.removeProperty('display');

  const sheet = document.createElement('div');
  sheet.className = 'doc-scale paged';
  sheet.dataset.pages = String(breaks.length);
  sheet.style.setProperty('--page-h', pageH + 'px');
  sheet.style.setProperty('--slip-zoom', flat ? '1' : String(zoom));

  breaks.forEach((shift, i) => {
    const wrap = document.createElement('div');
    wrap.className = 'page-wrap';
    const page = document.createElement('div');
    page.className = 'page';
    page.dataset.page = String(i + 1);
    page.style.setProperty('--shift', shift + 'px');
    const win = document.createElement('div');
    win.className = 'page-window';
    win.appendChild(slip.cloneNode(true));
    page.appendChild(win);
    const cap = document.createElement('span');
    cap.className = 'page-no';
    cap.textContent = `Page ${i + 1} / ${breaks.length}`;
    wrap.appendChild(page);
    wrap.appendChild(cap);
    sheet.appendChild(wrap);
  });

  stage.remove();
  return { el: sheet, count: breaks.length, pageH };
}

/* ---------------- preview zoom ---------------- */
const ZOOM_MIN = 0.4;
const ZOOM_MAX = 2.5;
let previewZoom = 1;
let previewZoomTouched = false;

function applyPreviewZoom() {
  const paged = $('#preview .paged');
  if (paged) paged.style.zoom = String(previewZoom);
  const label = $('#zoomValue');
  if (label) label.textContent = Math.round(previewZoom * 100) + '%';
}

function setPreviewZoom(z, touched = true) {
  previewZoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));
  if (touched) previewZoomTouched = true;
  applyPreviewZoom();
}

function stepPreviewZoom(delta) { setPreviewZoom(previewZoom + delta); }

function fitPreviewZoom() {
  const wrap = $('#preview');
  const paged = $('#preview .paged');
  if (!wrap || !paged) return;
  const base = parseFloat(paged.style.getPropertyValue('--slip-zoom')) || 1;
  const avail = wrap.clientWidth - 36;
  if (avail < 120) return;
  setPreviewZoom(avail / (SHEET_W * base), false);
}

function resetPreviewZoom() {
  previewZoomTouched = false;
  fitPreviewZoom();
}

/* ---------------- preview ---------------- */
let previewTimer = 0;
function schedulePreview(delay = 70) {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => { previewTimer = 0; refreshPreview(); }, delay);
}

function refreshPreview() {
  const holder = $('#preview');
  const doc = activeDoc();
  if (!holder || !doc) return;
  const scroll = holder.scrollTop;
  const built = buildPagedSheet(doc);
  if (built) holder.replaceChildren(built.el);
  holder.scrollTop = scroll;
  const chip = $('#previewPageCount');
  if (chip && built) chip.textContent = `${built.count} page${built.count === 1 ? '' : 's'}`;
  if (previewZoomTouched) applyPreviewZoom(); else fitPreviewZoom();
  refreshIssues();
  paintStampEditBar();
}

/* the branding page carries a live letterhead preview */
function refreshBrandPreview() {
  const holder = $('.brand-preview');
  if (!holder) return;
  const sample = ws.docs[0] || makeDoc('employmentCertificate', (ws.team[0] || {}).id);
  holder.innerHTML = renderDocument(ws, sample);
}

let searchTimer = null;
function liveDocSearch(value) {
  filterState.q = value;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    const caret = value.length;
    render();
    const input = $('#docSearch');
    if (input) { input.focus(); input.setSelectionRange(caret, caret); }
  }, 220);
}

function refreshSums() {
  const doc = activeDoc();
  if (!doc) return;
  if (doc.type === 'payslip') {
    const t = payTotals(doc);
    const set = (k, v) => { const el = $(`[data-sum="${k}"]`); if (el) el.textContent = v; };
    set('earn', fmt(t.earnings));
    set('ded', fmt(t.deductions));
    set('gross', '₹ ' + fmt(t.earnings));
    set('dedTotal', '₹ ' + fmt(t.deductions));
    set('net', '₹ ' + fmt(t.net));
  }
  if (doc.type === 'marksheet') {
    const t = marksTotals(doc);
    const set = (k, v, cls) => { const el = $(`[data-sum="${k}"]`); if (el) { el.textContent = v; if (cls) el.className = cls; } };
    set('marks', t.got);
    set('pct', t.pct.toFixed(2) + '%');
    set('marksTot', `${t.got} / ${t.max}`);
    set('pctTot', t.pct.toFixed(2) + '%');
    set('result', t.pass ? 'PASS' : 'FAIL', t.pass ? 'pass' : 'fail');
  }
}

function refreshIssues() {
  const doc = activeDoc();
  const holder = $('#issueList');
  if (!doc || !holder) return;
  const issues = docIssues(ws, doc);
  holder.innerHTML = issues.length
    ? `<ul class="issues">${issues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`
    : `<p class="issues-ok">✓ No problems found. This document is ready to print.</p>`;
}

/* ============================================================
   Input handling
   ============================================================ */
function rootForPath(path) {
  const [head] = path.split('.');
  if (head === 'doc') return activeDoc();
  if (head === 'brand') return ws.brand;
  if (head === 'prefs') return ws.prefs;
  if (head === 'team') {
    const id = path.split('.')[1];
    return ws.team.find((p) => p.id === id) || null;
  }
  return null;
}

function setByPath(path, value) {
  const parts = path.split('.');
  const root = rootForPath(path);
  if (!root) return;
  const rel = parts.slice(root === ws.brand ? 1 : root === ws.prefs ? 1 : root === activeDoc() ? 1 : 2);
  let obj = root;
  for (let i = 0; i < rel.length - 1; i++) {
    if (obj[rel[i]] === undefined || obj[rel[i]] === null) obj[rel[i]] = {};
    obj = obj[rel[i]];
  }
  obj[rel[rel.length - 1]] = value;
  if (root === activeDoc()) root.updatedAt = new Date().toISOString();
}

function getByPath(path) {
  const root = rootForPath(path);
  if (!root) return '';
  const [head, ...rest] = path.split('.');
  const rel = head === 'team' ? rest.slice(1) : rest;
  return rel.reduce((acc, k) => (acc == null ? '' : acc[k]), root);
}

function onAppInput(e) {
  const el = e.target;
  if (!el.dataset) return;
  if (isReadOnly()) return;

  if (window.GuideUI && window.GuideUI.onInput(el)) return;

  if (el.dataset.stampField) { onStampFieldInput(el); return; }

  if (el.dataset.formValue) {
    const doc = activeDoc();
    if (!doc || !doc.form) return;
    recordHistory('form:' + el.dataset.formValue);
    doc.form.values[el.dataset.formValue] = el.type === 'checkbox' ? (el.checked ? 'yes' : '') : el.value;
    scheduleSave();
    return;
  }

  if (el.dataset.path) {
    const isNum = el.dataset.num === '1' || el.type === 'number';
    const value = isNum ? num(el.value) : el.value;
    const path = el.dataset.path;
    if (path.startsWith('doc.')) recordHistory(path, path);
    setByPath(path, value);
    if (path.startsWith('brand.')) {
      document.documentElement.style.setProperty('--doc-accent', ws.brand.accent || '#14315c');
    }
    scheduleSave();
    if (el.dataset.rerender === '1') { setTimeout(render, 0); return; }
    schedulePreview();
    refreshSums();
    refreshBrandPreview();
    return;
  }

  if (el.dataset.row) {
    const doc = activeDoc();
    if (!doc) return;
    const arr = el.dataset.row === 'subjects' ? doc.rows : doc[el.dataset.row];
    const row = arr && arr[+el.dataset.idx];
    if (!row) return;
    const k = el.dataset.k;
    recordHistory('row:' + el.dataset.row + ':' + el.dataset.idx + ':' + k);
    row[k] = ['amount', 'max', 'obtained'].includes(k) ? num(el.value) : el.value;
    scheduleSave();
    schedulePreview();
    refreshSums();
  }
}

function onAppChange(e) {
  const el = e.target;

  if (el.id === 'userRegionSelect' && window.QDCountry) { QDCountry.set(el.value); return; }
  if (el.id === 'targetRegionSelect' && window.QDCountry) { QDCountry.setTarget(el.value); return; }

  if (isReadOnly()) {
    const editing = el.id === 'tplSelect' || el.id === 'modeSelect' || el.id === 'anxInput' || el.id === 'exQuality' || el.id === 'prMargins'
      || (el.dataset && (el.dataset.formTitle || el.dataset.formLabel || el.dataset.formType || el.dataset.path || el.dataset.stampField || el.dataset.formValue));
    if (editing) return;
  }

  if (window.GuideUI && window.GuideUI.onChange(el)) return;

  if (el.dataset && el.dataset.stampField) { onStampFieldInput(el); return; }

  if (el.id === 'bulkType') {
    bulkState.type = DOC_TYPES[el.value] ? el.value : 'experience';
    paintBulkModal();
    return;
  }

  if (el.id === 'bulkFile' && el.files && el.files[0]) {
    const file = el.files[0];
    const reader = new FileReader();
    reader.onload = () => {
      const rows = parseCsv(String(reader.result || ''));
      if (rows.length < 2) {
        toast('That file has no data rows. The first line should be the column headers.', 'bad');
        return;
      }
      bulkState = {
        headers: rows[0].map((h) => String(h).trim()),
        rows: rows.slice(1).filter((r) => r.some((c) => String(c).trim())),
        fileName: file.name || 'Spreadsheet',
        type: bulkState.type,
      };
      paintBulkModal();
    };
    reader.readAsText(file);
    return;
  }

  if (el.dataset.formTitle) {
    const doc = activeDoc();
    if (doc && doc.form) {
      doc.form.title = String(el.value || '').trim().slice(0, 120) || 'Fillable form';
      scheduleSave();
    }
    return;
  }

  if (el.dataset.formLabel) {
    const doc = activeDoc();
    const field = doc && doc.form && doc.form.fields.find((f) => f.id === el.dataset.formLabel);
    if (field) {
      field.label = String(el.value || '').trim().slice(0, 120) || 'Field';
      scheduleSave();
      render();
    }
    return;
  }

  if (el.dataset.formType) {
    const doc = activeDoc();
    const field = doc && doc.form && doc.form.fields.find((f) => f.id === el.dataset.formType);
    if (field) {
      field.type = FORM_TYPES.some(([v]) => v === el.value) ? el.value : 'text';
      scheduleSave();
      render();
    }
    return;
  }

  if (el.id === 'tplSelect') {
    // template choice lives on the document
    const doc = activeDoc();
    if (doc) { doc.template = el.value; scheduleSave(); refreshPreview(); }
    return;
  }

  if (el.id === 'exPaper') { exportPaper = PAPERS[el.value] ? el.value : 'a4'; refreshExportPreview(); return; }
  if (el.id === 'exQuality') {
    exportQuality = el.value === 'high' ? 'high' : 'standard';
    ws.prefs.output = { ...(ws.prefs.output || {}), quality: exportQuality };
    scheduleSave();
    refreshExportPreview();
    return;
  }
  if (el.id === 'prPaper') { printPaper = PAPERS[el.value] ? el.value : 'a4'; refreshPrintPreview(); return; }
  if (el.id === 'prMargins') {
    printMargins = PRINT_MARGINS[el.value] ? el.value : 'normal';
    ws.prefs.output = { ...(ws.prefs.output || {}), margins: printMargins };
    scheduleSave();
    refreshPrintPreview();
    return;
  }
  if (el.id === 'docSearch') { filterState.q = el.value; return; }
  if (el.id === 'docTypeFilter') { filterState.type = el.value; render(); return; }
  if (el.id === 'docEmpFilter') { filterState.emp = el.value; render(); return; }
  if (el.id === 'modeSelect') { ws.mode = el.value; scheduleSave(); updateChrome(); render(); return; }

  if (el.id === 'anxInput' && el.files && el.files[0]) {
    const doc = activeDoc();
    if (!doc) return;
    const reader = new FileReader();
    reader.onload = () => {
      doc.annexures = doc.annexures || [];
      doc.annexures.push({ id: uid('anx'), dataUrl: String(reader.result), caption: '' });
      scheduleSave();
      render();
    };
    reader.readAsDataURL(el.files[0]);
    return;
  }

  if (el.dataset.path === 'doc.employeeId') {
    const doc = activeDoc();
    if (doc) {
      doc.employeeId = el.value;
      scheduleSave();
      render();
    }
    return;
  }

  if (el.dataset.path === 'doc.period') {
    const doc = activeDoc();
    if (doc) {
      const prevIn = num(doc.days.inMonth);
      doc.period = el.value;
      const dim = daysInMonth(doc.period);
      if (num(doc.days.paid) === prevIn) doc.days.paid = dim;
      if (num(doc.days.worked) === prevIn) doc.days.worked = dim;
      doc.days.inMonth = dim;
      scheduleSave();
      render();
    }
    return;
  }

  if (el.dataset.select) return;
}

/* ---------------- buttons ---------------- */
function onAppClick(e) {
  const popupLink = e.target.closest('[data-popup]');
  if (popupLink) {
    e.preventDefault();
    if (document.querySelector('.onboard-modal')) {
      try { localStorage.setItem(ONBOARD_KEY, new Date().toISOString()); } catch (err) { /* ignore */ }
    }
    openPanel(popupLink.dataset.popup);
    return;
  }

  if (signMode && e.target.closest('#preview .page')) {
    e.preventDefault();
    placeSignatureField(e.target.closest('#preview .page'), e.clientX, e.clientY);
    return;
  }
  if (stampMode && e.target.closest('#preview .page')) {
    e.preventDefault();
    placeStampOnPage(e.target.closest('#preview .page'), e.clientX, e.clientY);
    return;
  }
  if (stampSel && e.target.closest('#preview') && !e.target.closest('.stamp-mark')) {
    stampSel = '';
    paintStampEditBar();
  }

  const pick = e.target.closest('[data-fx-pick]');
  if (pick) {
    if (isReadOnly()) return;
    exportEffect = pick.dataset.fxPick;
    exportDocs.forEach((d) => {
      d.effect = exportEffect;
      d.updatedAt = new Date().toISOString();
    });
    scheduleSave();
    refreshExportPreview();
    refreshPreview();
    return;
  }

  const el = e.target.closest('[data-action], [data-open], [data-insert]');
  if (!el) return;
  const action = el.dataset.action;

  if (isReadOnly() && action) {
    const mutating = /^(add-|apply-|assign-|auto-grade$|autofill-|batch-edit-apply$|batch-payslips$|bulk-create$|bulk-delete$|bulk-reset$|clear-image$|copy-prev$|del-|dup-doc$|fmt-|form-add-field$|form-disable$|form-enable$|form-remove-field$|form-toggle-required$|guide-create$|load-session$|new-doc$|note-delete$|notes-add$|pack-delete$|pack-form-toggle$|pack-next$|pack-toggle$|qr-toggle$|redo$|reset-workspace$|save-session$|set-doc-style$|set-template$|share-create$|share-doc$|share-revoke-doc$|share-revoke-owner$|sign-field-clear$|sign-field-remove$|sign-field-request$|sign-pad-save$|stamp-clear$|stamp-create$|stamp-delete$|stamp-import$|stamp-preset$|stamp-remove$|stamp-sel-|stamp-use$|suggest-ref$|undo$|upload-image$)/;
    if (mutating.test(action)) {
      if (window.toast) window.toast('This workspace is view only.', 'bad');
      return;
    }
  }

  if (action && window.GuideUI && window.GuideUI.onAction(action, el)) return;
  if (action && /^fmt-(bold|italic|underline|bullets|numbered)$/.test(action)) { applyBodyFormat(action); return; }

  if (el.dataset.open) { location.hash = '#/doc/' + el.dataset.open; return; }

  // a click inside the dialog must not close it via the backdrop
  if (action === 'close-modal' && el.classList.contains('modal-backdrop') && e.target !== el) return;

  if (el.dataset.insert !== undefined) {
    if (isReadOnly()) return;
    const ta = $('textarea[data-path="doc.body"]');
    if (ta) {
      const token = el.dataset.insert;
      const start = ta.selectionStart ?? ta.value.length;
      const end = ta.selectionEnd ?? ta.value.length;
      ta.value = ta.value.slice(0, start) + token + ta.value.slice(end);
      ta.focus();
      ta.setSelectionRange(start + token.length, start + token.length);
      const doc = activeDoc();
      if (doc) doc.body = ta.value;
      scheduleSave();
      refreshPreview();
    }
    return;
  }

  if (action === 'new-doc') { location.hash = '#/new/' + el.dataset.type; return; }
  if (action === 'autofill-doc') { autofillDoc(activeDoc()); return; }
  if (action === 'bulk-csv') { location.hash = '#/bulk'; return; }
  if (action === 'bulk-create') { createBulkDocs(el); return; }
  if (action === 'bulk-reset') { bulkState = { headers: [], rows: [], fileName: '', type: bulkState.type || 'experience' }; paintBulkModal(); return; }
  if (action === 'bulk-template') {
    downloadBlob(new Blob([bulkTemplateCsv()], { type: 'text/csv;charset=utf-8' }), 'quickdoc-bulk-template.csv');
    toast('Template downloaded — fill one row per person.');
    return;
  }
  if (action === 'form-enable') { enableDocForm(activeDoc()); return; }
  if (action === 'form-disable') {
    const d = activeDoc();
    if (!d) return;
    if (!confirm('Remove the fillable fields from this document? The fields and answers are deleted.')) return;
    d.form = null;
    scheduleSave();
    render();
    return;
  }
  if (action === 'form-add-field') { addFormField(); return; }
  if (action === 'form-remove-field') {
    const d = activeDoc();
    if (!d || !d.form) return;
    d.form.fields = d.form.fields.filter((f) => f.id !== el.dataset.id);
    delete d.form.values[el.dataset.id];
    scheduleSave();
    render();
    return;
  }
  if (action === 'form-toggle-required') {
    const d = activeDoc();
    if (!d || !d.form) return;
    const field = d.form.fields.find((f) => f.id === el.dataset.id);
    if (field) { field.required = !field.required; scheduleSave(); render(); }
    return;
  }
  if (action === 'form-export') { exportFillableForm(activeDoc()); return; }
  if (action === 'clear-doc-filters') {
    filterState = { q: '', type: 'all', emp: 'all' };
    render();
    return;
  }
  if (action === 'svc-group') {
    serviceFilter = el.dataset.group || 'all';
    $$('#svcFilterBar .svc-chip').forEach((chip) => {
      const on = chip === el;
      chip.classList.toggle('on', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    filterServices(undefined, serviceFilter);
    return;
  }
  if (action === 'svc-more') {
    const group = el.closest('.group');
    if (group) group.classList.add('svc-open');
    return;
  }
  if (action === 'svc-reset') {
    const input = $('#svcSearch');
    if (input) input.value = '';
    serviceFilter = 'all';
    $$('#svcFilterBar .svc-chip').forEach((chip) => {
      const on = chip.dataset.group === 'all';
      chip.classList.toggle('on', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    filterServices('');
    return;
  }
  if (action === 'svc-query') {
    const input = $('#svcSearch');
    if (input) input.value = el.dataset.q || '';
    filterServices(el.dataset.q || '');
    if (input) input.focus();
    return;
  }
  if (action === 'new-menu') {
    /* the landing page has no document editor yet: send people to the catalogue */
    if (parseRoute().view === 'home') { location.hash = '#/services'; return; }
    closeDrawer();
    openNewMenu();
    return;
  }
  if (action === 'batch-payslips') { openBatchModal(); return; }
  if (action === 'rail-collapse') { toggleRail(); return; }
  if (action === 'rail-group') { toggleRailGroup(el); return; }
  if (action === 'drawer') { openDrawer(el.dataset.tab); return; }
  if (action === 'drawer-close') { closeDrawer(); return; }
  if (action === 'side-tab') {
    const tab = el.dataset.tab;
    sideTab = SIDE_TABS.some(([key]) => key === tab) ? tab : 'form';
    const doc = activeDoc();
    const layout = $('.layout');
    const bar = $('.layout > .sidebar');
    const editor = $('.layout > .editor');
    const formView = sideTab === 'form';
    if (doc && bar && layout && editor) {
      bar.innerHTML = sidebarHtml(doc);
      bar.hidden = formView;
      editor.hidden = !formView;
      layout.dataset.panel = formView ? 'form' : 'side';
      $$('.side-rail .side-tab').forEach((btn) => {
        const on = btn.dataset.tab === sideTab;
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      refreshIssues();
    } else {
      render();
    }
    return;
  }
  if (action === 'jump-preview') {
    const preview = $('.preview-wrap');
    if (preview) preview.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (action === 'ed-collapse') {
    const card = el.closest('.ed-card');
    if (!card) return;
    const key = card.dataset.card || '';
    const next = !card.classList.contains('collapsed');
    card.classList.toggle('collapsed', next);
    el.setAttribute('aria-expanded', next ? 'false' : 'true');
    if (key) {
      if (next) collapsedCards.add(key); else collapsedCards.delete(key);
    }
    return;
  }
  if (action === 'stamp-use') { useStamp(el.dataset.id); return; }
  if (action === 'stamp-import') { importStampImage(); return; }
  if (action === 'stamp-create') { createStampFromDraft(); return; }
  if (action === 'stamp-delete') { deleteStamp(el.dataset.id); return; }
  if (action === 'stamp-mode-toggle') { setStampMode(!stampMode); return; }
  if (action === 'sign-toggle') { setSignMode(!signMode); return; }
  if (action === 'stamp-remove') { removeStampPlacement(el.dataset.id); return; }
  if (action === 'stamp-preset') {
    const center = el.dataset.center || 'APPROVED';
    const ink = el.dataset.ink || '#1d4ed8';
    stampDraft = { ...stampDraftNow(), center, ink };
    const form = $('.stamp-maker');
    if (form) {
      const c = form.querySelector('[data-stamp-field="center"]');
      if (c) c.value = center;
      $$('[data-stamp-field="ink"]', form).forEach((i) => { i.value = ink; });
    }
    paintStampDraft();
    return;
  }
  if (action === 'stamp-sel-size') {
    const p = selectedStampPlacement();
    if (!p) return;
    p.w = clamp(+(p.w || 24) + (el.dataset.dir === '1' ? 4 : -4), 6, 80);
    applyStampPlacementStyle(p);
    scheduleSave();
    return;
  }
  if (action === 'stamp-sel-rotate') {
    const p = selectedStampPlacement();
    if (!p) return;
    p.rot = Math.round(clamp((+p.rot || 0) + (el.dataset.dir === '1' ? 5 : -5), -180, 180));
    applyStampPlacementStyle(p);
    scheduleSave();
    return;
  }
  if (action === 'stamp-sel-remove') {
    const p = selectedStampPlacement();
    if (!p) return;
    stampSel = '';
    removeStampPlacement(p.id);
    return;
  }
  if (action === 'stamp-clear') {
    if (confirm('Remove every stamp placed on this document?')) clearStampPlacements();
    return;
  }
  if (action === 'doc-switcher') { openDocSwitcher(); return; }
  if (action === 'close-switcher') { closeDocSwitcher(); return; }
  if (action === 'share-copy') { copyShareText(el.dataset.url); return; }
  if (action === 'share-sign-field') {
    if (parseRoute().view === 'share' && el.dataset.signed === '1') return;
    openSignaturePad(el.dataset.field, parseRoute().view !== 'share');
    return;
  }
  if (action === 'sign-pad-clear') { clearSignPad(); return; }
  if (action === 'sign-pad-save') { submitSignature(el.dataset.field); return; }
  if (action === 'share-revoke-owner') {
    if (!confirm('Revoke this link? Anyone holding it will be locked out straight away.')) return;
    QDCollab.revoke(el.dataset.token).then(() => {
      toast('Link revoked.');
      loadSharePage(shareSession.token);
    }).catch((err) => toast(QDCollab.describe(err), 'bad'));
    return;
  }
  if (action === 'share-doc') { openShareModal(); return; }
  if (action === 'share-create') { createDocShare(el); return; }
  if (action === 'share-copy-doc') {
    const doc = activeDoc();
    if (doc && doc.share) copyShareText(QDCollab.urlFor(doc.share.token));
    return;
  }
  if (action === 'share-revoke-doc') {
    const doc = activeDoc();
    if (!doc || !doc.share) return;
    if (!confirm('Revoke this link? Anyone holding it will be locked out straight away.')) return;
    QDCollab.revoke(doc.share.token).then(() => {
      doc.share = null;
      scheduleSave();
      closeModal();
      toast('Link revoked.');
    }).catch((err) => toast(QDCollab.describe(err), 'bad'));
    return;
  }
  if (action === 'share-choose-kind') {
    const kind = el.dataset.kind === 'sign' ? 'sign' : 'view';
    $$('.share-kind-btn').forEach((b) => {
      const on = b.dataset.kind === kind;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const modal = $('#shareModal');
    if (modal) modal.dataset.kind = kind;
    return;
  }
  if (action === 'sign-field-remove') {
    const doc = activeDoc();
    if (!doc) return;
    doc.signatureFields = (doc.signatureFields || []).filter((f) => f.id !== el.dataset.id);
    scheduleSave();
    render();
    return;
  }
  if (action === 'sign-field-clear') {
    const doc = activeDoc();
    const field = doc && (doc.signatureFields || []).find((f) => f.id === el.dataset.id);
    if (!field) return;
    field.signed = false;
    field.signer = '';
    field.signedAt = '';
    field.signature = '';
    doc.updatedAt = new Date().toISOString();
    scheduleSave();
    render();
    toast('Signature removed. The field is waiting again.');
    return;
  }
  if (action === 'sign-pad-mode') { setSignPadMode(el.dataset.mode); return; }
  if (action === 'sign-pad-ink') { setSignPadInk(el.dataset.ink); return; }
  if (action === 'sign-pad-undo') { undoSignPad(); return; }
  if (action === 'sign-pad-reuse') { useSavedSignature(); return; }
  if (action === 'sign-field-request') { openShareModal('sign'); return; }
  if (action === 'notes-add') {
    const doc = activeDoc();
    const input = $('#noteInput');
    if (!doc || !input) return;
    const body = String(input.value || '').trim();
    if (!body) { toast('Write a note first.', 'bad'); return; }
    doc.notes = doc.notes || [];
    doc.notes.unshift({ id: uid('note'), author: 'You', body: body.slice(0, 4000), page: 0, at: new Date().toISOString() });
    input.value = '';
    scheduleSave();
    const view = $('.side-view');
    if (view && sideTab === 'notes') view.innerHTML = sideNotes(doc);
    toast('Note added.');
    return;
  }
  if (action === 'note-delete') {
    const doc = activeDoc();
    if (!doc) return;
    doc.notes = (doc.notes || []).filter((n) => n.id !== el.dataset.id);
    scheduleSave();
    render();
    return;
  }
  if (action === 'qr-toggle') {
    const doc = activeDoc();
    if (!doc) return;
    toggleDocQr(doc);
    scheduleSave();
    refreshPreview();
    const view = $('.side-view');
    if (view && sideTab === 'notes') view.innerHTML = sideNotes(doc);
    return;
  }
  if (action === 'qr-copy') {
    const doc = activeDoc();
    const input = $('#qrText');
    if (doc && input) {
      const text = String(input.value || '').trim().slice(0, 1200);
      const caption = String(($('#qrCaption') || {}).value || 'Scan to verify').trim().slice(0, 60) || 'Scan to verify';
      const dataUrl = text && window.QDCollab ? QDCollab.qrDataUrl(text, 6, 2) : '';
      doc.qr = dataUrl ? { enabled: true, caption, text, dataUrl } : null;
      scheduleSave();
      refreshPreview();
      const view = $('.side-view');
      if (view && sideTab === 'notes') view.innerHTML = sideNotes(doc);
      toast(dataUrl ? 'QR updated.' : 'Add text or a link for the QR code.', dataUrl ? '' : 'bad');
    }
    return;
  }
  if (action === 'zoom-in') { stepPreviewZoom(0.1); return; }
  if (action === 'zoom-out') { stepPreviewZoom(-0.1); return; }
  if (action === 'zoom-reset') { resetPreviewZoom(); return; }
  if (action === 'assign-person') {
    const d = activeDoc();
    if (d) { d.employeeId = el.dataset.id; scheduleSave(); render(); }
    return;
  }
  if (action === 'ex-format') { exportFormat = el.dataset.format; refreshExportPreview(); return; }
  if (action === 'ex-download') { runExportDownload(); return; }
  if (action === 'ex-doc') { exportDocIndex = Math.max(0, +el.dataset.idx || 0); refreshExportPreview(); return; }
  if (action === 'pr-doc') { printDocIndex = Math.max(0, +el.dataset.idx || 0); refreshPrintPreview(); return; }
  if (action === 'pr-print') {
    const docs = printDocsList.slice();
    const opts = { paper: printPaper, margins: printMargins };
    closeModal();
    printDocs(docs, opts);
    return;
  }
  if (action === 'pr-pdf') {
    const docs = printDocsList.slice();
    const opts = { paper: printPaper, format: 'pdf', effect: printEffect };
    closeModal();
    openExportModal(docs, opts);
    return;
  }

  if (action === 'ex-print') {
    const docs = exportDocs.slice();
    const opts = { paper: exportPaper, effect: exportEffect };
    closeModal();
    openPrintModal(docs, opts);
    return;
  }

  if (action === 'ex-pdf-studio') {
    const docs = exportDocs.slice();
    closeModal();
    openPdfStudio(docs);
    return;
  }

  const doc = activeDoc();

  if (action === 'undo') { applyHistory('undo'); return; }
  if (action === 'redo') { applyHistory('redo'); return; }

  if (action === 'set-template' && doc) {
    const key = el.dataset.template;
    const set = templatesFor(doc.type);
    if (!set || !set[key]) return;
    recordHistory('template');
    doc.template = key;
    doc.updatedAt = new Date().toISOString();
    scheduleSave();
    const rail = el.closest('.tpl-rail');
    if (rail) {
      $$('.tpl-card', rail).forEach((card) => {
        const on = card.dataset.template === key;
        card.classList.toggle('on', on);
        card.setAttribute('aria-checked', on ? 'true' : 'false');
      });
    }
    refreshPreview();
    return;
  }
  if (action === 'set-doc-style' && doc) {
    const key = el.dataset.key;
    const value = el.dataset.value || '';
    if (key !== 'tone' && key !== 'density') return;
    recordHistory('style:' + key);
    doc.templateOpts = doc.templateOpts || {};
    if (value) doc.templateOpts[key] = value; else delete doc.templateOpts[key];
    doc.updatedAt = new Date().toISOString();
    scheduleSave();
    const row = el.closest('.tpl-opt-row');
    if (row) {
      $$('[data-action="set-doc-style"]', row).forEach((btn) => {
        const on = (btn.dataset.value || '') === value;
        btn.classList.toggle('on', on);
        if (btn.hasAttribute('aria-checked')) btn.setAttribute('aria-checked', on ? 'true' : 'false');
      });
    }
    refreshPreview();
    return;
  }

  if (action === 'suggest-ref' && doc) {
    recordHistory('ref');
    doc.refNo = suggestRef(ws, doc.type);
    scheduleSave(); render(); return;
  }

  if (action === 'add-row' && doc) {
    recordHistory('add-row');
    const which = el.dataset.row;
    if (which === 'subjects') doc.rows.push({ subject: '', max: 100, obtained: 0, grade: '' });
    else doc[which].push({ label: '', amount: 0 });
    scheduleSave(); render();
    const inputs = $$(`.row-item input[data-row="${which}"]`);
    if (inputs.length) inputs[inputs.length - 1].focus();
    return;
  }

  if (action === 'del-row' && doc) {
    recordHistory('del-row');
    const which = el.dataset.row;
    const arr = which === 'subjects' ? doc.rows : doc[which];
    arr.splice(+el.dataset.idx, 1);
    scheduleSave(); render(); return;
  }

  if (action === 'auto-grade' && doc) {
    recordHistory('auto-grade');
    doc.rows.forEach((r) => {
      r.grade = num(r.max) ? gradeFor((num(r.obtained) / num(r.max)) * 100) : '';
    });
    scheduleSave(); render(); return;
  }

  if (action === 'copy-prev' && doc) {
    const prev = ws.docs
      .filter((d) => d.type === 'payslip' && d.employeeId === doc.employeeId && d.period < doc.period)
      .sort((a, b) => b.period.localeCompare(a.period))[0];
    if (!prev) { toast('No earlier payslip for this person.', 'bad'); return; }
    recordHistory('copy-prev');
    doc.earnings = prev.earnings.map((r) => ({ ...r }));
    doc.deductions = prev.deductions.map((r) => ({ ...r }));
    scheduleSave(); render(); toast('Copied the structure from ' + monthLabel(prev.period) + '.');
    return;
  }

  if (action === 'apply-pay-structure' && doc) {
    const target = ws.docs.filter((d) => d.type === 'payslip' && d.employeeId === doc.employeeId && d.id !== doc.id);
    if (!target.length) { toast('No other payslips for this person yet.'); return; }
    if (!confirm(`Apply these earnings and deductions to ${target.length} other payslip(s)?`)) return;
    const stamp = new Date().toISOString();
    target.forEach((d) => {
      d.earnings = doc.earnings.map((r) => ({ ...r }));
      d.deductions = doc.deductions.map((r) => ({ ...r }));
      d.updatedAt = stamp;
    });
    scheduleSave(); toast(`${target.length} payslips updated.`);
    return;
  }

  if (action === 'dup-doc') {
    const src = ws.docs.find((d) => d.id === el.dataset.id) || doc;
    if (!src) return;
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = uid('doc');
    copy.createdAt = new Date().toISOString();
    copy.updatedAt = copy.createdAt;
    copy.refNo = '';
    if (copy.type === 'payslip') copy.period = shiftKey(copy.period, 1);
    if (copy.type !== 'payslip' && ws.prefs.autoRef) copy.refNo = suggestRef(ws, copy.type);
    ws.docs.push(copy);
    scheduleSave();
    location.hash = '#/doc/' + copy.id;
    toast('Duplicated.');
    return;
  }

  if (action === 'del-doc') {
    const id = el.dataset.id || (doc && doc.id);
    const target = ws.docs.find((d) => d.id === id);
    if (!target) return;
    if (!confirm(`Delete this ${typeDef(target.type).label.toLowerCase()}? This cannot be undone.`)) return;
    tombstoneDocs([id]);
    ws.docs = ws.docs.filter((d) => d.id !== id);
    selectedIds.delete(id);
    if (ws.activeDocId === id) ws.activeDocId = (ws.docs[0] || {}).id || '';
    scheduleSave();
    location.hash = '#/documents';
    render();
    return;
  }

  if (action === 'print-doc') {
    const target = ws.docs.find((d) => d.id === el.dataset.id) || doc;
    if (target) openPrintModal([target]);
    return;
  }

  if (action === 'pdf-studio') {
    const target = ws.docs.find((d) => d.id === el.dataset.id) || doc;
    if (target) openPdfStudio([target]);
    return;
  }

  if (action === 'zip-doc') {
    const target = ws.docs.find((d) => d.id === el.dataset.id) || doc;
    if (target) openExportModal([target]);
    return;
  }

  if (action === 'del-annex' && doc) {
    doc.annexures = doc.annexures.filter((a) => a.id !== el.dataset.id);
    scheduleSave(); render(); return;
  }

  if (action === 'bulk-print') { openPrintModal(selectedDocs()); return; }
  if (action === 'bulk-pdf-studio') { openPdfStudio(selectedDocs()); return; }
  if (action === 'bulk-zip') { openExportModal(selectedDocs()); return; }
  if (action === 'bulk-edit') { openBatchEditModal(); return; }
  if (action === 'batch-edit-apply') { applyBatchEdit(); return; }
  if (action === 'bulk-delete') {
    const list = selectedDocs();
    if (!list.length) return;
    if (!confirm(`Delete ${list.length} document(s)?`)) return;
    tombstoneDocs(list.map((d) => d.id));
    ws.docs = ws.docs.filter((d) => !selectedIds.has(d.id));
    selectedIds.clear();
    scheduleSave(); render(); return;
  }

  if (action === 'save-session') { saveSession(); return; }
  if (action === 'load-session') { loadSession(el.dataset.id); return; }
  if (action === 'del-session') { deleteSession(el.dataset.id); return; }
  if (action === 'export-session') { exportWorkspace(); return; }
  if (action === 'reset-workspace') { resetWorkspace(); return; }
  if (action === 'add-person') { addPerson(); return; }
  if (action === 'del-person') { deletePerson(el.dataset.id); return; }
  if (action === 'upload-image') { uploadImage(el.dataset.kind); return; }
  if (action === 'clear-image') {
    ws.brand[el.dataset.kind] = '';
    scheduleSave(); render(); return;
  }
  if (action === 'close-modal') { closeModal(); return; }
  if (action === 'onboard-skip') { dismissOnboarding(); return; }
  if (action === 'onboard-finish') {
    try { localStorage.setItem(ONBOARD_KEY, new Date().toISOString()); } catch (err) { /* ignore */ }
    closeModal();
    return;
  }
  if (action === 'onboard-next') {
    onboardStep = Math.min(ONBOARD_STEPS.length - 1, onboardStep + 1);
    paintOnboarding();
    return;
  }
  if (action === 'onboard-back') {
    onboardStep = Math.max(0, onboardStep - 1);
    paintOnboarding();
    return;
  }
}

function selectedDocs() {
  return allDocs().filter((d) => selectedIds.has(d.id));
}

/* ---------------- batch edit / reissue ---------------- */
/* designs are keyed per layout, so a design change only makes sense for one layout at a time */
function batchTemplateOptions(docs) {
  const layouts = [...new Set(docs.map((d) => typeDef(d.type).layout))];
  if (layouts.length !== 1 || typeof templatesFor !== 'function') return { layouts, options: [] };
  const set = templatesFor(docs[0].type) || {};
  return { layouts, options: Object.entries(set).map(([key, tpl]) => ({ key, label: (tpl && tpl.label) || key })) };
}

function openBatchEditModal() {
  const docs = selectedDocs();
  if (!docs.length) return;
  const { layouts, options: templates } = batchTemplateOptions(docs);
  const designField = layouts.length === 1
    ? `<select id="batchEditTemplate">
            <option value="">Keep each document's design</option>
            ${templates.map((t) => `<option value="${esc(t.key)}">${esc(t.label)}</option>`).join('')}
          </select>`
    : `<select id="batchEditTemplate" disabled aria-disabled="true"><option value="">Mixed layouts — design left as is</option></select>`;
  openModal(`
    <div class="modal-head">
      <div>
        <h2>Batch edit ${docs.length} document${docs.length === 1 ? '' : 's'}</h2>
        <p>Change shared details, apply a design or watermark, or issue fresh copies with new dates and references.</p>
      </div>
      <button class="icon-btn" data-action="close-modal" aria-label="Close">${icon('close')}</button>
    </div>
    <div class="modal-body">
      <div class="batch-edit-modes" role="radiogroup" aria-label="Batch edit mode">
        <label class="batch-edit-mode on"><input type="radio" name="batchMode" value="update" checked /><span><b>Update these documents</b><small>Edits the selected copies in place.</small></span></label>
        <label class="batch-edit-mode"><input type="radio" name="batchMode" value="reissue" /><span><b>Reissue as new copies</b><small>Keeps the originals and creates a fresh version of each.</small></span></label>
      </div>
      <div class="grid2">
        <label class="field"><span>Issue date <em>blank keeps the current date</em></span><input type="date" id="batchEditDate" /></label>
        <label class="field"><span>Starting reference <em>blank keeps the current reference</em></span><input type="number" min="1" max="9999" id="batchEditRef" placeholder="e.g. 1" /></label>
        <label class="field"><span>Design${layouts.length === 1 ? '' : ' <em>select one document type to change it</em>'}</span>
          ${designField}
        </label>
        <label class="field"><span>Rename pattern <em>optional</em></span><input id="batchEditName" placeholder="{doctype} - {name} - {date}" /></label>
      </div>
      <div class="grid2">
        <label class="field"><span>Watermark <em>blank keeps the current watermark</em></span><input id="batchEditWatermark" maxlength="40" placeholder="DRAFT, CONFIDENTIAL…" /></label>
        <label class="field"><span>Watermark strength</span><input type="range" id="batchEditOpacity" min="4" max="30" value="10" /></label>
      </div>
      <div class="batch-edit-checks">
        <label class="check"><input type="checkbox" id="batchEditClearWatermark" /> <span>Remove existing watermark</span></label>
        <label class="check"><input type="checkbox" id="batchEditClearSignatures" /> <span>Clear signatures and share links</span></label>
      </div>
      <p class="hint">Rename tokens: {doctype}, {name}, {code}, {date}, {ref}. The title is used for PDF metadata and export filenames. References restart at the number you choose for each document type.</p>
      <div class="modal-actions">
        <button class="btn" type="button" data-action="close-modal">Cancel</button>
        <button class="btn primary" type="button" data-action="batch-edit-apply" id="batchEditApply">Apply to ${docs.length}</button>
      </div>
    </div>`, 'batch-edit-modal');
}

function applyBatchEdit() {
  const docs = selectedDocs();
  if (!docs.length) return;
  const mode = (document.querySelector('input[name="batchMode"]:checked') || {}).value || 'update';
  const date = ($('#batchEditDate') || {}).value || '';
  const refStart = Number(($('#batchEditRef') || {}).value) || 0;
  const template = ($('#batchEditTemplate') || {}).value || '';
  const pattern = String(($('#batchEditName') || {}).value || '').trim();
  const wmText = String(($('#batchEditWatermark') || {}).value || '').trim();
  const opacity = Math.min(.4, Math.max(.04, (Number(($('#batchEditOpacity') || {}).value) || 10) / 100));
  const clearWatermark = !!($('#batchEditClearWatermark') || {}).checked;
  const clearSignatures = !!($('#batchEditClearSignatures') || {}).checked;
  const year = (date || todayISO()).slice(0, 4);
  const counters = {};
  const created = [];
  let skipped = 0;

  docs.forEach((source) => {
    let doc = source;
    if (mode === 'reissue') {
      if (ws.docs.length >= 600) { skipped++; return; }
      try { doc = JSON.parse(JSON.stringify(source)); } catch (err) { return; }
      doc.id = uid('doc');
      doc.createdAt = new Date().toISOString();
      doc.updatedAt = doc.createdAt;
      doc.share = null;
      ws.docs.push(doc);
      created.push(doc);
    }
    if (date) doc.date = date;
    if (refStart) {
      const key = doc.type;
      if (counters[key] === undefined) counters[key] = refStart;
      const prefix = typeDef(doc.type).prefix || 'DOC';
      doc.refNo = `${prefix}/${year}/${String(counters[key]++).padStart(3, '0')}`;
    }
    if (template) doc.template = template;
    if (clearWatermark) doc.watermark = null;
    if (wmText) doc.watermark = { text: wmText.slice(0, 40), opacity };
    if (clearSignatures) {
      doc.signatureFields = [];
      doc.share = null;
    }
    if (pattern) {
      const person = personOf(doc) || {};
      const resolved = pattern
        .replace(/\{doctype\}/gi, typeDef(doc.type).label)
        .replace(/\{name\}/gi, person.name || '')
        .replace(/\{code\}/gi, person.code || '')
        .replace(/\{date\}/gi, doc.date ? fmtDate(doc.date, 'short') : '')
        .replace(/\{ref\}/gi, doc.refNo || '')
        .replace(/\s+/g, ' ')
        .trim();
      if (resolved) doc.meta = { ...(doc.meta || {}), title: resolved.slice(0, 160) };
    }
    doc.updatedAt = new Date().toISOString();
  });

  scheduleSave();
  closeModal();
  selectedIds.clear();
  render();
  toast(mode === 'reissue'
    ? `${created.length} reissued cop${created.length === 1 ? 'y' : 'ies'} created.${skipped ? ` ${skipped} skipped — workspace is full.` : ''}`
    : `${docs.length} document${docs.length === 1 ? '' : 's'} updated.`, skipped ? 'bad' : '');
}

/* checkbox delegation */
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset && el.dataset.select) {
    if (el.checked) selectedIds.add(el.dataset.select);
    else selectedIds.delete(el.dataset.select);
    const row = el.closest('.lib-row');
    if (row) row.classList.toggle('sel', el.checked);
    const count = $('.bulk-count');
    if (count) count.textContent = `${selectedIds.size} selected`;
    const bar = $('.bulkbar');
    if (bar) bar.classList.toggle('on', selectedIds.size > 0);
    $$('.bulk-actions .btn').forEach((b) => { b.disabled = selectedIds.size === 0; });
    return;
  }
  if (el.id === 'selectAll') {
    const rows = allDocs().filter((d) => {
      if (filterState.type !== 'all' && d.type !== filterState.type) return false;
      if (filterState.emp !== 'all' && d.employeeId !== filterState.emp) return false;
      return true;
    });
    rows.forEach((d) => el.checked ? selectedIds.add(d.id) : selectedIds.delete(d.id));
    render();
    return;
  }
});

/* ============================================================
   New document menu
   ============================================================ */
function openNewMenu() {
  openModal(`
    <div class="modal-head new-head">
      <div>
        <h2>New document</h2>
        <p>${TYPE_ORDER.length} templates across ${GROUPS.filter((g) => TYPE_ORDER.some((t) => DOC_TYPES[t].group === g.id)).length} categories</p>
      </div>
      <button class="icon-btn" data-action="close-modal" aria-label="Close">${icon('close')}</button>
    </div>
    <div class="modal-body new-body">
      <a class="guide-banner compact" href="#/guide">
        <span class="guide-banner-copy"><b>Making a visa or travel file?</b><small>Start with a guided set and Pip will list every document you need.</small></span>
        <span class="guide-banner-cta">Guided setup →</span>
      </a>
      <label class="new-search">${icon('search')}
        <input id="newSearch" type="search" placeholder="Search templates — offer letter, NDAs, rent agreement, purchase order…" autocomplete="off" aria-label="Search document templates" />
      </label>
      <div class="new-catalogue" id="newCatalogue">${newCatalogueHtml()}</div>
      <p class="hint new-empty" id="newEmpty" hidden>No template matches that search.</p>
    </div>`, 'new-modal');
  const search = $('#newSearch');
  if (search) setTimeout(() => search.focus(), 40);
}

function newCatalogueHtml() {
  return GROUPS.map((g) => {
    const types = TYPE_ORDER.filter((t) => DOC_TYPES[t].group === g.id);
    if (!types.length) return '';
    return `<section class="new-group" data-new-group="${g.id}">
      <h3>${esc(g.label)} <span>${types.length}</span></h3>
      <div class="new-grid">
        ${types.map((t) => {
          const def = DOC_TYPES[t];
          return `<button class="new-item" data-action="new-doc" data-type="${t}" data-hay="${esc([def.label, def.desc, g.label].join(' ').toLowerCase())}">
            <span class="svc-icon">${typeIcon(t)}</span>
            <b>${esc(def.label)}</b>
            <small>${esc(def.desc)}</small>
          </button>`;
        }).join('')}
      </div>
    </section>`;
  }).join('');
}

function filterNewMenu(q) {
  const terms = searchTerms(q);
  let shown = 0;
  $$('#newCatalogue .new-item').forEach((item) => {
    const show = matchesQuery(item.dataset.hay || '', terms);
    item.hidden = !show;
    if (show) shown++;
  });
  $$('#newCatalogue .new-group').forEach((section) => {
    section.hidden = !$$('.new-item', section).some((item) => !item.hidden);
  });
  const empty = $('#newEmpty');
  if (empty) empty.hidden = shown > 0;
}

/* ============================================================
   Batch payslip generation
   ============================================================ */
function openBatchModal() {
  const lastPayslip = ws.docs.filter((d) => d.type === 'payslip').map((d) => d.period).sort().pop();
  const start = lastPayslip ? shiftKey(lastPayslip, 1) : currentKey();
  openModal(`
    <div class="modal-head"><h2>Generate payslips</h2><button class="icon-btn" data-action="close-modal">✕</button></div>
    <div class="modal-body">
      <p class="hint">Pick the people and the months. Existing payslips for the same person and month are skipped, never overwritten.</p>
      <div class="grid2">
        <label class="field"><span>First month</span><input type="month" id="batchStart" value="${esc(start)}" /></label>
        <label class="field"><span>Months</span><input type="number" id="batchCount" min="1" max="24" value="1" /></label>
        <label class="field"><span>Template</span>
          <select id="batchTemplate">
            ${Object.entries(PAYSLIP_TEMPLATES).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}
          </select>
        </label>
        <label class="field"><span>Copy earnings from</span>
          <select id="batchSource">
            <option value="default">Default salary structure</option>
            ${ws.team.map((p) => {
              const prev = ws.docs.filter((d) => d.type === 'payslip' && d.employeeId === p.id).sort((a, b) => b.period.localeCompare(a.period))[0];
              return prev ? `<option value="${p.id}">${esc(p.name)} — ${monthLabel(prev.period)}</option>` : '';
            }).join('')}
          </select>
        </label>
      </div>
      <div class="batch-people">
        <label class="check"><input type="checkbox" id="batchAll" checked /> <span>All ${ws.team.length} people</span></label>
        <div class="batch-list">
          ${ws.team.map((p) => `<label class="check"><input type="checkbox" data-batch-emp="${p.id}" checked /> <span>${esc(p.name)} <small>${esc(p.code)}</small></span></label>`).join('')}
        </div>
      </div>
      <div class="modal-actions">
        <button class="btn" data-action="close-modal">Cancel</button>
        <button class="btn primary" id="batchCreate">Generate</button>
      </div>
    </div>`);

  $('#batchAll', $('#modalRoot')).addEventListener('change', (e) => {
    $$('[data-batch-emp]').forEach((cb) => { cb.checked = e.target.checked; });
  });

  $('#batchCreate', $('#modalRoot')).addEventListener('click', () => {
    const startKey = $('#batchStart').value;
    const count = clamp(num($('#batchCount').value) || 1, 1, 24);
    const template = $('#batchTemplate').value;
    const sourceId = $('#batchSource').value;
    const people = $$('[data-batch-emp]').filter((cb) => cb.checked).map((cb) => cb.dataset.batchEmp);
    if (!people.length) { toast('Choose at least one person.', 'bad'); return; }

    let created = 0;
    let skipped = 0;
    let firstId = null;
    people.forEach((empId) => {
      const source = sourceId !== 'default'
        ? ws.docs.find((d) => d.type === 'payslip' && d.employeeId === sourceId)
        : ws.docs.filter((d) => d.type === 'payslip' && d.employeeId === empId).sort((a, b) => b.period.localeCompare(a.period))[0];
      for (let i = 0; i < count; i++) {
        const period = shiftKey(startKey, i);
        if (ws.docs.some((d) => d.type === 'payslip' && d.employeeId === empId && d.period === period)) { skipped++; continue; }
        const doc = makePayslipDoc(empId, period, {
          template,
          earnings: source ? source.earnings.map((r) => ({ ...r })) : DEFAULT_EARNINGS(),
          deductions: source ? source.deductions.map((r) => ({ ...r })) : DEFAULT_DEDUCTIONS(),
        });
        ws.docs.push(doc);
        created++;
        if (!firstId) firstId = doc.id;
      }
    });
    scheduleSave();
    closeModal();
    selectedIds.clear();
    if (firstId) location.hash = '#/doc/' + firstId;
    else render();
    toast(`Created ${created} payslip${created === 1 ? '' : 's'}${skipped ? `, skipped ${skipped} existing` : ''}.`);
  });
}

/* ============================================================
   Bulk generation from a spreadsheet
   ============================================================ */
let bulkState = { headers: [], rows: [], fileName: '', type: 'experience' };

const BULK_ALIASES = {
  name: ['name', 'employee', 'employeename', 'fullname', 'person', 'staffname'],
  code: ['code', 'empcode', 'employeecode', 'staffcode', 'employeeid'],
  designation: ['designation', 'role', 'title', 'jobtitle', 'position'],
  department: ['department', 'dept', 'division', 'team'],
  doj: ['doj', 'dateofjoining', 'joiningdate', 'joining', 'startdate', 'dateofemployment'],
  dol: ['dol', 'lastworkingday', 'lastday', 'exitdate', 'enddate', 'dateofleaving', 'leavingdate'],
  location: ['location', 'worklocation', 'city', 'office', 'base', 'branch'],
  email: ['email', 'emailid', 'mail', 'emailaddress'],
  phone: ['phone', 'mobile', 'phonenumber', 'contact', 'mobileno'],
  guardian: ['guardian', 'parent', 'parentguardian', 'fathername', 'guardianname'],
  reportingTo: ['reportingto', 'manager', 'reportsto', 'supervisor'],
  ctc: ['ctc', 'annualctc', 'salary', 'annualsalary'],
  probation: ['probation', 'probationperiod'],
  pan: ['pan', 'panno', 'pannumber'],
  bankName: ['bankname', 'bank'],
  bankAccount: ['bankaccount', 'accountnumber', 'accountno', 'acno'],
  ifsc: ['ifsc', 'ifsccode'],
  address: ['address', 'postaladdress', 'residentialaddress'],
};
const BULK_DOC_DATE = ['date', 'documentdate', 'issuedate', 'dateofissue'];
const BULK_PERSON_KEYS = ['code', 'designation', 'department', 'doj', 'dol', 'location', 'email', 'phone', 'guardian', 'reportingTo', 'pan', 'bankName', 'bankAccount', 'ifsc', 'address'];

const normHeader = (h) => String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function parseCsv(text) {
  const src = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const head = src.split('\n')[0] || '';
  const counts = [
    [',', (head.match(/,/g) || []).length],
    [';', (head.match(/;/g) || []).length],
    ['\t', (head.match(/\t/g) || []).length],
  ].sort((a, b) => b[1] - a[1]);
  const delim = counts[0][1] > 0 ? counts[0][0] : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') { quoted = true; continue; }
    if (ch === delim) { row.push(cell); cell = ''; continue; }
    if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; continue; }
    cell += ch;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim()));
}

function bulkColumnKey(header, type) {
  const n = normHeader(header);
  for (const [key, list] of Object.entries(BULK_ALIASES)) {
    if (!list.includes(n)) continue;
    /* some roster-style headers are also template fields — fill both where possible */
    if ((key === 'ctc' || key === 'probation') && (typeDef(type).fields || []).some((f) => f.k === key)) return { kind: 'field', key };
    return { kind: 'person', key };
  }
  if (BULK_DOC_DATE.includes(n)) return { kind: 'doc', key: 'date' };
  const def = (typeDef(type).fields || []).find((f) => normHeader(f.k) === n || normHeader(f.label) === n);
  return def ? { kind: 'field', key: def.k } : null;
}

function bulkDocFieldKey(col, type) {
  if (!col) return '';
  const defs = typeDef(type).fields || [];
  if (col.kind === 'field') return col.key;
  if (col.kind !== 'person') return '';
  if (defs.some((f) => f.k === col.key)) return col.key;
  if (col.key === 'location' && defs.some((f) => f.k === 'workLocation')) return 'workLocation';
  const mapped = Object.keys(AUTOFILL_FIELD_MAP).find((k) => AUTOFILL_FIELD_MAP[k] === col.key);
  return mapped && defs.some((f) => f.k === mapped) ? mapped : '';
}

function bulkColumnLabel(col) {
  if (!col) return 'Ignored';
  if (col.kind === 'person') {
    const mappedKey = bulkDocFieldKey(col, bulkState.type);
    if (mappedKey && mappedKey !== col.key) {
      const mappedDef = (typeDef(bulkState.type).fields || []).find((f) => f.k === mappedKey);
      if (mappedDef) return mappedDef.label;
    }
    const names = { name: 'Name', code: 'Employee code', designation: 'Designation', department: 'Department', doj: 'Date of joining', dol: 'Last working day', location: 'Location', email: 'Email', phone: 'Phone', guardian: 'Guardian', reportingTo: 'Reporting to', ctc: 'Annual CTC', probation: 'Probation', pan: 'PAN', bankName: 'Bank', bankAccount: 'Account number', ifsc: 'IFSC', address: 'Address' };
    return names[col.key] || col.key;
  }
  if (col.kind === 'doc') return 'Document date';
  const def = (typeDef(bulkState.type).fields || []).find((f) => f.k === col.key);
  return def ? def.label : col.key;
}

function bulkNameIndex() {
  const idx = bulkState.headers.findIndex((h) => {
    const col = bulkColumnKey(h, bulkState.type);
    return col && col.kind === 'person' && col.key === 'name';
  });
  return idx >= 0 ? idx : 0;
}

function openBulkModal() {
  if (!bulkState.rows.length) bulkState = { headers: [], rows: [], fileName: '', type: bulkState.type || 'experience' };
  paintBulkModal();
}

function paintBulkModal() {
  const type = bulkState.type;
  const hasRows = bulkState.rows.length > 0;
  const map = bulkState.headers.map((h) => bulkColumnKey(h, type));
  const nameIdx = bulkNameIndex();
  const samples = bulkState.rows.slice(0, 5).map((r) => String(r[nameIdx] || '').trim()).filter(Boolean);
  const mapped = map.filter(Boolean).length;
  openModal(`
    <div class="modal-head">
      <div>
        <h2>Generate from a spreadsheet</h2>
        <p>One row per person. Names and roster details are matched or added, then a document is made for each person.</p>
      </div>
      <button class="icon-btn" data-action="close-modal" aria-label="Close">${icon('close')}</button>
    </div>
    <div class="modal-body">
      <div class="grid2 bulk-setup">
        <label class="field"><span>Document type</span>
          <select id="bulkType">
            ${TYPE_ORDER.map((t) => `<option value="${t}" ${t === type ? 'selected' : ''}>${esc(DOC_TYPES[t].label)}</option>`).join('')}
          </select>
        </label>
        <label class="field"><span>Spreadsheet (.csv)</span>
          <input type="file" id="bulkFile" accept=".csv,.txt,text/csv" />
        </label>
      </div>
      ${hasRows ? `
        <div class="bulk-file-note">
          <b>${esc(bulkState.fileName || 'Spreadsheet')}</b>
          <span>${bulkState.rows.length} row${bulkState.rows.length === 1 ? '' : 's'} · ${mapped} of ${bulkState.headers.length} columns matched</span>
        </div>
        <div class="bulk-map">
          ${bulkState.headers.map((h, i) => `<span class="bulk-map-chip ${map[i] ? '' : 'is-off'}">${esc(h || '—')} <b>${esc(bulkColumnLabel(map[i]))}</b></span>`).join('')}
        </div>
        <div class="bulk-people">
          <span class="bulk-label">First rows</span>
          <div class="bulk-names">${samples.map((n) => `<span>${esc(n)}</span>`).join('')}${bulkState.rows.length > samples.length ? `<span>+ ${bulkState.rows.length - samples.length} more</span>` : ''}</div>
        </div>
        <p class="hint">People already on the roster are reused. Anyone missing gets added. A person who already has this document is skipped.</p>
      ` : `
        <div class="bulk-drop">
          ${icon('docs')}
          <b>Choose a CSV exported from Excel, Sheets or Numbers</b>
          <span>Columns like Name, Designation, Department, Date of joining, Location or Email are detected automatically.</span>
          <button class="btn mini ghost" type="button" data-action="bulk-template">${icon('download')} Download a template</button>
        </div>
      `}
      <div class="modal-actions">
        <button class="btn ghost" type="button" data-action="bulk-reset" ${hasRows ? '' : 'hidden'}>Clear</button>
        <button class="btn" type="button" data-action="close-modal">Cancel</button>
        <button class="btn primary" type="button" data-action="bulk-create" ${hasRows ? '' : 'disabled'}>Generate ${hasRows ? bulkState.rows.length : ''} document${bulkState.rows.length === 1 ? '' : 's'}</button>
      </div>
    </div>`, 'bulk-modal');
}

function bulkTemplateCsv() {
  const type = bulkState.type;
  const headers = ['Name', 'Code', 'Designation', 'Department', 'Date of joining', 'Last working day', 'Location', 'Email', 'Phone', 'Reporting to'];
  (typeDef(type).fields || []).forEach((f) => {
    if (!BULK_PERSON_KEYS.includes(f.k) && !headers.some((h) => normHeader(h) === normHeader(f.k))) headers.push(f.label);
  });
  const sample = ['Asha Rao', 'EMP-014', 'Product Designer', 'Design', '2024-06-03', '', ws.brand.city || 'Mumbai', 'asha@example.com', '+91 98200 11223', 'Head of Design'];
  const row = headers.map((h, i) => {
    if (i < sample.length) return `"${String(sample[i]).replace(/"/g, '""')}"`;
    return '""';
  }).join(',');
  return `${headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(',')}\n${row}\n`;
}

function createBulkDocs(btn) {
  const type = bulkState.type;
  if (!bulkState.rows.length) { toast('Choose a spreadsheet first.', 'bad'); return; }
  const map = bulkState.headers.map((h) => bulkColumnKey(h, type));
  const val = (row, key) => {
    const i = map.findIndex((c) => c && c.kind === 'person' && c.key === key);
    return i >= 0 ? String(row[i] || '').trim() : '';
  };
  const docDateIdx = map.findIndex((c) => c && c.kind === 'doc');
  if (btn) btn.disabled = true;

  const created = [];
  let skipped = 0;
  bulkState.rows.forEach((row) => {
    const name = val(row, 'name');
    if (!name) { skipped++; return; }
    const code = val(row, 'code');
    let person = ws.team.find((p) => (code && p.code && p.code.toLowerCase() === code.toLowerCase())
      || (p.name && p.name.toLowerCase() === name.toLowerCase()));
    if (!person) {
      person = normalizePerson({ id: uid('emp'), name, code });
      ws.team.push(person);
    }
    BULK_PERSON_KEYS.forEach((key) => {
      const value = val(row, key);
      if (value && !String(person[key] || '').trim()) person[key] = key === 'code' && person.code ? person.code : value;
    });
    if (ws.docs.some((d) => d.type === type && d.employeeId === person.id)) { skipped++; return; }

    const doc = makeDoc(type, person.id);
    doc.place = ws.brand.city || '';
    if (ws.prefs.autoRef) doc.refNo = suggestRef(ws, type);
    map.forEach((col, i) => {
      const docKey = bulkDocFieldKey(col, type);
      if (!docKey) return;
      const raw = String(row[i] || '').trim();
      if (!raw) return;
      const def = (typeDef(type).fields || []).find((f) => f.k === docKey);
      doc.fields[docKey] = def && def.type === 'number' ? num(raw) : raw;
    });
    if (docDateIdx >= 0) {
      const iso = parseLooseDate(row[docDateIdx]);
      if (iso) doc.date = iso;
    }
    prefillDates(doc);
    ws.docs.push(doc);
    created.push(doc);
  });

  scheduleSave();
  closeModal();
  selectedIds.clear();
  bulkState = { headers: [], rows: [], fileName: '', type };
  if (created.length === 1) location.hash = '#/doc/' + created[0].id;
  else if (created.length) { location.hash = '#/documents'; render(); }
  else render();
  toast(created.length
    ? `Created ${created.length} document${created.length === 1 ? '' : 's'}${skipped ? `, skipped ${skipped}` : ''}.`
    : 'Nothing to create — those people already have this document.', created.length ? '' : 'bad');
}

function parseLooseDate(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/.exec(s);
  if (m) {
    let year = Number(m[3]);
    if (year < 100) year += 2000;
    return `${year}-${pad(m[2])}-${pad(m[1])}`;
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return '';
}

/* ============================================================
   Fillable form builder
   ============================================================ */
const FORM_TYPES = [
  ['text', 'Text'], ['date', 'Date'], ['email', 'Email'], ['number', 'Number'],
  ['textarea', 'Paragraph'], ['checkbox', 'Checkbox'], ['signature', 'Signature'],
];

function enableDocForm(doc) {
  if (!doc) return;
  doc.form = normalizeDocForm({
    title: `${docTypeTitle(doc)} details`,
    fields: [
      { id: uid('ff'), label: 'Full name', type: 'text', required: true },
      { id: uid('ff'), label: 'Email', type: 'email' },
      { id: uid('ff'), label: 'Date', type: 'date', required: true },
      { id: uid('ff'), label: 'Signature', type: 'signature' },
      { id: uid('ff'), label: 'I confirm the details are correct', type: 'checkbox', required: true },
    ],
    values: {},
  });
  scheduleSave();
  render();
  toast('Fillable fields added to the document.');
}

function addFormField() {
  const doc = activeDoc();
  if (!doc || !doc.form) return;
  const input = $('#formNewLabel');
  const label = String((input && input.value) || '').trim();
  if (!label) {
    toast('Give the field a label.', 'bad');
    if (input) input.focus();
    return;
  }
  doc.form.fields.push({
    id: uid('ff'),
    label: label.slice(0, 120),
    type: (($('#formNewType') || {}).value) || 'text',
    required: Boolean(($('#formNewRequired') || {}).checked),
    help: '',
    value: '',
  });
  scheduleSave();
  render();
  toast('Field added to the form.');
}

function formControlHtml(field, value) {
  const label = `${esc(field.label)}${field.required ? ' <b class="req">*</b>' : ''}`;
  const id = esc(field.id);
  if (field.type === 'checkbox') {
    return `<label class="check form-check"><input type="checkbox" data-form-value="${id}" ${value === 'yes' ? 'checked' : ''} /> <span>${label}</span></label>`;
  }
  if (field.type === 'signature') {
    return `<div class="form-sig"><span>${label}</span><small>Signed on the shared page.</small></div>`;
  }
  if (field.type === 'textarea') {
    return `<label class="field side-field"><span>${label}</span><textarea rows="2" data-form-value="${id}" placeholder="${esc(field.help || '')}">${esc(value)}</textarea></label>`;
  }
  const type = ['date', 'email', 'number'].includes(field.type) ? field.type : 'text';
  return `<label class="field side-field"><span>${label}</span><input type="${type}" data-form-value="${id}" value="${esc(value)}" placeholder="${esc(field.help || '')}" /></label>`;
}

function fillableFieldsCard(doc) {
  const form = doc.form;
  if (!form) {
    return edCard('Fillable fields', `
      <p class="hint form-card-hint">Add extra inputs, dates, checkboxes and a signature line beside the document fields. They fill in right here and print with the document.</p>
      <button class="btn ghost block-btn" type="button" data-action="form-enable">${icon('plus')} Add fillable fields</button>
    `, { icon: 'sliders', note: 'Inputs that travel with this document.' });
  }
  const values = form.values || {};
  return edCard('Fillable fields', `
    <div class="grid2">
      <label class="field span2"><span>Form heading</span><input data-form-title value="${esc(form.title || '')}" maxlength="120" placeholder="e.g. Applicant details" /></label>
      ${form.fields.map((f) => formControlHtml(f, values[f.id] ?? f.value ?? '')).join('')}
    </div>
    <div class="form-add">
      <div class="form-add-row">
        <input id="formNewLabel" placeholder="New field — e.g. PAN number" maxlength="120" autocomplete="off" aria-label="New field label" />
        <select id="formNewType" aria-label="Field type">
          ${FORM_TYPES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}
        </select>
        <label class="check"><input type="checkbox" id="formNewRequired" /> <span>Required</span></label>
        <button class="btn mini" type="button" data-action="form-add-field">${icon('plus')} Add</button>
      </div>
    </div>
    <details class="form-builder">
      <summary>Field settings</summary>
      ${form.fields.map((f) => `
        <div class="form-field-row">
          <input data-form-label="${esc(f.id)}" value="${esc(f.label)}" maxlength="120" aria-label="Field label" />
          <select data-form-type="${esc(f.id)}" aria-label="Field type">
            ${FORM_TYPES.map(([v, l]) => `<option value="${v}" ${f.type === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
          <button class="btn mini ${f.required ? 'primary' : 'ghost'}" type="button" data-action="form-toggle-required" data-id="${esc(f.id)}" title="Toggle required">*</button>
          <button class="drop" type="button" data-action="form-remove-field" data-id="${esc(f.id)}" title="Remove field">✕</button>
        </div>`).join('')}
    </details>
    <div class="row-btns">
      <button class="btn mini ghost" type="button" data-action="form-export">${icon('download')} Export form</button>
      <button class="btn mini ghost" type="button" data-action="form-disable">Remove fields</button>
    </div>
  `, { icon: 'sliders', note: 'Answers stay with the document and print with it.' });
}

function exportFillableForm(doc) {
  if (!doc || !doc.form) { toast('Add fillable fields first.', 'bad'); return; }
  const form = doc.form;
  const brand = ws.brand || {};
  const valueOf = (f) => form.values[f.id] ?? f.value ?? '';
  const control = (f) => {
    const req = f.required ? ' <i>*</i>' : '';
    if (f.type === 'checkbox') return `<label class="chk"><input type="checkbox" ${valueOf(f) === 'yes' ? 'checked' : ''}/> <span>${esc(f.label)}${req}</span></label>`;
    if (f.type === 'signature') return `<div class="sig"><span>${esc(f.label)}</span><div class="line"></div></div>`;
    if (f.type === 'textarea') return `<label class="row"><span class="lbl">${esc(f.label)}${req}</span><textarea rows="3">${esc(valueOf(f))}</textarea></label>`;
    const type = ['date', 'email', 'number'].includes(f.type) ? f.type : 'text';
    return `<label class="row"><span class="lbl">${esc(f.label)}${req}</span><input type="${type}" value="${esc(valueOf(f))}"/></label>`;
  };
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${esc(form.title)} — ${esc(brand.name || 'QuickDoc')}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#eef2f6;font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#16212e}
.sheet{max-width:720px;margin:28px auto;background:#fff;padding:34px 38px 42px;border-radius:12px;box-shadow:0 12px 34px rgba(16,32,52,.12)}
.head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;border-bottom:2px solid #14315c;padding-bottom:14px;margin-bottom:22px}
.head h1{font-size:20px;margin:0 0 4px}.head p{margin:0;color:#65758a;font-size:12.5px}.head b{font-size:13px}
.rows{display:grid;gap:14px}.row{display:grid;gap:6px}.lbl{font-size:11px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:#5b6c82}
.lbl i{color:#c0392b;font-style:normal}
input[type=text],input[type=date],input[type=email],input[type=number],textarea{width:100%;padding:9px 11px;border:1px solid #cfd9e4;border-radius:8px;font:inherit;background:#fbfcfe}
textarea{resize:vertical}.chk{display:flex;gap:9px;align-items:center;padding:10px 12px;border:1px solid #dbe4ee;border-radius:9px;background:#f8fafc}
.sig{margin-top:6px;padding:14px 0 2px}.sig span{font-size:11px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:#5b6c82}
.sig .line{height:36px;border-bottom:1px solid #94a6ba;margin-top:10px}
.foot{margin-top:26px;border-top:1px solid #e2e8f0;padding-top:12px;color:#7c8ca0;font-size:11.5px;display:flex;justify-content:space-between;gap:12px}
@media print{body{background:#fff}.sheet{box-shadow:none;margin:0;max-width:none;border-radius:0}.print-btn{display:none}}
.print-btn{position:fixed;right:22px;bottom:22px;padding:10px 18px;border:0;border-radius:20px;background:#14315c;color:#fff;font:inherit;font-weight:600;cursor:pointer}
</style></head>
<body><main class="sheet">
<div class="head"><div><h1>${esc(form.title)}</h1><p>${esc(docTypeTitle(doc))} · ${esc(doc.refNo || '')}</p></div><b>${esc(brand.name || '')}</b></div>
<div class="rows">${form.fields.map(control).join('')}</div>
<div class="foot"><span>${esc(brand.name || '')}${brand.website ? ' · ' + esc(brand.website) : ''}</span><span>${esc(doc.date ? fmtDate(doc.date) : '')}</span></div>
</main><button class="print-btn" onclick="print()">Print</button></body></html>`;
  downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), `${safeName(`${form.title}-${docPerson(doc)}`)}.html`);
  toast('Fillable form exported as an HTML page.');}

/* ============================================================
   Download dialog — format, paper finish and a live preview
   ============================================================ */
const EXPORT_FORMATS = [
  { id: 'pdf', label: 'PDF', note: 'Print-ready file', icon: 'pdf' },
  { id: 'png', label: 'PNG', note: 'Lossless image', icon: 'image' },
  { id: 'jpg', label: 'JPG', note: 'Smaller photo', icon: 'image' },
  { id: 'webp', label: 'WEBP', note: 'Modern web image', icon: 'image' },
  { id: 'html', label: 'HTML', note: 'Self-contained page', icon: 'html' },
];
const exportFormatDef = () => EXPORT_FORMATS.find((f) => f.id === exportFormat) || EXPORT_FORMATS[0];

function exportFileMeta() {
  const f = exportFormatDef();
  return exportDocs.length === 1
    ? `${f.label} · ${PAPERS[exportPaper].short}${f.id !== 'html' && exportQuality === 'high' ? ' · High' : ''}`
    : `${exportDocs.length} files · ZIP`;
}

function exportDefaultName() {
  if (exportDocs.length === 1) return safeName(docMeta(ws, exportDocs[0]).title);
  return safeName(ws.brand.shortName || 'documents') + '-documents';
}

function exportBaseName() {
  const input = $('#exFileName');
  const raw = input ? String(input.value || '').trim() : '';
  return raw ? safeName(raw).replace(/\.(pdf|png|jpg|jpeg|webp|html|zip)$/i, '') : '';
}

function exportDownloadLabel() {
  const f = exportFormatDef();
  return exportDocs.length === 1 ? `Download ${f.label}` : `Download ${exportDocs.length} ${f.label} (ZIP)`;
}

function openExportModal(docs, opts = {}) {
  const list = (docs || []).filter(Boolean);
  if (!list.length) return;
  exportDocs = list.filter((d, i) => list.findIndex((x) => x.id === d.id) === i);
  const first = exportDocs[0];
  exportEffect = opts.effect !== undefined ? opts.effect : (first.effect || '');
  exportPaper = opts.paper && PAPERS[opts.paper] ? opts.paper : docPaper(first);
  if (opts.format && EXPORT_FORMATS.some((f) => f.id === opts.format)) exportFormat = opts.format;
  if (!EXPORT_FORMATS.some((f) => f.id === exportFormat)) exportFormat = 'pdf';
  const savedOutput = (ws.prefs && ws.prefs.output) || {};
  exportQuality = opts.quality === 'high' || opts.quality === 'standard'
    ? opts.quality
    : (savedOutput.quality === 'high' ? 'high' : 'standard');
  exportDocIndex = 0;
  const mixed = new Set(exportDocs.map((d) => d.effect || '')).size > 1;
  const count = exportDocs.length;
  const current = effectById(exportEffect);
  openModal(`
    <div class="modal-head export-head">
      <div>
        <h2>${count === 1 ? 'Save document' : `Save ${count} documents`}</h2>
        <p>${esc(docTypeTitle(first))}${count === 1 ? ` · ${esc(docPerson(first))}` : ' · one file per document, bundled in a ZIP'}</p>
      </div>
      <button class="icon-btn" data-action="close-modal" aria-label="Close">${icon('close')}</button>
    </div>
    <div class="modal-body ex-body">
      <div class="ex-preview-wrap">
        <div class="ex-preview-head"><span>Page preview</span><b id="exPaperName">${esc(PAPERS[exportPaper].label)} · ${esc(PAPERS[exportPaper].note)}</b></div>
        <div class="ex-doc-tabs" id="exDocTabs">${count > 1 ? exportDocs.map((d, i) => `<button type="button" class="ex-doc-tab ${i === 0 ? 'on' : ''}" data-action="ex-doc" data-idx="${i}" title="${esc(docMeta(ws, d).title)}">${esc(docMeta(ws, d).title)}</button>`).join('') : ''}</div>
        <div class="ex-preview" id="exPreview"></div>
        <div class="ex-preview-foot"><span id="exPageMeta"></span><span id="exDocMeta">${count === 1 ? esc(docMeta(ws, first).title) : `${count} documents`}</span></div>
      </div>
      <div class="ex-side">
        <h3>Format</h3>
        <div class="fmt-grid" role="radiogroup" aria-label="Download format">
          ${EXPORT_FORMATS.map((f) => `<button type="button" class="fmt-btn ${exportFormat === f.id ? 'on' : ''}" data-action="ex-format" data-format="${f.id}" role="radio" aria-checked="${exportFormat === f.id}">
            ${icon(f.icon)}<b>${esc(f.label)}</b><small>${esc(f.note)}</small>
          </button>`).join('')}
        </div>

        <h3>Paper format</h3>
        <select id="exPaper" aria-label="Paper format">${paperOptions(exportPaper)}</select>

        <h3>File name</h3>
        <div class="ex-name-row">
          <input id="exFileName" type="text" value="${esc(exportDefaultName())}" maxlength="90" aria-label="File name" spellcheck="false" />
          <span id="exExt">.${exportFormat === 'jpg' ? 'jpg' : exportFormat}</span>
        </div>

        <h3>Quality <span class="ex-hintword">PDF &amp; images</span></h3>
        <select id="exQuality" aria-label="Image quality">
          <option value="standard" ${exportQuality === 'standard' ? 'selected' : ''}>Standard — smaller file, 2× sharpness</option>
          <option value="high" ${exportQuality === 'high' ? 'selected' : ''}>High — sharper print, larger file, 2.5×</option>
        </select>

        <h3>Filters <span class="ex-hintword">paper finish</span></h3>
        <p class="ex-note" id="exNote">${mixed ? 'These documents have different finishes. Choosing one applies it to all of them.' : 'Keep clean paper, or print it as a copy, an old file or a damaged page. The finish applies to the PDF and to every image format.'}</p>
        <div class="fx-grid" role="radiogroup" aria-label="Paper finish">
          <button type="button" class="fx-card ${!exportEffect ? 'on' : ''}" data-fx-pick="" role="radio" aria-checked="${!exportEffect}" title="Leave the paper clean">
            <span class="fx-chip" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
            <span class="fx-card-copy"><b>Clean paper</b><small>No finish</small></span>
          </button>
          ${EFFECTS.map((e) => `
            <button type="button" class="fx-card ${exportEffect === e.id ? 'on' : ''}" data-fx-pick="${e.id}" role="radio" aria-checked="${exportEffect === e.id}" title="${esc(e.hint)}">
              <span class="fx-chip fx-surface fx-${e.id}" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
              <span class="fx-card-copy"><b>${esc(e.label)}</b><small>${esc(e.hint)}</small></span>
            </button>`).join('')}
        </div>
        <div class="ex-metaline">
          <span id="exFinishName">${esc(current ? current.label : 'Clean paper')}${count > 1 ? (mixed ? ' · mixed' : ` · all ${count}`) : ''}</span>
          <b id="exFileMeta">${exportFileMeta()}</b>
        </div>
        <div class="ex-actions">
          <button class="btn" data-action="ex-print" type="button">${icon('print')} Print…</button>
          <button class="btn ghost" data-action="ex-pdf-studio" type="button">${icon('pen')} PDF studio</button>
          <button class="btn primary" id="exDownload" data-action="ex-download" type="button">${icon('download')} ${exportDownloadLabel()}</button>
        </div>
        <p class="ex-hint">PDF and images are made in this tab with the chosen paper, finish and document metadata. Print opens a page preview with paper and margin choices before the browser dialog.</p>
      </div>
    </div>`, 'export-modal');
  refreshExportPreview();
}

/* ---------------- rasterising the sheet for PDF / image output ---------------- */
const HTML2CANVAS_URL = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js';
const JSPDF_URL = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js';
const libPromises = {};

function loadScriptOnce(src) {
  if (!libPromises[src]) {
    libPromises[src] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      /* a blocked CDN would otherwise leave the export promise hanging forever */
      const timer = setTimeout(() => {
        s.remove();
        delete libPromises[src];
        reject(new Error('Timed out loading ' + src));
      }, 20000);
      s.src = src;
      s.onload = () => { clearTimeout(timer); resolve(true); };
      s.onerror = () => {
        clearTimeout(timer);
        s.remove();
        delete libPromises[src];
        reject(new Error('Could not load ' + src));
      };
      document.head.appendChild(s);
    });
  }
  return libPromises[src];
}

async function rasterisePages(doc, paper, scale = 2) {
  if (!window.html2canvas) await loadScriptOnce(HTML2CANVAS_URL);
  const built = buildPagedSheet(doc, paper, true);
  const stage = document.createElement('div');
  stage.className = 'export-stage';
  stage.setAttribute('aria-hidden', 'true');
  if (built) stage.appendChild(built.el);
  document.body.appendChild(stage);
  const canvases = [];
  try {
    for (const el of stage.querySelectorAll('.page')) {
      canvases.push(await window.html2canvas(el, {
        scale,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        imageTimeout: 0,
        removeContainer: true,
        width: SHEET_W,
        height: built ? built.pageH : 1123,
      }));
    }
  } finally {
    stage.remove();
  }
  return { canvases, count: canvases.length };
}

async function buildDocsPdfBlob(docs, paper, scale = 2) {
  if (!window.html2canvas) await loadScriptOnce(HTML2CANVAS_URL);
  if (!window.jspdf) await loadScriptOnce(JSPDF_URL);
  const { jsPDF } = window.jspdf;
  const sheet = PAPERS[paper] || PAPERS.a4;
  const [pw, ph] = sheet.mm;
  const pdf = new jsPDF({ unit: 'mm', format: [pw, ph], orientation: 'p', compress: true });
  const meta = docMeta(ws, docs[0]);
  pdf.setProperties({
    title: docs.length === 1 ? meta.title : `${docs.length} documents — ${ws.brand.name}`,
    author: meta.author,
    subject: meta.subject,
    keywords: meta.keywords,
    creator: 'QuickDoc tools',
  });
  let added = 0;
  for (const doc of docs) {
    const { canvases } = await rasterisePages(doc, paper, scale);
    for (const canvas of canvases) {
      if (added) pdf.addPage([pw, ph], 'p');
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, pw, ph, undefined, 'FAST');
      added++;
    }
  }
  return {
    blob: pdf.output('blob'),
    name: `${safeName(docs.length === 1 ? meta.title : ws.brand.shortName || 'documents')}.pdf`,
  };
}

async function exportPdf(docs, paper, opts = {}) {
  try {
    toast('Rendering the PDF…');
    const scale = opts.scale || 2;
    const { blob, name } = await buildDocsPdfBlob(docs, paper, scale);
    const finalName = opts.name ? `${opts.name}.pdf` : name;
    downloadBlob(blob, finalName);
    toast(docs.length === 1 ? 'PDF downloaded.' : `${docs.length} documents in one PDF.`);
  } catch (err) {
    console.warn('PDF export fell back to print', err);
    toast('The PDF renderer could not load — opening the print dialog instead.', 'bad');
    printDocs(docs, { paper });
  }
}

async function openPdfStudio(docs) {
  const list = (docs || []).filter(Boolean);
  if (!list.length) return;
  if (!window.PDFStudioUI) { toast('The PDF studio is still loading. Try again in a moment.', 'bad'); return; }
  toast('Preparing the PDF for the studio…');
  try {
    const paper = docPaper(list[0]);
    const { blob, name } = await buildDocsPdfBlob(list, paper);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    window.PDFStudioUI.openBytes(bytes, name, 'editor');
    toast('Opened in PDF studio.');
  } catch (err) {
    console.warn('PDF studio could not open the document', err);
    toast('That document could not be prepared for editing.', 'bad');
  }
}

const canvasBlob = (canvas, type) => new Promise((resolve) => canvas.toBlob(resolve, type, 0.92));

async function exportImages(docs, paper, format, opts = {}) {
  const mime = format === 'png' ? 'image/png' : format === 'jpg' ? 'image/jpeg' : 'image/webp';
  const scale = opts.scale || 2;
  try {
    toast(`Rendering ${docs.length === 1 ? 'the image' : docs.length + ' images'}…`);
    const files = [];
    for (const doc of docs) {
      const { canvases } = await rasterisePages(doc, paper, scale);
      const base = safeName(docMeta(ws, doc).title);
      for (let i = 0; i < canvases.length; i++) {
        const blob = await canvasBlob(canvases[i], mime);
        const name = canvases.length > 1 ? `${base}-p${i + 1}.${format}` : `${base}.${format}`;
        files.push({ name, data: new Uint8Array(await blob.arrayBuffer()), blob });
      }
    }
    const custom = files.length === 1 && opts.name ? `${opts.name}.${format}` : '';
    const zipName = opts.name ? `${opts.name}-${files.length}-${format}.zip` : `quickdoc-${files.length}-${format}.zip`;
    if (files.length === 1) downloadBlob(files[0].blob, custom || files[0].name);
    else downloadBlob(zipStore(files.map(({ name, data }) => ({ name, data }))), zipName);
    toast(files.length === 1 ? `${format.toUpperCase()} downloaded.` : `${files.length} ${format.toUpperCase()} files in a ZIP.`);
  } catch (err) {
    console.warn('Image export failed', err);
    toast('The image renderer could not load. Use Print and Save as PDF instead.', 'bad');
  }
}

async function runExportDownload() {
  const docs = exportDocs.slice();
  const format = exportFormat;
  const paper = exportPaper;
  const opts = { scale: exportQuality === 'high' ? 2.5 : 2, name: exportBaseName() };
  if (!docs.length) return;
  closeModal();
  if (format === 'html') { downloadDocs(docs, opts); return; }
  if (format === 'pdf') { await exportPdf(docs, paper, opts); return; }
  await exportImages(docs, paper, format, opts);
}

function refreshExportPreview() {
  const holder = $('#exPreview');
  const first = exportDocs[0];
  if (!holder || !first) return;
  const doc = exportDocs[exportDocIndex] || first;
  const scroll = holder.scrollTop;
  const built = buildPagedSheet({ ...doc, effect: exportEffect }, exportPaper);
  if (built) holder.replaceChildren(built.el);
  holder.scrollTop = scroll;
  $$('.ex-doc-tab').forEach((btn) => btn.classList.toggle('on', +btn.dataset.idx === exportDocIndex));
  $$('.fx-card').forEach((card) => {
    const on = card.dataset.fxPick === exportEffect;
    card.classList.toggle('on', on);
    card.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  const current = effectById(exportEffect);
  const count = exportDocs.length;
  const mixed = new Set(exportDocs.map((d) => d.effect || '')).size > 1;
  const name = $('#exFinishName');
  if (name) name.textContent = `${current ? current.label : 'Clean paper'}${count > 1 ? (mixed ? ' · mixed' : ` · all ${count}`) : ''}`;
  const note = $('#exNote');
  if (note) {
    note.textContent = mixed
      ? 'These documents have different finishes. Choosing one applies it to all of them.'
      : 'Keep clean paper, or print it as a copy, an old file or a damaged page. The finish applies to the PDF and to every image format.';
  }
  const paperName = $('#exPaperName');
  if (paperName) paperName.textContent = `${PAPERS[exportPaper].label} · ${PAPERS[exportPaper].note}`;
  const paperSelect = $('#exPaper');
  if (paperSelect) paperSelect.value = exportPaper;
  const qualitySelect = $('#exQuality');
  if (qualitySelect) qualitySelect.value = exportQuality;
  $$('.fmt-btn').forEach((btn) => {
    const on = btn.dataset.format === exportFormat;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  const meta = $('#exFileMeta');
  if (meta) meta.textContent = exportFileMeta();
  const download = $('#exDownload');
  if (download) download.innerHTML = `${icon('download')} ${exportDownloadLabel()}`;
  const pageMeta = $('#exPageMeta');
  if (pageMeta && built) pageMeta.textContent = `${built.count} page${built.count === 1 ? '' : 's'} · ${PAPERS[exportPaper].label}`;
  const docMetaEl = $('#exDocMeta');
  if (docMetaEl) docMetaEl.textContent = docMeta(ws, doc).title;
  const ext = $('#exExt');
  if (ext) ext.textContent = '.' + exportFormat;
}

/* ============================================================
   Modal plumbing
   ============================================================ */
let modalPrevFocus = null;

function openModal(html, cls) {
  const root = $('#modalRoot');
  const wasOpen = root.innerHTML.trim().length > 0;
  if (!wasOpen) modalPrevFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  root.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><div class="modal ${cls || ''}" role="dialog" aria-modal="true" tabindex="-1">${html}</div></div>`;
  document.body.classList.add('modal-open');
  const modal = root.querySelector('.modal');
  if (modal && !modal.contains(document.activeElement)) {
    try { modal.focus({ preventScroll: true }); } catch (err) { modal.focus(); }
  }
}
function closeModal() {
  const root = $('#modalRoot');
  const had = root.innerHTML.trim().length > 0;
  root.innerHTML = '';
  document.body.classList.remove('modal-open');
  openPanelKind = '';
  exportDocs = [];
  exportEffect = '';
  if (had && modalPrevFocus && document.contains(modalPrevFocus)) {
    try { modalPrevFocus.focus({ preventScroll: true }); } catch (err) { /* element gone */ }
  }
  modalPrevFocus = null;
}

/* ============================================================
   Panels — branding and sessions open over the page, blurred behind
   ============================================================ */
let openPanelKind = '';

function openPanel(kind) {
  openPanelKind = kind === 'brand' || kind === 'sessions' ? kind : '';
  paintPanel();
}

function paintPanel() {
  if (!openPanelKind) return;
  const isBrand = openPanelKind === 'brand';
  openModal(`
    <div class="modal-head">
      <div class="panel-title">
        <p class="kicker">${isBrand ? 'Identity' : 'Continuity'}</p>
        <h2>${isBrand ? 'Branding &amp; letterhead' : 'Sessions &amp; backups'}</h2>
      </div>
      <button class="icon-btn" type="button" data-action="close-modal" aria-label="Close">${icon('close')}</button>
    </div>
    <div class="modal-body panel-body">${isBrand ? viewBrand(true) : viewSessions(true)}</div>`,
    `panel-modal ${isBrand ? 'brand-panel' : 'sessions-panel'}`);
}

function refreshOpenPanel() {
  if (openPanelKind) paintPanel();
}

/* ============================================================
   First-run onboarding — always skippable
   ============================================================ */
const ONBOARD_KEY = 'quickdoc-onboard-v1';
const ONBOARD_STEPS = [
  {
    icon: 'brand',
    title: 'Start with your letterhead',
    copy: 'Your name, address, logo and accent colour sit behind every payslip, certificate and letter. Set it once in Branding and the whole library matches.',
    action: { label: 'Open branding now', popup: 'brand' },
  },
  {
    icon: 'sessions',
    title: 'Keep a way back',
    copy: 'Everything autosaves in this browser. Sessions adds named snapshots you can reload before a payroll run, and an export you can keep outside the browser.',
    action: { label: 'Open sessions now', popup: 'sessions' },
  },
  {
    icon: 'docs',
    title: 'Then make documents',
    copy: 'Pick a service, fill the form and watch the page update as you type. When a spreadsheet has one row per person, Create in bulk does the same work in a loop.',
    action: { label: 'Browse services', href: '#/services' },
  },
];
let onboardStep = 0;

function onboardingSeen() {
  try { return !!localStorage.getItem(ONBOARD_KEY); } catch (err) { return true; }
}

function dismissOnboarding() {
  try { localStorage.setItem(ONBOARD_KEY, new Date().toISOString()); } catch (err) { /* ignore */ }
  closeModal();
}

function paintOnboarding() {
  const step = ONBOARD_STEPS[onboardStep] || ONBOARD_STEPS[0];
  const last = onboardStep >= ONBOARD_STEPS.length - 1;
  const action = step.action && step.action.popup
    ? `<button class="btn" type="button" data-popup="${step.action.popup}">${esc(step.action.label)}</button>`
    : step.action && step.action.href
      ? `<a class="btn" href="${step.action.href}" data-action="onboard-finish">${esc(step.action.label)}</a>`
      : '';
  openModal(`
    <div class="modal-head">
      <div class="panel-title"><p class="kicker">Getting started</p><h2>${esc(step.title)}</h2></div>
      <button class="icon-btn" type="button" data-action="onboard-skip" aria-label="Skip the introduction">${icon('close')}</button>
    </div>
    <div class="modal-body onboard-body">
      <span class="onboard-art">${icon(step.icon)}</span>
      <p class="onboard-copy">${esc(step.copy)}</p>
      ${action ? `<div class="onboard-action">${action}</div>` : ''}
      <div class="onboard-dots" aria-hidden="true">
        ${ONBOARD_STEPS.map((_, i) => `<span class="${i === onboardStep ? 'on' : ''}"></span>`).join('')}
      </div>
      <div class="onboard-actions">
        <button class="btn ghost" type="button" data-action="onboard-skip">Skip</button>
        <span class="onboard-spacer"></span>
        ${onboardStep > 0 ? '<button class="btn ghost" type="button" data-action="onboard-back">Back</button>' : ''}
        ${last
          ? '<button class="btn primary" type="button" data-action="onboard-finish">Start using QuickDoc</button>'
          : '<button class="btn primary" type="button" data-action="onboard-next">Next</button>'}
      </div>
    </div>`, 'onboard-modal');
}

function maybeOnboarding() {
  if (onboardingSeen() || openPanelKind) return;
  if (document.querySelector('.modal')) return;
  if (['join', 'login', 'signup', 'account', 'share'].includes(parseRoute().view)) return;
  onboardStep = 0;
  paintOnboarding();
}

/* ============================================================
   Branding
   ============================================================ */
function viewBrand(embedded) {
  const b = ws.brand;
  return `
  <div class="${embedded ? 'panel-inner' : 'page'}">
    ${embedded ? '' : `<header class="page-head">
      <div>
        <p class="kicker">Identity</p>
        <h1>Branding</h1>
        <p class="lede">One letterhead feeds every document: payslips, letters, certificates, marksheets and degrees.</p>
      </div>
    </header>`}

    <div class="brand-grid">
      <section class="card">
        <h2>Organisation</h2>
        <div class="grid2">
          <label class="field span2"><span>Legal name</span><input data-path="brand.name" value="${esc(b.name)}" /></label>
          <label class="field"><span>Short name</span><input data-path="brand.shortName" value="${esc(b.shortName)}" /></label>
          <label class="field"><span>Tagline</span><input data-path="brand.tagline" value="${esc(b.tagline)}" /></label>
          <label class="field span2"><span>Registered address</span><textarea rows="2" data-path="brand.address">${esc(b.address)}</textarea></label>
          <label class="field"><span>City</span><input data-path="brand.city" value="${esc(b.city)}" /></label>
          <label class="field"><span>Phone</span><input data-path="brand.phone" value="${esc(b.phone)}" /></label>
          <label class="field"><span>Email</span><input data-path="brand.email" value="${esc(b.email)}" /></label>
          <label class="field"><span>Website</span><input data-path="brand.website" value="${esc(b.website)}" /></label>
          <label class="field"><span>CIN</span><input data-path="brand.cin" value="${esc(b.cin)}" /></label>
          <label class="field"><span>GSTIN</span><input data-path="brand.gstin" value="${esc(b.gstin)}" /></label>
        </div>
      </section>

      <section class="card">
        <h2>Signature block</h2>
        <div class="grid2">
          <label class="field"><span>Signatory name</span><input data-path="brand.signatoryName" value="${esc(b.signatoryName)}" /></label>
          <label class="field"><span>Designation</span><input data-path="brand.signatoryRole" value="${esc(b.signatoryRole)}" /></label>
          <label class="field span2"><span>Seal text (round stamp)</span><input data-path="brand.sealText" value="${esc(b.sealText)}" /></label>
          <label class="field"><span>Accent colour</span>
            <span class="color-row">
              <input type="color" data-path="brand.accent" value="${esc(b.accent || '#14315c')}" />
              <input data-path="brand.accent" value="${esc(b.accent || '#14315c')}" />
            </span>
          </label>
          <label class="field"><span>Footer note</span><input data-path="brand.footerNote" value="${esc(b.footerNote)}" placeholder="e.g. System generated document" /></label>
        </div>
        <p class="hint">The accent colour is applied to the letterhead rule, certificate border and table headers.</p>
      </section>

      <section class="card">
        <h2>Marks &amp; images</h2>
        <div class="upload-grid">
          ${uploadTile('logo', 'Logo', b.logo)}
          ${uploadTile('signature', 'Signature', b.signature)}
          ${uploadTile('stamp', 'Seal / stamp', b.stamp)}
        </div>
        <p class="hint">PNG with transparency works best. Images are downscaled to keep the workspace small; SVG is not accepted.</p>
      </section>

      <section class="card">
        <h2>Letterhead preview</h2>
        <div class="brand-preview">
          ${renderDocument(ws, ws.docs[0] || makeDoc('employmentCertificate', (ws.team[0] || {}).id))}
        </div>
      </section>
    </div>
  </div>`;
}

function uploadTile(kind, label, dataUrl) {
  return `<div class="upload-tile ${dataUrl ? 'has' : ''}">
    <div class="ut-preview">${dataUrl ? `<img src="${esc(dataUrl)}" alt="" />` : `<span>${esc(label[0])}</span>`}</div>
    <div class="ut-meta">
      <b>${esc(label)}</b>
      <div class="ut-actions">
        <button class="btn mini" data-action="upload-image" data-kind="${kind}">${dataUrl ? 'Replace' : 'Upload'}</button>
        ${dataUrl ? `<button class="btn mini danger" data-action="clear-image" data-kind="${kind}">Remove</button>` : ''}
      </div>
    </div>
  </div>`;
}

function uploadImage(kind) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = () => {
    const file = input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = kind === 'signature' ? 900 : 600;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const cx = canvas.getContext('2d');
        cx.drawImage(img, 0, 0, canvas.width, canvas.height);
        ws.brand[kind] = canvas.toDataURL('image/png');
        scheduleSave();
        render();
        toast(`${kind[0].toUpperCase() + kind.slice(1)} updated.`);
      };
      img.onerror = () => toast('That file could not be read as an image.', 'bad');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };
  input.click();
}

/* ============================================================
   Team roster
   ============================================================ */
function viewTeam() {
  return `
  <div class="page">
    <header class="page-head">
      <div>
        <p class="kicker">Roster</p>
        <h1>People</h1>
        <p class="lede">${ws.mode === 'individual' ? 'Individual mode — this is the person the documents are about.' : 'Everyone a document can be issued to. Payslips, letters and certificates pull their details from here.'}</p>
      </div>
      <div class="page-actions">
        <button class="btn primary" data-action="add-person">Add person</button>
      </div>
    </header>

    <div class="team-grid">
      ${ws.team.map((p) => `
      <section class="card person-edit">
        <div class="pe-head">
          <div class="avatar">${esc(initials(p.name))}</div>
          <div>
            <b>${esc(p.name || 'Unnamed person')}</b>
            <small>${esc(p.designation || '—')}${p.code ? ' · ' + esc(p.code) : ''}</small>
          </div>
          <button class="icon-btn danger" data-action="del-person" data-id="${p.id}" title="Remove">✕</button>
        </div>
        <div class="grid2">
          <label class="field"><span>Full name</span><input data-path="team.${p.id}.name" value="${esc(p.name)}" /></label>
          <label class="field"><span>Employee code</span><input data-path="team.${p.id}.code" value="${esc(p.code)}" /></label>
          <label class="field"><span>Designation</span><input data-path="team.${p.id}.designation" value="${esc(p.designation)}" /></label>
          <label class="field"><span>Department</span><input data-path="team.${p.id}.department" value="${esc(p.department)}" /></label>
          <label class="field"><span>Date of joining</span><input type="date" data-path="team.${p.id}.doj" value="${esc(p.doj)}" /></label>
          <label class="field"><span>Last working day</span><input type="date" data-path="team.${p.id}.dol" value="${esc(p.dol)}" /></label>
          <label class="field"><span>Location</span><input data-path="team.${p.id}.location" value="${esc(p.location)}" /></label>
          <label class="field"><span>Band / grade</span><input data-path="team.${p.id}.band" value="${esc(p.band)}" /></label>
          <label class="field"><span>PAN</span><input data-path="team.${p.id}.pan" value="${esc(p.pan)}" maxlength="10" /></label>
          <label class="field"><span>Parent / guardian</span><input data-path="team.${p.id}.guardian" value="${esc(p.guardian)}" /></label>
          <label class="field"><span>PF No</span><input data-path="team.${p.id}.pfNo" value="${esc(p.pfNo)}" /></label>
          <label class="field"><span>PF UAN</span><input data-path="team.${p.id}.pfUan" value="${esc(p.pfUan)}" /></label>
          <label class="field"><span>ESI No</span><input data-path="team.${p.id}.esiNo" value="${esc(p.esiNo)}" /></label>
          <label class="field"><span>Reporting to</span><input data-path="team.${p.id}.reportingTo" value="${esc(p.reportingTo)}" /></label>
          <label class="field"><span>Bank</span><input data-path="team.${p.id}.bankName" value="${esc(p.bankName)}" /></label>
          <label class="field"><span>Account no</span><input data-path="team.${p.id}.bankAccount" value="${esc(p.bankAccount)}" /></label>
          <label class="field"><span>Email</span><input data-path="team.${p.id}.email" value="${esc(p.email)}" /></label>
          <label class="field"><span>Phone</span><input data-path="team.${p.id}.phone" value="${esc(p.phone)}" /></label>
        </div>
        <p class="hint">${ws.docs.filter((d) => d.employeeId === p.id).length} document(s) issued.</p>
      </section>`).join('')}
    </div>
  </div>`;
}

function addPerson() {
  const p = normalizePerson({ name: 'New person', designation: '', department: '', doj: todayISO(), location: ws.brand.city });
  ws.team.push(p);
  scheduleSave();
  render();
  toast('Person added — fill in their details.');
}

function addPersonFromSidebar(form) {
  const data = new FormData(form);
  const name = String(data.get('name') || '').trim();
  if (!name) return;
  const p = normalizePerson({
    name, designation: String(data.get('designation') || '').trim(),
    doj: todayISO(), location: ws.brand.city,
  });
  ws.team.push(p);
  const doc = activeDoc();
  if (doc) doc.employeeId = p.id;
  sideTab = 'people';
  scheduleSave();
  render();
  toast(`${name} added — this document now uses them.`);
}

function deletePerson(id) {
  const count = ws.docs.filter((d) => d.employeeId === id).length;
  if (ws.team.length === 1) { toast('Keep at least one person on the roster.', 'bad'); return; }
  if (count && !confirm(`This person has ${count} document(s). Remove the person and keep the documents?`)) return;
  ws.team = ws.team.filter((p) => p.id !== id);
  const fallback = ws.team[0].id;
  ws.docs.forEach((d) => { if (d.employeeId === id) d.employeeId = fallback; });
  scheduleSave();
  render();
}

/* ============================================================
   Sessions
   ============================================================ */
function readSessions() {
  try {
    const raw = localStorage.getItem(APP.sessions);
    if (raw) return JSON.parse(raw);
    const old = APP.legacySessions && localStorage.getItem(APP.legacySessions);
    if (old) return JSON.parse(old);
  } catch (err) { /* fall through */ }
  return [];
}
function writeSessions(list) {
  try { localStorage.setItem(APP.sessions, JSON.stringify(list)); } catch (err) { toast('Could not save the session list.', 'bad'); }
}
const sessionCount = () => readSessions().length;

function saveSession() {
  const name = prompt('Name this session', `${ws.brand.shortName || 'Workspace'} — ${new Date().toLocaleDateString('en-IN')}`);
  if (!name) return;
  const list = readSessions();
  const payload = JSON.stringify(ws);
  list.unshift({ id: uid('ses'), name, savedAt: new Date().toISOString(), docs: ws.docs.length, size: payload.length, data: payload });
  writeSessions(list.slice(0, 25));
  render();
  toast('Session saved.');
}

function loadSession(id) {
  if (isReadOnly()) { toast('This workspace is view only.', 'bad'); return; }
  const list = readSessions();
  const item = list.find((s) => s.id === id);
  if (!item) return;
  if (!confirm(`Load “${item.name}”? The current workspace will be replaced (autosave has the latest state, but take a snapshot first if unsure).`)) return;
  ws = normalizeWorkspace(JSON.parse(item.data));
  resetDocTouch();
  scheduleSave();
  updateChrome();
  closeModal();
  location.hash = '#/';
  render();
  toast('Session loaded.');
}

function deleteSession(id) {
  if (!confirm('Delete this saved session?')) return;
  writeSessions(readSessions().filter((s) => s.id !== id));
  render();
}

/* the workspace file carries the books and snapshot list too, like cloud sync */
const BACKUP_EXTRA_KEYS = {
  invoicing: 'quickdoc-invoicing-v1',
  sessions: 'quickdoc-sessions-v1',
};

function readBackupExtras() {
  const extras = {};
  Object.entries(BACKUP_EXTRA_KEYS).forEach(([name, key]) => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') extras[name] = parsed;
    } catch (err) { /* ignore a broken local store */ }
  });
  return extras;
}

function writeBackupExtras(extras) {
  if (!extras || typeof extras !== 'object') return;
  Object.entries(BACKUP_EXTRA_KEYS).forEach(([name, key]) => {
    if (extras[name] === undefined) return;
    try { localStorage.setItem(key, JSON.stringify(extras[name])); } catch (err) { /* storage may be full */ }
  });
}

function exportWorkspace() {
  const extras = readBackupExtras();
  const payload = Object.keys(extras).length ? { ...ws, __extras: extras } : ws;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `quickdoc-workspace-${safeName(ws.brand.shortName || 'workspace')}.json`);
  toast(`Workspace exported — ${ws.docs.length} document${ws.docs.length === 1 ? '' : 's'}${extras.invoicing ? ' and the invoicing books' : ''}.`);
}

function importWorkspace(file) {
  if (isReadOnly()) { toast('This workspace is view only.', 'bad'); return; }
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result));
      if (!data || !data.brand || !Array.isArray(data.docs)) { toast('That is not a QuickDoc workspace file.', 'bad'); return; }
      const extras = data.__extras && typeof data.__extras === 'object' ? data.__extras : null;
      const clean = { ...data };
      delete clean.__extras;
      ws = normalizeWorkspace(clean);
      resetDocTouch();
      if (extras) writeBackupExtras(extras);
      scheduleSave();
      updateChrome();
      location.hash = '#/';
      render();
      toast('Workspace imported' + (extras && extras.invoicing ? ' with the invoicing books.' : '.'));
    } catch (err) { toast('Could not read that JSON.', 'bad'); }
  };
  reader.readAsText(file);
}

function resetWorkspace() {
  if (isReadOnly() || (window.Cloud && Cloud.state && Cloud.state.activeTeamId)) {
    toast('Switch to your personal workspace before resetting the sample data.', 'bad');
    return;
  }
  if (!confirm('Replace the workspace with the sample Northwind data? Your documents will be lost.')) return;
  ws = seedWorkspace();
  resetDocTouch();
  scheduleSave();
  updateChrome();
  location.hash = '#/';
  render();
  toast('Workspace reset to the sample.');
}

function viewSessions(embedded) {
  const list = readSessions();
  return `
  <div class="${embedded ? 'panel-inner' : 'page'}">
    ${embedded ? `<div class="panel-lead">
      <p class="kicker">Continuity</p>
      <p>Work is autosaved to this browser after every edit. Take a named snapshot before a payroll run so you can return to it later.</p>
      <button class="btn primary" data-action="save-session">Save current session</button>
    </div>` : `<header class="page-head">
      <div>
        <p class="kicker">Continuity</p>
        <h1>Sessions &amp; backups</h1>
        <p class="lede">Work is autosaved to this browser after every edit. Take a named snapshot before a payroll run so you can return to it later.</p>
      </div>
      <div class="page-actions">
        <button class="btn primary" data-action="save-session">Save current session</button>
      </div>
    </header>`}

    <section class="card">
      <h2>This session</h2>
      <div class="fact-grid">
        <div><span>Workspace</span><b>${esc(ws.brand.name)}</b></div>
        <div><span>Documents</span><b>${ws.docs.length}</b></div>
        <div><span>People</span><b>${ws.team.length}</b></div>
        <div><span>Last autosave</span><b>${lastSaved.toLocaleString('en-IN')}</b></div>
        <div><span>Storage used</span><b>${(JSON.stringify(ws).length / 1024).toFixed(1)} KB</b></div>
        <div><span>Mode</span><b>${ws.mode === 'individual' ? 'Individual' : 'Company'}</b></div>
      </div>
      <div class="row-btns">
        <button class="btn" data-action="export-session">Export workspace JSON</button>
        <label class="btn" for="fileImport">Import workspace JSON</label>
        <button class="btn danger" data-action="reset-workspace">Reset to sample data</button>
      </div>
      <p class="hint">The export holds your letterhead, roster, documents, sets, invoicing books and saved snapshots. Importing replaces this workspace with the file.</p>
    </section>

    <section class="card">
      <h2>Snapshots</h2>
      ${list.length ? `<div class="session-list">
        ${list.map((s) => `<div class="session-item">
          <div>
            <b>${esc(s.name)}</b>
            <small>${new Date(s.savedAt).toLocaleString('en-IN')} · ${s.docs} documents · ${(s.size / 1024).toFixed(1)} KB</small>
          </div>
          <div class="session-actions">
            <button class="btn mini" data-action="load-session" data-id="${s.id}">Load</button>
            <button class="btn mini danger" data-action="del-session" data-id="${s.id}">Delete</button>
          </div>
        </div>`).join('')}
      </div>` : mascotScene({
        compact: true,
        title: 'No snapshots yet',
        copy: 'Save the current workspace before a payroll run or a big immigration set, so you can come back to it.',
        actions: '<button class="btn mini primary" data-action="save-session">Save a snapshot</button>',
      })}
    </section>
  </div>`;
}

/* ============================================================
   Print
   ============================================================ */
const PRINT_MARGINS = {
  narrow: { mm: 8, label: 'Narrow', note: '8 mm' },
  normal: { mm: 11, label: 'Normal', note: '11 mm' },
  wide: { mm: 16, label: 'Wide', note: '16 mm' },
};
let printDocsList = [];
let printDocIndex = 0;
let printPaper = 'a4';
let printMargins = 'normal';
let printEffect = '';

function openPrintModal(docs, opts = {}) {
  const list = (docs || []).filter(Boolean);
  if (!list.length) return;
  printDocsList = list.filter((d, i) => list.findIndex((x) => x.id === d.id) === i);
  const first = printDocsList[0];
  printDocIndex = 0;
  printPaper = opts.paper && PAPERS[opts.paper] ? opts.paper : docPaper(first);
  const savedOutput = (ws.prefs && ws.prefs.output) || {};
  printMargins = opts.margins && PRINT_MARGINS[opts.margins]
    ? opts.margins
    : (PRINT_MARGINS[savedOutput.margins] ? savedOutput.margins : 'normal');
  printEffect = opts.effect !== undefined ? opts.effect : (first.effect || '');
  const count = printDocsList.length;
  openModal(`
    <div class="modal-head export-head">
      <div>
        <h2>${count === 1 ? 'Print document' : `Print ${count} documents`}</h2>
        <p>${esc(docTypeTitle(first))}${count === 1 ? ` · ${esc(docPerson(first))}` : ' · every document prints with these settings'}</p>
      </div>
      <button class="icon-btn" data-action="close-modal" aria-label="Close">${icon('close')}</button>
    </div>
    <div class="modal-body ex-body pr-body">
      <div class="ex-preview-wrap">
        <div class="ex-preview-head"><span>Page preview</span><b id="prPaperName">${esc(PAPERS[printPaper].label)} · ${esc(PAPERS[printPaper].note)}</b></div>
        <div class="ex-doc-tabs" id="prDocTabs">${count > 1 ? printDocsList.map((d, i) => `<button type="button" class="ex-doc-tab ${i === 0 ? 'on' : ''}" data-action="pr-doc" data-idx="${i}" title="${esc(docMeta(ws, d).title)}">${esc(docMeta(ws, d).title)}</button>`).join('') : ''}</div>
        <div class="ex-preview pr-preview" id="prPreview"></div>
        <div class="ex-preview-foot"><span id="prPageMeta"></span><span id="prDocMeta">${count === 1 ? esc(docMeta(ws, first).title) : `${count} documents`}</span></div>
      </div>
      <div class="ex-side">
        <h3>Paper size</h3>
        <select id="prPaper" aria-label="Paper size">${paperOptions(printPaper)}</select>
        <h3>Margins</h3>
        <select id="prMargins" aria-label="Page margins">
          ${Object.entries(PRINT_MARGINS).map(([k, m]) => `<option value="${k}" ${printMargins === k ? 'selected' : ''}>${esc(m.label)} — ${esc(m.note)}</option>`).join('')}
        </select>
        <p class="ex-note">Margins stay white on all sides of the page. The preview matches the printed page count.</p>
        <div class="ex-metaline">
          <span id="prMarginNote">${esc(PRINT_MARGINS[printMargins].label)} margins · ${esc(PRINT_MARGINS[printMargins].note)}</span>
          <b id="prFileMeta">${esc(PAPERS[printPaper].short)}</b>
        </div>
        <div class="ex-actions">
          <button class="btn primary" data-action="pr-print" type="button">${icon('print')} Open print dialog</button>
          <button class="btn" data-action="pr-pdf" type="button">${icon('download')} Save as PDF</button>
        </div>
        <p class="ex-hint">The print dialog uses your system printers and browser print settings. Choose “Save as PDF” there for a paper copy, or use “Save as PDF” here to download a PDF file directly.</p>
      </div>
    </div>`, 'export-modal print-modal');
  refreshPrintPreview();
}

function refreshPrintPreview() {
  const holder = $('#prPreview');
  const doc = printDocsList[printDocIndex] || printDocsList[0];
  if (!holder || !doc) return;
  const scroll = holder.scrollTop;
  const built = buildPagedSheet({ ...doc, effect: printEffect }, printPaper);
  if (built) holder.replaceChildren(built.el);
  holder.scrollTop = scroll;
  $$('#prDocTabs .ex-doc-tab').forEach((btn) => btn.classList.toggle('on', +btn.dataset.idx === printDocIndex));
  const paperName = $('#prPaperName');
  if (paperName) paperName.textContent = `${PAPERS[printPaper].label} · ${PAPERS[printPaper].note}`;
  const paperSelect = $('#prPaper');
  if (paperSelect) paperSelect.value = printPaper;
  const marginSelect = $('#prMargins');
  if (marginSelect) marginSelect.value = printMargins;
  const meta = PRINT_MARGINS[printMargins] || PRINT_MARGINS.normal;
  const marginNote = $('#prMarginNote');
  if (marginNote) marginNote.textContent = `${meta.label} margins · ${meta.note}`;
  const fileMeta = $('#prFileMeta');
  if (fileMeta) fileMeta.textContent = PAPERS[printPaper].short;
  const pageMeta = $('#prPageMeta');
  if (pageMeta && built) pageMeta.textContent = `${built.count} page${built.count === 1 ? '' : 's'} · ${PAPERS[printPaper].label}`;
  const docMetaEl = $('#prDocMeta');
  if (docMetaEl) docMetaEl.textContent = docMeta(ws, doc).title;
}

function ensurePageStyle(paper, margins) {
  const key = PAPERS[paper] ? paper : 'a4';
  const m = PRINT_MARGINS[margins] || PRINT_MARGINS.normal;
  let el = document.getElementById('printPageStyle');
  if (!el) {
    el = document.createElement('style');
    el.id = 'printPageStyle';
    document.head.appendChild(el);
  }
  el.textContent = `@page{size:${PAPERS[key].css};margin:${m.mm}mm}`;
}

function printDocs(docs, opts = {}) {
  if (!docs || !docs.length) return;
  const chosenPaper = opts.paper && PAPERS[opts.paper] ? opts.paper : '';
  const list = chosenPaper ? docs.map((d) => ({ ...d, paper: chosenPaper })) : docs;
  ensurePageStyle(chosenPaper || docPaper(docs[0]), opts.margins);
  const root = $('#printRoot');
  root.innerHTML = list.map((d) => renderDocument(ws, d)).join('');
  document.body.classList.add('printing');
  const prevTitle = document.title;
  document.title = docs.length === 1 ? docMeta(ws, docs[0]).title : `${ws.brand.shortName || ws.brand.name} — ${docs.length} documents`;
  const done = () => {
    document.title = prevTitle;
    document.body.classList.remove('printing');
    root.innerHTML = '';
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 80);
}

/* ============================================================
   ZIP + per-document HTML download
   ============================================================ */
function currentStylesheet() {
  const chunks = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const rules = sheet.cssRules;
      chunks.push(Array.from(rules).map((r) => r.cssText).join('\n'));
    } catch (err) { /* cross-origin sheet, skip */ }
  }
  return chunks.join('\n');
}

function docHtml(doc) {
  const meta = docMeta(ws, doc);
  const css = currentStylesheet();
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8" />
<title>${esc(meta.title)}</title>
<meta name="author" content="${esc(meta.author)}" />
<meta name="description" content="${esc(meta.subject)}" />
<meta name="keywords" content="${esc(meta.keywords)}" />
<meta name="generator" content="QuickDoc tools" />
<meta name="dcterms.created" content="${esc(doc.createdAt || '')}" />
<style>
@page{size:${PAPERS[docPaper(doc)].css};margin:11mm}
html,body{background:#e8ecf2;margin:0;padding:24px}
${css}
body.export .doc-scale{max-width:794px;margin:0 auto}
@media print{html,body{background:#fff;padding:0}.no-print{display:none}}
</style>
</head>
<body class="export">
<div class="doc-scale">${renderDocument(ws, doc)}</div>
<div class="no-print" style="max-width:794px;margin:18px auto;font:12px system-ui;color:#5b6b7d">
Document metadata — title: ${esc(meta.title)} · author: ${esc(meta.author)} · subject: ${esc(meta.subject)}
</div>
</body></html>`;
}

async function downloadDocs(docs, opts = {}) {
  if (!docs || !docs.length) return;
  if (docs.length === 1) {
    const doc = docs[0];
    const meta = docMeta(ws, doc);
    downloadBlob(new Blob([docHtml(doc)], { type: 'text/html;charset=utf-8' }), `${opts.name || safeName(meta.title)}.html`);
    toast('Downloaded. Open it and print to PDF for a vector copy.');
    return;
  }
  toast(`Building ${docs.length} documents…`);
  const names = docs.map((doc, i) => `${pad(i + 1)}-${safeName(docMeta(ws, doc).title)}.html`);
  const files = docs.map((doc, i) => ({
    name: names[i],
    data: new TextEncoder().encode(docHtml(doc)),
  }));
  files.push({
    name: 'manifest.json',
    data: new TextEncoder().encode(JSON.stringify({
      workspace: ws.brand.name,
      generatedAt: new Date().toISOString(),
      generator: 'QuickDoc tools v' + APP.version,
      documents: docs.map((d, i) => {
        const m = docMeta(ws, d);
        const p = personOf(d);
        return {
          file: names[i],
          type: typeDef(d.type).label,
          title: m.title, author: m.author, subject: m.subject, keywords: m.keywords,
          person: p.name, reference: d.refNo || null,
          period: d.period ? monthLabel(d.period) : null,
          issued: fmtDate(d.date), pages: 'A4', createdAt: d.createdAt,
        };
      }),
    }, null, 2)),
  });
  files.push({
    name: 'README.txt',
    data: new TextEncoder().encode(`QuickDoc tools — ${docs.length} documents\n\nEach .html file is a self-contained, print-ready A4 document.\nOpen one and use your browser's Print → Save as PDF to make a PDF.\n\nmanifest.json carries the title, author, subject and keywords for every document.\nPDF metadata comes from the document title, so print from the file directly rather than from a viewer that rewrites it.\n`),
  });
  downloadBlob(zipStore(files), `${opts.name || `quickdoc-${safeName(ws.brand.shortName || 'documents')}`}-${docs.length}.zip`);
  toast(`${docs.length} documents downloaded as a ZIP.`);
}

function downloadBlob(blob, filename) {
  const fallback = () => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  // Writing through the save picker bypasses the browser's download manager,
  // so macOS never records this page's URL in the file's "Where from".
  if (typeof window.showSaveFilePicker !== 'function' || !window.isSecureContext) {
    fallback();
    return;
  }
  window.showSaveFilePicker({ suggestedName: filename })
    .then((handle) => handle.createWritable()
      .then((writable) => writable.write(blob).then(() => writable.close())))
    .catch((err) => {
      // A cancelled dialog means the user chose not to save; anything else
      // (no transient activation, picker blocked) falls back to a download.
      if (!err || err.name !== 'AbortError') fallback();
    });
}

/* ---------------- minimal store-only ZIP ---------------- */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function zipStore(files) {
  const encoder = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() / 2) & 31);
  const dosDate = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);

  files.forEach((file) => {
    const nameBytes = encoder.encode(file.name);
    const data = file.data instanceof Uint8Array ? file.data : encoder.encode(String(file.data));
    const crc = crc32(data);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    chunks.push(local, data);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    central.push(cd);
    offset += local.length + data.length;
  });

  const centralSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, end], { type: 'application/zip' });
}

/* ============================================================
   Sidebar rail
   ============================================================ */
const RAIL_GROUPS = [
  { id: 'workspace', label: 'Workspace', icon: 'grid', links: [
    { href: '#/team', nav: 'team', label: 'People', note: 'Roster & records', icon: 'people' },
    { href: '#/brand', nav: 'brand', label: 'Branding', note: 'Letterhead & marks', icon: 'brand', popup: 'brand' },
    { href: '#/invoices', nav: 'invoices', label: 'Invoicing', note: 'Invoices, bills, books', icon: 'invoice' },
    { href: '#/sessions', nav: 'sessions', label: 'Sessions', note: 'Snapshots & backups', icon: 'sessions', popup: 'sessions' },
  ] },
  { id: 'tools', label: 'Tools', icon: 'sliders', links: [
    { href: '#/bulk', nav: 'bulk', label: 'Create in bulk', note: 'One document, many rows', icon: 'layers' },
    { href: '#/guide', nav: 'guide', label: 'Guided setup', note: 'Build a document set', icon: 'award' },
    { href: '#/scan', nav: 'scan', label: 'Scan & OCR', note: 'Capture a page', icon: 'scan' },
    { href: '#/pdftools', nav: 'pdftools', label: 'PDF studio', note: 'Edit, split, sign', icon: 'pen' },
    { href: '#/emailsig', nav: 'emailsig', label: 'Email signature', note: 'Build one visually', icon: 'mail' },
    { href: '#/filetools', nav: 'filetools', label: 'File tools', note: 'Metadata & passwords', icon: 'pdf' },
    { href: '#/documents', nav: 'documents', label: 'Library', note: 'Saved documents', icon: 'docs' },
    { href: '#/services', nav: 'services', label: 'All services', note: 'The full catalogue', icon: 'grid' },
  ] },
];

function railPrefs() {
  try { return JSON.parse(localStorage.getItem(RAIL_KEY)) || {}; } catch (err) { return {}; }
}

function saveRailPrefs(patch) {
  try { localStorage.setItem(RAIL_KEY, JSON.stringify({ ...railPrefs(), ...patch })); } catch (err) { /* ignore */ }
}

function buildRail(route) {
  const holder = $('#railNav');
  if (!holder) return;
  const prefs = railPrefs();
  const closed = new Set(prefs.closed || []);
  const active = (key) => route.view === key || (route.view === 'doc' && key === 'documents');
  holder.innerHTML = RAIL_GROUPS.map((g) => `
    <div class="rail-group ${closed.has(g.id) ? 'is-closed' : ''}" data-rail-group="${g.id}">
      <button class="rail-group-btn" type="button" data-action="rail-group" data-group="${g.id}" aria-expanded="${!closed.has(g.id)}" title="${esc(g.label)}">
        ${icon(g.icon)}<span class="rg-label">${esc(g.label)}</span><span class="rg-caret" aria-hidden="true">⌄</span>
      </button>
      <div class="rail-list">
        ${g.links.map((l) => `<a class="rail-link ${active(l.nav) ? 'active' : ''}" href="${l.href}"${l.popup ? ` data-popup="${l.popup}"` : ''} title="${esc(l.label)}">
          ${icon(l.icon)}<span class="rl-text"><b>${esc(l.label)}</b><small>${esc(l.note)}</small></span>
        </a>`).join('')}
      </div>
    </div>`).join('');
  const pet = $('#railPet');
  if (pet && !pet.dataset.built) {
    pet.dataset.built = '1';
    pet.innerHTML = `${mascotSvg()}<p class="rail-pet-note">Pip files everything you finish.</p>`;
  }
}

function applyRail() {
  const prefs = railPrefs();
  document.body.classList.toggle('rail-collapsed', !!prefs.collapsed);
  const toggle = $('#railToggle');
  if (toggle) {
    toggle.setAttribute('aria-expanded', prefs.collapsed ? 'false' : 'true');
    toggle.title = prefs.collapsed ? 'Show the sidebar' : 'Hide the sidebar';
  }
}

function toggleRail() {
  if (window.matchMedia('(max-width: 1024px)').matches) {
    document.body.classList.toggle('rail-open');
    return;
  }
  const collapsed = !document.body.classList.contains('rail-collapsed');
  document.body.classList.toggle('rail-collapsed', collapsed);
  saveRailPrefs({ collapsed });
  applyRail();
  if (window.Motion) Motion.refresh();
}

function toggleRailGroup(el) {
  const group = el.closest('.rail-group');
  const id = el.dataset.group;
  if (!group) return;
  const isClosed = group.classList.toggle('is-closed');
  el.setAttribute('aria-expanded', isClosed ? 'false' : 'true');
  const closed = new Set(railPrefs().closed || []);
  if (isClosed) closed.add(id); else closed.delete(id);
  saveRailPrefs({ closed: Array.from(closed) });
}

/* ============================================================
   Chrome + boot
   ============================================================ */
function fillRegionSelect(select, list, value, blankLabel) {
  if (!select) return;
  select.innerHTML = (blankLabel ? `<option value="">${esc(blankLabel)}</option>` : '')
    + list.map((region) => `<option value="${esc(region.code)}">${esc((region.flag ? region.flag + ' ' : '') + region.name)}</option>`).join('');
  select.value = value || '';
}

function renderRegionPickers() {
  if (!window.QDCountry) return;
  const C = window.QDCountry;
  const userSelect = $('#userRegionSelect');
  const targetSelect = $('#targetRegionSelect');
  fillRegionSelect(userSelect, C.countries(), C.get(), '');
  fillRegionSelect(targetSelect, C.targets(), C.target(), '🌐 Any country');
  const userFlag = $('#userRegionFlag');
  const targetFlag = $('#targetRegionFlag');
  if (userFlag) userFlag.textContent = C.meta().flag || '🌐';
  if (targetFlag) targetFlag.textContent = C.targetMeta().flag || '🌐';
  if (userSelect) userSelect.title = C.sourceNote();
  if (targetSelect) targetSelect.title = C.targetNote();
}

function updateChrome() {
  document.documentElement.style.setProperty('--doc-accent', ws.brand.accent || '#14315c');
  document.title = ws.mode === 'individual'
    ? 'QuickDoc tools — Personal document studio'
    : 'QuickDoc tools — Company document studio';
  $('#modeSelect').value = ws.mode;
  renderSessionChip();
}

function renderSessionChip() {
  if (window.Cloud && Cloud.paintChip()) return;
  if (!window.QDSession) return;
  const demo = QDSession.get();
  const user = demo.user || {};
  const org = demo.org || {};
  const avatar = user.initials || QDSession.initials(user.name);
  const visits = Number(demo.visits || 0);
  const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  set('userAvatar', avatar);
  set('userAvatarMenu', avatar);
  set('userName', user.name || 'Demo user');
  set('userNameMenu', user.name || 'Demo user');
  set('userRole', user.role || org.name || 'Demo workspace');
  set('userEmail', user.email || 'demo@quickdoc.tools');
  set('userOrg', org.name || 'Demo workspace');
  set('userVisits', visits ? visits + (visits === 1 ? ' visit' : ' visits') : 'First visit');
}

/* the cloud module uses this to swap an account workspace back into the app */
window.QDCloudBridge = {
  snapshot: () => ws,
  context() {
    const route = parseRoute();
    return { view: route.view, docId: (activeDoc() || {}).id || '' };
  },
  adopt(data) {
    if (!data) return;
    ws = normalizeWorkspace(data);
    ws.updatedAt = data.updatedAt || ws.updatedAt;
    resetDocTouch();
    try { localStorage.setItem(APP.storage, JSON.stringify(ws)); } catch (err) { /* storage may be full */ }
    lastSaved = new Date();
    updateChrome();
    render();
  },
  afterAdopt() {
    const route = parseRoute();
    if (route.view === 'doc' && !ws.docs.some((d) => d.id === route.id)) {
      location.replace(ws.docs[0] ? '#/doc/' + ws.docs[0].id : '#/documents');
    }
  },
};

function viewScan() {
  if (!window.ScanView) return '<div class="page">Scanner module missing.</div>';
  window.__reamDocs = allDocs().map((d) => ({
    id: d.id,
    type: d.type,
    title: docTypeTitle(d),
    person: docPerson(d),
    date: fmtDate(d.date, 'short'),
    ref: d.refNo || '',
    label: `${typeDef(d.type).label} · ${docPerson(d)}${d.period ? ' · ' + monthLabel(d.period) : ''}`,
  }));
  window.__reamBrand = ws.brand;
  window.__reamVersion = APP.version;
  window.__reamAttach = (id, dataUrl, caption) => {
    const doc = ws.docs.find((d) => d.id === id);
    if (!doc) return;
    doc.annexures = doc.annexures || [];
    doc.annexures.push({ id: uid('anx'), dataUrl, caption: caption || '' });
    scheduleSave();
    toast('Attached to ' + docTypeTitle(doc) + '.');
    location.hash = '#/doc/' + id;
  };
  return window.ScanView.html();
}

document.addEventListener('DOMContentLoaded', () => {
  if (window.QDCountry) {
    const refreshRegions = (event) => {
      renderRegionPickers();
      const route = parseRoute();
      if (route.view === 'home') {
        const y = window.scrollY;
        render();
        window.scrollTo(0, y);
        return;
      }
      if (!window.GuideUI || !window.GuideUI.handles(route.view)) return;
      const manual = event.detail && event.detail.source === 'manual';
      if (manual && route.journey && !window.GuideUI.journeyAvailable(route.service, route.journey)) {
        navigate('#/guide/' + route.service);
        return;
      }
      const y = window.scrollY;
      render();
      window.scrollTo(0, y);
    };
    window.addEventListener('qd:country', refreshRegions);
    window.addEventListener('qd:target', refreshRegions);
    QDCountry.boot().then(renderRegionPickers);
  }
  window.addEventListener('qd:cloud', () => {
    if (parseRoute().view !== 'home') return;
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  });
  updateChrome();
  $('#saveState').textContent = 'Saved ' + lastSaved.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  if (window.QDSession) QDSession.touch(parseRoute().view, 'Opened the workspace');
  renderSessionChip();
  ensureStarterStamp();
  render();
  setTimeout(maybeOnboarding, 700);

  $('#app').addEventListener('input', onAppInput);
  const modalRootEl = $('#modalRoot');
  if (modalRootEl) modalRootEl.addEventListener('input', onAppInput);
  document.addEventListener('change', onAppChange);
  document.addEventListener('click', onAppClick);
  document.addEventListener('pointerdown', (e) => {
    if (e.target.closest && e.target.closest('#preview .stamp-mark[data-placement]')) startStampDrag(e);
  });
  document.addEventListener('dragstart', (e) => {
    if (e.target.closest && e.target.closest('#preview .stamp-mark')) e.preventDefault();
  });
  document.addEventListener('pointermove', (e) => {
    const ghost = $('#stampGhost');
    if (!ghost) return;
    if (!stampMode || !e.target.closest || !e.target.closest('#preview .page')) { ghost.hidden = true; return; }
    const stamp = activeStamp();
    if (!stamp) { ghost.hidden = true; return; }
    if (ghost.getAttribute('src') !== stamp.dataUrl) ghost.src = stamp.dataUrl;
    ghost.hidden = false;
    ghost.style.left = e.clientX + 'px';
    ghost.style.top = e.clientY + 'px';
  });
  document.addEventListener('submit', (e) => {
    const shareForm = e.target.closest('[data-share-password-form]');
    if (shareForm) {
      e.preventDefault();
      const password = String((shareForm.elements.password && shareForm.elements.password.value) || '');
      loadSharePage(shareSession.token, password);
      return;
    }
    const commentForm = e.target.closest('[data-share-comment-form]');
    if (commentForm) {
      e.preventDefault();
      submitShareComment(commentForm);
      return;
    }
    const form = e.target.closest('[data-add-person-form]');
    if (!form) return;
    e.preventDefault();
    addPersonFromSidebar(form);
  });

  /* ---------------- sidebar rail ---------------- */
  applyRail();
  buildRail(parseRoute());
  const railToggle = $('#railToggle');
  if (railToggle) railToggle.addEventListener('click', toggleRail);
  const railEl = $('#appRail');
  if (railEl) railEl.addEventListener('click', (e) => {
    if (e.target.closest('a[href^="#/"]')) document.body.classList.remove('rail-open');
  });
  /* on small screens the rail is an overlay: tapping beside it dismisses it */
  document.addEventListener('click', (e) => {
    if (!document.body.classList.contains('rail-open')) return;
    if (e.target.closest('#appRail') || e.target.closest('#railToggle')) return;
    document.body.classList.remove('rail-open');
  });
  if (window.Motion) Motion.sync(parseRoute().view);

  $('#modeSelect').addEventListener('change', (e) => {
    if (isReadOnly()) { e.target.value = ws.mode; return; }
    ws.mode = e.target.value;
    scheduleSave();
    updateChrome();
    if (parseRoute().view === 'home') render();
  });

  $('#btnExport').addEventListener('click', exportWorkspace);
  $('#fileImport').addEventListener('change', (e) => {
    if (isReadOnly()) { e.target.value = ''; toast('This workspace is view only.', 'bad'); return; }
    const file = e.target.files && e.target.files[0];
    if (file) importWorkspace(file);
    e.target.value = '';
  });

  /* ---------------- grouped nav menus ---------------- */
  const navMenus = [
    { btn: $('#workspaceNavBtn'), menu: $('#workspaceNavMenu') },
    { btn: $('#toolsNavBtn'), menu: $('#toolsNavMenu') },
  ].filter((group) => group.btn && group.menu);
  const closeNavMenu = (group) => {
    group.menu.hidden = true;
    group.btn.setAttribute('aria-expanded', 'false');
  };
  const closeNavMenus = (except) => {
    navMenus.forEach((group) => { if (group !== except) closeNavMenu(group); });
  };
  navMenus.forEach((group) => {
    group.btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = group.menu.hidden;
      closeNavMenus(group);
      group.menu.hidden = !open;
      group.btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    group.menu.addEventListener('click', (e) => { if (e.target.closest('a')) closeNavMenu(group); });
  });
  document.addEventListener('click', (e) => {
    navMenus.forEach((group) => {
      if (!group.menu.hidden && !group.menu.contains(e.target) && e.target !== group.btn) closeNavMenu(group);
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const modalHost = $('#modalRoot');
    if (modalHost && modalHost.innerHTML.trim()) {
      e.preventDefault();
      closeModal();
      return;
    }
    closeNavMenus();
    closeDrawer();
    closeDocSwitcher();
    if (stampMode) setStampMode(false);
    if (signMode) setSignMode(false);
    if (stampSel) { stampSel = ''; paintStampEditBar(); }
  });

  /* keep keyboard focus inside an open dialog */
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const modal = $('#modalRoot') && $('#modalRoot').querySelector('.modal');
    if (!modal) return;
    const items = $$('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', modal)
      .filter((n) => n.offsetParent !== null || n === document.activeElement);
    if (!items.length) { e.preventDefault(); modal.focus(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === modal || !modal.contains(active))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (active === last || active === modal || !modal.contains(active))) { e.preventDefault(); first.focus(); }
  });

  /* editor shortcuts: save, undo, redo and document search */
  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const key = e.key.toLowerCase();
    if (key === 's') {
      e.preventDefault();
      if (saveNow()) toast('Saved.');
      return;
    }
    if (key === 'k' && parseRoute().view === 'doc') {
      const search = $('#svcSearch');
      if (!search) {
        e.preventDefault();
        openDocSwitcher();
        return;
      }
    }
    if (parseRoute().view !== 'doc') return;
    const modalHost = $('#modalRoot');
    if (modalHost && modalHost.innerHTML.trim()) return;
    if (key === 'z' || key === 'y') {
      const wantRedo = key === 'y' || (key === 'z' && e.shiftKey);
      const direction = wantRedo ? 'redo' : 'undo';
      if (!canHistory(direction)) return;
      e.preventDefault();
      applyHistory(direction);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (!stampSel || parseRoute().view !== 'doc') return;
    const field = e.target.closest ? e.target.closest('input, textarea, select, [contenteditable="true"]') : null;
    if (field) return;
    const p = selectedStampPlacement();
    if (!p) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      stampSel = '';
      removeStampPlacement(p.id);
      return;
    }
    const step = e.shiftKey ? 2 : 0.5;
    if (e.key === 'ArrowLeft') p.x = Math.round(clamp(p.x - step, 2, 98) * 10) / 10;
    else if (e.key === 'ArrowRight') p.x = Math.round(clamp(p.x + step, 2, 98) * 10) / 10;
    else if (e.key === 'ArrowUp') p.y = Math.round(clamp(p.y - step, 1, 99) * 10) / 10;
    else if (e.key === 'ArrowDown') p.y = Math.round(clamp(p.y + step, 1, 99) * 10) / 10;
    else return;
    e.preventDefault();
    applyStampPlacementStyle(p);
    scheduleSave();
    refreshStampPanels();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const target = e.target.closest && e.target.closest('[data-action="share-sign-field"]');
    if (!target) return;
    e.preventDefault();
    openSignaturePad(target.dataset.field, parseRoute().view !== 'share');
  });

  /* ---------------- demo session chip ---------------- */
  const chip = $('#userChipBtn');
  const menu = $('#userMenu');
  const closeMenu = () => {
    if (!menu) return;
    menu.hidden = true;
    if (chip) chip.setAttribute('aria-expanded', 'false');
  };
  const openMenu = () => {
    if (!menu) return;
    menu.hidden = false;
    if (chip) chip.setAttribute('aria-expanded', 'true');
  };
  if (chip && menu) {
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      if (menu.hidden) openMenu(); else closeMenu();
    });
    document.addEventListener('click', (e) => {
      if (!menu.hidden && !menu.contains(e.target) && e.target !== chip) closeMenu();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
    menu.addEventListener('click', (e) => { if (e.target.closest('a')) closeMenu(); });
  }

  const resetDemo = (e) => {
    if (e) e.preventDefault();
    if (isReadOnly() || (window.Cloud && Cloud.state && Cloud.state.activeTeamId)) {
      closeMenu();
      toast('Switch to your personal workspace before resetting.', 'bad');
      return;
    }
    if (!confirm('Reset this workspace? Documents, sets, invoices and snapshots will be cleared and replaced with a fresh sample workspace. Your account copy is updated on the next save.')) return;
    if (window.QDSession) QDSession.reset();
    else {
      ['quickdoc-workspace-v1', 'quickdoc-invoicing-v1', 'quickdoc-sessions-v1', 'quickdoc-session-v1']
        .forEach((key) => { try { localStorage.removeItem(key); } catch (err) { /* ignore */ } });
    }
    closeMenu();
    toast('Demo workspace reset.');
    setTimeout(() => location.reload(), 250);
  };
  const userReset = $('#userReset');
  if (userReset) userReset.addEventListener('click', resetDemo);

  window.addEventListener('hashchange', () => {
    closeModal();
    closeMenu();
    closeNavMenus();
    closeDocSwitcher();
    previewZoomTouched = false;
    document.body.classList.remove('rail-open');
    render();
    if (window.QDSession) {
      const route = parseRoute();
      const labels = {
        home: 'Opened the workspace',
        services: 'Browsed all services',
        documents: 'Browsed all documents',
        invoices: 'Opened invoicing',
        filetools: 'Opened the file tools',
        scan: 'Opened the scanner',
        emailsig: 'Built an email signature',
        team: 'Opened the people roster',
        brand: 'Opened branding',
        sessions: 'Opened sessions',
        guide: 'Opened guided setup',
        pack: 'Worked through a document set',
        doc: 'Edited a document',
        invoice: 'Edited an invoice',
      };
      QDSession.touch(route.view, labels[route.view] || 'Moved around the workspace');
      renderSessionChip();
    }
    const q = $('#svcSearch');
    if (q) q.focus();
  });

  // hub search exists only after render; bind once here too
  document.addEventListener('input', (e) => {
    if (e.target.id === 'svcSearch') filterServices(e.target.value);
    if (e.target.id === 'newSearch') filterNewMenu(e.target.value);
    if (e.target.id === 'docSearch') liveDocSearch(e.target.value);
    if (e.target.id === 'drawerDocSearch') filterDrawerDocs(e.target.value);
    if (e.target.id === 'swSearch') filterSwitcherDocs(e.target.value);
  });

  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest ? e.target.closest('input, textarea, select, [contenteditable="true"]') : null;
    if (!typing && (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'))) {
      const search = $('#svcSearch');
      if (search) { e.preventDefault(); search.focus(); search.select(); }
      return;
    }
    if (e.target.id !== 'svcSearch') return;
    if (e.key === 'Escape') {
      e.target.value = '';
      filterServices('');
      return;
    }
    if (e.key === 'Enter') {
      const first = $$('#serviceGroups .svc-card').find((card) => card.offsetParent !== null && card.dataset.type);
      if (first) { e.preventDefault(); first.click(); }
    }
  });

  // preview zoom: Ctrl/Cmd + + − 0, plus bare + − when not typing in a field
  document.addEventListener('keydown', (e) => {
    if (!$('#preview .paged')) return;
    const field = e.target.closest ? e.target.closest('input, textarea, select, [contenteditable="true"]') : null;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && (e.key === '+' || e.key === '=')) { e.preventDefault(); stepPreviewZoom(0.1); return; }
    if (mod && e.key === '-') { e.preventDefault(); stepPreviewZoom(-0.1); return; }
    if (mod && e.key === '0') { e.preventDefault(); resetPreviewZoom(); return; }
    if (!mod && !field && (e.key === '+' || e.key === '=')) { e.preventDefault(); stepPreviewZoom(0.1); return; }
    if (!mod && !field && e.key === '-') { e.preventDefault(); stepPreviewZoom(-0.1); }
  });
  window.addEventListener('resize', () => {
    if (!previewZoomTouched) fitPreviewZoom();
    if (parseRoute().view === 'share') fitShareZoom();
  });

  if (window.Cloud) Cloud.boot(window.QDCloudBridge);

  window.addEventListener('beforeunload', () => {
    try { localStorage.setItem(APP.storage, JSON.stringify(ws)); } catch (err) { /* ignore */ }
  });
});

window.addEventListener('afterprint', () => {
  document.body.classList.remove('printing');
  const root = $('#printRoot');
  if (root) root.innerHTML = '';
});
