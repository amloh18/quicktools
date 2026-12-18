/* ============================================================
   QuickDoc tools — document renderer
   Every layout returns one <article class="slip …"> that prints
   as a single A4 page (letters may flow onto further pages).
   ============================================================ */
'use strict';

const kv = (k, v) => `<div class="kv"><span class="k">${esc(k)}</span><span class="v">${esc(v) || '–'}</span></div>`;

function monogram(brand) {
  const source = brand.shortName || brand.name || 'R';
  return source.split(/\s+/).map((w) => w[0]).join('').replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase() || 'R';
}

function logoBlock(brand, cls = 'logo') {
  if (brand.logo) return `<img class="${cls}" src="${esc(brand.logo)}" alt="" />`;
  return `<div class="${cls} logo-fallback">${esc(monogram(brand))}</div>`;
}

function sigBlock(brand) {
  if (brand.signature) return `<img class="sig-img" src="${esc(brand.signature)}" alt="" />`;
  return `<div class="sig-space"></div>`;
}

function sealBlock(brand, size = '') {
  if (brand.stamp) return `<img class="stamp-img ${size}" src="${esc(brand.stamp)}" alt="" />`;
  return `<div class="seal ${size}"><span>${esc(brand.sealText || brand.name || '')}</span></div>`;
}

/* the date a fresh stamp prints: the document date, else today */
function stampPrintDate(doc) {
  const iso = doc && validISO(doc.date) ? doc.date : todayISO();
  return String(fmtDate(iso, 'dmy')).toUpperCase();
}

/* stamps placed by hand are pinned to the sheet as percentages, so they
   survive a re-render, page slicing, printing and raster export alike */
function stampLayer(ws, doc) {
  const stamps = ws.stamps || [];
  const marks = (doc.stamps || []).map((p) => {
    const stamp = stamps.find((s) => s.id === p.stampId);
    if (!stamp) return '';
    const left = clamp(+p.x || 50, 2, 98);
    const top = clamp(+p.y || 50, 1, 99);
    const width = clamp(+p.w || 24, 6, 80);
    const shape = stamp.shape === 'rect' ? 'rect' : 'round';
    /* stamps made in the maker print the date on the day they are placed */
    const date = stamp.dateOn ? `<b class="stamp-date">${esc(stampPrintDate(doc))}</b>` : '';
    return `<span class="stamp-mark is-${shape}" data-placement="${esc(p.id)}" style="left:${left}%;top:${top}%;width:${width}%;--rot:${+p.rot || 0}deg;--ink:${esc(stamp.ink || '#1d4ed8')}"><img src="${esc(stamp.dataUrl)}" alt="" />${date}</span>`;
  }).filter(Boolean);
  return `<div class="stamp-layer" aria-hidden="true">${marks.join('')}</div>`;
}

/* signature fields requested from a signer, unsigned boxes included */
function signatureLayer(doc) {
  const fields = Array.isArray(doc.signatureFields) ? doc.signatureFields : [];
  if (!fields.length) return '';
  const marks = fields.map((f) => {
    const left = clamp(+f.x || 64, 2, 92);
    const top = clamp(+f.y || 78, 1, 98);
    const width = clamp(+f.w || 26, 10, 60);
    const signed = !!(f.signed && f.signature);
    const stamp = signed && f.signedAt ? new Date(f.signedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
    if (signed) {
      return `<span class="sign-mark is-signed" data-action="share-sign-field" data-field="${esc(f.id)}" data-signed="1" title="Signed by ${esc(f.signer || 'signer')} — click to replace" style="left:${left}%;top:${top}%;width:${width}%">
      <span class="sign-label">${esc(f.label || 'Signature')}</span>
      <img src="${esc(f.signature)}" alt="" />
      <small>${esc(f.signer || 'Signed')}${stamp ? ' · ' + esc(stamp) : ''}</small>
    </span>`;
    }
    return `<span class="sign-mark is-empty" data-action="share-sign-field" data-field="${esc(f.id)}" role="button" tabindex="0" style="left:${left}%;top:${top}%;width:${width}%">
      <span class="sign-label">${esc(f.label || 'Signature')}</span>
      <span class="sign-line"></span>
      <small>Sign here</small>
    </span>`;
  }).join('');
  return `<div class="sign-layer">${marks}</div>`;
}

/* a verification or reference QR printed into the sheet */
function qrLayer(doc) {
  const qr = doc.qr;
  if (!qr || !qr.enabled || !qr.dataUrl) return '';
  return `<div class="qr-mark"><img src="${esc(qr.dataUrl)}" alt="" /><small>${esc(qr.caption || 'Scan to verify')}</small></div>`;
}

/* shared letterhead: logo + name + address + contact */
function letterhead(ctx, opts = {}) {
  const b = ctx.brand;
  const showContact = opts.contact !== false;
  return `
  <header class="lh ${opts.class || ''}">
    <div class="lh-left">
      ${logoBlock(b)}
      <div class="lh-id">
        <h1>${esc(b.name || (ctx.individual ? ctx.emp.name : 'Your organisation'))}</h1>
        ${b.tagline ? `<p class="lh-tag">${esc(b.tagline)}</p>` : ''}
        <p class="lh-addr">${esc(b.address)}</p>
        ${showContact ? `<p class="lh-contact">${[b.phone, b.email, b.website].filter(Boolean).map(esc).join(' · ')}</p>` : ''}
      </div>
    </div>
    ${opts.right ? `<div class="lh-right">${opts.right}</div>` : ''}
  </header>`;
}

function docMetaRow(ctx) {
  const bits = [];
  if (ctx.doc.refNo) bits.push(`<span><b>Ref.</b> ${esc(ctx.doc.refNo)}</span>`);
  bits.push(`<span><b>Date</b> ${esc(fmtDate(ctx.doc.date))}</span>`);
  if (ctx.doc.place) bits.push(`<span><b>Place</b> ${esc(ctx.doc.place)}</span>`);
  return `<div class="doc-meta">${bits.join('')}</div>`;
}

/* ============================================================
   1–5. Payslips
   Every design carries the same statutory content: establishment
   identity, employee identifiers, wage period, attendance basis,
   itemised earnings and deductions, net pay in words, employer
   contributions and the authorised signature.
   ============================================================ */
function slipNote(ctx) {
  return esc(ctx.doc.note || ctx.brand.footerNote || 'This is a computer generated payslip and does not require a signature.');
}

/* “01 Apr – 30 Apr 2026”, the wage period a wage slip has to state */
function payPeriodRange(period) {
  const { y, m } = parseKey(period);
  if (!y || !m) return '';
  const last = daysInMonth(period);
  return `01 ${MONTHS_TITLE[m - 1]} – ${pad(last)} ${MONTHS_TITLE[m - 1]} ${y}`;
}

function payPayment(doc) {
  const f = doc.fields || {};
  const mode = String(f.paymentMode || '').trim() || 'Bank transfer';
  const date = validISO(f.paymentDate) ? f.paymentDate : doc.date;
  return { mode, date: fmtDate(date, 'dmy') };
}

/* the employer's statutory share is not a deduction, but it belongs on
   the slip: EPF mirrors the member share, ESI is 3.25% against 0.75% */
function statutoryShares(doc) {
  const rows = doc.deductions || [];
  const sum = (re) => round2(rows.filter((r) => re.test(String(r.label || ''))).reduce((s, r) => s + num(r.amount), 0));
  const pf = sum(/provident|epf|\bpf\b|p\.f\./i);
  const esi = sum(/\besi\b|esic/i);
  return { pf, esi, employerPf: round2(pf), employerEsi: round2((esi * 13) / 3) };
}

function employerStrip(doc, cls = '') {
  const s = statutoryShares(doc);
  if (!s.pf && !s.esi) return '';
  const bits = [];
  if (s.pf) bits.push(`<span><i>EPF</i><b>₹ ${fmt(s.employerPf)}</b></span>`);
  if (s.esi) bits.push(`<span><i>ESI</i><b>₹ ${fmt(s.employerEsi)}</b></span>`);
  return `<div class="er-strip ${cls}"><em>Employer contribution · not deducted from pay</em>${bits.join('')}</div>`;
}

function signOff(brand, role = 'Authorised signatory', cls = '') {
  return `<div class="sign-off ${cls}">
    ${brand.signature ? `<img class="sig-img" src="${esc(brand.signature)}" alt="" />` : '<div class="sig-space"></div>'}
    <span class="so-rule"></span>
    <b>${esc(brand.signatoryName || brand.name || '')}</b>
    <small>${esc(role)}</small>
  </div>`;
}

function payslipClassic(ctx) {
  const { emp: e, doc: d, brand } = ctx;
  const t = payTotals(d);
  const pay = payPayment(d);
  const ids = [brand.cin ? `CIN ${brand.cin}` : '', brand.gstin ? `GSTIN ${brand.gstin}` : ''].filter(Boolean).map(esc).join(' · ');
  return `
  <header class="c-head">
    <div class="c-brand">
      ${logoBlock(brand, 'logo c-logo')}
      <div class="c-brand-txt">
        <h1>${esc(brand.name)}</h1>
        <p>${esc(brand.address)}</p>
        ${ids ? `<p class="c-ids">${ids}</p>` : ''}
      </div>
    </div>
    <div class="c-month">
      <span>Payslip</span>
      <strong>${monthShort(d.period)}</strong>
      <small>${monthLabel(d.period)}</small>
    </div>
  </header>
  <div class="c-band">
    <span><em>Wage period</em><b>${esc(payPeriodRange(d.period))}</b></span>
    <span><em>Paid days</em><b>${esc(d.days.paid)} of ${esc(d.days.inMonth)}</b></span>
    <span><em>Payment</em><b>${esc(pay.mode)} · ${esc(pay.date)}</b></span>
  </div>
  <div class="c-info">
    ${kv('Employee name', e.name)}
    ${kv('Employee code', e.code)}
    ${kv('Designation', e.designation)}
    ${kv('Department', e.department)}
    ${kv('Date of joining', fmtDate(e.doj))}
    ${kv('Location', e.location)}
    ${kv('PAN', e.pan)}
    ${kv('UAN', e.pfUan)}
    ${kv('PF number', e.pfNo)}
    ${kv('ESI number', e.esiNo)}
    ${kv('Bank account', [e.bankName, e.bankAccount].filter(Boolean).join(' · '))}
    ${kv('LOP days', d.days.lop)}
  </div>
  <table class="c-table">
    <thead><tr><th>Emoluments</th><th class="num">Amount (₹)</th><th>Deductions</th><th class="num">Amount (₹)</th></tr></thead>
    <tbody>${pairRows(d.earnings, d.deductions)}</tbody>
    <tfoot><tr>
      <td class="lbl">Gross pay</td><td class="num">${fmt(t.earnings)}</td>
      <td class="lbl">Total deductions</td><td class="num">${fmt(t.deductions)}</td>
    </tr></tfoot>
  </table>
  <div class="c-net">
    <span>Net pay</span>
    <strong>₹ ${fmt(t.net)}</strong>
    <em>${esc(inWords(t.net))}</em>
  </div>
  <div class="c-bottom">
    <div class="c-er-cell">
      ${employerStrip(d, 'c-er')}
      <p class="c-er-note">Employer contributions are shown for information and are not recovered from the employee.</p>
    </div>
    ${signOff(brand, 'Authorised signatory', 'c-sign')}
  </div>
  <p class="muted-note">${slipNote(ctx)}</p>`;
}

function payslipCorporate(ctx) {
  const { emp: e, doc: d, brand } = ctx;
  const t = payTotals(d);
  const pay = payPayment(d);
  const ids = [brand.cin ? `CIN ${brand.cin}` : '', brand.gstin ? `GSTIN ${brand.gstin}` : ''].filter(Boolean).map(esc).join(' · ');
  const meta = [
    ['Name', `${e.name}${e.code ? ` [${e.code}]` : ''}`],
    ['Designation', e.designation],
    ['Department', e.department],
    ['Date of joining', fmtDate(e.doj)],
    ['Location', e.location],
    ['Band', e.band],
    ['Bank name', e.bankName],
    ['Account no.', e.bankAccount],
    ['PAN', e.pan],
    ['UAN', e.pfUan],
    ['PF no.', e.pfNo],
    ['ESI no.', e.esiNo],
    ['Effective work days', d.days.worked],
    ['LOP', `${d.days.lop} days`],
    ['Paid days', `${d.days.paid} / ${d.days.inMonth}`],
    ['Payment', `${pay.mode} · ${pay.date}`],
  ].map(([k, v]) => kv(k, v)).join('');
  return `
  <header class="corp-head">
    <div class="corp-id">
      <h1>${esc(brand.name)}</h1>
      <p>${esc(brand.address)}</p>
      ${ids ? `<p class="corp-ids">${ids}</p>` : ''}
    </div>
    <div class="corp-ref">
      <div><span>Payslip no.</span><b>${esc(d.refNo || '—')}</b></div>
      <div><span>Issued</span><b>${esc(fmtDate(d.date, 'dmy'))}</b></div>
    </div>
  </header>
  <div class="corp-title">
    <strong>Payslip for the month of ${monthLabel(d.period)}</strong>
    <span>${esc(payPeriodRange(d.period))}</span>
  </div>
  <div class="corp-meta">${meta}</div>
  <table class="corp-table">
    <thead><tr><th>Earnings</th><th class="num">Actual</th><th>Deductions</th><th class="num">Actual</th></tr></thead>
    <tbody>${pairRows(d.earnings, d.deductions)}</tbody>
    <tfoot><tr>
      <td class="lbl">Total earnings</td><td class="num">${fmt(t.earnings)}</td>
      <td class="lbl">Total deductions</td><td class="num">${fmt(t.deductions)}</td>
    </tr></tfoot>
  </table>
  <div class="corp-net">
    <span>Net pay for the month <i>(total earnings less total deductions)</i></span>
    <strong>₹ ${fmt(t.net)}</strong>
  </div>
  <div class="corp-words">(${esc(inWords(t.net))})</div>
  ${employerStrip(d, 'corp-er')}
  <div class="corp-signrow">
    <div class="corp-pay">
      <span>Payment mode</span><b>${esc(pay.mode)}</b>
      <span>Date of payment</span><b>${esc(pay.date)}</b>
    </div>
    ${signOff(brand, 'Authorised signatory', 'corp-sign')}
  </div>
  <div class="corp-foot">${slipNote(ctx)}</div>`;
}

function payslipFormal(ctx) {
  const { emp: e, doc: d, brand } = ctx;
  const t = payTotals(d);
  const pay = payPayment(d);
  return `
  <div class="f-border">
    <header class="f-head">
      <h1>${esc(brand.name)}</h1>
      <p>${esc(brand.address)}</p>
      <div class="f-title">Pay Slip</div>
      <div class="f-period">For the month of ${monthLabel(d.period)}</div>
    </header>
    <table class="f-details">
      <tbody>
        <tr><td class="k">Employee name</td><td class="v">${esc(e.name)}</td><td class="k">Employee code</td><td class="v">${esc(e.code) || '–'}</td></tr>
        <tr><td class="k">Designation</td><td class="v">${esc(e.designation)}</td><td class="k">Division</td><td class="v">${esc(e.department) || '–'}</td></tr>
        <tr><td class="k">Date of joining</td><td class="v">${fmtDate(e.doj)}</td><td class="k">Location</td><td class="v">${esc(e.location) || '–'}</td></tr>
        <tr><td class="k">PAN</td><td class="v">${esc(e.pan)}</td><td class="k">PF no.</td><td class="v">${esc(e.pfNo) || '–'}</td></tr>
        <tr><td class="k">PF UAN</td><td class="v">${esc(e.pfUan) || '–'}</td><td class="k">ESI no.</td><td class="v">${esc(e.esiNo) || '–'}</td></tr>
        <tr><td class="k">Bank / A/c</td><td class="v">${esc(e.bankName)} ${esc(e.bankAccount)}</td><td class="k">Paid days</td><td class="v">${esc(d.days.paid)} / ${esc(d.days.inMonth)}</td></tr>
        <tr><td class="k">Wage period</td><td class="v">${esc(payPeriodRange(d.period))}</td><td class="k">LOP days</td><td class="v">${esc(d.days.lop)}</td></tr>
        <tr><td class="k">Payment mode</td><td class="v">${esc(pay.mode)}</td><td class="k">Date of payment</td><td class="v">${esc(pay.date)}</td></tr>
      </tbody>
    </table>
    <div class="f-cols">
      <div>
        <div class="f-sec-title">Earnings</div>
        <table class="f-table">
          <thead><tr><th style="width:8%">Sl</th><th>Particulars</th><th style="width:34%" class="num">Amount (₹)</th></tr></thead>
          <tbody>${listRows(d.earnings, true)}</tbody>
          <tfoot><tr class="total"><td></td><td>Gross pay</td><td class="num">${fmt(t.earnings)}</td></tr></tfoot>
        </table>
      </div>
      <div>
        <div class="f-sec-title">Deductions</div>
        <table class="f-table">
          <thead><tr><th style="width:8%">Sl</th><th>Particulars</th><th style="width:34%" class="num">Amount (₹)</th></tr></thead>
          <tbody>${listRows(d.deductions, true)}</tbody>
          <tfoot><tr class="total"><td></td><td>Total</td><td class="num">${fmt(t.deductions)}</td></tr></tfoot>
        </table>
      </div>
    </div>
    <div class="f-net"><span class="lbl">Net pay</span><strong>₹ ${fmt(t.net)}</strong></div>
    <div class="f-words">(${esc(inWords(t.net))})</div>
    ${employerStrip(d, 'f-er')}
    <div class="f-sign">
      <span>Employee signature</span>
      <span class="f-sign-auth">${brand.signature ? `<img class="sig-img" src="${esc(brand.signature)}" alt="" />` : '<div class="sig-space"></div>'}Authorised signatory</span>
    </div>
    <div class="f-note">${slipNote(ctx)}</div>
  </div>`;
}

function payslipModern(ctx) {
  const { emp: e, doc: d, brand } = ctx;
  const t = payTotals(d);
  const pay = payPayment(d);
  return `
  <div class="m-top">
    <div class="m-brand">
      <div class="m-mark">${esc(monogram(brand))}</div>
      <div>
        <strong>${esc(brand.name)}</strong>
        <span>${esc(brand.address)}</span>
      </div>
    </div>
    <div class="m-period">
      <span>Payslip</span>
      <strong>${monthLabel(d.period)}</strong>
      <small>${esc(payPeriodRange(d.period))}</small>
    </div>
  </div>
  <div class="m-hero">
    <div>
      <span class="m-eyebrow">Net pay</span>
      <h2>₹ ${fmt(t.net)}</h2>
      <em>${esc(inWords(t.net))}</em>
    </div>
    <div class="m-stats">
      <div><span>Gross</span><b>₹ ${fmt(t.earnings)}</b></div>
      <div><span>Deductions</span><b>₹ ${fmt(t.deductions)}</b></div>
      <div><span>Paid days</span><b>${esc(d.days.paid)} / ${esc(d.days.inMonth)}</b></div>
    </div>
  </div>
  <div class="m-details">
    ${kv('Employee', e.name)}${kv('Code', e.code)}${kv('Designation', e.designation)}
    ${kv('Date of joining', fmtDate(e.doj))}${kv('PAN', e.pan)}${kv('UAN', e.pfUan)}
    ${kv('Bank', [e.bankName, e.bankAccount].filter(Boolean).join(' · '))}${kv('LOP', `${d.days.lop} days`)}${kv('Paid via', `${pay.mode} · ${pay.date}`)}
  </div>
  <div class="m-cols">
    <div class="m-card">
      <h4>Earnings</h4>
      <ul>
        ${d.earnings.map((r) => `<li><span>${esc(r.label)}</span><b>${money(r.amount)}</b></li>`).join('')}
        <li class="total"><span>Gross</span><b>${fmt(t.earnings)}</b></li>
      </ul>
    </div>
    <div class="m-card">
      <h4>Deductions</h4>
      <ul>
        ${d.deductions.map((r) => `<li><span>${esc(r.label)}</span><b>${money(r.amount)}</b></li>`).join('')}
        <li class="total"><span>Total</span><b>${fmt(t.deductions)}</b></li>
      </ul>
    </div>
  </div>
  ${employerStrip(d, 'm-er')}
  <div class="m-pay">
    <div>
      <span>Payment</span>
      <b>${esc(pay.mode)} on ${esc(pay.date)}</b>
    </div>
    <div class="m-sign">
      ${brand.signature ? `<img class="sig-img" src="${esc(brand.signature)}" alt="" />` : '<span class="so-rule"></span>'}
      <b>${esc(brand.signatoryName || brand.name || '')}</b>
      <small>Authorised signatory</small>
    </div>
  </div>
  <div class="m-foot">${slipNote(ctx)}</div>`;
}

function payslipCompact(ctx) {
  const { emp: e, doc: d, brand } = ctx;
  const t = payTotals(d);
  const pay = payPayment(d);
  const s = statutoryShares(d);
  return `
  <div class="k-head">
    <strong>${esc(brand.name)}</strong>
    <span>Payslip · ${monthShort(d.period)}</span>
  </div>
  <div class="k-lines">
    <div><span class="k">Name</span><span class="v">${esc(e.name)}</span></div>
    <div><span class="k">Code</span><span class="v">${esc(e.code) || '–'}</span></div>
    <div><span class="k">Designation</span><span class="v">${esc(e.designation)}</span></div>
    <div><span class="k">DOJ</span><span class="v">${fmtDate(e.doj, 'short')}</span></div>
    <div><span class="k">PAN</span><span class="v">${esc(e.pan)}</span></div>
    <div><span class="k">PF UAN</span><span class="v">${esc(e.pfUan) || '–'}</span></div>
    <div><span class="k">Bank / A/c</span><span class="v">${esc(e.bankName)} ${esc(e.bankAccount)}</span></div>
    <div><span class="k">Paid days</span><span class="v">${esc(d.days.paid)} / ${esc(d.days.inMonth)}</span></div>
    <div><span class="k">Wage period</span><span class="v">${esc(payPeriodRange(d.period))}</span></div>
    <div><span class="k">Payment</span><span class="v">${esc(pay.mode)} · ${esc(pay.date)}</span></div>
  </div>
  <table>
    <thead><tr><th>Earnings</th><th class="num">₹</th><th>Deductions</th><th class="num">₹</th></tr></thead>
    <tbody>${pairRows(d.earnings, d.deductions)}</tbody>
    <tfoot><tr class="total"><td>Gross pay</td><td class="num">${fmt(t.earnings)}</td><td>Total deductions</td><td class="num">${fmt(t.deductions)}</td></tr></tfoot>
  </table>
  <div class="k-net"><span>Net pay: ₹ ${fmt(t.net)}</span><em>${esc(inWords(t.net))}</em></div>
  <div class="k-er">
    ${(s.pf || s.esi)
      ? `<span>Employer contribution — ${[s.pf ? `EPF ₹ ${fmt(s.employerPf)}` : '', s.esi ? `ESI ₹ ${fmt(s.employerEsi)}` : ''].filter(Boolean).join(' · ')}</span>`
      : ''}
    <b>${esc(brand.signatoryName || brand.name || '')} · authorised signatory</b>
  </div>
  <div class="k-note">${slipNote(ctx)}</div>
  <div class="k-cut">✂ &nbsp; CUT HERE &nbsp; ✂</div>`;
}

const PAYSLIP_TEMPLATES = {
  classic: { label: 'Classic statement', cls: 't-classic', render: payslipClassic },
  corporate: { label: 'Corporate ledger', cls: 't-corp', render: payslipCorporate },
  formal: { label: 'Formal / government', cls: 't-formal', render: payslipFormal },
  modern: { label: 'Modern minimal', cls: 't-modern', render: payslipModern },
  compact: { label: 'Compact (2 per page)', cls: 't-compact', render: payslipCompact },
};

function pairRows(earnings, deductions) {
  const n = Math.max(earnings.length, deductions.length);
  let out = '';
  for (let i = 0; i < n; i++) {
    const a = earnings[i];
    const b = deductions[i];
    out += `<tr>
      <td class="lbl">${a ? esc(a.label) : ''}</td><td class="num">${a ? money(a.amount) : ''}</td>
      <td class="lbl">${b ? esc(b.label) : ''}</td><td class="num">${b ? money(b.amount) : ''}</td>
    </tr>`;
  }
  return out || '<tr><td colspan="4">&nbsp;</td></tr>';
}

function listRows(rows, withSl) {
  if (!rows.length) return `<tr><td colspan="${withSl ? 3 : 2}">&nbsp;</td></tr>`;
  return rows.map((r, i) => `<tr>
    ${withSl ? `<td class="sl">${i + 1}</td>` : ''}
    <td>${esc(r.label)}</td><td class="num">${money(r.amount)}</td>
  </tr>`).join('');
}

/* ============================================================
   Letters
   ============================================================ */
function formatInline(text) {
  return esc(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+)__/g, '<u>$1</u>')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
}

/* plain paragraphs plus simple formatting: **bold**, *italic*,
   __underline__ and - / 1. list lines. Nothing else is interpreted. */
function paragraphs(text) {
  const src = String(text || '').trim();
  if (!src) return '';
  return src
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const lines = block.split('\n').map((line) => line.replace(/\s+$/, ''));
      if (lines.every((line) => /^\s*[-•]\s+/.test(line))) {
        return `<ul class="doc-list">${lines.map((line) => `<li>${formatInline(line.replace(/^\s*[-•]\s+/, ''))}</li>`).join('')}</ul>`;
      }
      if (lines.every((line) => /^\s*\d+[.)]\s+/.test(line))) {
        return `<ol class="doc-list">${lines.map((line) => `<li>${formatInline(line.replace(/^\s*\d+[.)]\s+/, ''))}</li>`).join('')}</ol>`;
      }
      return `<p>${lines.map((line) => formatInline(line)).join('<br />')}</p>`;
    })
    .join('');
}

/* the layouts print their own closing block; drop any pasted-in duplicate */
function stripSignoff(text) {
  return String(text || '')
    .replace(/\s*\n\s*(?:Yours (?:faithfully|sincerely|truly)|Sincerely|(?:Warm|Best|Kind) regards|Regards),?[\s\S]*$/i, '')
    .trim();
}

function letterClassic(ctx) {
  const { doc, emp, brand } = ctx;
  return `
  ${letterhead(ctx, { right: `<div class="lh-doc">${esc(typeDef(doc.type).label)}</div>` })}
  <div class="doc-rule"></div>
  <div class="l-meta">
    ${doc.refNo ? `<div><span>Ref.</span> ${esc(doc.refNo)}</div>` : ''}
    <div><span>Date</span> ${esc(fmtDate(doc.date))}</div>
  </div>
  <div class="l-to">
    <div class="l-to-label">To</div>
    <strong>${esc(emp.name)}</strong>
    <div>${esc(emp.designation)}${emp.code ? ` · ${esc(emp.code)}` : ''}</div>
    ${emp.address ? `<div>${esc(emp.address)}</div>` : ''}
  </div>
  ${doc.subject ? `<div class="l-subject"><span>Subject:</span> ${esc(doc.subject)}</div>` : ''}
  ${typeDef(doc.type).fieldsTable ? memoFields(ctx) : ''}
  <div class="l-body">${paragraphs(stripSignoff(ctx.text))}</div>
  <div class="l-close">
    <p>Yours sincerely,</p>
    <div class="l-sign">
      ${sigBlock(brand)}
      <div class="l-sign-name">${esc(brand.signatoryName || '')}</div>
      <div class="l-sign-role">${esc(brand.signatoryRole || '')}</div>
      <div class="l-sign-co">${esc(brand.name || '')}</div>
    </div>
  </div>
  ${doc.place ? `<div class="l-place">Place: ${esc(doc.place)}</div>` : ''}
  <footer class="l-foot">
    ${[brand.cin ? 'CIN: ' + brand.cin : '', brand.gstin ? 'GSTIN: ' + brand.gstin : '', brand.address].filter(Boolean).join(' · ')}
  </footer>`;
}

/* modern letter: accent band, sans-serif, subject as a headline */
function letterModern(ctx) {
  const { doc, emp, brand } = ctx;
  return `
  <header class="ltm-head">
    <div class="ltm-brand">
      ${logoBlock(brand, 'logo ltm-logo')}
      <div class="ltm-id">
        <strong>${esc(brand.name)}</strong>
        <span>${esc(brand.tagline || brand.address || '')}</span>
      </div>
    </div>
    <div class="ltm-kind">${esc(typeDef(doc.type).label)}</div>
  </header>
  <div class="ltm-rule"></div>
  <div class="ltm-meta">
    ${doc.refNo ? `<span><b>Ref.</b> ${esc(doc.refNo)}</span>` : '<span></span>'}
    <span><b>Date</b> ${esc(fmtDate(doc.date))}</span>
  </div>
  <div class="ltm-to">
    <span class="ltm-label">To</span>
    <strong>${esc(emp.name)}</strong>
    <small>${esc(emp.designation)}${emp.code ? ' · ' + esc(emp.code) : ''}</small>
    ${emp.address ? `<small>${esc(emp.address)}</small>` : ''}
  </div>
  ${doc.subject ? `<div class="ltm-subject">${esc(doc.subject)}</div>` : ''}
  ${typeDef(doc.type).fieldsTable ? memoFields(ctx) : ''}
  <div class="ltm-body">${paragraphs(stripSignoff(ctx.text))}</div>
  <div class="ltm-sign">
    <p>Yours sincerely,</p>
    ${sigBlock(brand)}
    <b>${esc(brand.signatoryName || '')}</b>
    <span>${esc(brand.signatoryRole || '')}</span>
    <small>${esc(brand.name || '')}</small>
  </div>
  ${doc.place ? `<div class="ltm-place">${esc(doc.place)}</div>` : ''}
  <footer class="ltm-foot">${[brand.phone, brand.email, brand.website].filter(Boolean).map(esc).join(' · ')}</footer>`;
}

/* formal letter: centred head, ruled rule, indented body, closing block */
function letterFormal(ctx) {
  const { doc, emp, brand } = ctx;
  return `
  <header class="ltf-head">
    ${logoBlock(brand, 'logo ltf-logo')}
    <h1>${esc(brand.name)}</h1>
    <p>${esc(brand.address)}</p>
    <p class="ltf-contact">${[brand.phone, brand.email, brand.website].filter(Boolean).map(esc).join(' · ')}</p>
    ${brand.cin ? `<p class="ltf-small">CIN: ${esc(brand.cin)}</p>` : ''}
  </header>
  <div class="ltf-rule"></div>
  <div class="ltf-meta">
    <span>${doc.refNo ? 'Ref. ' + esc(doc.refNo) : ''}</span>
    <span>Date: ${esc(fmtDate(doc.date))}</span>
  </div>
  <div class="ltf-to">
    <span class="ltf-label">To,</span>
    <strong>${esc(emp.name)}</strong>
    <div>${esc(emp.designation)}${emp.code ? ' · ' + esc(emp.code) : ''}</div>
    ${emp.address ? `<div>${esc(emp.address)}</div>` : ''}
  </div>
  ${doc.subject ? `<div class="ltf-subject"><span>Sub:</span> ${esc(doc.subject)}</div>` : ''}
  ${typeDef(doc.type).fieldsTable ? memoFields(ctx) : ''}
  <div class="ltf-body">${paragraphs(stripSignoff(ctx.text))}</div>
  <div class="ltf-close">
    <p>Yours faithfully,</p>
    <div class="ltf-sign">
      ${sigBlock(brand)}
      <b>${esc(brand.signatoryName || '')}</b>
      <span>${esc(brand.signatoryRole || '')}</span>
    </div>
  </div>
  ${doc.place ? `<div class="ltf-place">Place: ${esc(doc.place)}</div>` : ''}
  <footer class="ltf-foot">${[brand.cin ? 'CIN: ' + brand.cin : '', brand.gstin ? 'GSTIN: ' + brand.gstin : ''].filter(Boolean).join(' · ')}</footer>`;
}

/* ============================================================
   Agreements, notices, forms and records
   ============================================================ */
function memoFields(ctx) {
  const t = typeDef(ctx.doc.type);
  if (!t.fieldsTable) return '';
  const defs = new Map((t.fields || []).map((f) => [f.k, f]));
  const rows = Object.keys(ctx.doc.fields || {})
    .filter((k) => k !== 'recipient')
    .map((k) => {
      const def = defs.get(k) || { label: k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()) };
      let value = ctx.doc.fields[k];
      if (value === '' || value === null || value === undefined) return '';
      if (def.type === 'date' && validISO(value)) value = fmtDate(value);
      return `<div class="mf"><span>${esc(def.label || k)}</span><b>${esc(value)}</b></div>`;
    })
    .filter(Boolean);
  return rows.length ? `<div class="memo-facts">${rows.join('')}</div>` : '';
}

function memoClassic(ctx) {
  const { doc, brand } = ctx;
  const t = typeDef(doc.type);
  const recipient = (doc.fields || {}).recipient;
  const personal = t.group === 'personal';
  const signer = personal
    ? { name: ctx.emp.name, role: ctx.emp.designation, org: '' }
    : { name: brand.signatoryName, role: brand.signatoryRole, org: brand.name };
  return `
  ${letterhead(ctx, { right: `<div class="lh-doc">${esc(t.label)}</div>` })}
  <div class="doc-rule"></div>
  ${docMetaRow(ctx)}
  ${recipient ? `<div class="memo-to"><div class="l-to-label">To</div><strong>${esc(recipient)}</strong></div>` : ''}
  ${doc.subject ? `<div class="l-subject memo-subject"><span>Subject:</span> ${esc(doc.subject)}</div>` : ''}
  ${memoFields(ctx)}
  <div class="l-body memo-body">${paragraphs(stripSignoff(ctx.text))}</div>
  <div class="l-close">
    <p>Yours sincerely,</p>
    <div class="l-sign">
      ${personal ? '<div class="sig-space"></div>' : sigBlock(brand)}
      <div class="l-sign-name">${esc(signer.name || '')}</div>
      <div class="l-sign-role">${esc(signer.role || '')}</div>
      <div class="l-sign-co">${esc(signer.org || '')}</div>
    </div>
  </div>
  ${doc.place ? `<div class="l-place">Place: ${esc(doc.place)}</div>` : ''}
  <footer class="l-foot">
    ${[brand.cin ? 'CIN: ' + brand.cin : '', brand.gstin ? 'GSTIN: ' + brand.gstin : '', brand.address].filter(Boolean).join(' · ')}
  </footer>`;
}

/* modern memo: solid accent band with the document kind */
function memoModern(ctx) {
  const { doc, brand } = ctx;
  const t = typeDef(doc.type);
  const recipient = (doc.fields || {}).recipient;
  const personal = t.group === 'personal';
  const signer = personal
    ? { name: ctx.emp.name, role: ctx.emp.designation, org: '' }
    : { name: brand.signatoryName, role: brand.signatoryRole, org: brand.name };
  return `
  <div class="mm-band">
    <div class="mm-brand">${logoBlock(brand, 'logo mm-logo')}<strong>${esc(brand.name)}</strong></div>
    <span>${esc(t.label)}</span>
  </div>
  <div class="mm-meta">
    ${doc.refNo ? `<span><b>Ref.</b> ${esc(doc.refNo)}</span>` : '<span></span>'}
    <span><b>Date</b> ${esc(fmtDate(doc.date))}</span>
  </div>
  ${recipient ? `<div class="mm-to"><span>To</span><strong>${esc(recipient)}</strong></div>` : ''}
  ${doc.subject ? `<h2 class="mm-subject">${esc(doc.subject)}</h2>` : ''}
  ${memoFields(ctx)}
  <div class="mm-body">${paragraphs(stripSignoff(ctx.text))}</div>
  <div class="mm-close">
    <p>Yours sincerely,</p>
    ${personal ? '<div class="sig-space"></div>' : sigBlock(brand)}
    <b>${esc(signer.name || '')}</b>
    <span>${esc(signer.role || '')}</span>
    <small>${esc(signer.org || '')}</small>
  </div>
  ${doc.place ? `<div class="mm-place">${esc(doc.place)}</div>` : ''}
  <footer class="mm-foot">${[brand.cin ? 'CIN: ' + brand.cin : '', brand.gstin ? 'GSTIN: ' + brand.gstin : '', brand.address].filter(Boolean).join(' · ')}</footer>`;
}

/* ============================================================
   Certificates
   ============================================================ */
function salaryBlock(ctx) {
  const f = ctx.doc.fields || {};
  return `
  <table class="cert-salary">
    <tbody>
      <tr><td>Monthly gross salary</td><td class="num">₹ ${fmt(f.monthlyGross)}</td></tr>
      <tr><td>Monthly net (take home)</td><td class="num">₹ ${fmt(f.monthlyNet)}</td></tr>
      <tr class="total"><td>Annual cost to company</td><td class="num">₹ ${fmt(f.annualCTC)}</td></tr>
    </tbody>
  </table>
  ${num(f.annualCTC) ? `<p class="cert-words">${esc(inWords(f.annualCTC))} per annum</p>` : ''}`;
}

function certificateOrnate(ctx) {
  const { doc, emp, brand } = ctx;
  return `
  <div class="cert-frame">
    <div class="cert-inner">
      <header class="cert-head">
        ${logoBlock(brand, 'logo cert-logo')}
        <h1>${esc(brand.name)}</h1>
        <p>${esc(brand.address)}</p>
        ${brand.cin ? `<p class="cert-small">CIN: ${esc(brand.cin)}</p>` : ''}
      </header>
      <div class="cert-ornament"><span></span>❖<span></span></div>
      <h2 class="cert-title">${esc(doc.subject || typeDef(doc.type).label)}</h2>
      ${doc.refNo ? `<div class="cert-ref">Ref. ${esc(doc.refNo)}</div>` : ''}
      <div class="cert-body">${paragraphs(ctx.text)}</div>
      ${typeDef(doc.type).salary ? salaryBlock(ctx) : ''}
      <div class="cert-foot">
        <div class="cert-side">
          ${sealBlock(brand)}
          <div class="cert-seal-cap">${esc(brand.city || '')}</div>
        </div>
        <div class="cert-side cert-sign">
          ${sigBlock(brand)}
          <div class="l-sign-name">${esc(brand.signatoryName || '')}</div>
          <div class="l-sign-role">${esc(brand.signatoryRole || '')}</div>
        </div>
      </div>
      <div class="cert-daten">
        <span>Date: ${esc(fmtDate(doc.date))}</span>
        <span>Place: ${esc(doc.place || brand.city || '')}</span>
      </div>
      ${brand.footerNote ? `<div class="cert-note">${esc(brand.footerNote)}</div>` : ''}
    </div>
  </div>`;
}

/* minimal certificate: no frame, a thin rule and a generous signature line */
function certificateMinimal(ctx) {
  const { doc, brand } = ctx;
  return `
  <div class="certm">
    <header class="certm-head">
      <div class="certm-brand">
        ${logoBlock(brand, 'logo certm-logo')}
        <div><strong>${esc(brand.name)}</strong><span>${esc(brand.address)}</span></div>
      </div>
      <span class="certm-ref">${doc.refNo ? 'Ref. ' + esc(doc.refNo) : ''}</span>
    </header>
    <div class="certm-rule"></div>
    <div class="certm-kicker">${esc(doc.subject || typeDef(doc.type).label)}</div>
    <div class="certm-body">${paragraphs(ctx.text)}</div>
    ${typeDef(doc.type).salary ? salaryBlock(ctx) : ''}
    <div class="certm-sign">
      <div class="certm-sign-col">${sigBlock(brand)}<b>${esc(brand.signatoryName || '')}</b><span>${esc(brand.signatoryRole || '')}</span></div>
      ${sealBlock(brand, 'certm-seal')}
    </div>
    <div class="certm-foot"><span>Date: ${esc(fmtDate(doc.date))}</span><span>Place: ${esc(doc.place || brand.city || '')}</span></div>
  </div>`;
}

/* bordered certificate: double-line border, ruled heading and corner ticks */
function certificateBordered(ctx) {
  const { doc, brand } = ctx;
  return `
  <div class="certb">
    <div class="certb-inner">
      <header class="certb-head">
        ${logoBlock(brand, 'logo certb-logo')}
        <h1>${esc(brand.name)}</h1>
        <p>${esc(brand.address)}</p>
      </header>
      <div class="certb-title">${esc(doc.subject || typeDef(doc.type).label)}</div>
      ${doc.refNo ? `<div class="certb-ref">Ref. ${esc(doc.refNo)}</div>` : ''}
      <div class="certb-body">${paragraphs(ctx.text)}</div>
      ${typeDef(doc.type).salary ? salaryBlock(ctx) : ''}
      <div class="certb-sign">
        ${sealBlock(brand, 'certb-seal')}
        <div class="certb-sign-col">${sigBlock(brand)}<b>${esc(brand.signatoryName || '')}</b><span>${esc(brand.signatoryRole || '')}</span></div>
      </div>
      <div class="certb-daten">
        <span>Date: ${esc(fmtDate(doc.date))}</span>
        <span>Place: ${esc(doc.place || brand.city || '')}</span>
      </div>
    </div>
  </div>`;
}

/* ============================================================
   Degree
   ============================================================ */
function degreeClassic(ctx) {
  const { doc, emp, brand } = ctx;
  const f = doc.fields || {};
  return `
  <div class="deg-frame">
    <div class="deg-frame2">
      <div class="deg-top">
        ${logoBlock(brand, 'logo deg-logo')}
        <div class="deg-inst">${esc(f.institution || brand.name)}</div>
        <div class="deg-inst-sub">${esc(brand.address)}</div>
      </div>
      <div class="deg-banner">${esc(doc.subject || 'Certificate of Degree')}</div>
      <p class="deg-lede">This is to certify that</p>
      <div class="deg-name">${esc(emp.name)}</div>
      ${f.rollNo ? `<div class="deg-roll">Roll / Registration No. ${esc(f.rollNo)}</div>` : ''}
      <p class="deg-lede">has satisfactorily completed the requirements and is hereby awarded the degree of</p>
      <div class="deg-degree">${esc(f.degreeName || 'Bachelor of Technology')}</div>
      <div class="deg-branch">in ${esc(f.branch || '')}</div>
      ${f.honours ? `<div class="deg-honours">${esc(f.honours)}</div>` : ''}
      <p class="deg-given">Given on this ${esc(ordinalDay(doc.date))} day of ${esc(monthNameOf(doc.date))}, ${esc(yearOf(doc.date) || f.year || '')}</p>
      <div class="deg-seal">${sealBlock(brand, 'deg-stamp')}</div>
      <div class="deg-signs">
        <div class="deg-sign">
          ${sigBlock(brand)}
          <span>${esc(brand.signatoryName || '')}</span>
          <small>${esc(brand.signatoryRole || 'VICE CHANCELLOR')}</small>
        </div>
        <div class="deg-sign">
          <div class="sig-space"></div>
          <span>${esc(f.secondSignatory || 'REGISTRAR')}</span>
          <small>REGISTRAR</small>
        </div>
      </div>
      <div class="deg-foot">${esc(f.year ? 'Awarded ' + f.year : '')}${f.year ? ' · ' : ''}${esc(brand.website || '')}</div>
    </div>
  </div>`;
}

/* modern degree: flat accent band, sans-serif standfirst, serif name */
function degreeModern(ctx) {
  const { doc, emp, brand } = ctx;
  const f = doc.fields || {};
  return `
  <div class="degm">
    <div class="degm-top">
      ${logoBlock(brand, 'logo degm-logo')}
      <div class="degm-inst">${esc(f.institution || brand.name)}</div>
      <div class="degm-sub">${esc(brand.address)}</div>
    </div>
    <div class="degm-band"><span>Certificate</span><b>of Degree</b></div>
    <p class="degm-lede">This is to certify that</p>
    <div class="degm-name">${esc(emp.name)}</div>
    ${f.rollNo ? `<div class="degm-roll">Roll / Registration No. ${esc(f.rollNo)}</div>` : ''}
    <p class="degm-lede">has satisfactorily completed the requirements and is hereby awarded the degree of</p>
    <div class="degm-degree">${esc(f.degreeName || 'Bachelor of Technology')}</div>
    <div class="degm-branch">in ${esc(f.branch || '')}</div>
    ${f.honours ? `<div class="degm-honours">${esc(f.honours)}</div>` : ''}
    <div class="degm-meta">Given at <b>${esc(brand.city || '')}</b> on <b>${esc(fmtDate(doc.date))}</b></div>
    <div class="degm-signs">
      <div class="degm-sign">${sigBlock(brand)}<b>${esc(brand.signatoryName || '')}</b><span>${esc(brand.signatoryRole || 'VICE CHANCELLOR')}</span></div>
      <div class="degm-sign"><div class="sig-space"></div><b>${esc(f.secondSignatory || 'REGISTRAR')}</b><span>REGISTRAR</span></div>
    </div>
    <div class="degm-foot">${esc(f.year ? 'Awarded ' + f.year : '')}${f.year ? ' · ' : ''}${esc(brand.website || '')}</div>
  </div>`;
}

function ordinalDay(iso) {
  const d = validISO(iso) ? Number(iso.slice(8, 10)) : 1;
  const s = ['th', 'st', 'nd', 'rd'];
  const v = d % 100;
  return d + (s[(v - 20) % 10] || s[v] || s[0]);
}
function monthNameOf(iso) {
  const m = validISO(iso) ? Number(iso.slice(5, 7)) : 1;
  return MONTHS_LONG[m - 1];
}

/* ============================================================
   Marksheet — three genuinely different statements
   ============================================================ */
const gradeOf = (r) => r.grade || gradeFor(num(r.max) ? (num(r.obtained) / num(r.max)) * 100 : NaN);

function marksheetClassic(ctx) {
  const { doc, emp, brand } = ctx;
  const f = doc.fields || {};
  const t = marksTotals(doc);
  const rows = doc.rows || [];
  return `
  <header class="ms-head">
    <div class="ms-brand">
      ${logoBlock(brand, 'logo ms-logo')}
      <div>
        <h1>${esc(f.institution || brand.name)}</h1>
        <p>${esc(brand.address)}</p>
      </div>
    </div>
    <div class="ms-doc">
      <span>${esc(f.session ? 'Session ' + f.session : 'Statement of Marks')}</span>
      <b>${esc(doc.refNo || '')}</b>
    </div>
  </header>
  <div class="ms-title">
    <strong>${esc(f.examName || 'Statement of Marks')}</strong>
    <span>${esc(f.session ? 'Session ' + f.session : '')}${doc.period ? ' · ' + monthLabel(doc.period) : ''}</span>
  </div>
  <table class="ms-info">
    <tbody>
      <tr><td class="k">Name of candidate</td><td class="v">${esc(emp.name)}</td><td class="k">Roll number</td><td class="v">${esc(f.rollNo || '–')}</td></tr>
      <tr><td class="k">Course / class</td><td class="v">${esc(f.course || emp.department || '–')}</td><td class="k">Student code</td><td class="v">${esc(emp.code || '–')}</td></tr>
    </tbody>
  </table>
  <table class="ms-table">
    <thead>
      <tr><th style="width:8%">Sl</th><th>Subject</th><th class="num" style="width:15%">Max marks</th><th class="num" style="width:17%">Marks obtained</th><th class="num" style="width:12%">Grade</th></tr>
    </thead>
    <tbody>
      ${rows.length ? rows.map((r, i) => `<tr>
        <td>${i + 1}</td>
        <td>${esc(r.subject)}</td>
        <td class="num">${r.max === '' ? '–' : esc(r.max)}</td>
        <td class="num">${r.obtained === '' ? '–' : esc(r.obtained)}</td>
        <td class="num">${esc(gradeOf(r))}</td>
      </tr>`).join('') : '<tr><td colspan="5" class="ms-empty">No subjects added yet</td></tr>'}
    </tbody>
    <tfoot>
      <tr class="total">
        <td colspan="2">Total</td>
        <td class="num">${esc(t.max)}</td>
        <td class="num">${esc(t.got)}</td>
        <td class="num">${esc(t.grade)}</td>
      </tr>
    </tfoot>
  </table>
  <div class="ms-summary">
    <div><span>Percentage</span><b>${t.pct.toFixed(2)}%</b></div>
    <div><span>Result</span><b class="${t.pass ? 'pass' : 'fail'}">${t.pass ? 'PASS' : 'FAIL'}</b></div>
    <div><span>Division</span><b>${divisionFor(t.pct)}</b></div>
    <div><span>Subjects</span><b>${rows.length}</b></div>
  </div>
  ${doc.body ? `<div class="ms-remarks">${paragraphs(ctx.text)}</div>` : ''}
  <div class="ms-sign">
    <div class="ms-sign-col">${sigBlock(brand)}<span>${esc(brand.signatoryName || '')}</span><small>${esc(brand.signatoryRole || '')}</small></div>
    <div class="ms-sign-col"><div class="sig-space"></div><span>Controller of Examinations</span><small>${esc(brand.city || '')}</small></div>
  </div>
  <div class="ms-note">Date of issue: ${esc(fmtDate(doc.date))}${doc.place ? ' · Place: ' + esc(doc.place) : ''}</div>`;
}

/* bordered transcript: a heavy plate, a ruled candidate grid and a
   result panel that reads like an examination record */
function marksheetBordered(ctx) {
  const { doc, emp, brand } = ctx;
  const f = doc.fields || {};
  const t = marksTotals(doc);
  const rows = doc.rows || [];
  return `
  <div class="msb">
    <div class="msb-inner">
      <header class="msb-head">
        ${logoBlock(brand, 'logo msb-logo')}
        <div class="msb-inst">${esc(f.institution || brand.name)}</div>
        <div class="msb-sub">${esc(brand.address)}</div>
        <div class="msb-plate">Statement of Marks</div>
        <div class="msb-session">${esc(f.examName || 'Annual Examination')}${f.session ? ' · Session ' + esc(f.session) : ''}${doc.refNo ? ' · ' + esc(doc.refNo) : ''}</div>
      </header>
      <table class="msb-cand">
        <tbody>
          <tr><td class="k">Name of candidate</td><td class="v">${esc(emp.name)}</td><td class="k">Roll number</td><td class="v">${esc(f.rollNo || '–')}</td></tr>
          <tr><td class="k">Course / class</td><td class="v">${esc(f.course || emp.department || '–')}</td><td class="k">Student code</td><td class="v">${esc(emp.code || '–')}</td></tr>
        </tbody>
      </table>
      <table class="msb-table">
        <thead><tr><th style="width:8%">Sl</th><th>Subject</th><th class="num" style="width:16%">Max</th><th class="num" style="width:18%">Obtained</th><th class="num" style="width:12%">Grade</th></tr></thead>
        <tbody>
          ${rows.length ? rows.map((r, i) => `<tr>
            <td>${i + 1}</td>
            <td>${esc(r.subject)}</td>
            <td class="num">${r.max === '' ? '–' : esc(r.max)}</td>
            <td class="num">${r.obtained === '' ? '–' : esc(r.obtained)}</td>
            <td class="num">${esc(gradeOf(r))}</td>
          </tr>`).join('') : '<tr><td colspan="5" class="ms-empty">No subjects added yet</td></tr>'}
        </tbody>
        <tfoot><tr><td colspan="2">Grand total</td><td class="num">${esc(t.max)}</td><td class="num">${esc(t.got)}</td><td class="num">${esc(t.grade)}</td></tr></tfoot>
      </table>
      <div class="msb-result">
        <div><span>Marks obtained</span><b>${esc(t.got)} / ${esc(t.max)}</b></div>
        <div><span>Percentage</span><b>${t.pct.toFixed(2)}%</b></div>
        <div><span>Division</span><b>${divisionFor(t.pct)}</b></div>
        <div class="msb-verdict ${t.pass ? 'pass' : 'fail'}"><span>Result</span><b>${t.pass ? 'PASS' : 'FAIL'}</b></div>
      </div>
      ${doc.body ? `<div class="msb-remarks">${paragraphs(ctx.text)}</div>` : ''}
      <div class="msb-sign">
        <div class="msb-sign-col">${sigBlock(brand)}<span>${esc(brand.signatoryName || '')}</span><small>Controller of Examinations</small></div>
        <div class="msb-seal">${sealBlock(brand, 'msb-stamp')}</div>
        <div class="msb-sign-col"><div class="sig-space"></div><span>${esc(f.secondSignatory || 'Registrar')}</span><small>Date: ${esc(fmtDate(doc.date))}</small></div>
      </div>
    </div>
  </div>`;
}

/* compact record: a dense single column for a register or a sealed
   envelope, with the result strip on one line */
function marksheetCompact(ctx) {
  const { doc, emp, brand } = ctx;
  const f = doc.fields || {};
  const t = marksTotals(doc);
  const rows = doc.rows || [];
  return `
  <div class="msc">
    <div class="msc-top">
      <b>${esc(f.institution || brand.name)}</b>
      <span>${esc(f.examName || 'Statement of Marks')}</span>
    </div>
    <div class="msc-meta">
      <span><i>Name</i>${esc(emp.name)}</span>
      <span><i>Roll</i>${esc(f.rollNo || '–')}</span>
      <span><i>Course</i>${esc(f.course || emp.department || '–')}</span>
      <span><i>Session</i>${esc(f.session || '–')}</span>
    </div>
    <table class="msc-table">
      <thead><tr><th>Subject</th><th class="num">Max</th><th class="num">Obtained</th><th class="num">Grade</th></tr></thead>
      <tbody>
        ${rows.length ? rows.map((r) => `<tr>
          <td>${esc(r.subject)}</td>
          <td class="num">${r.max === '' ? '–' : esc(r.max)}</td>
          <td class="num">${r.obtained === '' ? '–' : esc(r.obtained)}</td>
          <td class="num">${esc(gradeOf(r))}</td>
        </tr>`).join('') : '<tr><td colspan="4" class="ms-empty">No subjects added yet</td></tr>'}
      </tbody>
      <tfoot><tr><td>Total</td><td class="num">${esc(t.max)}</td><td class="num">${esc(t.got)}</td><td class="num">${esc(t.grade)}</td></tr></tfoot>
    </table>
    <div class="msc-strip">
      <span><i>Percentage</i><b>${t.pct.toFixed(2)}%</b></span>
      <span><i>Division</i><b>${divisionFor(t.pct)}</b></span>
      <span class="msc-verdict ${t.pass ? 'pass' : 'fail'}"><i>Result</i><b>${t.pass ? 'PASS' : 'FAIL'}</b></span>
    </div>
    ${doc.body ? `<div class="msc-remarks">${paragraphs(ctx.text)}</div>` : ''}
    <div class="msc-foot">
      <span>Issued ${esc(fmtDate(doc.date))}${doc.place ? ' · ' + esc(doc.place) : ''}</span>
      <span class="msc-sign">${esc(brand.signatoryName || '')}${brand.signatoryRole ? ' · ' + esc(brand.signatoryRole) : ''}</span>
    </div>
  </div>`;
}

function divisionFor(pct) {
  if (pct >= 75) return 'Distinction';
  if (pct >= 60) return 'First';
  if (pct >= 50) return 'Second';
  if (pct >= 40) return 'Third';
  if (pct >= 33) return 'Pass';
  return '—';
}

/* ============================================================
   More designs — 2026 additions
   ============================================================ */
function payslipLedger(ctx) {
  const { emp: e, doc: d, brand } = ctx;
  const t = payTotals(d);
  const pay = payPayment(d);
  return `
  <div class="xpl">
    <header class="xpl-head">
      <div class="xpl-brand"><span class="xpl-mark">${esc(monogram(brand))}</span><div><strong>${esc(brand.name)}</strong><small>${esc(brand.address)}</small></div></div>
      <div class="xpl-title"><span>Salary statement</span><b>${monthLabel(d.period)}</b></div>
    </header>
    <table class="xpl-info"><tbody>
      <tr><td class="k">Employee</td><td class="v">${esc(e.name)}</td><td class="k">Code</td><td class="v">${esc(e.code) || '—'}</td></tr>
      <tr><td class="k">Designation</td><td class="v">${esc(e.designation)}</td><td class="k">Department</td><td class="v">${esc(e.department) || '—'}</td></tr>
      <tr><td class="k">Wage period</td><td class="v">${esc(payPeriodRange(d.period))}</td><td class="k">Paid days</td><td class="v">${esc(d.days.paid)} / ${esc(d.days.inMonth)}</td></tr>
      <tr><td class="k">PAN</td><td class="v">${esc(e.pan) || '—'}</td><td class="k">Bank</td><td class="v">${esc(e.bankName)} ${esc(e.bankAccount)}</td></tr>
    </tbody></table>
    <table class="xpl-table">
      <thead><tr><th>Earnings</th><th class="num">Amount (₹)</th><th>Deductions</th><th class="num">Amount (₹)</th></tr></thead>
      <tbody>${pairRows(d.earnings, d.deductions)}</tbody>
      <tfoot><tr><td>Gross earnings</td><td class="num">${fmt(t.earnings)}</td><td>Total deductions</td><td class="num">${fmt(t.deductions)}</td></tr></tfoot>
    </table>
    <div class="xpl-net">
      <div><span>Net pay</span><strong>₹ ${fmt(t.net)}</strong><em>${esc(inWords(t.net))}</em></div>
      <div class="xpl-paid"><span>Paid via</span><b>${esc(pay.mode)}</b><small>${esc(pay.date)}</small></div>
    </div>
    ${employerStrip(d, 'xpl-er')}
    <div class="xpl-foot">
      <p class="muted-note">${slipNote(ctx)}</p>
      ${signOff(brand, 'Authorised signatory', 'xpl-sign')}
    </div>
  </div>`;
}

function letterExecutive(ctx) {
  const { doc, emp, brand } = ctx;
  return `
  <header class="lte-head">
    <div class="lte-brand">${logoBlock(brand, 'logo lte-logo')}<div><strong>${esc(brand.name)}</strong><span>${esc(brand.address)}</span></div></div>
    <div class="lte-kind">${esc(typeDef(doc.type).label)}</div>
  </header>
  <div class="lte-rule"></div>
  <div class="lte-cols">
    <div class="lte-to"><span class="lte-cap">To</span><strong>${esc(emp.name)}</strong><div>${esc(emp.designation)}${emp.code ? ' · ' + esc(emp.code) : ''}</div>${emp.address ? `<div>${esc(emp.address)}</div>` : ''}</div>
    <div class="lte-meta">${doc.refNo ? `<div><span>Ref.</span>${esc(doc.refNo)}</div>` : ''}<div><span>Date</span>${esc(fmtDate(doc.date))}</div></div>
  </div>
  ${doc.subject ? `<div class="lte-subject">${esc(doc.subject)}</div>` : ''}
  ${typeDef(doc.type).fieldsTable ? memoFields(ctx) : ''}
  <div class="lte-body">${paragraphs(stripSignoff(ctx.text))}</div>
  <div class="lte-sign"><div><p>Yours sincerely,</p>${sigBlock(brand)}<b>${esc(brand.signatoryName || '')}</b><span>${esc(brand.signatoryRole || '')}</span><small>${esc(brand.name || '')}</small></div></div>
  ${doc.place ? `<div class="lte-place">${esc(doc.place)}</div>` : ''}
  <footer class="lte-foot">${[brand.phone, brand.email, brand.website, brand.cin ? 'CIN ' + brand.cin : ''].filter(Boolean).map(esc).join(' · ')}</footer>`;
}

function letterCompact(ctx) {
  const { doc, emp, brand } = ctx;
  return `
  <header class="ltc-head">
    <div class="ltc-brand">${logoBlock(brand, 'logo ltc-logo')}<div><strong>${esc(brand.name)}</strong><span>${[brand.address, brand.phone, brand.email].filter(Boolean).map(esc).join(' · ')}</span></div></div>
    <div class="ltc-kind">${esc(typeDef(doc.type).label)}${doc.refNo ? ` · ${esc(doc.refNo)}` : ''}</div>
  </header>
  <div class="ltc-meta"><span><b>To</b> ${esc(emp.name)}${emp.designation ? ', ' + esc(emp.designation) : ''}</span><span><b>Date</b> ${esc(fmtDate(doc.date))}</span></div>
  ${doc.subject ? `<div class="ltc-subject">${esc(doc.subject)}</div>` : ''}
  ${typeDef(doc.type).fieldsTable ? memoFields(ctx) : ''}
  <div class="ltc-body">${paragraphs(stripSignoff(ctx.text))}</div>
  <div class="ltc-sign"><div><p>Yours sincerely,</p>${sigBlock(brand)}<b>${esc(brand.signatoryName || '')}</b><span>${esc(brand.signatoryRole || '')}</span></div>${doc.place ? `<small>Place: ${esc(doc.place)}</small>` : ''}</div>
  <footer class="ltc-foot">${[brand.cin ? 'CIN: ' + brand.cin : '', brand.gstin ? 'GSTIN: ' + brand.gstin : '', brand.address].filter(Boolean).map(esc).join(' · ')}</footer>`;
}

function letterFrame(ctx) {
  const { doc, emp, brand } = ctx;
  return `
  <div class="ltb">
    <header class="ltb-head">
      ${logoBlock(brand, 'logo ltb-logo')}
      <h1>${esc(brand.name)}</h1>
      <p>${esc(brand.address)}</p>
      <span>${esc(typeDef(doc.type).label)}</span>
    </header>
    <div class="ltb-cols">
      <div class="ltb-to"><b>To</b><strong>${esc(emp.name)}</strong><span>${esc(emp.designation)}${emp.code ? ' · ' + esc(emp.code) : ''}</span>${emp.address ? `<span>${esc(emp.address)}</span>` : ''}</div>
      <div class="ltb-meta">${doc.refNo ? `<div><b>Ref.</b> ${esc(doc.refNo)}</div>` : ''}<div><b>Date</b> ${esc(fmtDate(doc.date))}</div></div>
    </div>
    ${doc.subject ? `<div class="ltb-subject">${esc(doc.subject)}</div>` : ''}
    ${typeDef(doc.type).fieldsTable ? memoFields(ctx) : ''}
    <div class="ltb-body">${paragraphs(stripSignoff(ctx.text))}</div>
    <div class="ltb-sign"><div><p>Yours sincerely,</p>${sigBlock(brand)}<b>${esc(brand.signatoryName || '')}</b><span>${esc(brand.signatoryRole || '')}</span></div><div class="ltb-seal">${sealBlock(brand, 'ltb-stamp')}</div></div>
    ${doc.place ? `<div class="ltb-place">Place: ${esc(doc.place)}</div>` : ''}
    <footer class="ltb-foot">${[brand.phone, brand.email, brand.website].filter(Boolean).map(esc).join(' · ')}</footer>
  </div>`;
}

function memoActor(ctx) {
  const { doc, brand } = ctx;
  const t = typeDef(doc.type);
  const personal = t.group === 'personal';
  return {
    t,
    recipient: (doc.fields || {}).recipient,
    personal,
    signer: personal
      ? { name: ctx.emp.name, role: ctx.emp.designation, org: '' }
      : { name: brand.signatoryName, role: brand.signatoryRole, org: brand.name },
  };
}

function memoFormal(ctx) {
  const { doc, brand } = ctx;
  const a = memoActor(ctx);
  return `
  <div class="mmf">
    <div class="mmf-top"><span>${esc(brand.name)}</span><em>Memorandum</em><small>${esc(brand.address)}</small></div>
    <table class="mmf-meta"><tbody>
      <tr><td class="k">To</td><td>${esc(a.recipient || '—')}</td></tr>
      <tr><td class="k">From</td><td>${esc(a.signer.name || brand.name)}${a.signer.role ? ', ' + esc(a.signer.role) : ''}</td></tr>
      <tr><td class="k">Date</td><td>${esc(fmtDate(doc.date))}</td></tr>
      ${doc.refNo ? `<tr><td class="k">Ref.</td><td>${esc(doc.refNo)}</td></tr>` : ''}
      ${doc.subject ? `<tr><td class="k">Subject</td><td><b>${esc(doc.subject)}</b></td></tr>` : ''}
    </tbody></table>
    ${memoFields(ctx)}
    <div class="mmf-body">${paragraphs(stripSignoff(ctx.text))}</div>
    <div class="mmf-sign">${a.personal ? '<div class="sig-space"></div>' : sigBlock(brand)}<b>${esc(a.signer.name || '')}</b><span>${esc(a.signer.role || '')}</span><small>${esc(a.signer.org || '')}</small></div>
    ${doc.place ? `<div class="mmf-place">Place: ${esc(doc.place)}</div>` : ''}
  </div>`;
}

function memoBrief(ctx) {
  const { doc, brand } = ctx;
  const a = memoActor(ctx);
  return `
  <div class="mmb">
    <header class="mmb-head"><b>${esc(brand.name)}</b><span>${esc(a.t.label)}</span></header>
    <div class="mmb-meta">${a.recipient ? `<span><i>To</i>${esc(a.recipient)}</span>` : ''}<span><i>Date</i>${esc(fmtDate(doc.date))}</span>${doc.refNo ? `<span><i>Ref.</i>${esc(doc.refNo)}</span>` : ''}</div>
    ${doc.subject ? `<div class="mmb-subject">${esc(doc.subject)}</div>` : ''}
    ${memoFields(ctx)}
    <div class="mmb-body">${paragraphs(stripSignoff(ctx.text))}</div>
    <div class="mmb-sign">${a.personal ? '<div class="sig-space"></div>' : sigBlock(brand)}<b>${esc(a.signer.name || '')}</b><span>${esc(a.signer.role || '')}</span><small>${esc(a.signer.org || '')}</small></div>
  </div>`;
}

function memoRuled(ctx) {
  const { doc, brand } = ctx;
  const a = memoActor(ctx);
  return `
  <div class="mmr">
    <div class="mmr-head"><div><strong>${esc(brand.name)}</strong><span>${esc(brand.address)}</span></div><div class="mmr-kind">${esc(a.t.label)}</div></div>
    <div class="mmr-rule"></div>
    <div class="mmr-facts">
      ${a.recipient ? `<div><span>To</span><b>${esc(a.recipient)}</b></div>` : ''}
      <div><span>Date</span><b>${esc(fmtDate(doc.date))}</b></div>
      ${doc.refNo ? `<div><span>Ref.</span><b>${esc(doc.refNo)}</b></div>` : ''}
      ${doc.place ? `<div><span>Place</span><b>${esc(doc.place)}</b></div>` : ''}
    </div>
    ${doc.subject ? `<h2 class="mmr-subject">${esc(doc.subject)}</h2>` : ''}
    ${memoFields(ctx)}
    <div class="mmr-body">${paragraphs(stripSignoff(ctx.text))}</div>
    <div class="mmr-sign">${a.personal ? '<div class="sig-space"></div>' : sigBlock(brand)}<b>${esc(a.signer.name || '')}</b><span>${esc(a.signer.role || '')}</span><small>${esc(a.signer.org || '')}</small></div>
  </div>`;
}

function certificateRibbon(ctx) {
  const { doc, brand } = ctx;
  return `
  <div class="certr">
    <header class="certr-head">
      <div class="certr-brand">${logoBlock(brand, 'logo certr-logo')}<div><strong>${esc(brand.name)}</strong><span>${esc(brand.address)}</span></div></div>
      <span class="certr-ref">${doc.refNo ? 'Ref. ' + esc(doc.refNo) : ''}</span>
    </header>
    <div class="certr-band"><span>${esc(typeDef(doc.type).label)}</span><b>${esc(doc.subject || typeDef(doc.type).label)}</b></div>
    <div class="certr-body">${paragraphs(ctx.text)}</div>
    ${typeDef(doc.type).salary ? salaryBlock(ctx) : ''}
    <div class="certr-foot">
      <div class="certr-sign">${sigBlock(brand)}<b>${esc(brand.signatoryName || '')}</b><span>${esc(brand.signatoryRole || '')}</span></div>
      <div class="certr-seal">${sealBlock(brand, 'certr-stamp')}</div>
    </div>
    <div class="certr-daten"><span>Date: ${esc(fmtDate(doc.date))}</span><span>Place: ${esc(doc.place || brand.city || '')}</span></div>
  </div>`;
}

function certificateElegant(ctx) {
  const { doc, brand } = ctx;
  return `
  <div class="certe">
    <div class="certe-inner">
      <span class="certe-corner tl"></span><span class="certe-corner tr"></span><span class="certe-corner bl"></span><span class="certe-corner br"></span>
      <header class="certe-head">
        ${logoBlock(brand, 'logo certe-logo')}
        <h1>${esc(brand.name)}</h1>
        <p>${esc(brand.address)}</p>
      </header>
      <div class="certe-ornament">✦</div>
      <h2 class="certe-title">${esc(doc.subject || typeDef(doc.type).label)}</h2>
      ${doc.refNo ? `<div class="certe-ref">Ref. ${esc(doc.refNo)}</div>` : ''}
      <div class="certe-body">${paragraphs(ctx.text)}</div>
      ${typeDef(doc.type).salary ? salaryBlock(ctx) : ''}
      <div class="certe-sign">
        <div>${sigBlock(brand)}<b>${esc(brand.signatoryName || '')}</b><span>${esc(brand.signatoryRole || '')}</span></div>
        <div class="certe-seal">${sealBlock(brand, 'certe-stamp')}</div>
      </div>
      <div class="certe-daten"><span>Date: ${esc(fmtDate(doc.date))}</span><span>Place: ${esc(doc.place || brand.city || '')}</span></div>
    </div>
  </div>`;
}

function degreeCompact(ctx) {
  const { doc, emp, brand } = ctx;
  const f = doc.fields || {};
  return `
  <div class="degc">
    <div class="degc-head">${logoBlock(brand, 'logo degc-logo')}<div><strong>${esc(f.institution || brand.name)}</strong><span>${esc(brand.address)}</span></div></div>
    <div class="degc-title">${esc(doc.subject || 'Certificate of Degree')}</div>
    <div class="degc-grid">
      <div class="degc-name">${esc(emp.name)}</div>
      ${f.rollNo ? `<div class="degc-roll">Roll / Registration No. ${esc(f.rollNo)}</div>` : ''}
      <p>has satisfactorily completed the requirements and is hereby awarded the degree of</p>
      <div class="degc-degree">${esc(f.degreeName || 'Bachelor of Technology')}</div>
      <div class="degc-branch">in ${esc(f.branch || '')}</div>
      ${f.honours ? `<div class="degc-honours">${esc(f.honours)}</div>` : ''}
      <div class="degc-meta">Given at ${esc(brand.city || '')} on ${esc(fmtDate(doc.date))}</div>
    </div>
    <div class="degc-signs">
      <div>${sigBlock(brand)}<b>${esc(brand.signatoryName || '')}</b><span>${esc(brand.signatoryRole || 'VICE CHANCELLOR')}</span></div>
      <div class="degc-seal">${sealBlock(brand, 'degc-stamp')}</div>
      <div><div class="sig-space"></div><b>${esc(f.secondSignatory || 'REGISTRAR')}</b><span>REGISTRAR</span></div>
    </div>
    <div class="degc-foot">${esc(f.year ? 'Awarded ' + f.year : '')}${f.year ? ' · ' : ''}${esc(brand.website || '')}</div>
  </div>`;
}

function degreeOrnate(ctx) {
  const { doc, emp, brand } = ctx;
  const f = doc.fields || {};
  return `
  <div class="dego">
    <div class="dego-inner">
      <div class="dego-crest">${logoBlock(brand, 'logo dego-logo')}</div>
      <div class="dego-inst">${esc(f.institution || brand.name)}</div>
      <div class="dego-sub">${esc(brand.address)}</div>
      <div class="dego-ornament">❖</div>
      <div class="dego-banner">${esc(doc.subject || 'Certificate of Degree')}</div>
      <p class="dego-lede">This is to certify that</p>
      <div class="dego-name">${esc(emp.name)}</div>
      ${f.rollNo ? `<div class="dego-roll">Roll / Registration No. ${esc(f.rollNo)}</div>` : ''}
      <p class="dego-lede">has satisfactorily completed the requirements and is hereby awarded the degree of</p>
      <div class="dego-degree">${esc(f.degreeName || 'Bachelor of Technology')}</div>
      <div class="dego-branch">in ${esc(f.branch || '')}</div>
      ${f.honours ? `<div class="dego-honours">${esc(f.honours)}</div>` : ''}
      <p class="dego-given">Given on this ${esc(ordinalDay(doc.date))} day of ${esc(monthNameOf(doc.date))}, ${esc(yearOf(doc.date) || f.year || '')}</p>
      <div class="dego-mid">
        <div class="dego-sign">${sigBlock(brand)}<span>${esc(brand.signatoryName || '')}</span><small>${esc(brand.signatoryRole || 'VICE CHANCELLOR')}</small></div>
        <div class="dego-seal">${sealBlock(brand, 'dego-stamp')}</div>
        <div class="dego-sign"><div class="sig-space"></div><span>${esc(f.secondSignatory || 'REGISTRAR')}</span><small>REGISTRAR</small></div>
      </div>
      <div class="dego-foot">${esc(f.year ? 'Awarded ' + f.year : '')}${f.year ? ' · ' : ''}${esc(brand.website || '')}</div>
    </div>
  </div>`;
}

function marksheetModern(ctx) {
  const { doc, emp, brand } = ctx;
  const f = doc.fields || {};
  const t = marksTotals(doc);
  const rows = doc.rows || [];
  return `
  <div class="msm">
    <header class="msm-head">
      <div><span class="msm-eyebrow">${esc(f.examName || 'Statement of Marks')}</span><h1>${esc(f.institution || brand.name)}</h1><small>${esc(brand.address)}${f.session ? ' · Session ' + esc(f.session) : ''}</small></div>
      <div class="msm-badge ${t.pass ? 'pass' : 'fail'}"><small>Result</small><b>${t.pass ? 'PASS' : 'FAIL'}</b><em>${t.pct.toFixed(2)}%</em></div>
    </header>
    <div class="msm-meta">
      <span><i>Candidate</i><b>${esc(emp.name)}</b></span>
      <span><i>Roll no.</i><b>${esc(f.rollNo || '—')}</b></span>
      <span><i>Course</i><b>${esc(f.course || emp.department || '—')}</b></span>
      <span><i>Division</i><b>${divisionFor(t.pct)}</b></span>
    </div>
    <table class="msm-table">
      <thead><tr><th style="width:8%">Sl</th><th>Subject</th><th class="num" style="width:16%">Max</th><th class="num" style="width:18%">Obtained</th><th class="num" style="width:12%">Grade</th></tr></thead>
      <tbody>${rows.length ? rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.subject)}</td><td class="num">${r.max === '' ? '–' : esc(r.max)}</td><td class="num">${r.obtained === '' ? '–' : esc(r.obtained)}</td><td class="num"><span class="msm-grade">${esc(gradeOf(r))}</span></td></tr>`).join('') : '<tr><td colspan="5" class="ms-empty">No subjects added yet</td></tr>'}</tbody>
      <tfoot><tr><td colspan="2">Total</td><td class="num">${esc(t.max)}</td><td class="num">${esc(t.got)}</td><td class="num">${esc(t.grade)}</td></tr></tfoot>
    </table>
    ${doc.body ? `<div class="msm-remarks">${paragraphs(ctx.text)}</div>` : ''}
    <div class="msm-foot">
      <span>Issued ${esc(fmtDate(doc.date))}${doc.place ? ' · ' + esc(doc.place) : ''}${doc.refNo ? ' · ' + esc(doc.refNo) : ''}</span>
      <span>${sigBlock(brand)}<b>${esc(brand.signatoryName || '')}</b><small>${esc(brand.signatoryRole || 'Controller of Examinations')}</small></span>
    </div>
  </div>`;
}

function marksheetCard(ctx) {
  const { doc, emp, brand } = ctx;
  const f = doc.fields || {};
  const t = marksTotals(doc);
  const rows = doc.rows || [];
  return `
  <div class="msd">
    <header class="msd-head">
      ${logoBlock(brand, 'logo msd-logo')}
      <div><strong>${esc(f.institution || brand.name)}</strong><span>${esc(f.examName || 'Statement of Marks')}${f.session ? ' · ' + esc(f.session) : ''}</span></div>
      <div class="msd-tag">${esc(fmtDate(doc.date))}</div>
    </header>
    <div class="msd-cards">
      <div class="msd-card"><span>Candidate</span><b>${esc(emp.name)}</b><small>${esc(f.rollNo ? 'Roll ' + f.rollNo : '')}${f.course ? (f.rollNo ? ' · ' : '') + esc(f.course) : ''}</small></div>
      <div class="msd-card accent"><span>Percentage</span><b>${t.pct.toFixed(2)}%</b><small>${divisionFor(t.pct)}</small></div>
      <div class="msd-card ${t.pass ? 'ok' : 'bad'}"><span>Result</span><b>${t.pass ? 'PASS' : 'FAIL'}</b><small>${esc(t.got)} / ${esc(t.max)} marks</small></div>
    </div>
    <table class="msd-table">
      <thead><tr><th>Subject</th><th class="num">Max</th><th class="num">Obtained</th><th class="num">Grade</th></tr></thead>
      <tbody>${rows.length ? rows.map((r) => `<tr><td>${esc(r.subject)}</td><td class="num">${r.max === '' ? '–' : esc(r.max)}</td><td class="num">${r.obtained === '' ? '–' : esc(r.obtained)}</td><td class="num"><span class="msd-pill">${esc(gradeOf(r))}</span></td></tr>`).join('') : '<tr><td colspan="4" class="ms-empty">No subjects added yet</td></tr>'}</tbody>
    </table>
    ${doc.body ? `<div class="msd-remarks">${paragraphs(ctx.text)}</div>` : ''}
    <div class="msd-foot"><span>${sigBlock(brand)}<b>${esc(brand.signatoryName || '')}</b><small>${esc(brand.signatoryRole || 'Controller of Examinations')}</small></span><span>${esc(doc.place || brand.city || '')}</span></div>
  </div>`;
}

/* ============================================================
   Template sets — every layout ships several designs
   ============================================================ */
const TEMPLATE_SETS = {
  payslip: { ...PAYSLIP_TEMPLATES, ledger: { label: 'Clean ledger', cls: 't-ledger', render: payslipLedger } },
  letter: {
    classic: { label: 'Classic letterhead', cls: 't-lt-classic', render: letterClassic },
    modern: { label: 'Modern band', cls: 't-lt-modern', render: letterModern },
    formal: { label: 'Formal block', cls: 't-lt-formal', render: letterFormal },
    executive: { label: 'Executive split', cls: 't-lt-exec', render: letterExecutive },
    compact: { label: 'Compact note', cls: 't-lt-compact', render: letterCompact },
    frame: { label: 'Framed letter', cls: 't-lt-frame', render: letterFrame },
  },
  memo: {
    classic: { label: 'Classic memo', cls: 't-mm-classic', render: memoClassic },
    modern: { label: 'Modern memo', cls: 't-mm-modern', render: memoModern },
    formal: { label: 'Formal memorandum', cls: 't-mm-formal', render: memoFormal },
    brief: { label: 'Brief note', cls: 't-mm-brief', render: memoBrief },
    ruled: { label: 'Ruled sheet', cls: 't-mm-ruled', render: memoRuled },
  },
  certificate: {
    ornate: { label: 'Ornate frame', cls: 't-ct-ornate', render: certificateOrnate },
    minimal: { label: 'Minimal rule', cls: 't-ct-minimal', render: certificateMinimal },
    bordered: { label: 'Bordered plaque', cls: 't-ct-bordered', render: certificateBordered },
    ribbon: { label: 'Ribbon band', cls: 't-ct-ribbon', render: certificateRibbon },
    elegant: { label: 'Elegant corners', cls: 't-ct-elegant', render: certificateElegant },
  },
  degree: {
    classic: { label: 'Classic diploma', cls: 't-dg-classic', render: degreeClassic },
    modern: { label: 'Modern award', cls: 't-dg-modern', render: degreeModern },
    ornate: { label: 'Ornate crest', cls: 't-dg-ornate', render: degreeOrnate },
    compact: { label: 'Compact award', cls: 't-dg-compact', render: degreeCompact },
  },
  marksheet: {
    classic: { label: 'Classic statement', cls: 't-ms-classic', render: marksheetClassic },
    bordered: { label: 'Bordered transcript', cls: 't-ms-bordered', render: marksheetBordered },
    compact: { label: 'Compact record', cls: 't-ms-compact', render: marksheetCompact },
    modern: { label: 'Modern result card', cls: 't-ms-modern', render: marksheetModern },
    card: { label: 'Card summary', cls: 't-ms-card', render: marksheetCard },
  },
};

/* optional per-document design choices on top of the template */
function designClass(doc) {
  const opts = (doc && doc.templateOpts) || {};
  const parts = [];
  if (['ink', 'teal', 'plum', 'forest', 'amber'].includes(opts.tone)) parts.push('tone-' + opts.tone);
  if (opts.density === 'compact') parts.push('density-compact');
  return parts.length ? ' ' + parts.join(' ') : '';
}

const templatesFor = (type) => TEMPLATE_SETS[typeDef(type).layout] || TEMPLATE_SETS.letter;
const defaultTemplateKey = (type) => Object.keys(templatesFor(type))[0];

function templateFor(doc) {
  const set = templatesFor(doc.type);
  return set[doc.template] || set[defaultTemplateKey(doc.type)];
}

/* ============================================================
   Document assembly
   ============================================================ */
function renderDocument(ws, rawDoc) {
  const emp = (rawDoc.employeeData && Object.keys(rawDoc.employeeData).length)
    ? rawDoc.employeeData
    : (ws.team.find((e) => e.id === rawDoc.employeeId) || { name: '', designation: '' });
  const brand = ws.brand;
  // batch records keep identity on employeeData; stale mirrored fields must not win
  const declaredFields = new Set((typeDef(rawDoc.type).fields || []).map((f) => f.k));
  const identityKeys = new Set(['name', 'code', 'designation', 'department', 'email', 'phone', 'guardian', 'pan', 'bankName', 'location']);
  const sourceFields = {};
  Object.keys(rawDoc.fields || {}).forEach((k) => {
    if (rawDoc.employeeData && identityKeys.has(k) && !declaredFields.has(k)) return;
    sourceFields[k] = rawDoc.fields[k];
  });
  const tokens = tokensFor(ws, { ...rawDoc, fields: sourceFields }, emp);
  // field values such as "{{location}}" print resolved, never as a token
  const fields = {};
  Object.keys(sourceFields).forEach((k) => { fields[k] = applyTokens(sourceFields[k], tokens); });
  const doc = {
    ...rawDoc,
    fields,
    subject: applyTokens(rawDoc.subject, tokens),
    place: applyTokens(rawDoc.place, tokens),
  };
  const ctx = {
    ws, doc, emp, brand, tokens,
    individual: ws.mode === 'individual',
    text: applyTokens(rawDoc.body, tokens),
  };
  const t = typeDef(doc.type);
  const layout = t.layout;
  const fx = effectClass(doc);

  const wm = watermarkClass(doc);

  if (layout === 'payslip') {
    const tpl = PAYSLIP_TEMPLATES[doc.template] || PAYSLIP_TEMPLATES.classic;
    const extra = designClass(rawDoc);
    return `<article class="slip ${tpl.cls} doc-payslip ${paperClass(doc)}${fx}${wm.cls}${extra}"${wm.attr} data-doc="${esc(doc.id)}">${tpl.render(ctx)}${stampLayer(ws, rawDoc)}${signatureLayer(rawDoc)}${qrLayer(rawDoc)}</article>` +
      annexures(doc);
  }

  const bodyClass = {
    letter: 'doc-letter',
    memo: 'doc-memo',
    certificate: 'doc-cert',
    degree: 'doc-degree',
    marksheet: 'doc-marksheet',
  }[layout] || 'doc-letter';

  const tpl = templateFor(doc);
  const inner = tpl.render(ctx);

  return `<article class="slip ${bodyClass} ${tpl.cls} ${paperClass(doc)}${fx}${wm.cls}${designClass(rawDoc)}"${wm.attr} data-doc="${esc(doc.id)}">${inner}${stampLayer(ws, rawDoc)}${signatureLayer(rawDoc)}${qrLayer(rawDoc)}</article>` + annexures(doc);
}

/* the sheet class carries the paper format onto screen and print */
function paperClass(doc) {
  const key = typeof docPaper === 'function' ? docPaper(doc) : 'a4';
  return `paper-${PAPERS[key] ? key : 'a4'}`;
}

function effectClass(doc) {
  const id = doc && doc.effect;
  if (!id || typeof effectById !== 'function') return '';
  return effectById(id) ? ` fx fx-surface fx-${effectById(id).id}` : '';
}

/* a tiled text watermark is painted as a repeating background so every
   paginated slice of a long document carries it into print and raster export */
function watermarkClass(doc) {
  const wm = doc && doc.watermark;
  const text = wm && String(wm.text || '').trim();
  if (!text) return { cls: '', attr: '' };
  const opacity = Math.min(0.4, Math.max(0.04, Number(wm.opacity) || 0.1));
  const xml = String(text).slice(0, 40)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='260' height='190'><text x='130' y='100' transform='rotate(-28 130 100)' text-anchor='middle' font-family='Helvetica,Arial,sans-serif' font-size='22' font-weight='700' fill='#000' fill-opacity='${opacity}'>${xml}</text></svg>`;
  /* encodeURIComponent leaves ' and " alone, and either would close the CSS url() string */
  const data = encodeURIComponent(svg).replace(/'/g, '%27').replace(/"/g, '%22');
  const url = `url('data:image/svg+xml;charset=utf-8,${data}')`;
  return { cls: ' doc-watermarked', attr: ` style="--wm-url:${url.replace(/"/g, '&quot;')}"` };
}

function annexures(doc) {
  return (doc.annexures || []).map((a, i) => `
  <article class="slip doc-annexure${effectClass(doc)}" data-annexure="${esc(a.id)}">
    <div class="anx-head">Annexure ${i + 1}${a.caption ? ' — ' + esc(a.caption) : ''}</div>
    <img src="${esc(a.dataUrl)}" alt="${esc(a.caption || 'annexure')}" />
  </article>`).join('');
}

/* preview of a single document with selection ring / toolbar */
function renderDocCard(ws, doc, opts = {}) {
  const html = renderDocument(ws, doc);
  if (!opts.clickable) return html;
  return html.replace('<article class="slip', `<article class="slip${opts.active ? ' is-selected' : ''}`);
}

function docTypeTitle(doc) {
  const t = typeDef(doc.type);
  return doc.type === 'payslip' ? `${t.label} · ${monthLabel(doc.period)}` : t.label;
}
