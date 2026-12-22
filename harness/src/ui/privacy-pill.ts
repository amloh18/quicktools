/* Compact Privacy Mode pill in the breadcrumb header: Air-gapped | Local-first | Connected.
   Click to cycle. The mode is stored through the prefs boundary (logged-in only). */
import type { PrivacyMode } from '../types';
import type { PrivacyController } from '../web/privacy';
import { privacyLabel } from '../web/privacy';
import { getBreadcrumbBadgeHost, observeBreadcrumbHost } from './topbar';
import { markPrivacyPill } from './storage-modal';

const HINTS: Record<PrivacyMode, string> = {
  'air-gapped': 'No internet requests. Web tools are hidden and blocked.',
  'local-first': 'Everything runs in your browser. Web tools ask before each request.',
  connected: 'Web search and page reading work automatically, with citations.',
};

export function mountPrivacyPill(controller: PrivacyController): void {
  if (typeof document === 'undefined') return;
  let btn: HTMLButtonElement | null = null;
  let subscribed = false;

  const paint = (mode: PrivacyMode): void => {
    if (!btn) return;
    markPrivacyPill(btn, mode);
    btn.textContent = `Privacy: ${privacyLabel(mode)}`;
    btn.title = `${HINTS[mode]} Click to switch mode.`;
    btn.setAttribute('aria-label', `Privacy mode: ${privacyLabel(mode)}. Click to switch.`);
  };

  const ensureMounted = (): void => {
    const host = getBreadcrumbBadgeHost();
    if (!host) return;
    const existing = document.getElementById('qtPrivacyPill') as HTMLButtonElement | null;
    if (existing && existing.parentElement === host) {
      btn = existing;
      return;
    }
    if (!btn) {
      btn = existing || document.createElement('button');
      btn.type = 'button';
      btn.id = 'qtPrivacyPill';
      btn.className = 'qt-pill qt-privacy-pill';
      btn.dataset.qtPill = 'privacy';
      btn.addEventListener('click', () => {
        const next = controller.cycle();
        paint(next);
        try {
          const fn = (window as unknown as { toast?: (m: string, k?: string) => void }).toast;
          if (typeof fn === 'function') fn(`Privacy mode: ${privacyLabel(next)} — ${HINTS[next]}`, 'info');
        } catch { /* toast optional */ }
      });
    }
    paint(controller.get());
    const runtime = host.querySelector('#qtRuntimePill');
    if (runtime) host.insertBefore(btn, runtime);
    else host.appendChild(btn);
    if (!subscribed) {
      subscribed = true;
      controller.subscribe(paint);
    }
  };

  observeBreadcrumbHost(ensureMounted);
}
