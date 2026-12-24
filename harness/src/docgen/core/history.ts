/* Undo/redo history with periodic snapshots plus a bounded command log. */

export interface HistoryEntry<T> {
  label: string;
  commandId: string;
  state: T;
}

export class EngineHistory<T> {
  private undoStack: HistoryEntry<T>[] = [];
  private redoStack: HistoryEntry<T>[] = [];
  private log: Array<{ commandId: string; operation: string; revision: number }> = [];
  private snapshots: Array<{ atCommand: number; state: T }> = [];
  constructor(private readonly limit = 50, private readonly snapshotEvery = 20) {}

  record(commandId: string, operation: string, revision: number, previous: T, current: T): void {
    this.undoStack.push({ label: operation, commandId, state: clone<T>(previous) });
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
    this.log.push({ commandId, operation, revision });
    if (this.log.length > 500) this.log.shift();
    if (this.log.length % this.snapshotEvery === 0) {
      this.snapshots.push({ atCommand: this.log.length, state: clone<T>(current) });
      if (this.snapshots.length > 10) this.snapshots.shift();
    }
  }

  canUndo(): boolean { return this.undoStack.length > 0; }
  canRedo(): boolean { return this.redoStack.length > 0; }
  undoDepth(): number { return this.undoStack.length; }
  redoDepth(): number { return this.redoStack.length; }
  commandLog(): Array<{ commandId: string; operation: string; revision: number }> { return this.log.slice(); }
  periodicSnapshots(): Array<{ atCommand: number; state: T }> { return this.snapshots.slice(); }

  popUndo(current: T): HistoryEntry<T> | null {
    const entry = this.undoStack.pop();
    if (!entry) return null;
    this.redoStack.push({ label: entry.label, commandId: entry.commandId, state: clone<T>(current) });
    return entry;
  }

  popRedo(current: T): HistoryEntry<T> | null {
    const entry = this.redoStack.pop();
    if (!entry) return null;
    this.undoStack.push({ label: entry.label, commandId: entry.commandId, state: clone<T>(current) });
    return entry;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.log = [];
    this.snapshots = [];
  }
}

export function clone<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    try { return structuredClone(value); } catch { /* fall through */ }
  }
  return JSON.parse(JSON.stringify(value)) as T;
}
