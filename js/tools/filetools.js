/* ============================================================
   QuickDoc tools — file tools
   PDF metadata, PNG text chunks and PDF password protection.
   Every operation happens in this tab: the chosen file is read
   into memory, changed there and handed back as a download.
   ============================================================ */
'use strict';

const FileTools = (function () {
  /* @cantoo/pdf-lib is the maintained fork of pdf-lib; the upstream
     build cannot read or write encrypted documents. Loaded on first
     use only, the same way pdf.js and Tesseract are. */
  const PDFLIB_URL = 'https://cdn.jsdelivr.net/npm/@cantoo/pdf-lib@2.11.1/dist/pdf-lib.min.js';

  const TE = new TextEncoder();
  const TD = new TextDecoder('utf-8');

  /* ---------------- bytes ---------------- */
  const latin1 = (bytes) => {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s;
  };
  const latin1Bytes = (str) => {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
    return out;
  };
  const isLatin1 = (s) => {
    for (const ch of String(s)) if (ch.codePointAt(0) > 0xff) return false;
    return true;
  };
  const concat = (parts) => {
    let size = 0;
    parts.forEach((p) => { size += p.length; });
    const out = new Uint8Array(size);
    let at = 0;
    parts.forEach((p) => { out.set(p, at); at += p.length; });
    return out;
  };
  const u32 = (b, o) => ((b[o] * 0x1000000) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3]) >>> 0;
  const putU32 = (b, o, v) => {
    b[o] = (v >>> 24) & 0xff;
    b[o + 1] = (v >>> 16) & 0xff;
    b[o + 2] = (v >>> 8) & 0xff;
    b[o + 3] = v & 0xff;
  };

  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes, start, end) {
    let c = 0xFFFFFFFF;
    const s = start || 0;
    const e = end == null ? bytes.length : end;
    for (let i = s; i < e; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  /* ============================================================
     PNG — signature, chunks, text chunks (tEXt / zTXt / iTXt)
     ============================================================ */
  const PNG_SIG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const PNG_TEXT = ['tEXt', 'zTXt', 'iTXt'];

  const PNG_COLOR = {
    0: 'Greyscale',
    2: 'Truecolour',
    3: 'Indexed',
    4: 'Greyscale + alpha',
    6: 'Truecolour + alpha',
  };

  const textDecoderLatin1 = (bytes) => latin1(bytes);

  async function inflate(bytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('This browser cannot decompress PNG text chunks.');
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function readTextChunk(bytes, chunk) {
    const d = bytes.subarray(chunk.dataStart, chunk.dataEnd);
    const zero = (from) => d.indexOf(0, from);

    if (chunk.type === 'tEXt') {
      const z = zero(0);
      if (z < 0) return null;
      return { key: textDecoderLatin1(d.subarray(0, z)), value: textDecoderLatin1(d.subarray(z + 1)), kind: 'tEXt' };
    }

    if (chunk.type === 'zTXt') {
      const z = zero(0);
      if (z < 0 || z + 2 > d.length) return null;
      try {
        const raw = await inflate(d.subarray(z + 2));
        return { key: textDecoderLatin1(d.subarray(0, z)), value: textDecoderLatin1(raw), kind: 'zTXt' };
      } catch (err) {
        return { key: textDecoderLatin1(d.subarray(0, z)), value: '', kind: 'zTXt', unreadable: true };
      }
    }

    if (chunk.type === 'iTXt') {
      const z = zero(0);
      if (z < 0) return null;
      const flag = d[z + 1];
      const langEnd = zero(z + 3);
      if (langEnd < 0) return null;
      const translatedEnd = zero(langEnd + 1);
      if (translatedEnd < 0) return null;
      let text = d.subarray(translatedEnd + 1);
      try {
        if (flag === 1) text = await inflate(text);
        return { key: textDecoderLatin1(d.subarray(0, z)), value: TD.decode(text), kind: 'iTXt' };
      } catch (err) {
        return { key: textDecoderLatin1(d.subarray(0, z)), value: '', kind: 'iTXt', unreadable: true };
      }
    }
    return null;
  }

  async function readPng(bytes) {
    if (!bytes || bytes.length < 20) throw new Error('That file is too small to be a PNG.');
    for (let i = 0; i < 8; i++) {
      if (bytes[i] !== PNG_SIG[i]) throw new Error('That file is not a PNG.');
    }

    const chunks = [];
    let at = 8;
    while (at + 12 <= bytes.length) {
      const length = u32(bytes, at);
      const type = latin1(bytes.subarray(at + 4, at + 8));
      const dataStart = at + 8;
      const dataEnd = dataStart + length;
      if (dataEnd + 4 > bytes.length) break;
      chunks.push({ type, start: at, dataStart, dataEnd, length });
      at = dataEnd + 4;
      if (type === 'IEND') break;
    }
    if (!chunks.length) throw new Error('That PNG has no readable chunks.');

    const ihdr = chunks.find((c) => c.type === 'IHDR');
    if (!ihdr) throw new Error('That PNG has no header chunk.');

    const d = bytes.subarray(ihdr.dataStart, ihdr.dataEnd);
    const width = u32(d, 0);
    const height = u32(d, 4);
    const bitDepth = d[8];
    const colorType = d[9];
    const interlace = d[12] === 1;

    const phys = chunks.find((c) => c.type === 'pHYs');
    let dpi = null;
    if (phys && phys.length >= 9) {
      const pd = bytes.subarray(phys.dataStart, phys.dataEnd);
      if (pd[8] === 1) dpi = Math.round(u32(pd, 0) * 0.0254);
    }

    const texts = [];
    for (const c of chunks) {
      if (!PNG_TEXT.includes(c.type)) continue;
      const t = await readTextChunk(bytes, c);
      if (t) texts.push(t);
    }

    return {
      width, height, bitDepth, colorType,
      colorLabel: PNG_COLOR[colorType] || `Type ${colorType}`,
      interlace, dpi, chunks, texts,
      size: bytes.length,
      hasExif: chunks.some((c) => c.type === 'eXIf'),
      hasTime: chunks.some((c) => c.type === 'tIME'),
    };
  }

  /* keyword rules: 1–79 Latin-1 bytes, no leading/trailing or doubled spaces */
  function pngKey(key) {
    let k = String(key == null ? '' : key).replace(/[^\x20-\x7e\xa0-\xff]/g, ' ').trim();
    k = k.replace(/\s+/g, ' ');
    if (!k) k = 'Comment';
    return k.slice(0, 79);
  }

  function buildChunk(type, data) {
    const out = new Uint8Array(12 + data.length);
    putU32(out, 0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i) & 0xff;
    out.set(data, 8);
    const crc = crc32(out, 4, 8 + data.length);
    putU32(out, 8 + data.length, crc);
    return out;
  }

  /* tEXt when the value is Latin-1, iTXt (UTF-8, uncompressed) otherwise */
  function buildTextChunk(key, value) {
    const k = pngKey(key);
    const v = String(value == null ? '' : value);
    const kb = latin1Bytes(k);
    if (isLatin1(v)) {
      return buildChunk('tEXt', concat([kb, new Uint8Array([0]), latin1Bytes(v)]));
    }
    return buildChunk('iTXt', concat([
      kb, new Uint8Array([0, 0, 0, 0, 0]), TE.encode(v),
    ]));
  }

  /* entries: [{ key, value }] — existing text chunks with those keywords are
     replaced; every other chunk is copied byte for byte. New text chunks go
     in before the first IDAT, where PNG readers expect them. */
  async function writePng(bytes, entries, opts) {
    const o = opts || {};
    const info = await readPng(bytes);
    const list = (entries || []).filter((e) => e && String(e.value == null ? '' : e.value).trim() !== '');
    const keys = new Set(list.map((e) => pngKey(e.key).toLowerCase()));

    const parts = [PNG_SIG];
    let inserted = false;
    const addText = () => {
      if (inserted) return;
      list.forEach((e) => parts.push(buildTextChunk(e.key, e.value)));
      inserted = true;
    };
    for (const c of info.chunks) {
      if (c.type === 'IEND') continue;
      if (!inserted && c.type === 'IDAT') addText();
      if (PNG_TEXT.includes(c.type)) {
        if (o.stripAll) continue;
        const t = await readTextChunk(bytes, c);
        if (t && keys.has(pngKey(t.key).toLowerCase())) continue;
      }
      parts.push(bytes.subarray(c.start, c.dataEnd + 4));
    }
    addText();
    parts.push(buildChunk('IEND', new Uint8Array(0)));
    return concat(parts);
  }

  /* ============================================================
     pdf-lib (lazy)
     ============================================================ */
  let libPromise = null;
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('The PDF library could not be loaded. Check the connection and try again.'));
      document.head.appendChild(s);
    });
  }

  function loadPdfLib() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    if (!libPromise) {
      libPromise = loadScript(PDFLIB_URL)
        .then(() => {
          if (!window.PDFLib) throw new Error('The PDF library did not start.');
          return window.PDFLib;
        })
        .catch((err) => { libPromise = null; throw err; });
    }
    return libPromise;
  }

  const pad = (n) => String(n).padStart(2, '0');

  /* Date -> value for <input type="datetime-local"> (local time) */
  function dateInput(d) {
    if (!(d instanceof Date) || isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function parseDate(value) {
    if (!value) return null;
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }

  function metaFromDoc(doc) {
    /* a damaged or partially-decrypted Info dictionary can throw from any
       of these getters, so each field stands on its own */
    const text = (fn) => {
      try { return fn() || ''; } catch (err) { return ''; }
    };
    const date = (fn) => {
      try { return dateInput(fn()); } catch (err) { return ''; }
    };
    return {
      title: text(() => doc.getTitle()),
      author: text(() => doc.getAuthor()),
      subject: text(() => doc.getSubject()),
      keywords: text(() => doc.getKeywords()),
      creator: text(() => doc.getCreator()),
      producer: text(() => doc.getProducer()),
      created: date(() => doc.getCreationDate()),
      modified: date(() => doc.getModificationDate()),
    };
  }

  const passwordError = () => {
    const err = new Error('This PDF is password-protected. Enter its password to open it.');
    err.code = 'password';
    return err;
  };

  /* cantoo's parser runs every stream through the decryptor, including the
     cross-reference stream — which the PDF spec leaves in plaintext. The
     stream's index then decodes to noise and the trailer (Root, Info,
     Encrypt, ID) is lost, so an encrypted file with an xref stream opens
     with empty metadata. Appending a plaintext classic trailer, copied
     from that stream's dictionary, gives the parser the same information
     by the other route. The bytes are only used for reading. */
  function withTrailer(bytes) {
    const raw = latin1(bytes);
    const at = raw.lastIndexOf('startxref');
    if (at < 0) return bytes;
    const start = parseInt((raw.slice(at).match(/startxref\s+(\d+)/) || [])[1], 10);
    if (!Number.isFinite(start) || start >= raw.length) return bytes;

    const head = raw.slice(start);
    const open = head.indexOf('<<');
    if (open < 0) return bytes;
    let depth = 0;
    let close = -1;
    for (let i = open; i < head.length - 1; i++) {
      if (head[i] === '<' && head[i + 1] === '<') { depth++; i++; }
      else if (head[i] === '>' && head[i + 1] === '>') { depth--; i++; if (!depth) { close = i + 1; break; } }
    }
    if (close < 0) return bytes;

    const dict = head.slice(open, close);
    const pick = (re) => {
      const m = dict.match(re);
      return m ? m[0] : '';
    };
    const fields = [
      pick(/\/Size\s+\d+/),
      pick(/\/Root\s+\d+\s+\d+\s+R/),
      pick(/\/Encrypt\s+\d+\s+\d+\s+R/),
      pick(/\/Info\s+\d+\s+\d+\s+R/),
      pick(/\/ID\s*\[[^\]]*\]/),
    ].filter(Boolean);
    if (!fields.length) return bytes;

    const extra = TE.encode(`\ntrailer\n<< ${fields.join(' ')} >>\n`);
    const out = new Uint8Array(bytes.length + extra.length);
    out.set(bytes, 0);
    out.set(extra, bytes.length);
    return out;
  }

  async function openPdf(bytes, password) {
    const { PDFDocument } = await loadPdfLib();
    const opts = { updateMetadata: false };
    if (password != null) opts.password = password;
    try {
      /* an encrypted file needs the shim; anything else is loaded as-is */
      const source = password != null ? withTrailer(bytes) : bytes;
      return await PDFDocument.load(source, opts);
    } catch (err) {
      /* tell "needs a password" apart from "not a PDF at all" */
      let encrypted = false;
      try {
        const probe = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
        encrypted = !!probe.isEncrypted;
      } catch (inner) { /* unreadable */ }
      if (encrypted) throw passwordError();
      const bad = new Error('That file could not be read as a PDF.');
      bad.detail = err && err.message;
      throw bad;
    }
  }

  function xmpRef(doc, PDFName) {
    return doc.catalog.get(PDFName.of('Metadata'));
  }

  function hasXmp(doc, PDFName) {
    return !!xmpRef(doc, PDFName);
  }

  async function readPdf(bytes, password) {
    const lib = await loadPdfLib();
    const { PDFName } = lib;
    const doc = await openPdf(bytes, password);
    const head = latin1(bytes.subarray(0, 1024));
    const version = (head.match(/%PDF-(\d+\.\d+)/) || [])[1] || '';

    let encrypted = false;
    try {
      const probe = await lib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
      encrypted = !!probe.isEncrypted;
    } catch (err) { encrypted = !!password; }

    return {
      meta: metaFromDoc(doc),
      pages: doc.getPageCount(),
      version,
      encrypted,
      xmp: hasXmp(doc, PDFName),
      size: bytes.length,
    };
  }

  /* ---------------- XMP sync ----------------
     pdf-lib writes the Info dictionary; almost every viewer prefers the
     XMP packet when one exists, so patch the same fields there too. */
  const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  function replaceElement(xml, tag, buildInner) {
    const open = new RegExp(`<${tag}(\\s[^>]*)?>([\\s\\S]*?)</${tag}>`);
    if (open.test(xml)) {
      return xml.replace(open, (m, attrs, inner) => {
        const body = buildInner(inner);
        if (body == null) return '';
        return `<${tag}${attrs || ''}>${body}</${tag}>`;
      });
    }
    const self = new RegExp(`<${tag}(\\s[^>]*)?\\s*/>`);
    if (self.test(xml)) {
      return xml.replace(self, (m, attrs) => {
        const body = buildInner('');
        if (body == null) return '';
        return `<${tag}${attrs || ''}>${body}</${tag}>`;
      });
    }
    return xml;
  }

  function patchXmp(xml, meta) {
    const value = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());
    let out = xml;

    const text = (tag, v) => {
      const val = value(v);
      out = replaceElement(out, tag, () => (val == null ? null : xmlEsc(val)));
    };
    const alt = (tag, v) => {
      const val = value(v);
      out = replaceElement(out, tag, (inner) => {
        if (val == null) return null;
        const lang = (inner.match(/<rdf:li\s+([^>]*xml:lang[^>]*)>/) || [])[1];
        return `<rdf:Alt><rdf:li${lang ? ' ' + lang.trim() : ' xml:lang="x-default"'}>${xmlEsc(val)}</rdf:li></rdf:Alt>`;
      });
    };
    const seq = (tag, v) => {
      const val = value(v);
      out = replaceElement(out, tag, () => (val == null ? null : `<rdf:Seq><rdf:li>${xmlEsc(val)}</rdf:li></rdf:Seq>`));
    };
    const iso = (v) => {
      const d = parseDate(v);
      return d ? d.toISOString().replace(/\.\d{3}Z$/, 'Z') : null;
    };

    /* Some packets carry only a subset of the standard properties. Add the
       missing ones to the first rdf:Description, but only when its namespace
       prefix is already declared, so the XML stays valid. */
    const has = (tag) => new RegExp(`<${tag}(\\s[^>]*)?/?>`).test(out);
    const insert = (tag, body) => {
      if (!body || has(tag)) return;
      const prefix = tag.slice(0, tag.indexOf(':'));
      const desc = /<rdf:Description\b[^>]*?(?:\/>|>)/.exec(out);
      if (!desc) return;
      const ns = new RegExp(`xmlns:${prefix}\\s*=`);
      if (!ns.test(desc[0]) && !ns.test(out.slice(0, desc.index))) return;
      if (/\/>$/.test(desc[0])) {
        out = out.replace(desc[0], `${desc[0].replace(/\s*\/>$/, '>')}${body}</rdf:Description>`);
      } else {
        out = out.replace(desc[0], `${desc[0]}${body}`);
      }
    };
    const altBody = (tag, v) => {
      const val = value(v);
      return val == null ? null : [`<${tag}>`, '<rdf:Alt><rdf:li xml:lang="x-default">', xmlEsc(val), '</rdf:li></rdf:Alt>', `</${tag}>`].join('');
    };
    const seqBody = (tag, v) => {
      const val = value(v);
      return val == null ? null : [`<${tag}>`, '<rdf:Seq><rdf:li>', xmlEsc(val), '</rdf:li></rdf:Seq>', `</${tag}>`].join('');
    };
    const textBody = (tag, v) => {
      const val = value(v);
      return val == null ? null : `<${tag}>${xmlEsc(val)}</${tag}>`;
    };

    alt('dc:title', meta.title);
    seq('dc:creator', meta.author);
    alt('dc:description', meta.subject);
    text('pdf:Keywords', meta.keywords);
    text('xmp:CreatorTool', meta.creator);
    text('pdf:Producer', meta.producer);
    text('xmp:CreateDate', iso(meta.created));
    text('xmp:ModifyDate', iso(meta.modified));
    text('xmp:MetadataDate', iso(meta.modified));

    insert('dc:title', altBody('dc:title', meta.title));
    insert('dc:creator', seqBody('dc:creator', meta.author));
    insert('dc:description', altBody('dc:description', meta.subject));
    insert('pdf:Keywords', textBody('pdf:Keywords', meta.keywords));
    insert('xmp:CreatorTool', textBody('xmp:CreatorTool', meta.creator));
    insert('pdf:Producer', textBody('pdf:Producer', meta.producer));
    insert('xmp:CreateDate', textBody('xmp:CreateDate', iso(meta.created)));
    insert('xmp:ModifyDate', textBody('xmp:ModifyDate', iso(meta.modified)));
    insert('xmp:MetadataDate', textBody('xmp:MetadataDate', iso(meta.modified)));
    return out;
  }

  async function syncXmp(doc, meta, lib) {
    const { PDFName } = lib;
    const ref = xmpRef(doc, PDFName);
    if (!ref) return false;
    const stream = doc.context.lookup(ref);
    if (!stream || typeof stream.getContents !== 'function') return false;

    const filter = stream.dict.lookup(PDFName.of('Filter'));
    const filterName = filter && filter.toString ? filter.toString() : '';
    const flate = filterName === '/FlateDecode';
    if (filterName && !flate) return false;

    try {
      let bytes = stream.getContents();
      if (flate) bytes = await inflate(bytes);
      const xml = TD.decode(bytes);
      if (!/<rdf:RDF[\s>]/.test(xml)) return false;
      const next = patchXmp(xml, meta);
      if (next === xml) return false;
      let out = TE.encode(next);
      if (flate) {
        const cs = new CompressionStream('deflate');
        const streamOut = new Blob([out]).stream().pipeThrough(cs);
        out = new Uint8Array(await new Response(streamOut).arrayBuffer());
      }
      stream.updateContents(out);
      return true;
    } catch (err) {
      return false;
    }
  }

  function applyMeta(doc, meta, lib) {
    const { PDFName, PDFHexString } = lib;
    const info = doc.getInfoDict();
    const put = (key, value) => {
      const name = PDFName.of(key);
      const text = String(value == null ? '' : value).trim();
      if (!text) info.delete(name);
      /* fromText writes UTF-16BE (with BOM) where needed, so dashes,
         accents and non-Latin scripts survive */
      else info.set(name, PDFHexString.fromText(text));
    };

    put('Title', meta.title);
    put('Author', meta.author);
    put('Subject', meta.subject);
    put('Keywords', meta.keywords);
    put('Creator', meta.creator);
    put('Producer', meta.producer);

    const created = parseDate(meta.created);
    if (created) doc.setCreationDate(created);
    else info.delete(PDFName.of('CreationDate'));

    const modified = parseDate(meta.modified);
    if (modified) doc.setModificationDate(modified);
    else info.delete(PDFName.of('ModDate'));
  }

  function securityOptions(o) {
    const algorithm = o.algorithm || 'AES-256';
    return {
      userPassword: o.userPassword || '',
      ownerPassword: o.ownerPassword || o.userPassword || '',
      algorithm,
      allowWeakCryptography: algorithm === 'RC4-128' || algorithm === 'RC4-40',
      permissions: o.permissions || undefined,
    };
  }

  /* Drop an existing security handler so the next save writes plaintext.
     Streams are decrypted while parsing; the handler only re-encrypts on
     write, so clearing it (and the trailer's /Encrypt) is enough — except
     that a rewritten file still carries the *previous* cross-reference
     stream, whose dictionary points at the old /Encrypt object. Readers
     that walk the /Prev chain see that pointer and decide the file is
     still encrypted, so the stale entries are removed here too. */
  function dropSecurity(doc, lib) {
    const { PDFName } = lib;
    doc.context.security = undefined;
    if (doc.context.trailerInfo) doc.context.trailerInfo.Encrypt = undefined;

    const encrypt = PDFName.of('Encrypt');
    const xref = PDFName.of('XRef');
    doc.context.enumerateIndirectObjects().forEach(([ref, obj]) => {
      /* the parser hands back the old cross-reference stream as opaque
         bytes (PDFInvalidObject), so it is checked and dropped whole */
      if (obj && obj.data instanceof Uint8Array) {
        const raw = latin1(obj.data);
        if (raw.includes('/Type /XRef') && raw.includes('/Encrypt')) doc.context.delete(ref);
        return;
      }
      const dict = obj && obj.dict;
      if (!dict || typeof dict.lookup !== 'function') return;
      const type = dict.lookup(PDFName.of('Type'));
      if (!type || String(type) !== String(xref)) return;
      if (dict.has(encrypt)) dict.delete(encrypt);
    });
  }

  /* Rewrite a PDF's metadata; optionally keep it protected, or work on a
     document that is already encrypted (pass its password). */
  async function writePdf(bytes, meta, opts) {
    const o = opts || {};
    const lib = await loadPdfLib();
    const doc = await openPdf(bytes, o.password);

    const next = Object.assign({}, meta);
    if (o.bumpModified) next.modified = dateInput(new Date());

    applyMeta(doc, next, lib);
    await syncXmp(doc, next, lib);

    dropSecurity(doc, lib);
    if (o.encrypt) doc.encrypt(securityOptions(o.encrypt));
    return doc.save();
  }

  /* Encrypt an existing PDF (or re-encrypt one that needed a password). */
  async function protectPdf(bytes, opts) {
    const o = opts || {};
    const lib = await loadPdfLib();
    const doc = await openPdf(bytes, o.password);
    dropSecurity(doc, lib);
    doc.encrypt(securityOptions(o));
    return doc.save();
  }

  /* Remove protection: open with the password, save with no security. */
  async function unlockPdf(bytes, password) {
    const lib = await loadPdfLib();
    const doc = await openPdf(bytes, password);
    dropSecurity(doc, lib);
    return doc.save();
  }

  const permissionsFrom = (flags) => ({
    printing: flags.print ? 'highResolution' : false,
    modifying: !!flags.modify,
    copying: !!flags.copy,
    annotating: !!flags.annotate,
    fillingForms: !!flags.forms,
    contentAccessibility: !!flags.access,
    documentAssembly: !!flags.assemble,
  });

  /* ============================================================
     Password presence and recovery
     ------------------------------------------------------------
     Recovery is a local dictionary attack: it tries candidate
     strings the user supplies (a wordlist, a PIN range, a custom
     list) against the file in this tab. It does not attack the
     AES key and it cannot make a weak password appear; the only
     honest claim is that it saves typing when the password is
     already guessable from a short list the user owns.
     ============================================================ */
  async function isPdfEncrypted(bytes) {
    const lib = await loadPdfLib();
    try {
      const probe = await lib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
      return !!probe.isEncrypted;
    } catch (err) {
      const bad = new Error('That file could not be read as a PDF.');
      bad.detail = err && err.message;
      throw bad;
    }
  }

  async function checkPdfPassword(bytes, password) {
    const lib = await loadPdfLib();
    try {
      const doc = await lib.PDFDocument.load(withTrailer(bytes), {
        password: String(password == null ? '' : password),
        updateMetadata: false,
      });
      return !!doc;
    } catch (err) {
      return false;
    }
  }

  const uniqueLines = (text) => String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  /* A short built-in list of the passwords that actually show up at the
     top of every breach corpus. It is deliberately small and ordered by
     how often it succeeds; a huge list would only make the scan slower. */
  const COMMON_PASSWORDS = [
    '123456', 'password', '12345678', 'qwerty', '123456789', '12345', '1234', '111111',
    '1234567', 'dragon', '123123', 'baseball', 'abc123', 'football', 'monkey', 'letmein',
    'shadow', 'master', '666666', 'qwertyuiop', '123321', 'mustang', '1234567890',
    'michael', '654321', 'superman', '1qaz2wsx', '7777777', '121212', '000000', 'qazwsx',
    '123qwe', 'killer', 'trustno1', 'jordan', 'jennifer', 'zxcvbnm', 'asdfgh', 'hunter',
    'buster', 'soccer', 'harley', 'batman', 'andrew', 'tigger', 'sunshine', 'iloveyou',
    '2000', 'charlie', 'robert', 'thomas', 'hockey', 'ranger', 'daniel', 'starwars',
    'klaster', '112233', 'george', 'computer', 'michelle', 'jessica', 'pepper', '1111',
    'zxcvbn', '555555', '11111111', '131313', 'freedom', '777777', 'pass', 'maggie',
    '159753', 'aaaaaa', 'ginger', 'princess', 'joshua', 'cheese', 'amanda', 'summer',
    'love', 'ashley', 'nicole', 'chelsea', 'biteme', 'matthew', 'access', 'yankees',
    '987654321', 'dallas', 'austin', 'thunder', 'taylor', 'matrix', 'welcome',
    'welcome1', 'admin', 'admin123', 'password1', 'password123', 'letmein123', 'test',
    'test123', 'demo', 'demo123', 'changeme', 'secret', 'guest', 'root', 'toor',
    'india', 'india123', 'krishna', 'ganesh', 'shiva', 'sai', 'omkar', 'ganpati',
    'mumbai', 'delhi', 'pune', 'bangalore', 'chennai', 'kolkata', 'hyderabad',
    'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
    'september', 'october', 'november', 'december', 'spring', 'autumn', 'winter',
    'northwind', 'acme', 'company', 'office', 'laptop', 'mobile', 'iphone', 'android',
    'qwerty123', 'asdf1234', 'zaq12wsx', '1q2w3e4r', '1q2w3e', 'qwe123', 'asd123',
  ];

  const fileStem = (name) => String(name || '')
    .replace(/^.*[\\/]/, '')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .trim();

  /* Turn a file name or metadata value into the words a person would
     actually put in a password: "Q4 Statement.pdf" → q4, statement,
     "q4statement". */
  const seedWords = (value) => {
    const stem = fileStem(value);
    if (!stem) return [];
    const parts = stem.split(/[^A-Za-z0-9]+/).filter(Boolean);
    const out = [];
    if (stem) out.push(stem);
    parts.forEach((part) => {
      out.push(part);
      part.split(/(?<=[a-z0-9])(?=[A-Z])/).forEach((piece) => { if (piece) out.push(piece); });
    });
    for (let i = 0; i < parts.length - 1; i++) {
      out.push(parts[i] + parts[i + 1]);
    }
    return out;
  };

  /* Build a de-duplicated list of guesses. Order matters: the user's
     custom guesses and their wordlist come first, then words derived
     from the file name, then the built-in common list, then simple
     mutations (case, digits, years, punctuation) and finally the PIN
     range. That is the "automatic" path used by Smart scan. */
  function candidateList(opts) {
    const o = opts || {};
    const seen = new Set();
    const out = [];
    const max = Math.max(1, Math.min(Number(o.max) || 200000, 500000));
    const add = (value) => {
      if (out.length >= max) return;
      const text = String(value == null ? '' : value);
      if (!text || text.length > 64 || /[\r\n]/.test(text)) return;
      if (seen.has(text)) return;
      seen.add(text);
      out.push(text);
    };

    uniqueLines(o.custom).forEach(add);

    const words = uniqueLines(o.dictionary);

    const seeded = [];
    (o.seeds || []).forEach((value) => {
      seedWords(value).forEach((word) => {
        if (word && !seeded.includes(word)) seeded.push(word);
      });
    });
    seeded.forEach(add);
    seeded.forEach((word) => { if (!words.includes(word)) words.push(word); });

    if (o.builtin) COMMON_PASSWORDS.forEach(add);

    if (o.mutations !== false) {
      const years = [];
      const now = new Date().getFullYear();
      for (let y = now; y >= now - 30; y--) years.push(String(y));
      const suffixes = ['', '!', '1', '123', '12', '01', '007', ...years];
      const bases = words.slice(0, 5000);
      bases.forEach((word) => {
        if (out.length >= max) return;
        const lower = word.toLowerCase();
        add(lower.toUpperCase());
        add(lower.charAt(0).toUpperCase() + lower.slice(1));
        add(lower + suffixes[0]);
        suffixes.slice(1).forEach((suffix) => add(word + suffix));
      });
    }

    if (o.pins) {
      const from = Math.max(0, Math.floor(Number(o.pinFrom) || 0));
      const to = Math.min(999999, Math.floor(Number(o.pinTo) || 9999));
      const width = Math.max(1, Math.min(6, Math.floor(Number(o.pinWidth) || String(to).length)));
      for (let n = from; n <= to; n++) {
        if (out.length >= max) break;
        add(String(n).padStart(width, '0'));
      }
    }

    return out;
  }

  /* Try candidates one by one. Each attempt is an independent parse, so
     this is slow on big files — the only honest speed-up is a smaller,
     better-ordered list. `signal` is an AbortSignal. */
  async function recoverPdfPassword(bytes, opts) {
    const o = opts || {};
    const lib = await loadPdfLib();
    const source = withTrailer(bytes);
    const candidates = Array.isArray(o.candidates) ? o.candidates : candidateList(o);
    const total = candidates.length;
    const started = Date.now();
    const signal = o.signal;
    const onProgress = typeof o.onProgress === 'function' ? o.onProgress : null;
    const budgetMs = Number(o.timeBudgetMs) || 0;

    if (!total) {
      return { found: false, password: null, attempts: 0, total: 0, cancelled: false, elapsedMs: 0, reason: 'no-candidates' };
    }

    for (let i = 0; i < total; i++) {
      if (signal && signal.aborted) {
        return { found: false, password: null, attempts: i, total, cancelled: true, elapsedMs: Date.now() - started };
      }
      const candidate = String(candidates[i]);
      let ok = false;
      try {
        const doc = await lib.PDFDocument.load(source, { password: candidate, updateMetadata: false });
        ok = !!doc;
      } catch (err) {
        ok = false;
      }
      if (ok) {
        if (onProgress) onProgress({ index: i + 1, total, candidate, found: true });
        return { found: true, password: candidate, attempts: i + 1, total, cancelled: false, elapsedMs: Date.now() - started };
      }
      if (onProgress && (i % 10 === 0 || i === total - 1)) {
        onProgress({ index: i + 1, total, candidate, found: false });
      }
      if (budgetMs && Date.now() - started > budgetMs) {
        return { found: false, password: null, attempts: i + 1, total, cancelled: false, elapsedMs: Date.now() - started, reason: 'time-budget' };
      }
      /* let the page paint between batches */
      if (i % 5 === 4) await new Promise((resolve) => setTimeout(resolve, 0));
    }

    return { found: false, password: null, attempts: total, total, cancelled: false, elapsedMs: Date.now() - started };
  }

  return {
    PDFLIB_URL,
    readPng, writePng,
    readPdf, writePdf, protectPdf, unlockPdf,
    isPdfEncrypted, checkPdfPassword, recoverPdfPassword, candidateList,
    COMMON_PASSWORDS, seedWords,
    permissionsFrom,
    loadPdfLib,
    dateInput,
  };
})();

if (typeof window !== 'undefined') window.FileTools = FileTools;
