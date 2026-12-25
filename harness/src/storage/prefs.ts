/* Settings/preferences boundary.
   - Logged-in users: stored in PersistentUserStore, with a user-namespaced localStorage
     read-cache so prefs are available synchronously at script boot.
   - Guests: stored only in EphemeralMemoryStore (sessionStorage), never localStorage. */
import type { ChatSettings } from '../types';
import type { UserDataStore } from './user-data-store';
import { unwrapPersisted, wrapPersisted } from './schema';

const GUEST_SESSION_KEY = 'qt_guest_ephemeral_v1';

function cacheKey(userId: string): string {
  return `qt_settings_cache_${userId}`;
}

export class PrefsStore {
  private cache: ChatSettings = {};
  private userId: string | null = null;

  constructor(private store: UserDataStore, userId: string | null) {
    this.bindCache(userId);
  }

  private bindCache(userId: string | null): void {
    this.userId = userId;
    this.cache = {};
    try {
      if (userId) {
        const raw = localStorage.getItem(cacheKey(userId));
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          // Accepts both the versioned envelope and legacy plain settings objects.
          const settings = unwrapPersisted<ChatSettings>('prefs-cache', parsed, {});
          if (settings && typeof settings === 'object') this.cache = { ...settings };
        }
      } else if (typeof sessionStorage !== 'undefined') {
        const raw = sessionStorage.getItem(GUEST_SESSION_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { settings?: ChatSettings };
          if (parsed && parsed.settings && typeof parsed.settings === 'object') this.cache = { ...parsed.settings };
        }
      }
    } catch {
      this.cache = {};
    }
  }

  /** Rebind after login/logout and reload the authoritative settings. */
  async rebind(store: UserDataStore, userId: string | null): Promise<void> {
    this.store = store;
    this.bindCache(userId);
    try {
      const settings = await store.getSettings();
      this.cache = { ...this.cache, ...settings };
      this.writeCache();
    } catch {
      /* keep sync cache */
    }
  }

  /** Load authoritative settings from the store at boot. */
  async hydrate(): Promise<void> {
    try {
      const settings = await this.store.getSettings();
      this.cache = { ...this.cache, ...settings };
      this.writeCache();
    } catch {
      /* keep sync cache */
    }
  }

  private writeCache(): void {
    try {
      if (this.userId) {
        localStorage.setItem(cacheKey(this.userId), JSON.stringify(wrapPersisted(this.cache)));
      }
      // Guest: EphemeralMemoryStore already wrote to sessionStorage.
    } catch {
      /* quota or blocked storage */
    }
  }

  get<T = unknown>(key: string, fallback?: T): T {
    const value = this.cache[key];
    return (value === undefined ? fallback : value) as T;
  }

  all(): ChatSettings {
    return { ...this.cache };
  }

  set(key: string, value: unknown): void {
    this.cache = { ...this.cache, [key]: value };
    this.writeCache();
    void this.store.saveSettings({ [key]: value }).catch(() => {});
  }

  setMany(patch: ChatSettings): void {
    this.cache = { ...this.cache, ...patch };
    this.writeCache();
    void this.store.saveSettings(patch).catch(() => {});
  }

  /** Remove guest-only caches on logout (called by the auth watcher). */
  clearView(): void {
    this.cache = {};
    this.userId = null;
  }
}
