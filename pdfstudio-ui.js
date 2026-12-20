/* ============================================================
   QuickDoc tools — PDF studio UI
   A catalogue of PDF tools plus the editor, form builder and
   per-tool workspaces. Files stay in this tab.
   ============================================================ */
'use strict';

const PDFStudioUI = (function () {
  const E = PDFStudioEngine;
  const esc = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const ic = (name) => (typeof icon === 'function' ? icon(name) : '');
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const MAX_BYTES = 120 * 1024 * 1024;

  const TOOLS = {
    editor: {
      label: 'PDF Editor', icon: 'pen', groups: ['most', 'edit'], multi: false,
      copy: 'Add text, images, signatures and notes, then download a flat PDF.',
    },
    compress: {
      label: 'Compress', icon: 'layers', groups: ['most'],
      copy: 'Shrink a PDF for email or the web, without sending it anywhere.',
    },
    targetcompress: {
      label: 'Fit To Size', icon: 'download', groups: ['most', 'organise'],
      copy: 'Enter an exact limit such as 2 MB or 500 KB. Pages shrink until the PDF fits.',
    },
    redact: {
      label: 'Real Redactor', icon: 'shield', groups: ['most', 'edit'],
      copy: 'Permanently black out numbers or words. Pages become flat images, so hidden text cannot be copied.',
    },
    cleanpages: {
      label: 'Blank & Duplicate', icon: 'filter', groups: ['most', 'organise'],
      copy: 'Find blank backsides and repeated pages, then remove them in one pass.',
    },
    stamp: {
      label: 'Page Stamp', icon: 'stamp', groups: ['edit', 'organise'],
      copy: 'Add Page X of Y footers, headers or a CONFIDENTIAL watermark to every page.',
    },
    delete: {
      label: 'Delete Pages', icon: 'trash', groups: ['most'],
      copy: 'Remove the pages you do not need and keep the rest.',
    },
    merge: {
      label: 'Merge', icon: 'docs', groups: ['most', 'merge'], multi: true,
      copy: 'Combine several PDFs into one, in the order you choose.',
    },
    split: {
      label: 'Split', icon: 'grid2', groups: ['most'],
      copy: 'Split pages into separate documents by range.',
    },
    crop: {
      label: 'Crop', icon: 'filter', groups: ['most', 'organise'],
      copy: 'Trim white margins and change the visible page area.',
    },
    fillsign: {
      label: 'Add Signature', icon: 'signature', groups: ['most', 'edit'],
      copy: 'Type on the page, add a signature, date or note, then download the PDF.',
    },
    toword: {
      label: 'PDF To Word', icon: 'doc', groups: ['most', 'convert'],
      copy: 'Turn the text of a PDF into an editable Word document.',
    },
    extract: {
      label: 'Extract Pages', icon: 'pdf', groups: ['most', 'split'],
      copy: 'Keep only the pages you want in a new PDF.',
    },
    alternate: {
      label: 'Alternate & Mix', icon: 'swap', groups: ['merge'], multi: true,
      copy: 'Interleave pages from two or more PDFs.',
    },
    organize: {
      label: 'Organize', icon: 'grid2', groups: ['merge', 'organise'],
      copy: 'Reorder and rotate pages without touching the content.',
    },
    'split-pages': {
      label: 'Split By Pages', icon: 'docs', groups: ['split'],
      copy: 'One document per comma group, e.g. 1-3, 4-6, 7-.',
    },
    'split-bookmarks': {
      label: 'Split By Bookmarks', icon: 'award', groups: ['split'],
      copy: 'Follow the PDF outline and make one document per chapter.',
    },
    'split-half': {
      label: 'Split In Half', icon: 'layers', groups: ['split'],
      copy: 'Turn two-up scans and A3 sheets into separate A4 pages.',
    },
    'split-size': {
      label: 'Split By Size', icon: 'minus', groups: ['split'],
      copy: 'Break a large PDF into parts under a size you choose.',
    },
    'split-text': {
      label: 'Split By Text', icon: 'search', groups: ['split'],
      copy: 'Start a new document wherever a marker text appears.',
    },
    forms: {
      label: 'Create Forms', icon: 'sliders', groups: ['edit'],
      copy: 'Place text fields, checkboxes and dropdowns on any page.',
    },
    toimages: {
      label: 'PDF To Images', icon: 'image', groups: ['convert'],
      copy: 'Render every page as a JPG or PNG.',
    },
    rotate: {
      label: 'Rotate', icon: 'swap', groups: ['organise'],
      copy: 'Turn pages or the whole document upright.',
    },
    a11y: {
      label: 'Accessible PDF', icon: 'shield', groups: ['secure', 'edit'],
      copy: 'Add a clear title, document language, author and display settings for screen readers.',
    },
    pdfa: {
      label: 'Archive PDF', icon: 'award', groups: ['secure'],
      copy: 'Add archive metadata, an embedded colour profile and PDF/A-style XMP without a server.',
    },
    evidence: {
      label: 'Evidence Packet', icon: 'fingerprint', groups: ['secure'], multi: true,
      copy: 'Bundle PDFs with a SHA-256 checksum file and a manifest that proves what was collected.',
    },
    clausediff: {
      label: 'Clause Diff', icon: 'search', groups: ['secure'], multi: true,
      copy: 'Compare two PDFs clause by clause and download a colour-marked visual difference report.',
    },
  };

  const GROUPS = [
    ['most', 'Most popular'],
    ['merge', 'Merge'],
    ['split', 'Split'],
    ['edit', 'Edit & sign'],
    ['convert', 'Convert'],
    ['organise', 'Organise'],
    ['secure', 'Access & archive'],
  ];

  const ui = {
    tool: '',
    files: [],
    options: {},
    results: [],
    error: '',
    busy: false,
    pending: null,
    editor: null,
    forms: null,
    preview: null,
    picked: new Set(),
    pickedLast: -1,
  };

  const isEditorTool = (id) => id === 'editor' || id === 'fillsign';
  const baseName = (name) => String(name || 'document').replace(/\.pdf$/i, '').replace(/[^\w .-]/g, '').trim() || 'document';
  const fmtBytes = (n) => {
    const v = Number(n) || 0;
    if (v < 1024) return `${v} B`;
    if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`;
    return `${(v / 1024 / 1024).toFixed(2)} MB`;
  };
  const say = (message, kind) => { if (typeof toast === 'function') toast(message, kind); };

  /* recent PDFs stay in this browser so any tool can reopen them */
  const RECENT_KEY = 'qd_pdf_recent_v1';
  const RECENT_MAX = 4;
  const RECENT_MAX_BYTES = 1.2 * 1024 * 1024;
  const toB64 = (bytes) => {
    let bin = '';
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    return btoa(bin);
  };
  const fromB64 = (text) => {
    const bin = atob(text);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };
  function loadRecent() {
    try {
      const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(list) ? list.filter((f) => f && f.name && f.data) : [];
    } catch (err) { return []; }
  }
  function saveRecent(name, size, bytes) {
    if (!bytes || bytes.length > RECENT_MAX_BYTES) return;
    try {
      const list = loadRecent().filter((f) => !(f.name === name && f.size === size));
      list.unshift({ name, size, at: Date.now(), data: toB64(bytes) });
      localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX)));
    } catch (err) { /* storage full or blocked — recent files are optional */ }
  }
  function dropRecent(name) {
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(loadRecent().filter((f) => f.name !== name)));
    } catch (err) { /* ignore */ }
  }
  function timeAgoShort(at) {
    const diff = Math.max(0, Date.now() - Number(at || 0));
    const mins = Math.round(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins} min ago`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `${hours} h ago`;
    return `${Math.round(hours / 24)} d ago`;
  }
  function openRecent(index) {
    const list = loadRecent();
    const file = list[index];
    if (!file) return;
    try {
      const bytes = fromB64(file.data);
      addBytes({ name: file.name, size: bytes.length, bytes });
    } catch (err) { say('That recent file could not be opened. Choose it again.', 'bad'); }
  }

  function download(name, data, mime) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function clearPicked() {
    ui.picked = new Set();
    ui.pickedLast = -1;
  }

  function resetToolState(tool) {
    ui.tool = tool;
    ui.files = [];
    ui.results = [];
    ui.error = '';
    ui.busy = false;
    ui.editor = null;
    ui.forms = null;
    ui.preview = blankPreview();
    ui.picked = new Set();
    ui.pickedLast = -1;
    ui.options = defaultsFor(tool);
  }

  function defaultsFor(tool) {
    if (tool === 'compress') return { mode: 'raster', dpi: '150', quality: '0.72' };
    if (tool === 'organize') return { order: '', rotate: '0' };
    if (tool === 'rotate') return { pages: '', rotate: '90' };
    if (tool === 'crop') return { left: '0', right: '0', top: '0', bottom: '0' };
    if (tool === 'split-size') return { mb: '5' };
    if (tool === 'split-text') return { marker: '', mode: 'marker' };
    if (tool === 'toimages') return { format: 'jpeg', scale: '1.6' };
    if (tool === 'targetcompress') return { kb: '2048' };
    if (tool === 'redact') return { terms: '', dpi: '150' };
    if (tool === 'stamp') return { text: 'CONFIDENTIAL', placement: 'center', pageNumber: 'yes', pages: '', size: '12', color: '#111111', opacity: '0.85' };
    if (tool === 'cleanpages') return {};
    if (tool === 'a11y') return { title: '', language: 'en', author: '', subject: '' };
    if (tool === 'pdfa') return { title: '', language: 'en', author: '', subject: '' };
    if (tool === 'evidence' || tool === 'clausediff') return {};
    return { pages: '', groups: '' };
  }

  /* ============================================================
     Catalogue
     ============================================================ */
  function viewHome() {
    return `
    <div class="page wide pd-page">
      <header class="page-head">
        <div>
          <p class="kicker">PDF studio</p>
          <h1>Every PDF job in one place.</h1>
          <p class="lede">Edit, merge, split, crop, compress, sign and convert. Pick a tool, drop a file, and the result comes straight back — nothing is uploaded.</p>
        </div>
        <div class="page-actions">
          <a class="btn ghost" href="#/documents">Library</a>
          <a class="btn ghost" href="#/filetools">File tools</a>
        </div>
      </header>

      <div class="pd-start pd-home-start">
        <label class="pd-drop" data-pd-drop="home">
          <input type="file" id="pdHomeFile" accept="application/pdf,.pdf" multiple hidden />
          <span class="pd-drop-badge">${ic('upload')}</span>
          <b>Drop a PDF here</b>
          <small>or click to choose · opens straight in the editor</small>
          <span class="pd-drop-hint">Pick any tool below, or edit the pages directly with text, notes and signatures.</span>
        </label>
        ${recentHtml()}
      </div>

      <div class="pd-catalog">
        ${GROUPS.map(([id, label]) => {
          const tools = Object.entries(TOOLS).filter(([, tool]) => tool.groups.includes(id));
          if (!tools.length) return '';
          return `<section class="pd-group">
            <h2 class="pd-group-label">${esc(label)}</h2>
            <div class="pd-tools-grid">
              ${tools.map(([toolId, tool], index) => `
                <a class="pd-tool svc-card tone-${index % 4}" href="#/pdftools/${toolId}">
                  ${cardArt(ic(tool.icon), index % 4)}
                  <span class="svc-body">
                    <b class="svc-title">${esc(tool.label)}</b>
                    <p>${esc(tool.copy)}</p>
                  </span>
                </a>`).join('')}
            </div>
          </section>`;
        }).join('')}
      </div>

      <p class="pd-privacy">${ic('shield')} Files are opened and changed in this browser tab. Nothing is uploaded, and closing the tab clears them.</p>
    </div>`;
  }

  /* the service-card art block: glowing icon plate over a soft gradient */
  function cardArt(svg, tone) {
    return `<span class="svc-art tone-${tone || 0}" aria-hidden="true"><span class="svc-art-frame">${svg}</span></span>`;
  }

  function recentHtml() {
    const list = loadRecent();
    if (!list.length) return '';
    return `<section class="pd-recent" aria-label="Recent PDF files">
      <div class="pd-recent-head"><h3>${ic('clock')} Recent files</h3><small>Saved in this browser only</small></div>
      <div class="pd-recent-list">
        ${list.map((file, index) => `
          <button class="pd-recent-item" type="button" data-pd-recent="${index}">
            <span class="pd-file-ico">${ic('pdf')}</span>
            <span class="pd-file-copy"><b>${esc(file.name)}</b><small>${fmtBytes(file.size)} · ${timeAgoShort(file.at)}</small></span>
            <span class="pd-recent-go">Open →</span>
          </button>`).join('')}
      </div>
    </section>`;
  }

  /* ============================================================
     Workbench
     ============================================================ */
  function dropzone(multi, compact) {
    const tool = TOOLS[ui.tool] || TOOLS.editor;
    return `<label class="pd-drop${compact ? ' pd-drop-compact' : ''}" data-pd-drop>
      <input type="file" id="pdFile" accept="application/pdf,.pdf" ${multi ? 'multiple' : ''} hidden />
      <span class="pd-drop-badge">${ic('upload')}</span>
      <b>${multi && ui.files.length ? 'Add another PDF' : 'Drop a PDF here'}</b>
      <small>${compact ? 'or click to choose · replaces the open file' : `or click to choose · up to 120 MB${multi ? ' each' : ''}`}</small>
      ${compact ? '' : `<span class="pd-drop-hint">${esc(tool.copy)}</span>`}
    </label>`;
  }

  function fileList() {
    if (!ui.files.length) return '';
    const multi = !!TOOLS[ui.tool].multi;
    return `<div class="pd-files">
      ${ui.files.map((file, index) => `
        <div class="pd-file">
          <span class="pd-file-ico">${ic('pdf')}</span>
          <span class="pd-file-copy"><b>${esc(file.name)}</b><small>${fmtBytes(file.size)}</small></span>
          ${multi ? `<span class="pd-file-move">
            <button class="icon-btn" type="button" data-pd-action="move-up" data-index="${index}" title="Move up" ${index === 0 ? 'disabled' : ''}>↑</button>
            <button class="icon-btn" type="button" data-pd-action="move-down" data-index="${index}" title="Move down" ${index === ui.files.length - 1 ? 'disabled' : ''}>↓</button>
          </span>` : ''}
          <button class="icon-btn danger" type="button" data-pd-action="remove-file" data-index="${index}" title="Remove">${ic('close')}</button>
        </div>`).join('')}
    </div>`;
  }

  function optField(label, inner, hint) {
    return `<label class="ifield"><span>${esc(label)}${hint ? `<b>${esc(hint)}</b>` : ''}</span>${inner}</label>`;
  }
  const optText = (key, placeholder, extra) =>
    `<input type="text" data-pd-opt="${key}" value="${esc(ui.options[key] || '')}" placeholder="${esc(placeholder || '')}" ${extra || ''} />`;
  const optNum = (key, min, max, step) =>
    `<input type="number" data-pd-opt="${key}" value="${esc(ui.options[key] || '')}" min="${min}" max="${max}" step="${step}" />`;
  const optSelect = (key, pairs) =>
    `<select data-pd-opt="${key}">${pairs.map(([value, label]) => `<option value="${esc(value)}" ${String(ui.options[key]) === String(value) ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>`;

  function optionsHtml(tool) {
    switch (tool) {
      case 'delete':
        return optField('Pages to delete', optText('pages', 'e.g. 2, 5-7'), 'comma separated');
      case 'extract':
        return optField('Pages to keep', optText('pages', 'e.g. 1, 3-5'), 'leave blank for all');
      case 'split':
      case 'split-pages':
        return optField('Page groups', optText('groups', 'e.g. 1-3, 4-6, 7-'), 'one document per group');
      case 'crop':
        return `<div class="pd-opt-grid">
          ${optField('Left (mm)', optNum('left', 0, 200, 0.5))}
          ${optField('Right (mm)', optNum('right', 0, 200, 0.5))}
          ${optField('Top (mm)', optNum('top', 0, 200, 0.5))}
          ${optField('Bottom (mm)', optNum('bottom', 0, 200, 0.5))}
        </div>`;
      case 'organize':
        return optField('New page order', optText('order', 'e.g. 3, 1, 2'), '1-based, comma separated')
          + optField('Rotate all pages', optSelect('rotate', [['0', 'Do not rotate'], ['90', '90° clockwise'], ['180', '180°'], ['270', '90° anticlockwise']]));
      case 'rotate':
        return optField('Pages', optText('pages', 'blank for every page'), 'comma separated')
          + optField('Turn', optSelect('rotate', [['90', '90° clockwise'], ['180', '180°'], ['270', '90° anticlockwise']]));
      case 'split-size':
        return optField('Target size per file (MB)', optNum('mb', 0.2, 200, 0.5), 'approximate');
      case 'split-text':
        return optField('Marker text', optText('marker', 'e.g. Invoice'), 'case does not matter')
          + optField('Where to split', optSelect('mode', [['marker', 'At every page containing the marker'], ['absent', 'After the marker stops appearing']]));
      case 'compress':
        return optField('Mode', optSelect('mode', [['raster', 'Strong — rebuild pages as high-quality images'], ['cleanup', 'Light — keep the text, rebuild the file']]))
          + `<div class="pd-opt-grid">
            ${optField('Image resolution', optSelect('dpi', [['120', '120 dpi — smallest'], ['150', '150 dpi — balanced'], ['200', '200 dpi — sharper']]))}
            ${optField('Image quality', optSelect('quality', [['0.55', 'Lower'], ['0.72', 'Balanced'], ['0.85', 'High']]))}
          </div>
          <p class="hint">Strong mode rasterises the page, so text is no longer selectable. Light mode keeps text and only rebuilds the file structure.</p>`;
      case 'targetcompress':
        return optField('Target file size (KB)', optNum('kb', 20, 204800, 10), 'e.g. 2048 = 2 MB, 500 = 500 KB')
          + '<p class="hint">Each try lowers image resolution and quality until the rebuilt PDF fits under your limit. Text becomes part of the page image, so it is no longer selectable.</p>';
      case 'redact':
        return optField('Words, numbers or codes to black out', `<textarea data-pd-opt="terms" rows="4" placeholder="e.g. 123456789012\nAccount 987654\n12-34-56">${esc(ui.options.terms || '')}</textarea>`, 'one per line or comma separated')
          + optField('Image quality', optSelect('dpi', [['110', 'Smaller file'], ['150', 'Balanced'], ['200', 'Sharper print']]))
          + '<p class="hint">Every page is rebuilt as a flat image with solid black boxes. Nothing under a box can be selected, copied or searched. Use the download as the final file.</p>';
      case 'stamp':
        return optField('Stamp text', optText('text', 'e.g. CONFIDENTIAL / SELF-ATTESTED'), 'leave blank for page numbers only')
          + optField('Placement', optSelect('placement', [['center', 'Centre watermark (diagonal)'], ['bottom-left', 'Footer left'], ['bottom-center', 'Footer centre'], ['bottom-right', 'Footer right'], ['top-left', 'Header left'], ['top-center', 'Header centre'], ['top-right', 'Header right']]))
          + `<div class="pd-opt-grid">
              ${optField('Page numbers', optSelect('pageNumber', [['yes', 'Add “Page X of Y”'], ['no', 'No page numbers']]))}
              ${optField('Pages', optText('pages', 'blank for every page'))}
            </div>
            <div class="pd-opt-grid">
              ${optField('Text size (pt)', optNum('size', 6, 72, 1))}
              ${optField('Colour', `<input type="color" data-pd-opt="color" value="${esc(ui.options.color || '#111111')}" />`)}
              ${optField('Opacity', optSelect('opacity', [['0.4', 'Light'], ['0.65', 'Medium'], ['0.85', 'Strong']]))}
            </div>`;
      case 'cleanpages':
        return '<p class="hint">The tool renders each page at low resolution and removes near-white pages and pages that repeat an earlier page. It stops with a message if nothing can be removed.</p>';
      case 'a11y':
        return optField('Document title', optText('title', 'e.g. Employment agreement — Asha Rao'))
          + optField('Main language', optSelect('language', [['en', 'English'], ['hi', 'Hindi'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['ar', 'Arabic'], ['zh', 'Chinese'], ['pt', 'Portuguese'], ['ja', 'Japanese']]))
          + optField('Author', optText('author', 'e.g. your organisation or the person named'))
          + optField('Short description', optText('subject', 'e.g. Signed copy for the visa file'))
          + '<p class="hint">The file keeps its pages and text. The tool sets the title, language, author, subject, display-title preference and a marked-content flag. Scans without a text layer still need OCR in Scan & OCR for screen readers.</p>';
      case 'pdfa':
        return optField('Archive title', optText('title', 'e.g. Agreement archive copy'))
          + optField('Main language', optSelect('language', [['en', 'English'], ['hi', 'Hindi'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['ar', 'Arabic'], ['zh', 'Chinese']]))
          + optField('Author', optText('author', 'e.g. your organisation'))
          + optField('Description', optText('subject', 'e.g. Final copy, kept for the record'))
          + '<p class="hint">The tool writes XMP metadata with PDF/A-2B identification and embeds a small RGB output intent. It also removes automatic open actions. Check unusual fonts or transparent artwork in a PDF/A validator before long-term storage.</p>';
      case 'evidence':
        return '<p class="hint">Add every PDF that belongs in the packet. The tool keeps each original unchanged, writes a SHA-256 checksum for each file and builds a manifest in one ZIP. Check the packet with <b>sha256sum -c SHA256SUMS.txt</b>.</p>';
      case 'clausediff':
        return '<p class="hint">Add the old PDF first and the new PDF second. The report puts clauses side by side, marks removed text in red and added text in green, then downloads as a printable HTML file.</p>';
      case 'toimages':
        return `<div class="pd-opt-grid">
          ${optField('Format', optSelect('format', [['jpeg', 'JPG'], ['png', 'PNG']]))}
          ${optField('Resolution', optSelect('scale', [['1.2', 'Screen'], ['1.6', 'Standard'], ['2.4', 'High']]))}
        </div>`;
      default:
        return '';
    }
  }

  function resultHtml() {
    if (!ui.results.length) return '';
    return `<section class="ipanel pd-result">
      <h3>Ready</h3>
      <p class="ihint">${ui.results.length === 1 ? 'Your file is ready to download.' : `${ui.results.length} files are ready.`}</p>
      <div class="pd-result-list">
        ${ui.results.map((result, index) => `
          <div class="pd-result-row">
            <span class="pd-file-ico">${ic(result.ext === 'pdf' ? 'pdf' : ['doc', 'html', 'txt', 'zip'].includes(result.ext) ? 'docs' : 'image')}</span>
            <span class="pd-file-copy"><b>${esc(result.name)}</b><small>${fmtBytes(result.blob.size)}</small></span>
            <button class="btn mini" type="button" data-pd-action="download" data-index="${index}">${ic('download')} Download</button>
          </div>`).join('')}
      </div>
      ${ui.results.length > 1 ? `<button class="btn primary block-btn" type="button" data-pd-action="download-all">Download all ${ui.results.length}</button>` : ''}
      <button class="btn ghost block-btn" type="button" data-pd-action="reset-tool">Start again</button>
    </section>`;
  }

  const SPLIT_TOOLS = ['split', 'split-pages'];

  function focusHtml() {
    return `<div class="pd-focus" id="pdFocus">
      <div class="pd-focus-bar">
        <span class="pd-focus-label" id="pdFocusLabel">Page 1</span>
        <div class="pd-focus-nav">
          <button class="icon-btn" type="button" data-pd-action="focus-prev" title="Previous page" aria-label="Previous page">${ic('chevronLeft')}</button>
          <button class="icon-btn" type="button" data-pd-action="focus-next" title="Next page" aria-label="Next page">${ic('chevronRight')}</button>
        </div>
      </div>
      <div class="pd-focus-stage"><canvas id="pdFocusCanvas" aria-label="Page preview"></canvas></div>
    </div>`;
  }

  function pickToolsHtml(splitMode) {
    return `<div class="pd-preview-tools" role="group" aria-label="Page selection">
      ${splitMode ? '' : ui.tool === 'organize' ? `<button class="btn mini ghost" type="button" data-pd-action="pd-selection-order">Put selected first</button>` : ''}
      <button class="btn mini ghost" type="button" data-pd-action="pd-select-all">Select all</button>
      <button class="btn mini ghost" type="button" data-pd-action="pd-select-clear">Clear</button>
      <span class="pd-pick-count" id="pdPickCount"></span>
    </div>`;
  }

  function viewWork(toolId) {
    const tool = TOOLS[toolId];
    const splitMode = SPLIT_TOOLS.includes(toolId);
    const head = `
      <header class="page-head">
        <div>
          <p class="kicker">PDF studio · ${esc(tool.label)}</p>
          <h1>${esc(tool.label)}</h1>
          <p class="lede">${esc(tool.copy)}</p>
        </div>
        <div class="page-actions">
          <a class="btn ghost" href="#/pdftools">← All PDF tools</a>
        </div>
      </header>`;

    if (!ui.files.length) {
      return `
      <div class="page wide pd-page">
        ${head}
        <div class="pd-start">
          <section class="ipanel pd-start-drop">
            <div class="pd-start-title"><span class="pd-start-ico">${ic(tool.icon)}</span><div><h3>Drop a PDF here</h3><p>${esc(tool.copy)}</p></div></div>
            ${dropzone(!!tool.multi)}
            ${ui.error ? `<p class="pd-error">${esc(ui.error)}</p>` : ''}
          </section>
          ${recentHtml()}
        </div>
      </div>`;
    }

    const picker = splitMode ? `<section class="ipanel pd-pick-panel">
      <div class="pd-pick-head">
        <h3>Select pages for each part</h3>
        <div class="pd-pick-tools">
          <button class="btn mini ghost" type="button" data-pd-action="pd-select-all">Select all</button>
          <button class="btn mini ghost" type="button" data-pd-action="pd-select-clear">Clear</button>
          <span class="pd-pick-count"></span>
        </div>
      </div>
      <div class="pd-pick-grid" id="pdPickGrid"></div>
      <div class="pd-pick-bar">
        <button class="btn mini" type="button" data-pd-action="pd-selection-group">${ic('plus')} Add selected as a group</button>
        <p class="pd-preview-note" id="pdPreviewNote">Rendering the preview…</p>
      </div>
      <div class="pd-pick-options">${optionsHtml(toolId)}</div>
    </section>` : '';

    return `
    <div class="page wide pd-page pd-page-work">
      ${head}
      <div class="pd-workbench${splitMode ? ' is-split' : ''}">
        <div class="pd-work-col">
          ${picker}
          <section class="ipanel pd-file-panel">
            <h3>${splitMode ? 'Your PDF' : 'Drop a PDF here'}</h3>
            ${fileList()}
            ${dropzone(!!tool.multi, true)}
          </section>
          ${splitMode ? `<section class="ipanel">
            <h3>Split pages</h3>
            ${ui.error ? `<p class="pd-error">${esc(ui.error)}</p>` : ''}
            <button class="btn primary block-btn" type="button" data-pd-action="run" ${ui.busy ? 'disabled' : ''}>
              ${ui.busy ? 'Working…' : `${ic('bolt')} ${esc(tool.label)}`}
            </button>
            <p class="hint">Runs in this tab. The file is never uploaded.</p>
          </section>` : `<section class="ipanel">
            <h3>Options</h3>
            ${optionsHtml(toolId)}
            ${ui.error ? `<p class="pd-error">${esc(ui.error)}</p>` : ''}
            <button class="btn primary block-btn" type="button" data-pd-action="run" ${ui.busy ? 'disabled' : ''}>
              ${ui.busy ? 'Working…' : `${ic('bolt')} ${esc(tool.label)}`}
            </button>
            <p class="hint">Runs in this tab. The file is never uploaded.</p>
          </section>`}
          ${resultHtml()}
        </div>

        <section class="ipanel pd-preview-panel">
          <div class="pd-preview-head">
            <div class="pd-preview-title">
              <h3>Preview</h3>
              ${splitMode ? '' : `<p class="pd-preview-note" id="pdPreviewNote">Rendering the preview…</p>`}
            </div>
            ${splitMode ? '' : pickToolsHtml(false)}
          </div>
          ${splitMode ? '' : `<p class="pd-preview-tip">${ui.tool === 'crop' ? 'Shaded margins show what will be trimmed · click a page below to inspect it' : 'Click a page to inspect it · select pages to choose what to keep or remove'}</p>`}
          ${ui.tool === 'crop' ? `<div class="pd-crop-stage" id="pdCropStage" hidden>
            <div class="pd-crop-frame" id="pdCropFrame">
              <canvas id="pdCropCanvas" aria-label="Crop preview"></canvas>
              <div class="pd-crop-shade" aria-hidden="true"></div>
              <span class="pd-crop-ghost" aria-hidden="true">${ic('filter')} Trimmed area</span>
            </div>
            <div class="pd-crop-pages" id="pdCropPages"></div>
          </div>` : ''}
          ${ui.tool === 'crop' ? '' : focusHtml()}
          ${splitMode ? '' : '<div class="pd-preview-grid" id="pdPreviewGrid"></div>'}
        </section>
      </div>
    </div>`;
  }

  /* ============================================================
     Live page preview (every tool, as soon as a file is loaded)
     ============================================================ */
  function blankPreview() {
    return { reader: null, bytes: null, count: 0, pageW: 0, pageH: 0, token: 0, loading: false, error: '', thumbs: [], focus: 1, focusToken: 0, focusCache: new Map(), focusBig: new Map() };
  }

  function thumbHtml(thumb, index) {
    const picked = ui.picked.has(index);
    return `<button type="button" class="pd-pthumb${picked ? ' is-picked' : ''}" data-page="${index + 1}" data-pd-page-select="${index + 1}" role="checkbox" aria-checked="${picked}" title="Page ${index + 1} — click to select">
      <span class="pd-pthumb-sheet">
        <img class="pd-pthumb-canvas" src="${thumb.src}" alt="Page ${index + 1}" />
        <span class="pd-pthumb-crop"></span>
        <span class="pd-pthumb-tick" aria-hidden="true">${ic('check')}</span>
      </span>
      <span class="pd-pthumb-badge">${index + 1}</span>
      <span class="pd-pthumb-part"></span>
      <span class="pd-pthumb-order"></span>
      <span class="pd-pthumb-cap">Page ${index + 1}</span>
    </button>`;
  }

  /* build the thumbnail strip from whatever has been rendered already */
  function drawPreviewGrid() {
    const preview = ui.preview;
    const grid = document.getElementById(SPLIT_TOOLS.includes(ui.tool) ? 'pdPickGrid' : 'pdPreviewGrid');
    if (!grid || !preview) return;
    if (!preview.thumbs.length) {
      grid.innerHTML = preview.error
        ? `<p class="pd-preview-error">${esc(preview.error)}</p>`
        : `<p class="pd-preview-loading">${ic('pdf')} Rendering the preview…</p>`;
      return;
    }
    grid.innerHTML = preview.thumbs.map(thumbHtml).join('')
      + (preview.count > preview.thumbs.length
        ? `<p class="pd-preview-more">Showing the first ${preview.thumbs.length} of ${preview.count} pages. Everything else still applies to the whole file.</p>`
        : '');
    decoratePreview();
  }

  /* the big page on the right: always fits its box, top to bottom */
  let focusPaint = 0;
  async function paintFocusPreview() {
    const preview = ui.preview;
    const canvas = document.getElementById('pdFocusCanvas');
    if (!canvas || !preview || !preview.reader) return;
    const count = preview.count || 1;
    const page = clamp(preview.focus || 1, 1, count);
    preview.focus = page;
    const label = document.getElementById('pdFocusLabel');
    if (label) label.textContent = `Page ${page} of ${count}`;
    const token = ++focusPaint;
    try {
      let entry = preview.focusBig.get(page);
      if (!entry) {
        const { canvas: rendered } = await E.renderPage(preview.reader, page, 1.6);
        if (token !== focusPaint) return;
        entry = { src: rendered.toDataURL('image/png'), w: rendered.width, h: rendered.height };
        rendered.width = 0;
        rendered.height = 0;
        preview.focusBig.set(page, entry);
      }
      if (token !== focusPaint) return;
      await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          if (token !== focusPaint) { resolve(); return; }
          canvas.width = img.width;
          canvas.height = img.height;
          canvas.getContext('2d').drawImage(img, 0, 0);
          resolve();
        };
        img.onerror = reject;
        img.src = entry.src;
      });
    } catch (err) { /* the strip still shows the page */ }
  }

  async function paintPreview() {
    const file = ui.files[0];
    const preview = ui.preview || (ui.preview = blankPreview());
    if (!file) return;

    /* already rendered this file — the grid may just need rebuilding after a re-render */
    if (preview.bytes === file.bytes && preview.thumbs.length) { drawPreviewGrid(); paintCropStage(); paintFocusPreview(); return; }
    if (preview.bytes === file.bytes && preview.loading) return;

    const token = ++preview.token;
    preview.bytes = file.bytes;
    preview.reader = null;
    preview.count = 0;
    preview.thumbs = [];
    preview.focus = 1;
    preview.focusCache = new Map();
    preview.focusBig = new Map();
    preview.loading = true;
    preview.error = '';
    drawPreviewGrid();
    const note = document.getElementById('pdPreviewNote');
    if (note) note.textContent = 'Rendering the preview…';

    try {
      const reader = await E.openReader(file.bytes);
      if (token !== preview.token) return;
      preview.reader = reader;
      preview.count = reader.numPages;
      const first = await reader.getPage(1);
      const view = first.getViewport({ scale: 1 });
      preview.pageW = view.width;
      preview.pageH = view.height;
      paintFocusPreview();
      const shown = Math.min(preview.count, 48);
      const scale = Math.max(0.1, 158 / view.width);
      for (let i = 1; i <= shown; i++) {
        const { canvas } = await E.renderPage(reader, i, scale);
        if (token !== preview.token) return;
        preview.thumbs.push({ src: canvas.toDataURL('image/png'), w: canvas.width, h: canvas.height });
        if (i === 1 || i % 4 === 0) drawPreviewGrid();
      }
      preview.loading = false;
      if (token === preview.token) { drawPreviewGrid(); paintCropStage(); paintFocusPreview(); }
    } catch (err) {
      if (token !== preview.token) return;
      preview.reader = null;
      preview.loading = false;
      preview.error = err.message || 'The preview could not be rendered.';
      drawPreviewGrid();
      if (note) note.textContent = preview.error;
    }
  }

  /* Crop tool: one large page with shaded margins and a page picker strip */
  function cropPageList() {
    const preview = ui.preview || {};
    const count = preview.count || 0;
    if (!count) return '';
    const focus = clamp(preview.focus || 1, 1, count);
    const shown = Math.min(count, 48);
    return `<span class="pd-crop-label">Page ${focus} of ${count}</span>
      <div class="pd-crop-thumbs" role="group" aria-label="Page to inspect for cropping">
        ${Array.from({ length: shown }, (_, i) => {
          const n = i + 1;
          const thumb = preview.thumbs[i];
          return `<button type="button" class="pd-crop-thumb${n === focus ? ' on' : ''}" data-pd-crop-page="${n}" title="Inspect page ${n}" aria-label="Inspect page ${n}">${thumb ? `<img src="${thumb.src}" alt="" />` : '<span></span>'}<b>${n}</b></button>`;
        }).join('')}
      </div>`;
  }

  function cropPct(mm, span) {
    return clamp(((Number(mm) || 0) / (span || 1)) * 100, 0, 46);
  }

  function updateCropVeil() {
    if (ui.tool !== 'crop') return;
    const frame = document.getElementById('pdCropFrame');
    if (!frame) return;
    const opts = ui.options || {};
    const preview = ui.preview || {};
    const wmm = ((preview.pageW || 595) / (72 / 25.4));
    const hmm = ((preview.pageH || 842) / (72 / 25.4));
    frame.style.setProperty('--cl', cropPct(opts.left, wmm) + '%');
    frame.style.setProperty('--cr', cropPct(opts.right, wmm) + '%');
    frame.style.setProperty('--ct', cropPct(opts.top, hmm) + '%');
    frame.style.setProperty('--cb', cropPct(opts.bottom, hmm) + '%');
    const ghost = frame.querySelector('.pd-crop-ghost');
    if (ghost) {
      const on = [opts.left, opts.right, opts.top, opts.bottom].some((v) => Number(v) > 0);
      ghost.style.display = on ? 'inline-flex' : 'none';
    }
  }

  async function paintCropStage() {
    if (ui.tool !== 'crop') return;
    const preview = ui.preview || {};
    const stage = document.getElementById('pdCropStage');
    const canvas = document.getElementById('pdCropCanvas');
    const pages = document.getElementById('pdCropPages');
    if (!stage || !canvas) return;
    if (!ui.files.length || !preview.reader) { stage.hidden = true; return; }
    stage.hidden = false;
    const count = preview.count || 1;
    const focus = clamp(preview.focus || 1, 1, count);
    preview.focus = focus;
    if (pages) pages.innerHTML = cropPageList();
    const token = ++preview.focusToken;
    preview.focusCache = preview.focusCache || new Map();
    try {
      let src = preview.focusCache.get(focus);
      if (!src) {
        const { canvas: rendered } = await E.renderPage(preview.reader, focus, 1.2);
        if (token !== preview.focusToken) return;
        src = rendered.toDataURL('image/png');
        rendered.width = 0;
        rendered.height = 0;
        preview.focusCache.set(focus, src);
      }
      if (token !== preview.focusToken || ui.tool !== 'crop') return;
      if (canvas.dataset.page !== String(focus)) {
        await new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            if (token !== preview.focusToken) { resolve(); return; }
            canvas.width = img.width;
            canvas.height = img.height;
            canvas.getContext('2d').drawImage(img, 0, 0);
            canvas.dataset.page = String(focus);
            resolve();
          };
          img.onerror = reject;
          img.src = src;
        });
      }
      updateCropVeil();
    } catch (err) { /* the thumbnail grid still shows the page */ }
  }

  /* what the current options will do to each page */
  function pagePlan() {
    const preview = ui.preview || {};
    const count = preview.count || 0;
    const tool = ui.tool;
    const opts = ui.options || {};
    const plan = { removed: new Set(), parts: new Map(), order: new Map(), rotate: 0, rotateOnly: null, crop: null, note: '', error: '' };
    if (!count) return plan;
    try {
      if (tool === 'delete') {
        if (String(opts.pages || '').trim()) {
          const pages = E.parsePages(opts.pages, count);
          pages.forEach((i) => plan.removed.add(i));
          plan.note = `${pages.length} of ${count} pages will be removed.`;
        } else {
          plan.note = 'Click pages below to choose the ones to delete.';
        }
      } else if (tool === 'extract') {
        if (String(opts.pages || '').trim()) {
          const pages = E.parsePages(opts.pages, count);
          const keep = new Set(pages);
          for (let i = 0; i < count; i++) if (!keep.has(i)) plan.removed.add(i);
          plan.note = `${pages.length} of ${count} pages kept.`;
        } else {
          plan.note = 'Click pages below to choose the ones to keep. None chosen keeps every page.';
        }
      } else if (tool === 'split' || tool === 'split-pages') {
        if (String(opts.groups || '').trim()) {
          const groups = E.parseGroups(opts.groups, count);
          const assigned = new Set();
          groups.forEach((group, n) => group.forEach((i) => { plan.parts.set(i, n + 1); assigned.add(i); }));
          for (let i = 0; i < count; i++) if (!assigned.has(i)) plan.removed.add(i);
          plan.note = `${groups.length} file${groups.length === 1 ? '' : 's'} will be created.`;
        } else {
          plan.note = 'Select pages below and add them as a group, or type page groups.';
        }
      } else if (tool === 'organize') {
        plan.rotate = Number(opts.rotate) || 0;
        if (String(opts.order || '').trim()) {
          const order = E.parsePages(opts.order, count);
          const seen = new Set();
          order.forEach((i) => { if (!seen.has(i)) { seen.add(i); plan.order.set(i, seen.size); } });
          for (let i = 0; i < count; i++) if (!seen.has(i)) plan.removed.add(i);
          plan.note = `${order.length} pages keep, in the new order.`;
        } else {
          plan.note = 'Select pages below and put them first, or type a new order.';
        }
      } else if (tool === 'rotate') {
        plan.rotate = Number(opts.rotate) || 0;
        if (String(opts.pages || '').trim()) plan.rotateOnly = new Set(E.parsePages(opts.pages, count));
        plan.note = plan.rotateOnly ? `${plan.rotateOnly.size} pages turn ${plan.rotate}°.` : `Every page turns ${plan.rotate}°.`;
      } else if (tool === 'crop') {
        const mmPt = 72 / 25.4;
        const wmm = (preview.pageW || 595) / mmPt;
        const hmm = (preview.pageH || 842) / mmPt;
        plan.crop = {
          left: clamp((Number(opts.left) || 0) / wmm * 100, 0, 60),
          right: clamp((Number(opts.right) || 0) / wmm * 100, 0, 60),
          top: clamp((Number(opts.top) || 0) / hmm * 100, 0, 60),
          bottom: clamp((Number(opts.bottom) || 0) / hmm * 100, 0, 60),
        };
        if (plan.crop.left || plan.crop.right || plan.crop.top || plan.crop.bottom) plan.note = 'The shaded margins will be trimmed away.';
      } else if (tool === 'split-size') {
        plan.note = `Pages are packed into files of about ${opts.mb || 5} MB.`;
      } else if (tool === 'split-text') {
        plan.note = String(opts.marker || '').trim() ? 'Each document starts where the marker appears.' : 'Type the marker text to see the split points.';
      } else if (tool === 'compress') {
        plan.note = opts.mode === 'raster' ? `Pages are rebuilt as images at ${opts.dpi} dpi.` : 'Text is kept; the file is rebuilt.';
      } else if (tool === 'toimages') {
        plan.note = `${count} page${count === 1 ? '' : 's'} become ${opts.format === 'png' ? 'PNG' : 'JPG'} files.`;
      } else if (tool === 'toword') {
        plan.note = 'The text of these pages becomes a Word document.';
      } else if (tool === 'merge' || tool === 'alternate') {
        plan.note = ui.files.length > 1 ? `Pages from all ${ui.files.length} files follow the order above.` : 'Add another PDF to build the mixed result.';
      } else if (tool === 'split-half') {
        plan.note = 'Each page is cut down the middle into two pages.';
      }
    } catch (err) {
      plan.error = err.message || '';
    }
    return plan;
  }

  const PICK_TOOLS = ['delete', 'extract', 'rotate'];

  function pagesToSpec(set) {
    const list = [...set].sort((a, b) => a - b);
    const parts = [];
    let start = null;
    let prev = null;
    list.forEach((n) => {
      if (start === null) { start = prev = n; return; }
      if (n === prev + 1) { prev = n; return; }
      parts.push(start === prev ? String(start) : `${start}-${prev}`);
      start = prev = n;
    });
    if (start !== null) parts.push(start === prev ? String(start) : `${start}-${prev}`);
    return parts.join(', ');
  }

  function syncPickedFromOptions() {
    if (!PICK_TOOLS.includes(ui.tool) || !ui.preview || !ui.preview.count) return;
    const spec = String((ui.options || {}).pages || '').trim();
    if (!spec) { ui.picked = new Set(); return; }
    try {
      ui.picked = new Set(E.parsePages(spec, ui.preview.count));
    } catch (err) { /* an incomplete range while typing keeps the old picks */ }
  }

  function writePickedToOptions() {
    if (!PICK_TOOLS.includes(ui.tool)) return;
    const spec = pagesToSpec(new Set([...ui.picked].map((i) => i + 1)));
    ui.options.pages = spec;
    const input = document.querySelector('[data-pd-opt="pages"]');
    if (input) input.value = spec;
  }

  function updatePickToolbar(count) {
    const total = count || (ui.preview ? ui.preview.count : 0);
    const picked = ui.picked ? ui.picked.size : 0;
    const text = picked ? `${picked} of ${total} page${total === 1 ? '' : 's'} selected` : '';
    $$('.pd-pick-count').forEach((holder) => { holder.textContent = text; });
  }

  function togglePagePick(index, extend) {
    const count = ui.preview ? ui.preview.count : 0;
    if (!count) return;
    const page = clamp(index, 0, count - 1);
    if (extend && ui.pickedLast >= 0 && ui.pickedLast < count) {
      const a = Math.min(ui.pickedLast, page);
      const b = Math.max(ui.pickedLast, page);
      for (let i = a; i <= b; i++) ui.picked.add(i);
    } else if (ui.picked.has(page)) {
      ui.picked.delete(page);
    } else {
      ui.picked.add(page);
    }
    ui.pickedLast = page;
    writePickedToOptions();
    decoratePreview();
  }

  function decoratePreview() {
    const thumbs = $$('.pd-pthumb');
    if (!thumbs.length) return;
    syncPickedFromOptions();
    const plan = pagePlan();
    const structural = ['delete', 'extract', 'split', 'split-pages', 'organize'].includes(ui.tool);
    thumbs.forEach((thumb) => {
      if (ui.preview && ui.preview.focus === Number(thumb.dataset.page)) thumb.classList.add('is-focus');
      else thumb.classList.remove('is-focus');
      const index = Number(thumb.dataset.page) - 1;
      const removed = plan.removed.has(index);
      const picked = ui.picked.has(index);
      thumb.classList.toggle('is-removed', removed);
      thumb.classList.toggle('is-kept', structural && !removed);
      thumb.classList.toggle('is-picked', picked);
      thumb.setAttribute('aria-checked', picked ? 'true' : 'false');
      const part = thumb.querySelector('.pd-pthumb-part');
      if (part) part.textContent = plan.parts.has(index) ? `Part ${plan.parts.get(index)}` : '';
      const order = thumb.querySelector('.pd-pthumb-order');
      if (order) order.textContent = plan.order.has(index) ? `#${plan.order.get(index)}` : '';
      const canvas = thumb.querySelector('.pd-pthumb-canvas');
      const degrees = plan.rotateOnly ? (plan.rotateOnly.has(index) ? plan.rotate : 0) : plan.rotate;
      if (canvas) {
        canvas.style.transform = degrees
          ? `rotate(${degrees}deg) scale(${Math.abs(degrees) % 180 === 90 ? 0.68 : 0.86})`
          : '';
      }
      const crop = thumb.querySelector('.pd-pthumb-crop');
      if (crop) {
        const c = plan.crop;
        const on = c && (c.left || c.right || c.top || c.bottom);
        crop.style.display = on ? 'block' : 'none';
        if (on) {
          crop.style.left = c.left + '%';
          crop.style.right = c.right + '%';
          crop.style.top = c.top + '%';
          crop.style.bottom = c.bottom + '%';
        }
      }
    });
    const note = document.getElementById('pdPreviewNote');
    if (note) note.textContent = plan.error || plan.note || (ui.preview && ui.preview.count ? `${ui.preview.count} page${ui.preview.count === 1 ? '' : 's'} ready. Choose options to preview the change.` : '');
    updatePickToolbar(ui.preview && ui.preview.count);
    updateCropVeil();
  }

  let previewTick = 0;
  function scheduleDecorate() {
    clearTimeout(previewTick);
    previewTick = setTimeout(decoratePreview, 110);
  }

  /* ============================================================
     Editor
     ============================================================ */
  function blankEditor() {
    return {
      bytes: null, name: '', reader: null, pages: 0, page: 1,
      pageW: 0, pageH: 0, items: [], selected: null, selectedText: null, pending: '',
      busy: false, loading: false, error: '', paintToken: 0,
      pageText: {}, textEdits: {}, pageImages: {}, pageSizes: {},
      history: [], future: [], preflight: [], forceSave: false,
      guides: false, propKey: '', textKey: '', replaceTarget: '', pdfImageTarget: '',
      stripThumbs: [], stripBuilt: false, stripToken: 0,
      order: [], crop: { left: 0, right: 0, top: 0, bottom: 0 },
      tab: 'edit', extractRange: '', mergeFiles: [], busyAction: '',
    };
  }

  /* working position (1-based) to original page index (0-based) */
  function editorOrig(ed, pos) {
    if (!ed) return 0;
    const order = ed.order && ed.order.length ? ed.order : null;
    const p = pos == null ? ed.page : pos;
    if (!order) return Math.max(0, p - 1);
    const value = order[clamp(p, 1, order.length) - 1];
    return value == null ? 0 : value;
  }

  function editorCount(ed) {
    return ed && ed.order && ed.order.length ? ed.order.length : (ed ? ed.pages : 0);
  }

  function editorId() {
    return 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  }

  const FONT_STACK = {
    sans: 'Helvetica, Arial, sans-serif',
    serif: 'Times New Roman, Times, serif',
    mono: 'Courier New, Courier, monospace',
  };

  function fontCssFor(st) {
    if (st && st.fontFamily === 'detected' && st.fontCss) return st.fontCss;
    return FONT_STACK[st && st.fontFamily] || FONT_STACK.sans;
  }

  function blockStyle(block) {
    return {
      size: Number(block.size) || 12,
      bold: !!block.bold,
      italic: !!block.italic,
      fontFamily: block.fontFamily || 'sans',
      fontCss: block.fontCss || '',
      color: '#111111',
      align: block.align || 'left',
      indentLeft: 0,
      indentFirst: Number(block.firstIndent) || 0,
      indentRight: 0,
      lineHeight: Math.max(1.02, Number(block.lineHeight) || 1.25),
      wPct: Math.max(2, Number(block.wPct) || 10),
    };
  }

  function blockCss(block, edit, scale) {
    const base = blockStyle(block);
    const st = Object.assign(base, (edit && edit.style) || {});
    const px = (v) => (Number(v) || 0) * scale;
    const sizePx = Math.max(5, st.size * scale);
    return `left:${block.xPct}%;top:${block.yPct}%;width:${Math.max(2, st.wPct)}%;min-height:${Math.max(1, block.hPct)}%;font-size:${sizePx.toFixed(2)}px;line-height:${st.lineHeight};font-family:${fontCssFor(st)};color:${st.color};text-align:${st.align};box-sizing:border-box;padding:0 ${Math.max(0, px(st.indentRight)).toFixed(2)}px 0 ${Math.max(0, px(st.indentLeft)).toFixed(2)}px;text-indent:${px(st.indentFirst).toFixed(2)}px;${st.bold ? 'font-weight:700;' : ''}${st.italic ? 'font-style:italic;' : ''}`;
  }

  function editFor(ed, block) {
    ed.textEdits = ed.textEdits || {};
    let edit = ed.textEdits[block.key];
    if (!edit) {
      edit = { text: block.text, removed: false, style: blockStyle(block) };
      ed.textEdits[block.key] = edit;
    } else if (edit.item) {
      edit = { text: edit.text, removed: false, style: Object.assign(blockStyle(block), edit.style || {}) };
      ed.textEdits[block.key] = edit;
    }
    edit.style = Object.assign(blockStyle(block), edit.style || {});
    if (edit.text == null) edit.text = block.text;
    return edit;
  }

  function isEditDirty(block, edit) {
    if (!edit) return false;
    if (edit.removed) return true;
    if (String(edit.text) !== String(block.text)) return true;
    const base = blockStyle(block);
    const st = Object.assign(base, edit.style || {});
    return Object.keys(base).some((k) => String(st[k]) !== String(base[k]));
  }

  function editorSnapshot(ed) {
    return JSON.stringify({ items: ed.items, textEdits: ed.textEdits, order: ed.order, crop: ed.crop });
  }

  function recordHistory(ed, snap) {
    if (!ed) return;
    ed.history = ed.history || [];
    ed.future = [];
    ed.history.push(snap || editorSnapshot(ed));
    if (ed.history.length > 40) ed.history = ed.history.slice(-40);
    ed.preflight = [];
    ed.forceSave = false;
    ed.propKey = '';
    syncEditorToolbar();
  }

  function editorBlock(ed, key) {
    const list = (ed.pageText && ed.pageText[editorOrig(ed)]) || [];
    return list.find((entry) => entry.key === key) || null;
  }

  function editorOverlayItems(ed) {
    const patches = [];
    Object.keys(ed.pageText || {}).forEach((pageKey) => {
      (ed.pageText[pageKey] || []).forEach((block) => {
        const edit = ed.textEdits && ed.textEdits[block.key];
        if (!isEditDirty(block, edit)) return;
        const st = Object.assign(blockStyle(block), edit.style || {});
        patches.push({
          type: 'patch', page: block.page,
          xPct: block.xPct, yPct: block.yPct,
          coverX: block.xPct, coverY: block.yPct, coverW: block.wPct, coverH: block.hPct,
          wPct: st.wPct, hPct: block.hPct,
          size: st.size, bold: !!st.bold, italic: !!st.italic,
          fontFamily: st.fontFamily === 'detected' ? (block.fontFamily || 'sans') : st.fontFamily,
          lineHeight: st.lineHeight, align: st.align,
          indentLeft: Number(st.indentLeft) || 0, indentFirst: Number(st.indentFirst) || 0, indentRight: Number(st.indentRight) || 0,
          color: st.color || '#111111', coverColor: '#ffffff',
          text: edit.removed ? '' : String(edit.text == null ? '' : edit.text),
        });
      });
    });
    return patches;
  }

  function viewEditor(toolId) {
    const ed = ui.editor;
    const title = TOOLS[toolId].label;
    if (!ed || !ed.bytes) {
      return `
      <div class="page wide pd-page">
        <header class="page-head">
          <div><p class="kicker">PDF studio · ${esc(title)}</p><h1>${esc(title)}</h1>
          <p class="lede">${esc(TOOLS[toolId].copy)}</p></div>
          <div class="page-actions"><a class="btn ghost" href="#/pdftools">← All PDF tools</a></div>
        </header>
        <div class="pd-start">
          <section class="ipanel pd-start-drop">
            <div class="pd-start-title"><span class="pd-start-ico">${ic(TOOLS[toolId].icon)}</span><div><h3>Drop a PDF here</h3><p>${esc(TOOLS[toolId].copy)}</p></div></div>
            ${dropzone(false)}
            ${ui.error ? `<p class="pd-error">${esc(ui.error)}</p>` : ''}
          </section>
          ${recentHtml()}
          <section class="ipanel pd-how"><h3>How it works</h3>
            <ol class="pd-steps">
              <li>Drop a PDF. Every page opens in the centre, ready to edit.</li>
              <li>Click any line of text on the page and type to change it.</li>
              <li>Add a signature, note, text box or image. Drag anything to move it.</li>
              <li>Download writes a flat PDF with your changes.</li>
            </ol>
            <p class="hint">Signing here is a visual signature. For a signature field other people can fill, use Create Forms.</p>
          </section>
        </div>
      </div>`;
    }
    if (ed.loading) {
      return `<div class="page wide pd-page"><div class="pd-loading">${ic('pdf')} Opening the PDF…</div></div>`;
    }
    return `
    <div class="page wide pd-page pd-editor-page">
      <header class="page-head">
        <div><p class="kicker">PDF studio</p><h1>${esc(title)}</h1><p class="lede">${esc(ed.name)} · ${editorCount(ed)} page${editorCount(ed) === 1 ? '' : 's'}</p></div>
        <div class="page-actions">
          <a class="btn ghost" href="#/pdftools">← All PDF tools</a>
          <button class="btn" type="button" data-pd-action="close-doc">Change file</button>
          <button class="btn primary" type="button" data-pd-action="save-editor" ${ed.busy ? 'disabled' : ''}>${ic('download')} ${ed.busy ? 'Saving…' : 'Download PDF'}</button>
        </div>
      </header>

      <div class="pd-editor-bar">
        <div class="pd-editor-tools">
          <button class="btn mini" type="button" data-pd-action="undo" ${ed.history && ed.history.length ? '' : 'disabled'} title="Undo the last edit">↶ Undo</button>
          <button class="btn mini" type="button" data-pd-action="redo" ${ed.future && ed.future.length ? '' : 'disabled'} title="Redo the last edit">↷ Redo</button>
          <span class="pd-tool-sep" aria-hidden="true"></span>
          <button class="btn mini ${ed.pending === 'text' ? 'primary' : ''}" type="button" data-pd-action="add-text">${ic('plus')} Text</button>
          <button class="btn mini ${ed.pending === 'note' ? 'primary' : ''}" type="button" data-pd-action="add-note">${ic('comment')} Note</button>
          <label class="btn mini" for="pdImageInput">${ic('image')} Image</label>
          <input type="file" id="pdImageInput" accept="image/png,image/jpeg" hidden />
          <label class="btn mini" for="pdSignInput">${ic('signature')} Signature</label>
          <input type="file" id="pdSignInput" accept="image/png,image/jpeg" hidden />
          <button class="btn mini ${ed.guides ? 'primary' : ''}" type="button" data-pd-action="toggle-guides" aria-pressed="${ed.guides ? 'true' : 'false'}" title="Show paragraph boxes and margins">${ic('sliders')} Guides</button>
          <span class="pd-editor-tip">${ed.pending === 'text' ? 'Click the page to place the text.' : ed.pending === 'note' ? 'Click the page to drop a note.' : 'Click text to edit it. Drag a page thumbnail to reorder. Open Edit, Pages or Tools on the right to work without closing the preview.'}</span>
        </div>
        <div class="pd-editor-nav">
          <button class="icon-btn" type="button" data-pd-action="prev-page" ${ed.page <= 1 ? 'disabled' : ''} title="Previous page">${ic('chevronLeft')}</button>
          <span>Page ${ed.page} of ${editorCount(ed)}</span>
          <button class="icon-btn" type="button" data-pd-action="next-page" ${ed.page >= editorCount(ed) ? 'disabled' : ''} title="Next page">${ic('chevronRight')}</button>
        </div>
      </div>

      ${ed.error ? `<p class="pd-error">${esc(ed.error)}</p>` : ''}
      ${ed.preflight && ed.preflight.length ? `<div class="pd-preflight" role="alert">
        <b>Check before download</b>
        <ul>${ed.preflight.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>
        <div class="pd-preflight-actions">
          <button class="btn mini" type="button" data-pd-action="dismiss-preflight">Go back and fix</button>
          <button class="btn mini primary" type="button" data-pd-action="save-editor-force" ${ed.busy ? 'disabled' : ''}>Download anyway</button>
        </div>
      </div>` : ''}

      <div class="pd-editor-grid">
        <aside class="pd-editor-rail" aria-label="Page thumbnails">
          <div class="pd-rail-head"><span>Pages</span><b>${editorCount(ed)}</b></div>
          <div class="pd-estrip" id="pdEdStrip"></div>
          <p class="pd-rail-tip">Drag a page to reorder it. Press × on a page to remove it.</p>
        </aside>
        <div class="pd-stage">
          <div class="pd-canvas-wrap${ed.guides ? ' show-guides' : ''}" id="pdCanvasWrap">
            <canvas id="pdCanvas" aria-label="Page preview"></canvas>
            <div class="pd-text-layer" id="pdTextLayer" aria-label="Editable page text"></div>
            <div class="pd-layer" id="pdLayer" data-pd-layer="editor"></div>
            <div class="pd-crop-mask" id="pdCropMask" aria-hidden="true"></div>
          </div>
        </div>
        <aside class="ipanel pd-inspector" id="pdInspector">${editorInspectorHtml(ed)}</aside>
      </div>
    </div>`;
  }

  function markStrip(state, stripId) {
    const strip = document.getElementById(stripId);
    if (!state || !strip) return;
    strip.querySelectorAll('[data-pd-page]').forEach((el) => {
      const on = Number(el.dataset.pdPage) === state.page;
      el.classList.toggle('on', on);
      if (on && el.scrollIntoView) {
        try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (err) { /* older browsers */ }
      }
    });
  }

  function stripHtml(thumbs, activePage, opts) {
    const o = opts || {};
    if (o.order && o.order.length) {
      return o.order.map((orig, pos) => {
        const src = thumbs[orig];
        const active = pos + 1 === activePage;
        return `<button type="button" class="pd-estrip-page${active ? ' on' : ''}" data-pd-page="${pos + 1}" data-pd-drag="${pos}" draggable="true" title="Page ${pos + 1} of ${o.order.length} · drag to reorder">
          <span class="pd-estrip-sheet">${src ? `<img class="pd-estrip-canvas" src="${src}" alt="Page ${pos + 1}" draggable="false" />` : '<span class="pd-estrip-wait">…</span>'}</span>
          <span class="pd-estrip-no">${pos + 1}</span>
          <span class="pd-estrip-del" data-pd-action="ed-delete-pos" data-pos="${pos}" title="Delete this page" role="button">×</span>
        </button>`;
      }).join('');
    }
    return (thumbs || []).map((src, index) => `<button type="button" class="pd-estrip-page${index + 1 === activePage ? ' on' : ''}" data-pd-page="${index + 1}" title="Page ${index + 1}">
      <span class="pd-estrip-sheet"><img class="pd-estrip-canvas" src="${src}" alt="Page ${index + 1}" /></span>
      <span class="pd-estrip-no">${index + 1}</span>
    </button>`).join('');
  }

  function renderEditorStrip(state, stripId) {
    const strip = document.getElementById(stripId);
    if (!strip || !state) return;
    strip.innerHTML = stripHtml(state.stripThumbs, state.page, { order: state.order && state.order.length ? state.order : null });
    markStrip(state, stripId);
  }

  async function paintStrip(state, stripId) {
    const strip = document.getElementById(stripId);
    if (!state || !state.reader || !strip) return;
    if (!Array.isArray(state.stripThumbs)) state.stripThumbs = [];
    const isEditor = state === ui.editor;
    if (state.stripThumbs.length >= Math.min(state.pages, 40)) {
      if (isEditor) renderEditorStrip(state, stripId);
      else { strip.innerHTML = stripHtml(state.stripThumbs, state.page); markStrip(state, stripId); }
      return;
    }
    const token = (state.stripToken || 0) + 1;
    state.stripToken = token;
    strip.innerHTML = '';
    const total = Math.min(state.pages, 40);
    const scale = Math.max(0.08, 110 / (state.pageW || 612));
    for (let i = 1; i <= total; i++) {
      if (isEditor && state.stripThumbs[i - 1]) continue;
      try {
        const { canvas } = await E.renderPage(state.reader, i, scale);
        if (token !== state.stripToken) return;
        if (isEditor) state.stripThumbs[i - 1] = canvas.toDataURL('image/png');
        else state.stripThumbs.push(canvas.toDataURL('image/png'));
        if (isEditor) renderEditorStrip(state, stripId);
        else { strip.innerHTML = stripHtml(state.stripThumbs, state.page); markStrip(state, stripId); }
      } catch (err) { /* a single page failing should not stop the strip */ }
    }
  }

  let drag = null;

  function textItemStyle(item, width, pageW) {
    const scale = width / (pageW || 612);
    const size = Math.max(5, (Number(item.size) || 12) * scale);
    const px = (v) => (Number(v) || 0) * scale;
    return `left:${item.xPct}%;top:${item.yPct}%;width:${Number(item.wPct) || 32}%;font-size:${size.toFixed(2)}px;line-height:${Number(item.lineHeight) || 1.25};font-family:${fontCssFor(item)};color:${item.color || '#111111'};text-align:${item.align || 'left'};box-sizing:border-box;padding-left:${Math.max(0, px(item.indentLeft)).toFixed(2)}px;padding-right:${Math.max(0, px(item.indentRight)).toFixed(2)}px;text-indent:${px(item.indentFirst).toFixed(2)}px;${item.bold ? 'font-weight:700;' : ''}${item.italic ? 'font-style:italic;' : ''}`;
  }

  function itemStyle(item, layerWidth, pageW) {
    if (item.type === 'text') return textItemStyle(item, layerWidth, pageW);
    if (item.type === 'note') {
      const font = Math.max(7, (Number(item.size) || 10) * (layerWidth / (pageW || 612)));
      return `left:${item.xPct}%;top:${item.yPct}%;width:${item.wPct}%;height:${item.hPct}%;font-size:${font}px;background:${item.color || '#fff3b0'}`;
    }
    if (item.type === 'cover') {
      return `left:${item.xPct}%;top:${item.yPct}%;width:${item.wPct}%;height:${item.hPct}%;background:${item.coverColor || '#ffffff'}`;
    }
    return `left:${item.xPct}%;top:${item.yPct}%;width:${item.wPct}%;height:${item.hPct}%`;
  }

  function paintEditorLayer() {
    const ed = ui.editor;
    const layer = document.getElementById('pdLayer');
    if (!ed || !layer) return;
    const width = layer.clientWidth || 612;
    const orig = editorOrig(ed);
    layer.innerHTML = ed.items.filter((item) => item.page === orig).map((item) => {
      const selected = item.id === ed.selected ? ' sel' : '';
      if (item.type === 'text') {
        return `<div class="pd-item pd-item-text${selected}" data-pd-item="${item.id}" style="${itemStyle(item, width, ed.pageW)}">${esc(item.text)}</div>`;
      }
      if (item.type === 'note') {
        return `<div class="pd-item pd-item-note${selected}" data-pd-item="${item.id}" style="${itemStyle(item, width, ed.pageW)}">${esc(item.text)}</div>`;
      }
      if (item.type === 'cover') {
        return `<div class="pd-item pd-item-cover${selected}" data-pd-item="${item.id}" title="Covered image area" style="${itemStyle(item, width, ed.pageW)}"></div>`;
      }
      return `<div class="pd-item pd-item-img${selected}" data-pd-item="${item.id}" style="${itemStyle(item, width, ed.pageW)}"><img src="${esc(item.dataUrl)}" alt="${esc(item.label || 'Image')}" /></div>`;
    }).join('');
  }

  /* every paragraph on the page becomes a live, editable box over the canvas */
  function paintEditorTextLayer() {
    const ed = ui.editor;
    const layer = document.getElementById('pdTextLayer');
    if (!ed || !layer) return;
    const items = (ed.pageText && ed.pageText[editorOrig(ed)]) || [];
    const edits = ed.textEdits || {};
    const wrap = document.getElementById('pdCanvasWrap');
    const pageW = (items[0] && items[0].pageW) || ed.pageW || 612;
    const scale = (layer.clientWidth || (wrap && wrap.clientWidth) || 600) / pageW;
    layer.innerHTML = items.map((item) => {
      const edit = edits[item.key];
      const dirty = isEditDirty(item, edit);
      const style = blockCss(item, edit, scale);
      if (edit && edit.removed) {
        return `<span class="pd-textedit is-removed" data-pd-textedit="${esc(item.key)}" title="Removed paragraph — click to restore" style="${style}">Paragraph removed</span>`;
      }
      const text = edit ? edit.text : item.text;
      return `<span class="pd-textedit${dirty ? ' is-dirty' : ''}" contenteditable="true" spellcheck="false" data-pd-textedit="${esc(item.key)}" data-pd-lines="${item.lines || 1}" title="Click to edit this paragraph" style="${style}">${esc(text)}</span>`;
    }).join('');
  }

  function textPropsHtml(st, attr) {
    const sel = (prop, val, options) => `<select data-${attr}="${prop}">${options.map(([v, l]) => `<option value="${v}" ${String(val) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    const num = (prop, val, min, max, step) => `<input type="number" data-${attr}="${prop}" min="${min}" max="${max}" step="${step}" value="${esc(val)}" />`;
    const fontOpts = [['sans', 'Sans (Helvetica)'], ['serif', 'Serif (Times)'], ['mono', 'Mono (Courier)']];
    if (st.fontCss) fontOpts.unshift(['detected', 'Original PDF font']);
    return `
      ${optField('Font', sel('fontFamily', st.fontFamily, fontOpts))}
      <div class="pd-opt-grid">
        ${optField('Size (pt)', num('size', st.size, 5, 120, 0.5))}
        ${optField('Colour', `<input type="color" data-${attr}="color" value="${esc(st.color || '#111111')}" />`)}
      </div>
      <div class="pd-inline-checks">
        <label class="icheck"><input type="checkbox" data-${attr}="bold" ${st.bold ? 'checked' : ''} /> <span>Bold</span></label>
        <label class="icheck"><input type="checkbox" data-${attr}="italic" ${st.italic ? 'checked' : ''} /> <span>Italic</span></label>
      </div>
      <div class="pd-opt-grid">
        ${optField('Align', sel('align', st.align, [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]))}
        ${optField('Column width %', num('wPct', st.wPct, 4, 100, 0.5))}
      </div>
      <div class="pd-opt-grid pd-opt-grid-3">
        ${optField('Left indent (pt)', num('indentLeft', st.indentLeft, 0, 200, 1))}
        ${optField('First line (pt)', num('indentFirst', st.indentFirst, -100, 200, 1))}
        ${optField('Right indent (pt)', num('indentRight', st.indentRight, 0, 200, 1))}
      </div>
      ${optField('Line spacing', num('lineHeight', st.lineHeight, 1.02, 3, 0.02), 'multiple of font size')}
      <p class="ihint small">A negative first-line indent makes a hanging indent. The export uses this column, these indents and this alignment.</p>`;
  }

  function editorTabsHtml(ed) {
    const tab = ed.tab || 'edit';
    return `<div class="pd-itabs" role="tablist" aria-label="Editor panels">${[['edit', 'Edit'], ['pages', 'Pages'], ['tools', 'Tools']].map(([key, label]) => `<button class="pd-itab${tab === key ? ' on' : ''}" type="button" role="tab" aria-selected="${tab === key ? 'true' : 'false'}" data-pd-action="ed-tab" data-tab="${key}">${label}</button>`).join('')}</div>`;
  }

  function editorPagesHtml(ed) {
    const count = editorCount(ed);
    const cur = ed.page;
    const removed = (ed.pages || 0) - count;
    return `<div class="pd-tabpane">
      <h3>Organise pages <span class="pd-tag">${cur} of ${count}</span></h3>
      <p class="ihint small">Drag page thumbnails on the left to change the order. The preview and every download use the new order.</p>
      <div class="pd-btn-row">
        <button class="btn mini" type="button" data-pd-action="ed-move-page" data-dir="-1" ${cur <= 1 ? 'disabled' : ''}>↑ Move up</button>
        <button class="btn mini" type="button" data-pd-action="ed-move-page" data-dir="1" ${cur >= count ? 'disabled' : ''}>↓ Move down</button>
      </div>
      <div class="pd-btn-row">
        <button class="btn mini danger" type="button" data-pd-action="ed-delete-page" data-pos="${cur - 1}" ${count <= 1 ? 'disabled' : ''}>Remove this page</button>
        ${removed > 0 ? `<button class="btn mini" type="button" data-pd-action="ed-restore-pages">Restore all ${ed.pages} pages</button>` : ''}
      </div>
      <h3>Extract pages</h3>
      <p class="ihint small">Type pages in the current order, for example 1-2, 4. Edits, crop and order stay on the extracted pages.</p>
      ${optField('Pages to extract', `<input type="text" data-ed-fld="extractRange" value="${esc(ed.extractRange || '')}" placeholder="e.g. 1-2, 4" />`)}
      <button class="btn mini primary" type="button" data-pd-action="ed-extract" ${ed.busy ? 'disabled' : ''}>${ic('download')} Extract and download</button>
    </div>`;
  }

  function editorToolsHtml(ed) {
    const crop = ed.crop || {};
    const files = ed.mergeFiles || [];
    const cropInput = (key, label) => optField(label + ' (mm)', `<input type="number" min="0" max="100" step="0.5" data-ed-fld="crop-${key}" value="${esc(crop[key] || 0)}" />`);
    return `<div class="pd-tabpane">
      <h3>Merge files</h3>
      <p class="ihint small">This PDF comes first. Add more PDFs to join after it. They merge with your edits already applied.</p>
      <label class="btn mini" for="pdMergeInput">${ic('plus')} Add PDF files</label>
      <input type="file" id="pdMergeInput" accept="application/pdf,.pdf" multiple hidden />
      ${files.length ? `<div class="pd-merge-list">${files.map((f, i) => `<div class="pd-merge-row"><span>${esc(f.name)}</span><button class="icon-btn" type="button" data-pd-action="ed-merge-remove" data-index="${i}" title="Remove file">×</button></div>`).join('')}</div>` : ''}
      <button class="btn mini primary" type="button" data-pd-action="ed-merge" ${ed.busy ? 'disabled' : ''}>${ic('download')} Merge and download</button>
      <h3>Crop</h3>
      <p class="ihint small">Set margins in millimetres. Dashed guides show the crop on the preview. Crop applies to Save and Extract.</p>
      <div class="pd-opt-grid">${cropInput('left', 'Left')}${cropInput('right', 'Right')}</div>
      <div class="pd-opt-grid">${cropInput('top', 'Top')}${cropInput('bottom', 'Bottom')}</div>
      <button class="btn mini" type="button" data-pd-action="ed-crop-reset">${ic('swap')} Reset crop</button>
    </div>`;
  }

  function savedBrandAssets() {
    try {
      const brand = (typeof ws !== 'undefined' && ws && ws.brand) ? ws.brand : null;
      if (!brand) return [];
      const out = [];
      if (brand.logo) out.push({ key: 'logo', label: 'Brand logo', src: brand.logo, signature: false, x: 8, y: 8 });
      if (brand.signature) out.push({ key: 'signature', label: 'Brand signature', src: brand.signature, signature: true, x: 56, y: 74 });
      if (brand.stamp) out.push({ key: 'brand-stamp', label: 'Brand seal', src: brand.stamp, signature: false, x: 66, y: 74 });
      ((typeof ws !== 'undefined' && ws && ws.stamps) || []).forEach((stamp) => {
        if (!stamp || !stamp.dataUrl) return;
        out.push({
          key: 'stamp:' + stamp.id,
          label: stamp.name || 'Stamp',
          src: stamp.dataUrl,
          signature: stamp.kind === 'signature',
          x: stamp.kind === 'signature' ? 56 : 66,
          y: stamp.kind === 'signature' ? 74 : 72,
        });
      });
      return out;
    } catch (err) {
      return [];
    }
  }

  function addEditorImageData(dataUrl, isSignature, label, xPct, yPct) {
    const ed = ui.editor;
    if (!ed || !dataUrl) return;
    const image = new Image();
    image.onload = () => {
      recordHistory(ed);
      const wPct = isSignature ? 28 : (/logo/i.test(label || '') ? 18 : 24);
      const naturalH = (wPct / 100) * (ed.pageW || 612) * (image.height / image.width);
      const hPct = (naturalH / (ed.pageH || 792)) * 100;
      const item = {
        id: editorId(), type: 'image', page: editorOrig(ed),
        xPct: Number.isFinite(xPct) ? xPct : (isSignature ? 56 : 20),
        yPct: Number.isFinite(yPct) ? yPct : (isSignature ? 72 : 30),
        wPct, hPct: Math.max(2, hPct), dataUrl, label: label || (isSignature ? 'Signature' : 'Image'),
      };
      ed.items.push(item);
      ed.selected = item.id;
      ed.selectedText = null;
      ed.pending = '';
      refresh();
      say(`${item.label} added from your saved assets.`);
    };
    image.onerror = () => { ed.error = 'That saved image could not be read.'; refresh(); };
    image.src = dataUrl;
  }

  function brandAssetsHtml() {
    const assets = savedBrandAssets();
    if (!assets.length) {
      return `<div class="pd-brandassets"><h3>Brand assets</h3>
        <p class="ihint small">No saved logo or signature yet. Add one here, or save it once in Branding so every document and PDF can reuse it.</p>
      </div>`;
    }
    return `<div class="pd-brandassets"><h3>Brand assets <span class="pd-tag">Saved</span></h3>
      <p class="ihint small">Reuse the logo, signature and stamp from your workspace. No need to upload them again.</p>
      <div class="pd-brandassets-grid">
        ${assets.slice(0, 8).map((asset) => `<button class="pd-brandasset" type="button" data-pd-action="insert-brand-asset" data-asset-key="${esc(asset.key)}" title="Place ${esc(asset.label)}">
          <span class="pd-brandasset-thumb"><img src="${esc(asset.src)}" alt="" loading="lazy" /></span>
          <b>${esc(asset.label)}</b>
        </button>`).join('')}
      </div>
    </div>`;
  }

  function editorInspectorHtml(ed) {
    const selected = ed.items.find((item) => item.id === ed.selected) || null;
    const block = ed.selectedText ? editorBlock(ed, ed.selectedText) : null;
    const edit = block ? editFor(ed, block) : null;
    const dirtyBlock = block && isEditDirty(block, edit);
    const orig = editorOrig(ed);
    const imgs = (ed.pageImages && ed.pageImages[orig]) || [];
    const tabs = editorTabsHtml(ed);
    if (ed.tab === 'pages') return tabs + editorPagesHtml(ed);
    if (ed.tab === 'tools') return tabs + editorToolsHtml(ed);
    let body = '';
    if (block) {
      body = `<h3>Paragraph <span class="pd-tag">${dirtyBlock ? 'Edited' : 'Original'}</span></h3>
        ${edit.removed ? '<p class="ihint small">This paragraph is hidden. Restore it below, or type new text to bring it back.</p>' : ''}
        ${optField('Paragraph text', `<textarea rows="4" data-text-prop="text">${esc(edit.text)}</textarea>`, 'Enter starts a new paragraph')}
        ${textPropsHtml(edit.style, 'text-prop')}
        <div class="pd-btn-row">
          ${dirtyBlock ? `<button class="btn mini" type="button" data-pd-action="restore-block">${ic('swap')} Restore original</button>` : ''}
          ${edit.removed ? '' : `<button class="btn mini danger" type="button" data-pd-action="remove-block">${ic('trash')} Remove text</button>`}
        </div>`;
    } else if (selected) {
      if (selected.type === 'text') {
        body = `<h3>Text box</h3>
          ${optField('Text', `<textarea rows="3" data-ed-prop="text">${esc(selected.text)}</textarea>`)}
          ${textPropsHtml(selected, 'ed-prop')}
          <button class="btn mini danger block-btn" type="button" data-pd-action="delete-item">${ic('trash')} Remove item</button>`;
      } else if (selected.type === 'note') {
        body = `<h3>Note</h3>
          ${optField('Note text', `<textarea rows="3" data-ed-prop="text">${esc(selected.text)}</textarea>`)}
          <div class="pd-opt-grid">
            ${optField('Size (pt)', `<input type="number" min="6" max="96" step="0.5" data-ed-prop="size" value="${selected.size}" />`)}
            ${optField('Colour', `<input type="color" data-ed-prop="color" value="${esc(selected.color)}" />`)}
          </div>
          <div class="pd-opt-grid">
            ${optField('Width %', `<input type="number" min="6" max="90" step="0.5" data-ed-prop="wPct" value="${selected.wPct}" />`)}
            ${optField('Height %', `<input type="number" min="3" max="60" step="0.5" data-ed-prop="hPct" value="${selected.hPct}" />`)}
          </div>
          <button class="btn mini danger block-btn" type="button" data-pd-action="delete-item">${ic('trash')} Remove item</button>`;
      } else if (selected.type === 'image') {
        body = `<h3>Image</h3>
          <div class="pd-opt-grid">
            ${optField('Width %', `<input type="number" min="2" max="100" step="0.5" data-ed-prop="wPct" value="${selected.wPct}" />`)}
            ${optField('Height %', `<input type="number" min="2" max="100" step="0.5" data-ed-prop="hPct" value="${selected.hPct}" />`)}
          </div>
          <div class="pd-btn-row">
            <button class="btn mini" type="button" data-pd-action="replace-image">${ic('swap')} Replace image</button>
            <button class="btn mini danger" type="button" data-pd-action="delete-item">${ic('trash')} Remove image</button>
          </div>
          <p class="ihint small">Replace keeps this box. The new image fills the same width and height.</p>`;
      } else if (selected.type === 'cover') {
        body = `<h3>Covered image area</h3>
          <p class="ihint small">A white box hides the old image. Remove the cover to show the original again.</p>
          <button class="btn mini danger block-btn" type="button" data-pd-action="delete-item">${ic('trash')} Remove cover</button>`;
      }
    } else {
      body = `<h3>Selected text or item</h3>
        <p class="ihint">Nothing selected. Click a paragraph on the page to edit its text, indents and alignment. Add text, an image or a signature, then drag it to move it.</p>`;
    }
    return `${tabs}${body}
      <div class="pd-pdfimgs">
        <h3>Images on this page <b class="pd-count">${imgs.length}</b></h3>
        ${imgs.length ? `<div class="pd-field-list">${imgs.map((img) => `<div class="pd-pdfimg-row">
            <span>Image ${img.index} <small>${img.pxW} × ${img.pxH} pt</small></span>
            <span class="pd-pdfimg-btns">
              <button class="btn mini" type="button" data-pd-action="replace-pdf-image" data-key="${img.key}">Replace</button>
              <button class="btn mini danger" type="button" data-pd-action="remove-pdf-image" data-key="${img.key}">Remove</button>
            </span>
          </div>`).join('')}</div>` : '<p class="ihint small">No embedded images found on this page. Use Image above to add one.</p>'}
        <p class="ihint small">Replace covers the old image and puts the new one in the same box. Remove covers it with white. The rest of the page stays intact.</p>
      </div>
      ${brandAssetsHtml()}
      <h3>History</h3>
      <p class="ihint small">${(ed.history || []).length} undo step${(ed.history || []).length === 1 ? '' : 's'} · ${ed.items.length} placed item${ed.items.length === 1 ? '' : 's'}.</p>`;
  }

  function paintEditorInspector() {
    const ed = ui.editor;
    const box = document.getElementById('pdInspector');
    if (!ed || !box) return;
    box.innerHTML = editorInspectorHtml(ed);
  }

  function syncEditorToolbar() {
    const ed = ui.editor;
    if (!ed) return;
    const u = document.querySelector('[data-pd-action="undo"]');
    const r = document.querySelector('[data-pd-action="redo"]');
    if (u) u.disabled = !(ed.history && ed.history.length);
    if (r) r.disabled = !(ed.future && ed.future.length);
  }

  async function paintEditorStage() {
    const ed = ui.editor;
    if (!ed || !ed.bytes || !ed.reader) return;
    const canvas = document.getElementById('pdCanvas');
    if (!canvas) return;
    const token = ++ed.paintToken;
    const orig = editorOrig(ed);
    const pageNo = orig + 1;
    try {
      const { canvas: source } = await E.renderPage(ed.reader, pageNo, 1.5);
      if (token !== ed.paintToken || !document.body.contains(canvas)) return;
      canvas.width = source.width;
      canvas.height = source.height;
      canvas.getContext('2d').drawImage(source, 0, 0);
      const page = await ed.reader.getPage(pageNo);
      const viewport = page.getViewport({ scale: 1 });
      ed.pageW = viewport.width;
      ed.pageH = viewport.height;
      ed.pageSizes[orig] = { w: viewport.width, h: viewport.height };
      paintEditorLayer();
      if (!ed.pageText[orig]) {
        try {
          const blocks = E.textBlocks ? await E.textBlocks(ed.reader, pageNo) : [];
          blocks.forEach((block) => { block.page = orig; });
          ed.pageText[orig] = blocks;
        } catch (err) { ed.pageText[orig] = []; }
      }
      if (!ed.pageImages[orig]) {
        try { ed.pageImages[orig] = E.pageImages ? await E.pageImages(ed.reader, pageNo) : []; } catch (err) { ed.pageImages[orig] = []; }
      }
      if (token !== ed.paintToken) return;
      paintCropVeil();
      paintEditorTextLayer();
      paintEditorInspector();
      const stripEl = document.getElementById('pdEdStrip');
      if (!ed.stripBuilt || (stripEl && !stripEl.querySelector('.pd-estrip-page'))) {
        ed.stripBuilt = true;
        paintStrip(ed, 'pdEdStrip');
      } else {
        markStrip(ed, 'pdEdStrip');
      }
    } catch (err) {
      ed.error = err.message;
      console.error('Editor stage:', err);
    }
  }

  async function startEditor(bytes, name) {
    const ed = blankEditor();
    ed.bytes = bytes;
    ed.name = name || 'document.pdf';
    ed.loading = true;
    ui.editor = ed;
    ui.error = '';
    refresh();
    try {
      ed.reader = await E.openReader(bytes);
      ed.pages = ed.reader.numPages;
      ed.order = Array.from({ length: ed.pages }, (_, i) => i);
      const page = await ed.reader.getPage(1);
      const viewport = page.getViewport({ scale: 1 });
      ed.pageW = viewport.width;
      ed.pageH = viewport.height;
    } catch (err) {
      ed.error = err.message;
    } finally {
      ed.loading = false;
    }
    refresh();
  }

  function addEditorText(xPct, yPct) {
    const ed = ui.editor;
    if (!ed) return;
    recordHistory(ed);
    const item = {
      id: editorId(), type: 'text', page: editorOrig(ed), xPct, yPct,
      wPct: 32, text: 'New text', size: 14, color: '#111111', bold: false, italic: false,
      fontFamily: 'sans', align: 'left', indentLeft: 0, indentFirst: 0, indentRight: 0, lineHeight: 1.3,
    };
    ed.items.push(item);
    ed.selected = item.id;
    ed.selectedText = null;
    ed.pending = '';
    refresh();
  }

  function addEditorNote(xPct, yPct) {
    const ed = ui.editor;
    if (!ed) return;
    recordHistory(ed);
    const item = {
      id: editorId(), type: 'note', page: editorOrig(ed), xPct, yPct,
      wPct: 28, hPct: 9, text: 'Note', size: 10, color: '#fff3b0', bold: false, italic: false,
    };
    ed.items.push(item);
    ed.selected = item.id;
    ed.selectedText = null;
    ed.pending = '';
    refresh();
  }

  function addEditorImage(file, isSignature, replaceId) {
    const ed = ui.editor;
    if (!ed || !file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const image = new Image();
      image.onload = () => {
        recordHistory(ed);
        const target = replaceId ? ed.items.find((entry) => entry.id === replaceId) : null;
        if (target) {
          target.dataUrl = dataUrl;
          target.label = 'Image';
          ed.selected = target.id;
          ed.selectedText = null;
          refresh();
          say('Image replaced in the same box.');
          return;
        }
        const wPct = isSignature ? 28 : 26;
        const naturalH = (wPct / 100) * (ed.pageW || 612) * (image.height / image.width);
        const hPct = (naturalH / (ed.pageH || 792)) * 100;
        const item = {
          id: editorId(), type: 'image', page: editorOrig(ed),
          xPct: isSignature ? 56 : 20, yPct: isSignature ? 72 : 30,
          wPct, hPct: Math.max(2, hPct), dataUrl, label: isSignature ? 'Signature' : 'Image',
        };
        ed.items.push(item);
        ed.selected = item.id;
        ed.selectedText = null;
        ed.pending = '';
        refresh();
      };
      image.onerror = () => { ed.error = 'That image could not be read.'; refresh(); };
      image.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  function replacePdfImage(entry, file) {
    const ed = ui.editor;
    if (!ed || !entry || !file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const image = new Image();
      image.onload = () => {
        recordHistory(ed);
        const origPage = editorOrig(ed);
        const cover = { id: editorId(), type: 'cover', page: origPage, xPct: entry.xPct, yPct: entry.yPct, wPct: entry.wPct, hPct: entry.hPct, coverColor: '#ffffff', label: 'Image cover' };
        const item = { id: editorId(), type: 'image', page: origPage, xPct: entry.xPct, yPct: entry.yPct, wPct: entry.wPct, hPct: entry.hPct, dataUrl, label: 'Replaced image' };
        ed.items.push(cover, item);
        ed.selected = item.id;
        ed.selectedText = null;
        refresh();
        say('Image replaced in the same box.');
      };
      image.onerror = () => { ed.error = 'That image could not be read.'; refresh(); };
      image.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  function removePdfImage(entry) {
    const ed = ui.editor;
    if (!ed || !entry) return;
    recordHistory(ed);
    const cover = { id: editorId(), type: 'cover', page: editorOrig(ed), xPct: entry.xPct, yPct: entry.yPct, wPct: entry.wPct, hPct: entry.hPct, coverColor: '#ffffff', label: 'Image cover' };
    ed.items.push(cover);
    ed.selected = cover.id;
    ed.selectedText = null;
    refresh();
    say('Image covered. The rest of the page is unchanged.');
  }

  function undoEditor() {
    const ed = ui.editor;
    if (!ed || !ed.history || !ed.history.length) return;
    ed.future = ed.future || [];
    ed.future.push(editorSnapshot(ed));
    const prev = JSON.parse(ed.history.pop());
    ed.items = prev.items || [];
    ed.textEdits = prev.textEdits || {};
    if (prev.order && prev.order.length) ed.order = prev.order;
    if (prev.crop) ed.crop = prev.crop;
    ed.page = clamp(ed.page, 1, Math.max(1, editorCount(ed)));
    ed.selected = null;
    ed.selectedText = null;
    ed.preflight = [];
    ed.propKey = '';
    ed.textKey = '';
    refresh();
    say('Undid the last edit.');
  }

  function redoEditor() {
    const ed = ui.editor;
    if (!ed || !ed.future || !ed.future.length) return;
    ed.history = ed.history || [];
    ed.history.push(editorSnapshot(ed));
    const next = JSON.parse(ed.future.pop());
    ed.items = next.items || [];
    ed.textEdits = next.textEdits || {};
    if (next.order && next.order.length) ed.order = next.order;
    if (next.crop) ed.crop = next.crop;
    ed.page = clamp(ed.page, 1, Math.max(1, editorCount(ed)));
    ed.selected = null;
    ed.selectedText = null;
    ed.preflight = [];
    ed.propKey = '';
    ed.textKey = '';
    refresh();
    say('Redid the edit.');
  }

  function paintCropVeil() {
    const ed = ui.editor;
    const mask = document.getElementById('pdCropMask');
    if (!ed || !mask) return;
    const c = ed.crop || {};
    const vals = ['left', 'right', 'top', 'bottom'].map((k) => Math.max(0, Number(c[k]) || 0));
    if (!vals.some((v) => v > 0) || !ed.pageW || !ed.pageH) {
      mask.style.display = 'none';
      mask.innerHTML = '';
      return;
    }
    const mm = 72 / 25.4;
    const pct = (v, total) => clamp((v / (total / mm)) * 100, 0, 80);
    const l = pct(vals[0], ed.pageW);
    const r = pct(vals[1], ed.pageW);
    const t = pct(vals[2], ed.pageH);
    const b = pct(vals[3], ed.pageH);
    if (l + r > 95) { mask.style.display = 'none'; return; }
    mask.style.display = 'block';
    mask.innerHTML = `<div class="pd-crop-rect" style="left:${l}%;right:${r}%;top:${t}%;bottom:${b}%"><span>Crop area</span></div>`;
  }

  /* move overlay percentages into the cropped view box, so an edit keeps its place on the page */
  function cropRemapItem(item, ed, orig) {
    const meta = (ed.pageSizes && ed.pageSizes[orig]) || (ed.pageSizes && ed.pageSizes[String(orig)]) || null;
    const W = (meta && meta.w) || ed.pageW || 612;
    const H = (meta && meta.h) || ed.pageH || 792;
    const c = ed.crop || {};
    const mm = 72 / 25.4;
    const L = Math.max(0, Number(c.left) || 0) * mm;
    const R = Math.max(0, Number(c.right) || 0) * mm;
    const T = Math.max(0, Number(c.top) || 0) * mm;
    const B = Math.max(0, Number(c.bottom) || 0) * mm;
    const nw = W - L - R;
    const nh = H - T - B;
    if (nw < 12 || nh < 12) return item;
    const mapX = (v) => ((Number(v) / 100 * W - L) / nw) * 100;
    const mapY = (v) => ((Number(v) / 100 * H - T) / nh) * 100;
    const mapW = (v) => (Number(v) / 100 * W / nw) * 100;
    const mapH = (v) => (Number(v) / 100 * H / nh) * 100;
    item.xPct = mapX(item.xPct);
    item.yPct = mapY(item.yPct);
    item.wPct = mapW(item.wPct);
    item.hPct = mapH(item.hPct);
    if (item.coverX != null) {
      item.coverX = mapX(item.coverX);
      item.coverY = mapY(item.coverY);
      item.coverW = mapW(item.coverW);
      item.coverH = mapH(item.coverH);
    }
    return item;
  }

  /* build the PDF for the chosen working positions (all pages when omitted) */
  async function buildEditedBytes(ed, positions) {
    const allOrder = ed.order && ed.order.length ? ed.order.slice() : Array.from({ length: ed.pages }, (_, i) => i);
    let posList = positions && positions.length ? positions.slice() : allOrder.map((_, i) => i);
    posList = [...new Set(posList)].filter((p) => p >= 0 && p < allOrder.length).sort((a, b) => a - b);
    if (!posList.length) throw new Error('Choose at least one page.');
    const origList = posList.map((p) => allOrder[p]);
    let base = ed.bytes;
    const identity = origList.length === ed.pages && origList.every((v, i) => v === i);
    if (!identity) base = await E.reorder(ed.bytes, origList);
    const c = ed.crop || {};
    const hasCrop = ['left', 'right', 'top', 'bottom'].some((k) => Number(c[k]) > 0);
    if (hasCrop) base = await E.crop(base, c);
    const origSet = new Set(origList);
    const overlays = [...ed.items, ...editorOverlayItems(ed)]
      .filter((item) => origSet.has(Number(item.page)))
      .map((item) => {
        const orig = Number(item.page);
        const out = Object.assign({}, item, { page: origList.indexOf(orig) });
        if (hasCrop) cropRemapItem(out, ed, orig);
        return out;
      });
    if (!overlays.length) return base;
    return E.applyOverlays(base, overlays);
  }

  async function extractEditor() {
    const ed = ui.editor;
    if (!ed || !ed.bytes || ed.busy) return;
    ed.error = '';
    let pages;
    try {
      pages = E.parsePages(ed.extractRange, editorCount(ed));
    } catch (err) {
      ed.error = err.message;
      refresh();
      return;
    }
    ed.busy = true;
    ed.busyAction = 'extract';
    refresh();
    try {
      const bytes = await buildEditedBytes(ed, pages);
      const tag = String(ed.extractRange || 'pages').trim().replace(/[^\w,-]+/g, '-').slice(0, 24) || 'pages';
      download(`${baseName(ed.name)}-pages-${tag}.pdf`, bytes);
      say(`Extracted ${pages.length} page${pages.length === 1 ? '' : 's'} to a new PDF.`);
    } catch (err) {
      ed.error = err.message;
    } finally {
      ed.busy = false;
      ed.busyAction = '';
      refresh();
    }
  }

  async function mergeEditor() {
    const ed = ui.editor;
    if (!ed || !ed.bytes || ed.busy) return;
    if (!ed.mergeFiles || !ed.mergeFiles.length) { say('Add at least one PDF to merge.', 'bad'); return; }
    ed.error = '';
    ed.busy = true;
    ed.busyAction = 'merge';
    refresh();
    try {
      const first = await buildEditedBytes(ed);
      const bytes = await E.merge([{ name: ed.name, bytes: first }, ...ed.mergeFiles]);
      download(`${baseName(ed.name)}-merged.pdf`, bytes);
      say('Merged PDF downloaded.');
    } catch (err) {
      ed.error = err.message;
    } finally {
      ed.busy = false;
      ed.busyAction = '';
      refresh();
    }
  }

  async function saveEditor(force) {
    const ed = ui.editor;
    if (!ed || !ed.bytes || ed.busy) return;
    ed.error = '';
    const all = [...ed.items, ...editorOverlayItems(ed)];
    if (!force && !ed.forceSave) {
      let issues = [];
      try { issues = E.checkOverlays ? E.checkOverlays(all, ed.pageSizes) : []; } catch (err) { issues = []; }
      if (issues.length) {
        ed.preflight = issues;
        refresh();
        say('Check the pre-flight notes before download.', 'bad');
        return;
      }
    }
    ed.busy = true;
    ed.busyAction = 'save';
    ed.forceSave = false;
    refresh();
    try {
      const bytes = await buildEditedBytes(ed);
      download(`${baseName(ed.name)}-edited.pdf`, bytes);
      ed.preflight = [];
      say('Edited PDF downloaded.');
    } catch (err) {
      ed.error = err.message;
    } finally {
      ed.busy = false;
      ed.busyAction = '';
      refresh();
    }
  }

  /* ============================================================
     Form builder
     ============================================================ */
  function blankForms() {
    return {
      bytes: null, name: '', reader: null, pages: 0, page: 1,
      pageW: 0, pageH: 0, fields: [], selected: null, type: 'text',
      busy: false, loading: false, error: '', paintToken: 0,
      stripThumbs: [], stripBuilt: false, stripToken: 0,
    };
  }

  function viewForms() {
    const form = ui.forms;
    if (!form || !form.bytes) {
      return `
      <div class="page wide pd-page">
        <header class="page-head">
          <div><p class="kicker">PDF studio</p><h1>Create Forms</h1><p class="lede">${esc(TOOLS.forms.copy)}</p></div>
          <div class="page-actions"><a class="btn ghost" href="#/pdftools">← All PDF tools</a></div>
        </header>
        <div class="pd-start">
          <section class="ipanel pd-start-drop">
            <div class="pd-start-title"><span class="pd-start-ico">${ic('sliders')}</span><div><h3>Drop a PDF here</h3><p>${esc(TOOLS.forms.copy)}</p></div></div>
            ${dropzone(false)}
            ${ui.error ? `<p class="pd-error">${esc(ui.error)}</p>` : ''}
          </section>
          ${recentHtml()}
          <section class="ipanel pd-how"><h3>How it works</h3>
            <ol class="pd-steps">
              <li>Open the PDF you want to turn into a form.</li>
              <li>Pick a field type and click the page where it belongs.</li>
              <li>Name the fields and download. Readers can fill and save them.</li>
            </ol>
          </section>
        </div>
      </div>`;
    }
    if (form.loading) return `<div class="page wide pd-page"><div class="pd-loading">${ic('pdf')} Opening the PDF…</div></div>`;
    const selected = form.fields.find((field) => field.id === form.selected) || null;
    return `
    <div class="page wide pd-page pd-editor-page">
      <header class="page-head">
        <div><p class="kicker">PDF studio</p><h1>Create Forms</h1><p class="lede">${esc(form.name)} · ${form.pages} page${form.pages === 1 ? '' : 's'}</p></div>
        <div class="page-actions">
          <a class="btn ghost" href="#/pdftools">← All PDF tools</a>
          <button class="btn" type="button" data-pd-action="close-forms">Change file</button>
          <button class="btn primary" type="button" data-pd-action="save-forms" ${form.busy ? 'disabled' : ''}>${ic('download')} ${form.busy ? 'Saving…' : 'Download PDF'}</button>
        </div>
      </header>

      <div class="pd-editor-bar">
        <div class="pd-editor-tools">
          <span class="pd-editor-tip">Field type</span>
          <select id="pdFieldType">${[['text', 'Text'], ['date', 'Date'], ['checkbox', 'Checkbox'], ['dropdown', 'Dropdown']]
            .map(([value, label]) => `<option value="${value}" ${form.type === value ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>
          <span class="pd-editor-tip">Click the page to place a field.</span>
        </div>
        <div class="pd-editor-nav">
          <button class="icon-btn" type="button" data-pd-action="prev-page" ${form.page <= 1 ? 'disabled' : ''}>${ic('chevronLeft')}</button>
          <span>Page ${form.page} of ${form.pages}</span>
          <button class="icon-btn" type="button" data-pd-action="next-page" ${form.page >= form.pages ? 'disabled' : ''}>${ic('chevronRight')}</button>
        </div>
      </div>

      ${form.error ? `<p class="pd-error">${esc(form.error)}</p>` : ''}

      <div class="pd-editor-grid">
        <aside class="pd-editor-rail" aria-label="Page thumbnails">
          <div class="pd-rail-head"><span>Pages</span><b>${form.pages}</b></div>
          <div class="pd-estrip" id="pdFormStrip"></div>
        </aside>
        <div class="pd-stage">
          <div class="pd-canvas-wrap">
            <canvas id="pdFormCanvas" aria-label="Page preview"></canvas>
            <div class="pd-layer" id="pdFormLayer" data-pd-layer="forms"></div>
          </div>
        </div>
        <aside class="ipanel pd-inspector">
          <h3>Fields</h3>
          ${form.fields.length ? `<div class="pd-field-list">
            ${form.fields.map((field) => `<button class="pd-field-row ${field.id === form.selected ? 'on' : ''}" type="button" data-pd-select-field="${field.id}">
              <span>${esc(field.name)}</span><small>${esc(field.type)} · page ${field.page + 1}</small>
            </button>`).join('')}
          </div>` : '<p class="ihint">No fields yet. Click the page to place one.</p>'}
          ${selected ? `
            ${optField('Field name', `<input type="text" data-field-prop="name" value="${esc(selected.name)}" maxlength="80" />`)}
            <div class="pd-opt-grid">
              ${optField('Width %', `<input type="number" min="3" max="100" step="0.5" data-field-prop="wPct" value="${selected.wPct}" />`)}
              ${optField('Height %', `<input type="number" min="2" max="60" step="0.5" data-field-prop="hPct" value="${selected.hPct}" />`)}
            </div>
            ${selected.type === 'dropdown' ? optField('Choices', `<input type="text" data-field-prop="options" value="${esc(selected.options)}" placeholder="Yes, No, Maybe" />`) : ''}
            <button class="btn mini danger block-btn" type="button" data-pd-action="delete-field">${ic('trash')} Remove field</button>
          ` : ''}
        </aside>
      </div>
    </div>`;
  }

  function paintFormLayer() {
    const form = ui.forms;
    const layer = document.getElementById('pdFormLayer');
    if (!form || !layer) return;
    layer.innerHTML = form.fields.filter((field) => field.page === form.page - 1).map((field) => `
      <div class="pd-item pd-item-field${field.id === form.selected ? ' sel' : ''}" data-pd-item="${field.id}" style="left:${field.xPct}%;top:${field.yPct}%;width:${field.wPct}%;height:${field.hPct}%">
        <span>${esc(field.name)}</span>
      </div>`).join('');
  }

  async function paintFormsStage() {
    const form = ui.forms;
    if (!form || !form.bytes || !form.reader) return;
    const canvas = document.getElementById('pdFormCanvas');
    if (!canvas) return;
    const token = ++form.paintToken;
    try {
      const { canvas: source } = await E.renderPage(form.reader, form.page, 1.5);
      if (token !== form.paintToken || !document.body.contains(canvas)) return;
      canvas.width = source.width;
      canvas.height = source.height;
      canvas.getContext('2d').drawImage(source, 0, 0);
      const page = await form.reader.getPage(form.page);
      const viewport = page.getViewport({ scale: 1 });
      form.pageW = viewport.width;
      form.pageH = viewport.height;
      paintFormLayer();
      const stripEl = document.getElementById('pdFormStrip');
      if (!form.stripBuilt || (stripEl && !stripEl.querySelector('.pd-estrip-page'))) {
        form.stripBuilt = true;
        paintStrip(form, 'pdFormStrip');
      } else {
        markStrip(form, 'pdFormStrip');
      }
    } catch (err) {
      form.error = err.message;
    }
  }

  async function startForms(bytes, name) {
    const form = blankForms();
    form.bytes = bytes;
    form.name = name || 'document.pdf';
    form.loading = true;
    ui.forms = form;
    ui.error = '';
    refresh();
    try {
      form.reader = await E.openReader(bytes);
      form.pages = form.reader.numPages;
      const page = await form.reader.getPage(1);
      const viewport = page.getViewport({ scale: 1 });
      form.pageW = viewport.width;
      form.pageH = viewport.height;
    } catch (err) {
      form.error = err.message;
    } finally {
      form.loading = false;
    }
    refresh();
  }

  function addField(xPct, yPct) {
    const form = ui.forms;
    if (!form) return;
    const type = form.type;
    const field = {
      id: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      page: form.page - 1, type, xPct, yPct,
      name: `${type === 'checkbox' ? 'Checkbox' : type === 'dropdown' ? 'Choice' : type === 'date' ? 'Date' : 'Field'} ${form.fields.length + 1}`,
      wPct: type === 'checkbox' ? 4 : 24,
      hPct: type === 'checkbox' ? 3 : 5,
      options: 'Yes, No',
    };
    form.fields.push(field);
    form.selected = field.id;
    refresh();
  }

  async function saveForms() {
    const form = ui.forms;
    if (!form || !form.bytes) return;
    if (!form.fields.length) { form.error = 'Place at least one field first.'; refresh(); return; }
    form.busy = true;
    form.error = '';
    refresh();
    try {
      const bytes = await E.addFields(form.bytes, form.fields);
      download(`${baseName(form.name)}-form.pdf`, bytes);
      say('Fillable PDF downloaded.');
    } catch (err) {
      form.error = err.message;
    } finally {
      form.busy = false;
      refresh();
    }
  }

  /* ============================================================
     Running tools
     ============================================================ */
  async function pageCountOf(bytes) {
    const doc = await E.loadLibDoc(bytes);
    return doc.getPageCount();
  }

  async function execute(toolId, files, options) {
    const first = files[0];
    const count = await pageCountOf(first.bytes);
    switch (toolId) {
      case 'delete':
        if (!String(options.pages || '').trim()) throw new Error('Type the pages to delete, e.g. 2, 5-7.');
        return E.remove(first.bytes, E.parsePages(options.pages, count));
      case 'extract':
        return E.extract(first.bytes, E.parsePages(options.pages, count));
      case 'split':
      case 'split-pages':
        return E.splitGroups(first.bytes, E.parseGroups(options.groups, count));
      case 'merge':
        return E.merge(files);
      case 'alternate':
        return E.alternate(files);
      case 'crop':
        return E.crop(first.bytes, options);
      case 'organize': {
        const order = options.order ? E.parseOrder(options.order, count) : null;
        let bytes = order ? await E.reorder(first.bytes, order) : first.bytes;
        if (Number(options.rotate)) bytes = await E.rotate(bytes, null, Number(options.rotate));
        return bytes;
      }
      case 'rotate':
        return E.rotate(first.bytes, options.pages ? E.parsePages(options.pages, count) : null, Number(options.rotate));
      case 'split-half':
        return E.splitHalf(first.bytes);
      case 'split-size':
        return E.splitBySize(first.bytes, Number(options.mb) * 1024 * 1024);
      case 'split-text':
        return E.splitByText(first.bytes, options.marker, options.mode);
      case 'split-bookmarks':
        return E.splitBookmarks(first.bytes);
      case 'compress':
        return E.compress(first.bytes, {
          mode: options.mode,
          dpi: Number(options.dpi),
          quality: Number(options.quality),
        });
      case 'targetcompress':
        return E.compressToTarget(first.bytes, Number(options.kb) * 1024);
      case 'redact':
        return E.redact(first.bytes, options.terms, Number(options.dpi));
      case 'stamp':
        return E.stampPages(first.bytes, options);
      case 'cleanpages':
        return E.cleanPages(first.bytes);
      case 'toword':
        return E.toWord(first.bytes, baseName(first.name));
      case 'toimages':
        return E.toImages(first.bytes, { format: options.format, scale: Number(options.scale) });
      case 'a11y':
        return E.accessiblePdf(first.bytes, options);
      case 'pdfa':
        return E.archivePdf(first.bytes, options);
      case 'evidence':
        return E.evidencePacket(files, options);
      case 'clausediff':
        return E.clauseDiff(files, options);
      default:
        throw new Error('That tool is not available.');
    }
  }

  const OUTPUT_SUFFIX = {
    delete: 'trimmed', extract: 'pages', merge: 'merged', alternate: 'alternate',
    split: 'part', 'split-pages': 'part', 'split-half': 'halves', 'split-size': 'part',
    'split-text': 'section', 'split-bookmarks': 'chapter', toimages: 'image',
    crop: 'cropped', rotate: 'rotated', organize: 'organised', compress: 'compressed',
    targetcompress: 'fitted', redact: 'redacted', stamp: 'stamped', cleanpages: 'cleaned',
    a11y: 'accessible', pdfa: 'archive', evidence: 'evidence-packet', clausediff: 'clause-diff',
  };

  function toResults(output, first, toolId) {
    const base = baseName(first.name);
    const suffix = OUTPUT_SUFFIX[toolId] || 'processed';
    if (output instanceof Blob) {
      const type = String(output.type || '');
      const ext = /zip/.test(type) ? 'zip' : /html/.test(type) ? 'html' : /text\/plain/.test(type) ? 'txt' : type === 'application/msword' ? 'doc' : 'pdf';
      const name = ext === 'pdf' && ['evidence', 'clausediff'].includes(toolId) ? `${base}-${suffix}.pdf` : `${base}-${suffix}.${ext}`;
      return [{ name, blob: output, ext }];
    }
    if (output instanceof Uint8Array) {
      return [{ name: `${base}-${suffix}.pdf`, blob: new Blob([output], { type: 'application/pdf' }), ext: 'pdf' }];
    }
    if (Array.isArray(output)) {
      return output.map((item, index) => {
        if (item instanceof Blob) {
          const isImage = /^image\//.test(item.type);
          const ext = isImage ? (item.type === 'image/png' ? 'png' : 'jpg') : 'pdf';
          return { name: `${base}-${suffix}-${index + 1}.${ext}`, blob: item, ext };
        }
        return { name: `${base}-${suffix}-${index + 1}.pdf`, blob: new Blob([item], { type: 'application/pdf' }), ext: 'pdf' };
      });
    }
    throw new Error('The tool produced no output.');
  }

  async function runTool() {
    const toolId = ui.tool;
    if (!ui.files.length) { ui.error = 'Choose a PDF first.'; refresh(); return; }
    ui.busy = true;
    ui.error = '';
    ui.results = [];
    refresh();
    try {
      const output = await execute(toolId, ui.files, ui.options);
      ui.results = toResults(output, ui.files[0], toolId);
      ui.busy = false;
      refresh();
      if (ui.results.length === 1) say('Done — download the file below.');
      else say(`${ui.results.length} files are ready.`);
      return;
    } catch (err) {
      ui.error = err.message || 'That did not work.';
    }
    ui.busy = false;
    refresh();
  }

  /* ============================================================
     Rendering and routing
     ============================================================ */
  function refresh() {
    const app = document.getElementById('app');
    if (!app) return;
    if (!ui.tool) { app.innerHTML = viewHome(); return; }
    if (isEditorTool(ui.tool)) {
      app.innerHTML = viewEditor(ui.tool);
      paintEditorStage();
      return;
    }
    if (ui.tool === 'forms') {
      app.innerHTML = viewForms();
      paintFormsStage();
      return;
    }
    app.innerHTML = viewWork(ui.tool);
    paintPreview();
  }

  const handles = (view) => view === 'pdftools';

  function mount(route, app) {
    const toolId = route.sub && TOOLS[route.sub] ? route.sub : '';
    if (ui.tool !== toolId || toolId === '') {
      if (toolId !== ui.tool) resetToolState(toolId);
    }
    ui.tool = toolId;
    document.body.dataset.view = 'pdftools';
    const active = $('#toolsNavBtn');
    if (active) active.classList.add('active');

    if (!toolId) {
      app.innerHTML = viewHome();
      window.scrollTo(0, 0);
      return;
    }
    if (ui.pending && ui.pending.tool === toolId) {
      const pending = ui.pending;
      ui.pending = null;
      if (isEditorTool(toolId)) startEditor(pending.bytes, pending.name);
      else if (toolId === 'forms') startForms(pending.bytes, pending.name);
      else {
        ui.files = [{ name: pending.name || 'document.pdf', size: pending.bytes.length, bytes: pending.bytes }];
        refresh();
      }
    } else if (isEditorTool(toolId) && !ui.editor) {
      app.innerHTML = viewEditor(toolId);
    } else if (toolId === 'forms' && !ui.forms) {
      app.innerHTML = viewForms();
    } else {
      refresh();
    }
    window.scrollTo(0, 0);
  }

  function openBytes(bytes, name, tool) {
    const toolId = TOOLS[tool] ? tool : 'editor';
    ui.pending = { bytes, name: name || 'document.pdf', tool: toolId };
    const hash = '#/pdftools/' + toolId;
    if (location.hash === hash) mount({ view: 'pdftools', sub: toolId }, document.getElementById('app'));
    else location.hash = hash;
  }

  /* ============================================================
     Events
     ============================================================ */
  async function addBytes(entry) {
    const tool = TOOLS[ui.tool] || TOOLS.editor;
    if (!tool.multi) {
      ui.files = [];
      ui.editor = null;
      ui.forms = null;
      clearPicked();
    }
    ui.error = '';
    ui.files.push(entry);
    saveRecent(entry.name, entry.size, entry.bytes);
    if (isEditorTool(ui.tool) || ui.tool === 'forms') {
      const first = ui.files[0];
      ui.files = [];
      ui.editor = null;
      ui.forms = null;
      ui.pending = null;
      if (ui.tool === 'forms') await startForms(first.bytes, first.name);
      else await startEditor(first.bytes, first.name);
      return;
    }
    ui.results = [];
    refresh();
  }

  async function readPdfFile(file) {
    if (file.size > MAX_BYTES) { ui.error = `${file.name} is larger than 120 MB.`; return null; }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const header = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]);
    if (header !== '%PDF-') { ui.error = `${file.name} is not a PDF.`; return null; }
    return { name: file.name, size: file.size, bytes };
  }

  async function openHomeFiles(fileList) {
    if (!fileList || !fileList.length) return;
    ui.error = '';
    const entry = await readPdfFile(fileList[0]);
    if (!entry) { say(ui.error || 'Choose a PDF file.', 'bad'); return; }
    openBytes(entry.bytes, entry.name, 'editor');
  }

  async function addFiles(fileList) {
    if (!fileList || !fileList.length) return;
    const tool = TOOLS[ui.tool] || TOOLS.editor;
    if (!tool.multi) {
      ui.files = [];
      ui.editor = null;
      ui.forms = null;
      clearPicked();
    }
    ui.error = '';
    for (const file of Array.from(fileList)) {
      const entry = await readPdfFile(file);
      if (!entry) continue;
      if (!tool.multi) ui.files = [];
      ui.files.push(entry);
      saveRecent(entry.name, entry.size, entry.bytes);
    }
    if (ui.files.length && (isEditorTool(ui.tool) || ui.tool === 'forms')) {
      const first = ui.files[0];
      ui.files = [];
      ui.editor = null;
      ui.forms = null;
      ui.pending = null;
      if (ui.tool === 'forms') await startForms(first.bytes, first.name);
      else await startEditor(first.bytes, first.name);
      return;
    }
    ui.results = [];
    refresh();
  }

  function handleAction(action, el) {
    const index = Number(el.dataset.index);
    switch (action) {
      case 'run': runTool(); return;
      case 'focus-prev':
      case 'focus-next': {
        const preview = ui.preview;
        if (!preview || !preview.count) return;
        preview.focus = clamp((preview.focus || 1) + (action === 'focus-next' ? 1 : -1), 1, preview.count);
        paintFocusPreview();
        decoratePreview();
        if (ui.tool === 'crop') paintCropStage();
        return;
      }
      case 'pd-select-all': {
        const count = ui.preview ? ui.preview.count : 0;
        if (!count) return;
        ui.picked = new Set(Array.from({ length: count }, (_, i) => i));
        ui.pickedLast = 0;
        writePickedToOptions();
        decoratePreview();
        return;
      }
      case 'pd-select-clear':
        ui.picked = new Set();
        ui.pickedLast = -1;
        writePickedToOptions();
        decoratePreview();
        return;
      case 'pd-selection-group': {
        const count = ui.preview ? ui.preview.count : 0;
        if (!count || !ui.picked.size) { say('Select at least one page first.'); return; }
        const spec = pagesToSpec(new Set([...ui.picked].map((i) => i + 1)));
        const cur = String(ui.options.groups || '').trim();
        ui.options.groups = cur ? `${cur}, ${spec}` : spec;
        const input = document.querySelector('[data-pd-opt="groups"]');
        if (input) input.value = ui.options.groups;
        say(`Added ${spec} as a group.`);
        decoratePreview();
        return;
      }
      case 'pd-selection-order': {
        const count = ui.preview ? ui.preview.count : 0;
        if (!count || !ui.picked.size) { say('Select at least one page first.'); return; }
        const front = [...ui.picked].sort((a, b) => a - b);
        const rest = [];
        for (let i = 0; i < count; i++) if (!ui.picked.has(i)) rest.push(i);
        const spec = [...front, ...rest].map((i) => i + 1).join(', ');
        ui.options.order = spec;
        const input = document.querySelector('[data-pd-opt="order"]');
        if (input) input.value = spec;
        say('Selected pages moved to the front of the order.');
        decoratePreview();
        return;
      }
      case 'remove-file':
        ui.files.splice(index, 1);
        ui.results = [];
        refresh();
        return;
      case 'move-up':
        if (index > 0) [ui.files[index - 1], ui.files[index]] = [ui.files[index], ui.files[index - 1]];
        refresh();
        return;
      case 'move-down':
        if (index < ui.files.length - 1) [ui.files[index + 1], ui.files[index]] = [ui.files[index], ui.files[index + 1]];
        refresh();
        return;
      case 'download': {
        const result = ui.results[index];
        if (result) download(result.name, result.blob);
        return;
      }
      case 'download-all': {
        ui.results.forEach((result, i) => setTimeout(() => download(result.name, result.blob), i * 450));
        return;
      }
      case 'reset-tool':
        ui.results = [];
        ui.files = [];
        ui.error = '';
        clearPicked();
        refresh();
        return;
      case 'add-text': {
        const ed = ui.editor;
        if (!ed) return;
        ed.pending = ed.pending === 'text' ? '' : 'text';
        ed.selectedText = null;
        refresh();
        return;
      }
      case 'add-note': {
        const ed = ui.editor;
        if (!ed) return;
        ed.pending = ed.pending === 'note' ? '' : 'note';
        ed.selectedText = null;
        refresh();
        return;
      }
      case 'undo': undoEditor(); return;
      case 'redo': redoEditor(); return;
      case 'toggle-guides': {
        const ed = ui.editor;
        if (!ed) return;
        ed.guides = !ed.guides;
        refresh();
        return;
      }
      case 'dismiss-preflight': {
        if (ui.editor) { ui.editor.preflight = []; refresh(); }
        return;
      }
      case 'restore-block': {
        const ed = ui.editor;
        const block = ed && ed.selectedText ? editorBlock(ed, ed.selectedText) : null;
        if (!block) return;
        recordHistory(ed);
        delete ed.textEdits[block.key];
        refresh();
        say('Original text restored.');
        return;
      }
      case 'remove-block': {
        const ed = ui.editor;
        const block = ed && ed.selectedText ? editorBlock(ed, ed.selectedText) : null;
        if (!block) return;
        const edit = editFor(ed, block);
        recordHistory(ed);
        edit.removed = true;
        refresh();
        say('Text removed from the export. Use Restore original to put it back.');
        return;
      }
      case 'replace-image': {
        const ed = ui.editor;
        if (!ed) return;
        const item = ed.items.find((entry) => entry.id === ed.selected);
        if (!item || item.type !== 'image') return;
        ed.replaceTarget = item.id;
        const input = document.getElementById('pdImageInput');
        if (input) input.click();
        return;
      }
      case 'replace-pdf-image': {
        const ed = ui.editor;
        if (!ed) return;
        ed.pdfImageTarget = el.dataset.key || '';
        const input = document.getElementById('pdImageInput');
        if (input) input.click();
        return;
      }
      case 'remove-pdf-image': {
        const ed = ui.editor;
        if (!ed) return;
        const entry = ((ed.pageImages && ed.pageImages[editorOrig(ed)]) || []).find((img) => img.key === el.dataset.key);
        if (entry) removePdfImage(entry);
        return;
      }
      case 'ed-tab': {
        const ed = ui.editor;
        if (!ed) return;
        ed.tab = ['edit', 'pages', 'tools'].includes(el.dataset.tab) ? el.dataset.tab : 'edit';
        paintEditorInspector();
        return;
      }
      case 'ed-delete-pos': {
        const ed = ui.editor;
        if (!ed || !ed.order || ed.order.length <= 1) { say('A PDF needs at least one page.'); return; }
        const pos = clamp(Number(el.dataset.pos), 0, ed.order.length - 1);
        const curOrig = editorOrig(ed);
        recordHistory(ed);
        ed.order.splice(pos, 1);
        ed.selected = null;
        ed.selectedText = null;
        const nextPos = ed.order.indexOf(curOrig);
        ed.page = nextPos >= 0 ? nextPos + 1 : clamp(pos + 1, 1, ed.order.length);
        refresh();
        say('Page removed from this working copy. Use Pages → Restore all pages to bring it back.');
        return;
      }
      case 'ed-delete-page': {
        const ed = ui.editor;
        if (!ed || !ed.order || ed.order.length <= 1) { say('A PDF needs at least one page.'); return; }
        const curOrig = editorOrig(ed);
        recordHistory(ed);
        ed.order.splice(ed.page - 1, 1);
        ed.selected = null;
        ed.selectedText = null;
        const nextPos = ed.order.indexOf(curOrig);
        ed.page = nextPos >= 0 ? nextPos + 1 : clamp(ed.page, 1, ed.order.length);
        refresh();
        say('Page removed from this working copy. Use Restore all pages to bring it back.');
        return;
      }
      case 'ed-move-page': {
        const ed = ui.editor;
        const dir = Number(el.dataset.dir) || 0;
        if (!ed || !ed.order || !dir) return;
        const from = ed.page - 1;
        const to = from + dir;
        if (to < 0 || to >= ed.order.length) return;
        recordHistory(ed);
        [ed.order[from], ed.order[to]] = [ed.order[to], ed.order[from]];
        ed.page = to + 1;
        ed.selected = null;
        ed.selectedText = null;
        refresh();
        return;
      }
      case 'ed-restore-pages': {
        const ed = ui.editor;
        if (!ed) return;
        recordHistory(ed);
        const curOrig = editorOrig(ed);
        ed.order = Array.from({ length: ed.pages }, (_, i) => i);
        ed.page = clamp(ed.order.indexOf(curOrig) + 1, 1, ed.pages);
        refresh();
        say('All pages and the original order are back.');
        return;
      }
      case 'ed-extract': extractEditor(); return;
      case 'ed-merge-remove': {
        const ed = ui.editor;
        if (!ed || !ed.mergeFiles) return;
        ed.mergeFiles.splice(Number(el.dataset.index) || 0, 1);
        paintEditorInspector();
        return;
      }
      case 'insert-brand-asset': {
        const key = el.dataset.assetKey;
        const asset = savedBrandAssets().find((entry) => entry.key === key);
        if (asset) addEditorImageData(asset.src, asset.signature, asset.label, asset.x, asset.y);
        return;
      }
      case 'ed-merge': mergeEditor(); return;
      case 'ed-crop-reset': {
        const ed = ui.editor;
        if (!ed) return;
        ed.crop = { left: 0, right: 0, top: 0, bottom: 0 };
        paintCropVeil();
        refresh();
        return;
      }
      case 'close-doc':
        ui.editor = null;
        ui.files = [];
        refresh();
        return;
      case 'prev-page':
      case 'next-page': {
        const state = ui.tool === 'forms' ? ui.forms : ui.editor;
        if (!state) return;
        const total = state === ui.editor ? editorCount(state) : state.pages;
        state.page = clamp(state.page + (action === 'next-page' ? 1 : -1), 1, total);
        state.selected = null;
        state.selectedText = null;
        if (state === ui.editor) state.propKey = '';
        refresh();
        return;
      }
      case 'delete-item': {
        const ed = ui.editor;
        if (!ed) return;
        recordHistory(ed);
        ed.items = ed.items.filter((item) => item.id !== ed.selected);
        ed.selected = null;
        ed.selectedText = null;
        refresh();
        return;
      }
      case 'save-editor':
        saveEditor();
        return;
      case 'save-editor-force':
        saveEditor(true);
        return;
      case 'close-forms':
        ui.forms = null;
        ui.files = [];
        refresh();
        return;
      case 'delete-field': {
        const form = ui.forms;
        if (!form) return;
        form.fields = form.fields.filter((field) => field.id !== form.selected);
        form.selected = null;
        refresh();
        return;
      }
      case 'save-forms':
        saveForms();
        return;
      default:
    }
  }

  function onClick(e) {
    const actionEl = e.target.closest('[data-pd-action]');
    if (actionEl && !actionEl.disabled) {
      e.preventDefault();
      handleAction(actionEl.dataset.pdAction, actionEl);
      return;
    }

    const cropPage = e.target.closest('[data-pd-crop-page]');
    if (cropPage && ui.tool === 'crop' && ui.preview && ui.preview.count) {
      e.preventDefault();
      ui.preview.focus = clamp(Number(cropPage.dataset.pdCropPage) || 1, 1, ui.preview.count);
      paintCropStage();
      return;
    }

    const recentEl = e.target.closest('[data-pd-recent]');
    if (recentEl) {
      e.preventDefault();
      openRecent(Number(recentEl.dataset.pdRecent) || 0);
      return;
    }

    const pickPage = e.target.closest('[data-pd-page-select]');
    if (pickPage && ui.preview && ui.preview.count) {
      e.preventDefault();
      const pageNo = clamp(Number(pickPage.dataset.pdPageSelect) || 1, 1, ui.preview.count);
      if (ui.tool === 'crop') {
        ui.preview.focus = pageNo;
        paintCropStage();
        decoratePreview();
        return;
      }
      ui.preview.focus = pageNo;
      if (SPLIT_TOOLS.includes(ui.tool) || PICK_TOOLS.includes(ui.tool) || ui.tool === 'organize') {
        togglePagePick(pageNo - 1, e.shiftKey || e.metaKey || e.ctrlKey);
      }
      paintFocusPreview();
      decoratePreview();
      return;
    }

    const stripPage = e.target.closest('[data-pd-page]');
    if (stripPage && (ui.editor || ui.forms)) {
      const state = ui.tool === 'forms' ? ui.forms : ui.editor;
      if (!state) return;
      const total = state === ui.editor ? editorCount(state) : state.pages;
      state.page = clamp(Number(stripPage.dataset.pdPage), 1, total);
      state.selected = null;
      state.selectedText = null;
      if (state === ui.editor) state.propKey = '';
      refresh();
      return;
    }

    const textHit = e.target.closest('[data-pd-textedit]');
    if (textHit && ui.editor) {
      const ed = ui.editor;
      const key = textHit.dataset.pdTextedit;
      if (textHit.classList.contains('is-removed')) {
        e.preventDefault();
        const block = editorBlock(ed, key);
        if (block) { delete ed.textEdits[block.key]; refresh(); say('Original text restored.'); }
        return;
      }
      if (ed.selectedText !== key || ed.selected) {
        ed.selectedText = key;
        ed.selected = null;
        ed.propKey = '';
        paintEditorLayer();
        paintEditorInspector();
      }
      return;
    }

    const fieldButton = e.target.closest('[data-pd-select-field]');
    if (fieldButton && ui.forms) {
      ui.forms.selected = fieldButton.dataset.pdSelectField;
      const field = ui.forms.fields.find((item) => item.id === ui.forms.selected);
      if (field) ui.forms.page = field.page + 1;
      refresh();
      return;
    }

    const layer = e.target.closest('[data-pd-layer]');
    if (!layer) return;
    if (e.target.closest('[data-pd-item]')) return;
    const rect = layer.getBoundingClientRect();
    const xPct = clamp(((e.clientX - rect.left) / rect.width) * 100, 0, 98);
    const yPct = clamp(((e.clientY - rect.top) / rect.height) * 100, 0, 96);
    if (layer.dataset.pdLayer === 'editor') {
      if (ui.editor && ui.editor.pending === 'text') addEditorText(xPct, yPct);
      else if (ui.editor && ui.editor.pending === 'note') addEditorNote(xPct, yPct);
    } else if (ui.forms) {
      addField(xPct, yPct);
    }
  }

  function findDraggedItem() {
    if (!drag) return null;
    if (drag.kind === 'forms') {
      return ui.forms ? ui.forms.fields.find((field) => field.id === drag.id) : null;
    }
    return ui.editor ? ui.editor.items.find((item) => item.id === drag.id) : null;
  }

  function onPointerDown(e) {
    const el = e.target.closest('[data-pd-item]');
    if (!el) return;
    const layer = e.target.closest('[data-pd-layer]');
    if (!layer) return;
    const kind = layer.dataset.pdLayer === 'forms' ? 'forms' : 'items';
    const state = kind === 'forms' ? ui.forms : ui.editor;
    if (!state) return;
    const item = (kind === 'forms' ? state.fields : state.items).find((entry) => entry.id === el.dataset.pdItem);
    if (!item) return;
    state.selected = item.id;
    if (kind === 'items') {
      state.selectedText = null;
      state.propKey = '';
      paintEditorInspector();
    }
    drag = { id: item.id, kind, startX: e.clientX, startY: e.clientY, x: item.xPct, y: item.yPct, layer, moved: false, before: kind === 'items' ? editorSnapshot(state) : null };
    if (kind === 'items') el.classList.add('is-lifted');
    if (el.setPointerCapture) {
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    e.preventDefault();
  }

  function onPointerMove(e) {
    if (!drag) return;
    const rect = drag.layer.getBoundingClientRect();
    const item = findDraggedItem();
    if (!item || !rect.width) return;
    const x = clamp(drag.x + ((e.clientX - drag.startX) / rect.width) * 100, 0, 98);
    const y = clamp(drag.y + ((e.clientY - drag.startY) / rect.height) * 100, 0, 96);
    if (!drag.moved && (Math.abs(x - item.xPct) > 0.05 || Math.abs(y - item.yPct) > 0.05)) {
      drag.moved = true;
      if (drag.kind === 'items' && ui.editor) recordHistory(ui.editor, drag.before);
      const lifted = document.querySelector(`[data-pd-item="${drag.id}"]`);
      if (lifted) lifted.classList.add('is-dragging');
    }
    item.xPct = x;
    item.yPct = y;
    const node = document.querySelector(`[data-pd-item="${drag.id}"]`);
    if (node) { node.style.left = x + '%'; node.style.top = y + '%'; }
  }

  function onPointerUp() {
    if (!drag) return;
    const moved = drag.moved;
    const node = document.querySelector(`[data-pd-item="${drag.id}"]`);
    if (node) node.classList.remove('is-lifted', 'is-dragging');
    drag = null;
    if (!moved) refresh();
  }

  function onChange(e) {
    const el = e.target;
    if (el.id === 'pdHomeFile') {
      openHomeFiles(el.files);
      el.value = '';
      return;
    }
    if (el.id === 'pdFile') {
      addFiles(el.files);
      return;
    }
    if (el.id === 'pdImageInput' || el.id === 'pdSignInput') {
      const file = el.files && el.files[0];
      const ed = ui.editor;
      if (file && ed) {
        if (el.id === 'pdImageInput' && ed.pdfImageTarget) {
          const origForImg = editorOrig(ed);
          const entry = ((ed.pageImages && ed.pageImages[origForImg]) || []).find((img) => img.key === ed.pdfImageTarget);
          ed.pdfImageTarget = '';
          replacePdfImage(entry, file);
        } else if (el.id === 'pdImageInput' && ed.replaceTarget) {
          const rid = ed.replaceTarget;
          ed.replaceTarget = '';
          addEditorImage(file, false, rid);
        } else {
          addEditorImage(file, el.id === 'pdSignInput');
        }
      }
      el.value = '';
      return;
    }
    if (el.dataset && el.dataset.edFld && ui.editor) {
      applyEditorField(el);
      return;
    }
    if (el.id === 'pdMergeInput') {
      const files = [...(el.files || [])];
      el.value = '';
      const ed = ui.editor;
      if (!ed || !files.length) return;
      Promise.all(files.map((file) => file.arrayBuffer().then((buf) => ({ name: file.name || 'document.pdf', bytes: new Uint8Array(buf) })))).then((list) => {
        ed.mergeFiles = ed.mergeFiles || [];
        ed.mergeFiles.push(...list);
        paintEditorInspector();
        say(`${list.length} file${list.length === 1 ? '' : 's'} ready to merge.`);
      }).catch(() => { ed.error = 'One of those PDF files could not be read.'; refresh(); });
      return;
    }
    if (el.dataset && el.dataset.textProp && ui.editor) {
      const ed = ui.editor;
      const block = ed.selectedText ? editorBlock(ed, ed.selectedText) : null;
      if (!block) return;
      const edit = editFor(ed, block);
      const prop = el.dataset.textProp;
      if (prop === 'text') edit.text = el.value;
      else if (el.type === 'checkbox') edit.style[prop] = el.checked;
      else edit.style[prop] = ['fontFamily', 'align', 'color'].includes(prop) ? el.value : (Number(el.value) || 0);
      ed.propKey = '';
      paintEditorTextLayer();
      paintEditorInspector();
      return;
    }
    if (el.dataset && el.dataset.edProp && ui.editor) {
      const item = ui.editor.selected ? ui.editor.items.find((entry) => entry.id === ui.editor.selected) : null;
      if (!item) return;
      applyEdProp(item, el.dataset.edProp, el);
      ui.editor.propKey = '';
      paintEditorLayer();
      return;
    }
    if (el.id === 'pdFieldType' && ui.forms) {
      ui.forms.type = el.value;
      return;
    }
    if (el.dataset && el.dataset.pdOpt) {
      ui.options[el.dataset.pdOpt] = el.value;
      if (el.tagName === 'SELECT') refresh();
      return;
    }
    if (el.dataset && el.dataset.fieldProp && ui.forms) {
      const field = ui.forms.fields.find((entry) => entry.id === ui.forms.selected);
      if (!field) return;
      field[el.dataset.fieldProp] = el.value;
      if (el.dataset.fieldProp === 'name') paintFormLayer();
      return;
    }
  }

  function applyEditorField(el) {
    const ed = ui.editor;
    if (!ed) return;
    const key = el.dataset.edFld;
    if (key === 'extractRange') { ed.extractRange = el.value; return; }
    if (key && key.indexOf('crop-') === 0) {
      const side = key.slice(5);
      if (!['left', 'right', 'top', 'bottom'].includes(side)) return;
      ed.crop = ed.crop || { left: 0, right: 0, top: 0, bottom: 0 };
      ed.crop[side] = Math.max(0, Number(el.value) || 0);
      paintCropVeil();
    }
  }

  /* drag a page thumbnail to change the page order */
  let pdThumbDrag = null;

  function clearThumbDrop() {
    document.querySelectorAll('.pd-estrip-page.is-drop-before, .pd-estrip-page.is-drop-after').forEach((node) => {
      node.classList.remove('is-drop-before', 'is-drop-after');
    });
  }

  function onThumbDragStart(e) {
    const thumb = e.target.closest && e.target.closest('.pd-estrip-page[data-pd-drag]');
    if (!thumb || !ui.editor || ui.editor.busy) return;
    pdThumbDrag = { from: Number(thumb.dataset.pdDrag) || 0 };
    thumb.classList.add('is-dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', 'pd-page:' + pdThumbDrag.from); } catch (err) { /* ignore */ }
    }
  }

  function onThumbDragOver(e) {
    if (!pdThumbDrag || !ui.editor) return;
    const thumb = e.target.closest && e.target.closest('.pd-estrip-page[data-pd-drag]');
    if (!thumb) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    if (Number(thumb.dataset.pdDrag) === pdThumbDrag.from) { clearThumbDrop(); return; }
    const rect = thumb.getBoundingClientRect();
    const after = e.clientY > rect.top + rect.height / 2;
    clearThumbDrop();
    thumb.classList.add(after ? 'is-drop-after' : 'is-drop-before');
  }

  function onThumbDrop(e) {
    if (!pdThumbDrag || !ui.editor) return;
    const thumb = e.target.closest && e.target.closest('.pd-estrip-page[data-pd-drag]');
    if (!thumb) return;
    e.preventDefault();
    const ed = ui.editor;
    const from = pdThumbDrag.from;
    const to = Number(thumb.dataset.pdDrag) || 0;
    const rect = thumb.getBoundingClientRect();
    const after = e.clientY > rect.top + rect.height / 2;
    clearThumbDrop();
    pdThumbDrag = null;
    document.querySelectorAll('.pd-estrip-page.is-dragging').forEach((n) => n.classList.remove('is-dragging'));
    if (!ed.order || !ed.order.length || from === to || from < 0 || from >= ed.order.length) return;
    const curOrig = editorOrig(ed);
    const order = ed.order.slice();
    const targetOrig = order[to];
    const [moved] = order.splice(from, 1);
    let at = order.indexOf(targetOrig);
    if (at < 0) at = after ? order.length : 0;
    else if (after) at += 1;
    recordHistory(ed);
    order.splice(at, 0, moved);
    ed.order = order;
    ed.page = Math.max(1, order.indexOf(curOrig) + 1);
    ed.selected = null;
    ed.selectedText = null;
    refresh();
    say(`Page moved to position ${at + 1}.`);
  }

  function onThumbDragEnd() {
    pdThumbDrag = null;
    clearThumbDrop();
    document.querySelectorAll('.pd-estrip-page.is-dragging').forEach((n) => n.classList.remove('is-dragging'));
  }

  function applyEdProp(item, prop, el) {
    if (prop === 'size' || prop === 'wPct' || prop === 'hPct' || prop === 'indentLeft' || prop === 'indentFirst' || prop === 'indentRight' || prop === 'lineHeight') {
      item[prop] = Number(el.value) || (prop === 'indentFirst' || prop === 'indentLeft' || prop === 'indentRight' ? 0 : prop === 'lineHeight' ? 1.25 : prop === 'wPct' ? 32 : 12);
    } else if (prop === 'bold' || prop === 'italic') {
      item[prop] = el.checked;
    } else {
      item[prop] = el.value;
    }
  }

  function onInput(e) {
    const el = e.target;
    if (el.dataset && el.dataset.pdTextedit && ui.editor) {
      const ed = ui.editor;
      const block = editorBlock(ed, el.dataset.pdTextedit);
      if (!block || el.classList.contains('is-removed')) return;
      const edit = editFor(ed, block);
      const startKey = 'textedit:' + block.key;
      if (ed.propKey !== startKey) { recordHistory(ed); ed.propKey = startKey; }
      edit.text = String(el.innerText || '').replace(/\r/g, '').replace(/\n+$/, '');
      edit.removed = false;
      el.classList.toggle('is-dirty', isEditDirty(block, edit));
      const ta = document.querySelector('#pdInspector [data-text-prop="text"]');
      if (ta && document.activeElement !== ta) ta.value = edit.text;
      paintEditorInspector();
      return;
    }
    if (el.dataset && el.dataset.pdOpt) {
      ui.options[el.dataset.pdOpt] = el.value;
      if (ui.tool === 'crop') updateCropVeil();
      scheduleDecorate();
      return;
    }
    if (el.dataset && el.dataset.edFld && ui.editor) {
      applyEditorField(el, true);
      return;
    }
    if (el.dataset && el.dataset.textProp && ui.editor) {
      const ed = ui.editor;
      const block = ed.selectedText ? editorBlock(ed, ed.selectedText) : null;
      if (!block) return;
      const edit = editFor(ed, block);
      const prop = el.dataset.textProp;
      const startKey = 'text:' + block.key + ':' + prop;
      if (ed.propKey !== startKey) { recordHistory(ed); ed.propKey = startKey; }
      if (prop === 'text') { edit.text = el.value; edit.removed = false; }
      else if (el.type === 'checkbox') edit.style[prop] = el.checked;
      else edit.style[prop] = ['fontFamily', 'align', 'color'].includes(prop) ? el.value : (Number(el.value) || 0);
      paintEditorTextLayer();
      syncEditorToolbar();
      return;
    }
    if (el.dataset && el.dataset.edProp && ui.editor) {
      const item = ui.editor.items.find((entry) => entry.id === ui.editor.selected);
      if (!item) return;
      const prop = el.dataset.edProp;
      const startKey = 'item:' + item.id + ':' + prop;
      if (ui.editor.propKey !== startKey) { recordHistory(ui.editor); ui.editor.propKey = startKey; }
      applyEdProp(item, prop, el);
      paintEditorLayer();
      syncEditorToolbar();
      return;
    }
    if (el.dataset && el.dataset.fieldProp && ui.forms) {
      const field = ui.forms.fields.find((entry) => entry.id === ui.forms.selected);
      if (!field) return;
      field[el.dataset.fieldProp] = el.type === 'number' ? Number(el.value) : el.value;
      if (el.dataset.fieldProp === 'name') paintFormLayer();
    }
  }

  function onDrop(e) {
    const zone = e.target.closest('[data-pd-drop]');
    if (!zone) return;
    e.preventDefault();
    zone.classList.remove('over');
    const files = e.dataTransfer && e.dataTransfer.files;
    if (!files || !files.length) return;
    if (zone.dataset.pdDrop === 'home') openHomeFiles(files);
    else addFiles(files);
  }

  function onDragOver(e) {
    const zone = e.target.closest('[data-pd-drop]');
    if (!zone) return;
    e.preventDefault();
    zone.classList.add('over');
  }

  function onDragLeave(e) {
    const zone = e.target.closest('[data-pd-drop]');
    if (zone) zone.classList.remove('over');
  }

  function boot() {
    window.addEventListener('resize', () => {
      if (ui.editor) paintEditorTextLayer();
    });
    document.addEventListener('dragstart', onThumbDragStart);
    document.addEventListener('dragover', onThumbDragOver);
    document.addEventListener('drop', onThumbDrop);
    document.addEventListener('dragend', onThumbDragEnd);
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    document.addEventListener('input', onInput);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerUp);
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('dragleave', onDragLeave);
    document.addEventListener('drop', onDrop);
    document.addEventListener('focusin', (e) => {
      if (!ui.editor) return;
      const el = e.target;
      if (el && el.matches && el.matches('input, textarea, select')) ui.editor.propKey = '';
      if (el && el.matches && el.matches('[data-pd-textedit]')) ui.editor.propKey = '';
    });
    document.addEventListener('keydown', (e) => {
      const el = e.target;
      if (e.key === 'Enter' && el && el.dataset && el.dataset.pdTextedit && !e.shiftKey && ui.editor) {
        e.preventDefault();
        try { document.execCommand('insertLineBreak'); } catch (err) { /* older browsers */ }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && ui.editor) {
        const tag = el && el.tagName ? el.tagName : '';
        const editing = tag === 'INPUT' || tag === 'TEXTAREA' || (el && el.isContentEditable);
        if (editing) return;
        e.preventDefault();
        undoEditor();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z' && ui.editor) {
        const tag = el && el.tagName ? el.tagName : '';
        const editing = tag === 'INPUT' || tag === 'TEXTAREA' || (el && el.isContentEditable);
        if (editing) return;
        e.preventDefault();
        redoEditor();
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  function summary(ids) {
    return (ids || Object.keys(TOOLS)).map((id) => {
      const tool = TOOLS[id];
      return tool ? { id, label: tool.label, icon: tool.icon } : null;
    }).filter(Boolean);
  }

  return { handles, mount, openBytes, summary, count: Object.keys(TOOLS).length };
})();

if (typeof window !== 'undefined') window.PDFStudioUI = PDFStudioUI;
