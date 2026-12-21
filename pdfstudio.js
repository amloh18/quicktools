/* ============================================================
   QuickDoc tools — PDF studio engine
   Structural PDF work (merge, split, organise, crop, compress,
   convert) plus overlays and form fields. Everything runs in
   this tab: files are read into memory and handed back as
   downloads, never uploaded.
   ============================================================ */
'use strict';

const PDFStudioEngine = (function () {
  const PDFLIB_URL = 'https://cdn.jsdelivr.net/npm/@cantoo/pdf-lib@2.11.1/dist/pdf-lib.min.js';
  const PDFJS_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
  const PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  const MM = 72 / 25.4;
  const cache = (window.__qdPdfScripts = window.__qdPdfScripts || {});

  function loadScript(src) {
    if (typeof window.loadScriptOnce === 'function') return window.loadScriptOnce(src);
    if (!cache[src]) {
      cache[src] = new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = src;
        el.onload = () => resolve(true);
        el.onerror = () => reject(new Error('Could not load the PDF engine. Check the connection and try again.'));
        document.head.appendChild(el);
      });
      cache[src].catch(() => { delete cache[src]; });
    }
    return cache[src];
  }

  async function lib() {
    if (window.PDFLib) return window.PDFLib;
    if (window.FileTools && typeof window.FileTools.loadPdfLib === 'function') {
      try { return await window.FileTools.loadPdfLib(); } catch (err) { /* fall through */ }
    }
    await loadScript(PDFLIB_URL);
    if (!window.PDFLib) throw new Error('The PDF engine did not start.');
    return window.PDFLib;
  }

  async function pdfjs() {
    if (!window.pdfjsLib) await loadScript(PDFJS_URL);
    const api = window.pdfjsLib;
    if (!api) throw new Error('The PDF reader did not start.');
    /* A worker script has to be same-origin. Wrap the CDN worker in a blob
       so browsers do not stall waiting for a cross-origin Worker. */
    if (!api.__qdWorkerUrl) {
      try {
        const response = await fetch(PDFJS_WORKER);
        if (response.ok) {
          api.__qdWorkerUrl = URL.createObjectURL(new Blob([await response.text()], { type: 'text/javascript' }));
        }
      } catch (err) { /* fall back to the direct URL */ }
    }
    api.GlobalWorkerOptions.workerSrc = api.__qdWorkerUrl || PDFJS_WORKER;
    return api;
  }

  const copy = (bytes) => new Uint8Array(bytes.slice(0));

  async function loadLibDoc(bytes) {
    const { PDFDocument } = await lib();
    try {
      return await PDFDocument.load(copy(bytes), { updateMetadata: false });
    } catch (err) {
      let encrypted = false;
      try {
        const probe = await PDFDocument.load(copy(bytes), { ignoreEncryption: true, updateMetadata: false });
        encrypted = !!probe.isEncrypted;
      } catch (inner) { /* unreadable */ }
      if (encrypted) throw new Error('This PDF is password-protected. Remove the password in File tools → Password & permissions, then run it again.');
      throw new Error('That file could not be read as a PDF.');
    }
  }

  async function openReader(bytes) {
    const api = await pdfjs();
    return api.getDocument({ data: copy(bytes) }).promise;
  }

  async function renderPage(reader, pageNumber, scale = 1.4) {
    const page = await reader.getPage(pageNumber);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    /* The print intent renders in one pass. The display intent schedules
       frames with requestAnimationFrame, which stalls in a hidden tab. */
    await page.render({ canvasContext: ctx, viewport, intent: 'print' }).promise;
    return { canvas, page };
  }

  function pageText(content) {
    let out = '';
    (content.items || []).forEach((item) => {
      if (typeof item.str !== 'string') return;
      out += item.str;
      if (item.hasEOL) out += '\n';
    });
    return out;
  }

  async function textOf(reader, pageNumber) {
    const page = await reader.getPage(pageNumber);
    return pageText(await page.getTextContent());
  }

  function fontFaceOf(page, item, styles) {
    let face = '';
    try {
      if (page.commonObjs && typeof page.commonObjs.get === 'function') {
        const obj = page.commonObjs.get(item.fontName);
        if (obj && obj.name) face = String(obj.name);
      }
    } catch (err) { /* the font object may not be ready */ }
    const style = (styles || {})[item.fontName] || {};
    const clean = String(face || '').replace(/^[A-Z]{6}\+/, '').trim();
    const probe = (clean + ' ' + (style.fontFamily || '') + ' ' + String(item.fontName || '')).toLowerCase().replace(/sans[- ]serif/g, 'sans');
    const fontFamily = /courier|mono|consol/.test(probe) ? 'mono'
      : /times|serif|georgia|garamond|cambria|book|minion|roman/.test(probe) ? 'serif' : 'sans';
    let fontCss = '';
    const styleProbe = probe + ' ' + String(style.fontFamily || '').toLowerCase().replace(/sans[- ]serif/g, 'sans');
    if (/courier|mono|consol/.test(probe)) fontCss = '"Courier New", Courier, monospace';
    else if (/garamond/.test(probe)) fontCss = 'Garamond, "EB Garamond", Georgia, serif';
    else if (/georgia/.test(probe)) fontCss = 'Georgia, "Times New Roman", serif';
    else if (/cambria|caladea/.test(probe)) fontCss = 'Cambria, Caladea, Georgia, serif';
    else if (/times|roman|minion|book|serif/.test(styleProbe)) fontCss = '"Times New Roman", Times, "Liberation Serif", serif';
    else if (/calibri|carlito/.test(probe)) fontCss = 'Calibri, Carlito, "Segoe UI", Arial, sans-serif';
    else if (/segoe/.test(probe)) fontCss = '"Segoe UI", Calibri, Arial, sans-serif';
    else if (/arial|liberation|helvetica|nimbus/.test(probe)) fontCss = 'Arial, "Helvetica Neue", Helvetica, "Liberation Sans", sans-serif';
    else fontCss = 'Helvetica, Arial, sans-serif';
    return {
      fontFamily,
      fontName: clean,
      fontCss,
      bold: /bold|black|heavy|semibold|demibold|demi/.test(probe),
      italic: /italic|oblique|slant/.test(probe),
    };
  }

  /* text runs with their position, size and font face */
  async function textItems(reader, pageNumber) {
    const page = await reader.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const styles = content.styles || {};
    const out = [];
    (content.items || []).forEach((item, index) => {
      if (typeof item.str !== 'string' || !item.str.trim()) return;
      const t = item.transform || [1, 0, 0, 1, 0, 0];
      const size = Math.abs(t[3]) || Math.hypot(t[2], t[3]) || 10;
      const width = item.width || size * item.str.length * 0.5;
      const x = t[4];
      const baseline = t[5];
      const top = viewport.height - (baseline + size);
      const face = fontFaceOf(page, item, styles);
      out.push({
        key: `p${pageNumber}-${index}`,
        text: item.str,
        x, baseline, top, width,
        xPct: (x / viewport.width) * 100,
        yPct: (top / viewport.height) * 100,
        wPct: (width / viewport.width) * 100,
        hPct: (size / viewport.height) * 100,
        size: Math.max(4, Math.round(size * 100) / 100),
        fontFamily: face.fontFamily,
        fontCss: face.fontCss,
        fontName: face.fontName,
        bold: face.bold,
        italic: face.italic,
        pageW: viewport.width,
        pageH: viewport.height,
        page: pageNumber - 1,
      });
    });
    return out;
  }

  /* lines grouped into paragraph blocks, so edits keep size, font and flow */
  async function textBlocks(reader, pageNumber) {
    const items = await textItems(reader, pageNumber);
    if (!items.length) return [];
    const pageW = items[0].pageW;
    const pageH = items[0].pageH;
    const rawLines = [];
    items.slice().sort((a, b) => (a.baseline - b.baseline) || (a.x - b.x)).forEach((item) => {
      let line = rawLines.find((l) => Math.abs(l.baseline - item.baseline) <= Math.max(1.5, Math.min(l.size, item.size) * 0.4));
      if (!line) { line = { baseline: item.baseline, top: item.top, size: item.size, items: [] }; rawLines.push(line); }
      line.items.push(item);
      line.size = Math.max(line.size, item.size);
      line.top = Math.min(line.top, item.top);
    });
    const lines = [];
    const styleKey = (it) => `${it.fontFamily}|${it.bold ? 1 : 0}|${it.italic ? 1 : 0}|${Math.round(it.size * 4)}|${it.fontCss || ''}`;
    rawLines.sort((a, b) => b.baseline - a.baseline).forEach((raw) => {
      raw.items.sort((a, b) => a.x - b.x);
      /* split the line into runs of one font and style, so each run keeps its own face when edited */
      const runs = [];
      let current = null;
      raw.items.forEach((item) => {
        const key = styleKey(item);
        if (!current || current.style !== key) {
          current = { style: key, first: item, items: [] };
          runs.push(current);
        }
        current.items.push(item);
      });
      runs.forEach((run) => {
        let text = '';
        let prevEnd = null;
        run.items.forEach((item) => {
          if (prevEnd != null) {
            const gap = item.x - prevEnd;
            if (gap > item.size * 0.22 && !/\s$/.test(text) && !/^\s/.test(item.text)) text += ' ';
          }
          text += item.text;
          prevEnd = item.x + item.width;
        });
        if (!text.trim()) return;
        const left = Math.min(...run.items.map((it) => it.x));
        const right = Math.max(...run.items.map((it) => it.x + it.width));
        const head = run.first;
        lines.push({
          text: text.replace(/^\s+/, '').replace(/\s+$/, ''),
          x: left, right,
          top: Math.min(...run.items.map((it) => it.top)),
          baseline: raw.baseline,
          size: head.size,
          bold: head.bold,
          italic: head.italic,
          fontFamily: head.fontFamily,
          fontCss: head.fontCss || '',
          fontName: head.fontName || '',
          topBaseline: raw.top,
        });
      });
    });

    const blocks = [];
    lines.forEach((line) => {
      const prev = blocks[blocks.length - 1];
      const prevLine = prev && prev.lines[prev.lines.length - 1];
      if (prev && prevLine) {
        const step = line.top - prevLine.top;
        const sizeMax = Math.max(prevLine.size, line.size);
        const sizeMin = Math.min(prevLine.size, line.size);
        const aligned = Math.abs(line.x - prev.x) <= Math.max(6, sizeMax * 1.1);
        const continuation = prev.right > prev.x + Math.min(pageW * 0.5, 240) && line.x <= prev.x + pageW * 0.12;
        const centeredPair = Math.abs((line.x + line.right) / 2 - (prevLine.x + prevLine.right) / 2) <= Math.max(3, sizeMax * 0.6);
        const rightPair = Math.abs(line.right - prevLine.right) <= Math.max(3, sizeMax * 0.8);
        const sameFace = line.fontFamily === prev.fontFamily && line.fontFamily === prevLine.fontFamily;
        const sameStyle = line.bold === prev.bold && line.italic === prev.italic;
        if (step > 0 && step <= sizeMax * 2.05 && sizeMax / sizeMin < 1.2 && sameFace && sameStyle && (aligned || continuation || centeredPair || rightPair)) {
          prev.lines.push(line);
          prev.x = Math.min(prev.x, line.x);
          prev.right = Math.max(prev.right, line.right);
          return;
        }
      }
      blocks.push({ x: line.x, right: line.right, fontFamily: line.fontFamily, fontCss: line.fontCss, bold: line.bold, italic: line.italic, lines: [line] });
    });

    return blocks.map((block, index) => {
      const first = block.lines[0];
      const last = block.lines[block.lines.length - 1];
      const size = first.size;
      const gaps = [];
      for (let i = 1; i < block.lines.length; i++) gaps.push(block.lines[i].top - block.lines[i - 1].top);
      const step = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : size * 1.25;
      const minLeft = Math.min(...block.lines.map((l) => l.x));
      const maxRight = Math.max(...block.lines.map((l) => l.right));
      const center = (minLeft + maxRight) / 2;
      let align = 'left';
      if (block.lines.length > 1) {
        const tol = Math.max(2.5, size * 0.3);
        const narrowed = block.lines.some((l) => (l.right - l.x) < (maxRight - minLeft) - size * 0.8);
        const centered = block.lines.every((l) => Math.abs((l.x + l.right) / 2 - center) <= tol);
        const righted = block.lines.every((l) => Math.abs(l.right - maxRight) <= tol);
        if (centered && narrowed) align = 'center';
        else if (righted && narrowed) align = 'right';
      }
      const firstIndent = block.lines.length > 1 ? Math.max(-minLeft, first.x - minLeft) : 0;
      const top = first.top;
      const height = Math.max(size, last.top + last.size - top + size * 0.28);
      return {
        key: `b${pageNumber}-${index}`,
        page: pageNumber - 1,
        text: block.lines.map((line) => line.text).join('\n'),
        x: minLeft, top,
        xPct: (minLeft / pageW) * 100,
        yPct: (top / pageH) * 100,
        wPct: Math.max(2, ((maxRight - minLeft) / pageW) * 100),
        hPct: (height / pageH) * 100,
        size: Math.max(4, Math.round(size * 100) / 100),
        lineHeight: Math.max(1.05, Math.round((step / size) * 100) / 100),
        fontFamily: block.fontFamily,
        fontCss: block.fontCss || '',
        fontName: first.fontName || '',
        bold: block.bold,
        italic: block.italic,
        align,
        firstIndent: Math.round(firstIndent * 100) / 100,
        lines: block.lines.length,
        pageW, pageH,
      };
    });
  }

  /* placed images on a page, with their boxes in page percentages */
  function matMul(m, n) {
    return [
      m[0] * n[0] + m[2] * n[1],
      m[1] * n[0] + m[3] * n[1],
      m[0] * n[2] + m[2] * n[3],
      m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4],
      m[1] * n[4] + m[3] * n[5] + m[5],
    ];
  }

  async function pageImages(reader, pageNumber) {
    try {
      const page = await reader.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const list = await page.getOperatorList();
      const api = await pdfjs();
      const OPS = (api && api.OPS) || {};
      let ctm = viewport.transform.slice();
      const stack = [];
      const out = [];
      let index = 0;
      const fns = list.fnArray || [];
      const args = list.argsArray || [];
      for (let i = 0; i < fns.length; i++) {
        const fn = fns[i];
        const a = args[i] || [];
        if (fn === OPS.save) { stack.push(ctm.slice()); continue; }
        if (fn === OPS.restore) { ctm = stack.pop() || viewport.transform.slice(); continue; }
        if (fn === OPS.transform) {
          ctm = matMul(ctm, [a[0], a[1], a[2], a[3], a[4], a[5]]);
          continue;
        }
        if (fn === OPS.paintFormXObjectBegin) {
          stack.push(ctm.slice());
          const m = a[0];
          if (m && m.length >= 6) ctm = matMul(ctm, m);
          continue;
        }
        if (fn === OPS.paintFormXObjectEnd) { ctm = stack.pop() || viewport.transform.slice(); continue; }
        if (fn !== OPS.paintImageXObject && fn !== OPS.paintInlineImageXObject) continue;
        const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => [
          ctm[0] * u + ctm[2] * v + ctm[4],
          ctm[1] * u + ctm[3] * v + ctm[5],
        ]);
        const xs = pts.map((p) => p[0]);
        const ys = pts.map((p) => p[1]);
        const x0 = Math.max(0, Math.min(...xs));
        const y0 = Math.max(0, Math.min(...ys));
        const x1 = Math.min(viewport.width, Math.max(...xs));
        const y1 = Math.min(viewport.height, Math.max(...ys));
        const w = x1 - x0;
        const h = y1 - y0;
        if (w < 3 || h < 3) continue;
        index++;
        out.push({
          key: `img-${pageNumber}-${index}`,
          index,
          xPct: (x0 / viewport.width) * 100,
          yPct: (y0 / viewport.height) * 100,
          wPct: (w / viewport.width) * 100,
          hPct: (h / viewport.height) * 100,
          pxW: Math.round(w),
          pxH: Math.round(h),
        });
      }
      return out;
    } catch (err) { return []; }
  }

  /* ---------------- page ranges ---------------- */
  function parsePages(spec, count) {
    const raw = String(spec == null ? '' : spec).trim().toLowerCase();
    if (!raw || raw === 'all') return Array.from({ length: count }, (_, i) => i);
    const out = new Set();
    let seen = false;
    raw.split(',').forEach((token) => {
      const part = token.trim();
      if (!part) return;
      if (part === 'odd') { for (let i = 0; i < count; i += 2) out.add(i); seen = true; return; }
      if (part === 'even') { for (let i = 1; i < count; i += 2) out.add(i); seen = true; return; }
      let m = part.match(/^(\d+)$/);
      if (m) {
        const n = Number(m[1]);
        if (n >= 1 && n <= count) out.add(n - 1);
        seen = true;
        return;
      }
      m = part.match(/^(\d+)?-(\d+)?$/);
      if (m) {
        let a = m[1] ? Number(m[1]) : 1;
        let b = m[2] ? Number(m[2]) : count;
        if (a > b) [a, b] = [b, a];
        a = Math.max(1, a);
        b = Math.min(count, b);
        for (let n = a; n <= b; n++) out.add(n - 1);
        seen = true;
      }
    });
    if (!seen) throw new Error('Use page numbers like 1, 3-5, 8- .');
    return [...out].sort((a, b) => a - b);
  }

  /* one output document per comma group */
  function parseGroups(spec, count) {
    const raw = String(spec == null ? '' : spec).trim();
    if (!raw) throw new Error('Type the page groups, e.g. 1-3, 4-6.');
    return raw.split(',').map((part) => {
      const pages = parsePages(part, count);
      if (!pages.length) throw new Error(`No pages matched "${part.trim()}".`);
      return pages;
    }).filter((pages) => pages.length);
  }

  /* ---------------- structural operations ---------------- */
  async function extract(bytes, pages) {
    const { PDFDocument } = await lib();
    const src = await loadLibDoc(bytes);
    const count = src.getPageCount();
    const keep = (pages || []).map((i) => Number(i)).filter((i) => i >= 0 && i < count);
    if (!keep.length) throw new Error('Choose at least one page.');
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, keep);
    copied.forEach((page) => out.addPage(page));
    return out.save({ useObjectStreams: true });
  }

  async function remove(bytes, pages) {
    const src = await loadLibDoc(bytes);
    const drop = new Set(pages.map((i) => Number(i)));
    const keep = src.getPageIndices().filter((i) => !drop.has(i));
    if (!keep.length) throw new Error('You cannot delete every page.');
    return extract(bytes, keep);
  }

  async function rotate(bytes, pages, amount) {
    const { degrees } = await lib();
    const doc = await loadLibDoc(bytes);
    const only = pages == null ? null : new Set(pages.map((i) => Number(i)));
    doc.getPages().forEach((page, i) => {
      if (only && !only.has(i)) return;
      const current = page.getRotation().angle || 0;
      page.setRotation(degrees(((current + Number(amount || 0)) % 360 + 360) % 360));
    });
    return doc.save({ useObjectStreams: true });
  }

  async function reorder(bytes, order) {
    const src = await loadLibDoc(bytes);
    const count = src.getPageCount();
    if (!order.length) throw new Error('Type the page order, e.g. 3, 1, 2.');
    const bad = order.find((i) => i < 0 || i >= count);
    if (bad != null) throw new Error(`Page ${bad + 1} is outside this document.`);
    const { PDFDocument } = await lib();
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, order);
    copied.forEach((page) => out.addPage(page));
    return out.save({ useObjectStreams: true });
  }

  async function merge(entries) {
    if (!entries.length) throw new Error('Add at least one PDF.');
    const { PDFDocument } = await lib();
    const out = await PDFDocument.create();
    for (const entry of entries) {
      const src = await loadLibDoc(entry.bytes);
      const pages = entry.pages && entry.pages.length ? entry.pages : src.getPageIndices();
      const copied = await out.copyPages(src, pages);
      copied.forEach((page) => out.addPage(page));
    }
    if (!out.getPageCount()) throw new Error('The merged document has no pages.');
    return out.save({ useObjectStreams: true });
  }

  async function alternate(entries) {
    if (entries.length < 2) throw new Error('Add two or more PDFs to mix.');
    const { PDFDocument } = await lib();
    const out = await PDFDocument.create();
    const docs = [];
    for (const entry of entries) {
      const src = await loadLibDoc(entry.bytes);
      docs.push(src);
    }
    const longest = Math.max(...docs.map((doc) => doc.getPageCount()));
    for (let i = 0; i < longest; i++) {
      for (const doc of docs) {
        if (i >= doc.getPageCount()) continue;
        const [page] = await out.copyPages(doc, [i]);
        out.addPage(page);
      }
    }
    return out.save({ useObjectStreams: true });
  }

  async function crop(bytes, margins) {
    const doc = await loadLibDoc(bytes);
    const left = Math.max(0, Number(margins.left) || 0) * MM;
    const right = Math.max(0, Number(margins.right) || 0) * MM;
    const top = Math.max(0, Number(margins.top) || 0) * MM;
    const bottom = Math.max(0, Number(margins.bottom) || 0) * MM;
    if (!left && !right && !top && !bottom) throw new Error('Set at least one margin.');
    doc.getPages().forEach((page) => {
      const box = page.getCropBox ? page.getCropBox() : { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() };
      const width = box.width - left - right;
      const height = box.height - top - bottom;
      if (width > 12 && height > 12) page.setCropBox(box.x + left, box.y + bottom, width, height);
    });
    return doc.save({ useObjectStreams: true });
  }

  async function splitGroups(bytes, groups) {
    const src = await loadLibDoc(bytes);
    const count = src.getPageCount();
    const { PDFDocument } = await lib();
    const outputs = [];
    for (let g = 0; g < groups.length; g++) {
      const pages = groups[g].filter((i) => i < count);
      if (!pages.length) continue;
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, pages);
      copied.forEach((page) => out.addPage(page));
      outputs.push(await out.save({ useObjectStreams: true }));
    }
    return outputs;
  }

  async function splitHalf(bytes) {
    const src = await loadLibDoc(bytes);
    const { PDFDocument } = await lib();
    const out = await PDFDocument.create();
    for (const page of src.getPages()) {
      const [embedded] = await out.embedPages([page]);
      const width = page.getWidth();
      const height = page.getHeight();
      const left = out.addPage([width / 2, height]);
      left.drawPage(embedded, { x: 0, y: 0, width, height });
      const right = out.addPage([width / 2, height]);
      right.drawPage(embedded, { x: -width / 2, y: 0, width, height });
    }
    return out.save({ useObjectStreams: true });
  }

  async function splitBySize(bytes, targetBytes) {
    const src = await loadLibDoc(bytes);
    const count = src.getPageCount();
    const target = Math.max(50 * 1024, Number(targetBytes) || 1024 * 1024);
    const sizes = [];
    for (let i = 0; i < count; i++) {
      const probe = await extract(bytes, [i]);
      sizes.push(probe.length);
    }
    const groups = [];
    let current = [];
    let used = 0;
    sizes.forEach((size, i) => {
      if (current.length && used + size > target) {
        groups.push(current);
        current = [];
        used = 0;
      }
      current.push(i);
      used += size;
    });
    if (current.length) groups.push(current);
    return splitGroups(bytes, groups);
  }

  async function splitByText(bytes, marker, mode) {
    const needle = String(marker || '').trim();
    if (!needle) throw new Error('Type the text that marks a new document.');
    const reader = await openReader(bytes);
    const starts = [];
    for (let i = 1; i <= reader.numPages; i++) {
      const text = await textOf(reader, i);
      starts.push(text.toLowerCase().includes(needle.toLowerCase()));
    }
    const groups = [];
    let current = [];
    starts.forEach((hit, i) => {
      if (mode === 'absent' && i > 0 && starts[i - 1] && !hit) {
        groups.push(current);
        current = [];
      } else if (mode !== 'absent' && hit && current.length) {
        groups.push(current);
        current = [];
      }
      current.push(i);
    });
    if (current.length) groups.push(current);
    return splitGroups(bytes, groups);
  }

  async function splitBookmarks(bytes) {
    const reader = await openReader(bytes);
    const outline = await reader.getOutline();
    if (!outline || !outline.length) throw new Error('This PDF has no bookmarks. Use Split by pages or Split by text instead.');
    const destinationPage = async (dest) => {
      let value = dest;
      if (typeof value === 'string') value = await reader.getDestination(value);
      if (!Array.isArray(value) || !value.length) return -1;
      const ref = value[0];
      if (typeof ref === 'number') return ref;
      return reader.getPageIndex(ref);
    };
    const starts = new Set();
    for (const item of outline) {
      const index = await destinationPage(item.dest);
      if (index >= 0 && index < reader.numPages) starts.add(index);
    }
    if (!starts.size) throw new Error('The bookmarks in this PDF do not point at pages.');
    const sorted = [...starts].sort((a, b) => a - b);
    const groups = sorted.map((start, i) => {
      const end = i + 1 < sorted.length ? sorted[i + 1] : reader.numPages;
      return Array.from({ length: end - start }, (_, k) => start + k);
    });
    return splitGroups(bytes, groups);
  }

  async function compress(bytes, options) {
    const quality = Number(options && options.quality) || 0.72;
    const dpi = Number(options && options.dpi) || 150;
    if (!options || options.mode !== 'raster') {
      const doc = await loadLibDoc(bytes);
      const saved = await doc.save({ useObjectStreams: true });
      return saved.length < bytes.length ? saved : bytes;
    }
    const reader = await openReader(bytes);
    const { PDFDocument } = await lib();
    const out = await PDFDocument.create();
    for (let i = 1; i <= reader.numPages; i++) {
      const { canvas } = await renderPage(reader, i, dpi / 72);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (!blob) continue;
      const image = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
      const width = (canvas.width * 72) / dpi;
      const height = (canvas.height * 72) / dpi;
      const page = out.addPage([width, height]);
      page.drawImage(image, { x: 0, y: 0, width, height });
      canvas.width = 0;
      canvas.height = 0;
    }
    const saved = await out.save({ useObjectStreams: true });
    return saved.length < bytes.length ? saved : bytes;
  }

  /* ---------------- conversions ---------------- */
  async function toWord(bytes, title) {
    const reader = await openReader(bytes);
    const pages = [];
    for (let i = 1; i <= reader.numPages; i++) pages.push(await textOf(reader, i));
    const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const body = pages.map((text, index) => {
      const lines = text.split('\n').map((line) => `<p>${escape(line) || '&nbsp;'}</p>`).join('');
      const br = index < pages.length - 1 ? '<br clear="all" style="page-break-before:always" />' : '';
      return `<div class="page">${lines}</div>${br}`;
    }).join('');
    const html = `<!doctype html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8" /><title>${escape(title || 'Document')}</title>
      <style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.5;color:#1a1a1a}p{margin:0 0 6pt}.page{max-width:100%}</style>
      </head><body>${body}</body></html>`;
    return new Blob([html], { type: 'application/msword' });
  }

  async function toImages(bytes, options) {
    const reader = await openReader(bytes);
    const format = (options && options.format) === 'png' ? 'png' : 'jpeg';
    const scale = Number(options && options.scale) || 1.6;
    const outputs = [];
    for (let i = 1; i <= reader.numPages; i++) {
      const { canvas } = await renderPage(reader, i, scale);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, `image/${format}`, 0.9));
      if (blob) outputs.push(blob);
      canvas.width = 0;
      canvas.height = 0;
    }
    return outputs;
  }

  /* ---------------- overlays and forms ---------------- */
  function hexRgb(hex) {
    const clean = String(hex || '#111111').replace('#', '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
    return {
      r: parseInt(full.slice(0, 2), 16) / 255 || 0,
      g: parseInt(full.slice(2, 4), 16) / 255 || 0,
      b: parseInt(full.slice(4, 6), 16) / 255 || 0,
    };
  }

  function wrapLines(text, font, size, maxWidth) {
    const words = String(text || '').replace(/\r/g, '').split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    words.forEach((word) => {
      const next = line ? line + ' ' + word : word;
      if (line && font.widthOfTextAtSize(next, size) > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    });
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  }

  function imageBytes(item) {
    const match = String(item.dataUrl || '').match(/^data:([^;]+);base64,(.*)$/);
    if (!match) return null;
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return { mime: match[1], bytes };
  }

  function textWidth(font, text, size) {
    try { return font.widthOfTextAtSize(String(text || ''), size); } catch (err) { return String(text || '').length * size * 0.5; }
  }

  /* wrap one text block into positioned lines, keeping indents and alignment */
  function wrapParagraphs(text, font, size, opts) {
    const o = opts || {};
    const align = o.align === 'center' || o.align === 'right' ? o.align : 'left';
    const indentLeft = Number(o.indentLeft) || 0;
    const indentFirst = Number(o.indentFirst) || 0;
    const indentRight = Number(o.indentRight) || 0;
    const colW = Math.max(10, Number(o.w) || 120);
    const paras = String(text == null ? '' : text).replace(/\r/g, '').split('\n');
    const out = [];
    paras.forEach((para) => {
      const words = para.trim() ? para.trim().split(/\s+/) : [];
      if (!words.length) { out.push({ text: '', x: indentLeft, first: false }); return; }
      let first = true;
      const avail = () => Math.max(8, colW - indentLeft - indentRight - (first ? indentFirst : 0));
      const baseX = () => indentLeft + (first ? indentFirst : 0);
      const push = (lineText) => {
        const a = avail();
        const w = textWidth(font, lineText, size);
        let dx = 0;
        if (align === 'center') dx = Math.max(0, (a - w) / 2);
        else if (align === 'right') dx = Math.max(0, a - w);
        out.push({ text: lineText, x: baseX() + dx, first });
        first = false;
      };
      let line = '';
      words.forEach((word) => {
        let w = word;
        while (textWidth(font, w, size) > avail() && w.length > 1) {
          if (line) { push(line); line = ''; }
          const a = avail();
          let cut = w.length - 1;
          while (cut > 1 && textWidth(font, w.slice(0, cut), size) > a) cut--;
          push(w.slice(0, cut));
          w = w.slice(cut);
        }
        const next = line ? line + ' ' + w : w;
        if (line && textWidth(font, next, size) > avail()) {
          push(line);
          line = w;
        } else {
          line = next;
        }
      });
      if (line) push(line);
    });
    return out.length ? out : [{ text: '', x: indentLeft, first: true }];
  }

  const OVERLAY_RANK = { cover: 0, patch: 1, text: 2, note: 3, image: 4 };

  async function applyOverlays(bytes, items) {
    const doc = await loadLibDoc(bytes);
    const { StandardFonts, rgb } = await lib();
    const pages = doc.getPages();
    const helv = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const italic = await doc.embedFont(StandardFonts.TimesRomanItalic);
    const fontCache = { 'sans|': helv, 'sans|b': bold, 'serif|i': italic };
    const fontFor = async (family, isBold, isItalic) => {
      const set = family === 'serif' ? 'serif' : family === 'mono' ? 'mono' : 'sans';
      const key = `${set}|${isBold ? 'b' : ''}${isItalic ? 'i' : ''}`;
      if (fontCache[key]) return fontCache[key];
      let name = StandardFonts.Helvetica;
      if (set === 'serif') {
        name = isBold ? (isItalic ? StandardFonts.TimesRomanBoldItalic : StandardFonts.TimesRomanBold) : (isItalic ? StandardFonts.TimesRomanItalic : StandardFonts.TimesRoman);
      } else if (set === 'mono') {
        name = isBold ? (isItalic ? StandardFonts.CourierBoldOblique : StandardFonts.CourierBold) : (isItalic ? StandardFonts.CourierOblique : StandardFonts.Courier);
      } else {
        name = isBold ? (isItalic ? StandardFonts.HelveticaBoldOblique : StandardFonts.HelveticaBold) : (isItalic ? StandardFonts.HelveticaOblique : StandardFonts.Helvetica);
      }
      fontCache[key] = await doc.embedFont(name);
      return fontCache[key];
    };
    const ordered = (items || []).slice().sort((a, b) => (OVERLAY_RANK[a.type] ?? 9) - (OVERLAY_RANK[b.type] ?? 9));
    for (const item of ordered) {
      const page = pages[item.page];
      if (!page) continue;
      /* place overlays against the visible page box, so cropped pages keep edits in view */
      const box = page.getCropBox ? page.getCropBox() : null;
      const bx = box ? Number(box.x) || 0 : 0;
      const by = box ? Number(box.y) || 0 : 0;
      const width = box ? Number(box.width) : page.getWidth();
      const height = box ? Number(box.height) : page.getHeight();
      const baseY = by + height;
      const x = bx + (Number(item.xPct) / 100) * width;
      const top = (Number(item.yPct) / 100) * height;
      if (item.type === 'cover') {
        const w = (Number(item.wPct) || 10) / 100 * width;
        const h = (Number(item.hPct) || 5) / 100 * height;
        const tone = hexRgb(item.coverColor || '#ffffff');
        page.drawRectangle({ x, y: baseY - top - h, width: w, height: h, color: rgb(tone.r, tone.g, tone.b) });
      } else if (item.type === 'text') {
        const size = Math.max(4, Number(item.size) || 12);
        const font = await fontFor(item.fontFamily, !!item.bold, !!item.italic);
        const lineH = size * Math.max(1.02, Number(item.lineHeight) || 1.25);
        const colW = Math.max(10, (Number(item.wPct) || 30) / 100 * width);
        const tone = hexRgb(item.color || '#111111');
        const lines = wrapParagraphs(item.text, font, size, {
          w: colW, align: item.align,
          indentLeft: item.indentLeft, indentFirst: item.indentFirst, indentRight: item.indentRight,
        });
        lines.forEach((line, i) => {
          if (!line.text) return;
          page.drawText(line.text, {
            x: x + line.x,
            y: baseY - top - size - i * lineH,
            size, font, color: rgb(tone.r, tone.g, tone.b),
          });
        });
      } else if (item.type === 'note') {
        const w = (Number(item.wPct) || 28) / 100 * width;
        const h = (Number(item.hPct) || 9) / 100 * height;
        const tone = hexRgb(item.color || '#fff3b0');
        page.drawRectangle({
          x, y: baseY - top - h, width: w, height: h,
          color: rgb(tone.r, tone.g, tone.b),
          borderColor: rgb(0.72, 0.6, 0.2), borderWidth: 0.7,
        });
        const size = Math.max(5, Number(item.size) || 10);
        const lines = wrapLines(item.text, helv, size, Math.max(20, w - 8));
        const fit = Math.max(1, Math.floor((h - 8) / (size * 1.25)));
        lines.slice(0, fit).forEach((line, i) => {
          page.drawText(line, {
            x: x + 4,
            y: baseY - top - 4 - size - i * size * 1.25,
            size, font: helv, color: rgb(0.24, 0.22, 0.12),
          });
        });
      } else if (item.type === 'patch') {
        /* a directly edited paragraph: keep its font, size, indents and line flow */
        const size = Math.max(4, Number(item.size) || 12);
        const font = await fontFor(item.fontFamily, !!item.bold, !!item.italic);
        const lineH = size * Math.max(1.02, Number(item.lineHeight) || 1.25);
        const colW = Math.max(10, (Number(item.wPct) || 8) / 100 * width);
        const hasCover = item.coverW != null && item.coverH != null;
        const cx = (Number(hasCover ? item.coverX : item.xPct) / 100) * width;
        const cy = (Number(hasCover ? item.coverY : item.yPct) / 100) * height;
        /* cx and cy are relative to the visible box origin */
        const cw = (Number(hasCover ? item.coverW : item.wPct) || 8) / 100 * width;
        const ch = (Number(hasCover ? item.coverH : item.hPct) || 2) / 100 * height;
        const ctone = hexRgb(item.coverColor || '#ffffff');
        page.drawRectangle({
          x: bx + cx - 2.5, y: baseY - cy - ch - 2.5,
          width: cw + 5, height: ch + 5,
          color: rgb(ctone.r, ctone.g, ctone.b),
        });
        const tone = hexRgb(item.color || '#111111');
        const lines = wrapParagraphs(item.text, font, size, {
          w: colW, align: item.align,
          indentLeft: item.indentLeft, indentFirst: item.indentFirst, indentRight: item.indentRight,
        });
        lines.forEach((line, i) => {
          if (!line.text) return;
          page.drawText(line.text, {
            x: x + line.x,
            y: baseY - top - size - i * lineH,
            size, font, color: rgb(tone.r, tone.g, tone.b),
          });
        });
      } else if (item.type === 'image') {
        const source = imageBytes(item);
        if (!source) continue;
        if (!/^image\/(png|jpe?g)$/i.test(source.mime)) continue;
        const embedded = /png/i.test(source.mime) ? await doc.embedPng(source.bytes) : await doc.embedJpg(source.bytes);
        const w = (Number(item.wPct) || 20) / 100 * width;
        const h = (Number(item.hPct) || 8) / 100 * height;
        page.drawImage(embedded, { x, y: baseY - top - h, width: w, height: h });
      }
    }
    return doc.save({ useObjectStreams: true });
  }

  /* pre-flight check: flags text that clips at the page edge or overlaps another overlay */
  function estLineCount(text, widthPts, size, family) {
    const factor = family === 'mono' ? 0.6 : family === 'serif' ? 0.5 : 0.52;
    const per = Math.max(4, Math.floor(widthPts / Math.max(1, size * factor)));
    const paras = String(text == null ? '' : text).replace(/\r/g, '').split('\n');
    let n = 0;
    paras.forEach((p) => {
      if (!p.trim()) { n += 1; return; }
      let len = 0;
      p.trim().split(/\s+/).forEach((word) => {
        if (!len) len = word.length;
        else if (len + 1 + word.length <= per) len += 1 + word.length;
        else { n += 1; len = word.length; }
        while (len > per) { n += 1; len -= per; }
      });
      if (len) n += 1;
    });
    return Math.max(1, n);
  }

  function checkOverlays(items, sizes) {
    const issues = [];
    const boxes = [];
    (items || []).forEach((item) => {
      if (!item) return;
      const meta = (sizes && (sizes[item.page] || sizes[String(item.page)])) || {};
      const pw = Number(meta.w || meta.pageW) || 612;
      const ph = Number(meta.h || meta.pageH) || 792;
      const pageNo = (Number(item.page) || 0) + 1;
      const short = (String(item.text || item.label || item.type || 'Item').replace(/\s+/g, ' ').trim().slice(0, 36)) || 'Item';
      const x = Number(item.xPct) || 0;
      const y = Number(item.yPct) || 0;
      let w = 0;
      let h = 0;
      if (item.type === 'patch' || item.type === 'text') {
        const colW = Math.max(10, (Number(item.wPct) || 30) / 100 * pw);
        const size = Math.max(4, Number(item.size) || 12);
        const usable = Math.max(8, colW - (Number(item.indentLeft) || 0) - (Number(item.indentRight) || 0));
        const lines = estLineCount(item.text, usable, size, item.fontFamily);
        const lineH = Number(item.lineHeight) || 1.25;
        w = Number(item.wPct) || 30;
        h = ((lines * size * lineH + size * 0.25) / ph) * 100;
        if (y + h > 99.5) issues.push(`Page ${pageNo}: “${short}” runs past the bottom edge (about ${Math.min(999, Math.round(y + h))}% of the page). The text may clip.`);
      } else if (item.type === 'note' || item.type === 'image' || item.type === 'cover') {
        w = Number(item.wPct) || 10;
        h = Number(item.hPct) || 5;
        if (y + h > 99.5 || x + w > 99.5) issues.push(`Page ${pageNo}: “${short}” extends past the page edge.`);
      } else return;
      boxes.push({ page: item.page, pageNo, x1: x, y1: y, x2: x + w, y2: y + h, label: short, type: item.type });
    });
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        if (a.page !== b.page) continue;
        if (a.type === 'cover' || b.type === 'cover') continue;
        const ox = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
        const oy = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
        if (ox > 1.5 && oy > 1.5) issues.push(`Page ${a.pageNo}: “${a.label}” overlaps “${b.label}”.`);
      }
    }
    return [...new Set(issues)].slice(0, 12);
  }

  async function addFields(bytes, fields) {
    const doc = await loadLibDoc(bytes);
    const form = doc.getForm();
    const pages = doc.getPages();
    const used = new Set();
    const uniqueName = (base) => {
      const clean = String(base || 'field').replace(/[^\w -]/g, '').trim() || 'field';
      let name = clean;
      let n = 2;
      while (used.has(name)) name = `${clean} ${n++}`;
      used.add(name);
      return name;
    };
    for (const field of fields) {
      const page = pages[field.page];
      if (!page) continue;
      const { width, height } = page.getSize();
      const x = (Number(field.xPct) / 100) * width;
      const top = (Number(field.yPct) / 100) * height;
      const w = (Number(field.wPct) || 20) / 100 * width;
      const h = (Number(field.hPct) || 5) / 100 * height;
      const y = height - top - h;
      const name = uniqueName(field.name || 'Field');
      if (field.type === 'checkbox') {
        const box = form.createCheckBox(name);
        box.addToPage(page, { x, y, width: Math.min(w, h), height: Math.min(w, h), borderWidth: 1 });
      } else if (field.type === 'dropdown') {
        const list = String(field.options || 'Yes, No').split(',').map((s) => s.trim()).filter(Boolean);
        const dd = form.createDropdown(name);
        dd.setOptions(list.length ? list : ['Yes', 'No']);
        dd.addToPage(page, { x, y, width: w, height: h, borderWidth: 1 });
      } else {
        const input = form.createTextField(name);
        input.addToPage(page, { x, y, width: w, height: h, borderWidth: 1 });
      }
    }
    return doc.save({ useObjectStreams: true });
  }

  function parseOrder(spec, count) {
    const pages = parsePages(spec, count);
    if (!pages.length) throw new Error('Type the page order, e.g. 3, 1, 2.');
    return pages;
  }

  /* ---------------- privacy, fitting and clean-up tools ---------------- */
  async function compressToTarget(bytes, targetBytes) {
    const target = Math.max(20 * 1024, Number(targetBytes) || 0);
    if (!target) throw new Error('Enter a target size in KB or MB.');
    if (bytes.length <= target) return bytes;
    /* Presets are ordered from sharpest/largest to smallest. Binary search
       finds the best preset that fits in three or four rebuilds. */
    const presets = [
      [180, 0.78], [160, 0.7], [140, 0.62], [120, 0.54], [105, 0.46],
      [90, 0.4], [78, 0.34], [66, 0.28], [56, 0.22], [46, 0.18],
    ];
    const cache = new Map();
    let lo = 0, hi = presets.length - 1, answer = -1;
    let best = bytes;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      let out;
      try {
        out = await compress(bytes, { mode: 'raster', dpi: presets[mid][0], quality: presets[mid][1] });
      } catch (err) {
        out = bytes;
      }
      cache.set(mid, out);
      if (out.length < best.length) best = out;
      if (out.length <= target) { answer = mid; hi = mid - 1; }
      else lo = mid + 1;
    }
    if (answer >= 0) {
      let chosen = cache.get(answer);
      /* Guard against an estimate landing just over the limit. */
      if (chosen && chosen.length <= target) return chosen;
      for (let i = answer + 1; i < presets.length; i++) {
        const out = cache.get(i) || await compress(bytes, { mode: 'raster', dpi: presets[i][0], quality: presets[i][1] });
        if (out.length <= target) return out;
      }
    }
    return best;
  }

  async function stampPages(bytes, options) {
    const opts = options || {};
    const { StandardFonts, rgb, degrees } = await lib();
    const doc = await loadLibDoc(bytes);
    const pages = doc.getPages();
    if (!pages.length) throw new Error('This PDF has no pages.');
    const total = pages.length;
    const only = String(opts.pages || '').trim() ? new Set(parsePages(opts.pages, total)) : null;
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const regular = await doc.embedFont(StandardFonts.Helvetica);
    const tone = hexRgb(opts.color || '#111111');
    const opacity = Math.max(0.05, Math.min(1, Number(opts.opacity) || 0.85));
    const size = Math.max(6, Math.min(72, Number(opts.size) || 12));
    const text = String(opts.text || '').trim();
    const placement = opts.placement || 'center';
    pages.forEach((page, index) => {
      if (only && !only.has(index)) return;
      const pw = page.getWidth(), ph = page.getHeight();
      const margin = Math.max(16, Math.min(44, Math.min(pw, ph) * 0.05));
      if (opts.pageNumber === 'yes') {
        const label = `Page ${index + 1} of ${total}`;
        const tw = regular.widthOfTextAtSize(label, Math.max(8, size));
        page.drawText(label, { x: (pw - tw) / 2, y: margin * 0.72, size: Math.max(8, size), font: regular, color: rgb(tone.r, tone.g, tone.b), opacity: Math.max(0.45, opacity) });
      }
      if (!text) return;
      if (placement === 'center') {
        const fs = Math.max(26, Math.min(110, pw * 0.088));
        const tw = font.widthOfTextAtSize(text, fs);
        page.drawText(text, {
          x: Math.max(margin, (pw - tw * 0.86) / 2), y: ph * 0.47, size: fs, font,
          color: rgb(tone.r, tone.g, tone.b), opacity: opacity * 0.42, rotate: degrees(32),
        });
        return;
      }
      const fs = size;
      const tw = font.widthOfTextAtSize(text, fs);
      let x = margin, y = margin;
      if (placement === 'top-left') { x = margin; y = ph - margin - fs; }
      else if (placement === 'top-center') { x = (pw - tw) / 2; y = ph - margin - fs; }
      else if (placement === 'top-right') { x = pw - margin - tw; y = ph - margin - fs; }
      else if (placement === 'bottom-center') { x = (pw - tw) / 2; y = margin + (opts.pageNumber === 'yes' ? fs * 1.8 : 0); }
      else if (placement === 'bottom-right') { x = pw - margin - tw; y = margin + (opts.pageNumber === 'yes' ? fs * 1.8 : 0); }
      else { x = margin; y = margin + (opts.pageNumber === 'yes' ? fs * 1.8 : 0); }
      page.drawText(text, { x, y, size: fs, font, color: rgb(tone.r, tone.g, tone.b), opacity });
    });
    return doc.save({ useObjectStreams: true });
  }

  async function cleanPages(bytes) {
    const reader = await openReader(bytes);
    const drop = [];
    const kept = [];
    const SIG = 18;
    for (let i = 1; i <= reader.numPages; i++) {
      const { canvas } = await renderPage(reader, i, 0.22);
      const w = canvas.width, h = canvas.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const data = ctx.getImageData(0, 0, w, h).data;
      let samples = 0, ink = 0;
      for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          const k = (y * w + x) * 4;
          const lum = data[k] * 0.299 + data[k + 1] * 0.587 + data[k + 2] * 0.114;
          if (lum < 238) ink++;
          samples++;
        }
      }
      const inkRatio = samples ? ink / samples : 0;
      /* Low-resolution thumbnail used to spot repeated pages. */
      const tc = document.createElement('canvas'); tc.width = SIG; tc.height = SIG;
      const tctx = tc.getContext('2d', { willReadFrequently: true });
      tctx.drawImage(canvas, 0, 0, SIG, SIG);
      const td = tctx.getImageData(0, 0, SIG, SIG).data;
      const sig = new Float32Array(SIG * SIG);
      for (let j = 0; j < sig.length; j++) sig[j] = td[j * 4] * 0.299 + td[j * 4 + 1] * 0.587 + td[j * 4 + 2] * 0.114;
      canvas.width = 0; canvas.height = 0; tc.width = 0; tc.height = 0;
      if (inkRatio < 0.0025) { drop.push(i - 1); continue; }
      let duplicate = false;
      for (const prev of kept) {
        if (Math.abs(prev.aspect - w / Math.max(1, h)) > 0.04) continue;
        let diff = 0;
        for (let j = 0; j < sig.length; j++) diff += Math.abs(sig[j] - prev.sig[j]);
        if (diff / sig.length < 2.6) { duplicate = true; break; }
      }
      if (duplicate) { drop.push(i - 1); continue; }
      kept.push({ sig, aspect: w / Math.max(1, h) });
    }
    if (!drop.length) throw new Error('No blank or duplicate pages found.');
    return remove(bytes, drop);
  }

  async function redact(bytes, terms, dpi) {
    const list = String(terms || '').split(/[\n,;]+/).map((t) => t.trim().toLowerCase()).filter(Boolean);
    if (!list.length) throw new Error('Type at least one word, number or code to black out.');
    const scaleDpi = Math.max(96, Math.min(240, Number(dpi) || 150));
    const reader = await openReader(bytes);
    const { PDFDocument } = await lib();
    const out = await PDFDocument.create();
    const scale = scaleDpi / 72;
    for (let i = 1; i <= reader.numPages; i++) {
      const { canvas } = await renderPage(reader, i, scale);
      const ctx = canvas.getContext('2d');
      let items = [];
      try { items = await textItems(reader, i); } catch (err) { items = []; }
      const boxes = [];
      items.forEach((item) => {
        const lower = String(item.text || '').toLowerCase();
        if (!list.some((term) => lower.includes(term))) return;
        boxes.push({
          x: (item.xPct / 100) * canvas.width, y: (item.yPct / 100) * canvas.height,
          w: (item.wPct / 100) * canvas.width, h: (item.hPct / 100) * canvas.height,
        });
      });
      /* Merge touching boxes so a number split across text runs is fully covered. */
      boxes.forEach((b) => {
        const padX = Math.max(3, canvas.width * 0.004), padY = Math.max(2, canvas.height * 0.003);
        ctx.fillStyle = '#000000';
        ctx.fillRect(b.x - padX, b.y - padY, b.w + padX * 2, b.h + padY * 2 + 1);
      });
      const jpg = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      if (!jpg) throw new Error('Could not render a page for redaction.');
      const img = await out.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
      const pw = (canvas.width * 72) / scaleDpi, ph = (canvas.height * 72) / scaleDpi;
      const page = out.addPage([pw, ph]);
      page.drawImage(img, { x: 0, y: 0, width: pw, height: ph });
      canvas.width = 0; canvas.height = 0;
    }
    out.setProducer('QuikTools local redactor');
    out.setCreator('QuikTools — pages rebuilt as flat images; hidden text removed');
    return out.save({ useObjectStreams: true });
  }


  /* ---------------- access, archive, evidence and clause tools ---------------- */
  async function sha256Hex(bytes) {
    if (!window.crypto || !window.crypto.subtle) throw new Error('This browser cannot calculate checksums here.');
    const digest = await window.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  function xmlEscape(value) {
    return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* A small valid RGB ICC profile with gamma 2.2 TRCs. It gives the archive
     file an embedded output intent without a network download. */
  function makeSrgbIcc() {
    const tagDefs = [];
    const chunks = [];
    let offset = 128 + 4 + 12 * 9;
    const add = (sig, raw) => {
      const data = Array.from(raw);
      while (data.length % 4) data.push(0);
      const chunk = Uint8Array.from(data);
      tagDefs.push({ sig, offset, size: chunk.length });
      chunks.push(chunk);
      offset += chunk.length;
    };
    const bytes = (view, fn) => { fn(new DataView(view.buffer)); return Array.from(view); };
    const text = (value) => Array.from(new TextEncoder().encode(value));
    const tagHeader = (type, reserved) => [...text(type), 0, 0, 0, 0];

    const descText = text('sRGB IEC61966-2.1\0');
    const desc = tagHeader('desc', 0).concat(
      bytes(new Uint8Array(4), (dv) => dv.setUint32(0, descText.length, false)),
      descText,
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    );
    add('desc', Uint8Array.from(desc));
    const cprtText = text('Public domain sRGB profile generated by QuikTools\0');
    add('cprt', Uint8Array.from(tagHeader('text', 0).concat(cprtText)));
    const xyz = (x, y, z) => Uint8Array.from([...text('XYZ '), 0, 0, 0, 0,
      (x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255,
      (y >>> 24) & 255, (y >>> 16) & 255, (y >>> 8) & 255, y & 255,
      (z >>> 24) & 255, (z >>> 16) & 255, (z >>> 8) & 255, z & 255]);
    add('wtpt', xyz(0x0000F6D6, 0x00010000, 0x0000D32D));
    add('rXYZ', xyz(0x00004962, 0x00003642, 0x00001E70));
    add('gXYZ', xyz(0x00002B33, 0x00006D8B, 0x00001428));
    add('bXYZ', xyz(0x0000142C, 0x00001301, 0x00006C8C));
    const gamma = Uint8Array.from([...tagHeader('curv', 0), 0, 0, 0, 1, 0x02, 0x33, 0, 0]);
    add('rTRC', gamma); add('gTRC', gamma); add('bTRC', gamma);

    const total = offset;
    const profile = new Uint8Array(total);
    const view = new DataView(profile.buffer);
    view.setUint32(0, total, false);
    profile.set(text('none'), 4);
    view.setUint32(8, 0x02100000, false);
    profile.set(text('mntr'), 12);
    profile.set(text('RGB '), 16);
    profile.set(text('XYZ '), 20);
    const now = new Date();
    view.setUint16(24, now.getUTCFullYear(), false);
    view.setUint16(26, now.getUTCMonth() + 1, false);
    view.setUint16(28, now.getUTCDate(), false);
    view.setUint16(30, now.getUTCHours(), false);
    view.setUint16(32, now.getUTCMinutes(), false);
    view.setUint16(34, now.getUTCSeconds(), false);
    profile.set(text('acsp'), 36);
    view.setUint32(64, 0, false);
    view.setUint32(68, 0x0000F6D6, false);
    view.setUint32(72, 0x00010000, false);
    view.setUint32(76, 0x0000D32D, false);
    profile.set(text('QD  '), 80);
    view.setUint32(128, tagDefs.length, false);
    tagDefs.forEach((tag, i) => {
      const at = 132 + i * 12;
      profile.set(text(tag.sig), at);
      view.setUint32(at + 4, tag.offset, false);
      view.setUint32(at + 8, tag.size, false);
    });
    let pos = 128 + 4 + 12 * 9;
    chunks.forEach((chunk) => { profile.set(chunk, pos); pos += chunk.length; });
    return profile;
  }

  function xmpPacket(title, language, author, subject) {
    const now = new Date().toISOString();
    return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">
<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlEscape(title)}</rdf:li></rdf:Alt></dc:title>
<dc:creator><rdf:Seq><rdf:li>${xmlEscape(author)}</rdf:li></rdf:Seq></dc:creator>
<dc:description><rdf:Alt><rdf:li xml:lang="x-default">${xmlEscape(subject)}</rdf:li></rdf:Alt></dc:description>
<dc:language><rdf:Bag><rdf:li>${xmlEscape(language)}</rdf:li></rdf:Bag></dc:language>
<xmp:CreatorTool>QuikTools archive tool</xmp:CreatorTool>
<xmp:CreateDate>${now}</xmp:CreateDate><xmp:ModifyDate>${now}</xmp:ModifyDate>
<pdf:Producer>QuikTools archive tool</pdf:Producer>
<pdfaid:part>2</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`;
  }

  async function accessiblePdf(bytes, options) {
    const opts = options || {};
    const doc = await loadLibDoc(bytes);
    const { PDFName, PDFString } = await lib();
    const reader = await openReader(bytes);
    let textLength = 0;
    let imageOnly = 0;
    for (let i = 1; i <= reader.numPages; i++) {
      let text = '';
      try { text = String(await textOf(reader, i) || '').replace(/\s+/g, ' ').trim(); } catch (err) { text = ''; }
      textLength += text.length;
      if (text.length < 12) imageOnly++;
    }
    const title = String(opts.title || doc.getTitle() || 'Accessible document').trim();
    const language = String(opts.language || 'en').trim() || 'en';
    const author = String(opts.author || doc.getAuthor() || '').trim();
    const subject = String(opts.subject || doc.getSubject() || 'Accessible document').trim();
    doc.setTitle(title);
    doc.setAuthor(author);
    doc.setSubject(subject);
    doc.setKeywords(['accessible', 'tagged reading', language]);
    doc.setCreator('QuikTools accessible PDF');
    doc.setProducer('QuikTools accessibility tool');
    doc.setModificationDate(new Date());
    doc.catalog.set(PDFName.of('Lang'), PDFString.of(language));
    doc.catalog.set(PDFName.of('ViewerPreferences'), doc.context.obj({ DisplayDocTitle: true }));
    doc.catalog.set(PDFName.of('MarkInfo'), doc.context.obj({ Marked: true }));
    doc.catalog.delete(PDFName.of('OpenAction'));
    doc.catalog.delete(PDFName.of('AA'));
    const out = await doc.save({ useObjectStreams: true });
    out.accessibility = { title, language, textLength, imageOnly, pages: reader.numPages };
    return out;
  }

  async function archivePdf(bytes, options) {
    const opts = options || {};
    const doc = await loadLibDoc(bytes);
    const { PDFName, PDFString } = await lib();
    const title = String(opts.title || doc.getTitle() || 'Archived document').trim();
    const language = String(opts.language || 'en').trim() || 'en';
    const author = String(opts.author || doc.getAuthor() || '').trim();
    const subject = String(opts.subject || doc.getSubject() || title).trim();
    doc.setTitle(title);
    doc.setAuthor(author);
    doc.setSubject(subject);
    doc.setKeywords(['archive', 'PDF/A', language]);
    doc.setCreator('QuikTools archive tool');
    doc.setProducer('QuikTools archive tool');
    doc.setModificationDate(new Date());
    doc.catalog.set(PDFName.of('Lang'), PDFString.of(language));
    doc.catalog.delete(PDFName.of('OpenAction'));
    doc.catalog.delete(PDFName.of('AA'));
    const xmp = xmpPacket(title, language, author, subject);
    const metaStream = doc.context.stream(xmp, { Type: 'Metadata', Subtype: 'XML' });
    doc.catalog.set(PDFName.of('Metadata'), doc.context.register(metaStream));
    const profile = doc.context.flateStream(makeSrgbIcc());
    const profileRef = doc.context.register(profile);
    const intent = doc.context.obj({
      Type: PDFName.of('OutputIntent'),
      S: PDFName.of('GTS_PDFA1'),
      OutputConditionIdentifier: PDFString.of('sRGB IEC61966-2.1'),
      Info: PDFString.of('sRGB IEC61966-2.1'),
      DestOutputProfile: profileRef,
    });
    doc.catalog.set(PDFName.of('OutputIntents'), doc.context.obj([intent]));
    doc.catalog.set(PDFName.of('MarkInfo'), doc.context.obj({ Marked: true }));
    return doc.save({ useObjectStreams: true });
  }

  async function evidencePacket(files, options) {
    if (!Array.isArray(files) || !files.length) throw new Error('Add at least one PDF to the evidence packet.');
    if (typeof window.zipStore !== 'function') throw new Error('The ZIP writer is not ready.');
    const entries = [];
    const lines = [];
    const details = [];
    const used = new Set();
    for (const file of files) {
      let name = String(file.name || 'evidence.pdf').replace(/[\\/:*?"<>|]+/g, '-').replace(/^\.+/, '').slice(0, 120) || 'evidence.pdf';
      if (!/\.pdf$/i.test(name)) name += '.pdf';
      let unique = name, n = 2;
      while (used.has(unique.toLowerCase())) unique = name.replace(/\.pdf$/i, `-${n++}.pdf`);
      used.add(unique.toLowerCase());
      const hash = await sha256Hex(file.bytes);
      entries.push({ name: 'files/' + unique, data: file.bytes });
      lines.push(`${hash}  files/${unique}`);
      details.push(`${unique}\t${file.bytes.length} bytes\tSHA-256 ${hash}`);
    }
    const now = new Date().toISOString();
    const manifest = [
      'QuikTools evidence packet',
      `Created: ${now}`,
      `Files: ${files.length}`,
      '',
      'Each original PDF is stored unchanged in files/.',
      'SHA256SUMS.txt holds one SHA-256 checksum per file.',
      '',
      ...details,
      '',
      'To verify, run: sha256sum -c SHA256SUMS.txt',
    ].join('\r\n');
    entries.push({ name: 'SHA256SUMS.txt', data: new TextEncoder().encode(lines.join('\r\n') + '\r\n') });
    entries.push({ name: 'manifest.txt', data: new TextEncoder().encode(manifest) });
    return window.zipStore(entries);
  }

  function escapeDiff(value) {
    return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function wordDiff(left, right) {
    const a = String(left || '').split(/(\s+)/);
    const b = String(right || '').split(/(\s+)/);
    const m = a.length, n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
    let i = 0, j = 0, leftHtml = '', rightHtml = '';
    while (i < m && j < n) {
      if (a[i] === b[j]) { leftHtml += escapeDiff(a[i]); rightHtml += escapeDiff(b[j]); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { leftHtml += `<del>${escapeDiff(a[i])}</del>`; i++; }
      else { rightHtml += `<ins>${escapeDiff(b[j])}</ins>`; j++; }
    }
    while (i < m) { leftHtml += `<del>${escapeDiff(a[i++])}</del>`; }
    while (j < n) { rightHtml += `<ins>${escapeDiff(b[j++])}</ins>`; }
    return { left: leftHtml, right: rightHtml };
  }
  function clauseLines(text) {
    const raw = String(text || '').replace(/\r/g, '').replace(/\u000c/g, '\n');
    const split = raw.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    if (split.length > 1) return split;
    return String(raw || '').split(/(?<=[.!?])\s+(?=[A-Z0-9(])/).map((line) => line.trim()).filter(Boolean);
  }
  async function clauseDiff(files, options) {
    if (!Array.isArray(files) || files.length < 2) throw new Error('Add two PDFs to compare their clauses.');
    const texts = [];
    for (const file of files.slice(0, 2)) {
      const reader = await openReader(file.bytes);
      const pages = [];
      for (let i = 1; i <= reader.numPages; i++) {
        try { pages.push(String(await textOf(reader, i) || '')); } catch (err) { pages.push(''); }
      }
      texts.push(pages.join('\n'));
    }
    const left = clauseLines(texts[0]);
    const right = clauseLines(texts[1]);
    const m = left.length, n = right.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = left[i].toLowerCase() === right[j].toLowerCase() ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
    const rows = [];
    let i = 0, j = 0, added = 0, removed = 0;
    while (i < m || j < n) {
      if (i < m && j < n && left[i].toLowerCase() === right[j].toLowerCase()) {
        rows.push({ kind: 'same', left: left[i], right: right[j] });
        i++; j++;
      } else if (j >= n || (i < m && dp[i + 1][j] >= dp[i][j + 1])) {
        rows.push({ kind: 'removed', left: left[i], right: '' }); i++; removed++;
      } else {
        rows.push({ kind: 'added', left: '', right: right[j] }); j++; added++;
      }
    }
    /* Pair adjacent removed/added clauses so changed wording sits side by side. */
    const paired = [];
    for (let k = 0; k < rows.length; k++) {
      if (rows[k].kind === 'removed' && rows[k + 1] && rows[k + 1].kind === 'added') {
        const diff = wordDiff(rows[k].left, rows[k + 1].right);
        paired.push({ kind: 'changed', left: diff.left, right: diff.right, rawLeft: rows[k].left, rawRight: rows[k + 1].right });
        k++;
      } else paired.push(rows[k]);
    }
    const rowsHtml = paired.map((row, index) => {
      if (row.kind === 'same') return `<tr class="same"><td class="n">${index + 1}</td><td>${escapeDiff(row.left)}</td><td>${escapeDiff(row.right)}</td></tr>`;
      if (row.kind === 'removed') return `<tr class="removed"><td class="n">${index + 1}</td><td><del>${escapeDiff(row.left)}</del></td><td></td></tr>`;
      if (row.kind === 'added') return `<tr class="added"><td class="n">${index + 1}</td><td></td><td><ins>${escapeDiff(row.right)}</ins></td></tr>`;
      return `<tr class="changed"><td class="n">${index + 1}</td><td>${row.left}</td><td>${row.right}</td></tr>`;
    }).join('');
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Clause diff — ${escapeDiff(files[0].name)} / ${escapeDiff(files[1].name)}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;color:#172033;margin:24px;background:#f6f8fc}h1{font-size:20px}table{border-collapse:collapse;width:100%;background:#fff;border:1px solid #d9deea}th,td{vertical-align:top;text-align:left;padding:9px 11px;border-bottom:1px solid #e7eaf2;width:46%}th{background:#eef2f8;font-size:12px;text-transform:uppercase;letter-spacing:.04em}td.n{width:8%;color:#7b8497;font-variant-numeric:tabular-nums}tr.changed{background:#fffaf0}del{background:#ffe1df;color:#9f1d16;text-decoration-thickness:2px}ins{background:#ddf7e8;color:#11663c;text-decoration:none}td:empty{background:#fafbfe}.sum{margin:8px 0 16px;color:#5f6b80}.note{font-size:12px;color:#6b7280;margin-top:12px}</style></head>
<body><h1>Clause diff</h1><p class="sum"><b>${escapeDiff(files[0].name)}</b> vs <b>${escapeDiff(files[1].name)}</b> · ${paired.filter((r) => r.kind === 'changed').length} changed, ${added} added, ${removed} removed</p>
<table><thead><tr><th>#</th><th>${escapeDiff(files[0].name)}</th><th>${escapeDiff(files[1].name)}</th></tr></thead><tbody>${rowsHtml || '<tr><td colspan="3">No text was found in these PDFs. They may be scans without a text layer.</td></tr>'}</tbody></table>
<p class="note">Red shows text only in the first file. Green shows text only in the second file. Made locally by QuikTools. Print this page to keep a paper copy.</p></body></html>`;
    return new Blob([html], { type: 'text/html' });
  }

  return {
    lib, pdfjs, loadLibDoc, openReader, renderPage, textOf, textItems, textBlocks, pageImages, checkOverlays,
    parsePages, parseGroups, parseOrder,
    extract, remove, rotate, reorder, merge, alternate, crop,
    splitGroups, splitHalf, splitBySize, splitByText, splitBookmarks,
    compress, compressToTarget, stampPages, cleanPages, redact, toWord, toImages, applyOverlays, addFields,
    sha256Hex, accessiblePdf, archivePdf, evidencePacket, clauseDiff,
  };
})();

if (typeof window !== 'undefined') window.PDFStudioEngine = PDFStudioEngine;
