/* Intent understanding, dynamic document schema creation, editing, and validation tools. */
import { z } from 'zod';
import type { ToolDef, ToolResult } from './types';
import {
  analyzeRequestIntent,
  buildDynamicBlueprint,
  buildDynamicDocumentFromRequest,
  editDynamicBlueprint,
  generateDocumentDefinition,
  requestIntentSchema,
  validateDynamicDocument,
} from '../artifacts/intent-engine';
import { documentBlueprintSchema } from '../artifacts/document-engine';
import {
  applyDesignVariant,
  listCompatibleDesigns,
  previewDesignVariant,
} from '../composition/carousel';

const interpretSchema = z.object({
  message: z.string().max(4000),
  activeDocument: z.object({
    id: z.string().optional(),
    title: z.string().optional(),
    documentType: z.string().optional(),
    purpose: z.string().optional(),
    recipient: z.string().optional(),
  }).optional(),
  activePill: z.string().optional(),
}).strict();

const createDynamicSchema = z.object({
  message: z.string().min(1).max(4000).optional(),
  intent: requestIntentSchema.optional(),
}).strict();

const editActiveSchema = z.object({
  blueprint: documentBlueprintSchema,
  instruction: z.string().min(1).max(2000),
}).strict();

const validateDynamicSchema = z.object({
  blueprint: documentBlueprintSchema,
  expectedIntent: requestIntentSchema.partial().optional(),
}).strict();

const listDesignsSchema = z.object({
  blueprint: documentBlueprintSchema,
}).strict();

const designVariantSchema = z.object({
  blueprint: documentBlueprintSchema,
  variantId: z.string().min(1).max(80),
  expectedVersion: z.number().int().min(0).optional(),
  force: z.boolean().optional(),
}).strict();

export const INTENT_TOOLS: ToolDef[] = [
  {
    name: 'doc_intent.interpret',
    description: 'Analyse a natural-language user message to determine document intent, purpose, recipient, known facts, and missing critical details before selecting or creating any form.',
    permission: 'read',
    domains: ['docs', 'workspace'],
    executionLocation: 'browser',
    parameters: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        activeDocument: { type: 'object' },
        activePill: { type: 'string' },
      },
      required: ['message'],
      additionalProperties: false,
    },
    zod: interpretSchema,
    async execute(args: unknown): Promise<ToolResult> {
      const a = interpretSchema.parse(args);
      const intent = analyzeRequestIntent(a.message, {
        activeDocument: a.activeDocument || null,
        activePill: a.activePill || null,
      });
      return {
        ok: true,
        summary: intent.needsClarification
          ? `Clarification needed: ${intent.clarificationQuestion}`
          : `Interpreted intent "${intent.intent}" (${intent.existingDocumentAction})`,
        data: intent,
      };
    },
  },
  {
    name: 'doc_intent.create_dynamic',
    description: 'Generate a document-specific dynamic form schema and initial draft strictly from interpreted intent, without unrelated template fields or unresolved placeholders.',
    permission: 'write_local',
    domains: ['docs', 'workspace'],
    executionLocation: 'browser',
    parameters: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        intent: { type: 'object' },
      },
      additionalProperties: false,
    },
    zod: createDynamicSchema,
    async execute(args: unknown): Promise<ToolResult> {
      const a = createDynamicSchema.parse(args);
      if (a.intent) {
        if (a.intent.needsClarification) {
          return {
            ok: true,
            summary: a.intent.clarificationQuestion || 'Need clarification before creating document.',
            data: { intent: a.intent },
          };
        }
        const definition = generateDocumentDefinition(a.intent);
        const blueprint = buildDynamicBlueprint(definition);
        const validation = validateDynamicDocument(blueprint, a.intent);
        return {
          ok: true,
          summary: `Prepared dynamic schema "${blueprint.title}" (${blueprint.fields.length} fields).`,
          data: { intent: a.intent, definition, blueprint, validation },
        };
      }
      const out = buildDynamicDocumentFromRequest(a.message || '');
      return {
        ok: true,
        summary: out.blueprint
          ? `Prepared dynamic schema "${out.blueprint.title}" (${out.blueprint.fields.length} fields).`
          : (out.intent.clarificationQuestion || `Intent: ${out.intent.intent}`),
        data: out,
      };
    },
  },
  {
    name: 'doc_intent.edit_active',
    description: 'Apply natural-language edits (tone, length, add section, update recipient/sender, remove field) to the active dynamic document while protecting manually edited fields.',
    permission: 'write_local',
    domains: ['docs', 'workspace'],
    executionLocation: 'browser',
    parameters: {
      type: 'object',
      properties: {
        blueprint: { type: 'object' },
        instruction: { type: 'string' },
      },
      required: ['blueprint', 'instruction'],
      additionalProperties: false,
    },
    zod: editActiveSchema,
    async execute(args: unknown): Promise<ToolResult> {
      const a = editActiveSchema.parse(args);
      const res = editDynamicBlueprint(a.blueprint, a.instruction);
      return {
        ok: true,
        summary: res.summary,
        data: res,
      };
    },
  },
  {
    name: 'doc_intent.validate',
    description: 'Validate a document for relevance to intent, unresolved {{tokens}}, missing required fields, and unrelated template leakage before preview or export.',
    permission: 'read',
    domains: ['docs', 'workspace'],
    executionLocation: 'browser',
    parameters: {
      type: 'object',
      properties: {
        blueprint: { type: 'object' },
        expectedIntent: { type: 'object' },
      },
      required: ['blueprint'],
      additionalProperties: false,
    },
    zod: validateDynamicSchema,
    async execute(args: unknown): Promise<ToolResult> {
      const a = validateDynamicSchema.parse(args);
      const report = validateDynamicDocument(a.blueprint, a.expectedIntent);
      return {
        ok: report.ok,
        summary: report.ok ? 'Document validation passed.' : `Validation issues: ${report.issues.join(' ')}`,
        data: report,
      };
    },
  },
  {
    name: 'doc_design.list_compatible',
    description: 'List modular design presets compatible with the active document family without modifying content.',
    permission: 'read',
    domains: ['docs', 'workspace'],
    executionLocation: 'browser',
    parameters: {
      type: 'object',
      properties: { blueprint: { type: 'object' } },
      required: ['blueprint'],
      additionalProperties: false,
    },
    zod: listDesignsSchema,
    async execute(args: unknown): Promise<ToolResult> {
      const a = listDesignsSchema.parse(args);
      const options = listCompatibleDesigns(a.blueprint);
      return {
        ok: true,
        summary: `Found ${options.length} compatible design variant(s).`,
        data: options,
      };
    },
  },
  {
    name: 'doc_design.preview_variant',
    description: 'Render a non-destructive structured design preview using the document current content.',
    permission: 'read',
    domains: ['docs', 'workspace'],
    executionLocation: 'browser',
    parameters: {
      type: 'object',
      properties: {
        blueprint: { type: 'object' },
        variantId: { type: 'string' },
        expectedVersion: { type: 'integer' },
        force: { type: 'boolean' },
      },
      required: ['blueprint', 'variantId'],
      additionalProperties: false,
    },
    zod: designVariantSchema,
    async execute(args: unknown): Promise<ToolResult> {
      const a = designVariantSchema.parse(args);
      const preview = previewDesignVariant(a.blueprint, a.variantId);
      return {
        ok: preview.ok,
        summary: preview.ok ? `Rendered preview for "${a.variantId}".` : (preview.error || 'Incompatible design variant.'),
        data: preview,
      };
    },
  },
  {
    name: 'doc_design.apply_variant',
    description: 'Losslessly switch only the visual design specification of a document while preserving all content, marks, and manual edits.',
    permission: 'write_local',
    domains: ['docs', 'workspace'],
    executionLocation: 'browser',
    parameters: {
      type: 'object',
      properties: {
        blueprint: { type: 'object' },
        variantId: { type: 'string' },
        expectedVersion: { type: 'integer' },
        force: { type: 'boolean' },
      },
      required: ['blueprint', 'variantId'],
      additionalProperties: false,
    },
    zod: designVariantSchema,
    async execute(args: unknown): Promise<ToolResult> {
      const a = designVariantSchema.parse(args);
      const res = applyDesignVariant(a.blueprint, a.variantId, {
        expectedVersion: a.expectedVersion,
        force: a.force,
      });
      return {
        ok: res.ok,
        summary: res.ok ? `Applied design "${a.variantId}" (${res.changedKeys.join(', ')}).` : (res.error || 'Could not apply design.'),
        data: res,
      };
    },
  },
];
