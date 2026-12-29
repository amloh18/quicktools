/* Strict Zod schemas for every tool. All object schemas use .strict() so extra keys are rejected. */
import { z } from 'zod';

const shortText = (max: number) => z.string().trim().min(1).max(max);

export const peopleSearchSchema = z.object({
  query: z.string().trim().min(1).max(120),
  limit: z.number().int().min(1).max(20).optional(),
}).strict();

export const peopleGetSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  name: z.string().trim().min(1).max(120).optional(),
}).strict();

export const brandingGetProfileSchema = z.object({}).strict();

export const invoiceCreateCompleteSchema = z.object({
  person: z.string().trim().min(1).max(120).optional(),
  customerName: z.string().trim().min(1).max(160).optional(),
  kind: z.enum(['invoice', 'bill']).optional(),
  currency: z.string().trim().toUpperCase().length(3).optional(),
  regionId: z.string().trim().toUpperCase().min(2).max(8).optional(),
  items: z.array(z.object({
    description: z.string().trim().min(1).max(200),
    quantity: z.number().positive().max(1000000).optional(),
    unitPrice: z.number().nonnegative().max(1000000000).optional(),
    taxRate: z.number().min(0).max(60).optional(),
  }).strict()).min(1).max(50),
  dueInDays: z.number().int().min(0).max(365).optional(),
  notes: z.string().max(1000).optional(),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
}).strict();

export const docsGenerateForPersonSchema = z.object({
  person: z.string().trim().min(1).max(120).optional(),
  employeeId: z.string().trim().min(1).max(80).optional(),
  type: z.string().trim().min(1).max(60),
  fields: z.record(z.string(), z.union([z.string().max(2000), z.number(), z.boolean()])).optional(),
  subject: z.string().trim().max(200).optional(),
  date: z.string().trim().max(24).optional(),
}).strict();

export const docsBulkGenerateSchema = z.object({
  type: z.string().trim().min(1).max(60),
  rows: z.array(z.record(z.string(), z.union([z.string().max(2000), z.number(), z.boolean()]))).min(1).max(300).optional(),
  attachmentId: z.string().trim().min(1).max(80).optional(),
}).strict();

export const pdfScanExtractSchema = z.object({
  attachmentId: z.string().trim().min(1).max(80),
  fields: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
}).strict();

export const pdfMergeSchema = z.object({
  attachmentIds: z.array(z.string().trim().min(1).max(80)).min(2).max(40),
}).strict();

export const pdfSplitSchema = z.object({
  attachmentId: z.string().trim().min(1).max(80),
  groups: z.string().trim().min(1).max(200).optional(),
  everyNPages: z.number().int().min(1).max(500).optional(),
}).strict();

export const pdfExtractPagesSchema = z.object({
  attachmentId: z.string().trim().min(1).max(80),
  pages: z.string().trim().min(1).max(200),
}).strict();

export const pdfRotateSchema = z.object({
  attachmentId: z.string().trim().min(1).max(80),
  degrees: z.union([z.literal(90), z.literal(180), z.literal(270), z.literal(-90)]),
  pages: z.string().trim().min(1).max(200).optional(),
}).strict();

export const pdfCompressSchema = z.object({
  attachmentId: z.string().trim().min(1).max(80),
  mode: z.enum(['lossless', 'raster']).optional(),
  quality: z.number().min(0.2).max(1).optional(),
  dpi: z.number().int().min(72).max(300).optional(),
}).strict();

export const imageStudioProcessSchema = z.object({
  op: z.enum(['crop', 'resize', 'stitch', 'compress', 'convert', 'thumbnail', 'strip_metadata', 'remove_bg', 'erase_object', 'upscale']),
  attachmentId: z.string().trim().min(1).max(80).optional(),
  attachmentIds: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  width: z.number().int().min(8).max(12000).optional(),
  height: z.number().int().min(8).max(12000).optional(),
  aspect: z.string().trim().regex(/^\d{1,2}:\d{1,2}$/).optional(),
  format: z.enum(['png', 'jpeg', 'jpg', 'webp']).optional(),
  quality: z.number().min(0.1).max(1).optional(),
  maxKB: z.number().int().min(4).max(50000).optional(),
  region: z.object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    w: z.number().positive().max(1),
    h: z.number().positive().max(1),
  }).strict().optional(),
  direction: z.enum(['horizontal', 'vertical']).optional(),
}).strict();

export const imageBatchSchema = z.object({
  attachmentIds: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
  format: z.enum(['png', 'jpeg', 'jpg', 'webp']).optional(),
  width: z.number().int().min(8).max(12000).optional(),
  height: z.number().int().min(8).max(12000).optional(),
  quality: z.number().min(0.1).max(1).optional(),
  maxKB: z.number().int().min(4).max(50000).optional(),
  createZip: z.boolean().optional(),
  zipName: z.string().trim().min(1).max(120).optional(),
}).strict();

export const fileCreateZipSchema = z.object({
  attachmentIds: z.array(z.string().trim().min(1).max(80)).min(1).max(100).optional(),
  filename: z.string().trim().min(1).max(120).optional(),
}).strict();

export const textTransformSchema = z.object({
  op: z.enum(['clean', 'summarize_stats', 'extract_keywords', 'format_bullets', 'slugify', 'dedupe_lines', 'sort_lines', 'fix_spacing']),
  text: z.string().min(1).max(100000),
  maxKeywords: z.number().int().min(1).max(30).optional(),
}).strict();

export const imageGenCreateSchema = z.object({
  prompt: z.string().trim().min(3).max(600),
  negativePrompt: z.string().trim().max(300).optional(),
  width: z.number().int().min(256).max(1024).multipleOf(8).optional(),
  height: z.number().int().min(256).max(1024).multipleOf(8).optional(),
  steps: z.number().int().min(1).max(8).optional(),
}).strict();

export const webSearchSchema = z.object({
  query: z.string().trim().min(1).max(300),
}).strict();

export const webReadUrlSchema = z.object({
  url: z.string().trim().min(8).max(2000),
}).strict();

export const toolsDiscoverSchema = z.object({
  query: z.string().trim().min(1).max(160),
}).strict();

/* Writing tools and prompt generator. `text` is optional: when the chat message
already holds the text, the tool uses the current message or context text. */
const writingText = z.string().trim().min(1).max(12000).optional();

export const writingParaphraseSchema = z.object({
  text: writingText,
  mode: z.enum(['standard', 'fluency', 'humanize', 'formal', 'academic', 'simple', 'creative', 'expand', 'shorten', 'custom']).optional(),
  tone: z.string().trim().max(40).optional(),
  language: z.string().trim().max(40).optional(),
  synonyms: z.number().int().min(1).max(3).optional(),
  instruction: z.string().trim().max(400).optional(),
}).strict();

export const writingGrammarSchema = z.object({
  text: writingText,
  focus: z.enum(['all', 'spelling', 'clarity', 'active']).optional(),
  dialect: z.string().trim().max(40).optional(),
}).strict();

export const writingDetectAiSchema = z.object({
  text: writingText,
  mode: z.enum(['standard_scan', 'forensic', 'academic_scan']).optional(),
  sensitivity: z.number().int().min(1).max(3).optional(),
}).strict();

export const writingPlagiarismSchema = z.object({
  text: writingText,
  mode: z.enum(['full_orig', 'workspace', 'citations']).optional(),
  style: z.string().trim().max(24).optional(),
}).strict();

export const writingHumanizeSchema = z.object({
  text: writingText,
  style: z.enum(['natural', 'conversational', 'editorial', 'academic_human', 'concise_human']).optional(),
  strength: z.number().int().min(1).max(3).optional(),
  tone: z.string().trim().max(40).optional(),
  language: z.string().trim().max(40).optional(),
}).strict();

export const writingTranslateSchema = z.object({
  text: writingText,
  target: z.string().trim().max(40).optional(),
  register: z.enum(['natural_tr', 'formal_tr', 'casual_tr']).optional(),
}).strict();

export const writingSummarizeSchema = z.object({
  text: writingText,
  format: z.enum(['bullets', 'paragraph', 'brief', 'actions']).optional(),
  length: z.number().int().min(1).max(3).optional(),
  language: z.string().trim().max(40).optional(),
}).strict();

export const writingCitationSchema = z.object({
  text: writingText,
  style: z.enum(['all_styles', 'apa', 'mla', 'chicago', 'ieee', 'bibtex']).optional(),
  sourceType: z.string().trim().max(40).optional(),
}).strict();

export const emailSignatureCreateSchema = z.object({
  name: shortText(120),
  role: z.string().trim().max(120).optional(),
  company: z.string().trim().max(160).optional(),
  email: z.string().trim().max(160).optional(),
  phone: z.string().trim().max(60).optional(),
  website: z.string().trim().max(200).optional(),
  linkedin: z.string().trim().max(200).optional(),
  accent: z.string().trim().regex(/^#[0-9a-fA-F]{3,8}$/).optional(),
  layout: z.enum(['stacked', 'split']).optional(),
}).strict();

export const writingPromptSchema = z.object({
  query: z.string().trim().min(1).max(600).optional(),
  category: z.enum(['auto', 'photo', 'art', 'writing', 'marketing', 'code', 'video', 'music', 'business', 'education', 'general']).optional(),
}).strict();

export type PeopleSearchArgs = z.infer<typeof peopleSearchSchema>;
export type EmailSignatureArgs = z.infer<typeof emailSignatureCreateSchema>;
export type PeopleGetArgs = z.infer<typeof peopleGetSchema>;
export type InvoiceCreateArgs = z.infer<typeof invoiceCreateCompleteSchema>;
export type DocsGenerateArgs = z.infer<typeof docsGenerateForPersonSchema>;
export type DocsBulkArgs = z.infer<typeof docsBulkGenerateSchema>;
export type PdfScanArgs = z.infer<typeof pdfScanExtractSchema>;
export type PdfMergeArgs = z.infer<typeof pdfMergeSchema>;
export type PdfSplitArgs = z.infer<typeof pdfSplitSchema>;
export type PdfExtractPagesArgs = z.infer<typeof pdfExtractPagesSchema>;
export type PdfRotateArgs = z.infer<typeof pdfRotateSchema>;
export type PdfCompressArgs = z.infer<typeof pdfCompressSchema>;
export type ImageProcessArgs = z.infer<typeof imageStudioProcessSchema>;
export type ImageBatchArgs = z.infer<typeof imageBatchSchema>;
export type FileCreateZipArgs = z.infer<typeof fileCreateZipSchema>;
export type TextTransformArgs = z.infer<typeof textTransformSchema>;
export type ImageGenArgs = z.infer<typeof imageGenCreateSchema>;
export type WebSearchArgs = z.infer<typeof webSearchSchema>;
export type WebReadArgs = z.infer<typeof webReadUrlSchema>;
export type ToolsDiscoverArgs = z.infer<typeof toolsDiscoverSchema>;
export type WritingParaphraseArgs = z.infer<typeof writingParaphraseSchema>;
export type WritingGrammarArgs = z.infer<typeof writingGrammarSchema>;
export type WritingDetectAiArgs = z.infer<typeof writingDetectAiSchema>;
export type WritingPlagiarismArgs = z.infer<typeof writingPlagiarismSchema>;
export type WritingHumanizeArgs = z.infer<typeof writingHumanizeSchema>;
export type WritingTranslateArgs = z.infer<typeof writingTranslateSchema>;
export type WritingSummarizeArgs = z.infer<typeof writingSummarizeSchema>;
export type WritingCitationArgs = z.infer<typeof writingCitationSchema>;
export type WritingPromptArgs = z.infer<typeof writingPromptSchema>;

export { shortText };
