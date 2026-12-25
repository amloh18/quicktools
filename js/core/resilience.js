/* ============================================================
   QuikTools — local resilience helpers
   Loaded first (deferred) so early script errors are recorded
   locally. Nothing is sent to a server.
   - Keeps the last error in memory and sessionStorage (bounded).
   - Shows a readable fallback panel if the app failed to start.
   ============================================================ */
'use strict';

(function () {
  const KEY = 'qt_last_error_v1';
  let last = null;

  function safeStore(entry) {
    try { sessionStorage.setItem(KEY, JSON.stringify(entry)); } catch (err) { /* storage may be blocked */ }
  }

  function record(kind, detail) {
    const entry = {
      at: new Date().toISOString(),
      kind: String(kind || 'error'),
      page: (typeof location !== 'undefined' ? location.pathname + location.hash : '').slice(0, 200),
      message: String((detail && (detail.message || detail.reason || detail)) || 'Unknown error').slice(0, 400),
    };
    last = entry;
    safeStore(entry);
    try { window.dispatchEvent(new CustomEvent('qd:error', { detail: entry })); } catch (err) { /* ignore */ }
    return entry;
  }

  window.addEventListener('error', (event) => {
    if (event && event.target && event.target !== window && event.target.tagName) {
      // Failed asset (script, image, stylesheet). Record, but do not treat as a crash.
      record('asset', { message: 'Failed to load ' + String(event.target.tagName).toLowerCase() + ' ' + String(event.target.src || event.target.href || '') });
      return;
    }
    record('error', event && (event.error || event.message));
  }, true);

  window.addEventListener('unhandledrejection', (event) => {
    record('promise', event && event.reason);
  });

  function appFailedToStart() {
    const root = document.getElementById('app');
    if (!root) return true;
    if (root.querySelector('h1, h2, section, .local-ai, .tool-shell, .home, .landing')) return false;
    return !(root.textContent || '').trim();
  }

  function showFallback() {
    if (!appFailedToStart()) return;
    const root = document.getElementById('app');
    if (!root || root.querySelector('.qt-fallback')) return;
    const seen = last || record('boot', { message: 'The app shell did not start.' });
    root.innerHTML = '';
    const box = document.createElement('section');
    box.className = 'qt-fallback';
    box.setAttribute('role', 'alert');

    const h1 = document.createElement('h1');
    h1.textContent = 'QuikTools did not finish loading';
    const p = document.createElement('p');
    p.textContent = 'Reload the page to try again. Your files and workspace data stay in this browser. If the problem repeats, open a page from the list below.';
    const actions = document.createElement('p');
    const reload = document.createElement('button');
    reload.type = 'button';
    reload.className = 'btn primary';
    reload.textContent = 'Reload QuikTools';
    reload.addEventListener('click', () => location.reload());
    actions.appendChild(reload);

    const list = document.createElement('ul');
    [['PDF Studio', '/pdftools'], ['Local AI chat', '/local-ai'], ['Documents', '/services'], ['Invoicing', '/invoices'], ['Privacy and terms', '/terms']].forEach(([label, href]) => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = href;
      a.textContent = label;
      li.appendChild(a);
      list.appendChild(li);
    });

    const small = document.createElement('p');
    small.className = 'qt-fallback-meta';
    small.textContent = 'Local error reference: ' + seen.kind + ' at ' + seen.at;

    box.append(h1, p, actions, list, small);
    root.appendChild(box);
  }

  window.QTResilience = {
    lastError() { return last; },
    reload() { location.reload(); },
  };

  window.addEventListener('load', () => {
    window.setTimeout(showFallback, 1200);
  });
})();
