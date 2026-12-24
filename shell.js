/* ============================================================
   QuickDoc tools — page shell
   Replaces the large page heading with a breadcrumb toolbar and
   wraps page content in one rounded surface. A content-area ad
   appears only on form pages that have no long list.
   ============================================================ */
'use strict';

(function () {
  const SECTIONS = {
    services: ['Services', '#/services'],
    documents: ['Documents', '#/documents'],
    team: ['People', '#/team'],
    scan: ['Scan & OCR', '#/scan'],
    filetools: ['File tools', '#/filetools'],
    pdftools: ['PDF studio', '#/pdftools'],
    imagestudio: ['Image studio', '#/imagestudio'],
    bulk: ['Create in bulk', '#/bulk'],
    guide: ['Guided setup', '#/guide'],
    emailsig: ['Email signature', '#/emailsig'],
    writing: ['Writing tools', '#/writing'],
    promptgen: ['Prompt generator', '#/promptgen'],
    tools: ['All tools', '#/tools'],
    'local-ai': ['Local AI', '#/local-ai'],
    terms: ['Terms & Privacy', '#/terms'],
    privacy: ['Terms & Privacy', '#/terms'],
    invoices: ['Invoices', '#/invoices'],
    bills: ['Purchase bills', '#/bills'],
    statement: ['Statement of account', '#/statement'],
    regions: ['Regions', '#/regions'],
    reconcile: ['Reconciliation', '#/reconcile'],
    brand: ['Branding', '#/brand'],
    sessions: ['Sessions', '#/sessions'],
    account: ['Account', '#/account'],
    join: ['Shared workspace', ''],
    share: ['Shared copy', ''],
    home: ['Home', '#/local-ai'],
  };

  const RAIL_VIEWS = ['scan', 'filetools', 'emailsig', 'documents'];
  const LIST_MARKERS = [
    '.lib-table', '.svc-layout', '.people-table', '.team-grid-people', '.person-card',
    '.cards', '.pd-tool-grid', '.pd-workbench', '.pd-start', '.inv-layout',
    '.guide-steps', '.guide-grid', '.pack-docs', '.pack-list', '.bulk-workspace',
    '.es-grid', '.ft-grid', '.stamp-grid', '.settings-grid', '.doc-tiles',
    '.ig-workbench', '.ig-tool-grid',
  ];

  function labelOf(text) {
    return String(text || '').replace(/\s+/g, ' ').trim().replace(/[.:]$/, '');
  }

  function crumbHtml(label, href, current) {
    if (current) return `<span class="crumb is-current" aria-current="page">${escapeHtml(label)}</span>`;
    if (href) return `<a class="crumb" href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
    return `<span class="crumb">${escapeHtml(label)}</span>`;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function viewName() {
    return String((document.body.dataset.view || '')).trim();
  }

  function buildCrumbs(head, view, page) {
    const customRaw = page && page.dataset && page.dataset.crumbs;
    if (customRaw) {
      try {
        const items = JSON.parse(customRaw);
        if (Array.isArray(items) && items.length) {
          const crumbs = [crumbHtml('Home', '#/local-ai')];
          items.forEach((entry, idx) => {
            const href = entry && entry[0];
            const label = entry && entry[1];
            const isLast = idx === items.length - 1;
            crumbs.push(crumbHtml(label || 'Page', isLast ? '' : href, isLast));
          });
          return `<nav class="crumbs" aria-label="Breadcrumb">${crumbs.join('<span class="crumb-sep" aria-hidden="true">›</span>')}</nav>`;
        }
      } catch (e) { /* fall back to default */ }
    }
    const section = SECTIONS[view] || null;
    const kicker = labelOf(head && head.querySelector('.kicker') && head.querySelector('.kicker').textContent);
    const title = labelOf(head && head.querySelector('h1') && head.querySelector('h1').textContent);
    let current = section ? section[0] : (kicker || title || 'Page');
    if (title && title.length <= 22 && title.toLowerCase() !== current.toLowerCase()) current = title;

    const crumbs = [crumbHtml('Home', '#/local-ai')];
    if (view !== 'home' && section && section[0] && section[0].toLowerCase() !== current.toLowerCase()) {
      crumbs.push(crumbHtml(section[0], section[1], false));
    }
    crumbs.push(crumbHtml(current || 'Page', '', true));
    return `<nav class="crumbs" aria-label="Breadcrumb">${crumbs.join('<span class="crumb-sep" aria-hidden="true">›</span>')}</nav>`;
  }

  function enhancePage(page) {
    const view = viewName();
    if (!page || page.dataset.shell === '1' || page.dataset.noShell === '1') return;
    page.dataset.shell = '1';

    const head = page.querySelector(':scope > .page-head') || page.querySelector(':scope > .page-head.bulk-head');
    const actions = head && head.querySelector('.page-actions');
    const lede = head && head.querySelector('.lede');
    const rawH1 = head && head.querySelector('h1');
    const h1Text = labelOf(rawH1 && rawH1.textContent)
      || (window.QDSeo && typeof window.QDSeo.resolveSeoMeta === 'function'
        ? window.QDSeo.resolveSeoMeta({ view, sub: (location.pathname.split('/')[2] || location.hash.split('/')[2] || '') }).title.replace(/\s*\|\s*QuikTools$/, '')
        : '');

    const toolbar = document.createElement('div');
    toolbar.className = 'page-toolbar';
    toolbar.innerHTML = buildCrumbs(head, view, page) + '<div class="page-tools"></div>';
    if (actions) toolbar.querySelector('.page-tools').appendChild(actions);

    const surface = document.createElement('div');
    surface.className = 'page-surface';

    while (page.firstChild) surface.appendChild(page.firstChild);

    if (head) head.remove();

    if (lede) {
      const intro = document.createElement('p');
      intro.className = 'page-intro';
      intro.textContent = lede.textContent;
      surface.insertBefore(intro, surface.firstChild);
    }

    if (h1Text && !surface.querySelector('h1')) {
      const srH1 = document.createElement('h1');
      srH1.className = 'sr-only';
      srH1.textContent = h1Text;
      surface.insertBefore(srH1, surface.firstChild);
    }

    surface.insertBefore(toolbar, surface.firstChild);

    const withRail = RAIL_VIEWS.includes(view) && !surface.querySelector(LIST_MARKERS.join(','));
    if (withRail) {
      const body = document.createElement('div');
      body.className = 'page-body';
      const rail = document.createElement('aside');
      rail.className = 'content-ad-rail';
      rail.setAttribute('aria-label', 'Advertisement');
      rail.innerHTML = '<p class="content-ad-label">Advertisement</p><div class="ad-slot content-ad" data-ad-slot="page"></div>';
      body.append(surface, rail);
      page.append(body);
      page.classList.add('has-content-rail');
    } else {
      page.append(surface);
    }

    window.dispatchEvent(new CustomEvent('qd:toolbar', { detail: { toolbar } }));
    if (window.QDAds && typeof window.QDAds.refresh === 'function') window.QDAds.refresh();
  }

  function enhanceAll() {
    const app = document.getElementById('app');
    if (!app) return;
    app.querySelectorAll(':scope > .page').forEach(enhancePage);
  }

  function boot() {
    enhanceAll();
    if (window.MutationObserver) {
      const app = document.getElementById('app');
      if (app) {
        let queued = 0;
        new MutationObserver(() => {
          if (queued) return;
          queued = requestAnimationFrame(() => { queued = 0; enhanceAll(); });
        }).observe(app, { childList: true });
      }
    }
    window.addEventListener('qd:render', enhanceAll);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.QDShell = { enhanceAll };
})();
