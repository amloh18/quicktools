/* Semantic tool layer for documents and decks (9 active tools per mode).
   Models supply structured content only; the engine owns IDs, layout, validation and export. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { z } from 'zod';
import type { ToolDef, ToolResult } from './types';
import {
  docgenSession, currentDocgenAuth, type DocgenSnapshot,
} from '../docgen/core/session';
import { CommandBus, OP, type EngineCommand, type EngineState, type CommandReceipt } from '../docgen/core/commands';
import { createDocumentIR, createDeckIR, type DocumentIR, type DeckIR } from '../docgen/core/ir';
import { createIdAllocator } from '../docgen/core/ids';
import { normalizeToolArgs, receiptFromCommand, rejectedReceipt, receiptSummary, type ToolReceipt } from '../docgen/ai/middleware';
import { DOCUMENT_THEMES, THEME_IDS } from '../docgen/design/theme';
import { paginateDocument, inspectDocumentLayout } from '../docgen/engines/document/paginator';
import { solveDeck, inspectDeckLayout } from '../docgen/engines/slides/solver';
import { lintDeck } from '../docgen/engines/slides/linter';
import { getArchetype, ARCHETYPE_IDS } from '../docgen/engines/slides/archetypes';
import { renderDocumentHtml } from '../docgen/engines/document/render';
import { renderDeckHtml } from '../docgen/engines/slides/render';
import type { ArtifactCard } from '../types';

/* --------------------------------- Schemas -------------------------------- */

const pageSetupInput = z.object({
  preset: z.enum(['A4', 'Letter', 'Legal']).optional(),
  orientation: z.enum(['portrait', 'landscape']).optional(),
  columns: z.union([z.literal(1), z.literal(2)]).optional(),
  margins: z.object({
    top: z.number().min(0).max(144), right: z.number().min(0).max(144),
    bottom: z.number().min(0).max(144), left: z.number().min(0).max(144),
  }).strict().optional(),
}).strict();

const blockInputSchema = z.object({
  type: z.enum(['heading', 'paragraph', 'bullets', 'numbers', 'quote', 'divider', 'callout', 'table', 'image', 'chart', 'diagram']),
  text: z.string().max(200000).optional(),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  items: z.array(z.string().max(4000)).max(300).optional(),
  tone: z.enum(['info', 'warn', 'success']).optional(),
  table: z.object({
    headers: z.array(z.string().max(160)).min(1).max(20),
    rows: z.array(z.array(z.string().max(4000)).max(20)).max(500),
    caption: z.string().max(240).optional(),
    source: z.string().max(240).optional(),
  }).strict().optional(),
  media: z.object({
    assetId: z.string().max(120).optional(),
    aspectRatio: z.number().positive().max(20),
    fit: z.enum(['cover', 'contain']),
    query: z.string().max(240).optional(),
    caption: z.string().max(300).optional(),
    loading: z.boolean().optional(),
  }).strict().optional(),
  chart: z.object({
    type: z.enum(['bar', 'line', 'pie', 'donut', 'area']),
    labels: z.array(z.string().max(120)).min(1).max(40),
    series: z.array(z.object({ name: z.string().max(120), values: z.array(z.number().finite()).max(40) }).strict()).min(1).max(8),
    units: z.string().max(30).optional(),
    source: z.string().max(240).optional(),
    highlightIndex: z.number().int().min(0).max(39).optional(),
  }).strict().optional(),
  diagram: z.object({
    type: z.enum(['process', 'funnel', 'cycle', 'hierarchy', 'quadrant', 'timeline', 'hub_spoke']),
    nodes: z.array(z.object({ id: z.string().max(60).optional(), label: z.string().min(1).max(160), detail: z.string().max(400).optional() }).strict()).min(1).max(24),
    title: z.string().max(160).optional(),
  }).strict().optional(),
}).strict();

const zoneInputSchema = z.object({
  contentType: z.string().trim().max(40).optional(),
  content: z.unknown(),
  locked: z.boolean().optional(),
  manualOverride: z.boolean().optional(),
  geometry: z.object({
    x: z.number().min(0).max(1280), y: z.number().min(0).max(720),
    w: z.number().positive().max(1280), h: z.number().positive().max(720),
  }).strict().optional(),
}).strict();

const zonesSchema = z.record(z.string().min(1).max(60), zoneInputSchema);

export const setThemeSchema = z.object({
  themeId: z.enum(THEME_IDS as [string, ...string[]]),
  density: z.enum(['compact', 'comfortable', 'spacious']).optional(),
}).strict();

export const getOutlineSummarySchema = z.object({}).strict();

export const inspectLayoutSchema = z.object({
  target: z.enum(['active', 'document', 'deck']).optional(),
}).strict();

export const requestMediaSlotSchema = z.object({
  aspectRatio: z.number().positive().min(0.1).max(20),
  query: z.string().max(240).optional(),
  fit: z.enum(['cover', 'contain']).optional(),
  caption: z.string().max(300).optional(),
  blockId: z.string().max(120).optional(),
  slideId: z.string().max(120).optional(),
  zoneId: z.string().max(60).optional(),
}).strict();

export const docCreateOutlineSchema = z.object({
  title: z.string().trim().min(1).max(200),
  themeId: z.enum(THEME_IDS as [string, ...string[]]).optional(),
  density: z.enum(['compact', 'comfortable', 'spacious']).optional(),
  tocEnabled: z.boolean().optional(),
  pageSetup: pageSetupInput.optional(),
  sections: z.array(z.object({
    heading: z.string().trim().min(1).max(200),
    blocks: z.array(blockInputSchema).max(20).optional(),
  }).strict()).min(1).max(40),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
}).strict();

export const docAppendBlocksSchema = z.object({
  sectionId: z.string().max(120).optional(),
  sectionHeading: z.string().max(200).optional(),
  blocks: z.array(blockInputSchema).min(1).max(3),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
}).strict();

export const docAddTableSchema = z.object({
  sectionId: z.string().max(120).optional(),
  sectionHeading: z.string().max(200).optional(),
  table: z.object({
    headers: z.array(z.string().max(160)).min(1).max(20),
    rows: z.array(z.array(z.string().max(4000)).max(20)).max(500),
    caption: z.string().max(240).optional(),
    source: z.string().max(240).optional(),
  }).strict(),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
}).strict();

export const docAddVisualSchema = z.object({
  sectionId: z.string().max(120).optional(),
  sectionHeading: z.string().max(200).optional(),
  kind: z.enum(['chart', 'diagram', 'image']),
  chart: blockInputSchema.shape.chart,
  diagram: blockInputSchema.shape.diagram,
  image: blockInputSchema.shape.media,
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
}).strict().refine((v) => (v.kind === 'chart' && v.chart) || (v.kind === 'diagram' && v.diagram) || (v.kind === 'image' && v.image), {
  message: 'Provide the matching field: chart for kind=chart, diagram for kind=diagram, image for kind=image.',
});

export const docPatchBlockSchema = z.object({
  blockId: z.string().min(1).max(120),
  patch: z.object({
    text: z.string().max(200000).optional(),
    level: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    items: z.array(z.string().max(4000)).max(300).optional(),
    tone: z.enum(['info', 'warn', 'success']).optional(),
    table: blockInputSchema.shape.table,
    media: blockInputSchema.shape.media,
    chart: blockInputSchema.shape.chart,
    diagram: blockInputSchema.shape.diagram,
  }).strict().refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field in "patch".' }),
  force: z.boolean().optional(),
}).strict();

export const slideCreateOutlineSchema = z.object({
  title: z.string().trim().min(1).max(200),
  themeId: z.enum(THEME_IDS as [string, ...string[]]).optional(),
  density: z.enum(['compact', 'comfortable', 'spacious']).optional(),
  slideSize: z.enum(['16:9', '4:3']).optional(),
  slides: z.array(z.object({
    layoutId: z.string().trim().min(1).max(80),
    zones: zonesSchema.optional(),
    speakerNotes: z.string().max(20000).optional(),
  }).strict()).min(1).max(80),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
}).strict();

export const slideCreateSchema = z.object({
  layoutId: z.string().trim().min(1).max(80),
  zones: zonesSchema.optional(),
  speakerNotes: z.string().max(20000).optional(),
  position: z.number().int().min(0).max(500).optional(),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
}).strict();

export const slidePatchZoneSchema = z.object({
  slideId: z.string().min(1).max(120),
  zoneId: z.string().trim().min(1).max(60),
  contentType: z.string().max(40).optional(),
  content: z.unknown(),
  force: z.boolean().optional(),
}).strict();

export const slideSplitSchema = z.object({
  slideId: z.string().min(1).max(120),
  layoutId: z.string().trim().min(1).max(80).optional(),
  zones: zonesSchema,
  speakerNotes: z.string().max(20000).optional(),
}).strict();

export const slideAddVisualSchema = z.object({
  slideId: z.string().min(1).max(120),
  zoneId: z.string().trim().min(1).max(60).optional(),
  kind: z.enum(['chart', 'diagram', 'image']),
  chart: blockInputSchema.shape.chart,
  diagram: blockInputSchema.shape.diagram,
  image: blockInputSchema.shape.media,
  force: z.boolean().optional(),
}).strict().refine((v) => (v.kind === 'chart' && v.chart) || (v.kind === 'diagram' && v.diagram) || (v.kind === 'image' && v.image), {
  message: 'Provide the matching field: chart, diagram or image.',
});

/* -------------------------------- Helpers --------------------------------- */

const idempotencyCache = new Map<string, { receipt: ToolReceipt; summary: string; data?: unknown }>();

function cacheKey(tool: string, key?: string): string | null {
  return key ? `${tool}:${key}` : null;
}

function cached(key: string | null): { receipt: ToolReceipt; summary: string; data?: unknown } | null {
  if (!key) return null;
  const hit = idempotencyCache.get(key);
  return hit ? { receipt: hit.receipt, summary: hit.summary, data: hit.data } : null;
}

function remember(key: string | null, value: { receipt: ToolReceipt; summary: string; data?: unknown }): void {
  if (!key) return;
  idempotencyCache.set(key, value);
  if (idempotencyCache.size > 300) idempotencyCache.delete(idempotencyCache.keys().next().value as string);
}

function toolFromReceipt(receipt: CommandReceipt, extraSummary?: string): { receipt: ToolReceipt; summary: string } {
  const mapped = receiptFromCommand(receipt);
  return { receipt: mapped, summary: (extraSummary ? `${extraSummary} ` : '') + receiptSummary(mapped) };
}

function normalizeZonesForCommand(zones: Record<string, any> | undefined): Record<string, any> | undefined {
  if (!zones) return zones;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(zones)) {
    const key = k.trim().toLowerCase().replace(/[\s-]+/g, '_');
    out[key] = {
      ...(v.contentType !== undefined ? { contentType: v.contentType } : {}),
      content: v.content,
      ...(v.locked ? { locked: true } : {}),
      ...(v.manualOverride ? { manualOverride: true } : {}),
      ...(v.geometry ? { geometry: v.geometry } : {}),
    };
  }
  return out;
}

function seedArchetypeZones(layoutId: string, zones: Record<string, any> | undefined): Record<string, any> {
  const out: Record<string, any> = { ...(zones || {}) };
  const archetype = getArchetype(layoutId);
  if (archetype) {
    for (const def of archetype.zones) {
      if (!out[def.id]) out[def.id] = { contentType: def.acceptedTypes[0], content: null };
    }
  }
  return out;
}

function runCommandsOnFresh(initial: EngineState, partials: Array<Omit<EngineCommand, 'documentId' | 'expectedRevision' | 'commandId'>>): { ok: boolean; state: EngineState; receipts: CommandReceipt[]; rejected?: CommandReceipt } {
  const bus = new CommandBus(initial);
  const docId = initial.kind === 'document' ? initial.ir.documentId : initial.ir.deckId;
  const receipts: CommandReceipt[] = [];
  let seq = 0;
  for (const p of partials) {
    seq += 1;
    const command: EngineCommand = {
      commandId: `create_${docId}_${seq}`,
      documentId: docId,
      expectedRevision: bus.revision(),
      operation: p.operation,
      ...(p.targetId !== undefined ? { targetId: p.targetId } : {}),
      ...(p.payload !== undefined ? { payload: p.payload } : {}),
      ...(p.source !== undefined ? { source: p.source } : {}),
      ...(p.force !== undefined ? { force: p.force } : {}),
    };
    const receipt = bus.dispatch(command);
    receipts.push(receipt);
    if (receipt.status === 'REJECTED') return { ok: false, state: initial, receipts, rejected: receipt };
  }
  return { ok: true, state: bus.getState(), receipts };
}

function aggregateReceipts(receipts: CommandReceipt[], created: string[] = [], updated: string[] = []): ToolReceipt {
  const last = receipts[receipts.length - 1];
  const issues = receipts.flatMap((r) => r.issues.map((i) => ({ code: i.code, ...(i.targetId ? { targetId: i.targetId } : {}), hint: i.hint })));
  const status = issues.length ? 'WARNING' : 'SUCCESS';
  return {
    status,
    revision: last ? last.revision : 0,
    createdIds: [...created, ...receipts.flatMap((r) => r.createdIds)],
    updatedIds: [...updated, ...receipts.flatMap((r) => r.updatedIds)],
    issues,
  };
}

function resolveDocSectionId(doc: DocumentIR, sectionId?: string, sectionHeading?: string): { sectionId?: string; newSection?: { id: string; heading: string } } {
  if (sectionId) {
    if (!doc.sectionsById[sectionId]) return { sectionId: '' };
    return { sectionId };
  }
  if (sectionHeading) {
    const normalized = sectionHeading.trim().toLowerCase();
    const match = doc.sectionOrder.map((id) => doc.sectionsById[id]!).find((s) => s.heading.trim().toLowerCase() === normalized);
    if (match) return { sectionId: match.id };
    const allocator = createIdAllocator(doc.documentId, [...Object.keys(doc.sectionsById), ...Object.keys(doc.blocksById), ...Object.keys(doc.assetsById)]);
    return { newSection: { id: allocator.next('sec'), heading: sectionHeading.trim() } };
  }
  if (doc.sectionOrder.length) return { sectionId: doc.sectionOrder[0] };
  const allocator = createIdAllocator(doc.documentId, [...Object.keys(doc.sectionsById), ...Object.keys(doc.blocksById)]);
  return { newSection: { id: allocator.next('sec'), heading: 'Document' } };
}

function appendDocBlocks(args: { sectionId?: string; sectionHeading?: string; blocks: any[]; idempotencyKey?: string }): { receipt: ToolReceipt; summary: string; data?: unknown } {
  const doc = docgenSession.getDocument();
  if (!doc) return { receipt: rejectedReceipt('NO_DOCUMENT', 'No document is open. Call doc_create_outline first.'), summary: 'REJECTED: No document is open. Call doc_create_outline first.' };
  const resolved = resolveDocSectionId(doc, args.sectionId, args.sectionHeading);
  if (resolved.sectionId === '') return { receipt: rejectedReceipt('SECTION_NOT_FOUND', `Unknown sectionId "${args.sectionId}". Read get_outline_summary for valid ids.`, doc.revision), summary: `REJECTED: Unknown sectionId "${args.sectionId}".` };
  const commands: Array<Omit<EngineCommand, 'documentId' | 'expectedRevision' | 'commandId'>> = [];
  const sectionId = resolved.newSection ? resolved.newSection.id : resolved.sectionId!;
  if (resolved.newSection) commands.push({ operation: OP.ADD_SECTION, payload: { heading: resolved.newSection.heading, id: resolved.newSection.id }, source: 'ai' });
  args.blocks.forEach((block) => {
    const payload: Record<string, unknown> = { ...block, sectionId };
    commands.push({ operation: OP.ADD_BLOCK, payload, source: 'ai' });
  });
  const res = docgenSession.dispatchBatch(commands);
  if (!res.ok && res.rejected) {
    const mapped = receiptFromCommand(res.rejected);
    return { receipt: mapped, summary: receiptSummary(mapped), data: { rejected: mapped } };
  }
  const mapped = aggregateReceipts(res.receipts);
  const summary = receiptSummary(mapped, 'added', 'sections');
  return { receipt: mapped, summary, data: { sectionId, blockCount: args.blocks.length, receipt: mapped, receipts: res.receipts.map((r) => receiptFromCommand(r)) } };
}

/* ------------------------------- Shared tools ------------------------------ */

const sharedToolDefs: ToolDef[] = [
  {
    name: 'set_theme',
    description: `Choose the document or slide theme and density. Themes: ${THEME_IDS.join(', ')}. Density: compact, comfortable, spacious.`,
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['docgen', 'slides'],
    docgenMode: 'shared',
    normalizeArgs: (a) => normalizeToolArgs('set_theme', a),
    parameters: { type: 'object', properties: { themeId: { type: 'string', enum: THEME_IDS }, density: { type: 'string', enum: ['compact', 'comfortable', 'spacious'] } }, required: ['themeId'], additionalProperties: false },
    zod: setThemeSchema,
    execute: async (args: z.infer<typeof setThemeSchema>, ctx): Promise<ToolResult> => {
      const snap = docgenSession.getSnapshot();
      if (!docgenSession.hasActive()) {
        const r = rejectedReceipt('NO_ACTIVE_DOCUMENT', 'No document or deck is open. Create an outline first.');
        return { ok: false, summary: receiptSummary(r), error: 'no_active', data: { receipt: r } };
      }
      const commands: Array<Omit<EngineCommand, 'documentId' | 'expectedRevision' | 'commandId'>> = [{ operation: OP.SET_THEME, payload: { themeId: args.themeId }, source: 'ai' }];
      if (args.density) commands.push({ operation: OP.SET_DENSITY, payload: { density: args.density }, source: 'ai' });
      const res = docgenSession.dispatchBatch(commands);
      if (!res.ok && res.rejected) {
        const mapped = receiptFromCommand(res.rejected);
        return { ok: false, summary: receiptSummary(mapped), error: 'invalid_theme', data: { receipt: mapped } };
      }
      const mapped = aggregateReceipts(res.receipts);
      ctx.onStep?.({ label: `Applied ${args.themeId} theme`, status: 'done' });
      void snap;
      return { ok: true, summary: `Theme set to ${args.themeId}${args.density ? ` (${args.density})` : ''}. Theme contrast checked against WCAG AA. Re-run inspect_layout.`, data: { receipt: mapped, theme: DOCUMENT_THEMES[args.themeId as keyof typeof DOCUMENT_THEMES]?.label || args.themeId } };
    },
  },
  {
    name: 'get_outline_summary',
    description: 'Get a compact summary of the open document or deck: revision, sections/blocks or slides/zones. Use this before editing so IDs are exact.',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['docgen', 'slides'],
    docgenMode: 'shared',
    normalizeArgs: (a) => normalizeToolArgs('get_outline_summary', a),
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    zod: getOutlineSummarySchema,
    execute: async (): Promise<ToolResult> => {
      const snap = docgenSession.getSnapshot();
      if (!snap.kind) return { ok: true, summary: 'No document or deck is open.', data: { open: false } };
      if (snap.kind === 'document' && snap.document) {
        const doc = snap.document;
        const sections = doc.sectionOrder.map((sid) => {
          const sec = doc.sectionsById[sid]!;
          return {
            sectionId: sid, heading: sec.heading,
            blocks: sec.blockOrder.map((bid) => {
              const b = doc.blocksById[bid];
              if (!b) return null;
              return { blockId: b.id, type: b.type, ...(b.text ? { preview: b.text.slice(0, 80) } : {}), ...(b.items ? { items: b.items.length } : {}), ...(b.table ? { rows: b.table.rows.length, columns: b.table.headers.length } : {}), ...(b.media ? { image: b.media.query || b.media.caption || b.media.assetId || 'slot' } : {}), ...(b.locked ? { locked: true } : {}), ...(b.lockedFields ? { lockedFields: b.lockedFields } : {}), ...(b.manualOverride ? { manualOverride: true } : {}) };
            }).filter(Boolean),
          };
        });
        return { ok: true, summary: `Document "${doc.metadata.title}" · revision ${doc.revision} · ${sections.length} section(s). ${doc.pageSetup.preset} ${doc.pageSetup.orientation} · theme ${doc.themeId} · density ${doc.density}.`, data: { kind: 'document', documentId: doc.documentId, revision: doc.revision, title: doc.metadata.title, themeId: doc.themeId, density: doc.density, pageSetup: doc.pageSetup, tocEnabled: doc.tocEnabled, sections, assets: Object.keys(doc.assetsById) } };
      }
      const deck = snap.deck!;
      const slides = deck.slideOrder.map((sid, index) => {
        const s = deck.slidesById[sid]!;
        return {
          slideId: sid, index: index + 1, layoutId: s.layoutId,
          zones: Object.fromEntries(Object.entries(s.zones).map(([zid, z]) => [zid, { contentType: z.contentType, ...(z.locked ? { locked: true } : {}), ...(z.manualOverride ? { manualOverride: true } : {}) }])),
          speakerNotes: s.speakerNotes ? `(${s.speakerNotes.length} chars)` : '',
          ...(s.locked ? { locked: true } : {}),
        };
      });
      return { ok: true, summary: `Deck "${deck.metadata.title}" · revision ${deck.revision} · ${slides.length} slide(s) · ${deck.slideSize} · theme ${deck.themeId}. Archetypes: ${ARCHETYPE_IDS.join(', ')}.`, data: { kind: 'deck', deckId: deck.deckId, revision: deck.revision, title: deck.metadata.title, themeId: deck.themeId, density: deck.density, slideSize: deck.slideSize, slides } };
    },
  },
  {
    name: 'inspect_layout',
    description: 'Run deterministic layout checks. For documents returns pagination warnings and overflow. For decks returns per-slide overflow diagnostics and quality lint warnings. Read-only.',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['docgen', 'slides'],
    docgenMode: 'shared',
    normalizeArgs: (a) => normalizeToolArgs('inspect_layout', a),
    parameters: { type: 'object', properties: { target: { type: 'string', enum: ['active', 'document', 'deck'] } }, additionalProperties: false },
    zod: inspectLayoutSchema,
    execute: async (args: z.infer<typeof inspectLayoutSchema>, ctx): Promise<ToolResult> => {
      const snap = docgenSession.getSnapshot();
      if (!snap.kind) return { ok: false, summary: 'No document or deck is open.', error: 'no_active' };
      if (args.target === 'document' && snap.kind !== 'document') return { ok: false, summary: 'The open item is a deck, not a document.', error: 'kind_mismatch' };
      if (args.target === 'deck' && snap.kind !== 'deck') return { ok: false, summary: 'The open item is a document, not a deck.', error: 'kind_mismatch' };
      if (snap.kind === 'document') {
        const layout = paginateDocument(snap.document!);
        const diag = inspectDocumentLayout(layout);
        ctx.onStep?.({ label: `Checked ${diag.pages} page(s)`, status: 'done' });
        return { ok: true, summary: `Document layout: ${diag.ok ? 'OK' : 'NEEDS REPAIR'} · ${diag.pages} page(s) · ${diag.overflows} critical overflow(s) · ${diag.warnings.length} warning(s).`, data: { kind: 'document', ...diag } };
      }
      const deck = snap.deck!;
      const layout = solveDeck(deck);
      const diag = inspectDeckLayout(layout);
      const lint = lintDeck(layout);
      const warnings = lint.map((l) => ({ code: l.code, slide: l.slideIndex + 1, ...(l.zone ? { zone: l.zone } : {}), severity: l.severity, message: l.message, ...(l.suggestion ? { suggestion: l.suggestion } : {}) }));
      ctx.onStep?.({ label: `Checked ${layout.slides.length} slide(s)`, status: 'done' });
      return { ok: true, summary: `Deck layout: ${diag.ok ? 'OK' : 'NEEDS REPAIR'} · ${diag.slides} slide(s) · ${diag.overflowCount} overflowing slide(s) · ${warnings.length} quality warning(s).`, data: { kind: 'deck', ...diag, warnings } };
    },
  },
  {
    name: 'request_media_slot',
    description: 'Reserve an aspect-locked image slot on the open document (blockId) or slide (slideId + zoneId). The layout keeps a stable placeholder while media loads. Supply aspectRatio and optional query/caption.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['docgen', 'slides'],
    docgenMode: 'shared',
    normalizeArgs: (a) => normalizeToolArgs('request_media_slot', a),
    parameters: { type: 'object', properties: { aspectRatio: { type: 'number', description: 'Width divided by height, for example 1.777 for 16:9' }, query: { type: 'string' }, fit: { type: 'string', enum: ['cover', 'contain'] }, caption: { type: 'string' }, blockId: { type: 'string' }, slideId: { type: 'string' }, zoneId: { type: 'string' } }, required: ['aspectRatio'], additionalProperties: false },
    zod: requestMediaSlotSchema,
    execute: async (args: z.infer<typeof requestMediaSlotSchema>, ctx): Promise<ToolResult> => {
      const snap = docgenSession.getSnapshot();
      if (!snap.kind) return { ok: false, summary: 'No document or deck is open.', error: 'no_active' };
      if (snap.kind === 'document') {
        const doc = snap.document!;
        if (args.blockId) {
          const b = doc.blocksById[args.blockId];
          if (!b) return { ok: false, summary: `Block "${args.blockId}" was not found.`, error: 'not_found' };
          if (b.type !== 'image') return { ok: false, summary: `Block "${args.blockId}" is a ${b.type}, not an image block. Use doc_add_visual for a new image slot.`, error: 'wrong_type' };
          const media = { aspectRatio: args.aspectRatio, fit: args.fit || 'cover', ...(args.query ? { query: args.query } : {}), ...(args.caption ? { caption: args.caption } : {}), loading: true };
          const res = docgenSession.dispatch({ operation: OP.PATCH_BLOCK, targetId: args.blockId, payload: { media }, source: 'ai' });
          if (!res) return { ok: false, summary: 'No document is open.', error: 'no_active' };
          const mapped = receiptFromCommand(res);
          ctx.onStep?.({ label: 'Reserved image slot', status: 'done' });
          return { ok: res.status !== 'REJECTED', summary: receiptSummary(mapped), data: { receipt: mapped, media }, ...(res.status === 'REJECTED' ? { error: 'rejected' } : {}) };
        }
        const result = appendDocBlocks({ blocks: [{ type: 'image', media: { aspectRatio: args.aspectRatio, fit: args.fit || 'cover', ...(args.query ? { query: args.query } : {}), ...(args.caption ? { caption: args.caption } : {}), loading: true } }], idempotencyKey: undefined });
        ctx.onStep?.({ label: 'Reserved image slot', status: 'done' });
        return { ok: result.receipt.status !== 'REJECTED', summary: result.summary, data: result.data, ...(result.receipt.status === 'REJECTED' ? { error: 'rejected' } : {}) };
      }
      const deck = snap.deck!;
      const slide = args.slideId ? deck.slidesById[args.slideId] : null;
      if (!slide) return { ok: false, summary: `Slide "${args.slideId || ''}" was not found.`, error: 'not_found' };
      const archetype = getArchetype(slide.layoutId);
      const zoneId = args.zoneId || archetype?.zones.find((z) => z.acceptedTypes.includes('image'))?.id;
      if (!zoneId) return { ok: false, summary: `Slide layout "${slide.layoutId}" has no image zone. Use split_image_full_bleed or name a valid zone.`, error: 'no_image_zone' };
      const content = { aspectRatio: args.aspectRatio, fit: args.fit || 'cover', ...(args.query ? { query: args.query } : {}), ...(args.caption ? { caption: args.caption } : {}), loading: true };
      const res = docgenSession.dispatch({ operation: OP.PATCH_ZONE, targetId: slide.id, payload: { zoneId, contentType: 'image', content }, source: 'ai' });
      if (!res) return { ok: false, summary: 'No deck is open.', error: 'no_active' };
      const mapped = receiptFromCommand(res);
      ctx.onStep?.({ label: 'Reserved image slot', status: 'done' });
      return { ok: res.status !== 'REJECTED', summary: receiptSummary(mapped), data: { receipt: mapped, slideId: slide.id, zoneId, media: content }, ...(res.status === 'REJECTED' ? { error: 'rejected' } : {}) };
    },
  },
];

/* ------------------------------ Document tools ----------------------------- */

const docToolDefs: ToolDef[] = [
  {
    name: 'doc_create_outline',
    description: 'Create a new local document from an outline: title, sections (with headings) and optional starter blocks. Replaces the open document. Follow with doc_append_blocks for content in batches of 1-3 blocks.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['docgen'],
    docgenMode: 'document',
    composite: true,
    pipeline: ['validate outline', 'allocate section ids', 'add sections and heading blocks', 'open in sidebar'],
    normalizeArgs: (a) => normalizeToolArgs('doc_create_outline', a),
    parameters: { type: 'object', properties: { title: { type: 'string' }, themeId: { type: 'string', enum: THEME_IDS }, density: { type: 'string', enum: ['compact', 'comfortable', 'spacious'] }, tocEnabled: { type: 'boolean' }, pageSetup: { type: 'object' }, sections: { type: 'array', items: { type: 'object', properties: { heading: { type: 'string' }, blocks: { type: 'array', items: { type: 'object' } } }, required: ['heading'] } }, idempotencyKey: { type: 'string' } }, required: ['title', 'sections'], additionalProperties: false },
    zod: docCreateOutlineSchema,
    execute: async (args: z.infer<typeof docCreateOutlineSchema>, ctx): Promise<ToolResult> => {
      const key = cacheKey('doc_create_outline', args.idempotencyKey);
      const hit = cached(key);
      if (hit) return { ok: hit.receipt.status !== 'REJECTED', summary: hit.summary, data: hit.data };
      const docId = `doc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const defaults = createDocumentIR({ documentId: docId, title: args.title });
      const pageSetup = { ...defaults.pageSetup, ...(args.pageSetup || {}), margins: { ...defaults.pageSetup.margins, ...(args.pageSetup?.margins || {}) } };
      const draft = createDocumentIR({ documentId: docId, title: args.title, themeId: args.themeId || 'classic', density: args.density || 'comfortable', tocEnabled: Boolean(args.tocEnabled), pageSetup });
      const allocator = createIdAllocator(docId, []);
      const partials: Array<Omit<EngineCommand, 'documentId' | 'expectedRevision' | 'commandId'>> = [];
      args.sections.forEach((sec) => {
        const secId = allocator.next('sec');
        partials.push({ operation: OP.ADD_SECTION, payload: { heading: sec.heading, id: secId }, source: 'ai' });
        const blocks = sec.blocks || [];
        const firstIsHeading = blocks[0] && blocks[0].type === 'heading' && (blocks[0].level || 1) === 1;
        if (!firstIsHeading) partials.push({ operation: OP.ADD_BLOCK, payload: { sectionId: secId, type: 'heading', text: sec.heading, level: 1 }, source: 'ai' });
        blocks.forEach((block) => partials.push({ operation: OP.ADD_BLOCK, payload: { ...block, sectionId: secId }, source: 'ai' }));
      });
      const res = runCommandsOnFresh({ kind: 'document', ir: draft }, partials);
      if (!res.ok && res.rejected) {
        const mapped = receiptFromCommand(res.rejected);
        const summary = receiptSummary(mapped);
        return { ok: false, summary, error: 'rejected', data: { receipt: mapped } };
      }
      const finalIr = (res.state as { kind: 'document'; ir: DocumentIR }).ir;
      const opened = docgenSession.openDocument(finalIr);
      if (!opened) return { ok: false, summary: 'Could not open the new document.', error: 'open_failed' };
      const mapped = aggregateReceipts(res.receipts);
      const summary = `SUCCESS · Created document "${opened.metadata.title}" (${args.sections.length} section(s), ${mapped.createdIds.length} item(s)) at revision ${opened.revision}. Use doc_append_blocks with a sectionId from get_outline_summary.`;
      const data = { kind: 'document', documentId: opened.documentId, revision: opened.revision, sectionIds: Object.keys(opened.sectionsById), receipt: mapped };
      ctx.onStep?.({ label: `Created document "${opened.metadata.title}"`, status: 'done' });
      const out = { receipt: mapped, summary, data };
      remember(key, out);
      return { ok: true, summary, data };
    },
  },
  {
    name: 'doc_append_blocks',
    description: 'Append 1-3 semantic blocks (heading, paragraph, bullets, numbers, quote, divider, callout, table, image, chart, diagram) to a section of the open document. Never sends layout coordinates.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['docgen'],
    docgenMode: 'document',
    normalizeArgs: (a) => normalizeToolArgs('doc_append_blocks', a),
    parameters: { type: 'object', properties: { sectionId: { type: 'string' }, sectionHeading: { type: 'string', description: 'Find a section by heading or create it if missing' }, blocks: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'object' } }, idempotencyKey: { type: 'string' } }, required: ['blocks'], additionalProperties: false },
    zod: docAppendBlocksSchema,
    execute: async (args: z.infer<typeof docAppendBlocksSchema>, ctx): Promise<ToolResult> => {
      const key = cacheKey('doc_append_blocks', args.idempotencyKey);
      const hit = cached(key);
      if (hit) return { ok: hit.receipt.status !== 'REJECTED', summary: hit.summary, data: hit.data };
      const out = appendDocBlocks(args);
      ctx.onStep?.({ label: `Appended ${args.blocks.length} block(s)`, status: out.receipt.status === 'REJECTED' ? 'error' : 'done' });
      remember(key, out);
      return { ok: out.receipt.status !== 'REJECTED', summary: out.summary, data: out.data, ...(out.receipt.status === 'REJECTED' ? { error: 'rejected' } : {}) };
    },
  },
  {
    name: 'doc_add_table',
    description: 'Add one structured table block to the open document. Pass a table object with headers (column names) and rows (arrays of cell strings). The engine handles column widths and row-boundary pagination with repeated headers.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['docgen'],
    docgenMode: 'document',
    normalizeArgs: (a) => normalizeToolArgs('doc_add_table', a),
    parameters: { type: 'object', properties: { sectionId: { type: 'string' }, sectionHeading: { type: 'string' }, table: { type: 'object', properties: { headers: { type: 'array', items: { type: 'string' } }, rows: { type: 'array', items: { type: 'array', items: { type: 'string' } } }, caption: { type: 'string' }, source: { type: 'string' } }, required: ['headers', 'rows'], additionalProperties: false }, idempotencyKey: { type: 'string' } }, required: ['table'], additionalProperties: false },
    zod: docAddTableSchema,
    execute: async (args: z.infer<typeof docAddTableSchema>, ctx): Promise<ToolResult> => {
      const key = cacheKey('doc_add_table', args.idempotencyKey);
      const hit = cached(key);
      if (hit) return { ok: hit.receipt.status !== 'REJECTED', summary: hit.summary, data: hit.data };
      const out = appendDocBlocks({ sectionId: args.sectionId, sectionHeading: args.sectionHeading, blocks: [{ type: 'table', table: args.table }] });
      ctx.onStep?.({ label: `Added table (${args.table.rows.length} rows)`, status: out.receipt.status === 'REJECTED' ? 'error' : 'done' });
      remember(key, out);
      return { ok: out.receipt.status !== 'REJECTED', summary: out.summary, data: out.data, ...(out.receipt.status === 'REJECTED' ? { error: 'rejected' } : {}) };
    },
  },
  {
    name: 'doc_add_visual',
    description: 'Add one visual block to the open document: a chart (type, labels, series), a diagram (type, nodes) or an image slot (aspectRatio, fit, query, caption). The engine renders and lays it out.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['docgen'],
    docgenMode: 'document',
    normalizeArgs: (a) => normalizeToolArgs('doc_add_visual', a),
    parameters: { type: 'object', properties: { sectionId: { type: 'string' }, sectionHeading: { type: 'string' }, kind: { type: 'string', enum: ['chart', 'diagram', 'image'] }, chart: { type: 'object' }, diagram: { type: 'object' }, image: { type: 'object' }, idempotencyKey: { type: 'string' } }, required: ['kind'], additionalProperties: false },
    zod: docAddVisualSchema,
    execute: async (args: z.infer<typeof docAddVisualSchema>, ctx): Promise<ToolResult> => {
      const key = cacheKey('doc_add_visual', args.idempotencyKey);
      const hit = cached(key);
      if (hit) return { ok: hit.receipt.status !== 'REJECTED', summary: hit.summary, data: hit.data };
      let block: Record<string, unknown>;
      if (args.kind === 'chart') block = { type: 'chart', chart: args.chart };
      else if (args.kind === 'diagram') block = { type: 'diagram', diagram: args.diagram };
      else block = { type: 'image', media: args.image };
      const out = appendDocBlocks({ sectionId: args.sectionId, sectionHeading: args.sectionHeading, blocks: [block] });
      ctx.onStep?.({ label: `Added ${args.kind}`, status: out.receipt.status === 'REJECTED' ? 'error' : 'done' });
      remember(key, out);
      return { ok: out.receipt.status !== 'REJECTED', summary: out.summary, data: out.data, ...(out.receipt.status === 'REJECTED' ? { error: 'rejected' } : {}) };
    },
  },
  {
    name: 'doc_patch_block',
    description: 'Patch one existing document block by blockId. The engine rejects changes to locked blocks, locked fields or blocks with a manual user override unless the user explicitly agrees (force).',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['docgen'],
    docgenMode: 'document',
    normalizeArgs: (a) => normalizeToolArgs('doc_patch_block', a),
    parameters: { type: 'object', properties: { blockId: { type: 'string' }, patch: { type: 'object', properties: { text: { type: 'string' }, level: { type: 'integer' }, items: { type: 'array', items: { type: 'string' } }, tone: { type: 'string' }, table: { type: 'object' }, media: { type: 'object' }, chart: { type: 'object' }, diagram: { type: 'object' } } }, force: { type: 'boolean' } }, required: ['blockId', 'patch'], additionalProperties: false },
    zod: docPatchBlockSchema,
    execute: async (args: z.infer<typeof docPatchBlockSchema>, ctx): Promise<ToolResult> => {
      if (!docgenSession.hasActive()) return { ok: false, summary: 'No document is open. Call doc_create_outline first.', error: 'no_document' };
      if (docgenSession.getKind() !== 'document') return { ok: false, summary: 'The open item is a deck, not a document.', error: 'kind_mismatch' };
      const receipt = docgenSession.dispatch({ operation: OP.PATCH_BLOCK, targetId: args.blockId, payload: args.patch, source: 'ai', force: Boolean(args.force) });
      if (!receipt) return { ok: false, summary: 'No document is open.', error: 'no_document' };
      const out = toolFromReceipt(receipt, `Patched block ${args.blockId}.`);
      ctx.onStep?.({ label: `Patched block ${args.blockId}`, status: receipt.status === 'REJECTED' ? 'error' : 'done' });
      return { ok: receipt.status !== 'REJECTED', summary: out.summary, data: { receipt: out.receipt, blockId: args.blockId }, ...(receipt.status === 'REJECTED' ? { error: 'rejected' } : {}) };
    },
  },
];

/* -------------------------------- Slide tools ------------------------------ */

const slideToolDefs: ToolDef[] = [
  {
    name: 'slide_create_outline',
    description: 'Create a new local presentation from an outline of slides. Each slide picks an archetype layoutId and optional semantic zones. Archetypes: ' + ARCHETYPE_IDS.join(', ') + '.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['slides'],
    docgenMode: 'deck',
    composite: true,
    pipeline: ['validate outline', 'allocate slide ids', 'add slides', 'open in sidebar'],
    normalizeArgs: (a) => normalizeToolArgs('slide_create_outline', a),
    parameters: { type: 'object', properties: { title: { type: 'string' }, themeId: { type: 'string', enum: THEME_IDS }, density: { type: 'string', enum: ['compact', 'comfortable', 'spacious'] }, slideSize: { type: 'string', enum: ['16:9', '4:3'] }, slides: { type: 'array', items: { type: 'object', properties: { layoutId: { type: 'string', enum: ARCHETYPE_IDS }, zones: { type: 'object' }, speakerNotes: { type: 'string' } }, required: ['layoutId'] } }, idempotencyKey: { type: 'string' } }, required: ['title', 'slides'], additionalProperties: false },
    zod: slideCreateOutlineSchema,
    execute: async (args: z.infer<typeof slideCreateOutlineSchema>, ctx): Promise<ToolResult> => {
      const key = cacheKey('slide_create_outline', args.idempotencyKey);
      const hit = cached(key);
      if (hit) return { ok: hit.receipt.status !== 'REJECTED', summary: hit.summary, data: hit.data };
      const deckId = `deck_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const draft = createDeckIR({ deckId, title: args.title, themeId: args.themeId || 'classic', density: args.density || 'comfortable', slideSize: args.slideSize || '16:9' });
      const partials: Array<Omit<EngineCommand, 'documentId' | 'expectedRevision' | 'commandId'>> = [];
      args.slides.forEach((slide) => {
        const layoutId = slide.layoutId.trim().toLowerCase().replace(/[\s-]+/g, '_');
        partials.push({ operation: OP.ADD_SLIDE, payload: { layoutId, zones: seedArchetypeZones(layoutId, normalizeZonesForCommand(slide.zones)), speakerNotes: slide.speakerNotes || '' }, source: 'ai' });
      });
      const res = runCommandsOnFresh({ kind: 'deck', ir: draft }, partials);
      if (!res.ok && res.rejected) {
        const mapped = receiptFromCommand(res.rejected);
        return { ok: false, summary: receiptSummary(mapped), error: 'rejected', data: { receipt: mapped } };
      }
      const finalIr = (res.state as { kind: 'deck'; ir: DeckIR }).ir;
      const opened = docgenSession.openDeck(finalIr);
      if (!opened) return { ok: false, summary: 'Could not open the new presentation.', error: 'open_failed' };
      const mapped = aggregateReceipts(res.receipts);
      const layout = solveDeck(opened);
      const diag = inspectDeckLayout(layout);
      const summary = `SUCCESS · Created deck "${opened.metadata.title}" with ${opened.slideOrder.length} slide(s) at revision ${opened.revision}. ${diag.ok ? 'Layout check passed.' : `${diag.overflowCount} slide(s) need content or repair.`} Use slide_create or slide_patch_zone to fill zones.`;
      const data = { kind: 'deck', deckId: opened.deckId, revision: opened.revision, slideIds: opened.slideOrder, receipt: mapped, diagnostics: diag.diagnostics.slice(0, 10) };
      ctx.onStep?.({ label: `Created deck "${opened.metadata.title}"`, status: 'done' });
      const out = { receipt: mapped, summary, data };
      remember(key, out);
      return { ok: true, summary, data };
    },
  },
  {
    name: 'slide_create',
    description: 'Add one slide to the open deck with an archetype layoutId and semantic zones. The engine solves text fit and returns diagnostics.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['slides'],
    docgenMode: 'deck',
    normalizeArgs: (a) => normalizeToolArgs('slide_create', a),
    parameters: { type: 'object', properties: { layoutId: { type: 'string', enum: ARCHETYPE_IDS }, zones: { type: 'object' }, speakerNotes: { type: 'string' }, position: { type: 'integer' }, idempotencyKey: { type: 'string' } }, required: ['layoutId'], additionalProperties: false },
    zod: slideCreateSchema,
    execute: async (args: z.infer<typeof slideCreateSchema>, ctx): Promise<ToolResult> => {
      if (!docgenSession.hasActive()) return { ok: false, summary: 'No deck is open. Call slide_create_outline first.', error: 'no_deck' };
      if (docgenSession.getKind() !== 'deck') return { ok: false, summary: 'The open item is a document, not a deck.', error: 'kind_mismatch' };
      const layoutId = args.layoutId.trim().toLowerCase().replace(/[\s-]+/g, '_');
      if (!getArchetype(layoutId)) return { ok: false, summary: `Unknown archetype "${args.layoutId}". Allowed: ${ARCHETYPE_IDS.join(', ')}.`, error: 'unknown_layout' };
      const receipt = docgenSession.dispatch({ operation: OP.ADD_SLIDE, payload: { layoutId, zones: seedArchetypeZones(layoutId, normalizeZonesForCommand(args.zones)), speakerNotes: args.speakerNotes || '', ...(args.position !== undefined ? { position: args.position } : {}) }, source: 'ai', commandId: args.idempotencyKey ? `slide_create:${args.idempotencyKey}` : undefined });
      if (!receipt) return { ok: false, summary: 'No deck is open.', error: 'no_deck' };
      const out = toolFromReceipt(receipt, 'Added slide.');
      let data: Record<string, unknown> = { receipt: out.receipt };
      if (receipt.status !== 'REJECTED' && receipt.createdIds.length) {
        const deck = docgenSession.getDeck();
        const slideId = receipt.createdIds[0]!;
        data = { ...data, slideId };
        if (deck) {
          const layout = solveDeck(deck);
          const solved = layout.slides.find((s) => s.slideId === slideId);
          const diags = solved ? solved.diagnostic.filter((d) => d.severity !== 'info' || d.code === 'FONT_REDUCED') : [];
          data.diagnostics = diags.map((d) => ({ code: d.code, zone: d.zone, severity: d.severity, message: d.message, suggestion: d.suggestion, ...(d.actualLines !== undefined ? { actualLines: d.actualLines } : {}), ...(d.maximumLines !== undefined ? { maximumLines: d.maximumLines } : {}) }));
          data.fitStatus = solved?.fitStatus || 'ok';
          if (solved && solved.overflow) {
            out.summary += ` Repairs needed: use slide_patch_zone or slide_split. ${diags.map((d) => `${d.code}${d.zone ? ` (${d.zone})` : ''}: ${d.suggestion || d.message}`).join('; ')}`;
          }
        }
      }
      ctx.onStep?.({ label: 'Added slide', status: receipt.status === 'REJECTED' ? 'error' : 'done' });
      return { ok: receipt.status !== 'REJECTED', summary: out.summary, data, ...(receipt.status === 'REJECTED' ? { error: 'rejected' } : {}) };
    },
  },
  {
    name: 'slide_patch_zone',
    description: 'Repair or fill one semantic zone on a slide by slideId and zoneId. Respects locked zones and manual overrides. Returns fresh layout diagnostics for that slide.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['slides'],
    docgenMode: 'deck',
    normalizeArgs: (a) => normalizeToolArgs('slide_patch_zone', a),
    parameters: { type: 'object', properties: { slideId: { type: 'string' }, zoneId: { type: 'string' }, contentType: { type: 'string' }, content: {}, force: { type: 'boolean' } }, required: ['slideId', 'zoneId', 'content'], additionalProperties: false },
    zod: slidePatchZoneSchema,
    execute: async (args: z.infer<typeof slidePatchZoneSchema>, ctx): Promise<ToolResult> => {
      if (!docgenSession.hasActive() || docgenSession.getKind() !== 'deck') return { ok: false, summary: 'No deck is open. Call slide_create_outline first.', error: 'no_deck' };
      const receipt = docgenSession.dispatch({ operation: OP.PATCH_ZONE, targetId: args.slideId, payload: { zoneId: args.zoneId, content: args.content, ...(args.contentType ? { contentType: args.contentType } : {}) }, source: 'ai', force: Boolean(args.force) });
      if (!receipt) return { ok: false, summary: 'No deck is open.', error: 'no_deck' };
      const out = toolFromReceipt(receipt, `Updated zone ${args.zoneId}.`);
      let data: Record<string, unknown> = { receipt: out.receipt, slideId: args.slideId, zoneId: args.zoneId };
      if (receipt.status !== 'REJECTED') {
        const deck = docgenSession.getDeck();
        if (deck) {
          const solved = solveDeck(deck).slides.find((s) => s.slideId === args.slideId);
          const diags = solved ? solved.diagnostic.filter((d) => d.severity !== 'info' || d.code === 'FONT_REDUCED') : [];
          data = { ...data, fitStatus: solved?.fitStatus || 'ok', diagnostics: diags.map((d) => ({ code: d.code, zone: d.zone, severity: d.severity, message: d.message, suggestion: d.suggestion, ...(d.actualLines !== undefined ? { actualLines: d.actualLines } : {}), ...(d.maximumLines !== undefined ? { maximumLines: d.maximumLines } : {}) })) };
          if (solved && solved.overflow) out.summary += ` Still overflowing: ${diags.map((d) => d.suggestion || d.message).join('; ')}`;
        }
      }
      ctx.onStep?.({ label: `Patched zone ${args.zoneId}`, status: receipt.status === 'REJECTED' ? 'error' : 'done' });
      return { ok: receipt.status !== 'REJECTED', summary: out.summary, data, ...(receipt.status === 'REJECTED' ? { error: 'rejected' } : {}) };
    },
  },
  {
    name: 'slide_split',
    description: 'Split an overloaded slide: creates a continuation slide directly after it with the supplied layoutId, zones and optional speaker notes. Never deletes content from the original automatically.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['slides'],
    docgenMode: 'deck',
    normalizeArgs: (a) => normalizeToolArgs('slide_split', a),
    parameters: { type: 'object', properties: { slideId: { type: 'string' }, layoutId: { type: 'string', enum: ARCHETYPE_IDS }, zones: { type: 'object' }, speakerNotes: { type: 'string' } }, required: ['slideId', 'zones'], additionalProperties: false },
    zod: slideSplitSchema,
    execute: async (args: z.infer<typeof slideSplitSchema>, ctx): Promise<ToolResult> => {
      if (!docgenSession.hasActive() || docgenSession.getKind() !== 'deck') return { ok: false, summary: 'No deck is open. Call slide_create_outline first.', error: 'no_deck' };
      const layoutId = args.layoutId ? args.layoutId.trim().toLowerCase().replace(/[\s-]+/g, '_') : undefined;
      if (layoutId && !getArchetype(layoutId)) return { ok: false, summary: `Unknown archetype "${args.layoutId}". Allowed: ${ARCHETYPE_IDS.join(', ')}.`, error: 'unknown_layout' };
      const receipt = docgenSession.dispatch({ operation: OP.SPLIT_SLIDE, targetId: args.slideId, payload: { ...(layoutId ? { layoutId } : {}), zones: normalizeZonesForCommand(args.zones) || {}, ...(args.speakerNotes ? { speakerNotes: args.speakerNotes } : {}) }, source: 'ai' });
      if (!receipt) return { ok: false, summary: 'No deck is open.', error: 'no_deck' };
      const out = toolFromReceipt(receipt, `Split slide ${args.slideId}.`);
      ctx.onStep?.({ label: `Split slide ${args.slideId}`, status: receipt.status === 'REJECTED' ? 'error' : 'done' });
      return { ok: receipt.status !== 'REJECTED', summary: out.summary, data: { receipt: out.receipt, newSlideId: receipt.createdIds[0] }, ...(receipt.status === 'REJECTED' ? { error: 'rejected' } : {}) };
    },
  },
  {
    name: 'slide_add_visual',
    description: 'Add a chart, diagram or image slot into a visual zone of a slide. The engine renders charts and diagrams deterministically.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['slides'],
    docgenMode: 'deck',
    normalizeArgs: (a) => normalizeToolArgs('slide_add_visual', a),
    parameters: { type: 'object', properties: { slideId: { type: 'string' }, zoneId: { type: 'string' }, kind: { type: 'string', enum: ['chart', 'diagram', 'image'] }, chart: { type: 'object' }, diagram: { type: 'object' }, image: { type: 'object' }, force: { type: 'boolean' } }, required: ['slideId', 'kind'], additionalProperties: false },
    zod: slideAddVisualSchema,
    execute: async (args: z.infer<typeof slideAddVisualSchema>, ctx): Promise<ToolResult> => {
      const deck = docgenSession.getDeck();
      if (!deck) return { ok: false, summary: 'No deck is open. Call slide_create_outline first.', error: 'no_deck' };
      const slide = deck.slidesById[args.slideId];
      if (!slide) return { ok: false, summary: `Slide "${args.slideId}" was not found.`, error: 'not_found' };
      const archetype = getArchetype(slide.layoutId);
      const type = args.kind === 'image' ? 'image' : args.kind;
      const zoneId = args.zoneId || archetype?.zones.find((z) => z.acceptedTypes.includes(type))?.id;
      if (!zoneId) return { ok: false, summary: `No ${type} zone exists on layout "${slide.layoutId}". Use a matching archetype (for example chart_left_insight_right, full_chart_focus, process_steps_h, timeline_vertical or split_image_full_bleed).`, error: 'no_zone' };
      const content = args.kind === 'chart' ? args.chart : args.kind === 'diagram' ? args.diagram : args.image;
      const receipt = docgenSession.dispatch({ operation: OP.PATCH_ZONE, targetId: slide.id, payload: { zoneId, contentType: type, content }, source: 'ai', force: Boolean(args.force) });
      if (!receipt) return { ok: false, summary: 'No deck is open.', error: 'no_deck' };
      const out = toolFromReceipt(receipt, `Added ${args.kind} to ${zoneId}.`);
      ctx.onStep?.({ label: `Added ${args.kind}`, status: receipt.status === 'REJECTED' ? 'error' : 'done' });
      return { ok: receipt.status !== 'REJECTED', summary: out.summary, data: { receipt: out.receipt, slideId: slide.id, zoneId }, ...(receipt.status === 'REJECTED' ? { error: 'rejected' } : {}) };
    },
  },
];

export const DOCGEN_TOOLS: ToolDef[] = [...sharedToolDefs, ...docToolDefs, ...slideToolDefs];

export const DOCGEN_TOOL_NAMES = DOCGEN_TOOLS.map((t) => t.name);

export function docgenModeForText(text: string): 'document' | 'deck' | null {
  const s = String(text || '').toLowerCase();
  if (/\b(presentation|slide\s*deck|slides?|deck|pitch\s*deck|keynote|powerpoint|ppt|pptx)\b/.test(s)) return 'deck';
  if (/\b(document|report|memo|proposal|white\s*paper|whitepaper|manual|guide|article|brief|outline|handbook|policy|specification)\b/.test(s)) return 'document';
  return null;
}

/** Exports a document or deck to a downloadable artifact (used by sidebar + agent). */
export function buildDocgenExportArtifact(format: 'html' | 'pdf' | 'docx' | 'pptx'): { ok: boolean; artifact?: ArtifactCard; error?: string; warnings?: Array<{ code: string; message: string }> } {
  const snap = docgenSession.getSnapshot();
  if (!snap.kind) return { ok: false, error: 'No document or deck is open.' };
  const safeBase = (name: string) => String(name || 'document').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').slice(0, 70).trim() || 'document';
  if (snap.kind === 'document' && snap.document) {
    const doc = snap.document;
    const layout = paginateDocument(doc);
    const base = safeBase(doc.metadata.title);
    if (format === 'html' || format === 'pdf') {
      const { renderDocumentPrintDocument } = requireRenderDoc();
      const html = renderDocumentPrintDocument(doc, layout, { showDiagnostics: true });
      return {
        ok: true,
        artifact: {
          id: `art_docgen_${Date.now().toString(36)}`, kind: 'document',
          title: `${doc.metadata.title}${format === 'pdf' ? ' (Print / PDF)' : ' (HTML)'}`,
          subtitle: format === 'pdf' ? 'Print-ready fixed pages · use Print → Save as PDF' : 'Fixed-page HTML preview',
          downloadName: format === 'pdf' ? `${base}.html` : `${base}.html`, mime: 'text/html;charset=utf-8', text: html,
        },
      };
    }
    if (format === 'docx') {
      const { compileDocumentDocx } = requireDocx();
      const res = compileDocumentDocx(doc);
      if (!res.ok || !res.bytes) return { ok: false, error: res.error || 'DOCX export failed.', warnings: res.warnings };
      return { ok: true, warnings: res.warnings, artifact: { id: `art_docgen_${Date.now().toString(36)}`, kind: 'document', title: `${doc.metadata.title} (DOCX)`, subtitle: 'Editable Word document · native headings, lists and tables', downloadName: res.name, mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', dataUrl: `data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,${toBase64(res.bytes)}` } };
    }
    return { ok: false, error: 'PDF compilation for documents is available as print-ready HTML. Choose HTML/print for exact visual parity.' };
  }
  const deck = snap.deck!;
  const layout = solveDeck(deck);
  const base = safeBase(deck.metadata.title);
  if (format === 'html' || format === 'pdf') {
    const { renderDeckPrintDocument } = requireSlideRender();
    const html = renderDeckPrintDocument(deck, layout);
    return { ok: true, artifact: { id: `art_docgen_${Date.now().toString(36)}`, kind: 'document', title: `${deck.metadata.title} (Print / PDF)`, subtitle: 'Fixed-canvas slides · use Print → Save as PDF', downloadName: `${base}.html`, mime: 'text/html;charset=utf-8', text: html } };
  }
  if (format === 'pptx') {
    const { compileDeckPptx } = requirePptx();
    const res = compileDeckPptx(deck, layout);
    if (!res.ok || !res.bytes) return { ok: false, error: res.error || 'PPTX export failed.', warnings: res.warnings };
    return { ok: true, warnings: res.warnings, artifact: { id: `art_docgen_${Date.now().toString(36)}`, kind: 'document', title: `${deck.metadata.title} (PPTX)`, subtitle: 'Editable PowerPoint deck · native text, shapes and charts', downloadName: res.name, mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', dataUrl: `data:application/vnd.openxmlformats-officedocument.presentationml.presentation;base64,${toBase64(res.bytes)}` } };
  }
  return { ok: false, error: 'Use html/pdf or pptx for decks.' };
}

function toBase64(bytes: Uint8Array): string {
  let out = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    out += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + step)) as number[]);
  }
  if (typeof btoa === 'function') return btoa(out);
  return (globalThis as any).Buffer.from(out, 'binary').toString('base64');
}

/* Lazy require is avoided in the browser bundle: imports are direct below. */
import { renderDocumentPrintDocument } from '../docgen/engines/document/render';
import { renderDeckPrintDocument } from '../docgen/engines/slides/render';
import { compileDocumentDocx } from '../docgen/exporters/docx';
import { compileDeckPptx } from '../docgen/exporters/pptx';
function requireRenderDoc() { return { renderDocumentPrintDocument }; }
function requireSlideRender() { return { renderDeckPrintDocument }; }
function requireDocx() { return { compileDocumentDocx }; }
function requirePptx() { return { compileDeckPptx }; }

export function docgenProgressSummary(snap: DocgenSnapshot): string {
  if (!snap.kind) return 'No document or deck open.';
  if (snap.kind === 'document' && snap.document) {
    const blocks = Object.keys(snap.document.blocksById).length;
    return `Document "${snap.document.metadata.title}" · ${snap.document.sectionOrder.length} section(s) · ${blocks} block(s) · revision ${snap.document.revision}`;
  }
  if (snap.deck) return `Deck "${snap.deck.metadata.title}" · ${snap.deck.slideOrder.length} slide(s) · revision ${snap.deck.revision}`;
  return 'No document or deck open.';
}

export { renderDocumentHtml, renderDeckHtml, currentDocgenAuth };
