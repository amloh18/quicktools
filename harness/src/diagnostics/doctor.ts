/* Diagnostics "doctor": checks the browser environment, storage, models, tools,
   hooks and skills, then returns a copy-pasteable report for support.
   The report contains only versions, booleans, counts and short redacted messages. */
import type { BrowserSupportReport, OriginContextReport } from '../models/compatibility';
import type { ModelLoadDiagnostics } from '../types';
import type { ToolRegistry } from '../tools/registry';
import type { SkillDef } from '../agent/skills';
import { validateSkills } from '../agent/skills';
import { isToolHookProfile, redactSensitive, TOOL_HOOK_PROFILES } from '../tools/hooks';

export interface DoctorCheck {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface DoctorReport {
  ok: boolean;
  appVersion: string;
  generatedAt: string;
  summary: { pass: number; warn: number; fail: number };
  checks: DoctorCheck[];
}

export interface DoctorInput {
  appVersion: string;
  browser?: BrowserSupportReport;
  origin?: OriginContextReport;
  slots?: ModelLoadDiagnostics[];
  storage?: { kind: 'ephemeral' | 'persistent'; persisted?: boolean | null; quota?: number; usage?: number } | null;
  registry?: ToolRegistry;
  hooksProfile?: string;
  skills?: SkillDef[];
  modelCount?: number;
  cachedModels?: number;
}

function formatMB(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${Math.round(mb)} MB`;
}

function safeDetail(text: string): string {
  const clean = redactSensitive(String(text || '').replace(/\s+/g, ' ').trim());
  return clean.length > 180 ? `${clean.slice(0, 180)}…` : clean;
}

export function runDoctor(input: DoctorInput): DoctorReport {
  const checks: DoctorCheck[] = [];
  const add = (id: string, label: string, status: DoctorCheck['status'], detail: string): void => {
    checks.push({ id, label, status, detail: safeDetail(detail) });
  };

  add('app.version', 'App version', input.appVersion ? 'pass' : 'fail', input.appVersion || 'Missing app version.');

  if (input.browser) {
    add(
      'browser.support',
      'Browser support',
      input.browser.supported ? 'pass' : 'fail',
      input.browser.supported
        ? `${input.browser.reason} WebGPU: ${input.browser.hasWebGpu ? 'yes' : 'no'}; Workers: ${input.browser.hasWorker ? 'yes' : 'no'}.`
        : input.browser.reason,
    );
  } else {
    add('browser.support', 'Browser support', 'warn', 'Browser capability report was not available.');
  }

  if (input.origin) {
    const warnings = input.origin.warnings || [];
    add(
      'origin.context',
      'Origin and secure context',
      warnings.length ? 'warn' : 'pass',
      warnings.length ? `${input.origin.origin}: ${warnings.join(' ')}` : `${input.origin.origin} (HTTPS: ${input.origin.isHttps ? 'yes' : 'no'}).`,
    );
  } else {
    add('origin.context', 'Origin and secure context', 'warn', 'Origin report was not available.');
  }

  if (!input.storage) {
    add('storage.mode', 'Storage mode', 'warn', 'Storage information was not available.');
  } else if (input.storage.kind === 'persistent') {
    add('storage.mode', 'Storage mode', 'pass', 'Persistent user storage (IndexedDB) is active.');
  } else {
    add('storage.mode', 'Storage mode', 'warn', 'Guest session storage is temporary. Sign in to keep chats, workspace data and memory across visits.');
  }

  if (input.storage && typeof input.storage.quota === 'number' && input.storage.quota > 0) {
    const free = Math.max(0, input.storage.quota - (input.storage.usage || 0));
    const low = free < 512 * 1024 * 1024;
    add(
      'storage.quota',
      'Storage space',
      low ? 'warn' : 'pass',
      `${formatMB(free)} free of ${formatMB(input.storage.quota)}${low ? ' — space is low for model downloads.' : '.'}`,
    );
  }
  if (input.storage && input.storage.persisted === false) {
    add('storage.persistence', 'Persistent storage grant', 'warn', 'The browser did not grant persistent storage. Models may be evicted when space is low.');
  } else if (input.storage && input.storage.persisted === true) {
    add('storage.persistence', 'Persistent storage grant', 'pass', 'Browser granted persistent storage.');
  }

  if (typeof input.modelCount === 'number') {
    const cached = typeof input.cachedModels === 'number' ? input.cachedModels : 0;
    add('models.manifests', 'Model catalogue', input.modelCount > 0 ? 'pass' : 'fail', `${input.modelCount} model manifests, ${cached} cached on this device.`);
  }

  if (Array.isArray(input.slots)) {
    const failed = input.slots.filter((s) => s.loadState === 'ERROR' || s.lastError);
    if (failed.length) {
      const first = failed[0]!;
      add('scheduler.slots', 'Model slots', 'warn', `${failed.length} slot(s) reported a load error. Last: ${first.modelId} — ${first.lastError || 'load error'}.`);
    } else if (!input.slots.length) {
      add('scheduler.slots', 'Model slots', 'pass', 'No model load errors recorded.');
    } else {
      add('scheduler.slots', 'Model slots', 'pass', `${input.slots.length} model load diagnostic record(s), no errors.`);
    }
  } else {
    add('scheduler.slots', 'Model slots', 'warn', 'No model load diagnostics yet.');
  }

  if (input.registry) {
    const tools = input.registry.list();
    const names = new Set<string>();
    const dupes: string[] = [];
    const missing: string[] = [];
    for (const t of tools) {
      if (names.has(t.name)) dupes.push(t.name);
      names.add(t.name);
      if (!t.description || !t.parameters || !t.zod) missing.push(t.name);
    }
    if (!tools.length) add('tools.registry', 'Tool registry', 'fail', 'No tools are registered.');
    else if (dupes.length) add('tools.registry', 'Tool registry', 'fail', `Duplicate tool names: ${dupes.slice(0, 5).join(', ')}.`);
    else if (missing.length) add('tools.registry', 'Tool registry', 'fail', `Tools missing schema or description: ${missing.slice(0, 5).join(', ')}.`);
    else add('tools.registry', 'Tool registry', 'pass', `${tools.length} tools registered with unique names and schemas.`);
  } else {
    add('tools.registry', 'Tool registry', 'warn', 'Tool registry was not provided.');
  }

  const profile = input.hooksProfile || 'standard';
  add(
    'hooks.profile',
    'Tool hook profile',
    isToolHookProfile(profile) ? 'pass' : 'warn',
    isToolHookProfile(profile) ? `Active profile: ${profile}. Allowed: ${TOOL_HOOK_PROFILES.join(', ')}.` : `Unknown profile "${profile}"; standard is used.`,
  );

  if (input.skills) {
    const errors = validateSkills(input.skills);
    add('skills.registry', 'Skills', errors.length ? 'fail' : 'pass', errors.length ? errors.slice(0, 3).join('; ') : `${input.skills.length} skills valid.`);
  }

  const summary = {
    pass: checks.filter((c) => c.status === 'pass').length,
    warn: checks.filter((c) => c.status === 'warn').length,
    fail: checks.filter((c) => c.status === 'fail').length,
  };
  return {
    ok: summary.fail === 0,
    appVersion: input.appVersion,
    generatedAt: new Date().toISOString(),
    summary,
    checks,
  };
}

export function formatDoctorReport(report: DoctorReport): string {
  const lines: string[] = [
    `QuikTools harness doctor`,
    `Version: ${report.appVersion} · Generated: ${report.generatedAt}`,
    `Result: ${report.ok ? 'OK' : 'Needs attention'} (${report.summary.pass} pass, ${report.summary.warn} warn, ${report.summary.fail} fail)`,
  ];
  for (const check of report.checks) {
    lines.push(`[${check.status.toUpperCase()}] ${check.label}: ${check.detail}`);
  }
  return lines.join('\n');
}
