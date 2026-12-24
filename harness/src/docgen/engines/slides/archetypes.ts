/* Ten high-quality slide archetypes. Zones are semantic slots; geometry is engine-owned. */
import { z } from 'zod';
import { chartSpecSchema, diagramSpecSchema, mediaSlotSchema } from '../../core/ir';

export type ZoneAlignment = 'left' | 'center' | 'right';

export interface ZoneGeometry { x: number; y: number; w: number; h: number }

export interface ZoneDefinition {
  id: string;
  label: string;
  acceptedTypes: string[];
  maxWords: number;
  targetFontSize: number;
  minimumFontSize: number;
  alignment: ZoneAlignment;
  required: boolean;
  geometry: ZoneGeometry;
  padding: number;
  /** Charts and diagrams can request a caption/source warning. */
  expectsCaption?: boolean;
}

export interface ArchetypeVariation {
  id: string;
  label: string;
  /** Zone geometry overrides used for approved auto-fit variations. */
  zoneGeometry?: Record<string, Partial<ZoneGeometry>>;
}

export interface SlideArchetype {
  id: string;
  label: string;
  description: string;
  cover?: boolean;
  zones: ZoneDefinition[];
  variations: ArchetypeVariation[];
}

const zone = (
  id: string, label: string, acceptedTypes: string[], opts: Partial<ZoneDefinition> & Pick<ZoneDefinition, 'geometry'>,
): ZoneDefinition => ({
  id, label, acceptedTypes,
  maxWords: opts.maxWords ?? 120,
  targetFontSize: opts.targetFontSize ?? 22,
  minimumFontSize: opts.minimumFontSize ?? 18,
  alignment: opts.alignment ?? 'left',
  required: opts.required ?? false,
  padding: opts.padding ?? (['caption', 'footer', 'eyebrow', 'number', 'source'].includes(id) ? 2 : 8),
  expectsCaption: opts.expectsCaption,
  geometry: opts.geometry,
});

const g = (x: number, y: number, w: number, h: number): ZoneGeometry => ({ x, y, w, h });

export const SLIDE_ARCHETYPES: SlideArchetype[] = [
  {
    id: 'title_hero', label: 'Title hero', description: 'Cover slide with a large title and optional subtitle.', cover: true,
    zones: [
      zone('eyebrow', 'Eyebrow', ['text'], { geometry: g(120, 150, 640, 42), targetFontSize: 15, minimumFontSize: 12, maxWords: 12 }),
      zone('title', 'Title', ['title', 'text'], { geometry: g(120, 214, 1040, 176), targetFontSize: 40, minimumFontSize: 28, maxWords: 24, required: true }),
      zone('subtitle', 'Subtitle', ['text'], { geometry: g(120, 410, 900, 96), targetFontSize: 22, minimumFontSize: 18, maxWords: 40 }),
      zone('footer', 'Footer', ['text'], { geometry: g(120, 628, 900, 36), targetFontSize: 13, minimumFontSize: 12, maxWords: 24 }),
    ],
    variations: [],
  },
  {
    id: 'section_divider', label: 'Section divider', description: 'Section break with a short heading.',
    zones: [
      zone('number', 'Section number', ['text'], { geometry: g(120, 200, 220, 56), targetFontSize: 20, minimumFontSize: 14, maxWords: 4 }),
      zone('title', 'Title', ['title', 'text'], { geometry: g(120, 272, 1040, 180), targetFontSize: 38, minimumFontSize: 26, maxWords: 24, required: true }),
      zone('subtitle', 'Subtitle', ['text'], { geometry: g(120, 470, 900, 80), targetFontSize: 20, minimumFontSize: 18, maxWords: 30 }),
    ],
    variations: [],
  },
  {
    id: 'bullet_spotlight', label: 'Bullet spotlight', description: 'Key messages as bullets with room to breathe.',
    zones: [
      zone('title', 'Title', ['title', 'text'], { geometry: g(64, 48, 1152, 100), targetFontSize: 32, minimumFontSize: 24, maxWords: 16, required: true }),
      zone('bullets', 'Key points', ['bullets'], { geometry: g(64, 180, 1152, 430), targetFontSize: 22, minimumFontSize: 18, maxWords: 110, required: true }),
      zone('caption', 'Caption', ['text'], { geometry: g(64, 642, 1152, 34), targetFontSize: 13, minimumFontSize: 12, maxWords: 24 }),
    ],
    variations: [
      { id: 'roomy', label: 'More vertical room', zoneGeometry: { title: { y: 40, h: 88 }, bullets: { y: 160, h: 460 }, caption: { y: 648 } } },
      { id: 'dense', label: 'Compact heading', zoneGeometry: { title: { y: 36, h: 80 }, bullets: { y: 136, h: 486 }, caption: { y: 650 } } },
    ],
  },
  {
    id: 'two_column_compare', label: 'Two-column compare', description: 'Side-by-side comparison of two points of view.',
    zones: [
      zone('title', 'Title', ['title', 'text'], { geometry: g(64, 48, 1152, 100), targetFontSize: 32, minimumFontSize: 24, maxWords: 16, required: true }),
      zone('left', 'Left column', ['bullets', 'text'], { geometry: g(64, 190, 552, 420), targetFontSize: 21, minimumFontSize: 18, maxWords: 70, padding: 14 }),
      zone('right', 'Right column', ['bullets', 'text'], { geometry: g(664, 190, 552, 420), targetFontSize: 21, minimumFontSize: 18, maxWords: 70, padding: 14 }),
      zone('caption', 'Caption', ['text'], { geometry: g(64, 642, 1152, 34), targetFontSize: 13, minimumFontSize: 12, maxWords: 24 }),
    ],
    variations: [
      { id: 'wide', label: 'Wider columns', zoneGeometry: { left: { y: 176, h: 448 }, right: { y: 176, h: 448 }, caption: { y: 648 } } },
    ],
  },
  {
    id: 'kpi_row_with_narrative', label: 'KPI row with narrative', description: 'Up to four key metrics above a short narrative.',
    zones: [
      zone('title', 'Title', ['title', 'text'], { geometry: g(64, 44, 1152, 92), targetFontSize: 32, minimumFontSize: 24, maxWords: 16, required: true }),
      zone('kpis', 'Key metrics', ['kpis'], { geometry: g(64, 156, 1152, 150), targetFontSize: 26, minimumFontSize: 18, maxWords: 36, required: true }),
      zone('narrative', 'Narrative', ['bullets', 'text'], { geometry: g(64, 338, 1152, 292), targetFontSize: 21, minimumFontSize: 18, maxWords: 90 }),
      zone('caption', 'Caption', ['text'], { geometry: g(64, 648, 1152, 34), targetFontSize: 13, minimumFontSize: 12, maxWords: 24 }),
    ],
    variations: [],
  },
  {
    id: 'chart_left_insight_right', label: 'Chart left, insights right', description: 'A chart with supporting insights beside it.',
    zones: [
      zone('title', 'Title', ['title', 'text'], { geometry: g(64, 44, 1152, 92), targetFontSize: 32, minimumFontSize: 24, maxWords: 16, required: true }),
      zone('chart', 'Chart', ['chart'], { geometry: g(64, 166, 720, 452), targetFontSize: 13, minimumFontSize: 12, maxWords: 40, required: true, expectsCaption: true }),
      zone('insights', 'Insights', ['bullets', 'text'], { geometry: g(816, 176, 400, 430), targetFontSize: 20, minimumFontSize: 18, maxWords: 70 }),
      zone('caption', 'Source / caption', ['text'], { geometry: g(64, 652, 1152, 32), targetFontSize: 13, minimumFontSize: 12, maxWords: 24 }),
    ],
    variations: [],
  },
  {
    id: 'full_chart_focus', label: 'Full chart focus', description: 'One large chart with a source line.',
    zones: [
      zone('title', 'Title', ['title', 'text'], { geometry: g(64, 40, 1152, 88), targetFontSize: 32, minimumFontSize: 24, maxWords: 16, required: true }),
      zone('chart', 'Chart', ['chart'], { geometry: g(140, 144, 1000, 480), targetFontSize: 13, minimumFontSize: 12, maxWords: 40, required: true, expectsCaption: true }),
      zone('caption', 'Source / caption', ['text'], { geometry: g(64, 652, 1152, 32), targetFontSize: 13, minimumFontSize: 12, maxWords: 24 }),
    ],
    variations: [],
  },
  {
    id: 'process_steps_h', label: 'Horizontal process', description: 'A process flow of three to five steps.',
    zones: [
      zone('title', 'Title', ['title', 'text'], { geometry: g(64, 44, 1152, 92), targetFontSize: 32, minimumFontSize: 24, maxWords: 16, required: true }),
      zone('steps', 'Steps', ['diagram', 'bullets'], { geometry: g(64, 180, 1152, 390), targetFontSize: 20, minimumFontSize: 18, maxWords: 70, required: true }),
      zone('caption', 'Caption', ['text'], { geometry: g(64, 648, 1152, 34), targetFontSize: 13, minimumFontSize: 12, maxWords: 24 }),
    ],
    variations: [],
  },
  {
    id: 'timeline_vertical', label: 'Vertical timeline', description: 'A chronological sequence of milestones.',
    zones: [
      zone('title', 'Title', ['title', 'text'], { geometry: g(64, 44, 1152, 92), targetFontSize: 32, minimumFontSize: 24, maxWords: 16, required: true }),
      zone('timeline', 'Timeline', ['diagram', 'bullets'], { geometry: g(64, 164, 1152, 450), targetFontSize: 20, minimumFontSize: 18, maxWords: 80, required: true }),
      zone('caption', 'Caption', ['text'], { geometry: g(64, 648, 1152, 34), targetFontSize: 13, minimumFontSize: 12, maxWords: 24 }),
    ],
    variations: [],
  },
  {
    id: 'split_image_full_bleed', label: 'Split image', description: 'An image on one half and text on the other.',
    zones: [
      zone('image', 'Image', ['image'], { geometry: g(640, 0, 640, 720), targetFontSize: 13, minimumFontSize: 12, maxWords: 10, padding: 0 }),
      zone('title', 'Title', ['title', 'text'], { geometry: g(64, 172, 520, 164), targetFontSize: 34, minimumFontSize: 24, maxWords: 18, required: true }),
      zone('body', 'Body', ['bullets', 'text'], { geometry: g(64, 360, 520, 250), targetFontSize: 20, minimumFontSize: 18, maxWords: 70 }),
      zone('caption', 'Caption', ['text'], { geometry: g(64, 642, 520, 34), targetFontSize: 13, minimumFontSize: 12, maxWords: 24 }),
    ],
    variations: [],
  },
];

export const ARCHETYPE_IDS = SLIDE_ARCHETYPES.map((a) => a.id);

export function getArchetype(id: string): SlideArchetype | null {
  return SLIDE_ARCHETYPES.find((a) => a.id === id) || null;
}

/** Strict Zod schemas for supported semantic zone content types. */
export const kpiSchema = z.object({
  label: z.string().trim().min(1).max(80),
  value: z.string().trim().min(1).max(40),
  note: z.string().max(120).optional(),
}).strict();

export const zoneContentSchemas: Record<string, z.ZodTypeAny> = {
  text: z.string().trim().min(1).max(8000),
  title: z.union([
    z.string().trim().min(1).max(240),
    z.object({ text: z.string().trim().min(1).max(240), subtitle: z.string().max(300).optional() }).strict(),
  ]),
  bullets: z.union([
    z.array(z.string().trim().min(1).max(600)).min(1).max(12),
    z.object({ items: z.array(z.string().trim().min(1).max(600)).min(1).max(12), heading: z.string().max(120).optional() }).strict(),
  ]),
  kpis: z.union([
    z.array(kpiSchema).min(1).max(4),
    z.object({ items: z.array(kpiSchema).min(1).max(4) }).strict(),
  ]),
  chart: chartSpecSchema,
  diagram: diagramSpecSchema,
  image: mediaSlotSchema,
};

export type ZoneContentType = 'title' | 'text' | 'bullets' | 'kpis' | 'chart' | 'diagram' | 'image';

/** Validates content against the first accepted content type that matches. */
export function validateZoneContent(acceptedTypes: string[], content: unknown): { ok: boolean; contentType?: string; error?: string } {
  const errors: string[] = [];
  for (const type of acceptedTypes) {
    const schema = zoneContentSchemas[type];
    if (!schema) continue;
    const parsed = schema.safeParse(content);
    if (parsed.success) return { ok: true, contentType: type };
    errors.push(`${type}: ${parsed.error.issues[0]?.message || 'invalid'}`);
  }
  return { ok: false, error: errors[0] || `Expected one of: ${acceptedTypes.join(', ')}.` };
}

export function archetypeSchemaForPrompt(): Array<{ id: string; label: string; description: string; zones: Array<{ id: string; acceptedTypes: string[]; required: boolean; maxWords: number }> }> {
  return SLIDE_ARCHETYPES.map((a) => ({
    id: a.id, label: a.label, description: a.description,
    zones: a.zones.map((z) => ({ id: z.id, acceptedTypes: z.acceptedTypes, required: z.required, maxWords: z.maxWords })),
  }));
}
