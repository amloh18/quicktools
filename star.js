/* ============================================================
   QuickDoc tools — GitHub star prompt
   QuickDoc is free. Ask once after a download or a long visit,
   never more than once every 30 days for the same browser.
   ============================================================ */
'use strict';

(function () {
  const KEY = 'qd.star-prompt-v1';
  const REPO = 'https://github.com/amloh18/DocumentGenerator';
  const GAP = 30 * 24 * 60 * 60 * 1000;
  const DWELL = 95000;
  let prompt = null;
  let dwellTimer = 0;
  let waitTimer = 0;

  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch (err) {
      return {};
    }
  }

  function save(next) {
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (err) { /* storage blocked */ }
  }

  function due() {
    const state = load();
    if (state.starred) return false;
    return !state.last || Date.now() - Number(state.last) > GAP;
  }

  function remember(kind) {
    const state = load();
    state.last = Date.now();
    state.seen = Number(state.seen || 0) + 1;
    state.kind = kind || 'visit';
    save(state);
  }

  function visibleModal() {
    return Boolean(document.querySelector('.modal-backdrop, .drawer, body.modal-open'));
  }

  function remove() {
    if (!prompt) return;
    const node = prompt;
    prompt = null;
    node.classList.add('is-out');
    setTimeout(() => node.remove(), 260);
  }

  function ask(kind) {
    if (prompt || !due()) return;
    if (visibleModal()) {
      clearTimeout(waitTimer);
      waitTimer = setTimeout(() => ask(kind), 9000);
      return;
    }
    remember(kind);
    const el = document.createElement('aside');
    el.className = 'star-prompt';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Support QuikTools with a GitHub star');
    el.innerHTML = `
      <button class="star-prompt-close" type="button" aria-label="Close" data-star-close>×</button>
      <div class="star-prompt-pet" aria-hidden="true">${window.mascotSvg ? mascotSvg('', '') : ''}</div>
      <div class="star-prompt-copy">
        <b>QuikTools is free. If it helped, give it a star.</b>
        <p>A star helps other people find the project. No account, no payment, no catch.</p>
        <div class="star-prompt-actions">
          <a class="btn primary mini" href="${REPO}" target="_blank" rel="noopener" data-star-go>★ Star on GitHub</a>
          <button class="btn ghost mini" type="button" data-star-close>Not now</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    prompt = el;
    requestAnimationFrame(() => el.classList.add('is-on'));
  }

  function boot() {
    document.addEventListener('click', (event) => {
      const close = event.target.closest('[data-star-close]');
      if (close) { remove(); return; }
      const anchor = event.target.closest('a[download]');
      if (!anchor) return;
      setTimeout(() => ask('download'), 900);
    }, true);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && prompt) remove();
    });
    window.addEventListener('qd:download', () => setTimeout(() => ask('download'), 900));
    window.addEventListener('hashchange', () => {
      clearTimeout(dwellTimer);
      if (due()) dwellTimer = setTimeout(() => ask('visit'), DWELL);
    });
    if (due()) dwellTimer = setTimeout(() => ask('visit'), DWELL);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.QDStar = {
    ask,
    nudge(kind) { setTimeout(() => ask(kind || 'download'), 900); },
  };
})();
