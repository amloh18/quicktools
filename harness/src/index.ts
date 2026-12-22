/* Quiktools Local AI Harness — browser entry point.
   Phase 1: resource scheduler, model registry, device/storage checks, user data boundary,
   context builder, legacy chat worker facade.
   Phase 2: deterministic agent harness (fast path, Zod tool registry, universal adapter,
   permission gate, composite workflows wired to People / Branding / Invoicing / Docs / PDF). */
import { QuiktoolsResourceScheduler, type SchedulerWorkerUrls } from './models/scheduler';
import { createLegacyChatWorker, type LegacyModelDef, type LegacyWorkerLike } from './models/legacy-bridge';
import { MODEL_MANIFESTS, getManifest, requireManifest, chatManifests, manifestsForTask } from './models/manifest';
import { probeDevice, refreshStorage, ensurePersisted, checkQuotaFor } from './models/device';
import { listMeta, getMeta, cacheSize } from './models/cache-meta';
import { createUserDataStore, readAuthState, EphemeralMemoryStore, PersistentUserStore, makeConversationId } from './storage/user-data-store';
import type { UserDataStore } from './storage/user-data-store';
import { PrefsStore } from './storage/prefs';
import { buildContext, buildAttachmentManifest, wrapUntrusted, extractProtectedFacts, mergeFacts, summarizeTurns } from './context/builder';
import { estimateTokens, truncateToTokens, contextBudget } from './context/tokens';
import { Bm25Index, rankChunks, tokenize } from './context/bm25';
import { ToolRegistry } from './tools/registry';
import { CORE_TOOLS } from './tools/core-tools';
import { IMAGE_TOOLS } from './tools/image-workflows';
import { WEB_TOOLS } from './tools/web-tools';
import { IMAGEGEN_TOOLS } from './tools/imggen-tools';
import { SHEET_TOOLS } from './tools/spreadsheet-tools';
import * as documentsApi from './artifacts/document-engine';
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
import { mountRuntimePill, mountGuestBadge, openStorageModal } from './ui/storage-modal';
import { ingestFile, terminateOcrWorker } from './context/attachments';
import { createAgent } from './agent/loop';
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
let currentConversationId = '';

const authListeners = new Set<(auth: AuthState, store: UserDataStore) => void>();

function refreshAuth(): void {
  const next = readAuthState();
  const changed = next.isLoggedIn !== currentAuth.isLoggedIn || next.userId !== currentAuth.userId;
  if (!changed) return;
  currentAuth = next;
  userStore = createUserDataStore(next);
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
      engine: manifest.runtime === 'webllm' ? 'webllm' : 'onnx',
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

async function persistCurrentChat(messages: StoredMessage[], summaryTitle?: string): Promise<void> {
  if (!Array.isArray(messages) || !messages.length) return;
  if (!currentConversationId) currentConversationId = makeConversationId();
  const existing = await userStore.getConversation(currentConversationId);
  const now = new Date().toISOString();
  const record: ConversationRecord = {
    id: currentConversationId,
    title: (existing && existing.title) || summaryTitle || '',
    createdAt: (existing && existing.createdAt) || now,
    updatedAt: now,
    messages: messages.filter((m) => m && m.role),
    summary: (existing && existing.summary) || undefined,
  };
  await userStore.saveConversation(record);
}

async function loadCurrentChat(): Promise<StoredMessage[]> {
  const conversations = await userStore.getConversations();
  if (!conversations.length) return [];
  const latest = conversations[0]!;
  currentConversationId = latest.id;
  return Array.isArray(latest.messages) ? latest.messages : [];
}

async function startNewPersistedChat(): Promise<void> {
  currentConversationId = '';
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
};

const registry = new ToolRegistry([...CORE_TOOLS, ...IMAGE_TOOLS, ...WEB_TOOLS, ...IMAGEGEN_TOOLS, ...SHEET_TOOLS]);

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
const agent = createAgent({ scheduler, runtime, registry });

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
  models: {
    manifests: () => ModelManifest[];
    chat: () => ModelManifest[];
    forTask: typeof manifestsForTask;
    get: typeof getManifest;
    require: typeof requireManifest;
  };
  device: { probe: typeof probeDevice; refreshStorage: typeof refreshStorage; ensurePersisted: typeof ensurePersisted; checkQuotaFor: typeof checkQuotaFor };
  cache: { listMeta: typeof listMeta; getMeta: typeof getMeta; size: typeof cacheSize };
  getUserStore: () => UserDataStore;
  getAuth: () => AuthState;
  isLoggedIn: () => boolean;
  onAuthChange: (fn: (auth: AuthState, store: UserDataStore) => void) => () => void;
  prefs: PrefsStore;
  createChatWorker: () => LegacyWorkerLike;
  chat: {
    persist: (messages: StoredMessage[]) => Promise<void>;
    load: () => Promise<StoredMessage[]>;
    newChat: () => Promise<void>;
    saveSummary: typeof saveRollingSummary;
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
    mountRuntimePill: () => void;
    mountGuestBadge: () => void;
  };
}

const api: QuikHarnessApi & Record<string, unknown> = {
  version: '1.0.0',
  scheduler,
  models: {
    manifests: () => MODEL_MANIFESTS.slice(),
    chat: chatManifests,
    forTask: manifestsForTask,
    get: getManifest,
    require: requireManifest,
  },
  device: { probe: probeDevice, refreshStorage, ensurePersisted, checkQuotaFor },
  cache: { listMeta, getMeta, size: cacheSize },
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
    saveSummary: saveRollingSummary,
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
  privacy,
  documents: documentsApi,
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
    openStorageModal: () => openStorageModal({
      scheduler,
      manifests: MODEL_MANIFESTS.slice(),
      refreshStorage,
      listMeta,
    }),
    mountRuntimePill: () => mountRuntimePill(scheduler, () => api.ui.openStorageModal()),
    mountGuestBadge: () => mountGuestBadge(() => currentAuth.isLoggedIn, (fn) => { authListeners.add(() => fn()); }),
  },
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
  mountRuntimePill(scheduler, () => api.ui.openStorageModal());
  mountGuestBadge(() => currentAuth.isLoggedIn, (fn) => { authListeners.add(() => fn()); });
  document.documentElement.dataset.quikHarness = 'ready';
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

export type { ChatSettings };
