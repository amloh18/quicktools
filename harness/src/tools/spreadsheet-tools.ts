/* Strict Zod-validated spreadsheet tools. Formula-first: the LLM never computes
   totals, taxes or percentages; HyperFormula / the deterministic engine does. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { z } from 'zod';
import type { ToolDef, ToolResult } from './types';
import type { ArtifactCard } from '../types';
import { sheetSession, activeSheetTable } from '../artifacts/sheet-session';
import {
  sheetManifest, manifestSummary, querySheet, auditSheet, resolveSheet, createBlankSpreadsheet, sheetOpSchema,
} from '../artifacts/spreadsheet-engine';
import { sheetQuerySchema } from '../artifacts/spreadsheet-engine';
import { findSheetTemplate, templateBlueprint, templateSummaries } from '../artifacts/sheet-templates';
import { buildSheetExport } from '../artifacts/spreadsheet-io';
import { validateSpreadsheetBlueprint } from '../artifacts/spreadsheet-model';

const cellValue = z.union([z.string().max(4000), z.number(), z.boolean(), z.null()]);

const columnInput = z.object({
  key: z.string().trim().min(1).max(60).regex(/^[A-Za-z][A-Za-z0-9_]*$/).optional(),
  header: z.string().trim().min(1).max(120),
  type: z.enum(['text', 'number', 'currency', 'percent', 'date', 'formula']).optional(),
  format: z.string().trim().max(40).optional(),
  width: z.number().int().min(30).max(600).optional(),
}).strict();

export const sheetCreateSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  template: z.string().trim().min(1).max(80).optional(),
  sheetName: z.string().trim().min(1).max(60).optional(),
  columns: z.array(columnInput).min(1).max(40).optional(),
  rows: z.array(z.record(z.string().min(1).max(60), cellValue)).max(200).optional(),
}).strict().refine((v) => Boolean(v.template || (v.columns && v.columns.length)), {
  message: 'Provide "template" (see the template list) or a "columns" array.',
});

export const sheetApplyPatchToolSchema = z.object({
  sheetId: z.string().trim().min(1).max(80).optional(),
  ops: z.array(sheetOpSchema).min(1).max(40),
  force: z.boolean().optional(),
}).strict();

export const sheetAuditFormulasSchema = z.object({
  sheetId: z.string().trim().min(1).max(80).optional(),
  sheetName: z.string().trim().min(1).max(80).optional(),
}).strict();

export const sheetExportSchema = z.object({
  format: z.enum(['xlsx', 'csv', 'pdf', 'bulk']),
  sheetId: z.string().trim().min(1).max(80).optional(),
  sheetName: z.string().trim().min(1).max(80).optional(),
}).strict();

const OP_DOCS = `ops: array of atomic patch ops (one object per op):
- {"op":"add_sheet","name":"Sheet2","columns":[{"key":"item","header":"Item","type":"text"}],"rows":[]}
- {"op":"add_column","column":{"key":"tax","header":"Tax %","type":"percent","format":"0.0%"},"index":3,"defaultValue":0}
- {"op":"rename_column","column":"amount","header":"Net Amount"}
- {"op":"append_rows","rows":[{"item":"Chair","qty":2,"rate":1500}]}
- {"op":"update_cells","cells":[{"cell":"C4","value":"=B4*C4*1.18"}]} or {"cells":[{"row":1,"column":"rate","value":1200}]} (row is 1-based data row)
- {"op":"delete_rows","rows":[3]}
- {"op":"set_column_formula","column":"total","formula":"=D{row}*1.18"} (column key/header; {row} becomes 2,3,4...)
- {"op":"sort_rows","column":"total","direction":"desc"}
- {"op":"format_column","column":"amount","type":"currency","format":"₹#,##0.00","width":130}
- {"op":"add_conditional_rule","rule":{"columnKey":"total","operator":">","value":5000,"tone":"warning"}} (operators: > < = contains empty; tones: positive warning danger accent)
Add "sheetId" to any op (or top-level) when working on a non-active sheet.`;

export const SHEET_TOOLS: ToolDef[] = [
  {
    name: 'sheet.create',
    aliases: ['create spreadsheet', 'new spreadsheet', 'make spreadsheet', 'create sheet', 'budget spreadsheet'],
    description: 'Create a local spreadsheet in the right sidebar from a starter template or custom columns. Use this before sheet.apply_patch when no sheet is open. Template ids are listed in the template parameter.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['sheets', 'docs'],
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Workbook title, for example "April expenses"' },
        template: { type: 'string', description: 'Starter template id: ' + templateSummaries().map((t) => t.id).join(', ') },
        sheetName: { type: 'string', description: 'First tab name (default Sheet1)' },
        columns: {
          type: 'array',
          description: 'Custom columns when no template is used',
          items: {
            type: 'object',
            properties: {
              key: { type: 'string', description: 'Column key (letters, digits, underscore)' },
              header: { type: 'string' },
              type: { type: 'string', enum: ['text', 'number', 'currency', 'percent', 'date', 'formula'] },
              format: { type: 'string', description: 'Display format like ₹#,##0.00, 0.0%, yyyy-mm-dd' },
            },
            required: ['header'],
            additionalProperties: false,
          },
        },
        rows: {
          type: 'array',
          description: 'Starter data rows keyed by column key or header; use "=FORMULA" strings for formulas',
          items: { type: 'object', additionalProperties: { type: ['string', 'number', 'boolean', 'null'] } },
        },
      },
      additionalProperties: false,
    },
    zod: sheetCreateSchema,
    composite: true,
    pipeline: ['choose template or columns', 'build workbook blueprint', 'open in sidebar', 'persist by auth boundary'],
    execute: async (args: z.infer<typeof sheetCreateSchema>, ctx): Promise<ToolResult> => {
      let bp: ReturnType<typeof templateBlueprint> = null;
      let templateId = '';
      if (args.template) {
        const info = findSheetTemplate(args.template);
        if (!info) {
          const ids = templateSummaries().map((t) => t.id).join(', ');
          return { ok: false, summary: `Unknown spreadsheet template "${args.template}". Available: ${ids}.`, error: 'unknown_template' };
        }
        templateId = info.id;
        bp = templateBlueprint(info.id);
        if (bp && args.title) bp.title = args.title.slice(0, 160);
      } else {
        bp = createBlankSpreadsheet(
          args.title || 'Spreadsheet',
          args.sheetName || 'Sheet1',
          (args.columns || []).map((c) => ({ header: c.header, key: c.key, type: c.type, format: c.format, width: c.width })),
          args.rows as Array<Record<string, any>> | undefined,
        );
      }
      if (!bp) return { ok: false, summary: 'Could not build the spreadsheet.', error: 'create_failed' };
      const validated = validateSpreadsheetBlueprint(bp);
      if (!validated.ok || !validated.blueprint) return { ok: false, summary: `The spreadsheet blueprint was invalid: ${validated.error}`, error: 'invalid_blueprint' };
      if (templateId) (validated.blueprint as any).templateId = templateId;
      const opened = sheetSession.open(validated.blueprint, { pushUndo: true, panel: 'preview' });
      if (!opened) return { ok: false, summary: 'Could not open the spreadsheet.', error: 'open_failed' };
      const manifest = sheetManifest(opened);
      ctx.onStep?.({ label: `Created ${opened.title}`, status: 'done' });
      const sheet = resolveSheet(opened, opened.activeSheetId);
      return {
        ok: true,
        summary: `Created spreadsheet "${opened.title}"${templateId ? ` from template ${templateId}` : ''} and opened it in the sidebar Preview. ${manifestSummary(manifest)} Use sheet.apply_patch for changes; never calculate totals yourself.`,
        data: { sheetId: sheet ? sheet.id : opened.activeSheetId, title: opened.title, template: templateId || undefined, manifest },
      };
    },
  },
  {
    name: 'sheet.apply_patch',
    description: 'Apply atomic patch operations to the open spreadsheet (never regenerate whole tables). Respects cells the user edited. Formula-first: write Excel formulas for every total, tax, percentage or row calculation. Patch op formats are listed in the ops parameter.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['sheets', 'docs'],
    composite: true,
    pipeline: ['validate patch ops', 'protect userTouchedCells', 'apply ops', 'recalculate formulas', 'refresh sidebar grid'],
    parameters: {
      type: 'object',
      properties: {
        sheetId: { type: 'string', description: 'Target sheet id or name (default active sheet)' },
        force: { type: 'boolean', description: 'Only use after the user explicitly agrees to overwrite their edited cells.' },
        ops: { type: 'array', description: OP_DOCS, items: { type: 'object' } },
      },
      required: ['ops'],
      additionalProperties: false,
    },
    zod: sheetApplyPatchToolSchema,
    execute: async (args: { sheetId?: string; force?: boolean; ops: unknown[] }, ctx): Promise<ToolResult> => {
      const active = sheetSession.getActive();
      if (!active) return { ok: false, summary: 'No spreadsheet is open. Call sheet.create first.', error: 'no_sheet' };
      const patch = { ...(args.sheetId ? { sheetId: args.sheetId } : {}), ops: args.ops };
      const result = sheetSession.patch(patch, { force: Boolean(args.force), source: 'tool' });
      if (!result.ok) {
        return { ok: false, summary: `The patch was rejected: ${result.error || 'invalid operations'}`, error: 'invalid_patch' };
      }
      const manifest = sheetManifest(result.blueprint);
      ctx.onStep?.({ label: `Updated ${result.changedCells.length} cell(s)`, status: 'done' });
      const bits: string[] = [];
      if (result.changedCells.length) bits.push(`updated ${result.changedCells.length} cell(s)`);
      if (result.changedSheets.length) bits.push(`changed ${result.changedSheets.length} sheet(s)`);
      const conflictText = result.conflicts.length
        ? ` ${result.conflicts.length} protected cell(s) were NOT changed because the user edited them: ${result.conflicts.slice(0, 4).map((c) => `${c.cell} (user value "${String(c.current ?? '')}", proposed "${String(c.proposed ?? '')}")`).join('; ')}. Tell the user and ask before overwriting with force:true.`
        : '';
      const skippedText = result.skipped.length ? ` Skipped: ${result.skipped.slice(0, 3).join('; ')}.` : '';
      const errorText = manifest.errorCells.length ? ` ${manifest.errorCells.length} formula error(s): ${manifest.errorCells.slice(0, 3).map((e) => `${e.cell} ${e.error}`).join(', ')}.` : '';
      return {
        ok: true,
        summary: `Patch applied${bits.length ? ` (${bits.join(', ')})` : ''}.${conflictText}${skippedText}${errorText}`,
        data: {
          changedCells: result.changedCells.slice(0, 30),
          changedSheets: result.changedSheets,
          conflicts: result.conflicts.slice(0, 10),
          skipped: result.skipped.slice(0, 10),
          manifest,
        },
      };
    },
  },
  {
    name: 'sheet.query',
    description: 'Run a deterministic filter, group-by and aggregation (sum/avg/min/max/count) over the full open spreadsheet. Returns compact JSON. Use this instead of reading rows yourself.',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['sheets', 'docs'],
    parameters: {
      type: 'object',
      properties: {
        sheetId: { type: 'string' },
        sheetName: { type: 'string' },
        where: {
          type: 'array',
          maxItems: 10,
          items: {
            type: 'object',
            properties: {
              column: { type: 'string', description: 'Column key, header or letter' },
              operator: { type: 'string', enum: ['=', '!=', '>', '<', '>=', '<=', 'contains', 'empty', 'not_empty'] },
              value: { type: ['string', 'number', 'boolean'] },
            },
            required: ['column', 'operator'],
            additionalProperties: false,
          },
        },
        groupBy: { type: 'string', description: 'Column to group rows by' },
        aggregate: {
          type: 'array',
          maxItems: 10,
          items: {
            type: 'object',
            properties: {
              column: { type: 'string' },
              op: { type: 'string', enum: ['sum', 'avg', 'min', 'max', 'count'] },
              as: { type: 'string' },
            },
            required: ['column', 'op'],
            additionalProperties: false,
          },
        },
        sort: {
          type: 'object',
          properties: { column: { type: 'string' }, direction: { type: 'string', enum: ['asc', 'desc'] } },
          required: ['column', 'direction'],
          additionalProperties: false,
        },
        limit: { type: 'integer', minimum: 1, maximum: 200 },
      },
      additionalProperties: false,
    },
    zod: sheetQuerySchema,
    execute: async (args, _ctx): Promise<ToolResult> => {
      const active = sheetSession.getActive();
      if (!active) return { ok: false, summary: 'No spreadsheet is open. Call sheet.create first.', error: 'no_sheet' };
      const res = querySheet(active, args);
      return { ok: res.ok, summary: res.summary, data: res.data, error: res.error };
    },
  },
  {
    name: 'sheet.audit_formulas',
    aliases: ['check formulas', 'check the formulas', 'formula check', 'formula errors', 'audit formulas', 'formula audit'],
    description: 'Audit the open spreadsheet for broken formulas (#DIV/0!, #REF!, #NAME?), missing totals, empty formula cells and duplicate rows.',
    permission: 'read',
    executionLocation: 'browser',
    domains: ['sheets', 'docs'],
    parameters: {
      type: 'object',
      properties: {
        sheetId: { type: 'string' },
        sheetName: { type: 'string' },
      },
      additionalProperties: false,
    },
    zod: sheetAuditFormulasSchema,
    execute: async (args, _ctx): Promise<ToolResult> => {
      const active = sheetSession.getActive();
      if (!active) return { ok: false, summary: 'No spreadsheet is open. Call sheet.create first.', error: 'no_sheet' };
      const res = auditSheet(active, args.sheetName || args.sheetId);
      if (!res.ok) return { ok: false, summary: res.summary, error: 'sheet_not_found' };
      return {
        ok: true,
        summary: res.summary,
        data: {
          sheet: res.sheetName,
          totalIssues: res.issues.length,
          issues: res.issues.slice(0, 30),
          errorCells: res.errorCells.slice(0, 20),
        },
      };
    },
  },
  {
    name: 'sheet.export',
    description: 'Export the open spreadsheet as .xlsx (live formulas and styling), .csv (values), print-ready .pdf page, or "bulk" to send the rows into Create in Bulk for personalized documents.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['sheets', 'docs'],
    parameters: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['xlsx', 'csv', 'pdf', 'bulk'], description: 'xlsx, csv, pdf or bulk' },
        sheetId: { type: 'string' },
        sheetName: { type: 'string' },
      },
      required: ['format'],
      additionalProperties: false,
    },
    zod: sheetExportSchema,
    execute: async (args: { format: 'xlsx' | 'csv' | 'pdf' | 'bulk'; sheetId?: string; sheetName?: string }, ctx): Promise<ToolResult> => {
      const active = sheetSession.getActive();
      if (!active) return { ok: false, summary: 'No spreadsheet is open. Call sheet.create first.', error: 'no_sheet' };
      const ref = args.sheetName || args.sheetId;
      if (args.format === 'bulk') {
        const table = activeSheetTable(active, ref);
        if (!table) return { ok: false, summary: 'Could not read the active sheet.', error: 'sheet_not_found' };
        try {
          const w = (globalThis as any).window;
          if (w && w.QDBulkUI && typeof w.QDBulkUI.openDataset === 'function') {
            w.QDBulkUI.openDataset({ name: table.name, headers: table.headers, rows: table.rows });
          }
        } catch { /* handoff falls back to navigation */ }
        try { ctx.runtime.navigate('#/bulk'); } catch { /* ignore */ }
        ctx.onStep?.({ label: `Sent ${table.rows.length} rows to Create in Bulk`, status: 'done' });
        return {
          ok: true,
          summary: `Sent ${table.rows.length} rows × ${table.headers.length} columns from "${active.title}" to Create in Bulk. Choose a document template there to generate one document per row.`,
          data: { rows: table.rows.length, headers: table.headers, route: '#/bulk' },
        };
      }
      const exp = await buildSheetExport(active, args.format, ref);
      if (!exp.ok) return { ok: false, summary: `Export failed: ${exp.error || 'unknown error'}`, error: 'export_failed' };
      const artifact: ArtifactCard = {
        id: `art_sheet_${Date.now().toString(36)}`,
        kind: 'spreadsheet',
        title: `${active.title} (${args.format.toUpperCase()})`,
        subtitle: args.format === 'xlsx' ? 'Excel workbook · live formulas' : args.format === 'csv' ? 'CSV values' : 'Print-ready page',
        downloadName: args.format === 'pdf' ? exp.name.replace(/\.pdf$/i, '.html') : exp.name,
        mime: exp.mime,
        ...(exp.dataUrl ? { dataUrl: exp.dataUrl } : {}),
        ...(exp.text ? { text: exp.text } : {}),
      };
      ctx.onStep?.({ label: `Exported ${exp.name}`, status: 'done' });
      const note = args.format === 'pdf' ? ' Open it and use Print → Save as PDF.' : '';
      return {
        ok: true,
        summary: `Exported "${active.title}" as ${exp.name}.${note}`,
        data: { format: args.format, name: exp.name },
        artifacts: [artifact],
      };
    },
  },
];

export { sheetQuerySchema };
export type SheetCreateArgs = z.infer<typeof sheetCreateSchema>;
