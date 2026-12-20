/* ============================================================
   QuickDoc tools — document scanner, clean-up, OCR and EXIF JPEG export
   ============================================================ */
'use strict';

const ScanView = (() => {
  const S = {
    img: null,
    rot: 0,
    crop: null,          // {x,y,w,h} in processed (rotated) pixels
    brightness: 0,
    contrast: 0,
    gray: false,
    bw: false,
    shadow: false,
    deskew: 0,
    threshold: 165,
    fileName: 'scan',
    ocrText: '',
    busy: false,
    drag: null,
    pdf: null,           // { reader, count, name, bytes }
    pages: [],           // [{ n, src }] thumbnails of the open PDF
    picked: new Set(),   // selected PDF pages for text extraction
    activePage: 0,       // page shown on the canvas (0 = image or none)
    pageCache: new Map(), // rendered page → HTMLImageElement
  };

  const MAX_SOURCE = 2200;

  function html() {
    return `
    <div class="page scan-page">
      <header class="page-head">
        <div>
          <p class="kicker">Tool</p>
          <h1>Scan &amp; OCR</h1>
          <p class="lede">Photograph or upload a page, straighten it, push it to clean black-and-white, then read the text or attach it to a document as an annexure.</p>
        </div>
        <div class="page-actions">
          <label class="btn primary" for="scanFile">Choose image or PDF</label>
          <input type="file" id="scanFile" accept="image/*,application/pdf,.pdf" hidden />
          <button class="btn" type="button" data-scan="camera">Use camera</button>
          <input type="file" id="scanCamera" accept="image/*" capture="environment" hidden />
        </div>
      </header>

      <div class="scan-grid">
        <div class="scan-main">
          <section class="card scan-stage">
            <div id="scanDrop" class="scan-empty">
              <div class="scan-empty-icon">⌗</div>
              <b>Drop a page or a PDF here</b>
              <p>JPG, PNG or the photo of any paper — or a PDF to read its pages.</p>
              <div class="row-btns">
                <label class="btn" for="scanFile">Browse files</label>
                <button class="btn" type="button" data-scan="camera">Use camera</button>
              </div>
            </div>
            <div id="scanCanvasWrap" class="scan-canvas-wrap" hidden>
              <canvas id="scanCanvas"></canvas>
              <div id="cropBox" class="crop-box" hidden></div>
              <p class="scan-tip">Drag on the page to crop · shift-drag is not needed, just draw a box</p>
            </div>
          </section>

          <section class="card scan-pages" id="scanPagesCard" hidden>
            <div class="scan-pages-head">
              <div>
                <h2>PDF pages</h2>
                <p class="hint" id="scanPagesNote">Pick the pages to read. Click a thumbnail to open it for clean-up and export.</p>
              </div>
              <div class="scan-pages-tools">
                <button class="btn mini ghost" type="button" data-scan="pages-all">Select all</button>
                <button class="btn mini ghost" type="button" data-scan="pages-none">Clear</button>
                <span class="scan-pages-count" id="scanPagesCount"></span>
              </div>
            </div>
            <div class="scan-pages-grid" id="scanPagesGrid"></div>
          </section>

          <section class="card scan-recent" id="scanRecentCard" hidden>
            <div class="scan-recent-head">
              <h2>Recent documents</h2>
              <a href="#/documents">All documents →</a>
            </div>
            <div class="scan-recent-list" id="scanRecent"></div>
          </section>
        </div>

        <aside class="card scan-controls">
          <h2>Clean-up</h2>
          <div class="scan-btns">
            <button class="btn mini" data-scan="rot-l">⟲ Rotate</button>
            <button class="btn mini" data-scan="rot-r">⟳ Rotate</button>
            <button class="btn mini" data-scan="crop-reset">Reset crop</button>
            <button class="btn mini" data-scan="reset">Reset all</button>
          </div>
          <div class="scan-btns">
            <button class="btn mini" type="button" data-scan="shadow" aria-pressed="false" title="Even out phone shadows across the page">Remove shadow</button>
            <button class="btn mini" type="button" data-scan="deskew" title="Find and straighten a tilted page">Auto-deskew</button>
          </div>

          <label class="field"><span>Brightness <b data-out="brightness">0</b></span>
            <input type="range" min="-100" max="100" value="0" data-scan="brightness" />
          </label>
          <label class="field"><span>Contrast <b data-out="contrast">0</b></span>
            <input type="range" min="-100" max="100" value="0" data-scan="contrast" />
          </label>
          <label class="check"><input type="checkbox" data-scan="gray" /> <span>Greyscale</span></label>
          <label class="check"><input type="checkbox" data-scan="bw" /> <span>High-contrast black &amp; white</span></label>
          <label class="field"><span>Threshold <b data-out="threshold">165</b></span>
            <input type="range" min="60" max="240" value="165" data-scan="threshold" />
          </label>
          <button class="btn ghost block-btn" data-scan="enhance">Auto-enhance</button>

          <h2>Export</h2>
          <div class="row-btns">
            <button class="btn" data-scan="jpg">Download JPG</button>
            <button class="btn" data-scan="png">Download PNG</button>
          </div>
          <p class="hint">JPG exports carry EXIF: description, artist, software and capture date.</p>

          <h2>Text out</h2>
          <label class="field"><span>Text language</span>
            <select id="ocrLang" aria-label="Text language">
              <option value="eng">English</option>
              <option value="eng+hin">English + Hindi</option>
              <option value="hin">Hindi</option>
              <option value="spa">Spanish</option>
              <option value="fra">French</option>
              <option value="deu">German</option>
              <option value="ara">Arabic</option>
              <option value="por">Portuguese</option>
              <option value="ita">Italian</option>
              <option value="rus">Russian</option>
              <option value="tam">Tamil</option>
              <option value="tel">Telugu</option>
              <option value="ben">Bengali</option>
              <option value="jpn">Japanese</option>
              <option value="chi_sim">Chinese (simplified)</option>
            </select>
          </label>
          <button class="btn block-btn primary" data-scan="ocr">Extract text</button>
          <label class="check"><input type="checkbox" id="ocrUseAi" checked /> <span>Use the local AI cleanup when it is ready</span></label>
          <p class="hint">OCR works without AI. When the local AI is already cached, it also cleans the recognised text on this device.</p>
          <div id="ocrStatus" class="hint"></div>
          <div class="ocr-bar" aria-hidden="true"><i id="ocrBar"></i></div>
          <textarea id="ocrText" rows="7" placeholder="Recognised text appears here…"></textarea>
          <div class="ocr-meta" id="ocrMeta"></div>
          <div class="row-btns ocr-out">
            <button class="btn mini primary" type="button" data-scan="ai-clean" title="Clean OCR artefacts and structure the text with local AI">✨ Clean &amp; structure with AI</button>
            <button class="btn mini" type="button" data-scan="ocr-copy">Copy text</button>
            <button class="btn mini ghost" type="button" data-scan="ocr-txt">Download TXT</button>
            <button class="btn mini ghost" type="button" data-scan="ocr-docx">Download Word</button>
          </div>
          <div id="ocrChips" class="token-chips"></div>
          <p class="hint">A PDF with a text layer is read instantly. A scanned PDF or photo is read with OCR — the engine loads once (about 5 MB) and stays ready.</p>

          <h2>Attach to a document</h2>
          <select id="scanDoc" aria-label="Document to attach the scan to"></select>
          <button class="btn block-btn" data-scan="attach">Attach current image as annexure</button>
          <p class="hint">Annexures print on their own A4 page after the document.</p>
        </aside>
      </div>
    </div>`;
  }

  /* ---------------- mounting ---------------- */
  function mount() {
    const fileInput = document.getElementById('scanFile');
    const camInput = document.getElementById('scanCamera');
    const drop = document.getElementById('scanDrop');

    if (fileInput) fileInput.addEventListener('change', (e) => pick(e.target.files && e.target.files[0]));
    if (camInput) camInput.addEventListener('change', (e) => pick(e.target.files && e.target.files[0]));

    if (drop) {
      ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
      ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
      drop.addEventListener('drop', (e) => {
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) pick(file);
      });
    }

    const docSelect = document.getElementById('scanDoc');
    if (docSelect && window.__reamDocs) {
      const opts = window.__reamDocs;
      docSelect.innerHTML = opts.map((d) => `<option value="${d.id}">${esc(d.label)}</option>`).join('') || '<option value="">No documents yet</option>';
    }
    renderRecent();

    document.removeEventListener('click', onScanClick);
    document.removeEventListener('input', onScanInput);
    document.removeEventListener('change', onScanChange);
    document.addEventListener('click', onScanClick);
    document.addEventListener('input', onScanInput);
    document.addEventListener('change', onScanChange);

    const canvas = document.getElementById('scanCanvas');
    if (canvas) {
      canvas.addEventListener('pointerdown', startCrop);
      canvas.addEventListener('pointermove', moveCrop);
      canvas.addEventListener('pointerup', endCrop);
      canvas.addEventListener('pointercancel', endCrop);
    }
    draw();
  }

  /* ---------------- recent documents ---------------- */
  function renderRecent() {
    const card = document.getElementById('scanRecentCard');
    const holder = document.getElementById('scanRecent');
    if (!card || !holder) return;
    card.hidden = false;
    const docs = Array.isArray(window.__reamDocs) ? window.__reamDocs : [];
    if (!docs.length) {
      holder.innerHTML = mascotScene({
        compact: true,
        title: 'No documents yet',
        copy: 'Once you make a payslip, letter or certificate it shows up here, ready to receive a scan.',
        actions: '<a class="btn mini primary" href="#/new/payslip">Make a document</a><a class="btn mini ghost" href="#/documents">Library</a>',
      });
      return;
    }
    const shown = docs.slice(0, 6);
    holder.innerHTML = shown.map((d) => `
      <div class="scan-recent-row">
        <span class="scan-recent-ico">${typeIcon(d.type)}</span>
        <span class="scan-recent-copy">
          <b>${esc(d.title)}</b>
          <small>${esc([d.person, d.date, d.ref].filter(Boolean).join(' · '))}</small>
        </span>
        <span class="scan-recent-actions">
          <button class="btn mini" type="button" data-scan="recent-attach" data-id="${esc(d.id)}" title="Attach the current scan to this document">Attach</button>
          <a class="icon-btn" href="#/doc/${esc(d.id)}" title="Open this document">${icon('arrowRight')}</a>
        </span>
      </div>`).join('') + (docs.length > shown.length
      ? `<a class="scan-recent-more" href="#/documents">${docs.length - shown.length} more in the library →</a>`
      : '');
  }

  function resetOcrOutput() {
    S.ocrText = '';
    const ta = document.getElementById('ocrText');
    if (ta) ta.value = '';
    const meta = document.getElementById('ocrMeta');
    if (meta) meta.textContent = '';
    const chips = document.getElementById('ocrChips');
    if (chips) chips.innerHTML = '';
    const status = document.getElementById('ocrStatus');
    if (status) status.textContent = '';
    setOcrProgress(0);
  }

  function clearPdfState() {
    S.pdf = null;
    S.pages = [];
    S.picked = new Set();
    S.activePage = 0;
    S.pageCache = new Map();
    const card = document.getElementById('scanPagesCard');
    if (card) card.hidden = true;
    const grid = document.getElementById('scanPagesGrid');
    if (grid) grid.innerHTML = '';
  }

  function pick(file) {
    if (!file) return;
    const isPdf = /\.pdf$/i.test(String(file.name || '')) || file.type === 'application/pdf';
    if (isPdf) { loadPdf(file); return; }
    clearPdfState();
    S.fileName = String(file.name || 'scan').replace(/\.[^.]+$/, '');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        S.img = img;
        S.imgFromPdf = false;
        S.rot = 0;
        S.crop = null;
        resetOcrOutput();
        const wrap = document.getElementById('scanCanvasWrap');
        const empty = document.getElementById('scanDrop');
        if (wrap) wrap.hidden = false;
        if (empty) empty.style.display = 'none';
        draw();
        toast('Page loaded — drag to crop, then clean it up.');
      };
      img.onerror = () => toast('That file could not be read as an image.', 'bad');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  /* ---------------- PDF input ---------------- */
  async function loadPdf(file) {
    const engine = window.PDFStudioEngine;
    if (!engine) { toast('The PDF reader is not ready. Reload the page and try again.', 'bad'); return; }
    closeAllPdfUi();
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const reader = await engine.openReader(bytes);
      const count = reader.numPages;
      S.pdf = { reader, count, name: file.name || 'document.pdf', bytes };
      S.fileName = String(file.name || 'document').replace(/\.[^.]+$/, '');
      S.img = null;
      S.activePage = 0;
      S.pageCache = new Map();
      S.picked = new Set();
      if (count > 0) S.picked.add(1);
      S.pages = [];
      resetOcrOutput();
      const card = document.getElementById('scanPagesCard');
      const grid = document.getElementById('scanPagesGrid');
      if (card) card.hidden = false;
      if (grid) grid.innerHTML = '<p class="hint">Rendering page previews…</p>';
      const wrap = document.getElementById('scanCanvasWrap');
      const empty = document.getElementById('scanDrop');
      if (wrap) wrap.hidden = false;
      if (empty) empty.style.display = 'none';
      drawPdfPlaceholder();
      toast(`${count} page${count === 1 ? '' : 's'} loaded. Pick the pages to read.`);
      renderPdfThumbs();
      if (count) loadPdfPage(1, true);
      updateScanPages();
    } catch (err) {
      const msg = /password/i.test(String(err && err.message || ''))
        ? 'This PDF is password-protected. Remove the password in File tools first.'
        : 'That PDF could not be opened.';
      toast(msg, 'bad');
    }
  }

  function closeAllPdfUi() {
    clearPdfState();
  }

  function drawPdfPlaceholder() {
    const canvas = document.getElementById('scanCanvas');
    if (!canvas) return;
    canvas.width = 0;
    canvas.height = 0;
    const box = document.getElementById('cropBox');
    if (box) box.hidden = true;
  }

  async function renderPdfThumbs() {
    const pdf = S.pdf;
    if (!pdf) return;
    const grid = document.getElementById('scanPagesGrid');
    if (!grid) return;
    const engine = window.PDFStudioEngine;
    const limit = Math.min(pdf.count, 36);
    S.pages = [];
    grid.innerHTML = '';
    for (let n = 1; n <= limit; n++) {
      try {
        if (!S.pdf || S.pdf !== pdf) return;
        const { canvas } = await engine.renderPage(pdf.reader, n, 0.32);
        const src = canvas.toDataURL('image/jpeg', 0.78);
        canvas.width = 0;
        canvas.height = 0;
        if (!S.pdf || S.pdf !== pdf) return;
        S.pages.push({ n, src });
        grid.innerHTML = S.pages.map((page) => pageCardHtml(page)).join('')
          + (pdf.count > limit ? `<p class="hint scan-pages-more">Showing the first ${limit} of ${pdf.count} pages.</p>` : '');
        updateScanPages();
      } catch (err) { /* one page failing must not stop the grid */ }
    }
    updateScanPages();
  }

  function pageCardHtml(page) {
    const on = S.picked.has(page.n);
    const active = S.activePage === page.n;
    return `<div class="scan-pthumb ${on ? 'is-on' : ''} ${active ? 'is-active' : ''}" data-page="${page.n}">
      <label class="scan-pthumb-pick" title="Read this page">
        <input type="checkbox" data-scan-page="${page.n}" ${on ? 'checked' : ''} aria-label="Read page ${page.n}" />
      </label>
      <button type="button" class="scan-pthumb-open" data-scan="page-open" data-page="${page.n}" title="Open page ${page.n} for clean-up">
        <img src="${page.src}" alt="Page ${page.n}" loading="lazy" />
        <span class="scan-pthumb-no">${page.n}</span>
      </button>
    </div>`;
  }

  function updateScanPages() {
    const grid = document.getElementById('scanPagesGrid');
    const count = document.getElementById('scanPagesCount');
    const note = document.getElementById('scanPagesNote');
    const pdf = S.pdf;
    if (grid && pdf) {
      grid.querySelectorAll('.scan-pthumb').forEach((card) => {
        const n = Number(card.dataset.page);
        card.classList.toggle('is-on', S.picked.has(n));
        card.classList.toggle('is-active', S.activePage === n);
        const box = card.querySelector('input[data-scan-page]');
        if (box) box.checked = S.picked.has(n);
      });
    }
    if (count && pdf) count.textContent = `${S.picked.size} of ${pdf.count} selected`;
    if (note && pdf) note.textContent = S.picked.size
      ? 'Pick the pages to read. Click a thumbnail to open it for clean-up and export.'
      : 'Pick at least one page, or click a thumbnail to open it for clean-up and export.';
  }

  async function loadPdfPage(n, quiet) {
    const pdf = S.pdf;
    if (!pdf) return;
    const pageNo = clamp(Number(n) || 1, 1, pdf.count);
    try {
      S.activePage = pageNo;
      updateScanPages();
      let img = S.pageCache.get(pageNo);
      if (!img) {
        const { canvas } = await window.PDFStudioEngine.renderPage(pdf.reader, pageNo, 1.7);
        const dataUrl = canvas.toDataURL('image/png');
        canvas.width = 0;
        canvas.height = 0;
        img = await new Promise((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = reject;
          el.src = dataUrl;
        });
        S.pageCache.set(pageNo, img);
      }
      if (!S.pdf || S.pdf !== pdf || S.activePage !== pageNo) return;
      S.img = img;
      S.imgFromPdf = true;
      S.rot = 0;
      S.crop = null;
      draw();
      updateScanPages();
      if (!quiet) toast(`Page ${pageNo} opened on the canvas.`);
    } catch (err) {
      toast('That page could not be rendered.', 'bad');
    }
  }

  /* ---------------- live camera capture ---------------- */
  const Cam = { stream: null, facing: 'environment', root: null };

  function openCamera() {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      const fallback = document.getElementById('scanCamera');
      if (fallback) fallback.click();
      else toast('This browser cannot open the camera. Choose an image instead.', 'bad');
      return;
    }
    closeCamera();
    const root = document.createElement('div');
    root.className = 'cam-overlay';
    root.id = 'scanCameraModal';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Capture a document');
    root.innerHTML = `
      <div class="cam-sheet">
        <header class="cam-head">
          <div><b>Capture document</b><small>Fill the frame with the page, then tap the shutter.</small></div>
          <button class="icon-btn" type="button" data-cam="close" aria-label="Close camera">✕</button>
        </header>
        <div class="cam-stage">
          <video id="scanCamVideo" autoplay playsinline muted></video>
          <div class="cam-frame" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
        </div>
        <p class="cam-error" id="scanCamError" hidden></p>
        <footer class="cam-actions">
          <button class="btn ghost" type="button" data-cam="switch">Switch camera</button>
          <button class="btn primary cam-shutter" type="button" data-cam="shoot" aria-label="Capture page">●</button>
          <button class="btn ghost" type="button" data-cam="upload">Upload instead</button>
        </footer>
      </div>`;
    document.body.appendChild(root);
    document.body.classList.add('modal-open');
    Cam.root = root;
    root.addEventListener('click', onCameraClick);
    document.addEventListener('keydown', onCameraKey);
    window.addEventListener('hashchange', closeCamera, { once: true });
    startCameraStream();
  }

  async function startCameraStream() {
    const root = Cam.root;
    if (!root) return;
    const video = root.querySelector('#scanCamVideo');
    const err = root.querySelector('#scanCamError');
    const shoot = root.querySelector('[data-cam="shoot"]');
    stopCameraStream();
    if (shoot) shoot.disabled = true;
    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: Cam.facing }, width: { ideal: 1920 }, height: { ideal: 1440 } },
        });
      } catch (error) {
        if (error && error.name === 'OverconstrainedError') {
          stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
        } else throw error;
      }
      if (!Cam.root) { stream.getTracks().forEach((track) => track.stop()); return; }
      Cam.stream = stream;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => {});
      }
      if (err) err.hidden = true;
      if (shoot) shoot.disabled = false;
      const switchBtn = root.querySelector('[data-cam="switch"]');
      if (switchBtn) {
        const track = stream.getVideoTracks()[0];
        const caps = track && track.getCapabilities ? track.getCapabilities() : {};
        switchBtn.hidden = !(Array.isArray(caps.facingMode) && caps.facingMode.length > 1);
      }
    } catch (error) {
      const denied = error && (error.name === 'NotAllowedError' || error.name === 'SecurityError');
      if (err) {
        err.hidden = false;
        err.textContent = denied
          ? 'Camera access is blocked. Allow it in the browser, or upload a picture instead.'
          : 'The camera could not start. Upload a picture instead.';
      }
    }
  }

  function stopCameraStream() {
    if (Cam.stream) {
      Cam.stream.getTracks().forEach((track) => track.stop());
      Cam.stream = null;
    }
    const video = document.querySelector('#scanCamVideo');
    if (video) video.srcObject = null;
  }

  function closeCamera() {
    stopCameraStream();
    document.removeEventListener('keydown', onCameraKey);
    if (Cam.root) {
      Cam.root.remove();
      Cam.root = null;
    }
    document.body.classList.remove('modal-open');
  }

  function onCameraKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeCamera();
    }
  }

  function onCameraClick(e) {
    const root = Cam.root;
    if (!root) return;
    if (e.target === root) { closeCamera(); return; }
    const el = e.target.closest('[data-cam]');
    if (!el || el.disabled) return;
    const act = el.dataset.cam;
    if (act === 'close') { closeCamera(); return; }
    if (act === 'shoot') { shootCamera(); return; }
    if (act === 'switch') {
      Cam.facing = Cam.facing === 'environment' ? 'user' : 'environment';
      startCameraStream();
      return;
    }
    if (act === 'upload') {
      closeCamera();
      const fallback = document.getElementById('scanCamera');
      if (fallback) fallback.click();
    }
  }

  function shootCamera() {
    const video = document.querySelector('#scanCamVideo');
    if (!video || !video.videoWidth || !video.videoHeight) {
      toast('The camera is still starting up.', 'bad');
      return;
    }
    const scale = Math.min(1, MAX_SOURCE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) { toast('Could not capture that frame.', 'bad'); return; }
      const d = new Date();
      const p = (n) => String(n).padStart(2, '0');
      const name = `scan-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.jpg`;
      closeCamera();
      pick(new File([blob], name, { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.92);
  }

  /* ---------------- processing ---------------- */
  function rotatedCanvas() {
    if (!S.img) return null;
    const img = S.img;
    const scale = Math.min(1, MAX_SOURCE / Math.max(img.width, img.height));
    const w = Math.round(img.width * scale);
    const h = Math.round(img.height * scale);
    const angle = ((S.rot || 0) + (S.deskew || 0)) * Math.PI / 180;
    const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(w * cos + h * sin));
    canvas.height = Math.max(1, Math.ceil(w * sin + h * cos));
    const cx = canvas.getContext('2d');
    cx.fillStyle = '#ffffff';
    cx.fillRect(0, 0, canvas.width, canvas.height);
    cx.save();
    cx.translate(canvas.width / 2, canvas.height / 2);
    cx.rotate(angle);
    cx.drawImage(img, -w / 2, -h / 2, w, h);
    cx.restore();
    return canvas;
  }

  /* Phone pictures have uneven light. Estimate the page background at low
     resolution, widen it, then divide each pixel by it to even the page out. */
  function removeShadowCanvas(source) {
    if (!source) return null;
    const w = source.width, h = source.height;
    const scale = Math.max(1, Math.ceil(Math.max(w, h) / 260));
    const bw = Math.max(8, Math.round(w / scale)), bh = Math.max(8, Math.round(h / scale));
    const small = document.createElement('canvas');
    small.width = bw; small.height = bh;
    const sctx = small.getContext('2d', { willReadFrequently: true });
    sctx.drawImage(source, 0, 0, bw, bh);
    const base = sctx.getImageData(0, 0, bw, bh);
    const bg = new Uint8ClampedArray(bw * bh * 3);
    for (let i = 0; i < bw * bh; i++) {
      bg[i * 3] = base.data[i * 4]; bg[i * 3 + 1] = base.data[i * 4 + 1]; bg[i * 3 + 2] = base.data[i * 4 + 2];
    }
    for (let pass = 0; pass < 2; pass++) {
      const copy = new Uint8ClampedArray(bg);
      const radius = Math.max(2, Math.round(bw / 12));
      for (let y = 0; y < bh; y++) {
        for (let x = 0; x < bw; x++) {
          const sum = [0, 0, 0], count = [0, 0, 0];
          for (let dy = -radius; dy <= radius; dy += 2) {
            const yy = Math.max(0, Math.min(bh - 1, y + dy));
            for (let dx = -radius; dx <= radius; dx += 2) {
              const xx = Math.max(0, Math.min(bw - 1, x + dx));
              const at = (yy * bw + xx) * 3;
              for (let k = 0; k < 3; k++) { sum[k] += copy[at + k]; count[k]++; }
            }
          }
          const at = (y * bw + x) * 3;
          for (let k = 0; k < 3; k++) bg[at + k] = sum[k] / Math.max(1, count[k]);
        }
      }
    }
    const bgSmall = document.createElement('canvas');
    bgSmall.width = bw; bgSmall.height = bh;
    const bctx = bgSmall.getContext('2d');
    const bgData = bctx.createImageData(bw, bh);
    for (let i = 0; i < bw * bh; i++) {
      bgData.data[i * 4] = bg[i * 3]; bgData.data[i * 4 + 1] = bg[i * 3 + 1]; bgData.data[i * 4 + 2] = bg[i * 3 + 2]; bgData.data[i * 4 + 3] = 255;
    }
    bctx.putImageData(bgData, 0, 0);
    const bgFull = document.createElement('canvas');
    bgFull.width = w; bgFull.height = h;
    const fctx = bgFull.getContext('2d', { willReadFrequently: true });
    fctx.imageSmoothingEnabled = true;
    fctx.drawImage(bgSmall, 0, 0, w, h);
    const map = fctx.getImageData(0, 0, w, h).data;
    const ctx = source.getContext('2d', { willReadFrequently: true });
    const image = ctx.getImageData(0, 0, w, h);
    for (let i = 0; i < image.data.length; i += 4) {
      for (let k = 0; k < 3; k++) {
        const light = map[i + k] || 245;
        const value = image.data[i + k] * 245 / Math.max(30, light);
        image.data[i + k] = value < 0 ? 0 : value > 255 ? 255 : value;
      }
    }
    ctx.putImageData(image, 0, 0);
    return source;
  }

  /* Score the row profile at several angles. Straight text gives the
     sharpest light/dark row changes. */
  function estimateSkewAngle(source) {
    if (!source) return 0;
    const maxW = 420;
    const scale = Math.min(1, maxW / Math.max(source.width, source.height));
    const sw = Math.max(20, Math.round(source.width * scale));
    const sh = Math.max(20, Math.round(source.height * scale));
    const probe = document.createElement('canvas');
    probe.width = sw; probe.height = sh;
    const pctx = probe.getContext('2d', { willReadFrequently: true });
    let bestAngle = 0, bestScore = -1;
    for (let angle = -8; angle <= 8; angle += 0.5) {
      pctx.save();
      pctx.fillStyle = '#fff';
      pctx.fillRect(0, 0, sw, sh);
      pctx.translate(sw / 2, sh / 2);
      pctx.rotate(angle * Math.PI / 180);
      pctx.drawImage(source, -sw / 2, -sh / 2, sw, sh);
      pctx.restore();
      const data = pctx.getImageData(0, 0, sw, sh).data;
      const profile = new Float32Array(sh);
      for (let y = 0; y < sh; y++) {
        let dark = 0;
        for (let x = 0; x < sw; x += 2) {
          const i = (y * sw + x) * 4;
          const l = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
          if (l < 150) dark++;
        }
        profile[y] = dark;
      }
      let score = 0;
      for (let y = 2; y < sh; y++) score += Math.abs(profile[y] - profile[y - 2]);
      if (score > bestScore) { bestScore = score; bestAngle = angle; }
    }
    return Math.abs(bestAngle) < 0.5 ? 0 : bestAngle;
  }

  function processedCanvas() {
    let base = rotatedCanvas();
    if (!base) return null;
    if (S.shadow) base = removeShadowCanvas(base) || base;
    const active = S.brightness !== 0 || S.contrast !== 0 || S.gray || S.bw;
    if (active) {
      const cx = base.getContext('2d');
      const data = cx.getImageData(0, 0, base.width, base.height);
      const px = data.data;
      const b = S.brightness * 1.2;
      const c = (S.contrast / 100) * 255;
      const factor = (259 * (c + 255)) / (255 * (259 - c));
      for (let i = 0; i < px.length; i += 4) {
        for (let k = 0; k < 3; k++) {
          let v = px[i + k] + b;
          v = factor * (v - 128) + 128;
          px[i + k] = v < 0 ? 0 : v > 255 ? 255 : v;
        }
        if (S.gray || S.bw) {
          const l = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
          const v = S.bw ? (l > S.threshold ? 255 : 0) : l;
          px[i] = px[i + 1] = px[i + 2] = v;
        }
      }
      cx.putImageData(data, 0, 0);
    }
    const crop = S.crop;
    if (crop && crop.w > 4 && crop.h > 4) {
      const out = document.createElement('canvas');
      out.width = Math.round(crop.w);
      out.height = Math.round(crop.h);
      out.getContext('2d').drawImage(base, Math.round(crop.x), Math.round(crop.y), out.width, out.height, 0, 0, out.width, out.height);
      return out;
    }
    return base;
  }

  function draw() {
    const canvas = document.getElementById('scanCanvas');
    if (!canvas) return;
    const out = processedCanvas();
    if (!out) { canvas.width = 0; canvas.height = 0; return; }
    const maxDisplay = 1400;
    const scale = Math.min(1, maxDisplay / Math.max(out.width, out.height));
    canvas.width = Math.round(out.width * scale);
    canvas.height = Math.round(out.height * scale);
    const cx = canvas.getContext('2d');
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, canvas.width, canvas.height);
    cx.drawImage(out, 0, 0, canvas.width, canvas.height);
    const box = document.getElementById('cropBox');
    if (box) box.hidden = true;
  }

  /* ---------------- crop ---------------- */
  function canvasScale(canvas) {
    const out = processedCanvas();
    if (!out) return 1;
    return out.width / canvas.width;
  }

  function startCrop(e) {
    const canvas = e.currentTarget;
    if (!canvas.width) return;
    const rect = canvas.getBoundingClientRect();
    S.drag = { x: e.clientX - rect.left, y: e.clientY - rect.top, rect };
    canvas.setPointerCapture(e.pointerId);
  }

  function moveCrop(e) {
    if (!S.drag) return;
    const box = document.getElementById('cropBox');
    if (!box) return;
    const { rect } = S.drag;
    const x = clamp(e.clientX - rect.left, 0, rect.width);
    const y = clamp(e.clientY - rect.top, 0, rect.height);
    const left = Math.min(x, S.drag.x);
    const top = Math.min(y, S.drag.y);
    const w = Math.abs(x - S.drag.x);
    const h = Math.abs(y - S.drag.y);
    box.hidden = false;
    box.style.left = left + 'px';
    box.style.top = top + 'px';
    box.style.width = w + 'px';
    box.style.height = h + 'px';
    box.dataset.pending = JSON.stringify({ left, top, w, h });
  }

  function endCrop(e) {
    if (!S.drag) return;
    const box = document.getElementById('cropBox');
    const pending = box && box.dataset.pending ? JSON.parse(box.dataset.pending) : null;
    S.drag = null;
    if (!pending || pending.w < 12 || pending.h < 12) return;
    const canvas = document.getElementById('scanCanvas');
    const scale = canvasScale(canvas);
    // crop is expressed against the un-cropped processed image
    const baseCrop = S.crop || { x: 0, y: 0 };
    S.crop = {
      x: baseCrop.x + pending.left * scale,
      y: baseCrop.y + pending.top * scale,
      w: pending.w * scale,
      h: pending.h * scale,
    };
    if (box) box.hidden = true;
    draw();
  }

  /* ---------------- controls ---------------- */
  function onScanInput(e) {
    const el = e.target;
    if (el.id === 'ocrText') {
      S.ocrText = el.value;
      updateOcrMeta();
      return;
    }
    if (!el.dataset || !el.dataset.scan) return;
    if (el.type === 'range') {
      S[el.dataset.scan] = Number(el.value);
      const out = document.querySelector(`[data-out="${el.dataset.scan}"]`);
      if (out) out.textContent = el.value;
      draw();
    }
    if (el.type === 'checkbox') {
      S[el.dataset.scan] = el.checked;
      draw();
    }
  }

  function onScanChange(e) {
    const el = e.target;
    if (!el || !el.dataset) return;
    if (el.dataset.scanPage) {
      const n = Number(el.dataset.scanPage);
      if (!n) return;
      if (el.checked) S.picked.add(n); else S.picked.delete(n);
      updateScanPages();
      return;
    }
    if (el.id === 'scanDoc') return;
  }

  function onScanClick(e) {
    const el = e.target.closest('[data-scan]');
    if (!el || el.tagName === 'INPUT') return;
    const act = el.dataset.scan;
    if (!document.getElementById('scanCanvas')) return;

    if (act === 'page-open') { loadPdfPage(el.dataset.page); return; }
    if (act === 'pages-all') {
      if (!S.pdf) return;
      S.picked = new Set(Array.from({ length: S.pdf.count }, (_, i) => i + 1));
      updateScanPages();
      return;
    }
    if (act === 'pages-none') { S.picked = new Set(); updateScanPages(); return; }
    if (act === 'ai-clean') {
      if (window.LocalAI) LocalAI.open({ module: 'ocr', task: 'clean' });
      else toast('The local AI helper is still loading.');
      return;
    }
    if (act === 'ocr-copy') { copyOcrText(); return; }
    if (act === 'ocr-txt') { downloadOcrTxt(); return; }
    if (act === 'ocr-docx') { downloadOcrDocx(); return; }

    if (act === 'camera') { openCamera(); return; }
    if (act === 'rot-l') { S.rot = (S.rot + 270) % 360; S.crop = null; draw(); return; }
    if (act === 'rot-r') { S.rot = (S.rot + 90) % 360; S.crop = null; draw(); return; }
    if (act === 'crop-reset') { S.crop = null; draw(); return; }
    if (act === 'reset') { S.rot = 0; S.crop = null; S.brightness = 0; S.contrast = 0; S.gray = false; S.bw = false; S.shadow = false; S.deskew = 0; S.threshold = 165; redrawControls(); draw(); return; }
    if (act === 'shadow') {
      S.shadow = !S.shadow;
      const b = document.querySelector('[data-scan="shadow"]');
      if (b) { b.classList.toggle('primary', S.shadow); b.setAttribute('aria-pressed', S.shadow ? 'true' : 'false'); }
      draw();
      toast(S.shadow ? 'Shadow cleaner on. Adjust brightness if the page looks too bright.' : 'Shadow cleaner off.');
      return;
    }
    if (act === 'deskew') {
      const src = rotatedCanvas();
      if (!src) { toast('Load an image first.', 'bad'); return; }
      const angle = estimateSkewAngle(src);
      if (!angle) { toast('The page already looks straight.'); return; }
      S.deskew = Math.max(-12, Math.min(12, S.deskew + angle));
      S.crop = null;
      draw();
      toast('Page straightened by ' + Math.abs(angle).toFixed(1) + '°.');
      return;
    }
    if (act === 'enhance') {
      S.brightness = 6; S.contrast = 18; S.gray = true; S.bw = false;
      redrawControls(); draw(); toast('Auto-enhanced.'); return;
    }
    if (act === 'jpg') { download('image/jpeg'); return; }
    if (act === 'png') { download('image/png'); return; }
    if (act === 'ocr') { runOcr(); return; }
    if (act === 'attach') { attach(); return; }
    if (act === 'recent-attach') { attach(el.dataset.id); return; }
  }

  function redrawControls() {
    const set = (k, v) => {
      const el = document.querySelector(`[data-scan="${k}"]`);
      if (el) { if (el.type === 'checkbox') el.checked = v; else el.value = v; }
      const out = document.querySelector(`[data-out="${k}"]`);
      if (out) out.textContent = v;
    };
    ['brightness', 'contrast', 'threshold'].forEach((k) => set(k, S[k]));
    ['gray', 'bw'].forEach((k) => set(k, S[k]));
    const shadowBtn = document.querySelector('[data-scan="shadow"]');
    if (shadowBtn) { shadowBtn.classList.toggle('primary', !!S.shadow); shadowBtn.setAttribute('aria-pressed', S.shadow ? 'true' : 'false'); }
  }

  /* ---------------- export ---------------- */
  function download(type) {
    const out = processedCanvas();
    if (!out) { toast('Load an image first.', 'bad'); return; }
    const isJpg = type === 'image/jpeg';
    out.toBlob(async (blob) => {
      if (!blob) return;
      let finalBlob = blob;
      if (isJpg) {
        try {
          const buf = new Uint8Array(await blob.arrayBuffer());
          finalBlob = new Blob([addExif(buf, exifMeta())], { type });
        } catch (err) { finalBlob = blob; }
      }
      downloadBlob(finalBlob, `${safeName(S.fileName)}.${isJpg ? 'jpg' : 'png'}`);
      toast(isJpg ? 'JPG downloaded with EXIF metadata.' : 'PNG downloaded.');
    }, type, 0.92);
  }

  function exifMeta() {
    const brand = (window.__reamBrand || {});
    return {
      description: `Scanned document${brand.name ? ' — ' + brand.name : ''}`,
      artist: brand.name || 'QuickDoc',
      make: 'QuickDoc tools',
      model: 'Scanner',
      software: 'QuickDoc tools v' + (window.__reamVersion || 2),
      dateTime: formatExifDate(new Date()),
    };
  }

  function formatExifDate(d) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}:${p(d.getMonth() + 1)}:${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  /* Build a valid little-endian EXIF APP1 block and splice it after SOI. */
  function addExif(jpegBytes, meta) {
    const ascii = (s) => {
      const clean = String(s || '').replace(/[^\x20-\x7E]/g, ' ');
      const bytes = new Uint8Array(clean.length + 1);
      for (let i = 0; i < clean.length; i++) bytes[i] = clean.charCodeAt(i);
      bytes[clean.length] = 0;
      return bytes;
    };
    const fields = [
      [0x010E, ascii(meta.description)],
      [0x010F, ascii(meta.make)],
      [0x0110, ascii(meta.model)],
      [0x0131, ascii(meta.software)],
      [0x0132, ascii(meta.dateTime).slice(0, 20)],
      [0x013B, ascii(meta.artist)],
    ].sort((a, b) => a[0] - b[0]);

    const entryCount = fields.length;
    const ifdSize = 2 + entryCount * 12 + 4;
    let dataOffset = 8 + ifdSize;
    const dataChunks = [];
    const entries = fields.map(([tag, bytes]) => {
      let valueOffset = 0;
      let inline = null;
      if (bytes.length <= 4) {
        inline = new Uint8Array(4);
        inline.set(bytes);
      } else {
        valueOffset = dataOffset;
        dataOffset += bytes.length + (bytes.length % 2);
        dataChunks.push(bytes);
      }
      return { tag, count: bytes.length, valueOffset, inline };
    });

    const tiff = new Uint8Array(dataOffset);
    const dv = new DataView(tiff.buffer);
    dv.setUint16(0, 0x4949, true);      // "II" little endian
    dv.setUint16(2, 0x002A, true);
    dv.setUint32(4, 8, true);
    dv.setUint16(8, entryCount, true);
    entries.forEach((entry, i) => {
      const base = 10 + i * 12;
      dv.setUint16(base, entry.tag, true);
      dv.setUint16(base + 2, 2, true);      // ASCII
      dv.setUint32(base + 4, entry.count, true);
      if (entry.inline) tiff.set(entry.inline, base + 8);
      else dv.setUint32(base + 8, entry.valueOffset, true);
    });
    dv.setUint32(10 + entryCount * 12, 0, true); // no next IFD
    let cursor = 8 + ifdSize;
    dataChunks.forEach((chunk) => {
      tiff.set(chunk, cursor);
      cursor += chunk.length + (chunk.length % 2);
    });

    const exifHeader = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]); // "Exif\0\0"
    const payload = new Uint8Array(exifHeader.length + tiff.length);
    payload.set(exifHeader, 0);
    payload.set(tiff, exifHeader.length);

    const app1 = new Uint8Array(2 + 2 + payload.length);
    app1[0] = 0xFF; app1[1] = 0xE1;
    const len = payload.length + 2;
    app1[2] = (len >> 8) & 0xFF;
    app1[3] = len & 0xFF;
    app1.set(payload, 4);

    // splice: SOI (2 bytes) + APP1 + remainder
    const out = new Uint8Array(jpegBytes.length + app1.length);
    out.set(jpegBytes.subarray(0, 2), 0);
    out.set(app1, 2);
    out.set(jpegBytes.subarray(2), 2 + app1.length);
    return out;
  }

  /* ---------------- OCR ---------------- */
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) { existing.addEventListener('load', () => resolve()); return; }
      const script = document.createElement('script');
      script.src = src;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('offline'));
      document.head.appendChild(script);
    });
  }

  let ocrWorker = null;
  let ocrWorkerLang = '';
  let ocrProgressSink = null;

  function setOcrStatus(text) {
    const el = document.getElementById('ocrStatus');
    if (el) el.textContent = text || '';
  }

  function setOcrProgress(fraction) {
    const bar = document.getElementById('ocrBar');
    if (bar) bar.style.width = Math.round(clamp(fraction || 0, 0, 1) * 100) + '%';
  }

  function updateOcrMeta() {
    const text = currentOcrText();
    const meta = document.getElementById('ocrMeta');
    if (!meta) return;
    const clean = text.trim();
    if (!clean) { meta.textContent = ''; return; }
    const words = clean.split(/\s+/).length;
    const pages = S.pdf ? S.picked.size : 0;
    meta.textContent = `${words} word${words === 1 ? '' : 's'} · ${text.length} characters${pages ? ` · ${pages} page${pages === 1 ? '' : 's'} chosen` : ''}`;
  }

  function currentOcrText() {
    const ta = document.getElementById('ocrText');
    return String((ta && ta.value) || S.ocrText || '');
  }

  async function ensureOcrWorker(lang) {
    await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
    if (!window.Tesseract) throw new Error('ocr_missing');
    if (ocrWorker && ocrWorkerLang === lang) return ocrWorker;
    if (ocrWorker) {
      try { await ocrWorker.terminate(); } catch (err) { /* ignore */ }
      ocrWorker = null;
      ocrWorkerLang = '';
    }
    setOcrStatus(`Starting the OCR engine for ${lang.replace(/\+/g, ' + ')} (first use loads about 5 MB)…`);
    ocrWorker = await window.Tesseract.createWorker(lang, 1, {
      logger: (m) => {
        if (!ocrProgressSink) return;
        if (m && m.status === 'recognizing text') ocrProgressSink(m.progress || 0);
        else if (m && m.status) setOcrStatus(m.status.charAt(0).toUpperCase() + m.status.slice(1) + '…');
      },
    });
    ocrWorkerLang = lang;
    return ocrWorker;
  }

  async function ocrCanvas(canvas, lang, label) {
    const worker = await ensureOcrWorker(lang);
    ocrProgressSink = (p) => {
      setOcrStatus(`${label || 'Reading the page'}… ${Math.round(p * 100)}%`);
      setOcrProgress(p);
    };
    try {
      const result = await worker.recognize(canvas);
      return ((result && result.data && result.data.text) || '').replace(/\u000c/g, '').trim();
    } finally {
      ocrProgressSink = null;
    }
  }

  async function maybeAiClean() {
    const use = document.getElementById('ocrUseAi');
    if (!use || !use.checked || !window.LocalAI) return;
    let ready = !!LocalAI.ready;
    if (!ready) {
      try { ready = await LocalAI.checkOfflineReady(); } catch (err) { ready = false; }
    }
    if (!ready) return;
    const ta = document.getElementById('ocrText');
    if (!ta || !String(ta.value || '').trim()) return;
    try {
      ta.focus();
      LocalAI.open({ module: 'ocr', task: 'clean', targetEl: ta, autoGenerate: true });
      toast('Local AI is cleaning the text in this tab.');
    } catch (err) { /* OCR text stays as it is */ }
  }

  function finishOcr(message) {
    setOcrStatus(message || '');
    setOcrProgress(1);
    updateOcrMeta();
  }

  async function runOcr() {
    if (S.busy) return;
    const lang = (document.getElementById('ocrLang') || {}).value || 'eng';
    if (S.pdf) { await extractPdfText(lang); return; }
    const out = processedCanvas();
    if (!out) { toast('Load an image or PDF first.', 'bad'); return; }
    S.busy = true;
    setOcrStatus('Preparing…');
    setOcrProgress(0.02);
    try {
      const text = await ocrCanvas(out, lang, 'Reading the page');
      S.ocrText = text;
      const ta = document.getElementById('ocrText');
      if (ta) ta.value = text;
      finishOcr(text ? 'Done. Copy the text, download it, or open it in Word.' : 'No text found — try the black & white clean-up mode or a sharper photo.');
      if (text) { renderChips(text); toast('Text extracted.'); maybeAiClean(); }
    } catch (err) {
      setOcrStatus(/load|network|fetch|missing/i.test(String(err && err.message))
        ? 'OCR needs its engine from the internet — this browser could not load it. The scan itself still works offline.'
        : 'OCR failed: ' + (err && err.message ? err.message : 'unknown error'));
    } finally {
      S.busy = false;
    }
  }

  async function extractPdfText(lang) {
    const pdf = S.pdf;
    if (!pdf) return;
    const pages = [...S.picked].sort((a, b) => a - b);
    if (!pages.length) { toast('Select at least one page to read.', 'bad'); return; }
    S.busy = true;
    const ta = document.getElementById('ocrText');
    const parts = [];
    const total = pages.length;
    const pushText = () => {
      S.ocrText = parts.filter(Boolean).join('\n\n');
      if (ta) ta.value = S.ocrText;
      updateOcrMeta();
    };
    setOcrStatus(`Reading ${total} page${total === 1 ? '' : 's'}…`);
    setOcrProgress(0);
    try {
      for (let i = 0; i < pages.length; i++) {
        const n = pages[i];
        if (!S.pdf || S.pdf !== pdf) return;
        const prefix = total > 1 ? `--- Page ${n} ---\n` : '';
        let text = '';
        try {
          text = String(await window.PDFStudioEngine.textOf(pdf.reader, n) || '').replace(/\u000c/g, '').trim();
        } catch (err) { text = ''; }
        if (text.length < 12) {
          /* no usable text layer — render the page and read the picture */
          setOcrStatus(`Page ${n} of ${pdf.count}: reading the image…`);
          const { canvas } = await window.PDFStudioEngine.renderPage(pdf.reader, n, 1.7);
          try {
            text = await ocrCanvas(canvas, lang, `Reading page ${n} of ${pdf.count}`);
          } finally {
            canvas.width = 0;
            canvas.height = 0;
          }
        } else {
          setOcrProgress((i + 1) / total);
          setOcrStatus(`Read page ${n} of ${pdf.count} from its text layer.`);
        }
        parts.push(prefix + text);
        pushText();
      }
      const found = parts.join('\n').trim();
      finishOcr(found ? 'Done. Copy the text, download it, or open it in Word.' : 'No text found — try opening a page and using black & white clean-up.');
      renderChips(found);
      if (found) maybeAiClean();
      if (found) toast(`Text extracted from ${total} page${total === 1 ? '' : 's'}.`);
    } catch (err) {
      setOcrStatus('The PDF text could not be read. ' + (err && err.message ? '(' + err.message + ')' : 'Check the internet for the OCR engine.'));
    } finally {
      S.busy = false;
    }
  }

  function copyText(text) {
    const value = String(text || '');
    if (!value) return;
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(value).then(() => toast('Text copied.'), () => toast('Select the text and copy it instead.', 'bad'));
      return;
    }
    const ta = document.getElementById('ocrText');
    if (ta) {
      ta.focus();
      ta.select();
      try { document.execCommand('copy'); toast('Text copied.'); } catch (err) { toast('Select the text and copy it instead.', 'bad'); }
      return;
    }
    toast('Select the text and copy it instead.', 'bad');
  }

  function copyOcrText() {
    const text = currentOcrText().trim();
    if (!text) { toast('Extract text first.', 'bad'); return; }
    copyText(text);
  }

  function downloadOcrTxt() {
    const text = currentOcrText();
    if (!text.trim()) { toast('Extract text first.', 'bad'); return; }
    downloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), `${safeName(S.fileName)}.txt`);
    toast('Text file downloaded.');
  }

  function xmlEscape(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function downloadOcrDocx() {
    const text = currentOcrText();
    if (!text.trim()) { toast('Extract text first.', 'bad'); return; }
    if (typeof window.zipStore !== 'function') { downloadOcrTxt(); return; }
    try {
      const lines = text.replace(/\r/g, '').split('\n');
      const paras = lines.map((line) => line.trim()
        ? `<w:p><w:r><w:t xml:space="preserve">${xmlEscape(line)}</w:t></w:r></w:p>`
        : '<w:p/>').join('');
      const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`;
      const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
      const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
      const zip = window.zipStore([
        { name: '[Content_Types].xml', data: new TextEncoder().encode(types) },
        { name: '_rels/.rels', data: new TextEncoder().encode(rels) },
        { name: 'word/document.xml', data: new TextEncoder().encode(docXml) },
      ]);
      downloadBlob(zip, `${safeName(S.fileName)}.docx`);
      toast('Word document downloaded.');
    } catch (err) {
      toast('Could not build the Word file. Download TXT instead.', 'bad');
    }
  }

  function detectFields(text) {
    const found = [];
    const pan = text.match(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/);
    if (pan) found.push(['PAN', pan[0]]);
    const ifsc = text.match(/\b[A-Z]{4}0[A-Z0-9]{6}\b/);
    if (ifsc) found.push(['IFSC', ifsc[0]]);
    const uan = text.match(/\b\d{12}\b/);
    if (uan) found.push(['UAN / 12-digit', uan[0]]);
    const dates = text.match(/\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/g);
    if (dates) found.push(['Date', dates[0]]);
    const amounts = text.match(/(?:₹|Rs\.?|INR)\s?[\d,]+(?:\.\d{1,2})?/gi);
    if (amounts) found.push(['Amount', amounts[0].trim()]);
    const email = text.match(/[\w.+-]+@[\w-]+\.[\w.]+/);
    if (email) found.push(['Email', email[0]]);
    const phone = text.match(/(?:\+91[\s-]?)?[6-9]\d{9}\b/);
    if (phone) found.push(['Phone', phone[0]]);
    return found;
  }

  function renderChips(text) {
    const holder = document.getElementById('ocrChips');
    if (!holder) return;
    const found = detectFields(String(text || ''));
    holder.innerHTML = found.length
      ? found.map(([k, v]) => `<span class="chip static"><b>${esc(k)}</b> ${esc(v)}</span>`).join('')
      : '<p class="hint">No obvious identifiers (PAN, IFSC, dates, amounts) were recognised.</p>';
  }

  /* ---------------- attach ---------------- */
  function attach(targetId) {
    const out = processedCanvas();
    if (!out) { toast('Load an image first.', 'bad'); return; }
    const select = document.getElementById('scanDoc');
    const id = targetId || (select && select.value);
    if (!id || !window.__reamAttach) { toast('Create a document first, then attach the scan.', 'bad'); return; }
    const caption = S.imgFromPdf && S.activePage ? `${S.fileName} — page ${S.activePage}` : S.fileName;
    window.__reamAttach(id, out.toDataURL('image/jpeg', 0.86), caption);
  }

  return { html, mount, exif: addExif, removeShadowCanvas, estimateSkewAngle };
})();

window.ScanView = ScanView;
