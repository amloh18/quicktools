/* Tier 3 Domain Router: classify a request into 1-2 domains and inject only those domains'
   tool schemas (3-6 max) plus the tools.discover meta-tool. Never traps the model. */
import type { AttachmentManifestEntry, PrivacyMode } from '../types';

export type DomainId = 'workspace' | 'docs' | 'sheets' | 'pdf_files' | 'image_studio' | 'image_gen' | 'web';

export const DOMAIN_TOOLS: Record<DomainId, string[]> = {
  workspace: ['people.search', 'people.get', 'branding.get_profile', 'invoice.create_complete', 'docs.generate_for_person'],
  docs: ['people.search', 'docs.generate_for_person', 'docs.bulk_generate'],
  sheets: ['sheet.create', 'sheet.apply_patch', 'sheet.query', 'sheet.audit_formulas', 'sheet.export'],
  pdf_files: ['pdf.scan_and_extract', 'pdf.merge'],
  image_studio: ['image_studio.process'],
  image_gen: ['image_gen.create'],
  web: ['web.search', 'web.read_url'],
};

export const DOMAIN_LABELS: Record<DomainId, string> = {
  workspace: 'Workspace (people, branding, invoicing)',
  docs: 'Documents (letters, payslips, certificates, bulk)',
  sheets: 'Spreadsheets (formula-first grids, CSV/XLSX import and export)',
  pdf_files: 'PDF files (extract, OCR, merge)',
  image_studio: 'Image Studio (crop, resize, compress, background removal)',
  image_gen: 'Local image generation (experimental)',
  web: 'Web search and page reading',
};

const DOMAIN_PATTERNS: Array<{ domain: DomainId; re: RegExp; weight: number }> = [
  { domain: 'workspace', re: /\b(invoice|invoicing|bill|receipt|gst|vat|quotation|proforma|customer|client|vendor|people|person|employee|team|staff|brand|branding|letterhead|logo|company profile|gstin)\b/i, weight: 2 },
  { domain: 'docs', re: /\b(payslip|salary slip|joining letter|offer letter|relieving|experience letter|termination|nda|agreement|contract|letter|certificate|bonafide|marksheet|document|form|bulk|rows|template)\b/i, weight: 2 },
  { domain: 'sheets', re: /\b(spreadsheet|spreadsheets|sheet|sheets|excel|xlsx|csv|workbook|expense tracker|invoice ledger|monthly budget|payroll sheet|inventory tracker|attendance sheet|sales pipeline|project tracker|formula|formulas|sum|totals?|gst totals|column|columns|append rows?|add rows?)\b/i, weight: 3 },
  { domain: 'pdf_files', re: /\b(pdf|pdfs|merge|combine|extract text|ocr|scan(?:ned)?|pages?)\b/i, weight: 2 },
  { domain: 'image_studio', re: /\b(image|photo|picture|background|bg removal|remove bg|crop|resize|compress|upscale|stitch|erase|metadata|exif|passport photo)\b/i, weight: 2 },
  { domain: 'image_gen', re: /\b(generate (?:an? )?(?:image|picture|photo|illustration|artwork)|create (?:an? )?(?:image|picture|illustration|artwork)|draw (?:me|an? )|imagine)\b/i, weight: 3 },
  { domain: 'web', re: /\b(search (?:the )?(?:web|internet|online)|look up online|latest news|current price|website|webpage|read (?:this )?(?:url|page|link)|https?:\/\/|browse|google)\b/i, weight: 2 },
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
  return names.slice(0, 6);
}
