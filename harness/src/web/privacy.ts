/* Privacy Mode controller: Air-gapped | Local-first (default) | Connected. */
import type { PrivacyMode } from '../types';
import type { PrefsStore } from '../storage/prefs';

export const PRIVACY_MODES: Array<{ id: PrivacyMode; label: string; hint: string }> = [
  { id: 'air-gapped', label: 'Air-gapped', hint: 'No internet requests. Web tools are hidden and blocked.' },
  { id: 'local-first', label: 'Local-first', hint: 'Everything runs in your browser. Web tools ask before each request.' },
  { id: 'connected', label: 'Connected', hint: 'Web search and page reading work automatically, with inline citations.' },
];

export function isPrivacyMode(value: unknown): value is PrivacyMode {
  return value === 'air-gapped' || value === 'local-first' || value === 'connected';
}

export function privacyLabel(mode: PrivacyMode): string {
  return mode === 'air-gapped' ? 'Air-gapped' : mode === 'connected' ? 'Connected' : 'Local-first';
}

export class PrivacyController {
  private listeners = new Set<(mode: PrivacyMode) => void>();

  constructor(private readonly prefs: PrefsStore) {}

  get(): PrivacyMode {
    const stored = this.prefs.get<unknown>('privacyMode', 'local-first');
    return isPrivacyMode(stored) ? stored : 'local-first';
  }

  set(mode: PrivacyMode): void {
    if (!isPrivacyMode(mode)) return;
    this.prefs.set('privacyMode', mode);
    const current = this.get();
    this.listeners.forEach((fn) => {
      try { fn(current); } catch { /* ignore */ }
    });
  }

  cycle(): PrivacyMode {
    const order: PrivacyMode[] = ['local-first', 'air-gapped', 'connected'];
    const current = this.get();
    const next = order[(order.indexOf(current) + 1) % order.length]!;
    this.set(next);
    return next;
  }

  subscribe(fn: (mode: PrivacyMode) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify(): void {
    const current = this.get();
    this.listeners.forEach((fn) => {
      try { fn(current); } catch { /* ignore */ }
    });
  }
}
