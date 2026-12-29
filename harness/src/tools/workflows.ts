/* Composite workflows and deterministic tools wired to existing Quiktools modules (run as Tier 3 tools).
   TypeScript runs every internal step; the LLM only fills parameters. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { ArtifactCard, AttachmentRecord } from '../types';
import type { ToolContext } from './runtime';
import type { ToolResult } from './types';
import {
  getWorkspace, getDocStudio, getInvoiceEngine, getPdfEngine,
  findPeople, navigate, docTypeLabel, currencySymbol,
} from './legacy';
import { bytesToDataUrl, safeFileName, zipStore } from '../util/misc';
import { parseCsvRows } from '../context/csv';

function fmtMoney(amount: number, currency?: string): string {
  const sym = currencySymbol(currency);
  const n = Number.isFinite(amount) ? amount : 0;
  return `${sym}${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/* ------------------------------ people.search ------------------------------ */

export async function peopleSearch(args: { query: string; limit?: number }, _ctx: ToolContext): Promise<ToolResult> {
  const matches = findPeople(args.query).slice(0, args.limit || 5);
  if (!matches.length) {
    const ws = getWorkspace();
    const names = ws ? ws.team.slice(0, 8).map((m) => m.name).filter(Boolean) : [];
    return { ok: true, summary: `No person matched "${args.query}".${names.length ? ` People in the workspace: ${names.join(', ')}.` : ''}`, data: { matches: [] } };
  }
  const list = matches.map((m) => ({ id: m.id, name: m.name, code: m.code || '', designation: m.designation || '', department: m.department || '' }));
  return {
    ok: true,
    summary: `Found ${matches.length} person(s): ${list.map((p) => `${p.name} (${p.id})`).join(', ')}.`,
    data: { matches: list },
  };
}

/* ------------------------------- people.get -------------------------------- */

export async function peopleGet(args: { id?: string; name?: string }, _ctx: ToolContext): Promise<ToolResult> {
  const ws = getWorkspace();
  if (!ws) return { ok: false, summary: 'The workspace is not available.', error: 'workspace_unavailable' };
  let found = args.id ? ws.team.find((m) => m.id === args.id) : undefined;
  if (!found && args.name) {
    const matches = findPeople(args.name);
    if (matches.length > 1) {
      return {
        ok: false,
        summary: `More than one person matches "${args.name}".`,
        needsInput: { question: `Which person did you mean by "${args.name}"?`, options: matches.slice(0, 6).map((m) => ({ label: `${m.name}${m.designation ? ` — ${m.designation}` : ''}`, value: m.id })) },
      };
    }
    found = matches[0];
  }
  if (!found) return { ok: false, summary: `No person found${args.name ? ` for "${args.name}"` : ''}.`, error: 'not_found' };
  const safePerson: Record<string, unknown> = {};
  Object.keys(found).forEach((k) => {
    const v = (found as Record<string, unknown>)[k];
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') safePerson[k] = v;
  });
  return { ok: true, summary: `Person: ${found.name} (${found.id})${found.designation ? `, ${found.designation}` : ''}.`, data: safePerson };
}

/* --------------------------- branding.get_profile -------------------------- */

export async function brandingGetProfile(_args: Record<string, never>, _ctx: ToolContext): Promise<ToolResult> {
  const ws = getWorkspace();
  if (!ws) return { ok: false, summary: 'The workspace is not available.', error: 'workspace_unavailable' };
  const b = ws.brand || {};
  const profile = {
    name: b.name || '', legalName: b.legalName || '', gstin: b.gstin || '', pan: b.pan || '',
    address: b.address || '', city: b.city || '', state: b.state || '', postal: b.postal || '',
    country: b.country || '', email: b.email || '', phone: b.phone || '', website: b.website || '',
    accent: b.accent || '',
  };
  const hasProfile = Boolean(profile.name || profile.gstin);
  return {
    ok: true,
    summary: hasProfile ? `Branding profile: ${profile.name}${profile.gstin ? `, GSTIN ${profile.gstin}` : ''}.` : 'Branding profile is mostly empty; the workspace defaults will be used.',
    data: profile,
  };
}

/* ------------------------ invoice.create_complete -------------------------- */

export async function invoiceCreateComplete(args: any, ctx: ToolContext): Promise<ToolResult> {
  const E = getInvoiceEngine();
  if (!E) return { ok: false, summary: 'The Invoicing module is not loaded.', error: 'invoicing_unavailable' };
  const steps: string[] = [];
  const ws = getWorkspace();

  // 1. People lookup + disambiguation
  let customerName = String(args.customerName || '').trim();
  let person: any = null;
  if (args.person) {
    const matches = findPeople(String(args.person));
    if (matches.length > 1) {
      ctx.onStep?.({ label: `Found ${matches.length} people matching "${args.person}" — asking which one`, status: 'confirm' });
      return {
        ok: false,
        summary: `More than one person matches "${args.person}".`,
        needsInput: { question: `Which customer did you mean by "${args.person}"?`, options: matches.slice(0, 6).map((m) => ({ label: `${m.name}${m.designation ? ` — ${m.designation}` : ''}`, value: m.name })) },
      };
    }
    if (matches.length === 1) {
      person = matches[0];
      customerName = person.name;
      steps.push(`Found person ${person.name}`);
    } else {
      customerName = customerName || String(args.person).trim();
      steps.push(`No workspace person matched "${args.person}"; using it as the customer name`);
    }
  }
  if (!customerName) {
    return { ok: false, summary: 'Tell me who the invoice is for (a person or customer name).', error: 'missing_customer' };
  }

  // 2. Branding profile
  const brand = (ws && ws.brand) || {};
  const profileName = brand.name || 'your company';
  ctx.onStep?.({ label: `Applied branding profile (${profileName})`, status: 'done' });

  // 3. Store + idempotency
  const st = E.load();
  if (args.idempotencyKey) {
    const existing = (st.invoices || []).find((i: any) => i && i.idempotencyKey === args.idempotencyKey && i.status === 'draft' && i.kind !== 'bill');
    if (existing) {
      const html = E.invoiceHTML(existing, st);
      const artifact = invoiceArtifact(E, existing, st, String(args.idempotencyKey));
      return {
        ok: true,
        summary: `Draft invoice ${existing.number} already exists for this request (idempotency key matched). Reusing it without changes.`,
        data: { invoiceId: existing.id, number: existing.number, reused: true },
        artifacts: [artifact],
        steps: ['Matched an existing draft by idempotency key (no overwrite)'],
      };
      void html;
    }
  }

  // 4. Customer record
  const wanted = customerName.toLowerCase();
  let customer = (st.customers || []).find((c: any) => c && String(c.name || '').trim().toLowerCase() === wanted);
  if (!customer) {
    customer = { id: E.uid('cust'), name: customerName, ...(person ? { email: person.email || '', phone: person.phone || '' } : {}) };
    st.customers.push(customer);
    steps.push(`Created customer ${customerName}`);
  } else {
    steps.push(`Matched customer ${customerName}`);
  }

  // 5. Create draft invoice
  const kind = args.kind === 'bill' ? 'bill' : 'invoice';
  const inv = E.makeInvoice(st, {
    kind,
    regionId: args.regionId || st.defaultRegion,
    date: E.todayISO(),
    dueDate: E.addDays(E.todayISO(), args.dueInDays != null ? args.dueInDays : 15),
  });
  if (args.currency) inv.currency = String(args.currency).toUpperCase();
  inv.customerId = customer.id;
  if (args.notes) inv.notes = String(args.notes);
  if (args.idempotencyKey) inv.idempotencyKey = String(args.idempotencyKey);

  const reg = E.region(inv.regionId);
  inv.items = (args.items || []).map((it: any) => {
    const blank = E.blankItem(reg);
    return {
      ...blank,
      description: String(it.description),
      qty: it.quantity != null ? Number(it.quantity) : 1,
      rate: it.unitPrice != null ? Number(it.unitPrice) : 0,
      ...(it.taxRate != null ? { taxRate: Number(it.taxRate) } : {}),
    };
  });

  // 6. Validate math/currency
  const totals = E.totals(inv, st);
  if (!totals || !Number.isFinite(Number(totals.total))) {
    return { ok: false, summary: 'The invoice totals could not be calculated. Check the line items and tax rates.', error: 'invalid_totals' };
  }
  const issues = typeof E.issues === 'function' ? E.issues(inv, st) : [];
  steps.push('Validated totals and tax');
  const money = (n: number) => fmtMoney(n, inv.currency);

  // 7. Save draft (never overwrites a finalized invoice)
  st.invoices.push(inv);
  ctx.onStep?.({ label: `Saved draft ${inv.number}`, status: 'done' });
  try { await E.persist(); } catch { /* persist is localStorage sync in practice */ }
  steps.push(`Saved draft ${inv.number}`);

  // 8. Render artifact
  const artifact = invoiceArtifact(E, inv, st);
  ctx.onStep?.({ label: 'Rendered invoice artifact', status: 'done' });
  steps.push('Rendered invoice artifact');

  return {
    ok: true,
    summary: `Created draft ${kind} ${inv.number} for ${customerName}: total ${money(Number(totals.total))}${issues && issues.length ? ` (${issues.length} warning${issues.length === 1 ? '' : 's'}: ${issues.slice(0, 3).join('; ')})` : ''}.`,
    data: { invoiceId: inv.id, number: inv.number, customer: customerName, currency: inv.currency, total: totals.total, subtotal: totals.subtotal, tax: totals.taxTotal != null ? totals.taxTotal : undefined, status: 'draft', issues: issues.slice(0, 5), openRoute: `#/invoice/${inv.id}` },
    artifacts: [artifact],
    steps,
  };
}

function invoiceArtifact(E: any, inv: any, st: any, key?: string): ArtifactCard {
  let html = '';
  try { html = String(E.invoiceHTML(inv, st) || ''); } catch { html = ''; }
  const totals = (() => { try { return E.totals(inv, st); } catch { return null; } })();
  const party = (() => { try { return E.partyLabel(st, inv); } catch { return ''; } })();
  return {
    id: `art_invoice_${inv.id}`,
    kind: 'invoice',
    title: `${inv.kind === 'bill' ? 'Bill' : 'Invoice'} ${inv.number}`,
    subtitle: `${party}${totals ? ` · ${fmtMoney(Number(totals.total), inv.currency)}` : ''} · Draft`,
    openRoute: `#/invoice/${inv.id}`,
    downloadName: `${safeFileName(String(inv.number || 'invoice'))}.html`,
    mime: 'text/html',
    text: html,
    regeneratePrompt: key ? undefined : undefined,
  };
}

/* ----------------------- docs.generate_for_person -------------------------- */

function findDocTypeInput(studio: any, rawType: string): { id: string; label: string; def: any } | null {
  if (!studio || typeof studio.findType !== 'function') return null;
  const text = String(rawType || '').trim().toLowerCase();
  const direct = studio.findType(text);
  if (direct) return { id: text, label: direct.label || text, def: direct };
  const types = typeof studio.types === 'function' ? studio.types() : [];
  const match = types.find((t: any) => {
    const id = String(t.id || '').toLowerCase();
    const label = String(t.label || t.title || '').toLowerCase();
    return id === text || label === text || id.replace(/[-_]/g, ' ') === text.replace(/[-_]/g, ' ') || label.includes(text) || text.includes(label);
  });
  if (match) return { id: String(match.id), label: String(match.label || match.title || match.id), def: studio.findType(match.id) || match };
  return null;
}

export async function docsGenerateForPerson(args: any, ctx: ToolContext): Promise<ToolResult> {
  const studio = getDocStudio();
  if (!studio) return { ok: false, summary: 'The Docs Generator is not loaded.', error: 'docs_unavailable' };
  const ws = getWorkspace();
  if (!ws) return { ok: false, summary: 'The workspace is not available.', error: 'workspace_unavailable' };
  const steps: string[] = [];

  // 1. Resolve person
  let person = args.employeeId ? ws.team.find((m) => m.id === args.employeeId) : undefined;
  if (!person && args.person) {
    const matches = findPeople(String(args.person));
    if (matches.length > 1) {
      return {
        ok: false,
        summary: `More than one person matches "${args.person}".`,
        needsInput: { question: `Which person should the document be for?`, options: matches.slice(0, 6).map((m) => ({ label: `${m.name}${m.designation ? ` — ${m.designation}` : ''}`, value: m.id })) },
      };
    }
    person = matches[0];
  }
  if (!person) {
    return { ok: false, summary: `No person found${args.person ? ` for "${args.person}"` : ''}. Add the person in Workspace → People first.`, error: 'person_not_found' };
  }
  steps.push(`Loaded person ${person.name}`);

  // 2. Branding profile
  const brandName = ws.brand && ws.brand.name ? ws.brand.name : 'your branding';
  steps.push(`Applied branding (${brandName})`);

  // 3. Template
  const typeInfo = findDocTypeInput(studio, args.type);
  if (!typeInfo) {
    const sample = (studio.types ? studio.types() : []).slice(0, 16).map((t: any) => t.id).join(', ');
    return { ok: false, summary: `Unknown document template "${args.type}". Examples: ${sample}.`, error: 'unknown_template' };
  }
  steps.push(`Loaded template ${typeInfo.label}`);

  // 4. Create versioned draft
  const doc = studio.createDoc(typeInfo.id, { employeeId: person.id, ...(args.date ? { date: String(args.date) } : {}) });
  if (!doc) return { ok: false, summary: 'Could not create the draft document.', error: 'create_failed' };
  if (args.fields && typeof args.fields === 'object') {
    doc.fields = { ...(doc.fields || {}) };
    const knownFields = (typeInfo.def && Array.isArray(typeInfo.def.fields)) ? typeInfo.def.fields : [];
    Object.keys(args.fields).forEach((key) => {
      const value = args.fields[key];
      const field = knownFields.find((f: any) => f.k === key || String(f.label || '').toLowerCase() === key.toLowerCase());
      doc.fields[field ? field.k : key] = value;
    });
  }
  if (args.subject) doc.subject = String(args.subject);
  doc.updatedAt = new Date().toISOString();
  try { studio.save(); } catch { /* ignore */ }
  steps.push(`Saved draft ${doc.id}`);

  // 5. Render preview artifact
  let html = '';
  try { html = String(studio.renderDoc(doc) || ''); } catch { html = ''; }
  const title = `${typeInfo.label} — ${person.name}`;
  const artifact: ArtifactCard = {
    id: `art_doc_${doc.id}`,
    kind: 'document',
    title,
    subtitle: `${brandName} · Draft`,
    openRoute: `#/doc/${doc.id}`,
    downloadName: `${safeFileName(`${typeInfo.id}-${person.name}`)}.html`,
    mime: 'text/html',
    text: html,
  };
  steps.push('Rendered document artifact');

  return {
    ok: true,
    summary: `Created draft ${typeInfo.label} for ${person.name} (document ${doc.id}). It is saved as a non-destructive draft in the workspace.`,
    data: { documentId: doc.id, type: typeInfo.id, label: typeInfo.label, person: person.name, openRoute: `#/doc/${doc.id}` },
    artifacts: [artifact],
    steps,
  };
}

/* --------------------------- docs.bulk_generate ---------------------------- */

export async function docsBulkGenerate(args: any, ctx: ToolContext): Promise<ToolResult> {
  const studio = getDocStudio();
  if (!studio) return { ok: false, summary: 'The Docs Generator is not loaded.', error: 'docs_unavailable' };
  const steps: string[] = [];
  const typeInfo = findDocTypeInput(studio, args.type);
  if (!typeInfo) return { ok: false, summary: `Unknown document template "${args.type}".`, error: 'unknown_template' };

  // 1. Parse rows from attached CSV/XLSX or from arguments
  let rows: Array<Record<string, string>> = [];
  let sourceName = 'provided rows';
  if (Array.isArray(args.rows) && args.rows.length) {
    rows = args.rows.map((r: Record<string, unknown>) => {
      const out: Record<string, string> = {};
      Object.keys(r || {}).forEach((k) => { out[k] = r[k] == null ? '' : String(r[k]); });
      return out;
    });
  } else if (args.attachmentId) {
    const att = ctx.runtime.findAttachment(String(args.attachmentId));
    if (!att) return { ok: false, summary: `Attachment ${args.attachmentId} was not found. Attach the CSV or XLSX file again.`, error: 'attachment_not_found' };
    sourceName = att.manifest.name;
    const table = att.rows && att.rows.length ? att.rows : (att.text ? parseCsvRows(att.text) : []);
    if (table.length < 2) return { ok: false, summary: `${att.manifest.name} has no data rows.`, error: 'empty_dataset' };
    const headers = table[0]!.map((h) => h.trim());
    rows = table.slice(1).filter((r) => r.some((c) => String(c || '').trim())).map((r) => {
      const out: Record<string, string> = {};
      headers.forEach((h, i) => { if (h) out[h] = String(r[i] == null ? '' : r[i]); });
      return out;
    });
  }
  if (!rows.length) return { ok: false, summary: 'No rows found. Attach a CSV/XLSX file or pass rows.', error: 'no_rows' };
  if (rows.length > 300) return { ok: false, summary: `Too many rows (${rows.length}). Limit is 300 per batch.`, error: 'too_many_rows' };
  steps.push(`Parsed ${rows.length} rows from ${sourceName}`);

  // 2. Validate headers against template fields
  const fields: Array<{ k: string; label: string }> = (typeInfo.def && Array.isArray(typeInfo.def.fields) ? typeInfo.def.fields : []).map((f: any) => ({ k: String(f.k), label: String(f.label || f.k) }));
  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const mapped = new Map<string, string>(); // header → field key
  headers.forEach((h) => {
    const exact = fields.find((f) => f.k === h || f.label.toLowerCase() === h.toLowerCase());
    if (exact) mapped.set(h, exact.k);
  });
  if (fields.length && mapped.size === 0) {
    return { ok: false, summary: `No CSV columns match the ${typeInfo.label} fields. Expected columns like: ${fields.slice(0, 8).map((f) => f.k).join(', ')}. Found: ${headers.slice(0, 8).join(', ')}.`, error: 'header_mismatch' };
  }
  steps.push(`Validated headers (${mapped.size} matched)`);
  const preview = rows.slice(0, 3);

  // 3. Bulk confirmation when count > 10
  if (rows.length > 10 && !ctx.confirmed) {
    return {
      ok: false,
      summary: `Ready to create ${rows.length} documents from ${sourceName}.`,
      needsConfirmation: {
        title: `Create ${rows.length} documents?`,
        message: `This will fill the ${typeInfo.label} template for ${rows.length} rows from ${sourceName} and pack them into one ZIP file. Preview: ${preview.map((r, i) => `row ${i + 1} (${Object.values(r).filter(Boolean).slice(0, 2).join(' / ')})`).join('; ')}.`,
        confirmLabel: `Create ${rows.length} documents`,
      },
      steps,
    };
  }

  // 4. Batch render deterministically
  const docsWs = studio.ws ? studio.ws() : null;
  const prevActive = docsWs ? docsWs.activeDocId : '';
  const files: Array<{ name: string; data: string }> = [];
  const ws = getWorkspace();
  const team = ws ? ws.team : [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    const personName = row['name'] || row['Name'] || row['employee'] || row['Employee'] || `Row ${i + 1}`;
    const person = team.find((m) => String(m.name || '').toLowerCase() === personName.toLowerCase()) || team[0];
    const doc = studio.createDoc(typeInfo.id, { employeeId: person ? person.id : '' });
    if (!doc) continue;
    doc.employeeData = { name: personName, ...(doc.employeeData || {}) };
    doc.fields = { ...(doc.fields || {}) };
    mapped.forEach((fieldKey, header) => {
      if (row[header] != null) doc.fields[fieldKey] = row[header];
    });
    // Extra headers become fields too (useful for custom templates).
    Object.keys(row).forEach((h) => { doc.fields[h] = row[h] ?? ''; });
    if (row['subject'] || row['Subject']) doc.subject = row['subject'] || row['Subject'];
    if (row['date'] || row['Date']) doc.date = row['date'] || row['Date'];
    let html = '';
    try { html = String(studio.renderDoc(doc) || ''); } catch { html = ''; }
    files.push({ name: `${String(i + 1).padStart(3, '0')}-${safeFileName(typeInfo.id)}-${safeFileName(personName)}.html`, data: html });
    if (docsWs) {
      const idx = docsWs.docs.findIndex((d: any) => d.id === doc.id);
      if (idx >= 0) docsWs.docs.splice(idx, 1);
    }
  }
  if (docsWs) {
    docsWs.activeDocId = prevActive || (docsWs.docs[0] && docsWs.docs[0].id) || '';
    try { studio.save(); } catch { /* ignore */ }
  }
  steps.push(`Rendered ${files.length} documents`);
  if (!files.length) return { ok: false, summary: 'No documents were rendered from the rows.', error: 'render_failed' };

  // 5. ZIP
  const zip = zipStore(files);
  const dataUrl = bytesToDataUrl(zip, 'application/zip');
  steps.push(`Zipped ${files.length} files`);
  const artifact: ArtifactCard = {
    id: `art_bulk_${Date.now().toString(36)}`,
    kind: 'zip',
    title: `Bulk ${typeInfo.label} (${files.length} files)`,
    subtitle: `${sourceName} · ZIP`,
    downloadName: `quiktools-bulk-${safeFileName(typeInfo.id)}-${files.length}.zip`,
    mime: 'application/zip',
    dataUrl,
  };
  return {
    ok: true,
    summary: `Created ${files.length} ${typeInfo.label} documents from ${sourceName} and packed them into a ZIP (${(zip.length / 1024).toFixed(1)} KB). Preview rows: ${preview.map((r) => Object.entries(r).slice(0, 2).map(([k, v]) => `${k}=${v}`).join(', ')).join(' | ')}.`,
    data: { count: files.length, template: typeInfo.id, headers: headers.slice(0, 20), preview },
    artifacts: [artifact],
    steps,
  };
}

/* --------------------------- pdf.scan_and_extract -------------------------- */

export async function pdfScanAndExtract(args: { attachmentId: string; fields?: string[] }, ctx: ToolContext): Promise<ToolResult> {
  const att: AttachmentRecord | null = ctx.runtime.findAttachment(args.attachmentId);
  if (!att) return { ok: false, summary: `Attachment ${args.attachmentId} was not found. Attach the PDF again.`, error: 'attachment_not_found' };
  if (att.manifest.kind !== 'pdf') return { ok: false, summary: `${att.manifest.name} is not a PDF.`, error: 'not_pdf' };
  const fullText = att.chunks.map((c) => c.text).join('\n');
  if (!fullText.trim()) {
    return { ok: false, summary: `No text was extracted from ${att.manifest.name}.${att.manifest.error ? ` ${att.manifest.error}` : ''}`, error: 'no_text', source: att.manifest.name, untrusted: true };
  }
  // Deterministic field extraction
  const lines = fullText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const fields: Record<string, string> = {};
  const wanted = args.fields && args.fields.length ? args.fields : ['Invoice Number', 'Date', 'Vendor', 'Customer', 'Subtotal', 'Tax', 'Total', 'Due Date', 'Email', 'Phone', 'Address', 'Reference'];
  wanted.forEach((name) => {
    const re = new RegExp(`${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(?:[:#-]|\\s)\\s*([^\\n;]{1,80})`, 'i');
    const m = re.exec(fullText);
    if (m && m[1]) { fields[name] = m[1].trim().replace(/[,;]+$/, ''); return; }
    const line = lines.find((l) => l.toLowerCase().includes(name.toLowerCase()));
    if (line) fields[name] = line.slice(0, 120);
  });
  const amounts = Array.from(new Set(fullText.match(/(?:[$€£¥₹]\s?\d[\d,]*(?:\.\d+)?|\b\d[\d,]*\.\d{2}\b)/g) || [])).slice(0, 10);
  const dates = Array.from(new Set(fullText.match(/\b(?:\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2},? \d{4})\b/gi) || [])).slice(0, 8);
  const emails = Array.from(new Set(fullText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [])).slice(0, 6);
  const excerpt = fullText.replace(/\s+/g, ' ').trim().slice(0, 600);
  const summary = `${att.manifest.name}: ${att.manifest.pages || '?'} page(s), ${fullText.length} characters extracted${att.manifest.ocrPages && att.manifest.ocrPages.length ? ` (OCR used on page ${att.manifest.ocrPages.join(', ')})` : ''}.`;
  ctx.onStep?.({ label: `Extracted text from ${att.manifest.name}`, status: 'done' });
  return {
    ok: true,
    summary: `${summary} Fields: ${JSON.stringify(fields)}. Amounts: ${amounts.join(', ') || 'none'}. Dates: ${dates.join(', ') || 'none'}. Emails: ${emails.join(', ') || 'none'}. Excerpt: ${excerpt}`,
    data: { file: att.manifest.name, pages: att.manifest.pages || 1, chars: fullText.length, fields, amounts, dates, emails, excerpt },
    untrusted: true,
    source: `attachment:${att.manifest.name}`,
    steps: [`Read ${att.manifest.name}`, 'Extracted text and fields'],
  };
}

/* -------------------------------- pdf.merge -------------------------------- */

export async function pdfMerge(args: { attachmentIds: string[] }, ctx: ToolContext): Promise<ToolResult> {
  const engine = getPdfEngine();
  if (!engine || typeof engine.merge !== 'function') return { ok: false, summary: 'The PDF engine is not loaded.', error: 'pdf_unavailable' };
  const attachments = args.attachmentIds.map((id) => ctx.runtime.findAttachment(id)).filter((a): a is AttachmentRecord => Boolean(a));
  if (attachments.length < 2) return { ok: false, summary: 'Attach 2 or more PDF files to merge.', error: 'not_enough_pdfs' };
  for (const a of attachments) {
    if (a.manifest.kind !== 'pdf') return { ok: false, summary: `${a.manifest.name} is not a PDF.`, error: 'not_pdf' };
    if (!a.file) return { ok: false, summary: `The bytes for ${a.manifest.name} are not available. Attach the file again.`, error: 'missing_bytes' };
  }
  const entries = [];
  for (const a of attachments) {
    entries.push({ name: a.manifest.name, bytes: new Uint8Array(await a.file!.arrayBuffer()) });
    ctx.onStep?.({ label: `Queued ${a.manifest.name}`, status: 'done' });
  }
  const merged = await engine.merge(entries);
  const bytes = merged instanceof Uint8Array ? merged : new Uint8Array(merged);
  const dataUrl = bytesToDataUrl(bytes, 'application/pdf');
  const artifact: ArtifactCard = {
    id: `art_pdf_merge_${Date.now().toString(36)}`,
    kind: 'pdf',
    title: `Merged PDF (${attachments.length} files)`,
    subtitle: attachments.map((a) => a.manifest.name).slice(0, 3).join(' + ') + (attachments.length > 3 ? ` +${attachments.length - 3}` : ''),
    openRoute: '#/pdftools',
    downloadName: 'merged.pdf',
    mime: 'application/pdf',
    dataUrl,
  };
  return {
    ok: true,
    summary: `Merged ${attachments.length} PDFs in order into one file (${(bytes.length / 1024).toFixed(0)} KB). The original files are unchanged.`,
    data: { files: attachments.map((a) => a.manifest.name), bytes: bytes.length },
    artifacts: [artifact],
    steps: [`Merged ${attachments.length} PDFs`, 'Created merged PDF artifact'],
  };
}

/* --------------------------- pdf.open helper (route) ----------------------- */

export function routeSummary(route: string, label: string): ToolResult {
  navigate(route);
  return { ok: true, summary: `Opened ${label}.`, data: { route } };
}
