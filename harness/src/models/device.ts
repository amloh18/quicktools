/* Device capability probe, storage quota checks and persistent-storage request. */
import type { DeviceTier, ModelManifest } from '../types';
import { DEVICE_VRAM_BUDGET_MB } from './manifest';

export interface DeviceCapabilities {
  hasWebGpu: boolean;
  hasF16: boolean;
  hasBuiltInAi?: boolean;
  maxBufferMB: number;
  cores: number;
  ramGB: number | null;
  tier: DeviceTier;
  vramBudgetMB: number;
  storageQuota: number;
  storageUsage: number;
  storageFree: number;
  persisted: boolean;
  checkedAt: string;
}

let cached: DeviceCapabilities | null = null;
let persistGranted: boolean | null = null;
let persistInFlight: Promise<boolean> | null = null;

/** Allow resetting cached persistence state in tests or after origin changes. */
export function resetDeviceProbeCache(): void {
  cached = null;
  persistGranted = null;
  persistInFlight = null;
}

export function computeTier(input: { hasWebGpu: boolean; hasF16: boolean; maxBufferMB: number; cores: number; ramGB: number | null }): DeviceTier {
  if (!input.hasWebGpu) return 'low';
  if (input.cores <= 4) return 'low';
  const ram = input.ramGB;
  if (ram !== null && ram <= 4) return 'low';
  const strongCores = input.cores >= 8;
  const strongRam = ram === null || ram >= 8;
  const bufferStrong = input.maxBufferMB === 0 || input.maxBufferMB >= 1024;
  if (input.hasF16 && strongCores && strongRam && bufferStrong) return 'high';
  return 'mid';
}

export function hasBuiltInAiApi(): boolean {
  if (typeof globalThis === 'undefined') return false;
  const g = globalThis as unknown as {
    LanguageModel?: { create?: unknown; availability?: unknown };
    ai?: { languageModel?: { create?: unknown; capabilities?: unknown } };
  };
  return Boolean(
    (g.LanguageModel && typeof g.LanguageModel.create === 'function')
    || (g.ai && g.ai.languageModel && typeof g.ai.languageModel.create === 'function'),
  );
}

export async function probeBuiltInAiAvailability(): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'> {
  if (typeof globalThis === 'undefined') return 'unavailable';
  const g = globalThis as unknown as {
    LanguageModel?: { create?: unknown; availability?: () => Promise<string> };
    ai?: { languageModel?: { create?: unknown; capabilities?: () => Promise<{ available?: string }> } };
  };
  try {
    if (g.LanguageModel && typeof g.LanguageModel.availability === 'function') {
      const status = String(await g.LanguageModel.availability()).toLowerCase();
      if (status === 'available' || status === 'readily') return 'available';
      if (status === 'downloadable' || status === 'after-download') return 'downloadable';
      if (status === 'downloading') return 'downloading';
      return 'unavailable';
    }
    if (g.ai && g.ai.languageModel && typeof g.ai.languageModel.capabilities === 'function') {
      const caps = await g.ai.languageModel.capabilities();
      const status = String(caps?.available || '').toLowerCase();
      if (status === 'readily' || status === 'available') return 'available';
      if (status === 'after-download' || status === 'downloadable') return 'downloadable';
      return 'unavailable';
    }
  } catch {
    return 'unavailable';
  }
  return 'unavailable';
}

export async function probeDevice(force = false): Promise<DeviceCapabilities> {
  if (cached && !force) return cached;
  let hasWebGpu = false;
  let hasF16 = false;
  let maxBufferMB = 0;
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    if (gpu && typeof gpu.requestAdapter === 'function') {
      const adapter = (await gpu.requestAdapter()) as { features?: { has(n: string): boolean }; limits?: { maxBufferSize?: number } } | null;
      if (adapter) {
        hasWebGpu = true;
        hasF16 = Boolean(adapter.features && adapter.features.has('shader-f16'));
        if (adapter.limits && adapter.limits.maxBufferSize) {
          maxBufferMB = Math.round(Number(adapter.limits.maxBufferSize) / 1048576);
        }
      }
    }
  } catch {
    hasWebGpu = false;
  }
  const cores = Math.max(1, Number(navigator.hardwareConcurrency) || 4);
  const nav = navigator as unknown as { deviceMemory?: number };
  const ramGB = typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 ? nav.deviceMemory : null;
  const tier = computeTier({ hasWebGpu, hasF16, maxBufferMB, cores, ramGB });
  let hasBuiltInAi = false;
  if (hasBuiltInAiApi()) {
    const avail = await probeBuiltInAiAvailability();
    hasBuiltInAi = avail === 'available' || avail === 'downloadable' || avail === 'downloading';
  }

  let storageQuota = 0;
  let storageUsage = 0;
  let persisted = false;
  try {
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      storageQuota = Number(est.quota) || 0;
      storageUsage = Number(est.usage) || 0;
    }
    if (navigator.storage && typeof navigator.storage.persisted === 'function') {
      persisted = await navigator.storage.persisted();
    }
  } catch {
    /* storage API optional */
  }

  cached = {
    hasWebGpu,
    hasF16,
    hasBuiltInAi,
    maxBufferMB,
    cores,
    ramGB,
    tier,
    vramBudgetMB: DEVICE_VRAM_BUDGET_MB[tier],
    storageQuota,
    storageUsage,
    storageFree: Math.max(0, storageQuota - storageUsage),
    persisted,
    checkedAt: new Date().toISOString(),
  };
  return cached;
}

/** Ask the browser for persistent storage after an explicit user action (such as downloading a model).
    Retries cleanly if a prior attempt was not granted or storage state changed. */
export function ensurePersisted(): Promise<boolean> {
  if (persistGranted === true) return Promise.resolve(true);
  if (persistInFlight) return persistInFlight;
  persistInFlight = (async () => {
    try {
      if (navigator.storage && typeof navigator.storage.persisted === 'function') {
        const already = await navigator.storage.persisted();
        if (already) {
          persistGranted = true;
          if (cached) cached.persisted = true;
          return true;
        }
      }
      if (navigator.storage && typeof navigator.storage.persist === 'function') {
        const ok = Boolean(await navigator.storage.persist());
        persistGranted = ok;
        if (cached) cached.persisted = ok;
        return ok;
      }
    } catch {
      /* ignore */
    }
    persistGranted = false;
    return false;
  })().finally(() => {
    persistInFlight = null;
  });
  return persistInFlight;
}

export async function refreshStorage(): Promise<{ quota: number; usage: number; free: number }> {
  let quota = 0;
  let usage = 0;
  try {
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      quota = Number(est.quota) || 0;
      usage = Number(est.usage) || 0;
    }
  } catch {
    /* ignore */
  }
  if (cached) {
    cached.storageQuota = quota;
    cached.storageUsage = usage;
    cached.storageFree = Math.max(0, quota - usage);
  }
  return { quota, usage, free: Math.max(0, quota - usage) };
}

export interface QuotaCheck {
  ok: boolean;
  freeBytes: number;
  requiredBytes: number;
  quotaBytes: number;
  message?: string;
}

/** Require freeBytes > manifest.downloadBytes * 1.3 before a model download. */
export async function checkQuotaFor(manifest: ModelManifest): Promise<QuotaCheck> {
  const requiredBytes = Math.ceil(manifest.downloadBytes * 1.3);
  const { free, quota } = await refreshStorage();
  if (quota <= 0) {
    // Storage API unavailable: do not block on unknown quota.
    return { ok: true, freeBytes: free, requiredBytes, quotaBytes: quota };
  }
  if (free <= requiredBytes) {
    const needGB = (requiredBytes / 1073741824).toFixed(2);
    const freeGB = (free / 1073741824).toFixed(2);
    return {
      ok: false,
      freeBytes: free,
      requiredBytes,
      quotaBytes: quota,
      message: `${manifest.displayName} needs about ${needGB} GB of free browser storage (download plus working space), but only ${freeGB} GB is free. Free some disk space or pick a smaller model.`,
    };
  }
  return { ok: true, freeBytes: free, requiredBytes, quotaBytes: quota };
}
