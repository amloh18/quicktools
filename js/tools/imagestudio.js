/* ============================================================
   QuickDoc tools — Image studio
   One workspace: full-height preview, expandable tools rail,
   full-width photo strip. Stitch, background remover, crop,
   resize, compress, pad, passport sheet, split, collage,
   perspective fix, convert, watermark and metadata clean-up
   all run inside this browser.
   ============================================================ */
'use strict';

const ImageStudioUI = (function () {
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const ic = (name) => (typeof icon === 'function' ? icon(name) : '');

  const TOOLS = {
    stitch: { label: 'Stitch', icon: 'layers', hint: 'Auto pixel match, then ask horizontal or vertical.' },
    bg: { label: 'Background remover', icon: 'sparkle', hint: 'Remove the background and export a transparent PNG.' },
    crop: { label: 'Crop', icon: 'crop', hint: 'Ratios and free crop box. Works on each photo in the strip.' },
    resize: { label: 'Resize', icon: 'scale', hint: 'Pixels, centimetres, inches or percent with DPI.' },
    compress: { label: 'Compress to size', icon: 'download', hint: 'Hit an exact KB or MB limit.' },
    pad: { label: 'Pad to fit', icon: 'panel', hint: 'Fit the whole photo into a frame. No cropping.' },
    passport: { label: 'Passport sheet', icon: 'passport', hint: 'Print copies on 4×6 or A4 with cut guides.' },
    idsheet: { label: 'ID sheet', icon: 'passport', hint: 'Place the front and back of any ID card from any country on one clean A4 or Letter page.' },
    split: { label: 'Split', icon: 'grid2', hint: 'Cut one photo into equal rows and columns.' },
    igsplit: { label: 'Instagram split', icon: 'grid2', hint: 'Stitch photos in a row and cut them into 1:1 tiles. Drag a photo to pan it inside its square.' },
    collage: { label: 'Collage', icon: 'image', hint: 'Join photos with padding, spacing and corners.' },
    perspective: { label: 'Perspective fix', icon: 'rotate', hint: 'Drag four corners to flatten a tilted document.' },
    convert: { label: 'Convert format', icon: 'swap', hint: 'JPG, PNG and WebP, one photo or the whole batch.' },
    mockup: { label: 'UI mockup', icon: 'panel', hint: 'Place a screenshot in a realistic phone frame with a studio background and soft shadow.' },
    watermark: { label: 'Watermark', icon: 'stamp', hint: 'Add text, date or file name across the batch.' },
    metadata: { label: 'Strip metadata', icon: 'shield', hint: 'Remove GPS, camera and time hidden data.' },
  };

  const RATIOS = [
    ['free', 'Free'], ['1/1', '1:1'], ['4/5', '4:5'], ['5/4', '5:4'],
    ['16/9', '16:9'], ['9/16', '9:16'], ['4/3', '4:3'], ['3/4', '3:4'],
    ['3/2', '3:2'], ['2/3', '2:3'], ['1.414/1', 'A4'],
  ];
  const PAD_RATIOS = [['1/1', 'Square 1:1'], ['4/5', 'Portrait 4:5'], ['9/16', 'Story 9:16'], ['16/9', 'Wide 16:9'], ['3/2', 'Photo 3:2'], ['1.414/1', 'A4']];
  const COLLAGE_PRESETS = {
    square: { label: 'Square 1080', w: 1080, h: 1080 },
    portrait: { label: 'Portrait 1080×1350', w: 1080, h: 1350 },
    story: { label: 'Story 1080×1920', w: 1080, h: 1920 },
    landscape: { label: 'Landscape 1200×800', w: 1200, h: 800 },
    a4: { label: 'A4 1240×1754', w: 1240, h: 1754 },
    custom: { label: 'Custom', w: 1080, h: 1080 },
  };
  const COLLAGE_LAYOUTS = [
    ['grid', 'Smart grid', 'grid'], ['horizontal', 'Horizontal strip', 'layers'],
    ['vertical', 'Vertical strip', 'layers'], ['heroLeft', 'Feature left', 'grid'],
    ['heroTop', 'Feature top', 'grid'],
  ];
  const RESIZE_PRESETS = {
    custom: { label: 'Custom size', w: null, h: null, dpi: 300 },
    p35x45: { label: 'Passport 35×45 mm · 300 dpi', w: 413, h: 531, dpi: 300 },
    us2x2: { label: 'US passport 2×2 in · 300 dpi', w: 600, h: 600, dpi: 300 },
    p50x70: { label: 'Photo 50×70 mm · 300 dpi', w: 591, h: 827, dpi: 300 },
    sig35x15: { label: 'Signature 35×15 mm · 300 dpi', w: 413, h: 177, dpi: 300 },
    square: { label: 'Square 1080×1080', w: 1080, h: 1080, dpi: 72 },
    story: { label: 'Story 1080×1920', w: 1080, h: 1920, dpi: 72 },
    fullhd: { label: 'Full HD 1920×1080', w: 1920, h: 1080, dpi: 72 },
  };
  const PASSPORT_SIZES = {
    '35x45': { label: '35 × 45 mm (passport)', w: 35, h: 45 },
    '2x2': { label: '2 × 2 in (US passport)', w: 50.8, h: 50.8 },
    '33x48': { label: '33 × 48 mm', w: 33, h: 48 },
    '50x70': { label: '50 × 70 mm', w: 50, h: 70 },
  };
  const SHEETS = {
    '4x6': { label: '4 × 6 in · 1200×1800', w: 1200, h: 1800, dpi: 300 },
    a4: { label: 'A4 · 2480×3508', w: 2480, h: 3508, dpi: 300 },
  };
  const MOCKUP_DEVICES = {
    iphone15pro: { label: 'iPhone 15 Pro', w: 1179, h: 2556, corner: 0.155, bezel: 0.032, island: true, rim: '#8f8b83', rimLight: '#e7e3da', rimDark: '#4d4a45', buttons: 'iphone' },
    iphone16promax: { label: 'iPhone 16 Pro Max', w: 1320, h: 2868, corner: 0.155, bezel: 0.030, island: true, rim: '#a59f92', rimLight: '#f2ede2', rimDark: '#585349', buttons: 'iphone' },
    s24ultra: { label: 'Galaxy S24 Ultra', w: 1440, h: 3120, corner: 0.082, bezel: 0.022, punch: true, rim: '#5a5d63', rimLight: '#d9dde3', rimDark: '#26282c', buttons: 'samsung' },
    s25ultra: { label: 'Galaxy S25 Ultra', w: 1440, h: 3120, corner: 0.088, bezel: 0.021, punch: true, rim: '#6a6d74', rimLight: '#e6e8ec', rimDark: '#2b2d32', buttons: 'samsung' },
    pixel9pro: { label: 'Pixel 9 Pro', w: 1280, h: 2856, corner: 0.142, bezel: 0.026, punch: true, rim: '#b9b3a8', rimLight: '#f4f0e7', rimDark: '#69635a', buttons: 'pixel' },
    pixel8pro: { label: 'Pixel 8 Pro', w: 1344, h: 2992, corner: 0.135, bezel: 0.026, punch: true, rim: '#a8a6a1', rimLight: '#eceae4', rimDark: '#5f5d59', buttons: 'pixel' },
  };
  const MOCKUP_RATIOS = {
    '4x5': { label: '4 × 5 portrait', w: 1600, h: 2000 },
    '1x1': { label: 'Square', w: 1600, h: 1600 },
    '9x16': { label: '9 × 16 story', w: 1350, h: 2400 },
    a4: { label: 'A4 sheet', w: 1600, h: 2263 },
  };
  const ID_SHEETS = {
    a4: { label: 'A4 · 2480×3508', w: 2480, h: 3508 },
    letter: { label: 'US Letter · 2550×3300', w: 2550, h: 3300 },
  };
  const POSITIONS = [
    ['tl', 'Top left'], ['tc', 'Top centre'], ['tr', 'Top right'],
    ['ml', 'Middle left'], ['mc', 'Centre'], ['mr', 'Middle right'],
    ['bl', 'Bottom left'], ['bc', 'Bottom centre'], ['br', 'Bottom right'],
  ];

  let seq = 0;

  function defaultState() {
    return {
      tool: 'stitch', railOpen: window.innerWidth > 760, images: [], selected: 0,
      view: { zoom: 1, panX: 0, panY: 0, fit: true },
      space: false, busy: false,
      stitch: { dir: 'horizontal', dirChosen: false, auto: null, format: 'png', quality: 0.92 },
      bg: { mode: 'ai', aiQuality: 'isnet_fp16', aiBias: 0, defringe: true, backdrop: 'transparent', backdropColor: '#ffffff', tolerance: 34, feather: 1, edge: true, color: '#ffffff', auto: true, pick: false, trim: false, aiBusy: false, aiStage: '', aiPct: 0, aiError: '', maskSize: 8, maskErase: false },
      igsplit: { size: 1080, format: 'jpg', quality: 0.92 },
      ai: { prompt: '', busy: false, reply: '', error: '' },
      crop: { ratio: 'free' },
      resize: { preset: 'custom', unit: 'px', width: 0, height: 0, percent: 100, lock: true, dpi: 300, format: 'jpg', quality: 0.92 },
      compress: { target: 200, unit: 'KB', format: 'jpg', busy: false, result: null, key: '', error: '' },
      pad: { ratio: '1/1', mode: 'blur', color: '#ffffff', blur: 18, format: 'jpg', quality: 0.92 },
      passport: { sheet: '4x6', size: '35x45', gap: 10, guides: true, bg: '#ffffff', format: 'jpg', quality: 0.95 },
      idsheet: { sheet: 'a4', gap: 70, margin: 170, bg: '#ffffff', labels: true, guides: true, format: 'jpg', quality: 0.95 },
      split: { rows: 2, cols: 2, format: 'png', quality: 0.92 },
      collage: { layout: 'grid', preset: 'square', width: 1080, height: 1080, padding: 24, gap: 16, radius: 18, bg: '#ffffff', fit: 'cover', format: 'png', quality: 0.92 },
      perspective: { format: 'png', quality: 0.95 },
      convert: { format: 'jpg', quality: 0.92, busy: false },
      watermark: { text: '', date: true, name: false, pos: 'br', opacity: 0.72, size: 5, color: '#ffffff', format: 'jpg', quality: 0.92, busy: false },
      metadata: { format: 'jpg', quality: 0.95, busy: false },
      mockup: { device: 'iphone15pro', ratio: '4x5', bg: 'studio', color1: '#e9efff', color2: '#c9d8ff', fit: 'cover', pad: 13, shadow: 72, format: 'png', quality: 0.98 },
    };
  }

  let S = defaultState();
  let pendingFiles = null;
  let drag = null;
  let panDrag = null;
  let booted = false;
  let paintRaf = 0;
  let compressTimer = 0;

  /* ---------------- generic helpers ---------------- */
  function hexRgb(hex) {
    const m = String(hex || '#ffffff').match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    if (!m) return { r: 255, g: 255, b: 255 };
    return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
  }
  function basename(name) {
    return String(name || 'image').replace(/\.[a-z0-9]+$/i, '').replace(/[^\w\-]+/g, '-').replace(/^-+|-+$/g, '') || 'image';
  }
  function fmtBytes(n) {
    const b = Number(n) || 0;
    if (b >= 1024 * 1024) return (b / (1024 * 1024)).toFixed(2) + ' MB';
    if (b >= 1024) return (b / 1024).toFixed(1) + ' KB';
    return b + ' B';
  }
  function blobToBytes(blob) { return blob.arrayBuffer().then((b) => new Uint8Array(b)); }
  function canvasBlob(canvas, format, quality) {
    return new Promise((resolve) => {
      const type = format === 'jpg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
      canvas.toBlob((blob) => resolve(blob), type, type === 'image/png' ? undefined : Number(quality) || 0.92);
    });
  }
  function downloadCanvas(canvas, name, format, quality) {
    canvasBlob(canvas, format, quality).then((blob) => { if (blob) downloadBlob(blob, name); });
  }
  function extFor(fmt) { return fmt === 'jpg' ? 'jpg' : fmt === 'webp' ? 'webp' : 'png'; }
  function limitDims(w, h, max) {
    const sc = Math.min(1, max / Math.max(w, h));
    return { w: Math.max(1, Math.round(w * sc)), h: Math.max(1, Math.round(h * sc)), sc };
  }
  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r || 0, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
  function drawCover(ctx, img, x, y, w, h) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const sc = Math.max(w / iw, h / ih);
    const sw = w / sc, sh = h / sc;
    ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
  }
  function drawContain(ctx, img, x, y, w, h) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const sc = Math.min(w / iw, h / ih);
    const dw = iw * sc, dh = ih * sc;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  function ratioVal(r) {
    if (!r || r === 'free') return 0;
    const p = String(r).split('/').map(Number);
    return p.length === 2 && p[0] && p[1] ? p[0] / p[1] : 0;
  }

  /* ---------------- image loading ---------------- */
  function decodeImageBlob(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => resolve({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }
  function makeImageItem(img, url, file, decodedHeic) {
    return {
      id: 'im_' + (++seq) + '_' + Date.now().toString(36),
      name: file.name || ('photo-' + seq), url, img,
      w: img.naturalWidth || img.width, h: img.naturalHeight || img.height,
      fileSize: file.size || 0, fileType: file.type || 'image', heic: !!decodedHeic,
      crop: { x: 0, y: 0, w: 1, h: 1 },
      persp: [{ x: 0.06, y: 0.06 }, { x: 0.94, y: 0.06 }, { x: 0.94, y: 0.94 }, { x: 0.06, y: 0.94 }],
      bgColor: null, bgAuto: true,
      igPan: { x: 0.5, y: 0.5 },
      _mask: null, _maskRev: 0,
    };
  }
  async function loadFile(file) {
    const name = (file && file.name) || '';
    const okType = /^image\//.test((file && file.type) || '') || /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(name);
    if (!file || !okType) throw new Error('not-image');
    const isHeic = /\.(heic|heif)$/i.test(name) || /^image\/hei[cf]/i.test(file.type || '');
    try {
      const native = await decodeImageBlob(file);
      return makeImageItem(native.img, native.url, file, false);
    } catch (err) {
      if (!isHeic) throw new Error('decode');
    }
    /* HEIC/HEIF: browsers without a native decoder load the local decoder on demand. */
    if (typeof window.heic2any !== 'function' && typeof window.loadScriptOnce === 'function') {
      try { await window.loadScriptOnce('/vendor/heic2any.min.js?v=20261220i'); } catch (err) { /* handled below */ }
    }
    if (typeof window.heic2any !== 'function') throw new Error('heic');
    let converted;
    try {
      const out = await window.heic2any({ blob: file, toType: 'image/jpeg', quality: 0.95 });
      converted = Array.isArray(out) ? out[0] : out;
    } catch (err) { throw new Error('heic'); }
    if (!converted) throw new Error('heic');
    try {
      const decoded = await decodeImageBlob(converted);
      return makeImageItem(decoded.img, decoded.url, file, true);
    } catch (err) { throw new Error('heic'); }
  }

  async function addFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f && (/^image\//.test(f.type || '') || /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(f.name || '')));
    if (!files.length) { notify('Choose image files (JPG, PNG, WebP, HEIC or GIF).'); return; }
    S.busy = true;
    let failed = 0, heicFailed = false, heicCount = 0;
    try {
      const before = S.images.length;
      for (const f of files.slice(0, 40)) {
        try { const item = await loadFile(f); if (item.heic) heicCount++; S.images.push(item); }
        catch (err) { failed++; if (err && err.message === 'heic') heicFailed = true; }
      }
      if (S.images.length === before) {
        notify(heicFailed ? 'This browser cannot decode HEIC. Save it as JPG first.' : 'These files could not be read as images.');
        return;
      }
      if (before === 0) S.selected = 0;
      else if (S.selected >= S.images.length) S.selected = S.images.length - 1;
      if (S.tool === 'stitch') { S.stitch.dirChosen = false; S.stitch.auto = null; prepareStitch(); }
      if (S.tool === 'crop') initCrops();
      if (S.tool === 'bg') { const it = activeImage(); if (it) { it.bgAuto = true; it.bgColor = null; } }
      S.view.fit = true;
      if (heicCount) notify(`${heicCount} HEIC photo${heicCount === 1 ? '' : 's'} decoded in this browser.`);
      else if (failed && !heicFailed) notify(`${failed} file${failed === 1 ? '' : 's'} could not be read and ${failed === 1 ? 'was' : 'were'} skipped.`);
    } finally {
      S.busy = false;
      render();
      if (S.tool === 'bg' && S.bg.mode === 'ai') {
        const it = activeImage();
        if (it && !it._aiMask && !it._aiAttempted) setTimeout(() => runAiBgRemoval(it), 30);
      }
    }
  }

  function clearImages() {
    S.images.forEach((it) => { try { URL.revokeObjectURL(it.url); } catch (e) { /* ignore */ } });
    S.images = [];
    S.selected = 0;
    S.stitch.auto = null; S.stitch.dirChosen = false;
    S.compress.result = null; S.compress.key = '';
  }
  function activeImage() { return S.images[Math.min(S.selected, Math.max(0, S.images.length - 1))] || null; }
  function initCrops() { S.images.forEach((it) => { if (!it.crop) it.crop = { x: 0, y: 0, w: 1, h: 1 }; }); }
  function resetView(resetZoom) {
    S.view.fit = true;
    if (resetZoom) { S.view.zoom = 1; S.view.panX = 0; S.view.panY = 0; }
  }
  function notify(text) { if (typeof toast === 'function') toast(text); }

  /* ============================================================
     Image processing
     ============================================================ */
  function sampleOf(item) {
    if (item._sample) return item._sample;
    const sc = Math.min(1, 500 / Math.max(item.w, item.h));
    const cw = Math.max(1, Math.round(item.w * sc)), ch = Math.max(1, Math.round(item.h * sc));
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(item.img, 0, 0, cw, ch);
    item._sample = { data: ctx.getImageData(0, 0, cw, ch).data, w: cw, h: ch };
    return item._sample;
  }

  /* ---------------- stitch matching ---------------- */
  function pairKey(i) { return i + ':' + (i + 1); }

  /* Compare two sampled overlaps. Returns a colour MAE (0..255), a texture
     estimate, and a small penalty for flat overlaps that match by accident. */
  function compareOverlap(A, B, dir, ovA, ovB, shift, cols, rows) {
    let sum = 0, n = 0, lumSumA = 0, lumSumB = 0, lumSqA = 0, lumSqB = 0;
    const mixLum = (r, g, b) => r * 0.299 + g * 0.587 + b * 0.114;
    if (dir === 'horizontal') {
      const minH = Math.min(A.h, B.h), minW = Math.min(A.w, B.w);
      const startA = A.w - ovA;
      for (let r = 0; r < rows; r++) {
        const ay = Math.min(A.h - 1, Math.floor((r + 0.5) * minH / rows));
        const by = ay + shift;
        if (by < 0 || by >= B.h) continue;
        for (let c = 0; c < cols; c++) {
          const ax = startA + Math.min(ovA - 1, Math.floor((c + 0.5) * ovA / cols));
          const bx = Math.min(minW - 1, Math.floor((c + 0.5) * Math.min(ovB, minW) / cols));
          if (ax < 0 || ax >= A.w || bx < 0 || bx >= B.w) continue;
          const ia = (ay * A.w + ax) * 4, ib = (by * B.w + bx) * 4;
          const ar = A.data[ia], ag = A.data[ia + 1], ab = A.data[ia + 2];
          const br = B.data[ib], bg = B.data[ib + 1], bb = B.data[ib + 2];
          sum += Math.abs(ar - br) + Math.abs(ag - bg) + Math.abs(ab - bb);
          const la = mixLum(ar, ag, ab), lb = mixLum(br, bg, bb);
          lumSumA += la; lumSqA += la * la; lumSumB += lb; lumSqB += lb * lb;
          n++;
        }
      }
    } else {
      const minW = Math.min(A.w, B.w), minH = Math.min(A.h, B.h);
      const startA = A.h - ovA;
      for (let c = 0; c < cols; c++) {
        const ax = Math.min(A.w - 1, Math.floor((c + 0.5) * minW / cols));
        const bx = ax + shift;
        if (bx < 0 || bx >= B.w) continue;
        for (let r = 0; r < rows; r++) {
          const ay = startA + Math.min(ovA - 1, Math.floor((r + 0.5) * ovA / rows));
          const by = Math.min(minH - 1, Math.floor((r + 0.5) * Math.min(ovB, minH) / rows));
          if (ay < 0 || ay >= A.h || by < 0 || by >= B.h) continue;
          const ia = (ay * A.w + ax) * 4, ib = (by * B.w + bx) * 4;
          const ar = A.data[ia], ag = A.data[ia + 1], ab = A.data[ia + 2];
          const br = B.data[ib], bg = B.data[ib + 1], bb = B.data[ib + 2];
          sum += Math.abs(ar - br) + Math.abs(ag - bg) + Math.abs(ab - bb);
          const la = mixLum(ar, ag, ab), lb = mixLum(br, bg, bb);
          lumSumA += la; lumSqA += la * la; lumSumB += lb; lumSqB += lb * lb;
          n++;
        }
      }
    }
    if (n < 20) return { score: 255, raw: 255, texture: 0, n };
    const raw = sum / (n * 3);
    const varA = Math.max(0, lumSqA / n - Math.pow(lumSumA / n, 2));
    const varB = Math.max(0, lumSqB / n - Math.pow(lumSumB / n, 2));
    const texture = Math.min(varA, varB);
    /* A flat block of colour can look like a 0-score match. Penalise it unless
       both images are near-uniform (in which case there is no real detail). */
    const flatPenalty = texture < 26 ? (26 - texture) * 0.8 : 0;
    return { score: raw + flatPenalty, raw, texture, n };
  }

  function matchPair(a, b, dir) {
    const A = sampleOf(a), B = sampleOf(b);
    if (!A.data || !B.data) return { score: 255, overlap: 0, shift: 0, match: 0 };
    const axisA = dir === 'horizontal' ? 'w' : 'h';
    const axisB = axisA;
    const minOriginal = Math.min(a[axisA], b[axisB]);
    const lenA = A[axisA], lenB = B[axisB];
    const crossA = dir === 'horizontal' ? A.h : A.w;
    const crossB = dir === 'horizontal' ? B.h : B.w;
    const minCross = Math.min(crossA, crossB);
    const ovLo = Math.max(5, Math.round(lenA * 0.045));
    const ovHi = Math.max(ovLo + 1, Math.min(lenA - 2, Math.round(lenA * 0.82)));
    const maxShift = Math.max(2, Math.min(18, Math.round(minCross * 0.07)));
    const toOriginal = (v, axis) => v * (axis === 'w' ? a.w / A.w : a.h / A.h);

    const evaluate = (ov, shift, cols, rows) => {
      const ovO = toOriginal(ov, axisA);
      const ovB = Math.round(ovO * (B[axisB] / b[axisB]));
      if (ovB < 4 || ovB >= lenB - 1 || ovO >= minOriginal * 0.94) return null;
      return compareOverlap(A, B, dir, ov, ovB, shift, cols, rows);
    };

    let best = { ov: ovLo, shift: 0, score: Infinity, raw: 255, texture: 0 };
    /* Pass 1: wide coarse scan over overlap size and cross-axis shift. */
    const coarseStep = Math.max(1, Math.round((ovHi - ovLo) / 76));
    for (let ov = ovLo; ov <= ovHi; ov += coarseStep) {
      for (let shift = -maxShift; shift <= maxShift; shift += 2) {
        const r = evaluate(ov, shift, 18, 18);
        if (!r || r.score >= best.score) continue;
        best = { ov, shift, score: r.score, raw: r.raw, texture: r.texture };
      }
    }
    /* Pass 2: dense local refine around the best coarse seam. */
    const centreOv = best.ov, centreShift = best.shift;
    for (let ov = Math.max(ovLo, centreOv - coarseStep - 1); ov <= Math.min(ovHi, centreOv + coarseStep + 1); ov++) {
      for (let shift = centreShift - 2; shift <= centreShift + 2; shift++) {
        const r = evaluate(ov, shift, 30, 28);
        if (!r) continue;
        /* Prefer the larger overlap when two alignments score almost the same. */
        const nearlyTied = Math.abs(r.score - best.score) <= 0.6 && ov > best.ov;
        if (r.score < best.score - 0.01 || nearlyTied) {
          best = { ov, shift, score: r.score, raw: r.raw, texture: r.texture };
        }
      }
    }
    /* Pass 3: one-pixel polish in both axes. */
    const polishOv = best.ov, polishShift = best.shift;
    for (const ov of [polishOv - 1, polishOv, polishOv + 1]) {
      for (let shift = polishShift - 1; shift <= polishShift + 1; shift++) {
        const r = evaluate(ov, shift, 38, 34);
        if (r && r.score < best.score) best = { ov, shift, score: r.score, raw: r.raw, texture: r.texture };
      }
    }

    const accepted = best.score <= 30 && best.texture >= 6;
    if (!accepted) return { score: Math.min(255, best.score), overlap: 0, shift: 0, match: 0 };
    const match = Math.max(5, Math.min(100, Math.round(100 - best.score * 3)));
    const overlap = Math.round(toOriginal(best.ov, axisA));
    const shiftOut = Math.round(best.shift * ((dir === 'horizontal' ? a.h : a.w) / (dir === 'horizontal' ? A.h : A.w)));
    return { score: best.score, overlap, shift: shiftOut, match };
  }

  function prepareStitch() {
    if (S.images.length < 2) { S.stitch.auto = null; return; }
    const horizontal = {}, vertical = {};
    let sumH = 0, sumV = 0, confH = 0, confV = 0;
    for (let i = 0; i < S.images.length - 1; i++) {
      const h = matchPair(S.images[i], S.images[i + 1], 'horizontal');
      const v = matchPair(S.images[i], S.images[i + 1], 'vertical');
      horizontal[pairKey(i)] = h; vertical[pairKey(i)] = v;
      sumH += h.score; sumV += v.score;
      confH += h.match + (h.match ? h.overlap / Math.max(1, Math.min(S.images[i].w, S.images[i + 1].w)) * 20 : 0);
      confV += v.match + (v.match ? v.overlap / Math.max(1, Math.min(S.images[i].h, S.images[i + 1].h)) * 20 : 0);
    }
    const autoDir = Math.abs(confV - confH) > 0.5 ? (confV > confH ? 'vertical' : 'horizontal') : (sumV < sumH ? 'vertical' : 'horizontal');
    const chosen = autoDir === 'horizontal' ? horizontal : vertical;
    let totalMatch = 0, totalOverlap = 0, matched = 0;
    for (let i = 0; i < S.images.length - 1; i++) {
      const m = chosen[pairKey(i)];
      if (m && m.match) { totalMatch += m.match; totalOverlap += m.overlap; matched++; }
    }
    S.stitch.auto = {
      dir: autoDir, horizontal, vertical,
      match: matched ? Math.round(totalMatch / matched) : 0,
      overlap: matched ? Math.round(totalOverlap / matched) : 0,
    };
    if (!S.stitch.dirChosen) S.stitch.dir = autoDir;
    arrangeStitch();
  }
  function arrangeStitch() {
    if (!S.images.length) return;
    const dir = S.stitch.dir, auto = S.stitch.auto;
    S.images[0].x = 0; S.images[0].y = 0;
    for (let i = 1; i < S.images.length; i++) {
      const prev = S.images[i - 1], cur = S.images[i];
      const m = auto && auto[dir] && auto[dir][pairKey(i - 1)];
      const use = m && m.match > 0;
      if (dir === 'horizontal') {
        cur.x = Math.round(prev.x + prev.w - (use ? m.overlap : 0));
        cur.y = Math.round(prev.y + (use ? (m.shift || 0) : 0));
      } else {
        cur.y = Math.round(prev.y + prev.h - (use ? m.overlap : 0));
        cur.x = Math.round(prev.x + (use ? (m.shift || 0) : 0));
      }
    }
  }
  function stitchBounds() {
    if (!S.images.length) return { minX: 0, minY: 0, w: 1, h: 1 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    S.images.forEach((it) => {
      minX = Math.min(minX, it.x || 0); minY = Math.min(minY, it.y || 0);
      maxX = Math.max(maxX, (it.x || 0) + it.w); maxY = Math.max(maxY, (it.y || 0) + it.h);
    });
    return { minX, minY, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
  }
  function drawStitch(canvas, forExport) {
    const b = stitchBounds();
    const lim = forExport ? limitDims(b.w, b.h, 9000) : limitDims(b.w, b.h, 1700);
    canvas.width = lim.w; canvas.height = lim.h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = forExport && S.stitch.format === 'jpg' ? '#ffffff' : '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    S.images.forEach((it, i) => {
      const x = ((it.x || 0) - b.minX) * lim.sc, y = ((it.y || 0) - b.minY) * lim.sc;
      ctx.drawImage(it.img, x, y, it.w * lim.sc, it.h * lim.sc);
      if (!forExport && i === S.selected) {
        ctx.save();
        ctx.strokeStyle = '#ff5a1f'; ctx.lineWidth = 2; ctx.setLineDash([7, 5]);
        ctx.strokeRect(x + 1, y + 1, Math.max(0, it.w * lim.sc - 2), Math.max(0, it.h * lim.sc - 2));
        ctx.restore();
      }
    });
    S._stitchView = { b, sc: lim.sc, canvas: canvas };
    return lim;
  }

  /* ---------------- Instagram split: horizontal stitch cut into 1:1 tiles ---------------- */
  function igTileSize() {
    const v = Math.round(Number(S.igsplit.size) || 1080);
    return Math.max(256, Math.min(2400, v));
  }
  function igPanOf(it) {
    if (!it.igPan) it.igPan = { x: 0.5, y: 0.5 };
    it.igPan.x = Math.max(0, Math.min(1, Number(it.igPan.x) || 0));
    it.igPan.y = Math.max(0, Math.min(1, Number(it.igPan.y) || 0));
    return it.igPan;
  }
  function paintIgTile(ctx, it, x, y, size) {
    const pan = igPanOf(it);
    const sc = Math.max(size / it.w, size / it.h);
    const dw = it.w * sc, dh = it.h * sc;
    const offX = (dw - size) * pan.x, offY = (dh - size) * pan.y;
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, size, size); ctx.clip();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, size, size);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(it.img, x - offX, y - offY, dw, dh);
    ctx.restore();
  }
  function drawIgSplit(canvas, forExport) {
    const n = Math.max(1, S.images.length);
    const tile = forExport ? igTileSize() : 420;
    const lim = limitDims(tile * n, tile, forExport ? 12000 : 1700);
    canvas.width = lim.w; canvas.height = lim.h;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (S.igsplit.format === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    S.images.forEach((it, i) => {
      paintIgTile(ctx, it, i * lim.h, 0, lim.h);
      if (!forExport && i === S.selected) {
        ctx.save(); ctx.strokeStyle = '#d6f36b'; ctx.lineWidth = 3; ctx.strokeRect(i * lim.h + 1.5, 1.5, lim.h - 3, lim.h - 3); ctx.restore();
      }
    });
    return { n, tile: igTileSize(), w: canvas.width, h: canvas.height };
  }

  /* ---------------- background remover (Open-Source AI + Color Matte) ---------------- */
  let imglyPromise = null;
  let transformersRmbgPromise = null;
  const IMGLY_URLS = [
    'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm',
    'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.6.0/+esm',
  ];
  const TF_URL_BG = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5/dist/transformers.min.js';

  async function loadImgly() {
    if (!imglyPromise) {
      imglyPromise = (async () => {
        let last = null;
        for (const u of IMGLY_URLS) {
          try {
            const mod = await import(u);
            const fn = mod.removeBackground || mod.default;
            if (typeof fn === 'function') return fn;
          } catch (err) { last = err; }
        }
        imglyPromise = null;
        throw last || new Error('Could not load @imgly/background-removal');
      })();
    }
    return imglyPromise;
  }

  async function loadRmbgPipeline() {
    if (!transformersRmbgPromise) {
      transformersRmbgPromise = (async () => {
        const tf = await import(TF_URL_BG);
        if (tf.env) { tf.env.allowLocalModels = false; tf.env.useBrowserCache = true; }
        return tf.pipeline('image-segmentation', 'briaai/RMBG-1.4');
      })().catch((err) => { transformersRmbgPromise = null; throw err; });
    }
    return transformersRmbgPromise;
  }

  async function decodeMaskBlobToAlpha(blob, w, h) {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      const px = ctx.getImageData(0, 0, w, h).data;
      const alpha = new Uint8ClampedArray(w * h);
      for (let i = 0; i < w * h; i++) alpha[i] = px[i * 4];
      return { w, h, alpha };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function runAiBgRemoval(it, opts) {
    if (!it || S.bg.aiBusy) return;
    const force = Boolean(opts && opts.force);
    if (!force && it._aiMask && it._aiMask.quality === S.bg.aiQuality) return;
    it._aiAttempted = S.bg.aiQuality;
    S.bg.aiBusy = true;
    S.bg.aiError = '';
    S.bg.aiStage = 'Loading open-source AI cutout model…';
    S.bg.aiPct = 4;
    if (S.tool === 'bg') render();

    const lim = limitDims(it.w, it.h, 2000);
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = lim.w; srcCanvas.height = lim.h;
    srcCanvas.getContext('2d').drawImage(it.img, 0, 0, lim.w, lim.h);

    try {
      const srcBlob = await canvasBlob(srcCanvas, 'png', 1);
      if (!srcBlob) throw new Error('Could not read source photo.');

      let mask = null;
      try {
        const removeBackground = await loadImgly();
        const maskBlob = await removeBackground(srcBlob, {
          model: S.bg.aiQuality === 'isnet_quint8' ? 'isnet_quint8' : 'isnet_fp16',
          proxyToWorker: true,
          output: { format: 'image/png', quality: 1, type: 'mask' },
          progress: (key, current, total) => {
            if (total > 0) {
              const pct = Math.min(98, Math.max(5, Math.round((current / total) * 100)));
              const label = /fetch/i.test(String(key || '')) ? 'Downloading AI model (cached after 1st use)…' : 'Refining subject cutout…';
              S.bg.aiStage = label;
              S.bg.aiPct = pct;
              const barEl = $('[data-bg-ai-bar]');
              const lblEl = $('[data-bg-ai-stage]');
              if (barEl) barEl.style.width = pct + '%';
              if (lblEl) lblEl.textContent = `${label} ${pct}%`;
            }
          },
        });
        mask = await decodeMaskBlobToAlpha(maskBlob, lim.w, lim.h);
      } catch (imglyErr) {
        // Fallback to briaai/RMBG-1.4 via Transformers.js
        S.bg.aiStage = 'Switching to RMBG-1.4 subject cutout…';
        S.bg.aiPct = 35;
        const segmentator = await loadRmbgPipeline();
        const dataUrl = srcCanvas.toDataURL('image/png');
        const result = await segmentator(dataUrl);
        const segMask = Array.isArray(result) ? (result[0] && result[0].mask) : (result && result.mask);
        if (!segMask || !segMask.data) throw imglyErr;
        const mW = segMask.width, mH = segMask.height;
        const mc = document.createElement('canvas'); mc.width = mW; mc.height = mH;
        const mCtx = mc.getContext('2d');
        const imgData = mCtx.createImageData(mW, mH);
        const channels = segMask.channels || 1;
        for (let i = 0; i < mW * mH; i++) {
          const v = segMask.data[i * channels];
          imgData.data[i * 4] = v; imgData.data[i * 4 + 1] = v; imgData.data[i * 4 + 2] = v; imgData.data[i * 4 + 3] = 255;
        }
        mCtx.putImageData(imgData, 0, 0);
        const sc = document.createElement('canvas'); sc.width = lim.w; sc.height = lim.h;
        const sCtx = sc.getContext('2d', { willReadFrequently: true });
        sCtx.imageSmoothingEnabled = true; sCtx.imageSmoothingQuality = 'high';
        sCtx.drawImage(mc, 0, 0, lim.w, lim.h);
        const scaled = sCtx.getImageData(0, 0, lim.w, lim.h).data;
        const alpha = new Uint8ClampedArray(lim.w * lim.h);
        for (let i = 0; i < lim.w * lim.h; i++) alpha[i] = scaled[i * 4];
        mask = { w: lim.w, h: lim.h, alpha };
      }

      mask.quality = S.bg.aiQuality;
      it._aiMask = mask;
      it._bgCache = null;
      S.bg.aiStage = 'AI cutout ready';
      S.bg.aiPct = 100;
    } catch (err) {
      S.bg.aiError = 'AI model unavailable offline yet — using Solid Color cutout mode.';
      S.bg.mode = 'color';
    } finally {
      S.bg.aiBusy = false;
      if (S.tool === 'bg') render();
      else paintSoon();
    }
  }

  /* Pulls true interior foreground colour onto semi-transparent edge pixels to remove background colour spill/halo */
  function defringeForeground(d, alpha, W, H) {
    const copy = new Uint8ClampedArray(d);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const p = y * W + x;
        const a = alpha[p];
        if (a < 10 || a > 235) continue;
        let rSum = 0, gSum = 0, bSum = 0, wSum = 0;
        for (let dy = -2; dy <= 2; dy++) {
          const yy = y + dy; if (yy < 0 || yy >= H) continue;
          for (let dx = -2; dx <= 2; dx++) {
            const xx = x + dx; if (xx < 0 || xx >= W) continue;
            const np = yy * W + xx;
            const na = alpha[np];
            if (na < 236) continue;
            const wt = na * (1 / (1 + dx * dx + dy * dy));
            const ni = np * 4;
            rSum += copy[ni] * wt;
            gSum += copy[ni + 1] * wt;
            bSum += copy[ni + 2] * wt;
            wSum += wt;
          }
        }
        if (wSum > 0) {
          const i = p * 4;
          const mix = Math.min(0.85, (240 - a) / 220);
          d[i] = Math.round(copy[i] * (1 - mix) + (rSum / wSum) * mix);
          d[i + 1] = Math.round(copy[i + 1] * (1 - mix) + (gSum / wSum) * mix);
          d[i + 2] = Math.round(copy[i + 2] * (1 - mix) + (bSum / wSum) * mix);
        }
      }
    }
  }

  function bgKey(it) {
    return [
      it.id, it.w, it.h, S.bg.mode, S.bg.aiQuality, S.bg.aiBias, S.bg.defringe ? 1 : 0,
      S.bg.backdrop, S.bg.backdropColor, it._aiMask ? it._aiMask.quality : 'none',
      it.bgColor || 'auto', S.bg.tolerance, S.bg.feather, S.bg.edge ? 1 : 0, S.bg.trim ? 1 : 0,
      it._mask ? (it._maskRev || 0) : 'nomask',
    ].join('|');
  }
  function detectBgColor(it) {
    const s = sampleOf(it);
    const pts = [];
    const push = (x, y) => {
      const i = (y * s.w + x) * 4;
      pts.push([s.data[i], s.data[i + 1], s.data[i + 2]]);
    };
    for (let k = 0; k < 5; k++) {
      push(k, 0); push(s.w - 1 - k, 0); push(k, s.h - 1); push(s.w - 1 - k, s.h - 1);
    }
    const med = [0, 1, 2].map((c) => pts.map((p) => p[c]).sort((a, b) => a - b)[Math.floor(pts.length / 2)]);
    return '#' + med.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  }
  function processedBg(it) {
    const key = bgKey(it);
    if (it._bgCache && it._bgCache.key === key) return it._bgCache;
    const lim = limitDims(it.w, it.h, 2600);
    const W = lim.w, H = lim.h;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(it.img, 0, 0, W, H);
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    const alpha = new Float32Array(W * H);

    if (S.bg.mode === 'mask') {
      for (let p = 0; p < W * H; p++) alpha[p] = 255;
    } else if (S.bg.mode === 'ai' && it._aiMask && it._aiMask.alpha) {
      const mask = it._aiMask;
      const mc = document.createElement('canvas'); mc.width = mask.w; mc.height = mask.h;
      const mCtx = mc.getContext('2d');
      const mImg = mCtx.createImageData(mask.w, mask.h);
      for (let i = 0; i < mask.w * mask.h; i++) {
        const a = mask.alpha[i];
        mImg.data[i * 4] = a; mImg.data[i * 4 + 1] = a; mImg.data[i * 4 + 2] = a; mImg.data[i * 4 + 3] = 255;
      }
      mCtx.putImageData(mImg, 0, 0);
      const sc = document.createElement('canvas'); sc.width = W; sc.height = H;
      const sCtx = sc.getContext('2d', { willReadFrequently: true });
      sCtx.imageSmoothingEnabled = true; sCtx.imageSmoothingQuality = 'high';
      sCtx.drawImage(mc, 0, 0, W, H);
      const sd = sCtx.getImageData(0, 0, W, H).data;
      const bias = Number(S.bg.aiBias) || 0;
      for (let p = 0; p < W * H; p++) {
        const rawA = sd[p * 4];
        const shifted = ((rawA - 128) * 1.12) + 128 + (bias * 2.4);
        alpha[p] = Math.max(0, Math.min(255, shifted));
      }
    } else {
      const colorHex = S.bg.color || '#ffffff';
      const bg = hexRgb(colorHex);
      const thr = Math.max(0, Number(S.bg.tolerance) || 0) * 2.35;
      // Perceptual luminance-weighted color distance preserves low-saturation subject details
      const dist = (i) => {
        const dr = d[i] - bg.r, dg = d[i + 1] - bg.g, db = d[i + 2] - bg.b;
        const rMean = (d[i] + bg.r) * 0.5;
        return Math.sqrt(((2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db) / 9);
      };
      const removed = new Uint8Array(W * H);
      if (S.bg.edge) {
        const queue = new Int32Array(W * H);
        let qh = 0, qt = 0;
        const consider = (p) => {
          if (removed[p]) return;
          if (dist(p * 4) <= thr) { removed[p] = 1; queue[qt++] = p; }
        };
        for (let x = 0; x < W; x++) { consider(x); consider((H - 1) * W + x); }
        for (let y = 1; y < H - 1; y++) { consider(y * W); consider(y * W + W - 1); }
        while (qh < qt) {
          const p = queue[qh++];
          const x = p % W, y = (p / W) | 0;
          if (x > 0) consider(p - 1);
          if (x < W - 1) consider(p + 1);
          if (y > 0) consider(p - W);
          if (y < H - 1) consider(p + W);
        }
      } else {
        for (let p = 0; p < W * H; p++) if (dist(p * 4) <= thr) removed[p] = 1;
      }
      for (let p = 0; p < W * H; p++) alpha[p] = removed[p] ? 0 : 255;
      if (S.bg.edge) {
        const band = Math.max(5, thr * 0.48);
        for (let y = 1; y < H - 1; y++) {
          for (let x = 1; x < W - 1; x++) {
            const p = y * W + x;
            if (removed[p]) continue;
            const near = removed[p - 1] || removed[p + 1] || removed[p - W] || removed[p + W]
              || removed[p - W - 1] || removed[p - W + 1] || removed[p + W - 1] || removed[p + W + 1];
            if (!near) continue;
            const dd = dist(p * 4);
            alpha[p] = 255 * Math.max(0, Math.min(1, (dd - thr) / Math.max(1, band)));
          }
        }
      }
    }

    /* Direct mask brush: painted pixels are removed from the cutout. */
    if (it._mask) {
      const mc = document.createElement('canvas'); mc.width = W; mc.height = H;
      const mCtx2 = mc.getContext('2d', { willReadFrequently: true });
      mCtx2.imageSmoothingEnabled = true; mCtx2.imageSmoothingQuality = 'high';
      mCtx2.drawImage(it._mask, 0, 0, W, H);
      const md = mCtx2.getImageData(0, 0, W, H).data;
      for (let p = 0; p < W * H; p++) {
        const m = md[p * 4 + 3] / 255;
        if (m > 0.004) alpha[p] = alpha[p] * (1 - m);
      }
    }

    const radius = Math.max(0, Math.min(3, Math.round(Number(S.bg.feather) || 0)));
    if (radius > 0) {
      const tmp = new Float32Array(alpha);
      for (let pass = 0; pass < radius; pass++) {
        const src = new Float32Array(tmp);
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            const p = y * W + x;
            let sum = 0, n = 0;
            for (let dy = -1; dy <= 1; dy++) {
              const yy = y + dy; if (yy < 0 || yy >= H) continue;
              for (let dx = -1; dx <= 1; dx++) {
                const xx = x + dx; if (xx < 0 || xx >= W) continue;
                sum += src[yy * W + xx]; n++;
              }
            }
            tmp[p] = sum / n;
          }
        }
      }
      alpha.set(tmp);
    }

    if (S.bg.defringe) defringeForeground(d, alpha, W, H);

    let minX = W, minY = H, maxX = -1, maxY = -1;
    const solidFill = S.bg.backdrop === 'solid' ? hexRgb(S.bg.backdropColor || '#ffffff') : null;
    for (let p = 0; p < W * H; p++) {
      const a = Math.round(alpha[p]);
      if (solidFill) {
        const t = a / 255;
        const i = p * 4;
        d[i] = Math.round(d[i] * t + solidFill.r * (1 - t));
        d[i + 1] = Math.round(d[i + 1] * t + solidFill.g * (1 - t));
        d[i + 2] = Math.round(d[i + 2] * t + solidFill.b * (1 - t));
        d[i + 3] = 255;
      } else {
        d[p * 4 + 3] = a;
      }
      if (a > 8) {
        const x = p % W, y = (p / W) | 0;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
    ctx.putImageData(img, 0, 0);
    let out = c;
    if (S.bg.trim && maxX >= minX && maxY >= minY) {
      const tw = Math.max(1, maxX - minX + 1), th = Math.max(1, maxY - minY + 1);
      const tc = document.createElement('canvas'); tc.width = tw; tc.height = th;
      tc.getContext('2d').drawImage(c, minX, minY, tw, th, 0, 0, tw, th);
      out = tc;
    }
    const res = { key, canvas: out, src: lim };
    it._bgCache = res;
    return res;
  }
  function sampleBgAt(it, nx, ny) {
    const s = sampleOf(it);
    const x = Math.max(0, Math.min(s.w - 1, Math.round(nx * (s.w - 1))));
    const y = Math.max(0, Math.min(s.h - 1, Math.round(ny * (s.h - 1))));
    const i = (y * s.w + x) * 4;
    const hex = '#' + [s.data[i], s.data[i + 1], s.data[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('');
    S.bg.color = hex; S.bg.auto = false; S.bg.pick = false;
    const active = activeImage(); if (active) active.bgColor = hex;
    if (active) active._bgCache = null;
  }

  /* ---------------- direct mask brush for the background remover ---------------- */
  function ensureMask(it) {
    if (it._mask) return it._mask;
    const lim = limitDims(it.w, it.h, 1400);
    const c = document.createElement('canvas'); c.width = lim.w; c.height = lim.h;
    it._mask = c; it._maskRev = (it._maskRev || 0) + 1;
    return c;
  }
  function paintMaskAt(it, nx, ny, last) {
    const c = ensureMask(it);
    const ctx = c.getContext('2d');
    const r = Math.max(2, (Number(S.bg.maskSize) || 8) / 100 * Math.max(c.width, c.height) / 2);
    ctx.save();
    ctx.globalCompositeOperation = S.bg.maskErase ? 'destination-out' : 'source-over';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = '#ffffff'; ctx.fillStyle = '#ffffff'; ctx.lineWidth = r * 2;
    if (last) {
      ctx.beginPath();
      ctx.moveTo(last.x * c.width, last.y * c.height);
      ctx.lineTo(nx * c.width, ny * c.height);
      ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(nx * c.width, ny * c.height, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    it._maskRev = (it._maskRev || 0) + 1;
    it._bgCache = null;
  }
  function clearMask(it) {
    it._mask = null;
    it._maskRev = (it._maskRev || 0) + 1;
    it._bgCache = null;
  }

  /* ---------------- compress to target size ---------------- */
  function compressSource(it) {
    const c = document.createElement('canvas'); c.width = it.w; c.height = it.h;
    const ctx = c.getContext('2d');
    if (S.compress.format === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, it.w, it.h); }
    ctx.drawImage(it.img, 0, 0);
    return c;
  }
  function estimateBytes(canvas, mime, quality) {
    try {
      const url = canvas.toDataURL(mime, mime === 'image/png' ? undefined : quality);
      const comma = url.indexOf(',');
      return comma < 0 ? 0 : Math.round((url.length - comma - 1) * 0.75);
    } catch (err) { return 0; }
  }
  async function compressCanvasToTarget(source, targetBytes, format) {
    const mime = format === 'jpg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
    const toBlob = (canvas, quality) => new Promise((resolve) => canvas.toBlob((b) => resolve(b), mime, mime === 'image/png' ? undefined : quality));
    const bestQualityFor = (canvas) => {
      let lo = 0.04, hi = 0.98, best = null;
      for (let i = 0; i < 8; i++) {
        const mid = (lo + hi) / 2;
        const estimate = estimateBytes(canvas, mime, mid);
        if (!estimate) break;
        if (estimate <= targetBytes) { best = mid; lo = mid + 0.02; }
        else hi = mid - 0.02;
        if (hi - lo < 0.015) break;
      }
      return best;
    };
    if (format !== 'png') {
      const q = bestQualityFor(source);
      if (q != null) {
        const blob = await toBlob(source, q);
        if (blob) return { blob, quality: q, scale: 1, w: source.width, h: source.height };
      }
    }
    // PNG or still too large: step dimensions down gently.
    let sc = 0.92;
    for (let step = 0; step < 11; step++) {
      const w = Math.max(64, Math.round(source.width * sc)), h = Math.max(64, Math.round(source.height * sc));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      if (format === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
      ctx.drawImage(source, 0, 0, w, h);
      if (format === 'png') {
        if (estimateBytes(c, mime) <= targetBytes) {
          const blob = await toBlob(c, 1);
          if (blob) return { blob, quality: 1, scale: sc, w, h };
        }
      } else {
        const q = bestQualityFor(c);
        if (q != null) {
          const blob = await toBlob(c, q);
          if (blob) return { blob, quality: q, scale: sc, w, h };
        }
      }
      sc *= 0.86;
      if (Math.max(64, Math.round(source.width * sc)) <= 64 && Math.max(64, Math.round(source.height * sc)) <= 64) break;
    }
    return null;
  }
  function compressKey(it) {
    return [it.id, S.compress.target, S.compress.unit, S.compress.format, it.w, it.h].join('|');
  }
  function scheduleCompress() {
    clearTimeout(compressTimer);
    const it = activeImage();
    if (S.tool !== 'compress' || !it) return;
    const key = compressKey(it);
    if (S.compress.result && S.compress.key === key) { paint(); return; }
    S.compress.key = key; S.compress.result = null; S.compress.error = ''; S.compress.busy = true;
    const info = $('[data-compress-info]');
    if (info) info.textContent = 'Compressing…';
    const dlBtn = $('[data-ig-action="download"]'); if (dlBtn) dlBtn.disabled = true;
    paint();
    compressTimer = setTimeout(async () => {
      if (S.tool !== 'compress' || compressKey(activeImage() || {}) !== key) return;
      const bytes = Math.max(1024, Math.round((Number(S.compress.target) || 1) * (S.compress.unit === 'MB' ? 1024 * 1024 : 1024)));
      try {
        const source = compressSource(it);
        const res = await compressCanvasToTarget(source, bytes, S.compress.format);
        if (S.tool !== 'compress' || compressKey(activeImage() || {}) !== key) return;
        if (!res) {
          S.compress.result = null; S.compress.error = 'Could not reach that size. Try a larger target or WebP.';
        } else {
          let decoded = null;
          try {
            if (typeof createImageBitmap === 'function') decoded = await createImageBitmap(res.blob);
          } catch (err) { decoded = null; }
          if (!decoded) {
            const url = URL.createObjectURL(res.blob);
            decoded = await new Promise((resolve) => {
              const img = new Image();
              img.onload = () => resolve(img);
              img.onerror = () => resolve(null);
              img.src = url;
            });
            if (decoded) S.compress._url = url;
          }
          if (decoded) {
            S.compress.result = { ...res, img: decoded, bytes: res.blob.size };
          } else {
            S.compress.result = null;
            S.compress.error = 'Could not read the compressed result.';
          }
          S.compress.busy = false;
        }
      } catch (err) {
        S.compress.busy = false; S.compress.error = (err && err.message) || 'Compression failed.';
      }
      if (S.tool === 'compress' && compressKey(activeImage() || {}) === key) {
        S.compress.busy = false;
        paint(); updateCompressInfo();
        const btn = $('[data-ig-action="download"]'); if (btn) btn.disabled = !S.compress.result;
      }
    }, 180);
  }
  function updateCompressInfo() {
    const box = $('[data-compress-info]');
    if (!box) return;
    const it = activeImage();
    if (!it) { box.textContent = ''; return; }
    if (S.compress.busy) { box.textContent = 'Compressing…'; return; }
    if (S.compress.error) { box.textContent = S.compress.error; return; }
    const r = S.compress.result;
    if (r) box.innerHTML = `Result: <b>${esc(fmtBytes(r.bytes))}</b> · ${r.w} × ${r.h} px${r.scale < 1 ? ' · resized to fit' : ''}`;
    else box.textContent = `Original: ${fmtBytes(it.fileSize || 0)} · ${it.w} × ${it.h} px`;
  }

  /* ---------------- resize / pad / passport helpers ---------------- */
  function resizeOutDims(it) {
    const r = S.resize;
    const dpi = Math.max(36, Number(r.dpi) || 300);
    if (r.unit === 'percent') {
      const p = Math.max(1, Math.min(800, Number(r.percent) || 100));
      return { w: Math.max(1, Math.round(it.w * p / 100)), h: Math.max(1, Math.round(it.h * p / 100)) };
    }
    let w = Number(r.width) || it.w, h = Number(r.height) || it.h;
    if (r.unit === 'cm') { w = w / 2.54 * dpi; h = h / 2.54 * dpi; }
    else if (r.unit === 'in') { w = w * dpi; h = h * dpi; }
    if (r.lock && w && !h) h = w * it.h / it.w;
    return { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
  }
  function setResizePreset(id) {
    const p = RESIZE_PRESETS[id] || RESIZE_PRESETS.custom;
    S.resize.preset = id;
    if (p.w != null && p.h != null) {
      S.resize.width = p.w; S.resize.height = p.h; S.resize.dpi = p.dpi; S.resize.unit = 'px';
    }
  }
  function padOutDims(it) {
    const r = ratioVal(S.pad.ratio) || 1;
    const L = Math.max(it.w, it.h);
    if (r >= 1) return { w: L, h: Math.max(1, Math.round(L / r)) };
    return { w: Math.max(1, Math.round(L * r)), h: L };
  }
  function drawPad(canvas, it, forExport) {
    const dims = padOutDims(it);
    const lim = forExport ? limitDims(dims.w, dims.h, 6000) : limitDims(dims.w, dims.h, 1700);
    canvas.width = lim.w; canvas.height = lim.h;
    const ctx = canvas.getContext('2d');
    const mode = S.pad.mode;
    if (mode === 'blur' && 'filter' in ctx) {
      ctx.save();
      ctx.filter = `blur(${Math.max(0, Number(S.pad.blur) || 0) * lim.sc}px)`;
      ctx.fillStyle = '#111111'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      drawCover(ctx, it.img, -canvas.width * 0.08, -canvas.height * 0.08, canvas.width * 1.16, canvas.height * 1.16);
      ctx.restore();
      // subtle dark veil helps the sharp photo stand out
      ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else {
      const color = mode === 'white' ? '#ffffff' : mode === 'black' ? '#000000' : (S.pad.color || '#ffffff');
      ctx.fillStyle = color; ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (mode === 'blur') {
        ctx.fillStyle = 'rgba(0,0,0,.12)';
        drawCover(ctx, it.img, 0, 0, canvas.width, canvas.height);
      }
    }
    drawContain(ctx, it.img, 0, 0, canvas.width, canvas.height);
    return dims;
  }
  function passportLayout() {
    const sheet = SHEETS[S.passport.sheet] || SHEETS['4x6'];
    const ps = PASSPORT_SIZES[S.passport.size] || PASSPORT_SIZES['35x45'];
    const pw = Math.round(ps.w / 25.4 * sheet.dpi), ph = Math.round(ps.h / 25.4 * sheet.dpi);
    const margin = Math.round(sheet.dpi * 0.12);
    const gap = Math.max(0, Number(S.passport.gap) || 0);
    const cols = Math.max(1, Math.floor((sheet.w - margin * 2 + gap) / (pw + gap)));
    const rows = Math.max(1, Math.floor((sheet.h - margin * 2 + gap) / (ph + gap)));
    const totalW = cols * pw + (cols - 1) * gap, totalH = rows * ph + (rows - 1) * gap;
    const offX = Math.round((sheet.w - totalW) / 2), offY = Math.round((sheet.h - totalH) / 2);
    return { sheet, pw, ph, gap, cols, rows, offX, offY, count: cols * rows };
  }
  function drawPassport(canvas, it, forExport) {
    const L = passportLayout();
    const lim = forExport ? limitDims(L.sheet.w, L.sheet.h, 4200) : limitDims(L.sheet.w, L.sheet.h, 1200);
    canvas.width = lim.w; canvas.height = lim.h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = S.passport.bg || '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const sc = lim.sc;
    const pw = L.pw * sc, ph = L.ph * sc, gap = L.gap * sc, ox = L.offX * sc, oy = L.offY * sc;
    let n = 0;
    for (let r = 0; r < L.rows; r++) {
      for (let c = 0; c < L.cols; c++) {
        const x = ox + c * (pw + gap), y = oy + r * (ph + gap);
        ctx.save();
        ctx.beginPath(); ctx.rect(x, y, pw, ph); ctx.clip();
        // cover-crop the photo to the passport slot
        drawCover(ctx, it.img, x, y, pw, ph);
        ctx.restore();
        if (S.passport.guides) {
          ctx.save();
          ctx.strokeStyle = 'rgba(100,116,139,.85)'; ctx.lineWidth = Math.max(1, 1.3 * sc); ctx.setLineDash([6 * sc, 5 * sc]);
          ctx.strokeRect(x + 0.5, y + 0.5, pw - 1, ph - 1);
          ctx.restore();
        }
        n++;
      }
    }
    S._passportCount = L.count;
    return { w: L.sheet.w, h: L.sheet.h, count: n };
  }

  /* ---------------- perspective ---------------- */
  function solveHomography(src, dst) {
    // unit square (0,0),(1,0),(1,1),(0,1) -> dst[4]
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const u = src[i][0], v = src[i][1], x = dst[i].x, y = dst[i].y;
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y);
    }
    const n = 8;
    for (let col = 0; col < n; col++) {
      let piv = col;
      for (let r = col + 1; r < n; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
      if (Math.abs(A[piv][col]) < 1e-10) return null;
      [A[col], A[piv]] = [A[piv], A[col]];
      [b[col], b[piv]] = [b[piv], b[col]];
      const div = A[col][col];
      for (let c = col; c < n; c++) A[col][c] /= div;
      b[col] /= div;
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const f = A[r][col];
        if (!f) continue;
        for (let c = col; c < n; c++) A[r][c] -= f * A[col][c];
        b[r] -= f * b[col];
      }
    }
    return b;
  }
  function warpPerspective(it, forExport) {
    const pts = (it.persp || []).map((p) => ({ x: p.x * it.w, y: p.y * it.h }));
    if (pts.length !== 4) return null;
    const widthTop = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    const widthBottom = Math.hypot(pts[2].x - pts[3].x, pts[2].y - pts[3].y);
    const heightLeft = Math.hypot(pts[3].x - pts[0].x, pts[3].y - pts[0].y);
    const heightRight = Math.hypot(pts[2].x - pts[1].x, pts[2].y - pts[1].y);
    const outW = Math.max(40, Math.round(Math.max(widthTop, widthBottom)));
    const outH = Math.max(40, Math.round(Math.max(heightLeft, heightRight)));
    const H = solveHomography([[0, 0], [1, 0], [1, 1], [0, 1]], pts);
    if (!H) return null;
    const srcLim = limitDims(it.w, it.h, 2400);
    const srcCanvas = document.createElement('canvas'); srcCanvas.width = srcLim.w; srcCanvas.height = srcLim.h;
    const sctx = srcCanvas.getContext('2d', { willReadFrequently: true });
    sctx.drawImage(it.img, 0, 0, srcLim.w, srcLim.h);
    const srcData = sctx.getImageData(0, 0, srcLim.w, srcLim.h);
    const lim = forExport ? limitDims(outW, outH, 2600) : limitDims(outW, outH, 900);
    const canvas = document.createElement('canvas'); canvas.width = lim.w; canvas.height = lim.h;
    const out = document.createElement('canvas'); out.width = lim.w; out.height = lim.h;
    const octx = out.getContext('2d');
    const outData = octx.createImageData(lim.w, lim.h);
    const od = outData.data, sd = srcData.data;
    const sw = srcData.width, sh = srcData.height;
    const maxX = sw - 1, maxY = sh - 1;
    for (let oy = 0; oy < lim.h; oy++) {
      const v = lim.h > 1 ? oy / (lim.h - 1) : 0;
      for (let ox = 0; ox < lim.w; ox++) {
        const u = lim.w > 1 ? ox / (lim.w - 1) : 0;
        const den = H[6] * u + H[7] * v + 1;
        if (!den) continue;
        const sx = (H[0] * u + H[1] * v + H[2]) / den;
        const sy = (H[3] * u + H[4] * v + H[5]) / den;
        if (sx < 0 || sy < 0 || sx > maxX || sy > maxY) continue;
        const x0 = Math.floor(sx), y0 = Math.floor(sy);
        const x1 = Math.min(maxX, x0 + 1), y1 = Math.min(maxY, y0 + 1);
        const fx = sx - x0, fy = sy - y0;
        const i00 = (y0 * sw + x0) * 4, i10 = (y0 * sw + x1) * 4, i01 = (y1 * sw + x0) * 4, i11 = (y1 * sw + x1) * 4;
        const oi = (oy * lim.w + ox) * 4;
        for (let ch = 0; ch < 3; ch++) {
          const top = sd[i00 + ch] * (1 - fx) + sd[i10 + ch] * fx;
          const bot = sd[i01 + ch] * (1 - fx) + sd[i11 + ch] * fx;
          od[oi + ch] = Math.round(top * (1 - fy) + bot * fy);
        }
        od[oi + 3] = 255;
      }
    }
    octx.putImageData(outData, 0, 0);
    canvas.getContext('2d').drawImage(out, 0, 0);
    return { canvas, outW, outH };
  }

  /* ---------------- collage ---------------- */
  function collageCells(n, layout, W, H, pad, gap) {
    if (n <= 0) return [];
    const x0 = pad, y0 = pad, iw = Math.max(1, W - pad * 2), ih = Math.max(1, H - pad * 2);
    const cells = [];
    const gridIn = (count, x, y, w, h) => {
      if (count <= 0) return [];
      let cols = count === 1 ? 1 : count === 2 ? 2 : count === 3 ? 2 : count === 4 ? 2 : count <= 6 ? 3 : Math.ceil(Math.sqrt(count));
      const rows = Math.ceil(count / cols);
      const chh = (h - gap * (rows - 1)) / rows;
      let k = 0;
      for (let r = 0; r < rows; r++) {
        const inRow = Math.min(cols, count - k);
        const rowCols = (r === rows - 1 && inRow < cols) ? inRow : cols;
        const rw = (w - gap * (rowCols - 1)) / rowCols;
        for (let c = 0; c < inRow; c++) { cells.push({ x: x + c * (rw + gap), y: y + r * (chh + gap), w: rw, h: chh }); k++; }
      }
    };
    if (layout === 'horizontal') { const bw = (iw - gap * (n - 1)) / n; for (let i = 0; i < n; i++) cells.push({ x: x0 + i * (bw + gap), y: y0, w: bw, h: ih }); }
    else if (layout === 'vertical') { const bh = (ih - gap * (n - 1)) / n; for (let i = 0; i < n; i++) cells.push({ x: x0, y: y0 + i * (bh + gap), w: iw, h: bh }); }
    else if (layout === 'heroLeft' && n >= 2) {
      const lw = (iw - gap) * 0.54; cells.push({ x: x0, y: y0, w: lw, h: ih });
      const rest = n - 1, rx = x0 + lw + gap, rw = iw - lw - gap;
      if (rest <= 3) { const bh = (ih - gap * (rest - 1)) / rest; for (let i = 0; i < rest; i++) cells.push({ x: rx, y: y0 + i * (bh + gap), w: rw, h: bh }); }
      else gridIn(rest, rx, y0, rw, ih);
    } else if (layout === 'heroTop' && n >= 2) {
      const th = (ih - gap) * 0.54; cells.push({ x: x0, y: y0, w: iw, h: th }); gridIn(n - 1, x0, y0 + th + gap, iw, ih - th - gap);
    } else gridIn(n, x0, y0, iw, ih);
    return cells;
  }
  function collageOut() {
    const c = S.collage;
    if (c.preset !== 'custom' && COLLAGE_PRESETS[c.preset]) return { w: COLLAGE_PRESETS[c.preset].w, h: COLLAGE_PRESETS[c.preset].h };
    return { w: Math.max(200, Math.min(4000, Math.round(Number(c.width) || 1080))), h: Math.max(200, Math.min(4000, Math.round(Number(c.height) || 1080))) };
  }
  function paintCollage(canvas, forExport) {
    const out = collageOut();
    const lim = forExport ? limitDims(out.w, out.h, 6000) : limitDims(out.w, out.h, 1500);
    canvas.width = lim.w; canvas.height = lim.h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = S.collage.bg || '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const sc = lim.sc;
    const pad = Math.max(0, Number(S.collage.padding) || 0) * sc;
    const gap = Math.max(0, Number(S.collage.gap) || 0) * sc;
    const radius = Math.max(0, Number(S.collage.radius) || 0) * sc;
    const cells = collageCells(S.images.length, S.collage.layout, canvas.width, canvas.height, pad, gap);
    S.images.forEach((it, i) => {
      const cell = cells[i]; if (!cell) return;
      ctx.save(); roundRectPath(ctx, cell.x, cell.y, cell.w, cell.h, radius); ctx.clip();
      if (S.collage.fit === 'contain') { ctx.fillStyle = S.collage.bg || '#ffffff'; ctx.fillRect(cell.x, cell.y, cell.w, cell.h); drawContain(ctx, it.img, cell.x, cell.y, cell.w, cell.h); }
      else drawCover(ctx, it.img, cell.x, cell.y, cell.w, cell.h);
      ctx.restore();
    });
    if (!S.images.length) {
      ctx.fillStyle = '#8a93a3'; ctx.font = '600 16px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Add photos to build a collage', canvas.width / 2, canvas.height / 2);
    }
    return out;
  }

  /* ---------------- crop & split ---------------- */
  function clampCrop(c) {
    c.w = Math.max(0.02, Math.min(1, c.w)); c.h = Math.max(0.02, Math.min(1, c.h));
    c.x = Math.max(0, Math.min(1 - c.w, c.x)); c.y = Math.max(0, Math.min(1 - c.h, c.y));
    return c;
  }
  function fitRatioRect(rect, ratio, anchorX, anchorY, imgW, imgH) {
    if (!ratio) return clampCrop(rect);
    let pxW = Math.max(8, rect.w * imgW), pxH = Math.max(8, rect.h * imgH);
    if (pxW / pxH > ratio) pxW = pxH * ratio; else pxH = pxW / ratio;
    let w = pxW / imgW, h = pxH / imgH;
    if (w > 1) { w = 1; h = w * imgW / ratio / imgH; }
    if (h > 1) { h = 1; w = h * ratio * imgH / imgW; }
    let x = anchorX != null ? anchorX : rect.x, y = anchorY != null ? anchorY : rect.y;
    if (anchorX != null && anchorX > rect.x + rect.w / 2) x = anchorX - w;
    if (anchorY != null && anchorY > rect.y + rect.h / 2) y = anchorY - h;
    x = Math.max(0, Math.min(1 - w, x)); y = Math.max(0, Math.min(1 - h, y));
    return { x, y, w, h };
  }
  function applyRatioToImage(it, ratio) {
    const r = ratioVal(ratio); if (!r) return;
    const cx = it.crop.x + it.crop.w / 2, cy = it.crop.y + it.crop.h / 2;
    it.crop = fitRatioRect(it.crop, r, cx, cy, it.w, it.h);
  }
  function drawCropPreview(canvas, it) {
    const lim = limitDims(it.w, it.h, 1800);
    canvas.width = lim.w; canvas.height = lim.h;
    canvas.getContext('2d').drawImage(it.img, 0, 0, canvas.width, canvas.height);
  }
  function drawSplit(canvas, it, forExport) {
    const lim = forExport ? limitDims(it.w, it.h, 8000) : limitDims(it.w, it.h, 1700);
    canvas.width = lim.w; canvas.height = lim.h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f2f4f8'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(it.img, 0, 0, canvas.width, canvas.height);
    if (forExport) return;
    const rows = Math.max(1, Math.min(10, Math.round(Number(S.split.rows) || 1)));
    const cols = Math.max(1, Math.min(10, Math.round(Number(S.split.cols) || 1)));
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 3; ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 4;
    for (let c = 1; c < cols; c++) { const x = Math.round(canvas.width * c / cols); ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke(); }
    for (let r = 1; r < rows; r++) { const y = Math.round(canvas.height * r / rows); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke(); }
    ctx.restore();
    const fs = Math.max(12, Math.min(18, Math.round(Math.min(canvas.width / cols, canvas.height / rows) * 0.13)));
    ctx.font = `700 ${fs}px Inter, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let n = 1;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = canvas.width * (c + 0.5) / cols, y = canvas.height * (r + 0.5) / rows;
      const label = String(n++), tw = ctx.measureText(label).width + 14;
      ctx.fillStyle = 'rgba(17,24,39,.68)'; roundRectPath(ctx, x - tw / 2, y - fs, tw, fs * 2, fs * 0.55); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(label, x, y);
    }
  }

  /* ---------------- watermark & metadata ---------------- */
  function watermarkLines(it) {
    const w = S.watermark, lines = [];
    if (String(w.text || '').trim()) lines.push(...String(w.text).split('\n').filter((l) => l.trim()));
    if (w.date) lines.push(new Date().toLocaleDateString());
    if (w.name) lines.push(it.name.replace(/\.[a-z0-9]+$/i, ''));
    return lines;
  }
  function drawWatermark(ctx, it, W, H, scale) {
    const w = S.watermark, lines = watermarkLines(it);
    if (!lines.length) return;
    const fs = Math.max(10, Math.min(W, H) * Math.max(0.02, Math.min(0.2, Number(w.size) / 100)));
    ctx.save();
    ctx.globalAlpha = Math.max(0.05, Math.min(1, Number(w.opacity) || 0.7));
    ctx.font = `650 ${fs}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = w.color || '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = Math.max(2, fs * 0.14); ctx.shadowOffsetY = Math.max(1, fs * 0.05);
    const pad = Math.min(W, H) * 0.045;
    const pos = w.pos || 'br';
    ctx.textAlign = pos.includes('l') ? 'left' : pos.includes('r') ? 'right' : 'center';
    ctx.textBaseline = 'alphabetic';
    const lineH = fs * 1.24;
    const blockH = lineH * lines.length;
    let x = pos.includes('l') ? pad : pos.includes('r') ? W - pad : W / 2;
    let y = pos.startsWith('t') ? pad + fs : pos.startsWith('m') ? (H - blockH) / 2 + fs : H - pad - blockH + fs;
    lines.forEach((line) => { ctx.fillText(line, x, y); y += lineH; });
    ctx.restore();
  }
  function drawWatermarkCanvas(canvas, it, forExport) {
    const lim = forExport ? limitDims(it.w, it.h, 6000) : limitDims(it.w, it.h, 1700);
    canvas.width = lim.w; canvas.height = lim.h;
    const ctx = canvas.getContext('2d');
    if (S.watermark.format === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    ctx.drawImage(it.img, 0, 0, canvas.width, canvas.height);
    drawWatermark(ctx, it, canvas.width, canvas.height, lim.sc);
  }

  /* ============================================================
     Preview painting
     ============================================================ */
  function paint(runFit) {
    const app = $('#app');
    const page = app && $('.ig-page', app);
    if (!page) return;
    const canvas = $('.ig-canvas', page);
    const layer = $('.ig-view-layer', page);
    if (!canvas || !layer) { applyView(); return; }
    const it = activeImage();
    let label = '';
    if (S.tool === 'stitch') {
      if (S.images.length) {
        const lim = drawStitch(canvas, false);
        label = `${lim.w} × ${lim.h} px (${Math.round(lim.sc * 100)}% of full)`;
      }
    } else if (S.tool === 'igsplit') {
      if (S.images.length) {
        const info = drawIgSplit(canvas, false);
        label = `${info.n} × 1:1 tile${info.n === 1 ? '' : 's'} · ${info.tile} × ${info.tile} px each`;
      }
    } else if (S.tool === 'collage') {
      const out = paintCollage(canvas, false);
      label = `${out.w} × ${out.h} px`;
    } else if (S.tool === 'mockup') {
      if (it) { const out = drawMockup(canvas, it, false); label = `${out.w} × ${out.h} px · ${out.label}`; }
    } else if (it) {
      if (S.tool === 'bg') {
        if (S.bg.auto || !S.bg.color) { S.bg.color = detectBgColor(it); S.bg.auto = false; it.bgColor = S.bg.color; }
        const res = processedBg(it);
        const lim = limitDims(res.canvas.width, res.canvas.height, 1600);
        canvas.width = lim.w; canvas.height = lim.h;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(res.canvas, 0, 0, canvas.width, canvas.height);
        label = `${res.canvas.width} × ${res.canvas.height} px · transparent PNG`;
      } else if (S.tool === 'crop') {
        drawCropPreview(canvas, it);
        label = `${it.w} × ${it.h} px`;
        syncCropOverlay();
      } else if (S.tool === 'resize') {
        const dims = resizeOutDims(it);
        const lim = limitDims(dims.w, dims.h, 1700);
        canvas.width = lim.w; canvas.height = lim.h;
        const ctx = canvas.getContext('2d');
        if (S.resize.format === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(it.img, 0, 0, canvas.width, canvas.height);
        label = `${dims.w} × ${dims.h} px · ${S.resize.dpi} dpi`;
      } else if (S.tool === 'compress') {
        const r = S.compress.result;
        if (r && r.img) {
          const lim = limitDims(r.w, r.h, 1700);
          canvas.width = lim.w; canvas.height = lim.h;
          const ctx = canvas.getContext('2d');
          if (S.compress.format === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
          ctx.drawImage(r.img, 0, 0, canvas.width, canvas.height);
          label = `${r.w} × ${r.h} px · ${fmtBytes(r.bytes)}`;
        } else {
          const lim = limitDims(it.w, it.h, 1700);
          canvas.width = lim.w; canvas.height = lim.h;
          canvas.getContext('2d').drawImage(it.img, 0, 0, canvas.width, canvas.height);
          label = `${it.w} × ${it.h} px · original`;
        }
        updateCompressInfo();
      } else if (S.tool === 'pad') {
        const dims = drawPad(canvas, it, false);
        label = `${dims.w} × ${dims.h} px`;
      } else if (S.tool === 'passport') {
        const r = drawPassport(canvas, it, false);
        label = `${r.w} × ${r.h} px · ${r.count} copies`;
        const el = $('[data-passport-count]'); if (el) el.textContent = `${r.count} copies on one sheet`;
      } else if (S.tool === 'idsheet') {
        const r = drawIdSheet(canvas, S.images, false);
        label = `${r.w} × ${r.h} px · ${r.placed} of 2 sides placed`;
        const el = $('[data-idsheet-info]'); if (el) el.textContent = r.placed < 2 ? `${r.placed} of 2 sides placed. Add ${2 - r.placed === 2 ? 'front and back photos' : 'the other side'} to the strip.` : 'Front and back placed. Ready to print on one page.';
      } else if (S.tool === 'split') {
        drawSplit(canvas, it, false);
        label = `${it.w} × ${it.h} px`;
      } else if (S.tool === 'perspective') {
        const lim = limitDims(it.w, it.h, 1700);
        canvas.width = lim.w; canvas.height = lim.h;
        canvas.getContext('2d').drawImage(it.img, 0, 0, canvas.width, canvas.height);
        label = `${it.w} × ${it.h} px · drag the corners`;
        paintPerspectiveOverlay(it);
      } else if (S.tool === 'convert') {
        const lim = limitDims(it.w, it.h, 1700);
        canvas.width = lim.w; canvas.height = lim.h;
        const ctx = canvas.getContext('2d');
        if (S.convert.format === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
        ctx.drawImage(it.img, 0, 0, canvas.width, canvas.height);
        label = `${it.w} × ${it.h} px · output .${extFor(S.convert.format)}`;
      } else if (S.tool === 'watermark') {
        drawWatermarkCanvas(canvas, it, false);
        label = `${it.w} × ${it.h} px`;
      } else if (S.tool === 'metadata') {
        const lim = limitDims(it.w, it.h, 1700);
        canvas.width = lim.w; canvas.height = lim.h;
        canvas.getContext('2d').drawImage(it.img, 0, 0, canvas.width, canvas.height);
        label = `${it.w} × ${it.h} px · ${fmtBytes(it.fileSize || 0)}`;
      }
    }
    layer.style.width = canvas.width + 'px';
    layer.style.height = canvas.height + 'px';
    canvas.style.width = canvas.width + 'px';
    canvas.style.height = canvas.height + 'px';
    const pill = $('[data-preview-dims]');
    if (pill) pill.textContent = label;
    if (runFit === true || S.view.fit) fitView();
    else applyView();
  }

  function fitView() {
    const viewport = $('.ig-viewport'), layer = $('.ig-view-layer'), canvas = $('.ig-canvas');
    if (!viewport || !layer || !canvas || !canvas.width) { applyView(); return; }
    const vw = viewport.clientWidth || 800, vh = viewport.clientHeight || 500;
    const z = Math.max(0.02, Math.min(4, Math.min((vw - 36) / canvas.width, (vh - 36) / canvas.height)));
    S.view.zoom = z;
    S.view.panX = Math.round((vw - canvas.width * z) / 2);
    S.view.panY = Math.round((vh - canvas.height * z) / 2);
    S.view.fit = true;
    applyView();
  }
  function applyView() {
    const layer = $('.ig-view-layer');
    if (layer) layer.style.transform = `translate(${S.view.panX}px, ${S.view.panY}px) scale(${S.view.zoom})`;
    const label = $('[data-zoom-label]');
    if (label) label.textContent = Math.round(S.view.zoom * 100) + '%';
    const viewport = $('.ig-viewport');
    if (viewport) viewport.classList.toggle('is-panning', !!panDrag);
    document.body.classList.toggle('ig-space', !!S.space);
  }
  function zoomAt(cx, cy, newZoom) {
    const canvas = $('.ig-canvas');
    if (!canvas) return;
    const viewport = $('.ig-viewport');
    const z = Math.max(0.03, Math.min(12, newZoom));
    const wx = (cx - S.view.panX) / S.view.zoom;
    const wy = (cy - S.view.panY) / S.view.zoom;
    S.view.zoom = z;
    S.view.panX = cx - wx * z;
    S.view.panY = cy - wy * z;
    S.view.fit = false;
    applyView();
  }
  function zoomStep(factor) {
    const viewport = $('.ig-viewport');
    if (!viewport) return;
    zoomAt(viewport.clientWidth / 2, viewport.clientHeight / 2, S.view.zoom * factor);
  }

  /* ---------------- overlays: crop & perspective ---------------- */
  function syncCropOverlay() {
    const it = activeImage(), box = $('.ig-crop-box');
    if (!it || !box) return;
    const c = it.crop || { x: 0, y: 0, w: 1, h: 1 };
    box.style.left = (c.x * 100) + '%'; box.style.top = (c.y * 100) + '%';
    box.style.width = (c.w * 100) + '%'; box.style.height = (c.h * 100) + '%';
    const set = (sel, v) => { const el = $(sel); if (el && document.activeElement !== el) el.value = v; };
    set('[data-crop-prop="x"]', Math.round(c.x * it.w)); set('[data-crop-prop="y"]', Math.round(c.y * it.h));
    set('[data-crop-prop="w"]', Math.round(c.w * it.w)); set('[data-crop-prop="h"]', Math.round(Math.max(1, c.h * it.h)));
    const dim = $('[data-crop-dims]'); if (dim) dim.textContent = `${Math.round(c.w * it.w)} × ${Math.round(c.h * it.h)} px`;
  }
  function paintPerspectiveOverlay(it) {
    const box = $('.ig-persp-overlay');
    if (!box || !it) return;
    const pts = it.persp || [];
    $$('[data-persp-handle]', box).forEach((h, i) => {
      if (!pts[i]) return;
      h.style.left = (pts[i].x * 100) + '%';
      h.style.top = (pts[i].y * 100) + '%';
    });
    const poly = $('polygon', box);
    if (poly) poly.setAttribute('points', pts.map((p) => `${p.x * 100},${p.y * 100}`).join(' '));
  }

  /* ============================================================
     Option panels in the tools rail
     ============================================================ */
  function field(label, inner) { return `<label class="ig-field"><span>${esc(label)}</span>${inner}</label>`; }
  function rangeRow(label, key, min, max, step, val, out) {
    return `<div class="ig-range-row"><label for="ig-${key}">${esc(label)}</label><span data-out="${key}">${esc(out)}</span><input id="ig-${key}" type="range" data-ig-range="${key}" min="${min}" max="${max}" step="${step}" value="${val}" /></div>`;
  }
  function formatRow(prefix, state) {
    return `<div class="ig-row">
      ${field('Format', `<select data-ig-select="${prefix}-format"><option value="png" ${state.format === 'png' ? 'selected' : ''}>PNG</option><option value="jpg" ${state.format === 'jpg' ? 'selected' : ''}>JPG</option><option value="webp" ${state.format === 'webp' ? 'selected' : ''}>WebP</option></select>`)}
      ${field('Quality', `<select data-ig-select="${prefix}-quality"><option value="0.98" ${Number(state.quality) === 0.98 ? 'selected' : ''}>Best 98%</option><option value="0.92" ${Number(state.quality) === 0.92 ? 'selected' : ''}>High 92%</option><option value="0.82" ${Number(state.quality) === 0.82 ? 'selected' : ''}>Small 82%</option></select>`)}
    </div>`;
  }
  function optionsHtml() {
    const it = activeImage();
    const t = S.tool;
    if (t === 'mockup') {
      if (!it) return `<p class="ig-opt-note">Add a screenshot or app screen. The mockup places it inside a realistic phone frame with a studio background and soft shadow.</p>`;
      const m = S.mockup;
      return `${field('Device frame', `<select data-ig-select="mockup-device">${Object.entries(MOCKUP_DEVICES).map(([id, d]) => `<option value="${id}" ${m.device === id ? 'selected' : ''}>${esc(d.label)}</option>`).join('')}</select>`)}
        <div class="ig-row">
          ${field('Canvas', `<select data-ig-select="mockup-ratio">${Object.entries(MOCKUP_RATIOS).map(([id, r]) => `<option value="${id}" ${m.ratio === id ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select>`)}
          ${field('Screen fit', `<select data-ig-select="mockup-fit"><option value="cover" ${m.fit === 'cover' ? 'selected' : ''}>Fill screen</option><option value="contain" ${m.fit === 'contain' ? 'selected' : ''}>Fit whole screen</option></select>`)}
        </div>
        ${field('Background', `<select data-ig-select="mockup-bg"><option value="studio" ${m.bg === 'studio' ? 'selected' : ''}>Studio soft light</option><option value="mesh" ${m.bg === 'mesh' ? 'selected' : ''}>Colour mesh</option><option value="dark" ${m.bg === 'dark' ? 'selected' : ''}>Dark spotlight</option><option value="solid" ${m.bg === 'solid' ? 'selected' : ''}>Solid gradient</option><option value="transparent" ${m.bg === 'transparent' ? 'selected' : ''}>Transparent (PNG)</option></select>`)}
        ${m.bg !== 'dark' && m.bg !== 'transparent' ? `<div class="ig-row">${field('Colour A', `<input type="color" data-ig-color="mockup-c1" value="${esc(m.color1)}" />`)}${field('Colour B', `<input type="color" data-ig-color="mockup-c2" value="${esc(m.color2)}" />`)}</div>` : ''}
        ${rangeRow('Padding around frame', 'mockup-pad', 4, 28, 1, m.pad, m.pad + '%')}
        ${rangeRow('Shadow strength', 'mockup-shadow', 0, 120, 1, m.shadow, m.shadow + '%')}
        <p class="ig-opt-foot">${ic('bolt')} Realistic metal rim, camera cutout, side buttons, glass reflection and soft studio shadow. Export at full resolution.</p>
        ${formatRow('mockup', S.mockup)}`;
    }
    if (t === 'stitch') {
      if (S.images.length < 2) return `<p class="ig-opt-note">Add two or more photos with an overlapping strip. Auto match finds the seam and asks the direction.</p>`;
      if (!S.stitch.auto) prepareStitch();
      const a = S.stitch.auto || { dir: 'horizontal', match: 0, overlap: 0 };
      const st = S.stitch;
      const chosen = a[st.dir] && a[st.dir][pairKey(0)];
      const matchText = chosen && chosen.match > 0 ? `${chosen.match}% pixel match · ${chosen.overlap} px overlap` : 'No clear pixel overlap found. Photos are placed edge to edge.';
      return `<div class="ig-ask-mini">
          <span class="ig-tag">${ic('sparkle')} Auto pixel match</span>
          <b>Stitch horizontally or vertically?</b>
          <p>${st.dirChosen ? `Chosen direction: <b>${st.dir === 'vertical' ? 'vertical' : 'horizontal'}</b>` : `Detected best: <b>${a.dir === 'vertical' ? 'vertical' : 'horizontal'}</b>`} — ${esc(matchText)}</p>
        </div>
        <div class="ig-seg ig-seg-2">
          <button class="${st.dir === 'horizontal' ? 'on' : ''}" type="button" data-ig-action="dir" data-dir="horizontal">Horizontal →</button>
          <button class="${st.dir === 'vertical' ? 'on' : ''}" type="button" data-ig-action="dir" data-dir="vertical">Vertical ↓</button>
        </div>
        <button class="btn mini ghost block-btn" type="button" data-ig-action="dir-auto">${ic('swap')} Re-run auto match</button>
        ${it ? `<div class="ig-opt-sub">Adjust selected photo</div>
        <div class="ig-row">${field('X (px)', `<input type="number" data-stitch-x value="${Math.round(it.x || 0)}" step="1" />`)}${field('Y (px)', `<input type="number" data-stitch-y value="${Math.round(it.y || 0)}" step="1" />`)}</div>
        <div class="ig-nudge">
          <button class="btn mini" type="button" data-ig-action="nudge" data-dx="-10" data-dy="0">← 10</button>
          <button class="btn mini" type="button" data-ig-action="nudge" data-dx="0" data-dy="-10">↑ 10</button>
          <button class="btn mini" type="button" data-ig-action="nudge" data-dx="0" data-dy="10">↓ 10</button>
          <button class="btn mini" type="button" data-ig-action="nudge" data-dx="10" data-dy="0">→ 10</button>
        </div>
        <button class="btn mini ghost block-btn" type="button" data-ig-action="arrange-stitch">${ic('swap')} Reset to auto layout</button>` : ''}
        ${formatRow('stitch', st)}`;
    }
    if (t === 'bg') {
      if (!it) return `<p class="ig-opt-note">Add a photo. Uses open-source AI cutout (@imgly ISNet + RMBG-1.4 fallback) in this browser to preserve fine edges &amp; hair.</p>`;
      const mode = S.bg.mode;
      const isAi = mode === 'ai';
      const isMask = mode === 'mask';
      return `<div class="ig-seg ig-seg-3" role="tablist" aria-label="Background removal mode">
          <button type="button" class="${isAi ? 'on' : ''}" data-ig-action="bg-mode" data-mode="ai">${ic('sparkle')} AI</button>
          <button type="button" class="${mode === 'color' ? 'on' : ''}" data-ig-action="bg-mode" data-mode="color">Colour</button>
          <button type="button" class="${isMask ? 'on' : ''}" data-ig-action="bg-mode" data-mode="mask">${ic('edit')} Mask</button>
        </div>
        ${isMask ? `
          <div class="ig-opt-note">Paint directly on the photo to remove that area. Use the brush on hair, shadows or any leftover edges.</div>
          ${rangeRow('Brush size', 'bg-mask-size', 2, 30, 1, S.bg.maskSize, S.bg.maskSize + '%')}
          <label class="check ig-check"><input type="checkbox" data-ig-check="bg-mask-erase" ${S.bg.maskErase ? 'checked' : ''} /> <span>Restore area (erase mask paint)</span></label>
          <div class="ig-row">
            <button class="btn mini ghost" type="button" data-ig-action="bg-mask-clear" ${it._mask ? '' : 'disabled'}>Clear mask</button>
            <button class="btn mini ghost" type="button" data-ig-action="bg-reset">Reset</button>
          </div>
          <p class="ig-opt-foot">${ic('edit')} Brush works on the active photo only. Mask strokes also trim AI and colour cutouts.</p>
        ` : isAi ? `
          <div class="ig-opt-note">Runs open-source neural matting privately in your browser (WebGPU/WASM worker) with foreground colour decontamination.</div>
          ${S.bg.aiBusy ? `<div class="ig-ai-prog">
            <span data-bg-ai-stage>${esc(S.bg.aiStage || 'Processing cutout…')} ${Number(S.bg.aiPct || 0)}%</span>
            <div class="ig-ai-bar"><i data-bg-ai-bar style="width:${Math.max(4, Number(S.bg.aiPct || 0))}%"></i></div>
          </div>` : ''}
          ${S.bg.aiError ? `<p class="ig-info">${esc(S.bg.aiError)}</p>` : ''}
          ${field('AI Model precision', `<select data-ig-select="bg-ai-quality">
            <option value="isnet_fp16" ${S.bg.aiQuality === 'isnet_fp16' ? 'selected' : ''}>High detail (ISNet FP16)</option>
            <option value="isnet_quint8" ${S.bg.aiQuality === 'isnet_quint8' ? 'selected' : ''}>Fast &amp; compact (ISNet Quantized)</option>
          </select>`)}
          <div class="ig-row">
            <button class="btn mini primary" type="button" data-ig-action="bg-ai-run" ${S.bg.aiBusy ? 'disabled' : ''}>${ic('sparkle')} ${it._aiMask ? 'Re-run AI cutout' : 'Remove background (AI)'}</button>
            <button class="btn mini ghost" type="button" data-ig-action="bg-reset">Reset</button>
          </div>
          ${rangeRow('Subject preservation', 'bg-ai-bias', -30, 30, 1, S.bg.aiBias, (S.bg.aiBias > 0 ? '+' : '') + S.bg.aiBias)}
          ${rangeRow('Edge softness', 'bg-feather', 0, 3, 1, S.bg.feather, S.bg.feather + ' px')}
          <label class="check ig-check"><input type="checkbox" data-ig-check="bg-defringe" ${S.bg.defringe ? 'checked' : ''} /> <span>De-halo / remove edge colour spill</span></label>
        ` : `
          <div class="ig-opt-note">Click the photo to pick a background colour. Perceptual border flood-fill preserves low-contrast subject edges.</div>
          <div class="ig-row">
            ${field('Background colour', `<span class="ig-color-wrap"><input type="color" data-ig-color="bg-color" value="${esc(S.bg.color || '#ffffff')}" /><button class="btn mini ${S.bg.pick ? 'primary' : ''}" type="button" data-ig-action="bg-pick">${S.bg.pick ? 'Click photo…' : 'Pick'}</button></span>`)}
          </div>
          <div class="ig-row">
            <button class="btn mini" type="button" data-ig-action="bg-auto">${ic('sparkle')} Auto corners</button>
            <button class="btn mini ghost" type="button" data-ig-action="bg-reset">Reset</button>
          </div>
          ${rangeRow('Tolerance', 'bg-tolerance', 1, 100, 1, S.bg.tolerance, S.bg.tolerance)}
          ${rangeRow('Edge softness', 'bg-feather', 0, 3, 1, S.bg.feather, S.bg.feather + ' px')}
          <label class="check ig-check"><input type="checkbox" data-ig-check="bg-edge" ${S.bg.edge ? 'checked' : ''} /> <span>Only remove colours connected to the border</span></label>
        `}
        ${field('Backdrop', `<select data-ig-select="bg-backdrop">
          <option value="transparent" ${S.bg.backdrop === 'transparent' ? 'selected' : ''}>Transparent (PNG)</option>
          <option value="solid" ${S.bg.backdrop === 'solid' ? 'selected' : ''}>Solid colour fill</option>
        </select>`)}
        ${S.bg.backdrop === 'solid' ? field('Backdrop colour', `<input type="color" data-ig-color="bg-backdrop-color" value="${esc(S.bg.backdropColor || '#ffffff')}" />`) : ''}
        <label class="check ig-check"><input type="checkbox" data-ig-check="bg-trim" ${S.bg.trim ? 'checked' : ''} /> <span>Trim transparent edges</span></label>
        <p class="ig-opt-foot">${ic('shield')} Stays 100% local in this browser. ${S.bg.backdrop === 'solid' ? 'Exports solid-filled PNG.' : 'Exports transparent PNG.'}</p>`;
    }
    if (t === 'crop') {
      if (!it) return `<p class="ig-opt-note">Add photos. Each photo in the strip keeps its own crop box.</p>`;
      const c = it.crop || { x: 0, y: 0, w: 1, h: 1 };
      return `<div class="ig-opt-sub">Crop ratio</div>
        <div class="ig-chips">${RATIOS.map(([val, label]) => `<button class="ig-chip ${S.crop.ratio === val ? 'on' : ''}" type="button" data-ig-action="crop-ratio" data-ratio="${val}">${esc(label)}</button>`).join('')}</div>
        <button class="btn mini ghost block-btn" type="button" data-ig-action="crop-ratio-all" ${S.crop.ratio === 'free' ? 'disabled' : ''}>Apply this ratio to all photos</button>
        <div class="ig-opt-sub">Crop box <span data-crop-dims></span></div>
        <div class="ig-row ig-row-4">
          ${field('X', `<input type="number" data-crop-prop="x" value="${Math.round(c.x * it.w)}" min="0" step="1" />`)}
          ${field('Y', `<input type="number" data-crop-prop="y" value="${Math.round(c.y * it.h)}" min="0" step="1" />`)}
          ${field('Width', `<input type="number" data-crop-prop="w" value="${Math.round(c.w * it.w)}" min="1" step="1" />`)}
          ${field('Height', `<input type="number" data-crop-prop="h" value="${Math.round(Math.max(1, c.h * it.h))}" min="1" step="1" />`)}
        </div>
        <div class="ig-row"><button class="btn mini ghost" type="button" data-ig-action="crop-reset">Reset this photo</button><button class="btn mini ghost" type="button" data-ig-action="crop-reset-all">Reset all</button></div>
        ${formatRow('crop', S.crop)}`;
    }
    if (t === 'resize') {
      if (!it) return `<p class="ig-opt-note">Add a photo to resize it by pixels, centimetres, inches or percent.</p>`;
      const r = S.resize;
      const dims = resizeOutDims(it);
      const showWH = r.unit !== 'percent';
      const unit = r.unit === 'cm' ? 'cm' : r.unit === 'in' ? 'in' : 'px';
      const wVal = showWH ? (r.width || (unit === 'px' ? it.w : +(it.w * 2.54 / r.dpi).toFixed(2))) : r.percent;
      const hVal = showWH ? (r.height || (unit === 'px' ? it.h : +(it.h * 2.54 / r.dpi).toFixed(2))) : r.percent;
      return `${field('Preset (portal, exam, photo)', `<select data-ig-select="resize-preset">${Object.entries(RESIZE_PRESETS).map(([id, p]) => `<option value="${id}" ${r.preset === id ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select>`)}
        ${field('Unit', `<select data-ig-select="resize-unit"><option value="px" ${r.unit === 'px' ? 'selected' : ''}>Pixels</option><option value="percent" ${r.unit === 'percent' ? 'selected' : ''}>Percent</option><option value="cm" ${r.unit === 'cm' ? 'selected' : ''}>Centimetres</option><option value="in" ${r.unit === 'in' ? 'selected' : ''}>Inches</option></select>`)}
        ${r.unit === 'percent'
          ? field('Scale (%)', `<input type="number" data-resize-prop="percent" value="${r.percent}" min="1" max="800" step="1" />`)
          : `<div class="ig-row">${field('Width (' + unit + ')', `<input type="number" data-resize-prop="width" value="${wVal}" min="0.1" step="${unit === 'px' ? 1 : 0.1}" />`)}${field('Height (' + unit + ')', `<input type="number" data-resize-prop="height" value="${hVal}" min="0.1" step="${unit === 'px' ? 1 : 0.1}" ${r.lock ? 'disabled' : ''} />`)}</div>
            ${field('DPI (for cm / inch)', `<input type="number" data-resize-prop="dpi" value="${r.dpi}" min="72" max="1200" step="1" />`)}`}
        <label class="check ig-check"><input type="checkbox" data-ig-check="resize-lock" ${r.lock ? 'checked' : ''} /> <span>Lock aspect ratio</span></label>
        <p class="ig-opt-foot">Output: <b>${dims.w} × ${dims.h} px</b> · ${r.dpi} dpi</p>
        ${formatRow('resize', r)}`;
    }
    if (t === 'compress') {
      if (!it) return `<p class="ig-opt-note">Add a photo, choose a target KB or MB, and the tool finds the best quality that fits.</p>`;
      const c = S.compress;
      return `<div class="ig-row">
          ${field('Target size', `<input type="number" data-compress-prop="target" value="${c.target}" min="5" max="50000" step="1" />`)}
          ${field('Unit', `<select data-ig-select="compress-unit"><option value="KB" ${c.unit === 'KB' ? 'selected' : ''}>KB</option><option value="MB" ${c.unit === 'MB' ? 'selected' : ''}>MB</option></select>`)}
        </div>
        <div class="ig-chips">${[['20', '20 KB'], ['50', '50 KB'], ['100', '100 KB'], ['200', '200 KB'], ['500', '500 KB'], ['2', '2 MB']].map(([v, l]) => `<button class="ig-chip" type="button" data-ig-action="compress-preset" data-val="${v}" data-unit="${v === '2' ? 'MB' : 'KB'}">${l}</button>`).join('')}</div>
        ${field('Output format', `<select data-ig-select="compress-format"><option value="jpg" ${c.format === 'jpg' ? 'selected' : ''}>JPG — best for photos</option><option value="webp" ${c.format === 'webp' ? 'selected' : ''}>WebP — smaller</option><option value="png" ${c.format === 'png' ? 'selected' : ''}>PNG — lossless</option></select>`)}
        <div class="ig-info" data-compress-info>Compressing…</div>
        <p class="ig-opt-foot">${ic('bolt')} Quality is searched automatically. If a photo still misses the target, dimensions step down gently.</p>`;
    }
    if (t === 'pad') {
      if (!it) return `<p class="ig-opt-note">Add a photo. The whole photo stays visible; side bars fill the frame.</p>`;
      return `<div class="ig-opt-sub">Target frame</div>
        <div class="ig-chips">${PAD_RATIOS.map(([v, l]) => `<button class="ig-chip ${S.pad.ratio === v ? 'on' : ''}" type="button" data-ig-action="pad-ratio" data-ratio="${v}">${esc(l)}</button>`).join('')}</div>
        ${field('Side bar fill', `<select data-ig-select="pad-mode"><option value="blur" ${S.pad.mode === 'blur' ? 'selected' : ''}>Blurred photo</option><option value="white" ${S.pad.mode === 'white' ? 'selected' : ''}>Solid white</option><option value="black" ${S.pad.mode === 'black' ? 'selected' : ''}>Solid black</option><option value="color" ${S.pad.mode === 'color' ? 'selected' : ''}>Custom colour</option></select>`)}
        ${S.pad.mode === 'color' ? field('Background colour', `<input type="color" data-ig-color="pad-color" value="${esc(S.pad.color)}" />`) : ''}
        ${S.pad.mode === 'blur' ? rangeRow('Blur strength', 'pad-blur', 0, 50, 1, S.pad.blur, S.pad.blur + ' px') : ''}
        ${formatRow('pad', S.pad)}`;
    }
    if (t === 'passport') {
      if (!it) return `<p class="ig-opt-note">Add one passport photo. Choose a paper sheet and the tool fills it with copies and cut guides.</p>`;
      return `${field('Paper sheet', `<select data-ig-select="passport-sheet">${Object.entries(SHEETS).map(([id, s]) => `<option value="${id}" ${S.passport.sheet === id ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select>`)}
        ${field('Photo size', `<select data-ig-select="passport-size">${Object.entries(PASSPORT_SIZES).map(([id, p]) => `<option value="${id}" ${S.passport.size === id ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select>`)}
        ${rangeRow('Gap between copies', 'passport-gap', 0, 40, 1, S.passport.gap, S.passport.gap + ' px')}
        ${field('Sheet colour', `<input type="color" data-ig-color="passport-bg" value="${esc(S.passport.bg)}" />`)}
        <label class="check ig-check"><input type="checkbox" data-ig-check="passport-guides" ${S.passport.guides ? 'checked' : ''} /> <span>Show cut guides</span></label>
        <div class="ig-info" data-passport-count></div>
        ${formatRow('passport', S.passport)}`;
    }
    if (t === 'idsheet') {
      if (!S.images.length) return `<p class="ig-opt-note">Add two photos: the front and the back of any ID card. The first two photos in the strip fill the two card slots on one printable page.</p>`;
      const d = S.idsheet;
      return `${field('Paper sheet', `<select data-ig-select="idsheet-sheet">${Object.entries(ID_SHEETS).map(([id, sh]) => `<option value="${id}" ${d.sheet === id ? 'selected' : ''}>${esc(sh.label)}</option>`).join('')}</select>`)}
        <div class="ig-info" data-idsheet-info></div>
        ${rangeRow('Space between cards', 'idsheet-gap', 0, 300, 10, d.gap, d.gap + ' px')}
        ${rangeRow('Page margin', 'idsheet-margin', 60, 460, 10, d.margin, d.margin + ' px')}
        <div class="ig-row">
          ${field('Paper colour', `<input type="color" data-ig-color="idsheet-bg" value="${esc(d.bg)}" />`)}
          <div class="ig-checks">
            <label class="check ig-check"><input type="checkbox" data-ig-check="idsheet-labels" ${d.labels ? 'checked' : ''} /> <span>Front / back labels</span></label>
            <label class="check ig-check"><input type="checkbox" data-ig-check="idsheet-guides" ${d.guides ? 'checked' : ''} /> <span>Cut guides</span></label>
          </div>
        </div>
        <p class="ig-opt-foot">${ic('globe')} Uses the standard ID-1 card shape (85.6 × 54 mm). Works for any country. First photo = front, second = back.</p>
        ${formatRow('idsheet', S.idsheet)}`;
    }
    if (t === 'igsplit') {
      if (!S.images.length) return `<p class="ig-opt-note">Add photos to the strip. Each photo becomes one 1:1 square. Drag any photo on the preview to pan it inside its square.</p>`;
      const size = igTileSize();
      const n = S.images.length;
      const cur = activeImage();
      return `<div class="ig-opt-note">${n} photo${n === 1 ? '' : 's'} stitch in a horizontal row and cut into ${n} square tile${n === 1 ? '' : 's'}. Drag any photo on the preview to pan it inside its 1:1 frame.</div>
        ${field('Tile size', `<select data-ig-select="igsplit-size"><option value="1080" ${size === 1080 ? 'selected' : ''}>1080 × 1080 (Instagram)</option><option value="1440" ${size === 1440 ? 'selected' : ''}>1440 × 1440</option><option value="2048" ${size === 2048 ? 'selected' : ''}>2048 × 2048</option></select>`)}
        <div class="ig-info"><b>${n} × 1:1 tiles</b><br />Panorama: ${n * size} × ${size} px · each tile: ${size} × ${size} px</div>
        <button class="btn mini ghost block-btn" type="button" data-ig-action="ig-panorama">${ic('download')} Download stitched panorama</button>
        <p class="ig-opt-foot">${ic('bolt')} The ZIP holds all 1:1 tiles. Selected photo: <b>${esc(cur ? cur.name : '—')}</b>. Drag it to set the crop.</p>
        ${formatRow('igsplit', S.igsplit)}`;
    }
    if (t === 'split') {
      if (!it) return `<p class="ig-opt-note">Choose one photo to cut into equal rows and columns. Every tile exports at full resolution.</p>`;
      const rows = Math.max(1, Math.min(10, Math.round(Number(S.split.rows) || 1)));
      const cols = Math.max(1, Math.min(10, Math.round(Number(S.split.cols) || 1)));
      return `<div class="ig-preset-grid">
          <button class="btn mini" type="button" data-ig-action="split-preset" data-rows="2" data-cols="2">2 × 2</button>
          <button class="btn mini" type="button" data-ig-action="split-preset" data-rows="3" data-cols="3">3 × 3</button>
          <button class="btn mini" type="button" data-ig-action="split-preset" data-rows="2" data-cols="3">2 rows × 3 cols</button>
          <button class="btn mini" type="button" data-ig-action="split-preset" data-rows="3" data-cols="2">3 rows × 2 cols</button>
          <button class="btn mini" type="button" data-ig-action="split-preset" data-rows="1" data-cols="3">Horizontal 3</button>
          <button class="btn mini" type="button" data-ig-action="split-preset" data-rows="3" data-cols="1">Vertical 3</button>
        </div>
        <div class="ig-row">${field('Rows', `<input type="number" data-split-prop="rows" min="1" max="10" value="${rows}" />`)}${field('Columns', `<input type="number" data-split-prop="cols" min="1" max="10" value="${cols}" />`)}</div>
        <p class="ig-opt-foot">${rows * cols} tiles · about ${Math.ceil(it.w / cols)} × ${Math.ceil(it.h / rows)} px each</p>
        ${formatRow('split', S.split)}`;
    }
    if (t === 'collage') {
      const c = S.collage, out = collageOut(), custom = c.preset === 'custom';
      return `${S.images.length < 1 ? `<p class="ig-opt-note">Add photos from the strip below.</p>` : ''}
        <div class="ig-opt-sub">Layout</div>
        <div class="ig-layout-grid">${COLLAGE_LAYOUTS.map(([val, label, ico]) => `<button class="ig-layout-btn ${c.layout === val ? 'on' : ''}" type="button" data-ig-action="collage-layout" data-layout="${val}">${ic(ico)}<span>${esc(label)}</span></button>`).join('')}</div>
        <div class="ig-opt-sub">Canvas size <span>${out.w} × ${out.h}</span></div>
        <div class="ig-chips">${Object.entries(COLLAGE_PRESETS).map(([id, p]) => `<button class="ig-chip ${c.preset === id ? 'on' : ''}" type="button" data-ig-action="collage-preset" data-preset="${id}">${esc(p.label)}</button>`).join('')}</div>
        <div class="ig-row">${field('Width (px)', `<input type="number" data-collage-prop="width" value="${out.w}" min="200" max="4000" step="10" ${custom ? '' : 'disabled'} />`)}${field('Height (px)', `<input type="number" data-collage-prop="height" value="${out.h}" min="200" max="4000" step="10" ${custom ? '' : 'disabled'} />`)}</div>
        ${rangeRow('Outer padding', 'collage-padding', 0, 160, 1, c.padding, c.padding + ' px')}
        ${rangeRow('Spacing', 'collage-gap', 0, 100, 1, c.gap, c.gap + ' px')}
        ${rangeRow('Corner radius', 'collage-radius', 0, 120, 1, c.radius, c.radius + ' px')}
        <div class="ig-row">${field('Photo fit', `<select data-ig-select="collage-fit"><option value="cover" ${c.fit === 'cover' ? 'selected' : ''}>Fill cell (crop edges)</option><option value="contain" ${c.fit === 'contain' ? 'selected' : ''}>Fit whole photo</option></select>`)}${field('Background', `<input type="color" data-ig-color="collage-bg" value="${esc(c.bg)}" />`)}</div>
        ${formatRow('collage', c)}`;
    }
    if (t === 'perspective') {
      if (!it) return `<p class="ig-opt-note">Add a photo of a tilted page, receipt or board. Drag the four corner points onto its corners.</p>`;
      return `<div class="ig-opt-note">Drag the four orange points onto the corners of the document. The download flattens it into a straight rectangle.</div>
        <div class="ig-row"><button class="btn mini ghost block-btn" type="button" data-ig-action="persp-reset">Reset corners</button></div>
        ${rangeRow('Corner inset', 'persp-inset', 0, 20, 1, 6, 'drag points')}
        ${formatRow('perspective', S.perspective)}`;
    }
    if (t === 'convert') {
      if (!it) return `<p class="ig-opt-note">Add photos. Convert the active photo or the whole strip to JPG, PNG or WebP.</p>`;
      return `<div class="ig-opt-note">HEIC files open only when this browser can decode them. Canvas export strips format extras and writes a clean file.</div>
        ${field('Convert to', `<select data-ig-select="convert-format"><option value="jpg" ${S.convert.format === 'jpg' ? 'selected' : ''}>JPG — best for upload portals</option><option value="png" ${S.convert.format === 'png' ? 'selected' : ''}>PNG — lossless</option><option value="webp" ${S.convert.format === 'webp' ? 'selected' : ''}>WebP — small</option></select>`)}
        ${field('Quality', `<select data-ig-select="convert-quality"><option value="0.98" ${Number(S.convert.quality) === 0.98 ? 'selected' : ''}>Best 98%</option><option value="0.92" ${Number(S.convert.quality) === 0.92 ? 'selected' : ''}>High 92%</option><option value="0.82" ${Number(S.convert.quality) === 0.82 ? 'selected' : ''}>Small 82%</option></select>`)}
        <button class="btn primary block-btn" type="button" data-ig-action="download-all" ${S.convert.busy ? 'disabled' : ''}>${ic('download')} Convert &amp; download all (ZIP)</button>
        <p class="ig-opt-foot">${S.images.length} photo${S.images.length === 1 ? '' : 's'} in the strip.</p>`;
    }
    if (t === 'watermark') {
      if (!it) return `<p class="ig-opt-note">Add photos. Add a text mark, file name or date, then download one or all.</p>`;
      const w = S.watermark;
      return `${field('Watermark text', `<textarea data-watermark-prop="text" rows="2" placeholder="CONFIDENTIAL or your name">${esc(w.text)}</textarea>`)}
        <label class="check ig-check"><input type="checkbox" data-ig-check="watermark-date" ${w.date ? 'checked' : ''} /> <span>Add today’s date</span></label>
        <label class="check ig-check"><input type="checkbox" data-ig-check="watermark-name" ${w.name ? 'checked' : ''} /> <span>Add file name</span></label>
        ${field('Position', `<select data-ig-select="watermark-pos">${POSITIONS.map(([v, l]) => `<option value="${v}" ${w.pos === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`)}
        <div class="ig-row">${field('Text colour', `<input type="color" data-ig-color="watermark-color" value="${esc(w.color)}" />`)}${rangeRow('Opacity', 'watermark-opacity', 0.05, 1, 0.05, w.opacity, Math.round(w.opacity * 100) + '%')}</div>
        ${rangeRow('Text size', 'watermark-size', 2, 18, 1, w.size, w.size + '%')}
        ${formatRow('watermark', w)}`;
    }
    if (t === 'metadata') {
      if (!it) return `<p class="ig-opt-note">Add photos. A clean export removes GPS, camera, device and timestamp metadata.</p>`;
      return `<div class="ig-opt-note">The preview is the original. The download re-draws the photo, so hidden metadata is not carried into the new file.</div>
        <div class="ig-info"><b>${esc(it.name)}</b><br />${esc(it.fileType || 'image')} · ${fmtBytes(it.fileSize || 0)} · ${it.w} × ${it.h} px</div>
        ${field('Clean format', `<select data-ig-select="metadata-format"><option value="jpg" ${S.metadata.format === 'jpg' ? 'selected' : ''}>JPG</option><option value="png" ${S.metadata.format === 'png' ? 'selected' : ''}>PNG</option><option value="webp" ${S.metadata.format === 'webp' ? 'selected' : ''}>WebP</option></select>`)}
        ${field('Quality', `<select data-ig-select="metadata-quality"><option value="0.98" ${Number(S.metadata.quality) === 0.98 ? 'selected' : ''}>Best 98%</option><option value="0.95" ${Number(S.metadata.quality) === 0.95 ? 'selected' : ''}>High 95%</option><option value="0.85" ${Number(S.metadata.quality) === 0.85 ? 'selected' : ''}>Small 85%</option></select>`)}
        <button class="btn primary block-btn" type="button" data-ig-action="download-all" ${S.metadata.busy ? 'disabled' : ''}>${ic('shield')} Clean &amp; download all (ZIP)</button>`;
    }
    return '';
  }

  /* ============================================================
     Main layout
     ============================================================ */
  function primaryLabel() {
    return ({
      stitch: 'Download stitched image', bg: 'Download transparent PNG', crop: 'Download this crop',
      resize: 'Download resized photo', compress: 'Download compressed photo', pad: 'Download framed photo',
      passport: 'Download print sheet', split: 'Download tiles (ZIP)', igsplit: 'Download 1:1 tiles (ZIP)', collage: 'Download collage',
      perspective: 'Download flattened image', convert: 'Download this photo', watermark: 'Download this photo',
      metadata: 'Download clean copy',
    })[S.tool] || 'Download';
  }
  function primaryDisabled() {
    if (!S.images.length) return true;
    if (S.tool === 'stitch' && S.images.length < 2) return true;
    if (S.tool === 'compress' && (S.compress.busy || !S.compress.result)) return true;
    return false;
  }
  function aiBarModel() {
    try {
      const ai = window.LocalAI;
      if (!ai) return null;
      const st = typeof ai.getState === 'function' ? ai.getState() : null;
      const models = Array.isArray(ai.models) ? ai.models : [];
      const id = st && st.modelId ? st.modelId : '';
      const def = models.find((m) => m.id === id) || models[0] || null;
      if (!def) return null;
      return { id: def.id, label: def.label || def.id, ready: !!(st && st.ready) };
    } catch (err) { return null; }
  }
  function aiReplyHtml() {
    if (S.ai.error) return `<div class="ig-ai-reply is-error"><b>${ic('alert')} Local AI</b><p>${esc(S.ai.error)}</p></div>`;
    if (S.ai.busy) {
      const m = aiBarModel();
      return `<div class="ig-ai-reply"><b>${ic('sparkle')} Local AI</b><p>Thinking with ${esc(m ? m.label : 'the selected model')}…</p></div>`;
    }
    if (!S.ai.reply) return '';
    return `<div class="ig-ai-reply"><b>${ic('sparkle')} Local AI</b><p>${esc(S.ai.reply)}</p></div>`;
  }
  const SEND_SVG = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m6 11 6-6 6 6"/></svg>';
  function overlayHtml() {
    const it = activeImage();
    if (!it) return '';
    if (S.tool === 'crop') {
      return `<div class="ig-crop-box" data-crop-move>
        <span class="ig-crop-grid"></span>
        <i data-crop-handle="nw"></i><i data-crop-handle="ne"></i><i data-crop-handle="sw"></i><i data-crop-handle="se"></i>
      </div>`;
    }
    if (S.tool === 'perspective') {
      return `<svg class="ig-persp-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polygon points="${(it.persp || []).map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}" />
        </svg>
        ${[['tl', 0], ['tr', 1], ['br', 2], ['bl', 3]].map(([name, i]) => `<button class="ig-persp-handle" type="button" data-persp-handle="${i}" title="${name} corner" aria-label="Corner ${i + 1}"></button>`).join('')}`;
    }
    return '';
  }
  function filmstripHtml() {
    const items = S.images.map((it, i) => `<div class="ig-film-cell ${i === S.selected ? 'on' : ''}">
        <button class="ig-film-item" type="button" data-ig-action="select" data-index="${i}" title="${esc(it.name)}">
          <img src="${esc(it.url)}" alt="" />
          <span class="ig-film-meta"><b>${esc(it.name)}</b><small>${it.w} × ${it.h}</small></span>
        </button>
        <button class="ig-film-remove" type="button" data-ig-action="remove" data-index="${i}" title="Remove photo" aria-label="Remove ${esc(it.name)}">${ic('close')}</button>
      </div>`).join('');
    return `<section class="ig-filmstrip" aria-label="Photos in this editing session">
      <div class="ig-film-head">
        <div><b>Photos</b><span>${S.images.length}</span></div>
        <div class="ig-film-actions">
          <button class="icon-btn" type="button" data-ig-action="film-prev" title="Previous photo" aria-label="Previous photo" ${S.images.length < 2 ? 'disabled' : ''}>${ic('chevronLeft')}</button>
          <button class="icon-btn" type="button" data-ig-action="film-next" title="Next photo" aria-label="Next photo" ${S.images.length < 2 ? 'disabled' : ''}>${ic('chevronRight')}</button>
          <label class="btn mini" for="igAddFile">${ic('plus')} Add</label>
        </div>
      </div>
      <div class="ig-film-track">
        ${items}
        ${S.images.length ? '' : `<div class="ig-film-empty">${ic('image')} Add photos to start — use the button above or drop them here.</div>`}
        <label class="ig-film-add" for="igAddFile" title="Add more photos">${ic('plus')}<span>Add</span></label>
      </div>
    </section>`;
  }
  function render() {
    const app = $('#app');
    if (!app) return;
    if (!TOOLS[S.tool]) S.tool = 'stitch';
    document.body.dataset.view = 'imagestudio';
    const toolsBtn = $('#toolsNavBtn');
    if (toolsBtn) toolsBtn.classList.add('active');
    const hasCanvas = S.images.length > 0;
    const t = TOOLS[S.tool];
    const model = aiBarModel();
    const maskMode = S.tool === 'bg' && S.bg.mode === 'mask';
    const igMode = S.tool === 'igsplit';
    app.innerHTML = `<div class="page ig-page">
      <input type="file" id="igAddFile" data-ig-file accept="image/*,.heic,.heif" multiple hidden />
      <div class="ig-studio">
        <section class="ig-main">
          <div class="ig-stage" data-ig-drop="stage">
            <aside class="ig-rail" aria-label="Image tools">
              <div class="ig-tool-list">
                ${Object.entries(TOOLS).map(([id, tool]) => `<button class="ig-tool ${S.tool === id ? 'on' : ''}" type="button" data-ig-action="tool" data-tool="${id}" data-tooltip="${esc(tool.label)}" title="${esc(tool.label)}" aria-label="${esc(tool.label)}" aria-pressed="${S.tool === id}">
                  <span class="ig-tool-ico">${ic(tool.icon)}</span><span class="ig-tool-name">${esc(tool.label)}</span>
                </button>`).join('')}
              </div>
            </aside>
            <div class="ig-stage-top">
              <span class="ig-pill" data-preview-dims></span>
              <div class="ig-stage-tools">
                <span class="ig-zoom-label" data-zoom-label>100%</span>
                <button class="icon-btn" type="button" data-ig-action="zoom-out" title="Zoom out" aria-label="Zoom out">${ic('minus')}</button>
                <button class="icon-btn" type="button" data-ig-action="zoom-in" title="Zoom in" aria-label="Zoom in">${ic('plus')}</button>
                <button class="btn mini ghost" type="button" data-ig-action="zoom-fit">Fit</button>
                <button class="btn mini ghost" type="button" data-ig-action="zoom-100">100%</button>
                <button class="btn primary mini" type="button" data-ig-action="download" ${primaryDisabled() ? 'disabled' : ''}>${ic('download')} ${esc(primaryLabel())}</button>
              </div>
            </div>
            <div class="ig-viewport${maskMode ? ' is-masking' : ''}${igMode ? ' is-igpan' : ''}"${igMode ? ' title="Drag a photo to pan its 1:1 crop"' : ''}>
              ${hasCanvas ? `<div class="ig-view-layer" style="width:600px;height:400px">
                <canvas class="ig-canvas" width="600" height="400"></canvas>
                ${overlayHtml()}
              </div>` : `<div class="ig-empty-preview">
                <span class="ig-drop-ico">${ic('image')}</span>
                <b>Drop photos here</b>
                <p>JPG, PNG, WebP, HEIC or GIF. They stay in this browser.</p>
                <label class="btn primary" for="igAddFile">${ic('upload')} Choose photos</label>
              </div>`}
              ${S.busy ? `<div class="ig-busy">Working…</div>` : ''}
            </div>
          </div>
          <div class="ig-promptrow">
            <form class="ig-promptbar" data-ig-ai-form autocomplete="off">
              <input type="text" data-ig-ai-prompt value="${esc(S.ai.prompt || '')}" placeholder="Describe your edit" aria-label="Describe your edit" ${S.ai.busy ? 'disabled' : ''} />
              <button type="button" class="ig-prompt-model" data-ig-action="open-models" title="Uses the chat model from Models & Storage. Click to change it.">${model ? esc(model.label) : 'Local AI'}</button>
              <button type="submit" class="ig-prompt-send" title="Send to local AI" aria-label="Send to local AI" ${S.ai.busy ? 'disabled' : ''}>${SEND_SVG}</button>
            </form>
            <div class="ig-preview-hint">${ic('bolt')} Scroll to zoom · hold Space and drag to pan${maskMode ? ' · paint on the photo to mask' : ''}${igMode ? ' · drag a photo to pan its 1:1 crop' : ''}</div>
          </div>
        </section>
      </div>
    </div>`;
    renderToolsSidebar(t);
    if (window.QDShell) QDShell.enhanceAll();
    paint(true);
    if (S.tool === 'compress') {
      if (!S.compress.result || S.compress.key !== compressKey(activeImage() || {})) scheduleCompress();
      else updateCompressInfo();
    }
    if (typeof buildRail === 'function') buildRail(parseRoute());
    requestAnimationFrame(fitOrApply);
  }
  function renderToolsSidebar(t) {
    const host = document.getElementById('docsSidebar');
    if (!host) return;
    if (document.body.classList.contains('models-sidebar-open') || document.body.classList.contains('ai-sidebar-open')) return;
    if (!S.railOpen) {
      document.body.classList.remove('docs-sidebar-open', 'ig-sidebar-open');
      if (host.querySelector('.ig-side-panel')) {
        host.innerHTML = '';
        host.setAttribute('aria-hidden', 'true');
      }
      return;
    }
    const prevScroll = host.querySelector('.ig-side-body') ? host.querySelector('.ig-side-body').scrollTop : 0;
    const optsMarkup = optionsHtml();
    const replyMarkup = aiReplyHtml();
    const hasOptions = Boolean((optsMarkup && optsMarkup.trim()) || (replyMarkup && replyMarkup.trim()));
    host.innerHTML = `<div class="rd-panel ig-side-panel${hasOptions ? ' has-options' : ''}" aria-label="${esc(t.label)} options">
      <div class="rd-head ig-side-head">
        <div class="rd-title">
          <p class="ig-kicker">Image studio</p>
          <h2>${esc(t.label)}</h2>
        </div>
        <div class="rd-head-actions">
          <button type="button" class="icon-btn" data-ig-action="close-tools-sidebar" aria-label="Close tools panel" title="Close">✕</button>
        </div>
      </div>
      <div class="rd-list ig-side-body">
        <p class="ig-panel-hint">${esc(t.hint)} Everything runs in this browser. Nothing is uploaded.</p>
        ${hasOptions ? `<div class="ig-side-options-wrap"><div class="ig-rail-options">${optsMarkup}</div>${replyMarkup}</div>` : ''}
        ${filmstripHtml()}
      </div>
    </div>`;
    document.body.classList.add('docs-sidebar-open', 'ig-sidebar-open');
    host.setAttribute('aria-hidden', 'false');
    const nextBody = host.querySelector('.ig-side-body');
    if (nextBody && prevScroll) nextBody.scrollTop = prevScroll;
  }

  function fitOrApply() {
    const page = $('.ig-page');
    if (!page) return;
    if (S.view.fit) fitView(); else applyView();
    const it = activeImage();
    if (it && S.tool === 'perspective') paintPerspectiveOverlay(it);
  }
  function paintSoon() {
    if (paintRaf) return;
    paintRaf = requestAnimationFrame(() => { paintRaf = 0; paint(); });
  }

  /* ============================================================
     Tool actions
     ============================================================ */
  function setTool(id) {
    if (!TOOLS[id]) id = 'stitch';
    S.railOpen = true;
    document.body.classList.remove('models-sidebar-open', 'ai-sidebar-open');
    if (S.tool !== id) {
      S.tool = id;
      S.view.fit = true;
      if (id === 'crop') { initCrops(); S.crop.ratio = 'free'; }
      if (id === 'stitch') { S.stitch.auto = null; S.stitch.dirChosen = false; prepareStitch(); }
      if (id === 'bg') {
        const it = activeImage();
        if (it) {
          it._bgCache = null;
          if (S.bg.mode === 'ai' && !it._aiMask && !it._aiAttempted) setTimeout(() => runAiBgRemoval(it), 30);
        }
      }
      if (id === 'resize') {
        const it = activeImage();
        if (it) { const r = S.resize; if (!r.width) { r.width = it.w; r.height = it.h; } }
      }
      if (id === 'compress') { S.compress.result = null; S.compress.key = ''; }
    }
    const hash = '#/imagestudio/' + id;
    if (location.hash !== hash) location.hash = hash;
    render();
  }
  function selectImage(index) {
    if (!S.images.length) return;
    S.selected = Math.max(0, Math.min(S.images.length - 1, index));
    resetView(true);
    if (S.tool === 'crop' && S.crop.ratio !== 'free') {
      const it = activeImage();
      if (it) {
        const r = ratioVal(S.crop.ratio);
        if (r && Math.abs((it.crop.w * it.w) / Math.max(1, it.crop.h * it.h) - r) > 0.02) applyRatioToImage(it, S.crop.ratio);
      }
    }
    if (S.tool === 'compress') { S.compress.result = null; S.compress.key = ''; }
    if (S.tool === 'bg') {
      const it = activeImage();
      if (it) {
        if (it.bgColor) { S.bg.color = it.bgColor; S.bg.auto = false; } else { S.bg.auto = true; }
        if (S.bg.mode === 'ai' && !it._aiMask && !it._aiAttempted) setTimeout(() => runAiBgRemoval(it), 30);
      }
    }
    render();
  }
  function removeImage(index) {
    const it = S.images[index];
    if (!it) return;
    try { URL.revokeObjectURL(it.url); } catch (e) { /* ignore */ }
    S.images.splice(index, 1);
    S.selected = Math.max(0, Math.min(S.selected, S.images.length - 1));
    if (S.tool === 'stitch') {
      const keepDir = S.stitch.dir, keepChosen = S.stitch.dirChosen;
      S.stitch.auto = null;
      if (S.images.length) { prepareStitch(); if (keepChosen) { S.stitch.dirChosen = true; S.stitch.dir = keepDir; arrangeStitch(); } }
    }
    if (S.tool === 'compress') { S.compress.result = null; S.compress.key = ''; }
    resetView(true);
    render();
  }

  /* ---------------- universal ID front & back sheet ---------------- */
  function drawIdSheet(canvas, items, forExport) {
    const cfg = S.idsheet, sheet = ID_SHEETS[cfg.sheet] || ID_SHEETS.a4;
    const lim = forExport ? { w: sheet.w, h: sheet.h, sc: 1 } : limitDims(sheet.w, sheet.h, 1500);
    canvas.width = lim.w; canvas.height = lim.h;
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(lim.w / sheet.w, lim.h / sheet.h);
    const W = sheet.w, H = sheet.h;
    ctx.fillStyle = cfg.bg || '#ffffff'; ctx.fillRect(0, 0, W, H);
    const margin = Math.max(60, Math.min(460, Number(cfg.margin) || 170));
    const gap = Math.max(0, Math.min(360, Number(cfg.gap) || 0));
    const labelH = cfg.labels ? 54 : 0;
    /* ID-1 card size: 85.6 × 54 mm (used by most ID cards worldwide). */
    let cw = Math.min(W - margin * 2, W * 0.78);
    let ch = cw * 54 / 85.6;
    const availH = H - margin * 2 - gap - labelH * 2;
    if (ch * 2 > availH) { ch = availH / 2; cw = ch * 85.6 / 54; }
    const x = (W - cw) / 2;
    const totalH = ch * 2 + gap + labelH * 2;
    const top = Math.max(margin * 0.6, (H - totalH) / 2);
    const radius = Math.min(cw, ch) * 0.037;
    const sides = ['FRONT', 'BACK'];
    const used = (items || []).slice(0, 2);
    for (let i = 0; i < 2; i++) {
      const yLabel = top + i * (ch + gap + labelH);
      const y = yLabel + labelH;
      if (cfg.labels) {
        ctx.save();
        ctx.fillStyle = '#6b7280'; ctx.font = `700 ${Math.round(ch * 0.045)}px Inter, Arial, sans-serif`;
        ctx.textBaseline = 'alphabetic';
        const label = `${sides[i]}${i === 0 ? ' SIDE' : ' SIDE'}`;
        const tw = ctx.measureText(label).width;
        ctx.fillText(label, (W - tw) / 2, y - 18);
        ctx.restore();
      }
      /* soft paper shadow under the card */
      ctx.save();
      ctx.shadowColor = 'rgba(15,23,42,.16)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8;
      roundRectPath(ctx, x, y, cw, ch, radius); ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.restore();
      ctx.save();
      roundRectPath(ctx, x, y, cw, ch, radius); ctx.clip();
      ctx.fillStyle = '#f1f3f8'; ctx.fillRect(x, y, cw, ch);
      const it = used[i];
      if (it) {
        const img = it.img || it;
        drawCover(ctx, img, x, y, cw, ch);
      } else {
        /* empty slot with a helpful placeholder */
        ctx.fillStyle = '#eef1f7'; ctx.fillRect(x, y, cw, ch);
        ctx.strokeStyle = '#c3cad8'; ctx.lineWidth = 4; ctx.setLineDash([18, 14]);
        roundRectPath(ctx, x + 18, y + 18, cw - 36, ch - 36, Math.max(4, radius - 10)); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#7b8496'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `600 ${Math.round(ch * 0.075)}px Inter, Arial, sans-serif`;
        ctx.fillText(i === 0 ? 'Add the front side' : 'Add the back side', x + cw / 2, y + ch * 0.46);
        ctx.font = `500 ${Math.round(ch * 0.052)}px Inter, Arial, sans-serif`;
        ctx.fillText(i === 0 ? 'First photo in the strip' : 'Second photo in the strip', x + cw / 2, y + ch * 0.58);
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      }
      ctx.restore();
      if (cfg.guides) {
        ctx.save();
        ctx.strokeStyle = 'rgba(70,82,110,.45)'; ctx.lineWidth = 3; ctx.setLineDash([16, 12]);
        roundRectPath(ctx, x, y, cw, ch, radius); ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
    return { w: lim.w, h: lim.h, placed: used.length, sheet: sheet.label };
  }

  /* ---------------- UI mockup generator ---------------- */
  function drawMockupBackdrop(ctx, W, H, cfg, forExport) {
    const transparent = cfg.bg === 'transparent';
    if (transparent && !(forExport && cfg.format === 'jpg')) return;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    if (transparent) return;
    if (cfg.bg === 'dark') {
      let g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#141b2d'); g.addColorStop(0.55, '#0b101b'); g.addColorStop(1, '#02040a');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      let spot = ctx.createRadialGradient(W * 0.5, H * 0.42, 0, W * 0.5, H * 0.42, Math.max(W, H) * 0.55);
      spot.addColorStop(0, 'rgba(122,162,255,.28)'); spot.addColorStop(0.5, 'rgba(70,100,220,.08)'); spot.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = spot; ctx.fillRect(0, 0, W, H);
      let vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.75);
      vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,.45)');
      ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
      return;
    }
    if (cfg.bg === 'mesh') {
      let g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#fdf2f8'); g.addColorStop(0.5, cfg.color1 || '#e0e7ff'); g.addColorStop(1, cfg.color2 || '#dbeafe');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const blobs = [
        [W * 0.15, H * 0.2, W * 0.55, 'rgba(255,120,120,.45)'],
        [W * 0.88, H * 0.18, W * 0.5, 'rgba(90,130,255,.48)'],
        [W * 0.2, H * 0.88, W * 0.58, 'rgba(56,210,190,.36)'],
        [W * 0.86, H * 0.78, W * 0.5, 'rgba(255,190,90,.36)'],
      ];
      blobs.forEach(([bx, by, br, col]) => {
        const rg = ctx.createRadialGradient(bx, by, 0, bx, by, br);
        rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
      });
      let soft = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, H * 0.6);
      soft.addColorStop(0, 'rgba(255,255,255,.35)'); soft.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = soft; ctx.fillRect(0, 0, W, H);
      return;
    }
    if (cfg.bg === 'solid') {
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, cfg.color1 || '#eef2ff'); g.addColorStop(1, cfg.color2 || '#c7d2fe');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      return;
    }
    /* studio: a soft cyclorama with a key light and gentle floor shade */
    const g = ctx.createLinearGradient(0, 0, W * 0.7, H);
    g.addColorStop(0, cfg.color1 || '#f3f6ff'); g.addColorStop(0.55, '#eef2ff'); g.addColorStop(1, cfg.color2 || '#cdd9ff');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    let key = ctx.createRadialGradient(W * 0.28, H * 0.18, 0, W * 0.28, H * 0.18, Math.max(W, H) * 0.68);
    key.addColorStop(0, 'rgba(255,255,255,.9)'); key.addColorStop(0.55, 'rgba(255,255,255,.22)'); key.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = key; ctx.fillRect(0, 0, W, H);
    let floor = ctx.createRadialGradient(W * 0.5, H * 0.9, 0, W * 0.5, H * 0.9, W * 0.5);
    floor.addColorStop(0, 'rgba(36,52,110,.18)'); floor.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = floor; ctx.fillRect(0, 0, W, H);
    let vig = ctx.createRadialGradient(W / 2, H * 0.46, Math.min(W, H) * 0.28, W / 2, H / 2, Math.max(W, H) * 0.74);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(18,28,64,.14)');
    ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
  }

  function drawMockup(canvas, it, forExport) {
    const cfg = S.mockup;
    const dev = MOCKUP_DEVICES[cfg.device] || MOCKUP_DEVICES.iphone15pro;
    const ratio = MOCKUP_RATIOS[cfg.ratio] || MOCKUP_RATIOS['4x5'];
    const previewCap = forExport ? 1 : Math.min(1, 1500 / Math.max(ratio.w, ratio.h));
    const W = Math.round(ratio.w * previewCap), H = Math.round(ratio.h * previewCap);
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(W / ratio.w, H / ratio.h);
    const OW = ratio.w, OH = ratio.h;
    drawMockupBackdrop(ctx, OW, OH, cfg, forExport);

    const pad = Math.max(0.04, Math.min(0.28, (Number(cfg.pad) || 0) / 100)) * Math.min(OW, OH);
    const availW = OW - pad * 2, availH = OH - pad * 2;
    const devAspect = dev.w / dev.h;
    let sh = availH, sw = sh * devAspect;
    if (sw > availW) { sw = availW; sh = sw / devAspect; }
    const bezel = sw * dev.bezel;
    const outerW = sw + bezel * 2, outerH = sh + bezel * 2;
    const x = (OW - outerW) / 2, y = (OH - outerH) / 2;
    const outerR = outerW * dev.corner;
    const scrR = Math.max(1, outerR - bezel * 0.86);
    const shadowStrength = Math.max(0, Math.min(1.4, (Number(cfg.shadow) || 0) / 100));

    /* Soft two-layer drop shadow on the backdrop. */
    [[outerH * 0.11, outerH * 0.045, 0.42], [outerH * 0.035, outerH * 0.012, 0.3]].forEach(([blur, off, alpha]) => {
      ctx.save();
      ctx.shadowColor = `rgba(5,10,26,${(alpha * shadowStrength).toFixed(3)})`;
      ctx.shadowBlur = blur; ctx.shadowOffsetY = off;
      roundRectPath(ctx, x, y, outerW, outerH, outerR);
      ctx.fillStyle = '#070a11'; ctx.fill();
      ctx.restore();
    });

    /* Side buttons tucked behind the metal frame. */
    const btnGrad = ctx.createLinearGradient(x, y, x + outerW, y);
    btnGrad.addColorStop(0, dev.rimDark); btnGrad.addColorStop(0.45, dev.rimLight); btnGrad.addColorStop(1, dev.rimDark);
    const drawButton = (side, topFrac, lenFrac) => {
      const bw = outerW * 0.013, bh = outerH * lenFrac, by = y + outerH * topFrac;
      const bx = side === 'left' ? x - bw * 0.25 : x + outerW - bw * 0.75;
      roundRectPath(ctx, bx, by, bw, bh, bw * 0.5);
      ctx.fillStyle = btnGrad; ctx.fill();
    };
    if (dev.buttons === 'iphone') {
      drawButton('left', 0.165, 0.028); drawButton('left', 0.22, 0.062); drawButton('left', 0.305, 0.062);
      drawButton('right', 0.265, 0.09);
    } else {
      drawButton('right', 0.2, 0.075); drawButton('right', 0.3, 0.045);
    }

    /* Metal rim + black inner bezel. */
    const rimGrad = ctx.createLinearGradient(x, y, x + outerW, y + outerH);
    rimGrad.addColorStop(0, dev.rimLight); rimGrad.addColorStop(0.18, dev.rim); rimGrad.addColorStop(0.42, dev.rimDark);
    rimGrad.addColorStop(0.58, dev.rimLight); rimGrad.addColorStop(0.8, dev.rim); rimGrad.addColorStop(1, dev.rimDark);
    roundRectPath(ctx, x, y, outerW, outerH, outerR); ctx.fillStyle = rimGrad; ctx.fill();
    ctx.save();
    ctx.lineWidth = Math.max(1, outerW * 0.0028); ctx.strokeStyle = 'rgba(255,255,255,.42)';
    roundRectPath(ctx, x + ctx.lineWidth / 2, y + ctx.lineWidth / 2, outerW - ctx.lineWidth, outerH - ctx.lineWidth, outerR - ctx.lineWidth / 2);
    ctx.stroke();
    ctx.restore();
    const inset = outerW * 0.011;
    roundRectPath(ctx, x + inset, y + inset, outerW - inset * 2, outerH - inset * 2, Math.max(1, outerR - inset));
    const bezelGrad = ctx.createLinearGradient(x, y, x + outerW, y + outerH);
    bezelGrad.addColorStop(0, '#11141b'); bezelGrad.addColorStop(0.5, '#030407'); bezelGrad.addColorStop(1, '#0d1016');
    ctx.fillStyle = bezelGrad; ctx.fill();

    /* Screen content clipped inside the rounded glass. */
    const sx = x + bezel, sy = y + bezel;
    ctx.save();
    roundRectPath(ctx, sx, sy, sw, sh, scrR); ctx.clip();
    ctx.fillStyle = '#080b12'; ctx.fillRect(sx, sy, sw, sh);
    if (cfg.fit === 'contain') {
      ctx.fillStyle = '#05070c'; ctx.fillRect(sx, sy, sw, sh);
      drawContain(ctx, it.img, sx, sy, sw, sh);
    } else {
      drawCover(ctx, it.img, sx, sy, sw, sh);
    }
    /* Glass reflection and edge falloff. */
    const glass = ctx.createLinearGradient(sx, sy, sx + sw * 0.95, sy + sh * 0.52);
    glass.addColorStop(0, 'rgba(255,255,255,.14)'); glass.addColorStop(0.28, 'rgba(255,255,255,.035)');
    glass.addColorStop(0.5, 'rgba(255,255,255,0)'); glass.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glass; ctx.fillRect(sx, sy, sw, sh);
    const edge = ctx.createLinearGradient(sx, sy, sx + sw, sy);
    edge.addColorStop(0, 'rgba(0,0,0,.18)'); edge.addColorStop(0.07, 'rgba(0,0,0,0)');
    edge.addColorStop(0.93, 'rgba(0,0,0,0)'); edge.addColorStop(1, 'rgba(0,0,0,.18)');
    ctx.fillStyle = edge; ctx.fillRect(sx, sy, sw, sh);
    ctx.restore();

    /* Camera cutout: Dynamic Island or punch hole. */
    if (dev.island) {
      const iw = sw * 0.294, ih = Math.max(6, sh * 0.031), ix = sx + (sw - iw) / 2, iy = sy + sh * 0.013;
      roundRectPath(ctx, ix, iy, iw, ih, ih / 2); ctx.fillStyle = '#020305'; ctx.fill();
      const lensR = ih * 0.29, lx = ix + iw * 0.8, ly = iy + ih / 2;
      const lens = ctx.createRadialGradient(lx - lensR * 0.25, ly - lensR * 0.25, lensR * 0.08, lx, ly, lensR);
      lens.addColorStop(0, 'rgba(70,90,130,.95)'); lens.addColorStop(0.45, '#0a1020'); lens.addColorStop(1, '#010204');
      ctx.beginPath(); ctx.arc(lx, ly, lensR, 0, Math.PI * 2); ctx.fillStyle = lens; ctx.fill();
    } else if (dev.punch) {
      const r = Math.max(3, sw * 0.019), cx = sx + sw / 2, cy = sy + sh * 0.02 + r;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = '#020305'; ctx.fill();
      const lens = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.05, cx, cy, r * 0.8);
      lens.addColorStop(0, 'rgba(80,105,155,.85)'); lens.addColorStop(1, 'rgba(2,4,10,0)');
      ctx.beginPath(); ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2); ctx.fillStyle = lens; ctx.fill();
    }

    /* Thin glass edge line and home indicator. */
    ctx.save();
    roundRectPath(ctx, sx, sy, sw, sh, scrR);
    ctx.lineWidth = Math.max(0.6, outerW * 0.0032); ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.stroke();
    ctx.restore();
    if (dev.island) {
      const hw = sw * 0.35, hh = Math.max(2, sh * 0.0045);
      roundRectPath(ctx, sx + (sw - hw) / 2, sy + sh - hh * 3.4, hw, hh, hh / 2);
      ctx.fillStyle = 'rgba(255,255,255,.72)'; ctx.fill();
    }
    ctx.restore();
    return { w: W, h: H, label: dev.label, device: cfg.device };
  }

  /* ---------------- downloads ---------------- */
  function cropCanvas(it) {
    const c = clampCrop(it.crop || { x: 0, y: 0, w: 1, h: 1 });
    const sx = Math.max(0, Math.round(c.x * it.w)), sy = Math.max(0, Math.round(c.y * it.h));
    const sw = Math.max(1, Math.min(it.w - sx, Math.round(c.w * it.w)));
    const sh = Math.max(1, Math.min(it.h - sy, Math.round(c.h * it.h)));
    const c2 = document.createElement('canvas'); c2.width = sw; c2.height = sh;
    const ctx = c2.getContext('2d');
    if (S.crop.format === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, sw, sh); }
    ctx.drawImage(it.img, sx, sy, sw, sh, 0, 0, sw, sh);
    return c2;
  }
  function resizedCanvas(it) {
    const dims = resizeOutDims(it);
    const c = document.createElement('canvas'); c.width = dims.w; c.height = dims.h;
    const ctx = c.getContext('2d');
    if (S.resize.format === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(it.img, 0, 0, c.width, c.height);
    return c;
  }
  function convertCanvas(it, format, quality) {
    const c = document.createElement('canvas'); c.width = it.w; c.height = it.h;
    const ctx = c.getContext('2d');
    if (format === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.drawImage(it.img, 0, 0);
    return c;
  }
  function watermarkFullCanvas(it) {
    const c = document.createElement('canvas'); c.width = Math.min(it.w, 5000); c.height = Math.round(Math.min(it.w, 5000) * it.h / it.w);
    const ctx = c.getContext('2d');
    if (S.watermark.format === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.drawImage(it.img, 0, 0, c.width, c.height);
    drawWatermark(ctx, it, c.width, c.height, c.width / it.w);
    return c;
  }
  function splitTiles(it) {
    const rows = Math.max(1, Math.min(10, Math.round(Number(S.split.rows) || 1)));
    const cols = Math.max(1, Math.min(10, Math.round(Number(S.split.cols) || 1)));
    const tiles = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x0 = Math.round(it.w * c / cols), x1 = Math.round(it.w * (c + 1) / cols);
      const y0 = Math.round(it.h * r / rows), y1 = Math.round(it.h * (r + 1) / rows);
      const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d');
      if (S.split.format === 'jpg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
      ctx.drawImage(it.img, x0, y0, w, h, 0, 0, w, h);
      tiles.push({ name: `${basename(it.name)}-tile-${r + 1}-${c + 1}.${extFor(S.split.format)}`, canvas: cv });
    }
    return tiles;
  }
  async function downloadAllBlobs(items, zipName) {
    if (!items.length) return;
    if (items.length === 1) { downloadBlob(items[0].blob, items[0].name); notify(`Downloaded ${items[0].name}.`); return; }
    const entries = [];
    for (const f of items) entries.push({ name: f.name, data: await blobToBytes(f.blob) });
    downloadBlob(zipStore(entries), zipName);
    notify(`Downloaded ${items.length} files as ${zipName}.`);
  }
  async function downloadPrimary() {
    const it = activeImage();
    const t = S.tool;
    if (t === 'stitch') {
      if (S.images.length < 2) { notify('Add at least two photos to stitch.'); return; }
      const c = document.createElement('canvas'); const lim = drawStitch(c, true);
      const fmt = S.stitch.format;
      downloadCanvas(c, `stitched.${extFor(fmt)}`, fmt, S.stitch.quality);
      notify(`Downloaded stitched image (${lim.w} × ${lim.h} px).`);
      return;
    }
    if (t === 'igsplit') {
      if (!S.images.length) { notify('Add photos first.'); return; }
      S.busy = true; render();
      try {
        const size = igTileSize();
        const items = [];
        for (let i = 0; i < S.images.length; i++) {
          const src = S.images[i];
          const cv = document.createElement('canvas'); cv.width = size; cv.height = size;
          paintIgTile(cv.getContext('2d'), src, 0, 0, size);
          const blob = await canvasBlob(cv, S.igsplit.format, S.igsplit.quality);
          if (blob) items.push({ name: `${basename(src.name)}-1x1-${String(i + 1).padStart(2, '0')}.${extFor(S.igsplit.format)}`, blob });
        }
        await downloadAllBlobs(items, `instagram-1x1-${items.length}-tiles.zip`);
      } finally { S.busy = false; render(); }
      return;
    }
    if (!it) { notify('Add a photo first.'); return; }
    if (t === 'mockup') {
      const c = document.createElement('canvas'); const out = drawMockup(c, it, true);
      const fmt = S.mockup.format === 'jpg' && S.mockup.bg === 'transparent' ? 'jpg' : S.mockup.format;
      downloadCanvas(c, `mockup-${out.device}-${basename(it.name)}.${extFor(fmt)}`, fmt, S.mockup.quality);
      notify(`Downloaded ${out.label} mockup (${out.w} × ${out.h} px).`);
      return;
    }
    if (t === 'bg') {
      const res = processedBg(it);
      canvasBlob(res.canvas, 'png', 1).then((blob) => {
        if (!blob) { notify('Could not export PNG.'); return; }
        downloadBlob(blob, `${basename(it.name)}-no-bg.png`);
        notify(`Downloaded transparent PNG (${res.canvas.width} × ${res.canvas.height} px).`);
      });
      return;
    }
    if (t === 'crop') { downloadCanvas(cropCanvas(it), `${basename(it.name)}-cropped.${extFor(S.crop.format)}`, S.crop.format, S.crop.quality); notify('Downloaded cropped photo.'); return; }
    if (t === 'resize') { const c = resizedCanvas(it); downloadCanvas(c, `${basename(it.name)}-${c.width}x${c.height}.${extFor(S.resize.format)}`, S.resize.format, S.resize.quality); notify(`Downloaded ${c.width} × ${c.height} px photo.`); return; }
    if (t === 'compress') {
      if (!S.compress.result) { notify(S.compress.error || 'Compression is still running.'); return; }
      downloadBlob(S.compress.result.blob, `${basename(it.name)}-${S.compress.target}${S.compress.unit}.${extFor(S.compress.format)}`);
      notify(`Downloaded compressed photo (${fmtBytes(S.compress.result.bytes)}).`);
      return;
    }
    if (t === 'pad') { const c = document.createElement('canvas'); const dims = drawPad(c, it, true); downloadCanvas(c, `${basename(it.name)}-padded.${extFor(S.pad.format)}`, S.pad.format, S.pad.quality); notify(`Downloaded framed photo (${dims.w} × ${dims.h} px).`); return; }
    if (t === 'passport') { const c = document.createElement('canvas'); const r = drawPassport(c, it, true); downloadCanvas(c, `${basename(it.name)}-passport-sheet.${extFor(S.passport.format)}`, S.passport.format, S.passport.quality); notify(`Downloaded print sheet with ${r.count} copies.`); return; }
    if (t === 'idsheet') {
      const c = document.createElement('canvas'); const r = drawIdSheet(c, S.images, true);
      const first = S.images[0];
      downloadCanvas(c, `${basename(first ? first.name : 'id')}-id-sheet.${extFor(S.idsheet.format)}`, S.idsheet.format, S.idsheet.quality);
      notify(`Downloaded ID sheet (${r.w} × ${r.h} px, ${r.placed} side${r.placed === 1 ? '' : 's'} placed).`);
      return;
    }
    if (t === 'split') {
      S.busy = true; render();
      try {
        const tiles = splitTiles(it);
        const items = [];
        for (const tile of tiles) { const blob = await canvasBlob(tile.canvas, S.split.format, S.split.quality); if (blob) items.push({ name: tile.name, blob }); }
        await downloadAllBlobs(items, `${basename(it.name)}-${tiles.length}-tiles.zip`);
      } finally { S.busy = false; render(); }
      return;
    }
    if (t === 'collage') { const c = document.createElement('canvas'); const dims = paintCollage(c, true); downloadCanvas(c, `collage-${dims.w}x${dims.h}.${extFor(S.collage.format)}`, S.collage.format, S.collage.quality); notify(`Downloaded collage (${dims.w} × ${dims.h} px).`); return; }
    if (t === 'perspective') {
      const res = warpPerspective(it, true);
      if (!res) { notify('Could not flatten these corners. Move the points slightly.'); return; }
      downloadCanvas(res.canvas, `${basename(it.name)}-flat.${extFor(S.perspective.format)}`, S.perspective.format, S.perspective.quality);
      notify(`Downloaded flattened image (${res.outW} × ${res.outH} px).`);
      return;
    }
    if (t === 'convert') {
      const c = convertCanvas(it, S.convert.format, S.convert.quality);
      downloadCanvas(c, `${basename(it.name)}.${extFor(S.convert.format)}`, S.convert.format, S.convert.quality);
      notify(`Downloaded ${extFor(S.convert.format).toUpperCase()} photo.`);
      return;
    }
    if (t === 'watermark') {
      const c = watermarkFullCanvas(it);
      downloadCanvas(c, `${basename(it.name)}-marked.${extFor(S.watermark.format)}`, S.watermark.format, S.watermark.quality);
      notify('Downloaded watermarked photo.');
      return;
    }
    if (t === 'metadata') {
      const c = convertCanvas(it, S.metadata.format, S.metadata.quality);
      downloadCanvas(c, `${basename(it.name)}-clean.${extFor(S.metadata.format)}`, S.metadata.format, S.metadata.quality);
      notify('Downloaded clean copy without hidden metadata.');
    }
  }
  async function downloadBatch(tool) {
    if (!S.images.length) { notify('Add photos first.'); return; }
    S.busy = true;
    if (tool === 'convert') S.convert.busy = true;
    if (tool === 'metadata') S.metadata.busy = true;
    render();
    try {
      const items = [];
      if (tool === 'convert' || tool === 'metadata') {
        const cfg = tool === 'convert' ? S.convert : S.metadata;
        for (const it of S.images) {
          const c = convertCanvas(it, cfg.format, cfg.quality);
          const blob = await canvasBlob(c, cfg.format, cfg.quality);
          if (blob) items.push({ name: `${basename(it.name)}${tool === 'metadata' ? '-clean' : ''}.${extFor(cfg.format)}`, blob });
        }
        await downloadAllBlobs(items, `${tool === 'metadata' ? 'clean-photos' : 'converted-photos'}-${items.length}.zip`);
      } else if (tool === 'watermark') {
        for (const it of S.images) {
          const c = watermarkFullCanvas(it);
          const blob = await canvasBlob(c, S.watermark.format, S.watermark.quality);
          if (blob) items.push({ name: `${basename(it.name)}-marked.${extFor(S.watermark.format)}`, blob });
        }
        await downloadAllBlobs(items, `watermarked-photos-${items.length}.zip`);
      }
    } finally {
      S.busy = false; S.convert.busy = false; S.metadata.busy = false; render();
    }
  }

  /* ============================================================
     Events
     ============================================================ */
  function inStudio(node) {
    return Boolean(node && node.closest && (node.closest('.ig-page') || node.closest('#docsSidebar .ig-side-panel')));
  }

  function onClick(e) {
    if (!inStudio(e.target)) return;
    const btn = e.target.closest('[data-ig-action]');
    if (!btn) return;
    const act = btn.dataset.igAction;
    if (act === 'tool') { setTool(btn.dataset.tool); return; }
    if (act === 'close-tools-sidebar') {
      S.railOpen = false;
      document.body.classList.remove('docs-sidebar-open', 'ig-sidebar-open');
      const host = document.getElementById('docsSidebar');
      if (host) { host.innerHTML = ''; host.setAttribute('aria-hidden', 'true'); }
      requestAnimationFrame(() => { if (S.view.fit) fitView(); else applyView(); });
      return;
    }
    if (act === 'rail-toggle') { S.railOpen = !S.railOpen; document.body.classList.toggle('ig-rail-open', S.railOpen); render(); requestAnimationFrame(() => { if (S.view.fit) fitView(); else applyView(); }); return; }
    if (act === 'select') { selectImage(Number(btn.dataset.index)); return; }
    if (act === 'remove') { removeImage(Number(btn.dataset.index)); return; }
    if (act === 'film-prev') { selectImage(S.selected - 1); return; }
    if (act === 'film-next') { selectImage(S.selected + 1); return; }
    if (act === 'zoom-in') { zoomStep(1.25); return; }
    if (act === 'zoom-out') { zoomStep(0.8); return; }
    if (act === 'zoom-fit') { S.view.fit = true; fitView(); return; }
    if (act === 'zoom-100') { S.view.fit = false; const vp = $('.ig-viewport'), c = $('.ig-canvas'); if (vp && c) { S.view.zoom = 1; S.view.panX = Math.round((vp.clientWidth - c.width) / 2); S.view.panY = Math.round((vp.clientHeight - c.height) / 2); applyView(); } return; }
    if (act === 'download') { downloadPrimary(); return; }
    if (act === 'download-all') { downloadBatch(S.tool); return; }
    if (act === 'open-models') { if (window.QDRightSidebar && typeof window.QDRightSidebar.setMode === 'function') window.QDRightSidebar.setMode('models'); return; }
    if (act === 'ig-panorama') {
      if (!S.images.length) { notify('Add photos first.'); return; }
      const c = document.createElement('canvas');
      const info = drawIgSplit(c, true);
      downloadCanvas(c, `instagram-panorama-${info.n}-tiles.${extFor(S.igsplit.format)}`, S.igsplit.format, S.igsplit.quality);
      notify(`Downloaded stitched panorama (${info.w} × ${info.h} px).`);
      return;
    }
    if (act === 'dir') {
      S.stitch.dir = btn.dataset.dir === 'vertical' ? 'vertical' : 'horizontal';
      S.stitch.dirChosen = true; arrangeStitch(); S.view.fit = true; render(); return;
    }
    if (act === 'dir-auto') { S.stitch.dirChosen = false; S.stitch.dir = 'horizontal'; S.stitch.auto = null; prepareStitch(); render(); return; }
    if (act === 'arrange-stitch') { prepareStitch(); render(); notify('Photos reset to the automatic pixel-matched layout.'); return; }
    if (act === 'nudge') {
      const it = activeImage(); if (!it) return;
      it.x = Math.round((it.x || 0) + Number(btn.dataset.dx || 0));
      it.y = Math.round((it.y || 0) + Number(btn.dataset.dy || 0));
      render(); return;
    }
    if (act === 'bg-mode') {
      const nextMode = btn.dataset.mode;
      S.bg.mode = nextMode === 'color' ? 'color' : nextMode === 'mask' ? 'mask' : 'ai';
      S.bg.pick = false;
      const it = activeImage();
      if (it) {
        it._bgCache = null;
        if (S.bg.mode === 'ai' && !it._aiMask) runAiBgRemoval(it);
      }
      render(); return;
    }
    if (act === 'bg-mask-clear') {
      const it = activeImage(); if (!it) return;
      clearMask(it); render(); return;
    }
    if (act === 'bg-ai-run') { const it = activeImage(); if (it) runAiBgRemoval(it, { force: true }); return; }
    if (act === 'bg-pick') { S.bg.pick = !S.bg.pick; render(); return; }
    if (act === 'bg-auto') {
      const it = activeImage(); if (!it) return;
      S.bg.auto = true; S.bg.pick = false; it.bgColor = null; it._bgCache = null; render(); return;
    }
    if (act === 'bg-reset') {
      S.bg = defaultState().bg;
      const it = activeImage();
      if (it) { it._bgCache = null; it.bgColor = null; it._aiMask = null; it._aiAttempted = ''; clearMask(it); }
      render(); return;
    }
    if (act === 'crop-ratio') {
      S.crop.ratio = btn.dataset.ratio || 'free';
      const it = activeImage(); if (it && ratioVal(S.crop.ratio)) applyRatioToImage(it, S.crop.ratio);
      render(); return;
    }
    if (act === 'crop-ratio-all') {
      if (!ratioVal(S.crop.ratio)) return;
      S.images.forEach((it) => { it.crop = { x: 0, y: 0, w: 1, h: 1 }; applyRatioToImage(it, S.crop.ratio); });
      render(); notify(`Applied ratio to all ${S.images.length} photos.`); return;
    }
    if (act === 'crop-reset') {
      const it = activeImage(); if (it) it.crop = ratioVal(S.crop.ratio) ? fitRatioRect({ x: 0, y: 0, w: 1, h: 1 }, ratioVal(S.crop.ratio), null, null, it.w, it.h) : { x: 0, y: 0, w: 1, h: 1 };
      render(); return;
    }
    if (act === 'crop-reset-all') { S.images.forEach((it) => { it.crop = { x: 0, y: 0, w: 1, h: 1 }; if (ratioVal(S.crop.ratio)) applyRatioToImage(it, S.crop.ratio); }); render(); return; }
    if (act === 'compress-preset') { S.compress.target = Number(btn.dataset.val) || 200; S.compress.unit = btn.dataset.unit || 'KB'; S.compress.result = null; S.compress.key = ''; render(); return; }
    if (act === 'pad-ratio') { S.pad.ratio = btn.dataset.ratio || '1/1'; S.view.fit = true; render(); return; }
    if (act === 'split-preset') { S.split.rows = Math.max(1, Math.min(10, Number(btn.dataset.rows) || 1)); S.split.cols = Math.max(1, Math.min(10, Number(btn.dataset.cols) || 1)); render(); return; }
    if (act === 'collage-layout') { S.collage.layout = btn.dataset.layout || 'grid'; render(); return; }
    if (act === 'collage-preset') { const id = btn.dataset.preset || 'square'; S.collage.preset = id; if (id !== 'custom' && COLLAGE_PRESETS[id]) { S.collage.width = COLLAGE_PRESETS[id].w; S.collage.height = COLLAGE_PRESETS[id].h; } S.view.fit = true; render(); return; }
    if (act === 'persp-reset') {
      const it = activeImage(); if (!it) return;
      it.persp = [{ x: 0.06, y: 0.06 }, { x: 0.94, y: 0.06 }, { x: 0.94, y: 0.94 }, { x: 0.06, y: 0.94 }];
      render(); return;
    }
  }

  async function runAiPrompt(text) {
    const ask = String(text || '').trim();
    if (!ask) { notify('Describe the edit you want.'); return; }
    if (S.ai.busy) return;
    const ai = window.LocalAI;
    if (!ai || typeof ai.ask !== 'function') { S.ai.error = 'Local AI is not available on this page.'; S.ai.prompt = ask; render(); return; }
    S.ai.prompt = ask; S.ai.busy = true; S.ai.error = ''; S.ai.reply = '';
    const model = aiBarModel();
    const it = activeImage();
    const photo = it ? `${it.name} (${it.w} × ${it.h} px)` : 'no photo loaded';
    render();
    try {
      const out = await ai.ask(
        `Photo: ${photo}. Current tool: ${S.tool}. Request: ${ask}`,
        {
          system: 'You help edit photos in a browser image editor. The user says what they want. Reply with one short instruction that names the tool and exact settings, such as dimensions in px, mm or inches, a crop ratio, or a target size in KB or MB. Do not use markdown.',
          maxTokens: 160,
          temperature: 0,
          modelId: model ? model.id : undefined,
        },
      );
      const reply = String((typeof ai.cleanModelText === 'function' ? ai.cleanModelText(out) : out) || '').trim();
      S.ai.reply = reply || 'No suggestion came back. Try a more direct request.';
      applyAiAdvice(reply, ask);
    } catch (err) {
      S.ai.error = String((err && err.message) || err || 'The local AI could not answer.');
    } finally {
      S.ai.busy = false;
      render();
    }
  }
  function onPromptSubmit(e) {
    const form = e.target && e.target.closest && e.target.closest('[data-ig-ai-form]');
    if (!form) return;
    e.preventDefault();
    const input = form.querySelector('[data-ig-ai-prompt]');
    runAiPrompt(input ? input.value : '');
  }
  function onAiModelSelected() {
    if (!$('.ig-page') || S.ai.busy) return;
    const model = aiBarModel();
    const chip = $('.ig-prompt-model');
    if (chip && model) chip.textContent = model.label;
  }

  function onFileChange(e) {
    const input = e.target.closest && e.target.closest('[data-ig-file]');
    if (!input) return;
    if (input.files && input.files.length) addFiles(input.files);
    input.value = '';
  }

  function onInput(e) {
    const t = e.target;
    if (!inStudio(t)) return;
    if (t.matches('[data-stitch-x]')) { const it = activeImage(); if (it) { it.x = Math.round(Number(t.value) || 0); paint(); } return; }
    if (t.matches('[data-stitch-y]')) { const it = activeImage(); if (it) { it.y = Math.round(Number(t.value) || 0); paint(); } return; }
    if (t.matches('[data-ig-range]')) {
      const key = t.dataset.igRange, val = Number(t.value);
      const span = t.closest('.ig-range-row') && t.closest('.ig-range-row').querySelector('[data-out]');
      const setOut = (txt) => { if (span) span.textContent = txt; };
      if (key === 'bg-tolerance') { S.bg.tolerance = val; setOut(String(val)); const it = activeImage(); if (it) it._bgCache = null; paint(); }
      else if (key === 'bg-mask-size') { S.bg.maskSize = val; setOut(val + '%'); }
      else if (key === 'bg-ai-bias') { S.bg.aiBias = val; setOut((val > 0 ? '+' : '') + val); const it = activeImage(); if (it) it._bgCache = null; paint(); }
      else if (key === 'bg-feather') { S.bg.feather = val; setOut(val + ' px'); const it = activeImage(); if (it) it._bgCache = null; paint(); }
      else if (key === 'pad-blur') { S.pad.blur = val; setOut(val + ' px'); paint(); }
      else if (key === 'passport-gap') { S.passport.gap = val; setOut(val + ' px'); paint(); }
      else if (key === 'collage-padding') { S.collage.padding = val; setOut(val + ' px'); paint(); }
      else if (key === 'collage-gap') { S.collage.gap = val; setOut(val + ' px'); paint(); }
      else if (key === 'collage-radius') { S.collage.radius = val; setOut(val + ' px'); paint(); }
      else if (key === 'watermark-opacity') { S.watermark.opacity = val; setOut(Math.round(val * 100) + '%'); paint(); }
      else if (key === 'watermark-size') { S.watermark.size = val; setOut(val + '%'); paint(); }
      else if (key === 'mockup-pad') { S.mockup.pad = val; setOut(val + '%'); paint(); }
      else if (key === 'mockup-shadow') { S.mockup.shadow = val; setOut(val + '%'); paint(); }
      else if (key === 'idsheet-gap') { S.idsheet.gap = val; setOut(val + ' px'); paint(); }
      else if (key === 'idsheet-margin') { S.idsheet.margin = val; setOut(val + ' px'); paint(); }
      return;
    }
    if (t.matches('[data-crop-prop]')) {
      const it = activeImage(); if (!it) return;
      const prop = t.dataset.cropProp, c = { ...it.crop }, ratio = ratioVal(S.crop.ratio);
      if (prop === 'x') c.x = Math.max(0, Math.min(it.w, Number(t.value) || 0)) / it.w;
      else if (prop === 'y') c.y = Math.max(0, Math.min(it.h, Number(t.value) || 0)) / it.h;
      else if (prop === 'w') c.w = Math.max(1, Math.min(it.w, Number(t.value) || 1)) / it.w;
      else if (prop === 'h') c.h = Math.max(1, Math.min(it.h, Number(t.value) || 1)) / it.h;
      if (ratio && (prop === 'w' || prop === 'h')) {
        if (prop === 'w') c.h = Math.min(1 - c.y, (c.w * it.w / ratio) / it.h);
        else c.w = Math.min(1 - c.x, (c.h * it.h * ratio) / it.w);
      }
      c.x = Math.max(0, Math.min(1, c.x)); c.y = Math.max(0, Math.min(1, c.y));
      c.w = Math.max(0.02, c.w); c.h = Math.max(0.02, c.h);
      if (c.x + c.w > 1) c.w = 1 - c.x; if (c.y + c.h > 1) c.h = 1 - c.y;
      it.crop = c; syncCropOverlay(); return;
    }
    if (t.matches('[data-resize-prop]')) {
      const p = t.dataset.resizeProp, v = Number(t.value) || 0;
      if (p === 'percent') S.resize.percent = Math.max(1, Math.min(800, v));
      else if (p === 'dpi') S.resize.dpi = Math.max(36, Math.min(1200, v));
      else if (p === 'width') {
        S.resize.width = Math.max(0.1, v);
        S.resize.preset = 'custom';
        if (S.resize.lock) {
          const it = activeImage();
          if (it) {
            if (S.resize.unit === 'px') S.resize.height = Math.max(1, Math.round(S.resize.width * it.h / it.w));
            else S.resize.height = +(S.resize.width * it.h / it.w).toFixed(2);
            const hEl = $('[data-resize-prop="height"]'); if (hEl) hEl.value = S.resize.height;
          }
        }
      } else if (p === 'height') { S.resize.height = Math.max(0.1, v); S.resize.preset = 'custom'; }
      const it = activeImage();
      if (it) {
        const dims = resizeOutDims(it);
        const foot = $('.ig-opt-foot'); if (foot) foot.innerHTML = `Output: <b>${dims.w} × ${dims.h} px</b> · ${S.resize.dpi} dpi`;
      }
      paint(); return;
    }
    if (t.matches('[data-compress-prop]')) {
      S.compress.target = Math.max(1, Number(t.value) || 1);
      S.compress.result = null; S.compress.key = '';
      scheduleCompress(); return;
    }
    if (t.matches('[data-split-prop]')) {
      const p = t.dataset.splitProp;
      S.split[p] = Math.max(1, Math.min(10, Math.round(Number(t.value) || 1)));
      paint(); return;
    }
    if (t.matches('[data-collage-prop]')) {
      S.collage[t.dataset.collageProp] = Math.max(200, Math.min(4000, Number(t.value) || 1080));
      S.collage.preset = 'custom';
      paint(); return;
    }
    if (t.matches('[data-watermark-prop]')) {
      S.watermark.text = t.value || '';
      paint(); return;
    }
  }

  function onChange(e) {
    const t = e.target;
    if (!inStudio(t)) return;
    if (t.matches('[data-ig-select]')) {
      const key = t.dataset.igSelect, val = t.value;
      if (key === 'stitch-format') S.stitch.format = val;
      else if (key === 'stitch-quality') S.stitch.quality = Number(val);
      else if (key === 'crop-format') S.crop.format = val;
      else if (key === 'crop-quality') S.crop.quality = Number(val);
      else if (key === 'resize-preset') { setResizePreset(val); const it = activeImage(); if (it && val === 'custom') { S.resize.width = it.w; S.resize.height = it.h; } S.resize.preset = val; S.view.fit = true; render(); return; }
      else if (key === 'resize-unit') { const it = activeImage(); S.resize.unit = val; if (it) { if (val === 'percent') S.resize.percent = 100; else { const dims = resizeOutDims(it); const pxW = S.resize.width || it.w; /* fallback */ if (val === 'px') { S.resize.width = it.w; S.resize.height = it.h; } else if (val === 'cm') { S.resize.width = +(it.w * 2.54 / S.resize.dpi).toFixed(2); S.resize.height = +(it.h * 2.54 / S.resize.dpi).toFixed(2); } else { S.resize.width = +(it.w / S.resize.dpi).toFixed(2); S.resize.height = +(it.h / S.resize.dpi).toFixed(2); } } } S.resize.preset = 'custom'; render(); return; }
      else if (key === 'resize-format') S.resize.format = val;
      else if (key === 'resize-quality') S.resize.quality = Number(val);
      else if (key === 'compress-unit') { S.compress.unit = val; S.compress.result = null; S.compress.key = ''; scheduleCompress(); return; }
      else if (key === 'compress-format') { S.compress.format = val; S.compress.result = null; S.compress.key = ''; scheduleCompress(); return; }
      else if (key === 'pad-mode') { S.pad.mode = val; render(); return; }
      else if (key === 'pad-format') S.pad.format = val;
      else if (key === 'pad-quality') S.pad.quality = Number(val);
      else if (key === 'passport-sheet') { S.passport.sheet = val; paint(); return; }
      else if (key === 'passport-size') { S.passport.size = val; paint(); return; }
      else if (key === 'passport-format') S.passport.format = val;
      else if (key === 'passport-quality') S.passport.quality = Number(val);
      else if (key === 'split-format') S.split.format = val;
      else if (key === 'split-quality') S.split.quality = Number(val);
      else if (key === 'igsplit-size') { S.igsplit.size = Math.round(Number(val) || 1080); S.view.fit = true; paint(); return; }
      else if (key === 'igsplit-format') { S.igsplit.format = val; paint(); return; }
      else if (key === 'igsplit-quality') { S.igsplit.quality = Number(val); return; }
      else if (key === 'collage-fit') { S.collage.fit = val; paint(); return; }
      else if (key === 'collage-format') S.collage.format = val;
      else if (key === 'collage-quality') S.collage.quality = Number(val);
      else if (key === 'perspective-format') S.perspective.format = val;
      else if (key === 'perspective-quality') S.perspective.quality = Number(val);
      else if (key === 'mockup-device') { S.mockup.device = val; paint(); return; }
      else if (key === 'mockup-ratio') { S.mockup.ratio = val; S.view.fit = true; paint(); return; }
      else if (key === 'mockup-fit') { S.mockup.fit = val; paint(); return; }
      else if (key === 'mockup-bg') { S.mockup.bg = val; render(); return; }
      else if (key === 'idsheet-sheet') { S.idsheet.sheet = val; S.view.fit = true; paint(); return; }
      else if (key === 'idsheet-format') S.idsheet.format = val;
      else if (key === 'idsheet-quality') S.idsheet.quality = Number(val);
      else if (key === 'mockup-format') S.mockup.format = val;
      else if (key === 'mockup-quality') S.mockup.quality = Number(val);
      else if (key === 'convert-format') { S.convert.format = val; paint(); return; }
      else if (key === 'convert-quality') { S.convert.quality = Number(val); return; }
      else if (key === 'watermark-pos') { S.watermark.pos = val; paint(); return; }
      else if (key === 'watermark-format') S.watermark.format = val;
      else if (key === 'watermark-quality') S.watermark.quality = Number(val);
      else if (key === 'metadata-format') S.metadata.format = val;
      else if (key === 'metadata-quality') S.metadata.quality = Number(val);
      else if (key === 'bg-ai-quality') {
        S.bg.aiQuality = val === 'isnet_quint8' ? 'isnet_quint8' : 'isnet_fp16';
        const it = activeImage();
        if (it && S.bg.mode === 'ai') runAiBgRemoval(it, { force: true });
        return;
      }
      else if (key === 'bg-backdrop') { S.bg.backdrop = val === 'solid' ? 'solid' : 'transparent'; const it = activeImage(); if (it) it._bgCache = null; render(); return; }
      return;
    }
    if (t.matches('[data-ig-color]')) {
      const key = t.dataset.igColor, val = t.value || '#ffffff';
      if (key === 'bg-color') { S.bg.color = val; S.bg.auto = false; S.bg.pick = false; const it = activeImage(); if (it) { it.bgColor = val; it._bgCache = null; } const swatch = t.closest('.ig-color-wrap')?.querySelector('.ig-color-swatch'); if (swatch) swatch.style.background = val; paint(); }
      else if (key === 'bg-backdrop-color') { S.bg.backdropColor = val; const it = activeImage(); if (it) it._bgCache = null; paint(); }
      else if (key === 'pad-color') { S.pad.color = val; paint(); }
      else if (key === 'passport-bg') { S.passport.bg = val; paint(); }
      else if (key === 'collage-bg') { S.collage.bg = val; paint(); }
      else if (key === 'watermark-color') { S.watermark.color = val; paint(); }
      else if (key === 'mockup-c1') { S.mockup.color1 = val; paint(); }
      else if (key === 'mockup-c2') { S.mockup.color2 = val; paint(); }
      else if (key === 'idsheet-bg') { S.idsheet.bg = val; paint(); }
      return;
    }
    if (t.matches('[data-ig-check]')) {
      const key = t.dataset.igCheck, on = !!t.checked;
      if (key === 'bg-edge') { S.bg.edge = on; const it = activeImage(); if (it) it._bgCache = null; paint(); }
      else if (key === 'bg-defringe') { S.bg.defringe = on; const it = activeImage(); if (it) it._bgCache = null; paint(); }
      else if (key === 'bg-trim') { S.bg.trim = on; const it = activeImage(); if (it) it._bgCache = null; paint(); }
      else if (key === 'bg-mask-erase') { S.bg.maskErase = on; }
      else if (key === 'resize-lock') { S.resize.lock = on; render(); }
      else if (key === 'passport-guides') { S.passport.guides = on; paint(); }
      else if (key === 'idsheet-guides') { S.idsheet.guides = on; paint(); }
      else if (key === 'idsheet-labels') { S.idsheet.labels = on; paint(); }
      else if (key === 'watermark-date') { S.watermark.date = on; paint(); }
      else if (key === 'watermark-name') { S.watermark.name = on; paint(); }
      return;
    }
    if (t.matches('[data-crop-prop]') || t.matches('[data-resize-prop]') || t.matches('[data-split-prop]') || t.matches('[data-collage-prop]') || t.matches('[data-watermark-prop]')) onInput(e);
  }

  /* ---------------- pointer: pan, wheel, tools ---------------- */
  function pagePoint(layer, e) {
    const r = layer.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))), y: Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height))) };
  }
  function canvasPoint(canvas, e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / Math.max(1, r.width), y: (e.clientY - r.top) / Math.max(1, r.height) };
  }

  function onPointerDown(e) {
    if (!inStudio(e.target)) return;
    const viewport = e.target.closest('.ig-viewport');
    if (viewport && (S.space || e.button === 1)) {
      panDrag = { x: e.clientX, y: e.clientY, px: S.view.panX, py: S.view.panY };
      S.view.fit = false;
      try { viewport.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      applyView();
      e.preventDefault();
      return;
    }
    if (!S.images.length) return;
    const layer = $('.ig-view-layer', page);
    const it = activeImage();
    const target = e.target;

    // perspective handles
    const ph = target.closest && target.closest('[data-persp-handle]');
    if (S.tool === 'perspective' && ph && it && layer) {
      drag = { type: 'persp', index: Number(ph.dataset.perspHandle) || 0, layer };
      try { ph.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      e.preventDefault();
      return;
    }
    // crop box / handles / new crop
    if (S.tool === 'crop' && it && layer && (target.closest('.ig-crop-box') || target.matches('.ig-canvas'))) {
      const pt = pagePoint(layer, e);
      const handle = target.closest('[data-crop-handle]');
      const inBox = target.closest('.ig-crop-box');
      const c = { ...it.crop };
      if (handle) drag = { type: 'crop', mode: 'handle', handle: handle.dataset.cropHandle, startCrop: c, startPt: pt, layer, moved: false };
      else if (inBox) drag = { type: 'crop', mode: 'move', startCrop: c, startPt: pt, layer, moved: false };
      else { drag = { type: 'crop', mode: 'new', startCrop: c, startPt: pt, layer, moved: false }; it.crop = { x: pt.x, y: pt.y, w: 0.02, h: 0.02 }; syncCropOverlay(); }
      try { layer.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      e.preventDefault();
      return;
    }
    // background colour pick
    if (S.tool === 'bg' && S.bg.pick && target.matches('.ig-canvas') && it) {
      const pt = canvasPoint(target, e);
      sampleBgAt(it, pt.x, pt.y);
      paint(); render();
      return;
    }
    // direct mask brush for the background remover
    if (S.tool === 'bg' && S.bg.mode === 'mask' && target.matches('.ig-canvas') && it) {
      const pt = canvasPoint(target, e);
      paintMaskAt(it, pt.x, pt.y, null);
      drag = { type: 'mask', canvas: target, last: pt, moved: true };
      try { target.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      e.preventDefault();
      paintSoon();
      return;
    }
    // Instagram split: drag a photo inside its 1:1 tile
    if (S.tool === 'igsplit' && target.matches('.ig-canvas') && S.images.length) {
      const pt = canvasPoint(target, e);
      const n = S.images.length;
      const idx = Math.max(0, Math.min(n - 1, Math.floor(pt.x * n)));
      const picked = S.images[idx];
      S.selected = idx;
      drag = { type: 'igpan', index: idx, start: { x: pt.x, y: pt.y }, orig: { ...igPanOf(picked) }, canvas: target, moved: false };
      try { target.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      e.preventDefault();
      paint();
      return;
    }
    // stitch drag a photo
    if (S.tool === 'stitch' && target.matches('.ig-canvas') && S.images.length) {
      const pt = canvasPoint(target, e);
      const view = S._stitchView;
      if (!view) return;
      const b = view.b;
      const wx = b.minX + pt.x * b.w, wy = b.minY + pt.y * b.h;
      let hit = -1;
      for (let i = S.images.length - 1; i >= 0; i--) {
        const im = S.images[i];
        if (wx >= (im.x || 0) && wx <= (im.x || 0) + im.w && wy >= (im.y || 0) && wy <= (im.y || 0) + im.h) { hit = i; break; }
      }
      if (hit < 0) return;
      if (S.selected !== hit) {
        S.selected = hit;
        // update filmstrip without wiping the canvas layout
        $$('.ig-film-cell').forEach((cell, i) => cell.classList.toggle('on', i === hit));
        render();
        return;
      }
      const img = S.images[hit];
      drag = { type: 'stitch', view, start: { x: wx, y: wy }, orig: { x: img.x || 0, y: img.y || 0 }, index: hit, moved: false };
      try { target.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      e.preventDefault();
    }
  }

  function onPointerMove(e) {
    if (panDrag) {
      S.view.panX = panDrag.px + (e.clientX - panDrag.x);
      S.view.panY = panDrag.py + (e.clientY - panDrag.y);
      S.view.fit = false;
      applyView();
      return;
    }
    if (!drag) return;
    if (drag.type === 'mask') {
      const itMask = activeImage(), canvas = $('.ig-canvas');
      if (!itMask || !canvas) return;
      const pt = canvasPoint(canvas, e);
      paintMaskAt(itMask, pt.x, pt.y, drag.last || pt);
      drag.last = pt; drag.moved = true;
      paintSoon();
      return;
    }
    if (drag.type === 'igpan') {
      const item = S.images[drag.index]; if (!item) return;
      const pt = canvasPoint(drag.canvas, e);
      const n = S.images.length;
      const sc = Math.max(1 / item.w, 1 / item.h);
      const overX = Math.max(0, item.w * sc - 1);
      const overY = Math.max(0, item.h * sc - 1);
      const dx = (pt.x - drag.start.x) * n, dy = (pt.y - drag.start.y);
      const pan = igPanOf(item);
      pan.x = overX > 0.0001 ? Math.max(0, Math.min(1, drag.orig.x - dx / overX)) : 0.5;
      pan.y = overY > 0.0001 ? Math.max(0, Math.min(1, drag.orig.y - dy / overY)) : 0.5;
      drag.moved = true;
      paint();
      return;
    }
    if (drag.type === 'stitch') {
      const canvas = $('.ig-canvas'), it = S.images[drag.index];
      if (!canvas || !it) return;
      const r = canvas.getBoundingClientRect();
      const nx = (e.clientX - r.left) / Math.max(1, r.width), ny = (e.clientY - r.top) / Math.max(1, r.height);
      const b = drag.view.b;
      const wx = b.minX + nx * b.w, wy = b.minY + ny * b.h;
      it.x = Math.round(drag.orig.x + (wx - drag.start.x));
      it.y = Math.round(drag.orig.y + (wy - drag.start.y));
      drag.moved = true;
      paint();
      const xEl = $('[data-stitch-x]'), yEl = $('[data-stitch-y]');
      if (xEl && document.activeElement !== xEl) xEl.value = it.x;
      if (yEl && document.activeElement !== yEl) yEl.value = it.y;
      return;
    }
    if (drag.type === 'crop') {
      const it = activeImage(); if (!it) return;
      const pt = pagePoint(drag.layer, e);
      const c = drag.startCrop, ratio = ratioVal(S.crop.ratio);
      let next;
      if (drag.mode === 'move') {
        next = { x: Math.max(0, Math.min(1 - c.w, c.x + (pt.x - drag.startPt.x))), y: Math.max(0, Math.min(1 - c.h, c.y + (pt.y - drag.startPt.y))), w: c.w, h: c.h };
      } else if (drag.mode === 'new') {
        const x = Math.min(drag.startPt.x, pt.x), y = Math.min(drag.startPt.y, pt.y);
        const w = Math.max(0.02, Math.abs(pt.x - drag.startPt.x)), h = Math.max(0.02, Math.abs(pt.y - drag.startPt.y));
        next = { x, y, w, h };
        if (ratio) next = fitRatioRect(next, ratio, x, y, it.w, it.h);
        next = clampCrop(next);
      } else {
        const oppX = drag.handle.includes('w') ? c.x + c.w : c.x;
        const oppY = drag.handle.includes('n') ? c.y + c.h : c.y;
        const x = drag.handle.includes('w') ? pt.x : oppX;
        const y = drag.handle.includes('n') ? pt.y : oppY;
        let rect = { x: Math.min(x, oppX), y: Math.min(y, oppY), w: Math.max(0.02, Math.abs(oppX - x)), h: Math.max(0.02, Math.abs(oppY - y)) };
        if (ratio) rect = fitRatioRect(rect, ratio, oppX, oppY, it.w, it.h);
        else rect = clampCrop(rect);
        next = rect;
      }
      it.crop = clampCrop(next);
      drag.moved = true;
      syncCropOverlay();
      return;
    }
    if (drag.type === 'persp') {
      const it = activeImage(); if (!it) return;
      const pt = pagePoint(drag.layer, e);
      it.persp[drag.index] = { x: pt.x, y: pt.y };
      paintPerspectiveOverlay(it);
      drag.moved = true;
    }
  }

  function onPointerUp() {
    if (panDrag) { panDrag = null; applyView(); return; }
    if (!drag) return;
    const was = drag; drag = null;
    if (was.type === 'stitch' && was.moved) render();
    else if (was.type === 'crop' && was.moved) render();
    else if (was.type === 'igpan') { if (was.moved) render(); else paint(); }
    else if (was.type === 'mask') render();
  }

  function onWheel(e) {
    const vp = e.target.closest && e.target.closest('.ig-viewport');
    if (!vp) return;
    e.preventDefault();
    const r = vp.getBoundingClientRect();
    const factor = Math.exp(-e.deltaY * 0.0016);
    zoomAt(e.clientX - r.left, e.clientY - r.top, S.view.zoom * factor);
  }
  function onKeyDown(e) {
    if (e.code !== 'Space' && e.key !== ' ') return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) return;
    if (!document.querySelector('.ig-page')) return;
    if (!S.space) { S.space = true; document.body.classList.add('ig-space'); }
    e.preventDefault();
  }
  function onKeyUp(e) {
    if (e.code !== 'Space' && e.key !== ' ') return;
    if (S.space) { S.space = false; document.body.classList.remove('ig-space'); }
  }

  function onDragOver(e) {
    const zone = e.target.closest && e.target.closest('[data-ig-drop]');
    if (!zone) return;
    e.preventDefault();
    zone.classList.add('over');
  }
  function onDragLeave(e) {
    const zone = e.target.closest && e.target.closest('[data-ig-drop]');
    if (zone) zone.classList.remove('over');
  }
  function onDrop(e) {
    const zone = e.target.closest && e.target.closest('[data-ig-drop]');
    if (!zone) return;
    e.preventDefault();
    zone.classList.remove('over');
    const files = e.dataTransfer && e.dataTransfer.files;
    if (files && files.length) addFiles(files);
  }
  function onPaste(e) {
    if (!$('.ig-page')) return;
    const files = e.clipboardData && e.clipboardData.files;
    if (!files || !files.length) return;
    const imgs = Array.from(files).filter((f) => /^image\//.test(f.type || ''));
    if (imgs.length) { e.preventDefault(); addFiles(imgs); }
  }
  function onResize() {
    if (!$('.ig-page')) return;
    if (S.view.fit) fitView(); else applyView();
    const it = activeImage();
    if (it && S.tool === 'perspective') paintPerspectiveOverlay(it);
  }

  /* ---------------- route API ---------------- */
  function mount(route, app) {
    const toolId = route.sub && TOOLS[route.sub] ? route.sub : 'stitch';
    if (S.tool !== toolId || !$('.ig-page')) {
      if (!S.images.length) initCrops();
    }
    S.tool = toolId;
    if (route.sub && !TOOLS[route.sub]) { location.replace('#/imagestudio/stitch'); return; }
    if (!route.sub) { location.replace('#/imagestudio/stitch'); return; }
    if (toolId === 'stitch' && S.images.length >= 2 && !S.stitch.auto) prepareStitch();
    if (toolId === 'bg') {
      const it = activeImage();
      if (it) {
        if (it.bgColor) { S.bg.color = it.bgColor; S.bg.auto = false; } else S.bg.auto = true;
        if (S.bg.mode === 'ai' && !it._aiMask && !it._aiAttempted) setTimeout(() => runAiBgRemoval(it), 30);
      }
    }
    if (toolId === 'crop') initCrops();
    document.body.dataset.view = 'imagestudio';
    render();
    if (pendingFiles && pendingFiles.length) { const files = pendingFiles; pendingFiles = null; addFiles(files); }
    window.scrollTo(0, 0);
  }
  function handles(view) { return view === 'imagestudio'; }
  function openFiles(files, tool) {
    pendingFiles = Array.from(files || []);
    const id = TOOLS[tool] ? tool : 'stitch';
    const hash = '#/imagestudio/' + id;
    if (location.hash === hash) mount({ view: 'imagestudio', sub: id }, $('#app'));
    else location.hash = hash;
  }

  function boot() {
    if (booted) return;
    booted = true;
    document.addEventListener('click', onClick);
    document.addEventListener('submit', onPromptSubmit);
    window.addEventListener('qd:ai-model-selected', onAiModelSelected);
    document.addEventListener('change', onFileChange);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerUp);
    document.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('dragleave', onDragLeave);
    document.addEventListener('drop', onDrop);
    document.addEventListener('paste', onPaste);
    window.addEventListener('resize', onResize);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  function getAiContext() {
    const it = activeImage();
    const info = it ? { file: it.name, width: it.w, height: it.h, type: it.fileType || 'image', heic: !!it.heic } : null;
    return {
      image: info,
      tool: S.tool,
      presets: { resize: Object.entries(RESIZE_PRESETS).map(([id, p]) => ({ id, label: p.label, width: p.w, height: p.h, dpi: p.dpi })), compressTargets: [50, 100, 200, 500, 1024, 2048], devices: Object.values(MOCKUP_DEVICES).map((d) => d.label) },
    };
  }
  function applyAiAdvice(text, requirement) {
    const raw = String(text || '') + ' ' + String(requirement || '');
    const lower = raw.toLowerCase();
    const applied = [];
    let dims = null;
    let m = raw.match(/(\d+(?:\.\d+)?)\s*[×x]\s*(\d+(?:\.\d+)?)\s*(mm|cm|px|in)\b/i) || String(requirement || '').match(/(\d+(?:\.\d+)?)\s*[×x]\s*(\d+(?:\.\d+)?)\s*(mm|cm|px|in)\b/i);
    if (m) {
      const w = Number(m[1]), h = Number(m[2]), unit = m[3].toLowerCase();
      if (unit === 'mm' && Math.abs(w - 35) < 1 && Math.abs(h - 45) < 1) { setResizePreset('p35x45'); dims = '35 × 45 mm · 300 dpi'; }
      else if (unit === 'mm' && Math.abs(w - 50) < 1 && Math.abs(h - 70) < 1) { setResizePreset('p50x70'); dims = '50 × 70 mm · 300 dpi'; }
      else {
        S.resize.preset = 'custom'; S.resize.lock = false; S.resize.unit = unit === 'mm' ? 'cm' : unit;
        S.resize.width = unit === 'mm' ? +(w / 10).toFixed(2) : w;
        S.resize.height = unit === 'mm' ? +(h / 10).toFixed(2) : h;
        if (unit === 'mm' || unit === 'cm' || unit === 'in') S.resize.dpi = 300;
        dims = `${w} × ${h} ${unit}` + ((unit === 'mm' || unit === 'cm' || unit === 'in') ? ' · 300 dpi' : '');
      }
    } else if (/35\s*[×x]\s*45/.test(lower)) { setResizePreset('p35x45'); dims = '35 × 45 mm · 300 dpi'; }
    if (dims) applied.push(`Resize ${dims}`);
    const tm = raw.match(/(?:target\s*:?\s*|under\s+|below\s+|<\s*)(\d+(?:\.\d+)?)\s*(KB|MB)\b/i) || String(requirement || '').match(/(\d+(?:\.\d+)?)\s*(KB|MB)\b/i);
    if (tm) {
      const val = Number(tm[1]), unit = tm[2].toUpperCase();
      if (val > 0) {
        S.compress.target = unit === 'MB' ? val : Math.round(val);
        S.compress.unit = unit;
        if (/jpg|jpeg/.test(lower)) S.compress.format = 'jpg';
        if (/png only/.test(lower)) S.compress.format = 'png';
        S.compress.result = null; S.compress.key = '';
        applied.push(`Compress to ${val} ${unit} · ${String(S.compress.format).toUpperCase()}`);
      }
    }
    if (dims && !applied.some((x) => x.startsWith('Compress'))) { setTool('resize'); return 'Applied in Image studio: ' + applied.join(' + ') + '.'; }
    if (applied.some((x) => x.startsWith('Compress'))) { setTool('compress'); return 'Applied in Image studio: ' + applied.join(' + ') + '.'; }
    if (dims) { setTool('resize'); return 'Applied in Image studio: ' + applied.join(' + ') + '.'; }
    return '';
  }

  return { handles, mount, openFiles, TOOLS, getAiContext, applyAiAdvice };
})();

if (typeof window !== 'undefined') window.ImageStudioUI = ImageStudioUI;
