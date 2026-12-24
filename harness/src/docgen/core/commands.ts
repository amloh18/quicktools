/* Immutable command bus for document and deck IRs.
   Every command carries an expected revision; stale or locked writes are rejected atomically. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  documentBlockSchema, tableSpecSchema, mediaSlotSchema, chartSpecSchema, diagramSpecSchema, mediaAssetSchema,
  type DocumentIR, type DeckIR, type DocumentBlock, type Slide, type MediaAsset, nowIso,
} from './ir';
import { createIdAllocator, type IdAllocator } from './ids';
import { EngineHistory } from './history';
import { DOCUMENT_THEMES } from '../design/theme';

export type ReceiptStatus = 'SUCCESS' | 'WARNING' | 'REJECTED';

export interface CommandIssue {
  code: string;
  targetId?: string;
  hint: string;
}

export interface CommandReceipt {
  status: ReceiptStatus;
  revision: number;
  commandId: string;
  operation: string;
  createdIds: string[];
  updatedIds: string[];
  issues: CommandIssue[];
  error?: string;
}

export interface EngineCommand {
  commandId: string;
  documentId: string;
  expectedRevision: number;
  operation: string;
  targetId?: string;
  payload?: Record<string, unknown>;
  source?: 'ai' | 'user';
  force?: boolean;
}

export const OP = {
  ADD_SECTION: 'OP_ADD_SECTION',
  ADD_BLOCK: 'OP_ADD_BLOCK',
  PATCH_BLOCK: 'OP_PATCH_BLOCK',
  DELETE_BLOCK: 'OP_DELETE_BLOCK',
  MOVE_BLOCK: 'OP_MOVE_BLOCK',
  SET_THEME: 'OP_SET_THEME',
  SET_DENSITY: 'OP_SET_DENSITY',
  SET_PAGE_SETUP: 'OP_SET_PAGE_SETUP',
  LOCK_BLOCK: 'OP_LOCK_BLOCK',
  SET_BLOCK_OVERRIDE: 'OP_SET_BLOCK_OVERRIDE',
  RESET_BLOCK_OVERRIDE: 'OP_RESET_BLOCK_OVERRIDE',
  SET_META: 'OP_SET_META',
  ADD_ASSET: 'OP_ADD_ASSET',
  ADD_SLIDE: 'OP_ADD_SLIDE',
  PATCH_ZONE: 'OP_PATCH_ZONE',
  DELETE_SLIDE: 'OP_DELETE_SLIDE',
  REORDER_SLIDES: 'OP_REORDER_SLIDES',
  SPLIT_SLIDE: 'OP_SPLIT_SLIDE',
  SET_SLIDE_NOTES: 'OP_SET_SLIDE_NOTES',
  SET_SLIDE_LAYOUT: 'OP_SET_SLIDE_LAYOUT',
  LOCK_ZONE: 'OP_LOCK_ZONE',
  SET_ZONE_OVERRIDE: 'OP_SET_ZONE_OVERRIDE',
  RESET_SLIDE_OVERRIDE: 'OP_RESET_SLIDE_OVERRIDE',
} as const;

export type EngineState = { kind: 'document'; ir: DocumentIR } | { kind: 'deck'; ir: DeckIR };

const BLOCK_TYPES = ['heading', 'paragraph', 'bullets', 'numbers', 'quote', 'divider', 'callout', 'table', 'image', 'chart', 'diagram'] as const;
const PATCHABLE_BLOCK_FIELDS = ['text', 'level', 'items', 'tone', 'table', 'media', 'chart', 'diagram'] as const;
const DENSITIES = ['compact', 'comfortable', 'spacious'] as const;
const PAGE_PRESETS = ['A4', 'Letter', 'Legal'] as const;

function rejected(revision: number, command: EngineCommand, code: string, hint: string, targetId?: string): { state: null; receipt: CommandReceipt } {
  return {
    state: null,
    receipt: {
      status: 'REJECTED', revision, commandId: command.commandId, operation: command.operation,
      createdIds: [], updatedIds: [], issues: [{ code, targetId: targetId || command.targetId, hint }], error: hint,
    },
  };
}

function ok(revision: number, command: EngineCommand, extra: Partial<CommandReceipt> = {}): CommandReceipt {
  return {
    status: extra.issues && extra.issues.length ? 'WARNING' : 'SUCCESS',
    revision, commandId: command.commandId, operation: command.operation,
    createdIds: extra.createdIds || [], updatedIds: extra.updatedIds || [], issues: extra.issues || [],
  };
}

function rejectUnknown(payload: Record<string, unknown>, allowed: string[]): string | null {
  for (const key of Object.keys(payload)) {
    if (!allowed.includes(key)) return `Unknown field "${key}". Allowed fields: ${allowed.join(', ')}.`;
  }
  return null;
}

function isDeliveredState(state: EngineState, id: string): boolean {
  return state.kind === 'document' ? state.ir.documentId === id : state.ir.deckId === id;
}

function allocateIds(state: EngineState): IdAllocator {
  if (state.kind === 'document') {
    return createIdAllocator(state.ir.documentId, [
      ...Object.keys(state.ir.blocksById), ...Object.keys(state.ir.sectionsById), ...Object.keys(state.ir.assetsById),
    ]);
  }
  return createIdAllocator(state.ir.deckId, [
    ...Object.keys(state.ir.slidesById), ...Object.keys(state.ir.assetsById),
  ]);
}

function blockAllowedFields(type: BlockType): string[] {
  switch (type) {
    case 'heading': return ['text', 'level'];
    case 'paragraph': return ['text'];
    case 'bullets': case 'numbers': return ['items'];
    case 'quote': return ['text'];
    case 'divider': return [];
    case 'callout': return ['text', 'tone'];
    case 'table': return ['table'];
    case 'image': return ['media'];
    case 'chart': return ['chart'];
    case 'diagram': return ['diagram'];
  }
}
type BlockType = (typeof BLOCK_TYPES)[number];

function validateBlockContent(type: BlockType, content: Record<string, unknown>): string | null {
  const unknown = rejectUnknown(content, blockAllowedFields(type));
  if (unknown) return unknown;
  if (type === 'heading') {
    if (typeof content.text !== 'string' || !content.text.trim()) return 'A heading needs non-empty "text".';
    if (content.level !== undefined && ![1, 2, 3].includes(content.level as number)) return '"level" must be 1, 2 or 3.';
  }
  if ((type === 'paragraph' || type === 'quote') && typeof content.text !== 'string') return `"${type}" needs "text".`;
  if (type === 'callout') {
    if (typeof content.text !== 'string' || !content.text.trim()) return 'A callout needs non-empty "text".';
    if (content.tone !== undefined && !['info', 'warn', 'success'].includes(String(content.tone))) return '"tone" must be info, warn or success.';
  }
  if (type === 'bullets' || type === 'numbers') {
    if (!Array.isArray(content.items) || !content.items.length || content.items.some((x) => typeof x !== 'string')) return `"${type}" needs a non-empty "items" array of strings.`;
  }
  if (type === 'table') {
    const t = tableSpecSchema.safeParse(content.table);
    if (!t.success) return `Invalid table: ${t.error.issues[0]?.message || 'bad table'}.`;
    if (t.data.rows.some((r: string[]) => r.length !== t.data.headers.length)) return 'Every table row must have the same number of cells as "headers".';
  }
  if (type === 'image') {
    const m = mediaSlotSchema.safeParse(content.media);
    if (!m.success) return `Invalid media slot: ${m.error.issues[0]?.message || 'bad media'}. Use aspectRatio and fit (cover/contain).`;
  }
  if (type === 'chart') {
    const c = chartSpecSchema.safeParse(content.chart);
    if (!c.success) return `Invalid chart: ${c.error.issues[0]?.message || 'bad chart'}.`;
    for (const s of c.data.series) {
      if (s.values.length !== c.data.labels.length) return `Chart series "${s.name}" has ${s.values.length} values for ${c.data.labels.length} labels. They must match.`;
    }
    if (c.data.type === 'pie' || c.data.type === 'donut') {
      if (c.data.series.length > 1) return 'Pie and donut charts accept one series.';
      if (c.data.series[0]!.values.some((v) => v < 0)) return 'Pie and donut values must be zero or positive.';
    }
  }
  if (type === 'diagram') {
    const d = diagramSpecSchema.safeParse(content.diagram);
    if (!d.success) return `Invalid diagram: ${d.error.issues[0]?.message || 'bad diagram'}.`;
  }
  return null;
}

function findBlockLocation(ir: DocumentIR, blockId: string): { sectionId: string; index: number } | null {
  for (const sid of ir.sectionOrder) {
    const sec = ir.sectionsById[sid];
    if (!sec) continue;
    const index = sec.blockOrder.indexOf(blockId);
    if (index >= 0) return { sectionId: sid, index };
  }
  return null;
}

function uniqueBlockId(allocator: IdAllocator, preferred?: string): string {
  if (preferred && allocator.reserve(preferred)) return preferred;
  return allocator.next('blk');
}

function addBlockToDoc(ir: DocumentIR, allocator: IdAllocator, payload: Record<string, unknown>): { ir: DocumentIR; block: DocumentBlock } | { error: string } {
  return addBlockInternal(ir, allocator, payload);
}

function addBlockInternal(ir: DocumentIR, allocator: IdAllocator, payload: Record<string, unknown>): { ir: DocumentIR; block: DocumentBlock } | { error: string } {
  const type = String(payload.type || '') as BlockType;
  if (!BLOCK_TYPES.includes(type)) return { error: `Unknown block type "${payload.type}". Allowed: ${BLOCK_TYPES.join(', ')}.` };
  const allowed = ['sectionId', 'type', 'afterId', 'index', 'id', ...blockAllowedFields(type)];
  const unknown = rejectUnknown(payload, allowed);
  if (unknown) return { error: unknown };
  const content: Record<string, unknown> = {};
  for (const key of blockAllowedFields(type)) {
    if (payload[key] !== undefined) content[key] = payload[key];
  }
  const check = validateBlockContent(type, content);
  if (check) return { error: check };
  let sectionId = typeof payload.sectionId === 'string' ? payload.sectionId : '';
  const sectionsById = { ...ir.sectionsById };
  const sectionOrder = ir.sectionOrder.slice();
  if (sectionId) {
    if (!sectionsById[sectionId]) return { error: `Unknown section "${sectionId}".` };
  } else if (sectionOrder.length) {
    sectionId = sectionOrder[0]!;
  } else {
    sectionId = allocator.next('sec');
    sectionsById[sectionId] = { id: sectionId, heading: 'Document', blockOrder: [] };
    sectionOrder.push(sectionId);
  }
  const id = uniqueBlockId(allocator, typeof payload.id === 'string' ? payload.id : undefined);
  const block = { ...content, id, sectionId, type } as DocumentBlock;
  const checked = documentBlockSchema.safeParse(block);
  if (!checked.success) return { error: checked.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
  const sec = { ...sectionsById[sectionId]!, blockOrder: sectionsById[sectionId]!.blockOrder.slice() };
  if (payload.afterId && typeof payload.afterId === 'string') {
    const loc = findBlockLocation({ ...ir, sectionsById }, payload.afterId);
    if (loc) {
      const targetSec = { ...sectionsById[loc.sectionId]!, blockOrder: sectionsById[loc.sectionId]!.blockOrder.slice() };
      targetSec.blockOrder.splice(loc.index + 1, 0, id);
      sectionsById[loc.sectionId] = targetSec;
      sec.blockOrder = sec.blockOrder.filter((x) => x !== id);
    } else {
      sec.blockOrder.push(id);
    }
  } else if (typeof payload.index === 'number' && Number.isInteger(payload.index)) {
    const idx = Math.max(0, Math.min(sec.blockOrder.length, payload.index));
    sec.blockOrder.splice(idx, 0, id);
  } else {
    sec.blockOrder.push(id);
  }
  sectionsById[sectionId] = sec;
  return {
    ir: { ...ir, sectionOrder, sectionsById, blocksById: { ...ir.blocksById, [id]: checked.data as DocumentBlock } },
    block: checked.data as DocumentBlock,
  };
}

function applyDocumentCommand(ir: DocumentIR, command: EngineCommand, allocator: IdAllocator): { ir: DocumentIR; createdIds?: string[]; updatedIds?: string[]; issues?: CommandIssue[] } | { error: string; code?: string; targetId?: string } {
  const payload = command.payload || {};
  const next: DocumentIR = { ...ir, sectionsById: { ...ir.sectionsById }, blocksById: { ...ir.blocksById }, assetsById: { ...ir.assetsById } };

  switch (command.operation) {
    case OP.ADD_SECTION: {
      const unknown = rejectUnknown(payload, ['heading', 'id', 'position']);
      if (unknown) return { error: unknown };
      const heading = String(payload.heading || '').trim();
      if (!heading) return { error: 'A section needs a non-empty "heading".' };
      const id = typeof payload.id === 'string' && allocator.reserve(payload.id) ? payload.id : allocator.next('sec');
      next.sectionsById[id] = { id, heading: heading.slice(0, 300), blockOrder: [] };
      const pos = typeof payload.position === 'number' ? Math.max(0, Math.min(next.sectionOrder.length, Math.floor(payload.position))) : next.sectionOrder.length;
      next.sectionOrder.splice(pos, 0, id);
      return { ir: next, createdIds: [id] };
    }
    case OP.ADD_BLOCK: {
      const res = addBlockInternal(next, allocator, payload);
      if ('error' in res) return { error: res.error };
      return { ir: res.ir, createdIds: [res.block.id], updatedIds: res.block.sectionId !== (ir.sectionOrder[0] || '') ? [res.block.sectionId] : [] };
    }
    case OP.PATCH_BLOCK: {
      const id = command.targetId || '';
      const block = next.blocksById[id];
      if (!block) return { error: `Block "${id}" was not found.`, code: 'NOT_FOUND' };
      const patch = payload;
      const unknown = rejectUnknown(patch, [...PATCHABLE_BLOCK_FIELDS]);
      if (unknown) return { error: unknown };
      if (Object.keys(patch).length === 0) return { error: 'Provide at least one block field to patch.' };
      if (block.locked && !command.force) {
        return { error: `Block "${id}" is locked. Ask the user to unlock it.`, code: 'LOCKED', targetId: id };
      }
      if (command.source !== 'user' && !command.force) {
        const lockedFields = block.lockedFields || [];
        for (const key of Object.keys(patch)) {
          if (lockedFields.includes(key)) return { error: `Field "${key}" on block "${id}" is locked by the user.`, code: 'LOCKED_FIELD', targetId: id };
        }
        if (block.manualOverride) return { error: `Block "${id}" has a manual user override. Ask to reset it before AI edits.`, code: 'MANUAL_OVERRIDE', targetId: id };
      }
      const content: Record<string, unknown> = {};
      for (const key of PATCHABLE_BLOCK_FIELDS) {
        if (patch[key] !== undefined) content[key] = patch[key];
      }
      const check = validateBlockContent(block.type, { ...pickContent(block), ...content });
      if (check) return { error: check };
      const merged = documentBlockSchema.safeParse({ ...block, ...content });
      if (!merged.success) return { error: merged.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
      next.blocksById[id] = merged.data as DocumentBlock;
      return { ir: next, updatedIds: [id] };
    }
    case OP.DELETE_BLOCK: {
      const id = command.targetId || '';
      const block = next.blocksById[id];
      if (!block) return { error: `Block "${id}" was not found.`, code: 'NOT_FOUND' };
      if (block.locked && !command.force) return { error: `Block "${id}" is locked and cannot be deleted.`, code: 'LOCKED', targetId: id };
      const loc = findBlockLocation(next, id);
      if (loc) {
        const sec = next.sectionsById[loc.sectionId]!;
        next.sectionsById[loc.sectionId] = { ...sec, blockOrder: sec.blockOrder.filter((x) => x !== id) };
      }
      delete next.blocksById[id];
      return { ir: next, updatedIds: [id] };
    }
    case OP.MOVE_BLOCK: {
      const id = command.targetId || '';
      if (!next.blocksById[id]) return { error: `Block "${id}" was not found.`, code: 'NOT_FOUND' };
      const unknown = rejectUnknown(payload, ['sectionId', 'index']);
      if (unknown) return { error: unknown };
      const loc = findBlockLocation(next, id);
      if (!loc) return { error: 'Could not locate the block.' };
      const destSection = typeof payload.sectionId === 'string' ? payload.sectionId : loc.sectionId;
      if (!next.sectionsById[destSection]) return { error: `Unknown section "${destSection}".` };
      if (loc.sectionId === destSection) {
        const sec = next.sectionsById[loc.sectionId]!;
        const order = sec.blockOrder.filter((x) => x !== id);
        const idx = typeof payload.index === 'number' ? Math.max(0, Math.min(order.length, Math.floor(payload.index))) : order.length;
        order.splice(idx, 0, id);
        next.sectionsById[loc.sectionId] = { ...sec, blockOrder: order };
      } else {
        const from = next.sectionsById[loc.sectionId]!;
        next.sectionsById[loc.sectionId] = { ...from, blockOrder: from.blockOrder.filter((x) => x !== id) };
        const to = next.sectionsById[destSection]!;
        const order = to.blockOrder.slice();
        const idx = typeof payload.index === 'number' ? Math.max(0, Math.min(order.length, Math.floor(payload.index))) : order.length;
        order.splice(idx, 0, id);
        next.sectionsById[destSection] = { ...to, blockOrder: order };
        next.blocksById[id] = { ...next.blocksById[id]!, sectionId: destSection };
      }
      return { ir: next, updatedIds: [id] };
    }
    case OP.SET_THEME: {
      const unknown = rejectUnknown(payload, ['themeId']);
      if (unknown) return { error: unknown };
      const themeId = String(payload.themeId || '');
      if (!(themeId in DOCUMENT_THEMES)) return { error: `Unknown theme "${themeId}". Allowed: ${Object.keys(DOCUMENT_THEMES).join(', ')}.` };
      next.themeId = themeId;
      return { ir: next, issues: [{ code: 'THEME_CHANGED', hint: 'Re-inspect layout after a theme change.' }] };
    }
    case OP.SET_DENSITY: {
      const unknown = rejectUnknown(payload, ['density']);
      if (unknown) return { error: unknown };
      if (!DENSITIES.includes(payload.density as any)) return { error: 'Density must be compact, comfortable or spacious.' };
      next.density = payload.density as DocumentIR['density'];
      return { ir: next };
    }
    case OP.SET_PAGE_SETUP: {
      const unknown = rejectUnknown(payload, ['preset', 'orientation', 'margins', 'columns']);
      if (unknown) return { error: unknown };
      const ps = { ...next.pageSetup, margins: { ...next.pageSetup.margins } };
      if (payload.preset !== undefined) {
        if (!PAGE_PRESETS.includes(payload.preset as any)) return { error: 'Page preset must be A4, Letter or Legal.' };
        ps.preset = payload.preset as any;
      }
      if (payload.orientation !== undefined) {
        if (payload.orientation !== 'portrait' && payload.orientation !== 'landscape') return { error: 'Orientation must be portrait or landscape.' };
        ps.orientation = payload.orientation;
      }
      if (payload.columns !== undefined) {
        if (payload.columns !== 1 && payload.columns !== 2) return { error: 'Columns must be 1 or 2.' };
        ps.columns = payload.columns;
      }
      if (payload.margins !== undefined) {
        if (typeof payload.margins !== 'object' || Array.isArray(payload.margins) || payload.margins === null) return { error: 'Margins must be an object with top/right/bottom/left in points.' };
        const m = payload.margins as Record<string, unknown>;
        const unknownMargin = rejectUnknown(m, ['top', 'right', 'bottom', 'left']);
        if (unknownMargin) return { error: unknownMargin };
        for (const side of ['top', 'right', 'bottom', 'left'] as const) {
          if (m[side] === undefined) continue;
          const v = Number(m[side]);
          if (!Number.isFinite(v) || v < 0 || v > 144) return { error: `Margin "${side}" must be between 0 and 144 points.` };
          ps.margins[side] = v;
        }
      }
      next.pageSetup = ps;
      return { ir: next, issues: [{ code: 'PAGE_SETUP_CHANGED', hint: 'Re-inspect layout after page setup changes.' }] };
    }
    case OP.LOCK_BLOCK: {
      const id = command.targetId || '';
      const block = next.blocksById[id];
      if (!block) return { error: `Block "${id}" was not found.`, code: 'NOT_FOUND' };
      const unknown = rejectUnknown(payload, ['locked', 'fields']);
      if (unknown) return { error: unknown };
      const fields = Array.isArray(payload.fields) ? payload.fields.map(String) : undefined;
      next.blocksById[id] = {
        ...block,
        ...(payload.locked !== undefined ? { locked: Boolean(payload.locked) } : {}),
        ...(fields ? { lockedFields: fields.filter((f) => (PATCHABLE_BLOCK_FIELDS as readonly string[]).includes(f)) } : {}),
      };
      return { ir: next, updatedIds: [id] };
    }
    case OP.SET_BLOCK_OVERRIDE: {
      const id = command.targetId || '';
      const block = next.blocksById[id];
      if (!block) return { error: `Block "${id}" was not found.`, code: 'NOT_FOUND' };
      const unknown = rejectUnknown(payload, ['manualOverride']);
      if (unknown) return { error: unknown };
      next.blocksById[id] = { ...block, manualOverride: payload.manualOverride === undefined ? true : Boolean(payload.manualOverride) };
      return { ir: next, updatedIds: [id] };
    }
    case OP.RESET_BLOCK_OVERRIDE: {
      const id = command.targetId || '';
      const block = next.blocksById[id];
      if (!block) return { error: `Block "${id}" was not found.`, code: 'NOT_FOUND' };
      if (command.source === 'ai' && !command.force) return { error: 'Only the user can reset a manual override.', code: 'LOCKED', targetId: id };
      const { lockedFields: _lf, manualOverride: _mo, ...rest } = block;
      void _lf; void _mo;
      next.blocksById[id] = rest;
      return { ir: next, updatedIds: [id] };
    }
    case OP.SET_META: {
      const unknown = rejectUnknown(payload, ['title', 'headerText', 'footerText', 'tocEnabled']);
      if (unknown) return { error: unknown };
      if (payload.title !== undefined) next.metadata = { ...next.metadata, title: String(payload.title).slice(0, 300) || next.metadata.title };
      if (payload.headerText !== undefined) next.headerText = String(payload.headerText).slice(0, 300);
      if (payload.footerText !== undefined) next.footerText = String(payload.footerText).slice(0, 300);
      if (payload.tocEnabled !== undefined) next.tocEnabled = Boolean(payload.tocEnabled);
      return { ir: next };
    }
    case OP.ADD_ASSET: {
      const unknown = rejectUnknown(payload, ['id', 'name', 'mime', 'width', 'height', 'dataUrl', 'alt']);
      if (unknown) return { error: unknown };
      const id = typeof payload.id === 'string' && allocator.reserve(payload.id) ? payload.id : allocator.next('asset');
      const width = Number(payload.width);
      const height = Number(payload.height);
      const asset: MediaAsset = mediaAssetSchema.parse({
        id, name: String(payload.name || 'image'),
        mime: String(payload.mime || 'image/png'), width, height, aspectRatio: width / height,
        ...(typeof payload.dataUrl === 'string' ? { dataUrl: payload.dataUrl } : {}),
        ...(typeof payload.alt === 'string' ? { alt: payload.alt } : {}),
      });
      next.assetsById[id] = asset;
      return { ir: next, createdIds: [id] };
    }
    default:
      return { error: `Operation "${command.operation}" is not valid for a document.` };
  }
}

function pickContent(block: DocumentBlock): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of PATCHABLE_BLOCK_FIELDS) {
    if ((block as any)[key] !== undefined) out[key] = (block as any)[key];
  }
  return out;
}

function addSlideInternal(ir: DeckIR, allocator: IdAllocator, payload: Record<string, unknown>, afterSlideId?: string): { ir: DeckIR; slide: Slide } | { error: string } {
  const unknown = rejectUnknown(payload, ['layoutId', 'zones', 'speakerNotes', 'position', 'id']);
  if (unknown) return { error: unknown };
  const layoutId = String(payload.layoutId || '').trim();
  if (!layoutId) return { error: 'A slide needs a "layoutId" (archetype).' };
  const id = typeof payload.id === 'string' && allocator.reserve(payload.id) ? payload.id : allocator.next('slide');
  const zonesIn = (payload.zones && typeof payload.zones === 'object' && !Array.isArray(payload.zones)) ? payload.zones as Record<string, any> : {};
  const zones: Slide['zones'] = {};
  for (const [zoneId, z] of Object.entries(zonesIn)) {
    if (!z || typeof z !== 'object' || Array.isArray(z)) return { error: `Zone "${zoneId}" must be an object with contentType and content.` };
    const zUnknown = rejectUnknown(z, ['contentType', 'content', 'locked', 'manualOverride', 'geometry']);
    if (zUnknown) return { error: zUnknown };
    zones[zoneId] = {
      contentType: String(z.contentType || 'text'),
      content: z.content,
      ...(z.locked ? { locked: true } : {}),
      ...(z.manualOverride ? { manualOverride: true } : {}),
      ...(z.geometry ? { geometry: z.geometry } : {}),
    };
  }
  const slide: Slide = { id, layoutId: layoutId.slice(0, 80), zones, speakerNotes: String(payload.speakerNotes || '').slice(0, 20000) };
  const slidesById = { ...ir.slidesById, [id]: slide };
  const slideOrder = ir.slideOrder.slice();
  if (afterSlideId) {
    const at = slideOrder.indexOf(afterSlideId);
    if (at >= 0) slideOrder.splice(at + 1, 0, id);
    else slideOrder.push(id);
  } else if (typeof payload.position === 'number' && Number.isInteger(payload.position)) {
    slideOrder.splice(Math.max(0, Math.min(slideOrder.length, payload.position)), 0, id);
  } else {
    slideOrder.push(id);
  }
  return { ir: { ...ir, slideOrder, slidesById }, slide };
}

function applyDeckCommand(ir: DeckIR, command: EngineCommand, allocator: IdAllocator): { ir: DeckIR; createdIds?: string[]; updatedIds?: string[]; issues?: CommandIssue[] } | { error: string; code?: string; targetId?: string } {
  const payload = command.payload || {};
  const next: DeckIR = { ...ir, slidesById: { ...ir.slidesById }, assetsById: { ...ir.assetsById } };

  switch (command.operation) {
    case OP.ADD_SLIDE: {
      const res = addSlideInternal(next, allocator, payload);
      if ('error' in res) return { error: res.error };
      return { ir: res.ir, createdIds: [res.slide.id] };
    }
    case OP.PATCH_ZONE: {
      const slide = next.slidesById[command.targetId || ''];
      if (!slide) return { error: `Slide "${command.targetId}" was not found.`, code: 'NOT_FOUND' };
      const unknown = rejectUnknown(payload, ['zoneId', 'content', 'contentType']);
      if (unknown) return { error: unknown };
      const zoneId = String(payload.zoneId || '');
      const zone = slide.zones[zoneId];
      if (!zone) return { error: `Zone "${zoneId}" does not exist on slide "${slide.id}".`, code: 'NOT_FOUND', targetId: slide.id };
      if (slide.locked || zone.locked) {
        if (!command.force) return { error: `Zone "${zoneId}" is locked by the user.`, code: 'LOCKED', targetId: slide.id };
      }
      if (command.source !== 'user' && !command.force && zone.manualOverride) {
        return { error: `Zone "${zoneId}" has a manual user override. Ask to reset the slide layout first.`, code: 'MANUAL_OVERRIDE', targetId: slide.id };
      }
      if (payload.content === undefined) return { error: 'Provide "content" for the zone.' };
      const updated: Slide = {
        ...slide,
        zones: { ...slide.zones, [zoneId]: { ...zone, ...(payload.contentType !== undefined ? { contentType: String(payload.contentType) } : {}), content: payload.content } },
      };
      next.slidesById[slide.id] = updated;
      return { ir: next, updatedIds: [slide.id] };
    }
    case OP.DELETE_SLIDE: {
      const id = command.targetId || '';
      const slide = next.slidesById[id];
      if (!slide) return { error: `Slide "${id}" was not found.`, code: 'NOT_FOUND' };
      if (slide.locked && !command.force) return { error: `Slide "${id}" is locked and cannot be deleted.`, code: 'LOCKED', targetId: id };
      delete next.slidesById[id];
      next.slideOrder = next.slideOrder.filter((x) => x !== id);
      return { ir: next, updatedIds: [id] };
    }
    case OP.REORDER_SLIDES: {
      const unknown = rejectUnknown(payload, ['order']);
      if (unknown) return { error: unknown };
      const order = payload.order;
      if (!Array.isArray(order) || order.length !== next.slideOrder.length) return { error: 'Provide "order" with every slide id exactly once.' };
      const set = new Set(order.map(String));
      if (set.size !== next.slideOrder.length || next.slideOrder.some((id) => !set.has(id))) return { error: 'Provide "order" with every slide id exactly once.' };
      next.slideOrder = order.map(String);
      return { ir: next };
    }
    case OP.SPLIT_SLIDE: {
      const id = command.targetId || '';
      const slide = next.slidesById[id];
      if (!slide) return { error: `Slide "${id}" was not found.`, code: 'NOT_FOUND' };
      if (slide.locked && !command.force) return { error: `Slide "${id}" is locked and cannot be split.`, code: 'LOCKED', targetId: id };
      const unknown = rejectUnknown(payload, ['layoutId', 'zones', 'speakerNotes']);
      if (unknown) return { error: unknown };
      const res = addSlideInternal(next, allocator, {
        layoutId: String(payload.layoutId || slide.layoutId),
        zones: payload.zones || {},
        speakerNotes: payload.speakerNotes || '',
      }, id);
      if ('error' in res) return { error: res.error };
      return { ir: res.ir, createdIds: [res.slide.id] };
    }
    case OP.SET_SLIDE_NOTES: {
      const slide = next.slidesById[command.targetId || ''];
      if (!slide) return { error: `Slide "${command.targetId}" was not found.`, code: 'NOT_FOUND' };
      const unknown = rejectUnknown(payload, ['notes', 'speakerNotes']);
      if (unknown) return { error: unknown };
      const notes = payload.notes ?? payload.speakerNotes;
      if (typeof notes !== 'string') return { error: 'Provide "notes" as text.' };
      next.slidesById[slide.id] = { ...slide, speakerNotes: notes.slice(0, 20000) };
      return { ir: next, updatedIds: [slide.id] };
    }
    case OP.SET_SLIDE_LAYOUT: {
      const slide = next.slidesById[command.targetId || ''];
      if (!slide) return { error: `Slide "${command.targetId}" was not found.`, code: 'NOT_FOUND' };
      const unknown = rejectUnknown(payload, ['layoutId']);
      if (unknown) return { error: unknown };
      const layoutId = String(payload.layoutId || '').trim();
      if (!layoutId) return { error: 'Provide "layoutId".' };
      if (slide.locked && !command.force) return { error: `Slide "${slide.id}" is locked.`, code: 'LOCKED' };
      next.slidesById[slide.id] = { ...slide, layoutId };
      return { ir: next, issues: [{ code: 'LAYOUT_CHANGED', targetId: slide.id, hint: 'Re-inspect this slide for overflow.' }] };
    }
    case OP.LOCK_ZONE: {
      const slide = next.slidesById[command.targetId || ''];
      if (!slide) return { error: `Slide "${command.targetId}" was not found.`, code: 'NOT_FOUND' };
      const unknown = rejectUnknown(payload, ['zoneId', 'locked']);
      if (unknown) return { error: unknown };
      const zoneId = String(payload.zoneId || '');
      const zone = slide.zones[zoneId];
      if (!zone) return { error: `Zone "${zoneId}" does not exist on slide "${slide.id}".`, code: 'NOT_FOUND' };
      next.slidesById[slide.id] = { ...slide, zones: { ...slide.zones, [zoneId]: { ...zone, locked: Boolean(payload.locked) } } };
      return { ir: next, updatedIds: [slide.id] };
    }
    case OP.SET_ZONE_OVERRIDE: {
      const slide = next.slidesById[command.targetId || ''];
      if (!slide) return { error: `Slide "${command.targetId}" was not found.`, code: 'NOT_FOUND' };
      const unknown = rejectUnknown(payload, ['zoneId', 'geometry']);
      if (unknown) return { error: unknown };
      const zoneId = String(payload.zoneId || '');
      const zone = slide.zones[zoneId];
      if (!zone) return { error: `Zone "${zoneId}" does not exist on slide "${slide.id}".`, code: 'NOT_FOUND' };
      const g = payload.geometry as Record<string, unknown> | undefined;
      if (!g || !['x', 'y', 'w', 'h'].every((k) => typeof g[k] === 'number' && Number.isFinite(g[k] as number))) return { error: 'Provide "geometry" with numeric x, y, w, h.' };
      const geometry = { x: Math.max(0, Math.min(1280, g.x as number)), y: Math.max(0, Math.min(720, g.y as number)), w: Math.max(1, Math.min(1280, g.w as number)), h: Math.max(1, Math.min(720, g.h as number)) };
      next.slidesById[slide.id] = { ...slide, zones: { ...slide.zones, [zoneId]: { ...zone, manualOverride: true, geometry } } };
      return { ir: next, updatedIds: [slide.id], issues: [{ code: 'MANUAL_OVERRIDE', targetId: slide.id, hint: 'Zone geometry is user-owned until reset.' }] };
    }
    case OP.RESET_SLIDE_OVERRIDE: {
      const slide = next.slidesById[command.targetId || ''];
      if (!slide) return { error: `Slide "${command.targetId}" was not found.`, code: 'NOT_FOUND' };
      const unknown = rejectUnknown(payload, ['zoneId']);
      if (unknown) return { error: unknown };
      if (command.source === 'ai' && !command.force) return { error: 'Only the user can reset a slide override.', code: 'LOCKED' };
      const zoneId = typeof payload.zoneId === 'string' ? payload.zoneId : '';
      const zones = { ...slide.zones };
      const strip = (z: Slide['zones'][string]) => { const { geometry: _g, manualOverride: _m, ...rest } = z; void _g; void _m; return rest; };
      if (zoneId) {
        if (!zones[zoneId]) return { error: `Zone "${zoneId}" does not exist.`, code: 'NOT_FOUND' };
        zones[zoneId] = strip(zones[zoneId]!);
      } else {
        for (const zid of Object.keys(zones)) zones[zid] = strip(zones[zid]!);
      }
      next.slidesById[slide.id] = { ...slide, zones };
      return { ir: next, updatedIds: [slide.id] };
    }
    case OP.SET_THEME: {
      const unknown = rejectUnknown(payload, ['themeId']);
      if (unknown) return { error: unknown };
      const themeId = String(payload.themeId || '');
      if (!(themeId in DOCUMENT_THEMES)) return { error: `Unknown theme "${themeId}". Allowed: ${Object.keys(DOCUMENT_THEMES).join(', ')}.` };
      next.themeId = themeId;
      return { ir: next, issues: [{ code: 'THEME_CHANGED', hint: 'Re-inspect slides after a theme change.' }] };
    }
    case OP.SET_DENSITY: {
      const unknown = rejectUnknown(payload, ['density']);
      if (unknown) return { error: unknown };
      if (!DENSITIES.includes(payload.density as any)) return { error: 'Density must be compact, comfortable or spacious.' };
      next.density = payload.density as DeckIR['density'];
      return { ir: next };
    }
    case OP.SET_META: {
      const unknown = rejectUnknown(payload, ['title']);
      if (unknown) return { error: unknown };
      if (payload.title !== undefined) next.metadata = { ...next.metadata, title: String(payload.title).slice(0, 300) || next.metadata.title };
      return { ir: next };
    }
    case OP.ADD_ASSET: {
      const unknown = rejectUnknown(payload, ['id', 'name', 'mime', 'width', 'height', 'dataUrl', 'alt']);
      if (unknown) return { error: unknown };
      const id = typeof payload.id === 'string' && allocator.reserve(payload.id) ? payload.id : allocator.next('asset');
      const width = Number(payload.width);
      const height = Number(payload.height);
      const asset: MediaAsset = mediaAssetSchema.parse({
        id, name: String(payload.name || 'image'), mime: String(payload.mime || 'image/png'),
        width, height, aspectRatio: width / height,
        ...(typeof payload.dataUrl === 'string' ? { dataUrl: payload.dataUrl } : {}),
        ...(typeof payload.alt === 'string' ? { alt: payload.alt } : {}),
      });
      next.assetsById[id] = asset;
      return { ir: next, createdIds: [id] };
    }
    default:
      return { error: `Operation "${command.operation}" is not valid for a deck.` };
  }
}

/** Pure reducer: applies one command and returns a new state or a rejection. Never mutates input. */
export function reduceCommand(state: EngineState, command: EngineCommand): { state: EngineState | null; receipt: CommandReceipt } {
  if (!isDeliveredState(state, command.documentId)) {
    return rejected(state.ir.revision, command, 'DOCUMENT_MISMATCH', `Command documentId "${command.documentId}" does not match this ${state.kind}.`);
  }
  if (!command.commandId || typeof command.commandId !== 'string') {
    return rejected(state.ir.revision, command, 'BAD_COMMAND', 'A command needs a string "commandId".');
  }
  if (command.expectedRevision !== state.ir.revision) {
    return rejected(state.ir.revision, command, 'STALE_REVISION', `Expected revision ${command.expectedRevision} but the current revision is ${state.ir.revision}. Read the outline again and retry.`);
  }
  const allocator = allocateIds(state);
  const result = state.kind === 'document'
    ? applyDocumentCommand(state.ir, command, allocator)
    : applyDeckCommand(state.ir as DeckIR, command, allocator);
  if ('error' in result) {
    return rejected(state.ir.revision, command, result.code || 'INVALID_COMMAND', result.error, result.targetId);
  }
  const revision = state.ir.revision + 1;
  const updated = { ...result.ir, revision, metadata: { ...result.ir.metadata, updatedAt: nowIso() } };
  const nextState: EngineState = state.kind === 'document'
    ? { kind: 'document', ir: updated as DocumentIR }
    : { kind: 'deck', ir: updated as DeckIR };
  return { state: nextState, receipt: ok(revision, command, { createdIds: result.createdIds, updatedIds: result.updatedIds, issues: result.issues }) };
}

export interface BusSnapshot {
  state: EngineState;
  canUndo: boolean;
  canRedo: boolean;
  undoDepth: number;
  redoDepth: number;
  commandLog: Array<{ commandId: string; operation: string; revision: number }>;
}

/** Stateful command bus with idempotency, revision checks, undo/redo and snapshots. */
export class CommandBus {
  private state: EngineState;
  private history = new EngineHistory<EngineState>();
  private receipts = new Map<string, CommandReceipt>();
  private listeners = new Set<(snap: BusSnapshot) => void>();

  constructor(initial: EngineState) {
    const cloned = JSON.parse(JSON.stringify(initial)) as EngineState;
    this.state = cloned;
  }

  getState(): EngineState {
    return JSON.parse(JSON.stringify(this.state)) as EngineState;
  }

  revision(): number { return this.state.ir.revision; }

  canUndo(): boolean { return this.history.canUndo(); }

  canRedo(): boolean { return this.history.canRedo(); }

  dispatch(command: EngineCommand): CommandReceipt {
    const cached = this.receipts.get(command.commandId);
    if (cached) return { ...cached, issues: cached.issues.slice() };
    const previous = this.state;
    const res = reduceCommand(previous, command);
    if (!res.state) {
      this.receipts.set(command.commandId, res.receipt);
      return res.receipt;
    }
    this.state = res.state;
    this.history.record(command.commandId, command.operation, res.receipt.revision, previous, res.state);
    this.receipts.set(command.commandId, res.receipt);
    this.emit();
    return res.receipt;
  }

  undo(): boolean {
    const entry = this.history.popUndo(this.state);
    if (!entry) return false;
    this.state = entry.state;
    this.emit();
    return true;
  }

  redo(): boolean {
    const entry = this.history.popRedo(this.state);
    if (!entry) return false;
    this.state = entry.state;
    this.emit();
    return true;
  }

  subscribe(fn: (snap: BusSnapshot) => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  snapshot(): BusSnapshot {
    return {
      state: this.getState(),
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
      undoDepth: this.history.undoDepth(),
      redoDepth: this.history.redoDepth(),
      commandLog: this.history.commandLog(),
    };
  }

  replace(state: EngineState): void {
    this.state = JSON.parse(JSON.stringify(state)) as EngineState;
    this.history.clear();
    this.receipts.clear();
    this.emit();
  }

  private emit(): void {
    const snap = this.snapshot();
    this.listeners.forEach((fn) => { try { fn(snap); } catch { /* ignore listeners */ } });
  }
}
