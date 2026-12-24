/* Semantic IR for documents and decks (versioned, normalized maps, engine-owned IDs). */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { z } from 'zod';

export const IR_SCHEMA_VERSION = 1;

export type PagePreset = 'A4' | 'Letter' | 'Legal';
export type Orientation = 'portrait' | 'landscape';

export interface MediaAsset {
  id: string;
  name: string;
  mime: string;
  width: number;
  height: number;
  aspectRatio: number;
  dataUrl?: string;
  alt?: string;
}

export interface ChartSpec {
  type: 'bar' | 'line' | 'pie' | 'donut' | 'area';
  labels: string[];
  series: Array<{ name: string; values: number[] }>;
  units?: string;
  source?: string;
  highlightIndex?: number;
}

export interface DiagramSpec {
  type: 'process' | 'funnel' | 'cycle' | 'hierarchy' | 'quadrant' | 'timeline' | 'hub_spoke';
  nodes: Array<{ id?: string; label: string; detail?: string }>;
  title?: string;
}

export interface TableSpec {
  headers: string[];
  rows: string[][];
  caption?: string;
  source?: string;
}

export interface MediaSlot {
  assetId?: string;
  aspectRatio: number;
  fit: 'cover' | 'contain';
  query?: string;
  caption?: string;
  loading?: boolean;
}

export type BlockType =
  | 'heading' | 'paragraph' | 'bullets' | 'numbers' | 'quote' | 'divider'
  | 'callout' | 'table' | 'image' | 'chart' | 'diagram';

export interface DocumentBlock {
  id: string;
  sectionId: string;
  type: BlockType;
  text?: string;
  level?: 1 | 2 | 3;
  items?: string[];
  tone?: 'info' | 'warn' | 'success';
  table?: TableSpec;
  media?: MediaSlot;
  chart?: ChartSpec;
  diagram?: DiagramSpec;
  locked?: boolean;
  lockedFields?: string[];
  manualOverride?: boolean;
}

export interface DocumentSection {
  id: string;
  heading: string;
  blockOrder: string[];
  locked?: boolean;
}

export interface PageSetup {
  preset: PagePreset;
  orientation: Orientation;
  margins: { top: number; right: number; bottom: number; left: number };
  columns: 1 | 2;
}

export interface DocumentIR {
  schemaVersion: number;
  documentId: string;
  revision: number;
  metadata: { title: string; createdAt: string; updatedAt: string };
  pageSetup: PageSetup;
  themeId: string;
  density: 'compact' | 'comfortable' | 'spacious';
  tocEnabled: boolean;
  headerText: string;
  footerText: string;
  sectionOrder: string[];
  sectionsById: Record<string, DocumentSection>;
  blocksById: Record<string, DocumentBlock>;
  assetsById: Record<string, MediaAsset>;
}

export interface SlideZone {
  contentType: string;
  content: unknown;
  locked?: boolean;
  manualOverride?: boolean;
  /** Manual geometry override in canonical 1280x720 units. */
  geometry?: { x: number; y: number; w: number; h: number };
}

export interface Slide {
  id: string;
  layoutId: string;
  zones: Record<string, SlideZone>;
  speakerNotes: string;
  locked?: boolean;
}

export interface DeckIR {
  schemaVersion: number;
  deckId: string;
  revision: number;
  metadata: { title: string; createdAt: string; updatedAt: string };
  slideSize: '16:9' | '4:3';
  themeId: string;
  density: 'compact' | 'comfortable' | 'spacious';
  slideOrder: string[];
  slidesById: Record<string, Slide>;
  assetsById: Record<string, MediaAsset>;
}

export type EngineIR = DocumentIR | DeckIR;

/* ------------------------------- Zod schemas ------------------------------- */

export const mediaAssetSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(200),
  mime: z.string().min(1).max(120),
  width: z.number().positive().max(100000),
  height: z.number().positive().max(100000),
  aspectRatio: z.number().positive().max(100),
  dataUrl: z.string().max(6000000).optional(),
  alt: z.string().max(400).optional(),
}).strict();

export const chartSpecSchema = z.object({
  type: z.enum(['bar', 'line', 'pie', 'donut', 'area']),
  labels: z.array(z.string().max(120)).min(1).max(40),
  series: z.array(z.object({
    name: z.string().max(120),
    values: z.array(z.number().finite()).max(40),
  }).strict()).min(1).max(8),
  units: z.string().max(30).optional(),
  source: z.string().max(240).optional(),
  highlightIndex: z.number().int().min(0).max(39).optional(),
}).strict();

export const diagramSpecSchema = z.object({
  type: z.enum(['process', 'funnel', 'cycle', 'hierarchy', 'quadrant', 'timeline', 'hub_spoke']),
  nodes: z.array(z.object({
    id: z.string().max(60).optional(),
    label: z.string().min(1).max(160),
    detail: z.string().max(400).optional(),
  }).strict()).min(1).max(24),
  title: z.string().max(160).optional(),
}).strict();

export const tableSpecSchema = z.object({
  headers: z.array(z.string().max(160)).min(1).max(20),
  rows: z.array(z.array(z.string().max(4000)).max(20)).max(500),
  caption: z.string().max(240).optional(),
  source: z.string().max(240).optional(),
}).strict();

export const mediaSlotSchema = z.object({
  assetId: z.string().max(120).optional(),
  aspectRatio: z.number().positive().max(20),
  fit: z.enum(['cover', 'contain']),
  query: z.string().max(240).optional(),
  caption: z.string().max(300).optional(),
  loading: z.boolean().optional(),
}).strict();

export const documentBlockSchema = z.object({
  id: z.string().min(1).max(120),
  sectionId: z.string().min(1).max(120),
  type: z.enum(['heading', 'paragraph', 'bullets', 'numbers', 'quote', 'divider', 'callout', 'table', 'image', 'chart', 'diagram']),
  text: z.string().max(200000).optional(),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  items: z.array(z.string().max(4000)).max(300).optional(),
  tone: z.enum(['info', 'warn', 'success']).optional(),
  table: tableSpecSchema.optional(),
  media: mediaSlotSchema.optional(),
  chart: chartSpecSchema.optional(),
  diagram: diagramSpecSchema.optional(),
  locked: z.boolean().optional(),
  lockedFields: z.array(z.string().max(40)).max(40).optional(),
  manualOverride: z.boolean().optional(),
}).strict();

export const documentSectionSchema = z.object({
  id: z.string().min(1).max(120),
  heading: z.string().max(300),
  blockOrder: z.array(z.string().max(120)).max(2000),
  locked: z.boolean().optional(),
}).strict();

export const pageSetupSchema = z.object({
  preset: z.enum(['A4', 'Letter', 'Legal']),
  orientation: z.enum(['portrait', 'landscape']),
  margins: z.object({
    top: z.number().min(0).max(144), right: z.number().min(0).max(144),
    bottom: z.number().min(0).max(144), left: z.number().min(0).max(144),
  }).strict(),
  columns: z.union([z.literal(1), z.literal(2)]),
}).strict();

export const documentIRSchema = z.object({
  schemaVersion: z.number().int().min(1),
  documentId: z.string().min(1).max(120),
  revision: z.number().int().min(0),
  metadata: z.object({ title: z.string().max(300), createdAt: z.string(), updatedAt: z.string() }).strict(),
  pageSetup: pageSetupSchema,
  themeId: z.string().min(1).max(60),
  density: z.enum(['compact', 'comfortable', 'spacious']),
  tocEnabled: z.boolean(),
  headerText: z.string().max(300),
  footerText: z.string().max(300),
  sectionOrder: z.array(z.string().max(120)).max(200),
  sectionsById: z.record(z.string(), documentSectionSchema),
  blocksById: z.record(z.string(), documentBlockSchema),
  assetsById: z.record(z.string(), mediaAssetSchema),
}).strict();

export const slideZoneSchema = z.object({
  contentType: z.string().min(1).max(60),
  content: z.unknown(),
  locked: z.boolean().optional(),
  manualOverride: z.boolean().optional(),
  geometry: z.object({
    x: z.number().min(0).max(1280), y: z.number().min(0).max(720),
    w: z.number().positive().max(1280), h: z.number().positive().max(720),
  }).strict().optional(),
}).strict();

export const slideSchema = z.object({
  id: z.string().min(1).max(120),
  layoutId: z.string().min(1).max(80),
  zones: z.record(z.string(), slideZoneSchema),
  speakerNotes: z.string().max(20000),
  locked: z.boolean().optional(),
}).strict();

export const deckIRSchema = z.object({
  schemaVersion: z.number().int().min(1),
  deckId: z.string().min(1).max(120),
  revision: z.number().int().min(0),
  metadata: z.object({ title: z.string().max(300), createdAt: z.string(), updatedAt: z.string() }).strict(),
  slideSize: z.enum(['16:9', '4:3']),
  themeId: z.string().min(1).max(60),
  density: z.enum(['compact', 'comfortable', 'spacious']),
  slideOrder: z.array(z.string().max(120)).max(500),
  slidesById: z.record(z.string(), slideSchema),
  assetsById: z.record(z.string(), mediaAssetSchema),
}).strict();

export function validateDocumentIR(input: unknown): { ok: boolean; ir?: DocumentIR; error?: string } {
  const parsed = documentIRSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
  return { ok: true, ir: parsed.data as DocumentIR };
}

export function validateDeckIR(input: unknown): { ok: boolean; ir?: DeckIR; error?: string } {
  const parsed = deckIRSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
  return { ok: true, ir: parsed.data as DeckIR };
}

export const DEFAULT_PAGE_MARGINS = { top: 56, right: 56, bottom: 56, left: 56 };

/** Page dimensions in CSS points (1/72 inch) for each preset and orientation. */
export function pageSizePt(preset: PagePreset, orientation: Orientation): { width: number; height: number } {
  const sizes: Record<PagePreset, [number, number]> = {
    A4: [595.28, 841.89],
    Letter: [612, 792],
    Legal: [612, 1008],
  };
  const [w, h] = sizes[preset] || sizes.A4;
  return orientation === 'landscape' ? { width: h, height: w } : { width: w, height: h };
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function createDocumentIR(input: Partial<DocumentIR> & { documentId: string; title?: string }): DocumentIR {
  const now = nowIso();
  return {
    schemaVersion: IR_SCHEMA_VERSION,
    documentId: input.documentId,
    revision: 0,
    metadata: { title: input.title || input.metadata?.title || 'Untitled document', createdAt: now, updatedAt: now },
    pageSetup: input.pageSetup || { preset: 'A4', orientation: 'portrait', margins: { ...DEFAULT_PAGE_MARGINS }, columns: 1 },
    themeId: input.themeId || 'classic',
    density: input.density || 'comfortable',
    tocEnabled: Boolean(input.tocEnabled),
    headerText: input.headerText || '',
    footerText: input.footerText ?? 'Page {page} of {pages}',
    sectionOrder: input.sectionOrder || [],
    sectionsById: input.sectionsById || {},
    blocksById: input.blocksById || {},
    assetsById: input.assetsById || {},
  };
}

export function createDeckIR(input: Partial<DeckIR> & { deckId: string; title?: string }): DeckIR {
  const now = nowIso();
  return {
    schemaVersion: IR_SCHEMA_VERSION,
    deckId: input.deckId,
    revision: 0,
    metadata: { title: input.title || input.metadata?.title || 'Untitled presentation', createdAt: now, updatedAt: now },
    slideSize: input.slideSize || '16:9',
    themeId: input.themeId || 'classic',
    density: input.density || 'comfortable',
    slideOrder: input.slideOrder || [],
    slidesById: input.slidesById || {},
    assetsById: input.assetsById || {},
  };
}
