import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../dist/harness.test.mjs';

const DOC_CTX = {
  brand: { name: 'Acme Studio Pvt. Ltd.', gstin: '27ABCDE1234F1Z5', city: 'Pune', signatoryName: 'Mira Patel', signatoryRole: 'Director', accent: '#14315c' },
  person: { name: 'Jon Bell', email: 'jon@meridian.example', designation: 'Buyer', code: 'NW-118' },
};

test('document blueprint: legacy doc wraps into canonical schema with Branding and People bindings', () => {
  const doc = {
    id: 'doc_1', type: 'joining', subject: 'Offer of employment', date: '2026-05-01', refNo: 'HR/12', place: 'Pune',
    body: 'Hello', employeeId: 'p1', fields: { ctc: '1200000' }, template: 'classic',
  };
  const def = {
    label: 'Joining Letter',
    fields: [
      { k: 'ctc', label: 'CTC', type: 'number', required: true },
      { k: 'signatory', label: 'Signatory' },
    ],
  };
  const bp = H.blueprintFromLegacyDoc(doc, def, DOC_CTX);
  assert.equal(bp.kind, 'document');
  assert.equal(bp.docType, 'joining');
  assert.equal(H.validateDocumentBlueprint(bp).ok, true);
  assert.equal(bp.values['issuer.name'], 'Acme Studio Pvt. Ltd.');
  assert.equal(bp.values['issuer.gstin'], '27ABCDE1234F1Z5');
  assert.equal(bp.values['recipient.name'], 'Jon Bell');
  assert.equal(bp.values.ctc, '1200000');
  assert.ok(bp.fields.some((f) => f.key === 'recipient.email' && f.canonicalKey === 'person.email'));

  const updates = H.splitBlueprintUpdates(bp, ['issuer.gstin', 'recipient.email', 'subject', 'ctc'], {
    ...bp.values, 'issuer.gstin': '29ZZZZZ9999Z1Z9', 'recipient.email': 'new@x.example', subject: 'Welcome', ctc: 1500000,
  });
  assert.equal(updates.brand.gstin, '29ZZZZZ9999Z1Z9');
  assert.equal(updates.person.email, 'new@x.example');
  assert.equal(updates.record.subject, 'Welcome');
  assert.equal(updates.fields.ctc, 1500000);
});

test('document patch: Zod strict, AI filled fields, dirty-field protection and Keep mine / Use AI', () => {
  const bp = H.buildDocumentBlueprint({
    id: 'doc_2', docType: 'custom', title: 'Service Agreement',
    fields: [
      { key: 'clientName', label: 'Client name', tab: 'details', type: 'text', required: true },
      { key: 'fees', label: 'Fees', tab: 'details', type: 'currency', required: true },
      { key: 'term', label: 'Term', tab: 'details', type: 'text' },
    ],
    values: { clientName: 'Old Client', fees: 1000 },
    sections: [{ id: 'scope', heading: 'Scope', bodyTemplate: 'Work for {{clientName}} worth {{fees}}.' }],
  }, DOC_CTX);
  assert.equal(H.validateDocumentPatch({ fields: { clientName: 'New' }, extra: 1 }).ok, false);
  assert.equal(H.validateDocumentPatch({}).ok, false); // at least one change
  assert.equal(H.validateDocumentPatch({ fields: { clientName: 'New' } }).ok, true);

  // AI fills empty field
  let res = H.applyDocumentPatch(bp, { fields: { term: '12 months' } });
  assert.equal(res.ok, true);
  assert.deepEqual(res.changedFields, ['term']);
  assert.equal(res.blueprint.values.term, '12 months');

  // User touches clientName, then AI tries to overwrite it without force
  let mine = H.markUserTouched(res.blueprint, 'clientName', 'My Client Ltd');
  let conflict = H.applyDocumentPatch(mine, { fields: { clientName: 'AI Client', fees: 5000 } });
  assert.equal(conflict.conflicts.length, 1);
  assert.equal(conflict.conflicts[0].key, 'clientName');
  assert.equal(conflict.blueprint.values.clientName, 'My Client Ltd');
  assert.deepEqual(conflict.changedFields, ['fees']);

  // Keep mine
  const kept = H.resolvePatchConflict(conflict.blueprint, 'clientName', 'mine', 'AI Client');
  assert.equal(kept.values.clientName, 'My Client Ltd');
  assert.ok(kept.userTouchedFields.includes('clientName'));
  // Use AI
  const useAi = H.resolvePatchConflict(conflict.blueprint, 'clientName', 'ai', 'AI Client');
  assert.equal(useAi.values.clientName, 'AI Client');
  assert.equal(useAi.userTouchedFields.includes('clientName'), false);
  // Force bypass
  const forced = H.applyDocumentPatch(mine, { fields: { clientName: 'Forced' } }, { force: true });
  assert.equal(forced.blueprint.values.clientName, 'Forced');
  assert.equal(forced.conflicts.length, 0);
});

test('chat-to-form extraction: zero-token auto-fill compiles details from chat into a patch', () => {
  const bp = H.buildDocumentBlueprint({
    id: 'doc_3', docType: 'custom', title: 'Agreement',
    fields: [
      { key: 'clientName', label: 'Client name', tab: 'details', type: 'text' },
      { key: 'fees', label: 'Fees', tab: 'details', type: 'currency' },
      { key: 'startDate', label: 'Start date', tab: 'details', type: 'date' },
    ],
    values: {},
  });
  const a = H.extractDocumentPatchFromText('Set client name to Nova Films and fees to 45000', bp);
  assert.ok(a, 'extract patch');
  assert.equal(a.patch.fields.clientName, 'Nova Films');
  assert.equal(a.patch.fields.fees, 45000);
  const b = H.extractDocumentPatchFromText('start date: 15 May 2026', bp);
  assert.ok(b);
  assert.equal(b.patch.fields.startDate, '2026-05-15');
  assert.equal(H.extractDocumentPatchFromText('please show preview', bp), null);
});

test('lossless template switching preserves matching keys and canonical bindings', () => {
  const bp = H.buildDocumentBlueprint({
    id: 'doc_4', docType: 'offer', title: 'Offer',
    templateId: 'classic',
    fields: [
      { key: 'subject', label: 'Subject', tab: 'details', type: 'text' },
      { key: 'salary', label: 'Salary', tab: 'details', type: 'currency' },
      { key: 'oldOnly', label: 'Old only', tab: 'details', type: 'text' },
      { key: 'issuerName', label: 'Company', tab: 'branding', type: 'text', canonicalKey: 'branding.companyName' },
    ],
    values: { subject: 'Offer', salary: 90000, oldOnly: 'legacy', issuerName: 'Custom Co' },
    sections: [{ id: 's1', bodyTemplate: 'Old {{salary}}' }],
  }, DOC_CTX);
  bp.userTouchedFields = ['salary'];
  const switched = H.switchTemplateLossless(bp, {
    id: 'modern', title: 'Modern Offer',
    fields: [
      { key: 'subject', label: 'Subject', tab: 'details', type: 'text' },
      { key: 'salary', label: 'Salary', tab: 'details', type: 'currency' },
      { key: 'joining', label: 'Joining date', tab: 'details', type: 'date' },
      { key: 'company', label: 'Company', tab: 'branding', type: 'text', canonicalKey: 'branding.companyName' },
    ],
    sections: [{ id: 's2', bodyTemplate: 'New {{company}} {{joining}}' }],
  }, DOC_CTX);
  assert.equal(switched.blueprint.templateId, 'modern');
  assert.equal(switched.blueprint.values.subject, 'Offer');
  assert.equal(switched.blueprint.values.salary, 90000);
  assert.equal(switched.blueprint.values.company, 'Custom Co'); // carried by canonicalKey
  assert.ok(switched.blueprint.userTouchedFields.includes('salary'));
  assert.ok(switched.preservedKeys.includes('subject'));
  assert.ok(switched.droppedKeys.includes('oldOnly'));
  assert.equal(H.validateDocumentBlueprint(switched.blueprint).ok, true);
});

test('missing fields, placeholders, export guard and clickable chips', () => {
  const bp = H.buildCustomBlueprintFromPrompt('Create a freelance video production agreement', DOC_CTX);
  assert.ok(/agreement/i.test(bp.title));
  assert.equal(bp.kind, 'document');
  assert.equal(H.validateDocumentBlueprint(bp).ok, true);
  const guard = H.validateForExport(bp);
  assert.equal(guard.ok, false);
  assert.ok(guard.first, 'first missing field');
  assert.ok(guard.missing.some((m) => m.key === 'scope'));

  const bare = H.buildCustomBlueprintFromPrompt('Create a freelance video production agreement', {});
  const filled = H.applyDocumentPatch(bare, { fields: { scope: 'Edit 3 videos', serviceTitle: 'Video production' } }).blueprint;
  const placeholderMissing = H.missingPlaceholders(filled);
  assert.ok(placeholderMissing.some((m) => m.key === 'issuer.name' || m.key === 'signatory' || m.key === 'date'));

  const html = H.renderCustomDocHtml(bp, { brand: DOC_CTX.brand, missingChips: true });
  assert.match(html, /class="ds-missing-chip" data-ds-missing="scope"/);
  assert.match(html, /\[\+ Scope of work\]/);
  const chips = H.missingChipsHtml(guard.missing);
  assert.match(chips, /data-ds-missing="scope"/);
  assert.match(chips, /ds-missing-tab="details"/);

  const checklist = H.buildCustomBlueprintFromPrompt('Make an office handover checklist', DOC_CTX);
  assert.ok(checklist.fields.some((f) => f.key === 'items' && f.required));
  assert.ok(H.customDocTitleFromPrompt('Make an office handover checklist').length > 3);
});

test('repeat preview pill and post-finish tools are deterministic', () => {
  const pill = H.previewPillMessage('Offer Letter');
  assert.equal(pill.chips[0].label, 'Open preview & save →');
  assert.equal(pill.chips[0].act, 'open-preview');
  assert.equal(pill.chips[0].val, undefined);
  // Idempotent: same input -> deep equal output, and no document text dump.
  assert.deepEqual(pill, H.previewPillMessage('Offer Letter'));
  assert.ok(!/Dear|scope|sections/i.test(pill.text));

  const chips = H.postFinishChips();
  assert.deepEqual(chips.map((c) => c.act), ['post-download-pdf', 'post-cover-email', 'post-duplicate']);

  const bp = H.buildCustomBlueprintFromPrompt('Create a freelance video production agreement', DOC_CTX);
  const filled = H.applyDocumentPatch(bp, {
    fields: {
      serviceTitle: 'Brand film', scope: 'Two-day shoot', fees: '₹1,20,000', date: '2026-06-01', place: 'Pune',
      signatory: 'Mira Patel', 'recipient.name': 'Jon Bell', 'issuer.name': 'Acme Studio Pvt. Ltd.',
    },
  }).blueprint;
  const mail = H.coverEmailDraft(filled, DOC_CTX);
  assert.match(mail.subject, /Agreement/i);
  assert.match(mail.body, /Jon Bell/);
  const dup = H.duplicateBlueprintWithNewDetails(filled);
  assert.notEqual(dup.id, filled.id);
  assert.equal(dup.values.scope, '');
  assert.equal(dup.values['issuer.name'], 'Acme Studio Pvt. Ltd.');
  assert.equal(dup.values['recipient.name'], 'Jon Bell');
  assert.equal(dup.templateId, filled.templateId);
  assert.match(H.documentSummaryLine(filled), /Agreement/);
});

test('invoice blueprint adapter shares the same schema and customer mapping', () => {
  const inv = {
    id: 'inv_1', kind: 'invoice', number: 'INV/2026/101', date: '2026-03-01', dueDate: '2026-03-31', poNumber: 'PO-9',
    notes: 'Thanks', terms: 'Net 15', customerId: 'c1', items: [], regionId: 'in', tone: '', density: '',
  };
  const cust = { name: 'Acme Retail Pvt. Ltd.', email: 'ap@acme.example', address: 'MG Road', taxId: '27AAAAA0000A1Z5' };
  const bp = H.blueprintFromInvoice(inv, cust, DOC_CTX);
  assert.equal(bp.kind, 'document');
  assert.equal(bp.docType, 'invoice');
  assert.equal(bp.values['invoice.number'], 'INV/2026/101');
  assert.equal(bp.values['recipient.name'], 'Acme Retail Pvt. Ltd.');
  assert.equal(bp.values['recipient.email'], 'ap@acme.example');
  assert.equal(H.validateDocumentBlueprint(bp).ok, true);
  // Canonical person fields (employee code etc.) must not leak into invoice blueprints.
  assert.equal(bp.fields.some((f) => f.key === 'recipient.code'), false);
});

test('UndoStack keeps only the latest 10 snapshots', () => {
  const stack = new H.UndoStack();
  assert.equal(H.UNDO_LIMIT, 10);
  for (let i = 0; i < 13; i++) stack.push('s' + i);
  assert.equal(stack.size(), 10);
  assert.equal(stack.pop(), 's12');
  for (let i = 0; i < 9; i++) stack.pop();
  assert.equal(stack.canUndo(), false);
  assert.equal(stack.pop(), undefined);
});

/* ------------------------------ Formula engine ------------------------------ */

function tableSheet() {
  return {
    id: 'expenses', name: 'Expenses',
    columns: [
      { key: 'item', header: 'Item', type: 'text' },
      { key: 'qty', header: 'Qty', type: 'number' },
      { key: 'rate', header: 'Rate', type: 'currency', format: '₹#,##0.00' },
      { key: 'amount', header: 'Amount', type: 'formula', format: '₹#,##0.00' },
      { key: 'tax', header: 'Tax', type: 'formula', format: '₹#,##0.00' },
      { key: 'flag', header: 'Flag', type: 'formula' },
    ],
    rows: [
      { item: 'Chair', qty: 2, rate: 1500, amount: '=B2*C2', tax: '=D2*0.18', flag: '=IF(D2>2500,"High","Low")' },
      { item: 'Desk', qty: 1, rate: 9000, amount: '=B3*C3', tax: '=D3*0.18', flag: '=IF(D3>2500,"High","Low")' },
      { item: 'Lamp', qty: 4, rate: 600, amount: '=B4*C4', tax: '=D4*0.18', flag: '=IF(D4>2500,"High","Low")' },
      { item: 'TOTAL', qty: '', rate: '', amount: '=SUM(D2:D4)', tax: '=SUM(E2:E4)', flag: '' },
    ],
  };
}

test('formula engine: deterministic SUM, IF, cell references and cross-sheet refs', () => {
  const sheet = tableSheet();
  const ev = H.evaluateSheet(sheet);
  assert.equal(ev.a1.D2, 3000);
  assert.equal(ev.a1.D3, 9000);
  assert.equal(ev.a1.D4, 2400);
  assert.equal(ev.a1.E2, 540);
  assert.equal(ev.a1.F2, 'High');
  assert.equal(ev.a1.F4, 'Low');
  assert.equal(ev.a1.D5, 14400);
  assert.ok(Math.abs(ev.a1.E5 - 2592) < 1e-9);
  assert.equal(ev.errors.length, 0);
  assert.ok(ev.formulaColumns.includes('amount'));

  // Cross-sheet + COUNTIF/SUMIF/AVERAGE/VLOOKUP/ROUND
  const summary = {
    id: 'summary', name: 'Summary',
    columns: [
      { key: 'label', header: 'Label', type: 'text' },
      { key: 'val', header: 'Value', type: 'formula' },
    ],
    rows: [
      { label: 'Total', val: '=Expenses!D5' },
      { label: 'High count', val: '=COUNTIF(Expenses!F2:F4,"High")' },
      { label: 'Chair amount', val: '=SUMIF(Expenses!A2:A4,"Chair",Expenses!D2:D4)' },
      { label: 'Avg rate chair', val: '=AVERAGE(Expenses!C2:C4)' },
      { label: 'Lookup', val: '=VLOOKUP("Desk",Expenses!A2:D4,4,FALSE)' },
      { label: 'Rounded', val: '=ROUND(10/3,2)' },
      { label: 'Tax check', val: '=ROUND(0.1+0.2,10)' },
    ],
  };
  const wb = H.evaluateWorkbook({
    id: 'sheet_1', kind: 'spreadsheet', title: 'Books', activeSheetId: 'expenses',
    sheets: [sheet, summary], userTouchedCells: [], version: 0,
  });
  const sumEv = wb.sheets.summary;
  assert.ok(sumEv, 'summary sheet evaluated');
  assert.equal(sumEv.a1.B2, 14400);
  assert.equal(sumEv.a1.B3, 2);
  assert.equal(sumEv.a1.B4, 3000);
  assert.equal(sumEv.a1.B5, 3700);
  assert.equal(sumEv.a1.B6, 9000);
  assert.equal(sumEv.a1.B7, 3.33);
  assert.equal(sumEv.a1.B8, 0.3);
});

test('formula engine flags #DIV/0!, #NAME?, #REF! circular, #VALUE! errors', () => {
  const sheet = {
    id: 'errs', name: 'Errors',
    columns: [
      { key: 'a', header: 'A', type: 'formula' },
      { key: 'b', header: 'B', type: 'formula' },
      { key: 'c', header: 'C', type: 'formula' },
      { key: 'd', header: 'D', type: 'formula' },
    ],
    rows: [{
      a: '=1/0',
      b: '=NOSUCHFUNC(1)',
      c: '=C2+1',
      d: '="abc"*2',
    }],
  };
  const ev = H.evaluateSheet(sheet);
  assert.equal(ev.a1.A2, '#DIV/0!');
  assert.equal(ev.a1.B2, '#NAME?');
  assert.equal(ev.a1.C2, '#REF!');
  assert.equal(ev.a1.D2, '#VALUE!');
  assert.equal(ev.errors.length, 4);
  assert.equal(H.isFormulaError('#DIV/0!'), true);
  assert.equal(H.formatCellDisplay(1234.5, { key: 'x', header: 'X', type: 'currency', format: '₹#,##0.00' }).includes('1,234.50'), true);
  assert.equal(H.formatCellDisplay(0.185, { key: 'x', header: 'X', type: 'percent', format: '0.0%' }), '18.5%');
});

/* ---------------------------- Templates + patch ops --------------------------- */

test('at least 6 starter templates exist and every template computes without formula errors', () => {
  const list = H.templateSummaries();
  assert.ok(list.length >= 6, `expected >= 6 templates, got ${list.length}`);
  for (const id of ['expense-tracker', 'invoice-ledger', 'monthly-budget', 'payroll-sheet', 'inventory-tracker', 'attendance-sheet', 'sales-pipeline', 'project-tracker']) {
    assert.ok(list.some((t) => t.id === id), `missing template ${id}`);
  }
  for (const t of list) {
    const bp = H.templateBlueprint(t.id);
    assert.ok(bp, `template ${t.id} builds`);
    assert.equal(H.validateSpreadsheetBlueprint(bp).ok, true);
    const m = H.sheetManifest(bp);
    assert.equal(m.errorCells.length, 0, `${t.id} has formula errors: ${JSON.stringify(m.errorCells)}`);
    assert.ok(m.columns.length >= 3);
    assert.ok(m.sampleRows.length <= 5);
    const sheet = bp.sheets[0];
    const evalRes = H.evaluateSheet(sheet);
    assert.ok(Object.values(evalRes.a1).some((v) => typeof v === 'number'), `${t.id} has numeric results`);
  }
  const expense = H.templateBlueprint('expense-tracker');
  const ev = H.evaluateSheet(expense.sheets[0]);
  // TOTAL row is row 6 (header row 1 + 5 data rows): amounts 850 + 4200 + 1260 + 2450 = 8760
  assert.equal(ev.a1.E6, 8760);
});

test('spreadsheet patch ops: strict Zod, userTouchedCells protection, formulas and undo data', () => {
  const bp = H.createBlankSpreadsheet('Sales', 'Orders', [
    { key: 'item', header: 'Item', type: 'text' },
    { key: 'qty', header: 'Qty', type: 'number' },
    { key: 'rate', header: 'Rate', type: 'currency' },
    { key: 'amount', header: 'Amount', type: 'formula' },
  ]);
  assert.equal(H.validateSheetPatch({ ops: [{ op: 'nope' }] }).ok, false);
  assert.equal(H.validateSheetPatch({ ops: [{ op: 'append_rows', rows: [{ item: 'X' }] }], extra: true }).ok, false);

  let r = H.applySheetPatch(bp, { ops: [{ op: 'append_rows', rows: [{ item: 'Chair', qty: 2, rate: 1500 }, { item: 'Desk', qty: 1, rate: 9000 }] }] });
  assert.equal(r.ok, true);
  r = H.applySheetPatch(r.blueprint, { ops: [{ op: 'set_column_formula', column: 'amount', formula: '=B{row}*C{row}' }] });
  assert.equal(r.ok, true);
  let ev = H.evaluateSheet(H.resolveSheet(r.blueprint));
  assert.equal(ev.a1.D2, 3000);
  assert.equal(ev.a1.D3, 9000);

  // add_column, rename_column, format_column, append total formula, conditional rule
  r = H.applySheetPatch(r.blueprint, { ops: [
    { op: 'add_column', column: { key: 'tax', header: 'Tax', type: 'formula' }, index: 4 },
    { op: 'rename_column', column: 'qty', header: 'Quantity' },
    { op: 'format_column', column: 'rate', type: 'currency', format: '₹#,##0.00', width: 130 },
    { op: 'update_cells', cells: [{ row: 3, column: 'item', value: 'TOTAL' }, { cell: 'D4', value: '=SUM(D2:D3)' }] },
    { op: 'add_conditional_rule', rule: { columnKey: 'amount', operator: '>', value: 5000, tone: 'warning' } },
  ] });
  assert.equal(r.ok, true);
  assert.ok(r.changedCells.includes('Orders!D4'));
  const sheet = H.resolveSheet(r.blueprint);
  assert.equal(sheet.columns.find((c) => c.key === 'qty').header, 'Quantity');
  assert.equal(sheet.columns.find((c) => c.key === 'rate').width, 130);
  assert.equal(sheet.conditionalRules.length, 1);
  ev = H.evaluateSheet(sheet);
  assert.equal(ev.a1.D4, 12000);

  // User edits Desk rate; AI patch on that cell must report a conflict and keep the user value.
  let touched = H.applySheetPatch(r.blueprint, { ops: [{ op: 'update_cells', cells: [{ cell: 'C3', value: 9500 }] }] });
  touched = { ...touched.blueprint, userTouchedCells: ['Orders!C3'] };
  const conflict = H.applySheetPatch(touched, { ops: [{ op: 'update_cells', cells: [{ cell: 'C3', value: 10000 }] }] });
  assert.equal(conflict.ok, true);
  assert.equal(conflict.conflicts.length, 1);
  assert.equal(conflict.conflicts[0].cell, 'Orders!C3');
  assert.equal(H.resolveSheet(conflict.blueprint).rows[1].rate, 9500);
  const forced = H.applySheetPatch(touched, { ops: [{ op: 'update_cells', cells: [{ cell: 'C3', value: 10000 }] }] }, { force: true });
  assert.equal(forced.conflicts.length, 0);
  assert.equal(H.resolveSheet(forced.blueprint).rows[1].rate, 10000);

  // sort_rows desc by amount keeps formulas aligned with rows and remaps touched cells
  const sorted = H.applySheetPatch(r.blueprint, { ops: [{ op: 'sort_rows', column: 'amount', direction: 'desc' }] });
  assert.equal(sorted.ok, true);
  assert.equal(H.resolveSheet(sorted.blueprint).rows[0].item, 'TOTAL');
  assert.equal(H.resolveSheet(sorted.blueprint).rows[1].item, 'Desk');

  // delete_rows removes the first data row (Chair), leaving Desk + TOTAL
  const del = H.applySheetPatch(r.blueprint, { ops: [{ op: 'delete_rows', rows: [1] }] });
  assert.equal(del.ok, true);
  assert.equal(H.resolveSheet(del.blueprint).rows.length, 2);
  assert.equal(H.resolveSheet(del.blueprint).rows[0].item, 'Desk');

  // add_sheet with a cross-sheet formula
  const added = H.applySheetPatch(r.blueprint, { ops: [{ op: 'add_sheet', name: 'Summary', columns: [{ key: 'label', header: 'Label', type: 'text' }, { key: 'total', header: 'Total', type: 'formula' }], rows: [{ label: 'All', total: "=SUM(Orders!D2:D3)" }] }] });
  assert.equal(added.ok, true);
  assert.equal(added.blueprint.sheets.length, 2);
  const sumSheet = added.blueprint.sheets.find((s) => s.name === 'Summary');
  const wbEval = H.evaluateWorkbook(added.blueprint);
  assert.equal(wbEval.sheets[sumSheet.id].a1.B2, 12000);
});

test('spreadsheet query, audit, manifest-only context and CSV/table helpers', () => {
  const bp = H.templateBlueprint('invoice-ledger');
  const q = H.querySheet(bp, {
    where: [{ column: 'status', operator: '=', value: 'Due' }],
    groupBy: 'status',
    aggregate: [{ column: 'total', op: 'sum', as: 'totalDue' }],
  });
  assert.equal(q.ok, true);
  assert.equal(q.data.matched, 2);
  assert.equal(q.data.groups[0].totalDue, 42500 * 1.18 + 64000 * 1.12);

  const agg = H.querySheet(bp, { aggregate: [{ column: 'subtotal', op: 'sum', as: 'subtotal' }, { column: 'subtotal', op: 'avg', as: 'avg' }] });
  assert.equal(agg.ok, true);
  assert.equal(agg.data.aggregates.subtotal, 85000 + 42500 + 64000);
  assert.equal(H.querySheet(bp, { where: [{ column: 'nope', operator: '=', value: 1 }] }).ok, false);

  // Manifest must stay compact even for a huge sheet.
  const big = H.createBlankSpreadsheet('Big', 'Data', [
    { key: 'name', header: 'Name', type: 'text' },
    { key: 'amount', header: 'Amount', type: 'currency' },
    { key: 'tax', header: 'Tax', type: 'formula' },
  ], Array.from({ length: 300 }, (_, i) => ({ name: 'Row ' + i, amount: i * 10, tax: `=B${i + 2}*0.18` })));
  const m = H.sheetManifest(big);
  assert.equal(m.rowCount, 300);
  assert.equal(m.sampleRows.length, 5);
  assert.ok(m.columns.length === 3);
  assert.ok(m.formulaColumns.includes('tax'));
  assert.ok(JSON.stringify(m).length < 2000);
  assert.ok(H.manifestSummary(m).length < 600);

  // Audit: formula error, duplicate rows, missing totals
  const bad = {
    id: 's', kind: 'spreadsheet', title: 'Bad', activeSheetId: 'audit', version: 0, userTouchedCells: [],
    sheets: [{
      id: 'audit', name: 'Audit',
      columns: [
        { key: 'item', header: 'Item', type: 'text' },
        { key: 'amount', header: 'Amount', type: 'currency' },
        { key: 'calc', header: 'Calc', type: 'formula' },
      ],
      rows: [
        { item: 'A', amount: 100, calc: '=B2/0' },
        { item: 'A', amount: 100, calc: '=B3/0' },
        { item: 'B', amount: 50, calc: '' },
      ],
    }],
  };
  const audit = H.auditSheet(bad);
  assert.equal(audit.ok, true);
  const kinds = new Set(audit.issues.map((i) => i.kind));
  assert.ok(kinds.has('formula_error'));
  assert.ok(kinds.has('empty_formula'));
  assert.ok(kinds.has('duplicate_rows'));
  assert.ok(kinds.has('missing_total'));

  // CSV + table helpers
  const csv = H.sheetToCsv(bp);
  assert.equal(csv.ok, true);
  assert.match(csv.csv.split('\r\n')[0], /^Invoice No,Client,/);
  assert.match(csv.csv, /100300/);
  const rows = H.parseCsvRows('Name,Amount\nChair,100\n"Desk, large",200');
  assert.equal(rows.length, 3);
  assert.equal(rows[2][0], 'Desk, large');
  const bp2 = H.blueprintFromRows('Imported', [['Name', 'Qty', 'Rate'], ['Chair', '2', '1500'], ['Desk', '1', '9000']]);
  assert.equal(H.validateSpreadsheetBlueprint(bp2).ok, true);
  assert.equal(bp2.sheets[0].columns.find((c) => c.header === 'Qty').type, 'number');
  assert.equal(bp2.sheets[0].rows.length, 2);
  assert.equal(H.inferColumnType(['2026-01-02', '2026-02-03']), 'date');
  assert.equal(H.columnLetter(27), 'AB');
  assert.equal(H.columnIndexFromLetter('AA'), 26);
  assert.equal(H.cellAddress('Sheet1', 2, 4), 'Sheet1!C4');
  const reordered = H.reorderSheetColumns(bp, bp.activeSheetId, 'client', -1);
  assert.equal(reordered.sheets[0].columns[0].key, 'client');
  const ruleRemoved = H.removeConditionalRule(bp, bp.activeSheetId, 0);
  assert.equal(ruleRemoved.sheets[0].conditionalRules.length, (bp.sheets[0].conditionalRules || []).length - 1);
});

/* --------------------------------- Mascot ---------------------------------- */

test('mascot states, copy, runtime mapping and 20px sidebar waiting footer', () => {
  assert.deepEqual(H.MASCOT_STATES, ['idle', 'waking_model', 'thinking', 'waiting_for_user', 'autofilled_review', 'preview_ready', 'searching_web', 'offloaded', 'recovering']);
  for (const s of H.MASCOT_STATES) assert.equal(typeof H.MASCOT_COPY[s], 'string');
  assert.match(H.MASCOT_COPY.waiting_for_user, /→/);
  assert.match(H.MASCOT_COPY.autofilled_review, /quick check/);
  assert.match(H.MASCOT_COPY.offloaded, /GPU resting/);
  assert.match(H.MASCOT_COPY.recovering, /lighter path/);
  assert.equal(H.mascotStateFromRuntime('downloading'), 'waking_model');
  assert.equal(H.mascotStateFromRuntime('loading'), 'waking_model');
  assert.equal(H.mascotStateFromRuntime('thinking'), 'thinking');
  assert.equal(H.mascotStateFromRuntime('ready', true, { waiting: true }), 'waiting_for_user');
  assert.equal(H.mascotStateFromRuntime('offloaded'), 'offloaded');
  assert.equal(H.mascotStateFromRuntime('recovering'), 'recovering');
  assert.equal(H.mascotStateFromRuntime('error'), 'recovering');
  assert.equal(H.mascotStateFromRuntime('ready', true), 'idle');

  const footDoc = H.waitingFooterHtml('doc');
  assert.match(footDoc, /data-ds-wait-foot="doc"/);
  assert.match(footDoc, /pet-mini/);
  assert.match(footDoc, /hidden/);
  assert.match(footDoc, /Waiting while you check/);
  const footSheet = H.waitingFooterHtml('sheet');
  assert.match(footSheet, /Waiting on your sheet edits →/);
  assert.equal(H.waitingCopyFor('waiting_for_user', 'sheet'), 'Waiting on your sheet edits →');
  assert.equal(H.waitingCopyFor('waiting_for_user', 'doc'), 'Waiting while you check Details →');
});

/* --------------------------- Tools + domain routing -------------------------- */

test('spreadsheet tools are strict Zod tools registered in the sheets domain', () => {
  const names = ['sheet.create', 'sheet.apply_patch', 'sheet.query', 'sheet.audit_formulas', 'sheet.export'];
  const registry = new H.ToolRegistry([...H.CORE_TOOLS, ...H.SHEET_TOOLS]);
  for (const n of names) {
    assert.ok(registry.knownNames().has(n), `${n} registered`);
    const tool = registry.get(n);
    assert.equal(typeof tool.zod.safeParse, 'function');
  }
  assert.equal(H.SHEET_TOOLS.length, 5);
  const route = H.routeDomains('Create an expense tracker spreadsheet and add GST totals');
  assert.ok(route.domains.includes('sheets'), `routed: ${route.domains}`);
  const toolNames = H.toolsForDomains(route.domains, 'local-first', registry.availableNames('local-first'));
  assert.ok(toolNames.includes('sheet.create') || toolNames.includes('sheet.apply_patch'));

  const create = H.sheetCreateSchema;
  assert.equal(create.safeParse({ template: 'expense-tracker' }).success, true);
  assert.equal(create.safeParse({ title: 'Only title' }).success, false);
  assert.equal(create.safeParse({ template: 'expense-tracker', extra: true }).success, false);
  assert.equal(create.safeParse({ template: 'expense-tracker', rows: [{ item: 'x', qty: 'bad' }] }).success, true); // qty is generic cell value? see columns
  assert.equal(H.sheetApplyPatchToolSchema.safeParse({ ops: [{ op: 'update_cells', cells: [{ cell: 'A2', value: 'x' }] }] }).success, true);
  assert.equal(H.sheetApplyPatchToolSchema.safeParse({ ops: [{ op: 'update_cells', cells: [] }] }).success, false);
  assert.equal(H.sheetApplyPatchToolSchema.safeParse({ ops: [{ op: 'bad_op' }] }).success, false);
  assert.equal(H.sheetExportSchema.safeParse({ format: 'xlsx' }).success, true);
  assert.equal(H.sheetExportSchema.safeParse({ format: 'docx' }).success, false);
  assert.equal(H.sheetAuditFormulasSchema.safeParse({ extra: 1 }).success, false);
  assert.match(H.SHEET_RULES, /Never calculate sums/);
  assert.ok(H.ToolRegistry.prototype.discover.call(registry, 'spreadsheet totals formula', 'local-first').some((t) => t.name.startsWith('sheet.')));
});

test('sheet tools execute through the shared session: create, patch with formula, query, audit, export', async () => {
  H.sheetSession.close();
  const tools = Object.fromEntries(H.SHEET_TOOLS.map((t) => [t.name, t]));
  const ctx = { privacyMode: 'local-first', confirmed: true, signal: new AbortController().signal, attachments: [], runtime: { navigate: () => {} } };

  // No sheet open -> clear error
  let res = await tools['sheet.apply_patch'].execute({ ops: [{ op: 'append_rows', rows: [{ item: 'x' }] }] }, ctx);
  assert.equal(res.ok, false);
  assert.match(res.summary, /sheet\.create/);

  res = await tools['sheet.create'].execute({ template: 'expense-tracker', title: 'April expenses' }, ctx);
  assert.equal(res.ok, true);
  assert.equal(H.sheetSession.hasActive(), true);
  assert.equal(H.sheetSession.getActive().title, 'April expenses');
  assert.ok(res.data.manifest.sampleRows.length <= 5);

  // Apply a patch with a formula column (total = amount * qty style), appended row, then verify computed value.
  // The expense template has 5 rows (4 data + TOTAL at row 6), so the appended row lands on row 7.
  res = await tools['sheet.apply_patch'].execute({
    ops: [
      { op: 'append_rows', rows: [{ date: '2026-04-15', category: 'Travel', description: 'Train ticket', mode: 'UPI', amount: 1200, taxPct: 0.05, taxAmount: '=E7*F7', total: '=E7+G7' }] },
    ],
  }, ctx);
  assert.equal(res.ok, true);
  const active = H.sheetSession.getActive();
  const ev = H.evaluateSheet(H.resolveSheet(active));
  assert.equal(ev.a1.G7, 60);
  assert.equal(ev.a1.H7, 1260);
  assert.ok(typeof ev.a1.H2 === 'number');

  res = await tools['sheet.query'].execute({ where: [{ column: 'category', operator: '=', value: 'Travel' }], aggregate: [{ column: 'amount', op: 'sum', as: 'travelTotal' }] }, ctx);
  assert.equal(res.ok, true);
  assert.equal(res.data.aggregates.travelTotal, 850 + 1200);

  res = await tools['sheet.audit_formulas'].execute({}, ctx);
  assert.equal(res.ok, true);
  assert.equal(typeof res.data.totalIssues, 'number');

  // User protection through the session: mark a cell touched, AI patch must report conflict
  H.sheetSession.patch({ ops: [{ op: 'update_cells', cells: [{ cell: 'E2', value: 999 }] }] }, { source: 'user' });
  res = await tools['sheet.apply_patch'].execute({ ops: [{ op: 'update_cells', cells: [{ cell: 'E2', value: 111 }] }] }, ctx);
  assert.equal(res.ok, true);
  assert.equal(res.data.conflicts.length, 1);
  assert.equal(H.resolveSheet(H.sheetSession.getActive()).rows[0].amount, 999);

  // 10-step undo restores the earlier values (session-level)
  for (let i = 0; i < 4; i++) H.sheetSession.patch({ ops: [{ op: 'update_cells', cells: [{ cell: 'E2', value: 1000 + i }] }] }, { source: 'user' });
  assert.equal(H.resolveSheet(H.sheetSession.getActive()).rows[0].amount, 1003);
  assert.equal(H.sheetSession.undo(), true);
  assert.equal(H.resolveSheet(H.sheetSession.getActive()).rows[0].amount, 1002);

  // Export: csv artifact + pdf html + bulk handoff
  res = await tools['sheet.export'].execute({ format: 'csv' }, ctx);
  assert.equal(res.ok, true);
  assert.ok(res.artifacts && res.artifacts[0].dataUrl.startsWith('data:text/csv'));
  res = await tools['sheet.export'].execute({ format: 'pdf' }, ctx);
  assert.equal(res.ok, true);
  assert.match(res.artifacts[0].text, /<table>/);
  res = await tools['sheet.export'].execute({ format: 'bulk' }, ctx);
  assert.equal(res.ok, true);
  assert.ok(res.data.rows >= 5);
  assert.ok(H.activeSheetTable(H.sheetSession.getActive()).headers.includes('Total'));

  H.sheetSession.close();
  assert.equal(H.sheetSession.hasActive(), false);
});

test('sheet sidebar renders the shared chrome with five tabs, grid hooks and waiting footer', () => {
  H.sheetSession.close();
  const bp = H.templateBlueprint('monthly-budget');
  H.sheetSession.open(bp, { pushUndo: false });
  const snap = H.sheetSession.snapshot();
  const preview = H.renderSheetSidebarHtml(snap, { panel: 'preview', selected: { sheetId: bp.activeSheetId, colKey: 'planned', rowIdx: 0 } });
  assert.match(preview, /class="rd-panel ds-panel ss-panel"/);
  for (const tab of ['preview', 'templates', 'structure', 'data', 'export']) {
    assert.match(preview, new RegExp(`data-ss-tab="${tab}"`));
  }
  assert.match(preview, /data-ss-cell="planned" data-ss-row="0"/);
  assert.match(preview, /data-ss-formula/);
  assert.match(preview, /=SUM\(B2:B6\)/); // raw formula in formula bar for the TOTAL row cell when selected
  assert.match(preview, /data-ds-wait-foot="sheet"/);
  assert.match(preview, /pet-mini/);

  const structure = H.renderSheetSidebarHtml(snap, { panel: 'structure' });
  assert.match(structure, /data-ss-col-type=/);
  assert.match(structure, /data-ss-act="add-rule"/);
  const data = H.renderSheetSidebarHtml(snap, { panel: 'data' });
  assert.match(data, /data-ss-row-field="planned"/);
  assert.match(data, /id="ssImportFile"/);
  const exp = H.renderSheetSidebarHtml(snap, { panel: 'export' });
  assert.match(exp, /data-ss-export="xlsx"/);
  assert.match(exp, /data-ss-export="bulk"/);
  const templates = H.renderSheetSidebarHtml(snap, { panel: 'templates' });
  assert.ok((templates.match(/data-ss-tpl="/g) || []).length >= 6);
  assert.match(H.sheetPillText(bp), /Spreadsheet ready in sidebar/);
  H.sheetSession.close();
});

test('persistence boundary: guest sheets stay in sessionStorage, logged-in sheets use user-scoped localStorage', () => {
  const sessionMap = new Map();
  const localMap = new Map();
  globalThis.sessionStorage = { getItem: (k) => (sessionMap.has(k) ? sessionMap.get(k) : null), setItem: (k, v) => sessionMap.set(k, String(v)), removeItem: (k) => sessionMap.delete(k) };
  globalThis.localStorage = { getItem: (k) => (localMap.has(k) ? localMap.get(k) : null), setItem: (k, v) => localMap.set(k, String(v)), removeItem: (k) => localMap.delete(k) };
  globalThis.window = globalThis.window || {};
  globalThis.window.QuikHarness = { getAuth: () => ({ isLoggedIn: false, userId: null }) };
  H.sheetSession.close();
  H.sheetSession.openTemplate('inventory-tracker');
  assert.ok(sessionMap.has('qt_guest_sheets_v1'));
  assert.equal(localMap.size, 0, 'guest workbook never touches localStorage');
  assert.equal(H.currentSheetAuth().isLoggedIn, false);
  assert.match(H.sheetSession.persistenceLabel(), /Guest session only/);

  // Switch to a logged-in user: stored under the user namespace, not visible in the guest list.
  globalThis.window.QuikHarness = { getAuth: () => ({ isLoggedIn: true, userId: 'user_42' }) };
  H.sheetSession.clearView();
  assert.equal(H.sheetSession.hasActive(), false);
  H.sheetSession.openTemplate('monthly-budget');
  assert.ok(localMap.has('quiktools_user_sheets_v1:user_42'));
  const savedUser = H.loadSavedSheets({ isLoggedIn: true, userId: 'user_42' });
  assert.equal(savedUser.length, 1);
  assert.equal(savedUser[0].templateId, 'monthly-budget');
  assert.equal(H.loadSavedSheets({ isLoggedIn: true, userId: 'user_99' }).length, 0);
  assert.match(H.sheetSession.persistenceLabel(), /Saved to your account/);
  H.sheetSession.close();
  delete globalThis.sessionStorage;
  delete globalThis.localStorage;
  delete globalThis.window.QuikHarness;
});

test('vendor libraries are present and lazy: nothing loads in Node / boot', () => {
  const loaded = H.loadedSpreadsheetLibs();
  assert.equal(loaded.papaparse, false);
  assert.equal(loaded.hyperformula, false);
  assert.equal(loaded.exceljs, false);
  assert.match(H.SPREADSHEET_VENDOR_URLS.papaparse, /papaparse/);
  assert.match(H.SPREADSHEET_VENDOR_URLS.exceljs, /exceljs/);
  assert.match(H.SPREADSHEET_VENDOR_URLS.hyperformula, /hyperformula/);
  // Node build has no DOM script loader: loaders resolve null instead of throwing.
  assert.equal(typeof H.loadPapa, 'function');
});
