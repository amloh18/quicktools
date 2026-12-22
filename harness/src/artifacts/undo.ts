/* Shared bounded undo stack used by both documents and spreadsheets.
   Holds at most 10 snapshots per active artifact (oldest dropped first). */

export const UNDO_LIMIT = 10;

export class UndoStack<T> {
  private items: T[] = [];

  constructor(private readonly limit: number = UNDO_LIMIT) {}

  push(snapshot: T): void {
    this.items.push(snapshot);
    while (this.items.length > this.limit) this.items.shift();
  }

  pop(): T | undefined {
    return this.items.pop();
  }

  peek(): T | undefined {
    return this.items[this.items.length - 1];
  }

  size(): number {
    return this.items.length;
  }

  canUndo(): boolean {
    return this.items.length > 0;
  }

  clear(): void {
    this.items = [];
  }

  /** Most recent snapshots, oldest first (for tests and debugging). */
  snapshotList(): T[] {
    return this.items.slice();
  }
}
