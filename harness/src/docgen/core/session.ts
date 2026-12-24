/* Active document/deck session with persistence boundary (guest = sessionStorage,
   signed-in = user-scoped localStorage), schema migration and command batching. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  validateDocumentIR, validateDeckIR, createDocumentIR, createDeckIR, DEFAULT_PAGE_MARGINS, IR_SCHEMA_VERSION,
  type DocumentIR, type DeckIR, type DocumentBlock, type DocumentSection, type Slide,
} from './ir';
import {
  CommandBus, reduceCommand, type EngineCommand, type CommandReceipt, type EngineState,
} from './commands';

export type DocgenKind = 'document' | 'deck';

export interface DocgenAuth { isLoggedIn: boolean; userId: string | null }

export interface DocgenSnapshot {
  kind: DocgenKind | null;
  document: DocumentIR | null;
  deck: DeckIR | null;
  revision: number;
  canUndo: boolean;
  canRedo: boolean;
  persistence: 'guest' | 'account';
}

const GUEST_KEY = 'qt_guest_docgen_v1';
const USER_KEY_PREFIX = 'quiktools_user_docgen_v1:';
const MAX_SAVED = 30;

interface StoredPackage { documents: DocumentIR[]; decks: DeckIR[] }

let activeKind: DocgenKind | null = null;
let bus: CommandBus | null = null;
const listeners = new Set<(snap: DocgenSnapshot) => void>();
let commandSeq = 0;

export function currentDocgenAuth(): DocgenAuth {
  try {
    const w = (globalThis as any).window;
    const h = w && w.QuikHarness;
    if (h && typeof h.getAuth === 'function') {
      const a = h.getAuth();
      return { isLoggedIn: !!(a && a.isLoggedIn), userId: a && a.userId ? String(a.userId) : null };
    }
  } catch { /* treat as guest */ }
  return { isLoggedIn: false, userId: null };
}

function persistenceFor(auth: DocgenAuth): 'guest' | 'account' {
  return auth.isLoggedIn && auth.userId ? 'account' : 'guest';
}

function storeKey(auth: DocgenAuth): string {
  return persistenceFor(auth) === 'account' ? `${USER_KEY_PREFIX}${auth.userId}` : GUEST_KEY;
}

function readRaw(auth: DocgenAuth): string | null {
  try {
    if (persistenceFor(auth) === 'account') {
      if (typeof localStorage === 'undefined') return null;
      return localStorage.getItem(storeKey(auth));
    }
    if (typeof sessionStorage === 'undefined') return null;
    return sessionStorage.getItem(GUEST_KEY);
  } catch { return null; }
}

function writeRaw(auth: DocgenAuth, value: string): boolean {
  try {
    if (persistenceFor(auth) === 'account') {
      if (typeof localStorage === 'undefined') return false;
      localStorage.setItem(storeKey(auth), value);
      return true;
    }
    if (typeof sessionStorage === 'undefined') return false;
    sessionStorage.setItem(GUEST_KEY, value);
    return true;
  } catch { return false; }
}

/** Fills missing fields from older schema versions and validates. */
export function migrateDocumentIR(input: unknown): DocumentIR | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const raw = JSON.parse(JSON.stringify(input)) as any;
  if (!('documentId' in raw || 'id' in raw || 'schemaVersion' in raw || 'sectionsById' in raw || 'sectionOrder' in raw)) return null;
  const docId = String(raw.documentId || raw.id || 'doc_migrated');
  const sectionsById: Record<string, DocumentSection> = {};
  const rawSections = raw.sectionsById && typeof raw.sectionsById === 'object' ? raw.sectionsById : {};
  const blocksById: Record<string, DocumentBlock> = {};
  const rawBlocks = raw.blocksById && typeof raw.blocksById === 'object' ? raw.blocksById : {};
  let firstSectionId = '';
  Object.entries(rawSections).forEach(([id, sec]: [string, any]) => {
    const sectionId = String(id);
    const blockOrder = Array.isArray(sec?.blockOrder) ? sec.blockOrder.map(String) : [];
    sectionsById[sectionId] = { id: sectionId, heading: String(sec?.heading || 'Section'), blockOrder };
    if (!firstSectionId) firstSectionId = sectionId;
  });
  if (!firstSectionId) {
    firstSectionId = `${docId}_sec_1`;
    sectionsById[firstSectionId] = { id: firstSectionId, heading: 'Document', blockOrder: [] };
  }
  Object.entries(rawBlocks).forEach(([id, b]: [string, any]) => {
    const sectionId = b?.sectionId && sectionsById[b.sectionId] ? b.sectionId : firstSectionId;
    blocksById[String(id)] = { ...b, id: String(id), sectionId };
    if (!sectionsById[sectionId]!.blockOrder.includes(String(id))) sectionsById[sectionId]!.blockOrder.push(String(id));
  });
  const sectionOrder = Array.isArray(raw.sectionOrder) && raw.sectionOrder.length
    ? raw.sectionOrder.map(String).filter((id: string) => sectionsById[id])
    : Object.keys(sectionsById);
  Object.keys(sectionsById).forEach((id) => { if (!sectionOrder.includes(id)) sectionOrder.push(id); });
  const now = new Date().toISOString();
  const candidate: DocumentIR = {
    schemaVersion: Number(raw.schemaVersion || IR_SCHEMA_VERSION),
    documentId: docId,
    revision: Number.isFinite(raw.revision) ? Math.max(0, Math.floor(raw.revision)) : 0,
    metadata: {
      title: String(raw.metadata?.title || raw.title || 'Untitled document').slice(0, 300),
      createdAt: String(raw.metadata?.createdAt || raw.createdAt || now),
      updatedAt: String(raw.metadata?.updatedAt || now),
    },
    pageSetup: {
      preset: ['A4', 'Letter', 'Legal'].includes(raw.pageSetup?.preset) ? raw.pageSetup.preset : 'A4',
      orientation: raw.pageSetup?.orientation === 'landscape' ? 'landscape' : 'portrait',
      margins: { ...DEFAULT_PAGE_MARGINS, ...(raw.pageSetup?.margins || {}) },
      columns: raw.pageSetup?.columns === 2 ? 2 : 1,
    },
    themeId: String(raw.themeId || 'classic'),
    density: ['compact', 'comfortable', 'spacious'].includes(raw.density) ? raw.density : 'comfortable',
    tocEnabled: Boolean(raw.tocEnabled),
    headerText: String(raw.headerText || ''),
    footerText: raw.footerText === undefined ? 'Page {page} of {pages}' : String(raw.footerText),
    sectionOrder,
    sectionsById,
    blocksById,
    assetsById: raw.assetsById && typeof raw.assetsById === 'object' ? raw.assetsById : {},
  };
  const v = validateDocumentIR(candidate);
  return v.ok && v.ir ? v.ir : null;
}

export function migrateDeckIR(input: unknown): DeckIR | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const raw = JSON.parse(JSON.stringify(input)) as any;
  if (!('deckId' in raw || 'id' in raw || 'schemaVersion' in raw || 'slidesById' in raw || 'slideOrder' in raw)) return null;
  const deckId = String(raw.deckId || raw.id || 'deck_migrated');
  const slidesById: Record<string, Slide> = {};
  const rawSlides = raw.slidesById && typeof raw.slidesById === 'object' ? raw.slidesById : {};
  Object.entries(rawSlides).forEach(([id, s]: [string, any]) => {
    const zones: Slide['zones'] = {};
    Object.entries(s?.zones || {}).forEach(([zid, z]: [string, any]) => {
      zones[zid] = {
        contentType: String(z?.contentType || 'text'),
        content: z?.content,
        ...(z?.locked ? { locked: true } : {}),
        ...(z?.manualOverride ? { manualOverride: true } : {}),
        ...(z?.geometry ? { geometry: z.geometry } : {}),
      };
    });
    slidesById[String(id)] = {
      id: String(id), layoutId: String(s?.layoutId || 'bullet_spotlight'), zones,
      speakerNotes: String(s?.speakerNotes || ''), ...(s?.locked ? { locked: true } : {}),
    };
  });
  const slideOrder = Array.isArray(raw.slideOrder) && raw.slideOrder.length
    ? raw.slideOrder.map(String).filter((id: string) => slidesById[id])
    : Object.keys(slidesById);
  Object.keys(slidesById).forEach((id) => { if (!slideOrder.includes(id)) slideOrder.push(id); });
  const now = new Date().toISOString();
  const candidate: DeckIR = {
    schemaVersion: Number(raw.schemaVersion || IR_SCHEMA_VERSION),
    deckId,
    revision: Number.isFinite(raw.revision) ? Math.max(0, Math.floor(raw.revision)) : 0,
    metadata: {
      title: String(raw.metadata?.title || raw.title || 'Untitled presentation').slice(0, 300),
      createdAt: String(raw.metadata?.createdAt || now),
      updatedAt: String(raw.metadata?.updatedAt || now),
    },
    slideSize: raw.slideSize === '4:3' ? '4:3' : '16:9',
    themeId: String(raw.themeId || 'classic'),
    density: ['compact', 'comfortable', 'spacious'].includes(raw.density) ? raw.density : 'comfortable',
    slideOrder, slidesById,
    assetsById: raw.assetsById && typeof raw.assetsById === 'object' ? raw.assetsById : {},
  };
  const v = validateDeckIR(candidate);
  return v.ok && v.ir ? v.ir : null;
}

function readPackage(auth: DocgenAuth): StoredPackage {
  const raw = readRaw(auth);
  if (!raw) return { documents: [], decks: [] };
  try {
    const parsed = JSON.parse(raw);
    const documents: DocumentIR[] = [];
    const decks: DeckIR[] = [];
    (Array.isArray(parsed?.documents) ? parsed.documents : []).forEach((d: unknown) => {
      const m = migrateDocumentIR(d);
      if (m) documents.push(m);
    });
    (Array.isArray(parsed?.decks) ? parsed.decks : []).forEach((d: unknown) => {
      const m = migrateDeckIR(d);
      if (m) decks.push(m);
    });
    return { documents: documents.slice(0, MAX_SAVED), decks: decks.slice(0, MAX_SAVED) };
  } catch {
    return { documents: [], decks: [] };
  }
}

function writePackage(auth: DocgenAuth, pkg: StoredPackage): boolean {
  return writeRaw(auth, JSON.stringify({ documents: pkg.documents.slice(0, MAX_SAVED), decks: pkg.decks.slice(0, MAX_SAVED) }));
}

function persistActive(): boolean {
  if (!bus || !activeKind) return false;
  const auth = currentDocgenAuth();
  const pkg = readPackage(auth);
  const state = bus.getState();
  if (state.kind === 'document') {
    pkg.documents = [state.ir, ...pkg.documents.filter((d) => d.documentId !== state.ir.documentId)];
  } else {
    pkg.decks = [state.ir, ...pkg.decks.filter((d) => d.deckId !== state.ir.deckId)];
  }
  return writePackage(auth, pkg);
}

function snapshot(): DocgenSnapshot {
  const state = bus ? bus.getState() : null;
  return {
    kind: activeKind,
    document: state && state.kind === 'document' ? state.ir : null,
    deck: state && state.kind === 'deck' ? state.ir : null,
    revision: state ? state.ir.revision : 0,
    canUndo: bus ? bus.canUndo() : false,
    canRedo: bus ? bus.canRedo() : false,
    persistence: persistenceFor(currentDocgenAuth()),
  };
}

function emit(): void {
  const snap = snapshot();
  listeners.forEach((fn) => { try { fn(snap); } catch { /* ignore */ } });
}

function nextCommandId(prefix = 'cmd'): string {
  commandSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${commandSeq}_${Math.random().toString(36).slice(2, 6)}`;
}

function cloneState(s: EngineState): EngineState {
  return JSON.parse(JSON.stringify(s)) as EngineState;
}

function dispatchOn(busInstance: CommandBus, partial: Omit<EngineCommand, 'documentId' | 'expectedRevision' | 'commandId'> & { commandId?: string; expectedRevision?: number }): CommandReceipt {
  const state = busInstance.getState();
  const docId = state.kind === 'document' ? state.ir.documentId : state.ir.deckId;
  const command: EngineCommand = {
    commandId: partial.commandId || nextCommandId(),
    documentId: docId,
    expectedRevision: partial.expectedRevision ?? state.ir.revision,
    operation: partial.operation,
    ...(partial.targetId !== undefined ? { targetId: partial.targetId } : {}),
    ...(partial.payload !== undefined ? { payload: partial.payload } : {}),
    ...(partial.source !== undefined ? { source: partial.source } : {}),
    ...(partial.force !== undefined ? { force: partial.force } : {}),
  };
  return busInstance.dispatch(command);
}

export const docgenSession = {
  getKind(): DocgenKind | null { return activeKind; },
  hasActive(): boolean { return !!bus; },
  getSnapshot: snapshot,
  getDocument(): DocumentIR | null {
    const s = bus ? bus.getState() : null;
    return s && s.kind === 'document' ? (JSON.parse(JSON.stringify(s.ir)) as DocumentIR) : null;
  },
  getDeck(): DeckIR | null {
    const s = bus ? bus.getState() : null;
    return s && s.kind === 'deck' ? (JSON.parse(JSON.stringify(s.ir)) as DeckIR) : null;
  },
  subscribe(fn: (snap: DocgenSnapshot) => void): () => void {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },
  persistenceLabel(): string {
    return persistenceFor(currentDocgenAuth()) === 'account' ? 'Saved to your account' : 'Guest session only — sign in to keep documents and decks';
  },
  openDocument(ir: DocumentIR): DocumentIR | null {
    const v = validateDocumentIR(ir);
    if (!v.ok || !v.ir) return null;
    activeKind = 'document';
    bus = new CommandBus({ kind: 'document', ir: v.ir });
    persistActive();
    emit();
    return docgenSession.getDocument();
  },
  openDeck(ir: DeckIR): DeckIR | null {
    const v = validateDeckIR(ir);
    if (!v.ok || !v.ir) return null;
    activeKind = 'deck';
    bus = new CommandBus({ kind: 'deck', ir: v.ir });
    persistActive();
    emit();
    return docgenSession.getDeck();
  },
  newDocument(title = 'Untitled document', opts: Partial<DocumentIR> = {}): DocumentIR | null {
    const id = opts.documentId || `doc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    return docgenSession.openDocument(createDocumentIR({ ...opts, documentId: id, title }));
  },
  newDeck(title = 'Untitled presentation', opts: Partial<DeckIR> = {}): DeckIR | null {
    const id = opts.deckId || `deck_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    return docgenSession.openDeck(createDeckIR({ ...opts, deckId: id, title }));
  },
  dispatch(partial: Omit<EngineCommand, 'documentId' | 'expectedRevision' | 'commandId'> & { commandId?: string }): CommandReceipt | null {
    if (!bus) return null;
    const receipt = dispatchOn(bus, partial);
    if (receipt.status !== 'REJECTED') { persistActive(); emit(); }
    return receipt;
  },
  /** Validates every command on a copy first so a failed batch never partially changes state. */
  dispatchBatch(list: Array<Omit<EngineCommand, 'documentId' | 'expectedRevision' | 'commandId'> & { commandId?: string }>): { ok: boolean; receipts: CommandReceipt[]; rejected?: CommandReceipt } {
    if (!bus) {
      const r: CommandReceipt = { status: 'REJECTED', revision: 0, commandId: '', operation: '', createdIds: [], updatedIds: [], issues: [{ code: 'NO_SESSION', hint: 'No document or deck is open. Create an outline first.' }], error: 'No document or deck is open.' };
      return { ok: false, receipts: [], rejected: r };
    }
    const state = bus.getState();
    const docId = state.kind === 'document' ? state.ir.documentId : state.ir.deckId;
    let dry = cloneState(state);
    const prepared: EngineCommand[] = [];
    for (const partial of list) {
      const command: EngineCommand = {
        commandId: partial.commandId || nextCommandId(),
        documentId: docId,
        expectedRevision: dry.ir.revision,
        operation: partial.operation,
        ...(partial.targetId !== undefined ? { targetId: partial.targetId } : {}),
        ...(partial.payload !== undefined ? { payload: partial.payload } : {}),
        ...(partial.source !== undefined ? { source: partial.source } : {}),
        ...(partial.force !== undefined ? { force: partial.force } : {}),
      };
      const res = reduceCommand(dry, command);
      if (!res.state) return { ok: false, receipts: [], rejected: res.receipt };
      dry = res.state;
      prepared.push(command);
    }
    const receipts: CommandReceipt[] = [];
    for (const command of prepared) {
      const r = bus.dispatch(command);
      receipts.push(r);
      if (r.status === 'REJECTED') return { ok: false, receipts, rejected: r };
    }
    persistActive();
    emit();
    return { ok: true, receipts };
  },
  undo(): boolean {
    if (!bus || !bus.undo()) return false;
    persistActive(); emit(); return true;
  },
  redo(): boolean {
    if (!bus || !bus.redo()) return false;
    persistActive(); emit(); return true;
  },
  saveNow(): boolean { return persistActive(); },
  close(): void {
    if (!bus) return;
    bus = null; activeKind = null;
    emit();
  },
  /** Clears the visible view without deleting saved records (used on auth change). */
  clearView(): void {
    bus = null; activeKind = null;
    emit();
  },
  loadSaved(auth: DocgenAuth = currentDocgenAuth()): StoredPackage {
    return readPackage(auth);
  },
  deleteSaved(kind: DocgenKind, id: string, auth: DocgenAuth = currentDocgenAuth()): boolean {
    const pkg = readPackage(auth);
    if (kind === 'document') pkg.documents = pkg.documents.filter((d) => d.documentId !== id);
    else pkg.decks = pkg.decks.filter((d) => d.deckId !== id);
    return writePackage(auth, pkg);
  },
  loadLatestSaved(): DocumentIR | DeckIR | null {
    const pkg = readPackage(currentDocgenAuth());
    if (pkg.decks.length && (!pkg.documents.length || pkg.decks[0]!.metadata.updatedAt >= pkg.documents[0]!.metadata.updatedAt)) {
      return docgenSession.openDeck(pkg.decks[0]!);
    }
    if (pkg.documents.length) return docgenSession.openDocument(pkg.documents[0]!);
    return null;
  },
};

export type DocgenSession = typeof docgenSession;
