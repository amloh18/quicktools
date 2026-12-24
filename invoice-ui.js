/* ============================================================
   QuickDoc tools — Invoicing UI
   Sales invoices, purchase bills, receivables / payables ageing,
   bank reconciliation and the issuer / tax settings screen.
   ============================================================ */
'use strict';

const InvoiceUI = (function () {
  const E = InvoiceEngine;
  const esc = E.esc;
  const num = E.num;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const ui = {
    status: 'all',
    q: '',
    accountId: '',
    tab: 'doc',
    importing: false,
    statement: { scope: 'customer', partyId: '', from: '', to: '', opening: '' },
    sample: null,
  };
  let saveTimer = null;
  let currentRoute = { view: 'invoices' };

  const store = () => E.load();
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => E.persist(), 300);
  }

  /* The invoice default region follows the visitor's country until they
     explicitly pick a different region on the settings screen. */
  function countryCode() {
    return window.QDCountry && typeof window.QDCountry.get === 'function'
      ? String(window.QDCountry.get() || '').toUpperCase()
      : '';
  }

  function ownRegion() {
    const code = countryCode();
    return code && E.REGIONS[code] ? E.region(code) : null;
  }

  function syncRegionFromCountry() {
    const own = ownRegion();
    if (!own) return false;
    const s = store();
    if (s.regionPinned || s.defaultRegion === own.id) return false;
    s.defaultRegion = own.id;
    E.persist();
    return true;
  }

  /* ============================================================
     Small builders
     ============================================================ */
  const fld = (label, inner, hint) =>
    `<label class="ifield"><span>${esc(label)}${hint ? `<b>${esc(hint)}</b>` : ''}</span>${inner}</label>`;

  const txt = (path, val, attrs) =>
    `<input data-inv="set" data-path="${path}" type="text" value="${esc(val ?? '')}" ${attrs || ''} />`;
  const dt = (path, val) =>
    `<input data-inv="set" data-path="${path}" type="date" value="${esc(val ?? '')}" />`;
  const numb = (path, val, attrs) =>
    `<input data-inv="set" data-path="${path}" type="number" step="any" value="${val ?? 0}" ${attrs || ''} />`;
  const chk = (path, val, label) =>
    `<label class="icheck"><input data-inv="set" data-path="${path}" type="checkbox" ${val ? 'checked' : ''} /> <span>${esc(label)}</span></label>`;
  const sel = (path, options, val) =>
    `<select data-inv="set" data-path="${path}">${options.map((o) => {
      const [v, l] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(l)}</option>`;
    }).join('')}</select>`;

  const pill = (status) =>
    `<span class="pill st-${esc(status)}">${esc(E.STATUS_LABEL[status] || status)}</span>`;

  function section(title, body, extra) {
    return `<section class="ipanel"><h3>${esc(title)}${extra || ''}</h3>${body}</section>`;
  }

  /* ============================================================
     Routing surface
     ============================================================ */
  const VIEWS = ['invoices', 'bills', 'invoice', 'receivables', 'payables', 'reconcile', 'regions', 'statement', 'sample'];
  const handles = (view) => VIEWS.includes(view);

  function navKey(view) {
    if (view === 'invoices' || view === 'bills' || view === 'invoice') return 'invoices';
    if (view === 'receivables') return 'receivables';
    if (view === 'payables') return 'payables';
    if (view === 'reconcile') return 'reconcile';
    if (view === 'regions') return 'regions';
    if (view === 'statement') return 'invoices';
    if (view === 'sample') return 'reconcile';
    return view;
  }

  /* scale the A4 sheet down to the pane width, keeping true A4 proportions */
  let invFitBound = false;
  function fitInvSheets() {
    if (!invFitBound) {
      invFitBound = true;
      window.addEventListener('resize', () => fitInvSheets());
    }
    document.querySelectorAll('.inv-preview-scroll').forEach((wrap) => {
      const box = wrap.firstElementChild;
      if (!box) return;
      const avail = Math.max(220, wrap.clientWidth - 32);
      const z = Math.min(1, avail / 794);
      box.style.zoom = z.toFixed(4);
    });
  }

  let lastInvMountKey = '';

  function mount(route, app) {
    currentRoute = route;
    syncRegionFromCountry();
    const mountKey = `${route.view}:${route.id || ''}`;
    const sameView = Boolean(app.firstElementChild) && mountKey === lastInvMountKey;
    const winX = window.scrollX || 0;
    const winY = window.scrollY || 0;
    let focusId = '';
    let ss = null; let se = null;
    if (sameView && document.activeElement && app.contains(document.activeElement)) {
      focusId = document.activeElement.id || '';
      try { if (typeof document.activeElement.selectionStart === 'number') { ss = document.activeElement.selectionStart; se = document.activeElement.selectionEnd; } } catch (e) { /* ignore */ }
    }
    const s = store();
    let html = '';
    if (route.view === 'invoices') html = viewList(s, 'invoice');
    else if (route.view === 'bills') html = viewList(s, 'bill');
    else if (route.view === 'invoice') html = viewEditor(s, route.id);
    else if (route.view === 'receivables') html = viewAgeing(s, 'invoice');
    else if (route.view === 'payables') html = viewAgeing(s, 'bill');
    else if (route.view === 'reconcile') html = viewReconcile(s);
    else if (route.view === 'regions') html = viewRegions(s);
    else if (route.view === 'statement') html = viewStatement(s);
    else if (route.view === 'sample') html = viewSample(s);

    app.innerHTML = html;
    lastInvMountKey = mountKey;
    document.body.dataset.view = route.view;
    $$('#mainNav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === navKey(route.view)));
    if (route.view === 'invoice') refreshPreview();
    if (route.view === 'statement') refreshStatement();
    if (route.view === 'sample') refreshSamplePreview();
    requestAnimationFrame(fitInvSheets);
    if (sameView) {
      if (focusId) {
        const el = document.getElementById(focusId);
        if (el) {
          try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
          if (ss != null && typeof el.setSelectionRange === 'function') try { el.setSelectionRange(ss, se); } catch (e) { /* ignore */ }
        }
      }
      window.scrollTo(winX, winY);
    } else {
      window.scrollTo(0, 0);
    }
  }

  /* ============================================================
     Home hub card
     ============================================================ */
  function homeSection() {
    const s = store();
    const sales = s.invoices.filter((i) => (i.kind || 'invoice') !== 'bill');
    const billDocs = s.invoices.filter((i) => i.kind === 'bill');
    const open = sales.filter((i) => ['sent', 'partial', 'overdue'].includes(E.statusOf(s, i))).length;
    const openBills = billDocs.filter((i) => ['sent', 'partial', 'overdue'].includes(E.statusOf(s, i))).length;
    const recv = E.ageing(s, 'invoice').sums.total;
    const pay = E.ageing(s, 'bill').sums.total;
    const cur = E.region(s.defaultRegion).currency;
    return `
    <section class="group" data-group="invoicing">
      <div class="group-head"><h2>Invoicing &amp; books</h2><p>Region-aware tax invoices, purchase bills, receivables, payables and bank reconciliation.</p></div>
      <div class="cards">
        ${[
          ['#/invoices', 'rupee', 'Sales invoices', 'GST, VAT and sales-tax invoices that configure themselves for the country you sell in.', `${open} open · ${sales.length} total`],
          ['#/bills', 'upload', 'Purchase bills', 'Record what vendors bill you, claim input tax, and track what is still payable.', `${billDocs.length} bills recorded`],
          ['#/receivables', 'clock', 'Receivables', 'Ageing by 0–30, 31–60, 61–90 and 90+ days, with the total still owed by customers.', `${E.money(recv, cur)} · ${open} awaiting payment`],
          ['#/payables', 'sessions', 'Payables', 'The same ageing on the buying side — what you still owe vendors, and how late it is.', `${E.money(pay, cur)} · ${openBills} open bills`],
          ['#/reconcile', 'swap', 'Bank reconciliation', 'Import a CSV or PDF statement, match receipts to invoices, and see exactly what is still unexplained.', `${s.accounts.length} accounts · ${s.statementLines.length} lines`],
          ['#/statement', 'docs', 'Statement of account', 'A columnar debit / credit / balance statement for one customer or vendor, with opening b/f and closing c/f.', 'opening + movements = closing, checked'],
          ['#/regions', 'sliders', 'Tax &amp; issuer settings', 'Your letterhead, tax IDs, bank details and the default country whose rules new invoices follow.', `${esc(E.region(s.defaultRegion).country)} · ${esc(cur)}`],
        ].map(([href, ico, title, copy, meta], i) => `
          <a class="svc-card" href="${href}" style="--i:${i}">
            <span class="svc-art tone-${i % 4}" aria-hidden="true"><span class="svc-art-frame">${icon(ico)}</span></span>
            <span class="svc-body">
              <h3>${title}</h3>
              <p>${copy}</p>
              <span class="svc-meta">${meta}</span>
            </span>
          </a>`).join('')}
      </div>
    </section>`;
  }

  /* ============================================================
     List view (invoices / bills)
     ============================================================ */
  function viewList(s, kind) {
    const isBill = kind === 'bill';
    const all = s.invoices.filter((i) => (i.kind || 'invoice') === kind);
    const rows = all
      .filter((i) => ui.status === 'all' || E.statusOf(s, i) === ui.status)
      .filter((i) => {
        if (!ui.q) return true;
        const hay = [i.number, E.partyLabel(s, i), i.poNumber, i.ref].join(' ').toLowerCase();
        return hay.includes(ui.q.toLowerCase());
      })
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.createdAt).localeCompare(String(a.createdAt)));

    let total = 0;
    let due = 0;
    all.forEach((i) => {
      const t = E.totals(i, s);
      total += t.netPayable;
      due += Math.max(0, t.netPayable - E.paidFor(s, i.id));
    });
    const overdue = all.filter((i) => E.statusOf(s, i) === 'overdue').length;

    const statuses = [['all', 'All'], ['draft', 'Draft'], ['sent', 'Sent'], ['partial', 'Partly paid'], ['paid', 'Paid'], ['overdue', 'Overdue']];

    return `
    <div class="page wide">
      <header class="page-head">
        <div>
          <p class="kicker">${isBill ? 'Purchases' : 'Sales'} · ${E.region(s.defaultRegion).country}</p>
          <h1>${isBill ? 'Purchase bills' : 'Invoices'}</h1>
          <p class="lede">${isBill
    ? 'What your vendors billed you. Record input tax and keep payables ageing honest.'
    : 'Tax invoices generated from the rules of the country you are selling in, with the tax split worked out for you.'}</p>
        </div>
        <div class="page-actions">
          <a class="btn ghost" href="#/">← Services</a>
          <a class="btn ghost" href="#/${isBill ? 'invoices' : 'bills'}">${isBill ? 'Sales invoices' : 'Purchase bills'}</a>
          <a class="btn ghost" href="#/regions">Tax &amp; issuer settings</a>
          <button class="btn primary" data-inv-action="new" data-kind="${kind}">New ${isBill ? 'bill' : 'invoice'}</button>
        </div>
      </header>

      <div class="kpi-grid">
        <div class="kpi"><span>${isBill ? 'Billed' : 'Invoiced'}</span><b>${E.money(total, E.region(s.defaultRegion).currency)}</b><i>${all.length} documents</i></div>
        <div class="kpi"><span>${isBill ? 'Still payable' : 'Outstanding'}</span><b>${E.money(due, E.region(s.defaultRegion).currency)}</b><i>across ${all.filter((i) => E.paidFor(s, i.id) < E.totals(i, s).netPayable - 0.01).length} open</i></div>
        <div class="kpi warn"><span>Overdue</span><b>${overdue}</b><i>past the due date</i></div>
        <div class="kpi ok"><span>Paid</span><b>${all.filter((i) => E.statusOf(s, i) === 'paid').length}</b><i>settled in full</i></div>
      </div>

      <div class="list-toolbar">
        <input type="search" id="invSearch" value="${esc(ui.q)}" placeholder="Search number, party, PO…" />
        <div class="seg">
          ${statuses.map(([v, l]) => `<button class="seg-btn ${ui.status === v ? 'on' : ''}" data-inv-action="filter-status" data-value="${v}">${l}</button>`).join('')}
        </div>
      </div>

      <div class="inv-table-list">
        <div class="itl-head">
          <span>Number</span><span>${isBill ? 'Vendor' : 'Customer'}</span><span>Date</span><span>Due</span>
          <span class="ta-r">Total</span><span class="ta-r">Outstanding</span><span>Status</span><span></span>
        </div>
        ${rows.length ? rows.map((i) => {
    const t = E.totals(i, s);
    const paid = E.paidFor(s, i.id);
    const out = Math.max(0, t.netPayable - paid);
    return `<div class="itl-row" data-inv-action="open" data-id="${i.id}">
            <span class="itl-no">${esc(i.number || 'draft')}</span>
            <span class="itl-party">${esc(E.partyLabel(s, i))}</span>
            <span class="itl-date">${esc(E.fmtDate(i.date, E.region(i.regionId).dateOrder))}</span>
            <span class="itl-date">${esc(E.fmtDate(i.dueDate, E.region(i.regionId).dateOrder))}</span>
            <span class="ta-r num">${E.money(t.netPayable, t.currency)}</span>
            <span class="ta-r num ${out > 0 ? 'due' : ''}">${out > 0 ? E.money(out, t.currency) : '—'}</span>
            <span>${pill(E.statusOf(s, i, t))}</span>
            <span class="ta-r"><button class="icon-btn" data-inv-action="open" data-id="${i.id}" title="Open">→</button></span>
          </div>`;
  }).join('') : `<div class="empty-state">
            ${mascotScene({
              compact: true,
              center: true,
              title: isBill ? 'No purchase bills yet' : 'No invoices yet',
              copy: 'Start with one invoice. The region rules fill themselves in.',
              actions: `<button class="btn primary" data-inv-action="new" data-kind="${kind}">Create the first one</button>`,
            })}
          </div>`}
      </div>
    </div>`;
  }

  /* ============================================================
     Ageing view
     ============================================================ */
  function viewAgeing(s, kind) {
    const label = kind === 'bill' ? 'Payables' : 'Receivables';
    const res = E.ageing(s, kind);
    const currency = E.region(s.defaultRegion).currency;
    const buckets = [
      ['current', 'Not yet due', 'b0'],
      ['b1', '1–30 days', 'b1'],
      ['b2', '31–60 days', 'b2'],
      ['b3', '61–90 days', 'b3'],
      ['b4', '90+ days', 'b4'],
    ];
    const total = res.sums.total || 1;

    return `
    <div class="page wide">
      <header class="page-head">
        <div>
          <p class="kicker">${kind === 'bill' ? 'Accounts payable' : 'Accounts receivable'}</p>
          <h1>${label}</h1>
          <p class="lede">Ageing as at ${esc(E.fmtDate(res.asOf, 'dmy'))}. ${E.money(res.sums.total, currency)} is ${kind === 'bill' ? 'owed to vendors' : 'owed by customers'} across ${res.rows.length} open documents.</p>
        </div>
        <div class="page-actions">
          <a class="btn ghost" href="#/">← Services</a>
          <a class="btn ghost" href="#/${kind === 'bill' ? 'bills' : 'invoices'}">All ${kind === 'bill' ? 'bills' : 'invoices'}</a>
          <a class="btn ghost" href="#/statement">Statement of account</a>
          <button class="btn primary" data-inv-action="new" data-kind="${kind}">New ${kind === 'bill' ? 'bill' : 'invoice'}</button>
        </div>
      </header>

      <div class="kpi-grid five">
        ${buckets.map(([k, l]) => `<div class="kpi ${k === 'b4' ? 'warn' : ''}">
          <span>${l}</span><b>${E.money(res.sums[k], currency)}</b>
          <i>${((res.sums[k] / total) * 100).toFixed(0)}% of the book</i>
        </div>`).join('')}
      </div>

      <div class="aging-bar" role="img" aria-label="Ageing distribution">
        ${buckets.map(([k, l]) => (res.sums[k] ? `<span class="ab-${k}" style="width:${(res.sums[k] / total * 100).toFixed(2)}%" title="${l}: ${E.money(res.sums[k], currency)}"></span>` : '')).join('')}
      </div>

      <div class="inv-table-list">
        <div class="itl-head">
          <span>Number</span><span>${kind === 'bill' ? 'Vendor' : 'Customer'}</span><span>Date</span><span>Due</span>
          <span class="ta-r">Outstanding</span><span class="ta-r">Age</span><span>Bucket</span><span></span>
        </div>
        ${res.rows.length ? res.rows.sort((a, b) => b.daysOverdue - a.daysOverdue).map((r) => `
          <div class="itl-row" data-inv-action="open" data-id="${r.inv.id}">
            <span class="itl-no">${esc(r.inv.number)}</span>
            <span class="itl-party">${esc(E.partyLabel(s, r.inv))}</span>
            <span class="itl-date">${esc(E.fmtDate(r.inv.date, E.region(r.inv.regionId).dateOrder))}</span>
            <span class="itl-date">${esc(E.fmtDate(r.inv.dueDate, E.region(r.inv.regionId).dateOrder))}</span>
            <span class="ta-r num">${E.money(r.due, r.totals.currency)}</span>
            <span class="ta-r num ${r.daysOverdue > 0 ? 'due' : ''}">${r.daysOverdue > 0 ? r.daysOverdue + ' d' : '—'}</span>
            <span><span class="bucket b-${r.bucket}">${buckets.find((b) => b[0] === r.bucket)[1]}</span></span>
            <span class="ta-r"><button class="icon-btn" data-inv-action="open" data-id="${r.inv.id}">→</button></span>
          </div>`).join('') : '<div class="empty-state"><p>Nothing outstanding. The book is clean.</p></div>'}
      </div>
    </div>`;
  }

  /* ============================================================
     Statement of account
     ============================================================ */
  const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  function rangePreset(kind) {
    const today = E.todayISO();
    const d = new Date(today + 'T00:00:00');
    const y = d.getFullYear();
    const m = d.getMonth();
    if (kind === 'month') return { from: isoOf(new Date(y, m, 1)), to: today };
    if (kind === 'last') return { from: isoOf(new Date(y, m - 1, 1)), to: isoOf(new Date(y, m, 0)) };
    if (kind === 'quarter') return { from: isoOf(new Date(y, Math.floor(m / 3) * 3, 1)), to: today };
    if (kind === 'ytd') return { from: `${y}-01-01`, to: today };
    return { from: '', to: '' };
  }

  const partiesFor = (s, scope) => {
    const kind = scope === 'vendor' ? 'bill' : 'invoice';
    const ids = new Set(s.invoices
      .filter((i) => (i.kind || 'invoice') === kind && i.status !== 'void')
      .map((i) => i.customerId)
      .filter(Boolean));
    return s.customers.filter((c) => ids.has(c.id));
  };

  function statementOpts(s) {
    const st = ui.statement;
    const list = partiesFor(s, st.scope);
    if (!st.partyId || !list.some((c) => c.id === st.partyId)) {
      st.partyId = list.length ? list[0].id : ((s.customers[0] || {}).id || '');
    }
    return { scope: st.scope, partyId: st.partyId, from: st.from, to: st.to, opening: st.opening };
  }

  function viewStatement(s) {
    const opts = statementOpts(s);
    const list = partiesFor(s, opts.scope);
    const model = E.statementFor(s, opts);
    const reg = E.region(model.regionId);

    if (!list.length) {
      return `
      <div class="page wide">
        <header class="page-head">
          <div>
            <p class="kicker">Books · Ledger</p><h1>Statement of account</h1>
            <p class="lede">A columnar statement for a customer or vendor: opening balance brought forward, every invoice and payment in the period, and a closing balance carried forward.</p>
          </div>
          <div class="page-actions"><a class="btn ghost" href="#/">← Services</a></div>
        </header>
        <div class="empty-state">
          <p>No ${opts.scope === 'vendor' ? 'purchase bills' : 'invoices'} yet, so there is nothing to put on a statement.</p>
          <a class="btn primary" href="#/${opts.scope === 'vendor' ? 'bills' : 'invoices'}">Create the first one</a>
        </div>
      </div>`;
    }

    const partyOptions = list.map((c) => [c.id, c.name]);

    return `
    <div class="page wide inv-editor-page">
      <header class="page-head">
        <div>
          <p class="kicker">Books · Ledger</p>
          <h1>Statement of account</h1>
          <p class="lede">Opening balance brought forward, every document and payment in the period, closing balance carried forward. The closing figure is computed from your own books, never typed.</p>
        </div>
        <div class="page-actions">
          <a class="btn ghost" href="#/">← Services</a>
          <button class="btn" data-inv-action="stmt-print">Print / PDF</button>
          <button class="btn" data-inv-action="stmt-download">Download HTML</button>
        </div>
      </header>

      <div class="inv-layout">
        <div class="inv-form">
          ${section('Statement for', `
            <div class="igrid2">
              ${fld('Side', `<select data-stmt="scope">
                <option value="customer" ${opts.scope === 'customer' ? 'selected' : ''}>Customer — receivables</option>
                <option value="vendor" ${opts.scope === 'vendor' ? 'selected' : ''}>Vendor — payables</option>
              </select>`)}
              ${fld('Party', `<select data-stmt="party">
                ${partyOptions.map(([v, l]) => `<option value="${esc(v)}" ${v === opts.partyId ? 'selected' : ''}>${esc(l)}</option>`).join('')}
              </select>`)}
              ${fld('From', `<input type="date" data-stmt="from" value="${esc(opts.from)}" />`)}
              ${fld('To', `<input type="date" data-stmt="to" value="${esc(opts.to)}" />`)}
            </div>
            <div class="stmt-presets">
              <button class="btn mini" data-inv-action="stmt-range" data-range="month">This month</button>
              <button class="btn mini" data-inv-action="stmt-range" data-range="last">Last month</button>
              <button class="btn mini" data-inv-action="stmt-range" data-range="quarter">This quarter</button>
              <button class="btn mini" data-inv-action="stmt-range" data-range="ytd">Year to date</button>
              <button class="btn mini" data-inv-action="stmt-range" data-range="all">Everything</button>
            </div>
          `)}

          ${section('Opening balance', `
            <div class="igrid2">
              ${fld('Brought forward', `<input type="text" data-stmt="opening" value="${esc(ui.statement.opening)}" placeholder="${esc(E.money(model.autoOpening, model.currency))}" />`, 'blank = from ledger')}
            </div>
            <p class="ihint" id="stmtOpeningHint">${opts.opening === ''
    ? `Left blank, so the opening figure is carried forward from everything before ${esc(E.fmtDate(model.from, reg.dateOrder))}: <b>${E.money(model.autoOpening, model.currency)}</b>.`
    : `Typed figure in use. The ledger implies ${E.money(model.autoOpening, model.currency)}.`}</p>
            <p class="ihint small">Only override this when the balance came from a previous system. The closing balance is always computed — it cannot be entered.</p>
          `)}

          ${section('What this is', `
            <p class="ihint">This is a statement of <b>your own books</b>, on your letterhead. It is not a bank statement, and nothing here imitates a bank's document. Debits are ${opts.scope === 'vendor' ? 'payments you made' : 'amounts the customer owes'}; credits are ${opts.scope === 'vendor' ? 'bills received' : 'payments received'}.</p>
            <div class="stmt-tie" id="stmtTie">${tieBadge(model)}</div>
          `)}
        </div>

        <div class="inv-preview-pane">
          <div class="preview-head">
            <h2>Live A4 preview</h2>
            <span class="ghost-note">${esc(model.party ? model.party.name : '')}</span>
          </div>
          <div class="inv-preview-scroll"><div id="stmtPreview"></div></div>
        </div>
      </div>
    </div>`;
  }

  function tieBadge(model) {
    if (model.agrees) {
      return `<p class="issues-ok"><b>Ties out.</b> ${E.money(model.opening, model.currency)} opening + ${E.money(model.totalCredit, model.currency)} credits − ${E.money(model.totalDebit, model.currency)} debits = ${E.money(model.closing, model.currency)}, which is what the ledger shows.</p>`;
    }
    return `<ul class="issues"><li>Opening balance is ${E.money(Math.abs(model.difference), model.currency)} away from the ledger figure, so the closing balance does not agree with the books.</li></ul>`;
  }

  function refreshStatement() {
    const s = store();
    const box = $('#stmtPreview');
    if (!box) return;
    const opts = statementOpts(s);
    const model = E.statementFor(s, opts);
    box.innerHTML = E.statementHTML(s, opts);
    requestAnimationFrame(fitInvSheets);
    const tie = $('#stmtTie');
    if (tie) tie.innerHTML = tieBadge(model);
  }

  /* ============================================================
     Editor
     ============================================================ */
  function viewEditor(s, id) {
    const inv = E.invoiceById(s, id);
    if (!inv) return `<div class="page"><p>That document no longer exists. <a href="#/invoices">Back to invoices</a>.</p></div>`;
    const reg = E.region(inv.regionId);
    const t = E.totals(inv, s);
    const cust = E.customerById(s, inv.customerId);
    const status = E.statusOf(s, inv, t);

    const customerOptions = [['', '— select —'], ...s.customers.map((c) => [c.id, c.name + (c.taxId ? ` · ${c.taxId}` : '')])];

    const stateSel = reg.states
      ? sel('placeOfSupply', [['', '— select —'], ...E.stateOptions(reg).map((o) => [o.code, `${o.code} — ${o.name}`])], inv.placeOfSupply)
      : '';

    const taxFields = [];
    taxFields.push(fld('Prices include tax', chk('pricesIncludeTax', inv.pricesIncludeTax,
      inv.pricesIncludeTax ? 'Tax is extracted from the line price' : 'Tax is added on top')));
    if (reg.taxSystem === 'gst') {
      taxFields.push(fld('Place of supply', stateSel, 'state code'));
      taxFields.push(fld('Reverse charge', chk('reverseCharge', inv.reverseCharge, 'Buyer pays the tax (RCM)')));
    }
    if (reg.taxSystem === 'ca_tax') {
      taxFields.push(fld('Province', sel('province', Object.entries(E.CA_PROVINCES).map(([k, v]) => [k, `${k} — ${v[0]}`]), inv.province || 'ON')));
    }
    if (reg.taxSystem === 'sales_tax') {
      taxFields.push(fld('State', sel('usState', Object.entries(E.US_STATES).map(([k, v]) => [k, `${k} — ${v[0]}`]), inv.usState || 'CA')));
      taxFields.push(fld('Combined rate %', numb('taxRate', inv.taxRate != null ? inv.taxRate : reg.defaultRate, 'step="0.001"')));
    }
    taxFields.push(fld('Invoice discount %', numb('discountPct', inv.discountPct, 'min="0" max="100"')));
    taxFields.push(fld('Shipping / handling', numb('shipping', inv.shipping, 'min="0"')));
    taxFields.push(fld('Tax shipping?', chk('shippingTaxable', inv.shippingTaxable, 'Charge tax on shipping')));

    const wh = inv.withholding || {};
    const sections = (reg.tdsSections || []).map((x, i) => [`${x[0]}|${i}`, `${x[0]} — ${x[1]} (${x[2]}%)`]);
    const whSection = wh.section && reg.tdsSections
      ? (() => {
        const idx = reg.tdsSections.findIndex((x) => x[0] === wh.section && x[2] === num(wh.rate));
        return idx >= 0 ? `${wh.section}|${idx}` : `${wh.section}|0`;
      })() : '194J|2';

    return `
    <div class="page wide inv-editor-page">
      <header class="page-head">
        <div>
          <p class="kicker">${inv.kind === 'bill' ? 'Purchase bill' : 'Sales invoice'} · ${esc(reg.country)}</p>
          <h1>${esc(inv.number || 'New draft')}</h1>
          <p class="lede">${esc(E.partyLabel(s, inv))} · ${E.money(t.netPayable, t.currency)} · ${pill(status)}</p>
        </div>
        <div class="page-actions">
          <a class="btn ghost" href="#/${inv.kind === 'bill' ? 'bills' : 'invoices'}">← Back</a>
          <button class="btn" data-inv-action="print" data-id="${inv.id}">Print / PDF</button>
          <button class="btn" data-inv-action="download" data-id="${inv.id}">Download HTML</button>
          <button class="btn" data-inv-action="duplicate" data-id="${inv.id}">Duplicate</button>
          ${inv.kind === 'bill' ? '' : `<button class="btn primary" data-inv-action="payment" data-id="${inv.id}">Record payment</button>`}
        </div>
      </header>

      <div class="inv-layout">
        <div class="inv-form">

          ${section('Document', `
            <div class="igrid2">
              ${fld('Number', `<div class="irow-inline">${txt('number', inv.number)}<button class="btn mini" data-inv-action="renumber" data-id="${inv.id}" title="Generate the next number">↻</button></div>`)}
              ${fld('Region', sel('regionId', E.regionIds().map((r) => [r, `${E.region(r).country} · ${E.region(r).currency}`]), inv.regionId), 'sets tax rules')}
              ${fld('Date', dt('date', inv.date))}
              ${fld('Due date', dt('dueDate', inv.dueDate))}
              ${fld('Status', sel('status', [['draft', 'Draft'], ['sent', 'Issued'], ['void', 'Void']], inv.status))}
              ${fld('PO / reference', txt('poNumber', inv.poNumber))}
            </div>
          `)}

          ${section(inv.kind === 'bill' ? 'Vendor' : 'Customer', `
            <div class="igrid2">
              ${fld(inv.kind === 'bill' ? 'Vendor' : 'Customer', sel('customerId', customerOptions, inv.customerId))}
              ${fld('Add new', `<button class="btn" data-inv-action="new-customer" data-id="${inv.id}">＋ New ${inv.kind === 'bill' ? 'vendor' : 'customer'}</button>`)}
            </div>
            ${cust ? `<div class="iparty-card">
              <b>${esc(cust.name)}</b>
              <span>${esc([cust.address, cust.city, cust.state, cust.country].filter(Boolean).join(', '))}</span>
              ${cust.taxId ? `<span>${esc(reg.taxIdLabel)}: ${esc(cust.taxId)}</span>` : ''}
              <button class="btn mini" data-inv-action="edit-customer" data-cust="${cust.id}">Edit</button>
            </div>` : '<p class="ihint">Pick a party, or create one — the tax ID is what makes the invoice usable for input credit.</p>'}
          `)}

          ${section('Line items', `
            <div class="ilines">
              ${(inv.items || []).map((it, idx) => lineRow(it, idx, reg, t)).join('')}
            </div>
            <div class="iline-actions">
              <button class="btn" data-inv-action="add-item" data-id="${inv.id}">＋ Add line</button>
              <button class="btn ghost" data-inv-action="add-catalogue" data-id="${inv.id}">From catalogue</button>
            </div>
          `, `<span class="sum" id="invFormTotal">${E.money(t.netPayable, t.currency)}</span>`)}

          ${section('Tax, discount & shipping', `<div class="igrid2">${taxFields.join('')}</div>`)}
          ${section(inv.kind === 'bill' ? 'Tax withheld by you' : 'TDS / TCS on this invoice', `
            ${chk('withholding.enabled', wh.enabled, 'Apply a withholding entry')}
            ${wh.enabled ? `<div class="igrid2" style="margin-top:8px">
              ${fld('Type', sel('withholding.code', [['TDS', 'TDS — deducted by buyer'], ['TCS', 'TCS — collected with tax']], wh.code || 'TDS'))}
              ${reg.tdsSections ? fld('Section', `<select data-inv="wh-section">${sections.map(([v, l]) => `<option value="${v}" ${v === whSection ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`) : ''}
              ${fld('Rate %', numb('withholding.rate', wh.rate))}
              ${fld('Compute on', sel('withholding.base', [['taxable', 'Taxable value'], ['total', 'Invoice total']], wh.base || 'taxable'))}
            </div>
            <p class="ihint">${inv.kind === 'bill' ? 'Input tax credit is usually claimed on the taxable value, not on the TDS.' : 'TDS is deducted by your customer — the net payable below shows what actually reaches you.'}</p>` : ''}
          `)}

          ${section('Terms & notes', `
            ${fld('Payment terms', `<textarea data-inv="set" data-path="terms" rows="2">${esc(inv.terms || '')}</textarea>`)}
            ${fld('Notes on the invoice', `<textarea data-inv="set" data-path="notes" rows="3">${esc(inv.notes || '')}</textarea>`)}
          `)}

          <div class="ipanel danger-zone">
            <h3>Danger</h3>
            <button class="btn danger" data-inv-action="delete" data-id="${inv.id}">Delete this ${inv.kind === 'bill' ? 'bill' : 'invoice'}</button>
          </div>
        </div>

        <div class="inv-preview-pane">
          <div class="preview-head">
            <h2>Live A4 preview</h2>
            <span class="ghost-note">${esc(reg.note || '')}</span>
          </div>
          <div class="inv-preview-scroll"><div id="invPreview"></div></div>
          <div id="invIssues" class="issues-wrap"></div>
        </div>
      </div>
    </div>`;
  }

  function lineRow(it, idx, reg, t) {
    const l = (t.lines || []).find((x) => x.id === it.id);
    return `
    <div class="iline" data-line="${esc(it.id)}">
      <div class="iline-top">
        <input class="iline-desc" data-inv="item" data-idx="${idx}" data-k="description"
          placeholder="What are you ${it._bill ? 'being billed for' : 'selling'}?" value="${esc(it.description || '')}" />
        <button class="icon-btn danger" data-inv-action="del-item" data-idx="${idx}" title="Remove line">×</button>
      </div>
      <div class="iline-grid">
        <label>HSN / SAC<input data-inv="item" data-idx="${idx}" data-k="hsn" value="${esc(it.hsn || '')}" /></label>
        <label>Qty<input data-inv="item" data-idx="${idx}" data-k="qty" type="number" step="any" value="${it.qty ?? 1}" /></label>
        <label>Unit<input data-inv="item" data-idx="${idx}" data-k="unit" value="${esc(it.unit || 'Nos')}" /></label>
        <label>Rate<input data-inv="item" data-idx="${idx}" data-k="rate" type="number" step="any" value="${it.rate ?? 0}" /></label>
        <label>Disc %<input data-inv="item" data-idx="${idx}" data-k="discount" type="number" step="any" value="${it.discount ?? 0}" /></label>
        <label>Tax %<input data-inv="item" data-idx="${idx}" data-k="taxRate" type="number" step="any" value="${it.taxRate ?? reg.defaultRate}" /></label>
      </div>
      <div class="iline-foot">
        <span>Taxable <b>${l ? E.money(l.taxable, t.currency) : '—'}</b></span>
        <span>Tax <b>${l ? E.money(l.tax, t.currency) : '—'}</b></span>
        <em>${l ? E.money(l.total, t.currency) : '—'}</em>
      </div>
    </div>`;
  }

  /* ---------------- preview + live recalculation ---------------- */
  function refreshPreview() {
    const s = store();
    const inv = E.invoiceById(s, currentRoute.id);
    if (!inv) return;
    const box = $('#invPreview');
    if (box) box.innerHTML = E.invoiceHTML(inv, s);
    const totalEl = $('#invFormTotal');
    if (totalEl) {
      const t = E.totals(inv, s);
      totalEl.textContent = E.money(t.netPayable, t.currency);
    }
    refreshLineFoots(inv, s);
    refreshIssues(inv, s);
    requestAnimationFrame(fitInvSheets);
  }

  function refreshLineFoots(inv, s) {
    const t = E.totals(inv, s);
    const byId = new Map(t.lines.map((l) => [l.id, l]));
    $$('.iline').forEach((el) => {
      const l = byId.get(el.dataset.line);
      if (!l) return;
      el.querySelector('.iline-foot').innerHTML =
        `<span>Taxable <b>${E.money(l.taxable, t.currency)}</b></span>` +
        `<span>Tax <b>${E.money(l.tax, t.currency)}</b></span>` +
        `<em>${E.money(l.total, t.currency)}</em>`;
    });
  }

  function refreshIssues(inv, s) {
    const box = $('#invIssues');
    if (!box) return;
    const list = E.issues(inv, s);
    box.innerHTML = list.length
      ? `<ul class="issues">${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`
      : '<p class="issues-ok">No compliance issues found for this region.</p>';
  }

  /* ============================================================
     Reconciliation
     ============================================================ */
  function viewReconcile(s) {
    if (!s.accounts.length) {
      return `
      <div class="page wide">
        <header class="page-head">
          <div><p class="kicker">Books · Bank</p><h1>Bank reconciliation</h1>
          <p class="lede">Add the bank account you want to reconcile, then import a statement (CSV, TXT or PDF). Statement lines are read-only — matching never changes what the bank recorded.</p></div>
        </header>
        <div class="empty-state">
          <p>No bank account yet.</p>
          <button class="btn primary" data-inv-action="new-account">Add a bank account</button>
          <p class="ihint" style="margin-top:12px">Testing the importer? <a href="#/sample">Build a sample statement</a> first.</p>
        </div>
      </div>`;
    }
    if (!ui.accountId || !s.accounts.some((a) => a.id === ui.accountId)) ui.accountId = s.accounts[0].id;
    const acc = s.accounts.find((a) => a.id === ui.accountId);
    const lines = s.statementLines.filter((l) => l.accountId === acc.id);
    const matched = lines.filter((l) => l.matchedPaymentId).length;
    const credits = lines.reduce((x, l) => x + num(l.credit), 0);
    const debits = lines.reduce((x, l) => x + num(l.debit), 0);
    const currency = acc.currency || E.region(s.defaultRegion).currency;

    const openInv = s.invoices.filter((i) => {
      if (i.status === 'void') return false;
      return E.totals(i, s).netPayable - E.paidFor(s, i.id) > 0.004;
    });

    return `
    <div class="page wide">
      <header class="page-head">
        <div>
          <p class="kicker">Books · Bank</p>
          <h1>Bank reconciliation</h1>
          <p class="lede">Match what the bank recorded against what your books expect. The statement is imported read-only: this screen never rewrites a bank figure.</p>
        </div>
        <div class="page-actions">
          <a class="btn ghost" href="#/">← Services</a>
          <button class="btn ghost" data-inv-action="new-account">Add account</button>
          <label class="btn" id="invImportBtn">${ui.importing ? 'Reading statement…' : 'Import statement'}
            <input type="file" id="invStatementFile" accept=".csv,.txt,.pdf,text/csv,text/plain,application/pdf" hidden ${ui.importing ? 'disabled' : ''} />
          </label>
          <button class="btn ghost" data-inv-action="sample-statement" title="Build a watermarked sample statement to test the importer">Sample statement</button>
          <button class="btn primary" data-inv-action="auto-match" ${lines.length ? '' : 'disabled'}>Auto-match</button>
        </div>
      </header>

      <div class="recon-bar">
        <label class="ifield"><span>Bank account</span>
          <select data-inv-account>
            ${s.accounts.map((a) => `<option value="${a.id}" ${a.id === acc.id ? 'selected' : ''}>${esc(a.name)} · ${esc(a.number || '')}</option>`).join('')}
          </select>
        </label>
        <div class="recon-stats">
          <div><span>Lines</span><b>${lines.length}</b></div>
          <div><span>Matched</span><b class="ok">${matched}</b></div>
          <div><span>Unmatched</span><b class="warn">${lines.length - matched}</b></div>
          <div><span>Money in</span><b>${E.money(credits, currency)}</b></div>
          <div><span>Money out</span><b>${E.money(debits, currency)}</b></div>
        </div>
      </div>

      <div class="recon-grid">
        <div class="ipanel">
          <h3>Statement lines <span class="sum">${lines.length}</span></h3>
          ${lines.length ? `<div class="stmt-list">
            ${lines.map((l) => `<div class="stmt-row ${l.matchedPaymentId ? 'is-matched' : ''}">
              <div class="stmt-main">
                <b>${esc(l.description || '—')}</b>
                <small>${esc(E.fmtDate(l.date, 'dmy'))}${l.ref ? ' · ' + esc(l.ref) : ''}</small>
              </div>
              <div class="stmt-amt ${num(l.amount) >= 0 ? 'in' : 'out'}">${num(l.amount) >= 0 ? '+' : '−'}${E.money(Math.abs(num(l.amount)), currency)}</div>
              <div class="stmt-act">
                ${l.matchedPaymentId
    ? `<button class="btn mini" data-inv-action="unmatch" data-line="${l.id}">Unmatch</button>`
    : `<button class="btn mini" data-inv-action="pick-match" data-line="${l.id}">Match…</button>`}
              </div>
            </div>`).join('')}
          </div>` : `<p class="ihint">Import a CSV or a PDF statement. Most bank exports work as-is — the reader looks for date, description, debit, credit and balance columns.</p>`}
        </div>

        <div class="ipanel">
          <h3>Open documents <span class="sum">${openInv.length}</span></h3>
          ${openInv.length ? openInv.map((i) => {
    const t = E.totals(i, s);
    const due = t.netPayable - E.paidFor(s, i.id);
    return `<div class="stmt-row">
              <div class="stmt-main"><b>${esc(i.number)} · ${esc(E.partyLabel(s, i))}</b>
              <small>${esc(E.fmtDate(i.dueDate, E.region(i.regionId).dateOrder))} · ${i.kind === 'bill' ? 'bill' : 'invoice'}</small></div>
              <div class="stmt-amt">${E.money(due, t.currency)}</div>
              <div class="stmt-act"><button class="btn mini" data-inv-action="open" data-id="${i.id}">Open</button></div>
            </div>`;
  }).join('') : '<p class="ihint">Everything is settled.</p>'}
        </div>
      </div>
    </div>`;
  }

  /* ============================================================
     Issuer / tax settings
     ============================================================ */
  function viewRegions(s) {
    const st = s.settings;
    const reg = E.region(s.defaultRegion);
    const own = ownRegion();
    return `
    <div class="page wide">
      <header class="page-head">
        <div>
          <p class="kicker">Configuration</p>
          <h1>Tax &amp; issuer settings</h1>
          <p class="lede">The details below print on every document. The default region follows your region automatically — the invoice form adapts with GST split, VAT, sales tax, currency and numbering.</p>
        </div>
        <div class="page-actions">
          <a class="btn ghost" href="#/">← Services</a>
          <a class="btn ghost" href="#/invoices">Invoices</a>
        </div>
      </header>

      <div class="settings-grid">
        <div class="ipanel">
          <h3>Issuer</h3>
          <div class="igrid2">
            ${fld('Trading name', `<input data-settings="name" value="${esc(st.name)}" />`)}
            ${fld('Legal name', `<input data-settings="legalName" value="${esc(st.legalName)}" />`)}
            ${fld('Address', `<input data-settings="address" value="${esc(st.address)}" />`)}
            ${fld('City', `<input data-settings="city" value="${esc(st.city)}" />`)}
            ${fld('State / province', `<input data-settings="state" value="${esc(st.state)}" />`)}
            ${fld('Postal code', `<input data-settings="postal" value="${esc(st.postal)}" />`)}
            ${fld('Country', `<input data-settings="country" value="${esc(st.country)}" />`)}
            ${fld('GSTIN / tax ID', `<input data-settings="gstin" value="${esc(st.gstin)}" />`)}
            ${fld('PAN / other ID', `<input data-settings="pan" value="${esc(st.pan)}" />`)}
            ${fld('Company no. / CIN', `<input data-settings="cin" value="${esc(st.cin)}" />`)}
            ${fld('Email', `<input data-settings="email" value="${esc(st.email)}" />`)}
            ${fld('Phone', `<input data-settings="phone" value="${esc(st.phone)}" />`)}
            ${fld('Website', `<input data-settings="website" value="${esc(st.website)}" />`)}
            ${fld('Accent colour', `<input type="color" data-settings="accent" value="${esc(st.accent)}" />`)}
          </div>
          <div class="upload-grid">
            <label class="upload">
              <span>Logo</span>
              ${st.logo ? `<img src="${esc(st.logo)}" alt="logo" />` : '<i>No logo</i>'}
              <input type="file" data-settings-file="logo" accept="image/*" />
            </label>
            <label class="upload">
              <span>Signature</span>
              ${st.signature ? `<img src="${esc(st.signature)}" alt="signature" />` : '<i>No signature</i>'}
              <input type="file" data-settings-file="signature" accept="image/*" />
            </label>
          </div>
          <h4 class="sub">Bank &amp; payment</h4>
          <div class="igrid2">
            ${fld('Bank', `<input data-settings="bankName" value="${esc(st.bankName)}" />`)}
            ${fld('Account number', `<input data-settings="bankAccount" value="${esc(st.bankAccount)}" />`)}
            ${fld('IFSC / routing', `<input data-settings="ifsc" value="${esc(st.ifsc)}" />`)}
            ${fld('IBAN', `<input data-settings="iban" value="${esc(st.iban)}" />`)}
            ${fld('SWIFT', `<input data-settings="swift" value="${esc(st.swift)}" />`)}
            ${fld('UPI / payment link', `<input data-settings="upi" value="${esc(st.upi)}" />`)}
          </div>
          <h4 class="sub">Defaults</h4>
          ${fld('Default terms', `<textarea data-settings="defaultTerms" rows="2">${esc(st.defaultTerms)}</textarea>`)}
          ${fld('Default notes', `<textarea data-settings="defaultNotes" rows="2">${esc(st.defaultNotes)}</textarea>`)}
          <div class="icheck-row">
            ${chk('showSignature', st.showSignature, 'Signature block')}
            ${chk('showBank', st.showBank, 'Bank details')}
          </div>
        </div>

        <div class="ipanel">
          <h3>Regions</h3>
          <p class="ihint">Pick the default. Each document can still override its own region.</p>
          ${own ? `<div class="region-follow${s.regionPinned ? ' is-pinned' : ''}">
            <span class="rf-dot" aria-hidden="true"></span>
            <div class="rf-text">
              <b>${s.regionPinned ? 'Your region is ' + esc(own.country) : 'Following your region — ' + esc(own.country)}</b>
              <small>${s.regionPinned ? 'Pick a region below to change the default.' : 'The default region updates automatically. Pick another region to override it.'}</small>
            </div>
            ${s.regionPinned ? `<button class="btn mini ghost" data-inv-action="use-country">Follow my region</button>` : ''}
          </div>` : ''}
          <div class="region-scroll">
            <div class="region-grid">
              ${E.regionIds().map((id) => {
    const r = E.region(id);
    return `<button class="region-card ${id === s.defaultRegion ? 'on' : ''} ${id === (own && own.id) ? 'is-user' : ''}" data-inv-action="set-region" data-region="${id}">
                  <b>${esc(r.country)}</b>
                  <small>${esc(r.taxLabel)} · ${esc(r.currency)}</small>
                  <em>${r.defaultRate}% standard</em>
                  ${own && id === own.id ? '<span class="region-tag">Your region</span>' : ''}
                </button>`;
  }).join('')}
            </div>
          </div>

          <h4 class="sub">${esc(reg.country)} rules</h4>
          <table class="rules-table">
            <tr><th>Tax system</th><td>${esc(reg.taxSystem === 'gst' ? 'GST — CGST / SGST / IGST' : reg.taxSystem === 'vat' ? 'VAT / GST, single or split rate' : reg.taxSystem === 'ca_tax' ? 'GST / HST + PST / QST' : 'Sales tax')}</td></tr>
            <tr><th>Currency</th><td>${esc(reg.currency)} · ${esc(E.currencyOf(reg.id).name[1])}</td></tr>
            <tr><th>Tax ID</th><td>${esc(reg.taxIdLabel)}</td></tr>
            <tr><th>Numbering</th><td>${esc(reg.numberPrefix)} · ${reg.numberStyle === 'fy' ? 'fiscal year' : 'calendar year'}</td></tr>
            <tr><th>Prices</th><td>${reg.inclusiveByDefault ? 'quoted tax-inclusive' : 'quoted tax-exclusive'}</td></tr>
            <tr><th>Typical rates</th><td>${reg.rates.map((r) => r + '%').join(' · ')}</td></tr>
            <tr><th>Round off</th><td>${reg.roundOff ? 'to the nearest unit' : 'no rounding'}</td></tr>
          </table>
          <p class="ihint">${esc(reg.note || '')}</p>
          <p class="ihint small">Rates are kept as editable defaults. Confirm the current statutory rate before issuing a live document — governments change them.</p>
        </div>
      </div>
    </div>`;
  }

  /* ============================================================
     Modals
     ============================================================ */
  function partyModal(inv, existing) {
    const c = existing || { id: '', name: '', attn: '', address: '', city: '', state: '', postal: '', country: '', taxId: '', email: '', phone: '', terms: '' };
    const reg = E.region(inv.regionId);
    openModal(`
      <div class="modal-head"><h2>${existing ? 'Edit' : 'New'} ${inv.kind === 'bill' ? 'vendor' : 'customer'}</h2><button class="icon-btn" data-inv-action="close">×</button></div>
      <div class="modal-body">
        <div class="igrid2">
          ${fld('Name', `<input id="pmName" value="${esc(c.name)}" />`)}
          ${fld('Attention', `<input id="pmAttn" value="${esc(c.attn)}" />`)}
          ${fld('Address', `<input id="pmAddress" value="${esc(c.address)}" />`)}
          ${fld('City', `<input id="pmCity" value="${esc(c.city)}" />`)}
          ${fld('State / province', `<input id="pmState" value="${esc(c.state)}" />`)}
          ${fld('Postal code', `<input id="pmPostal" value="${esc(c.postal)}" />`)}
          ${fld('Country', `<input id="pmCountry" value="${esc(c.country || reg.country)}" />`)}
          ${fld(reg.taxIdLabel, `<input id="pmTaxId" value="${esc(c.taxId)}" placeholder="${esc(reg.taxIdPlaceholder)}" />`)}
          ${fld('Email', `<input id="pmEmail" value="${esc(c.email)}" />`)}
          ${fld('Phone', `<input id="pmPhone" value="${esc(c.phone)}" />`)}
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn" data-inv-action="close">Cancel</button>
        <button class="btn primary" data-inv-action="save-customer" data-id="${inv.id}" data-cust="${c.id}">Save</button>
      </div>`);
  }

  function paymentModal(inv) {
    const s = store();
    const t = E.totals(inv, s);
    const due = Math.max(0, t.netPayable - E.paidFor(s, inv.id));
    openModal(`
      <div class="modal-head"><h2>Record payment · ${esc(inv.number)}</h2><button class="icon-btn" data-inv-action="close">×</button></div>
      <div class="modal-body">
        <p class="ihint">Outstanding on this document: <b>${E.money(due, t.currency)}</b></p>
        <div class="igrid2">
          ${fld('Amount received', `<input id="payAmount" type="number" step="any" value="${due}" />`)}
          ${fld('Date', `<input id="payDate" type="date" value="${E.todayISO()}" />`)}
          ${fld('Method', `<select id="payMethod"><option>Bank transfer</option><option>UPI</option><option>Card</option><option>Cheque</option><option>Cash</option></select>`)}
          ${fld('Reference', `<input id="payRef" placeholder="UTR / cheque no." />`)}
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn" data-inv-action="close">Cancel</button>
        <button class="btn primary" data-inv-action="save-payment" data-id="${inv.id}">Record</button>
      </div>`);
  }

  function accountModal() {
    openModal(`
      <div class="modal-head"><h2>Add bank account</h2><button class="icon-btn" data-inv-action="close">×</button></div>
      <div class="modal-body"><div class="igrid2">
        ${fld('Account name', `<input id="acName" placeholder="Current account · HDFC" />`)}
        ${fld('Bank', `<input id="acBank" />`)}
        ${fld('Number', `<input id="acNumber" />`)}
        ${fld('Currency', `<input id="acCurrency" value="${E.region(store().defaultRegion).currency}" />`)}
      </div></div>
      <div class="modal-foot">
        <button class="btn" data-inv-action="close">Cancel</button>
        <button class="btn primary" data-inv-action="save-account">Add</button>
      </div>`);
  }

  function matchModal(line) {
    const s = store();
    const open = s.invoices.filter((i) => i.status !== 'void' && E.totals(i, s).netPayable - E.paidFor(s, i.id) > 0.004);
    openModal(`
      <div class="modal-head"><h2>Match statement line</h2><button class="icon-btn" data-inv-action="close">×</button></div>
      <div class="modal-body">
        <p class="ihint">${esc(line.description)} · ${esc(E.fmtDate(line.date, 'dmy'))} · <b>${E.money(Math.abs(num(line.amount)), E.region(s.defaultRegion).currency)}</b></p>
        <div class="igrid2">
          ${fld('Document', `<select id="matchDoc">${open.map((i) => {
    const t = E.totals(i, s);
    const due = t.netPayable - E.paidFor(s, i.id);
    return `<option value="${i.id}">${esc(i.number)} · ${esc(E.partyLabel(s, i))} · ${E.money(due, t.currency)} due</option>`;
  }).join('')}</select>`)}
          ${fld('Amount applied', `<input id="matchAmount" type="number" step="any" value="${Math.abs(num(line.amount))}" />`)}
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn" data-inv-action="close">Cancel</button>
        <button class="btn primary" data-inv-action="save-match" data-line="${line.id}" ${open.length ? '' : 'disabled'}>Match</button>
      </div>`);
  }

  /* ============================================================
     Sample statement builder — fictional bank, for testing
     ============================================================ */
  const sampleDefaults = () => ({
    accountName: 'Current Account',
    accountNumber: 'XXXX XXXX 4821',
    opening: '125000',
    seed: '7',
    count: '24',
    from: E.addDays(E.todayISO(), -45),
    to: E.todayISO(),
    rows: [],
  });

  const sampleRowsFrom = (opts) => (E.sampleTransactions(opts).rows || []).map((r) => ({
    id: E.uid('sr'),
    date: r.date,
    particulars: r.particulars,
    ref: r.ref,
    debit: r.debit ? String(r.debit) : '',
    credit: r.credit ? String(r.credit) : '',
  }));

  function sampleState() {
    if (!ui.sample) {
      ui.sample = sampleDefaults();
      ui.sample.rows = sampleRowsFrom(ui.sample);
    }
    return ui.sample;
  }

  function sampleOpts() {
    const st = sampleState();
    return {
      accountName: st.accountName,
      accountNumber: st.accountNumber,
      opening: st.opening,
      rows: st.rows.map((r) => ({
        date: r.date,
        particulars: r.particulars,
        ref: r.ref,
        debit: r.debit,
        credit: r.credit,
      })),
    };
  }

  const smpRow = (r, i, bal) => `<tr data-row="${r.id}">
      <td class="c-date"><input type="date" data-smp="date" data-smp-row="${r.id}" value="${esc(r.date)}" /></td>
      <td><input type="text" data-smp="particulars" data-smp-row="${r.id}" value="${esc(r.particulars)}" placeholder="Narration" /></td>
      <td class="c-ref"><input type="text" data-smp="ref" data-smp-row="${r.id}" value="${esc(r.ref)}" placeholder="Ref" /></td>
      <td class="c-amt"><input type="number" step="any" min="0" data-smp="debit" data-smp-row="${r.id}" value="${esc(r.debit)}" /></td>
      <td class="c-amt"><input type="number" step="any" min="0" data-smp="credit" data-smp-row="${r.id}" value="${esc(r.credit)}" /></td>
      <td class="c-bal" data-bal>${E.plain(bal, 2)}</td>
      <td class="c-del"><button class="icon-btn" data-inv-action="smp-del" data-row="${r.id}" title="Remove this row">×</button></td>
    </tr>`;

  function viewSample() {
    const st = sampleState();
    const m = E.sampleModel(sampleOpts());

    const body = st.rows.length
      ? st.rows.map((r, i) => smpRow(r, i, m.rows[i] ? m.rows[i].balance : 0)).join('')
      : '<tr><td colspan="7" class="smp-none">No transactions yet. Add a row, generate a set, or upload a CSV.</td></tr>';

    return `
    <div class="page wide inv-editor-page">
      <header class="page-head">
        <div>
          <p class="kicker">Books · Test data</p>
          <h1>Sample statement</h1>
          <p class="lede">Build a watermarked PDF from <b>${esc(E.SAMPLE_BANK.name)}</b> — a fictional bank — to test the statement importer. Edit any row and the running balance, closing balance and preview update as you type.</p>
        </div>
        <div class="page-actions">
          <a class="btn ghost" href="#/">← Services</a>
          <button class="btn" data-inv-action="smp-download" ${st.rows.length ? '' : 'disabled'}>Download PDF</button>
          <button class="btn primary" data-inv-action="smp-import" ${st.rows.length ? '' : 'disabled'}>Generate &amp; import</button>
        </div>
      </header>

      <div class="inv-layout">
        <div class="inv-form">
          ${section('Account', `
            <div class="igrid2">
              ${fld('Account name', `<input data-smp="accountName" value="${esc(st.accountName)}" />`)}
              ${fld('Account number', `<input data-smp="accountNumber" value="${esc(st.accountNumber)}" />`)}
              ${fld('Opening balance', `<input type="number" step="any" data-smp="opening" value="${esc(st.opening)}" />`, 'rows build on this')}
              <div class="ifield smp-note"><span>Bank</span><p>${esc(E.SAMPLE_BANK.name)} · IFSC ${esc(E.SAMPLE_BANK.ifsc)} — fictional, printed on every page.</p></div>
            </div>
          `)}

          ${section('Transactions', `
            <div class="smp-tools">
              <button class="btn mini" data-inv-action="smp-add">+ Add row</button>
              <button class="btn mini" data-inv-action="smp-sort">Sort by date</button>
              <label class="btn mini">Upload CSV
                <input type="file" id="smpFile" accept=".csv,.txt,text/csv,text/plain" hidden />
              </label>
              <span class="smp-gen">
                <input type="number" min="3" max="200" data-smp="count" value="${esc(st.count)}" title="How many rows to generate" class="smp-count" aria-label="Number of rows to generate" />
                <button class="btn mini" data-inv-action="smp-generate" title="Replace the rows below with a generated set">Generate rows</button>
              </span>
            </div>
            <div class="smp-edit-wrap">
              <table class="smp-edit" id="smpTable">
                <thead>
                  <tr>
                    <th>Date</th><th>Particulars</th><th>Ref</th>
                    <th class="c-amt">Debit</th><th class="c-amt">Credit</th>
                    <th class="c-bal">Balance</th><th></th>
                  </tr>
                </thead>
                <tbody>${body}</tbody>
              </table>
            </div>
            <div class="smp-totals">
              <div><span>Withdrawals</span><b id="smpDebit">${E.plain(m.totalDebit, 2)}</b></div>
              <div><span>Deposits</span><b id="smpCredit">${E.plain(m.totalCredit, 2)}</b></div>
              <div class="smp-close"><span>Closing balance</span><b id="smpClosing">${E.plain(m.closing, 2)}</b></div>
            </div>
            <p class="ihint small">Closing = opening + deposits − withdrawals, computed from the rows above. There is no field for it. Blank debit or credit means the other applies.</p>
          `)}

          ${section('What this is', `
            <p class="ihint">A test document from a fictional bank. Every page is watermarked <b>SAMPLE</b> and the footer says it is not a bank statement — that stays true whatever rows you enter. Account numbers and balances here are made up for testing the importer.</p>
            <p class="ihint small">The draft lives in this tab only, so nothing is stored in your books. Download the PDF when you are happy with it, or use <b>Generate &amp; import</b> to push the same rows through the real PDF reader.</p>
          `)}
        </div>

        <div class="inv-preview-pane">
          <div class="preview-head">
            <h2>Live preview</h2>
            <span class="ghost-note">watermarked · not a bank document</span>
          </div>
          <div class="inv-preview-scroll"><div id="samplePreview">${E.sampleStatementHTML(sampleOpts())}</div></div>
        </div>
      </div>
    </div>`;
  }

  function refreshSamplePreview() {
    const box = $('#samplePreview');
    if (!box) return;
    const opts = sampleOpts();
    const model = E.sampleModel(opts);
    box.innerHTML = E.sampleStatementHTML(opts);
    $$('#smpTable tbody tr').forEach((tr, i) => {
      const cell = tr.querySelector('[data-bal]');
      if (cell && model.rows[i]) cell.textContent = E.plain(model.rows[i].balance, 2);
    });
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = E.plain(v, 2); };
    set('smpDebit', model.totalDebit);
    set('smpCredit', model.totalCredit);
    set('smpClosing', model.closing);
    requestAnimationFrame(fitInvSheets);
  }

  let smpPreviewTimer = null;
  function scheduleSamplePreview() {
    clearTimeout(smpPreviewTimer);
    smpPreviewTimer = setTimeout(refreshSamplePreview, 120);
  }

  function importSampleFile(file) {
    const st = sampleState();
    const reader = new FileReader();
    reader.onerror = () => toast('That file could not be read.', 'bad');
    reader.onload = () => {
      try {
        const { lines, closingBalance } = E.importStatement(String(reader.result), '');
        if (!lines.length) throw new Error('No transactions were found in that file.');
        const sorted = [...lines].sort((a, b) => String(a.date).localeCompare(String(b.date)));
        const rows = sorted.map((l) => ({
          id: E.uid('sr'),
          date: l.date || '',
          particulars: l.description || '',
          ref: l.ref || '',
          debit: l.debit ? String(l.debit) : '',
          credit: l.credit ? String(l.credit) : '',
        }));

        /* if the file carried a balance column, carry its opening balance across
           too — but only when every row's balance checks out end to end */
        let note = '';
        if (closingBalance != null) {
          const first = sorted[0];
          const inferred = E.round(num(first.balance) - num(first.credit) + num(first.debit), 2);
          let run = inferred;
          let consistent = true;
          sorted.forEach((l) => {
            run = E.round(run + num(l.credit) - num(l.debit), 2);
            if (Math.abs(run - num(l.balance)) > 0.02) consistent = false;
          });
          if (consistent) {
            st.opening = String(inferred);
            note = ` Opening balance ${E.plain(inferred, 2)} taken from the file's balances.`;
          }
        }

        st.rows = rows;
        mount(currentRoute, $('#app'));
        toast(`${st.rows.length} transaction${st.rows.length === 1 ? '' : 's'} loaded from ${file.name}.${note}`);
      } catch (err) {
        toast(err.message || 'Could not read that file.', 'bad');
      }
    };
    reader.readAsText(file);
  }

  function downloadSample() {
    const state = sampleState();
    if (!state.rows.length) { toast('Add at least one transaction first.', 'bad'); return; }
    const bytes = E.sampleStatementPDF(sampleOpts());
    downloadBlob(new Blob([bytes], { type: 'application/pdf' }), 'sample-statement.pdf');
    toast('Sample statement downloaded — watermarked test data, not a bank document.');
  }

  async function importSample() {
    const state = sampleState();
    if (!state.rows.length) { toast('Add at least one transaction first.', 'bad'); return; }
    const s = store();
    if (!ui.accountId || !s.accounts.some((a) => a.id === ui.accountId)) {
      ui.accountId = (s.accounts[0] || {}).id || '';
    }
    if (!ui.accountId) {
      const acc = {
        id: E.uid('acc'),
        name: `${E.SAMPLE_BANK.name} — sample`,
        bank: E.SAMPLE_BANK.name,
        number: state.accountNumber || '',
        currency: 'INR',
      };
      s.accounts.push(acc);
      ui.accountId = acc.id;
    }

    const bytes = E.sampleStatementPDF(sampleOpts());
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    try {
      const parsed = await E.importPdfStatement(buf, ui.accountId);
      s.statementLines.push(...parsed.lines);
      E.persist();
      toast(`${parsed.lines.length} sample lines imported into reconciliation.`);
      location.hash = '#/reconcile';
    } catch (err) {
      toast(err.message || 'Could not generate the sample statement.', 'bad');
    }
  }

  function importStatementFile(file) {
    if (ui.importing) return;
    const isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
    const label = $('#invImportBtn');
    ui.importing = true;
    if (label) label.firstChild.nodeValue = isPdf ? 'Reading PDF…' : 'Reading statement…';

    const finish = (lines, warning) => {
      ui.importing = false;
      if (!lines.length) {
        toast('No transactions found in that file.', 'bad');
        mount(currentRoute, $('#app'));
        return;
      }
      store().statementLines.push(...lines);
      E.persist();
      toast(`${lines.length} statement line${lines.length === 1 ? '' : 's'} imported.${warning ? ' ' + warning : ''}`);
      mount(currentRoute, $('#app'));
    };
    const fail = (err) => {
      ui.importing = false;
      toast((err && err.message) || 'Could not read that statement.', 'bad');
      mount(currentRoute, $('#app'));
    };

    if (isPdf) {
      const reader = new FileReader();
      reader.onerror = () => fail(new Error('That file could not be read.'));
      reader.onload = async () => {
        try {
          const parsed = await E.importPdfStatement(reader.result, ui.accountId);
          finish(parsed.lines, parsed.lines.some((l) => l.balance == null)
            ? 'No running balance was found, so movements came from the debit / credit columns.'
            : '');
        } catch (err) {
          fail(err);
        }
      };
      reader.readAsArrayBuffer(file);
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => fail(new Error('That file could not be read.'));
    reader.onload = () => {
      try {
        const { lines } = E.importStatement(String(reader.result), ui.accountId);
        finish(lines);
      } catch (err) {
        fail(err);
      }
    };
    reader.readAsText(file);
  }

  /* ============================================================
     Path setter
     ============================================================ */
  function setPath(root, path, value) {
    const parts = path.split('.');
    let o = root;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!o[parts[i]] || typeof o[parts[i]] !== 'object') o[parts[i]] = {};
      o = o[parts[i]];
    }
    o[parts[parts.length - 1]] = value;
  }

  function activeInvoice() {
    const s = store();
    return currentRoute.view === 'invoice' ? E.invoiceById(s, currentRoute.id) : null;
  }

  /* ============================================================
     Events
     ============================================================ */
  function onInput(e) {
    const el = e.target;

    if (el.dataset && el.dataset.smp) {
      const st = sampleState();
      const key = el.dataset.smp;

      if (!el.dataset.smpRow) {
        st[key] = el.value;
        if (key === 'accountName' || key === 'accountNumber' || key === 'opening') scheduleSamplePreview();
        return;
      }

      const row = st.rows.find((r) => r.id === el.dataset.smpRow);
      if (!row) return;

      if (key === 'debit' || key === 'credit') {
        row[key] = el.value;
        if (num(el.value) > 0) {
          const other = key === 'debit' ? 'credit' : 'debit';
          row[other] = '';
          const twin = $(`[data-smp="${other}"][data-smp-row="${row.id}"]`);
          if (twin) twin.value = '';
        }
      } else {
        row[key] = el.value;
      }
      scheduleSamplePreview();
      return;
    }

    if (el.dataset && el.dataset.stmt === 'opening') {
      ui.statement.opening = el.value;
      const s = store();
      const model = E.statementFor(s, statementOpts(s));
      const hint = $('#stmtOpeningHint');
      if (hint) {
        hint.innerHTML = el.value.trim() === ''
          ? `Left blank, so the opening figure is carried forward from everything before ${esc(E.fmtDate(model.from, E.region(model.regionId).dateOrder))}: <b>${E.money(model.autoOpening, model.currency)}</b>.`
          : `Typed figure in use. The ledger implies ${E.money(model.autoOpening, model.currency)}.`;
      }
      refreshStatement();
      return;
    }

    if (el.dataset && el.dataset.settings) {
      const s = store();
      s.settings[el.dataset.settings] = el.value;
      save();
      if (el.dataset.settings === 'accent') {
        document.documentElement.style.setProperty('--doc-accent', el.value);
      }
      return;
    }

    if (el.dataset && el.dataset.inv === 'item') {
      const inv = activeInvoice();
      if (!inv) return;
      const item = inv.items[Number(el.dataset.idx)];
      if (!item) return;
      const k = el.dataset.k;
      const numeric = ['qty', 'rate', 'discount', 'taxRate'].includes(k);
      item[k] = numeric ? num(el.value) : el.value;
      inv.updatedAt = new Date().toISOString();
      save();
      refreshPreview();
      return;
    }

    if (el.dataset && el.dataset.inv === 'set') {
      const inv = activeInvoice();
      if (!inv) return;
      const path = el.dataset.path;
      let value;
      if (el.type === 'checkbox') value = el.checked;
      else if (el.type === 'number') value = num(el.value);
      else value = el.value;

      setPath(inv, path, value);

      if (path === 'regionId') {
        const reg = E.region(value);
        inv.currency = reg.currency;
        inv.pricesIncludeTax = !!reg.inclusiveByDefault;
        inv.number = E.nextNumber(store(), inv);
        if (reg.taxSystem === 'gst' && !inv.placeOfSupply) inv.placeOfSupply = store().settings.stateCode || '';
        (inv.items || []).forEach((it) => { it.taxRate = reg.defaultRate; });
        E.persist();
        mount(currentRoute, $('#app'));
        return;
      }
      if (path === 'status') {
        inv.status = value;
        mount(currentRoute, $('#app'));
        return;
      }
      inv.updatedAt = new Date().toISOString();
      save();
      refreshPreview();
      if (path === 'pricesIncludeTax') mount(currentRoute, $('#app'));
    }
  }

  function onChange(e) {
    const el = e.target;

    if (el.dataset && el.dataset.stmt && el.dataset.stmt !== 'opening') {
      const key = el.dataset.stmt;
      if (key === 'scope') {
        ui.statement.scope = el.value === 'vendor' ? 'vendor' : 'customer';
        ui.statement.partyId = '';
      } else if (key === 'party') {
        ui.statement.partyId = el.value;
      } else if (key === 'from') {
        ui.statement.from = el.value;
      } else if (key === 'to') {
        ui.statement.to = el.value;
      }
      mount(currentRoute, $('#app'));
      return;
    }

    if (el.id === 'invSearch') {
      ui.q = el.value;
      mount(currentRoute, $('#app'));
      const box = $('#invSearch');
      if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
      return;
    }

    if (el.id === 'smpFile' && el.files && el.files[0]) {
      importSampleFile(el.files[0]);
      return;
    }

    if (el.id === 'invStatementFile' && el.files && el.files[0]) {
      importStatementFile(el.files[0]);
      return;
    }

    if (el.dataset && el.dataset.settingsFile) {
      const key = el.dataset.settingsFile;
      const file = el.files && el.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        store().settings[key] = String(reader.result);
        E.persist();
        mount(currentRoute, $('#app'));
        toast(`${key === 'logo' ? 'Logo' : 'Signature'} updated.`);
      };
      reader.readAsDataURL(file);
      return;
    }

    if (el.dataset && el.dataset.account) {
      // reserved for account-scoped controls; the selector below handles selection
    }

    if (el.matches && el.matches('[data-inv-account]')) {
      ui.accountId = el.value;
      mount(currentRoute, $('#app'));
      return;
    }

    if (el.matches && el.matches('[data-inv="wh-section"]')) {
      const inv = activeInvoice();
      if (!inv) return;
      const reg = E.region(inv.regionId);
      const [section, idx] = el.value.split('|');
      const row = reg.tdsSections[Number(idx)];
      inv.withholding = { ...(inv.withholding || {}), enabled: true, section, rate: row ? row[2] : (inv.withholding || {}).rate, code: section === '194Q' ? 'TCS' : 'TDS' };
      E.persist();
      mount(currentRoute, $('#app'));
      return;
    }

    if (el.dataset && el.dataset.inv === 'set') {
      /* select / checkbox fire both input and change; onInput already applied it.
         Re-running here would double-advance the number series. */
      return;
    }
  }

  async function onClick(e) {
    const el = e.target.closest('[data-inv-action]');
    if (!el) return;
    const s = store();
    const action = el.dataset.invAction;
    const inv = activeInvoice();

    switch (action) {
      case 'close': closeModal(); return;
      case 'new': {
        const kind = el.dataset.kind === 'bill' ? 'bill' : 'invoice';
        const fresh = E.makeInvoice(s, { kind });
        fresh.items = [E.blankItem(E.region(fresh.regionId))];
        s.invoices.unshift(fresh);
        E.persist();
        location.hash = '#/invoice/' + fresh.id;
        return;
      }
      case 'open': location.hash = '#/invoice/' + el.dataset.id; return;
      case 'filter-status': ui.status = el.dataset.value; mount(currentRoute, $('#app')); return;
      case 'set-region':
        s.defaultRegion = el.dataset.region;
        s.regionPinned = true;
        E.persist();
        mount(currentRoute, $('#app'));
        toast(`Default region set to ${E.region(s.defaultRegion).country}.`);
        return;
      case 'use-country': {
        const own = ownRegion();
        if (!own) return;
        s.regionPinned = false;
        s.defaultRegion = own.id;
        E.persist();
        mount(currentRoute, $('#app'));
        toast(`Following your region — ${own.country}.`);
        return;
      }
      case 'print': if (inv) printInvoice(inv); return;
      case 'download': if (inv) downloadInvoice(inv); return;
      case 'renumber':
        if (inv) {
          inv.number = E.nextNumber(s, inv);
          E.persist();
          mount(currentRoute, $('#app'));
        }
        return;
      case 'duplicate': {
        if (!inv) return;
        const copy = JSON.parse(JSON.stringify(inv));
        copy.id = E.uid(inv.kind || 'invoice');
        copy.date = E.todayISO();
        copy.dueDate = E.addDays(copy.date, 15);
        copy.status = 'draft';
        copy.createdAt = new Date().toISOString();
        copy.items = (copy.items || []).map((it) => ({ ...it, id: E.uid('it') }));
        copy.number = E.nextNumber(s, copy);
        s.invoices.unshift(copy);
        E.persist();
        location.hash = '#/invoice/' + copy.id;
        toast('Duplicated as a new draft.');
        return;
      }
      case 'delete': {
        if (!inv) return;
        if (!window.confirm(`Delete ${inv.number}? Payments recorded against it are removed too.`)) return;
        s.invoices = s.invoices.filter((i) => i.id !== inv.id);
        s.payments = s.payments.filter((p) => p.invoiceId !== inv.id);
        E.persist();
        location.hash = '#/' + (inv.kind === 'bill' ? 'bills' : 'invoices');
        toast('Deleted.');
        return;
      }
      case 'add-item': {
        if (!inv) return;
        inv.items.push(E.blankItem(E.region(inv.regionId)));
        E.persist();
        mount(currentRoute, $('#app'));
        const rows = $$('.iline-desc');
        if (rows.length) rows[rows.length - 1].focus();
        return;
      }
      case 'del-item': {
        if (!inv) return;
        inv.items.splice(Number(el.dataset.idx), 1);
        if (!inv.items.length) inv.items.push(E.blankItem(E.region(inv.regionId)));
        E.persist();
        mount(currentRoute, $('#app'));
        return;
      }
      case 'add-catalogue': {
        if (!inv) return;
        if (!s.catalogue.length) { toast('The catalogue is empty. Lines you add are saved from the settings screen.', 'bad'); return; }
        s.catalogue.forEach((c) => inv.items.push({ ...E.blankItem(E.region(inv.regionId)), ...c, id: E.uid('it') }));
        E.persist();
        mount(currentRoute, $('#app'));
        return;
      }
      case 'new-customer': if (inv) partyModal(inv, null); return;
      case 'edit-customer': {
        const c = E.customerById(s, el.dataset.cust);
        if (inv && c) partyModal(inv, c);
        return;
      }
      case 'save-customer': {
        if (!inv) return;
        const c = E.customerById(s, el.dataset.cust) || { id: E.uid('cust') };
        c.name = $('#pmName').value.trim();
        c.attn = $('#pmAttn').value.trim();
        c.address = $('#pmAddress').value.trim();
        c.city = $('#pmCity').value.trim();
        c.state = $('#pmState').value.trim();
        c.postal = $('#pmPostal').value.trim();
        c.country = $('#pmCountry').value.trim();
        c.taxId = $('#pmTaxId').value.trim();
        c.email = $('#pmEmail').value.trim();
        c.phone = $('#pmPhone').value.trim();
        if (!c.name) { toast('A name is required.', 'bad'); return; }
        if (!E.customerById(s, c.id)) s.customers.push(c);
        inv.customerId = c.id;
        E.persist();
        closeModal();
        mount(currentRoute, $('#app'));
        return;
      }
      case 'payment': if (inv) paymentModal(inv); return;
      case 'save-payment': {
        if (!inv) return;
        const amount = num($('#payAmount').value);
        if (amount <= 0) { toast('Enter an amount greater than zero.', 'bad'); return; }
        s.payments.push({
          id: E.uid('pay'),
          invoiceId: inv.id,
          date: $('#payDate').value || E.todayISO(),
          amount,
          method: $('#payMethod').value,
          ref: $('#payRef').value.trim(),
          bankLineId: '',
        });
        if (inv.status === 'draft') inv.status = 'sent';
        E.persist();
        closeModal();
        mount(currentRoute, $('#app'));
        toast('Payment recorded.');
        return;
      }
      case 'new-account': accountModal(); return;
      case 'save-account': {
        const name = $('#acName').value.trim() || 'Bank account';
        s.accounts.push({
          id: E.uid('acc'),
          name,
          bank: $('#acBank').value.trim(),
          number: $('#acNumber').value.trim(),
          currency: $('#acCurrency').value.trim() || E.region(s.defaultRegion).currency,
        });
        ui.accountId = s.accounts[s.accounts.length - 1].id;
        E.persist();
        closeModal();
        mount(currentRoute, $('#app'));
        return;
      }
      case 'auto-match': {
        const found = E.autoMatch(s);
        E.persist();
        mount(currentRoute, $('#app'));
        toast(found.length ? `${found.length} receipt${found.length === 1 ? '' : 's'} matched to invoices.` : 'No confident matches — try matching a line manually.', found.length ? '' : 'bad');
        return;
      }
      case 'pick-match': {
        const line = s.statementLines.find((l) => l.id === el.dataset.line);
        if (line) matchModal(line);
        return;
      }
      case 'save-match': {
        const line = s.statementLines.find((l) => l.id === el.dataset.line);
        const doc = E.invoiceById(s, $('#matchDoc').value);
        if (!line || !doc) return;
        const amount = num($('#matchAmount').value);
        const pay = {
          id: E.uid('pay'),
          invoiceId: doc.id,
          date: line.date || E.todayISO(),
          amount,
          method: 'Bank transfer',
          ref: line.ref || line.description.slice(0, 40),
          bankLineId: line.id,
        };
        s.payments.push(pay);
        line.matchedPaymentId = pay.id;
        if (doc.status === 'draft') doc.status = 'sent';
        E.persist();
        closeModal();
        mount(currentRoute, $('#app'));
        return;
      }
      case 'unmatch': {
        const line = s.statementLines.find((l) => l.id === el.dataset.line);
        if (!line) return;
        s.payments = s.payments.filter((p) => p.id !== line.matchedPaymentId);
        line.matchedPaymentId = '';
        E.persist();
        mount(currentRoute, $('#app'));
        return;
      }
      case 'stmt-range': {
        const r = rangePreset(el.dataset.range);
        ui.statement.from = r.from;
        ui.statement.to = r.to;
        mount(currentRoute, $('#app'));
        return;
      }
      case 'stmt-print': printStatement(); return;
      case 'stmt-download': downloadStatement(); return;
      case 'sample-statement': location.hash = '#/sample'; return;
      case 'smp-download': downloadSample(); return;
      case 'smp-import': await importSample(); return;
      case 'smp-add': {
        const st = sampleState();
        const row = { id: E.uid('sr'), date: E.todayISO(), particulars: '', ref: '', debit: '', credit: '' };
        st.rows.push(row);
        mount(currentRoute, $('#app'));
        const inp = $(`[data-smp="particulars"][data-smp-row="${row.id}"]`);
        if (inp) inp.focus();
        return;
      }
      case 'smp-del': {
        const st = sampleState();
        st.rows = st.rows.filter((r) => r.id !== el.dataset.row);
        mount(currentRoute, $('#app'));
        return;
      }
      case 'smp-sort': {
        const st = sampleState();
        st.rows.sort((a, b) => String(a.date).localeCompare(String(b.date)));
        mount(currentRoute, $('#app'));
        toast('Rows sorted by date.');
        return;
      }
      case 'smp-generate': {
        const st = sampleState();
        st.rows = sampleRowsFrom(st);
        mount(currentRoute, $('#app'));
        toast(`${st.rows.length} rows generated. Edit any cell, or replace the set with your own CSV.`);
        return;
      }
      default:
    }
  }

  /* ============================================================
     Print / download
     ============================================================ */
  function printHTML(html, title) {
    const root = $('#printRoot');
    root.innerHTML = html;
    document.body.classList.add('printing');
    const prev = document.title;
    document.title = title;
    const done = () => {
      document.title = prev;
      document.body.classList.remove('printing');
      root.innerHTML = '';
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 80);
  }

  function exportHTML(html, filename, title) {
    const css = typeof currentStylesheet === 'function' ? currentStylesheet() : '';
    const doc = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" />
<title>${esc(title)}</title>
<style>
html,body{background:#e8ecf2;margin:0;padding:24px}
${css}
body.export .doc-scale{max-width:794px;margin:0 auto}
@media print{html,body{background:#fff;padding:0}}
</style></head>
<body class="export"><div class="doc-scale">${html}</div></body></html>`;
    downloadBlob(new Blob([doc], { type: 'text/html;charset=utf-8' }), filename);
  }

  function printInvoice(inv) {
    const s = store();
    printHTML(E.invoiceHTML(inv, s), `${inv.number} — ${E.partyLabel(s, inv)}`);
  }

  function downloadInvoice(inv) {
    const s = store();
    const name = String(inv.number || 'invoice').replace(/[^\w.-]+/g, '-');
    exportHTML(E.invoiceHTML(inv, s), `${name}.html`, inv.number || 'invoice');
    toast('Downloaded. Open it and print to PDF for a vector copy.');
  }

  function printStatement() {
    const s = store();
    const opts = statementOpts(s);
    const model = E.statementFor(s, opts);
    const name = (model.party && model.party.name) || 'statement';
    printHTML(E.statementHTML(s, opts), `Statement — ${name}`);
  }

  function downloadStatement() {
    const s = store();
    const opts = statementOpts(s);
    const model = E.statementFor(s, opts);
    const slug = String((model.party && model.party.name) || 'statement').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');
    exportHTML(E.statementHTML(s, opts), `statement-${slug || 'account'}.html`, `Statement — ${(model.party && model.party.name) || ''}`);
    toast('Downloaded. Open it and print to PDF for a vector copy.');
  }

  /* ============================================================
     Boot
     ============================================================ */
  function boot() {
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    document.addEventListener('click', onClick);
    window.addEventListener('qd:country', () => {
      if (!syncRegionFromCountry()) return;
      if (currentRoute.view === 'regions') mount(currentRoute, $('#app'));
    });
    syncRegionFromCountry();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  return { handles, mount, homeSection, navKey, viewList, viewAgeing, viewReconcile, viewRegions };
})();

if (typeof window !== 'undefined') window.InvoiceUI = InvoiceUI;
