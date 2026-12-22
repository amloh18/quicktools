/* Compact Privacy Mode pill in the top bar: Air-gapped | Local-first | Connected.
   Click to cycle. The mode is stored through the prefs boundary (logged-in only). */
import type { PrivacyMode } from '../types';
import type { PrivacyController } from '../web/privacy';
import { privacyLabel } from '../web/privacy';
import { getTopbarBadgeHost } from './topbar';
import { markPrivacyPill } from './storage-modal';

const HINTS: Record<PrivacyMode, string> = {
  'air-gapped': 'No internet requests. Web tools are hidden and blocked.',
  'local-first': 'Everything runs in your browser. Web tools ask before each request.',
  connected: 'Web search and page reading work automatically, with citations.',
};

export function mountPrivacyPill(controller: PrivacyController): void {
  if (typeof document === 'undefined') return;
  const mount = (): boolean => {
    if (document.getElementById('qtPrivacyPill')) return true;
    const host = getTopbarBadgeHost();
    if (!host) return false;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'qtPrivacyPill';
    btn.className = 'qt-pill qt-privacy-pill';
    btn.dataset.qtPill = 'privacy';
    host.appendChild(btn);
    const paint = (mode: PrivacyMode): void => {
      markPrivacyPill(btn, mode);
      btn.textContent = `Privacy: ${privacyLabel(mode)}`;
      btn.title = `${HINTS[mode]} Click to switch mode.`;
      btn.setAttribute('aria-label', `Privacy mode: ${privacyLabel(mode)}. Click to switch.`);
    };
    paint(controller.get());
    btn.addEventListener('click', () => {
      const next = controller.cycle();
      paint(next);
      try {
        const fn = (window as unknown as { toast?: (m: string, k?: string) => void }).toast;
        if (typeof fn === 'function') fn(`Privacy mode: ${privacyLabel(next)} — ${HINTS[next]}`, 'info');
      } catch { /* toast optional */ }
    });
    controller.subscribe(paint);
    return true;
  };
  if (mount()) return;
  const timer = window.setInterval(() => {
    if (mount()) window.clearInterval(timer);
  }, 300);
  window.setTimeout(() => window.clearInterval(timer), 15000);
}
