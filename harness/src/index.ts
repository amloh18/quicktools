/* Quiktools Local AI Harness — browser entry point.
   Phase 1: resource scheduler, model registry, device/storage checks, user data boundary,
   context builder, legacy chat worker facade.
   Phase 2: deterministic agent harness (fast path, Zod tool registry, universal adapter,
   permission gate, composite workflows wired to People / Branding / Invoicing / Docs / PDF). */
import { QuiktoolsResourceScheduler, type SchedulerWorkerUrls } from './models/scheduler';
import { createSchedulerRuntime, type AIModelRuntime } from './models/runtime';
import { createLegacyChatWorker, type LegacyModelDef, type LegacyWorkerLike } from './models/legacy-bridge';
import { MODEL_MANIFESTS, MODEL_CATEGORY_INFO, getManifest, requireManifest, chatManifests, manifestsForTask, manifestsByCategory } from './models/manifest';
import { probeDevice, refreshStorage, ensurePersisted, checkQuotaFor, computeTier, type DeviceCapabilities } from './models/device';
import { checkBrowserSupport, checkOriginContext, assessModelCompatibility, assessCatalogue, recommendDefaultModel, type ModelCompatibility } from './models/compatibility';
import { listMeta, getMeta, cacheSize, scanModelCaches, verifyModelCache, reconcileModelCaches } from './models/cache-meta';
import * as storageHealth from './models/storage-health';
import { createUserDataStore, readAuthState, EphemeralMemoryStore, PersistentUserStore, makeConversationId } from './storage/user-data-store';
import type { UserDataStore } from './storage/user-data-store';
import { PrefsStore } from './storage/prefs';
import { buildContext, buildAttachmentManifest, wrapUntrusted, extractProtectedFacts, mergeFacts, summarizeTurns } from './context/builder';
import { estimateTokens, truncateToTokens, contextBudget } from './context/tokens';
import { Bm25Index, rankChunks, tokenize } from './context/bm25';
import { ToolRegistry } from './tools/registry';
import { CORE_TOOLS } from './tools/core-tools';
import { PDF_EXTRA_TOOLS } from './tools/pdf-tools';
import { FILE_TOOLS } from './tools/file-tools';
import { TEXT_TOOLS } from './tools/text-tools';
import { WRITING_TOOLS } from './tools/writing-tools';
import { IMAGE_TOOLS } from './tools/image-workflows';
import { WEB_TOOLS } from './tools/web-tools';
import { IMAGEGEN_TOOLS } from './tools/imggen-tools';
import { SHEET_TOOLS } from './tools/spreadsheet-tools';
import { DOCGEN_TOOLS, buildDocgenExportArtifact, docgenModeForText, docgenProgressSummary } from './tools/docgen-tools';
import { INTENT_TOOLS } from './tools/intent-tools';
import { docgenSession } from './docgen/core/session';
import { renderDocgenSidebarHtml, docgenPillText } from './ui/docgen-sidebar';
import { runDeterministicPipeline, buildDocumentPlanFromPrompt, buildDeckPlanFromPrompt } from './docgen/ai/orchestrator';
import { runBenchmark, BENCHMARK_PROMPTS } from './docgen/evaluation/benchmark';
import * as documentsApi from './artifacts/document-engine';
import * as intentApi from './artifacts/intent-engine';
import * as compositionApi from './composition/index';
import * as mascotApi from './ui/mascot';
import { sheetSession, loadSavedSheets, activeSheetTable } from './artifacts/sheet-session';
import { renderSheetSidebarHtml, sheetPillText } from './ui/sheet-sidebar';
import * as sheetEngine from './artifacts/spreadsheet-engine';
import * as sheetTemplates from './artifacts/sheet-templates';
import * as sheetModel from './artifacts/spreadsheet-model';
import * as formulaApi from './artifacts/formula';
import { buildSheetExport, importSpreadsheetFile, parseCsvText, blueprintFromFile, evaluateSheetWithHyperFormula } from './artifacts/spreadsheet-io';
import { loadPapa, loadHyperFormula, loadExcelJS, loadedSpreadsheetLibs, SPREADSHEET_VENDOR_URLS } from './artifacts/lib-loader';
import { mountPrivacyPill } from './ui/privacy-pill';
import { mountRuntimePill, mountGuestBadge, openStorageSidebar, mountStorageSidebar, unmountStorageSidebar } from './ui/storage-modal';
import { ingestFile, terminateOcrWorker } from './context/attachments';
import { createAgent } from './agent/loop';
import { SKILLS } from './agent/skills';
import { MetricsRing } from './diagnostics/metrics';
import { runDoctor, formatDoctorReport } from './diagnostics/doctor';
import { SessionMemoryStore, type SavedSession } from './storage/memory';
import { resolveHookProfile, isToolHookProfile, type ToolHookProfile } from './tools/hooks';
import type { HarnessRuntime } from './tools/runtime';
import { PrivacyController } from './web/privacy';
import * as webLookupApi from './ai/webLookup/index';
import { confirmDialog } from './ui/confirm';
import {
  registerArtifacts, registerStoredArtifacts, serializeArtifacts, renderMessageExtras,
  renderActivityHtml, renderArtifactsHtml, downloadArtifactById, installArtifactHandlers,
} from './ui/activity';
import { getWorkspace } from './tools/legacy';
import type {
  ArtifactCard, AttachmentRecord, AuthState, ChatSettings, ConversationRecord, ModelManifest,
  PrivacyMode, StoredMessage,
} from './types';

const HARNESS_VERSION = '1.1.0';

const WORKER_URLS: SchedulerWorkerUrls = {
  llm: '/harness/dist/llm.worker.js',
  onnx: '/harness/dist/onnx.worker.js',
  vision: '/harness/dist/vision.worker.js',
  imggen: '/harness/dist/imggen.worker.js',
  voice: '/harness/dist/voice.worker.js',
};

function toastSafe(message: string, kind?: 'info' | 'warn' | 'error' | 'ok'): void {
  try {
    const fn = (window as unknown as { toast?: (m: string, k?: string) => void }).toast;
    if (typeof fn === 'function') fn(message, kind === 'error' ? 'bad' : kind);
  } catch {
    /* toast is optional */
  }
}

const scheduler = new QuiktoolsResourceScheduler({
  workerUrls: WORKER_URLS,
  onNotice: (message, kind) => toastSafe(message, kind),
});

let currentAuth: AuthState = readAuthState();
let userStore: UserDataStore = createUserDataStore(currentAuth);
const prefs = new PrefsStore(userStore, currentAuth.userId);
const privacy = new PrivacyController(prefs);
const sessionMemory = new SessionMemoryStore(userStore);
const metrics = new MetricsRing(600);
let currentConversationId = '';

const authListeners = new Set<(auth: AuthState, store: UserDataStore) => void>();

function refreshAuth(): void {
  const next = readAuthState();
  const changed = next.isLoggedIn !== currentAuth.isLoggedIn || next.userId !== currentAuth.userId;
  if (!changed) return;
  currentAuth = next;
  userStore = createUserDataStore(next);
  sessionMemory.rebind(userStore);
  sessionMemory.bindConversation(null);
  metrics.clear();
  prefs.clearView();
  if (sheetSession.hasActive()) sheetSession.clearView();
  void prefs.rebind(userStore, next.userId).then(() => {
    const modelId = prefs.get<string>('modelId', '');
    if (modelId) scheduler.setDesiredModel('chat', modelId);
    privacy.notify();
  });
  currentConversationId = '';
  authListeners.forEach((fn) => {
    try { fn(currentAuth, userStore); } catch { /* ignore */ }
  });
}

function legacyModelDef(id: string): LegacyModelDef | null {
  try {
    const LocalAI = (window as unknown as { LocalAI?: { models?: LegacyModelDef[] } }).LocalAI;
    const found = LocalAI && Array.isArray(LocalAI.models) ? LocalAI.models.find((m) => m.id === id) : null;
    if (found) return found;
  } catch { /* ignore */ }
  const manifest = getManifest(id);
  if (manifest) {
    return {
      id: manifest.id,
      engine: manifest.runtime === 'builtin' ? 'builtin' : manifest.runtime === 'webllm' ? 'webllm' : 'onnx',
      label: manifest.displayName,
      sizeMB: Math.round(manifest.downloadBytes / 1048576),
      fallbackId: manifest.fallbackModelId,
    };
  }
  return null;
}

function createChatWorker(): LegacyWorkerLike {
  return createLegacyChatWorker(scheduler, legacyModelDef);
}

/* --------------------------- conversation helpers --------------------------- */

function titleFromStoredMessages(messages: StoredMessage[]): string {
  const first = messages.find((m) => m && m.role === 'user' && (m.prompt || m.text));
  const raw = String((first && (first.prompt || first.text)) || 'New chat').replace(/\s+/g, ' ').trim();
  return raw.length > 60 ? `${raw.slice(0, 60)}…` : (raw || 'New chat');
}

async function persistCurrentChat(messages: StoredMessage[], summaryTitle?: string): Promise<void> {
  if (!Array.isArray(messages) || !messages.length) return;
  if (!currentConversationId) currentConversationId = makeConversationId();
  const existing = await userStore.getConversation(currentConversationId);
  const now = new Date().toISOString();
  const cleanMessages = messages.filter((m) => m && m.role).map((m) => ({ ...m, streaming: false }));
  const keepTitle = existing && existing.title && existing.title !== 'New chat';
  const record: ConversationRecord = {
    id: currentConversationId,
    title: keepTitle ? existing.title : (summaryTitle || titleFromStoredMessages(cleanMessages)),
    createdAt: (existing && existing.createdAt) || now,
    updatedAt: now,
    messages: cleanMessages,
    summary: (existing && existing.summary) || undefined,
  };
  await userStore.saveConversation(record);
  sessionMemory.bindConversation(record.id);
}

async function loadCurrentChat(): Promise<StoredMessage[]> {
  const conversations = await userStore.getConversations();
  if (!conversations.length) return [];
  const latest = conversations[0]!;
  currentConversationId = latest.id;
  sessionMemory.bindConversation(latest.id);
  return Array.isArray(latest.messages) ? latest.messages : [];
}

async function startNewPersistedChat(): Promise<void> {
  currentConversationId = '';
  sessionMemory.bindConversation(null);
}

async function listConversations(): Promise<ConversationRecord[]> {
  return userStore.getConversations();
}

async function openConversation(id: string): Promise<ConversationRecord | null> {
  const rec = await userStore.getConversation(id);
  if (!rec) return null;
  currentConversationId = rec.id;
  sessionMemory.bindConversation(rec.id);
  return rec;
}

async function renameConversation(id: string, title: string): Promise<ConversationRecord | null> {
  const rec = await userStore.getConversation(id);
  if (!rec) return null;
  const nextTitle = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'New chat';
  const updated: ConversationRecord = { ...rec, title: nextTitle, updatedAt: new Date().toISOString() };
  await userStore.saveConversation(updated);
  return updated;
}

async function deleteConversation(id: string): Promise<boolean> {
  await userStore.deleteConversation(id);
  await sessionMemory.remove(id);
  if (currentConversationId === id) {
    currentConversationId = '';
    sessionMemory.bindConversation(null);
  }
  return true;
}

function activeConversationId(): string {
  return currentConversationId;
}

async function saveRollingSummary(text: string, facts: Record<string, unknown>, coveredUpTo: number): Promise<void> {
  if (!currentConversationId) return;
  await userStore.saveSummary(currentConversationId, {
    text,
    protectedFacts: facts,
    updatedAt: new Date().toISOString(),
    coveredUpTo,
  });
}

function recentFromStored(messages: StoredMessage[]): Array<{ role: 'user' | 'assistant'; content: string }> {
  return messages
    .map((m) => ({
      role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
      content: String(m.role === 'assistant' ? (m.text || '') : (m.prompt || m.text || '')),
    }))
    .filter((m) => m.content.trim().length > 0);
}

async function saveCurrentSession(title?: string): Promise<SavedSession> {
  const messages = await loadCurrentChat();
  const history = recentFromStored(messages);
  const facts = extractProtectedFacts(history);
  const built = summarizeTurns(history, facts);
  return sessionMemory.save({ ...(currentConversationId ? { id: currentConversationId } : {}), title, summary: built.text, facts: built.protectedFacts || facts, messageCount: history.length });
}

/* ------------------------------ runtime services ------------------------------ */

let attachments: AttachmentRecord[] = [];

const runtime: HarnessRuntime = {
  scheduler,
  getAttachments: () => attachments.slice(),
  findAttachment: (id: string) => attachments.find((a) => a.manifest.id === id || a.manifest.name === id) || null,
  addAttachments: (records: AttachmentRecord[]) => {
    records.forEach((r) => {
      const idx = attachments.findIndex((a) => a.manifest.id === r.manifest.id);
      if (idx >= 0) attachments[idx] = r;
      else attachments.push(r);
    });
  },
  getPrivacyMode: (): PrivacyMode => privacy.get(),
  navigate: (route: string) => {
    const target = route.startsWith('#') ? route : `#${route}`;
    if (location.hash !== target) location.hash = target;
  },
  toast: (message, kind) => toastSafe(message, kind),
  registerArtifacts: (list: ArtifactCard[]) => {
    registerArtifacts(list);
  },
  audit: (entry) => {
    void userStore.saveToolAudit(entry).catch(() => {});
  },
  getWorkspaceSummary: () => {
    const ws = getWorkspace();
    if (!ws) return '';
    const brand = ws.brand && ws.brand.name ? ws.brand.name : 'No company name';
    const people = ws.team.slice(0, 8).map((p) => `${p.name}${p.designation ? ` (${p.designation})` : ''}`).join('; ');
    return `Workspace: ${brand} · ${ws.team.length} people${people ? `: ${people}` : ''} · ${ws.docs.length} saved documents · mode ${ws.mode || 'company'}.`;
  },
  getCurrentModule: () => (location.hash || '#/').replace(/^#\/?/, '').split('/')[0] || 'home',
  getHookProfile: () => resolveHookProfile(prefs.get('hookProfile', 'standard')),
  metrics: { record: (kind, name, data) => metrics.record(kind, name, data) },
  memory: sessionMemory,
};

const registry = new ToolRegistry([
  ...CORE_TOOLS,
  ...PDF_EXTRA_TOOLS,
  ...FILE_TOOLS,
  ...TEXT_TOOLS,
  ...WRITING_TOOLS,
  ...IMAGE_TOOLS,
  ...WEB_TOOLS,
  ...IMAGEGEN_TOOLS,
  ...SHEET_TOOLS,
  ...DOCGEN_TOOLS,
  ...INTENT_TOOLS,
]);
const modelRuntime: AIModelRuntime = createSchedulerRuntime(scheduler, 'chat');

const attachmentsApi = {
  async ingest(file: File, opts?: { signal?: AbortSignal; onProgress?: (p: { stage: string; percent?: number }) => void }): Promise<AttachmentRecord> {
    const record = await ingestFile(file, opts);
    attachments = attachments.filter((a) => a.manifest.id !== record.manifest.id);
    attachments.push(record);
    return record;
  },
  async ingestFiles(files: File[], opts?: { signal?: AbortSignal; onProgress?: (p: { stage: string; percent?: number }) => void }): Promise<AttachmentRecord[]> {
    const out: AttachmentRecord[] = [];
    for (const file of files) {
      if (opts?.signal?.aborted) break;
      opts?.onProgress?.({ stage: `Reading ${file.name}…` });
      const record = await attachmentsApi.ingest(file, opts);
      out.push(record);
    }
    return out;
  },
  remove(id: string): void {
    attachments = attachments.filter((a) => a.manifest.id !== id && a.manifest.name !== id);
  },
  clear(): void {
    attachments = [];
    void terminateOcrWorker();
  },
  list(): Array<{ id: string; name: string; type: string; size: number; kind: string; pages?: number; rows?: number; columns?: string[]; width?: number; height?: number; ocrPages?: number[]; thumbUrl?: string; error?: string }> {
    return attachments.map((a) => ({ ...a.manifest }));
  },
  get(id: string): AttachmentRecord | null {
    return runtime.findAttachment(id);
  },
};
const agent = createAgent({ scheduler, runtime, registry, modelRuntime });

let latestCaps: DeviceCapabilities | null = null;
void probeDevice().then((c) => { latestCaps = c; }).catch(() => {});

function syncDeviceFallback(): DeviceCapabilities {
  if (latestCaps) return latestCaps;
  const nav = typeof navigator !== 'undefined' ? (navigator as unknown as { hardwareConcurrency?: number; deviceMemory?: number; gpu?: unknown }) : {};
  const cores = Math.max(1, Number(nav.hardwareConcurrency) || 4);
  const ramGB = typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 ? nav.deviceMemory : null;
  const hasWebGpu = Boolean(nav.gpu);
  const tier = computeTier({ hasWebGpu, hasF16: hasWebGpu, maxBufferMB: 0, cores, ramGB });
  return {
    hasWebGpu,
    hasF16: hasWebGpu,
    maxBufferMB: 0,
    cores,
    ramGB,
    tier,
    vramBudgetMB: tier === 'high' ? 6144 : tier === 'mid' ? 3072 : 1536,
    storageQuota: 0,
    storageUsage: 0,
    storageFree: 0,
    persisted: false,
    checkedAt: new Date().toISOString(),
  };
}

/* ------------------------------ auth watcher ------------------------------ */

function startAuthWatcher(): void {
  let lastKey = `${currentAuth.isLoggedIn}:${currentAuth.userId || ''}`;
  setInterval(() => {
    const next = readAuthState();
    const key = `${next.isLoggedIn}:${next.userId || ''}`;
    if (key !== lastKey) {
      lastKey = key;
      refreshAuth();
    }
  }, 1500);
}

/* ------------------------------- public API ------------------------------- */

export interface QuikHarnessApi {
  version: string;
  scheduler: QuiktoolsResourceScheduler;
  modelRuntime: AIModelRuntime;
  models: {
    manifests: () => ModelManifest[];
    chat: () => ModelManifest[];
    categories: typeof MODEL_CATEGORY_INFO;
    byCategory: typeof manifestsByCategory;
    forTask: typeof manifestsForTask;
    get: typeof getManifest;
    require: typeof requireManifest;
  };
  device: { probe: typeof probeDevice; refreshStorage: typeof refreshStorage; ensurePersisted: typeof ensurePersisted; checkQuotaFor: typeof checkQuotaFor };
  compatibility: {
    checkBrowser: () => ReturnType<typeof checkBrowserSupport>;
    checkOrigin: typeof checkOriginContext;
    assessModel: (modelId: string, opts?: { cached?: boolean; preferDevice?: 'webgpu' | 'wasm' | '' }) => Promise<ModelCompatibility | null>;
    assessModelSync: (modelId: string, opts?: { cached?: boolean; preferDevice?: 'webgpu' | 'wasm' | '' }) => ModelCompatibility | null;
    assessAll: () => Promise<ModelCompatibility[]>;
    recommendDefault: () => Promise<ModelManifest | null>;
  };
  cache: {
    listMeta: typeof listMeta;
    getMeta: typeof getMeta;
    size: typeof cacheSize;
    scan: typeof scanModelCaches;
    verify: (modelId: string) => ReturnType<typeof verifyModelCache>;
    reconcile: () => ReturnType<typeof reconcileModelCaches>;
  };
  getUserStore: () => UserDataStore;
  getAuth: () => AuthState;
  isLoggedIn: () => boolean;
  onAuthChange: (fn: (auth: AuthState, store: UserDataStore) => void) => () => void;
  prefs: PrefsStore;
  createChatWorker: () => LegacyWorkerLike;
  chat: {
    persist: (messages: StoredMessage[], summaryTitle?: string) => Promise<void>;
    load: () => Promise<StoredMessage[]>;
    newChat: () => Promise<void>;
    listConversations: () => Promise<ConversationRecord[]>;
    openConversation: (id: string) => Promise<ConversationRecord | null>;
    renameConversation: (id: string, title: string) => Promise<ConversationRecord | null>;
    deleteConversation: (id: string) => Promise<boolean>;
    activeConversationId: () => string;
    saveSummary: typeof saveRollingSummary;
    saveSession: (title?: string) => Promise<SavedSession>;
    sessions: () => Promise<SavedSession[]>;
    activeSession: () => Promise<SavedSession | null>;
    resumeSession: (query: string) => Promise<SavedSession | null>;
    forgetSession: (query: string) => Promise<boolean>;
    clearMemory: () => Promise<void>;
  };
  context: {
    build: typeof buildContext;
    manifest: typeof buildAttachmentManifest;
    wrapUntrusted: typeof wrapUntrusted;
    estimateTokens: typeof estimateTokens;
    truncate: typeof truncateToTokens;
    budget: typeof contextBudget;
    rankChunks: typeof rankChunks;
    Bm25Index: typeof Bm25Index;
    tokenize: typeof tokenize;
    extractProtectedFacts: typeof extractProtectedFacts;
    mergeFacts: typeof mergeFacts;
    summarizeTurns: typeof summarizeTurns;
  };
  storageClasses: { EphemeralMemoryStore: typeof EphemeralMemoryStore; PersistentUserStore: typeof PersistentUserStore };
  registry: ToolRegistry;
  attachments: typeof attachmentsApi;
  runtime: HarnessRuntime;
  agent: typeof agent;
  privacy: PrivacyController;
  documents: typeof documentsApi;
  docgen: Record<string, unknown>;
  mascot: typeof mascotApi;
  webLookup: typeof webLookupApi;
  spreadsheets: Record<string, unknown>;
  ui: {
    confirm: typeof confirmDialog;
    registerArtifacts: typeof registerArtifacts;
    registerStoredArtifacts: typeof registerStoredArtifacts;
    serializeArtifacts: typeof serializeArtifacts;
    renderActivityHtml: typeof renderActivityHtml;
    renderArtifactsHtml: typeof renderArtifactsHtml;
    renderMessageExtras: typeof renderMessageExtras;
    downloadArtifactById: typeof downloadArtifactById;
    mountPrivacyPill: typeof mountPrivacyPill;
    openStorageModal: () => void;
    openStorageSidebar: () => void;
    mountStorageSidebar: (host: HTMLElement) => void;
    unmountStorageSidebar: () => void;
    mountRuntimePill: () => void;
    mountGuestBadge: () => void;
  };
}

async function buildDoctor(): Promise<ReturnType<typeof runDoctor>> {
  const browser = checkBrowserSupport(latestCaps || undefined);
  const origin = checkOriginContext();
  const caps = latestCaps || await probeDevice().catch(() => null);
  const metas = await listMeta().catch(() => ({} as Record<string, unknown>));
  return runDoctor({
    appVersion: HARNESS_VERSION,
    browser,
    origin,
    slots: scheduler.getDiagnostics(),
    storage: userStore
      ? { kind: userStore.kind, persisted: caps ? caps.persisted : undefined, quota: caps ? caps.storageQuota : undefined, usage: caps ? caps.storageUsage : undefined }
      : null,
    registry,
    hooksProfile: resolveHookProfile(prefs.get('hookProfile', 'standard')),
    skills: SKILLS,
    modelCount: MODEL_MANIFESTS.length,
    cachedModels: Object.keys(metas || {}).length,
  });
}

const api: QuikHarnessApi & Record<string, unknown> = {
  version: HARNESS_VERSION,
  scheduler,
  modelRuntime,
  diagnostics: {
    slots: () => scheduler.getDiagnostics(),
    slot: (slotId: 'chat' | 'vision' | 'imggen' | 'voice' = 'chat') => scheduler.getSlotDiagnostics(slotId),
    origin: checkOriginContext,
    audit: (limit = 50) => userStore.getToolAudit(limit),
    metrics: () => metrics.summary(),
    metricsEvents: () => metrics.export(),
    clearMetrics: () => metrics.clear(),
    hooks: () => resolveHookProfile(prefs.get('hookProfile', 'standard')),
    setHookProfile: (profile: string): ToolHookProfile => {
      const next: ToolHookProfile = isToolHookProfile(profile) ? profile : 'standard';
      prefs.set('hookProfile', next);
      return next;
    },
    doctor: buildDoctor,
    report: async () => formatDoctorReport(await buildDoctor()),
  },
  storageHealth,
  models: {
    manifests: () => MODEL_MANIFESTS.slice(),
    chat: chatManifests,
    categories: MODEL_CATEGORY_INFO,
    byCategory: manifestsByCategory,
    forTask: manifestsForTask,
    get: getManifest,
    require: requireManifest,
  },
  device: {
    probe: async (force?: boolean) => {
      const c = await probeDevice(force);
      latestCaps = c;
      return c;
    },
    refreshStorage,
    ensurePersisted,
    checkQuotaFor,
  },
  compatibility: {
    checkBrowser: () => checkBrowserSupport(latestCaps || undefined),
    checkOrigin: checkOriginContext,
    assessModel: async (modelId, opts = {}) => {
      const m = getManifest(modelId);
      if (!m) return null;
      const caps = await probeDevice();
      latestCaps = caps;
      const cached = opts.cached ?? await scheduler.isCached(modelId);
      return assessModelCompatibility(m, caps, { cached, preferDevice: opts.preferDevice });
    },
    assessModelSync: (modelId, opts = {}) => {
      const m = getManifest(modelId);
      if (!m) return null;
      return assessModelCompatibility(m, syncDeviceFallback(), opts);
    },
    assessAll: async () => {
      const caps = await probeDevice();
      latestCaps = caps;
      const inv = await scanModelCaches(MODEL_MANIFESTS);
      const cachedIds = new Set(Object.keys(inv.byModel).filter((k) => (inv.byModel[k]?.bytes || 0) > 0));
      return Array.from(assessCatalogue(MODEL_MANIFESTS, caps, cachedIds).values());
    },
    recommendDefault: async () => {
      const caps = await probeDevice();
      latestCaps = caps;
      return recommendDefaultModel(MODEL_MANIFESTS, caps);
    },
  },
  cache: {
    listMeta,
    getMeta,
    size: cacheSize,
    scan: scanModelCaches,
    verify: (modelId) => {
      const m = getManifest(modelId);
      return verifyModelCache(modelId, m?.integrity);
    },
    reconcile: () => reconcileModelCaches(MODEL_MANIFESTS),
  },
  getUserStore: () => userStore,
  getAuth: () => currentAuth,
  isLoggedIn: () => currentAuth.isLoggedIn,
  onAuthChange: (fn) => {
    authListeners.add(fn);
    return () => authListeners.delete(fn);
  },
  prefs,
  createChatWorker,
  chat: {
    persist: persistCurrentChat,
    load: loadCurrentChat,
    newChat: startNewPersistedChat,
    listConversations,
    openConversation,
    renameConversation,
    deleteConversation,
    activeConversationId,
    saveSummary: saveRollingSummary,
    saveSession: saveCurrentSession,
    sessions: () => sessionMemory.list(),
    activeSession: () => sessionMemory.getActive(),
    resumeSession: async (query: string) => {
      const entry = await sessionMemory.find(query);
      if (!entry) return null;
      await sessionMemory.setActive(entry.id);
      return entry;
    },
    forgetSession: async (query: string) => {
      const entry = await sessionMemory.find(query);
      if (!entry) return false;
      return sessionMemory.remove(entry.id);
    },
    clearMemory: () => sessionMemory.clear(),
  },
  context: {
    build: buildContext,
    manifest: buildAttachmentManifest,
    wrapUntrusted,
    estimateTokens,
    truncate: truncateToTokens,
    budget: contextBudget,
    rankChunks,
    Bm25Index,
    tokenize,
    extractProtectedFacts,
    mergeFacts,
    summarizeTurns,
  },
  storageClasses: { EphemeralMemoryStore, PersistentUserStore },
  registry,
  attachments: attachmentsApi,
  runtime,
  agent,
  writing: { tools: WRITING_TOOLS },
  privacy,
  documents: documentsApi,
  intent: intentApi,
  composition: {
    ...compositionApi,
    render: (bp: documentsApi.DocumentBlueprint, ctx: compositionApi.DispatchContext = {}) =>
      compositionApi.renderComposedDocument(bp, ctx),
  },
  docgen: {
    session: docgenSession,
    renderSidebar: renderDocgenSidebarHtml,
    pillText: docgenPillText,
    tools: DOCGEN_TOOLS,
    modeForText: docgenModeForText,
    progress: () => docgenProgressSummary(docgenSession.getSnapshot()),
    generate: (prompt: string, opts: { kind?: 'document' | 'deck'; themeId?: string; density?: 'compact' | 'comfortable' | 'spacious'; tocEnabled?: boolean } = {}) => {
      const result = runDeterministicPipeline(prompt, opts);
      if (result.kind === 'document' && result.document) docgenSession.openDocument(result.document);
      else if (result.kind === 'deck' && result.deck) docgenSession.openDeck(result.deck);
      return { kind: result.kind, opened: docgenSession.hasActive(), unresolvedOverflow: result.unresolvedOverflow, rescues: result.rescues, diagnostics: result.diagnostics, pill: docgenPillText(docgenSession.getSnapshot()) };
    },
    buildDocumentPlan: buildDocumentPlanFromPrompt,
    buildDeckPlan: buildDeckPlanFromPrompt,
    planDocument: (title: string, themeId?: string) => docgenSession.newDocument(title, themeId ? { themeId } : {}),
    planDeck: (title: string, themeId?: string) => docgenSession.newDeck(title, themeId ? { themeId } : {}),
    loadSaved: () => docgenSession.loadSaved(),
    exportActive: (format: 'html' | 'pdf' | 'docx' | 'pptx') => buildDocgenExportArtifact(format),
    close: () => docgenSession.close(),
    benchmark: (modelId?: string) => runBenchmark({ modelId }),
    benchmarkPrompts: () => BENCHMARK_PROMPTS.slice(),
  },
  mascot: mascotApi,
  webLookup: webLookupApi,
  spreadsheets: {
    session: sheetSession,
    renderSidebar: renderSheetSidebarHtml,
    pillText: sheetPillText,
    openTemplate: (id: string, title?: string) => sheetSession.openTemplate(id, title),
    openBlank: (title?: string) => sheetSession.open(sheetEngine.createBlankSpreadsheet(title || 'Spreadsheet')),
    openFromRows: (title: string, rows: string[][], opts?: { sheetName?: string; templateId?: string }) => sheetSession.openFromRows(title, rows, opts || {}),
    openBlueprint: (bp: unknown) => sheetSession.open(bp as never),
    importFile: (file: File) => sheetSession.importFile(file),
    importCsvText: (text: string, title?: string) => sheetSession.importCsvText(text, title),
    loadLatestSaved: () => sheetSession.loadLatestSaved(),
    loadSaved: loadSavedSheets,
    activeTable: activeSheetTable,
    templates: sheetTemplates,
    engine: sheetEngine,
    model: sheetModel,
    formula: formulaApi,
    io: { buildSheetExport, importSpreadsheetFile, parseCsvText, blueprintFromFile, evaluateSheetWithHyperFormula },
    libs: { loadPapa, loadHyperFormula, loadExcelJS, loaded: loadedSpreadsheetLibs, urls: SPREADSHEET_VENDOR_URLS },
    validatePatch: sheetEngine.validateSheetPatch,
  },
  ui: {
    confirm: confirmDialog,
    registerArtifacts,
    registerStoredArtifacts,
    serializeArtifacts,
    renderActivityHtml,
    renderArtifactsHtml,
    renderMessageExtras,
    downloadArtifactById,
    mountPrivacyPill,
    openStorageModal: () => openStorageSidebar(storageDeps),
    openStorageSidebar: () => openStorageSidebar(storageDeps),
    mountStorageSidebar: (host: HTMLElement) => mountStorageSidebar(host, storageDeps),
    unmountStorageSidebar: () => unmountStorageSidebar(),
    mountRuntimePill: () => mountRuntimePill(scheduler, () => api.ui.openStorageSidebar()),
    mountGuestBadge: () => mountGuestBadge(() => currentAuth.isLoggedIn, (fn) => { authListeners.add(() => fn()); }),
  },
};

const storageDeps = {
  scheduler,
  manifests: MODEL_MANIFESTS.slice(),
  refreshStorage,
  listMeta,
  scanCaches: () => scanModelCaches(MODEL_MANIFESTS.slice()),
};

const w = window as unknown as { QuikHarness?: typeof api };
w.QuikHarness = api;

function boot(): void {
  void prefs.hydrate().then(() => {
    const modelId = prefs.get<string>('modelId', '');
    if (modelId) scheduler.setDesiredModel('chat', modelId);
    privacy.notify();
  });
  // One-time migration of the legacy prefs key: guests must not keep settings in localStorage.
  try {
    const legacy = localStorage.getItem('quiktools-local-ai-prefs-v1');
    if (legacy) {
      if (currentAuth.isLoggedIn) {
        try {
          const parsed = JSON.parse(legacy) as Record<string, unknown>;
          const patch: ChatSettings = { localAi: parsed };
          if (typeof parsed.modelId === 'string') patch.modelId = parsed.modelId;
          if (typeof parsed.preferDevice === 'string') patch.preferDevice = parsed.preferDevice;
          if (typeof parsed.length === 'string') patch.length = parsed.length;
          if (typeof parsed.tone === 'string') patch.tone = parsed.tone;
          if (typeof parsed.creativity === 'string') patch.creativity = parsed.creativity;
          prefs.setMany(patch);
        } catch { /* ignore malformed legacy prefs */ }
      }
      localStorage.removeItem('quiktools-local-ai-prefs-v1');
    }
  } catch { /* storage blocked */ }
  void probeDevice();
  startAuthWatcher();
  installArtifactHandlers();
  mountPrivacyPill(privacy);
  mountRuntimePill(scheduler, () => api.ui.openStorageSidebar());
  mountGuestBadge(() => currentAuth.isLoggedIn, (fn) => { authListeners.add(() => fn()); });
  document.documentElement.dataset.quikHarness = 'ready';
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

export type { ChatSettings };
