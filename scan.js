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
    threshold: 165,
    fileName: 'scan',
    ocrText: '',
    busy: false,
    drag: null,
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
          <label class="btn primary" for="scanFile">Choose image</label>
          <input type="file" id="scanFile" accept="image/*" hidden />
          <button class="btn" type="button" data-scan="camera">Use camera</button>
          <input type="file" id="scanCamera" accept="image/*" capture="environment" hidden />
        </div>
      </header>

      <div class="scan-grid">
        <div class="scan-main">
          <section class="card scan-stage">
            <div id="scanDrop" class="scan-empty">
              <div class="scan-empty-icon">⌗</div>
              <b>Drop a page here</b>
              <p>JPG, PNG or HEIC photo of a payslip, certificate, marksheet or any paper.</p>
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

          <h2>OCR</h2>
          <button class="btn block-btn" data-scan="ocr">Extract text</button>
          <div id="ocrStatus" class="hint"></div>
          <textarea id="ocrText" rows="6" placeholder="Recognised text appears here…"></textarea>
          <div id="ocrChips" class="token-chips"></div>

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
    document.addEventListener('click', onScanClick);
    document.addEventListener('input', onScanInput);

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

  function pick(file) {
    if (!file) return;
    S.fileName = String(file.name || 'scan').replace(/\.[^.]+$/, '');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        S.img = img;
        S.rot = 0;
        S.crop = null;
        S.ocrText = '';
        const wrap = document.getElementById('scanCanvasWrap');
        const empty = document.getElementById('scanDrop');
        if (wrap) wrap.hidden = false;
        if (empty) empty.style.display = 'none';
        const ta = document.getElementById('ocrText');
        if (ta) ta.value = '';
        draw();
        toast('Page loaded — drag to crop, then clean it up.');
      };
      img.onerror = () => toast('That file could not be read as an image.', 'bad');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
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
    const swap = S.rot % 180 !== 0;
    const canvas = document.createElement('canvas');
    canvas.width = swap ? h : w;
    canvas.height = swap ? w : h;
    const cx = canvas.getContext('2d');
    cx.save();
    cx.translate(canvas.width / 2, canvas.height / 2);
    cx.rotate((S.rot * Math.PI) / 180);
    cx.drawImage(img, -w / 2, -h / 2, w, h);
    cx.restore();
    return canvas;
  }

  function processedCanvas() {
    const base = rotatedCanvas();
    if (!base) return null;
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

  function onScanClick(e) {
    const el = e.target.closest('[data-scan]');
    if (!el || el.tagName === 'INPUT') return;
    const act = el.dataset.scan;
    if (!document.getElementById('scanCanvas')) return;

    if (act === 'camera') { openCamera(); return; }
    if (act === 'rot-l') { S.rot = (S.rot + 270) % 360; S.crop = null; draw(); return; }
    if (act === 'rot-r') { S.rot = (S.rot + 90) % 360; S.crop = null; draw(); return; }
    if (act === 'crop-reset') { S.crop = null; draw(); return; }
    if (act === 'reset') { S.rot = 0; S.crop = null; S.brightness = 0; S.contrast = 0; S.gray = false; S.bw = false; S.threshold = 165; redrawControls(); draw(); return; }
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

  async function runOcr() {
    const out = processedCanvas();
    if (!out) { toast('Load an image first.', 'bad'); return; }
    if (S.busy) return;
    S.busy = true;
    const status = document.getElementById('ocrStatus');
    const setStatus = (t) => { if (status) status.textContent = t; };
    setStatus('Loading the OCR engine (about 5 MB, only on first use)…');
    try {
      await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
    } catch (err) {
      S.busy = false;
      setStatus('OCR needs its engine from the internet — this browser could not load it. The scan itself still works offline.');
      return;
    }
    if (!window.Tesseract) {
      S.busy = false;
      setStatus('OCR engine loaded but did not initialise.');
      return;
    }
    try {
      const result = await window.Tesseract.recognize(out, 'eng', {
        logger: (m) => {
          if (m.status === 'recognizing text') setStatus(`Reading the page… ${Math.round(m.progress * 100)}%`);
          else if (m.status) setStatus(m.status.charAt(0).toUpperCase() + m.status.slice(1) + '…');
        },
      });
      S.ocrText = (result && result.data && result.data.text) || '';
      const ta = document.getElementById('ocrText');
      if (ta) ta.value = S.ocrText.trim();
      setStatus(S.ocrText.trim() ? 'Done. Copy anything you need into a document.' : 'No text found — try the black & white mode.');
      renderChips(S.ocrText);
      toast('Text extracted.');
    } catch (err) {
      setStatus('OCR failed: ' + err.message);
    } finally {
      S.busy = false;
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
    window.__reamAttach(id, out.toDataURL('image/jpeg', 0.86), S.fileName);
  }

  return { html, mount, exif: addExif };
})();

window.ScanView = ScanView;
