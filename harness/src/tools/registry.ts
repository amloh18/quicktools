/* Zod-validated tool registry with domain filtering and the tools.discover meta-tool. */
import type { PrivacyMode, ToolSchema } from '../types';
import type { ToolDef, ToolResult } from './types';
import { toolsDiscoverSchema } from './schemas';
import { isExternalToolHidden } from './permissions';
import { tokenize } from '../context/bm25';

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
      domains: ['workspace', 'docs', 'sheets', 'pdf_files', 'image_studio', 'image_gen', 'web'],
      parameters: {
        type: 'object',
        properties: { query: { type: 'string', description: 'What you want to do, for example "merge pdf", "remove background", "bulk letters"' } },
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
