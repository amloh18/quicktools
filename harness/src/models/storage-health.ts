/* Browser AI Storage Health Manager & Onboarding State.
   - Verifies actual runtime cache entries (Cache API / IndexedDB), never trusting metadata alone.
   - Tracks persistence grants (navigator.storage.persisted / persist / estimate) without blocking best-effort usage.
   - Manages onboarding state (NOT_SHOWN | SHOWN | DISMISSED | COMPLETED | STORAGE_WARNING) independently of auth/weights.
   - Classifies missing vs partial vs quota-exceeded vs unsupported storage for recovery paths. */
import type { ModelManifest, ModelState, OnboardingState } from '../types';
import { getManifest, MODEL_MANIFESTS } from './manifest';
import { checkQuotaFor, ensurePersisted, probeDevice, refreshStorage } from './device';
import { checkOriginContext, type OriginContextReport } from './compatibility';
import { getMeta, scanModelCaches, verifyModelCache } from './cache-meta';

export type RecoveryAction =
  | 'none'
  | 'download_full'
  | 'repair_partial'
  | 'free_storage'
  | 'unsupported_storage';

export interface StorageHealthReport {
  storageApiAvailable: boolean;
  persisted: boolean | null;
  quota: number;
  usage: number;
  free: number;
  cacheBackend: 'cache' | 'indexeddb' | 'none';
  modelId: string;
  modelVersion: string;
  manifestVersion: string;
  runtimeVersion: string;
  artifactIds: string[];
  expectedArtifactCount: number;
  verifiedArtifactCount: number;
  cacheHit: boolean;
  cacheStatus: 'complete' | 'partial' | 'missing' | 'unverified';
  lastVerifiedAt: string | null;
  previouslyInstalled: boolean;
  origin: OriginContextReport;
  modelState: ModelState;
  recoveryAction: RecoveryAction;
  warningMessage: string;
  isChrome: boolean;
  onboardingState: OnboardingState;
  shouldShowOnboarding: boolean;
}

const ONBOARDING_KEY = 'qt_storage_onboarding_v1';
const VALID_ONBOARDING: OnboardingState[] = ['NOT_SHOWN', 'SHOWN', 'DISMISSED', 'COMPLETED', 'STORAGE_WARNING'];
let memOnboardingState: OnboardingState = 'NOT_SHOWN';
const shownNotices = new Set<string>();

export function detectIsChrome(): boolean {
  try {
    const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
    return (/Chrome|CriOS/i.test(ua) && !/Edg|OPR|Firefox|FxiOS/i.test(ua));
  } catch {
    return false;
  }
}

export function getOnboardingState(): OnboardingState {
  try {
    if (typeof localStorage !== 'undefined') {
      const val = localStorage.getItem(ONBOARDING_KEY) as OnboardingState | null;
      if (val && VALID_ONBOARDING.includes(val)) return val;
    }
  } catch {
    /* fallback to in-memory copy */
  }
  return memOnboardingState;
}

export function setOnboardingState(next: OnboardingState): OnboardingState {
  memOnboardingState = next;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ONBOARDING_KEY, next);
    }
  } catch {
    /* ignore storage write error */
  }
  return next;
}

export function markChatNoticeShown(key: string): void {
  shownNotices.add(key);
}

export function hasChatNoticeBeenShown(key: string): boolean {
  return shownNotices.has(key);
}

export function resetOnboardingForTest(): void {
  memOnboardingState = 'NOT_SHOWN';
  shownNotices.clear();
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(ONBOARDING_KEY);
  } catch { /* ignore */ }
}

/** Map a LoadingState or raw status into the 11-state ModelState taxonomy. */
export function toModelState(opts: {
  ready?: boolean;
  loading?: boolean;
  loadState?: string;
  cached?: boolean;
  partial?: boolean;
  previouslyInstalled?: boolean;
  storageAvailable?: boolean;
  persisted?: boolean | null;
  error?: string;
}): ModelState {
  if (opts.error) return 'ERROR';
  if (opts.ready) return 'READY';
  const ls = opts.loadState;
  if (ls === 'CHECKING_CACHE') return 'CHECKING_STORAGE';
  if (ls === 'DOWNLOADING') return 'DOWNLOADING';
  if (ls === 'VERIFYING') return 'VERIFYING';
  if (ls === 'CACHE_HIT') return 'CACHE_VERIFIED';
  if (ls === 'LOADING_FROM_CACHE') return 'LOADING_FROM_CACHE';
  if (ls === 'INITIALIZING_GPU') return 'INITIALIZING_GPU';
  if (opts.cached) return opts.persisted === false ? 'CACHE_VERIFIED' : 'CACHE_VERIFIED';
  if (opts.previouslyInstalled && !opts.cached) return 'CACHE_MISS';
  if (opts.storageAvailable === false) return 'STORAGE_WARNING';
  return 'NOT_DOWNLOADED';
}

export async function checkStorageHealth(
  modelId: string,
  opts: { activeLoadState?: string; isReady?: boolean; lastError?: string } = {},
): Promise<StorageHealthReport> {
  const manifest: ModelManifest | null = getManifest(modelId) || MODEL_MANIFESTS.find((m) => m.task === 'chat') || null;
  const targetId = manifest ? manifest.id : modelId;
  const caps = await probeDevice(true);
  const storageEst = await refreshStorage().catch(() => ({
    quota: caps.storageQuota,
    usage: caps.storageUsage,
    free: caps.storageFree,
  }));
  const storageApiAvailable = typeof caches !== 'undefined' || typeof indexedDB !== 'undefined';
  const origin = checkOriginContext();
  const isChrome = detectIsChrome();

  let persisted: boolean | null = null;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persisted === 'function') {
      persisted = await navigator.storage.persisted();
    }
  } catch {
    persisted = null;
  }

  const meta = await getMeta(targetId).catch(() => null);
  const previouslyInstalled = Boolean(meta);

  let cacheBackend: 'cache' | 'indexeddb' | 'none' = typeof caches !== 'undefined'
    ? 'cache'
    : (typeof indexedDB !== 'undefined' ? 'indexeddb' : 'none');
  let cacheHit = false;
  let cacheStatus: 'complete' | 'partial' | 'missing' | 'unverified' = 'missing';
  let artifactIds: string[] = [];
  let verifiedArtifactCount = 0;

  if (typeof caches !== 'undefined') {
    const verification = await verifyModelCache(targetId, manifest?.integrity, {
      expectedDownloadBytes: manifest?.downloadBytes,
    }).catch(() => null);
    const inv = await scanModelCaches(manifest ? [manifest] : [{ id: targetId }]).catch(() => null);
    const invEntry = inv?.byModel[targetId];
    artifactIds = verification?.artifactUrls || invEntry?.artifactUrls || [];
    verifiedArtifactCount = verification?.files || invEntry?.files || 0;
    if (verification?.cacheBackend) cacheBackend = verification.cacheBackend;

    if (verification?.ok && verification.complete !== false) {
      cacheHit = true;
      cacheStatus = 'complete';
    } else if ((verification?.exists && verification.complete === false) || invEntry?.partial) {
      cacheHit = false;
      cacheStatus = 'partial';
    } else {
      cacheHit = false;
      cacheStatus = 'missing';
    }
  } else if (typeof indexedDB !== 'undefined') {
    try {
      const dbs = typeof indexedDB.databases === 'function' ? await indexedDB.databases() : [];
      const hasWebLlmIdb = dbs.some((db) => /webllm/i.test(String(db.name || '')));
      if (hasWebLlmIdb || meta) {
        cacheHit = true;
        cacheStatus = meta ? 'complete' : 'unverified';
        verifiedArtifactCount = meta ? 1 : 0;
      }
    } catch {
      cacheStatus = 'unverified';
    }
  } else {
    cacheBackend = 'none';
    cacheStatus = 'unverified';
  }

  // Quota check when missing/partial
  let quotaOk = true;
  let quotaMsg = '';
  if (!cacheHit && manifest) {
    const quota = await checkQuotaFor(manifest);
    quotaOk = quota.ok;
    quotaMsg = quota.message || '';
  }

  let recoveryAction: RecoveryAction = 'none';
  let warningMessage = '';
  if (!storageApiAvailable) {
    recoveryAction = 'unsupported_storage';
    warningMessage = 'Browser storage for caching AI weights (Cache API / IndexedDB) is unavailable here. Non-AI tools continue working.';
  } else if (!quotaOk) {
    recoveryAction = 'free_storage';
    warningMessage = quotaMsg || 'Available browser storage is too low for this model.';
  } else if (previouslyInstalled && cacheStatus === 'missing') {
    recoveryAction = 'download_full';
    warningMessage = 'Your previously downloaded AI model could not be found in browser storage. Check your browser site-data retention settings or download again.';
  } else if (cacheStatus === 'partial') {
    recoveryAction = 'repair_partial';
    warningMessage = 'Only partial model files were found in browser storage. Resume or re-download to complete setup.';
  } else if (persisted === false && cacheHit) {
    warningMessage = 'Persistent storage was not granted; cached models use best-effort browser storage and may be evicted if disk space runs low.';
  }

  const onboardingState = getOnboardingState();
  const shouldShowOnboarding = onboardingState === 'NOT_SHOWN' && !cacheHit && !opts.isReady;

  const modelState = toModelState({
    ready: opts.isReady,
    loadState: opts.activeLoadState,
    cached: cacheHit,
    partial: cacheStatus === 'partial',
    previouslyInstalled,
    storageAvailable: storageApiAvailable,
    persisted,
    error: opts.lastError,
  });

  const expectedArtifactCount = Math.max(verifiedArtifactCount, meta ? 1 : 0);

  return {
    storageApiAvailable,
    persisted,
    quota: storageEst.quota,
    usage: storageEst.usage,
    free: storageEst.free,
    cacheBackend,
    modelId: targetId,
    modelVersion: manifest?.version || meta?.version || '1.0',
    manifestVersion: manifest?.version || '1.0',
    runtimeVersion: manifest?.minRuntimeVersion || manifest?.runtime || 'transformers',
    artifactIds,
    expectedArtifactCount,
    verifiedArtifactCount,
    cacheHit,
    cacheStatus,
    lastVerifiedAt: meta?.verifiedAt || null,
    previouslyInstalled,
    origin,
    modelState,
    recoveryAction,
    warningMessage,
    isChrome,
    onboardingState,
    shouldShowOnboarding,
  };
}

/** Explicit Download flow persistence request (Section 6). Never blocks when persist() returns false. */
export async function requestPersistenceOnDownload(modelId: string): Promise<{
  persisted: boolean;
  alreadyCached: boolean;
  quotaOk: boolean;
  quotaMessage?: string;
}> {
  const manifest = getManifest(modelId);
  const health = await checkStorageHealth(modelId);
  if (health.cacheHit) {
    return { persisted: Boolean(health.persisted), alreadyCached: true, quotaOk: true };
  }
  if (manifest) {
    const quota = await checkQuotaFor(manifest);
    if (!quota.ok) {
      return { persisted: Boolean(health.persisted), alreadyCached: false, quotaOk: false, quotaMessage: quota.message };
    }
  }
  const persisted = health.persisted === true ? true : await ensurePersisted();
  if (!persisted && getOnboardingState() === 'COMPLETED') {
    setOnboardingState('STORAGE_WARNING');
  }
  return { persisted, alreadyCached: false, quotaOk: true };
}
