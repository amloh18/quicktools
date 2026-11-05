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
    return `<span class="stamp-mark" style="left:${left}%;top:${top}%;width:${width}%;--rot:${+p.rot || 0}deg"><img src="${esc(stamp.dataUrl)}" alt="" /></span>`;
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
    return `<span class="sign-mark${signed ? ' is-signed' : ''}"${signed ? '' : ` data-action="share-sign-field" data-field="${esc(f.id)}" role="button" tabindex="0"`} style="left:${left}%;top:${top}%;width:${width}%">
      <span class="sign-label">${esc(f.label || 'Signature')}</span>
      ${signed ? `<img src="${esc(f.signature)}" alt="" />` : '<span class="sign-line"></span>'}
      <small>${signed ? esc(f.signer || 'Signed') + (stamp ? ' · ' + esc(stamp) : '') : 'Sign here'}</small>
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
   ============================================================ */
function slipNote(ctx) {
  return esc(ctx.doc.note || ctx.brand.footerNote || 'This is a computer generated payslip and does not require a signature.');
}

function payslipClassic(ctx) {
  const { emp: e, doc: d, brand } = ctx;
  const t = payTotals(d);
  return `
  <header class="c-head">
    <div>
      <h1>${esc(brand.name)}</h1>
      <p>${esc(brand.address)}</p>
    </div>
    <div class="c-month">
      <span>Payslip</span>
      <strong>${monthShort(d.period)}</strong>
      <small>${monthLabel(d.period)}</small>
    </div>
  </header>
  <div class="c-info">
    ${kv('Employee Name', e.name)}
    ${kv('Employee Code', e.code)}
    ${kv('Designation', e.designation)}
    ${kv('Date of Joining', fmtDate(e.doj))}
    ${kv('Income Tax PAN', e.pan)}
    ${kv('Bank Account No', e.bankAccount)}
    ${kv('Paid Days', `${d.days.paid} / ${d.days.inMonth}`)}
    ${kv('Days Worked', d.days.worked)}
  </div>
  <table class="c-table">
    <thead><tr><th>Emoluments</th><th class="num">Amount (₹)</th><th>Deductions</th><th class="num">Amount (₹)</th></tr></thead>
    <tbody>${pairRows(d.earnings, d.deductions)}</tbody>
    <tfoot><tr>
      <td class="lbl">Gross Pay</td><td class="num">${fmt(t.earnings)}</td>
      <td class="lbl">Total Deductions</td><td class="num">${fmt(t.deductions)}</td>
    </tr></tfoot>
  </table>
  <div class="c-net">
    <span>Net Pay</span>
    <strong>₹ ${fmt(t.net)}</strong>
    <em>${esc(inWords(t.net))}</em>
  </div>
  <p class="muted-note">${slipNote(ctx)}</p>`;
}

function payslipCorporate(ctx) {
  const { emp: e, doc: d, brand } = ctx;
  const t = payTotals(d);
  return `
  <header class="corp-head">
    <h1>${esc(brand.name)}</h1>
    <p>${esc(brand.address)}</p>
  </header>
  <div class="corp-title">Payslip for the month of <strong>${monthLabel(d.period)}</strong></div>
  <div class="corp-meta">
    ${kv('Name', `${e.name} [${e.code}]`)}
    ${kv('Bank Name', e.bankName)}
    ${kv('Date of Joining', fmtDate(e.doj))}
    ${kv('Bank Account No', e.bankAccount)}
    ${kv('Designation', e.designation)}
    ${kv('PF No', e.pfNo)}
    ${kv('Division', e.department)}
    ${kv('PF UAN', e.pfUan)}
    ${kv('Band', e.band)}
    ${kv('ESI No', e.esiNo)}
    ${kv('Location', e.location)}
    ${kv('PAN No', e.pan)}
    ${kv('Effective Work Days', d.days.worked)}
    ${kv('LOP', `${d.days.lop} Days`)}
    ${kv('Days In Month', d.days.inMonth)}
    ${kv('Paid Days', d.days.paid)}
  </div>
  <table class="corp-table">
    <thead><tr><th>Earnings</th><th class="num">Actual</th><th>Deductions</th><th class="num">Actual</th></tr></thead>
    <tbody>${pairRows(d.earnings, d.deductions)}</tbody>
    <tfoot><tr>
      <td>Total Earnings: ₹ ${fmt(t.earnings)}</td><td></td>
      <td>Total Deductions: ₹ ${fmt(t.deductions)}</td><td></td>
    </tr></tfoot>
  </table>
  <div class="corp-net">
    <span>Net Pay for the month (Total Earnings – Total Deductions):</span>
    <strong>₹ ${fmt(t.net)}</strong>
  </div>
  <div class="corp-words">(${esc(inWords(t.net))})</div>
  <div class="corp-foot">${slipNote(ctx)}</div>`;
}

function payslipFormal(ctx) {
  const { emp: e, doc: d, brand } = ctx;
  const t = payTotals(d);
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
        <tr><td class="k">Employee Name</td><td class="v">${esc(e.name)}</td><td class="k">Employee Code</td><td class="v">${esc(e.code) || '–'}</td></tr>
        <tr><td class="k">Designation</td><td class="v">${esc(e.designation)}</td><td class="k">Division</td><td class="v">${esc(e.department) || '–'}</td></tr>
        <tr><td class="k">Date of Joining</td><td class="v">${fmtDate(e.doj)}</td><td class="k">Location</td><td class="v">${esc(e.location) || '–'}</td></tr>
        <tr><td class="k">PAN</td><td class="v">${esc(e.pan)}</td><td class="k">PF No</td><td class="v">${esc(e.pfNo) || '–'}</td></tr>
        <tr><td class="k">PF UAN</td><td class="v">${esc(e.pfUan) || '–'}</td><td class="k">ESI No</td><td class="v">${esc(e.esiNo) || '–'}</td></tr>
        <tr><td class="k">Bank / A/c</td><td class="v">${esc(e.bankName)} ${esc(e.bankAccount)}</td><td class="k">Paid Days</td><td class="v">${esc(d.days.paid)} / ${esc(d.days.inMonth)}</td></tr>
      </tbody>
    </table>
    <div class="f-cols">
      <div>
        <div class="f-sec-title">Earnings</div>
        <table class="f-table">
          <thead><tr><th style="width:8%">Sl</th><th>Particulars</th><th style="width:34%" class="num">Amount (₹)</th></tr></thead>
          <tbody>${listRows(d.earnings, true)}</tbody>
          <tfoot><tr class="total"><td></td><td>Gross Pay</td><td class="num">${fmt(t.earnings)}</td></tr></tfoot>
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
    <div class="f-net"><span class="lbl">Net Pay</span><strong>₹ ${fmt(t.net)}</strong></div>
    <div class="f-words">(${esc(inWords(t.net))})</div>
    <div class="f-sign"><span>Employee Signature</span><span>Authorised Signatory</span></div>
    <div class="f-note">${slipNote(ctx)}</div>
  </div>`;
}

function payslipModern(ctx) {
  const { emp: e, doc: d, brand } = ctx;
  const t = payTotals(d);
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
    </div>
  </div>
  <div class="m-hero">
    <div>
      <span class="m-eyebrow">Net Pay</span>
      <h2>₹ ${fmt(t.net)}</h2>
      <em>${esc(inWords(t.net))}</em>
    </div>
    <div class="m-stats">
      <div><span>Gross</span><b>₹ ${fmt(t.earnings)}</b></div>
      <div><span>Deductions</span><b>₹ ${fmt(t.deductions)}</b></div>
      <div><span>Paid Days</span><b>${esc(d.days.paid)} / ${esc(d.days.inMonth)}</b></div>
    </div>
  </div>
  <div class="m-details">
    ${kv('Employee', e.name)}${kv('Code', e.code)}${kv('Designation', e.designation)}
    ${kv('Date of joining', fmtDate(e.doj))}${kv('PAN', e.pan)}${kv('PF UAN', e.pfUan)}
    ${kv('Bank', e.bankName)}${kv('Account no', e.bankAccount)}${kv('LOP', `${d.days.lop} days`)}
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
  <div class="m-foot">${slipNote(ctx)}</div>`;
}

function payslipCompact(ctx) {
  const { emp: e, doc: d, brand } = ctx;
  const t = payTotals(d);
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
    <div><span class="k">Paid Days</span><span class="v">${esc(d.days.paid)} / ${esc(d.days.inMonth)}</span></div>
  </div>
  <table>
    <thead><tr><th>Earnings</th><th class="num">₹</th><th>Deductions</th><th class="num">₹</th></tr></thead>
    <tbody>${pairRows(d.earnings, d.deductions)}</tbody>
    <tfoot><tr class="total"><td>Gross Pay</td><td class="num">${fmt(t.earnings)}</td><td>Total Deductions</td><td class="num">${fmt(t.deductions)}</td></tr></tfoot>
  </table>
  <div class="k-net"><span>Net Pay: ₹ ${fmt(t.net)}</span><em>${esc(inWords(t.net))}</em></div>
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
function paragraphs(text) {
  return String(text || '')
    .trim()
    .split(/\n\s*\n/)
    .filter((p) => p.trim())
    .map((p) => `<p>${esc(p).replace(/\n/g, '<br />')}</p>`)
    .join('');
}

/* the layouts print their own closing block; drop any pasted-in duplicate */
function stripSignoff(text) {
  return String(text || '')
    .replace(/\s*\n\s*(?:Yours (?:faithfully|sincerely|truly)|Sincerely|(?:Warm|Best|Kind) regards|Regards),?[\s\S]*$/i, '')
    .trim();
}

function letterLayout(ctx) {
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

function memoLayout(ctx) {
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
  </table>`;
}

function certificateLayout(ctx) {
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

/* ============================================================
   Degree
   ============================================================ */
function degreeLayout(ctx) {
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
   Marksheet
   ============================================================ */
function marksheetLayout(ctx) {
  const { doc, emp, brand } = ctx;
  const f = doc.fields || {};
  const t = marksTotals(doc);
  const rows = doc.rows || [];
  return `
  <header class="ms-head">
    ${logoBlock(brand, 'logo ms-logo')}
    <div>
      <h1>${esc(f.institution || brand.name)}</h1>
      <p>${esc(brand.address)}</p>
    </div>
    <div class="ms-doc">${esc(doc.refNo || '')}</div>
  </header>
  <div class="ms-title">
    <strong>${esc(f.examName || 'Statement of Marks')}</strong>
    <span>${esc(f.session ? 'Session ' + f.session : '')}${doc.period ? ' · ' + monthLabel(doc.period) : ''}</span>
  </div>
  <table class="ms-info">
    <tbody>
      <tr><td class="k">Name of candidate</td><td class="v">${esc(emp.name)}</td><td class="k">Roll number</td><td class="v">${esc(f.rollNo || '–')}</td></tr>
      <tr><td class="k">Course / class</td><td class="v">${esc(f.course || emp.department || '–')}</td><td class="k">Employee / student code</td><td class="v">${esc(emp.code || '–')}</td></tr>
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
        <td class="num">${esc(r.grade || gradeFor(num(r.max) ? (num(r.obtained) / num(r.max)) * 100 : NaN))}</td>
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

function divisionFor(pct) {
  if (pct >= 75) return 'Distinction';
  if (pct >= 60) return 'First';
  if (pct >= 50) return 'Second';
  if (pct >= 40) return 'Third';
  if (pct >= 33) return 'Pass';
  return '—';
}

/* ============================================================
   Document assembly
   ============================================================ */
function renderDocument(ws, rawDoc) {
  const emp = ws.team.find((e) => e.id === rawDoc.employeeId) || { name: '', designation: '' };
  const brand = ws.brand;
  const tokens = tokensFor(ws, rawDoc, emp);
  // field values such as "{{location}}" print resolved, never as a token
  const fields = {};
  Object.keys(rawDoc.fields || {}).forEach((k) => { fields[k] = applyTokens(rawDoc.fields[k], tokens); });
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

  if (layout === 'payslip') {
    const tpl = PAYSLIP_TEMPLATES[doc.template] || PAYSLIP_TEMPLATES.classic;
    return `<article class="slip ${tpl.cls} doc-payslip ${paperClass(doc)}${fx}" data-doc="${esc(doc.id)}">${tpl.render(ctx)}${stampLayer(ws, rawDoc)}${signatureLayer(rawDoc)}${qrLayer(rawDoc)}</article>` +
      annexures(doc);
  }

  const bodyClass = {
    letter: 'doc-letter',
    memo: 'doc-memo',
    certificate: 'doc-cert',
    degree: 'doc-degree',
    marksheet: 'doc-marksheet',
  }[layout] || 'doc-letter';

  const inner = layout === 'letter' ? letterLayout(ctx)
    : layout === 'memo' ? memoLayout(ctx)
    : layout === 'certificate' ? certificateLayout(ctx)
    : layout === 'degree' ? degreeLayout(ctx)
    : layout === 'marksheet' ? marksheetLayout(ctx)
    : letterLayout(ctx);

  return `<article class="slip ${bodyClass} ${paperClass(doc)}${fx}" data-doc="${esc(doc.id)}">${inner}${stampLayer(ws, rawDoc)}${signatureLayer(rawDoc)}${qrLayer(rawDoc)}</article>` + annexures(doc);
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
