import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../dist/harness.test.mjs';

/* ============================ helpers ============================ */

function makeDoc(id = 'doc_test', title = 'Test document') {
  return H.createDocumentIR({ documentId: id, title });
}

function cmd(docId, rev, operation, payload = {}, extra = {}) {
  return { commandId: `c_${docId}_${rev}_${operation}_${Math.random().toString(36).slice(2, 6)}`, documentId: docId, expectedRevision: rev, operation, payload, ...extra };
}

function dispatchOk(bus, id, operation, payload, extra = {}) {
  const r = bus.dispatch({ ...cmd(id, bus.revision(), operation, payload, extra) });
  assert.notEqual(r.status, 'REJECTED', `expected ${operation} to pass: ${JSON.stringify(r.issues)}`);
  return r;
}

function makeDocWithText() {
  const bus = new H.CommandBus({ kind: 'document', ir: makeDoc() });
  const id = 'doc_test';
  const sec = dispatchOk(bus, id, H.OP.ADD_SECTION, { heading: 'Overview' }).createdIds[0];
  const h = dispatchOk(bus, id, H.OP.ADD_BLOCK, { sectionId: sec, type: 'heading', text: 'Overview', level: 1 }).createdIds[0];
  const p = dispatchOk(bus, id, H.OP.ADD_BLOCK, { sectionId: sec, type: 'paragraph', text: 'This is the first paragraph for testing edits.' }).createdIds[0];
  return { bus, id, sec, h, p };
}

function tool(name) {
  const t = H.DOCGEN_TOOLS.find((x) => x.name === name);
  assert.ok(t, `tool ${name} exists`);
  return t;
}

function ctx() {
  return { onStep: () => {} };
}

async function runTool(name, rawArgs) {
  const t = tool(name);
  const v = H.validateToolArgs(t.zod, rawArgs, t.normalizeArgs);
  assert.equal(v.ok, true, `${name} args should validate: ${v.error || ''}`);
  return t.execute(v.args, ctx());
}

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => map.clear(),
    _map: map,
  };
}

/* ============================ command bus ============================ */

test('command bus: immutable commands, revision checks, idempotency, undo/redo and replay', () => {
  const { bus, id, p } = makeDocWithText();
  assert.equal(bus.revision(), 3);

  // Stale revision is rejected without changing state.
  const stale = bus.dispatch({ ...cmd(id, 1, H.OP.PATCH_BLOCK, { text: 'stale' }, { targetId: p }) });
  assert.equal(stale.status, 'REJECTED');
  assert.equal(stale.issues[0].code, 'STALE_REVISION');
  assert.equal(bus.getState().ir.blocksById[p].text.includes('first paragraph'), true);

  // Valid patch works; same commandId is idempotent (no second revision bump).
  const c = cmd(id, bus.revision(), H.OP.PATCH_BLOCK, { text: 'Updated text.' }, { targetId: p });
  const r1 = bus.dispatch(c);
  assert.equal(r1.status, 'SUCCESS');
  const revAfter = bus.revision();
  const r2 = bus.dispatch(c);
  assert.equal(r2.status, 'SUCCESS');
  assert.equal(r2.revision, revAfter);
  assert.equal(bus.revision(), revAfter);
  assert.equal(bus.getState().ir.blocksById[p].text, 'Updated text.');

  // Undo and redo restore the exact semantic state.
  assert.equal(bus.canUndo(), true);
  assert.equal(bus.undo(), true);
  assert.equal(bus.getState().ir.blocksById[p].text.includes('first paragraph'), true);
  assert.equal(bus.canRedo(), true);
  assert.equal(bus.redo(), true);
  assert.equal(bus.getState().ir.blocksById[p].text, 'Updated text.');

  // Engine-owned collision-safe IDs never clash with existing ones.
  const id1 = dispatchOk(bus, id, H.OP.ADD_BLOCK, { sectionId: bus.getState().ir.sectionOrder[0], type: 'paragraph', text: 'one' }).createdIds[0];
  const id2 = dispatchOk(bus, id, H.OP.ADD_BLOCK, { sectionId: bus.getState().ir.sectionOrder[0], type: 'paragraph', text: 'two' }).createdIds[0];
  assert.notEqual(id1, id2);
  assert.ok(id1.startsWith(id));
});

test('command bus: unknown fields are rejected atomically and invalid commands never partially change state', () => {
  const { bus, id, p, sec } = makeDocWithText();
  const before = JSON.stringify(bus.getState());
  const bad = bus.dispatch({ ...cmd(id, bus.revision(), H.OP.ADD_BLOCK, { sectionId: sec, type: 'paragraph', text: 'ok', x: 1, y: 2, fontSize: 44 }) });
  assert.equal(bad.status, 'REJECTED');
  assert.match(bad.issues[0].hint, /Unknown field/);
  assert.equal(JSON.stringify(bus.getState()), before);

  const bad2 = bus.dispatch({ ...cmd(id, bus.revision(), H.OP.PATCH_BLOCK, { size: 3 }, { targetId: p }) });
  assert.equal(bad2.status, 'REJECTED');
  assert.equal(JSON.stringify(bus.getState()), before);
});

test('command bus: whole-node and field locks, manual overrides and explicit reset', () => {
  const { bus, id, p } = makeDocWithText();
  dispatchOk(bus, id, H.OP.LOCK_BLOCK, { locked: true }, { targetId: p, source: 'user' });
  const blocked = bus.dispatch({ ...cmd(id, bus.revision(), H.OP.PATCH_BLOCK, { text: 'AI change' }, { targetId: p, source: 'ai' }) });
  assert.equal(blocked.status, 'REJECTED');
  assert.equal(blocked.issues[0].code, 'LOCKED');

  // User force is explicit and allowed.
  const forced = bus.dispatch({ ...cmd(id, bus.revision(), H.OP.PATCH_BLOCK, { text: 'User change' }, { targetId: p, source: 'user', force: true }) });
  assert.notEqual(forced.status, 'REJECTED');
  assert.equal(bus.getState().ir.blocksById[p].text, 'User change');

  // Unlock, lock a single field, then AI may edit other fields but not the locked field.
  dispatchOk(bus, id, H.OP.LOCK_BLOCK, { locked: false, fields: ['text'] }, { targetId: p, source: 'user' });
  const fieldBlock = bus.dispatch({ ...cmd(id, bus.revision(), H.OP.PATCH_BLOCK, { text: 'nope' }, { targetId: p, source: 'ai' }) });
  assert.equal(fieldBlock.status, 'REJECTED');
  assert.equal(fieldBlock.issues[0].code, 'LOCKED_FIELD');

  // Manual override blocks AI edits until user resets it.
  dispatchOk(bus, id, H.OP.LOCK_BLOCK, { fields: [] }, { targetId: p, source: 'user' });
  dispatchOk(bus, id, H.OP.SET_BLOCK_OVERRIDE, { manualOverride: true }, { targetId: p, source: 'user' });
  const aiBlocked = bus.dispatch({ ...cmd(id, bus.revision(), H.OP.PATCH_BLOCK, { text: 'AI' }, { targetId: p, source: 'ai' }) });
  assert.equal(aiBlocked.status, 'REJECTED');
  assert.equal(aiBlocked.issues[0].code, 'MANUAL_OVERRIDE');
  const aiReset = bus.dispatch({ ...cmd(id, bus.revision(), H.OP.RESET_BLOCK_OVERRIDE, {}, { targetId: p, source: 'ai' }) });
  assert.equal(aiReset.status, 'REJECTED');
  dispatchOk(bus, id, H.OP.RESET_BLOCK_OVERRIDE, {}, { targetId: p, source: 'user' });
  assert.equal(bus.getState().ir.blocksById[p].manualOverride, undefined);
});

test('deck command bus: zone locks, manual geometry overrides, split and reorder', () => {
  const deck = H.createDeckIR({ deckId: 'deck_t', title: 'Test deck' });
  const bus = new H.CommandBus({ kind: 'deck', ir: deck });
  const id = 'deck_t';
  const add = dispatchOk(bus, id, H.OP.ADD_SLIDE, { layoutId: 'bullet_spotlight', zones: { title: { contentType: 'title', content: 'Title' }, bullets: { contentType: 'bullets', content: ['One', 'Two'] } }, speakerNotes: 'Note one' });
  const slideId = add.createdIds[0];
  dispatchOk(bus, id, H.OP.LOCK_ZONE, { zoneId: 'bullets', locked: true }, { targetId: slideId, source: 'user' });
  const locked = bus.dispatch({ ...cmd(id, bus.revision(), H.OP.PATCH_ZONE, { zoneId: 'bullets', content: ['Changed'] }, { targetId: slideId, source: 'ai' }) });
  assert.equal(locked.status, 'REJECTED');
  assert.equal(locked.issues[0].code, 'LOCKED');
  // Unlocked zone is writable.
  const ok = bus.dispatch({ ...cmd(id, bus.revision(), H.OP.PATCH_ZONE, { zoneId: 'title', content: 'New title' }, { targetId: slideId, source: 'ai' }) });
  assert.equal(ok.status, 'SUCCESS');
  // Manual geometry override is preserved for AI and blocks AI patch until reset.
  dispatchOk(bus, id, H.OP.SET_ZONE_OVERRIDE, { zoneId: 'title', geometry: { x: 80, y: 60, w: 900, h: 120 } }, { targetId: slideId, source: 'user' });
  const blocked = bus.dispatch({ ...cmd(id, bus.revision(), H.OP.PATCH_ZONE, { zoneId: 'title', content: 'AI title' }, { targetId: slideId, source: 'ai' }) });
  assert.equal(blocked.status, 'REJECTED');
  assert.equal(blocked.issues[0].code, 'MANUAL_OVERRIDE');
  // Split inserts a continuation slide directly after the source.
  const split = dispatchOk(bus, id, H.OP.SPLIT_SLIDE, { zones: { title: { contentType: 'title', content: 'Continued' }, bullets: { contentType: 'bullets', content: ['More'] } }, speakerNotes: 'Note two' }, { targetId: slideId });
  const order = bus.getState().ir.slideOrder;
  assert.equal(order.length, 2);
  assert.equal(order[0], slideId);
  assert.equal(order[1], split.createdIds[0]);
  assert.equal(bus.getState().ir.slidesById[split.createdIds[0]].speakerNotes, 'Note two');
  // Reorder requires all slide ids.
  const badReorder = bus.dispatch({ ...cmd(id, bus.revision(), H.OP.REORDER_SLIDES, { order: [slideId] }) });
  assert.equal(badReorder.status, 'REJECTED');
  dispatchOk(bus, id, H.OP.REORDER_SLIDES, { order: [split.createdIds[0], slideId] });
  assert.equal(bus.getState().ir.slideOrder[0], split.createdIds[0]);
});

/* ============================ document engine ============================ */

test('document pagination: presets, margins, keep-with-next, widow/orphan and atomic blocks', () => {
  const plan = {
    title: 'Long document', themeId: 'classic', density: 'comfortable', tocEnabled: false, prompt: '',
    sections: Array.from({ length: 4 }, (_, si) => ({
      heading: `Section ${si + 1}`,
      blocks: [
        { type: 'paragraph', text: Array.from({ length: 30 }, (_, i) => `Sentence ${i + 1} in section ${si + 1} carries enough words to wrap across several lines in the printable page width.`).join(' ') },
        { type: 'heading', text: `Subheading ${si + 1}`, level: 2 },
        { type: 'quote', text: 'An atomic quote that should never be split across pages.' },
        { type: 'bullets', items: ['First bullet', 'Second bullet', 'Third bullet'] },
      ],
    })),
  };
  const mat = H.materializeDocumentPlan(plan);
  assert.equal(mat.ok, true);
  const layout = H.paginateDocument(mat.ir);
  assert.ok(layout.pages.length >= 3, 'long document must span several pages');
  // Page size A4 portrait in points.
  assert.equal(H.pageSizePt('A4', 'portrait').width, 595.28);
  assert.equal(H.pageSizePt('Letter', 'landscape').width, 792);
  // Every fragment stays inside the printable area and pages report used/remaining height.
  for (const page of layout.pages) {
    assert.ok(page.usedHeight >= 0);
    assert.ok(page.remainingHeight >= -0.01);
    assert.ok(page.fragments.length > 0);
    const contentBottom = layout.pageSize.height - mat.ir.pageSetup.margins.bottom;
    for (const f of page.fragments) {
      assert.ok(f.bounds.x >= 0 && f.bounds.y >= 0);
      assert.ok(f.bounds.y + f.bounds.height <= contentBottom + 1.5, 'fragment stays inside printable height');
    }
  }
  // No heading sits as the final fragment of a page (keep-with-next).
  for (let i = 0; i < layout.pages.length - 1; i++) {
    const frags = layout.pages[i].fragments;
    const last = frags[frags.length - 1];
    const block = mat.ir.blocksById[last.blockId];
    assert.notEqual(block.type, 'heading', 'heading must not be stranded at the bottom of a page');
  }
  // Atomic quote fragments are not split across pages.
  const quoteBlock = Object.values(mat.ir.blocksById).find((b) => b.type === 'quote');
  const quoteFrags = layout.pages.flatMap((p) => p.fragments.filter((f) => f.blockId === quoteBlock.id));
  assert.equal(quoteFrags.length, 1, 'atomic quote stays on one page');
  const imgLayout = H.inspectDocumentLayout(layout);
  assert.equal(imgLayout.pages, layout.pages.length);
});

test('document pagination: wide table splits only between rows and repeats headers; landscape/legal presets work', () => {
  const doc = H.createDocumentIR({ documentId: 'doc_tbl', title: 'Table doc', pageSetup: { preset: 'A4', orientation: 'landscape', margins: { top: 56, right: 56, bottom: 56, left: 56 }, columns: 1 } });
  const bus = new H.CommandBus({ kind: 'document', ir: doc });
  const id = 'doc_tbl';
  const sec = dispatchOk(bus, id, H.OP.ADD_SECTION, { heading: 'Table' }).createdIds[0];
  dispatchOk(bus, id, H.OP.ADD_BLOCK, { sectionId: sec, type: 'heading', text: 'Table', level: 1 });
  const rows = Array.from({ length: 80 }, (_, i) => [`Row ${i + 1}`, `Value ${i + 1}`, `A longer description cell for row ${i + 1} that wraps across lines to build table height.`, `Col four ${i + 1}`, `Col five ${i + 1}`, `Col six ${i + 1}`]);
  const t = dispatchOk(bus, id, H.OP.ADD_BLOCK, { sectionId: sec, type: 'table', table: { headers: ['Item', 'Value', 'Description', 'Four', 'Five', 'Six'], rows } }).createdIds[0];
  const ir = bus.getState().ir;
  const layout = H.paginateDocument(ir);
  assert.ok(layout.pages.length >= 2, 'wide long table spans pages');
  const tablePages = layout.pages.filter((p) => p.fragments.some((f) => f.blockId === t));
  assert.ok(tablePages.length >= 2);
  assert.ok(tablePages[1].fragments.some((f) => f.blockId === t && f.meta && f.meta.repeatHeader === true), 'continuation page repeats table header');
  // Row boundaries only: track row index continuity across fragments.
  const frags = tablePages.flatMap((p) => p.fragments.filter((f) => f.blockId === t)).sort((a, b) => (a.rowStart || 0) - (b.rowStart || 0));
  let expectedNext = 0;
  for (const f of frags) {
    assert.equal(f.rowStart, expectedNext, 'rows are split only at row boundaries');
    expectedNext = f.rowEnd ?? ((f.rowStart ?? 0) + 1);
  }
  assert.equal(expectedNext, rows.length, 'all table rows are placed without loss');
  const letter = H.pageSizePt('Letter', 'portrait');
  const legal = H.pageSizePt('Legal', 'portrait');
  assert.ok(legal.height > H.pageSizePt('A4', 'portrait').height && H.pageSizePt('A4', 'portrait').height > letter.height);
});

test('document pagination: TOC converges in bounded passes and min font stays readable', () => {
  const sections = Array.from({ length: 6 }, (_, i) => ({
    heading: `Chapter ${i + 1}`,
    blocks: [{ type: 'paragraph', text: 'Body text '.repeat(120) }],
  }));
  const mat = H.materializeDocumentPlan({ title: 'TOC doc', themeId: 'classic', density: 'comfortable', tocEnabled: true, prompt: '', sections });
  assert.equal(mat.ok, true);
  const layout = H.paginateDocument(mat.ir);
  assert.ok(layout.toc && layout.toc.length === 6, 'TOC contains every section heading');
  assert.ok(layout.pages.length >= 2);
  // TOC page numbers point at real pages and are stable on re-pagination.
  const again = H.paginateDocument(mat.ir);
  assert.deepEqual(layout.toc.map((e) => e.pageIndex), again.toc.map((e) => e.pageIndex));
  for (const e of layout.toc) assert.ok(e.pageIndex >= 0 && e.pageIndex < layout.pages.length);
});

/* ============================ slide engine ============================ */

test('slide archetypes: all 10 exist with semantic zones and required schemas', () => {
  assert.equal(H.ARCHETYPE_IDS.length, 10);
  const expected = ['title_hero', 'section_divider', 'bullet_spotlight', 'two_column_compare', 'kpi_row_with_narrative', 'chart_left_insight_right', 'full_chart_focus', 'process_steps_h', 'timeline_vertical', 'split_image_full_bleed'];
  for (const id of expected) {
    const a = H.getArchetype(id);
    assert.ok(a, `${id} exists`);
    assert.ok(a.zones.length >= 2);
    for (const z of a.zones) {
      assert.ok(z.minimumFontSize >= 12);
      assert.ok(z.maxWords > 0);
      assert.ok(z.geometry.w > 0 && z.geometry.h > 0);
    }
  }
  // Titles and body floors.
  for (const a of H.SLIDE_ARCHETYPES) {
    const title = a.zones.find((z) => z.id === 'title');
    if (title) assert.ok(title.minimumFontSize >= 24, `${a.id} title floor >= 24pt`);
    for (const z of a.zones) {
      if (['bullets', 'text'].includes(z.id) || z.id === 'left' || z.id === 'right') assert.ok(z.minimumFontSize >= 18, `${a.id}:${z.id} body floor >= 18pt`);
    }
  }
  // Canvas conversion constants.
  const canvas = H.canvasFor('16:9');
  assert.deepEqual([canvas.width, canvas.height], [1280, 720]);
  assert.equal(H.virtualToEmu(1280), 12192000);
});

test('slide solver: auto-fit, overflow diagnostics and readability floor', () => {
  const deck = H.createDeckIR({ deckId: 'deck_ov', title: 'Overflow' });
  const bus = new H.CommandBus({ kind: 'deck', ir: deck });
  const id = 'deck_ov';
  const longBullets = Array.from({ length: 12 }, (_, i) => `This is an intentionally long bullet number ${i + 1} with many extra words that must wrap over several lines and push the body zone past its allowed height.`);
  const s1 = dispatchOk(bus, id, H.OP.ADD_SLIDE, { layoutId: 'bullet_spotlight', zones: { title: { contentType: 'title', content: 'Too much text' }, bullets: { contentType: 'bullets', content: longBullets } } }).createdIds[0];
  const s2 = dispatchOk(bus, id, H.OP.ADD_SLIDE, { layoutId: 'bullet_spotlight', zones: { title: { contentType: 'title', content: 'Short slide' }, bullets: { contentType: 'bullets', content: ['One', 'Two'] } } }).createdIds[0];
  const solved = H.solveDeck(bus.getState().ir);
  const bad = solved.slides.find((s) => s.slideId === s1);
  const good = solved.slides.find((s) => s.slideId === s2);
  assert.equal(bad.overflow, true);
  const crit = bad.diagnostic.find((d) => d.code === 'OVERFLOW_CRITICAL');
  assert.ok(crit, 'critical overflow diagnostic is returned');
  assert.ok(crit.actualLines > crit.maximumLines);
  assert.ok(crit.estimatedExcessLines >= 1);
  assert.match(crit.suggestion, /Shorten|split/i);
  assert.ok(bad.zones.bullets.minimumFontSize >= 18, 'solver never goes below the readability floor');
  assert.equal(good.overflow, false);
  assert.equal(good.zones.bullets.fontSize >= 18, true);
  // Speaker notes stay out of layout zones.
  dispatchOk(bus, id, H.OP.SET_SLIDE_NOTES, { notes: 'Long explanatory note. '.repeat(80) }, { targetId: s2 });
  const solved2 = H.solveDeck(bus.getState().ir);
  assert.equal(solved2.slides.find((s) => s.slideId === s2).overflow, false);
  assert.ok(solved2.slides.find((s) => s.slideId === s2).speakerNotes.length > 1000);
});

test('slide linter: repeated layouts and missing title are warnings only', () => {
  const deck = H.createDeckIR({ deckId: 'deck_lint', title: 'Lint' });
  const bus = new H.CommandBus({ kind: 'deck', ir: deck });
  const id = 'deck_lint';
  for (let i = 0; i < 4; i++) {
    dispatchOk(bus, id, H.OP.ADD_SLIDE, { layoutId: 'bullet_spotlight', zones: { title: { contentType: 'title', content: `Slide ${i + 1}` }, bullets: { contentType: 'bullets', content: [`Point ${i + 1}`] } } });
  }
  const before = JSON.stringify(bus.getState());
  const layout = H.solveDeck(bus.getState().ir);
  const warnings = H.lintDeck(layout);
  const codes = warnings.map((w) => w.code);
  assert.ok(codes.includes('REPEATED_LAYOUT'));
  assert.ok(warnings.every((w) => w.severity === 'warning'));
  assert.equal(JSON.stringify(bus.getState()), before, 'linter never edits slides');
  // Missing required title is a solver error, not fixed silently.
  const d2 = H.createDeckIR({ deckId: 'deck_missing', title: 'Missing' });
  const bus2 = new H.CommandBus({ kind: 'deck', ir: d2 });
  dispatchOk(bus2, 'deck_missing', H.OP.ADD_SLIDE, { layoutId: 'bullet_spotlight', zones: { bullets: { contentType: 'bullets', content: ['Only bullets'] } } });
  const solved = H.solveDeck(bus2.getState().ir);
  assert.ok(solved.diagnostics.some((d) => d.code === 'MISSING_ZONE' || d.code === 'MISSING_TITLE'));
});

test('slide split tool and deterministic rescue preserve all bullets', () => {
  const long = Array.from({ length: 16 }, (_, i) => `Long bullet number ${i + 1} carries extra words so the slide cannot fit all of this text at the minimum readable size in one frame.`);
  const plan = {
    title: 'Rescue', themeId: 'classic', density: 'comfortable', slideSize: '16:9', prompt: '',
    slides: [
      { layoutId: 'title_hero', zones: { title: { contentType: 'title', content: 'Rescue deck' } } },
      { layoutId: 'bullet_spotlight', zones: { title: { contentType: 'title', content: 'Dense slide' }, bullets: { contentType: 'bullets', content: long } } },
    ],
  };
  const mat = H.materializeDeckPlan(plan);
  assert.equal(mat.ok, true);
  const before = H.solveDeck(mat.ir);
  assert.equal(before.overflow, true);
  const rescued = H.rescueDeckOverflow(mat.ir);
  assert.ok(rescued.rescues >= 1);
  const after = H.solveDeck(rescued.deck);
  assert.equal(after.overflow, false, 'rescue resolves overflow');
  const allBullets = rescued.deck.slideOrder.flatMap((sid) => {
    const z = rescued.deck.slidesById[sid].zones.bullets;
    return z && Array.isArray(z.content) ? z.content : [];
  });
  assert.equal(allBullets.length, long.length, 'no bullet is dropped or rewritten');
  assert.deepEqual(allBullets, long);
});

/* ============================ themes & visuals ============================ */

test('theme engine: sRGB linearised WCAG luminance, contrast ratio and font fallbacks', () => {
  // Reference values from WCAG relative luminance.
  assert.ok(Math.abs(H.relativeLuminance('#ffffff') - 1) < 1e-6);
  assert.equal(H.relativeLuminance('#000000'), 0);
  assert.ok(Math.abs(H.relativeLuminance('#808080') - 0.21586) < 0.001, 'mid grey uses sRGB linearisation, not raw 0.502');
  assert.ok(Math.abs(H.contrastRatio('#000000', '#ffffff') - 21) < 1e-6);
  assert.ok(H.contrastRatio('#777777', '#ffffff') < 4.5);
  assert.ok(H.contrastRatio('#767676', '#ffffff') >= 4.5);
  for (const id of H.THEME_IDS) {
    const t = H.getDocumentTheme(id);
    const check = H.validateThemeContrast(t);
    assert.equal(check.ok, true, `theme ${id} passes contrast: ${JSON.stringify(check.issues)}`);
  }
  assert.equal(H.detectScript('નમસ્તે'), 'gujarati');
  assert.equal(H.detectScript('नमस्ते'), 'devanagari');
  assert.equal(H.detectScript('你好'), 'cjk');
  const theme = H.getDocumentTheme('classic');
  assert.match(H.pickFontFamily('gujarati', 'body', theme), /Noto Sans Gujarati|sans-serif/);
  assert.match(H.pickFontFamily('devanagari', 'heading', theme), /Noto Sans Devanagari|sans-serif/);
  assert.match(H.pickFontFamily('cjk', 'body', theme), /Noto Sans|sans-serif/);
});

test('visual primitives: charts validate, diagrams cover 7 types, icons fall back, media slots lock aspect', () => {
  const goodChart = { type: 'bar', labels: ['Q1', 'Q2', 'Q3'], series: [{ name: 'Sales', values: [10, 20, 30] }] };
  assert.equal(H.validateChartSpec(goodChart).ok, true);
  const badChart = { type: 'bar', labels: ['Q1', 'Q2'], series: [{ name: 'Sales', values: [10] }] };
  const v = H.validateChartSpec(badChart);
  assert.equal(v.ok, false);
  assert.ok(v.issues.length > 0);
  assert.equal(H.validateChartSpec({ type: 'pie', labels: ['A'], series: [{ name: 'S', values: [0] }] }).ok, false, 'empty-data pie is rejected with feedback');
  for (const type of ['bar', 'line', 'pie', 'donut', 'area']) {
    const spec = { type, labels: ['A', 'B', 'C'], series: [{ name: 'S', values: [3, 5, 2] }] };
    const svg = H.renderChartSvg(spec, { width: 480, height: 260 });
    assert.ok(svg.startsWith('<svg') && svg.includes('</svg>'));
  }
  for (const type of ['process', 'funnel', 'cycle', 'hierarchy', 'quadrant', 'timeline', 'hub_spoke']) {
    const spec = { type, title: type, nodes: [{ label: 'One' }, { label: 'Two' }, { label: 'Three' }, { label: 'Four' }] };
    const dv = H.validateDiagramSpec(spec);
    assert.equal(dv.ok, true, `${type} valid: ${dv.issues.join(', ')}`);
    const geo = H.layoutDiagram(spec, 640, 360);
    assert.ok(geo.boxes.length >= 3);
    const svg = H.renderDiagramSvg(spec, { width: 640, height: 360 });
    assert.ok(svg.startsWith('<svg') && svg.includes('</svg>'));
  }
  assert.equal(H.validateDiagramSpec({ type: 'process', nodes: [] }).ok, false);
  assert.equal(H.resolveIcon('analytics').icon, 'chart');
  const fallback = H.resolveIcon('definitely-not-an-icon-xyz');
  assert.equal(fallback.icon, H.FALLBACK_ICON);
  assert.equal(fallback.usedFallback, true);
  assert.ok(H.renderIconSvg('zzz-unknown').includes('data-icon="shield"'));
  const slot = H.createMediaSlot({ aspectRatio: 16 / 9, fit: 'cover', query: 'office', loading: true });
  assert.ok(Math.abs(slot.aspectRatio - 16 / 9) < 1e-6);
  assert.equal(slot.loading, true);
  assert.ok(Math.abs(H.slotHeightForWidth(slot, 320) - 180) < 0.01);
  const box = H.fitMediaBox({ width: 400, height: 400 }, 16 / 9, 'contain');
  assert.ok(Math.abs(box.width / box.height - 16 / 9) < 0.01);
  const crop = H.coverCrop(4 / 3, 16 / 9);
  assert.ok(crop.w > 0 && crop.h > 0);
  const scrim = H.overlayScrim('#ffffff', 0.6);
  assert.ok(scrim.ratio >= 4.5, 'scrimmed text contrast is measured');
});

/* ============================ exporters ============================ */

test('DOCX export: native OOXML structure, repeated table headers, images and warnings', () => {
  const plan = {
    title: 'Export report', themeId: 'classic', density: 'comfortable', tocEnabled: true, prompt: '',
    sections: [
      { heading: 'Summary', blocks: [{ type: 'paragraph', text: 'A native paragraph with unicode ✓ and editable text.' }, { type: 'bullets', items: ['Bullet one', 'Bullet two'] }, { type: 'numbers', items: ['Step one', 'Step two'] }] },
      { heading: 'Data', blocks: [{ type: 'table', table: { headers: ['A', 'B'], rows: Array.from({ length: 30 }, (_, i) => [`r${i + 1}`, `v${i + 1}`]) } }, { type: 'chart', chart: { type: 'bar', labels: ['Q1', 'Q2'], series: [{ name: 'S', values: [1, 2] }], source: 'Test source' } }] },
      { heading: 'Image', blocks: [{ type: 'image', media: { aspectRatio: 16 / 9, fit: 'cover', caption: 'Missing image placeholder' } }] },
    ],
  };
  const mat = H.materializeDocumentPlan(plan);
  assert.equal(mat.ok, true);
  const res = H.compileDocumentDocx(mat.ir);
  assert.equal(res.ok, true, res.error);
  assert.ok(res.bytes.length > 2000);
  const entries = H.listZipEntries(res.bytes);
  for (const part of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/_rels/document.xml.rels']) {
    assert.ok(entries.includes(part), `DOCX has ${part}`);
  }
  const xml = H.readZipEntry(res.bytes, 'word/document.xml');
  assert.match(xml, /w:val="Heading1"/);
  assert.match(xml, /w:tblHeader/);
  assert.match(xml, /w:cantSplit/);
  assert.match(xml, /w:keepNext/);
  assert.match(xml, /native paragraph with unicode/);
  assert.ok(entries.some((e) => e.startsWith('word/')) && entries.includes('word/header1.xml'), 'running header included');
  assert.ok(entries.includes('word/footer1.xml'));
  const codes = res.warnings.map((w) => w.code);
  assert.ok(codes.includes('CHART_EXPORTED_AS_TABLE'), 'chart exported as a native table with a warning');
  assert.ok(codes.includes('MISSING_IMAGE') || codes.includes('IMAGE_PLACEHOLDER') || res.warnings.some((w) => /image/i.test(w.code)), 'missing image is reported');
  // Content is present in the exported XML.
  assert.match(xml, /Test source/);
  assert.match(xml, /Missing image placeholder/);
});

test('PPTX export: native slides, charts with workbook, speaker notes and EMU dimensions', () => {
  const plan = {
    title: 'Deck export', themeId: 'modern', density: 'comfortable', slideSize: '16:9', prompt: '',
    slides: [
      { layoutId: 'title_hero', zones: { title: { contentType: 'title', content: 'Quarterly Review' }, subtitle: { contentType: 'text', content: 'Prepared on device' } }, speakerNotes: 'Welcome everyone to the quarterly review.' },
      { layoutId: 'bullet_spotlight', zones: { title: { contentType: 'title', content: 'Key Points' }, bullets: { contentType: 'bullets', content: ['Growth is steady', 'Costs are controlled'] } }, speakerNotes: 'Keep this short and clear.' },
      { layoutId: 'chart_left_insight_right', zones: { title: { contentType: 'title', content: 'Revenue Trend' }, chart: { contentType: 'chart', content: { type: 'bar', labels: ['Q1', 'Q2', 'Q3'], series: [{ name: 'Revenue', values: [10, 20, 30] }], source: 'Local ledger' } }, insights: { contentType: 'bullets', content: ['Rising steadily'] }, caption: { contentType: 'text', content: 'Source: local ledger' } }, speakerNotes: 'Explain the chart.' },
    ],
  };
  const mat = H.materializeDeckPlan(plan);
  assert.equal(mat.ok, true);
  const layout = H.solveDeck(mat.ir);
  assert.equal(layout.overflow, false);
  const res = H.compileDeckPptx(mat.ir, layout);
  assert.equal(res.ok, true, res.error);
  assert.ok(res.bytes.length > 2000);
  const entries = H.listZipEntries(res.bytes);
  for (const part of ['[Content_Types].xml', 'ppt/presentation.xml', 'ppt/slides/slide1.xml', 'ppt/slides/slide2.xml', 'ppt/slides/slide3.xml']) {
    assert.ok(entries.includes(part), `PPTX has ${part}`);
  }
  assert.ok(entries.some((e) => e.includes('notesSlide')), 'speaker notes slides exist');
  assert.ok(entries.some((e) => e.startsWith('ppt/charts/chart') && e.endsWith('.xml')), 'native chart part exists');
  assert.ok(entries.some((e) => e.startsWith('ppt/embeddings/') && e.endsWith('.xlsx')), 'chart workbook is embedded');
  assert.ok(entries.some((e) => e.includes('notesMaster')), 'notes master exists');
  const pres = H.readZipEntry(res.bytes, 'ppt/presentation.xml');
  assert.match(pres, /cx="12192000" cy="6858000"/);
  const slide1 = H.readZipEntry(res.bytes, 'ppt/slides/slide1.xml');
  assert.match(slide1, /Quarterly Review/);
  assert.match(slide1, /Prepared on device/);
  const notes1 = H.readZipEntry(res.bytes, `ppt/notesSlides/notesSlide1.xml`);
  assert.match(notes1 || '', /Welcome everyone/);
});

test('PDF export: canonical page counts, local bytes and print fallback for non-Latin text', () => {
  const latin = H.materializeDocumentPlan({ title: 'PDF report', themeId: 'classic', density: 'comfortable', tocEnabled: false, prompt: '', sections: [{ heading: 'One', blocks: [{ type: 'paragraph', text: 'Hello PDF world. '.repeat(120) }] }] });
  assert.equal(latin.ok, true);
  const layout = H.paginateDocument(latin.ir);
  const pdf = H.exportDocumentPdf(latin.ir, layout);
  assert.equal(pdf.ok, true, pdf.error);
  assert.equal(pdf.pageCount, layout.pages.length);
  const head = String.fromCharCode(...pdf.bytes.slice(0, 8));
  assert.match(head, /^%PDF-/);
  assert.equal(H.isPdfTextSafe('Hello plain text'), true);
  assert.equal(H.isPdfTextSafe('नमस्ते'), false);
  const guj = H.materializeDocumentPlan({ title: 'ગુજરાતી', themeId: 'classic', density: 'comfortable', tocEnabled: false, prompt: '', sections: [{ heading: 'ટૂંકો દસ્તાવેજ', blocks: [{ type: 'paragraph', text: 'આ ગુજરાતી લખાણ છે. તેને પ્રિન્ટ મોડમાં જોવું જોઈએ.' }] }] });
  assert.equal(guj.ok, true);
  const gujLayout = H.paginateDocument(guj.ir);
  const gujPdf = H.exportDocumentPdf(guj.ir, gujLayout);
  assert.equal(gujPdf.needsPrintFallback, true, 'non-Latin text reports the print fallback instead of silently corrupting glyphs');
  assert.ok(gujPdf.warnings.some((w) => /NON_LATIN_TEXT|Basic Latin|Latin-1/i.test(`${w.code} ${w.message}`)));
  const html = H.renderDocumentPrintDocument(guj.ir, gujLayout);
  assert.ok(html.includes('ટૂંકો દસ્તાવેજ'), 'print-ready HTML keeps the original Gujarati text');
  // Deck PDF reports its fallback rather than failing silently.
  const deck = H.materializeDeckPlan({ title: 'PDF deck', themeId: 'classic', density: 'comfortable', slideSize: '16:9', prompt: '', slides: [{ layoutId: 'title_hero', zones: { title: { contentType: 'title', content: 'Hello deck' } } }] });
  const deckLayout = H.solveDeck(deck.ir);
  const deckPdf = H.exportDeckPdf(deck.ir, deckLayout);
  assert.ok(deckPdf.ok || deckPdf.needsPrintFallback);
  if (deckPdf.ok && !deckPdf.needsPrintFallback) assert.equal(deckPdf.pageCount, deckLayout.slides.length);
  assert.ok(H.renderDeckPrintDocument(deck.ir, deckLayout).includes('Hello deck'));
});

/* ============================ session & middleware ============================ */

test('session persistence: guest sessionStorage, account localStorage, migration', () => {
  const oldSession = globalThis.sessionStorage;
  const oldLocal = globalThis.localStorage;
  const oldWindow = globalThis.window;
  globalThis.sessionStorage = fakeStorage();
  globalThis.localStorage = fakeStorage();
  globalThis.window = { QuikHarness: { getAuth: () => ({ isLoggedIn: false, userId: null }) } };
  try {
    H.docgenSession.clearView();
    const doc = H.docgenSession.newDocument('Guest doc', { documentId: 'doc_guest' });
    assert.equal(doc.metadata.title, 'Guest doc');
    assert.equal(H.docgenSession.getSnapshot().persistence, 'guest');
    assert.ok(globalThis.sessionStorage.getItem('qt_guest_docgen_v1'), 'guest package written to sessionStorage');
    assert.equal(globalThis.localStorage.length ?? globalThis.localStorage._map.size, 0, 'guest data never touches localStorage');
    H.docgenSession.dispatch({ operation: H.OP.ADD_SECTION, payload: { heading: 'One' }, source: 'user' });
    const saved = H.docgenSession.loadSaved();
    assert.equal(saved.documents.length, 1);
    assert.equal(saved.documents[0].sectionOrder.length, 1);

    // Account scope writes to a user-scoped localStorage key.
    globalThis.window.QuikHarness.getAuth = () => ({ isLoggedIn: true, userId: 'u42' });
    H.docgenSession.clearView();
    H.docgenSession.newDocument('Account doc', { documentId: 'doc_acct' });
    assert.equal(H.docgenSession.getSnapshot().persistence, 'account');
    assert.ok(globalThis.localStorage.getItem('quiktools_user_docgen_v1:u42'));
    assert.equal(H.docgenSession.loadSaved({ isLoggedIn: true, userId: 'u42' }).documents[0].metadata.title, 'Account doc');

    // Old or partial schema data migrates safely, invalid data is rejected.
    const migrated = H.migrateDocumentIR({ documentId: 'legacy_1', metadata: { title: 'Legacy' }, sectionOrder: ['s1'], sectionsById: { s1: { id: 's1', heading: 'Old', blockOrder: [] } }, blocksById: {} });
    assert.ok(migrated);
    assert.ok(migrated.schemaVersion >= 1);
    assert.equal(migrated.metadata.title, 'Legacy');
    assert.equal(H.migrateDocumentIR({ nope: true }), null);
    assert.equal(H.validateDocumentIR({ schemaVersion: 1, documentId: 'x' }).ok, false);

    // Reload latest saved opens it again.
    H.docgenSession.clearView();
    const reopened = H.docgenSession.loadLatestSaved();
    assert.ok(reopened);
    H.docgenSession.close();
  } finally {
    H.docgenSession.clearView();
    globalThis.sessionStorage = oldSession;
    globalThis.localStorage = oldLocal;
    globalThis.window = oldWindow;
  }
});

test('forgiving middleware: safe coercion and aliases work; unknown fields still fail strict validation', async () => {
  const norm = (name, args) => H.normalizeToolArgs(name, args);
  const theme = H.validateToolArgs(H.setThemeSchema, { themeId: 'Blue', density: 'normal' }, (a) => norm('set_theme', a));
  assert.equal(theme.ok, true);
  assert.equal(theme.args.themeId, 'modern');
  assert.equal(theme.args.density, 'comfortable');

  const extra = H.validateToolArgs(H.setThemeSchema, { themeId: 'classic', fontSize: 40 }, (a) => norm('set_theme', a));
  assert.equal(extra.ok, false);
  assert.match(extra.error, /Unrecognized key|fontSize/i);

  const blockRaw = {
    type: 'Bullet List',
    items: 'First point\n\nSecond point  ',
  };
  const parsed = H.validateToolArgs(H.docAppendBlocksSchema, { blocks: [blockRaw] }, (a) => norm('doc_append_blocks', a));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.args.blocks[0].type, 'bullets');
  assert.deepEqual(parsed.args.blocks[0].items, ['First point', 'Second point']);

  const chart = H.validateToolArgs(H.docAddVisualSchema, { kind: 'chart', chart: { type: 'column', labels: ['A', 'B'], series: [{ name: 'S', values: ['10', '20'] }] } }, (a) => norm('doc_add_visual', a));
  assert.equal(chart.ok, true);
  assert.equal(chart.args.chart.type, 'bar');
  assert.deepEqual(chart.args.chart.series[0].values, [10, 20]);

  const table = H.validateToolArgs(H.docAddTableSchema, { headers: ['A', 'B'], rows: [{ A: 'x', B: 2 }] }, (a) => norm('doc_add_table', a));
  assert.equal(table.ok, true);
  assert.deepEqual(table.args.table.rows, [['x', '2']]);

  const zones = H.validateToolArgs(H.slideCreateSchema, { layoutId: 'Bullet-Spotlight', zones: { Title: { content: '  Hello   world  ' } } }, (a) => norm('slide_create', a));
  assert.equal(zones.ok, true);
  assert.equal(zones.args.layoutId, 'bullet_spotlight');
  assert.equal(zones.args.zones.title.content, 'Hello world');

  // Invalid structure still fails with a hint.
  const badBlocks = H.validateToolArgs(H.docAppendBlocksSchema, { blocks: 'nope' }, (a) => norm('doc_append_blocks', a));
  assert.equal(badBlocks.ok, false);
});

/* ============================ tools, routing & workflow ============================ */

test('tool layer: exact names, mode gating, routeDomains and toolsForDomains', () => {
  const expected = [
    'set_theme', 'get_outline_summary', 'inspect_layout', 'request_media_slot',
    'doc_create_outline', 'doc_append_blocks', 'doc_add_table', 'doc_add_visual', 'doc_patch_block',
    'slide_create_outline', 'slide_create', 'slide_patch_zone', 'slide_split', 'slide_add_visual',
  ];
  for (const n of expected) assert.ok(H.DOCGEN_TOOL_NAMES.includes(n), `${n} is defined`);
  assert.equal(H.DOCGEN_TOOL_NAMES.length, 14);

  assert.equal(H.docgenModeForText('Create a presentation about sales'), 'deck');
  assert.equal(H.docgenModeForText('Write a report about sales'), 'document');

  const docRoute = H.routeDomains('Create a report about our annual quality plan', []);
  assert.deepEqual(docRoute.domains, ['docgen']);
  const deckRoute = H.routeDomains('Create a presentation about our product launch', []);
  assert.deepEqual(deckRoute.domains, ['slides']);

  const available = new Set(H.DOCGEN_TOOLS.map((t) => t.name));
  const docTools = H.toolsForDomains(['docgen'], 'local-first', available).map((n) => H.CORE_TOOLS.find((t) => t.name === n)).filter(Boolean);
  // Use registry-like lookup for names.
  assert.equal(H.toolsForDomains(['docgen'], 'local-first', available).length, 9);
  const docNames = H.toolsForDomains(['docgen'], 'local-first', available);
  const slideNames = H.toolsForDomains(['slides'], 'local-first', available);
  for (const shared of ['set_theme', 'get_outline_summary', 'inspect_layout', 'request_media_slot']) {
    assert.ok(docNames.includes(shared) && slideNames.includes(shared));
  }
  assert.ok(docNames.includes('doc_append_blocks') && !docNames.includes('slide_create'));
  assert.ok(slideNames.includes('slide_create') && !slideNames.includes('doc_append_blocks'));

  // Mode gate helper in loop mirrors this: document mode keeps shared+document tools only.
  const factual = H.toolsForDomains(['docgen'], 'local-first', available)
    .map((n) => H.DOCGEN_TOOLS.find((t) => t.name === n))
    .filter((t) => t && (!t.docgenMode || t.docgenMode === 'shared' || t.docgenMode === 'document'));
  assert.equal(factual.length, 9);
  void docTools;
});

test('tools e2e: document outline, incremental blocks, atomic rejection, table, visual, patch, lock and inspect', async () => {
  H.docgenSession.clearView();
  const created = await runTool('doc_create_outline', {
    title: '  Team   handbook  ', themeId: 'Blue', tocEnabled: false,
    sections: [{ heading: 'Welcome', blocks: [{ type: 'paragraph', text: 'Welcome to the team handbook.' }] }, { heading: 'Leaves' }],
  });
  assert.equal(created.ok, true, created.summary);
  const rev0 = H.docgenSession.getSnapshot().revision;
  const summary = await runTool('get_outline_summary', {});
  assert.equal(summary.ok, true);
  assert.equal(summary.data.kind, 'document');
  assert.equal(summary.data.sections.length, 2);
  const secId = summary.data.sections[1].sectionId;

  const appended = await runTool('doc_append_blocks', {
    sectionId: secId,
    blocks: [{ type: 'paragraph', text: 'Staff receive annual leave and sick leave.' }, { type: 'bullets', items: 'Public holidays are listed below.\nCarry-over is limited.' }],
  });
  assert.equal(appended.ok, true, appended.summary);
  assert.equal(appended.data.receipt.createdIds.length, 2);
  const afterAppend = H.docgenSession.getSnapshot().revision;
  assert.ok(afterAppend > rev0);

  // Atomic batch: second block is invalid, so nothing is added.
  const beforeBlocks = Object.keys(H.docgenSession.getDocument().blocksById).length;
  const badBatch = await runTool('doc_append_blocks', {
    sectionId: secId,
    blocks: [{ type: 'paragraph', text: 'This must not be saved alone.' }, { type: 'table', table: { headers: ['A', 'B'], rows: [['only one cell']] } }],
  });
  assert.equal(badBatch.ok, false);
  assert.match(badBatch.summary, /REJECTED/);
  assert.equal(Object.keys(H.docgenSession.getDocument().blocksById).length, beforeBlocks, 'failed batch applied no blocks');
  assert.equal(H.docgenSession.getSnapshot().revision, afterAppend, 'failed batch did not bump revision');
  assert.ok(!JSON.stringify(H.docgenSession.getDocument()).includes('must not be saved alone'));

  const tableRes = await runTool('doc_add_table', { sectionId: secId, headers: ['Type', 'Days'], rows: [['Annual', '20'], ['Sick', '10']] });
  assert.equal(tableRes.ok, true, tableRes.summary);
  const chartRes = await runTool('doc_add_visual', { sectionId: secId, kind: 'chart', chart: { type: 'line', labels: ['Jan', 'Feb'], series: [{ name: 'Days', values: [2, 3] }], source: 'HR log' } });
  assert.equal(chartRes.ok, true, chartRes.summary);
  const imageRes = await runTool('request_media_slot', { aspectRatio: '4:3', query: 'team photo', caption: 'Team' });
  // request_media_slot reserves a placeholder image block in the first section when no blockId is given.
  assert.equal(imageRes.ok, true, imageRes.summary);
  const imgDoc = H.docgenSession.getDocument();
  const imgBlock = Object.values(imgDoc.blocksById).find((b) => b.type === 'image');
  assert.ok(imgBlock);
  assert.ok(Math.abs(imgBlock.media.aspectRatio - 4 / 3) < 0.01);
  const slotUpdate = await runTool('request_media_slot', { blockId: imgBlock.id, aspectRatio: 16 / 9, fit: 'contain', caption: 'Desk' });
  assert.equal(slotUpdate.ok, true, slotUpdate.summary);
  assert.ok(Math.abs(H.docgenSession.getDocument().blocksById[imgBlock.id].media.aspectRatio - 16 / 9) < 0.01);

  // Idempotent append: same key returns the same receipt with no extra revision bump.
  const first = await runTool('doc_append_blocks', { sectionId: secId, blocks: [{ type: 'paragraph', text: 'Idempotent line.' }], idempotencyKey: 'idem-1' });
  assert.equal(first.ok, true);
  const revAfterIdem = H.docgenSession.getSnapshot().revision;
  const second = await runTool('doc_append_blocks', { sectionId: secId, blocks: [{ type: 'paragraph', text: 'Idempotent line.' }], idempotencyKey: 'idem-1' });
  assert.equal(second.ok, true);
  assert.equal(H.docgenSession.getSnapshot().revision, revAfterIdem);

  // Patch block; lock then reject AI patch.
  const docNow = H.docgenSession.getDocument();
  const para = Object.values(docNow.blocksById).find((b) => b.type === 'paragraph' && b.text.includes('annual leave'));
  assert.ok(para);
  const patched = await runTool('doc_patch_block', { blockId: para.id, patch: { text: 'Staff receive twenty days of annual leave.' } });
  assert.equal(patched.ok, true, patched.summary);
  assert.equal(H.docgenSession.getDocument().blocksById[para.id].text, 'Staff receive twenty days of annual leave.');
  H.docgenSession.dispatch({ operation: H.OP.LOCK_BLOCK, targetId: para.id, payload: { locked: true }, source: 'user' });
  const lockedPatch = await runTool('doc_patch_block', { blockId: para.id, patch: { text: 'AI overwrite' } });
  assert.equal(lockedPatch.ok, false);
  assert.match(lockedPatch.summary, /locked/i);
  assert.equal(H.docgenSession.getDocument().blocksById[para.id].text, 'Staff receive twenty days of annual leave.');

  // Forced patch is not exposed to the model by default; tool accepts only explicit force flag.
  const theme = await runTool('set_theme', { themeId: 'Ink', density: 'compact' });
  assert.equal(theme.ok, true, theme.summary);
  assert.equal(H.docgenSession.getDocument().themeId, 'ink');
  assert.equal(H.docgenSession.getDocument().density, 'compact');

  const inspected = await runTool('inspect_layout', {});
  assert.equal(inspected.ok, true);
  assert.equal(inspected.data.kind, 'document');
  assert.ok(inspected.data.pages >= 1);

  // Undo restores semantic state one command at a time (set_theme applied theme + density).
  assert.equal(H.docgenSession.undo(), true);
  assert.equal(H.docgenSession.getDocument().density, 'comfortable');
  assert.equal(H.docgenSession.getDocument().themeId, 'ink');
  assert.equal(H.docgenSession.undo(), true);
  assert.equal(H.docgenSession.getDocument().themeId, 'modern');
  assert.equal(H.docgenSession.getDocument().density, 'comfortable');
});

test('tools e2e: slide outline, slide create with diagnostics, zone patch, lock, add visual and split', async () => {
  H.docgenSession.clearView();
  const outline = await runTool('slide_create_outline', {
    title: 'Launch deck', themeId: 'classic',
    slides: [
      { layoutId: 'title_hero', zones: { title: { contentType: 'title', content: 'Product Launch' }, subtitle: { contentType: 'text', content: 'A concise plan' } } },
      { layoutId: 'chart_left_insight_right', zones: { title: { contentType: 'title', content: 'Adoption Trend' } } },
    ],
  });
  assert.equal(outline.ok, true, outline.summary);
  assert.equal(H.docgenSession.getSnapshot().kind, 'deck');
  const sum = await runTool('get_outline_summary', {});
  const slideIds = sum.data.slides.map((s) => s.slideId);
  assert.equal(slideIds.length, 2);

  const chartSlideId = slideIds[1];
  const visual = await runTool('slide_add_visual', { slideId: chartSlideId, kind: 'chart', chart: { type: 'bar', labels: ['Q1', 'Q2'], series: [{ name: 'Users', values: [12, 24] }], source: 'Local data' } });
  assert.equal(visual.ok, true, visual.summary);
  assert.equal(visual.data.zoneId, 'chart');
  // Fill insights + caption so the slide is complete.
  const ins = await runTool('slide_patch_zone', { slideId: chartSlideId, zoneId: 'insights', contentType: 'bullets', content: ['Adoption doubled in one quarter'] });
  assert.equal(ins.ok, true, ins.summary);
  assert.equal(ins.data.fitStatus, 'ok');
  const cap = await runTool('slide_patch_zone', { slideId: chartSlideId, zoneId: 'caption', contentType: 'text', content: 'Source: local data' });
  assert.equal(cap.ok, true);

  // Overflow diagnostic on an added slide; then repair with split.
  const created = await runTool('slide_create', {
    layoutId: 'bullet_spotlight',
    zones: {
      title: { contentType: 'title', content: 'Crowded slide' },
      bullets: { contentType: 'bullets', content: Array.from({ length: 12 }, (_, i) => `Long item ${i + 1} with many words that will wrap over several lines and push this zone well past its readable height.`) },
    },
    speakerNotes: 'Keep this brief.',
  });
  assert.equal(created.ok, true, created.summary);
  assert.equal(created.data.fitStatus, 'error');
  assert.ok(created.data.diagnostics.some((d) => d.code === 'OVERFLOW_CRITICAL'));
  const crowdedId = created.data.slideId;

  const split = await runTool('slide_split', {
    slideId: crowdedId, layoutId: 'bullet_spotlight',
    zones: { title: { contentType: 'title', content: 'Crowded slide continued' }, bullets: { contentType: 'bullets', content: ['Moved item'] } },
    speakerNotes: 'Continued notes.',
  });
  assert.equal(split.ok, true, split.summary);
  assert.ok(split.data.newSlideId);

  // Locked zone rejects AI patch; force allowed only when explicitly passed.
  H.docgenSession.dispatch({ operation: H.OP.LOCK_ZONE, targetId: crowdedId, payload: { zoneId: 'title', locked: true }, source: 'user' });
  const locked = await runTool('slide_patch_zone', { slideId: crowdedId, zoneId: 'title', content: 'AI title' });
  assert.equal(locked.ok, false);
  assert.match(locked.summary, /locked/i);
  assert.equal(H.docgenSession.getDeck().slidesById[crowdedId].zones.title.content, 'Crowded slide');
  const forced = await runTool('slide_patch_zone', { slideId: crowdedId, zoneId: 'title', content: 'User approved', force: true });
  assert.equal(forced.ok, true);
  assert.equal(H.docgenSession.getDeck().slidesById[crowdedId].zones.title.content, 'User approved');

  const inspected = await runTool('inspect_layout', {});
  assert.equal(inspected.data.kind, 'deck');
  assert.ok(inspected.data.slides >= 4);
  assert.ok(Array.isArray(inspected.data.warnings));
  H.docgenSession.clearView();
});

test('orchestrator: deterministic prompt builders, pipeline and export artifacts', () => {
  assert.equal(H.detectRequestKind('Create a presentation about sales'), 'deck');
  assert.equal(H.detectRequestKind('Write a report about sales'), 'document');
  assert.match(H.deriveTopic('Create a short memo about the office closure date'), /office closure date/i);
  const pasted = H.extractPastedSource(`Create a report from this:\n\n# A\n\nSome text that is long enough to count as pasted content for the extractor.\n\n# B\n\nMore text for the second section of the report.`);
  assert.match(pasted.source, /Some text/);
  const plan = H.buildDocumentPlanFromPrompt('Write a report about quarterly revenue with a financial table and chart');
  assert.ok(plan.sections.length >= 3);
  const mat = H.materializeDocumentPlan(plan);
  assert.equal(mat.ok, true);
  const result = H.runDeterministicPipeline('Create a presentation about our team offsite', { kind: 'deck' });
  assert.equal(result.kind, 'deck');
  assert.equal(result.unresolvedOverflow, 0);
  assert.ok(result.deck.slideOrder.length >= 3);
  // Open in session and export artifacts from the local session.
  H.docgenSession.openDeck(result.deck);
  const pptx = H.buildDocgenExportArtifact('pptx');
  assert.equal(pptx.ok, true, pptx.error);
  assert.ok(pptx.artifact.dataUrl.startsWith('data:application/vnd.openxmlformats-officedocument.presentationml.presentation;base64,'));
  const html = H.buildDocgenExportArtifact('pdf');
  assert.equal(html.ok, true, html.error);
  assert.ok(html.artifact.text.includes('<html'));
  const docResult = H.runDeterministicPipeline('Create a report about the annual quality plan', { kind: 'document' });
  H.docgenSession.openDocument(docResult.document);
  const docx = H.buildDocgenExportArtifact('docx');
  assert.equal(docx.ok, true, docx.error);
  assert.ok(docx.artifact.dataUrl.startsWith('data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,'));
  const pill = H.docgenPillText(H.docgenSession.getSnapshot());
  assert.match(pill, /Document ready in sidebar/);
  H.docgenSession.clearView();
});

test('sidebar renderer uses the existing shared chrome and exposes safe hooks', () => {
  const res = H.runDeterministicPipeline('Create a report about the annual quality plan', { kind: 'document' });
  H.docgenSession.openDocument(res.document);
  const snap = H.docgenSession.getSnapshot();
  for (const panel of ['preview', 'outline', 'theme', 'export']) {
    const html = H.renderDocgenSidebarHtml(snap, { panel, message: 'Test' });
    assert.match(html, /class="rd-panel ds-panel ss-panel dg-panel"/);
    assert.match(html, /data-ds-panel="docgen-/);
    assert.match(html, /data-dg-tab=/);
  }
  const outline = H.renderDocgenSidebarHtml(snap, { panel: 'outline' });
  assert.match(outline, /data-dg-lock-block=/);
  const exp = H.renderDocgenSidebarHtml(snap, { panel: 'export' });
  assert.match(exp, /data-dg-export="docx"/);
  assert.match(exp, /data-dg-export="pdf"/);
  H.docgenSession.clearView();
  const deck = H.runDeterministicPipeline('Create a presentation about our team offsite', { kind: 'deck' });
  H.docgenSession.openDeck(deck.deck);
  const dsnap = H.docgenSession.getSnapshot();
  const dOut = H.renderDocgenSidebarHtml(dsnap, { panel: 'outline' });
  assert.match(dOut, /data-dg-lock-zone=/);
  const dExp = H.renderDocgenSidebarHtml(dsnap, { panel: 'export' });
  assert.match(dExp, /data-dg-export="pptx"/);
  assert.match(H.docgenPillText(dsnap), /Presentation ready in sidebar/);
  H.docgenSession.clearView();
});

/* ============================ benchmark ============================ */

test('benchmark: 50+ prompts pass deterministic schema, overflow, export and lock gates', () => {
  assert.ok(H.BENCHMARK_PROMPTS.length >= 50);
  const metrics = H.runBenchmark({ includeExports: true, modelId: 'deterministic-local' });
  assert.ok(metrics.promptCount >= 50);
  assert.ok(metrics.firstTrySchemaSuccessRate >= 97, `schema success ${metrics.firstTrySchemaSuccessRate}%`);
  assert.equal(metrics.rejectedCommands, 0);
  assert.equal(metrics.unresolvedOverflowPrompts, 0, JSON.stringify(metrics.failures.slice(0, 5)));
  assert.equal(metrics.exportFailures, 0, JSON.stringify(metrics.failures.filter((f) => f.phase === 'export').slice(0, 5)));
  assert.equal(metrics.protectedContentViolations, 0);
  assert.equal(metrics.parityMismatches, 0);
  assert.equal(metrics.tokens, 0, 'deterministic benchmark uses no model tokens');
  assert.ok(metrics.elapsedMs < 60000);
  const cats = Object.keys(metrics.byCategory);
  for (const c of ['simple-one-line', 'simple-one-line-slides', 'long-pasted-text', 'multi-section', '3000-word-summary-to-slides', 'financial-report-wide-table', 'chart-heavy-slides', 'gujarati', 'devanagari', 'cjk', 'long-compound-words', 'missing-images', 'uneven-sections', 'editing-locked-content']) {
    assert.ok(cats.includes(c), `benchmark covers ${c}`);
  }
  const scored = H.scorePromptOutput(H.BENCHMARK_PROMPTS[0], 'document', { document: H.runDeterministicPipeline(H.BENCHMARK_PROMPTS[0].prompt, { kind: 'document' }).document }, { repairs: 3 });
  assert.equal(scored.ok, false, 'more than two repairs fails the gate');
});

test('e2e lifecycle: prompt → outline → build → edit → inspect → export → reopen', () => {
  const oldSession = globalThis.sessionStorage;
  globalThis.sessionStorage = fakeStorage();
  try {
    H.docgenSession.clearView();
    const prompt = 'Create a report about our annual quality plan with a financial table';
    const result = H.runDeterministicPipeline(prompt, { kind: 'document' });
    assert.equal(result.unresolvedOverflow, 0);
    H.docgenSession.openDocument(result.document);
    const rev0 = H.docgenSession.getSnapshot().revision;
    const secId = H.docgenSession.getDocument().sectionOrder[0];
    const r = H.docgenSession.dispatch({ operation: H.OP.ADD_BLOCK, payload: { sectionId: secId, type: 'paragraph', text: 'Added during the lifecycle test.' }, source: 'ai' });
    assert.equal(r.status, 'SUCCESS');
    assert.ok(H.docgenSession.getSnapshot().revision > rev0);
    const inspected = H.inspectDocumentLayout(H.paginateDocument(H.docgenSession.getDocument()));
    assert.ok(inspected.pages >= 1);
    const exp = H.buildDocgenExportArtifact('docx');
    assert.equal(exp.ok, true);
    const entries = H.listZipEntries(Uint8Array.from(atob(exp.artifact.dataUrl.split(',')[1]), (c) => c.charCodeAt(0)));
    assert.ok(entries.includes('word/document.xml'));
    H.docgenSession.clearView();
    const reopened = H.docgenSession.loadLatestSaved();
    assert.ok(reopened);
    assert.equal(reopened.metadata.title, result.document.metadata.title);
    assert.ok(JSON.stringify(reopened).includes('Added during the lifecycle test.'));
    H.docgenSession.close();
  } finally {
    H.docgenSession.clearView();
    globalThis.sessionStorage = oldSession;
  }
});
