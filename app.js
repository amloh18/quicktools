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
let drawerTab = '';
let sideTab = 'docs';
let stampMode = false;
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
    packs: (Array.isArray(data.packs) ? data.packs : [])
      .filter((p) => p && p.id)
      .map((p) => ({
        id: p.id,
        service: p.service || '',
        journey: p.journey || '',
        label: p.label || 'Document set',
        personId: p.personId || '',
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
    prefs: { ...seed.prefs, ...(data.prefs || {}) },
    updatedAt: data.updatedAt || new Date().toISOString(),
  };
  if (!out.stamps.some((s) => s.id === out.activeStampId)) out.activeStampId = out.stamps[0] ? out.stamps[0].id : '';
  out.docs = (Array.isArray(data.docs) ? data.docs : []).filter((d) => d && d.id && DOC_TYPES[d.type]).map((d) => ({
    ...makeDocDefaults(d.type),
    ...d,
    paper: d.paper && PAPERS[d.paper] ? d.paper : defaultPaper(d.type),
    fields: { ...defaultFields(d.type), ...(d.fields || {}) },
    meta: { title: '', author: '', subject: '', keywords: '', ...(d.meta || {}) },
    annexures: Array.isArray(d.annexures) ? d.annexures : [],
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
    meta: { title: '', author: '', subject: '', keywords: '' }, annexures: [], stamps: [],
  };
  return base;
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

function scheduleSave() {
  $('#saveState').textContent = 'Saving…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    ws.updatedAt = new Date().toISOString();
    try {
      localStorage.setItem(APP.storage, JSON.stringify(ws));
      lastSaved = new Date();
      $('#saveState').textContent = 'Saved ' + lastSaved.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
      if (window.Cloud) Cloud.save(ws);
    } catch (err) {
      $('#saveState').textContent = 'Not saved';
      toast('Storage is full — remove a logo, a signature or old sessions.', 'bad');
    }
  }, 350);
}

const activeDoc = () => ws.docs.find((d) => d.id === ws.activeDocId) || null;
const personOf = (doc) => ws.team.find((p) => p.id === doc.employeeId) || ws.team[0] || { name: '' };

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
  if (window.Motion) Motion.sync(parseRoute().view);
}

function renderRoute() {
  const route = parseRoute();
  const app = $('#app');
  document.body.dataset.view = route.view;
  buildRail(route);

  if (route.view === 'new') {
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
  if (toolsBtn) toolsBtn.classList.toggle('active', ['scan', 'filetools'].includes(route.view));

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

  if (route.view === 'doc') {
    const doc = ws.docs.find((d) => d.id === route.id);
    if (!doc) { location.replace('#/documents'); return; }
    ws.activeDocId = doc.id;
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
   Landing hub
   ============================================================ */
/* fixed sample documents for the landing showcase — never the user's data */
function showcaseWorkspace() {
  const demo = seedWorkspace();
  const first = (demo.team[0] || {}).id;
  const second = (demo.team[1] || demo.team[0] || {}).id;
  const docs = [
    makePayslipDoc(first, '2026-03', {
      date: '2026-03-31', refNo: 'NW/PS/2026/031', place: demo.brand.city,
    }),
    makeDoc('experience', second, {
      refNo: 'NW/EXP/2026/014', date: '2026-09-30', place: demo.brand.city,
      fields: { lastWorkingDay: '2026-09-30', conduct: 'sincere, diligent and professional' },
    }),
    makeDoc('salaryCertificate', first, {
      refNo: 'NW/SAL/2026/022', date: '2026-10-05', place: demo.brand.city,
      fields: {
        monthlyGross: 38149, monthlyNet: 36149, annualCTC: 457788,
        purpose: 'for a rental application', bankName: 'HDFC Bank',
      },
    }),
    makeDoc('degree', second, {
      refNo: 'NW/DEG/2026/006', date: '2026-06-20', place: demo.brand.city,
      fields: {
        degreeName: 'Bachelor of Design', branch: 'Communication Design',
        honours: 'First Class with Distinction', year: '2026',
        rollNo: 'ND/BD/2022/031', institution: demo.brand.name,
        secondSignatory: 'REGISTRAR',
      },
    }),
  ];
  return { ws: demo, docs };
}

const SHOWCASE = [
  { label: 'Payslip', note: 'Earnings, deductions and net pay on one clean page.' },
  { label: 'Experience letter', note: 'Tenure, role and conduct, ready for a signature.' },
  { label: 'Salary certificate', note: 'Income proof for a loan, visa or rental.' },
  { label: 'Degree certificate', note: 'A formal award with seal and signatories.' },
];

function tickerHtml() {
  const types = window.TICKER_TYPES && window.TICKER_TYPES.length ? window.TICKER_TYPES : TYPE_ORDER.slice(0, 18);
  return types.map((t) => `<span class="qd-tick-chip">${typeIcon(t)}${esc(DOC_TYPES[t].label)}</span>`).join('');
}

function showcaseHtml() {
  const demo = showcaseWorkspace();
  return demo.docs.map((doc, i) => `
    <figure class="qd-mock" data-tilt data-reveal style="--i:${i}">
      <div class="qd-mock-frame" aria-hidden="true">
        <div class="qd-mock-paper">${renderDocument(demo.ws, doc)}</div>
      </div>
      <figcaption><b>${esc(SHOWCASE[i].label)}</b><span>${esc(SHOWCASE[i].note)}</span></figcaption>
    </figure>`).join('');
}

function topServicesHtml() {
  const top = [
    { type: 'payslip', iconName: 'rupee', title: 'Payslip', copy: 'Monthly salary statements with five layouts and a batch run for the whole roster.', meta: 'Payroll · batch ready' },
    { type: 'experience', iconName: 'star', title: 'Experience letter', copy: 'Certify tenure, designation and conduct without retyping the letterhead.', meta: 'Employment letters' },
    { type: 'salaryCertificate', iconName: 'award', title: 'Salary certificate', copy: 'Gross, net and annual CTC on letterhead, for loans, visas and rentals.', meta: 'Certificates' },
    { href: '#/invoices', iconName: 'invoice', title: 'Invoices', copy: 'GST, VAT and sales-tax invoices that configure themselves for the region.', meta: 'Invoicing & books' },
    { href: '#/scan', iconName: 'scan', title: 'Scan & OCR', copy: 'Clean up a phone photo and pull the text out, entirely in this tab.', meta: 'Capture' },
    { href: '#/filetools', iconName: 'pdf', title: 'Metadata & protection', copy: 'Edit or clone PDF metadata, apply AES-256, or recover a password you own.', meta: 'PDF · PNG · security' },
  ];
  return top.map((s, i) => s.href
    ? `<a class="svc-card tool" href="${s.href}" data-reveal style="--i:${i}">
        <span class="svc-icon">${icon(s.iconName)}</span>
        <h3>${esc(s.title)}</h3>
        <p>${esc(s.copy)}</p>
        <span class="svc-meta">${esc(s.meta)}</span>
      </a>`
    : `<button class="svc-card" data-action="new-doc" data-type="${s.type}" data-reveal style="--i:${i}">
        <span class="svc-icon">${icon(s.iconName)}</span>
        <h3>${esc(s.title)}</h3>
        <p>${esc(s.copy)}</p>
        <span class="svc-meta">${esc(s.meta)}</span>
      </button>`).join('');
}

function serviceGroupsHtml() {
  return GROUPS.map((g) => {
    if (g.id === 'tools') {
      return `<section class="group" data-group="tools">
        <div class="group-head"><h2>${g.label}</h2><p>${g.note}</p><span class="group-count">5 tools</span></div>
        <div class="cards">
          <a class="svc-card tool" href="#/scan">
            <span class="svc-icon">⌗</span>
            <h3>Scan &amp; OCR</h3>
            <p>Photograph a page, clean it up, pull out the text and attach it to any document.</p>
            <span class="svc-meta">Camera or file · JPG with EXIF</span>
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
      return `<button class="svc-card${i >= 8 ? ' svc-extra' : ''}" data-action="new-doc" data-type="${type}">
        <span class="svc-icon">${typeIcon(type)}</span>
        <h3>${esc(def.label)}</h3>
        <p>${esc(def.desc)}</p>
        <span class="svc-meta">${count ? `${count} saved` : 'Start from a template'}</span>
      </button>`;
    }).join('');
    return `<section class="group" data-group="${g.id}">
      <div class="group-head"><h2>${esc(g.label)}</h2><p>${esc(g.note)}</p><span class="group-count">${types.length} template${types.length === 1 ? '' : 's'}</span></div>
      <div class="cards">${cards}</div>
      ${types.length > 8 ? `<button class="btn ghost block-btn svc-more" type="button" data-action="svc-more">Show all ${types.length} templates</button>` : ''}
    </section>`;
  }).join('');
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
        <a class="btn qd-cta" href="#/documents">Open my documents</a>
      </div>
      <div class="qd-assurance" data-reveal style="--i:4">
        <span><i class="qd-tick">✓</i> No account needed</span>
        <span><i class="qd-tick">✓</i> Files stay in this tab</span>
        <span><i class="qd-tick">✓</i> Autosaved to this browser</span>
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

    <section class="qd-section" aria-labelledby="showcase-title">
      <div class="qd-section-head qd-center" data-reveal>
        <span class="qd-eyebrow">What you can make</span>
        <h2 id="showcase-title">Paperwork that already looks finished.</h2>
        <p>These are real examples from the same templates: one roster, one letterhead, and the fields that matter already in place.</p>
      </div>
      <div class="qd-mock-grid">${showcaseHtml()}</div>
    </section>

    <section class="qd-section" aria-labelledby="top-services-title">
      <div class="qd-section-head qd-center" data-reveal>
        <span class="qd-eyebrow">Most used</span>
        <h2 id="top-services-title">Start with the work that repeats.</h2>
        <p>The services teams reach for first. The full catalogue — payroll, letters, certificates, academics, invoicing and file tools — is one page away.</p>
      </div>
      <div class="cards qd-top-grid" data-reveal>${topServicesHtml()}</div>
      <div class="qd-more"><a class="qd-link" href="#/services">See every service →</a></div>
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
          <p>Payroll, employment letters, certificates, academia and invoices — each with the fields that matter.</p>
        </article>
        <article class="qd-step">
          <div class="qd-step-art qd-art-form">
            <span class="qd-field-line w-70"></span><span class="qd-field-line w-45"></span><span class="qd-field-line w-60"></span>
            <span class="qd-cursor"></span>
          </div>
          <span class="qd-step-no">03</span>
          <h3>Fill it once</h3>
          <p>Amounts, dates and body copy are editable in place. The live A4 preview updates as you type.</p>
        </article>
        <article class="qd-step">
          <div class="qd-step-art qd-art-export">
            <span class="qd-pdf-tile">PDF</span>
            <span class="qd-export-arrow">→</span>
            <span class="qd-export-check">✓</span>
          </div>
          <span class="qd-step-no">04</span>
          <h3>Print or download</h3>
          <p>Print one, print the run, or take a self-contained HTML file with the metadata already inside.</p>
        </article>
      </div>
    </section>

    <section class="qd-privacy qd-privacy-solo" data-reveal>
      <div class="qd-privacy-copy">
        <span class="qd-eyebrow">Privacy by design</span>
        <h2>Your files never<br />leave this tab.</h2>
        <p>QuickDoc is a static page. Documents are read into memory, changed in the browser and handed straight back as a download. There is no account and no server-side copy.</p>
        <div class="qd-privacy-points">
          <div><span>01</span><b>No upload</b><p>PDF and PNG work happens locally, including encryption.</p></div>
          <div><span>02</span><b>Session in the browser</b><p>The demo workspace lives in localStorage.</p></div>
          <div><span>03</span><b>Nothing to delete</b><p>Clear the workspace and the session is gone with it.</p></div>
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

    <div class="searchbar">
      <input id="svcSearch" type="search" placeholder="Search ${TYPE_ORDER.length} templates — rent agreement, purchase order, visa letter…" autocomplete="off" aria-label="Search services" />
      <span class="search-hint">${categories} categories · invoicing · tools</span>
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
  $$('#serviceGroups .group').forEach((section) => {
    const groupMatch = serviceFilter === 'all' || section.dataset.group === serviceFilter;
    let visible = 0;
    $$('.svc-card', section).forEach((card) => {
      const show = groupMatch && matchesQuery(card.textContent, terms);
      card.style.display = show ? '' : 'none';
      if (show) visible++;
    });
    section.style.display = visible ? '' : 'none';
    section.classList.toggle('svc-wide', visible > 0 && (!!query || serviceFilter !== 'all'));
    if (visible) openGroups++;
  });
  const empty = $('#svcEmpty');
  if (empty) empty.hidden = openGroups > 0;
}

/* ============================================================
   Documents list
   ============================================================ */
function viewDocuments() {
  const rows = allDocs().filter((d) => {
    if (filterState.type !== 'all' && d.type !== filterState.type) return false;
    if (filterState.emp !== 'all' && d.employeeId !== filterState.emp) return false;
    if (filterState.q) {
      const hay = [docTypeTitle(d), personLabel(d.employeeId), d.refNo, d.subject, monthLabel(d.period)].join(' ').toLowerCase();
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
        <button class="btn mini" data-action="bulk-zip" ${selectedIds.size ? '' : 'disabled'}>Download ZIP</button>
        <button class="btn mini danger" data-action="bulk-delete" ${selectedIds.size ? '' : 'disabled'}>Delete</button>
      </div>
    </div>

    <div class="lib-table">
      <div class="lib-row lib-head-row">
        <span></span><span>Document</span><span>Person</span><span>Reference</span><span>Date</span><span></span>
      </div>
      ${rows.length ? rows.map((d) => `
        <div class="lib-row ${selectedIds.has(d.id) ? 'sel' : ''}">
          <span><input type="checkbox" data-select="${d.id}" aria-label="Select ${esc(docTypeTitle(d))} for ${esc(personLabel(d.employeeId))}" ${selectedIds.has(d.id) ? 'checked' : ''} /></span>
          <span class="lib-doc">
            <a href="#/doc/${d.id}"><b>${esc(docTypeTitle(d))}</b></a>
            <small>${esc(d.subject || typeDef(d.type).label)}</small>
          </span>
          <span>${esc(personLabel(d.employeeId))}</span>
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

const SIDE_TABS = [['docs', 'Docs', 'docs'], ['people', 'People', 'people'], ['stamp', 'Stamp', 'stamp']];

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
            <div class="d-meta">${esc(personLabel(d.employeeId))}${d.refNo ? ' · ' + esc(d.refNo) : ''}</div>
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

function viewWorkspace(doc) {
  const t = typeDef(doc.type);
  const sameType = allDocs().filter((d) => d.type === doc.type);
  return `
  <div class="doc-page">
  <div class="layout">
    <aside class="sidebar">
      <div class="side-tabs" role="tablist" aria-label="Editor sidebar">
        ${SIDE_TABS.map(([key, label, ico]) => `
          <button class="side-tab ${sideTab === key ? 'on' : ''}" type="button" role="tab"
            aria-selected="${sideTab === key}" data-action="side-tab" data-tab="${key}" title="${esc(label)}">
            ${icon(ico)}<span>${esc(label)}</span>
          </button>`).join('')}
      </div>
      <div class="side-view">
        ${sideTab === 'people' ? sidePeople(doc) : sideTab === 'stamp' ? sideStamp(doc) : sideDocs(doc)}
      </div>
      <div class="panel open-static side-checks">
        <div class="panel-title">Checks</div>
        <div id="issueList"></div>
      </div>
    </aside>

    <section class="editor" id="editor">
      ${editorHtml(doc)}
    </section>

    <section class="preview-wrap">
      <div class="preview-head">
        <h2>Preview</h2>
        <div class="preview-tools">
          <span class="stamp-mode-chip" id="stampChip" ${stampMode ? '' : 'hidden'}>
            ${icon('stamp')} <span>Stamping — click a page</span>
            <button type="button" data-action="stamp-mode-toggle">Done</button>
          </span>
          <span class="paper-chip" title="Paper format">${icon('doc')} ${esc(PAPERS[docPaper(doc)].label)}</span>
          <span class="paper-chip" id="previewPageCount" title="Pages"></span>
          <button class="btn mini" data-action="print-doc" data-id="${doc.id}">${icon('print')} Print</button>
          <button class="btn mini primary" data-action="zip-doc" data-id="${doc.id}">${icon('download')} Download</button>
        </div>
      </div>
      <div class="preview" id="preview"></div>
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
        <a class="doc-tile ${d.id === doc.id ? 'is-on' : ''}" href="#/doc/${d.id}" role="listitem" title="${esc(docTypeTitle(d))} — ${esc(personLabel(d.employeeId))}">
          <span class="dt-thumb">${mockDocHtml(d)}</span>
          <b>${esc(docTypeTitle(d))}</b>
          <small>${esc(personLabel(d.employeeId))}</small>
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
  const accent = ws.brand.accent || '#c2683f';
  const name = String(personOf(doc).name || '').split(' ')[0];
  const line = (w) => `<i style="width:${w}%"></i>`;
  const body = doc.type === 'payslip'
    ? `<span class="md-rows">${'<span></span>'.repeat(4)}</span><span class="md-total"></span>`
    : t.layout === 'marksheet'
      ? `<span class="md-grid">${'<span></span>'.repeat(9)}</span>`
      : t.layout === 'certificate' || t.layout === 'degree'
        ? `<span class="md-cert"><b></b><em>${esc(name || 'Name')}</em>${line(72)}${line(56)}</span>`
        : `<span class="md-lines">${line(94)}${line(88)}${line(96)}${line(70)}${line(92)}${line(44)}</span>`;
  return `<span class="mock-doc" aria-hidden="true" style="--md-accent:${esc(accent)};height:${height}px">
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
        <a class="sw-doc ${d.id === doc.id ? 'is-on' : ''}" href="#/doc/${d.id}" role="listitem" data-sw-doc data-hay="${esc([docTypeTitle(d), personLabel(d.employeeId), d.refNo, d.type].join(' ').toLowerCase())}">
          <span class="sw-thumb">${mockDocHtml(d)}</span>
          <span class="sw-meta"><b>${esc(docTypeTitle(d))}</b><small>${esc(personLabel(d.employeeId))}</small><i>${esc(PAPERS[docPaper(d)].short)}${d.refNo ? ' · ' + esc(d.refNo) : ''}</i></span>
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
  closeDrawer();
  host.innerHTML = docSwitcherHtml(doc);
  document.body.classList.add('switcher-open');
  const search = $('#swSearch');
  if (search) setTimeout(() => search.focus(), 40);
}

function closeDocSwitcher() {
  const host = $('#switcherHost');
  if (host) host.innerHTML = '';
  document.body.classList.remove('switcher-open');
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
        <button class="btn mini" data-action="drawer" data-tab="people" title="People">${icon('people')} <span>People</span></button>
        <button class="btn mini" data-action="drawer" data-tab="documents" title="Documents">${icon('docs')} <span>Documents</span></button>
        <button class="btn mini" data-action="drawer" data-tab="brand" title="Branding">${icon('brand')} <span>Branding</span></button>
        <button class="btn mini" data-action="drawer" data-tab="stamp" title="Stamps">${icon('stamp')} <span>Stamp</span></button>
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
        ${doc.type === 'payslip' ? `<label class="field"><span>Layout</span>
          <select data-path="doc.template" data-rerender="1">
            ${Object.entries(PAYSLIP_TEMPLATES).map(([k, v]) => `<option value="${k}" ${doc.template === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}
          </select>
        </label>` : `<div class="field"><span>Paper default</span><input readonly value="${doc.type === 'marksheet' ? 'A5 — marksheets print on half a sheet' : 'A4 — the studio default'}" /></div>`}
      </div>
    `, { icon: 'doc', note: 'Who it is for, when it is issued and the sheet it prints on.' })}

    ${typeCards(doc, layout)}
    ${annexureEditor(doc)}
    ${metadataEditor(doc)}

    <p class="hint">Tokens like <code>{{name}}</code> resolve from the roster and this document when printed. Everything autosaves in this browser.</p>
  `;
}

function edCard(title, body, opts = {}) {
  return `
  <section class="ed-card">
    <div class="ed-card-head">
      <h3>${opts.icon ? icon(opts.icon) : ''}${esc(title)}</h3>
      ${opts.note ? `<p>${esc(opts.note)}</p>` : ''}
    </div>
    ${body}
  </section>`;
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
  `, { icon: 'rupee', note: 'Totals update as you type.' });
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
        <a class="drawer-row ${d.id === doc.id ? 'is-on' : ''}" href="#/doc/${d.id}" data-drawer-doc data-hay="${esc([docTypeTitle(d), personLabel(d.employeeId), d.refNo].join(' ').toLowerCase())}">
          <span class="dr-ico">${typeIcon(d.type)}</span>
          <span class="dr-copy"><b>${esc(docTypeTitle(d))}</b><small>${esc(personLabel(d.employeeId))}${d.refNo ? ' · ' + esc(d.refNo) : ''}</small></span>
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
  drawStamp(canvas, opts);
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
          kind: 'image',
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
    kind: 'made',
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
  doc.stamps = (doc.stamps || []).filter((p) => p.id !== id);
  scheduleSave();
  render();
}

function clearStampPlacements() {
  const doc = activeDoc();
  if (!doc || !(doc.stamps || []).length) return;
  doc.stamps = [];
  scheduleSave();
  render();
  toast('All stamps removed from this document.');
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
    mark.className = 'stamp-mark' + (slip === page.querySelector('.slip') ? ' stamp-drop' : '');
    mark.style.left = placement.x + '%';
    mark.style.top = placement.y + '%';
    mark.style.width = placement.w + '%';
    mark.style.setProperty('--rot', placement.rot + 'deg');
    const img = document.createElement('img');
    img.src = stamp.dataUrl;
    img.alt = '';
    mark.append(img);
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
  if (host) host.innerHTML = '';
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
    <label class="field"><span>Body</span>
      <textarea rows="12" data-path="doc.body" data-cursor="1" spellcheck="true">${esc(doc.body || '')}</textarea>
    </label>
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
function buildPagedSheet(doc, paper, flat) {
  const { pageH, zoom } = pageGeometry(paper || docPaper(doc));
  const stage = document.createElement('div');
  stage.className = 'export-stage';
  stage.setAttribute('aria-hidden', 'true');
  stage.innerHTML = renderDocument(ws, { ...doc, paper: paper || docPaper(doc) });
  document.body.appendChild(stage);
  const slip = stage.querySelector('.slip');
  if (!slip) { stage.remove(); return null; }
  slip.classList.add('export-flat');
  /* stamps are absolute overlays: they must not lengthen the paginated sheet */
  const stampLayerEl = slip.querySelector('.stamp-layer');
  if (stampLayerEl) stampLayerEl.style.display = 'none';
  const top = slip.getBoundingClientRect().top;
  const total = Math.max(slip.scrollHeight, Math.round(slip.getBoundingClientRect().height));
  const edges = [...new Set(
    [...slip.querySelectorAll('p, tr, li, h1, h2, h3, h4, .kv, .sig, .seal, .lh, .doc-meta, .totals, .ms-table, .cert-body > *, .l-body > *')]
      .map((n) => Math.round(n.getBoundingClientRect().bottom - top))
      .filter((v) => v > 24)
  )].sort((a, b) => a - b);
  const breaks = [0];
  let start = 0;
  while (start + pageH < total - 8 && breaks.length < 40) {
    const limit = start + pageH;
    const candidates = edges.filter((e) => e > start + pageH * 0.6 && e <= limit + 1);
    const next = candidates.length ? Math.max(...candidates) : limit;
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
function refreshPreview() {
  const holder = $('#preview');
  const doc = activeDoc();
  if (!holder || !doc) return;
  const built = buildPagedSheet(doc);
  if (built) holder.replaceChildren(built.el);
  const chip = $('#previewPageCount');
  if (chip && built) chip.textContent = `${built.count} page${built.count === 1 ? '' : 's'}`;
  if (previewZoomTouched) applyPreviewZoom(); else fitPreviewZoom();
  refreshIssues();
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

  if (window.GuideUI && window.GuideUI.onInput(el)) return;

  if (el.dataset.stampField) { onStampFieldInput(el); return; }

  if (el.dataset.path) {
    const isNum = el.dataset.num === '1' || el.type === 'number';
    const value = isNum ? num(el.value) : el.value;
    setByPath(el.dataset.path, value);
    if (el.dataset.path.startsWith('brand.')) {
      document.documentElement.style.setProperty('--doc-accent', ws.brand.accent || '#14315c');
    }
    scheduleSave();
    if (el.dataset.rerender === '1') { setTimeout(render, 0); return; }
    refreshPreview();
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
    row[k] = ['amount', 'max', 'obtained'].includes(k) ? num(el.value) : el.value;
    scheduleSave();
    refreshPreview();
    refreshSums();
  }
}

function onAppChange(e) {
  const el = e.target;

  if (el.dataset && el.dataset.stampField) { onStampFieldInput(el); return; }

  if (el.id === 'tplSelect') {
    // template choice lives on the document
    const doc = activeDoc();
    if (doc) { doc.template = el.value; scheduleSave(); refreshPreview(); }
    return;
  }

  if (el.id === 'exPaper') { exportPaper = PAPERS[el.value] ? el.value : 'a4'; refreshExportPreview(); return; }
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
  if (stampMode && e.target.closest('#preview .page')) {
    e.preventDefault();
    placeStampOnPage(e.target.closest('#preview .page'), e.clientX, e.clientY);
    return;
  }

  const pick = e.target.closest('[data-fx-pick]');
  if (pick) {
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

  if (action && window.GuideUI && window.GuideUI.onAction(action, el)) return;

  if (el.dataset.open) { location.hash = '#/doc/' + el.dataset.open; return; }

  // a click inside the dialog must not close it via the backdrop
  if (action === 'close-modal' && el.classList.contains('modal-backdrop') && e.target !== el) return;

  if (el.dataset.insert !== undefined) {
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
    sideTab = el.dataset.tab === 'people' ? 'people' : el.dataset.tab === 'stamp' ? 'stamp' : 'docs';
    render();
    return;
  }
  if (action === 'stamp-use') { useStamp(el.dataset.id); return; }
  if (action === 'stamp-import') { importStampImage(); return; }
  if (action === 'stamp-create') { createStampFromDraft(); return; }
  if (action === 'stamp-delete') { deleteStamp(el.dataset.id); return; }
  if (action === 'stamp-mode-toggle') { setStampMode(!stampMode); return; }
  if (action === 'stamp-remove') { removeStampPlacement(el.dataset.id); return; }
  if (action === 'stamp-clear') {
    if (confirm('Remove every stamp placed on this document?')) clearStampPlacements();
    return;
  }
  if (action === 'doc-switcher') { openDocSwitcher(); return; }
  if (action === 'close-switcher') { closeDocSwitcher(); return; }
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

  if (action === 'ex-download') {
    const docs = exportDocs.slice();
    closeModal();
    downloadDocs(docs);
    return;
  }

  if (action === 'ex-print') {
    const docs = exportDocs.slice();
    const paper = exportPaper;
    closeModal();
    printDocs(docs, { paper });
    return;
  }

  const doc = activeDoc();

  if (action === 'suggest-ref' && doc) {
    doc.refNo = suggestRef(ws, doc.type);
    scheduleSave(); render(); return;
  }

  if (action === 'add-row' && doc) {
    const which = el.dataset.row;
    if (which === 'subjects') doc.rows.push({ subject: '', max: 100, obtained: 0, grade: '' });
    else doc[which].push({ label: '', amount: 0 });
    scheduleSave(); render();
    const inputs = $$(`.row-item input[data-row="${which}"]`);
    if (inputs.length) inputs[inputs.length - 1].focus();
    return;
  }

  if (action === 'del-row' && doc) {
    const which = el.dataset.row;
    const arr = which === 'subjects' ? doc.rows : doc[which];
    arr.splice(+el.dataset.idx, 1);
    scheduleSave(); render(); return;
  }

  if (action === 'auto-grade' && doc) {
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
    doc.earnings = prev.earnings.map((r) => ({ ...r }));
    doc.deductions = prev.deductions.map((r) => ({ ...r }));
    scheduleSave(); render(); toast('Copied the structure from ' + monthLabel(prev.period) + '.');
    return;
  }

  if (action === 'apply-pay-structure' && doc) {
    const target = ws.docs.filter((d) => d.type === 'payslip' && d.employeeId === doc.employeeId && d.id !== doc.id);
    if (!target.length) { toast('No other payslips for this person yet.'); return; }
    if (!confirm(`Apply these earnings and deductions to ${target.length} other payslip(s)?`)) return;
    target.forEach((d) => {
      d.earnings = doc.earnings.map((r) => ({ ...r }));
      d.deductions = doc.deductions.map((r) => ({ ...r }));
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
    if (target) printDocs([target]);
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

  if (action === 'bulk-print') { printDocs(selectedDocs()); return; }
  if (action === 'bulk-zip') { openExportModal(selectedDocs()); return; }
  if (action === 'bulk-delete') {
    const list = selectedDocs();
    if (!list.length) return;
    if (!confirm(`Delete ${list.length} document(s)?`)) return;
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
}

function selectedDocs() {
  return allDocs().filter((d) => selectedIds.has(d.id));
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
    ? `${f.label} · ${PAPERS[exportPaper].short}`
    : `${exportDocs.length} files · ZIP`;
}

function exportDownloadLabel() {
  const f = exportFormatDef();
  return exportDocs.length === 1 ? `Download ${f.label}` : `Download ${exportDocs.length} ${f.label} (ZIP)`;
}

function openExportModal(docs) {
  const list = (docs || []).filter(Boolean);
  if (!list.length) return;
  exportDocs = list.filter((d, i) => list.findIndex((x) => x.id === d.id) === i);
  const first = exportDocs[0];
  exportEffect = first.effect || '';
  exportPaper = docPaper(first);
  if (!EXPORT_FORMATS.some((f) => f.id === exportFormat)) exportFormat = 'pdf';
  const mixed = new Set(exportDocs.map((d) => d.effect || '')).size > 1;
  const count = exportDocs.length;
  const current = effectById(exportEffect);
  openModal(`
    <div class="modal-head export-head">
      <div>
        <h2>${count === 1 ? 'Download document' : `Download ${count} documents`}</h2>
        <p>${esc(docTypeTitle(first))}${count === 1 ? ` · ${esc(personLabel(first.employeeId))}` : ' · one file per document, bundled in a ZIP'}</p>
      </div>
      <button class="icon-btn" data-action="close-modal" aria-label="Close">${icon('close')}</button>
    </div>
    <div class="modal-body ex-body">
      <div class="ex-preview-wrap">
        <div class="ex-preview-head"><span>Print preview</span><b id="exPaperName">${esc(PAPERS[exportPaper].label)} · ${esc(PAPERS[exportPaper].note)}</b></div>
        <div class="ex-preview" id="exPreview">
          <div class="doc-scale">${renderDocument(ws, { ...first, effect: exportEffect, paper: exportPaper })}</div>
        </div>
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
          <button class="btn" data-action="ex-print" type="button">${icon('print')} Print preview</button>
          <button class="btn primary" id="exDownload" data-action="ex-download" type="button">${icon('download')} ${exportDownloadLabel()}</button>
        </div>
        <p class="ex-hint">PDF and images are made in this tab with the chosen paper, filter and document metadata. Printing opens the browser dialog on the same paper size.</p>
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
      s.src = src;
      s.onload = () => resolve(true);
      s.onerror = () => reject(new Error('Could not load ' + src));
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

async function exportPdf(docs, paper) {
  try {
    toast('Rendering the PDF…');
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
      const { canvases } = await rasterisePages(doc, paper, 2);
      for (const canvas of canvases) {
        if (added) pdf.addPage([pw, ph], 'p');
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, pw, ph, undefined, 'FAST');
        added++;
      }
    }
    downloadBlob(pdf.output('blob'), `${safeName(docs.length === 1 ? meta.title : ws.brand.shortName || 'documents')}.pdf`);
    toast(docs.length === 1 ? 'PDF downloaded.' : `${docs.length} documents in one PDF.`);
  } catch (err) {
    console.warn('PDF export fell back to print', err);
    toast('The PDF renderer could not load — opening the print dialog instead.', 'bad');
    printDocs(docs, { paper });
  }
}

const canvasBlob = (canvas, type) => new Promise((resolve) => canvas.toBlob(resolve, type, 0.92));

async function exportImages(docs, paper, format) {
  const mime = format === 'png' ? 'image/png' : format === 'jpg' ? 'image/jpeg' : 'image/webp';
  try {
    toast(`Rendering ${docs.length === 1 ? 'the image' : docs.length + ' images'}…`);
    const files = [];
    for (const doc of docs) {
      const { canvases } = await rasterisePages(doc, paper, 2);
      const base = safeName(docMeta(ws, doc).title);
      for (let i = 0; i < canvases.length; i++) {
        const blob = await canvasBlob(canvases[i], mime);
        const name = canvases.length > 1 ? `${base}-p${i + 1}.${format}` : `${base}.${format}`;
        files.push({ name, data: new Uint8Array(await blob.arrayBuffer()), blob });
      }
    }
    if (files.length === 1) downloadBlob(files[0].blob, files[0].name);
    else downloadBlob(zipStore(files.map(({ name, data }) => ({ name, data }))), `quickdoc-${files.length}-${format}.zip`);
    toast(files.length === 1 ? `${format.toUpperCase()} downloaded.` : `${files.length} ${format.toUpperCase()} files in a ZIP.`);
  } catch (err) {
    console.warn('Image export failed', err);
    toast('The image renderer could not load. Use Print preview and Save as PDF instead.', 'bad');
  }
}

async function runExportDownload() {
  const docs = exportDocs.slice();
  const format = exportFormat;
  const paper = exportPaper;
  if (!docs.length) return;
  closeModal();
  if (format === 'html') { downloadDocs(docs); return; }
  if (format === 'pdf') { await exportPdf(docs, paper); return; }
  await exportImages(docs, paper, format);
}

function refreshExportPreview() {
  const holder = $('#exPreview');
  const first = exportDocs[0];
  if (!holder || !first) return;
  const built = buildPagedSheet({ ...first, effect: exportEffect }, exportPaper);
  if (built) holder.replaceChildren(built.el);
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
  $$('.fmt-btn').forEach((btn) => {
    const on = btn.dataset.format === exportFormat;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  const meta = $('#exFileMeta');
  if (meta) meta.textContent = exportFileMeta();
  const download = $('#exDownload');
  if (download) download.innerHTML = `${icon('download')} ${exportDownloadLabel()}`;
}

/* ============================================================
   Modal plumbing
   ============================================================ */
function openModal(html, cls) {
  const root = $('#modalRoot');
  root.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><div class="modal ${cls || ''}" role="dialog" aria-modal="true">${html}</div></div>`;
  document.body.classList.add('modal-open');
}
function closeModal() {
  $('#modalRoot').innerHTML = '';
  document.body.classList.remove('modal-open');
  exportDocs = [];
  exportEffect = '';
}

/* ============================================================
   Branding
   ============================================================ */
function viewBrand() {
  const b = ws.brand;
  return `
  <div class="page">
    <header class="page-head">
      <div>
        <p class="kicker">Identity</p>
        <h1>Branding</h1>
        <p class="lede">One letterhead feeds every document: payslips, letters, certificates, marksheets and degrees.</p>
      </div>
    </header>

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
  const list = readSessions();
  const item = list.find((s) => s.id === id);
  if (!item) return;
  if (!confirm(`Load “${item.name}”? The current workspace will be replaced (autosave has the latest state, but take a snapshot first if unsure).`)) return;
  ws = normalizeWorkspace(JSON.parse(item.data));
  scheduleSave();
  updateChrome();
  location.hash = '#/';
  render();
  toast('Session loaded.');
}

function deleteSession(id) {
  if (!confirm('Delete this saved session?')) return;
  writeSessions(readSessions().filter((s) => s.id !== id));
  render();
}

function exportWorkspace() {
  const blob = new Blob([JSON.stringify(ws, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `quickdoc-workspace-${safeName(ws.brand.shortName || 'workspace')}.json`);
}

function importWorkspace(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result));
      if (!data || !data.brand || !Array.isArray(data.docs)) { toast('That is not a QuickDoc workspace file.', 'bad'); return; }
      ws = normalizeWorkspace(data);
      scheduleSave();
      updateChrome();
      location.hash = '#/';
      render();
      toast('Workspace imported.');
    } catch (err) { toast('Could not read that JSON.', 'bad'); }
  };
  reader.readAsText(file);
}

function resetWorkspace() {
  if (!confirm('Replace the workspace with the sample Northwind data? Your documents will be lost.')) return;
  ws = seedWorkspace();
  scheduleSave();
  updateChrome();
  location.hash = '#/';
  render();
  toast('Workspace reset to the sample.');
}

function viewSessions() {
  const list = readSessions();
  return `
  <div class="page">
    <header class="page-head">
      <div>
        <p class="kicker">Continuity</p>
        <h1>Sessions &amp; backups</h1>
        <p class="lede">Work is autosaved to this browser after every edit. Take a named snapshot before a payroll run so you can return to it later.</p>
      </div>
      <div class="page-actions">
        <button class="btn primary" data-action="save-session">Save current session</button>
      </div>
    </header>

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
        <button class="btn danger" data-action="reset-workspace">Reset to sample data</button>
      </div>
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
function ensurePageStyle(paper) {
  const key = PAPERS[paper] ? paper : 'a4';
  let el = document.getElementById('printPageStyle');
  if (!el) {
    el = document.createElement('style');
    el.id = 'printPageStyle';
    document.head.appendChild(el);
  }
  el.textContent = `@page{size:${PAPERS[key].css};margin:11mm}`;
}

function printDocs(docs, opts = {}) {
  if (!docs || !docs.length) return;
  ensurePageStyle(opts.paper || docPaper(docs[0]));
  const root = $('#printRoot');
  root.innerHTML = docs.map((d) => renderDocument(ws, d)).join('');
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

async function downloadDocs(docs) {
  if (!docs || !docs.length) return;
  if (docs.length === 1) {
    const doc = docs[0];
    const meta = docMeta(ws, doc);
    downloadBlob(new Blob([docHtml(doc)], { type: 'text/html;charset=utf-8' }), `${safeName(meta.title)}.html`);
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
  downloadBlob(zipStore(files), `quickdoc-${safeName(ws.brand.shortName || 'documents')}-${docs.length}.zip`);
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
    { href: '#/brand', nav: 'brand', label: 'Branding', note: 'Letterhead & marks', icon: 'brand' },
    { href: '#/invoices', nav: 'invoices', label: 'Invoicing', note: 'Invoices, bills, books', icon: 'invoice' },
    { href: '#/sessions', nav: 'sessions', label: 'Sessions', note: 'Snapshots & backups', icon: 'sessions' },
  ] },
  { id: 'tools', label: 'Tools', icon: 'sliders', links: [
    { href: '#/guide', nav: 'guide', label: 'Guided setup', note: 'Build a document set', icon: 'award' },
    { href: '#/scan', nav: 'scan', label: 'Scan & OCR', note: 'Capture a page', icon: 'scan' },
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
        ${g.links.map((l) => `<a class="rail-link ${active(l.nav) ? 'active' : ''}" href="${l.href}" title="${esc(l.label)}">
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

/* the cloud module uses this to swap a VPS workspace back into the app */
window.QDCloudBridge = {
  snapshot: () => ws,
  adopt(data) {
    if (!data) return;
    ws = normalizeWorkspace(data);
    ws.updatedAt = data.updatedAt || ws.updatedAt;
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
    person: personLabel(d.employeeId),
    date: fmtDate(d.date, 'short'),
    ref: d.refNo || '',
    label: `${typeDef(d.type).label} · ${personLabel(d.employeeId)}${d.period ? ' · ' + monthLabel(d.period) : ''}`,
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
  updateChrome();
  $('#saveState').textContent = 'Saved ' + lastSaved.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  if (window.QDSession) QDSession.touch(parseRoute().view, 'Opened the workspace');
  renderSessionChip();
  ensureStarterStamp();
  render();

  $('#app').addEventListener('input', onAppInput);
  document.addEventListener('change', onAppChange);
  document.addEventListener('click', onAppClick);
  document.addEventListener('submit', (e) => {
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
    ws.mode = e.target.value;
    scheduleSave();
    updateChrome();
    if (parseRoute().view === 'home') render();
  });

  $('#btnExport').addEventListener('click', exportWorkspace);
  $('#fileImport').addEventListener('change', (e) => {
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
    closeNavMenus();
    closeDrawer();
    closeDocSwitcher();
    if (stampMode) setStampMode(false);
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
    if (!confirm('Reset this workspace? Documents, sets, invoices and snapshots will be cleared and replaced with a fresh sample workspace. VPS copies are overwritten on the next save.')) return;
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
  window.addEventListener('resize', () => { if (!previewZoomTouched) fitPreviewZoom(); });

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
