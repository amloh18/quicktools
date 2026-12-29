/* Hardware, browser, storage, memory, context-window and benchmark compatibility checker.
   Never assumes WebGPU or RAM from device names alone. Checks whether a model can
   realistically run before downloading large weights, while keeping non-AI utilities working. */
import type { BackendKind, ModelCategory, ModelManifest, RuntimeKind } from '../types';
import { hasBuiltInAiApi, type DeviceCapabilities } from './device';
import { tierAllows } from './manifest';

export interface BrowserSupportReport {
  supported: boolean;
  hasWorker: boolean;
  hasWasm: boolean;
  hasCacheStorage: boolean;
  hasIndexedDb: boolean;
  hasWebGpu: boolean;
  reason: string;
}

export type CompatibilityVerdict = 'recommended' | 'compatible' | 'caution' | 'blocked';

export interface ModelCompatibility {
  modelId: string;
  category: ModelCategory;
  verdict: CompatibilityVerdict;
  allowed: boolean;
  badge: string;
  reason: string;
  effectiveRuntime: RuntimeKind;
  effectiveBackend: BackendKind | 'none';
  requiredStorageBytes: number;
  freeStorageBytes: number;
  estimatedRuntimeMemoryMB: number;
  contextWindowTokens: number;
  benchmarkSummary: string;
}

export function checkBrowserSupport(caps?: Partial<DeviceCapabilities>): BrowserSupportReport {
  const g = typeof globalThis !== 'undefined' ? (globalThis as Record<string, unknown>) : {};
  const hasWorker = typeof g.Worker === 'function';
  const hasWasm = typeof g.WebAssembly === 'object' && g.WebAssembly !== null;
  const hasCacheStorage = typeof g.caches === 'object' && g.caches !== null;
  const hasIndexedDb = typeof g.indexedDB === 'object' && g.indexedDB !== null;
  const hasWebGpu = Boolean(caps?.hasWebGpu);

  if (!hasWorker) {
    return {
      supported: false,
      hasWorker,
      hasWasm,
      hasCacheStorage,
      hasIndexedDb,
      hasWebGpu,
      reason: 'This browser does not support Web Workers for background AI inference. Non-AI Quiktools utilities remain available.',
    };
  }
  if (!hasWebGpu && !hasWasm) {
    return {
      supported: false,
      hasWorker,
      hasWasm,
      hasCacheStorage,
      hasIndexedDb,
      hasWebGpu,
      reason: 'Neither WebGPU nor WebAssembly is available in this browser. Non-AI Quiktools utilities remain available.',
    };
  }
  if (!hasCacheStorage && !hasIndexedDb) {
    return {
      supported: false,
      hasWorker,
      hasWasm,
      hasCacheStorage,
      hasIndexedDb,
      hasWebGpu,
      reason: 'Browser storage for caching AI weights (Cache API / IndexedDB) is unavailable (for example in a restricted private mode). Non-AI utilities remain available.',
    };
  }
  return {
    supported: true,
    hasWorker,
    hasWasm,
    hasCacheStorage,
    hasIndexedDb,
    hasWebGpu,
    reason: hasWebGpu ? 'WebGPU and browser storage are available.' : 'WebGPU is unavailable; CPU/WASM fallback is available for Lite ONNX models.',
  };
}

export interface OriginContextReport {
  origin: string;
  protocol: string;
  hostname: string;
  isHttps: boolean;
  isWww: boolean;
  isEmbedded: boolean;
  warnings: string[];
}

/** Check origin consistency factors that affect Cache Storage & IndexedDB scoping. */
export function checkOriginContext(): OriginContextReport {
  const loc = typeof location !== 'undefined' ? location : null;
  const origin = loc && loc.origin && loc.origin !== 'null' ? loc.origin : 'unknown';
  const protocol = loc ? String(loc.protocol || '') : '';
  const hostname = loc ? String(loc.hostname || '').toLowerCase() : '';
  const isHttps = protocol === 'https:';
  const isWww = hostname.startsWith('www.');
  let isEmbedded = false;
  try {
    isEmbedded = typeof window !== 'undefined' && window.top !== window.self;
  } catch {
    isEmbedded = true;
  }
  const warnings: string[] = [];
  if (protocol === 'http:' && hostname !== 'localhost' && hostname !== '127.0.0.1' && hostname !== '[::1]') {
    warnings.push('Models cached over HTTP are separate from HTTPS and may lack persistent storage or WebGPU.');
  }
  if (isEmbedded) {
    warnings.push('Embedded iframe contexts can have partitioned or temporary storage separate from the top-level site.');
  }
  if (origin === 'unknown') {
    warnings.push('Opaque origin detected; cached models cannot persist across visits without a standard HTTP/HTTPS origin.');
  }
  return { origin, protocol, hostname, isHttps, isWww, isEmbedded, warnings };
}

function benchmarkNote(manifest: ModelManifest): string {
  const parts: string[] = [];
  if (typeof manifest.speedScore === 'number') parts.push(`speed ${manifest.speedScore}/100`);
  if (typeof manifest.accuracyScore === 'number') parts.push(`quality ${manifest.accuracyScore}/100`);
  if (manifest.defaultContextTokens) parts.push(`${manifest.defaultContextTokens} ctx`);
  return parts.join(' · ');
}

export function assessModelCompatibility(
  manifest: ModelManifest,
  caps: DeviceCapabilities,
  opts: { cached?: boolean; browser?: BrowserSupportReport; preferDevice?: 'webgpu' | 'wasm' | '' } = {},
): ModelCompatibility {
  const browser = opts.browser || checkBrowserSupport(caps);
  const category: ModelCategory = manifest.category || (manifest.task === 'chat' ? 'lite' : 'specialist');
  const requiredStorageBytes = Math.ceil(manifest.downloadBytes * 1.3);
  const freeStorageBytes = caps.storageQuota > 0 ? caps.storageFree : Number.MAX_SAFE_INTEGER;
  const contextWindowTokens = manifest.defaultContextTokens || 4096;
  const benchmarkSummary = benchmarkNote(manifest);

  const paramB = manifest.parameterCountB ?? (manifest.downloadBytes > 2.8e9 ? 7 : manifest.downloadBytes > 1.5e9 ? 3 : 1);
  const minRam = manifest.minRamGB ?? (paramB >= 6.5 ? 12 : paramB >= 2.5 ? 6 : paramB >= 1.4 ? 4 : 2);
  const minBuf = manifest.minBufferMB ?? (paramB >= 6.5 ? 2048 : paramB >= 2.5 ? 1024 : paramB >= 1.4 ? 512 : 256);

  const supportsWasm = manifest.backends.includes('wasm') || Boolean(manifest.fallbackModelId);
  const wantsWasm = opts.preferDevice === 'wasm' || !caps.hasWebGpu;
  const effectiveRuntime: RuntimeKind = (manifest.runtime === 'webllm' && wantsWasm && manifest.fallbackModelId)
    ? 'transformers'
    : manifest.runtime;
  const effectiveBackend: BackendKind | 'none' = manifest.runtime === 'builtin'
    ? ((caps.hasBuiltInAi ?? hasBuiltInAiApi()) ? 'chrome-prompt-api' : 'none')
    : !browser.supported
      ? 'none'
      : (caps.hasWebGpu && opts.preferDevice !== 'wasm' && manifest.backends.includes('webgpu'))
        ? 'webgpu'
        : supportsWasm
          ? 'wasm'
          : 'none';

  const make = (verdict: CompatibilityVerdict, allowed: boolean, badge: string, reason: string): ModelCompatibility => ({
    modelId: manifest.id,
    category,
    verdict,
    allowed,
    badge,
    reason,
    effectiveRuntime,
    effectiveBackend,
    requiredStorageBytes,
    freeStorageBytes: caps.storageQuota > 0 ? caps.storageFree : 0,
    estimatedRuntimeMemoryMB: manifest.estimatedRuntimeMemoryMB,
    contextWindowTokens,
    benchmarkSummary,
  });

  if (manifest.runtime === 'builtin') {
    const builtInOk = Boolean(caps.hasBuiltInAi ?? hasBuiltInAiApi());
    if (!builtInOk) {
      return make(
        'blocked',
        false,
        'Chrome only',
        'Chrome Built-in AI (Gemini Nano) is not available in this browser. Choose a downloadable model instead.',
      );
    }
    return make(
      'recommended',
      true,
      'Built-in · 0 MB',
      'Gemini Nano is built into Chrome — ready to use with zero model download.',
    );
  }

  if (!browser.supported) {
    return make('blocked', false, 'Browser unsupported', browser.reason);
  }

  // Storage check only blocks uncached downloads (cached models are already on disk).
  if (!opts.cached && caps.storageQuota > 0 && caps.storageFree < requiredStorageBytes) {
    const needGB = (requiredStorageBytes / 1073741824).toFixed(2);
    const freeGB = (caps.storageFree / 1073741824).toFixed(2);
    return make(
      'blocked',
      false,
      'Low storage',
      `${manifest.displayName} needs ~${needGB} GB free browser storage (download + working space), but only ${freeGB} GB is free.`,
    );
  }

  // Hardware RAM & GPU memory limits
  if (caps.ramGB !== null && caps.ramGB <= 2 && paramB > 1) {
    return make(
      'blocked',
      false,
      'Low memory',
      `This device reports ${caps.ramGB} GB RAM. ${manifest.displayName} needs ~${manifest.estimatedRuntimeMemoryMB} MB runtime memory and would destabilize the tab.`,
    );
  }
  if (caps.ramGB !== null && caps.ramGB <= 4 && paramB >= 3) {
    return make(
      'blocked',
      false,
      'Needs more RAM',
      `This device reports ${caps.ramGB} GB RAM. ${category.toUpperCase()} models (${paramB}B) require at least ${minRam} GB RAM. Use a Lite model instead.`,
    );
  }
  if (!caps.hasWebGpu && !manifest.backends.includes('wasm')) {
    // WebLLM-only models with a fallback can still route if user selects fallback, or block large >= 3B models without WebGPU
    if (paramB >= 3 || !manifest.fallbackModelId) {
      return make(
        'blocked',
        false,
        'Requires WebGPU',
        `${manifest.displayName} requires WebGPU hardware acceleration, which is unavailable in this browser. Choose a Lite CPU/WASM-compatible model instead.`,
      );
    }
  }
  if (caps.hasWebGpu && caps.maxBufferMB > 0 && caps.maxBufferMB < minBuf) {
    return make(
      'blocked',
      false,
      'GPU buffer limit',
      `Your GPU reports a ${caps.maxBufferMB} MB max buffer limit, below the ${minBuf} MB needed by ${manifest.displayName}. Choose a smaller model.`,
    );
  }
  if (manifest.estimatedRuntimeMemoryMB > caps.vramBudgetMB * 1.45 && caps.ramGB !== null && caps.ramGB < minRam) {
    return make(
      'blocked',
      false,
      'Exceeds memory budget',
      `${manifest.displayName} needs ~${manifest.estimatedRuntimeMemoryMB} MB runtime memory, above this device's safe budget (${caps.vramBudgetMB} MB).`,
    );
  }

  // Caution cases (allowed with user awareness)
  if (caps.ramGB !== null && caps.ramGB <= 4 && paramB >= 1.5) {
    return make(
      'caution',
      true,
      `Tight on ${caps.ramGB} GB RAM`,
      `${manifest.displayName} may run slowly on ${caps.ramGB} GB RAM. Qwen3 0.6B will feel faster.`,
    );
  }
  if (paramB >= 7) {
    const ramText = caps.ramGB !== null ? `${caps.ramGB}+ GB reported RAM` : 'device RAM unreported';
    return make(
      'caution',
      true,
      'High-memory model',
      `7B models need 12–16+ GB RAM and a strong GPU (${ramText}). Standard (3B–4B) or Lite models load much faster.`,
    );
  }
  if (!tierAllows(caps.tier, manifest.minDeviceTier)) {
    return make(
      'caution',
      true,
      'May run slowly',
      `${manifest.displayName} prefers a ${manifest.minDeviceTier}-tier GPU (${caps.tier} tier detected).`,
    );
  }
  if (!caps.hasWebGpu && manifest.runtime === 'webllm' && manifest.fallbackModelId) {
    return make(
      'caution',
      true,
      'CPU fallback',
      `WebGPU is unavailable here; Quiktools will use the lighter ONNX CPU/WASM fallback instead.`,
    );
  }

  if (manifest.recommended) {
    return make(
      'recommended',
      true,
      'Recommended',
      `${manifest.displayName} fits your device well (${caps.hasWebGpu ? 'WebGPU' : 'CPU WASM'}, ${contextWindowTokens} context tokens).`,
    );
  }

  return make(
    'compatible',
    true,
    'Compatible',
    `${manifest.displayName} is compatible with your device (${caps.hasWebGpu ? 'WebGPU' : 'CPU WASM'}).`,
  );
}

export function assessCatalogue(
  manifests: ModelManifest[],
  caps: DeviceCapabilities,
  cachedIds: Set<string> = new Set(),
  preferDevice?: 'webgpu' | 'wasm' | '',
): Map<string, ModelCompatibility> {
  const browser = checkBrowserSupport(caps);
  const map = new Map<string, ModelCompatibility>();
  for (const m of manifests) {
    map.set(m.id, assessModelCompatibility(m, caps, { cached: cachedIds.has(m.id), browser, preferDevice }));
  }
  return map;
}

/** Pick the best default chat model for this device (Standard if cleanly compatible, else Lite). */
export function recommendDefaultModel(
  manifests: ModelManifest[],
  caps: DeviceCapabilities,
  cachedIds: Set<string> = new Set(),
): ModelManifest | null {
  const browser = checkBrowserSupport(caps);
  const builtInAvailable = Boolean(caps.hasBuiltInAi ?? hasBuiltInAiApi());
  if (!browser.supported && !builtInAvailable) return null;
  const chat = manifests.filter((m) => m.task === 'chat');
  const checks = assessCatalogue(chat, caps, cachedIds);

  // Prefer Chrome Built-in AI (Gemini Nano) when available so Chrome users need zero downloads.
  // Otherwise prefer Standard recommended (3B) if compatible, else Lite WebLLM/ONNX.
  const order = [
    ...(builtInAvailable ? ['chrome-built-in-gemini-nano'] : []),
    'Qwen2.5-3B-Instruct-q4f16_1-MLC',
    'Qwen3-1.7B-q4f16_1-MLC',
    'onnx-community/Qwen2.5-1.5B-Instruct',
    'Qwen3-0.6B-q4f16_1-MLC',
    'onnx-community/Qwen3-0.6B-ONNX',
  ];
  for (const id of order) {
    const m = chat.find((x) => x.id === id);
    const c = m ? checks.get(id) : null;
    if (m && c && (c.verdict === 'recommended' || c.verdict === 'compatible')) return m;
  }
  // Fallback to any allowed chat model
  for (const m of chat) {
    const c = checks.get(m.id);
    if (c && c.allowed) return m;
  }
  return null;
}
