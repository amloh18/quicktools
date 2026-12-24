/* Modular Document Composition contracts: families, design specs, blocks, specialised schemas.
   Strict Zod allowlists ensure AI selects semantic types/variants only — never coordinates or raw HTML/CSS. */
import { z } from 'zod';

export const DOCUMENT_FAMILIES = [
  'flow_document',
  'academic_record',
  'certificate',
  'identity_card',
  'structured_financial',
  'custom_canvas',
] as const;

export type DocumentFamily = typeof DOCUMENT_FAMILIES[number];

export const HEADER_VARIANTS = [
  'split',
  'centered',
  'minimal',
  'accent_banner',
  'editorial',
  'compact',
  'none',
] as const;

export type HeaderVariantId = typeof HEADER_VARIANTS[number];

export const FOOTER_VARIANTS = [
  'minimal_page',
  'page_title',
  'org_contact',
  'full_band',
  'confidentiality',
  'reference',
  'none',
] as const;

export type FooterVariantId = typeof FOOTER_VARIANTS[number];

export const COMPOSITION_THEME_IDS = [
  'corporate_slate',
  'editorial_serif',
  'modern_tech',
  'clean_minimal',
  'warm_professional',
  'bold_contemporary',
  // Direct base theme aliases in DOCUMENT_THEMES
  'classic',
  'modern',
  'ink',
  'forest',
  'plum',
  'teal',
] as const;

export type CompositionThemeId = typeof COMPOSITION_THEME_IDS[number];

const UNSAFE_MARKUP_RE = /<\s*\/?\s*(?:script|style|iframe|object|embed|svg|link|meta)\b|javascript:|on[a-z]+\s*=/i;
const safeString = (max = 4000) => z.string().max(max).refine((v) => !UNSAFE_MARKUP_RE.test(v), 'Disallowed HTML or script content');

export const designSpecSchema = z.object({
  version: z.number().int().min(1).default(1),
  themeId: z.string().min(1).max(60).default('clean_minimal'),
  headerVariant: z.enum(HEADER_VARIANTS).optional(),
  footerVariant: z.enum(FOOTER_VARIANTS).optional(),
  headerFirstPageDifferent: z.boolean().optional(),
  footerFirstPageDifferent: z.boolean().optional(),
  layoutVariant: z.string().max(60).optional(),
  orientation: z.enum(['portrait', 'landscape']).optional(),
  cardSide: z.enum(['front', 'back', 'both']).optional(),
  density: z.enum(['compact', 'comfortable', 'spacious']).optional(),
  showHeaderSeparator: z.boolean().optional(),
  showFooterSeparator: z.boolean().optional(),
  locks: z.object({
    theme: z.boolean().optional(),
    header: z.boolean().optional(),
    footer: z.boolean().optional(),
    layout: z.boolean().optional(),
  }).strict().optional(),
}).strict();

export type DesignSpec = z.infer<typeof designSpecSchema>;

export const CONTENT_BLOCK_TYPES = [
  // Text blocks
  'heading',
  'subheading',
  'paragraph',
  'bullet_list',
  'numbered_list',
  'quote',
  'label_value',
  'caption',
  // Information blocks
  'info_card',
  'two_column_details',
  'address_block',
  'contact_block',
  'metadata_row',
  'callout',
  'warning_notice',
  // Data blocks
  'table',
  'kpi_grid',
  'stats_row',
  'chart',
  'data_comparison',
  'financial_summary',
  // Visual blocks
  'image',
  'logo',
  'divider',
  'spacer',
  'signature',
  'stamp',
  'qr_code',
  'reference_panel',
] as const;

export type ContentBlockType = typeof CONTENT_BLOCK_TYPES[number];

export const contentBlockSchema = z.object({
  id: z.string().min(1).max(80).regex(/^[a-zA-Z0-9_.-]+$/),
  type: z.enum(CONTENT_BLOCK_TYPES),
  variant: z.string().max(40).optional(),
  spacing: z.enum(['none', 'tight', 'normal', 'relaxed']).optional(),
  layout: z.enum(['inline', 'full', 'split']).optional(),
  keepTogether: z.boolean().optional(),
  pageBreakBefore: z.boolean().optional(),
  locked: z.boolean().optional(),
  source: z.enum(['ai', 'user']).default('ai'),
  styleOverrides: z.object({
    tone: z.enum(['default', 'muted', 'accent', 'warning']).optional(),
    align: z.enum(['left', 'center', 'right']).optional(),
    bordered: z.boolean().optional(),
  }).strict().optional(),
  data: z.record(z.string(), z.unknown()),
}).strict();

export type ContentBlock = z.infer<typeof contentBlockSchema>;

export const academicSubjectRowSchema = z.object({
  code: safeString(40).optional(),
  subject: safeString(160),
  maxMarks: z.number().min(0).max(10000).optional(),
  internalMarks: z.number().min(0).max(10000).optional(),
  externalMarks: z.number().min(0).max(10000).optional(),
  obtainedMarks: z.number().min(0).max(10000).optional(),
  credits: z.number().min(0).max(100).optional(),
  grade: safeString(20).optional(),
  gradePoints: z.number().min(0).max(100).optional(),
}).strict();

export type AcademicSubjectRow = z.infer<typeof academicSubjectRowSchema>;

export const gradingRulesSchema = z.object({
  passMinPct: z.number().min(0).max(100),
  thresholds: z.array(z.object({
    minPct: z.number().min(0).max(100),
    grade: safeString(16),
    points: z.number().min(0).max(100).optional(),
  }).strict()).min(1).max(20),
}).strict();

export type GradingRules = z.infer<typeof gradingRulesSchema>;

export const academicRecordSchema = z.object({
  institution: safeString(200).optional(),
  examTitle: safeString(200).optional(),
  studentName: safeString(160).optional(),
  studentId: safeString(80).optional(),
  academicYear: safeString(60).optional(),
  programme: safeString(160).optional(),
  semester: safeString(60).optional(),
  issueDate: safeString(40).optional(),
  verificationCode: safeString(200).optional(),
  subjects: z.array(academicSubjectRowSchema).max(120),
  gradingRules: gradingRulesSchema.optional(),
  userEnteredResult: safeString(80).optional(),
  userEnteredGrade: safeString(24).optional(),
}).strict();

export type AcademicRecordData = z.infer<typeof academicRecordSchema>;

export const identityCardSchema = z.object({
  organisation: safeString(160).optional(),
  personName: safeString(160).optional(),
  designation: safeString(120).optional(),
  idNumber: safeString(80).optional(),
  department: safeString(120).optional(),
  validFrom: safeString(40).optional(),
  validUntil: safeString(40).optional(),
  contact: safeString(160).optional(),
  address: safeString(300).optional(),
  emergencyContact: safeString(160).optional(),
  photoUrl: z.string().max(500000).optional(),
  verificationCode: safeString(200).optional(),
  dimensionsMm: z.object({
    width: z.number().min(30).max(300),
    height: z.number().min(30).max(300),
  }).strict().optional(),
}).strict();

export type IdentityCardData = z.infer<typeof identityCardSchema>;

export interface CompositionRenderResult {
  html: string;
  family: DocumentFamily;
  pageCount: number;
  orientation: 'portrait' | 'landscape';
  warnings: string[];
}

export interface CompatibleDesignOption {
  id: string;
  label: string;
  summary: string;
  family: DocumentFamily;
  design: Partial<DesignSpec>;
  /** Key preview tokens surfaced to carousel cards without arbitrary HTML. */
  previewMeta: {
    themeId: string;
    accent: string;
    background: string;
    headerVariant?: HeaderVariantId;
    footerVariant?: FooterVariantId;
    layoutVariant?: string;
    orientation?: 'portrait' | 'landscape';
  };
}
