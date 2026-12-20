/* ============================================================
   QuickDoc tools — batch generation engine
   One record feeds the same document renderer as a single doc.
   ============================================================ */
'use strict';

(function () {
  const XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
  const HISTORY_KEY = 'qdbulk-history-v1';
  const MAPPING_KEY = 'qdbulk-mappings-v1';
  const MAX_SAVE = 400;

  const PERSON_TARGETS = [
    { id: 'p:name', key: 'name', label: 'Full name', aliases: ['name', 'fullname', 'studentname', 'employeename', 'customername', 'guestname', 'participant', 'candidate', 'person', 'staffname', 'attendee'] },
    { id: 'p:code', key: 'code', label: 'Code / roll no.', aliases: ['code', 'empcode', 'employeecode', 'employeeid', 'staffid', 'rollno', 'rollnumber', 'studentid', 'enrollment', 'registrationno', 'regno', 'id'] },
    { id: 'p:designation', key: 'designation', label: 'Role / designation', aliases: ['designation', 'role', 'jobtitle', 'position', 'title', 'post', 'rank'] },
    { id: 'p:department', key: 'department', label: 'Department', aliases: ['department', 'dept', 'division', 'team', 'branch'] },
    { id: 'p:doj', key: 'doj', label: 'Date of joining', aliases: ['doj', 'joiningdate', 'dateofjoining', 'joinedon', 'startdate', 'admissiondate', 'enrollmentdate', 'dateofadmission'] },
    { id: 'p:dol', key: 'dol', label: 'Last working day', aliases: ['dol', 'lastworkingday', 'lastday', 'exitdate', 'dateofleaving', 'leavingdate', 'enddate'] },
    { id: 'p:email', key: 'email', label: 'Email', aliases: ['email', 'emailid', 'mail', 'emailaddress', 'emailaddress'] },
    { id: 'p:phone', key: 'phone', label: 'Phone', aliases: ['phone', 'mobile', 'phonenumber', 'contact', 'contactnumber', 'mobileno'] },
    { id: 'p:guardian', key: 'guardian', label: 'Parent / guardian', aliases: ['guardian', 'parent', 'parentname', 'guardianname', 'fathername', 'mothername'] },
    { id: 'p:location', key: 'location', label: 'Location', aliases: ['location', 'city', 'place', 'office', 'campus', 'branch'] },
    { id: 'p:pan', key: 'pan', label: 'PAN', aliases: ['pan', 'panno', 'pannumber'] },
    { id: 'p:bankName', key: 'bankName', label: 'Bank name', aliases: ['bank', 'bankname'] },
  ];
  const RECORD_TARGETS = [
    { id: 'r:date', key: 'date', label: 'Document date', aliases: ['date', 'documentdate', 'issuedate', 'dateofissue', 'certificatedate', 'letterdate', 'dated'] },
    { id: 'r:subject', key: 'subject', label: 'Subject line', aliases: ['subject', 'subjectline', 'regarding', 'topic'] },
    { id: 'r:refNo', key: 'refNo', label: 'Reference number', aliases: ['ref', 'refno', 'reference', 'referenceno', 'referencenumber', 'certificateno', 'serialno'] },
    { id: 'r:place', key: 'place', label: 'Place of issue', aliases: ['place', 'placeofissue', 'issueplace', 'city'] },
    { id: 'r:body', key: 'body', label: 'Body text / message', aliases: ['body', 'message', 'note', 'remarks', 'text', 'paragraph'] },
  ];

  const PACKS = [
    {
      id: 'joining',
      label: 'Employee joining',
      note: 'Offer, contract, welcome and onboarding paperwork',
      types: ['offerLetter', 'employmentContract', 'welcomeLetter', 'onboardingChecklist'],
    },
    {
      id: 'exit',
      label: 'Employee exit',
      note: 'Relieving, experience, no-dues and settlement',
      types: ['relieving', 'experience', 'noDues', 'fullFinalSettlement'],
    },
    {
      id: 'graduation',
      label: 'Student graduation',
      note: 'Completion certificate, marksheet and recommendation',
      types: ['courseCompletion', 'degree', 'completionCertificate', 'recommendationLetter'],
    },
    {
      id: 'admission',
      label: 'Student admission',
      note: 'Admission letter, fee receipt, bonafide and consent',
      types: ['admissionLetter', 'feeReceipt', 'bonafideStudentCert', 'consentForMinor'],
    },
    {
      id: 'event',
      label: 'Event registration',
      note: 'Invitation, participation certificate and appreciation',
      types: ['invitationPersonal', 'participationCertificate', 'appreciationCertificate'],
    },
    {
      id: 'visa',
      label: 'Visa application',
      note: 'Cover letter, sponsorship and accommodation support',
      types: ['studentVisaCover', 'sponsorshipLetter', 'accommodationProof', 'travelItineraryLetter'],
    },
  ];

  const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  function catalog() {
    if (window.QDWorkspace && QDWorkspace.catalog) return QDWorkspace.catalog();
    return [];
  }

  function typeInfo(type) {
    return catalog().find((t) => t.id === type) || { id: type, label: type, group: '', groupLabel: '', prefix: '' };
  }

  function docFields(type) {
    const info = catalog().find((t) => t.id === type);
    return (info && info.fields) || [];
  }

  function targetsFor(types, mode, fieldKeys) {
    const list = [];
    const fields = [];
    const seen = new Set();
    const allow = Array.isArray(fieldKeys) ? new Set(fieldKeys) : null;
    (types || []).forEach((type) => {
      docFields(type).forEach((f) => {
        if (seen.has(f.k)) return;
        if (allow && !allow.has(f.k)) return;
        seen.add(f.k);
        fields.push({ id: 'f:' + f.k, key: f.k, label: f.label || f.k, type: f.type || 'text', aliases: [f.k, f.label], field: true });
      });
    });
    if (mode !== 'cards') {
      PERSON_TARGETS.forEach((p) => list.push({ ...p }));
      fields.forEach((f) => list.push(f));
      RECORD_TARGETS.forEach((r) => list.push({ ...r }));
    } else {
      PERSON_TARGETS.filter((p) => ['p:name', 'p:designation', 'p:code', 'p:department', 'p:email'].includes(p.id)).forEach((p) => list.push({ ...p }));
    }
    return list;
  }

  /* ---------------- spreadsheet reading ---------------- */

  function parseCsv(text) {
    const src = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const head = src.split('\n')[0] || '';
    const candidates = [',', ';', '\t', '|'];
    let delim = ',';
    let best = -1;
    candidates.forEach((c) => {
      let count = 0;
      let quoted = false;
      for (const ch of head) {
        if (ch === '"') quoted = !quoted;
        else if (!quoted && ch === c) count++;
      }
      if (count > best) { best = count; delim = c; }
    });
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (quoted) {
        if (ch === '"') {
          if (src[i + 1] === '"') { cell += '"'; i++; }
          else quoted = false;
        } else cell += ch;
        continue;
      }
      if (ch === '"') { quoted = true; continue; }
      if (ch === delim) { row.push(cell.trim()); cell = ''; continue; }
      if (ch === '\n') {
        row.push(cell.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        row = []; cell = '';
        continue;
      }
      cell += ch;
    }
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
    return rows;
  }

  function matrixToTable(matrix) {
    const rows = (matrix || []).filter((r) => Array.isArray(r) && r.some((c) => String(c == null ? '' : c).trim() !== ''));
    if (!rows.length) return { headers: [], rows: [] };
    const rawHeaders = rows[0].map((h, i) => {
      const s = String(h == null ? '' : h).replace(/\s+/g, ' ').trim();
      return s || ('Column ' + (i + 1));
    });
    const used = new Map();
    const headers = rawHeaders.map((h) => {
      const count = (used.get(h) || 0) + 1;
      used.set(h, count);
      return count > 1 ? h + ' (' + count + ')' : h;
    });
    const body = rows.slice(1).map((r) => headers.map((_, i) => {
      const v = r[i];
      if (v instanceof Date && !isNaN(v)) {
        return v.getFullYear() + '-' + String(v.getMonth() + 1).padStart(2, '0') + '-' + String(v.getDate()).padStart(2, '0');
      }
      if (typeof v === 'number') return String(v);
      return String(v == null ? '' : v).trim();
    }));
    return { headers, rows: body };
  }

  async function readFile(file) {
    if (!file) throw new Error('No file selected.');
    const name = String(file.name || '');
    const ext = name.split('.').pop().toLowerCase();
    if (ext === 'csv' || ext === 'txt' || file.type === 'text/csv') {
      const text = await file.text();
      return matrixToTable(parseCsv(text));
    }
    if (ext !== 'xlsx' && ext !== 'xls') throw new Error('Use a CSV, XLSX or XLS file.');
    if (!window.XLSX) {
      if (typeof loadScriptOnce !== 'function') throw new Error('The spreadsheet reader could not load.');
      await loadScriptOnce(XLSX_URL);
    }
    const buffer = await file.arrayBuffer();
    const book = window.XLSX.read(buffer, { type: 'array' });
    const sheet = book.Sheets[book.SheetNames[0]];
    if (!sheet) throw new Error('That workbook has no sheets.');
    const X = window.XLSX;
    const ref = sheet['!ref'];
    if (!ref) return { headers: [], rows: [] };
    const range = X.utils.decode_range(ref);
    const matrix = [];
    for (let r = range.s.r; r <= range.e.r; r++) {
      const row = [];
      for (let c = range.s.c; c <= range.e.c; c++) {
        const cell = sheet[X.utils.encode_cell({ r, c })];
        if (!cell) { row.push(''); continue; }
        /* read date-formatted serials as plain calendar dates, avoiding timezone drift */
        const looksDate = cell.z
          ? /[ymd]/i.test(cell.z)
          : /(^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$)|([a-z]{3})/i.test(String(cell.w || ''));
        if (cell.t === 'n' && looksDate && cell.v > 20000 && cell.v < 80000 && X.SSF && X.SSF.parse_date_code) {
          const parsed = X.SSF.parse_date_code(cell.v);
          if (parsed && parsed.y) {
            row.push(parsed.y + '-' + String(parsed.m).padStart(2, '0') + '-' + String(parsed.d).padStart(2, '0'));
            continue;
          }
        }
        if (cell.v instanceof Date && !isNaN(cell.v)) {
          row.push(cell.v.getFullYear() + '-' + String(cell.v.getMonth() + 1).padStart(2, '0') + '-' + String(cell.v.getDate()).padStart(2, '0'));
        } else row.push(cell.v);
      }
      matrix.push(row);
    }
    return matrixToTable(matrix);
  }

  /* ---------------- mapping ---------------- */

  function guessMapping(headers, types, mode, fieldKeys) {
    const targets = targetsFor(types, mode, fieldKeys);
    const options = [];
    targets.forEach((t) => {
      const keys = [norm(t.key), norm(t.label), ...(t.aliases || []).map(norm)];
      headers.forEach((h) => {
        const n = norm(h);
        if (!n) return;
        let score = 0;
        if (n === norm(t.key)) score = 120;
        else if (n === norm(t.label)) score = 110;
        else if (keys.includes(n)) score = 100;
        else if (keys.some((k) => k.length > 2 && (n === k + 's' || n + 's' === k))) score = 94;
        else if (keys.some((k) => k.length > 2 && (n.startsWith(k) || k.startsWith(n)))) score = 80;
        else if (keys.some((k) => k.length > 3 && (n.includes(k) || k.includes(n)))) score = 62;
        if (score) options.push({ target: t.id, header: h, score });
      });
    });
    options.sort((a, b) => b.score - a.score);
    const mapping = {};
    const taken = new Set();
    const filled = new Set();
    options.forEach((o) => {
      if (filled.has(o.target) || taken.has(o.header)) return;
      filled.add(o.target);
      taken.add(o.header);
      mapping[o.target] = o.header;
    });
    return mapping;
  }

  function savedMappings() {
    try { return JSON.parse(localStorage.getItem(MAPPING_KEY)) || []; } catch (err) { return []; }
  }

  function signature(headers, types, mode) {
    return (mode || 'sheet') + '|' + (types || []).slice().sort().join('+') + '|' + (headers || []).join('|');
  }

  function findSavedMapping(headers, types, mode) {
    const sig = signature(headers, types, mode);
    const hit = savedMappings().find((m) => m.sig === sig);
    return hit ? hit.mapping : null;
  }

  function saveMapping(headers, types, mode, mapping) {
    const list = savedMappings();
    const sig = signature(headers, types, mode);
    const clean = Object.fromEntries(Object.entries(mapping).filter(([, v]) => v));
    const next = [{ sig, mapping: clean, at: new Date().toISOString() }, ...list.filter((m) => m.sig !== sig)].slice(0, 60);
    try { localStorage.setItem(MAPPING_KEY, JSON.stringify(next)); } catch (err) { /* ignore */ }
  }

  /* ---------------- records + validation ---------------- */

  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

  function parseDateValue(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return '';
    let m = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) {
      const d = new Date(+m[1], +m[2] - 1, +m[3]);
      return isNaN(d) ? '' : iso(d);
    }
    m = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
    if (m) {
      let year = +m[3];
      if (year < 100) year += year > 50 ? 1900 : 2000;
      const d = new Date(year, +m[2] - 1, +m[1]);
      return isNaN(d) ? '' : iso(d);
    }
    m = raw.match(/^(\d{1,2})[-\s]([a-zA-Z]{3,9})[-\s](\d{2,4})$/);
    if (m) {
      const mi = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
      if (mi >= 0) {
        let year = +m[3];
        if (year < 100) year += year > 50 ? 1900 : 2000;
        const d = new Date(year, mi, +m[1]);
        return isNaN(d) ? '' : iso(d);
      }
    }
    m = raw.match(/^([a-zA-Z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/);
    if (m) {
      const mi = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
      if (mi >= 0) {
        const d = new Date(+m[3], mi, +m[2]);
        return isNaN(d) ? '' : iso(d);
      }
    }
    const d = new Date(raw);
    return isNaN(d) ? '' : iso(d);
  }

  function iso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function valuesFor(row, headers, mapping) {
    const out = {};
    Object.entries(mapping || {}).forEach(([target, header]) => {
      const idx = headers.indexOf(header);
      out[target] = idx >= 0 ? String(row[idx] == null ? '' : row[idx]).trim() : '';
    });
    return out;
  }

  function validate(rows, headers, mapping, types, fieldKeys) {
    const targets = targetsFor(types, 'sheet', fieldKeys);
    const mapped = Object.keys(mapping || {}).filter((t) => mapping[t]);
    const seen = new Map();
    return rows.map((row, index) => {
      const values = valuesFor(row, headers, mapping);
      const errors = [];
      const warnings = [];
      if (!mapped.length) errors.push('Map at least one column.');
      else if (!mapping['p:name']) errors.push('Map the full name column.');
      const filled = mapped.filter((t) => String(values[t] || '').trim());
      if (mapped.length && !filled.length) errors.push('Every mapped column is empty.');
      if (mapping['p:name'] && !values['p:name']) errors.push('Missing full name.');
      if (mapping['r:date'] && values['r:date'] && !parseDateValue(values['r:date'])) errors.push('Date not recognised — use 2026-11-08 or 08/11/2026.');
      if (mapping['p:doj'] && values['p:doj'] && !parseDateValue(values['p:doj'])) warnings.push('Joining date not recognised.');
      const sig = mapped.map((t) => String(values[t] || '').toLowerCase()).join('|');
      const duplicate = filled.length ? seen.has(sig) : false;
      if (filled.length && !seen.has(sig)) seen.set(sig, index);
      const name = values['p:name'] || values[targets.find((t) => t.field && /name/i.test(t.key))?.id] || '';
      return {
        index,
        row,
        values,
        name,
        errors,
        warnings,
        duplicate,
        selected: !errors.length && !duplicate,
      };
    });
  }

  /* ---------------- filenames ---------------- */

  function fileToken(value) {
    return String(value || '')
      .normalize('NFKD')
      .replace(/[^\w\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^[-_]+|[-_]+$/g, '')
      .slice(0, 64) || 'document';
  }

  function shortDate(isoDate) {
    const d = parseDateValue(isoDate);
    if (!d) return '';
    const [y, m, day] = d.split('-');
    return day + '-' + MONTHS[+m - 1] + '-' + y;
  }

  function filenameFor(pattern, record, type, index, ref, date) {
    const info = typeInfo(type);
    const tokens = {
      name: record.values['p:name'] || record.name || 'record-' + (index + 1),
      code: record.values['p:code'] || '',
      doctype: info.label || type,
      type,
      date: shortDate(date) || shortDate(record.values['r:date']) || shortDate(new Date().toISOString().slice(0, 10)),
      ref: ref || '',
      index: String(index + 1).padStart(2, '0'),
    };
    Object.entries(record.values).forEach(([target, value]) => {
      if (!value) return;
      const key = target.replace(/^[pfr]:/, '');
      tokens[key] = value;
    });
    const rendered = String(pattern || '{name}_{doctype}')
      .replace(/\{([a-zA-Z0-9_]+)\}/g, (all, key) => {
        const value = tokens[key];
        if (value === undefined || value === '') return all.toLowerCase() === '{index}' ? tokens.index : '';
        if (key === 'date') return fileToken(value);
        return fileToken(value);
      })
      .replace(/_{2,}/g, '_')
      .replace(/^_+|_+$/g, '');
    return fileToken(rendered || (tokens.name + '-' + tokens.doctype));
  }

  /* ---------------- document building ---------------- */

  function clone(value) {
    try { return JSON.parse(JSON.stringify(value)); } catch (err) { return null; }
  }

  function buildDocs(opts) {
    const { types = [], headers = [], mapping = {}, records = [], date, template, refStart = 1, filenamePattern = '{name}_{doctype}', batchId = '', source = null } = opts;
    const wsSnap = window.QDWorkspace ? QDWorkspace.snapshot() : { brand: {} };
    const typeNames = source ? [source.type] : types;
    const year = (parseDateValue(date) || new Date().toISOString()).slice(0, 4);
    const counters = {};
    typeNames.forEach((type) => { counters[type] = Math.max(1, Number(refStart) || 1); });
    const usedNames = new Set();
    const result = [];

    records.filter((r) => r.selected).forEach((record, order) => {
      const person = {};
      Object.entries(record.values).forEach(([target, value]) => {
        if (!target.startsWith('p:') || !value) return;
        person[target.slice(2)] = value;
      });
      const recordDate = parseDateValue(record.values['r:date']) || date || new Date().toISOString().slice(0, 10);

      typeNames.forEach((type) => {
        const info = typeInfo(type);
        let doc;
        if (source && source.type === type) {
          const base = clone(source) || {};
          doc = base;
          doc.id = typeof uid === 'function' ? uid('doc') : 'doc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
          doc.fields = { ...(base.fields || {}) };
          doc.fields = { ...doc.fields };
          if (base.meta) doc.meta = { ...base.meta };
        } else {
          doc = typeof makeDoc === 'function' ? makeDoc(type, '') : null;
          if (!doc) return;
        }
        doc.type = type;
        if (type === 'payslip' || (typeof typeInfo(type).layout === 'string' && typeInfo(type).layout === 'payslip')) {
          doc.period = doc.period || (typeof currentKey === 'function' ? currentKey() : recordDate.slice(0, 7));
          const dim = typeof daysInMonth === 'function' ? daysInMonth(doc.period) : 30;
          doc.days = { inMonth: dim, paid: dim, worked: dim, lop: 0, ...(doc.days || {}) };
          if (!Array.isArray(doc.earnings)) doc.earnings = typeof DEFAULT_EARNINGS === 'function' ? DEFAULT_EARNINGS() : [];
          if (!Array.isArray(doc.deductions)) doc.deductions = typeof DEFAULT_DEDUCTIONS === 'function' ? DEFAULT_DEDUCTIONS() : [];
        }
        doc.employeeId = '';
        doc.employeeData = { ...(doc.employeeData || {}), ...person };
        if (person.doj) doc.employeeData.doj = parseDateValue(person.doj) || person.doj;

        const fields = { ...(doc.fields || {}) };
        Object.entries(record.values).forEach(([target, value]) => {
          if (!target.startsWith('f:') || value === '') return;
          const key = target.slice(2);
          const def = docFields(type).find((f) => f.k === key);
          fields[key] = def && def.type === 'date' ? (parseDateValue(value) || value) : value;
        });
        /* a row date also fills a certificate's own completion date field */
        const dateKeys = ['completedOn', 'completionDate', 'issuedOn', 'issueDate', 'certificateDate', 'dateOfIssue'];
        docFields(type).forEach((f) => {
          if (f.type === 'date' && !fields[f.k] && dateKeys.includes(f.k)) fields[f.k] = recordDate;
        });

        /* identity values double as field values so both roster tokens and direct fields work */
        /* mapped identity lives on the record; only declared template fields mirror it */
        const declared = new Set(docFields(type).map((f) => f.k));
        Object.entries(person).forEach(([key, value]) => {
          if (declared.has(key)) fields[key] = key === 'doj' || key === 'dol' ? (parseDateValue(value) || value) : value;
          else delete fields[key];
        });
        doc.fields = fields;
        doc.date = recordDate;
        if (record.values['r:subject']) doc.subject = record.values['r:subject'];
        if (record.values['r:body']) doc.body = record.values['r:body'];
        if (record.values['r:place']) doc.place = record.values['r:place'];
        else if (!doc.place) doc.place = (wsSnap.brand || {}).city || '';
        if (record.values['r:refNo']) doc.refNo = record.values['r:refNo'];
        else if (source) doc.refNo = '';
        else {
          const prefix = info.prefix || String(type).slice(0, 3).toUpperCase();
          doc.refNo = prefix + '/' + year + '/' + String(counters[type]++).padStart(3, '0');
        }
        if (template) doc.template = template;
        if (batchId) doc.batchId = batchId;
        doc.createdAt = new Date().toISOString();
        doc.updatedAt = doc.createdAt;
        doc.meta = {
          ...(doc.meta || {}),
          title: doc.meta && doc.meta.title ? doc.meta.title : (info.label + ' — ' + (person.name || 'record ' + (record.index + 1))),
          author: (doc.meta && doc.meta.author) || ((wsSnap.brand || {}).name || ''),
        };

        let filename = filenameFor(filenamePattern, record, type, order, doc.refNo, recordDate);
        let unique = filename;
        let n = 2;
        while (usedNames.has(unique.toLowerCase())) unique = filename + '-' + n++;
        usedNames.add(unique.toLowerCase());
        result.push({ doc, filename: unique + '.pdf', recordIndex: record.index, type });
      });
    });
    return result;
  }

  /* ---------------- PDF + ZIP export ---------------- */

  async function ensurePdfLibs() {
    if (!window.html2canvas) await loadScriptOnce(HTML2CANVAS_URL);
    if (!window.jspdf) await loadScriptOnce(JSPDF_URL);
  }

  async function docPdfEntries(items, onProgress) {
    await ensurePdfLibs();
    const { jsPDF } = window.jspdf;
    const entries = [];
    for (let i = 0; i < items.length; i++) {
      const { doc, filename } = items[i];
      const paper = typeof docPaper === 'function' ? docPaper(doc) : 'a4';
      const sheet = PAPERS[paper] || PAPERS.a4;
      const pdf = new jsPDF({ unit: 'mm', format: sheet.mm, orientation: 'p', compress: true });
      const meta = window.QDWorkspace ? QDWorkspace.meta(doc) : {};
      try { pdf.setProperties({ title: meta.title || filename, creator: 'QuickDoc tools' }); } catch (err) { /* ignore */ }
      const { canvases } = await rasterisePages(doc, paper, 2);
      canvases.forEach((canvas, page) => {
        if (page) pdf.addPage(sheet.mm, 'p');
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, sheet.mm[0], sheet.mm[1], undefined, 'FAST');
      });
      entries.push({ name: filename, bytes: new Uint8Array(pdf.output('arraybuffer')) });
      if (onProgress) onProgress(i + 1, items.length, filename);
      await new Promise((r) => setTimeout(r, 0));
    }
    return entries;
  }

  async function combinedPdf(items, onProgress) {
    await ensurePdfLibs();
    const { jsPDF } = window.jspdf;
    const sheet = PAPERS.a4;
    const pdf = new jsPDF({ unit: 'mm', format: sheet.mm, orientation: 'p', compress: true });
    try { pdf.setProperties({ title: 'QuickDoc batch', creator: 'QuickDoc tools' }); } catch (err) { /* ignore */ }
    let added = 0;
    for (let i = 0; i < items.length; i++) {
      const { doc } = items[i];
      const { canvases } = await rasterisePages(doc, 'a4', 2);
      canvases.forEach((canvas) => {
        if (added) pdf.addPage(sheet.mm, 'p');
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, sheet.mm[0], sheet.mm[1], undefined, 'FAST');
        added++;
      });
      if (onProgress) onProgress(i + 1, items.length, items[i].filename);
      await new Promise((r) => setTimeout(r, 0));
    }
    return pdf.output('blob');
  }

  /* store-only ZIP so no extra library is needed */
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function dosDateTime(date) {
    const d = date || new Date();
    const time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | (Math.floor(d.getSeconds() / 2) & 31);
    const day = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    return { time, day };
  }

  function zip(entries) {
    const enc = new TextEncoder();
    const chunks = [];
    const central = [];
    let offset = 0;
    const stamp = dosDateTime(new Date());
    entries.forEach(({ name, bytes }) => {
      const nameBytes = enc.encode(name);
      const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      const crc = crc32(data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0800, true);
      local.setUint16(8, 0, true);
      local.setUint16(10, stamp.time, true);
      local.setUint16(12, stamp.day, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, data.length, true);
      local.setUint32(22, data.length, true);
      local.setUint16(26, nameBytes.length, true);
      local.setUint16(28, 0, true);
      chunks.push(new Uint8Array(local.buffer), nameBytes, data);
      const dir = new DataView(new ArrayBuffer(46));
      dir.setUint32(0, 0x02014b50, true);
      dir.setUint16(4, 20, true);
      dir.setUint16(6, 20, true);
      dir.setUint16(8, 0x0800, true);
      dir.setUint16(10, 0, true);
      dir.setUint16(12, stamp.time, true);
      dir.setUint16(14, stamp.day, true);
      dir.setUint32(16, crc, true);
      dir.setUint32(20, data.length, true);
      dir.setUint32(24, data.length, true);
      dir.setUint16(28, nameBytes.length, true);
      dir.setUint16(30, 0, true);
      dir.setUint16(32, 0, true);
      dir.setUint16(34, 0, true);
      dir.setUint16(36, 0, true);
      dir.setUint32(38, 0, true);
      dir.setUint32(42, offset, true);
      central.push(new Uint8Array(dir.buffer), nameBytes);
      offset += 30 + nameBytes.length + data.length;
    });
    const centralSize = central.reduce((sum, c) => sum + c.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, offset, true);
    return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
  }

  /* ---------------- ID cards / badge print sheet ---------------- */

  async function cardsPdf(records, options) {
    if (!window.jspdf) await loadScriptOnce(JSPDF_URL);
    const { jsPDF } = window.jspdf;
    const opts = options || {};
    const perPage = opts.perPage === 10 ? 10 : 8;
    const cols = 2;
    const rows = perPage / cols;
    const pageW = 210;
    const pageH = 297;
    const margin = 10;
    const gap = 6;
    const cardW = (pageW - margin * 2 - gap * (cols - 1)) / cols;
    const cardH = (pageH - margin * 2 - gap * (rows - 1)) / rows;
    const brand = (window.QDWorkspace && QDWorkspace.snapshot().brand) || {};
    const accent = opts.accent || brand.accent || '#14315c';
    const hex = accent.replace('#', '');
    const rgb = [parseInt(hex.slice(0, 2), 16) || 20, parseInt(hex.slice(2, 4), 16) || 49, parseInt(hex.slice(4, 6), 16) || 92];

    const pdf = new jsPDF({ unit: 'mm', format: [pageW, pageH], orientation: 'p', compress: true });
    const list = records.filter((r) => r.selected);
    list.forEach((record, i) => {
      if (i > 0 && i % perPage === 0) pdf.addPage();
      const slot = i % perPage;
      const col = slot % cols;
      const row = Math.floor(slot / cols);
      const x = margin + col * (cardW + gap);
      const y = margin + row * (cardH + gap);

      pdf.setDrawColor(215, 215, 215);
      pdf.setLineWidth(0.2);
      pdf.roundedRect(x, y, cardW, cardH, 2.5, 2.5, 'S');
      pdf.setFillColor(rgb[0], rgb[1], rgb[2]);
      pdf.rect(x, y, cardW, 13, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.text(String(brand.shortName || brand.name || 'QUICKDOC').toUpperCase().slice(0, 34), x + 4, y + 8);

      pdf.setTextColor(30, 30, 30);
      const name = String(record.values['p:name'] || record.name || 'Name').trim();
      let size = 16;
      pdf.setFont('helvetica', 'bold');
      while (size > 8 && pdf.getTextWidth(name) > cardW - 10) { size--; pdf.setFontSize(size); }
      pdf.setFontSize(size);
      pdf.text(name, x + 5, y + 25, { maxWidth: cardW - 10 });

      let lineY = y + 30;
      const role = record.values['p:designation'] || '';
      if (role) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8.5);
        pdf.setTextColor(70, 70, 70);
        const lines = pdf.splitTextToSize(role, cardW - 10).slice(0, 2);
        pdf.text(lines, x + 5, lineY + 3);
        lineY += 3 + lines.length * 3.6;
      }
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(90, 90, 90);
      const code = record.values['p:code'] || '';
      if (code) pdf.text('ID  ' + code, x + 5, Math.min(y + cardH - 9, lineY + 6));
      const email = record.values['p:email'] || '';
      if (email) pdf.text(pdf.splitTextToSize(email, cardW - 10)[0], x + 5, Math.min(y + cardH - 4, lineY + 11));
      const dept = record.values['p:department'] || '';
      if (dept) {
        pdf.setTextColor(120, 120, 120);
        pdf.setFontSize(6.5);
        pdf.text(String(dept).slice(0, 44), x + 5, y + cardH - 2.5);
      }
      pdf.setDrawColor(200, 200, 200);
      pdf.setLineDashPattern([1, 1], 0);
      pdf.rect(x, y, cardW, cardH);
      pdf.setLineDashPattern([], 0);
    });
    return pdf.output('blob');
  }

  /* ---------------- batch history ---------------- */

  function history() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch (err) { return []; }
  }

  function addHistory(entry) {
    const list = history();
    const next = [{ ...entry, at: new Date().toISOString() }, ...list].slice(0, 12);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); } catch (err) { /* ignore */ }
    return next;
  }

  function removeHistory(id) {
    const next = history().filter((h) => h.id !== id);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); } catch (err) { /* ignore */ }
    return next;
  }

  /* ---------------- Bulk Studio v2 engine (Files -> CSV, Transforms, Sequences, Drift, Print Sheets) ---------------- */

  const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';

  const STUDIO_SYNONYMS = {
    'p:name': ['name', 'full name', 'fullname', 'candidate', 'candidate name', 'student', 'student name', 'employee', 'employee name', 'recipient', 'recipient name', 'person', 'staff name', 'participant'],
    'p:code': ['code', 'id', 'emp id', 'employee id', 'cert no', 'certificate no', 'certificate number', 'serial', 'serial no', 'roll no', 'roll number', 'reg no', 'registration no', 'badge id', 'member id'],
    'p:email': ['email', 'e mail', 'email address', 'mail', 'work email', 'personal email'],
    'p:phone': ['phone', 'mobile', 'tel', 'telephone', 'contact', 'contact number', 'phone number'],
    'p:department': ['department', 'dept', 'team', 'division', 'unit', 'course', 'program', 'branch', 'stream'],
    'p:designation': ['designation', 'role', 'title', 'job title', 'position', 'grade', 'rank', 'award', 'achievement'],
    'p:doj': ['doj', 'joining date', 'join date', 'start date', 'date of joining', 'hired on', 'effective date'],
    'r:date': ['date', 'issue date', 'issued on', 'completion date', 'completed on', 'certificate date', 'doc date'],
    'r:refNo': ['ref', 'ref no', 'reference', 'reference no', 'document no', 'slip no', 'serial', 'certificate no'],
    'r:place': ['place', 'city', 'location', 'branch', 'campus', 'office'],
    'r:subject': ['subject', 'title', 'heading', 'memo title'],
    'f:amount': ['amount', 'amt', 'total', 'salary', 'ctc', 'stipend', 'fee', 'fees', 'gross', 'pay', 'invoice total', 'grand total'],
  };

  function normHeader(raw) {
    return String(raw || '')
      .replace(/^\{\{|\}\}$/g, '')
      .replace(/^\{|\}$/g, '')
      .replace(/^[pfr]:/i, '')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function decodeBytesAuto(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (u8.length >= 3 && u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) {
      return { text: new TextDecoder('utf-8').decode(u8.subarray(3)), encoding: 'utf-8-bom' };
    }
    if (u8.length >= 2 && u8[0] === 0xff && u8[1] === 0xfe) {
      return { text: new TextDecoder('utf-16le').decode(u8.subarray(2)), encoding: 'utf-16le' };
    }
    if (u8.length >= 2 && u8[0] === 0xfe && u8[1] === 0xff) {
      return { text: new TextDecoder('utf-16be').decode(u8.subarray(2)), encoding: 'utf-16be' };
    }
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(u8), encoding: 'utf-8' };
    } catch (err) {
      return { text: new TextDecoder('windows-1252').decode(u8), encoding: 'windows-1252' };
    }
  }

  function countSep(line, sep) {
    let inQuotes = false;
    let count = 0;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') i++;
        else inQuotes = !inQuotes;
      } else if (!inQuotes && ch === sep) {
        count++;
      }
    }
    return count;
  }

  function detectDelimiter(sample) {
    const lines = String(sample || '').replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim()).slice(0, 12);
    if (!lines.length) return ',';
    const seps = [',', ';', '\t', '|'];
    let best = ',';
    let bestScore = -1;
    seps.forEach((sep) => {
      const counts = lines.map((l) => countSep(l, sep));
      if (!counts.some((c) => c > 0)) return;
      const avg = counts.reduce((a, b) => a + b, 0) / counts.length;
      const variance = counts.reduce((a, b) => a + Math.abs(b - avg), 0);
      const score = avg * 10 - variance;
      if (score > bestScore) { bestScore = score; best = sep; }
    });
    return best;
  }

  function parseDelimitedAuto(text, forcedDelim) {
    const delimiter = forcedDelim || detectDelimiter(text);
    const src = String(text || '').replace(/\uFEFF/g, '');
    const matrix = [];
    let row = [];
    let cell = '';
    let inQuotes = false;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (inQuotes) {
        if (ch === '"') {
          if (src[i + 1] === '"') { cell += '"'; i++; }
          else inQuotes = false;
        } else cell += ch;
        continue;
      }
      if (ch === '"') inQuotes = true;
      else if (ch === delimiter) { row.push(cell); cell = ''; }
      else if (ch === '\r') { if (src[i + 1] === '\n') i++; row.push(cell); matrix.push(row); row = []; cell = ''; }
      else if (ch === '\n') { row.push(cell); matrix.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell.length || row.length) { row.push(cell); matrix.push(row); }
    const nonEmpty = matrix.filter((r) => r.some((v) => String(v || '').trim() !== ''));
    if (!nonEmpty.length) return { headers: [], rows: [], delimiter, raggedRowIndices: [] };
    const headers = nonEmpty[0].map((h, i) => String(h || '').trim() || ('Column ' + (i + 1)));
    const raggedRowIndices = [];
    const rows = nonEmpty.slice(1).map((r, idx) => {
      if (r.length !== headers.length) raggedRowIndices.push(idx);
      const out = headers.map((_, c) => (r[c] == null ? '' : String(r[c]).trim()));
      for (let extra = headers.length; extra < r.length; extra++) out.push(String(r[extra] || '').trim());
      return out;
    });
    return { headers, rows, delimiter, raggedRowIndices };
  }

  function parseJsonRecords(text) {
    const data = JSON.parse(text);
    const list = Array.isArray(data) ? data : (Array.isArray(data && data.records) ? data.records : []);
    if (!list.length) return { headers: [], rows: [], delimiter: 'json', encoding: 'utf-8', raggedRowIndices: [] };
    const hSet = new Set();
    list.forEach((item) => {
      if (item && typeof item === 'object') Object.keys(item).forEach((k) => hSet.add(k));
    });
    const headers = Array.from(hSet);
    const rows = list.map((item) => headers.map((h) => (item && item[h] != null ? String(item[h]) : '')));
    return { headers, rows, delimiter: 'json', encoding: 'utf-8', raggedRowIndices: [] };
  }

  async function parseRecordsInput(fileOrText, nameHint) {
    if (typeof fileOrText === 'string') {
      const trimmed = fileOrText.trim();
      if (!trimmed) return { name: nameHint || 'pasted.csv', headers: [], rows: [], delimiter: ',', encoding: 'utf-8', raggedRowIndices: [] };
      if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
        const res = parseJsonRecords(trimmed);
        return { name: nameHint || 'pasted.json', ...res };
      }
      const res = parseDelimitedAuto(trimmed);
      return { name: nameHint || 'pasted.csv', encoding: 'utf-8', ...res };
    }
    const file = fileOrText;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (ext === 'xlsx' || ext === 'xls' || ext === 'ods') {
      const tbl = await readFile(file);
      return { name: tbl.name, headers: tbl.headers, rows: tbl.rows, delimiter: ',', encoding: 'utf-8', raggedRowIndices: [] };
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const decoded = decodeBytesAuto(bytes);
    if (ext === 'json' || decoded.text.trim().startsWith('[')) {
      const res = parseJsonRecords(decoded.text);
      return { name: file.name, ...res, encoding: decoded.encoding };
    }
    const res = parseDelimitedAuto(decoded.text);
    return { name: file.name, encoding: decoded.encoding, ...res };
  }

  function escapeCsvCell(val, delimiter, neutralizeFormulas) {
    let s = String(val == null ? '' : val);
    if (neutralizeFormulas && /^[=+\-@]/.test(s)) s = "'" + s;
    if (s.includes('"') || s.includes('\n') || s.includes('\r') || s.includes(delimiter)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function buildCsv(headers, rows, opts) {
    const o = { delimiter: ',', includeBom: true, neutralizeFormulas: true, ...(opts || {}) };
    const head = headers.map((h) => escapeCsvCell(h, o.delimiter, false)).join(o.delimiter);
    const body = rows.map((r) => headers.map((_, idx) => escapeCsvCell(r[idx] == null ? '' : r[idx], o.delimiter, o.neutralizeFormulas)).join(o.delimiter));
    const joined = [head, ...body].join('\r\n');
    return (o.includeBom ? '\uFEFF' : '') + joined;
  }

  function applyTransform(raw, rule) {
    let val = String(raw == null ? '' : raw);
    if (!rule || rule.kind === 'none') return val;
    if (!val.trim() && rule.fallbackValue) return rule.fallbackValue;
    switch (rule.kind) {
      case 'trim': val = val.replace(/\s+/g, ' ').trim(); break;
      case 'uppercase': val = val.trim().toUpperCase(); break;
      case 'lowercase': val = val.trim().toLowerCase(); break;
      case 'titlecase': val = val.trim().replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()); break;
      case 'date_iso': val = parseDateValue(val) || val.trim(); break;
      case 'currency': {
        const cleaned = val.replace(/[^0-9.-]/g, '');
        const num = Number(cleaned);
        val = cleaned !== '' && Number.isFinite(num) ? num.toFixed(2) : val.trim();
        break;
      }
      case 'regex':
        if (rule.pattern) {
          try {
            const m = val.match(new RegExp(rule.pattern));
            if (m) val = m[1] != null ? m[1] : m[0];
          } catch (err) { /* keep original on invalid regex */ }
        }
        break;
      case 'fallback':
        if (!val.trim() && rule.fallbackValue) val = rule.fallbackValue;
        break;
    }
    if (!val.trim() && rule.fallbackValue) return rule.fallbackValue;
    return val;
  }

  function autoMapWithConfidence(headers, targets, existingOverrides) {
    const overrides = existingOverrides || {};
    const used = new Set(Object.values(overrides).filter((h) => h && headers.includes(h)));
    return targets.map((t) => {
      const targetId = t.id || t.key;
      if (overrides[targetId] && headers.includes(overrides[targetId])) {
        return { targetId, label: t.label, required: !!t.required, sourceColumn: overrides[targetId], confidence: 'High', score: 1, reason: 'Manual override', transform: { kind: 'trim' } };
      }
      const nKey = normHeader(targetId);
      const nLabel = normHeader(t.label);
      const syns = STUDIO_SYNONYMS[targetId] || STUDIO_SYNONYMS['p:' + nKey] || STUDIO_SYNONYMS['f:' + nKey] || STUDIO_SYNONYMS['r:' + nKey] || [];
      let bestH = '';
      let bestScore = 0;
      let reason = 'Unmapped';
      headers.forEach((h) => {
        if (used.has(h)) return;
        const nH = normHeader(h);
        if (!nH) return;
        let score = 0;
        let r = '';
        if (nH === nKey || nH === nLabel) { score = 1; r = 'Exact match'; }
        else if (syns.includes(nH)) { score = 0.92; r = 'Synonym match'; }
        else if (syns.some((s) => nH.includes(s) || s.includes(nH))) { score = 0.72; r = 'Partial synonym'; }
        else {
          const kToks = nKey.split(' ').filter(Boolean);
          const hToks = nH.split(' ').filter(Boolean);
          const overlap = hToks.filter((x) => kToks.includes(x) || nLabel.includes(x)).length;
          if (overlap) { score = Math.min(0.8, 0.48 + (overlap / Math.max(hToks.length, 1)) * 0.3); r = 'Token overlap'; }
        }
        if (score > bestScore) { bestScore = score; bestH = h; reason = r; }
      });
      if (bestScore >= 0.45 && bestH) {
        used.add(bestH);
        return {
          targetId,
          label: t.label,
          required: !!t.required,
          sourceColumn: bestH,
          confidence: bestScore >= 0.85 ? 'High' : 'Review',
          score: bestScore,
          reason,
          transform: { kind: nKey.includes('date') || nKey === 'doj' ? 'date_iso' : (nKey.includes('amount') || nKey === 'amt' || nKey === 'total' ? 'currency' : 'trim') },
        };
      }
      return { targetId, label: t.label, required: !!t.required, sourceColumn: '', confidence: 'Unmapped', score: 0, reason: 'Unmapped', transform: { kind: 'trim' } };
    });
  }

  function generateSequenceIds(rows, headers, rule) {
    if (!rule || !rule.enabled) {
      return { ids: rows.map(() => ''), dryRun: { enabled: false, firstId: '', lastId: '', totalGenerated: 0, nextResumeNumber: (rule && rule.startNumber) || 1, collisions: [], overflowError: '' } };
    }
    const startBase = rule.resumeFrom != null && Number.isFinite(Number(rule.resumeFrom))
      ? Math.max(0, Math.floor(Number(rule.resumeFrom)))
      : Math.max(0, Math.floor(Number(rule.startNumber) || 1));
    const step = Math.max(1, Math.floor(Number(rule.step) || 1));
    const pad = Math.max(0, Math.min(12, Math.floor(Number(rule.zeroPad) || 0)));
    const groupIdx = rule.groupByHeader ? headers.indexOf(rule.groupByHeader) : -1;
    const existingSet = new Set((rule.existingIds || []).map((x) => String(x || '').trim()).filter(Boolean));
    const seen = new Set();
    const collisions = [];
    const groupCounters = new Map();
    let globalCounter = startBase;
    let overflowError = '';

    const ids = rows.map((row, rowIndex) => {
      const hasContent = row.some((c) => String(c || '').trim() !== '');
      if (rule.scope === 'skip_blank' && !hasContent) return '';
      let num;
      if (rule.scope === 'group_by' && groupIdx >= 0) {
        const gKey = String(row[groupIdx] || 'DEFAULT').trim() || 'DEFAULT';
        num = groupCounters.has(gKey) ? groupCounters.get(gKey) : startBase;
        if (num + step > Number.MAX_SAFE_INTEGER) { overflowError = 'Counter overflow at row ' + (rowIndex + 1); return ''; }
        groupCounters.set(gKey, num + step);
      } else {
        num = globalCounter;
        if (num + step > Number.MAX_SAFE_INTEGER) { overflowError = 'Counter overflow at row ' + (rowIndex + 1); return ''; }
        globalCounter += step;
      }
      const digits = pad > 0 ? String(num).padStart(pad, '0') : String(num);
      const id = String(rule.prefix || '') + digits + String(rule.suffix || '');
      if (existingSet.has(id) || seen.has(id)) {
        collisions.push({ rowIndex, id, reason: existingSet.has(id) ? 'Matches existing record ID' : 'Duplicate ID in batch' });
      }
      seen.add(id);
      return id;
    });
    const nonEmpty = ids.filter(Boolean);
    return {
      ids,
      dryRun: {
        enabled: true,
        firstId: nonEmpty[0] || '',
        lastId: nonEmpty[nonEmpty.length - 1] || '',
        totalGenerated: nonEmpty.length,
        nextResumeNumber: globalCounter,
        collisions,
        overflowError,
      },
    };
  }

  function extractTokens(templateText) {
    const out = new Set();
    const re = /\{\{?\s*([a-zA-Z0-9_.:-]+)\s*\}\}?/g;
    let m;
    while ((m = re.exec(String(templateText || '')))) out.add(m[1]);
    return Array.from(out);
  }

  function inspectBatchQuality(rows, headers, mappingList, templateTokens, raggedRowIndices, sequenceRule) {
    const issues = [];
    const usedCols = new Set(mappingList.filter((m) => m.sourceColumn).map((m) => m.sourceColumn));
    const mappedKeys = new Set(mappingList.filter((m) => m.sourceColumn).map((m) => m.targetId.replace(/^[pfr]:/, '')));
    if (sequenceRule && sequenceRule.enabled && sequenceRule.targetField) {
      mappedKeys.add(sequenceRule.targetField.replace(/^[pfr]:/, ''));
    }
    const unusedTokens = (templateTokens || []).filter((tok) => !mappedKeys.has(tok) && !mappedKeys.has(tok.replace(/^[pfr]:/, '')));
    const unmappedColumns = (headers || []).filter((h) => !usedCols.has(h));

    (raggedRowIndices || []).forEach((idx) => {
      issues.push({ rowIndex: idx, severity: 'warning', code: 'RAGGED_ROW', message: 'Row ' + (idx + 1) + ' column count differs from header.' });
    });
    if (unusedTokens.length || unmappedColumns.length) {
      issues.push({
        rowIndex: -1,
        severity: 'warning',
        code: 'TEMPLATE_DRIFT',
        message: 'Template drift: ' + unusedTokens.length + ' unused token(s), ' + unmappedColumns.length + ' unmapped column(s).',
      });
    }

    const seq = generateSequenceIds(rows, headers, sequenceRule);
    if (seq.dryRun.overflowError) issues.push({ rowIndex: -1, severity: 'error', code: 'SEQUENCE_OVERFLOW', message: seq.dryRun.overflowError });
    seq.dryRun.collisions.forEach((c) => {
      issues.push({ rowIndex: c.rowIndex, severity: 'error', code: 'SEQUENCE_COLLISION', message: 'Row ' + (c.rowIndex + 1) + ': colliding ID "' + c.id + '" (' + c.reason + ').' });
    });

    const seenKeys = new Map();
    const nonLatinScript = /[\u0900-\u097F\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF\u0600-\u06FF]/;
    let hasNonLatin = false;

    rows.forEach((r, rowIndex) => {
      mappingList.forEach((m) => {
        if (!m.sourceColumn) return;
        const cIdx = headers.indexOf(m.sourceColumn);
        const val = applyTransform(cIdx >= 0 ? r[cIdx] : '', m.transform);
        if (nonLatinScript.test(val)) hasNonLatin = true;
        if (m.required && !val.trim()) {
          issues.push({ rowIndex, severity: 'error', code: 'MISSING_REQUIRED', message: 'Row ' + (rowIndex + 1) + ': missing "' + m.label + '".' });
        }
        const limit = /name/i.test(m.targetId) ? 44 : 110;
        if (val.length > limit) {
          issues.push({ rowIndex, severity: 'warning', code: 'TEXT_OVERFLOW', message: 'Row ' + (rowIndex + 1) + ': "' + m.label + '" (' + val.length + ' chars) may wrap/clip.' });
        }
        if (/email|code|ref/i.test(m.targetId) && val.trim()) {
          const sig = m.targetId + ':' + val.trim().toLowerCase();
          if (seenKeys.has(sig)) {
            issues.push({ rowIndex, severity: 'warning', code: 'DUPLICATE_KEY', message: 'Row ' + (rowIndex + 1) + ': duplicate ' + m.label + ' "' + val + '".' });
          } else seenKeys.set(sig, rowIndex);
        }
      });
    });

    return {
      issues,
      drift: { unusedTokens, unmappedColumns },
      dryRun: seq.dryRun,
      ids: seq.ids,
      hasNonLatin,
    };
  }

  function computeLayoutFingerprint(rawText) {
    const skel = String(rawText || '')
      .split(/\r?\n/)
      .slice(0, 18)
      .map((l) => l.replace(/[0-9]+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 32))
      .filter(Boolean)
      .join('|');
    let hash = 2166136261;
    for (let i = 0; i < skel.length; i++) {
      hash ^= skel.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return 'TPL-' + (hash >>> 0).toString(16).toUpperCase().padStart(6, '0');
  }

  function extractStructuredFields(rawText, fileName) {
    const text = String(rawText || '').replace(/\r\n?/g, '\n');
    const fields = { file_name: fileName || '' };
    text.split('\n').forEach((line) => {
      const m = line.match(/^\s*([A-Za-z][A-Za-z0-9\s/._-]{1,36}?)\s*[:\-–]\s+(.+?)\s*$/);
      if (!m) return;
      const k = normHeader(m[1]).replace(/\s+/g, '_');
      const v = m[2].trim();
      if (k && v && !fields[k]) fields[k] = v;
    });
    if (!fields.email) {
      const em = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      if (em) fields.email = em[0];
    }
    if (!fields.phone) {
      const ph = text.match(/(?:\+?\d{1,3}[\s.-]?)?\(?\d{3,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}/);
      if (ph && ph[0].replace(/\D/g, '').length >= 9) fields.phone = ph[0].trim();
    }
    if (!fields.date) {
      const dt = text.match(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/);
      if (dt) fields.date = parseDateValue(dt[1]) || dt[1];
    }
    if (!fields.amount) {
      const amt = text.match(/(?:total|amount|salary|net\s*pay|grand\s*total|₹|\$|€|£)\s*[:\-]?\s*([₹$€£]?\s*[\d,]+(?:\.\d{1,2})?)/i);
      if (amt) fields.amount = amt[1].trim();
    }
    if (!fields.id && !fields.certificate_no) {
      const cid = text.match(/(?:cert(?:ificate)?\s*(?:no|number|#)|id|roll\s*no|ref(?:erence)?)\s*[:#\-]?\s*([A-Z0-9][A-Z0-9\/\-_]{2,24})/i);
      if (cid) fields.id = cid[1].trim();
    }
    return { fingerprint: computeLayoutFingerprint(text), fields };
  }

  /** Mine recurring labels & pattern columns across all added files and normalize values. */
  function discoverBatchSchema(fileItems) {
    const done = (fileItems || []).filter((f) => f && f.status === 'done');
    const freq = new Map();
    const skip = new Set(['file_name', 'layout_group']);

    done.forEach((f) => {
      // Also mine loose "Label Value" lines where OCR dropped the colon if that label exists in another file
      Object.keys(f.fields || {}).forEach((k) => {
        if (!skip.has(k) && String(f.fields[k] || '').trim()) {
          freq.set(k, (freq.get(k) || 0) + 1);
        }
      });
    });

    // If a label was found in >=1 files, try fuzzy-line fallback in remaining files missing that field
    const discoveredCols = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => k)
      .slice(0, 14);

    discoveredCols.forEach((col) => {
      const labelWords = col.replace(/_/g, '\\s+');
      const re = new RegExp('^\\s*' + labelWords + '\\s*(?:[:\\-–#]|\\s{2,})\\s*(.+?)\\s*$', 'im');
      done.forEach((f) => {
        if (f.fields[col]) return;
        const m = String(f.rawText || '').match(re);
        if (m && m[1]) f.fields[col] = m[1].trim();
      });
    });

    return {
      columns: ['file_name', 'layout_group'].concat(discoveredCols),
      patternColumns: discoveredCols,
    };
  }

  async function extractDocxText(buffer) {
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);
    let eocd = -1;
    for (let i = Math.max(0, bytes.length - 65557); i <= bytes.length - 22; i++) {
      if (view.getUint32(i, true) === 0x06054b50) eocd = i;
    }
    if (eocd < 0) throw new Error('Invalid DOCX container.');
    const cdOffset = view.getUint32(eocd + 16, true);
    const total = view.getUint16(eocd + 10, true);
    let cursor = cdOffset;
    const dec = new TextDecoder();
    for (let n = 0; n < total && cursor + 46 <= bytes.length; n++) {
      if (view.getUint32(cursor, true) !== 0x02014b50) break;
      const compMethod = view.getUint16(cursor + 10, true);
      const compSize = view.getUint32(cursor + 20, true);
      const nameLen = view.getUint16(cursor + 28, true);
      const extraLen = view.getUint16(cursor + 30, true);
      const commentLen = view.getUint16(cursor + 32, true);
      const localOffset = view.getUint32(cursor + 42, true);
      const fname = dec.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
      cursor += 46 + nameLen + extraLen + commentLen;
      if (fname !== 'word/document.xml') continue;
      const lName = view.getUint16(localOffset + 26, true);
      const lExtra = view.getUint16(localOffset + 28, true);
      const start = localOffset + 30 + lName + lExtra;
      const compressed = bytes.subarray(start, start + compSize);
      let xmlBytes;
      if (compMethod === 0) xmlBytes = compressed;
      else if (compMethod === 8 && typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('deflate-raw');
        const writer = ds.writable.getWriter();
        writer.write(compressed);
        writer.close();
        xmlBytes = new Uint8Array(await new Response(ds.readable).arrayBuffer());
      } else throw new Error('Unsupported DOCX compression.');
      return dec.decode(xmlBytes).replace(/<w:p\b[^>]*>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<[^>]+>/g, '').replace(/\n{2,}/g, '\n').trim();
    }
    return '';
  }

  async function ensureTesseract() {
    if (window.Tesseract) return window.Tesseract;
    await loadScriptOnce(TESSERACT_URL);
    if (!window.Tesseract) throw new Error('OCR engine could not start.');
    return window.Tesseract;
  }

  async function ocrImageOrCanvas(source, lang) {
    const T = await ensureTesseract();
    const worker = await T.createWorker(lang || 'eng', 1);
    try {
      const res = await worker.recognize(source);
      return ((res && res.data && res.data.text) || '').replace(/\u000c/g, '').trim();
    } finally {
      try { await worker.terminate(); } catch (err) { /* ignore */ }
    }
  }

  async function extractFileToRecord(file, opts) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const password = opts && opts.password;
    const lang = (opts && opts.ocrLang) || 'eng';
    let rawText = '';
    let ocrUsed = false;
    let pageCount = 1;

    if (ext === 'docx') {
      rawText = await extractDocxText(await file.arrayBuffer());
    } else if (ext === 'pdf') {
      const engine = window.PDFStudioEngine;
      if (!engine) throw new Error('PDF engine unavailable.');
      const pdfjs = await engine.pdfjs();
      const bytes = new Uint8Array(await file.arrayBuffer());
      let reader;
      try {
        reader = await pdfjs.getDocument({ data: bytes, password: password || undefined }).promise;
      } catch (err) {
        if (err && (err.name === 'PasswordException' || err.code === 1 || err.code === 2)) {
          const pwErr = new Error('Password required for ' + file.name);
          pwErr.code = 'PASSWORD_REQUIRED';
          throw pwErr;
        }
        throw err;
      }
      pageCount = reader.numPages || 1;
      const chunks = [];
      for (let p = 1; p <= Math.min(pageCount, 8); p++) {
        let txt = '';
        try { txt = String(await engine.textOf(reader, p) || '').trim(); } catch (err) { txt = ''; }
        if (!txt && opts && opts.allowOcr !== false) {
          try {
            const { canvas } = await engine.renderPage(reader, p, 1.5);
            txt = await ocrImageOrCanvas(canvas, lang);
            ocrUsed = true;
            canvas.width = 0; canvas.height = 0;
          } catch (err) { /* page unreadable */ }
        }
        if (txt) chunks.push(txt);
      }
      rawText = chunks.join('\n\n');
    } else if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
      const url = URL.createObjectURL(file);
      try {
        rawText = await ocrImageOrCanvas(url, lang);
        ocrUsed = true;
      } finally {
        URL.revokeObjectURL(url);
      }
    } else {
      const decoded = decodeBytesAuto(new Uint8Array(await file.arrayBuffer()));
      rawText = decoded.text;
    }

    const { fingerprint, fields } = extractStructuredFields(rawText, file.name);
    return { rawText, ocrUsed, pageCount, fingerprint, fields };
  }

  function escapeHtmlText(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  async function renderCustomTemplateToCanvas(htmlTemplate, values, scale) {
    const filled = String(htmlTemplate || '').replace(/\{\{?\s*([a-zA-Z0-9_.:-]+)\s*\}\}?/g, (_, k) => {
      const v = values[k] != null ? values[k] : (values[k.replace(/^[pfr]:/, '')] || '');
      return escapeHtmlText(v);
    });
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;min-height:1123px;padding:42px;background:#ffffff;color:#111827;font-family:"Noto Sans","Noto Sans Devanagari","Noto Sans CJK SC","Noto Sans Arabic",system-ui,sans-serif;box-sizing:border-box;overflow-wrap:anywhere;';
    host.innerHTML = filled;
    document.body.appendChild(host);
    try {
      await ensurePdfLibs();
      return await window.html2canvas(host, { scale: scale || 1.6, backgroundColor: '#ffffff', useCORS: true });
    } finally {
      host.remove();
    }
  }

  async function printSheetsPdf(items, options, onProgress) {
    await ensurePdfLibs();
    const { jsPDF } = window.jspdf;
    const opts = options || {};
    const layout = opts.layout === '4up' ? 4 : opts.layout === '2up' ? 2 : 1;
    const cols = layout === 4 ? 2 : 1;
    const rowsPerPage = layout === 1 ? 1 : 2;
    const sheet = PAPERS.a4;
    const pdf = new jsPDF({ unit: 'mm', format: sheet.mm, orientation: 'p', compress: true });
    const margin = layout === 1 ? 0 : 8;
    const gap = layout === 1 ? 0 : 5;
    const cellW = (sheet.mm[0] - margin * 2 - gap * (cols - 1)) / cols;
    const cellH = (sheet.mm[1] - margin * 2 - gap * (rowsPerPage - 1)) / rowsPerPage;

    for (let i = 0; i < items.length; i++) {
      if (opts.shouldCancel && opts.shouldCancel()) throw new Error('CANCELLED');
      while (opts.shouldPause && opts.shouldPause()) {
        if (opts.shouldCancel && opts.shouldCancel()) throw new Error('CANCELLED');
        await new Promise((r) => setTimeout(r, 100));
      }
      if (i > 0 && i % layout === 0) pdf.addPage(sheet.mm, 'p');
      const slot = i % layout;
      const col = slot % cols;
      const row = Math.floor(slot / cols);
      const x = margin + col * (cellW + gap);
      const y = margin + row * (cellH + gap);

      const item = items[i];
      let canvas;
      if (item.customHtml) {
        canvas = await renderCustomTemplateToCanvas(item.customHtml, item.flatValues || {}, 1.6);
      } else {
        const res = await rasterisePages(item.doc, 'a4', layout === 1 ? 2 : 1.35);
        canvas = res.canvases[0];
      }
      if (canvas) {
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', x, y, cellW, cellH, undefined, 'FAST');
        canvas.width = 0; canvas.height = 0;
      }
      if (layout > 1) {
        pdf.setDrawColor(200, 205, 215);
        pdf.setLineDashPattern([1, 1], 0);
        pdf.rect(x, y, cellW, cellH);
        pdf.setLineDashPattern([], 0);
      }
      if (onProgress) onProgress(i + 1, items.length, item.filename);
      await new Promise((r) => setTimeout(r, 0));
    }
    return pdf.output('blob');
  }

  function buildManifestCsv(entries) {
    const headers = ['index', 'record_key', 'output_name', 'sequence_id', 'status', 'message'];
    const rows = (entries || []).map((e) => [String((e.index || 0) + 1), e.recordKey || '', e.outputName || '', e.sequenceId || '', e.status || 'ok', e.message || '']);
    return buildCsv(headers, rows, { delimiter: ',', includeBom: true, neutralizeFormulas: true });
  }

  function buildErrorsJson(errors) {
    return JSON.stringify({ generatedAt: new Date().toISOString(), errorCount: (errors || []).length, errors: errors || [] }, null, 2);
  }

  window.QDBulk = {
    XLSX_URL,
    MAX_SAVE,
    PERSON_TARGETS,
    RECORD_TARGETS,
    PACKS,
    catalog,
    typeInfo,
    docFields,
    targetsFor,
    parseCsv,
    readFile,
    guessMapping,
    savedMappings,
    findSavedMapping,
    saveMapping,
    parseDateValue,
    shortDate,
    validate,
    buildDocs,
    filenameFor,
    docPdfEntries,
    combinedPdf,
    zip,
    cardsPdf,
    history,
    addHistory,
    removeHistory,
    fileToken,
    norm,
    /* Bulk Studio v2 extensions */
    decodeBytesAuto,
    detectDelimiter,
    parseDelimitedAuto,
    parseJsonRecords,
    parseRecordsInput,
    buildCsv,
    applyTransform,
    autoMapWithConfidence,
    generateSequenceIds,
    extractTokens,
    inspectBatchQuality,
    extractStructuredFields,
    discoverBatchSchema,
    computeLayoutFingerprint,
    extractDocxText,
    extractFileToRecord,
    renderCustomTemplateToCanvas,
    printSheetsPdf,
    buildManifestCsv,
    buildErrorsJson,
  };
})();
