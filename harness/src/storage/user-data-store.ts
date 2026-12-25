/* UserDataStore: strict persistence boundary between guests and logged-in users.
   - Guests: EphemeralMemoryStore (memory + sessionStorage, cleared on tab close).
   - Logged-in users: PersistentUserStore (IndexedDB namespaced by userId).
   Device-level model cache metadata is never stored here. */
import type {
  AuthState,
  ChatMessage,
  ChatSettings,
  ConversationRecord,
  RollingSummary,
  StoredMessage,
  ToolAuditEntry,
} from '../types';
import { CURRENT_SCHEMA_VERSION, migratePersisted } from './schema';

export interface UserDataStore {
  readonly kind: 'ephemeral' | 'persistent';
  readonly userId: string | null;
  getConversations(): Promise<ConversationRecord[]>;
  getConversation(id: string): Promise<ConversationRecord | null>;
  saveConversation(record: ConversationRecord): Promise<void>;
  deleteConversation(id: string): Promise<void>;
  saveMessage(conversationId: string, message: StoredMessage, meta?: { title?: string }): Promise<ConversationRecord>;
  saveSummary(conversationId: string, summary: RollingSummary): Promise<void>;
  getSettings(): Promise<ChatSettings>;
  saveSettings(patch: ChatSettings): Promise<ChatSettings>;
  saveToolAudit(entry: ToolAuditEntry): Promise<void>;
  getToolAudit(limit?: number): Promise<ToolAuditEntry[]>;
  clearAll(): Promise<void>;
}

const GUEST_SESSION_KEY = 'qt_guest_ephemeral_v1';
const MAX_GUEST_CONVERSATIONS = 20;
const MAX_AUDIT = 200;

function nowIso(): string {
  return new Date().toISOString();
}

function makeConversationId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function titleFromMessages(messages: StoredMessage[]): string {
  const first = messages.find((m) => m && m.role === 'user' && (m.prompt || m.text));
  const raw = String((first && (first.prompt || first.text)) || 'New chat').trim();
  return raw.length > 60 ? `${raw.slice(0, 60)}…` : raw || 'New chat';
}

/* ------------------------------------------------------------------ */
/* Guest: ephemeral memory store (optional sessionStorage resilience)  */
/* ------------------------------------------------------------------ */

export class EphemeralMemoryStore implements UserDataStore {
  readonly kind = 'ephemeral' as const;
  readonly userId = null;
  private conversations = new Map<string, ConversationRecord>();
  private settings: ChatSettings = {};
  private audit: ToolAuditEntry[] = [];
  private restored = false;

  constructor(private readonly sessionKey: string = GUEST_SESSION_KEY) {}

  private ensureRestored(): void {
    if (this.restored) return;
    this.restored = true;
    try {
      if (typeof sessionStorage === 'undefined') return;
      const raw = sessionStorage.getItem(this.sessionKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { schemaVersion?: number; conversations?: ConversationRecord[] | Record<string, ConversationRecord>; settings?: ChatSettings; audit?: ToolAuditEntry[] };
      const rawConversations = parsed.conversations;
      const list = Array.isArray(rawConversations)
        ? rawConversations
        : (rawConversations && typeof rawConversations === 'object' ? Object.values(rawConversations) : []);
      list.slice(0, MAX_GUEST_CONVERSATIONS).forEach((c) => {
        if (c && typeof c === 'object' && c.id) this.conversations.set(c.id, c);
      });
      this.settings = migratePersisted('settings', parsed.settings) as ChatSettings;
      this.audit = (migratePersisted('audit', parsed.audit) as ToolAuditEntry[]).slice(-MAX_AUDIT);
    } catch {
      /* a broken session blob must not block the guest session */
    }
  }

  private persistSession(): void {
    try {
      if (typeof sessionStorage === 'undefined') return;
      const conversations = Array.from(this.conversations.values())
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, MAX_GUEST_CONVERSATIONS);
      sessionStorage.setItem(
        this.sessionKey,
        JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION, conversations, settings: this.settings, audit: this.audit.slice(-MAX_AUDIT) }),
      );
    } catch {
      /* sessionStorage may be full or blocked; memory copy still works */
    }
  }

  async getConversations(): Promise<ConversationRecord[]> {
    this.ensureRestored();
    return Array.from(this.conversations.values())
      .map((c) => ({ ...c, messages: c.messages.slice() }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getConversation(id: string): Promise<ConversationRecord | null> {
    this.ensureRestored();
    const rec = this.conversations.get(id);
    return rec ? { ...rec, messages: rec.messages.slice() } : null;
  }

  async saveConversation(record: ConversationRecord): Promise<void> {
    this.ensureRestored();
    this.conversations.set(record.id, {
      ...record,
      title: record.title || titleFromMessages(record.messages || []),
      updatedAt: record.updatedAt || nowIso(),
    });
    this.persistSession();
  }

  async deleteConversation(id: string): Promise<void> {
    this.ensureRestored();
    this.conversations.delete(id);
    this.persistSession();
  }

  async saveMessage(conversationId: string, message: StoredMessage, meta?: { title?: string }): Promise<ConversationRecord> {
    this.ensureRestored();
    let rec = this.conversations.get(conversationId);
    if (!rec) {
      rec = {
        id: conversationId || makeConversationId(),
        title: (meta && meta.title) || 'New chat',
        createdAt: nowIso(),
        updatedAt: nowIso(),
        messages: [],
      };
    }
    rec.messages.push(message);
    rec.updatedAt = nowIso();
    if (!rec.title || rec.title === 'New chat') rec.title = (meta && meta.title) || titleFromMessages(rec.messages);
    this.conversations.set(rec.id, rec);
    this.persistSession();
    return { ...rec, messages: rec.messages.slice() };
  }

  async saveSummary(conversationId: string, summary: RollingSummary): Promise<void> {
    this.ensureRestored();
    const rec = this.conversations.get(conversationId);
    if (!rec) return;
    rec.summary = summary;
    rec.updatedAt = nowIso();
    this.persistSession();
  }

  async getSettings(): Promise<ChatSettings> {
    this.ensureRestored();
    return { ...this.settings };
  }

  async saveSettings(patch: ChatSettings): Promise<ChatSettings> {
    this.ensureRestored();
    this.settings = { ...this.settings, ...(patch || {}) };
    this.persistSession();
    return { ...this.settings };
  }

  async saveToolAudit(entry: ToolAuditEntry): Promise<void> {
    this.ensureRestored();
    this.audit.push(entry);
    if (this.audit.length > MAX_AUDIT) this.audit = this.audit.slice(-MAX_AUDIT);
    this.persistSession();
  }

  async getToolAudit(limit = 50): Promise<ToolAuditEntry[]> {
    this.ensureRestored();
    return this.audit.slice(-limit);
  }

  async clearAll(): Promise<void> {
    this.conversations.clear();
    this.settings = {};
    this.audit = [];
    this.restored = true;
    try {
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(this.sessionKey);
    } catch {
      /* ignore */
    }
  }
}

/* ------------------------------------------------------------------ */
/* Logged-in: persistent store namespaced by userId (IndexedDB)        */
/* ------------------------------------------------------------------ */

interface StoredBlob {
  schemaVersion?: number;
  conversations: Record<string, ConversationRecord>;
  settings: ChatSettings;
  audit: ToolAuditEntry[];
}

/** Upgrade a stored user blob of any older version to the current shape. */
export function migrateStoredBlob(raw: unknown): StoredBlob {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  let conversations: Record<string, ConversationRecord> = {};
  const rawConv = src.conversations;
  if (Array.isArray(rawConv)) {
    rawConv.forEach((c) => {
      if (c && typeof c === 'object' && typeof (c as ConversationRecord).id === 'string') conversations[(c as ConversationRecord).id] = c as ConversationRecord;
    });
  } else if (rawConv && typeof rawConv === 'object') {
    Object.values(rawConv as Record<string, ConversationRecord>).forEach((c) => {
      if (c && typeof c === 'object' && typeof c.id === 'string') conversations[c.id] = c;
    });
  }
  const rawVersion = typeof src.schemaVersion === 'number' && Number.isFinite(src.schemaVersion) ? src.schemaVersion : 0;
  return {
    schemaVersion: Math.max(CURRENT_SCHEMA_VERSION, rawVersion),
    conversations,
    settings: migratePersisted('settings', src.settings) as ChatSettings,
    audit: (migratePersisted('audit', src.audit) as ToolAuditEntry[]).slice(-MAX_AUDIT),
  };
}

function openUserDb(userId: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(`quiktools_user_${userId}`, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

export class PersistentUserStore implements UserDataStore {
  readonly kind = 'persistent' as const;
  private dbPromise: Promise<IDBDatabase> | null = null;
  private fallback: StoredBlob = { schemaVersion: CURRENT_SCHEMA_VERSION, conversations: {}, settings: {}, audit: [] };

  constructor(readonly userId: string) {
    if (!userId) throw new Error('PersistentUserStore requires a userId');
  }

  private db(): Promise<IDBDatabase> {
    if (!this.dbPromise) this.dbPromise = openUserDb(this.userId);
    return this.dbPromise;
  }

  private async readBlob(): Promise<StoredBlob> {
    try {
      const db = await this.db();
      const blob = await new Promise<StoredBlob | undefined>((resolve, reject) => {
        const t = db.transaction('kv', 'readonly');
        const req = t.objectStore('kv').get('state');
        req.onsuccess = () => resolve(req.result as StoredBlob | undefined);
        req.onerror = () => reject(req.error);
      });
      if (blob && typeof blob === 'object') {
        this.fallback = migrateStoredBlob(blob);
      }
    } catch {
      /* use in-memory fallback when IndexedDB is unavailable */
    }
    return this.fallback;
  }

  private async writeBlob(next: StoredBlob): Promise<void> {
    const versioned: StoredBlob = { ...next, schemaVersion: CURRENT_SCHEMA_VERSION };
    this.fallback = versioned;
    try {
      const db = await this.db();
      await new Promise<void>((resolve, reject) => {
        const t = db.transaction('kv', 'readwrite');
        const req = t.objectStore('kv').put(versioned, 'state');
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch {
      /* memory fallback already updated */
    }
  }

  async getConversations(): Promise<ConversationRecord[]> {
    const blob = await this.readBlob();
    return Object.values(blob.conversations)
      .slice()
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getConversation(id: string): Promise<ConversationRecord | null> {
    const blob = await this.readBlob();
    return blob.conversations[id] || null;
  }

  async saveConversation(record: ConversationRecord): Promise<void> {
    const blob = await this.readBlob();
    const prev = blob.conversations[record.id];
    blob.conversations[record.id] = {
      ...record,
      title: record.title || titleFromMessages(record.messages || []),
      createdAt: (prev && prev.createdAt) || record.createdAt || nowIso(),
      updatedAt: record.updatedAt || nowIso(),
    };
    // Keep the store bounded: drop the oldest conversations past 100.
    const entries = Object.values(blob.conversations).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    if (entries.length > 100) {
      entries.slice(100).forEach((c) => delete blob.conversations[c.id]);
    }
    await this.writeBlob(blob);
  }

  async deleteConversation(id: string): Promise<void> {
    const blob = await this.readBlob();
    delete blob.conversations[id];
    await this.writeBlob(blob);
  }

  async saveMessage(conversationId: string, message: StoredMessage, meta?: { title?: string }): Promise<ConversationRecord> {
    const blob = await this.readBlob();
    const id = conversationId || makeConversationId();
    const rec: ConversationRecord = blob.conversations[id] || {
      id,
      title: (meta && meta.title) || 'New chat',
      createdAt: nowIso(),
      updatedAt: nowIso(),
      messages: [],
    };
    // Do not persist streaming placeholders.
    const clean: StoredMessage = { ...message, streaming: false };
    rec.messages.push(clean);
    rec.updatedAt = nowIso();
    if (rec.messages.length === 1 || !rec.title || rec.title === 'New chat') {
      rec.title = (meta && meta.title) || titleFromMessages(rec.messages);
    }
    blob.conversations[id] = rec;
    await this.writeBlob(blob);
    return rec;
  }

  async saveSummary(conversationId: string, summary: RollingSummary): Promise<void> {
    const blob = await this.readBlob();
    const rec = blob.conversations[conversationId];
    if (!rec) return;
    rec.summary = summary;
    rec.updatedAt = nowIso();
    await this.writeBlob(blob);
  }

  async getSettings(): Promise<ChatSettings> {
    const blob = await this.readBlob();
    return { ...blob.settings };
  }

  async saveSettings(patch: ChatSettings): Promise<ChatSettings> {
    const blob = await this.readBlob();
    blob.settings = { ...blob.settings, ...(patch || {}) };
    await this.writeBlob(blob);
    return { ...blob.settings };
  }

  async saveToolAudit(entry: ToolAuditEntry): Promise<void> {
    const blob = await this.readBlob();
    blob.audit.push(entry);
    if (blob.audit.length > MAX_AUDIT) blob.audit = blob.audit.slice(-MAX_AUDIT);
    await this.writeBlob(blob);
  }

  async getToolAudit(limit = 50): Promise<ToolAuditEntry[]> {
    const blob = await this.readBlob();
    return blob.audit.slice(-limit);
  }

  async clearAll(): Promise<void> {
    await this.writeBlob({ conversations: {}, settings: {}, audit: [] });
  }
}

/* ------------------------------------------------------------------ */
/* Auth-aware router                                                    */
/* ------------------------------------------------------------------ */

export function readAuthState(): AuthState {
  try {
    const Cloud = (globalThis as { Cloud?: { state?: { mode?: string; user?: { id?: string } | null } } }).Cloud;
    if (Cloud && Cloud.state) {
      const isUser = Cloud.state.mode === 'user' && !!(Cloud.state.user && Cloud.state.user.id);
      return {
        isLoggedIn: isUser,
        userId: isUser ? String(Cloud.state.user && Cloud.state.user.id) : null,
        mode: (Cloud.state.mode as AuthState['mode']) || 'guest',
      };
    }
  } catch {
    /* Cloud is optional */
  }
  return { isLoggedIn: false, userId: null, mode: 'local' };
}

export function createUserDataStore(auth: AuthState = readAuthState()): UserDataStore {
  if (auth.isLoggedIn && auth.userId) {
    try {
      return new PersistentUserStore(auth.userId);
    } catch {
      return new EphemeralMemoryStore();
    }
  }
  return new EphemeralMemoryStore();
}

export { makeConversationId };
