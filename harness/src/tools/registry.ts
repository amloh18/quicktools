/* Zod-validated universal tool registry with domain filtering, metadata inspection,
   strict ToolRequest/HarnessToolResult execution, and the tools.discover meta-tool. */
import type { PrivacyMode, ToolSchema } from '../types';
import type { HarnessToolResult, ToolDef, ToolMetadata, ToolRequest, ToolResult } from './types';
import { toolsDiscoverSchema } from './schemas';
import { checkPermission, isExternalToolHidden } from './permissions';
import { preToolHook, postToolHook, runTimedTool, buildAuditEntry, resolveHookProfile, HOOK_LIMITS } from './hooks';
import { validateToolArgs } from './adapter';
import { tokenize } from '../context/bm25';
import type { ToolContext } from './runtime';

const DEFAULT_OUTPUT_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    summary: { type: 'string' },
    data: { type: 'object' },
  },
};

export class ToolRegistry {
  private tools = new Map<string, ToolDef>();

  constructor(tools: ToolDef[] = []) {
    tools.forEach((t) => this.register(t));
    this.register(this.discoverTool());
  }

  register(tool: ToolDef): void {
    this.tools.set(tool.name, tool);
  }

  get(name: string): ToolDef | undefined {
    return this.tools.get(name);
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  list(): ToolDef[] {
    return Array.from(this.tools.values());
  }

  metadataOf(tool: ToolDef): ToolMetadata {
    const isExternal = tool.permission === 'external_network';
    const requiresConfirmation: boolean | 'conditional' = tool.requiresConfirmation !== undefined
      ? tool.requiresConfirmation
      : (tool.permission === 'destructive' || tool.experimental || isExternal ? 'conditional' : false);
    return {
      id: tool.id || tool.name,
      name: tool.name,
      description: tool.description,
      inputSchema: tool.parameters,
      outputSchema: tool.outputSchema || DEFAULT_OUTPUT_SCHEMA,
      requiredPermissions: tool.permission,
      executionLocation: tool.executionLocation || (isExternal ? 'hosted' : 'browser'),
      validationRequirements: tool.validationSummary || 'Strict Zod schema validation (unknown fields rejected)',
      requiresConfirmation,
    };
  }

  listCatalog(privacyMode: PrivacyMode = 'local-first'): ToolMetadata[] {
    return this.list()
      .filter((t) => !isExternalToolHidden(t, privacyMode))
      .map((t) => this.metadataOf(t));
  }

  /** Validate and execute an allowlisted ToolRequest without eval or dynamic code execution. */
  async executeRequest(req: ToolRequest, ctx: ToolContext): Promise<HarnessToolResult> {
    if (!req || typeof req.tool !== 'string' || !req.tool.trim()) {
      return { status: 'error', error: 'Tool name is required.' };
    }
    const tool = this.tools.get(req.tool.trim());
    if (!tool) {
      return { status: 'error', error: `Unknown tool "${req.tool}".` };
    }
    if (isExternalToolHidden(tool, ctx.privacyMode)) {
      return { status: 'error', error: `Tool "${tool.name}" is blocked in ${ctx.privacyMode} mode.` };
    }
    const profile = resolveHookProfile(ctx.runtime?.getHookProfile?.(), 'standard');
    const startedMs = Date.now();
    const audit = (status: Parameters<typeof buildAuditEntry>[0]['status'], detail: string, errorCode?: string): void => {
      try {
        ctx.runtime?.audit?.(buildAuditEntry({
          id: `req_${Date.now().toString(36)}`,
          tool, status, detail, args: req.arguments, profile, durationMs: Date.now() - startedMs, errorCode,
        }));
      } catch { /* audit must never break a run */ }
    };
    const pre = preToolHook(tool, req.arguments ?? {}, { profile, privacyMode: ctx.privacyMode });
    if (!pre.allow) {
      const reason = pre.reason || `Tool "${tool.name}" is blocked.`;
      audit('blocked', reason, pre.code);
      return { status: 'error', error: reason };
    }
    const gate = checkPermission(tool.permission, ctx.privacyMode, { confirmed: ctx.confirmed });
    if (!gate.allowed) {
      if (gate.reason) audit('blocked', gate.reason, 'blocked_by_privacy_mode');
      return {
        status: gate.needsConfirm ? 'warning' : 'error',
        error: gate.reason || gate.needsConfirm?.message || 'Permission required.',
        ...(gate.needsConfirm ? { data: { needsConfirmation: gate.needsConfirm } } : {}),
      };
    }
    const validation = validateToolArgs(tool.zod, req.arguments ?? {}, tool.normalizeArgs);
    if (!validation.ok) {
      const error = `Invalid arguments for ${tool.name}: ${validation.error}`;
      audit('error', error);
      return { status: 'error', error };
    }
    try {
      const outerSignal = ctx.signal || new AbortController().signal;
      const outcome = await runTimedTool(
        (signal) => tool.execute(validation.args, { ...ctx, signal }),
        { timeoutMs: HOOK_LIMITS[profile].timeoutMs, signal: outerSignal },
      );
      const res = postToolHook(tool, outcome.result, { profile });
      if (res.needsConfirmation || res.needsInput) {
        audit('confirm_required', res.needsInput?.question || res.needsConfirmation?.title || res.summary);
        return {
          status: 'warning',
          data: { summary: res.summary, needsConfirmation: res.needsConfirmation, needsInput: res.needsInput, ...((res.data && typeof res.data === 'object') ? res.data : {}) },
        };
      }
      if (!res.ok) {
        audit('error', res.summary || res.error || '', res.error);
        return { status: 'error', error: res.error || res.summary, data: res.data };
      }
      audit('ok', res.summary.slice(0, 180));
      return { status: 'success', data: { summary: res.summary, ...(res.artifacts ? { artifacts: res.artifacts } : {}), ...(res.data !== undefined ? { result: res.data } : {}) } };
    } catch (err) {
      const message = String((err as Error)?.message || err || 'Tool execution failed.');
      audit('error', message, 'exception');
      return { status: 'error', error: message };
    }
  }

  availableNames(privacyMode: PrivacyMode): Set<string> {
    const names = new Set<string>();
    this.tools.forEach((t) => {
      if (!isExternalToolHidden(t, privacyMode)) names.add(t.name);
    });
    return names;
  }

  knownNames(): Map<string, ToolDef> {
    const map = new Map<string, ToolDef>();
    this.tools.forEach((t, name) => map.set(name, t));
    return map;
  }

  toSchema(tool: ToolDef): ToolSchema {
    return { name: tool.name, description: tool.description, parameters: tool.parameters };
  }

  /** Schemas for the selected tool names, with air-gapped external tools hidden. */
  specsFor(names: string[], privacyMode: PrivacyMode): { schemas: ToolSchema[]; tools: ToolDef[] } {
    const tools: ToolDef[] = [];
    names.forEach((name) => {
      const tool = this.tools.get(name);
      if (!tool) return;
      if (isExternalToolHidden(tool, privacyMode)) return;
      tools.push(tool);
    });
    return { schemas: tools.map((t) => this.toSchema(t)), tools };
  }

  /** Keyword search over tool names/descriptions/pipelines for tools.discover. */
  discover(query: string, privacyMode: PrivacyMode): ToolDef[] {
    const terms = tokenize(query);
    if (!terms.length) return [];
    const scored: Array<{ tool: ToolDef; score: number }> = [];
    this.tools.forEach((tool) => {
      if (tool.name === 'tools.discover') return;
      if (isExternalToolHidden(tool, privacyMode)) return;
      const haystack = `${tool.name.replace(/[._]/g, ' ')} ${tool.description} ${(tool.aliases || []).join(' ')} ${(tool.domains || []).join(' ')}`.toLowerCase();
      const name = tool.name.toLowerCase();
      let score = 0;
      terms.forEach((term) => {
        if (name.includes(term)) score += 3;
        if (haystack.includes(term)) score += 1;
      });
      if (score > 0) scored.push({ tool, score });
    });
    return scored.sort((a, b) => b.score - a.score).slice(0, 8).map((s) => s.tool);
  }

  private discoverTool(): ToolDef {
    const registry = this;
    return {
      name: 'tools.discover',
      description: 'Find more local tools by keyword when the tools listed for this request are not enough. Returns matching tool names, descriptions and JSON schemas.',
      permission: 'read',
      executionLocation: 'browser',
      domains: ['workspace', 'docs', 'sheets', 'pdf_files', 'image_studio', 'image_gen', 'text_tools', 'writing', 'web'],
      parameters: {
        type: 'object',
        properties: { query: { type: 'string', description: 'What you want to do, for example "merge pdf", "split pdf", "batch convert images to webp", "remove background", "extract keywords"' } },
        required: ['query'],
        additionalProperties: false,
      },
      zod: toolsDiscoverSchema,
      execute: async (args: { query: string }, ctx): Promise<ToolResult> => {
        const found = registry.discover(args.query, ctx.privacyMode);
        if (!found.length) return { ok: true, summary: `No extra tools matched "${args.query}".`, data: { tools: [] } };
        return {
          ok: true,
          summary: `Found ${found.length} tool(s): ${found.map((t) => t.name).join(', ')}. Use the listed tool name with its JSON schema in the next <tool_call>.`,
          data: { tools: found.map((t) => registry.toSchema(t)) },
        };
      },
    };
  }
}
