/* Session memory: save, list, resume and forget compact session summaries.
   Stored in the user's own data store (sessionStorage for guests, IndexedDB for
   signed-in users) under one versioned settings key. Never leaves the device. */
import type { RecentMessage } from '../context/builder';
import type { UserDataStore } from './user-data-store';
import { unwrapPersisted, wrapPersisted } from './schema';

export interface SavedSession {
  id: string;
  title: string;
  summary: string;
  facts: Record<string, unknown>;
  messageCount: number;
  auto?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SaveSessionInput {
  /** Bind a memory snapshot to a chat conversation id. */
  id?: string;
  title?: string;
  summary: string;
  facts?: Record<string, unknown>;
  messageCount: number;
  auto?: boolean;
}

export const SESSION_MEMORY_KEY = 'qt_session_memory_v1';
export const SESSION_MEMORY_PREFIX = '/memory/';

function makeId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function clip(text: string, max: number): string {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function autoTitle(summary: string, date: Date): string {
  const firstUser = summary.split('\n').find((l) => /User:/i.test(l));
  if (firstUser) {
    const text = firstUser.replace(/^.*?User:\s*/i, '').trim();
    if (text && text.toLowerCase() !== 'no earlier turns.') return clip(text, 48);
  }
  return `Session ${date.toISOString().slice(0, 16).replace('T', ' ')}`;
}

export class SessionMemoryStore {
  private entries: SavedSession[] | null = null;
  private activeId: string | null = null;
  private loadedFor: UserDataStore | null = null;
  private boundConversationId: string | null = null;

  constructor(private store: UserDataStore, private maxEntries = 30) {}

  /** Point the store at a new backing store after login/logout. */
  rebind(store: UserDataStore): void {
    this.store = store;
    this.entries = null;
    this.activeId = null;
    this.loadedFor = null;
    this.boundConversationId = null;
  }

  /** Bind memory snapshots and the active summary to one chat conversation. */
  bindConversation(id: string | null): void {
    this.boundConversationId = id || null;
    this.activeId = id || null;
  }

  private async load(): Promise<void> {
    if (this.entries !== null && this.loadedFor === this.store) return;
    this.loadedFor = this.store;
    try {
      const settings = await this.store.getSettings();
      const data = unwrapPersisted<{ entries?: SavedSession[]; activeId?: string | null }>('memory', settings[SESSION_MEMORY_KEY], { entries: [], activeId: null });
      const entries = Array.isArray(data.entries) ? data.entries.filter((e) => e && typeof e.id === 'string' && typeof e.summary === 'string') : [];
      this.entries = entries.map((e) => ({
        id: String(e.id),
        title: String(e.title || 'Session'),
        summary: String(e.summary || ''),
        facts: e.facts && typeof e.facts === 'object' ? e.facts : {},
        messageCount: Number(e.messageCount) || 0,
        ...(e.auto ? { auto: true } : {}),
        createdAt: e.createdAt || new Date().toISOString(),
        updatedAt: e.updatedAt || e.createdAt || new Date().toISOString(),
      }));
      const active = typeof data.activeId === 'string' && this.entries.some((e) => e.id === data.activeId) ? data.activeId : null;
      this.activeId = active;
    } catch {
      this.entries = [];
      this.activeId = null;
    }
  }

  private async persist(): Promise<void> {
    const payload = wrapPersisted({ entries: this.entries || [], activeId: this.activeId });
    try {
      await this.store.saveSettings({ [SESSION_MEMORY_KEY]: payload });
    } catch {
      /* quota or blocked storage: keep the in-memory copy */
    }
  }

  async list(): Promise<SavedSession[]> {
    await this.load();
    return (this.entries || []).map((e) => ({ ...e, facts: { ...e.facts } }));
  }

  async save(input: SaveSessionInput): Promise<SavedSession> {
    await this.load();
    if (!this.entries) this.entries = [];
    const now = new Date().toISOString();
    // Auto snapshots never duplicate a snapshot of the same turn count.
    if (input.auto) {
      const latestAuto = this.entries.find((e) => e.auto);
      if (latestAuto && latestAuto.messageCount === input.messageCount) return { ...latestAuto };
    }
    const summary = clip(input.summary || '', 2400);
    const boundId = input.id || (input.auto ? this.boundConversationId : null);
    const existingIdx = boundId ? this.entries.findIndex((e) => e.id === boundId) : -1;
    if (existingIdx >= 0) {
      const prev = this.entries[existingIdx]!;
      if (input.auto && prev.auto && prev.messageCount === input.messageCount) return { ...prev };
      const updated: SavedSession = {
        ...prev,
        title: clip(input.title || prev.title || autoTitle(summary, new Date()), 70) || 'Session',
        summary,
        facts: input.facts && typeof input.facts === 'object' ? { ...input.facts } : {},
        messageCount: Math.max(0, Math.round(input.messageCount || 0)),
        updatedAt: now,
      };
      this.entries.splice(existingIdx, 1);
      this.entries.unshift(updated);
      if (boundId === this.boundConversationId) this.activeId = updated.id;
      await this.persist();
      return { ...updated };
    }
    const entry: SavedSession = {
      id: boundId || makeId(),
      title: clip(input.title || autoTitle(summary, new Date()), 70) || 'Session',
      summary,
      facts: input.facts && typeof input.facts === 'object' ? { ...input.facts } : {},
      messageCount: Math.max(0, Math.round(input.messageCount || 0)),
      ...(input.auto ? { auto: true } : {}),
      createdAt: now,
      updatedAt: now,
    };
    this.entries.unshift(entry);
    if (boundId && boundId === this.boundConversationId) this.activeId = entry.id;
    // Replace older auto snapshots when the list grows past the cap.
    while (this.entries.length > this.maxEntries) {
      const autoIndex = this.findLastIndex((e) => Boolean(e.auto));
      if (autoIndex >= 0) this.entries.splice(autoIndex, 1);
      else this.entries.pop();
    }
    await this.persist();
    return { ...entry };
  }

  private findLastIndex(predicate: (e: SavedSession) => boolean): number {
    const list = this.entries || [];
    for (let i = list.length - 1; i >= 0; i--) {
      if (predicate(list[i]!)) return i;
    }
    return -1;
  }

  async remove(id: string): Promise<boolean> {
    await this.load();
    if (!this.entries) return false;
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => e.id !== id);
    if (this.activeId === id) this.activeId = null;
    const removed = this.entries.length !== before;
    if (removed) await this.persist();
    return removed;
  }

  async clear(): Promise<void> {
    await this.load();
    this.entries = [];
    this.activeId = null;
    this.boundConversationId = null;
    await this.persist();
  }

  async setActive(id: string | null): Promise<void> {
    await this.load();
    if (id && !(this.entries || []).some((e) => e.id === id)) return;
    this.activeId = id;
    await this.persist();
  }

  async getActive(): Promise<SavedSession | null> {
    await this.load();
    if (!this.activeId) return null;
    const found = (this.entries || []).find((e) => e.id === this.activeId);
    return found ? { ...found, facts: { ...found.facts } } : null;
  }

  /** Resolve by 1-based list index, id, id prefix, or title substring. */
  async find(query: string): Promise<SavedSession | null> {
    await this.load();
    const q = String(query || '').trim();
    if (!q) return null;
    const list = this.entries || [];
    if (/^\d+$/.test(q)) {
      const idx = Number(q) - 1;
      return list[idx] ? { ...list[idx]! } : null;
    }
    const lower = q.toLowerCase();
    const exact = list.find((e) => e.id === q);
    if (exact) return { ...exact };
    const byId = list.find((e) => e.id.startsWith(q));
    if (byId) return { ...byId };
    const byTitle = list.find((e) => e.title.toLowerCase().includes(lower));
    return byTitle ? { ...byTitle } : null;
  }
}

export function formatMemoryBlock(entry: SavedSession, maxChars = 1400): string {
  const facts = entry.facts && Object.keys(entry.facts).length ? `\nPROTECTED FACTS: ${JSON.stringify(entry.facts)}` : '';
  const text = `Saved session: ${entry.title}\n${entry.summary}${facts}`;
  return text.length > maxChars ? `${text.slice(0, maxChars)}…` : text;
}

/** Deterministic summary for saved sessions and pre-compaction snapshots. */
export function summarizeHistory(
  history: RecentMessage[],
  buildSummary: (messages: RecentMessage[], facts: Record<string, unknown>) => { text: string; protectedFacts: Record<string, unknown> },
  extractFacts: (messages: RecentMessage[]) => Record<string, unknown>,
): { summary: string; facts: Record<string, unknown> } {
  const facts = extractFacts(history);
  const built = buildSummary(history, facts);
  return { summary: built.text, facts: built.protectedFacts || facts };
}
