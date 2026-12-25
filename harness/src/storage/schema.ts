/* Versioned persistence helpers. Stored payloads are wrapped in an envelope with a
   schemaVersion so upgrades can migrate old data instead of losing it. */

export const CURRENT_SCHEMA_VERSION = 1;

export type PersistedKind = 'settings' | 'prefs-cache' | 'memory' | 'state' | 'audit' | 'conversations';

export interface PersistedEnvelope<T> {
  schemaVersion: number;
  data: T;
}

export function wrapPersisted<T>(data: T): PersistedEnvelope<T> {
  return { schemaVersion: CURRENT_SCHEMA_VERSION, data };
}

export function isPersistedEnvelope(raw: unknown): raw is PersistedEnvelope<unknown> {
  return Boolean(raw && typeof raw === 'object' && !Array.isArray(raw)
    && typeof (raw as Record<string, unknown>).schemaVersion === 'number'
    && 'data' in (raw as Record<string, unknown>));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

/** Migrate the inner data of a stored payload to the current shape. Legacy (v0) shapes are accepted. */
export function migratePersisted(kind: PersistedKind, raw: unknown): unknown {
  switch (kind) {
    case 'settings':
    case 'prefs-cache':
      return isPlainObject(raw) ? { ...raw } : {};
    case 'memory': {
      const src = isPlainObject(raw) ? raw : {};
      const entries = Array.isArray(src.entries) ? src.entries : [];
      const activeId = typeof src.activeId === 'string' && src.activeId ? src.activeId : null;
      return { entries, activeId };
    }
    case 'audit':
      return Array.isArray(raw) ? raw : [];
    case 'conversations':
      return raw;
    case 'state':
      return raw;
    default:
      return raw;
  }
}

/** Read data from either a versioned envelope or a legacy plain payload. */
export function unwrapPersisted<T>(kind: PersistedKind, raw: unknown, fallback: T): T {
  if (raw === undefined || raw === null) return fallback;
  if (isPersistedEnvelope(raw)) {
    const migrated = migratePersisted(kind, raw.data);
    return (migrated === undefined || migrated === null ? fallback : migrated) as T;
  }
  const migrated = migratePersisted(kind, raw);
  return (migrated === undefined || migrated === null ? fallback : migrated) as T;
}
