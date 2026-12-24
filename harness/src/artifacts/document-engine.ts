/* Universal Document Engine: one DocumentBlueprint contract for every document
   (built-in catalogue templates, invoices, and ad-hoc custom documents).
   Pure logic only — DOM rendering lives in renderCustomDocHtml (safe string output). */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { z } from 'zod';
import { escapeHtml } from '../util/misc';
import { UndoStack, UNDO_LIMIT } from './undo';
import {
  academicRecordSchema,
  contentBlockSchema,
  designSpecSchema,
  DOCUMENT_FAMILIES,
  identityCardSchema,
  type AcademicRecordData,
  type ContentBlock,
  type DesignSpec,
  type DocumentFamily,
  type IdentityCardData,
} from '../composition/types';

export { UndoStack, UNDO_LIMIT };

export type FieldType = 'text' | 'textarea' | 'number' | 'currency' | 'date' | 'select' | 'checkbox' | 'table' | 'signature' | 'image';

export interface BlueprintFieldOption {
  label: string;
  value: string;
}

export interface BlueprintField {
  key: string;
  label: string;
  tab: 'branding' | 'details' | 'body' | 'stamp';
  type: FieldType;
  required?: boolean;
  canonicalKey?: string;
  placeholder?: string;
  helpText?: string;
  group?: string;
  visibleWhen?: { fieldId: string; equals: unknown };
  validation?: Record<string, unknown>;
  options?: Array<string | BlueprintFieldOption>;
  columns?: Array<{ key: string; label: string; type: 'text' | 'number' | 'currency' }>;
}

export interface BlueprintSection {
  id: string;
  heading?: string;
  bodyTemplate: string;
}

export interface DocumentBlueprint {
  id: string;
  kind: 'document';
  docType: string;
  title: string;
  templateId: string;
  fields: BlueprintField[];
  values: Record<string, unknown>;
  sections: BlueprintSection[];
  userTouchedFields: string[];
  version: number;
  mode?: 'dynamic' | 'template';
  purpose?: string;
  recipient?: string;
  hideBrandHeader?: boolean;
  documentFamily?: DocumentFamily;
  design?: DesignSpec;
  blocks?: ContentBlock[];
  academicRecord?: AcademicRecordData;
  identityCard?: IdentityCardData;
}

/* ------------------------------- Zod schemas ------------------------------- */

export const fieldTypeSchema = z.enum(['text', 'textarea', 'number', 'currency', 'date', 'select', 'checkbox', 'table', 'signature', 'image']);

export const blueprintFieldSchema = z.object({
  key: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(160),
  tab: z.enum(['branding', 'details', 'body', 'stamp']),
  type: fieldTypeSchema,
  required: z.boolean().optional(),
  canonicalKey: z.string().trim().min(1).max(80).optional(),
  placeholder: z.string().max(200).optional(),
  helpText: z.string().max(300).optional(),
  group: z.string().max(80).optional(),
  visibleWhen: z.object({
    fieldId: z.string().trim().min(1).max(80),
    equals: z.union([z.string(), z.number(), z.boolean(), z.null()]),
  }).strict().optional(),
  validation: z.record(z.string(), z.unknown()).optional(),
  options: z.array(z.union([
    z.string().max(200),
    z.object({ label: z.string().max(200), value: z.string().max(200) }).strict(),
  ])).max(120).optional(),
  columns: z.array(z.object({
    key: z.string().trim().min(1).max(60),
    label: z.string().trim().min(1).max(120),
    type: z.enum(['text', 'number', 'currency']),
  }).strict()).max(30).optional(),
}).strict();

export const blueprintSectionSchema = z.object({
  id: z.string().trim().min(1).max(80),
  heading: z.string().max(240).optional(),
  bodyTemplate: z.string().max(20000),
}).strict();

const primitiveValue = z.union([z.string().max(100000), z.number(), z.boolean(), z.null()]);
const tableValue = z.array(z.record(z.string(), z.union([z.string().max(4000), z.number(), z.boolean(), z.null()]))).max(500);

export const documentBlueprintSchema = z.object({
  id: z.string().trim().min(1).max(120),
  kind: z.literal('document'),
  docType: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(200),
  templateId: z.string().trim().min(1).max(80),
  fields: z.array(blueprintFieldSchema).max(220),
  values: z.record(z.string(), z.union([primitiveValue, tableValue])),
  sections: z.array(blueprintSectionSchema).max(120),
  userTouchedFields: z.array(z.string().trim().min(1).max(100)).max(500),
  version: z.number().int().min(0).max(1000000),
  mode: z.enum(['dynamic', 'template']).optional(),
  purpose: z.string().max(400).optional(),
  recipient: z.string().max(200).optional(),
  hideBrandHeader: z.boolean().optional(),
  documentFamily: z.enum(DOCUMENT_FAMILIES).optional(),
  design: designSpecSchema.optional(),
  blocks: z.array(contentBlockSchema).max(120).optional(),
  academicRecord: academicRecordSchema.optional(),
  identityCard: identityCardSchema.optional(),
}).strict();

const patchValue = z.union([z.string().max(8000), z.number(), z.boolean(), z.null()]);

export const documentPatchSchema = z.object({
  fields: z.record(z.string().trim().min(1).max(100), patchValue).optional(),
  sections: z.array(z.object({
    id: z.string().trim().min(1).max(80),
    heading: z.string().max(240).optional(),
    bodyTemplate: z.string().max(20000).optional(),
  }).strict()).max(40).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  templateId: z.string().trim().min(1).max(80).optional(),
}).strict().refine(
  (v) => Boolean((v.fields && Object.keys(v.fields).length) || (v.sections && v.sections.length) || v.title || v.templateId),
  { message: 'Provide at least one field, section, title or template change.' },
);

export type DocumentPatch = z.infer<typeof documentPatchSchema>;

export function validateDocumentBlueprint(input: unknown): { ok: boolean; blueprint?: DocumentBlueprint; error?: string } {
  const parsed = documentBlueprintSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
  return { ok: true, blueprint: parsed.data as DocumentBlueprint };
}

export function validateDocumentPatch(input: unknown): { ok: boolean; patch?: DocumentPatch; error?: string } {
  const parsed = documentPatchSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
  return { ok: true, patch: parsed.data };
}

/* --------------------------- Canonical bindings --------------------------- */

export interface CanonicalBrandField {
  key: string;
  label: string;
  canonicalKey: string;
  brandKey: string;
  type: FieldType;
}

export interface CanonicalPersonField {
  key: string;
  label: string;
  canonicalKey: string;
  personKey: string;
  type: FieldType;
}

export const CANONICAL_BRAND_FIELDS: CanonicalBrandField[] = [
  { key: 'issuer.name', label: 'Issuer / company name', canonicalKey: 'branding.companyName', brandKey: 'name', type: 'text' },
  { key: 'issuer.legalName', label: 'Issuer legal name', canonicalKey: 'branding.legalName', brandKey: 'legalName', type: 'text' },
  { key: 'issuer.address', label: 'Issuer address', canonicalKey: 'branding.address', brandKey: 'address', type: 'textarea' },
  { key: 'issuer.city', label: 'Issuer city', canonicalKey: 'branding.city', brandKey: 'city', type: 'text' },
  { key: 'issuer.email', label: 'Issuer email', canonicalKey: 'branding.email', brandKey: 'email', type: 'text' },
  { key: 'issuer.phone', label: 'Issuer phone', canonicalKey: 'branding.phone', brandKey: 'phone', type: 'text' },
  { key: 'issuer.website', label: 'Issuer website', canonicalKey: 'branding.website', brandKey: 'website', type: 'text' },
  { key: 'issuer.gstin', label: 'Issuer GSTIN / Tax ID', canonicalKey: 'branding.gstin', brandKey: 'gstin', type: 'text' },
  { key: 'issuer.pan', label: 'Issuer PAN', canonicalKey: 'branding.pan', brandKey: 'pan', type: 'text' },
  { key: 'issuer.cin', label: 'Issuer CIN / Reg. ID', canonicalKey: 'branding.cin', brandKey: 'cin', type: 'text' },
  { key: 'issuer.signatory', label: 'Authorised signatory', canonicalKey: 'branding.signatoryName', brandKey: 'signatoryName', type: 'text' },
  { key: 'issuer.signatoryRole', label: 'Signatory role', canonicalKey: 'branding.signatoryRole', brandKey: 'signatoryRole', type: 'text' },
];

export const CANONICAL_PERSON_FIELDS: CanonicalPersonField[] = [
  { key: 'recipient.name', label: 'Recipient name', canonicalKey: 'person.fullName', personKey: 'name', type: 'text' },
  { key: 'recipient.email', label: 'Recipient email', canonicalKey: 'person.email', personKey: 'email', type: 'text' },
  { key: 'recipient.phone', label: 'Recipient phone', canonicalKey: 'person.phone', personKey: 'phone', type: 'text' },
  { key: 'recipient.designation', label: 'Designation', canonicalKey: 'person.designation', personKey: 'designation', type: 'text' },
  { key: 'recipient.department', label: 'Department', canonicalKey: 'person.department', personKey: 'department', type: 'text' },
  { key: 'recipient.code', label: 'Employee / reference code', canonicalKey: 'person.code', personKey: 'code', type: 'text' },
  { key: 'recipient.address', label: 'Recipient address', canonicalKey: 'person.address', personKey: 'address', type: 'textarea' },
];

export interface CanonicalContext {
  brand?: Record<string, unknown>;
  person?: Record<string, unknown>;
}

export function canonicalBindingValue(canonicalKey: string | undefined, ctx: CanonicalContext): string {
  if (!canonicalKey) return '';
  const [scope, ...rest] = canonicalKey.split('.');
  const prop = rest.join('.');
  if (!prop) return '';
  if (scope === 'branding') {
    const b = ctx.brand || {};
    const map: Record<string, string> = { companyName: 'name', legalName: 'legalName', address: 'address', city: 'city', email: 'email', phone: 'phone', website: 'website', gstin: 'gstin', pan: 'pan', cin: 'cin', signatoryName: 'signatoryName', signatoryRole: 'signatoryRole', tagline: 'tagline', footerNote: 'footerNote', accent: 'accent' };
    const key = map[prop] || prop;
    const v = b[key];
    return v == null ? '' : String(v);
  }
  if (scope === 'person') {
    const p = ctx.person || {};
    const map: Record<string, string> = { fullName: 'name', email: 'email', phone: 'phone', designation: 'designation', department: 'department', code: 'code', address: 'address', doj: 'doj', dol: 'dol', pan: 'pan' };
    const key = map[prop] || prop;
    const v = p[key];
    return v == null ? '' : String(v);
  }
  return '';
}

export interface CanonicalFieldAddition {
  field: BlueprintField;
  value: string;
}

/** Adds the canonical Branding + People fields that are not already in the blueprint. */
export function canonicalFieldsFor(ctx: CanonicalContext, includePerson = true): CanonicalFieldAddition[] {
  const out: CanonicalFieldAddition[] = [];
  CANONICAL_BRAND_FIELDS.forEach((f) => {
    out.push({
      field: { key: f.key, label: f.label, tab: 'branding', type: f.type, canonicalKey: f.canonicalKey },
      value: canonicalBindingValue(f.canonicalKey, ctx),
    });
  });
  if (includePerson) {
    CANONICAL_PERSON_FIELDS.forEach((f) => {
      out.push({
        field: { key: f.key, label: f.label, tab: 'details', type: f.type, canonicalKey: f.canonicalKey },
        value: canonicalBindingValue(f.canonicalKey, ctx),
      });
    });
  }
  return out;
}

export interface BuildBlueprintInput {
  id: string;
  docType: string;
  title: string;
  templateId?: string;
  fields?: BlueprintField[];
  values?: Record<string, unknown>;
  sections?: BlueprintSection[];
  userTouchedFields?: string[];
  version?: number;
}

/** Builds a schema-validated DocumentBlueprint. Canonical fields are appended when missing. */
export function buildDocumentBlueprint(input: BuildBlueprintInput, ctx: CanonicalContext = {}): DocumentBlueprint {
  const fields: BlueprintField[] = (input.fields || []).map((f) => ({
    key: f.key,
    label: f.label,
    tab: f.tab || 'details',
    type: f.type || 'text',
    ...(f.required ? { required: true } : {}),
    ...(f.canonicalKey ? { canonicalKey: f.canonicalKey } : {}),
    ...(f.options ? { options: f.options.slice() } : {}),
    ...(f.columns ? { columns: f.columns.map((c) => ({ ...c })) } : {}),
  }));
  const values: Record<string, unknown> = { ...(input.values || {}) };
  const have = new Set(fields.map((f) => f.key));
  const includePerson = !/invoice|bill/i.test(input.docType);
  canonicalFieldsFor(ctx, includePerson).forEach(({ field, value }) => {
    if (have.has(field.key)) {
      if (isEmptyValue(values[field.key]) && value) values[field.key] = value;
      return;
    }
    fields.push(field);
    if (!isEmptyValue(values[field.key])) return;
    values[field.key] = value || '';
  });
  // Fields that declare a canonicalKey inherit the bound value when empty.
  fields.forEach((f) => {
    if (!f.canonicalKey) return;
    if (!isEmptyValue(values[f.key])) return;
    const bound = canonicalBindingValue(f.canonicalKey, ctx);
    if (bound) values[f.key] = bound;
  });
  const blueprint: DocumentBlueprint = {
    id: input.id,
    kind: 'document',
    docType: input.docType,
    title: input.title,
    templateId: input.templateId || 'classic',
    fields,
    values,
    sections: (input.sections || []).map((s) => ({ ...s })),
    userTouchedFields: Array.from(new Set(input.userTouchedFields || [])),
    version: input.version ?? 0,
  };
  return blueprint;
}

export function isEmptyValue(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return Object.keys(v as Record<string, unknown>).length === 0;
  return false;
}

/** Fills only empty canonical-bound fields from Branding / People stores. */
export function applyCanonicalBindings(bp: DocumentBlueprint, ctx: CanonicalContext): DocumentBlueprint {
  const next: DocumentBlueprint = { ...bp, values: { ...bp.values }, fields: bp.fields.map((f) => ({ ...f })), userTouchedFields: bp.userTouchedFields.slice() };
  let changed = false;
  next.fields.forEach((f) => {
    if (!f.canonicalKey) return;
    if (!isEmptyValue(next.values[f.key])) return;
    const bound = canonicalBindingValue(f.canonicalKey, ctx);
    if (bound) { next.values[f.key] = bound; changed = true; }
  });
  if (changed) next.version += 1;
  return changed ? next : bp;
}

/* ------------------------------ Patch applying ----------------------------- */

export interface PatchConflict {
  key: string;
  label: string;
  current: unknown;
  proposed: unknown;
}

export interface DocumentPatchResult {
  ok: boolean;
  error?: string;
  blueprint: DocumentBlueprint;
  changedFields: string[];
  changedSections: string[];
  conflicts: PatchConflict[];
  skipped: string[];
}

export interface ApplyPatchOptions {
  force?: boolean;
}

function cloneBlueprint(bp: DocumentBlueprint): DocumentBlueprint {
  return {
    ...bp,
    fields: bp.fields.map((f) => ({ ...f })),
    values: { ...bp.values },
    sections: bp.sections.map((s) => ({ ...s })),
    userTouchedFields: bp.userTouchedFields.slice(),
  };
}

function fieldLabelOf(bp: DocumentBlueprint, key: string): string {
  const f = bp.fields.find((x) => x.key === key);
  if (f) return f.label;
  return key.replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Applies a strict Zod-validated patch. Never silently overwrites userTouchedFields. */
export function applyDocumentPatch(bp: DocumentBlueprint, rawPatch: unknown, opts: ApplyPatchOptions = {}): DocumentPatchResult {
  const check = validateDocumentPatch(rawPatch);
  if (!check.ok || !check.patch) {
    return { ok: false, error: check.error || 'Invalid document patch.', blueprint: bp, changedFields: [], changedSections: [], conflicts: [], skipped: [] };
  }
  const patch = check.patch;
  const next = cloneBlueprint(bp);
  const changedFields: string[] = [];
  const changedSections: string[] = [];
  const conflicts: PatchConflict[] = [];
  const skipped: string[] = [];
  const touched = new Set(next.userTouchedFields);
  const known = new Map(next.fields.map((f) => [f.key, f]));

  if (patch.fields) {
    Object.entries(patch.fields).forEach(([key, proposed]) => {
      const field = known.get(key);
      if (!field) { skipped.push(key); return; }
      const current = next.values[key] ?? '';
      if (String(current ?? '') === String(proposed ?? '')) return;
      if (touched.has(key) && !opts.force) {
        conflicts.push({ key, label: field.label, current, proposed });
        return;
      }
      next.values[key] = proposed;
      if (opts.force) touched.delete(key);
      changedFields.push(key);
    });
  }

  if (patch.sections) {
    patch.sections.forEach((incoming) => {
      const idx = next.sections.findIndex((s) => s.id === incoming.id);
      if (idx >= 0) {
        const cur = next.sections[idx]!;
        if (incoming.bodyTemplate !== undefined) cur.bodyTemplate = incoming.bodyTemplate;
        if (incoming.heading !== undefined) cur.heading = incoming.heading;
        changedSections.push(incoming.id);
      } else if (incoming.bodyTemplate !== undefined) {
        next.sections.push({
          id: incoming.id,
          ...(incoming.heading !== undefined ? { heading: incoming.heading } : {}),
          bodyTemplate: incoming.bodyTemplate,
        });
        changedSections.push(incoming.id);
      }
    });
  }

  if (patch.title !== undefined) next.title = patch.title;
  if (patch.templateId !== undefined) next.templateId = patch.templateId;
  next.userTouchedFields = Array.from(touched);
  if (changedFields.length || changedSections.length || patch.title !== undefined || patch.templateId !== undefined) {
    next.version += 1;
  }
  return { ok: true, blueprint: next, changedFields, changedSections, conflicts, skipped };
}

/** Resolves an AI-vs-user conflict for one field: keep the user's value or accept the AI value. */
export function resolvePatchConflict(bp: DocumentBlueprint, key: string, choice: 'mine' | 'ai', proposed: unknown): DocumentBlueprint {
  const next = cloneBlueprint(bp);
  const touched = new Set(next.userTouchedFields);
  if (choice === 'ai') {
    next.values[key] = proposed;
    touched.delete(key);
  } else {
    touched.add(key);
  }
  next.userTouchedFields = Array.from(touched);
  next.version += 1;
  return next;
}

export function markUserTouched(bp: DocumentBlueprint, key: string, value?: unknown): DocumentBlueprint {
  const next = cloneBlueprint(bp);
  if (value !== undefined) next.values[key] = value;
  if (!next.userTouchedFields.includes(key)) next.userTouchedFields.push(key);
  return next;
}

/* -------------------------- Lossless template switch ----------------------- */

export interface TemplateSpec {
  id: string;
  title?: string;
  fields: BlueprintField[];
  sections: BlueprintSection[];
}

export interface TemplateSwitchResult {
  blueprint: DocumentBlueprint;
  preservedKeys: string[];
  droppedKeys: string[];
}

/** Switches templates while preserving matching keys and canonicalKey bindings. */
export function switchTemplateLossless(bp: DocumentBlueprint, template: TemplateSpec, ctx: CanonicalContext = {}): TemplateSwitchResult {
  const oldFields = bp.fields;
  const oldByCanonical = new Map<string, { value: unknown; touched: boolean }>();
  const touchedOld = new Set(bp.userTouchedFields);
  oldFields.forEach((f) => {
    if (!f.canonicalKey) return;
    const value = bp.values[f.key];
    if (!isEmptyValue(value) && !oldByCanonical.has(f.canonicalKey)) oldByCanonical.set(f.canonicalKey, { value, touched: touchedOld.has(f.key) });
  });

  const nextValues: Record<string, unknown> = {};
  const nextTouched = new Set<string>();
  const preservedKeys: string[] = [];
  const newFields = template.fields.map((f) => ({ ...f, ...(f.options ? { options: f.options.slice() } : {}) }));
  const newKeys = new Set(newFields.map((f) => f.key));

  newFields.forEach((f) => {
    if (Object.prototype.hasOwnProperty.call(bp.values, f.key)) {
      nextValues[f.key] = bp.values[f.key];
      if (!isEmptyValue(bp.values[f.key])) preservedKeys.push(f.key);
      if (touchedOld.has(f.key)) nextTouched.add(f.key);
      return;
    }
    if (f.canonicalKey) {
      const carried = oldByCanonical.get(f.canonicalKey);
      const bound = canonicalBindingValue(f.canonicalKey, ctx);
      const value = carried ? carried.value : (bound || '');
      if (value !== '' && value != null) { nextValues[f.key] = value; preservedKeys.push(f.key); }
      else nextValues[f.key] = '';
      if (carried && carried.touched) nextTouched.add(f.key);
      return;
    }
    nextValues[f.key] = '';
  });

  const droppedKeys = Object.keys(bp.values).filter((k) => !newKeys.has(k));
  const blueprint: DocumentBlueprint = {
    ...bp,
    title: template.title || bp.title,
    templateId: template.id,
    fields: newFields,
    values: nextValues,
    sections: template.sections.map((s) => ({ ...s })),
    userTouchedFields: Array.from(nextTouched),
    version: bp.version + 1,
  };
  return { blueprint, preservedKeys, droppedKeys };
}

/* ---------------------- Missing fields and placeholders -------------------- */

export interface MissingField {
  key: string;
  label: string;
  tab: BlueprintField['tab'];
  type: FieldType;
  kind: 'field' | 'placeholder';
}

export function missingRequiredFields(bp: DocumentBlueprint): MissingField[] {
  return bp.fields
    .filter((f) => f.required && isEmptyValue(bp.values[f.key]))
    .map((f) => ({ key: f.key, label: f.label, tab: f.tab, type: f.type, kind: 'field' as const }));
}

export function findPlaceholders(bp: DocumentBlueprint): string[] {
  const found = new Set<string>();
  const scan = (text: string): void => {
    const re = /\{\{\s*([\w.-]+)\s*\}\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (m[1]) found.add(m[1]);
    }
  };
  bp.sections.forEach((s) => scan(s.bodyTemplate || ''));
  bp.fields.forEach((f) => {
    const v = bp.values[f.key];
    if (f.tab === 'body' && typeof v === 'string') scan(v);
  });
  return Array.from(found);
}

export function missingPlaceholders(bp: DocumentBlueprint, resolvedTokens: Record<string, unknown> = {}): MissingField[] {
  const out: MissingField[] = [];
  const seen = new Set<string>();
  findPlaceholders(bp).forEach((token) => {
    if (seen.has(token)) return;
    const field = bp.fields.find((f) => f.key === token);
    const value = field ? bp.values[field.key] : resolvedTokens[token];
    if (!isEmptyValue(value)) return;
    seen.add(token);
    out.push({
      key: token,
      label: field ? field.label : token.replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      tab: field ? field.tab : 'details',
      type: field ? field.type : 'text',
      kind: 'placeholder',
    });
  });
  return out;
}

export interface ExportValidation {
  ok: boolean;
  missing: MissingField[];
  first?: MissingField;
}

/** Export validation guard: blocks export when required fields are empty. */
export function validateForExport(bp: DocumentBlueprint, opts: { includePlaceholders?: boolean } = {}): ExportValidation {
  const missing = missingRequiredFields(bp);
  if (opts.includePlaceholders) {
    missingPlaceholders(bp).forEach((m) => {
      if (!missing.some((x) => x.key === m.key)) missing.push(m);
    });
  }
  return { ok: missing.length === 0, missing, first: missing[0] };
}

/* ------------------------- Chat -> form extraction ------------------------ */

function humanize(key: string): string {
  return key.replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function normalizeText(s: string): string {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function coerceValue(field: BlueprintField, raw: string): string | number {
  let value = String(raw || '').trim();
  value = value.replace(/^["'“”]+|["'“”]+$/g, '').replace(/[.;]+$/, '').trim();
  if (field.type === 'number' || field.type === 'currency') {
    const cleaned = value.replace(/[^0-9.,-]/g, '').replace(/,/g, '');
    const n = Number(cleaned);
    if (cleaned !== '' && Number.isFinite(n)) return n;
    return value;
  }
  if (field.type === 'date') {
    const iso = parseDateInput(value);
    return iso || value;
  }
  return value;
}

export function parseDateInput(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const dmy = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    let y = Number(dmy[3]);
    if (y < 100) y += 2000;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  const mdyName = s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (mdyName) {
    const m = months.indexOf(mdyName[1]!.toLowerCase());
    if (m >= 0) return `${mdyName[3]}-${String(m + 1).padStart(2, '0')}-${String(Number(mdyName[2])).padStart(2, '0')}`;
  }
  const dmyName = s.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+),?\s+(\d{4})$/);
  if (dmyName) {
    const m = months.indexOf(dmyName[2]!.toLowerCase());
    if (m >= 0) return `${dmyName[3]}-${String(m + 1).padStart(2, '0')}-${String(Number(dmyName[1])).padStart(2, '0')}`;
  }
  return '';
}

export interface ExtractedDocumentPatch {
  patch: DocumentPatch;
  matchedKeys: string[];
  source: 'chat';
}

const FIELD_ALIASES: Array<{ match: RegExp; toField: (bp: DocumentBlueprint) => string }> = [
  { match: /\b(client|customer|buyer|recipient|to)\s*(?:name)?\b/i, toField: (bp) => pickFieldKey(bp, ['recipient.name', 'customer.name', 'customerName', 'clientName', 'name']) },
  { match: /\b(client|customer|buyer|recipient)\s*e-?mail\b/i, toField: (bp) => pickFieldKey(bp, ['recipient.email', 'customer.email', 'customerEmail', 'email']) },
  { match: /\b(company|issuer|from|our)\s*(?:name)?\b/i, toField: (bp) => pickFieldKey(bp, ['issuer.name', 'issuer.legalName']) },
  { match: /\b(due\s*date|payment\s*due)\b/i, toField: (bp) => pickFieldKey(bp, ['dueDate', 'paymentDueDate']) },
  { match: /\b(invoice|document|issue|letter)?\s*date\b/i, toField: (bp) => pickFieldKey(bp, ['date', 'invoice.date', 'issueDate']) },
  { match: /\b(amount|total|fee|fees|price|value|ctc|salary)\b/i, toField: (bp) => pickFieldKey(bp, ['amount', 'total', 'fees', 'ctc', 'salary', 'value']) },
  { match: /\b(reference|ref|ref\.? no)\b/i, toField: (bp) => pickFieldKey(bp, ['refNo', 'reference', 'referenceNo']) },
  { match: /\b(subject|title|heading)\b/i, toField: (bp) => pickFieldKey(bp, ['subject', 'title']) },
  { match: /\b(place|location|city)\b/i, toField: (bp) => pickFieldKey(bp, ['place', 'city', 'location']) },
];

function pickFieldKey(bp: DocumentBlueprint, candidates: string[]): string {
  for (const c of candidates) {
    const found = bp.fields.find((f) => f.key === c || normalizeText(f.label) === normalizeText(c));
    if (found) return found.key;
  }
  return '';
}

/** Deterministically extracts a strict DocumentPatch from a chat message (0 LLM tokens). */
export function extractDocumentPatchFromText(text: string, bp: DocumentBlueprint): ExtractedDocumentPatch | null {
  const source = String(text || '').trim();
  if (!source) return null;
  const fields: Record<string, string | number> = {};
  const matched: string[] = [];

  const lookupField = (nameRaw: string): BlueprintField | null => {
    const q = normalizeText(nameRaw);
    if (!q) return null;
    const exact = bp.fields.find((f) => normalizeText(f.label) === q || normalizeText(f.key) === q || normalizeText(humanize(f.key)) === q);
    if (exact) return exact;
    const withoutPrefix = bp.fields.find((f) => normalizeText(f.label.replace(/^(issuer|recipient)\s*\/?\s*/i, '')) === q);
    if (withoutPrefix) return withoutPrefix;
    const partial = bp.fields.find((f) => q.length >= 3 && (normalizeText(f.label).includes(q) || q.includes(normalizeText(f.label))));
    return partial || null;
  };

  const trySet = (rawName: string, rawValue: string): boolean => {
    if (!rawValue || !rawValue.trim()) return false;
    let field = lookupField(rawName);
    if (!field) {
      const alias = FIELD_ALIASES.find((a) => a.match.test(rawName));
      if (alias) {
        const key = alias.toField(bp);
        field = bp.fields.find((f) => f.key === key) || null;
      }
    }
    if (!field) return false;
    const value = coerceValue(field, rawValue);
    if (fields[field.key] === undefined) matched.push(field.key);
    fields[field.key] = value;
    return true;
  };

  // 1. Explicit body/notes replacement (may span multiple lines).
  const bodyMatch = source.match(/^(?:set|change|update|replace|write)\s+(?:the\s+)?(?:doc(?:ument)?\s+)?(body(?:\s*text)?|notes?|content|terms?)\s*(?:to|:)\s*([\s\S]+)$/i);
  if (bodyMatch && bodyMatch[2]) {
    const key = pickFieldKey(bp, [bodyMatch[1]!.toLowerCase().replace(/\s+/g, ''), 'body', 'notes', 'note', 'content', 'terms']);
    if (key) {
      const f = bp.fields.find((x) => x.key === key)!;
      fields[key] = coerceValue(f, bodyMatch[2].trim());
      matched.push(key);
    }
  }

  // 2. Line-by-line "set <field> to <value>" / "<field>: <value>" / "<field> is <value>".
  // Multiple assignments in one sentence ("set client name to X and fees to Y") are split
  // only when the right-hand chunk starts a new known field assignment.
  if (!matched.length) {
    const looksLikeAssignment = (chunk: string): boolean => {
      const m = chunk.match(/^(?:please\s+)?(?:(?:set|change|update|make|put|enter|fill(?:\s+in)?)\s+)?(?:the\s+)?(.+?)\s*(?:(?:to|as|=|:)\s+|\bis\s+)(.+)$/i);
      if (!m || !m[1] || !m[2]) return false;
      if (lookupField(m[1])) return true;
      return FIELD_ALIASES.some((a) => a.match.test(m[1] || ''));
    };
    const splitAssignments = (line: string): string[] => {
      const parts = line.split(/\s+(?:and|then)\s+|[,;]\s+/i);
      if (parts.length < 2) return [line];
      const out: string[] = [];
      let current = parts[0] || '';
      for (let i = 1; i < parts.length; i++) {
        const piece = parts[i] || '';
        if (looksLikeAssignment(piece)) {
          out.push(current);
          current = piece;
        } else {
          current += ` ${piece}`;
        }
      }
      out.push(current);
      return out.filter((x) => x.trim() !== '');
    };
    const rawLines = source.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const lines: string[] = [];
    rawLines.forEach((line) => {
      const cleaned = line.replace(/^[-*•]\s*/, '');
      splitAssignments(cleaned).forEach((part) => lines.push(part));
    });
    lines.forEach((line) => {
      const cleaned = line.replace(/^[-*•]\s*/, '');
      let m = cleaned.match(/^(?:please\s+)?(?:set|change|update|make|put|enter|fill(?:\s+in)?)\s+(?:the\s+)?(.+?)\s+(?:to|as|=|:)\s+(.+)$/i);
      if (m && m[1] && m[2]) { trySet(m[1], m[2]); return; }
      m = cleaned.match(/^(.+?)\s*(?::|=|\bis\b|\s+to\s+)\s*(.+)$/i);
      if (m && m[1] && m[2]) { trySet(m[1], m[2]); }
    });
  }

  // 3. Common phrases without a separator: "client is Acme", "make it for Acme Corp", "for Mira Patel".
  if (!matched.length) {
    const clientMatch = source.match(/\b(?:client|customer|buyer|recipient|bill\s*to|issued\s*to)\s*(?:is|:|=)?\s*(?:for\s+)?([A-Z][\w&.'-]*(?:\s+[A-Z][\w&.'-]*){0,4})/);
    if (clientMatch && clientMatch[1]) trySet('recipient.name', clientMatch[1]);
    const forMatch = source.match(/\bfor\s+([A-Z][\w&.'-]*(?:\s+[A-Z][\w&.'-]*){0,4})/);
    if (forMatch && forMatch[1] && !matched.length) trySet('recipient.name', forMatch[1]);
    const dateMatch = source.match(/\b(?:dated|date)\s*(?:is|:|=)?\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{1,2}\s+[A-Za-z]+\s+\d{4}|[A-Za-z]+\s+\d{1,2},?\s+\d{4})/i);
    if (dateMatch && dateMatch[1]) trySet('date', dateMatch[1]);
  }

  if (!matched.length) return null;
  const patch: DocumentPatch = { fields };
  const validated = validateDocumentPatch(patch);
  if (!validated.ok || !validated.patch) return null;
  return { patch: validated.patch, matchedKeys: Array.from(new Set(matched)), source: 'chat' };
}

/* ------------------------ Legacy record <-> blueprint ---------------------- */

export interface LegacyFieldDef {
  k: string;
  label: string;
  type?: string;
  required?: boolean;
  options?: string[];
  def?: unknown;
  ph?: string;
  readonly?: boolean;
}

export interface LegacyDocLike {
  id: string;
  type: string;
  subject?: string;
  date?: string;
  period?: string;
  refNo?: string;
  place?: string;
  body?: string;
  note?: string;
  template?: string;
  fields?: Record<string, unknown>;
  [key: string]: unknown;
}

export const LEGACY_META_KEYS = ['subject', 'date', 'period', 'refNo', 'place', 'body', 'note'] as const;

function mapLegacyFieldType(t?: string): FieldType {
  if (t === 'date') return 'date';
  if (t === 'number') return 'number';
  if (t === 'select') return 'select';
  return 'text';
}

/** Wraps a catalogue document (or custom doc) in the shared DocumentBlueprint schema. */
export function blueprintFromLegacyDoc(
  doc: LegacyDocLike,
  def: { label?: string; fields?: LegacyFieldDef[]; layout?: string } | null,
  ctx: CanonicalContext = {},
): DocumentBlueprint {
  const defFields = (def && Array.isArray(def.fields)) ? def.fields : [];
  const fields: BlueprintField[] = [];
  const values: Record<string, unknown> = {};
  fields.push(
    { key: 'subject', label: 'Header / Subject', tab: 'details', type: 'text', canonicalKey: 'doc.subject' },
    { key: doc.type === 'payslip' ? 'period' : 'date', label: doc.type === 'payslip' ? 'Pay period' : 'Issue date', tab: 'details', type: doc.type === 'payslip' ? 'text' : 'date', required: true, canonicalKey: `doc.${doc.type === 'payslip' ? 'period' : 'date'}` },
    { key: 'refNo', label: 'Reference no.', tab: 'details', type: 'text', canonicalKey: 'doc.refNo' },
    { key: 'place', label: 'Place', tab: 'details', type: 'text', canonicalKey: 'doc.place' },
  );
  values.subject = doc.subject || '';
  values[doc.type === 'payslip' ? 'period' : 'date'] = doc.type === 'payslip' ? (doc.period || '') : (doc.date || '');
  values.refNo = doc.refNo || '';
  values.place = doc.place || '';
  if (doc.type !== 'payslip' && doc.type !== 'marksheet' && doc.type !== 'cv') {
    fields.push({ key: 'body', label: 'Body text', tab: 'body', type: 'textarea', canonicalKey: 'doc.body' });
    values.body = doc.body || '';
  } else if (doc.type === 'cv') {
    // CV uses structured fields (objective, education, experience, skills) with no generic body text.
  } else {
    fields.push({ key: 'note', label: 'Footer note', tab: 'body', type: 'textarea', canonicalKey: 'doc.note' });
    values.note = doc.note || '';
  }
  defFields.forEach((f) => {
    if (fields.some((x) => x.key === f.k)) return;
    const tab: BlueprintField['tab'] = f.k === 'signatory' ? 'stamp' : 'details';
    fields.push({
      key: f.k,
      label: f.label,
      tab,
      type: mapLegacyFieldType(f.type),
      required: Boolean(f.required),
      ...(f.options ? { options: f.options.slice() } : {}),
    });
    const v = (doc.fields && doc.fields[f.k] !== undefined) ? doc.fields[f.k] : (f.def !== undefined ? f.def : '');
    values[f.k] = v;
  });
  // Keep any extra values supplied by automation/custom fields.
  Object.keys(doc.fields || {}).forEach((k) => {
    if (values[k] !== undefined) return;
    fields.push({ key: k, label: humanize(k), tab: 'details', type: 'text' });
    values[k] = (doc.fields || {})[k];
  });
  return buildDocumentBlueprint({
    id: doc.id,
    docType: doc.type || 'custom',
    title: (def && def.label) || doc.subject || 'Document',
    templateId: doc.template || 'classic',
    fields,
    values,
    sections: [],
  }, ctx);
}

export interface LegacyApplyResult {
  doc: Record<string, unknown>;
  fields: Record<string, unknown>;
  brand: Record<string, unknown>;
  person: Record<string, unknown>;
}

/** Splits changed blueprint keys into legacy record / Branding / People updates. */
export function splitBlueprintUpdates(bp: DocumentBlueprint, changedFields: string[], values: Record<string, unknown> = bp.values): {
  record: Record<string, unknown>;
  fields: Record<string, unknown>;
  brand: Record<string, unknown>;
  person: Record<string, unknown>;
  sections: string[];
} {
  const record: Record<string, unknown> = {};
  const recordFields: Record<string, unknown> = {};
  const brand: Record<string, unknown> = {};
  const person: Record<string, unknown> = {};
  const sections: string[] = [];
  const byKey = new Map(bp.fields.map((f) => [f.key, f]));
  changedFields.forEach((key) => {
    const f = byKey.get(key);
    const value = values[key];
    const ck = f && f.canonicalKey ? f.canonicalKey : '';
    if (!ck || ck.startsWith('doc.')) {
      const prop = ck.startsWith('doc.') ? ck.slice(4) : key;
      if ((LEGACY_META_KEYS as readonly string[]).includes(prop)) record[prop] = value;
      else recordFields[key] = value;
      return;
    }
    if (ck.startsWith('branding.')) {
      const prop = ck.slice('branding.'.length);
      const map: Record<string, string> = { companyName: 'name', legalName: 'legalName', address: 'address', city: 'city', email: 'email', phone: 'phone', website: 'website', gstin: 'gstin', pan: 'pan', cin: 'cin', signatoryName: 'signatoryName', signatoryRole: 'signatoryRole', tagline: 'tagline', footerNote: 'footerNote', accent: 'accent' };
      brand[map[prop] || prop] = value;
      return;
    }
    if (ck.startsWith('person.')) {
      const prop = ck.slice('person.'.length);
      const map: Record<string, string> = { fullName: 'name', email: 'email', phone: 'phone', designation: 'designation', department: 'department', code: 'code', address: 'address', doj: 'doj', dol: 'dol', pan: 'pan' };
      person[map[prop] || prop] = value;
      return;
    }
    if (ck.startsWith('invoice.')) {
      record[ck.slice('invoice.'.length)] = value;
      return;
    }
    if (ck.startsWith('customer.')) {
      person[ck.slice('customer.'.length)] = value;
      return;
    }
    recordFields[key] = value;
  });
  return { record, fields: recordFields, brand, person, sections };
}

/** Invoice -> blueprint adapter (fields map to invoice props / customer record / Branding). */
export function blueprintFromInvoice(inv: Record<string, any>, customer: Record<string, any> | null, ctx: CanonicalContext = {}): DocumentBlueprint {
  const cust = customer || {};
  const fields: BlueprintField[] = [
    { key: 'invoice.number', label: 'Invoice no.', tab: 'details', type: 'text', canonicalKey: 'invoice.number' },
    { key: 'invoice.date', label: 'Invoice date', tab: 'details', type: 'date', canonicalKey: 'invoice.date' },
    { key: 'invoice.dueDate', label: 'Due date', tab: 'details', type: 'date', canonicalKey: 'invoice.dueDate' },
    { key: 'invoice.poNumber', label: 'PO / Ref', tab: 'details', type: 'text', canonicalKey: 'invoice.poNumber' },
    { key: 'invoice.notes', label: 'Notes', tab: 'body', type: 'textarea', canonicalKey: 'invoice.notes' },
    { key: 'invoice.terms', label: 'Payment terms', tab: 'details', type: 'textarea', canonicalKey: 'invoice.terms' },
    { key: 'recipient.name', label: 'Customer name', tab: 'details', type: 'text', canonicalKey: 'customer.name' },
    { key: 'recipient.email', label: 'Customer email', tab: 'details', type: 'text', canonicalKey: 'customer.email' },
    { key: 'recipient.address', label: 'Billing address', tab: 'details', type: 'textarea', canonicalKey: 'customer.address' },
    { key: 'recipient.taxId', label: 'Customer tax ID / GSTIN', tab: 'details', type: 'text', canonicalKey: 'customer.taxId' },
  ];
  const values: Record<string, unknown> = {
    'invoice.number': inv.number || '',
    'invoice.date': inv.date || '',
    'invoice.dueDate': inv.dueDate || '',
    'invoice.poNumber': inv.poNumber || '',
    'invoice.notes': inv.notes || '',
    'invoice.terms': inv.terms || '',
    'recipient.name': cust.name || '',
    'recipient.email': cust.email || '',
    'recipient.address': cust.address || '',
    'recipient.taxId': cust.taxId || '',
  };
  const bp = buildDocumentBlueprint({
    id: inv.id,
    docType: inv.kind === 'bill' ? 'bill' : 'invoice',
    title: inv.kind === 'bill' ? 'Purchase Bill' : 'Tax Invoice',
    templateId: inv.tone || 'classic',
    fields,
    values,
    sections: [],
  }, ctx);
  // Remove canonical person defaults that do not belong on an invoice (customer fields win).
  const dropKeys = new Set<string>();
  bp.fields = bp.fields.filter((f) => {
    if (f.key.startsWith('recipient.') && f.canonicalKey && f.canonicalKey.startsWith('person.')) {
      dropKeys.add(f.key);
      return false;
    }
    if (f.key === 'recipient.phone' || f.key === 'recipient.designation' || f.key === 'recipient.department' || f.key === 'recipient.code') {
      dropKeys.add(f.key);
      return false;
    }
    return true;
  });
  dropKeys.forEach((k) => { delete bp.values[k]; });
  return bp;
}

/* --------------------------- Custom document builder ---------------------- */

const CONVERSATIONAL_LEAD_RE = /^(?:(?:nice|great|ok|okay|sure|thanks|thank\s+you|alright|cool|awesome|good|fine|hey|hi|hello|yes|yeah|yep|well|now|so|actually|hey\s+ai)[,!.\s]+)+/i;
const CUSTOM_VERB_RE = /^(?:please\s+)?(?:can\s+you\s+|could\s+you\s+|would\s+you\s+|will\s+you\s+|i\s+(?:want|need)\s+(?:you\s+)?to\s+|let'?s\s+)?(?:create|make|generate|prepare|build|draft|write|new|start|issue)\s+(?:it\s+)?(?:me\s+|us\s+)?(?:as\s+)?(?:a\s+|an\s+|the\s+|my\s+)?/i;
const DOC_WRAPPER_RE = /^(?:document|doc|page|template|letter|draft)\s+(?:saying|titled|called|named|about|for|on|regarding)\s+/i;

export function customDocTitleFromPrompt(prompt: string): string {
  let s = String(prompt || '').replace(/\s+/g, ' ').trim();
  s = s.replace(CONVERSATIONAL_LEAD_RE, '').trim();
  s = s.replace(CUSTOM_VERB_RE, '').trim();
  s = s.replace(DOC_WRAPPER_RE, '').trim();
  s = s.replace(CUSTOM_VERB_RE, '').trim();
  s = s.replace(/^["'“”]+|["'“”]+$/g, '').replace(/[.?!]+$/g, '').trim();
  if (!s || /^(?:a\s+)?(?:document|doc|file)$/i.test(s)) s = 'Custom document';
  if (s.length > 70) s = `${s.slice(0, 67).trim()}…`;
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Deterministically builds a custom DocumentBlueprint from an ad-hoc chat request. */
export function buildCustomBlueprintFromPrompt(prompt: string, ctx: CanonicalContext = {}, opts: { id?: string; title?: string } = {}): DocumentBlueprint {
  const raw = String(prompt || '');
  const low = raw.toLowerCase();
  const title = opts.title || customDocTitleFromPrompt(raw);
  const id = opts.id || `doc_custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const isChecklist = /checklist|handover|check-?list/.test(low);
  const isAgreement = /agreement|contract|mou|terms|nda|lease/.test(low);
  const isLetter = /letter|email|notice|memo/.test(low);
  const isInvoiceLike = /invoice|bill|quotation|quote|estimate/.test(low);

  const fields: BlueprintField[] = [
    { key: 'subject', label: 'Subject / heading', tab: 'details', type: 'text', required: true, canonicalKey: 'doc.subject' },
    { key: 'date', label: 'Issue date', tab: 'details', type: 'date', required: true, canonicalKey: 'doc.date' },
    { key: 'refNo', label: 'Reference no.', tab: 'details', type: 'text', canonicalKey: 'doc.refNo' },
    { key: 'place', label: 'Place', tab: 'details', type: 'text', canonicalKey: 'doc.place' },
  ];

  if (isChecklist) {
    fields.push(
      { key: 'owner', label: 'Responsible person', tab: 'details', type: 'text', canonicalKey: 'person.fullName' },
      { key: 'handoverDate', label: 'Handover date', tab: 'details', type: 'date' },
      { key: 'items', label: 'Checklist items (one per line)', tab: 'body', type: 'textarea', required: true },
      { key: 'notes', label: 'Notes', tab: 'body', type: 'textarea' },
    );
  } else if (isAgreement) {
    fields.push(
      { key: 'serviceTitle', label: 'Service / engagement title', tab: 'details', type: 'text', required: true },
      { key: 'scope', label: 'Scope of work', tab: 'body', type: 'textarea', required: true },
      { key: 'fees', label: 'Fees & payment terms', tab: 'details', type: 'text' },
      { key: 'term', label: 'Term / duration', tab: 'details', type: 'text' },
      { key: 'termination', label: 'Termination notice', tab: 'details', type: 'text' },
      { key: 'governingLaw', label: 'Governing law / jurisdiction', tab: 'details', type: 'text' },
    );
  } else if (isInvoiceLike) {
    fields.push(
      { key: 'itemSummary', label: 'Item / service description', tab: 'details', type: 'text', required: true },
      { key: 'quantity', label: 'Quantity', tab: 'details', type: 'number' },
      { key: 'unitPrice', label: 'Unit price', tab: 'details', type: 'currency' },
      { key: 'amount', label: 'Total amount', tab: 'details', type: 'currency' },
      { key: 'notes', label: 'Payment terms / notes', tab: 'body', type: 'textarea' },
    );
  } else if (isLetter) {
    fields.push(
      { key: 'body', label: 'Letter body', tab: 'body', type: 'textarea', required: true },
    );
  } else {
    fields.push(
      { key: 'purpose', label: 'Purpose', tab: 'details', type: 'text' },
      { key: 'body', label: 'Details', tab: 'body', type: 'textarea', required: true },
      { key: 'notes', label: 'Additional notes', tab: 'body', type: 'textarea' },
    );
  }
  fields.push(
    { key: 'signatory', label: 'Authorised signatory', tab: 'stamp', type: 'text', canonicalKey: 'branding.signatoryName' },
  );

  const sections: BlueprintSection[] = [];
  sections.push({
    id: 'opening',
    heading: 'Parties',
    bodyTemplate: 'This {{subject}} is made on {{date}} at {{place}} between {{issuer.name}} ("the Company") and {{recipient.name}} ("the Recipient").',
  });
  if (isChecklist) {
    sections.push({
      id: 'checklist',
      heading: 'Checklist items',
      bodyTemplate: '{{items}}',
    });
    sections.push({
      id: 'notes',
      heading: 'Notes',
      bodyTemplate: '{{notes}}',
    });
  } else if (isAgreement) {
    sections.push({ id: 'scope', heading: 'Scope of work', bodyTemplate: '{{serviceTitle}}\n\n{{scope}}' });
    sections.push({ id: 'commercials', heading: 'Fees, term and termination', bodyTemplate: 'Fees and payment: {{fees}}\nTerm: {{term}}\nTermination: {{termination}}\nGoverning law: {{governingLaw}}' });
  } else if (isInvoiceLike) {
    sections.push({ id: 'items', heading: 'Details', bodyTemplate: '{{itemSummary}}\nQuantity: {{quantity}} · Unit price: {{unitPrice}}\nTotal: {{amount}}' });
    sections.push({ id: 'notes', heading: 'Notes', bodyTemplate: '{{notes}}' });
  } else {
    sections.push({ id: 'purpose', heading: 'Purpose', bodyTemplate: 'Prepared regarding {{purpose}}.' });
    sections.push({ id: 'body', heading: 'Details', bodyTemplate: '[Add main document details or use the Details panel to customise this section.]' });
    sections.push({ id: 'notes', heading: 'Additional notes', bodyTemplate: '[Optional closing remarks, conditions, or next steps.]' });
  }
  sections.push({
    id: 'signature',
    heading: 'Signatures',
    bodyTemplate: 'For {{issuer.name}}\n\n{{signatory}}\n{{issuer.signatoryRole}}',
  });

  const values: Record<string, unknown> = {
    subject: title,
    date: todayIso(),
    place: canonicalBindingValue('branding.city', ctx) || '',
    refNo: '',
    'issuer.name': canonicalBindingValue('branding.companyName', ctx),
    'recipient.name': canonicalBindingValue('person.fullName', ctx),
    signatory: canonicalBindingValue('branding.signatoryName', ctx),
  };
  return buildDocumentBlueprint({ id, docType: 'custom', title, templateId: 'custom-classic', fields, values, sections }, ctx);
}

/* ------------------------------- Rendering -------------------------------- */

function formatValueForHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) {
    return `<ul class="ds-list">${value.map((row) => `<li>${escapeHtml(typeof row === 'object' ? Object.values(row as Record<string, unknown>).filter((x) => x != null && x !== '').join(' · ') : row)}</li>`).join('')}</ul>`;
  }
  if (typeof value === 'object') {
    return escapeHtml(Object.values(value as Record<string, unknown>).filter((x) => x != null && x !== '').join(' · '));
  }
  const text = String(value);
  return escapeHtml(text).replace(/\r?\n/g, '<br/>');
}

function replaceTokensWithChips(template: string, bp: DocumentBlueprint, opts: { missingChips?: boolean } = {}): string {
  const resolveOne = (keyRaw: string): string => {
    const key = keyRaw.trim();
    const field = bp.fields.find((f) => f.key === key);
    const value = field ? bp.values[field.key] : bp.values[key];
    if (!isEmptyValue(value)) {
      if (field && field.type === 'textarea' && typeof value === 'string') {
        return `<span class="ds-multiline">${escapeHtml(value).replace(/\r?\n/g, '<br/>')}</span>`;
      }
      if (Array.isArray(value)) return formatValueForHtml(value);
      return escapeHtml(value);
    }
    if (opts.missingChips === false) {
      const label = field ? field.label : humanize(key);
      return `[${escapeHtml(label)}]`;
    }
    const label = field ? field.label : humanize(key);
    return `<button type="button" class="ds-missing-chip" data-ds-missing="${escapeHtml(key)}" title="Add ${escapeHtml(label)}">[+ ${escapeHtml(label)}]</button>`;
  };
  return String(template || '')
    .replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_all, keyRaw: string) => resolveOne(keyRaw))
    .replace(/\{([a-zA-Z][\w.-]{1,40})\}/g, (_all, keyRaw: string) => resolveOne(keyRaw));
}

/** Detects unresolved template tokens ({{name}}, {applicant}, ${token}) in strings or blueprints. */
export function detectUnresolvedTemplateTokens(input: string | DocumentBlueprint): string[] {
  const tokens = new Set<string>();
  const scan = (s: string): void => {
    const txt = String(s || '');
    for (const re of [/\{\{\s*([\w.-]+)\s*\}\}/g, /\$\{\s*([\w.-]+)\s*\}/g, /\{([a-zA-Z][\w.-]{1,40})\}/g]) {
      let m: RegExpExecArray | null;
      while ((m = re.exec(txt))) {
        if (m[1]) tokens.add(m[1]);
      }
    }
  };
  if (typeof input === 'string') {
    scan(input);
  } else if (input && typeof input === 'object') {
    Object.values(input.values || {}).forEach((v) => {
      if (typeof v === 'string') scan(v);
    });
    (input.sections || []).forEach((s) => scan(s.bodyTemplate || ''));
  }
  return Array.from(tokens);
}

/** Renders a self-contained preview page for any custom or dynamic DocumentBlueprint. */
export function renderCustomDocHtml(bp: DocumentBlueprint, opts: { brand?: Record<string, unknown>; missingChips?: boolean } = {}): string {
  const brand = opts.brand || {};
  const isDynamic = bp.mode === 'dynamic' || Boolean(bp.hideBrandHeader);
  const accent = String(brand.accent || '#14315c');
  const logo = !isDynamic && typeof brand.logo === 'string' && /^data:image\//.test(brand.logo) ? `<img class="cd-logo" src="${escapeHtml(brand.logo)}" alt="" />` : '';
  const signatureImg = typeof brand.signature === 'string' && /^data:image\//.test(brand.signature) ? `<img class="cd-sign-img" src="${escapeHtml(brand.signature)}" alt="" />` : '';
  const values = bp.values;
  const dateVal = values.date ? String(values.date) : '';
  const refVal = values.refNo ? String(values.refNo) : '';
  const placeVal = values.place ? String(values.place) : '';
  const senderDisplay = isDynamic
    ? String(values.sender_name || values.applicant_name || values.complainant_name || values.student_name || values.referee_name || values['issuer.name'] || '')
    : String(brand.name || values['issuer.name'] || '');
  const senderAddr = isDynamic
    ? String(values.sender_address || values.sender_contact || values['issuer.address'] || '')
    : String(brand.address || '');
  const showCompanyTax = !isDynamic && Boolean(brand.gstin);

  const sectionHtml = bp.sections.map((s) => {
    const body = replaceTokensWithChips(s.bodyTemplate, bp, opts);
    if (!body.trim()) return '';
    return `<section class="cd-section">${s.heading ? `<h3>${escapeHtml(s.heading)}</h3>` : ''}<div class="cd-section-body">${body}</div></section>`;
  }).join('');
  const signName = String(
    values.signatory
    || values.sender_name
    || values.applicant_name
    || values.complainant_name
    || values.student_name
    || values.referee_name
    || (!isDynamic ? brand.signatoryName : '')
    || '',
  );
  const signRole = isDynamic
    ? String(values.referee_title || values.sender_role || '')
    : String(values['issuer.signatoryRole'] || brand.signatoryRole || '');

  return `<article class="slip doc-letter cd-slip" style="--ax-accent:${escapeHtml(accent)}" data-custom-doc="${escapeHtml(bp.id)}">
    <header class="cd-head">
      <div class="cd-brand">${logo}<div><b>${escapeHtml(senderDisplay)}</b>${senderAddr ? `<small>${escapeHtml(senderAddr)}</small>` : ''}${showCompanyTax ? `<small>GSTIN: ${escapeHtml(brand.gstin)}</small>` : ''}</div></div>
      <div class="cd-meta">${refVal ? `<span><b>Ref.</b> ${escapeHtml(refVal)}</span>` : ''}${dateVal ? `<span><b>Date</b> ${escapeHtml(dateVal)}</span>` : ''}${placeVal ? `<span><b>Place</b> ${escapeHtml(placeVal)}</span>` : ''}</div>
    </header>
    <h1 class="cd-title">${escapeHtml(bp.title)}</h1>
    ${sectionHtml}
    <footer class="cd-foot">
      <div class="cd-sign">${signatureImg}<b>${escapeHtml(signName)}</b>${signRole ? `<small>${escapeHtml(signRole)}</small>` : ''}</div>
      <div class="cd-foot-note">${isDynamic ? '' : [brand.phone, brand.email, brand.website].filter(Boolean).map((x) => escapeHtml(x)).join(' · ')}</div>
    </footer>
  </article>`;
}

/** Missing-item chips shown above the Preview for any document (catalogue, invoice, custom). */
export function missingChipsHtml(items: MissingField[]): string {
  if (!items.length) return '';
  return `<div class="ds-missing-bar" role="group" aria-label="Missing required fields">
    <span class="ds-missing-title">Complete before export:</span>
    ${items.map((m) => `<button type="button" class="ds-missing-chip" data-ds-missing="${escapeHtml(m.key)}" data-ds-missing-tab="${escapeHtml(m.tab)}">[+ ${escapeHtml(m.label)}]</button>`).join('')}
  </div>`;
}

/* ---------------------- Repeat preview & post-finish tools ---------------- */

export interface ActionChipSpec {
  label: string;
  act: string;
  val?: string;
  primary?: boolean;
  icon?: string;
}

/** Tier 1 deterministic repeat-preview: always the same compact pill, never the document text. */
export function previewPillMessage(title: string): { text: string; chips: ActionChipSpec[] } {
  return {
    text: `Preview ready: ${String(title || 'Document').slice(0, 80)}.`,
    chips: [{ label: 'Open preview & save →', act: 'open-preview', primary: true, icon: 'doc' }],
  };
}

/** Three contextual chips shown after Finish or PDF / Save. */
export function postFinishChips(): ActionChipSpec[] {
  return [
    { label: 'Download PDF', act: 'post-download-pdf', primary: true, icon: 'download' },
    { label: 'Draft cover email', act: 'post-cover-email', icon: 'mail' },
    { label: 'Duplicate with new details', act: 'post-duplicate', icon: 'copy' },
  ];
}

/** Deterministic cover email draft for the finished document. */
export function coverEmailDraft(bp: DocumentBlueprint, ctx: CanonicalContext = {}): { subject: string; body: string } {
  const recipient = String(bp.values['recipient.name'] || canonicalBindingValue('person.fullName', ctx) || 'there');
  const sender = String(bp.values.signatory || canonicalBindingValue('branding.signatoryName', ctx) || ctx.brand?.name || 'Team');
  const company = String(bp.values['issuer.name'] || canonicalBindingValue('branding.companyName', ctx) || ctx.brand?.name || '');
  const ref = bp.values.refNo ? ` (Ref. ${bp.values.refNo})` : '';
  return {
    subject: `${bp.title}${ref}`,
    body: `Dear ${recipient},\n\nPlease find attached the ${bp.title}${ref} dated ${bp.values.date || 'today'}.\n\nKindly review it and let me know if you need any changes. A signed copy is attached for your records.\n\nBest regards,\n${sender}${company ? `\n${company}` : ''}`,
  };
}

/** Clears transaction-specific values while keeping branding, template and canonical fields. */
export function duplicateBlueprintWithNewDetails(bp: DocumentBlueprint): DocumentBlueprint {
  const keepPrefixes = ['issuer.', 'recipient.'];
  const keepKeys = new Set(['signatory']);
  const values: Record<string, unknown> = {};
  bp.fields.forEach((f) => {
    if (f.canonicalKey && (f.canonicalKey.startsWith('branding.') || f.canonicalKey.startsWith('person.') || f.canonicalKey.startsWith('issuer.'))) {
      values[f.key] = bp.values[f.key];
    } else if (keepPrefixes.some((p) => f.key.startsWith(p)) || keepKeys.has(f.key)) {
      values[f.key] = bp.values[f.key];
    } else if (f.key === 'date') {
      values[f.key] = todayIso();
    } else if (f.type === 'number' || f.type === 'currency') {
      values[f.key] = '';
    } else {
      values[f.key] = '';
    }
  });
  return {
    ...cloneBlueprint(bp),
    id: `${bp.id.replace(/_dup_.*$/, '')}_dup_${Date.now().toString(36)}`,
    values,
    userTouchedFields: [],
    version: bp.version + 1,
  };
}

/** Blueprint level quick descriptions used in chat without dumping document text. */
export function documentSummaryLine(bp: DocumentBlueprint): string {
  const required = bp.fields.filter((f) => f.required);
  const missing = required.filter((f) => isEmptyValue(bp.values[f.key]));
  return `${bp.title} · ${required.length ? `${required.length - missing.length}/${required.length} required fields ready` : 'all fields editable'}${missing.length ? ` · ${missing.length} missing` : ''}`;
}
