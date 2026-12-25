import test from 'node:test';
import assert from 'node:assert/strict';

import * as h from '../dist/harness.test.mjs';

const sampleVisaDoc = {
  id: 'doc_visa_1',
  title: 'Student Visa Cover Letter',
  documentType: 'student_visa_cover_letter',
  purpose: 'Support student visa application',
  recipient: 'The Visa Officer',
};

test('Rule A: Ambiguous railway letter asks what the letter is about without opening visa workflow', () => {
  const r = h.analyzeRequestIntent('I need to write a letter to provide to railway officer', {
    activeDocument: sampleVisaDoc,
  });
  assert.equal(r.intent, 'create_document');
  assert.equal(r.artifactType, 'formal_letter');
  assert.equal(r.recipient, 'Railway Officer');
  assert.equal(r.purpose, null);
  assert.equal(r.needsClarification, true);
  assert.ok(r.clarificationQuestion && /what is the letter about/i.test(r.clarificationQuestion));
  assert.notEqual(r.documentType, 'student_visa_cover_letter');
  assert.equal(r.existingDocumentAction, 'create_new');
});

test('Follow-up clarification after railway officer resolves to parcel authorisation without visa fields', () => {
  const pending = h.analyzeRequestIntent('Write a letter to railway officer');
  const out = h.buildDynamicDocumentFromRequest(
    'I need to authorise my brother to collect my bike from Ahmedabad railway station.',
    { pendingIntent: pending },
  );
  assert.equal(out.intent.intent, 'create_document');
  assert.equal(out.intent.documentType, 'railway_parcel_authorisation');
  assert.equal(out.intent.needsClarification, false);
  assert.ok(out.blueprint);
  const keys = out.blueprint.fields.map((f) => f.key);
  assert.ok(keys.includes('sender_name'));
  assert.ok(keys.includes('railway_station'));
  assert.ok(keys.includes('authorised_person'));
  assert.ok(keys.includes('consignment_number'));
  assert.ok(!keys.includes('institution'));
  assert.ok(!keys.includes('destination_country'));
  assert.ok(!keys.includes('programme'));
  assert.equal(out.blueprint.values.railway_station, 'Ahmedabad Railway Station');
  assert.equal(out.blueprint.values.relationship, 'Brother');
  assert.equal(out.blueprint.values.item_description, 'Bike');
  assert.equal(out.validation.ok, true);
  assert.equal(out.validation.unresolvedTokens.length, 0);
});

test('Railway complaint generates complaint-specific fields cleanly', () => {
  const out = h.buildDynamicDocumentFromRequest('Write a railway complaint about damaged luggage at Vadodara railway station');
  assert.equal(out.intent.documentType, 'railway_complaint');
  assert.ok(out.blueprint);
  const keys = out.blueprint.fields.map((f) => f.key);
  assert.ok(keys.includes('complaint_subject'));
  assert.ok(keys.includes('incident_date'));
  assert.ok(keys.includes('ticket_pnr'));
  assert.ok(keys.includes('incident_description'));
  assert.ok(keys.includes('expected_resolution'));
  assert.equal(out.validation.ok, true);
});

test('Authorise my brother to collect a parcel generates parcel authorisation schema', () => {
  const out = h.buildDynamicDocumentFromRequest('Authorise my brother to collect a parcel from Ahmedabad railway station');
  assert.equal(out.intent.documentType, 'railway_parcel_authorisation');
  assert.ok(out.blueprint);
  assert.ok(out.blueprint.fields.some((f) => f.key === 'authorised_person'));
  assert.ok(out.blueprint.fields.some((f) => f.type === 'checkbox' && f.key === 'has_consignment'));
  assert.equal(out.validation.ok, true);
});

test('Create a student visa cover letter generates student visa-specific fields only when requested', () => {
  const out = h.buildDynamicDocumentFromRequest('Create a student visa cover letter for United Kingdom');
  assert.equal(out.intent.documentType, 'student_visa_cover_letter');
  assert.ok(out.blueprint);
  const keys = out.blueprint.fields.map((f) => f.key);
  assert.ok(keys.includes('applicant_name'));
  assert.ok(keys.includes('destination_country'));
  assert.ok(keys.includes('institution'));
  assert.ok(keys.includes('programme'));
  assert.ok(keys.includes('intake_date'));
  assert.ok(keys.includes('funding_details'));
  assert.equal(out.blueprint.values.destination_country, 'United Kingdom');
  assert.equal(out.validation.ok, true);
});

test('School leave request generates school leave fields', () => {
  const out = h.buildDynamicDocumentFromRequest('Write a letter to school principal requesting leave for 3 days');
  assert.equal(out.intent.documentType, 'school_leave_request');
  assert.ok(out.blueprint);
  const keys = out.blueprint.fields.map((f) => f.key);
  assert.ok(keys.includes('student_name'));
  assert.ok(keys.includes('school_name'));
  assert.ok(keys.includes('leave_start_date'));
  assert.ok(keys.includes('leave_end_date'));
  assert.ok(keys.includes('leave_reason'));
  assert.equal(out.validation.ok, true);
});

test('Job reference letter generates employment reference fields', () => {
  const out = h.buildDynamicDocumentFromRequest('Write a job reference letter');
  assert.equal(out.intent.documentType, 'job_reference_letter');
  assert.ok(out.blueprint);
  const keys = out.blueprint.fields.map((f) => f.key);
  assert.ok(keys.includes('referee_name'));
  assert.ok(keys.includes('candidate_name'));
  assert.ok(keys.includes('candidate_role'));
  assert.ok(keys.includes('employment_period'));
  assert.ok(keys.includes('key_achievements'));
  assert.equal(out.validation.ok, true);
});

test('Create an invoice for my customer generates invoice schema, not letter fields', () => {
  const out = h.buildDynamicDocumentFromRequest('Create an invoice for my customer');
  assert.equal(out.intent.documentType, 'invoice');
  assert.equal(out.intent.artifactType, 'invoice');
  assert.ok(out.blueprint);
  const keys = out.blueprint.fields.map((f) => f.key);
  assert.ok(keys.includes('customer_name'));
  assert.ok(keys.includes('invoice_number'));
  assert.ok(keys.includes('line_items'));
  assert.ok(keys.includes('tax_rate'));
  assert.ok(!keys.includes('applicant_name'));
  assert.ok(!keys.includes('railway_station'));
  assert.equal(out.validation.ok, true);
});

test('Editing commands modify active document, protect manual fields, and support undo', () => {
  const created = h.buildDynamicDocumentFromRequest('Authorise my brother to collect a parcel from Ahmedabad railway station');
  const bp0 = created.blueprint;

  const r1 = h.analyzeRequestIntent('Make this letter more formal', {
    activeDocument: { id: 'd1', title: bp0.title, documentType: bp0.docType },
  });
  assert.equal(r1.intent, 'edit_document');
  assert.equal(r1.existingDocumentAction, 'modify_existing');

  const edFormal = h.editDynamicBlueprint(bp0, 'Make this letter more formal');
  assert.match(edFormal.blueprint.sections.find((s) => s.id === 'body').bodyTemplate, /formal consideration/i);

  const edName = h.editDynamicBlueprint(edFormal.blueprint, 'Add my name as Aarav Shah');
  assert.equal(edName.blueprint.values.sender_name, 'Aarav Shah');
  assert.match(edName.blueprint.sections.find((s) => s.id === 'body').bodyTemplate, /Aarav Shah/);

  // User manually locks sender_name and changes it; AI patch respects lock via splitBlueprintUpdates
  const locked = h.markUserTouched(edName.blueprint, 'sender_name');
  locked.values.sender_name = 'Kiran Mehta';
  const synced = h.syncDynamicBlueprintContent(locked);
  assert.match(synced.sections.find((s) => s.id === 'body').bodyTemplate, /Kiran Mehta/);

  // Remove recipient address dynamically from generic formal letter
  const generic = h.buildDynamicDocumentFromRequest('Write a letter to the Municipal Commissioner requesting street light repair');
  assert.ok(generic.blueprint.fields.some((f) => f.key === 'recipient_address'));
  const removed = h.editDynamicBlueprint(generic.blueprint, "Remove the recipient's address");
  assert.ok(!removed.blueprint.fields.some((f) => f.key === 'recipient_address'));

  // Undo / redo history stack
  const stack = new h.UndoStack();
  stack.push(JSON.stringify(bp0));
  stack.push(JSON.stringify(edName.blueprint));
  stack.pop();
  const prev = JSON.parse(stack.peek());
  assert.equal(prev.values.sender_name, undefined);
});

test('Rule B: Start a completely different document & Continue my existing visa letter', () => {
  const newDoc = h.analyzeRequestIntent('Start a completely different document', {
    activeDocument: sampleVisaDoc,
  });
  assert.equal(newDoc.existingDocumentAction, 'create_new');
  assert.equal(newDoc.needsClarification, true);

  const resume = h.analyzeRequestIntent('Continue my existing visa letter', {
    activeDocument: { id: 'd2', title: 'Railway Parcel Authorisation Letter', documentType: 'railway_parcel_authorisation' },
    existingDocuments: [
      sampleVisaDoc,
      { id: 'd2', title: 'Railway Parcel Authorisation Letter', documentType: 'railway_parcel_authorisation' },
    ],
  });
  assert.equal(resume.existingDocumentAction, 'continue_existing');
  assert.equal(resume.targetDocumentTitle, 'Student Visa Cover Letter');
});

test('Natural language detection works independently of active chat pill', () => {
  assert.equal(h.analyzeRequestIntent('I need a summary of this document.', { activePill: 'ask' }).intent, 'summarize');
  assert.equal(h.analyzeRequestIntent('Extract all the invoice numbers.', { activePill: 'ask' }).intent, 'extract_information');
  const tr = h.analyzeRequestIntent('Translate this to Gujarati.', { activePill: 'ask' });
  assert.equal(tr.intent, 'translate');
  assert.equal(tr.language, 'Gujarati');
  assert.equal(h.analyzeRequestIntent('Clean and format this rough draft.', { activePill: 'ask' }).intent, 'format_content');
});

test('Edge cases: empty, short, unresolved {{name}}/{{company}} detection, and schema HTML injection rejection', () => {
  const empty = h.analyzeRequestIntent('   ');
  assert.equal(empty.needsClarification, true);

  const short = h.analyzeRequestIntent('letter');
  assert.equal(short.needsClarification, true);

  // Reject HTML/CSS/JS injection inside dynamic DocumentField schemas
  assert.throws(() => {
    h.documentFieldSchema.parse({
      id: 'evil',
      label: '<script>alert(1)</script>',
      type: 'text',
      required: true,
    });
  });

  // Detect unresolved tokens like {{name}}, {{company}}, {applicant}
  const tokens = h.detectUnresolvedTemplateTokens('Dear {{name}} at {{company}}, applicant {applicant} applied.');
  assert.deepEqual(tokens, ['name', 'company', 'applicant']);

  // Dynamic rendered HTML must NOT leak unresolved {{tokens}} or Mira Patel / Air Resume demo defaults
  const rail = h.buildDynamicDocumentFromRequest('Authorise my brother to collect my bike from Ahmedabad railway station');
  const html = h.renderCustomDocHtml(rail.blueprint, { brand: { name: 'AIR RESUME', taxId: '24AABCN' } });
  assert.ok(!/\{\{[^}]+\}\}/.test(html));
  assert.ok(!/AIR RESUME|24AABCN|Mira Patel|Northfield University/i.test(html));
  assert.ok(/Ahmedabad Railway Station/i.test(html));
});

test('Intent tools validate and execute through the tool registry contract', async () => {
  const reg = new h.ToolRegistry(h.INTENT_TOOLS);
  const ctx = { confirmed: false, privacyMode: 'local-first' };
  const r1 = await reg.executeRequest({ tool: 'doc_intent.interpret', arguments: { message: 'Write a letter to railway officer' } }, ctx);
  assert.equal(r1.status, 'success');
  assert.equal(r1.data.result.needsClarification, true);

  const r2 = await reg.executeRequest({ tool: 'doc_intent.create_dynamic', arguments: { message: 'Write a railway complaint' } }, ctx);
  assert.equal(r2.status, 'success');
  assert.equal(r2.data.result.blueprint.docType, 'railway_complaint');

  const r3 = await reg.executeRequest({ tool: 'doc_intent.validate', arguments: { blueprint: r2.data.result.blueprint } }, ctx);
  assert.equal(r3.status, 'success');
});

test('Railway transport request with route, vehicle & date builds immediately without dropping chat context', () => {
  const out = h.buildDynamicDocumentFromRequest(
    'generate me a railway document to requst vehicle from ahmedabad to jharkhand on 20/12/2026',
  );
  assert.equal(out.intent.needsClarification, false);
  assert.ok(out.blueprint);
  assert.equal(out.blueprint.values.letter_date, '2026-12-20');
  assert.equal(out.blueprint.values.origin_station, 'Ahmedabad');
  assert.equal(out.blueprint.values.destination_station, 'Jharkhand');
  assert.equal(out.blueprint.values.item_description, 'Vehicle');

  // Clarification follow-up also retains prior chat context and refines recipient cleanly
  const pending = h.analyzeRequestIntent('generate me a railway document from ahmedabad to jharkhand on 20/12/2026');
  const follow = h.buildDynamicDocumentFromRequest('request document to station master in railway', {
    pendingIntent: pending.needsClarification ? pending : {
      ...pending,
      needsClarification: true,
      sourceText: 'generate me a railway document to requst vehicle from ahmedabad to jharkhand on 20/12/2026',
    },
    recentMessages: ['generate me a railway document to requst vehicle from ahmedabad to jharkhand on 20/12/2026'],
  });
  assert.equal(follow.intent.needsClarification, false);
  assert.equal(follow.blueprint.values.recipient, 'The Station Master');
  assert.equal(follow.blueprint.values.origin_station, 'Ahmedabad');
  assert.equal(follow.blueprint.values.destination_station, 'Jharkhand');
  assert.equal(follow.blueprint.values.letter_date, '2026-12-20');
});

test('Limited-context document requests ask clarification, support invitations, strip conversational filler, and do not route people prompts to workspace roster', () => {
  // 1. Vague multi-word document request asks what document to create
  const vague = h.analyzeRequestIntent('create me a document');
  assert.equal(vague.intent, 'create_document');
  assert.equal(vague.needsClarification, true);
  assert.ok(vague.clarificationQuestion && /what kind of document/i.test(vague.clarificationQuestion));

  // 2. "MAke it a invitation for people 10 mock people." follows up cleanly as an invitation, not People roster
  const invOut = h.buildDynamicDocumentFromRequest('MAke it a invitation for people 10 mock people.', {
    pendingIntent: vague,
    recentMessages: ['create me a document'],
  });
  assert.equal(invOut.intent.intent, 'create_document');
  assert.equal(invOut.intent.documentType, 'event_invitation');
  assert.equal(invOut.intent.needsClarification, false);
  assert.ok(invOut.blueprint);
  assert.equal(invOut.blueprint.title, 'Invitation');
  assert.equal(invOut.blueprint.values.guest_count, '10');
  assert.ok(invOut.intent.missingCriticalInformation.includes('event_title'));
  assert.ok(invOut.intent.missingCriticalInformation.includes('host_name'));
  assert.ok(invOut.intent.missingCriticalInformation.includes('venue'));
  assert.equal(invOut.validation.unresolvedTokens.length, 0);

  // Domain routing prefers docs, not workspace/people
  const routed = h.routeDomains('MAke it a invitation for people 10 mock people.');
  assert.ok(routed.domains.includes('docs'));
  assert.ok(!routed.domains.includes('workspace'));

  // 3. "Nice create a document saying invitation" cleans title & carries over prior assistant mock people list
  const mockListReply = 'Here are 3 mock invitees:\n1. Jon Bell\n2. Maya Lin\n3. Rajesh Kumar';
  const cleanedOut = h.buildDynamicDocumentFromRequest('Nice create a document saying invitation', {
    recentAssistantMessages: [mockListReply],
  });
  assert.ok(cleanedOut.blueprint);
  assert.equal(cleanedOut.blueprint.title, 'Invitation');
  assert.equal(cleanedOut.blueprint.docType, 'event_invitation');
  assert.ok(String(cleanedOut.blueprint.values.invitees || '').includes('Jon Bell'));
  assert.equal(cleanedOut.validation.unresolvedTokens.length, 0);

  // 4. Custom document fallback never emits {{body}}
  const genericBp = h.buildCustomBlueprintFromPrompt('Nice create a document saying holiday notice');
  assert.equal(genericBp.title, 'Holiday Notice');
  const renderedGeneric = h.renderCustomDocHtml(genericBp, {});
  assert.ok(!/\{\{[^}]+\}\}/.test(renderedGeneric));
});
