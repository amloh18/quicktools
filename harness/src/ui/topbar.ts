/* Shared helper: badge container in the active page's breadcrumb header (.page-toolbar > .page-tools). */

export function getBreadcrumbBadgeHost(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const toolbar = document.querySelector('#app .page-toolbar, .page-surface > .page-toolbar, .page-toolbar') as HTMLElement | null;
  if (!toolbar) return null;
  let tools = toolbar.querySelector(':scope > .page-tools') as HTMLElement | null;
  if (!tools) {
    tools = document.createElement('div');
    tools.className = 'page-tools';
    toolbar.appendChild(tools);
  }
  const existing = tools.querySelector(':scope > #qtTopbarBadges') as HTMLElement | null;
  if (existing) return existing;
  const orphan = document.getElementById('qtTopbarBadges');
  const host = orphan || document.createElement('span');
  host.id = 'qtTopbarBadges';
  host.className = 'qt-topbar-badges qt-breadcrumb-badges';
  tools.insertBefore(host, tools.firstChild);
  return host;
}

export const getTopbarBadgeHost = getBreadcrumbBadgeHost;

const breadcrumbSyncCallbacks = new Set<() => void>();
let observerInstalled = false;

/** Invoke callback now and whenever the page breadcrumb toolbar changes (route/DOM updates). */
export function observeBreadcrumbHost(cb: () => void): void {
  breadcrumbSyncCallbacks.add(cb);
  cb();
  if (typeof window === 'undefined' || typeof document === 'undefined' || observerInstalled) return;
  observerInstalled = true;

  let raf = 0;
  const flush = (): void => {
    raf = 0;
    breadcrumbSyncCallbacks.forEach((fn) => {
      try { fn(); } catch { /* ignore */ }
    });
  };
  const schedule = (): void => {
    if (raf) return;
    if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(flush);
    else raf = window.setTimeout(flush, 16);
  };

  window.addEventListener('qd:toolbar', schedule);
  window.addEventListener('qd:render', schedule);
  window.addEventListener('hashchange', schedule);
  window.addEventListener('popstate', schedule);

  if (typeof MutationObserver !== 'undefined') {
    const app = document.getElementById('app');
    const target = app || document.body || document.documentElement;
    if (target) {
      new MutationObserver(() => schedule()).observe(target, { childList: true, subtree: true });
    }
  }
}
