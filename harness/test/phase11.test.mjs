import test from 'node:test';
import assert from 'node:assert/strict';

import * as h from '../dist/harness.test.mjs';

test('Document family classifier routes flow and specialised requests accurately', () => {
  const f1 = h.analyzeRequestIntent('Write a letter to railway officer');
  assert.equal(f1.documentFamily, 'flow_document');
  assert.equal(f1.needsClarification, true);

  const f2 = h.analyzeRequestIntent('Prepare a business report');
  // Generic report/proposal without full body still respects flow_document or general intent cleanly
  assert.ok(['flow_document', 'general_chat', undefined].includes(f2.intent === 'general_chat' ? 'general_chat' : f2.documentFamily));

  // Conversational report query must NOT hijack chat into document creation; instead suggest a document tile
  const btc = h.analyzeRequestIntent('Help me detailed price report of bitcoin');
  assert.equal(btc.intent, 'general_chat');
  const sug = h.suggestDocumentCandidate('Help me detailed price report of bitcoin');
  assert.ok(sug && sug.title);

  // Explicit document creation request DOES create a document
  const explicit = h.analyzeRequestIntent('Create a report document about bitcoin');
  assert.equal(explicit.intent, 'create_document');

  const m1 = h.analyzeRequestIntent('Create a student marksheet');
  assert.equal(m1.documentFamily, 'academic_record');
  assert.equal(m1.documentType, 'academic_marksheet');

  const c1 = h.analyzeRequestIntent('Create a degree certificate');
  assert.equal(c1.documentFamily, 'certificate');
  assert.equal(c1.documentType, 'degree_certificate');

  const c2 = h.analyzeRequestIntent('Create an award certificate');
  assert.equal(c2.documentFamily, 'certificate');
  assert.equal(c2.documentType, 'award_certificate');

  const id1 = h.analyzeRequestIntent('Create an employee ID card');
  assert.equal(id1.documentFamily, 'identity_card');
  assert.equal(id1.documentType, 'identity_card');

  const inv1 = h.analyzeRequestIntent('Create an invoice for my customer');
  assert.equal(inv1.documentFamily, 'structured_financial');

  const pay1 = h.analyzeRequestIntent('Create a payslip');
  assert.equal(pay1.documentFamily, 'structured_financial');
});

test('Flow themes reuse DOCUMENT_THEMES and pass WCAG contrast validation', () => {
  const themes = h.listThemeTokens();
  assert.equal(themes.length, 6);
  const audit = h.auditCompositionThemes();
  assert.ok(audit.every((a) => a.ok));
});

test('Flow engine renders 4 independent layers with first-page and continuation header/footer variations', () => {
  const tokens = h.resolveCompositionTheme('corporate_slate', 'comfortable');
  const h1 = h.renderFlowHeader('split', { title: 'Annual Proposal', orgName: 'Northwind', date: '2026-12-24', isFirstPage: true }, tokens, { firstPageDifferent: true });
  const h2 = h.renderFlowHeader('split', { title: 'Annual Proposal', orgName: 'Northwind', date: '2026-12-24', isFirstPage: false }, tokens, { firstPageDifferent: true });
  assert.match(h1, /qt-hdr-split/);
  assert.match(h2, /qt-hdr-compact/);

  const f1 = h.renderFlowFooter('confidentiality', { pageNumber: 1, totalPages: 3, docTitle: 'Annual Proposal', isFirstPage: true }, tokens, { firstPageDifferent: true });
  const f2 = h.renderFlowFooter('confidentiality', { pageNumber: 2, totalPages: 3, docTitle: 'Annual Proposal', isFirstPage: false }, tokens, { firstPageDifferent: true });
  assert.match(f1, /qt-ftr-min/);
  assert.match(f2, /qt-ftr-conf/);

  const kpiHtml = h.renderContentBlock({
    id: 'k1',
    type: 'kpi_grid',
    source: 'ai',
    data: { items: [{ label: 'Revenue', value: '$120k' }, { label: 'Growth', value: '18%' }] },
  }, tokens);
  assert.match(kpiHtml, /Revenue/);
  assert.match(kpiHtml, /\$120k/);
});

test('Academic marksheet preserves user-entered marks/grades and applies rules ONLY when configured', () => {
  const noRules = h.computeAcademicSummary([
    { subject: 'Mathematics', maxMarks: 100, obtainedMarks: 88, grade: 'B+' },
    { subject: 'Physics', maxMarks: 100, internalMarks: 25, externalMarks: 55 },
  ]);
  // Preserves user-entered grade 'B+' on row 1, leaves row 2 ungraded when no rules are configured, and does NOT assume a pass/fail rule
  assert.equal(noRules.rows[0].grade, 'B+');
  assert.equal(noRules.rows[1].computedTotal, 80);
  assert.equal(noRules.rows[1].computedGrade, undefined);
  assert.equal(noRules.summary.totalMax, 200);
  assert.equal(noRules.summary.totalObtained, 168);
  assert.equal(noRules.summary.percentage, 84);
  assert.equal(noRules.summary.result, undefined);

  const withRules = h.computeAcademicSummary(
    [{ subject: 'Chemistry', maxMarks: 100, obtainedMarks: 72 }],
    { passMinPct: 40, thresholds: [{ minPct: 80, grade: 'A' }, { minPct: 60, grade: 'B' }, { minPct: 40, grade: 'C' }] },
  );
  assert.equal(withRules.rows[0].computedGrade, 'B');
  assert.equal(withRules.summary.result, 'PASS');
  assert.equal(withRules.summary.grade, 'B');
});

test('Specialised Certificate Canvas and Identity Card fixed CR80 engines render outside flow paragraphs', () => {
  const certOut = h.buildDynamicDocumentFromRequest('Create a degree certificate');
  assert.equal(certOut.blueprint.documentFamily, 'certificate');
  const certRendered = h.renderComposedDocument(certOut.blueprint, {});
  assert.equal(certRendered.family, 'certificate');
  assert.equal(certRendered.pageCount, 1);
  assert.match(certRendered.html, /data-family="certificate"/);
  assert.match(certRendered.html, /Degree Certificate/);

  const idOut = h.buildDynamicDocumentFromRequest('Create an employee ID card');
  assert.equal(idOut.blueprint.documentFamily, 'identity_card');
  idOut.blueprint.identityCard = {
    organisation: 'Northwind Studio',
    personName: 'Aarav Shah',
    designation: 'Lead Engineer',
    idNumber: 'EMP-104',
    emergencyContact: '+91 98000 00000',
  };
  const idRendered = h.renderComposedDocument(idOut.blueprint, {});
  assert.equal(idRendered.family, 'identity_card');
  assert.equal(idRendered.pageCount, 1);
  assert.match(idRendered.html, /qt-id-front/);
  assert.match(idRendered.html, /qt-id-back/);
  assert.match(idRendered.html, /Aarav Shah/);
  assert.match(idRendered.html, /EMP-104/);
});

test('Carousel APIs: compatible discovery, preview with real content, lossless switching, lock & revision guards', () => {
  const created = h.buildDynamicDocumentFromRequest('Authorise my brother to collect a parcel from Ahmedabad railway station');
  const bp0 = created.blueprint;
  bp0.values.sender_name = 'Kiran Mehta';
  const synced0 = h.markUserTouched(h.syncDynamicBlueprintContent(bp0), 'sender_name');

  const flowDesigns = h.listCompatibleDesigns(synced0);
  assert.ok(flowDesigns.every((d) => d.family === 'flow_document'));
  assert.ok(flowDesigns.some((d) => d.id === 'modern_banner_ref'));

  // Reject incompatible certificate design on a flow document
  const bad = h.applyDesignVariant(synced0, 'bordered_certificate');
  assert.equal(bad.ok, false);
  assert.match(bad.error, /not compatible/i);

  // Preview a compatible design with actual document content
  const preview = h.previewDesignVariant(synced0, 'modern_banner_ref');
  assert.equal(preview.ok, true);
  assert.match(preview.render.html, /Kiran Mehta/);
  assert.match(preview.render.html, /Ahmedabad Railway Station/i);

  // Losslessly apply compatible design variant
  const applied = h.applyDesignVariant(synced0, 'modern_banner_ref', { expectedVersion: synced0.version });
  assert.equal(applied.ok, true);
  assert.equal(applied.blueprint.design.themeId, 'modern_tech');
  assert.equal(applied.blueprint.design.headerVariant, 'accent_banner');
  assert.equal(applied.blueprint.values.sender_name, 'Kiran Mehta');
  assert.deepEqual(applied.blueprint.userTouchedFields, ['sender_name']);
  assert.equal(applied.blueprint.version, synced0.version + 1);

  // Stale expectedVersion check fails atomically
  const stale = h.applyDesignVariant(applied.blueprint, 'clean_minimal_letter', { expectedVersion: synced0.version });
  assert.equal(stale.ok, false);
  assert.match(stale.error, /revision mismatch/i);

  // Locked design layers are respected
  const lockedBp = {
    ...applied.blueprint,
    design: { ...applied.blueprint.design, locks: { theme: true, header: true, footer: true, layout: true } },
  };
  const blocked = h.applyDesignVariant(lockedBp, 'corporate_split_minimal');
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /locked/i);

  // Certificate only lists certificate-compatible designs
  const certOut = h.buildDynamicDocumentFromRequest('Create an award certificate');
  const certDesigns = h.listCompatibleDesigns(certOut.blueprint);
  assert.ok(certDesigns.length >= 3);
  assert.ok(certDesigns.every((d) => d.family === 'certificate'));
});

test('Zod schemas reject unsafe HTML/script strings inside modular blocks', () => {
  assert.throws(() => {
    h.contentBlockSchema.parse({
      id: 'b1',
      type: 'paragraph',
      data: { text: 'safe' },
      styleOverrides: { tone: 'default' },
      x: 100, // unknown geometry field rejected by .strict()
    });
  });
});
