/* ============================================================
   QuikTools — Public Documentation Viewer (/docs, /docs/:slug)
   Fetches allowlisted Markdown documents from /api/docs and
   renders them cleanly with zero inline scripts or unsafe HTML.
   ============================================================ */
(function () {
  'use strict';

  const state = {
    docs: [],
    loadedList: false,
    activeSlug: 'guide',
    query: '',
    cache: new Map(),
    loadingSlug: '',
    error: '',
  };

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function safeUrl(raw) {
    const u = String(raw || '').trim();
    if (/^(https?:\/\/|mailto:|\/|#)/i.test(u)) return u;
    return '#';
  }

  function inlineMd(escaped) {
    let s = escaped;
    s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
      const url = safeUrl(href.replace(/&amp;/g, '&'));
      const ext = /^https?:\/\//i.test(url) ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `<a href="${esc(url)}"${ext}>${label}</a>`;
    });
    s = s.replace(/\*\*([^\n*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*([^\n*]+)\*/g, '<em>$1</em>');
    return s;
  }

  function renderMarkdown(md) {
    const src = String(md || '').replace(/\r\n?/g, '\n');
    const codeBlocks = [];
    const tokenized = src.replace(/```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const idx = codeBlocks.length;
      const langLabel = lang ? `<div class="docs-code-lang">${esc(lang)}</div>` : '';
      codeBlocks.push(`<div class="docs-code">${langLabel}<pre><code>${esc(code.replace(/\n$/, ''))}</code></pre></div>`);
      return `\n\u0000DOC_CODE_${idx}\u0000\n`;
    });

    const lines = tokenized.split('\n');
    const out = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) { i += 1; continue; }

      const codeMatch = /^\u0000DOC_CODE_(\d+)\u0000$/.exec(trimmed);
      if (codeMatch) {
        out.push(codeBlocks[Number(codeMatch[1])] || '');
        i += 1;
        continue;
      }

      if (/^---+$|^\*\*\*+$/.test(trimmed)) {
        out.push('<hr />');
        i += 1;
        continue;
      }

      const hMatch = /^(#{1,6})\s+(.+)$/.exec(trimmed);
      if (hMatch) {
        const lvl = hMatch[1].length;
        const text = hMatch[2].replace(/\s+#+$/, '');
        const id = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        out.push(`<h${lvl} id="${esc(id)}">${inlineMd(esc(text))}</h${lvl}>`);
        i += 1;
        continue;
      }

      if (trimmed.startsWith('>')) {
        const quoteLines = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          quoteLines.push(inlineMd(esc(lines[i].trim().replace(/^>\s?/, ''))));
          i += 1;
        }
        out.push(`<blockquote>${quoteLines.join('<br />')}</blockquote>`);
        continue;
      }

      if (trimmed.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
        const splitRow = (row) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => inlineMd(esc(c.trim())));
        const headers = splitRow(trimmed);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim().includes('|') && !lines[i].trim().startsWith('#')) {
          rows.push(splitRow(lines[i]));
          i += 1;
        }
        out.push(
          `<div class="docs-table-wrap"><table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`,
        );
        continue;
      }

      if (/^[-*+]\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          items.push(`<li>${inlineMd(esc(lines[i].trim().replace(/^[-*+]\s+/, '')))}</li>`);
          i += 1;
        }
        out.push(`<ul>${items.join('')}</ul>`);
        continue;
      }

      if (/^\d+\.\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(`<li>${inlineMd(esc(lines[i].trim().replace(/^\d+\.\s+/, '')))}</li>`);
          i += 1;
        }
        out.push(`<ol>${items.join('')}</ol>`);
        continue;
      }

      const para = [];
      while (
        i < lines.length
        && lines[i].trim()
        && !/^(?:#{1,6}\s|[-*+]\s|\d+\.\s|>|---+$|\*\*\*+$|\u0000DOC_CODE_)/.test(lines[i].trim())
      ) {
        para.push(inlineMd(esc(lines[i].trim())));
        i += 1;
      }
      if (para.length) out.push(`<p>${para.join(' ')}</p>`);
      else i += 1;
    }

    return out.join('\n');
  }

  async function ensureList() {
    if (state.loadedList && state.docs.length) return state.docs;
    const res = await fetch('/api/docs', { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Failed to load documentation index (${res.status})`);
    const data = await res.json();
    state.docs = Array.isArray(data.docs) ? data.docs : [];
    state.loadedList = true;
    return state.docs;
  }

  async function ensureDoc(slug) {
    if (state.cache.has(slug)) return state.cache.get(slug);
    const res = await fetch(`/api/docs/${encodeURIComponent(slug)}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(res.status === 404 ? 'Document not found.' : `Failed to load document (${res.status})`);
    const data = await res.json();
    state.cache.set(slug, data);
    return data;
  }

  function groupedDocs() {
    const q = state.query.trim().toLowerCase();
    const list = q
      ? state.docs.filter((d) => `${d.title} ${d.category} ${d.summary} ${d.file}`.toLowerCase().includes(q))
      : state.docs;
    const groups = new Map();
    for (const doc of list) {
      const cat = doc.category || 'Documentation';
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push(doc);
    }
    return groups;
  }

  function renderPage(host) {
    const groups = groupedDocs();
    const activeMeta = state.docs.find((d) => d.slug === state.activeSlug) || state.docs[0] || null;
    const cached = activeMeta ? state.cache.get(activeMeta.slug) : null;

    let sidebarHtml = '';
    if (!state.docs.length && !state.error) {
      sidebarHtml = '<p class="docs-empty">Loading documents…</p>';
    } else if (groups.size === 0) {
      sidebarHtml = '<p class="docs-empty">No matching documents.</p>';
    } else {
      for (const [cat, items] of groups.entries()) {
        sidebarHtml += `<div class="docs-nav-group">
          <p class="docs-nav-cat">${esc(cat)}</p>
          ${items.map((d) => `<a href="/docs/${esc(d.slug)}" data-doc-slug="${esc(d.slug)}" class="docs-nav-link${d.slug === state.activeSlug ? ' is-active' : ''}">
            <span>${esc(d.title)}</span>
          </a>`).join('')}
        </div>`;
      }
    }

    let bodyHtml = '';
    if (state.error) {
      bodyHtml = `<div class="docs-alert is-err"><strong>Unable to load documentation</strong><p>${esc(state.error)}</p></div>`;
    } else if (!cached || state.loadingSlug === state.activeSlug) {
      bodyHtml = '<div class="docs-loading">Loading document…</div>';
    } else {
      document.title = `${cached.title} — Documentation | QuikTools`;
      bodyHtml = `<header class="docs-doc-head">
        <div class="docs-doc-meta">
          <span class="docs-badge">${esc(cached.category)}</span>
          <span class="docs-file">${esc(cached.file)}</span>
        </div>
        ${cached.summary ? `<p class="docs-summary">${esc(cached.summary)}</p>` : ''}
      </header>
      <article class="docs-prose">${renderMarkdown(cached.markdown)}</article>`;
    }

    host.innerHTML = `<section class="docs-page" aria-label="Public Documentation">
      <div class="docs-hero">
        <div>
          <p class="docs-eyebrow">Public Documentation</p>
          <h1>QuikTools Docs</h1>
          <p class="docs-lede">Guides, Local AI &amp; harness architecture, tool authoring, privacy threat model, and reference docs.</p>
        </div>
        <div class="docs-hero-actions">
          <a class="btn mini" href="/local-ai">Open Local AI</a>
          <a class="btn mini primary" href="/tools">All Tools</a>
        </div>
      </div>
      <div class="docs-layout">
        <aside class="docs-nav" aria-label="Documentation index">
          <label class="docs-search-wrap">
            <span class="sr-only">Filter documents</span>
            <input type="search" class="docs-search" placeholder="Filter docs…" value="${esc(state.query)}" data-docs-search />
          </label>
          <nav class="docs-nav-list">${sidebarHtml}</nav>
        </aside>
        <div class="docs-main">${bodyHtml}</div>
      </div>
    </section>`;

    const searchEl = host.querySelector('[data-docs-search]');
    if (searchEl) {
      searchEl.addEventListener('input', (e) => {
        state.query = e.target.value || '';
        const navEl = host.querySelector('.docs-nav-list');
        if (navEl) {
          const g = groupedDocs();
          if (g.size === 0) {
            navEl.innerHTML = '<p class="docs-empty">No matching documents.</p>';
          } else {
            let html = '';
            for (const [cat, items] of g.entries()) {
              html += `<div class="docs-nav-group"><p class="docs-nav-cat">${esc(cat)}</p>${items.map((d) => `<a href="/docs/${esc(d.slug)}" data-doc-slug="${esc(d.slug)}" class="docs-nav-link${d.slug === state.activeSlug ? ' is-active' : ''}"><span>${esc(d.title)}</span></a>`).join('')}</div>`;
            }
            navEl.innerHTML = html;
          }
        }
      });
    }

    host.addEventListener('click', (e) => {
      const link = e.target && e.target.closest ? e.target.closest('[data-doc-slug]') : null;
      if (!link) return;
      e.preventDefault();
      const slug = link.getAttribute('data-doc-slug');
      if (!slug) return;
      if (window.location.hash !== `#/docs/${slug}`) {
        window.location.hash = `#/docs/${slug}`;
      } else {
        void loadAndRender(slug, host);
      }
    });
  }

  async function loadAndRender(slug, host) {
    state.error = '';
    try {
      await ensureList();
      const target = slug && state.docs.some((d) => d.slug === slug)
        ? slug
        : (state.docs[0] ? state.docs[0].slug : 'guide');
      state.activeSlug = target;
      state.loadingSlug = target;
      renderPage(host);
      await ensureDoc(target);
      state.loadingSlug = '';
      renderPage(host);
    } catch (err) {
      state.loadingSlug = '';
      state.error = String((err && err.message) || err || 'Could not load documentation.');
      renderPage(host);
    }
  }

  window.DocsUI = {
    handles(view) { return view === 'docs'; },
    mount(route, host) {
      const slug = route && route.id ? String(route.id).trim().toLowerCase() : 'guide';
      void loadAndRender(slug, host);
    },
  };
}());
