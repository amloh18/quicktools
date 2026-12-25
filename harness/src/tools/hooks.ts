/* In-process tool hooks (browser-safe analogue of ECC's PreToolUse / PostToolUse hooks).
   Runs before and after every agent tool call:
   - pre: argument size cap, blocked prototype-pollution keys, air-gapped external block;
   - execute: hard timeout linked to the run AbortSignal;
   - post: output summary cap;
   - audit: redacted detail, stable args hash, duration, profile. */
import type { PermissionLevel, PrivacyMode, ToolAuditEntry } from '../types';
import type { ToolDef, ToolResult } from './types';

export type ToolHookProfile = 'minimal' | 'standard' | 'strict';
export const TOOL_HOOK_PROFILES: ToolHookProfile[] = ['minimal', 'standard', 'strict'];

export interface HookLimits {
  timeoutMs: number;
  maxArgsBytes: number;
  maxSummaryChars: number;
}

export const HOOK_LIMITS: Record<ToolHookProfile, HookLimits> = {
  minimal: { timeoutMs: 120000, maxArgsBytes: 200000, maxSummaryChars: 12000 },
  standard: { timeoutMs: 60000, maxArgsBytes: 64000, maxSummaryChars: 8000 },
  strict: { timeoutMs: 30000, maxArgsBytes: 16000, maxSummaryChars: 4000 },
};

export function isToolHookProfile(value: unknown): value is ToolHookProfile {
  return typeof value === 'string' && (TOOL_HOOK_PROFILES as string[]).includes(value);
}

export function resolveHookProfile(requested: unknown, fallback: ToolHookProfile = 'standard'): ToolHookProfile {
  return isToolHookProfile(requested) ? requested : fallback;
}

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function findUnsafeKeys(value: unknown, depth = 0): string | null {
  if (depth > 8 || !value || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const bad = findUnsafeKeys(item, depth + 1);
      if (bad) return bad;
    }
    return null;
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (UNSAFE_KEYS.has(key)) return key;
    const bad = findUnsafeKeys((value as Record<string, unknown>)[key], depth + 1);
    if (bad) return bad;
  }
  return null;
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value ?? {});
  } catch {
    return '[unserializable]';
  }
}

function byteLength(text: string): number {
  try {
    return new TextEncoder().encode(text).length;
  } catch {
    return text.length;
  }
}

export interface PreToolHookResult {
  allow: boolean;
  reason?: string;
  code?: string;
}

export function preToolHook(
  tool: ToolDef,
  args: unknown,
  opts: { profile?: ToolHookProfile; privacyMode: PrivacyMode },
): PreToolHookResult {
  const profile = resolveHookProfile(opts.profile);
  const limits = HOOK_LIMITS[profile];
  const raw = safeStringify(args);
  if (byteLength(raw) > limits.maxArgsBytes) {
    return {
      allow: false,
      code: 'args_too_large',
      reason: `Arguments for ${tool.name} are too large (limit ${limits.maxArgsBytes} bytes in ${profile} mode).`,
    };
  }
  const unsafe = findUnsafeKeys(args);
  if (unsafe) {
    return { allow: false, code: 'unsafe_key', reason: `Arguments for ${tool.name} contain a blocked key "${unsafe}".` };
  }
  if (tool.permission === 'external_network' && opts.privacyMode === 'air-gapped') {
    return { allow: false, code: 'air_gapped', reason: `Tool "${tool.name}" is blocked in Air-gapped mode.` };
  }
  return { allow: true };
}

export function postToolHook(_tool: ToolDef, result: ToolResult, opts: { profile?: ToolHookProfile }): ToolResult {
  const limits = HOOK_LIMITS[resolveHookProfile(opts.profile)];
  if (typeof result.summary === 'string' && result.summary.length > limits.maxSummaryChars) {
    return { ...result, summary: `${result.summary.slice(0, limits.maxSummaryChars)}…[trimmed]` };
  }
  return result;
}

/** Remove secrets and e-mail addresses from strings that are stored in the audit log. */
export function redactSensitive(text: string): string {
  return String(text || '')
    .replace(/\b(Bearer)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [redacted]')
    .replace(/\b(api[_-]?key|token|secret|password|passwd|authorization)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
    .replace(/\b(sk|pk|rk)-[A-Za-z0-9_-]{12,}\b/g, '[redacted]')
    .replace(/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, '[redacted]')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[email]');
}

/** Stable short hash of tool arguments (no raw user data is stored in the audit log). */
export function hashArgs(value: unknown): string {
  const raw = safeStringify(value);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = (Math.imul(h2, 31) + c) >>> 0;
  }
  return h1.toString(36).padStart(7, '0') + h2.toString(36).padStart(7, '0');
}

export function auditDetail(text: string, max = 160): string {
  const clean = redactSensitive(String(text || '').replace(/\s+/g, ' ').trim());
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

export function buildAuditEntry(input: {
  id: string;
  tool: ToolDef;
  status: ToolAuditEntry['status'];
  detail?: string;
  args?: unknown;
  profile?: ToolHookProfile;
  durationMs?: number;
  errorCode?: string;
}): ToolAuditEntry {
  const entry: ToolAuditEntry = {
    id: input.id,
    at: new Date().toISOString(),
    tool: input.tool.name,
    permission: input.tool.permission as PermissionLevel,
    status: input.status,
    detail: auditDetail(input.detail || '', 160),
    argsHash: hashArgs(input.args ?? {}),
    durationMs: Math.max(0, Math.round(input.durationMs || 0)),
    profile: resolveHookProfile(input.profile),
  };
  if (input.errorCode) entry.errorCode = input.errorCode;
  return entry;
}

export class ToolHookTimeoutError extends Error {
  code = 'timeout';
  constructor(message: string) {
    super(message);
    this.name = 'ToolHookTimeoutError';
  }
}

export interface TimedToolOutcome {
  result: ToolResult;
  timedOut: boolean;
  durationMs: number;
}

/** Run a tool with a hard timeout. On timeout the tool's signal is aborted and a clear error result is returned. */
export async function runTimedTool(
  execute: (signal: AbortSignal) => Promise<ToolResult>,
  opts: { timeoutMs: number; signal: AbortSignal },
): Promise<TimedToolOutcome> {
  const started = Date.now();
  const controller = new AbortController();
  const onOuterAbort = (): void => {
    try { controller.abort(); } catch { /* ignore */ }
  };
  if (opts.signal.aborted) controller.abort();
  else opts.signal.addEventListener('abort', onOuterAbort, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  const seconds = Math.max(1, Math.round(opts.timeoutMs / 1000));
  const timeoutError = (): ToolResult => ({
    ok: false,
    summary: `The tool took too long (limit ${seconds}s) and was stopped.`,
    error: 'timeout',
  });
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        try { controller.abort(); } catch { /* ignore */ }
        reject(new ToolHookTimeoutError(`timeout after ${seconds}s`));
      }, Math.max(1, opts.timeoutMs));
    });
    const result = await Promise.race([execute(controller.signal), timeoutPromise]);
    return { result, timedOut: false, durationMs: Date.now() - started };
  } catch (err) {
    if (err instanceof ToolHookTimeoutError || timedOut) {
      return { result: timeoutError(), timedOut: true, durationMs: Date.now() - started };
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
    opts.signal.removeEventListener('abort', onOuterAbort);
  }
}
