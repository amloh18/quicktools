/* Tier 3 Domain Router: classify a request into 1-2 domains and inject only those domains'
   tool schemas (3-6 max) plus the tools.discover meta-tool. Never traps the model. */
import type { AttachmentManifestEntry, PrivacyMode } from '../types';

export type DomainId = 'workspace' | 'docs' | 'sheets' | 'pdf_files' | 'image_studio' | 'image_gen' | 'text_tools' | 'web' | 'docgen' | 'slides';

export const DOMAIN_TOOLS: Record<DomainId, string[]> = {
  workspace: ['people.search', 'people.get', 'branding.get_profile', 'invoice.create_complete', 'docs.generate_for_person'],
  docs: ['doc_intent.interpret', 'doc_intent.create_dynamic', 'doc_intent.edit_active', 'doc_intent.validate', 'docs.generate_for_person', 'docs.bulk_generate'],
  sheets: ['sheet.create', 'sheet.apply_patch', 'sheet.query', 'sheet.audit_formulas', 'sheet.export'],
  pdf_files: ['pdf.scan_and_extract', 'pdf.merge', 'pdf.split', 'pdf.extract_pages', 'pdf.rotate', 'pdf.compress'],
  image_studio: ['image_studio.process', 'image_studio.batch', 'file.create_zip'],
  image_gen: ['image_gen.create'],
  text_tools: ['text.transform'],
  web: ['web.search', 'web.read_url'],
  docgen: ['set_theme', 'get_outline_summary', 'inspect_layout', 'request_media_slot', 'doc_create_outline', 'doc_append_blocks', 'doc_add_table', 'doc_add_visual', 'doc_patch_block'],
  slides: ['set_theme', 'get_outline_summary', 'inspect_layout', 'request_media_slot', 'slide_create_outline', 'slide_create', 'slide_patch_zone', 'slide_split', 'slide_add_visual'],
};

export const DOMAIN_LABELS: Record<DomainId, string> = {
  workspace: 'Workspace (people, branding, invoicing)',
  docs: 'Documents (letters, payslips, certificates, bulk)',
  sheets: 'Spreadsheets (formula-first grids, CSV/XLSX import and export)',
  pdf_files: 'PDF files (extract, OCR, merge, split, rotate, compress)',
  image_studio: 'Image Studio (crop, resize, convert, batch ZIP, compress, background removal)',
  image_gen: 'Local image generation (experimental)',
  text_tools: 'Text tools (clean, format, keywords, readability stats)',
  web: 'Web search and page reading',
  docgen: 'Documents (structured generation with deterministic pagination)',
  slides: 'Presentations (structured slides with deterministic layout)',
};

const DOMAIN_PATTERNS: Array<{ domain: DomainId; re: RegExp; weight: number }> = [
  { domain: 'workspace', re: /\b(invoice|invoicing|bill|receipt|gst|vat|quotation|proforma|customer|client|vendor|people\s+roster|my\s+people|search\s+people|open\s+people|manage\s+people|team\s*members?|employees?|staff|roster|brand|branding|letterhead|logo|company profile|gstin)\b/i, weight: 2 },
  { domain: 'docs', re: /\b(payslip|salary slip|joining letter|offer letter|relieving|experience letter|termination|nda|agreement|contract|letter|certificate|bonafide|marksheet|document|invitation|rsvp|announcement|circular|agenda|memo|proposal|report|form|bulk|rows|template)\b/i, weight: 2 },
  { domain: 'sheets', re: /\b(spreadsheet|spreadsheets|sheet|sheets|excel|xlsx|csv|workbook|expense tracker|invoice ledger|monthly budget|payroll sheet|inventory tracker|attendance sheet|sales pipeline|project tracker|formula|formulas|sum|totals?|gst totals|column|columns|append rows?|add rows?)\b/i, weight: 3 },
  { domain: 'pdf_files', re: /\b(pdf|pdfs|merge|combine|split|rotate|extract\s+(?:text|pages)|ocr|scan(?:ned)?|pages?)\b/i, weight: 2 },
  { domain: 'image_studio', re: /\b(image|images|photo|photos|picture|webp|thumbnail|zip|batch|convert|background|bg removal|remove bg|crop|resize|compress|upscale|stitch|erase|metadata|exif|passport photo)\b/i, weight: 2 },
  { domain: 'image_gen', re: /\b(generate (?:an? )?(?:image|picture|photo|illustration|artwork)|create (?:an? )?(?:image|picture|illustration|artwork)|draw (?:me|an? )|imagine)\b/i, weight: 3 },
  { domain: 'text_tools', re: /\b(keywords?|word\s*count|readability|dedupe|deduplicate|sort\s+lines|slugify|clean\s+(?:spacing|text)|format\s+bullets)\b/i, weight: 2 },
  { domain: 'web', re: /\b(search (?:the )?(?:web|internet|online)|look up online|latest news|current price|website|webpage|read (?:this )?(?:url|page|link)|https?:\/\/|browse|google)\b/i, weight: 2 },
  { domain: 'slides', re: /\b(presentation|slide\s*deck|slides?|deck|pitch\s*deck|keynote|powerpoint|pptx)\b/i, weight: 4 },
  { domain: 'docgen', re: /\b(create|make|generate|write|draft|prepare|build|compose)\b[^.\n]{0,70}\b(document|report|memo|proposal|white\s*paper|whitepaper|manual|guide|article|brief|handbook|policy|specification)\b/i, weight: 4 },
];

export interface DomainRoute {
  domains: DomainId[];
  scores: Record<string, number>;
}

export function routeDomains(text: string, attachments: AttachmentManifestEntry[] = [], privacyMode: PrivacyMode = 'local-first'): DomainRoute {
  const source = String(text || '');
  const scores: Record<string, number> = {};
  DOMAIN_PATTERNS.forEach(({ domain, re, weight }) => {
    const matches = source.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`));
    if (matches && matches.length) scores[domain] = (scores[domain] || 0) + weight + Math.min(3, matches.length - 1);
  });
  // Explicit image-generation intent wins over the plain image domain.
  if (scores.image_gen) scores.image_gen += 2;
  for (const att of attachments) {
    if (att.kind === 'pdf') scores.pdf_files = (scores.pdf_files || 0) + 2;
    else if (att.kind === 'csv' || att.kind === 'xlsx') scores.sheets = (scores.sheets || 0) + 4;
    else if (att.kind === 'image') scores.image_studio = (scores.image_studio || 0) + 1;
  }
  if (privacyMode === 'air-gapped') delete scores.web;
  const ranked = Object.entries(scores)
    .filter(([domain, score]) => score > 0 && domain in DOMAIN_TOOLS)
    .sort((a, b) => b[1] - a[1]);
  if ((scores.slides || 0) >= 4) return { domains: ['slides'], scores };
  if ((scores.docgen || 0) >= 4) return { domains: ['docgen'], scores };
  const domains: DomainId[] = [];
  ranked.forEach(([domain], idx) => {
    if (idx < 2) domains.push(domain as DomainId);
  });
  if (!domains.length) {
    // Default: workspace + docs covers most Quiktools requests.
    domains.push('workspace', 'docs');
  }
  // Ensure docs travels with workspace when only workspace matched and the request is document-like.
  if (domains.length === 1 && domains[0] === 'workspace' && /\b(document|letter|draft|make|create|generate|prepare)\b/i.test(source)) {
    domains.push('docs');
  }
  // Spreadsheet requests also keep docs available for the Create in Bulk handoff.
  if (domains.includes('sheets') && !domains.includes('docs') && domains.length < 2) {
    domains.push('docs');
  }
  return { domains: domains.slice(0, 2), scores };
}

/** Tools to expose for the routed domains (deduplicated, capped at 6 + tools.discover). */
export function toolsForDomains(domains: DomainId[], privacyMode: PrivacyMode, available: Set<string>): string[] {
  const names: string[] = [];
  domains.forEach((domain) => {
    if (domain === 'web' && privacyMode === 'air-gapped') return;
    DOMAIN_TOOLS[domain].forEach((name) => {
      if (available.has(name) && !names.includes(name)) names.push(name);
    });
  });
  return names.slice(0, 9);
}
