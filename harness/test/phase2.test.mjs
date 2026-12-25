import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseLooseJson, extractTextToolCalls, parseNativeToolCalls, normalizeInvocations, adaptToolCalls,
  validateToolArgs, checkPermission, isExternalToolHidden, matchFastPath, routeDomains, toolsForDomains,
  DOMAIN_TOOLS, ToolRegistry, CORE_TOOLS, invoiceCreateCompleteSchema, docsGenerateForPersonSchema,
  pdfMergeSchema, imageStudioProcessSchema, zipStore, parseCsvRows, PRIVACY_MODES, isPrivacyMode,
  renderActivityHtml, renderArtifactsHtml, escapeHtml, bytesToBase64, base64ToBytes,
} from '../dist/harness.test.mjs';

const reg = new ToolRegistry(CORE_TOOLS);
const known = reg.knownNames();

test('loose JSON parser repairs common model mistakes', () => {
  assert.deepEqual(parseLooseJson('```json\n{"a": 1, "b": [1,2,],}\n```'), { a: 1, b: [1, 2] });
  assert.deepEqual(parseLooseJson("{name: 'invoice.create_complete', arguments: {items: [], flag: True}}"), { name: 'invoice.create_complete', arguments: { items: [], flag: true } });
  assert.deepEqual(parseLooseJson('“{"a": 1}”'), { a: 1 });
  assert.deepEqual(parseLooseJson('{"name":"x","arguments":"{\\"k\\":1}"}'), { name: 'x', arguments: '{"k":1}' });
  assert.equal(parseLooseJson('not json at all'), null);
});

test('<tool_call> blocks are parsed and removed from visible text', () => {
  const text = 'Let me check.\n<tool_call>{"name":"people.search","arguments":{"query":"Mira"}}</tool_call>\nDone.';
  const res = extractTextToolCalls(text);
  assert.equal(res.calls.length, 1);
  assert.equal(res.calls[0].name, 'people.search');
  assert.deepEqual(res.calls[0].arguments, { query: 'Mira' });
  assert.ok(!res.text.includes('<tool_call>'));
  assert.match(res.text, /Let me check/);

  const bare = extractTextToolCalls('{"name":"branding.get_profile","arguments":{}}');
  assert.equal(bare.calls.length, 1);
  assert.equal(bare.text, '');
});

test('native tool_calls and text fallback both normalize to ToolInvocation', () => {
  const native = adaptToolCalls({
    nativeToolCalls: [{ id: 'c1', type: 'function', function: { name: 'functions.people.search', arguments: '{"query":"Jon"}' } }],
    text: '',
    knownNames: known,
  });
  assert.equal(native.invocations.length, 1);
  assert.equal(native.invocations[0].name, 'people.search');
  assert.equal(native.invocations[0].id, 'c1');

  const text = adaptToolCalls({ text: '<tool_call>{"name":"people.search","arguments":{"query":"Jon"}}</tool_call>', knownNames: known });
  assert.equal(text.invocations[0].name, 'people.search');

  const unknown = adaptToolCalls({ text: '<tool_call>{"name":"shell.exec","arguments":{"cmd":"rm -rf /"}}</tool_call>', knownNames: known });
  assert.equal(unknown.invocations.length, 0);
  assert.equal(unknown.rejected.length, 1);
  assert.match(unknown.rejected[0].reason, /Unknown tool/);
});

test('Zod strict schemas reject unknown keys and bad types with concise errors', () => {
  const ok = validateToolArgs(reg.get('invoice.create_complete').zod, { person: 'Mira Patel', items: [{ description: 'Design', quantity: 2, unitPrice: 500 }] });
  assert.equal(ok.ok, true);
  const extra = validateToolArgs(invoiceCreateCompleteSchema, { person: 'Mira Patel', items: [{ description: 'Design' }], evil: true });
  assert.equal(extra.ok, false);
  assert.match(extra.error, /Unrecognized key|unrecognized/i);
  const missing = validateToolArgs(docsGenerateForPersonSchema, { subject: 'No type' });
  assert.equal(missing.ok, false);
  const badType = validateToolArgs(pdfMergeSchema, { attachmentIds: 'a1' });
  assert.equal(badType.ok, false);
  const badOp = validateToolArgs(imageStudioProcessSchema, { op: 'hack' });
  assert.equal(badOp.ok, false);
});

test('invalid JSON arguments are rejected, not executed', () => {
  const res = adaptToolCalls({ text: '<tool_call>{"name":"people.search","arguments":{broken</tool_call>', knownNames: known });
  assert.equal(res.invocations.length, 0);
  assert.equal(res.rejected.length, 1);
});

test('permission gate enforces privacy modes', () => {
  assert.equal(checkPermission('read', 'air-gapped').allowed, true);
  assert.equal(checkPermission('write_local', 'air-gapped').allowed, true);
  const air = checkPermission('external_network', 'air-gapped');
  assert.equal(air.allowed, false);
  assert.equal(air.needsConfirm, undefined);
  assert.match(air.reason, /Air-gapped/);
  const local = checkPermission('external_network', 'local-first');
  assert.equal(local.allowed, false);
  assert.ok(local.needsConfirm);
  assert.equal(checkPermission('external_network', 'local-first', { confirmed: true }).allowed, true);
  assert.equal(checkPermission('external_network', 'connected').allowed, true);
  const destructive = checkPermission('destructive', 'connected');
  assert.equal(destructive.allowed, false);
  assert.ok(destructive.needsConfirm);
  assert.equal(checkPermission('destructive', 'connected', { confirmed: true }).allowed, true);
  assert.equal(isExternalToolHidden({ permission: 'external_network' }, 'air-gapped'), true);
  assert.equal(isExternalToolHidden({ permission: 'external_network' }, 'local-first'), false);
});

test('air-gapped hides web tools from schemas and discover', () => {
  const withWeb = new ToolRegistry([
    ...CORE_TOOLS,
    { name: 'web.search', description: 'Search the web', permission: 'external_network', domains: ['web'], parameters: { type: 'object', properties: {} }, zod: invoiceCreateCompleteSchema, execute: async () => ({ ok: true, summary: '' }) },
  ]);
  assert.equal(withWeb.specsFor(['web.search'], 'air-gapped').schemas.length, 0);
  assert.equal(withWeb.specsFor(['web.search'], 'local-first').schemas.length, 1);
  assert.equal(withWeb.discover('web search', 'air-gapped').some((t) => t.permission === 'external_network'), false);
  assert.equal(withWeb.availableNames('air-gapped').has('web.search'), false);
  assert.equal(withWeb.availableNames('local-first').has('web.search'), true);
});

test('Tier 1 fast path: slash commands, chips, attachments', () => {
  assert.equal(matchFastPath({ text: '/pdf' }).route, '#/pdftools');
  assert.equal(matchFastPath({ text: '/signature' }).route, '#/emailsig');
  assert.equal(matchFastPath({ text: '/bg' }).route, '#/imagestudio/bg');
  assert.equal(matchFastPath({ text: '/help' }).kind, 'reply');
  assert.equal(matchFastPath({ text: 'Open PDF Studio' }).route, '#/pdftools');
  assert.equal(matchFastPath({ text: 'What is a good invoice numbering scheme?' }), null);

  const pdfs = [
    { id: 'a1', name: 'one.pdf', type: 'application/pdf', size: 100, kind: 'pdf' },
    { id: 'a2', name: 'two.pdf', type: 'application/pdf', size: 100, kind: 'pdf' },
  ];
  const merge = matchFastPath({ text: 'merge these PDFs', attachments: pdfs });
  assert.equal(merge.kind, 'tool');
  assert.equal(merge.tool, 'pdf.merge');
  assert.deepEqual(merge.args.attachmentIds, ['a1', 'a2']);

  const img = [{ id: 'i1', name: 'photo.png', type: 'image/png', size: 100, kind: 'image', width: 800, height: 600 }];
  const crop = matchFastPath({ text: 'crop 16:9', attachments: img });
  assert.equal(crop.tool, 'image_studio.process');
  assert.equal(crop.args.op, 'crop');
  assert.equal(crop.args.aspect, '16:9');
  const bg = matchFastPath({ text: 'remove background', attachments: img });
  assert.equal(bg.args.op, 'remove_bg');
});

test('domain router picks 1-2 domains and respects air-gapped', () => {
  const inv = routeDomains('Create an invoice for Mira Patel for website design 1200', [], 'local-first');
  assert.ok(inv.domains.includes('workspace'));
  const pdf = routeDomains('Extract the total from this pdf', [{ id: 'a', name: 'x.pdf', type: 'application/pdf', size: 1, kind: 'pdf' }], 'local-first');
  assert.ok(pdf.domains.includes('pdf_files'));
  const gen = routeDomains('generate an image of a mountain logo', [], 'local-first');
  assert.ok(gen.domains.includes('image_gen'));
  const web = routeDomains('search the web for latest news', [], 'local-first');
  assert.ok(web.domains.includes('web'));
  const air = routeDomains('search the web for latest news', [], 'air-gapped');
  assert.ok(!air.domains.includes('web'));
  const fallback = routeDomains('hello there', [], 'local-first');
  assert.deepEqual(fallback.domains, ['workspace', 'docs']);
  const names = toolsForDomains(['workspace'], 'local-first', new Set(Object.keys(DOMAIN_TOOLS).flatMap((d) => DOMAIN_TOOLS[d])));
  assert.equal(names.length <= 6, true);
});

test('registry discover finds tools by keyword', () => {
  const found = reg.discover('merge pdf files', 'local-first').map((t) => t.name);
  assert.ok(found.includes('pdf.merge'));
  const inv = reg.discover('invoice', 'local-first').map((t) => t.name);
  assert.ok(inv.includes('invoice.create_complete'));
  assert.equal(PRIVACY_MODES.length, 3);
  assert.equal(isPrivacyMode('local-first'), true);
  assert.equal(isPrivacyMode('offline'), false);
});

test('at most 6 domain schemas plus discover are injected', () => {
  const names = ['people.search', 'people.get', 'branding.get_profile', 'invoice.create_complete', 'docs.generate_for_person', 'pdf.scan_and_extract', 'tools.discover'];
  const specs = reg.specsFor(names, 'local-first');
  assert.ok(specs.schemas.length <= 7);
  assert.ok(specs.schemas.every((s) => s.name && s.description && s.parameters));
});

test('zipStore creates a valid store-only ZIP', () => {
  const zip = zipStore([{ name: 'a.txt', data: 'hello' }, { name: 'b.txt', data: 'world' }]);
  assert.equal(String.fromCharCode(zip[0], zip[1]), 'PK');
  assert.equal(zip[0], 0x50); assert.equal(zip[1], 0x4b); assert.equal(zip[2], 0x03); assert.equal(zip[3], 0x04);
  // End of central directory record present
  const tail = zip.subarray(zip.length - 22);
  assert.equal(tail[0], 0x50); assert.equal(tail[1], 0x4b); assert.equal(tail[2], 0x05); assert.equal(tail[3], 0x06);
  const text = new TextDecoder().decode(zip);
  assert.ok(text.includes('a.txt') && text.includes('b.txt'));
});

test('CSV parser handles quotes, commas and newlines', () => {
  const rows = parseCsvRows('name,amount\n"Mira Patel","1,200"\n"Line\nBreak",300\n');
  assert.deepEqual(rows[0], ['name', 'amount']);
  assert.deepEqual(rows[1], ['Mira Patel', '1,200']);
  assert.deepEqual(rows[2], ['Line\nBreak', '300']);
});

test('activity and artifact HTML escape untrusted text', () => {
  const html = renderArtifactsHtml([{ id: 'a1', kind: 'invoice', title: '<script>alert(1)</script>', subtitle: 'x & y', text: 'hi', regeneratePrompt: 'make it', createdAt: '' }]);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('data-qt-artifact-regen="a1"'));
  const act = renderActivityHtml([{ label: 'Searched People', status: 'done' }, { label: 'Generated Invoice', status: 'running' }]);
  assert.ok(act.includes('Searched People → Generated Invoice'));
  assert.ok(act.includes('open'));
  assert.equal(escapeHtml('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
});

test('base64 helpers round-trip binary', () => {
  const bytes = new Uint8Array([0, 1, 2, 250, 255]);
  assert.deepEqual(Array.from(base64ToBytes(bytesToBase64(bytes))), [0, 1, 2, 250, 255]);
});
