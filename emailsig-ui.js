/* ============================================================
   QuickDoc tools — email signature builder
   A visual editor that writes a table-based, inline-CSS HTML
   signature for email clients. No AI is used: every line comes
   from the choices in the form. Works offline in this tab.
   ============================================================ */
'use strict';

const EmailSigUI = (function () {
  const KEY = 'quickdoc-emailsig-v1';
  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const ic = (name) => (typeof icon === 'function' ? icon(name) : '');
  const say = (msg, kind) => { if (typeof toast === 'function') toast(msg, kind); };

  const DEFAULTS = {
    name: 'Mira Patel',
    role: 'Senior Designer',
    company: 'Northwind Design Co.',
    email: 'mira@northwind.design',
    phone: '+91 98250 44117',
    website: 'www.northwind.design',
    address: '14, Ashram Road, Ahmedabad 380009',
    tagline: 'Brand, product & document design',
    photo: '',
    logo: '',
    layout: 'classic',
    accent: '#14315c',
    text: '#1f2937',
    muted: '#64748b',
    font: 'Arial, Helvetica, sans-serif',
    size: 13,
    showPhoto: true,
    showLogo: true,
    showAddress: true,
    linkedin: 'https://www.linkedin.com/in/mira-patel',
    x: '',
    instagram: '',
    github: '',
    ctaText: '',
    ctaUrl: '',
  };

  const LAYOUTS = [
    ['classic', 'Classic — photo, divider and details'],
    ['card', 'Card — soft panel with an accent edge'],
    ['stacked', 'Stacked — name and details in one column'],
    ['minimal', 'Minimal — one compact line of contact'],
    ['banner', 'Banner — coloured header with your logo'],
  ];
  const FONTS = [
    ['Arial, Helvetica, sans-serif', 'Arial / Helvetica'],
    ["Georgia, 'Times New Roman', serif", 'Georgia serif'],
    ["'Trebuchet MS', Verdana, sans-serif", 'Trebuchet / Verdana'],
    ['Tahoma, Geneva, sans-serif', 'Tahoma'],
    ["-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif", 'System UI'],
  ];

  let S = null;
  let activeTab = 'preview';

  function brandDefaults() {
    const ws = window.QDCloudBridge && typeof window.QDCloudBridge.snapshot === 'function' ? window.QDCloudBridge.snapshot() : null;
    const b = (ws && ws.brand) || {};
    const out = { ...DEFAULTS };
    if (b.signatoryName) out.name = b.signatoryName;
    if (b.name) out.company = b.name;
    if (b.email) out.email = b.email;
    if (b.phone) out.phone = b.phone;
    if (b.website) out.website = b.website;
    if (b.address) out.address = b.address;
    if (b.logo) out.logo = b.logo;
    if (b.signatoryRole) out.role = b.signatoryRole;
    if (b.tagline) out.tagline = b.tagline;
    if (b.accent) out.accent = b.accent;
    return out;
  }

  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (raw && typeof raw === 'object') return { ...brandDefaults(), ...raw };
    } catch (err) { /* ignore */ }
    return brandDefaults();
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (err) { /* storage may be full */ }
  }

  /* ---------------- HTML builder ---------------- */
  function linkUrl(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (/^(https?:|mailto:|tel:)/i.test(raw)) return raw;
    return 'https://' + raw.replace(/^\/+/, '');
  }

  function socialRows(st, size) {
    const items = [
      [st.linkedin, 'LinkedIn'],
      [st.x, 'X'],
      [st.instagram, 'Instagram'],
      [st.github, 'GitHub'],
    ].filter(([url]) => String(url || '').trim());
    if (!items.length) return '';
    return `<div style="margin:7px 0 0;font-size:${Math.max(10, size - 2)}px;font-family:${st.font};line-height:1.4;">`
      + items.map(([url, label]) => `<a href="${esc(linkUrl(url))}" style="color:${st.accent};text-decoration:none;font-weight:600;margin-right:12px;">${esc(label)}</a>`).join('')
      + '</div>';
  }

  function signatureHtml(st) {
    const size = Number(st.size) || 13;
    const font = st.font || DEFAULTS.font;
    const color = st.text || DEFAULTS.text;
    const muted = st.muted || DEFAULTS.muted;
    const accent = st.accent || DEFAULTS.accent;
    const f = (n) => `${n}px`;
    const textLink = (href, label) => `<a href="${esc(href)}" style="color:${color};text-decoration:none;font-family:${font};">${esc(label)}</a>`;
    const accentLink = (href, label) => `<a href="${esc(href)}" style="color:${accent};text-decoration:none;font-family:${font};">${esc(label)}</a>`;
    const email = String(st.email || '').trim() ? accentLink('mailto:' + String(st.email).trim(), String(st.email).trim()) : '';
    const phone = String(st.phone || '').trim() ? textLink('tel:' + String(st.phone).replace(/[^\d+]/g, ''), String(st.phone).trim()) : '';
    const site = String(st.website || '').trim() ? accentLink(linkUrl(st.website), String(st.website).trim()) : '';
    const address = st.showAddress && String(st.address || '').trim() ? esc(String(st.address).trim()) : '';
    const photo = st.showPhoto && st.photo
      ? `<img src="${esc(st.photo)}" width="88" height="88" alt="" style="display:block;width:88px;height:88px;max-width:88px;border-radius:50%;object-fit:cover;border:0;outline:none;" />`
      : '';
    const logo = st.showLogo && st.logo
      ? `<img src="${esc(st.logo)}" alt="${esc(st.company || 'Logo')}" style="display:block;max-width:130px;max-height:48px;width:auto;height:auto;border:0;outline:none;" />`
      : '';
    const name = `<div style="font-family:${font};font-size:${f(size + 3)};line-height:1.25;font-weight:700;color:${accent};">${esc(st.name || 'Your name')}</div>`;
    const role = String(st.role || '').trim()
      ? `<div style="font-family:${font};font-size:${f(Math.max(11, size - 1))};line-height:1.4;color:${muted};margin-top:1px;">${esc(String(st.role).trim())}${String(st.company || '').trim() ? ' &middot; ' + esc(String(st.company).trim()) : ''}</div>`
      : (String(st.company || '').trim() ? `<div style="font-family:${font};font-size:${f(Math.max(11, size - 1))};line-height:1.4;color:${muted};margin-top:1px;">${esc(String(st.company).trim())}</div>` : '');
    const tagline = String(st.tagline || '').trim()
      ? `<div style="font-family:${font};font-size:${f(Math.max(10, size - 2))};line-height:1.4;color:${muted};font-style:italic;margin-top:4px;">${esc(String(st.tagline).trim())}</div>`
      : '';
    const line = (html) => html ? `<div style="font-family:${font};font-size:${f(Math.max(11, size - 1))};line-height:1.5;color:${muted};margin-top:2px;">${html}</div>` : '';
    const contact = [
      [email, phone].filter(Boolean).join(' &nbsp;|&nbsp; '),
      site,
      address,
    ].filter(Boolean).map(line).join('');
    const socials = socialRows(st, size);
    const cta = String(st.ctaText || '').trim() && String(st.ctaUrl || '').trim()
      ? `<div style="margin:8px 0 0;"><a href="${esc(linkUrl(st.ctaUrl))}" style="display:inline-block;padding:6px 12px;border-radius:5px;background:${accent};color:#ffffff;font-family:${font};font-size:${f(Math.max(10, size - 2))};font-weight:600;text-decoration:none;">${esc(String(st.ctaText).trim())}</a></div>`
      : '';
    const table = (inner) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">${inner}</table>`;
    const outer = (inner) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;max-width:560px;"><tbody>${inner}</tbody></table>`;

    if (st.layout === 'card') {
      const inner = [];
      if (photo) inner.push(`<td valign="top" style="padding:0 14px 0 0;">${photo}</td>`);
      inner.push(`<td valign="top">
        ${name}${role}${tagline}
        <div style="height:1px;line-height:1px;font-size:0;background:#e2e8f0;margin:9px 0 7px;">&nbsp;</div>
        ${line([email, phone].filter(Boolean).join(' &nbsp;|&nbsp; '))}${line(site)}${line(address)}${socials}${cta}
      </td>`);
      if (logo) inner.push(`<td valign="top" style="padding:0 0 0 14px;">${logo}</td>`);
      return outer(`<tr><td style="padding:14px 16px;background:#f8fafc;border-left:4px solid ${accent};border-radius:6px;">
        ${table(`<tr>${inner.join('')}</tr>`)}
      </td></tr>`);
    }

    if (st.layout === 'stacked') {
      const inner = [];
      if (logo) inner.push(`<div style="margin-bottom:9px;">${logo}</div>`);
      inner.push(name + role + tagline);
      inner.push(`<div style="height:1px;line-height:1px;font-size:0;background:#e2e8f0;margin:10px 0 7px;">&nbsp;</div>`);
      inner.push(line(email) + line(phone) + line(site) + line(address) + socials + cta);
      return outer(`<tr><td style="font-family:${font};color:${color};">${inner.join('')}</td></tr>`);
    }

    if (st.layout === 'minimal') {
      const inlineRole = String(st.role || '').trim() ? ` &middot; ${esc(String(st.role).trim())}` : '';
      const inlineCo = String(st.company || '').trim() ? ` &middot; ${esc(String(st.company).trim())}` : '';
      const inlineContact = [email, phone, site].filter(Boolean).join(' &nbsp;&middot;&nbsp; ');
      const body = `<div style="font-family:${font};font-size:${f(size)};line-height:1.5;color:${color};"><strong style="color:${accent};">${esc(st.name || 'Your name')}</strong>${inlineRole}${inlineCo}</div>`
        + (inlineContact ? `<div style="font-family:${font};font-size:${f(Math.max(11, size - 1))};line-height:1.5;color:${muted};margin-top:2px;">${inlineContact}</div>` : '')
        + line(address) + socials + cta;
      return outer(`<tr><td style="font-family:${font};color:${color};">${body}</td></tr>`);
    }

    if (st.layout === 'banner') {
      const headLeft = `<div style="font-family:${font};font-size:${f(size + 3)};line-height:1.25;font-weight:700;color:#ffffff;">${esc(st.name || 'Your name')}</div>`
        + (String(st.role || '').trim() ? `<div style="font-family:${font};font-size:${f(Math.max(11, size - 1))};line-height:1.4;color:#ffffff;opacity:.86;margin-top:1px;">${esc(String(st.role).trim())}${String(st.company || '').trim() ? ' &middot; ' + esc(String(st.company).trim()) : ''}</div>` : '');
      const head = logo
        ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td valign="middle">${headLeft}</td><td valign="middle" align="right" style="padding-left:12px;">${logo}</td></tr></table>`
        : headLeft;
      return outer(`<tr><td style="background:${accent};padding:12px 16px;">${head}</td></tr>`
        + `<tr><td style="padding:11px 16px 13px;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 6px 6px;">
          ${tagline}${line([email, phone].filter(Boolean).join(' &nbsp;|&nbsp; '))}${line(site)}${line(address)}${socials}${cta}
        </td></tr>`);
    }

    /* classic */
    const cells = [];
    if (photo) cells.push(`<td valign="top" style="padding:0 14px 0 0;">${photo}</td>`);
    cells.push(`<td valign="top" style="border-left:${photo ? '1px solid #e2e8f0' : '0'};padding:${photo ? '0 0 0 14px' : '0'};">
      ${name}${role}${tagline}
      <div style="height:1px;line-height:1px;font-size:0;background:#e2e8f0;margin:9px 0 7px;">&nbsp;</div>
      ${line([email, phone].filter(Boolean).join(' &nbsp;|&nbsp; '))}${line(site)}${line(address)}${socials}${cta}
    </td>`);
    if (logo) cells.push(`<td valign="top" style="padding:0 0 0 14px;">${logo}</td>`);
    return outer(`<tr><td>${table(`<tr>${cells.join('')}</tr>`)}</td></tr>`);
  }

  function plainText(st) {
    return [st.name, st.role, st.company, st.email, st.phone, st.website, st.showAddress ? st.address : '', st.tagline]
      .filter((v) => String(v || '').trim()).join('\n');
  }

  function previewDoc() {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><style>
      html,body{margin:0;padding:0;background:#eef2f7;}
      body{padding:16px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#334155;}
      *{box-sizing:border-box;}
      .mail{max-width:620px;margin:0 auto;background:#fff;border-radius:12px;box-shadow:0 6px 22px rgba(15,23,42,.10);overflow:hidden;}
      .mhead{display:flex;justify-content:space-between;gap:8px;padding:11px 16px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;}
      .mbody{padding:20px 22px 26px;font-size:14px;line-height:1.6;color:#334155;}
      .mbody p{margin:0 0 12px;}
      .msig{margin-top:16px;padding-top:16px;border-top:1px solid #eef2f7;}
    </style></head><body><div class="mail">
      <div class="mhead"><span>New message</span><span>To: client@example.com</span></div>
      <div class="mbody">
        <p>Hi,</p>
        <p>Thanks for your note. I will send the draft today.</p>
        <p>Best regards,</p>
        <div class="msig">${signatureHtml(S)}</div>
      </div>
    </div></body></html>`;
  }

  function handoffDoc() {
    const sig = signatureHtml(S);
    return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${esc(S.name || 'Your')} — email signature</title>
<style>
  *{box-sizing:border-box;}
  body{margin:0;background:#f1f5f9;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;}
  .top{background:#0f172a;color:#fff;padding:20px 22px;}
  .top h1{margin:0 0 5px;font-size:20px;}
  .top p{margin:0;color:#cbd5e1;font-size:13px;line-height:1.55;max-width:760px;}
  .steps{max-width:820px;margin:18px auto 0;padding:0 20px;display:flex;gap:12px;flex-wrap:wrap;align-items:center;}
  .steps button{border:0;background:#ff5a1f;color:#fff;font:inherit;font-weight:650;font-size:14px;padding:10px 18px;border-radius:999px;cursor:pointer;}
  .steps button:hover{background:#e14d15;}
  .steps button.done{background:#15803d;}
  .steps span{font-size:12.5px;color:#64748b;line-height:1.5;}
  .card{max-width:820px;margin:14px auto 42px;background:#fff;border-radius:14px;box-shadow:0 10px 30px rgba(15,23,42,.12);padding:24px 26px 28px;}
  .card h2{margin:0 0 6px;font-size:14px;letter-spacing:.02em;}
  .hint{font-size:12.5px;color:#64748b;line-height:1.55;margin:0 0 14px;}
  .sig-box{border:1px dashed #cbd5e1;border-radius:10px;padding:18px;min-height:70px;outline:none;}
  .sig-box:focus{border-color:#ff5a1f;box-shadow:0 0 0 3px rgba(255,90,31,.15);}
  .tips{margin-top:16px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;line-height:1.6;}
  @media print{.top,.steps,.tips{display:none;}.card{box-shadow:none;margin:0;}}
</style></head><body>
<div class="top">
  <h1>Your email signature is ready</h1>
  <p>Copy the signature below, then paste it into your email app. Gmail: Settings → See all settings → Signature. Outlook: Settings → Mail → Signatures. Apple Mail: Settings → Signatures.</p>
</div>
<div class="steps">
  <button type="button" id="copyBtn">Copy signature</button>
  <span id="copyState">Or click inside the box, press Ctrl/⌘ + A, then Ctrl/⌘ + C.</span>
</div>
<div class="card">
  <h2>Signature preview</h2>
  <p class="hint">This is exactly what your reader will see. Everything is inline HTML and CSS, so it travels safely inside email.</p>
  <div class="sig-box" id="sigBox" contenteditable="true" tabindex="0">${sig}</div>
  <div class="tips">If a picture does not show in some email apps, allow remote images for senders, or host the photo or logo on your website and paste that URL. Keep the signature short — five lines or fewer works best on phones.</div>
</div>
<script>
(function () {
  var btn = document.getElementById('copyBtn');
  var box = document.getElementById('sigBox');
  var state = document.getElementById('copyState');
  btn.addEventListener('click', function () {
    box.focus();
    var range = document.createRange();
    range.selectNodeContents(box);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    if (ok) {
      state.textContent = 'Copied. Paste it into your email signature settings now.';
      btn.classList.add('done');
      btn.textContent = 'Copied';
    } else {
      state.textContent = 'Now press Ctrl/⌘ + C to copy the selected signature.';
    }
  });
})();
</script>
</body></html>`;
  }

  /* ---------------- page markup ---------------- */
  function field(label, key, opts = {}) {
    const value = S[key] == null ? '' : S[key];
    const type = opts.type || 'text';
    const extra = opts.placeholder ? ` placeholder="${esc(opts.placeholder)}"` : '';
    if (type === 'checkbox') {
      return `<label class="check es-check"><input type="checkbox" data-es-field="${key}" ${S[key] ? 'checked' : ''} /> <span>${esc(label)}</span></label>`;
    }
    if (type === 'select') {
      return `<label class="field es-field"><span>${esc(label)}</span>
        <select data-es-field="${key}">${opts.options.map(([v, l]) => `<option value="${esc(v)}" ${String(value) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
      </label>`;
    }
    if (type === 'color') {
      return `<label class="field es-field"><span>${esc(label)}</span>
        <span class="color-row"><input type="color" data-es-field="${key}" value="${esc(value || '#14315c')}" /><input data-es-field="${key}" value="${esc(value || '#14315c')}" maxlength="7" /></span>
      </label>`;
    }
    if (type === 'number') {
      return `<label class="field es-field"><span>${esc(label)}</span>
        <select data-es-field="${key}">${[12, 13, 14, 15, 16].map((n) => `<option value="${n}" ${Number(value) === n ? 'selected' : ''}>${n} px</option>`).join('')}</select>
      </label>`;
    }
    return `<label class="field es-field"><span>${esc(label)}</span>
      <input type="${type}" data-es-field="${key}" value="${esc(value)}"${extra} maxlength="${opts.max || 160}" />
    </label>`;
  }

  function uploadBox(key, label, hint) {
    const src = S[key];
    return `<div class="es-upload">
      <div class="es-upload-thumb">${src ? `<img src="${esc(src)}" alt="" />` : (key === 'photo' ? `<span>${esc((S.name || 'You').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase())}</span>` : ic('brand'))}</div>
      <div class="es-upload-copy">
        <b>${esc(label)}</b>
        <small>${esc(hint)}</small>
        <div class="row-btns">
          <label class="btn mini" for="esFile_${key}">${src ? 'Replace' : 'Choose image'}</label>
          <input type="file" id="esFile_${key}" accept="image/*" data-es-upload="${key}" hidden />
          ${src ? `<button class="btn mini ghost" type="button" data-es="clear-upload" data-key="${key}">Remove</button>` : ''}
        </div>
      </div>
    </div>`;
  }

  function view() {
    return `
    <div class="page wide es-page" id="esPage">
      <header class="page-head">
        <div>
          <p class="kicker">Tool</p>
          <h1>Email signature</h1>
          <p class="lede">Build a clean email signature with a visual editor. Pick the layout, fill the details, then copy it and paste it into your email app. No AI and no key needed.</p>
        </div>
        <div class="page-actions">
          <button class="btn ghost" type="button" data-es="copy-rich">${ic('copy')} Copy signature</button>
          <button class="btn primary" type="button" data-es="open-tab">${ic('mail')} Open in new tab</button>
        </div>
      </header>

      <div class="es-grid">
        <div class="es-form">
          <section class="card es-card">
            <h2>Who you are</h2>
            <div class="grid2">
              ${field('Full name', 'name', { placeholder: 'e.g. Mira Patel' })}
              ${field('Role or title', 'role', { placeholder: 'e.g. Senior Designer' })}
              ${field('Company', 'company', { placeholder: 'e.g. Northwind Design Co.' })}
              ${field('Tagline (optional)', 'tagline', { placeholder: 'Short line under your name' })}
            </div>
          </section>

          <section class="card es-card">
            <h2>Contact details</h2>
            <div class="grid2">
              ${field('Email', 'email', { type: 'email', placeholder: 'you@company.com' })}
              ${field('Phone', 'phone', { placeholder: '+91 98250 44117' })}
              ${field('Website', 'website', { placeholder: 'www.company.com' })}
              ${field('Address (optional)', 'address', { placeholder: 'City, country', max: 180 })}
            </div>
            ${field('Show the address in the signature', 'showAddress', { type: 'checkbox' })}
          </section>

          <section class="card es-card">
            <h2>Photo and logo</h2>
            <div class="es-uploads">
              ${uploadBox('photo', 'Your photo', 'A square head-shot works best. It shows as a 88 px circle.')}
              ${uploadBox('logo', 'Company logo', 'Transparent PNG looks sharpest. Maximum 130 px wide.')}
            </div>
            <div class="es-checks">
              ${field('Show my photo', 'showPhoto', { type: 'checkbox' })}
              ${field('Show the logo', 'showLogo', { type: 'checkbox' })}
            </div>
          </section>

          <section class="card es-card">
            <h2>Style</h2>
            <div class="grid2">
              ${field('Layout', 'layout', { type: 'select', options: LAYOUTS })}
              ${field('Font', 'font', { type: 'select', options: FONTS })}
              ${field('Text size', 'size', { type: 'number' })}
              ${field('Accent colour', 'accent', { type: 'color' })}
              ${field('Text colour', 'text', { type: 'color' })}
              ${field('Muted colour', 'muted', { type: 'color' })}
            </div>
          </section>

          <section class="card es-card">
            <h2>Social links and button</h2>
            <div class="grid2">
              ${field('LinkedIn URL', 'linkedin', { placeholder: 'linkedin.com/in/you' })}
              ${field('X (Twitter) URL', 'x', { placeholder: 'x.com/you' })}
              ${field('Instagram URL', 'instagram', { placeholder: 'instagram.com/you' })}
              ${field('GitHub URL', 'github', { placeholder: 'github.com/you' })}
              ${field('Button text (optional)', 'ctaText', { placeholder: 'Book a call' })}
              ${field('Button link', 'ctaUrl', { placeholder: 'https://cal.com/you' })}
            </div>
            <p class="hint">Leave a link empty to hide it. Links are written as clickable text, so they work in email apps that block remote images.</p>
          </section>
        </div>

        <aside class="es-side">
          <div class="card es-preview-card">
            <div class="es-tabs" role="tablist" aria-label="Signature output">
              <button type="button" class="es-tab on" data-es-tab="preview" role="tab" aria-selected="true">Preview</button>
              <button type="button" class="es-tab" data-es-tab="code" role="tab" aria-selected="false">HTML code</button>
            </div>
            <div class="es-preview-pane" id="esPreviewPane">
              <iframe id="esFrame" class="es-frame" title="Email signature preview" sandbox=""></iframe>
            </div>
            <div class="es-code-pane" id="esCodePane" hidden>
              <textarea id="esCode" class="es-code" readonly spellcheck="false" aria-label="Signature HTML code"></textarea>
              <div class="row-btns">
                <button class="btn mini" type="button" data-es="copy-html">${ic('copy')} Copy HTML code</button>
                <button class="btn mini ghost" type="button" data-es="download-html">${ic('download')} Download HTML</button>
              </div>
            </div>
            <div class="es-actions">
              <button class="btn primary block-btn" type="button" data-es="open-tab">${ic('mail')} Open in new tab — copy and paste in your email</button>
              <div class="row-btns">
                <button class="btn mini" type="button" data-es="copy-rich">${ic('copy')} Copy signature</button>
                <button class="btn mini ghost" type="button" data-es="copy-html">Copy HTML code</button>
              </div>
            </div>
            <p class="hint">Copy the signature, then paste it into Gmail, Outlook, Apple Mail or any email settings that accept HTML. Everything is built from your choices — no AI is used.</p>
          </div>
        </aside>
      </div>
    </div>`;
  }

  /* ---------------- updates ---------------- */
  function refreshOutput() {
    const frame = $('#esFrame');
    const code = $('#esCode');
    const html = signatureHtml(S);
    if (code) code.value = html;
    if (frame) frame.srcdoc = previewDoc();
  }

  function setTab(tab) {
    activeTab = tab === 'code' ? 'code' : 'preview';
    $$('.es-tab').forEach((btn) => {
      const on = btn.dataset.esTab === activeTab;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const preview = $('#esPreviewPane');
    const code = $('#esCodePane');
    if (preview) preview.hidden = activeTab !== 'preview';
    if (code) code.hidden = activeTab !== 'code';
  }

  function readField(el) {
    const key = el.dataset.esField;
    if (!key) return;
    if (el.type === 'checkbox') S[key] = el.checked;
    else if (el.type === 'number' || key === 'size') S[key] = Number(el.value) || DEFAULTS[key];
    else S[key] = el.value;
    if (el.type === 'color') {
      const row = el.closest('.color-row');
      if (row) $$('[data-es-field]', row).forEach((input) => { if (input !== el) input.value = el.value; });
    }
    save();
    refreshOutput();
  }

  function copyText(text, okMessage) {
    if (!text) return;
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(
        () => say(okMessage || 'Copied.'),
        () => say('Copy failed. Select the code and copy it instead.', 'bad'),
      );
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    ta.remove();
    say(ok ? (okMessage || 'Copied.') : 'Copy failed. Select the code and copy it instead.', ok ? '' : 'bad');
  }

  async function copyRich() {
    const html = signatureHtml(S);
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plainText(S)], { type: 'text/plain' }),
        })]);
        say('Signature copied. Paste it into your email signature settings.');
        return;
      }
    } catch (err) { /* fall back to a DOM selection copy */ }
    const holder = document.createElement('div');
    holder.contentEditable = 'true';
    holder.style.cssText = 'position:fixed;left:-9999px;top:0;white-space:normal;background:#fff;';
    holder.innerHTML = html;
    document.body.appendChild(holder);
    const range = document.createRange();
    range.selectNodeContents(holder);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    sel.removeAllRanges();
    holder.remove();
    say(ok ? 'Signature copied. Paste it into your email signature settings.' : 'Copy failed. Use “Open in new tab” and copy from there.', ok ? '' : 'bad');
  }

  function openTab() {
    const win = window.open('', '_blank');
    if (!win) { say('The browser blocked the new tab. Allow pop-ups for this page and try again.', 'bad'); return; }
    win.document.open();
    win.document.write(handoffDoc());
    win.document.close();
    say('Signature opened in a new tab. Copy it there, then paste it into your email.');
  }

  function downloadHtml() {
    if (typeof downloadBlob === 'function') {
      downloadBlob(new Blob([handoffDoc()], { type: 'text/html;charset=utf-8' }), 'email-signature.html');
      say('Signature page downloaded. Open it and copy the signature.');
    } else {
      copyText(handoffDoc(), 'Signature HTML copied.');
    }
  }

  function handleUpload(el) {
    const key = el.dataset.esUpload;
    const file = el.files && el.files[0];
    if (!key || !file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = key === 'photo' ? 360 : 420;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        S[key] = canvas.toDataURL('image/png');
        save();
        mount({ view: 'emailsig' }, document.getElementById('app'));
        say(key === 'photo' ? 'Photo added.' : 'Logo added.');
      };
      img.onerror = () => say('That image could not be read.', 'bad');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  function onClick(e) {
    const tab = e.target.closest('[data-es-tab]');
    if (tab) { e.preventDefault(); setTab(tab.dataset.esTab); return; }
    const actionEl = e.target.closest('[data-es]');
    if (!actionEl) return;
    const act = actionEl.dataset.es;
    if (act === 'copy-rich') { e.preventDefault(); copyRich(); return; }
    if (act === 'copy-html') { e.preventDefault(); copyText(signatureHtml(S), 'Signature HTML copied.'); return; }
    if (act === 'open-tab') { e.preventDefault(); openTab(); return; }
    if (act === 'download-html') { e.preventDefault(); downloadHtml(); return; }
    if (act === 'clear-upload') {
      e.preventDefault();
      S[actionEl.dataset.key] = '';
      save();
      mount({ view: 'emailsig' }, document.getElementById('app'));
      return;
    }
  }

  function onInput(e) {
    if (e.target.dataset && e.target.dataset.esField) readField(e.target);
  }

  function onChange(e) {
    if (e.target.dataset && e.target.dataset.esField) readField(e.target);
    if (e.target.dataset && e.target.dataset.esUpload) handleUpload(e.target);
  }

  function handles(view) { return view === 'emailsig'; }

  function mount(route, app) {
    if (!S) S = load();
    if (!app) return;
    app.innerHTML = view();
    setTab(activeTab);
    refreshOutput();
  }

  function boot() {
    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  return { handles, mount };
})();

if (typeof window !== 'undefined') window.EmailSigUI = EmailSigUI;
