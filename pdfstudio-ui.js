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
      label: 'Fill & Sign', icon: 'signature', groups: ['most', 'edit'],
      copy: 'Add a signature, date or typed answers on top of any page.',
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
  };

  const GROUPS = [
    ['most', 'Most popular'],
    ['merge', 'Merge'],
    ['split', 'Split'],
    ['edit', 'Edit & sign'],
    ['convert', 'Convert'],
    ['organise', 'Organise'],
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

  function resetToolState(tool) {
    ui.tool = tool;
    ui.files = [];
    ui.results = [];
    ui.error = '';
    ui.busy = false;
    ui.editor = null;
    ui.forms = null;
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

      <div class="pd-catalog">
        ${GROUPS.map(([id, label]) => {
          const tools = Object.entries(TOOLS).filter(([, tool]) => tool.groups.includes(id));
          if (!tools.length) return '';
          return `<section class="pd-group">
            <h2 class="pd-group-label">${esc(label)}</h2>
            <div class="pd-tools-grid">
              ${tools.map(([toolId, tool], index) => `
                <a class="pd-tool tone-${index % 4}" href="#/pdftools/${toolId}">
                  <span class="pd-tool-ico">${ic(tool.icon)}</span>
                  <b>${esc(tool.label)}</b>
                  <p>${esc(tool.copy)}</p>
                </a>`).join('')}
            </div>
          </section>`;
        }).join('')}
      </div>

      <p class="pd-privacy">${ic('shield')} Files are opened and changed in this browser tab. Nothing is uploaded, and closing the tab clears them.</p>
    </div>`;
  }

  /* ============================================================
     Workbench
     ============================================================ */
  function dropzone(multi) {
    const tool = TOOLS[ui.tool] || TOOLS.editor;
    return `<label class="pd-drop" data-pd-drop>
      <input type="file" id="pdFile" accept="application/pdf,.pdf" ${multi ? 'multiple' : ''} hidden />
      <span class="pd-drop-badge">${ic('upload')}</span>
      <b>${ui.files.length ? 'Add another PDF' : 'Drop a PDF here'}</b>
      <small>or click to choose · up to 120 MB${multi ? ' each' : ''}</small>
      <span class="pd-drop-hint">${esc(tool.copy)}</span>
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
            <span class="pd-file-ico">${ic(result.ext === 'doc' ? 'doc' : result.ext === 'pdf' ? 'pdf' : 'image')}</span>
            <span class="pd-file-copy"><b>${esc(result.name)}</b><small>${fmtBytes(result.blob.size)}</small></span>
            <button class="btn mini" type="button" data-pd-action="download" data-index="${index}">${ic('download')} Download</button>
          </div>`).join('')}
      </div>
      ${ui.results.length > 1 ? `<button class="btn primary block-btn" type="button" data-pd-action="download-all">Download all ${ui.results.length}</button>` : ''}
      <button class="btn ghost block-btn" type="button" data-pd-action="reset-tool">Start again</button>
    </section>`;
  }

  function viewWork(toolId) {
    const tool = TOOLS[toolId];
    return `
    <div class="page wide pd-page">
      <header class="page-head">
        <div>
          <p class="kicker">PDF studio</p>
          <h1>${esc(tool.label)}</h1>
          <p class="lede">${esc(tool.copy)}</p>
        </div>
        <div class="page-actions">
          <a class="btn ghost" href="#/pdftools">← All PDF tools</a>
        </div>
      </header>

      <div class="pd-work-grid">
        <section class="ipanel">
          <h3>File</h3>
          ${fileList()}
          ${ui.files.length ? `<div class="pd-add-more"><label class="btn mini ghost" for="pdFile">${ic('plus')} ${tool.multi ? 'Add another' : 'Replace file'}</label></div>` : ''}
          ${dropzone(!!tool.multi)}
        </section>

        <section class="ipanel">
          <h3>Options</h3>
          ${optionsHtml(toolId)}
          ${ui.error ? `<p class="pd-error">${esc(ui.error)}</p>` : ''}
          <button class="btn primary block-btn" type="button" data-pd-action="run" ${ui.busy ? 'disabled' : ''}>
            ${ui.busy ? 'Working…' : `${ic('bolt')} ${esc(tool.label)}`}
          </button>
          <p class="hint">Runs in this tab. The file is never uploaded.</p>
        </section>
      </div>

      ${resultHtml()}
    </div>`;
  }

  /* ============================================================
     Editor
     ============================================================ */
  function blankEditor() {
    return {
      bytes: null, name: '', reader: null, pages: 0, page: 1,
      pageW: 0, pageH: 0, items: [], selected: null, pending: '',
      busy: false, loading: false, error: '', paintToken: 0,
    };
  }

  function viewEditor(toolId) {
    const ed = ui.editor;
    const title = TOOLS[toolId].label;
    if (!ed || !ed.bytes) {
      return `
      <div class="page wide pd-page">
        <header class="page-head">
          <div><p class="kicker">PDF studio</p><h1>${esc(title)}</h1>
          <p class="lede">${esc(TOOLS[toolId].copy)}</p></div>
          <div class="page-actions"><a class="btn ghost" href="#/pdftools">← All PDF tools</a></div>
        </header>
        <div class="pd-work-grid">
          <section class="ipanel"><h3>Open a PDF</h3>${dropzone(false)}${ui.error ? `<p class="pd-error">${esc(ui.error)}</p>` : ''}</section>
          <section class="ipanel"><h3>How it works</h3>
            <ol class="pd-steps">
              <li>Select <b>Text</b>, then click the page to place a line of text.</li>
              <li>Add an image or a signature from your files.</li>
              <li>Drag anything to move it. Download writes a flat PDF.</li>
            </ol>
            <p class="hint">Signing here is a visual signature. For a signature field other people can fill, use Create Forms.</p>
          </section>
        </div>
      </div>`;
    }
    if (ed.loading) {
      return `<div class="page wide pd-page"><div class="pd-loading">${ic('pdf')} Opening the PDF…</div></div>`;
    }
    const selected = ed.items.find((item) => item.id === ed.selected) || null;
    return `
    <div class="page wide pd-page pd-editor-page">
      <header class="page-head">
        <div><p class="kicker">PDF studio</p><h1>${esc(title)}</h1><p class="lede">${esc(ed.name)} · ${ed.pages} page${ed.pages === 1 ? '' : 's'}</p></div>
        <div class="page-actions">
          <a class="btn ghost" href="#/pdftools">← All PDF tools</a>
          <button class="btn" type="button" data-pd-action="close-doc">Change file</button>
          <button class="btn primary" type="button" data-pd-action="save-editor" ${ed.busy ? 'disabled' : ''}>${ic('download')} ${ed.busy ? 'Saving…' : 'Download PDF'}</button>
        </div>
      </header>

      <div class="pd-editor-bar">
        <div class="pd-editor-tools">
          <button class="btn mini ${ed.pending === 'text' ? 'primary' : ''}" type="button" data-pd-action="add-text">${ic('plus')} Text</button>
          <label class="btn mini" for="pdImageInput">${ic('image')} Image</label>
          <input type="file" id="pdImageInput" accept="image/png,image/jpeg" hidden />
          <label class="btn mini" for="pdSignInput">${ic('signature')} Signature</label>
          <input type="file" id="pdSignInput" accept="image/png,image/jpeg" hidden />
          <span class="pd-editor-tip">${ed.pending === 'text' ? 'Click the page to place the text.' : 'Click an item to edit it, or drag to move.'}</span>
        </div>
        <div class="pd-editor-nav">
          <button class="icon-btn" type="button" data-pd-action="prev-page" ${ed.page <= 1 ? 'disabled' : ''} title="Previous page">${ic('chevronLeft')}</button>
          <span>Page ${ed.page} of ${ed.pages}</span>
          <button class="icon-btn" type="button" data-pd-action="next-page" ${ed.page >= ed.pages ? 'disabled' : ''} title="Next page">${ic('chevronRight')}</button>
        </div>
      </div>

      ${ed.error ? `<p class="pd-error">${esc(ed.error)}</p>` : ''}

      <div class="pd-editor-grid">
        <div class="pd-stage">
          <div class="pd-canvas-wrap">
            <canvas id="pdCanvas" aria-label="Page preview"></canvas>
            <div class="pd-layer" id="pdLayer" data-pd-layer="editor"></div>
          </div>
        </div>
        <aside class="ipanel pd-inspector">
          <h3>Selected item</h3>
          ${selected ? `
            ${selected.type === 'text' ? `
              ${optField('Text', `<textarea rows="3" data-ed-prop="text">${esc(selected.text)}</textarea>`)}
              <div class="pd-opt-grid">
                ${optField('Size', `<input type="number" min="6" max="96" data-ed-prop="size" value="${selected.size}" />`)}
                ${optField('Colour', `<input type="color" data-ed-prop="color" value="${esc(selected.color)}" />`)}
              </div>
              <div class="pd-inline-checks">
                <label class="icheck"><input type="checkbox" data-ed-prop="bold" ${selected.bold ? 'checked' : ''} /> <span>Bold</span></label>
                <label class="icheck"><input type="checkbox" data-ed-prop="italic" ${selected.italic ? 'checked' : ''} /> <span>Italic</span></label>
              </div>` : `
              <div class="pd-opt-grid">
                ${optField('Width %', `<input type="number" min="2" max="100" step="0.5" data-ed-prop="wPct" value="${selected.wPct}" />`)}
                ${optField('Height %', `<input type="number" min="2" max="100" step="0.5" data-ed-prop="hPct" value="${selected.hPct}" />`)}
              </div>`}
            <button class="btn mini danger block-btn" type="button" data-pd-action="delete-item">${ic('trash')} Remove item</button>
          ` : `<p class="ihint">Nothing selected. Add text, an image or a signature, then click it to fine-tune. Drag items to move them.</p>`}
          <h3>Pages</h3>
          <p class="ihint small">${ed.items.length} placed item${ed.items.length === 1 ? '' : 's'} across this document.</p>
        </aside>
      </div>
    </div>`;
  }

  let drag = null;

  function itemStyle(item, layerWidth, pageW) {
    if (item.type === 'text') {
      const font = Math.max(6, (Number(item.size) || 12) * (layerWidth / (pageW || 612)));
      return `left:${item.xPct}%;top:${item.yPct}%;color:${item.color || '#111111'};font-size:${font}px;font-weight:${item.bold ? 600 : 400};font-style:${item.italic ? 'italic' : 'normal'}`;
    }
    return `left:${item.xPct}%;top:${item.yPct}%;width:${item.wPct}%;height:${item.hPct}%`;
  }

  function paintEditorLayer() {
    const ed = ui.editor;
    const layer = document.getElementById('pdLayer');
    if (!ed || !layer) return;
    const width = layer.clientWidth || 612;
    layer.innerHTML = ed.items.filter((item) => item.page === ed.page - 1).map((item) => {
      const selected = item.id === ed.selected ? ' sel' : '';
      if (item.type === 'text') {
        return `<div class="pd-item pd-item-text${selected}" data-pd-item="${item.id}" style="${itemStyle(item, width, ed.pageW)}">${esc(item.text)}</div>`;
      }
      return `<div class="pd-item pd-item-img${selected}" data-pd-item="${item.id}" style="${itemStyle(item, width, ed.pageW)}"><img src="${esc(item.dataUrl)}" alt="${esc(item.label || 'Image')}" /></div>`;
    }).join('');
  }

  async function paintEditorStage() {
    const ed = ui.editor;
    if (!ed || !ed.bytes || !ed.reader) return;
    const canvas = document.getElementById('pdCanvas');
    if (!canvas) return;
    const token = ++ed.paintToken;
    try {
      const { canvas: source } = await E.renderPage(ed.reader, ed.page, 1.5);
      if (token !== ed.paintToken || !document.body.contains(canvas)) return;
      canvas.width = source.width;
      canvas.height = source.height;
      canvas.getContext('2d').drawImage(source, 0, 0);
      const page = await ed.reader.getPage(ed.page);
      const viewport = page.getViewport({ scale: 1 });
      ed.pageW = viewport.width;
      ed.pageH = viewport.height;
      paintEditorLayer();
    } catch (err) {
      ed.error = err.message;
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
    const item = {
      id: 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      type: 'text', page: ed.page - 1, xPct, yPct,
      text: 'Text', size: 14, color: '#111111', bold: false, italic: false,
    };
    ed.items.push(item);
    ed.selected = item.id;
    ed.pending = '';
    refresh();
  }

  function addEditorImage(file, isSignature) {
    const ed = ui.editor;
    if (!ed || !file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const image = new Image();
      image.onload = () => {
        const wPct = isSignature ? 28 : 26;
        const naturalH = (wPct / 100) * (ed.pageW || 612) * (image.height / image.width);
        const hPct = (naturalH / (ed.pageH || 792)) * 100;
        const item = {
          id: 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
          type: 'image', page: ed.page - 1,
          xPct: isSignature ? 56 : 20, yPct: isSignature ? 72 : 30,
          wPct, hPct: Math.max(2, hPct), dataUrl, label: isSignature ? 'Signature' : 'Image',
        };
        ed.items.push(item);
        ed.selected = item.id;
        refresh();
      };
      image.onerror = () => { ed.error = 'That image could not be read.'; refresh(); };
      image.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  async function saveEditor() {
    const ed = ui.editor;
    if (!ed || !ed.bytes) return;
    ed.busy = true;
    ed.error = '';
    refresh();
    try {
      const bytes = await E.applyOverlays(ed.bytes, ed.items);
      download(`${baseName(ed.name)}-edited.pdf`, bytes);
      say('Edited PDF downloaded.');
    } catch (err) {
      ed.error = err.message;
    } finally {
      ed.busy = false;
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
        <div class="pd-work-grid">
          <section class="ipanel"><h3>Open a PDF</h3>${dropzone(false)}${ui.error ? `<p class="pd-error">${esc(ui.error)}</p>` : ''}</section>
          <section class="ipanel"><h3>How it works</h3>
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
      case 'toword':
        return E.toWord(first.bytes, baseName(first.name));
      case 'toimages':
        return E.toImages(first.bytes, { format: options.format, scale: Number(options.scale) });
      default:
        throw new Error('That tool is not available.');
    }
  }

  const OUTPUT_SUFFIX = {
    delete: 'trimmed', extract: 'pages', merge: 'merged', alternate: 'alternate',
    split: 'part', 'split-pages': 'part', 'split-half': 'halves', 'split-size': 'part',
    'split-text': 'section', 'split-bookmarks': 'chapter', toimages: 'image',
    crop: 'cropped', rotate: 'rotated', organize: 'organised', compress: 'compressed',
  };

  function toResults(output, first, toolId) {
    const base = baseName(first.name);
    const suffix = OUTPUT_SUFFIX[toolId] || 'processed';
    if (output instanceof Blob) {
      const ext = output.type === 'application/msword' ? 'doc' : 'pdf';
      return [{ name: `${base}.${ext}`, blob: output, ext }];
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
  async function addFiles(fileList) {
    if (!fileList || !fileList.length) return;
    const tool = TOOLS[ui.tool] || TOOLS.editor;
    if (!tool.multi) {
      ui.files = [];
      ui.editor = null;
      ui.forms = null;
    }
    ui.error = '';
    for (const file of Array.from(fileList)) {
      if (file.size > MAX_BYTES) {
        ui.error = `${file.name} is larger than 120 MB.`;
        continue;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const header = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]);
      if (header !== '%PDF-') {
        ui.error = `${file.name} is not a PDF.`;
        continue;
      }
      if (!tool.multi) ui.files = [];
      ui.files.push({ name: file.name, size: file.size, bytes });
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
        refresh();
        return;
      case 'add-text': {
        const ed = ui.editor;
        if (!ed) return;
        ed.pending = ed.pending === 'text' ? '' : 'text';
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
        state.page = clamp(state.page + (action === 'next-page' ? 1 : -1), 1, state.pages);
        state.selected = null;
        refresh();
        return;
      }
      case 'delete-item': {
        const ed = ui.editor;
        if (!ed) return;
        ed.items = ed.items.filter((item) => item.id !== ed.selected);
        ed.selected = null;
        refresh();
        return;
      }
      case 'save-editor':
        saveEditor();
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
    drag = { id: item.id, kind, startX: e.clientX, startY: e.clientY, x: item.xPct, y: item.yPct, layer, moved: false };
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
    if (Math.abs(x - item.xPct) > 0.05 || Math.abs(y - item.yPct) > 0.05) drag.moved = true;
    item.xPct = x;
    item.yPct = y;
    const node = document.querySelector(`[data-pd-item="${drag.id}"]`);
    if (node) { node.style.left = x + '%'; node.style.top = y + '%'; }
  }

  function onPointerUp() {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    if (!moved) refresh();
  }

  function onChange(e) {
    const el = e.target;
    if (el.id === 'pdFile') {
      addFiles(el.files);
      return;
    }
    if (el.id === 'pdImageInput' || el.id === 'pdSignInput') {
      const file = el.files && el.files[0];
      if (file) addEditorImage(file, el.id === 'pdSignInput');
      el.value = '';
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

  function onInput(e) {
    const el = e.target;
    if (el.dataset && el.dataset.pdOpt) {
      ui.options[el.dataset.pdOpt] = el.value;
      return;
    }
    if (el.dataset && el.dataset.edProp && ui.editor) {
      const item = ui.editor.items.find((entry) => entry.id === ui.editor.selected);
      if (!item) return;
      const prop = el.dataset.edProp;
      if (prop === 'size') item.size = Number(el.value) || 12;
      else if (prop === 'bold' || prop === 'italic') item[prop] = el.checked;
      else item[prop] = el.type === 'number' ? Number(el.value) : el.value;
      paintEditorLayer();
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
    if (files && files.length) addFiles(files);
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
