/* Document-scoped, collision-safe ID allocation. The engine owns all IDs. */

export interface IdAllocator {
  readonly scope: string;
  next(kind: string): string;
  reserve(id: string): boolean;
  has(id: string): boolean;
  used(): string[];
}

export function createIdAllocator(scope: string, existing: Iterable<string> = []): IdAllocator {
  const cleanScope = String(scope || 'doc').replace(/[^A-Za-z0-9_]/g, '_').slice(0, 40) || 'doc';
  const used = new Set<string>();
  for (const id of existing) used.add(String(id));
  const counters = new Map<string, number>();
  return {
    scope: cleanScope,
    next(kind: string): string {
      const cleanKind = String(kind || 'node').replace(/[^A-Za-z0-9_]/g, '_').slice(0, 24) || 'node';
      let n = counters.get(cleanKind) || 0;
      let id = '';
      do {
        n += 1;
        id = `${cleanScope}_${cleanKind}_${n.toString(36)}`;
      } while (used.has(id));
      counters.set(cleanKind, n);
      used.add(id);
      return id;
    },
    reserve(id: string): boolean {
      if (!id || used.has(id)) return false;
      used.add(id);
      return true;
    },
    has(id: string): boolean {
      return used.has(id);
    },
    used(): string[] {
      return Array.from(used);
    },
  };
}
