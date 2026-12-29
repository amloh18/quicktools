/* Agent harness loop.
   Tier 1: deterministic fast-path (0 LLM tokens).
   Tier 3: domain-routed schemas + tools.discover + universal adapter with Zod validation.
   Composite tools (invoice, bulk docs, image batch) run inside Tier 3 as normal tools.
   LLM reasoning turns are capped at 4 per user message; internal workflow steps are uncapped. */
import type {
  ArtifactCard,
  ChatMessage,
  LoadingState,
  PermissionLevel,
  PrivacyMode,
  RuntimeKind,
  ToolActivityStep,
  ToolAuditEntry,
  WebCitation,
} from '../types';
import type { QuiktoolsResourceScheduler } from '../models/scheduler';
import { createSchedulerRuntime, type AIModelRuntime } from '../models/runtime';
import type { HarnessRuntime } from '../tools/runtime';
import type { ToolDef, ToolResult } from '../tools/types';
import type { ToolRegistry } from '../tools/registry';
import { adaptToolCalls, schemasToPromptText, toNativeTools, validateToolArgs } from '../tools/adapter';
import { checkPermission } from '../tools/permissions';
import { routeDomains, toolsForDomains, toolRelevance, DOMAIN_LABELS, DOMAIN_TOOLS } from '../tools/domains';
import { matchFastPath } from '../tools/fastpath';
import { buildContext, wrapUntrusted, summarizeTurns, extractProtectedFacts, type RecentMessage } from '../context/builder';
import { preToolHook, postToolHook, runTimedTool, buildAuditEntry, resolveHookProfile, HOOK_LIMITS, type ToolHookProfile } from '../tools/hooks';
import { handleAgentSlashCommand } from './commands';
import { formatMemoryBlock } from '../storage/memory';
import { estimateTokens, truncateToTokens } from '../context/tokens';
import { buildSystemPrompt, wrapToolResultForModel } from './system-prompt';
import { getManifest } from '../models/manifest';
import { probeDevice } from '../models/device';
import { newId } from '../util/misc';
import { modelParamsB, runWebLookup, WEB_FALLBACK_NOTE, shouldUseWebLookup } from '../ai/webLookup/index';

export interface AgentCallbacks {
  onDelta?: (text: string) => void;
  onReset?: () => void;
  onActivity?: (steps: ToolActivityStep[], artifacts: ArtifactCard[]) => void;
  onStatus?: (state: 'loading' | 'running' | 'ready' | 'error', stage: string, loadState?: LoadingState) => void;
  onProgress?: (p: { percent: number; loadedMB: number; totalMB: number; file?: string; isCachedRead?: boolean; networkBytes?: number; cacheBytes?: number; loadState?: LoadingState }) => void;
  onConfirm?: (req: { title: string; message: string; confirmLabel?: string }) => Promise<boolean>;
  /** Live web lookup activity line (null clears the line when fetching ends). */
  onWebStep?: (line: string | null) => void;
}

export interface AgentRunInput {
  text: string;
  contextText?: string;
  history?: RecentMessage[];
  mode?: string;
  modeHint?: string;
  modelId?: string;
  runtime?: RuntimeKind;
  preferDevice?: 'webgpu' | 'wasm' | '';
  fallbackModelId?: string;
  maxTokens?: number;
  temperature?: number;
  doSample?: boolean;
  contextTokens?: number;
  /** Composer Web pill: auto (default) | on | off. Air-gapped privacy mode always blocks. */
  webMode?: 'auto' | 'on' | 'off';
  /** Model parameter count (billions) for web grounding size and context caps. */
  modelParamB?: number;
  /** Tool hook profile. Overrides runtime.getHookProfile(). Default: standard. */
  hookProfile?: ToolHookProfile;
  /** Whole-turn wall-clock limit in milliseconds. Default 180000. */
  maxWallMs?: number;
  /** Whole-turn estimated token budget (model output + tool results). Default 12000. */
  maxTotalTokens?: number;
  /** Maximum tool calls executed for one user message. Default 10. */
  maxToolCalls?: number;
  /** Disable automatic session memory hooks (tests and evals). */
  disableMemory?: boolean;
  signal?: AbortSignal;
  callbacks?: AgentCallbacks;
}

export interface AgentRunResult {
  kind: 'fastpath' | 'tool' | 'chat' | 'stopped' | 'error';
  text: string;
  steps: ToolActivityStep[];
  artifacts: ArtifactCard[];
  stopped?: boolean;
  error?: string;
  options?: Array<{ label: string; value: string }>;
  /** Citation chips when live web grounding was used. */
  sources?: WebCitation[];
  /** Subtle fallback note when live web lookup failed (answered locally). */
  webNote?: string;
}

export interface AgentDeps {
  scheduler: QuiktoolsResourceScheduler;
  runtime: HarnessRuntime;
  registry: ToolRegistry;
  modelRuntime?: AIModelRuntime;
}

const MAX_LLM_TURNS = 4;
const MAX_TOOL_CALLS_PER_TURN = 3;
const MAX_SELF_CORRECTIONS = 1;
const DEFAULT_MAX_WALL_MS = 180000;
const DEFAULT_MAX_TOTAL_TOKENS = 12000;
const DEFAULT_MAX_TOOL_CALLS = 10;
const PRE_COMPACT_HISTORY_THRESHOLD = 24;

function toolDisplayName(tool: ToolDef): string {
  const map: Record<string, string> = {
    'people.search': 'Searched People',
    'people.get': 'Read person record',
    'branding.get_profile': 'Applied Branding',
    'invoice.create_complete': 'Generated Invoice',
    'docs.generate_for_person': 'Generated Document',
    'docs.bulk_generate': 'Bulk generated Documents',
    'pdf.scan_and_extract': 'Scanned PDF',
    'pdf.merge': 'Merged PDFs',
    'pdf.split': 'Split PDF',
    'pdf.extract_pages': 'Extracted PDF pages',
    'pdf.rotate': 'Rotated PDF',
    'pdf.compress': 'Compressed PDF',
    'image_studio.process': 'Processed image',
    'image_studio.batch': 'Batch processed images',
    'file.create_zip': 'Created ZIP archive',
    'text.transform': 'Processed text',
    'writing.prompt': 'Wrote prompt',
    'writing.paraphrase': 'Paraphrased text',
    'writing.grammar': 'Fixed grammar',
    'writing.humanize': 'Humanized text',
    'writing.summarize': 'Summarized text',
    'writing.translate': 'Translated text',
    'writing.detect_ai': 'Checked AI patterns',
    'writing.plagiarism': 'Checked originality',
    'writing.citation': 'Formatted citation',
    'image_gen.create': 'Generated image',
    'web.search': 'Searched the web',
    'web.read_url': 'Read web page',
    'tools.discover': 'Found tools',
    set_theme: 'Set theme',
    get_outline_summary: 'Read outline',
    inspect_layout: 'Inspected layout',
    request_media_slot: 'Reserved image slot',
    doc_create_outline: 'Created document outline',
    doc_append_blocks: 'Added document blocks',
    doc_add_table: 'Added table',
    doc_add_visual: 'Added visual',
    doc_patch_block: 'Patched block',
    slide_create_outline: 'Created slide outline',
    slide_create: 'Added slide',
    slide_patch_zone: 'Patched slide zone',
    slide_split: 'Split slide',
    slide_add_visual: 'Added slide visual',
    'doc_intent.interpret': 'Read document intent',
    'doc_intent.create_dynamic': 'Created dynamic document',
    'doc_intent.edit_active': 'Edited active document',
    'doc_intent.validate': 'Validated document',
    'doc_design.list_compatible': 'Listed designs',
    'doc_design.preview_variant': 'Previewed design',
    'doc_design.apply_variant': 'Applied design',
  };
  return map[tool.name] || tool.name;
}

function resultText(result: ToolResult): string {
  if (result.needsInput) {
    const opts = result.needsInput.options.map((o, i) => `${i + 1}. ${o.label}`).join('\n');
    return `${result.summary}\n${result.needsInput.question}\n${opts}`;
  }
  return result.summary || (result.ok ? 'Done.' : (result.error || 'The tool failed.'));
}

function contentForModel(result: ToolResult): string {
  const maxTokens = 700;
  if (!result.ok && !result.summary) return `Tool failed: ${result.error || 'unknown error'}`;
  const base = result.summary || '';
  const dataText = result.data != null && !result.needsInput ? `\nData: ${JSON.stringify(result.data)}` : '';
  const content = truncateToTokens(base + dataText, maxTokens);
  return result.untrusted ? wrapUntrusted(result.source || 'tool', content) : content;
}

function stableArgsKey(value: unknown): string {
  if (value == null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(stableArgsKey).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj).sort().map((k) => `${JSON.stringify(k)}:${stableArgsKey(obj[k])}`).join(',')}}`;
}

function trimWorking(messages: ChatMessage[], budgetTokens: number): ChatMessage[] {
  if (!messages.length) return messages;
  const system = messages[0]!;
  const rest = messages.slice(1);
  const reserve = Math.min(1100, Math.floor(budgetTokens * 0.3));
  let remaining = Math.max(200, budgetTokens - estimateTokens(system.content) - reserve);
  const kept: ChatMessage[] = [];
  for (let i = rest.length - 1; i >= 0; i--) {
    const m = rest[i]!;
    const cost = estimateTokens(m.content) + (m.tool_calls ? estimateTokens(JSON.stringify(m.tool_calls)) : 0) + 8;
    if (cost > remaining && kept.length > 0) {
      // Always keep the newest message even if large (it carries the latest tool result).
      if (i === rest.length - 1) { kept.unshift(m); break; }
      continue;
    }
    remaining -= cost;
    kept.unshift(m);
  }
  return [system, ...kept];
}

export function createAgent(deps: AgentDeps): { run: (input: AgentRunInput) => Promise<AgentRunResult> } {
  const { scheduler, runtime, registry } = deps;
  const modelRuntime: AIModelRuntime = deps.modelRuntime || createSchedulerRuntime(scheduler, 'chat');

  async function askConfirm(req: { title: string; message: string; confirmLabel?: string }): Promise<boolean> {
    try {
      if (!currentCallbacks.onConfirm) return false;
      return await currentCallbacks.onConfirm(req);
    } catch {
      return false;
    }
  }

  async function executeTool(
    tool: ToolDef,
    args: unknown,
    base: { attachments: AgentRunInput extends never ? never : ReturnType<HarnessRuntime['getAttachments']>; privacyMode: PrivacyMode; signal: AbortSignal; steps: ToolActivityStep[]; artifacts: ArtifactCard[]; emit: () => void; requestId: string; toolIndex: number; userText?: string; contextText?: string; profile: ToolHookProfile },
  ): Promise<{ result: ToolResult; status: ToolActivityStep['status']; detail: string }> {
    const limits = HOOK_LIMITS[base.profile];
    const startedMs = Date.now();
    const denied = (detail: string): { result: ToolResult; status: ToolActivityStep['status']; detail: string } => ({
      result: { ok: false, summary: `The user denied this action. ${detail}`, error: 'denied' },
      status: 'blocked',
      detail,
    });

    // 0. Pre-tool hooks: argument size cap, blocked keys, air-gapped external tools.
    const pre = preToolHook(tool, args, { profile: base.profile, privacyMode: base.privacyMode });
    if (!pre.allow) {
      const reason = pre.reason || `Tool "${tool.name}" is blocked.`;
      audit(tool, 'blocked', reason, { args, profile: base.profile, durationMs: 0, errorCode: pre.code });
      return { result: { ok: false, summary: reason, error: pre.code || 'blocked_by_hook' }, status: 'blocked', detail: reason };
    }

    // 1. Permission gate against the active Privacy Mode.
    const gate = checkPermission(tool.permission, base.privacyMode, { confirmed: false });
    let confirmed = false;
    if (!gate.allowed) {
      if (gate.reason) {
        audit(tool, 'blocked', gate.reason, { args, profile: base.profile, durationMs: Date.now() - startedMs, errorCode: 'blocked_by_privacy_mode' });
        return { result: { ok: false, summary: gate.reason, error: 'blocked_by_privacy_mode' }, status: 'blocked', detail: gate.reason };
      }
      if (gate.needsConfirm) {
        const ok = await askConfirm(gate.needsConfirm);
        if (!ok) {
          audit(tool, 'denied', 'User cancelled confirmation', { args, profile: base.profile, durationMs: Date.now() - startedMs });
          return denied('No request was sent.');
        }
        confirmed = true;
      }
    }

    const runOnce = async (isConfirmed: boolean): Promise<ToolResult> => {
      const ctx = {
        runtime,
        signal: base.signal,
        privacyMode: base.privacyMode,
        confirmed: isConfirmed,
        requestId: base.requestId,
        attachments: base.attachments,
        userText: base.userText || '',
        contextText: base.contextText || '',
        onDelta: (text: string) => {
          try { currentCallbacks.onDelta?.(text); } catch { /* UI errors must not break tool runs */ }
        },
        onStep: (step: ToolActivityStep) => {
          base.steps.push({ ...step, status: step.status === 'running' ? 'done' : step.status });
          base.emit();
        },
      };
      try {
        // Hard per-tool timeout linked to the run signal, then the post-tool output cap.
        const outcome = await runTimedTool(
          (signal) => tool.execute(args, { ...ctx, signal }),
          { timeoutMs: limits.timeoutMs, signal: base.signal },
        );
        return postToolHook(tool, outcome.result, { profile: base.profile });
      } catch (err) {
        const message = String((err as Error)?.message || err || 'The tool failed.');
        return { ok: false, summary: `The tool failed: ${message}`, error: 'exception' };
      }
    };

    let result = await runOnce(confirmed);
    // Workflow-level confirmation (bulk > 10 rows, experimental actions).
    if (result.needsConfirmation && !confirmed) {
      const ok = await askConfirm(result.needsConfirmation);
      if (!ok) {
        audit(tool, 'denied', result.needsConfirmation.title, { args, profile: base.profile, durationMs: Date.now() - startedMs });
        base.steps.push({ label: `Cancelled: ${result.needsConfirmation.title}`, status: 'blocked' });
        base.emit();
        return { result: { ok: false, summary: `The user cancelled: ${result.needsConfirmation.title}. Nothing was changed.`, error: 'denied' }, status: 'blocked', detail: 'Cancelled by user' };
      }
      result = await runOnce(true);
    }
    if (result.needsInput) {
      audit(tool, 'confirm_required', result.needsInput.question, { args, profile: base.profile, durationMs: Date.now() - startedMs });
      return { result, status: 'confirm', detail: result.needsInput.question };
    }
    audit(tool, result.ok ? 'ok' : 'error', result.summary.slice(0, 180), {
      args, profile: base.profile, durationMs: Date.now() - startedMs, errorCode: result.ok ? undefined : result.error,
    });
    return { result, status: result.ok ? 'done' : 'error', detail: result.error || '' };
  }

  const currentCallbacks: AgentCallbacks = {};
  const currentMode: { privacy: PrivacyMode } = { privacy: 'local-first' };

  function audit(
    tool: ToolDef,
    status: ToolAuditEntry['status'],
    detail: string,
    meta: { args?: unknown; profile?: ToolHookProfile; durationMs?: number; errorCode?: string } = {},
  ): void {
    try {
      const entry = buildAuditEntry({
        id: newId('audit'), tool, status, detail,
        args: meta.args, profile: meta.profile, durationMs: meta.durationMs, errorCode: meta.errorCode,
      });
      runtime.audit?.(entry);
    } catch { /* audit must never break a run */ }
  }

  async function run(input: AgentRunInput): Promise<AgentRunResult> {
    const startedAtMs = Date.now();
    let result: AgentRunResult;
    try {
      result = await runInner(input);
    } catch (err) {
      result = { kind: 'error', text: '', error: String((err as Error)?.message || err || 'The local AI failed.'), steps: [], artifacts: [] };
    }
    try {
      runtime.metrics?.record('turn', 'agent.run', { ms: Date.now() - startedAtMs, ok: result.kind !== 'error' });
      if (result.kind === 'error') runtime.metrics?.record('fallback', 'model-error', { ok: false });
    } catch { /* metrics must never break a run */ }
    return result;
  }

  async function runInner(input: AgentRunInput): Promise<AgentRunResult> {
    Object.assign(currentCallbacks, {
      onDelta: input.callbacks?.onDelta,
      onReset: input.callbacks?.onReset,
      onActivity: input.callbacks?.onActivity,
      onStatus: input.callbacks?.onStatus,
      onProgress: input.callbacks?.onProgress,
      onConfirm: input.callbacks?.onConfirm,
      onWebStep: input.callbacks?.onWebStep,
    });
    const callbacks = currentCallbacks;
    const signal = input.signal || new AbortController().signal;
    const privacyMode = runtime.getPrivacyMode();
    currentMode.privacy = privacyMode;
    const text = String(input.text || '').trim();
    const steps: ToolActivityStep[] = [];
    const artifacts: ArtifactCard[] = [];
    const emit = (): void => {
      try { callbacks.onActivity?.([...steps], [...artifacts]); } catch { /* ignore UI errors */ }
    };
    const requestId = newId('agent');
    const startedAt = Date.now();
    const maxWallMs = Math.max(1000, input.maxWallMs || DEFAULT_MAX_WALL_MS);
    const maxTotalTokens = Math.max(200, input.maxTotalTokens || DEFAULT_MAX_TOTAL_TOKENS);
    const maxToolCalls = Math.max(1, input.maxToolCalls || DEFAULT_MAX_TOOL_CALLS);
    const hookProfile = resolveHookProfile(input.hookProfile ?? runtime.getHookProfile?.(), 'standard');
    let totalTokens = 0;
    let toolCallsUsed = 0;
    const recordMetric = (kind: string, name: string, data?: { ms?: number; value?: number; ok?: boolean }): void => {
      try { runtime.metrics?.record(kind, name, data); } catch { /* metrics must never break a run */ }
    };
    const attachments = runtime.getAttachments();
    const addArtifacts = (list?: ArtifactCard[]): void => {
      if (!list || !list.length) return;
      list.forEach((a) => {
        const card: ArtifactCard = { ...a, regeneratePrompt: a.regeneratePrompt || text };
        if (!artifacts.some((x) => x.id === card.id)) artifacts.push(card);
      });
      runtime.registerArtifacts(artifacts.slice(-12));
    };

    /* ------------------------- Tier 1: fast path ------------------------- */
    const fp = matchFastPath({ text, attachments: attachments.map((a) => a.manifest), privacyMode });
    if (fp) {
      if (fp.kind === 'reply') {
        steps.push({ label: fp.label, status: 'done' });
        emit();
        return { kind: 'fastpath', text: fp.reply, steps, artifacts };
      }
      if (fp.kind === 'route' && fp.route) {
        runtime.navigate(fp.route);
        steps.push({ label: `Opened ${fp.label}`, status: 'done' });
        emit();
        return { kind: 'fastpath', text: fp.reply, steps, artifacts };
      }
      if (fp.kind === 'tool' && fp.tool) {
        const tool = registry.get(fp.tool);
        const hidden = tool && tool.permission === 'external_network' && privacyMode === 'air-gapped';
        if (tool && !hidden) {
          const validation = validateToolArgs(tool.zod, fp.args || {}, tool.normalizeArgs);
          if (validation.ok) {
            const step: ToolActivityStep = { label: fp.reply || toolDisplayName(tool), status: 'running' };
            steps.push(step);
            emit();
            callbacks.onStatus?.('running', fp.reply || `${toolDisplayName(tool)}…`);
            const toolStarted = Date.now();
            const outcome = await executeTool(tool, validation.args, {
              attachments, privacyMode, signal, steps, artifacts, emit, requestId, toolIndex: 0,
              userText: text, contextText: input.contextText || '', profile: hookProfile,
            });
            toolCallsUsed += 1;
            recordMetric('tool', tool.name, { ms: Date.now() - toolStarted, ok: outcome.result.ok });
            step.status = outcome.status;
            step.detail = outcome.detail || undefined;
            addArtifacts(outcome.result.artifacts);
            emit();
            if (outcome.result.artifacts && outcome.result.steps) {
              // Composite pipelines already pushed steps through ctx.onStep.
            }
            return {
              kind: 'tool',
              text: resultText(outcome.result),
              steps,
              artifacts,
              options: outcome.result.needsInput?.options,
            };
          }
        }
      }
    }

    /* ------------------------- Agent slash commands (0 LLM tokens) ------------------------- */
    if (text.startsWith('/')) {
      const slashResult = await handleAgentSlashCommand({
        text, history: input.history || [], registry, privacyMode, memory: runtime.memory,
      });
      if (slashResult) {
        steps.push({ label: slashResult.label, status: 'done' });
        emit();
        recordMetric('command', slashResult.kind, { ok: true });
        callbacks.onDelta?.(slashResult.reply);
        callbacks.onStatus?.('ready', 'Done');
        return { kind: 'fastpath', text: slashResult.reply, steps, artifacts };
      }
    }

    /* --------------- Pre-compaction memory hook (writes a snapshot to local memory) --------------- */
    if (runtime.memory && !input.disableMemory && (input.history?.length || 0) >= PRE_COMPACT_HISTORY_THRESHOLD) {
      try {
        const history = input.history || [];
        const facts = extractProtectedFacts(history);
        const builtSummary = summarizeTurns(history, facts);
        await runtime.memory.save({ auto: true, summary: builtSummary.text, facts: builtSummary.protectedFacts || facts, messageCount: history.length });
        recordMetric('hook', 'pre-compact', { ok: true });
      } catch { /* memory hooks must never break a run */ }
    }

    /* ------------------------- Tier 3: live web grounding (keyless, client-side) ------------------------- */
    const modelId = input.modelId || scheduler.getSlotState('chat').desiredModelId || 'onnx-community/Qwen3-0.6B-ONNX';
    let webSources: WebCitation[] = [];
    let webGrounding = '';
    let webNote: string | undefined;
    const webMeta = (): { sources?: WebCitation[]; webNote?: string } => {
      const meta: { sources?: WebCitation[]; webNote?: string } = {};
      if (webSources.length) meta.sources = webSources;
      if (webNote) meta.webNote = webNote;
      return meta;
    };
    const budgetStop = (reason: string): AgentRunResult => {
      const msg = `Stopped: ${reason} Try a smaller or simpler request.`;
      callbacks.onDelta?.(msg);
      callbacks.onStatus?.('ready', 'Stopped');
      recordMetric('fallback', 'budget', { ok: false });
      return { kind: 'stopped', text: msg, steps, artifacts, stopped: true, ...webMeta() };
    };
    try {
      if (privacyMode !== 'air-gapped' && (input.webMode || 'auto') !== 'off') {
        const prevUsers = (input.history || []).filter((m) => m.role === 'user').map((m) => m.content);
        const wantsLookup = shouldUseWebLookup(text, { webMode: input.webMode, privacyMode, history: prevUsers });
        let lookupAllowed = wantsLookup;
        if (wantsLookup && privacyMode === 'local-first') {
          lookupAllowed = await askConfirm({
            title: 'Allow a live web lookup?',
            message: 'This request sends only the search query or URL to the Quiktools web proxy. Your chats, files and workspace records stay on this device.',
            confirmLabel: 'Allow this lookup',
          });
        }
        const lookup = lookupAllowed ? await runWebLookup({
          text,
          history: prevUsers,
          webMode: input.webMode,
          privacyMode,
          modelId,
          paramB: input.modelParamB ?? modelParamsB(modelId),
          signal,
          onStatus: (line) => {
            callbacks.onWebStep?.(line);
            callbacks.onStatus?.('running', line);
            const existing = steps.find((s) => s.label === line);
            if (existing) existing.status = 'running';
            else steps.push({ label: line, status: 'running' });
            emit();
          },
        }) : { attempted: false, blocked: false, ok: false, sources: [], grounding: null as never };
        if (lookup.attempted) {
          if (lookup.ok && lookup.grounding.hasLiveData) {
            webGrounding = lookup.grounding.systemText;
            webSources = lookup.grounding.sources;
            steps.forEach((s) => { if (s.status === 'running' && /\.\.\.$/.test(s.label)) s.status = 'done'; });
            const doneLabel = `Checked live web (${webSources.length} source${webSources.length === 1 ? '' : 's'})`;
            steps.push({ label: doneLabel, status: 'done' });
          } else {
            webNote = WEB_FALLBACK_NOTE;
            steps.forEach((s) => { if (s.status === 'running' && /\.\.\.$/.test(s.label)) s.status = 'error'; });
          }
          emit();
          callbacks.onWebStep?.(null);
        }
      }
    } catch { /* live web lookup must never break local answering */ }

    /* ------------------------- Tier 3: domain routing ------------------------- */
    const manifest = getManifest(modelId);
    const device = await probeDevice();
    const effectiveRuntime: RuntimeKind = input.runtime || (manifest ? manifest.runtime : 'transformers');
    const nativeAllowed = effectiveRuntime === 'webllm' && input.preferDevice !== 'wasm' && device.hasWebGpu && Boolean(manifest && manifest.supportsToolCalling);
    const route = routeDomains(text, attachments.map((a) => a.manifest), privacyMode);
    const available = registry.availableNames(privacyMode);
    const docMode: 'document' | 'deck' | null = route.domains.includes('slides') ? 'deck' : route.domains.includes('docgen') ? 'document' : null;
    // Rank tools inside each routed domain by how well their name/aliases match the message.
    const names = toolsForDomains(route.domains, privacyMode, available, (name) => toolRelevance(registry.get(name), text)).filter((name) => {
      const t = registry.get(name);
      if (!t || !t.docgenMode || t.docgenMode === 'shared') return true;
      if (docMode === 'document') return t.docgenMode === 'document';
      if (docMode === 'deck') return t.docgenMode === 'deck';
      return false;
    });
    if (available.has('tools.discover') && !names.includes('tools.discover')) names.push('tools.discover');
    // Only routed tools (plus tools.discover and any custom tool not mapped to a domain) are callable by the model.
    const domainListed = new Set(Object.values(DOMAIN_TOOLS).flat());
    const allowedNames = new Set<string>(names);
    registry.list().forEach((t) => { if (!domainListed.has(t.name)) allowedNames.add(t.name); });
    const specs = registry.specsFor(names, privacyMode);
    const contextTokens = input.contextTokens || (manifest && manifest.defaultContextTokens) || 4096;

    const systemPrompt = buildSystemPrompt({
      nativeTools: nativeAllowed,
      hasTools: specs.schemas.length > 0,
      mode: input.mode,
      modeHint: input.modeHint,
      domains: route.domains.map((d) => DOMAIN_LABELS[d] || d),
      domainIds: route.domains,
      text,
    });
    const toolSchemasText = specs.schemas.length
      ? schemasToPromptText(specs.schemas) + (nativeAllowed ? '\nFallback only if no function tools are available: reply with <tool_call>{"name":"tool.name","arguments":{...}}</tool_call>' : '')
      : '';

    const workspaceManifest = runtime.getWorkspaceSummary();
    let sessionMemoryText = '';
    try {
      const active = runtime.memory ? await runtime.memory.getActive() : null;
      if (active) sessionMemoryText = formatMemoryBlock(active);
    } catch { /* memory is optional */ }
    const built = buildContext({
      modelContextTokens: contextTokens,
      systemPrompt,
      toolSchemasText,
      workspaceManifest,
      summary: null,
      messages: input.history || [],
      attachments,
      query: text,
      userContext: input.contextText,
      userMemory: sessionMemoryText || undefined,
      webGrounding,
      maxRecentMessages: 8,
    });
    let working: ChatMessage[] = built.messages.slice();
    let accumulated = '';
    let selfCorrections = 0;

    callbacks.onStatus?.('running', stateStage(modelRuntime.getStatus().state, specs.tools.length));

    /* ------------------------- LLM reasoning turns (max 4) ------------------------- */
    for (let turn = 0; turn < MAX_LLM_TURNS; turn++) {
      if (signal.aborted) return { kind: 'stopped', text: accumulated, steps, artifacts, stopped: true };
      if (Date.now() - startedAt > maxWallMs) return budgetStop('this request reached the time limit.');
      if (totalTokens > maxTotalTokens) return budgetStop('this request reached the token budget.');
      accumulated = '';
      let result;
      try {
        result = await modelRuntime.generate(trimWorking(working, built.budgetTokens), {
          modelId,
          runtime: input.runtime,
          preferDevice: input.preferDevice,
          fallbackModelId: input.fallbackModelId,
          tools: nativeAllowed ? toNativeTools(specs.schemas) : undefined,
          maxTokens: input.maxTokens || 512,
          temperature: input.temperature,
          doSample: input.doSample,
          signal,
          onStatus: (s) => {
            if (s.status === 'downloading' || s.loadState === 'DOWNLOADING') {
              callbacks.onStatus?.('loading', s.stage, s.loadState || 'DOWNLOADING');
            } else {
              callbacks.onStatus?.('running', s.stage || 'Thinking…', s.loadState);
            }
          },
          onProgress: (p) => callbacks.onProgress?.(p),
          onChunk: (chunk) => {
            accumulated += chunk;
            callbacks.onDelta?.(accumulated);
          },
        });
      } catch (err) {
        const e = err as { code?: string; name?: string; message?: string };
        if (e && (e.code === 'stopped' || e.name === 'AbortError') || signal.aborted) {
          return { kind: 'stopped', text: accumulated, steps, artifacts, stopped: true };
        }
        return { kind: 'error', text: accumulated, error: String((e && e.message) || err || 'The local AI failed.'), steps, artifacts, ...webMeta() };
      }
      totalTokens += estimateTokens(String(result.text || accumulated || '')) + 60;
      if (result.stopped || signal.aborted) {
        return { kind: 'stopped', text: accumulated || result.text || '', steps, artifacts, stopped: true };
      }

      const allowedTools = new Map<string, ToolDef>();
      registry.knownNames().forEach((t, n) => {
        if (allowedNames.has(n) || (privacyMode === 'air-gapped' && t.permission === 'external_network')) allowedTools.set(n, t);
      });
      const adapted = adaptToolCalls({
        nativeToolCalls: result.toolCalls,
        text: result.text || accumulated,
        knownNames: allowedTools,
        knownTools: allowedTools,
      });
      const invocations = adapted.invocations.slice(0, MAX_TOOL_CALLS_PER_TURN);
      const extraRejected = adapted.invocations.slice(MAX_TOOL_CALLS_PER_TURN).length;
      const problems: string[] = adapted.rejected.map((r) => r.reason);
      if (extraRejected) problems.push(`Too many tool calls in one turn (max ${MAX_TOOL_CALLS_PER_TURN}).`);

      // No tool calls → final answer.
      if (!invocations.length && !problems.length) {
        const finalText = String(adapted.visibleText || result.text || '').trim() || accumulated.trim() || 'Done.';
        callbacks.onDelta?.(finalText);
        callbacks.onStatus?.('ready', 'Done');
        return { kind: 'chat', text: finalText, steps, artifacts, ...webMeta() };
      }

      // Tool call turn: clear provisional streamed text (it was tool markup / reasoning).
      callbacks.onReset?.();
      callbacks.onStatus?.('running', `Using ${invocations.length || 1} tool${invocations.length === 1 ? '' : 's'}…`);

      if (invocations.length) {
        const assistantMsg: ChatMessage = {
          role: 'assistant',
          content: adapted.visibleText || '',
          ...(nativeAllowed && result.toolCalls
            ? { tool_calls: invocations.map((iv) => ({ id: iv.id, type: 'function' as const, function: { name: iv.name, arguments: JSON.stringify(iv.arguments) } })) }
            : {}),
        };
        working.push(assistantMsg);
      }

      let hadProblem = problems.length > 0;
      let executed = 0;
      const directTexts: string[] = [];
      const completedCalls = new Map<string, string>();
      for (const inv of invocations) {
        if (signal.aborted) return { kind: 'stopped', text: '', steps, artifacts, stopped: true };
        if (toolCallsUsed >= maxToolCalls) return budgetStop(`this request reached the tool call limit (${maxToolCalls}).`);
        const callKey = `${inv.name}:${stableArgsKey(inv.arguments)}`;
        if (completedCalls.has(callKey)) {
          working.push(nativeAllowed && result.toolCalls
            ? { role: 'tool', tool_call_id: inv.id, name: inv.name, content: completedCalls.get(callKey)! }
            : { role: 'user', content: wrapToolResultForModel(inv.name, completedCalls.get(callKey)!, false) });
          continue;
        }
        const tool = registry.get(inv.name);
        if (!tool) {
          problems.push(`Unknown tool "${inv.name}".`);
          hadProblem = true;
          continue;
        }
        if (tool.permission === 'external_network' && privacyMode === 'air-gapped') {
          problems.push(`Tool "${inv.name}" is blocked in Air-gapped mode.`);
          audit(tool, 'blocked', 'Air-gapped mode blocks external network tools.', { args: inv.arguments, profile: hookProfile, durationMs: 0, errorCode: 'air_gapped' });
          hadProblem = true;
          continue;
        }
        const validation = validateToolArgs(tool.zod, inv.arguments, tool.normalizeArgs);
        if (!validation.ok) {
          problems.push(`Invalid arguments for ${inv.name}: ${validation.error}`);
          hadProblem = true;
          audit(tool, 'error', `Validation: ${validation.error || ''}`.slice(0, 180));
          continue;
        }
        const step: ToolActivityStep = { label: `${toolDisplayName(tool)}…`, status: 'running' };
        steps.push(step);
        emit();
        const toolStarted = Date.now();
        const outcome = await executeTool(tool, validation.args, {
          attachments, privacyMode, signal, steps, artifacts, emit, requestId, toolIndex: executed,
          userText: text, contextText: input.contextText || '', profile: hookProfile,
        });
        executed += 1;
        toolCallsUsed += 1;
        recordMetric('tool', tool.name, { ms: Date.now() - toolStarted, ok: outcome.result.ok });
        step.label = outcome.result.ok || outcome.result.needsInput ? toolDisplayName(tool) : `${toolDisplayName(tool)} failed`;
        step.status = outcome.result.ok || outcome.result.needsInput ? 'done' : outcome.status;
        step.detail = outcome.detail || undefined;
        addArtifacts(outcome.result.artifacts);
        if (outcome.result.ok && outcome.result.directResponse && outcome.result.summary) directTexts.push(outcome.result.summary);
        emit();

        const forModel = outcome.result.needsInput
          ? `${outcome.result.summary}\nQuestion: ${outcome.result.needsInput.question}\nOptions: ${outcome.result.needsInput.options.map((o) => `${o.label} (${o.value})`).join('; ')}`
          : contentForModel(outcome.result);
        if (outcome.result.ok) completedCalls.set(callKey, forModel);
        if (inv.name === 'tools.discover' && outcome.result.ok && outcome.result.data && Array.isArray((outcome.result.data as { tools?: unknown }).tools)) {
          for (const found of (outcome.result.data as { tools?: Array<{ name?: string }> }).tools || []) {
            if (found && typeof found.name === 'string') allowedNames.add(found.name);
          }
        }
        totalTokens += estimateTokens(forModel);
        if (nativeAllowed && result.toolCalls) {
          working.push({ role: 'tool', tool_call_id: inv.id, name: inv.name, content: forModel });
        } else {
          working.push({ role: 'user', content: wrapToolResultForModel(inv.name, forModel, Boolean(outcome.result.untrusted), outcome.result.source) });
        }
        // One clean disambiguation question: stop and ask the user.
        if (outcome.result.needsInput) {
          const q = outcome.result.needsInput;
          callbacks.onStatus?.('ready', 'Needs your choice');
          return {
            kind: 'tool',
            text: `${outcome.result.summary}\n${q.question}\n${q.options.map((o, i) => `${i + 1}. ${o.label}`).join('\n')}`,
            steps,
            artifacts,
            options: q.options,
            ...webMeta(),
          };
        }
      }

      // Tools that already wrote the final answer (for example writing.paraphrase) finish the turn here.
      if (directTexts.length && !hadProblem) {
        const finalText = directTexts.join('\n\n');
        callbacks.onDelta?.(finalText);
        callbacks.onStatus?.('ready', 'Done');
        return { kind: 'tool', text: finalText, steps, artifacts, ...webMeta() };
      }

      if (hadProblem) {
        selfCorrections += 1;
        if (selfCorrections > MAX_SELF_CORRECTIONS) {
          const msg = `I could not run the tool. ${problems[0] || 'The request was not valid.'}`;
          callbacks.onDelta?.(msg);
          return { kind: 'chat', text: msg, steps, artifacts, ...webMeta() };
        }
        working.push({
          role: 'user',
          content: `Tool call error: ${problems.join(' ')} Reply again with ONE corrected <tool_call> using only listed tool names and exact schema arguments, or answer without a tool.`,
        });
        continue;
      }

      if (executed > 0 && turn === MAX_LLM_TURNS - 1) {
        // No LLM turns left: answer deterministically from the collected steps/artifacts.
        const lines = steps.filter((s) => s.detail || s.status === 'done').map((s) => `${s.label}${s.detail ? `: ${s.detail}` : ''}`).slice(-4);
        const summaryText = lines.length ? `Done. ${lines.join('. ')}.` : 'Done.';
        callbacks.onDelta?.(summaryText);
        return { kind: 'tool', text: summaryText, steps, artifacts, ...webMeta() };
      }
    }

    const fallbackText = accumulated.trim() || 'I could not complete this request in the allowed number of steps. Please try a more specific request.';
    return { kind: 'chat', text: fallbackText, steps, artifacts, ...webMeta() };
  }

  return { run };
}

function stateStage(state: string, toolCount: number): string {
  if (state === 'loading') return 'Waking cached model…';
  if (state === 'offloaded') return 'Waking cached model…';
  if (state === 'recovering') return 'Recovering local AI…';
  return toolCount > 0 ? 'Thinking with local tools…' : 'Thinking…';
}
