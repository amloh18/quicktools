/* Universal tool adapter: parses native OpenAI-style tool_calls and <tool_call> JSON
   fallback blocks, repairs loose JSON, normalizes into ToolInvocation, and validates
   strictly with Zod. Unknown tools and extra keys are rejected with a concise message. */
import type { ToolInvocation, ToolSchema } from '../types';
import type { ZodTypeAny } from 'zod';

export interface RawToolCall {
  id?: string;
  name?: string;
  arguments?: unknown;
}

export interface ValidationOutcome<T = unknown> {
  ok: boolean;
  args?: T;
  error?: string;
}

/** Try to parse loose JSON (code fences, trailing commas, smart quotes, unquoted keys, Python literals). */
export function parseLooseJson(input: unknown): unknown {
  if (input == null) return null;
  if (typeof input === 'object') return input;
  let s = String(input).trim();
  if (!s) return null;
  if (s.length > 24000) s = s.slice(0, 24000);
  s = s.replace(/^```(?:json|javascript|js)?\s*/i, '').replace(/```\s*$/i, '').trim();
  s = s.replace(/^[a-zA-Z_ ]+:\s*(?=[{\[])/, ''); // "Tool call: {...}"
  const attempts: string[] = [s];
  const balanced = firstBalanced(s);
  if (balanced && balanced !== s) attempts.push(balanced);
  const firstCurly = s.indexOf('{');
  const lastCurly = s.lastIndexOf('}');
  if (firstCurly >= 0 && lastCurly > firstCurly) attempts.push(s.slice(firstCurly, lastCurly + 1));
  const firstBracket = s.indexOf('[');
  const lastBracket = s.lastIndexOf(']');
  if (firstBracket >= 0 && lastBracket > firstBracket) attempts.push(s.slice(firstBracket, lastBracket + 1));

  for (const raw of attempts) {
    for (const candidate of [raw, repairJson(raw)]) {
      try {
        return JSON.parse(candidate);
      } catch {
        /* try the next repair */
      }
    }
  }
  return null;
}

export function repairJson(raw: string): string {
  let s = raw
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/^\uFEFF/, '')
    .replace(/\/\/[^\n\r]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/,\s*([}\]])/g, '$1')
    .replace(/\bTrue\b/g, 'true')
    .replace(/\bFalse\b/g, 'false')
    .replace(/\bNone\b/g, 'null')
    .replace(/\bNaN\b/g, 'null')
    .replace(/\bundefined\b/g, 'null');
  // Single-quoted strings → double-quoted FIRST, when the source uses no double quotes at all.
  if (!s.includes('"') && s.includes("'")) s = s.replace(/'/g, '"');
  // Quote unquoted object keys.
  s = s.replace(/([{,]\s*)([A-Za-z_][\w-]*)\s*:/g, '$1"$2":');
  // Escape raw newlines inside strings.
  s = s.replace(/"(?:[^"\\]|\\.)*"/g, (m) => m.replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t'));
  return s;
}

/** Return the first balanced {...} block, respecting strings and escapes. */
export function firstBalanced(text: string): string | null {
  const s = String(text || '');
  const start = s.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (esc) { esc = false; continue; }
    if (inStr) {
      if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return s.slice(start, i + 1);
    }
  }
  return null;
}

function toRawCall(obj: unknown): RawToolCall | null {
  if (!obj || typeof obj !== 'object') return null;
  const o = obj as Record<string, unknown>;
  // OpenAI shape: { id, type, function: { name, arguments } }
  if (o.function && typeof o.function === 'object') {
    const fn = o.function as Record<string, unknown>;
    return { id: typeof o.id === 'string' ? o.id : undefined, name: String(fn.name || ''), arguments: fn.arguments ?? {} };
  }
  const name = o.name ?? o.tool ?? o.tool_name;
  if (typeof name !== 'string' || !name.trim()) return null;
  const args = o.arguments ?? o.args ?? o.parameters ?? o.input ?? {};
  return { id: typeof o.id === 'string' ? o.id : undefined, name, arguments: args };
}

/** Parse <tool_call>...</tool_call> fallback blocks (and bare JSON calls). */
export function extractTextToolCalls(text: string): { text: string; calls: RawToolCall[] } {
  const source = String(text || '');
  const calls: RawToolCall[] = [];
  const blockRe = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/gi;
  let visible = source;
  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(source)) !== null) {
    const inner = (match[1] || '').trim();
    const parsed = inner ? parseLooseJson(inner) : null;
    const items = Array.isArray(parsed) ? parsed : [parsed];
    let added = 0;
    items.forEach((item) => {
      const call = toRawCall(item);
      if (call) { calls.push(call); added += 1; }
    });
    if (!added) calls.push({ name: '<malformed>', arguments: inner });
  }
  if (calls.length) {
    visible = source.replace(blockRe, '').replace(/<\|[a-z_]+\|>/gi, '').replace(/\n{3,}/g, '\n\n').trim();
    return { text: visible, calls };
  }
  // Fallback: a bare JSON object/array with name+arguments at the end of the reply.
  const trimmed = source.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = parseLooseJson(trimmed);
    const items = Array.isArray(parsed) ? parsed : [parsed];
    const bare: RawToolCall[] = [];
    items.forEach((item) => {
      const call = toRawCall(item);
      if (call) bare.push(call);
    });
    if (bare.length && items.every((it) => toRawCall(it) !== null) && trimmed.length <= 6000) {
      return { text: '', calls: bare };
    }
  }
  return { text: source, calls: [] };
}

/** Normalize native tool_calls from the WebLLM worker. */
export function parseNativeToolCalls(toolCalls: unknown): RawToolCall[] {
  const out: RawToolCall[] = [];
  const list = Array.isArray(toolCalls) ? toolCalls : [];
  list.forEach((item) => {
    const raw = item as { id?: string; function?: { name?: string; arguments?: unknown }; name?: string; arguments?: unknown };
    if (raw && raw.function && typeof raw.function === 'object') {
      out.push({ id: raw.id, name: String(raw.function.name || ''), arguments: raw.function.arguments });
    } else {
      const call = toRawCall(item);
      if (call) out.push(call);
    }
  });
  return out;
}

export const PREFIXES = ['functions.', 'function.', 'quiktools.', 'tool.'];

export function normalizeToolName(name: string, known: Map<string, unknown>): string | null {
  let n = String(name || '').trim();
  if (!n) return null;
  if (known.has(n)) return n;
  for (const prefix of PREFIXES) {
    if (n.toLowerCase().startsWith(prefix)) {
      const stripped = n.slice(prefix.length);
      if (known.has(stripped)) return stripped;
      n = stripped;
    }
  }
  const lower = n.toLowerCase();
  if (known.has(lower)) return lower;
  // Allow simple alias: "invoice_create_complete" → "invoice.create_complete"
  const dotted = lower.replace(/__/g, '.').replace(/^([a-z_]+)_([a-z_]+)$/, '$1.$2');
  if (known.has(dotted)) return dotted;
  return null;
}

export interface NormalizeResult {
  invocations: ToolInvocation[];
  rejected: Array<{ name: string; reason: string }>;
}

export function normalizeInvocations(rawCalls: RawToolCall[], knownNames: Map<string, unknown>, knownTools?: Map<string, { aliases?: string[] }>): NormalizeResult {
  const invocations: ToolInvocation[] = [];
  const rejected: Array<{ name: string; reason: string }> = [];
  rawCalls.forEach((raw, index) => {
    const originalName = String(raw.name || '').trim();
    if (originalName === '<malformed>') {
      rejected.push({ name: '(tool call)', reason: 'Tool call arguments were not valid JSON. Send one JSON object inside <tool_call>, for example <tool_call>{"name":"people.search","arguments":{"query":"Mira"}}</tool_call>.' });
      return;
    }
    let resolved = normalizeToolName(originalName, knownNames);
    if (!resolved && knownTools) {
      for (const [toolName, meta] of knownTools.entries()) {
        if (meta.aliases && meta.aliases.some((a) => a.toLowerCase() === originalName.toLowerCase())) {
          resolved = toolName;
          break;
        }
      }
    }
    if (!resolved) {
      rejected.push({ name: originalName || '(missing name)', reason: `Unknown tool "${originalName || '(missing)'}". Use only the tools listed in Available tools.` });
      return;
    }
    let args: Record<string, unknown> = {};
    if (typeof raw.arguments === 'string') {
      const parsed = parseLooseJson(raw.arguments);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) args = parsed as Record<string, unknown>;
      else if (raw.arguments.trim() === '') args = {};
      else {
        rejected.push({ name: resolved, reason: `Arguments for ${resolved} were not valid JSON. Send one JSON object inside <tool_call>.` });
        return;
      }
    } else if (raw.arguments && typeof raw.arguments === 'object' && !Array.isArray(raw.arguments)) {
      args = raw.arguments as Record<string, unknown>;
    } else if (raw.arguments != null && raw.arguments !== '') {
      rejected.push({ name: resolved, reason: `Arguments for ${resolved} must be a JSON object.` });
      return;
    }
    const id = raw.id && raw.id.trim() ? raw.id.trim() : `call_${index + 1}_${Date.now().toString(36)}`;
    invocations.push({ id, name: resolved, arguments: args });
  });
  return { invocations, rejected };
}

export function adaptToolCalls(opts: {
  nativeToolCalls?: unknown;
  text: string;
  knownNames: Map<string, unknown>;
  knownTools?: Map<string, { aliases?: string[] }>;
}): { visibleText: string; invocations: ToolInvocation[]; rejected: Array<{ name: string; reason: string }> } {
  const native = parseNativeToolCalls(opts.nativeToolCalls);
  if (native.length) {
    const norm = normalizeInvocations(native, opts.knownNames, opts.knownTools);
    const visibleText = String(opts.text || '').replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, '').trim();
    return { visibleText, ...norm };
  }
  const extracted = extractTextToolCalls(opts.text);
  const norm = normalizeInvocations(extracted.calls, opts.knownNames, opts.knownTools);
  return { visibleText: extracted.text, ...norm };
}

export function validateToolArgs<T = unknown>(schema: ZodTypeAny, args: unknown, normalizer?: (raw: unknown) => unknown): ValidationOutcome<T> {
  let input = args;
  if (normalizer) {
    try { input = normalizer(args); } catch { input = args; }
  }
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, args: result.data as T };
  const issues = result.error.issues.slice(0, 6).map((issue) => {
    const path = issue.path && issue.path.length ? issue.path.join('.') : '(root)';
    return `${path}: ${issue.message}`;
  });
  return { ok: false, error: issues.join('; ') };
}

/** Render the tool list as compact JSON text for small models that do not support native tools. */
export function schemasToPromptText(schemas: ToolSchema[]): string {
  if (!schemas.length) return '';
  const compact = schemas.map((s) => ({
    name: s.name,
    description: s.description,
    parameters: s.parameters,
  }));
  return JSON.stringify(compact);
}

/** Convert ToolSchema[] to OpenAI-style native tool definitions. */
export function toNativeTools(schemas: ToolSchema[]): Array<{ type: 'function'; function: { name: string; description: string; parameters: Record<string, unknown> } }> {
  return schemas.map((s) => ({ type: 'function' as const, function: { name: s.name, description: s.description, parameters: s.parameters } }));
}
