/* ============================================================
   QuickDoc tools — file tools UI
   PDF metadata (including cloning from another PDF), PNG
   metadata, password protection and local password recovery.
   ============================================================ */
'use strict';

const FileToolsUI = (function () {
  const E = FileTools;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const MAX_BYTES = 60 * 1024 * 1024;

  const TABS = [
    ['pdf', 'PDF metadata'],
    ['png', 'PNG metadata'],
    ['protect', 'Password & permissions'],
    ['recover', 'Password recovery'],
  ];

  const PDF_FIELDS = ['title', 'author', 'subject', 'keywords', 'creator', 'producer', 'created', 'modified'];

  const PNG_FIELDS = [
    ['title', 'Title'],
    ['description', 'Description'],
    ['author', 'Author'],
    ['copyright', 'Copyright'],
    ['software', 'Software'],
    ['created', 'Creation time'],
    ['disclaimer', 'Disclaimer'],
    ['source', 'Source'],
    ['comment', 'Comment'],
  ];

  const ALGORITHMS = [
    ['AES-256', 'AES-256 — recommended'],
    ['AES-128', 'AES-128 — Acrobat 7 and later'],
    ['RC4-128', 'RC4-128 — legacy, weak'],
  ];

  const ALGORITHM_HINT = {
    'AES-256': 'AES-256 is the only cipher ISO 32000-2 recommends. Opens in every current reader.',
    'AES-128': 'AES-128 opens in Acrobat 7 (2005) and later. Fine for older offices, weaker than AES-256.',
    'RC4-128': 'RC4 is broken — anyone with the file can recover the password. Use it only for viewers older than 2005.',
  };

  const PERMISSIONS = [
    ['print', 'Printing', 'At full resolution'],
    ['copy', 'Copy text and images', 'Paste into another document'],
    ['modify', 'Change the contents', 'Edit pages and text'],
    ['annotate', 'Comments and annotations', 'Highlight, note, draw'],
    ['forms', 'Fill in form fields', 'Including signatures'],
    ['access', 'Accessibility extraction', 'Screen readers and assistive tools'],
    ['assemble', 'Insert, rotate, delete pages', 'Reorganise the document'],
  ];

  const ui = {
    tab: 'pdf',
    pdf: blankPdf(),
    png: blankPng(),
    protect: blankProtect(),
    unlock: { name: '', size: 0, bytes: null, password: '', busy: false, error: '' },
    clone: blankClone(),
    recover: blankRecover(),
  };
  let currentRoute = { view: 'filetools', sub: '' };

  function blankPdf() {
    return {
      name: '', size: 0, bytes: null, info: null, meta: null,
      password: '', keepPassword: true, bumpModified: true,
      locked: false, busy: false, error: '',
    };
  }

  function blankClone() {
    return {
      name: '', size: 0, bytes: null, meta: null,
      locked: false, password: '', unlocking: false,
      picked: { title: true, author: true, subject: true, keywords: true, creator: false, producer: false, created: false, modified: false },
      busy: false, error: '',
    };
  }

  function blankRecover() {
    return {
      name: '', size: 0, bytes: null, encrypted: null,
      mode: 'auto', dictionary: '', custom: '', pinFrom: '0', pinTo: '9999', pinWidth: '4',
      includePins: true, autoUnlock: true,
      max: '20000',
      consent: false, busy: false, found: '', attempts: 0, total: 0, error: '', cancelled: false,
      controller: null, elapsed: 0, unlocking: false, autoDownloaded: false,
    };
  }

  function blankPng() {
    return {
      name: '', size: 0, bytes: null, info: null,
      fields: {}, custom: [], stripAll: false, busy: false, error: '',
    };
  }

  function blankProtect() {
    return {
      name: '', size: 0, bytes: null, info: null, password: '', confirm: '',
      owner: '', algorithm: 'AES-256', perms: {
        print: true, copy: true, modify: true, annotate: true, forms: true, access: true, assemble: true,
      },
      busy: false, error: '',
    };
  }

  /* ============================================================
     Builders
     ============================================================ */
  const panel = (title, body, note) =>
    `<section class="ipanel"><h2>${esc(title)}${note ? `<span class="ft-h3-note">${note}</span>` : ''}</h2>${body}</section>`;

  const fld = (label, inner, hint) =>
    `<label class="ifield"><span>${esc(label)}${hint ? `<b>${esc(hint)}</b>` : ''}</span>${inner}</label>`;

  const fact = (label, value) => `<div><span>${esc(label)}</span><b>${value}</b></div>`;

  const fmtBytes = (n) => {
    const v = Number(n) || 0;
    if (v < 1024) return `${v} B`;
    if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`;
    return `${(v / 1024 / 1024).toFixed(1)} MB`;
  };

  const rename = (name, suffix) => String(name || 'file').replace(/\.[^.]+$/, '') + suffix;

  function dropZone(id, kind, title, note) {
    return `
      <label class="ft-drop" data-ft-drop="${id}">
        <input type="file" id="${id}" accept="${kind === 'png' ? 'image/png,.png' : 'application/pdf,.pdf'}" hidden />
        <span class="ft-drop-badge">${kind === 'png' ? 'PNG' : 'PDF'}</span>
        <b>${esc(title)}</b>
        <small>${esc(note)}</small>
      </label>`;
  }

  function fileCard(state, action) {
    return `
      <div class="ft-file">
        <div class="ft-file-main">
          <b>${esc(state.name || 'file')}</b>
          <small>${fmtBytes(state.size)}</small>
        </div>
        <button class="btn mini" data-ft-action="${action}">Replace</button>
      </div>`;
  }

  /* ============================================================
     View
     ============================================================ */
  function view() {
    return `
    <div class="page wide ft-page">
      <header class="page-head">
        <div>
          <p class="kicker">Tools · Files</p>
          <h1>Metadata &amp; protection</h1>
          <p class="lede">Read and rewrite the metadata inside a PDF or a PNG, clone metadata from one PDF onto another, and put a password on a PDF — or take one off. The file is opened in this tab, changed here and downloaded; nothing is uploaded.</p>
        </div>
        <div class="page-actions">
          <a class="btn ghost" href="#/">← Services</a>
        </div>
      </header>

      <div class="seg ft-tabs">
        ${TABS.map(([id, label]) => `<button class="seg-btn ${ui.tab === id ? 'on' : ''}" data-ft-tab="${id}">${esc(label)}</button>`).join('')}
      </div>

      ${ui.tab === 'pdf' ? viewPdf()
        : ui.tab === 'png' ? viewPng()
        : ui.tab === 'protect' ? viewProtect()
        : viewRecover()}
    </div>`;
  }

  const PDF_LABELS = {
    title: 'Title', author: 'Author', subject: 'Subject', keywords: 'Keywords',
    creator: 'Creator', producer: 'Producer', created: 'Created', modified: 'Modified',
  };

  function clonePanel() {
    const c = ui.clone;
    if (!c.bytes) {
      return panel('Clone metadata from another PDF', `
        <p class="ihint">Take the title, author, subject and keywords from a different PDF and attach them to the file above. Only the metadata you tick is copied; the pages and text are never touched.</p>
        ${dropZone('ftCloneFile', 'pdf', 'Choose the source PDF', 'Read-only. It is never uploaded and never modified.')}
        ${c.error ? `<p class="ft-error">${esc(c.error)}</p>` : ''}
      `);
    }

    if (c.locked) {
      return panel('Clone metadata from another PDF', `
        <div class="ft-clone-source">
          ${fileCard(c, 'clone-reset')}
          <button class="btn mini" data-ft-action="clone-replace">Choose another</button>
        </div>
        <p class="ihint">This source PDF is password-protected. Enter its password to read the metadata. It is used in this tab only, never stored, and the source file is not changed.</p>
        <div class="igrid2">
          ${fld('Source password', `<input type="password" data-ft="clone:password" value="${esc(c.password)}" autocomplete="off" placeholder="Password for ${esc(c.name)}" />`)}
        </div>
        <div class="ft-actions">
          <button class="btn primary" data-ft-action="clone-open" ${c.unlocking ? 'disabled' : ''}>${c.unlocking ? 'Reading…' : 'Open source PDF'}</button>
        </div>
        ${c.error ? `<p class="ft-error">${esc(c.error)}</p>` : ''}
      `);
    }

    const source = c.meta || {};
    const rows = PDF_FIELDS.map((key) => {
      const value = String(source[key] || '');
      const empty = !value;
      const checked = !empty && c.picked[key] ? 'checked' : '';
      return `<label class="ft-clone-row ${empty ? 'is-empty' : ''}">
        <input type="checkbox" data-ft="clone:pick:${key}" ${checked} ${empty ? 'disabled' : ''} />
        <span class="ft-clone-key">${esc(PDF_LABELS[key])}</span>
        <span class="ft-clone-val">${esc(value || '—')}</span>
      </label>`;
    }).join('');

    const picked = PDF_FIELDS.filter((k) => c.picked[k] && String(source[k] || '').trim());
    return panel('Clone metadata from another PDF', `
      <div class="ft-clone-source">
        ${fileCard(c, 'clone-reset')}
        <button class="btn mini" data-ft-action="clone-replace">Choose another</button>
      </div>
      <div class="ft-clone-list">${rows}</div>
      <p class="ihint small">${picked.length} field${picked.length === 1 ? '' : 's'} selected. Dates are copied as they are written in the source.</p>
      <div class="ft-actions">
        <button class="btn primary" data-ft-action="clone-download" ${picked.length ? '' : 'disabled'}>Copy &amp; download</button>
        <button class="btn" data-ft-action="clone-apply" ${picked.length ? '' : 'disabled'}>Copy into the fields above</button>
      </div>
      ${c.error ? `<p class="ft-error">${esc(c.error)}</p>` : ''}
    `);
  }

  /* ---------------- PDF metadata ---------------- */
  function viewPdf() {
    const st = ui.pdf;
    if (!st.bytes) {
      return `<div class="ft-empty">
        ${dropZone('ftPdfFile', 'pdf', 'Choose a PDF or drop it here', 'Title, author, subject, keywords, creator, producer and dates. The original file is not touched.')}
        <p class="ft-note">A password-protected PDF can be edited too — the tool asks for the password before reading it.</p>
      </div>`;
    }

    if (st.locked) {
      return `
      <div class="ft-grid">
        <div class="ft-main">
          ${fileCard(st, 'pdf-reset')}
          <section class="ipanel">
            <h2>Password required</h2>
            <p class="ihint">This PDF is encrypted. Enter its password to read and rewrite the metadata. It is used in this tab only and is never stored.</p>
            <div class="igrid2">
              ${fld('Password', `<input type="password" data-ft="pdf:password" value="${esc(st.password)}" autocomplete="off" />`)}
            </div>
            <div class="ft-actions">
              <button class="btn primary" data-ft-action="pdf-open" ${st.busy ? 'disabled' : ''}>${st.busy ? 'Opening…' : 'Open PDF'}</button>
            </div>
            ${st.error ? `<p class="ft-error">${esc(st.error)}</p>` : ''}
          </section>
        </div>
        <aside class="ft-side">
          ${panel('Facts', `<div class="ft-facts">${fact('File', esc(st.name))}${fact('Size', fmtBytes(st.size))}${fact('Status', 'Encrypted')}</div>`)}
        </aside>
      </div>`;
    }

    const m = st.meta || {};
    const input = (key, attrs) =>
      `<input ${attrs || 'type="text"'} data-ft="pdf:${key}" value="${esc(m[key] || '')}" />`;

    return `
    <div class="ft-grid">
      <div class="ft-main">
        ${fileCard(st, 'pdf-reset')}

        ${panel('Document', `
          <div class="igrid2">
            ${fld('Title', input('title'))}
            ${fld('Author', input('author'))}
            ${fld('Subject', input('subject'))}
            ${fld('Keywords', input('keywords'), 'comma separated')}
            ${fld('Creator', input('creator'), 'the application that made it')}
            ${fld('Producer', input('producer'), 'the PDF engine')}
            ${fld('Created', input('created', 'type="datetime-local" step="60"'))}
            ${fld('Modified', input('modified', 'type="datetime-local" step="60"'))}
          </div>
          <label class="icheck ft-check"><input type="checkbox" data-ft="pdf:bump" ${st.bumpModified ? 'checked' : ''} /> <span>Set the modification date to now on download</span></label>
        `)}

        ${st.info.encrypted ? panel('Protection', `
          <label class="icheck ft-check"><input type="checkbox" data-ft="pdf:keepPassword" ${st.keepPassword ? 'checked' : ''} /> <span>Keep this PDF password-protected with the same password</span></label>
          <p class="ihint small">The password used to open the file is applied again on the copy. Original permission flags are not carried over — set those in <b>Password &amp; permissions</b>. Unchecking this saves an unprotected copy.</p>
        `) : ''}

        ${clonePanel()}

        <div class="ft-actions">
          <button class="btn primary" data-ft-action="pdf-download" ${st.busy ? 'disabled' : ''}>${st.busy ? 'Working…' : 'Download PDF'}</button>
          <button class="btn" data-ft-action="pdf-clear">Clear all fields</button>
        </div>
        <p class="ft-note">The bytes are rewritten, so the copy gets a fresh PDF structure. A document that was digitally signed will lose that signature — signing and metadata editing do not mix.</p>
      </div>

      <aside class="ft-side">
        ${panel('Facts', `<div class="ft-facts">
          ${fact('Pages', st.info.pages)}
          ${fact('Size', fmtBytes(st.size))}
          ${fact('PDF version', esc(st.info.version || '—'))}
          ${fact('XMP packet', st.info.xmp ? 'yes — kept in step' : 'none')}
          ${fact('Encrypted', st.info.encrypted ? 'yes' : 'no')}
        </div>`)}
        ${panel('Where this shows up', `<p class="ihint small">Most viewers read the Info dictionary and the XMP packet, so both are written. Windows Explorer, macOS Get Info, Adobe Acrobat and <code>pdfinfo</code> all read these fields.</p>`)}
      </aside>
    </div>`;
  }

  /* ---------------- PNG metadata ---------------- */
  function viewPng() {
    const st = ui.png;
    if (!st.bytes) {
      return `<div class="ft-empty">
        ${dropZone('ftPngFile', 'png', 'Choose a PNG or drop it here', 'Text chunks — Title, Description, Author, Copyright, Software and any custom key. Pixels are not re-encoded.')}
        <p class="ft-note">EXIF blocks inside a PNG are reported but left alone; PNG text chunks are the editable part.</p>
      </div>`;
    }

    const rows = st.custom.map((r) => `
      <div class="ft-kv" data-row="${r.id}">
        <input type="text" data-ft="png:key" data-row="${r.id}" value="${esc(r.key)}" placeholder="Keyword" />
        <input type="text" data-ft="png:value" data-row="${r.id}" value="${esc(r.value)}" placeholder="Value" />
        <button class="icon-btn" data-ft-action="png-del" data-row="${r.id}" title="Remove this key">×</button>
      </div>`).join('');

    return `
    <div class="ft-grid">
      <div class="ft-main">
        ${fileCard(st, 'png-reset')}

        ${panel('Text chunks', `
          <div class="igrid2">
            ${PNG_FIELDS.map(([key, label]) => fld(label, `<input type="text" data-ft="png:${key}" value="${esc(st.fields[key] || '')}" />`)).join('')}
          </div>
          <div class="ft-custom-head">
            <h3>Custom keys</h3>
            <button class="btn mini" data-ft-action="png-add">+ Add key</button>
          </div>
          ${rows ? `<div class="ft-kv-list">${rows}</div>` : '<p class="ft-note">No custom keys. Add one for software-specific tags such as <code>XML:com.adobe.xmp</code> or <code>Creation Time</code>.</p>'}
          <label class="icheck ft-check"><input type="checkbox" data-ft="png:stripAll" ${st.stripAll ? 'checked' : ''} /> <span>Remove every other text chunk, including ones this form does not show</span></label>
        `)}

        <div class="ft-actions">
          <button class="btn primary" data-ft-action="png-download" ${st.busy ? 'disabled' : ''}>${st.busy ? 'Working…' : 'Download PNG'}</button>
          <button class="btn" data-ft-action="png-clear">Download with no metadata</button>
        </div>
        <p class="ft-note">Chunks are copied byte for byte except the text chunks being changed, so the image data and its colour profile stay intact.</p>
      </div>

      <aside class="ft-side">
        ${panel('Facts', `<div class="ft-facts">
          ${fact('Dimensions', `${st.info.width} × ${st.info.height}`)}
          ${fact('Colour', `${esc(st.info.colorLabel)} · ${st.info.bitDepth}-bit`)}
          ${fact('Size', fmtBytes(st.size))}
          ${fact('DPI', st.info.dpi ? st.info.dpi : '—')}
          ${fact('Text chunks', st.info.texts.length)}
          ${fact('EXIF block', st.info.hasExif ? 'present' : 'none')}
        </div>`)}
        ${st.info.texts.length ? panel('Found in this file', `<div class="ft-found">
          ${st.info.texts.map((t) => `<div><b>${esc(t.key)}</b><span>${esc(String(t.value).slice(0, 120) || '—')}</span></div>`).join('')}
        </div>`) : ''}
      </aside>
    </div>`;
  }

  /* ---------------- Password & permissions ---------------- */
  function viewProtect() {
    const st = ui.protect;
    const un = ui.unlock;
    /* st.info is null when the file could not be opened (for example an
       already-protected PDF); the form is only meaningful once we have it */
    const ready = !!(st.bytes && st.info);

    return `
    <div class="ft-grid">
      <div class="ft-main">
        ${st.bytes ? fileCard(st, 'protect-reset') : dropZone('ftProtectFile', 'pdf', 'Choose a PDF to protect', 'The copy opens only with the password you set.')}

        ${ready ? panel('Passwords', `
          <div class="igrid2">
            ${fld('Open password', `<input type="password" data-ft="protect:password" value="${esc(st.password)}" autocomplete="new-password" />`, 'required to open')}
            ${fld('Repeat password', `<input type="password" data-ft="protect:confirm" value="${esc(st.confirm)}" autocomplete="new-password" />`)}
            ${fld('Owner password', `<input type="password" data-ft="protect:owner" value="${esc(st.owner)}" autocomplete="new-password" />`, 'optional — full access')}
            ${fld('Cipher', `<select data-ft="protect:algorithm">${ALGORITHMS.map(([v, l]) => `<option value="${v}" ${st.algorithm === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`)}
          </div>
          <p class="ihint small" id="ftAlgHint">${esc(ALGORITHM_HINT[st.algorithm])}</p>
          <p class="ihint small">The owner password overrides the permissions below. Leave it blank to use the open password for both.</p>
        `) : ''}

        ${ready ? panel('Allow with the open password', `
          <div class="ft-perms">
            ${PERMISSIONS.map(([key, label, note]) => `
              <label class="icheck ft-perm"><input type="checkbox" data-ft="protect:perm:${key}" ${st.perms[key] ? 'checked' : ''} />
                <span><b>${esc(label)}</b><small>${esc(note)}</small></span>
              </label>`).join('')}
          </div>
          <p class="ihint small">Permissions are advisory: readers that choose to ignore them can. They stop casual reuse, not a determined reader.</p>
        `) : ''}

        ${ready ? `<div class="ft-actions">
          <button class="btn primary" data-ft-action="protect-run" ${st.busy ? 'disabled' : ''}>${st.busy ? 'Encrypting…' : 'Protect & download'}</button>
        </div>` : ''}
        ${st.error ? `<p class="ft-error">${esc(st.error)}</p>` : ''}

        <section class="ipanel ft-unlock">
          <h2>Remove a password</h2>
          <p class="ihint">Open the file with its current password and download an unprotected copy. You need the password — if you have mislaid it, try <a href="#/filetools/recover">Password recovery</a> with a wordlist or PIN range.</p>
          ${un.bytes ? `
            ${fileCard(un, 'unlock-reset')}
            ${fld('Current password', `<input type="password" data-ft="unlock:password" value="${esc(un.password)}" autocomplete="off" />`)}
            <div class="ft-actions">
              <button class="btn" data-ft-action="unlock-run" ${un.busy ? 'disabled' : ''}>${un.busy ? 'Working…' : 'Download unlocked PDF'}</button>
            </div>
          ` : dropZone('ftUnlockFile', 'pdf', 'Choose the protected PDF', 'Then enter the password it opens with.')}
          ${un.error ? `<p class="ft-error">${esc(un.error)}</p>` : ''}
        </section>
      </div>

      <aside class="ft-side">
        ${ready ? panel('Facts', `<div class="ft-facts">
          ${fact('Pages', st.info.pages)}
          ${fact('Size', fmtBytes(st.size))}
          ${fact('PDF version', esc(st.info.version || '—'))}
          ${fact('Already encrypted', st.info.encrypted ? 'yes — opened with its password' : 'no')}
          ${fact('Cipher', esc(st.algorithm))}
        </div>`) : ''}
        ${panel('How it works', `<p class="ihint small">Encryption is done by the PDF standard security handler inside this tab, with a random key from the browser's crypto generator. AES-256 is the default; the password never leaves the page.</p>`)}
      </aside>
    </div>`;
  }

  /* ---------------- Password recovery ---------------- */
  function recoverOptions(r) {
    const max = Math.max(1, Math.min(Number(r.max) || 20000, 100000));
    if (r.mode === 'auto') {
      return {
        max,
        builtin: true,
        seeds: [r.name],
        mutations: true,
        pins: r.includePins !== false,
        pinFrom: 0,
        pinTo: 9999,
        pinWidth: 4,
      };
    }
    if (r.mode === 'pin') {
      return { max, pins: true, pinFrom: r.pinFrom, pinTo: r.pinTo, pinWidth: r.pinWidth, mutations: false };
    }
    return { max, dictionary: r.dictionary, custom: r.custom, mutations: true };
  }

  function recoverPlanCount(r) {
    try { return E.candidateList(recoverOptions(r)).length; } catch (err) { return 0; }
  }

  function viewRecover() {
    const r = ui.recover;
    if (!r.bytes) {
      return `<div class="ft-empty">
        ${dropZone('ftRecoverFile', 'pdf', 'Choose the protected PDF', 'An automatic scan runs in this tab. Nothing is uploaded and the file is not changed.')}
        <p class="ft-note">Smart scan tries the file name, the built-in common-password list, year variants and 4-digit PINs in one pass. It is a local guess-checker, not magic: a long random password will not be found, and no tool can undo AES without guessing.</p>
      </div>`;
    }

    const pct = r.total ? Math.min(100, Math.round((r.attempts / r.total) * 100)) : 0;
    const result = r.found
      ? `<div class="ft-recover-found">
          <span class="ft-recover-flag">Password found</span>
          <code id="ftRecoverPassword">${esc(r.found)}</code>
          <div class="ft-actions">
            <button class="btn primary" data-ft-action="recover-unlock" ${r.unlocking ? 'disabled' : ''}>${r.unlocking ? 'Unlocking…' : 'Unlock & download'}</button>
            <button class="btn" data-ft-action="recover-copy">Copy password</button>
          </div>
          ${r.autoDownloaded ? '<p class="ihint small">The unlocked copy has already been downloaded.</p>' : ''}
        </div>`
      : '';

    const planCount = recoverPlanCount(r);
    const seedWords = Array.from(new Set(E.seedWords(r.name || '')))
      .filter((word) => word && word.toLowerCase() !== 'pdf')
      .slice(0, 6);
    const guessesNote = r.mode === 'pin'
      ? `Tries every number from ${esc(r.pinFrom || '0')} to ${esc(r.pinTo || '9999')} at the chosen width.`
      : r.mode === 'auto'
        ? `About ${planCount.toLocaleString()} guesses, ordered most-likely first.`
        : 'One guess per line. Small, likely guesses first are much faster than a huge list.';

    return `
    <div class="ft-grid">
      <div class="ft-main">
        ${fileCard(r, 'recover-reset')}

        ${r.encrypted === false ? `<p class="ft-warn">This PDF does not appear to be encrypted, so there is no password to recover. Use <b>PDF metadata</b> to edit it directly.</p>` : ''}

        <section class="ipanel">
          <h2>What this does<span class="ft-h3-note">local guess-check</span></h2>
          <p class="ihint">QuikTools opens the file with each candidate password in this tab. Smart scan needs no list: it derives words from the file name, adds the built-in common-password list, then tries year and punctuation variants and a 4-digit PIN range. It does not break the encryption key. Only use it on a file you own or are authorised to open.</p>
          <label class="icheck ft-check ft-consent">
            <input type="checkbox" data-ft="recover:consent" ${r.consent ? 'checked' : ''} />
            <span>I own this file, or I have permission to recover its password.</span>
          </label>
        </section>

        <section class="ipanel">
          <h2>How to guess</h2>
          <div class="ft-recover-modes">
            <label class="ft-radio"><input type="radio" name="ftRecoverMode" value="auto" data-ft="recover:mode" ${r.mode === 'auto' ? 'checked' : ''} /> <span>Smart scan</span></label>
            <label class="ft-radio"><input type="radio" name="ftRecoverMode" value="dictionary" data-ft="recover:mode" ${r.mode === 'dictionary' ? 'checked' : ''} /> <span>Wordlist</span></label>
            <label class="ft-radio"><input type="radio" name="ftRecoverMode" value="pin" data-ft="recover:mode" ${r.mode === 'pin' ? 'checked' : ''} /> <span>PIN range</span></label>
          </div>

          ${r.mode === 'auto' ? `
            <div class="ft-recover-plan">
              <div class="ft-recover-plan-head">
                <span>Automatic plan</span>
                <b>${planCount.toLocaleString()} guesses</b>
              </div>
              <div class="ft-recover-layers">
                <div>
                  <b>File-name words</b>
                  <span>${seedWords.length ? seedWords.map((w) => `<code>${esc(w)}</code>`).join(' ') : 'No useful words in this name — the other layers still run.'}</span>
                </div>
                <div>
                  <b>Built-in common list</b>
                  <span>${E.COMMON_PASSWORDS.length} passwords such as <code>123456</code>, <code>password</code>, <code>welcome</code>.</span>
                </div>
                <div>
                  <b>Variants</b>
                  <span>Case changes, <code>1</code>, <code>123</code>, <code>!</code> and years 1996–2026.</span>
                </div>
                <div>
                  <b>4-digit PINs</b>
                  <span>${r.includePins ? '<code>0000</code>–<code>9999</code>' : 'Skipped'}</span>
                </div>
              </div>
              <label class="icheck ft-check">
                <input type="checkbox" data-ft="recover:includePins" ${r.includePins ? 'checked' : ''} />
                <span>Also try every 4-digit PIN (0000–9999). Turn this off if you know the password is a word.</span>
              </label>
            </div>
          ` : r.mode === 'dictionary' ? `
            <div class="igrid2">
              ${fld('Wordlist (one per line)', `<textarea rows="5" data-ft="recover:dictionary" placeholder="northwind&#10;summer2024&#10;AveryChen">${esc(r.dictionary)}</textarea>`)}
              ${fld('Your own guesses (one per line)', `<textarea rows="5" data-ft="recover:custom" placeholder="The one you half-remember…">${esc(r.custom)}</textarea>`)}
            </div>
            <p class="ihint small">Common suffix and year variations (123, !, 2024…) are tried too. Switch to Smart scan to add the built-in list and file-name words automatically.</p>
          ` : `
            <div class="igrid3">
              ${fld('From', `<input type="number" min="0" max="999999" data-ft="recover:pinFrom" value="${esc(r.pinFrom)}" />`)}
              ${fld('To', `<input type="number" min="0" max="999999" data-ft="recover:pinTo" value="${esc(r.pinTo)}" />`)}
              ${fld('Digits', `<input type="number" min="1" max="6" data-ft="recover:pinWidth" value="${esc(r.pinWidth)}" />`)}
            </div>
          `}

          <div class="igrid2">
            ${fld('Attempt budget', `<select data-ft="recover:max">
              <option value="2000" ${r.max === '2000' ? 'selected' : ''}>2,000 — quick scan</option>
              <option value="20000" ${r.max === '20000' ? 'selected' : ''}>20,000 — balanced</option>
              <option value="100000" ${r.max === '100000' ? 'selected' : ''}>100,000 — long run</option>
            </select>`)}
            <div class="ft-recover-tip"><span>What will run</span><p>${guessesNote}</p></div>
          </div>

          <label class="icheck ft-check">
            <input type="checkbox" data-ft="recover:autoUnlock" ${r.autoUnlock ? 'checked' : ''} />
            <span>Unlock and download the copy automatically when the password is found</span>
          </label>

          <div class="ft-actions">
            <button class="btn primary" data-ft-action="recover-run" ${r.busy || !r.consent ? 'disabled' : ''}>${r.busy ? 'Searching…' : (r.mode === 'auto' ? 'Start automatic recovery' : 'Start recovery')}</button>
            <button class="btn" data-ft-action="recover-stop" ${r.busy ? '' : 'disabled'}>Stop</button>
          </div>
          ${!r.consent ? '<p class="ihint small">Tick the permission box to enable the search.</p>' : ''}

          <div class="ft-progress ${r.busy ? 'is-running' : ''}" ${r.busy ? '' : 'hidden'}>
            <div class="ft-progress-head">
              <span id="ftRecoverStatus">Trying passwords…</span>
              <b id="ftRecoverCount">${r.attempts} / ${r.total || '—'}</b>
            </div>
            <div class="ft-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" id="ftRecoverBarWrap">
              <i id="ftRecoverBar" style="width:${pct}%"></i>
            </div>
          </div>
          ${r.error ? `<p class="ft-error">${esc(r.error)}</p>` : ''}
          ${result}
        </section>
      </div>

      <aside class="ft-side">
        ${panel('Facts', `<div class="ft-facts">
          ${fact('File', esc(r.name || 'file'))}
          ${fact('Size', fmtBytes(r.size))}
          ${fact('Encrypted', r.encrypted == null ? 'checking…' : r.encrypted ? 'yes' : 'no')}
          ${fact('Attempts', r.attempts ? `${r.attempts} of ${r.total}` : '—')}
        </div>`)}
        ${panel('A realistic expectation', `<p class="ihint small">A four-digit PIN is quick. A dictionary word can be quick. A long random password is not a matter of patience — it is not reachable this way. QuikTools says so plainly instead of showing a fake percentage.</p>`)}
      </aside>
    </div>`;
  }

  function paintRecover(progress) {
    const r = ui.recover;
    if (!progress) return;
    const total = progress.total || r.total;
    const index = progress.index || 0;
    const pct = total ? Math.min(100, Math.round((index / total) * 100)) : 0;
    const status = $('#ftRecoverStatus');
    const count = $('#ftRecoverCount');
    const bar = $('#ftRecoverBar');
    const wrap = $('#ftRecoverBarWrap');
    if (status) status.textContent = progress.found ? 'Password found.' : 'Trying passwords…';
    if (count) count.textContent = `${index} / ${total || '—'}`;
    if (bar) bar.style.width = pct + '%';
    if (wrap) wrap.setAttribute('aria-valuenow', String(pct));
  }

  async function runRecover() {
    const r = ui.recover;
    if (!r.bytes || r.busy) return;
    if (!r.consent) { toast('Confirm that you own the file first.', 'bad'); return; }

    const candidates = E.candidateList(recoverOptions(r));

    if (!candidates.length) {
      r.error = r.mode === 'pin'
        ? 'That PIN range is empty. Check the from and to values.'
        : r.mode === 'auto'
          ? 'There was nothing to try. Add a wordlist or use the PIN range instead.'
          : 'Add at least one guess or a wordlist line before starting.';
      mount(currentRoute, $('#app'));
      return;
    }

    r.busy = true;
    r.error = '';
    r.found = '';
    r.cancelled = false;
    r.autoDownloaded = false;
    r.attempts = 0;
    r.total = candidates.length;
    r.elapsed = 0;
    const controller = new AbortController();
    r.controller = controller;
    mount(currentRoute, $('#app'));
    paintRecover({ index: 0, total: candidates.length, found: false });

    let result;
    try {
      result = await E.recoverPdfPassword(r.bytes, {
        candidates,
        signal: controller.signal,
        onProgress: (p) => {
          r.attempts = p.index;
          r.total = p.total;
          paintRecover(p);
        },
      });
    } catch (err) {
      r.busy = false;
      r.controller = null;
      r.error = err.message || 'The search stopped unexpectedly.';
      mount(currentRoute, $('#app'));
      toast(r.error, 'bad');
      return;
    }

    r.busy = false;
    r.controller = null;
    r.attempts = result.attempts;
    r.total = result.total;
    r.elapsed = result.elapsedMs;

    if (result.found) {
      r.found = result.password;
      mount(currentRoute, $('#app'));
      if (r.autoUnlock) await unlockRecovered(true);
      else toast('Password found — unlock the copy below.');
      return;
    }

    if (result.cancelled) {
      r.cancelled = true;
      r.error = 'Search stopped. Nothing was downloaded.';
    } else {
      r.error = `No match in ${result.attempts.toLocaleString()} guesses. ${r.mode === 'auto'
        ? 'Try the 100,000 budget, a wordlist of names and places you remember, or the exact PIN range.'
        : 'Try a better wordlist or a wider range'} — a long random password will not be found this way.`;
    }
    mount(currentRoute, $('#app'));
  }

  async function unlockRecovered(auto) {
    const r = ui.recover;
    if (!r.bytes || !r.found || r.unlocking) return;
    r.unlocking = true;
    r.error = '';
    r.autoDownloaded = !!auto;
    mount(currentRoute, $('#app'));
    try {
      const bytes = await E.unlockPdf(r.bytes, r.found);
      downloadBlob(new Blob([bytes], { type: 'application/pdf' }), rename(r.name, '-unlocked.pdf'));
      toast(auto
        ? 'Password found — the unlocked copy downloaded.'
        : 'Password removed — the downloaded copy opens without one.');
      r.unlocking = false;
    } catch (err) {
      r.unlocking = false;
      r.autoDownloaded = false;
      r.error = 'The password was found but the copy could not be written: ' + (err.message || 'unknown error');
      toast(r.error, 'bad');
    }
    mount(currentRoute, $('#app'));
  }

  /* ============================================================
     Mount
     ============================================================ */
  const VIEWS = ['filetools'];
  const handles = (view) => VIEWS.includes(view);

  function mount(route, app) {
    currentRoute = route;
    if (route.sub && TABS.some((t) => t[0] === route.sub)) ui.tab = route.sub;
    app.innerHTML = view();
    document.body.dataset.view = 'filetools';
    $$('#mainNav a').forEach((a) => a.classList.remove('active'));
    bindDrops();
    window.scrollTo(0, 0);
  }

  function bindDrops() {
    $$('[data-ft-drop]').forEach((zone) => {
      const input = zone.querySelector('input[type="file"]');
      if (!input) return;
      ['dragenter', 'dragover'].forEach((ev) => zone.addEventListener(ev, (e) => {
        e.preventDefault();
        zone.classList.add('over');
      }));
      ['dragleave', 'dragend'].forEach((ev) => zone.addEventListener(ev, () => zone.classList.remove('over')));
      zone.addEventListener('drop', (e) => {
        e.preventDefault();
        zone.classList.remove('over');
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) handleFile(input.id, file);
      });
    });
  }

  /* ============================================================
     Loading
     ============================================================ */
  function tooBig(file) {
    if (file.size <= MAX_BYTES) return false;
    toast(`${file.name} is ${fmtBytes(file.size)} — the limit is ${fmtBytes(MAX_BYTES)}.`, 'bad');
    return true;
  }

  function handleFile(inputId, file) {
    if (!file || tooBig(file)) return;
    if (inputId === 'ftPdfFile') loadPdf(file, '');
    else if (inputId === 'ftPngFile') loadPng(file);
    else if (inputId === 'ftProtectFile') loadProtect(file);
    else if (inputId === 'ftUnlockFile') loadUnlock(file);
    else if (inputId === 'ftCloneFile') loadClone(file);
    else if (inputId === 'ftRecoverFile') loadRecover(file);
  }

  async function bytesOf(file) {
    return new Uint8Array(await file.arrayBuffer());
  }

  async function loadPdf(file, password) {
    ui.pdf = Object.assign(blankPdf(), { name: file.name, size: file.size, busy: true, password });
    mount(currentRoute, $('#app'));
    let bytes = null;
    try {
      bytes = await bytesOf(file);
      const info = await E.readPdf(bytes, password);
      ui.pdf = {
        name: file.name, size: bytes.length, bytes, info,
        password,
        keepPassword: info.encrypted,
        bumpModified: true,
        meta: Object.assign({}, info.meta, {
          modified: info.meta.modified || E.dateInput(new Date()),
        }),
        locked: false, busy: false, error: '',
      };
      mount(currentRoute, $('#app'));
    } catch (err) {
      if (err.code === 'password' && bytes) {
        ui.pdf = Object.assign(blankPdf(), {
          name: file.name, size: file.size, bytes, locked: true, password, busy: false, error: '',
        });
        mount(currentRoute, $('#app'));
        return;
      }
      ui.pdf = Object.assign(blankPdf(), { error: err.message || 'That PDF could not be read.' });
      mount(currentRoute, $('#app'));
      toast(err.message || 'That PDF could not be read.', 'bad');
    }
  }

  async function openLockedPdf() {
    const st = ui.pdf;
    if (!st.bytes) return;
    if (!st.password) { toast('Enter the password first.', 'bad'); return; }
    st.busy = true;
    mount(currentRoute, $('#app'));
    try {
      const info = await E.readPdf(st.bytes, st.password);
      ui.pdf = {
        name: st.name, size: st.size, bytes: st.bytes, info,
        password: st.password,
        keepPassword: true,
        bumpModified: true,
        meta: Object.assign({}, info.meta, { modified: info.meta.modified || E.dateInput(new Date()) }),
        locked: false, busy: false, error: '',
      };
    } catch (err) {
      ui.pdf = Object.assign({}, st, { busy: false, error: err.code === 'password' ? 'That password did not open the file.' : (err.message || 'Could not open the PDF.') });
    }
    mount(currentRoute, $('#app'));
  }

  async function loadPng(file) {
    ui.png = Object.assign(blankPng(), { name: file.name, size: file.size, busy: true });
    mount(currentRoute, $('#app'));
    try {
      const bytes = await bytesOf(file);
      const info = await E.readPng(bytes);
      const fields = {};
      const textKeys = new Map();
      PNG_FIELDS.forEach(([key, label]) => { textKeys.set(label.toLowerCase(), key); });
      const custom = [];
      info.texts.forEach((t) => {
        const key = textKeys.get(String(t.key).toLowerCase());
        if (key && fields[key] == null) fields[key] = t.value;
        else custom.push({ id: uidKey(), key: t.key, value: t.value });
      });
      ui.png = {
        name: file.name, size: bytes.length, bytes, info, fields, custom,
        stripAll: false, busy: false, error: '',
      };
      mount(currentRoute, $('#app'));
    } catch (err) {
      ui.png = Object.assign(blankPng(), { error: err.message || 'That PNG could not be read.' });
      mount(currentRoute, $('#app'));
      toast(err.message || 'That PNG could not be read.', 'bad');
    }
  }

  async function loadProtect(file) {
    ui.protect = Object.assign(blankProtect(), { name: file.name, size: file.size, busy: true, password: '', confirm: '' });
    mount(currentRoute, $('#app'));
    try {
      const bytes = await bytesOf(file);
      let info;
      try {
        info = await E.readPdf(bytes);
      } catch (err) {
        if (err.code !== 'password') throw err;
        ui.protect = Object.assign(blankProtect(), {
          name: file.name, size: bytes.length, bytes, error: 'This PDF already has a password. Open it in the panel below to remove that password, or choose the unprotected original.',
        });
        mount(currentRoute, $('#app'));
        return;
      }
      ui.protect = Object.assign(blankProtect(), {
        name: file.name, size: bytes.length, bytes, info, password: '', confirm: '', error: '',
      });
      mount(currentRoute, $('#app'));
    } catch (err) {
      ui.protect = Object.assign(blankProtect(), { error: err.message || 'That PDF could not be read.' });
      mount(currentRoute, $('#app'));
      toast(err.message || 'That PDF could not be read.', 'bad');
    }
  }

  async function loadUnlock(file) {
    ui.unlock = { name: file.name, size: file.size, bytes: null, password: '', busy: true, error: '' };
    mount(currentRoute, $('#app'));
    try {
      ui.unlock = { name: file.name, size: file.size, bytes: await bytesOf(file), password: '', busy: false, error: '' };
    } catch (err) {
      ui.unlock = { name: '', size: 0, bytes: null, password: '', busy: false, error: err.message || 'That file could not be read.' };
    }
    mount(currentRoute, $('#app'));
  }

  async function loadClone(file) {
    ui.clone = Object.assign(blankClone(), { name: file.name, size: file.size, busy: true });
    mount(currentRoute, $('#app'));
    try {
      const bytes = await bytesOf(file);
      let info;
      try {
        info = await E.readPdf(bytes);
      } catch (err) {
        if (err.code === 'password') {
          ui.clone = Object.assign(blankClone(), {
            name: file.name, size: bytes.length, bytes, locked: true,
          });
          mount(currentRoute, $('#app'));
          toast('That source PDF needs its password before the metadata can be read.');
          return;
        }
        throw err;
      }
      ui.clone = Object.assign(blankClone(), {
        name: file.name, size: bytes.length, bytes, meta: info.meta, error: '',
      });
      mount(currentRoute, $('#app'));
      toast('Source metadata read. Choose the fields to copy.');
    } catch (err) {
      ui.clone = Object.assign(blankClone(), { error: err.message || 'That source PDF could not be read.' });
      mount(currentRoute, $('#app'));
      toast(ui.clone.error, 'bad');
    }
  }

  async function openLockedClone() {
    const c = ui.clone;
    if (!c.bytes || !c.locked) return;
    if (!c.password) { toast('Enter the source password first.', 'bad'); return; }
    c.unlocking = true;
    c.error = '';
    mount(currentRoute, $('#app'));
    try {
      const info = await E.readPdf(c.bytes, c.password);
      ui.clone = Object.assign(blankClone(), {
        name: c.name, size: c.size, bytes: c.bytes, meta: info.meta,
        password: c.password, locked: false, error: '',
      });
      mount(currentRoute, $('#app'));
      toast('Source metadata read. Choose the fields to copy.');
    } catch (err) {
      ui.clone = Object.assign({}, c, {
        unlocking: false,
        error: err.code === 'password'
          ? 'That password did not open the source PDF.'
          : (err.message || 'That source PDF could not be read.'),
      });
      mount(currentRoute, $('#app'));
      toast(ui.clone.error, 'bad');
    }
  }

  async function loadRecover(file) {
    ui.recover = Object.assign(blankRecover(), { name: file.name, size: file.size, busy: true });
    mount(currentRoute, $('#app'));
    try {
      const bytes = await bytesOf(file);
      const encrypted = await E.isPdfEncrypted(bytes);
      ui.recover = Object.assign(blankRecover(), {
        name: file.name, size: bytes.length, bytes, encrypted, error: '',
      });
      mount(currentRoute, $('#app'));
      if (!encrypted) toast('That PDF is not encrypted — there is no password to recover.');
    } catch (err) {
      ui.recover = Object.assign(blankRecover(), { error: err.message || 'That PDF could not be read.' });
      mount(currentRoute, $('#app'));
      toast(ui.recover.error, 'bad');
    }
  }

  const uidKey = () => `fk_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  /* ============================================================
     Downloads
     ============================================================ */
  function pdfBytesForDownload(st) {
    const opts = {
      password: st.info.encrypted ? st.password : null,
      bumpModified: st.bumpModified,
    };
    if (st.info.encrypted && st.keepPassword) {
      opts.encrypt = { userPassword: st.password, ownerPassword: st.password };
    }
    return E.writePdf(st.bytes, st.meta, opts);
  }

  function cloneFields() {
    const c = ui.clone;
    if (!c.bytes || !c.meta) return [];
    return PDF_FIELDS.filter((key) => c.picked[key] && String(c.meta[key] || '').trim() !== '');
  }

  function applyClone() {
    const fields = cloneFields();
    if (!fields.length || !ui.pdf.meta) return 0;
    fields.forEach((key) => { ui.pdf.meta[key] = ui.clone.meta[key]; });
    return fields.length;
  }

  function cloneIntoFields() {
    const count = applyClone();
    mount(currentRoute, $('#app'));
    if (count) toast(`${count} metadata field${count === 1 ? '' : 's'} copied from ${ui.clone.name}.`);
  }

  async function cloneAndDownload() {
    const count = applyClone();
    if (!count) { toast('Tick at least one metadata field to copy.', 'bad'); return; }
    await downloadPdf();
    if (!ui.pdf.error) toast(`Copied ${count} field${count === 1 ? '' : 's'} and downloaded the output PDF.`);
  }

  async function downloadPdf() {
    const st = ui.pdf;
    if (!st.bytes || st.busy) return;
    st.busy = true;
    mount(currentRoute, $('#app'));
    try {
      const bytes = await pdfBytesForDownload(st);
      downloadBlob(new Blob([bytes], { type: 'application/pdf' }), rename(st.name, '-metadata.pdf'));
      toast('Metadata written — the new PDF has been downloaded.');
      st.busy = false;
    } catch (err) {
      st.busy = false;
      st.error = err.message || 'Could not write the PDF.';
      toast(st.error, 'bad');
    }
    mount(currentRoute, $('#app'));
  }

  async function downloadPng() {
    const st = ui.png;
    if (!st.bytes || st.busy) return;
    const entries = [];
    PNG_FIELDS.forEach(([key, label]) => {
      const value = String(st.fields[key] || '').trim();
      if (value) entries.push({ key: label, value });
    });
    st.custom.forEach((r) => {
      const value = String(r.value || '').trim();
      if (value) entries.push({ key: r.key || 'Comment', value });
    });

    st.busy = true;
    mount(currentRoute, $('#app'));
    try {
      const bytes = await E.writePng(st.bytes, entries, { stripAll: st.stripAll });
      downloadBlob(new Blob([bytes], { type: 'image/png' }), rename(st.name, '-metadata.png'));
      toast('PNG text chunks written — the image itself is unchanged.');
      st.busy = false;
    } catch (err) {
      st.busy = false;
      st.error = err.message || 'Could not write the PNG.';
      toast(st.error, 'bad');
    }
    mount(currentRoute, $('#app'));
  }

  async function runProtect() {
    const st = ui.protect;
    if (!st.bytes || !st.info || st.busy) return;
    if (!st.password && !st.owner) {
      st.error = 'Set an open password, an owner password, or both.';
      mount(currentRoute, $('#app'));
      return;
    }
    if (st.password && st.password !== st.confirm) {
      st.error = 'The two passwords do not match.';
      mount(currentRoute, $('#app'));
      return;
    }
    if (st.password && st.password.length < 6) {
      toast('A short password is easy to guess — consider six characters or more.');
    }

    st.busy = true;
    st.error = '';
    mount(currentRoute, $('#app'));
    try {
      const bytes = await E.protectPdf(st.bytes, {
        userPassword: st.password,
        ownerPassword: st.owner || st.password,
        algorithm: st.algorithm,
        permissions: E.permissionsFrom(st.perms),
      });
      downloadBlob(new Blob([bytes], { type: 'application/pdf' }), rename(st.name, '-protected.pdf'));
      toast(`Protected with ${st.algorithm}. Keep the password somewhere safe — it cannot be recovered.`);
      st.busy = false;
    } catch (err) {
      st.busy = false;
      st.error = err.message || 'Could not encrypt the PDF.';
      toast(st.error, 'bad');
    }
    mount(currentRoute, $('#app'));
  }

  async function runUnlock() {
    const st = ui.unlock;
    if (!st.bytes || st.busy) return;
    if (!st.password) { toast('Enter the password the file opens with.', 'bad'); return; }
    st.busy = true;
    st.error = '';
    mount(currentRoute, $('#app'));
    try {
      const bytes = await E.unlockPdf(st.bytes, st.password);
      downloadBlob(new Blob([bytes], { type: 'application/pdf' }), rename(st.name, '-unlocked.pdf'));
      toast('Password removed — the download opens without one.');
      st.busy = false;
    } catch (err) {
      st.busy = false;
      st.error = /password/i.test(String(err.message)) ? 'That password did not open the file.' : (err.message || 'Could not remove the password.');
      toast(st.error, 'bad');
    }
    mount(currentRoute, $('#app'));
  }

  /* ============================================================
     Events
     ============================================================ */
  function onClick(e) {
    const tab = e.target.closest('[data-ft-tab]');
    if (tab) {
      const id = tab.dataset.ftTab;
      location.hash = '#/filetools/' + id;
      return;
    }

    const btn = e.target.closest('[data-ft-action]');
    if (!btn) return;
    const action = btn.dataset.ftAction;

    switch (action) {
      case 'pdf-reset': ui.pdf = blankPdf(); mount(currentRoute, $('#app')); return;
      case 'pdf-open': openLockedPdf(); return;
      case 'pdf-download': downloadPdf(); return;
      case 'clone-reset':
      case 'clone-replace': ui.clone = blankClone(); mount(currentRoute, $('#app')); return;
      case 'clone-open': openLockedClone(); return;
      case 'clone-apply': cloneIntoFields(); return;
      case 'clone-download': cloneAndDownload(); return;
      case 'recover-reset': {
        if (ui.recover.controller) ui.recover.controller.abort();
        ui.recover = blankRecover();
        mount(currentRoute, $('#app'));
        return;
      }
      case 'recover-run': runRecover(); return;
      case 'recover-stop': {
        if (ui.recover.controller) {
          ui.recover.controller.abort();
          toast('Stopping the search…');
        }
        return;
      }
      case 'recover-copy': {
        const password = ui.recover.found;
        if (!password) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(password)
            .then(() => toast('Password copied to the clipboard.'))
            .catch(() => toast('The browser blocked the clipboard. Select the password and copy it.', 'bad'));
        } else {
          toast('Select the password and copy it.', 'bad');
        }
        return;
      }
      case 'recover-unlock': unlockRecovered(); return;
      case 'pdf-clear': {
        const meta = {};
        PDF_FIELDS.forEach((k) => { meta[k] = ''; });
        ui.pdf.meta = meta;
        mount(currentRoute, $('#app'));
        toast('Every metadata field is empty — download to write the cleared copy.');
        return;
      }
      case 'png-reset': ui.png = blankPng(); mount(currentRoute, $('#app')); return;
      case 'png-add': {
        ui.png.custom.push({ id: uidKey(), key: '', value: '' });
        mount(currentRoute, $('#app'));
        return;
      }
      case 'png-del': {
        ui.png.custom = ui.png.custom.filter((r) => r.id !== btn.dataset.row);
        mount(currentRoute, $('#app'));
        return;
      }
      case 'png-download': downloadPng(); return;
      case 'png-clear': {
        ui.png.fields = {};
        ui.png.custom = [];
        ui.png.stripAll = true;
        downloadPng();
        return;
      }
      case 'protect-reset': ui.protect = blankProtect(); mount(currentRoute, $('#app')); return;
      case 'protect-run': runProtect(); return;
      case 'unlock-reset': ui.unlock = { name: '', size: 0, bytes: null, password: '', busy: false, error: '' }; mount(currentRoute, $('#app')); return;
      case 'unlock-run': runUnlock(); return;
      default: return;
    }
  }

  function onInput(e) {
    const el = e.target;
    const spec = el.dataset && el.dataset.ft;
    if (!spec) return;
    const parts = spec.split(':');
    const scope = parts[0];
    const key = parts.slice(1).join(':');

    if (scope === 'pdf') {
      if (!ui.pdf.bytes && !ui.pdf.locked) return;
      if (key === 'password') { ui.pdf.password = el.value; return; }
      if (key === 'keepPassword') { ui.pdf.keepPassword = el.checked; return; }
      if (key === 'bump') { ui.pdf.bumpModified = el.checked; return; }
      if (ui.pdf.meta) ui.pdf.meta[key] = el.value;
      return;
    }

    if (scope === 'png') {
      if (!ui.png.bytes) return;
      if (key === 'stripAll') { ui.png.stripAll = el.checked; return; }
      if (key === 'key' || key === 'value') {
        const row = ui.png.custom.find((r) => r.id === el.dataset.row);
        if (row) row[key] = el.value;
        return;
      }
      ui.png.fields[key] = el.value;
      return;
    }

    if (scope === 'protect') {
      if (key === 'password') { ui.protect.password = el.value; return; }
      if (key === 'confirm') { ui.protect.confirm = el.value; return; }
      if (key === 'owner') { ui.protect.owner = el.value; return; }
      if (key === 'algorithm') {
        ui.protect.algorithm = el.value;
        const hint = $('#ftAlgHint');
        if (hint) hint.textContent = ALGORITHM_HINT[el.value] || '';
        return;
      }
      if (key.startsWith('perm:')) {
        ui.protect.perms[key.slice(5)] = el.checked;
        return;
      }
      return;
    }

    if (scope === 'unlock') {
      if (key === 'password') ui.unlock.password = el.value;
      return;
    }

    if (scope === 'clone') {
      if (key === 'password') { ui.clone.password = el.value; return; }
      if (key.startsWith('pick:')) {
        ui.clone.picked[key.slice(5)] = el.checked;
        mount(currentRoute, $('#app'));
      }
      return;
    }

    if (scope === 'recover') {
      if (key === 'consent') {
        ui.recover.consent = el.checked;
        mount(currentRoute, $('#app'));
        return;
      }
      if (key === 'mode') {
        ui.recover.mode = el.value;
        mount(currentRoute, $('#app'));
        return;
      }
      if (key === 'dictionary') { ui.recover.dictionary = el.value; return; }
      if (key === 'custom') { ui.recover.custom = el.value; return; }
      if (key === 'includePins') {
        ui.recover.includePins = el.checked;
        mount(currentRoute, $('#app'));
        return;
      }
      if (key === 'autoUnlock') { ui.recover.autoUnlock = el.checked; return; }
      if (key === 'pinFrom') { ui.recover.pinFrom = el.value; return; }
      if (key === 'pinTo') { ui.recover.pinTo = el.value; return; }
      if (key === 'pinWidth') { ui.recover.pinWidth = el.value; return; }
      if (key === 'max') { ui.recover.max = el.value; return; }
    }
  }

  function onChange(e) {
    const el = e.target;
    if (el.id === 'ftPdfFile' && el.files && el.files[0]) {
      const file = el.files[0];
      el.value = '';
      loadPdf(file, '');
      return;
    }
    if (el.id === 'ftPngFile' && el.files && el.files[0]) {
      const file = el.files[0];
      el.value = '';
      loadPng(file);
      return;
    }
    if (el.id === 'ftProtectFile' && el.files && el.files[0]) {
      const file = el.files[0];
      el.value = '';
      loadProtect(file);
      return;
    }
    if (el.id === 'ftUnlockFile' && el.files && el.files[0]) {
      const file = el.files[0];
      el.value = '';
      loadUnlock(file);
      return;
    }
    if (el.id === 'ftCloneFile' && el.files && el.files[0]) {
      const file = el.files[0];
      el.value = '';
      loadClone(file);
      return;
    }
    if (el.id === 'ftRecoverFile' && el.files && el.files[0]) {
      const file = el.files[0];
      el.value = '';
      loadRecover(file);
    }
  }

  document.addEventListener('click', onClick);
  document.addEventListener('input', onInput);
  document.addEventListener('change', onChange);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target || !e.target.dataset) return;
    if (e.target.dataset.ft === 'clone:password') {
      e.preventDefault();
      openLockedClone();
    } else if (e.target.dataset.ft === 'pdf:password') {
      e.preventDefault();
      openLockedPdf();
    }
  });

  return { handles, mount };
})();

if (typeof window !== 'undefined') window.FileToolsUI = FileToolsUI;
