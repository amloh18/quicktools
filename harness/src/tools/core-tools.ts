/* Core tool definitions (workspace, docs, PDF). Later phases add image, web, and image-gen tools. */
import type { ToolDef, ToolResult } from './types';
import {
  peopleSearchSchema, peopleGetSchema, brandingGetProfileSchema,
  invoiceCreateCompleteSchema, docsGenerateForPersonSchema, docsBulkGenerateSchema,
  pdfScanExtractSchema, pdfMergeSchema, emailSignatureCreateSchema, type EmailSignatureArgs,
} from './schemas';
import {
  peopleSearch, peopleGet, brandingGetProfile, invoiceCreateComplete,
  docsGenerateForPerson, docsBulkGenerate, pdfScanAndExtract, pdfMerge,
} from './workflows';

export const CORE_TOOLS: ToolDef[] = [
  {
    name: 'people.search',
    description: 'Search people (team members) in the workspace by name, code, email, role or department. Use this before creating documents or invoices for a person.',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['workspace', 'docs'],
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Name, code, email, role or department text to search' },
        limit: { type: 'integer', minimum: 1, maximum: 20, description: 'Maximum matches to return (default 5)' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    zod: peopleSearchSchema,
    execute: peopleSearch,
  },
  {
    name: 'people.get',
    description: 'Get one person from the workspace by id or name. Returns their details (designation, department, contact fields).',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['workspace', 'docs'],
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Person id, for example emp_mira' },
        name: { type: 'string', description: 'Person name to look up' },
      },
      additionalProperties: false,
    },
    zod: peopleGetSchema,
    execute: peopleGet,
  },
  {
    name: 'branding.get_profile',
    description: 'Get the workspace branding profile (company name, address, tax ids, contact details) used on letters and invoices.',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['workspace', 'docs'],
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    zod: brandingGetProfileSchema,
    execute: brandingGetProfile,
  },
  {
    name: 'invoice.create_complete',
    aliases: ['invoice', 'invoices', 'create invoice', 'create an invoice', 'bill', 'billing'],
    description: 'Create a complete draft invoice or bill end to end: looks up the person/customer, applies branding, picks the next invoice number, validates totals and tax, saves a draft, and returns a rendered invoice artifact. Use for requests like "create an invoice for Mira Patel for website design 1200 and hosting 200".',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['workspace'],
    composite: true,
    pipeline: ['people.search', 'branding.get_profile', 'next invoice number', 'validate totals', 'save draft', 'render artifact'],
    parameters: {
      type: 'object',
      properties: {
        person: { type: 'string', description: 'Person name in the workspace, or customer name' },
        customerName: { type: 'string', description: 'Customer name if not a workspace person' },
        kind: { type: 'string', enum: ['invoice', 'bill'], description: 'invoice (default) or bill' },
        currency: { type: 'string', description: '3-letter currency code like INR or USD (optional)' },
        regionId: { type: 'string', description: '2-letter tax region id like IN or US (optional)' },
        items: {
          type: 'array',
          minItems: 1,
          maxItems: 50,
          items: {
            type: 'object',
            properties: {
              description: { type: 'string' },
              quantity: { type: 'number', minimum: 0 },
              unitPrice: { type: 'number', minimum: 0 },
              taxRate: { type: 'number', minimum: 0, maximum: 60 },
            },
            required: ['description'],
            additionalProperties: false,
          },
        },
        dueInDays: { type: 'integer', minimum: 0, maximum: 365 },
        notes: { type: 'string' },
        idempotencyKey: { type: 'string', description: 'Stable key to prevent duplicate drafts' },
      },
      required: ['items'],
      additionalProperties: false,
    },
    zod: invoiceCreateCompleteSchema,
    execute: invoiceCreateComplete,
  },
  {
    name: 'docs.generate_for_person',
    description: 'Create a draft document (joining letter, payslip, offer letter, NDA, certificate and more) for a workspace person: loads their record, applies branding, fills the template fields, saves a versioned draft, and returns a rendered artifact.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['docs', 'workspace'],
    composite: true,
    pipeline: ['people.get', 'branding.get_profile', 'load template', 'fill fields', 'save draft', 'render artifact'],
    parameters: {
      type: 'object',
      properties: {
        person: { type: 'string', description: 'Person name in the workspace' },
        employeeId: { type: 'string', description: 'Person id from people.search' },
        type: { type: 'string', description: 'Template id or name, for example joining, offer, payslip, experience, relieving, nda, bonafide, salary_certificate' },
        fields: { type: 'object', additionalProperties: { type: ['string', 'number', 'boolean'] }, description: 'Extra template field values keyed by field id' },
        subject: { type: 'string' },
        date: { type: 'string', description: 'Document date in YYYY-MM-DD' },
      },
      required: ['type'],
      additionalProperties: false,
    },
    zod: docsGenerateForPersonSchema,
    execute: docsGenerateForPerson,
  },
  {
    name: 'docs.bulk_generate',
    description: 'Create many documents from a CSV/XLSX attachment or a rows array: validates headers, previews the first 3 rows, renders every document, and returns one ZIP artifact. Asks for confirmation when the row count is more than 10.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['docs'],
    composite: true,
    pipeline: ['parse CSV/XLSX', 'validate headers', 'preview 3 rows', 'confirm if >10', 'batch render', 'ZIP'],
    parameters: {
      type: 'object',
      properties: {
        type: { type: 'string', description: 'Template id, for example joining, experience, bonafide' },
        attachmentId: { type: 'string', description: 'Id of an attached CSV/XLSX file' },
        rows: {
          type: 'array',
          maxItems: 300,
          items: { type: 'object', additionalProperties: { type: ['string', 'number', 'boolean'] } },
        },
      },
      required: ['type'],
      additionalProperties: false,
    },
    zod: docsBulkGenerateSchema,
    execute: docsBulkGenerate,
  },
  {
    name: 'pdf.scan_and_extract',
    description: 'Read an attached PDF locally: extract text (with OCR fallback for scanned pages), index it, and return a structured summary with fields, amounts and dates. Read-only.',
    aliases: ['pdf scan', 'scan pdf', 'scanned pdf', 'extract from pdf', 'ocr pdf', 'extract the total'],
    permission: 'read',
    executionLocation: 'browser',
    domains: ['pdf_files'],
    composite: true,
    pipeline: ['extract text / OCR fallback', 'index chunks', 'extract fields', 'summarise'],
    parameters: {
      type: 'object',
      properties: {
        attachmentId: { type: 'string', description: 'Id of the attached PDF from the attachment manifest' },
        fields: { type: 'array', items: { type: 'string' }, maxItems: 20, description: 'Field names to focus on, for example Invoice Number, Total, Date' },
      },
      required: ['attachmentId'],
      additionalProperties: false,
    },
    zod: pdfScanExtractSchema,
    execute: pdfScanAndExtract,
  },
  {
    name: 'pdf.merge',
    description: 'Merge two or more attached PDF files, in the given order, into one new PDF artifact. The original files stay unchanged.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['pdf_files'],
    composite: true,
    pipeline: ['read attached PDFs', 'merge pages in order', 'create PDF artifact'],
    parameters: {
      type: 'object',
      properties: {
        attachmentIds: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 40, description: 'Attachment ids of the PDFs in the desired order' },
      },
      required: ['attachmentIds'],
      additionalProperties: false,
    },
    zod: pdfMergeSchema,
    execute: pdfMerge,
  },
  {
    name: 'email_signature.create',
    description: 'Create a copy-ready inline-CSS HTML email signature for Gmail or Outlook from a name, role, company, contact details, links and brand colour.',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['workspace', 'docs'],
    aliases: ['email signature', 'email signature generator', 'create email signature', 'signature generator'],
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Full name shown in the signature' },
        role: { type: 'string', description: 'Job title or role' },
        company: { type: 'string', description: 'Company name' },
        email: { type: 'string' },
        phone: { type: 'string' },
        website: { type: 'string' },
        linkedin: { type: 'string', description: 'LinkedIn profile URL' },
        accent: { type: 'string', description: 'Brand colour as a hex value, for example #1f6feb' },
        layout: { type: 'string', enum: ['stacked', 'split'], description: 'Signature layout (default stacked)' },
      },
      required: ['name'],
      additionalProperties: false,
    },
    zod: emailSignatureCreateSchema,
    execute: async (args: EmailSignatureArgs): Promise<ToolResult> => {
      const esc = (v: unknown) => String(v == null ? '' : v)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const accent = args.accent || '#1f6feb';
      const lines: string[] = [];
      lines.push(`<strong style="font-size:15px;color:#111827">${esc(args.name)}</strong>`);
      if (args.role) lines.push(`<span style="color:#4b5563">${esc(args.role)}</span>`);
      if (args.company) lines.push(`<span style="color:#4b5563">${esc(args.company)}</span>`);
      const contact: string[] = [];
      if (args.email) contact.push(`<a href="mailto:${esc(args.email)}" style="color:${esc(accent)};text-decoration:none">${esc(args.email)}</a>`);
      if (args.phone) contact.push(`<a href="tel:${esc(args.phone).replace(/[^+0-9]/g, '')}" style="color:${esc(accent)};text-decoration:none">${esc(args.phone)}</a>`);
      if (args.website) contact.push(`<a href="${esc(args.website)}" style="color:${esc(accent)};text-decoration:none">${esc(args.website)}</a>`);
      if (args.linkedin) contact.push(`<a href="${esc(args.linkedin)}" style="color:${esc(accent)};text-decoration:none">LinkedIn</a>`);
      const body = lines.join('<br />') + (contact.length ? `<br /><span style="color:#6b7280;font-size:12px">${contact.join(' · ')}</span>` : '');
      const html = `<table cellpadding="0" cellspacing="0" role="presentation" style="font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.5;color:#111827"><tr><td style="padding:0 12px 0 0;border-${args.layout === 'split' ? 'right' : 'bottom'}:2px solid ${esc(accent)}"></td><td>${body}</td></tr></table>`;
      return {
        ok: true,
        summary: `Created an HTML email signature for ${args.name}. Paste the HTML from the result into Gmail or Outlook signature settings, or edit the layout in the Email Signature builder.`,
        data: { html },
      };
    },
  },
];
