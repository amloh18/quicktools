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
    ['classic', 'Classic'],
    ['card', 'Card'],
    ['stacked', 'Stacked'],
    ['minimal', 'Minimal'],
    ['banner', 'Banner'],
    ['split', 'Split'],
    ['sidebar', 'Sidebar'],
    ['ribbon', 'Ribbon'],
    ['monogram', 'Monogram'],
    ['bold', 'Bold'],
    ['elegant', 'Elegant'],
    ['compact', 'Compact'],
    ['corporate', 'Corporate'],
    ['modern', 'Modern'],
    ['gradient', 'Gradient'],
    ['badge', 'Badge'],
    ['double', 'Double column'],
    ['quote', 'Quote'],
    ['boxed', 'Boxed'],
    ['script', 'Script'],
    ['tab', 'Tab'],
    ['stripe', 'Stripe'],
    ['grid', 'Contact grid'],
    ['spotlight', 'Spotlight'],
    ['outline', 'Outline'],
    ['dark', 'Dark panel'],
  ];
  const ACCENT_SWATCHES = [
    ['Navy', '#14315c'],
    ['Slate', '#334155'],
    ['Teal', '#0f766e'],
    ['Forest', '#166534'],
    ['Plum', '#7e22ce'],
    ['Crimson', '#be123c'],
    ['Amber', '#b45309'],
    ['Ink', '#1f2937'],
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

  function mixHex(hex, ratio) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return '#eef2f7';
    const n = parseInt(m[1], 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * ratio));
    return '#' + ch.map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  function signatureHtml(st) {
    const size = Number(st.size) || 13;
    const font = st.font || DEFAULTS.font;
    const color = st.text || DEFAULTS.text;
    const muted = st.muted || DEFAULTS.muted;
    const accent = st.accent || DEFAULTS.accent;
    const soft = mixHex(accent, 0.9);
    const softer = mixHex(accent, 0.95);
    const f = (n) => `${n}px`;
    const layout = st.layout && LAYOUTS.some(([id]) => id === st.layout) ? st.layout : 'classic';

    const nameStr = String(st.name || 'Your name').trim();
    const roleStr = String(st.role || '').trim();
    const coStr = String(st.company || '').trim();
    const tagStr = String(st.tagline || '').trim();
    const addrStr = st.showAddress && String(st.address || '').trim() ? String(st.address).trim() : '';
    const emailStr = String(st.email || '').trim();
    const phoneStr = String(st.phone || '').trim();
    const siteStr = String(st.website || '').trim();
    const initialsStr = nameStr.split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || 'Y';

    const link = (href, label, c = accent) => `<a href="${esc(href)}" style="color:${c};text-decoration:none;font-family:${font};">${esc(label)}</a>`;
    const emailLink = emailStr ? link('mailto:' + emailStr, emailStr, accent) : '';
    const phoneLink = phoneStr ? link('tel:' + phoneStr.replace(/[^\d+]/g, ''), phoneStr, color) : '';
    const siteLink = siteStr ? link(linkUrl(siteStr), siteStr, accent) : '';
    const addrHtml = addrStr ? esc(addrStr) : '';
    const inlineContact = [emailLink, phoneLink].filter(Boolean).join(' &nbsp;|&nbsp; ');
    const socials = socialRows(st, size);
    const cta = String(st.ctaText || '').trim() && String(st.ctaUrl || '').trim()
      ? `<div style="margin:8px 0 0;"><a href="${esc(linkUrl(st.ctaUrl))}" style="display:inline-block;padding:6px 12px;border-radius:5px;background:${accent};color:#ffffff;font-family:${font};font-size:${f(Math.max(10, size - 2))};font-weight:600;text-decoration:none;">${esc(String(st.ctaText).trim())}</a></div>`
      : '';

    const line = (html, c = muted) => html ? `<div style="font-family:${font};font-size:${f(Math.max(10, size - 1))};line-height:1.5;color:${c};margin-top:3px;">${html}</div>` : '';
    const contactLines = () => [inlineContact, siteLink, addrHtml].filter(Boolean).map((x) => line(x)).join('');
    const rule = (bg = '#e2e8f0', margin = '9px 0 7px', h = '1px') => `<div style="height:${h};line-height:${h};font-size:0;background:${bg};margin:${margin};">&nbsp;</div>`;
    const photoOf = (px, radius = '50%', extra = '') => (st.showPhoto && st.photo
      ? `<img src="${esc(st.photo)}" width="${px}" height="${px}" alt="" style="display:block;width:${px}px;height:${px}px;max-width:${px}px;border-radius:${radius};object-fit:cover;border:0;outline:none;${extra}" />`
      : '');
    const avatarOf = (px, bg = accent, fg = '#ffffff', radius = '50%') => `<div style="width:${px}px;height:${px}px;line-height:${px}px;border-radius:${radius};background:${bg};color:${fg};font-family:${font};font-size:${Math.round(px * 0.36)}px;font-weight:700;text-align:center;letter-spacing:.02em;">${esc(initialsStr)}</div>`;
    const picOf = (px, radius = '50%') => photoOf(px, radius) || (st.showPhoto ? avatarOf(px, accent, '#ffffff', radius) : '');
    const logoOf = (maxW = 130, maxH = 48) => (st.showLogo && st.logo
      ? `<img src="${esc(st.logo)}" alt="${esc(coStr || 'Logo')}" style="display:block;max-width:${maxW}px;max-height:${maxH}px;width:auto;height:auto;border:0;outline:none;" />`
      : '');

    const nameAt = (c = accent, sz = size + 3, extra = '') => `<div style="font-family:${font};font-size:${f(sz)};line-height:1.22;font-weight:700;color:${c};${extra}">${esc(nameStr)}</div>`;
    const roleAt = (c = muted, extra = '') => {
      const r = roleStr ? esc(roleStr) + (coStr ? ' &middot; ' + esc(coStr) : '') : esc(coStr);
      return r ? `<div style="font-family:${font};font-size:${f(Math.max(11, size - 1))};line-height:1.42;color:${c};margin-top:2px;${extra}">${r}</div>` : '';
    };
    const tagAt = (c = muted, extra = '') => tagStr ? `<div style="font-family:${font};font-size:${f(Math.max(10, size - 2))};line-height:1.45;color:${c};font-style:italic;margin-top:4px;${extra}">${esc(tagStr)}</div>` : '';

    const table = (inner, attrs = '') => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;${attrs}">${inner}</table>`;
    const row = (cells) => `<tr>${cells.join('')}</tr>`;
    const outer = (inner, maxW = 560) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;max-width:${maxW}px;"><tbody>${inner}</tbody></table>`;

    if (layout === 'card') {
      const inner = [];
      const pic = photoOf(88);
      if (pic) inner.push(`<td valign="top" style="padding:0 14px 0 0;">${pic}</td>`);
      inner.push(`<td valign="top">
        ${nameAt()}${roleAt()}${tagAt()}
        ${rule()}
        ${line(inlineContact)}${line(siteLink)}${line(addrHtml)}${socials}${cta}
      </td>`);
      if (logoOf()) inner.push(`<td valign="top" style="padding:0 0 0 14px;">${logoOf()}</td>`);
      return outer(`<tr><td style="padding:14px 16px;background:#f8fafc;border-left:4px solid ${accent};border-radius:6px;">
        ${table(`<tr>${inner.join('')}</tr>`)}
      </td></tr>`);
    }

    if (layout === 'stacked') {
      const inner = [];
      if (logoOf()) inner.push(`<div style="margin-bottom:9px;">${logoOf()}</div>`);
      inner.push(nameAt() + roleAt() + tagAt());
      inner.push(rule('#e2e8f0', '10px 0 7px'));
      inner.push(line(emailLink) + line(phoneLink) + line(siteLink) + line(addrHtml) + socials + cta);
      return outer(`<tr><td style="font-family:${font};color:${color};">${inner.join('')}</td></tr>`);
    }

    if (layout === 'minimal') {
      const inlineRole = roleStr ? ` &middot; ${esc(roleStr)}` : '';
      const inlineCo = coStr ? ` &middot; ${esc(coStr)}` : '';
      const inlineAll = [emailLink, phoneLink, siteLink].filter(Boolean).join(' &nbsp;&middot;&nbsp; ');
      const body = `<div style="font-family:${font};font-size:${f(size)};line-height:1.5;color:${color};"><strong style="color:${accent};">${esc(nameStr)}</strong>${inlineRole}${inlineCo}</div>`
        + (inlineAll ? `<div style="font-family:${font};font-size:${f(Math.max(11, size - 1))};line-height:1.5;color:${muted};margin-top:2px;">${inlineAll}</div>` : '')
        + line(addrHtml) + socials + cta;
      return outer(`<tr><td style="font-family:${font};color:${color};">${body}</td></tr>`);
    }

    if (layout === 'banner') {
      const headLeft = nameAt('#ffffff') + roleAt('#ffffff', 'opacity:.86;');
      const head = logoOf()
        ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td valign="middle">${headLeft}</td><td valign="middle" align="right" style="padding-left:12px;">${logoOf()}</td></tr></table>`
        : headLeft;
      return outer(`<tr><td style="background:${accent};padding:12px 16px;">${head}</td></tr>`
        + `<tr><td style="padding:11px 16px 13px;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 6px 6px;">
          ${tagAt()}${line(inlineContact)}${line(siteLink)}${line(addrHtml)}${socials}${cta}
        </td></tr>`);
    }

    if (layout === 'split') {
      return outer(`<tr>
        <td valign="top" style="padding:2px 0 2px 14px;border-left:4px solid ${accent};">${nameAt()}${roleAt()}${tagAt()}${rule(accent, '9px 0 7px', '2px')}${contactLines()}${socials}${cta}</td>
        ${logoOf() ? `<td valign="top" width="140" align="right" style="padding:2px 0 0 12px;">${logoOf(120, 44)}</td>` : ''}
      </tr>`);
    }

    if (layout === 'sidebar') {
      const pic = picOf(64);
      return outer(`<tr>
        <td valign="top" width="96" style="width:96px;padding:14px 8px;background:${accent};text-align:center;border-radius:8px 0 0 8px;">
          ${pic ? `<div style="display:inline-block;">${pic}</div>` : ''}
          ${logoOf() ? `<div style="margin-top:${pic ? '8px' : '0'};">${logoOf(74, 30)}</div>` : ''}
        </td>
        <td valign="top" style="padding:6px 0 6px 14px;">${nameAt()}${roleAt()}${tagAt()}${contactLines()}${socials}${cta}</td>
      </tr>`);
    }

    if (layout === 'ribbon') {
      const head = logoOf()
        ? table(row([`<td valign="middle">${nameAt()}${roleAt()}</td>`, `<td valign="middle" align="right" style="padding-left:12px;">${logoOf(110, 36)}</td>`]), 'width:100%;')
        : `${nameAt()}${roleAt()}`;
      return outer(`<tr><td style="padding-top:10px;border-top:3px solid ${accent};">${head}</td></tr>
        <tr><td style="padding-top:6px;">${tagAt()}${line(inlineContact)}${line(siteLink)}${line(addrHtml)}${socials}${cta}</td></tr>`);
    }

    if (layout === 'monogram') {
      return outer(`<tr><td>${table(row([
        `<td valign="top" width="70" style="padding:0 14px 0 0;"><div style="display:inline-block;">${avatarOf(56)}</div></td>`,
        `<td valign="top">${nameAt()}${roleAt()}${rule(accent, '8px 0 6px', '1px')}${contactLines()}${socials}${cta}</td>`,
      ]))}</td></tr>`);
    }

    if (layout === 'bold') {
      const cells1 = [emailLink, phoneLink].filter(Boolean).map((v) => `<td valign="top" width="50%" style="padding:2px 10px 2px 0;">${line(v)}</td>`).join('');
      const cells2 = [siteLink, addrHtml].filter(Boolean).map((v) => `<td valign="top" width="50%" style="padding:2px 10px 2px 0;">${line(v)}</td>`).join('');
      return outer(`<tr><td>${nameAt(accent, size + 7, 'letter-spacing:-.01em;text-transform:uppercase;font-weight:800;')}${roleAt()}${tagAt()}
        <div style="width:48px;height:4px;background:${accent};border-radius:2px;margin:9px 0 6px;font-size:0;line-height:0;">&nbsp;</div>
        ${cells1 ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;"><tr>${cells1}</tr></table>` : ''}
        ${cells2 ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;"><tr>${cells2}</tr></table>` : ''}
        ${socials}${cta}</td></tr>`);
    }

    if (layout === 'elegant') {
      const serif = "Georgia, 'Times New Roman', serif";
      return outer(`<tr><td style="text-align:center;">
        ${logoOf() ? `<div style="margin-bottom:8px;">${logoOf(110, 36)}</div>` : ''}
        <div style="font-family:${serif};font-size:${f(size + 6)};line-height:1.2;color:${accent};letter-spacing:.02em;">${esc(nameStr)}</div>
        <div style="width:140px;margin:8px auto;border-top:1px solid ${accent};border-bottom:1px solid ${accent};height:3px;font-size:0;line-height:0;">&nbsp;</div>
        ${roleAt(muted, 'letter-spacing:.06em;text-transform:uppercase;font-size:' + f(Math.max(9, size - 2)) + ';')}${tagAt()}
        <div style="margin-top:6px;">${line(inlineContact)}${line(siteLink)}${line(addrHtml)}</div>
        ${socials}${cta}
      </td></tr>`);
    }

    if (layout === 'compact') {
      const right = [emailLink, phoneLink, siteLink].filter(Boolean).map((x) => line(x)).join('').replace(/margin-top:3px;/g, 'margin-top:0;');
      return outer(`<tr><td>${table(row([
        `<td valign="top">${nameAt(accent, size + 2)}${roleAt()}</td>`,
        `<td valign="top" align="right" style="padding-left:16px;">${right}${logoOf() ? `<div style="margin-top:4px;">${logoOf(96, 32)}</div>` : ''}</td>`,
      ]), 'width:100%;')}</td></tr>`);
    }

    if (layout === 'corporate') {
      const head = table(row([
        `<td valign="middle">${nameAt(accent)}${roleAt()}</td>`,
        `<td valign="middle" align="right" style="padding-left:12px;">${logoOf(120, 40) || (coStr ? `<div style="font-family:${font};font-size:${f(Math.max(9, size - 3))};letter-spacing:.12em;text-transform:uppercase;color:${muted};font-weight:700;">${esc(coStr)}</div>` : '')}</td>`,
      ]), 'width:100%;');
      const c3 = (val) => val ? `<td valign="top" style="padding:1px 10px 1px 0;">${line(val)}</td>` : '';
      const cols = [c3(emailLink), c3(phoneLink), c3(siteLink)].filter(Boolean);
      return outer(`<tr><td style="padding-bottom:8px;border-bottom:1px solid ${accent};">${head}</td></tr>
        <tr><td style="padding-top:7px;">${cols.length ? table(row(cols), 'width:100%;') : ''}${addrHtml ? line(addrHtml) : ''}${socials}${cta}</td></tr>`);
    }

    if (layout === 'modern') {
      const headText = [roleStr, coStr].filter(Boolean).join(' &middot; ');
      const head = logoOf()
        ? table(row([`<td valign="middle">${nameAt('#ffffff', size + 4)}<div style="font-family:${font};font-size:${f(Math.max(10, size - 1))};line-height:1.4;color:#ffffff;opacity:.88;margin-top:2px;">${headText}</div></td>`, `<td valign="middle" align="right" style="padding-left:12px;">${logoOf(104, 38)}</td>`]), 'width:100%;')
        : `${nameAt('#ffffff', size + 4)}<div style="font-family:${font};font-size:${f(Math.max(10, size - 1))};line-height:1.4;color:#ffffff;opacity:.88;margin-top:2px;">${headText}</div>`;
      return outer(`<tr><td style="background:${accent};padding:13px 16px;border-radius:8px 8px 0 0;">${head}</td></tr>
        <tr><td style="padding:12px 16px 13px;background:${softer};border-radius:0 0 8px 8px;">${tagAt()}${line(inlineContact)}${line(siteLink)}${line(addrHtml)}${socials}${cta}</td></tr>`);
    }

    if (layout === 'gradient') {
      return outer(`<tr><td style="padding:14px 16px;border-radius:8px;background:${soft};background:linear-gradient(135deg, ${soft} 0%, #ffffff 78%);border-left:6px solid ${accent};">${nameAt()}${roleAt()}${tagAt()}${rule(accent, '9px 0 7px', '2px')}${contactLines()}${socials}${cta}</td></tr>`);
    }

    if (layout === 'badge') {
      return outer(`<tr><td>
        <div style="display:inline-block;padding:5px 14px;border-radius:999px;background:${accent};font-family:${font};font-size:${f(size + 2)};line-height:1.25;font-weight:700;color:#ffffff;">${esc(nameStr)}</div>
        ${roleAt(muted, 'margin-top:5px;')}${tagAt()}${contactLines()}${socials}${cta}</td></tr>`);
    }

    if (layout === 'double') {
      return outer(`<tr><td>${table(row([
        `<td valign="top" width="52%" style="padding:0 14px 0 0;">${nameAt()}${roleAt()}${tagAt()}${socials}${cta}</td>`,
        `<td valign="top" style="padding:0 0 0 14px;border-left:1px solid #e2e8f0;">${line(emailLink)}${line(phoneLink)}${line(siteLink)}${line(addrHtml)}</td>`,
      ]), 'width:100%;')}</td></tr>`);
    }

    if (layout === 'quote') {
      return outer(`<tr><td>
        ${tagStr ? `<div style="padding-left:11px;border-left:3px solid ${accent};font-family:${font};font-size:${f(Math.max(10, size - 1))};line-height:1.5;color:${muted};font-style:italic;margin-bottom:9px;">&ldquo;${esc(tagStr)}&rdquo;</div>` : ''}
        ${nameAt()}${roleAt()}${rule(accent, '9px 0 7px', '2px')}${contactLines()}${socials}${cta}</td></tr>`);
    }

    if (layout === 'boxed') {
      return outer(`<tr><td style="padding:14px 16px;border:1.5px solid ${accent};border-radius:10px;">
        ${logoOf() ? `<div style="margin-bottom:8px;">${logoOf(110, 36)}</div>` : ''}
        ${nameAt()}${roleAt()}${tagAt()}${rule(accent, '9px 0 7px', '1px')}${contactLines()}${socials}${cta}</td></tr>`);
    }

    if (layout === 'script') {
      const serif = "Georgia, 'Times New Roman', serif";
      const nameScript = `<div style="font-family:${serif};font-style:italic;font-size:${f(size + 8)};line-height:1.2;color:${accent};">${esc(nameStr)}</div>`;
      const head = logoOf()
        ? table(row([`<td valign="middle">${nameScript}${roleAt()}</td>`, `<td valign="middle" align="right" style="padding-left:12px;">${logoOf(104, 36)}</td>`]), 'width:100%;')
        : `${nameScript}${roleAt()}`;
      return outer(`<tr><td>${head}${tagAt()}${rule(accent, '9px 0 7px', '1px')}${contactLines()}${socials}${cta}</td></tr>`);
    }

    if (layout === 'tab') {
      return outer(`<tr><td>
        ${table(`<tr><td width="56" valign="top" style="width:56px;padding:0 12px 0 0;">${avatarOf(44, accent, '#ffffff', '10px')}</td><td valign="top">${nameAt()}${roleAt()}</td></tr>`)}
        <div style="margin-top:9px;padding-top:8px;border-top:3px solid ${accent};">${line(inlineContact)}${line(siteLink)}${line(addrHtml)}${socials}${cta}</div></td></tr>`);
    }

    if (layout === 'stripe') {
      return outer(`<tr>
        <td width="5" style="width:5px;background:${accent};font-size:0;line-height:0;">&nbsp;</td>
        <td valign="top" style="padding:2px 0 2px 14px;">
          <div style="font-family:${font};font-size:${f(size + 2)};line-height:1.25;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${accent};">${esc(nameStr)}</div>
          ${roleAt()}${tagAt()}${line(inlineContact)}${line(siteLink)}${line(addrHtml)}
          ${logoOf() ? `<div style="margin-top:8px;">${logoOf(110, 34)}</div>` : ''}${socials}${cta}</td>
      </tr>`);
    }

    if (layout === 'grid') {
      const cell = (label, val) => val ? `<td valign="top" width="50%" style="padding:6px 10px 6px 0;"><div style="font-family:${font};font-size:${f(Math.max(8, size - 4))};letter-spacing:.12em;text-transform:uppercase;color:${accent};font-weight:700;">${label}</div><div style="font-family:${font};font-size:${f(Math.max(10, size - 1))};color:${color};margin-top:2px;">${val}</div></td>` : '<td></td>';
      const r1 = [cell('Email', emailLink), cell('Phone', phoneLink)].join('');
      const r2 = [cell('Website', siteLink), cell('Address', addrHtml)].join('');
      return outer(`<tr><td>${nameAt()}${roleAt()}${rule(accent, '9px 0 4px', '2px')}
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;"><tr>${r1}</tr><tr>${r2}</tr></table>${socials}${cta}</td></tr>`);
    }

    if (layout === 'spotlight') {
      const pic = picOf(84);
      return outer(`<tr><td style="text-align:center;">
        ${pic ? `<div style="display:inline-block;padding:4px;border-radius:50%;border:2px solid ${accent};">${pic}</div>` : ''}
        <div style="margin-top:8px;">${nameAt(accent, size + 4)}</div>${roleAt()}${tagAt()}
        <div style="width:44px;height:3px;background:${accent};border-radius:2px;margin:8px auto;font-size:0;line-height:0;">&nbsp;</div>
        ${line(inlineContact)}${line(siteLink)}${line(addrHtml)}
        ${socials}${cta}</td></tr>`);
    }

    if (layout === 'outline') {
      const head = table(row([
        `<td valign="middle"><div style="font-family:${font};font-size:${f(size + 4)};line-height:1.25;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:${color};">${esc(nameStr)}</div>${roleAt()}</td>`,
        `<td valign="middle" align="right" style="padding-left:12px;">${logoOf(110, 36)}</td>`,
      ]), 'width:100%;');
      return outer(`<tr><td>${head}<div style="height:3px;margin:9px 0;border-top:1px solid ${accent};border-bottom:1px solid ${accent};font-size:0;line-height:0;">&nbsp;</div>${tagAt()}${line(inlineContact)}${line(siteLink)}${line(addrHtml)}${socials}${cta}</td></tr>`);
    }

    if (layout === 'dark') {
      const wLine = (html) => html ? `<div style="font-family:${font};font-size:${f(Math.max(10, size - 1))};line-height:1.5;color:#cbd5e1;margin-top:3px;">${html}</div>` : '';
      const wEmail = emailStr ? link('mailto:' + emailStr, emailStr, '#ffffff') : '';
      const wPhone = phoneStr ? link('tel:' + phoneStr.replace(/[^\d+]/g, ''), phoneStr, '#ffffff') : '';
      const wSite = siteStr ? link(linkUrl(siteStr), siteStr, '#ffffff') : '';
      const wRole = [roleStr, coStr].filter(Boolean).join(' &middot; ');
      return outer(`<tr><td style="background:#1f2937;padding:14px 16px;border-radius:8px;border-top:4px solid ${accent};">
        ${logoOf() ? `<div style="margin-bottom:8px;">${logoOf(110, 36)}</div>` : ''}
        ${nameAt('#ffffff', size + 4)}
        ${wRole ? `<div style="font-family:${font};font-size:${f(Math.max(10, size - 1))};line-height:1.4;color:#cbd5e1;margin-top:2px;">${wRole}</div>` : ''}
        ${tagAt('#cbd5e1')}
        ${wLine([wEmail, wPhone].filter(Boolean).join(' &nbsp;|&nbsp; '))}${wLine(wSite)}${wLine(addrHtml)}
        ${socials}${cta}</td></tr>`);
    }

    /* classic */
    const cells = [];
    const classicPic = photoOf(88);
    if (classicPic) cells.push(`<td valign="top" style="padding:0 14px 0 0;">${classicPic}</td>`);
    cells.push(`<td valign="top" style="border-left:${classicPic ? '1px solid #e2e8f0' : '0'};padding:${classicPic ? '0 0 0 14px' : '0'};">
      ${nameAt()}${roleAt()}${tagAt()}
      ${rule()}
      ${line(inlineContact)}${line(siteLink)}${line(addrHtml)}${socials}${cta}
    </td>`);
    if (logoOf()) cells.push(`<td valign="top" style="padding:0 0 0 14px;">${logoOf()}</td>`);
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
  .steps button{border:0;background:#0028c0;color:#fff;font:inherit;font-weight:650;font-size:14px;padding:10px 18px;border-radius:999px;cursor:pointer;}
  .steps button:hover{background:#001d96;}
  .steps button.done{background:#15803d;}
  .steps span{font-size:12.5px;color:#64748b;line-height:1.5;}
  .card{max-width:820px;margin:14px auto 42px;background:#fff;border-radius:14px;box-shadow:0 10px 30px rgba(15,23,42,.12);padding:24px 26px 28px;}
  .card h2{margin:0 0 6px;font-size:14px;letter-spacing:.02em;}
  .hint{font-size:12.5px;color:#64748b;line-height:1.55;margin:0 0 14px;}
  .sig-box{border:1px dashed #cbd5e1;border-radius:10px;padding:18px;min-height:70px;outline:none;}
  .sig-box:focus{border-color:#0028c0;box-shadow:0 0 0 3px rgba(0,40,192,.16);}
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

  function workspaceSnap() {
    const ws = window.QDCloudBridge && typeof window.QDCloudBridge.snapshot === 'function' ? window.QDCloudBridge.snapshot() : null;
    return ws || {};
  }

  function brandAccent() {
    const b = workspaceSnap().brand || {};
    const hex = String(b.accent || '').trim();
    return /^#[0-9a-f]{6}$/i.test(hex) ? hex : DEFAULTS.accent;
  }

  function peopleList() {
    const team = workspaceSnap().team || [];
    return Array.isArray(team) ? team : [];
  }

  function titleCaseName(value) {
    const s = String(value || '').trim();
    if (!s || s !== s.toUpperCase()) return s;
    return s.toLowerCase().replace(/\b([a-z])/g, (m, c) => c.toUpperCase());
  }

  function layoutCarousel() {
    const base = { ...S, photo: '', logo: '' };
    return `<div class="es-layouts-wrap">
      <div class="es-layouts-head">
        <b>Pick a design</b><span class="es-layout-count">${LAYOUTS.length} designs</span>
        <div class="es-layout-nav">
          <button type="button" class="btn mini ghost" data-es="layout-prev" aria-label="Scroll designs left">‹</button>
          <button type="button" class="btn mini ghost" data-es="layout-next" aria-label="Scroll designs right">›</button>
        </div>
      </div>
      <div class="es-layouts" role="listbox" aria-label="Signature designs">
        ${LAYOUTS.map(([id, label]) => `<button type="button" class="es-layout-card${S.layout === id ? ' on' : ''}" data-es-layout="${id}" role="option" aria-selected="${S.layout === id}">
          <span class="es-layout-thumb"><span class="es-layout-scaled">${signatureHtml({ ...base, layout: id })}</span></span>
          <span class="es-layout-name">${esc(label)}</span>
        </button>`).join('')}
      </div>
    </div>`;
  }

  function accentSwatches() {
    const brand = brandAccent();
    const list = [['Brand', brand]].concat(ACCENT_SWATCHES.filter(([, c]) => c.toLowerCase() !== brand.toLowerCase()));
    return `<div class="es-swatches" aria-label="Accent colour presets">
      ${list.map(([label, c]) => `<button type="button" class="es-swatch${String(S.accent).toLowerCase() === c.toLowerCase() ? ' on' : ''}" data-es-accent="${c}" title="${esc(label)} · ${c}"><i style="background:${c}"></i>${label === 'Brand' ? 'Brand accent' : esc(label)}</button>`).join('')}
    </div>`;
  }

  function peoplePicker() {
    const team = peopleList();
    if (!team.length) return '';
    return `<div class="es-person-row">
      <label class="field es-field"><span>Fill from People</span>
        <select data-es-person>
          <option value="">— Choose a person —</option>
          ${team.map((p) => `<option value="${esc(p.id)}">${esc(titleCaseName(p.name || 'Unnamed'))}${p.designation ? ' · ' + esc(p.designation) : ''}</option>`).join('')}
        </select>
      </label>
      <p class="hint">Copies name, role, email, phone and address from the roster.</p>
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
            ${peoplePicker()}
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
            <h2>Design</h2>
            <div class="grid2 es-style-grid">
              ${field('Font', 'font', { type: 'select', options: FONTS })}
              ${field('Text size', 'size', { type: 'number' })}
              ${field('Accent colour', 'accent', { type: 'color' })}
              ${field('Text colour', 'text', { type: 'color' })}
              ${field('Muted colour', 'muted', { type: 'color' })}
            </div>
            ${accentSwatches()}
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
          <div class="card es-designs-card">
            ${layoutCarousel()}
          </div>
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
    say(ok ? 'Signature copied. Paste it into your email signature settings.' : 'Copy failed. Select the signature and copy it instead.', ok ? '' : 'bad');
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

  function fillFromPerson(id) {
    const p = peopleList().find((x) => x.id === id);
    if (!p) return;
    const brand = workspaceSnap().brand || {};
    S.name = titleCaseName(p.name || S.name);
    if (p.designation) S.role = p.designation;
    if (p.email) S.email = p.email;
    if (p.phone) S.phone = p.phone;
    if (p.address) S.address = p.address;
    else if (!String(S.address || '').trim() && brand.address) S.address = brand.address;
    save();
    mount({ view: 'emailsig' }, document.getElementById('app'));
    say(`Details filled from ${titleCaseName(p.name || 'the roster')}.`);
  }

  function onClick(e) {
    const tab = e.target.closest('[data-es-tab]');
    if (tab) { e.preventDefault(); setTab(tab.dataset.esTab); return; }
    const layoutCard = e.target.closest('[data-es-layout]');
    if (layoutCard) {
      e.preventDefault();
      const id = layoutCard.dataset.esLayout;
      if (!LAYOUTS.some(([lid]) => lid === id)) return;
      S.layout = id;
      save();
      $$('.es-layout-card').forEach((el) => {
        const on = el.dataset.esLayout === id;
        el.classList.toggle('on', on);
        el.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      refreshOutput();
      return;
    }
    const swatch = e.target.closest('[data-es-accent]');
    if (swatch) {
      e.preventDefault();
      S.accent = swatch.dataset.esAccent;
      save();
      mount({ view: 'emailsig' }, document.getElementById('app'));
      return;
    }
    const actionEl = e.target.closest('[data-es]');
    if (!actionEl) return;
    const act = actionEl.dataset.es;
    if (act === 'layout-prev' || act === 'layout-next') {
      e.preventDefault();
      const rail = $('.es-layouts');
      if (rail) rail.scrollBy({ left: (act === 'layout-next' ? 1 : -1) * 390, behavior: 'smooth' });
      return;
    }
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
    if (e.target.dataset && e.target.dataset.esPerson !== undefined) { fillFromPerson(e.target.value); return; }
    if (e.target.dataset && e.target.dataset.esField) readField(e.target);
    if (e.target.dataset && e.target.dataset.esUpload) handleUpload(e.target);
  }

  function handles(view) { return view === 'emailsig'; }

  function mount(route, app) {
    if (!S) S = load();
    if (!app) return;
    const sameView = Boolean(app.querySelector('.es-page'));
    const winX = window.scrollX || 0;
    const winY = window.scrollY || 0;
    let focusSel = '';
    const act = document.activeElement;
    if (sameView && act && app.contains(act)) {
      if (act.id) focusSel = '#' + CSS.escape(act.id);
      else if (act.dataset && act.dataset.esField) focusSel = `[data-es-field="${CSS.escape(act.dataset.esField)}"]`;
      else if (act.dataset && act.dataset.esPerson !== undefined) focusSel = '[data-es-person]';
    }
    app.innerHTML = view();
    setTab(activeTab);
    refreshOutput();
    if (sameView) {
      if (focusSel) {
        const nextEl = app.querySelector(focusSel);
        if (nextEl) try { nextEl.focus({ preventScroll: true }); } catch (e) { nextEl.focus(); }
      }
      window.scrollTo(winX, winY);
    }
  }

  function boot() {
    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  return {
    handles,
    mount,
    get() { if (!S) S = load(); return S; },
    set(patch) { if (!S) S = load(); Object.assign(S, patch || {}); save(); return S; },
    layouts: () => LAYOUTS,
    swatches: () => ACCENT_SWATCHES,
    fonts: () => FONTS,
    renderHtml: (st) => signatureHtml(st || (S || (S = load()))),
    copyRich,
    copyHtml: () => copyText(signatureHtml(S || (S = load())), 'Signature HTML copied.'),
    downloadHtml,
  };
})();

if (typeof window !== 'undefined') window.EmailSigUI = EmailSigUI;
