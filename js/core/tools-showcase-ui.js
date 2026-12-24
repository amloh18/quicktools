/* ============================================================
   QuikTools — Landing tools showcase + /tools pages
   Renders the landing section (one code-built UI card and
   feature cards with no background) and full detail pages
   for every public tool.
   ============================================================ */
'use strict';

const ToolsShowcaseUI = (function () {
  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const ic = (name) => (typeof icon === 'function' ? icon(name) : '');
  const catalog = () => (typeof window !== 'undefined' && window.QDToolsCatalog ? window.QDToolsCatalog : null);

  /* ---------------- Code-built UI previews ---------------- */
  function dots() {
    return '<span class="qd-ui-dots" aria-hidden="true"><i></i><i></i><i></i></span>';
  }

  function aiPanel() {
    return `
      <div class="qd-ui-panel qd-ui-chat" aria-hidden="true">
        <div class="qd-ui-chat-top">
          <span class="qd-ui-mark">${ic('sparkle')} Quik Local AI</span>
          <span class="qd-ui-status"><i></i> Offline ready</span>
        </div>
        <div class="qd-ui-prompt"><span class="qd-ui-user">Draft a launch email for our coffee brand.</span></div>
        <div class="qd-ui-reply">
          <span class="qd-ui-ai-badge">${ic('sparkle')} Quik</span>
          <b>Subject: Your next great cup starts here</b>
          <span class="qd-ui-skel"><i></i><i></i><i></i></span>
        </div>
        <div class="qd-ui-chips"><span>Private</span><span>WebGPU + WASM</span><span>0 uploads</span></div>
      </div>`;
  }

  function invoicePanel() {
    return `
      <div class="qd-ui-panel qd-ui-invoice" aria-hidden="true">
        <div class="qd-ui-bar">${dots()}<span class="qd-ui-file">Invoice · QT-2048</span><span class="qd-ui-chip qd-ui-chip-ok">Paid</span></div>
        <div class="qd-ui-inv-rows">
          <span><small>Design sprint</small><b>₹48,000</b></span>
          <span><small>Hosting</small><b>₹4,200</b></span>
          <span><small>GST 18%</small><b>₹9,396</b></span>
        </div>
        <div class="qd-ui-inv-total"><span>Total due</span><b>₹61,596</b></div>
        <div class="qd-ui-chips"><span>47 regions</span><span>GST · VAT</span><span>PDF ready</span></div>
      </div>`;
  }

  function pdfPanel() {
    return `
      <div class="qd-ui-panel qd-ui-pdf" aria-hidden="true">
        <div class="qd-ui-bar">${dots()}<span class="qd-ui-file">proposal.pdf</span><span class="qd-ui-chip">No watermark</span></div>
        <div class="qd-ui-pdf-tools"><span class="on">Edit</span><span>Compress</span><span>Sign</span><span>Redact</span></div>
        <div class="qd-ui-pdf-page">
          <span class="qd-ui-pdf-line w68"></span>
          <span class="qd-ui-pdf-line w86"></span>
          <span class="qd-ui-pdf-sel">Editable text box</span>
          <span class="qd-ui-pdf-line w54"></span>
          <span class="qd-ui-pdf-line w74"></span>
          <span class="qd-ui-pdf-sign"></span>
        </div>
        <div class="qd-ui-chips"><span>Exact KB</span><span>AES-256</span><span>0 uploads</span></div>
      </div>`;
  }

  function genericPanel(tool) {
    return `
      <div class="qd-ui-panel qd-ui-generic" aria-hidden="true">
        <div class="qd-ui-bar">${dots()}<span class="qd-ui-file">${esc(tool.name)}</span><span class="qd-ui-chip">Browser tool</span></div>
        <div class="qd-ui-generic-body">
          <span class="qd-ui-ico">${ic(tool.icon)}</span>
          <div><b>${esc(tool.tagline)}</b><small>${esc(tool.highlights.slice(0, 2).join(' · '))}</small></div>
        </div>
        <div class="qd-ui-generic-rows">
          ${tool.features.slice(0, 3).map((f) => `<span class="qd-ui-line"><i></i><b>${esc(f.title)}</b></span>`).join('')}
        </div>
      </div>`;
  }

  function panelFor(tool) {
    if (tool.slug === 'local-ai') return aiPanel();
    if (tool.slug === 'invoicing') return invoicePanel();
    if (tool.slug === 'pdf-studio') return pdfPanel();
    return genericPanel(tool);
  }

  const UI_THEME = {
    'local-ai': 'ai',
    invoicing: 'invoice',
    'pdf-studio': 'pdf',
  };

  /* ---------------- Landing showcase ---------------- */
  function uiCardHtml(tool) {
    const theme = UI_THEME[tool.slug] || 'generic';
    return `
      <a class="qd-tools-ui qd-tools-ui-${theme}" href="#/tools/${esc(tool.slug)}" aria-label="${esc(tool.name)} — ${esc(tool.tagline)} Open full details">
        <div class="qd-tools-ui-head">
          <span class="qd-tools-ui-kicker">${esc(tool.kicker)}</span>
          <h3>${esc(tool.name)}</h3>
          <p>${esc(tool.tagline)}</p>
        </div>
        ${panelFor(tool)}
        <div class="qd-tools-ui-foot">
          <span>${ic('sparkle')} Live UI preview</span>
          <span class="qd-tools-ui-go">Open details ${ic('arrowRight')}</span>
        </div>
      </a>`;
  }

  function featureCardHtml(tool) {
    return `
      <a class="qd-tool-feature" href="#/tools/${esc(tool.slug)}">
        <span class="qd-tool-feature-kicker">${esc(tool.kicker)}</span>
        <h3>${esc(tool.name)}</h3>
        <p>${esc(tool.tagline)}</p>
        <span class="qd-tool-feature-meta">${esc(tool.highlights.slice(0, 2).join(' · '))}</span>
        <span class="qd-tool-feature-go">Full details ${ic('arrowRight')}</span>
      </a>`;
  }

  function slideHtml(group, tools, idx) {
    const features = group.features.map((slug) => tools[slug]).filter(Boolean);
    return `
      <div class="qd-tools-slide" data-slide-idx="${idx}" style="--slide-idx:${idx}">
        <div class="qd-snap-inner qd-tools-inner">
          <div class="qd-tools-head">
            <div>
              <span class="qd-land-kicker">${esc(group.kicker)}</span>
              <h2>
                <span class="qd-mask-line"><span style="--stagger:0">${esc(group.title[0])}</span></span>
                <span class="qd-mask-line"><span style="--stagger:1">${esc(group.title[1])}</span></span>
              </h2>
              <p class="qd-tools-intro">${esc(group.intro)}</p>
            </div>
          </div>
          <div class="qd-tools-row">
            ${uiCardHtml(tools[group.ui])}
            <div class="qd-tools-features">
              ${features.map(featureCardHtml).join('')}
            </div>
          </div>
        </div>
      </div>`;
  }

  function landingSectionsHtml() {
    const C = catalog();
    if (!C) return '';
    const tools = C.bySlug;
    const groups = C.groups.filter((g) => tools[g.ui]);
    if (!groups.length) return '';

    const stopsHtml = groups.map((_g, i) => `<div class="qd-tools-stop" data-snap-idx="${i + 1}" aria-hidden="true"></div>`).join('');
    const slidesHtml = groups.map((g, i) => slideHtml(g, tools, i)).join('');

    return `
      <section class="qd-snap-sec qd-tools-sec qd-tools-frozen" data-sec-idx="1" id="qdToolsFrozenSec" style="--tools-count:${groups.length};--tools-p:0">
        <div class="qd-tools-stops" aria-hidden="true">${stopsHtml}</div>
        <div class="qd-tools-sticky">
          <div class="qd-tools-stage-track">${slidesHtml}</div>
        </div>
      </section>`;
  }

  /* ---------------- /tools/<slug> detail page ---------------- */
  function detailHtml(tool) {
    const C = catalog();
    if (!C) return '';
    const theme = UI_THEME[tool.slug] || 'generic';
    const related = (tool.related || []).map((slug) => C.bySlug[slug]).filter(Boolean);
    const loggedIn = typeof document !== 'undefined' && document.body && document.body.dataset.cloud === 'user';
    const crumbs = JSON.stringify([['#/tools', 'All tools'], ['', tool.name]]);
    return `
    <header class="tp-pub-nav" aria-label="Landing navigation">
      <div class="tp-pub-nav-inner">
        <a class="brand qd-land-brand-link tp-pub-brand" href="#/" aria-label="QuikTools home">
          <img class="mark" src="/assets/logo.png?v=20261219w" alt="" width="34" height="34" aria-hidden="true" />
          <span class="brand-text"><strong>Quik<span>Tools</span></strong></span>
        </a>
        <div class="tp-pub-nav-actions">
          <a class="btn ghost mini" href="#/" data-tp-all-tools>All tools</a>
          <a class="btn ghost mini" href="${esc(tool.route)}">Open studio</a>
          <a class="btn primary qd-land-login" href="${loggedIn ? '#/documents' : '#/login'}">${loggedIn ? 'My documents' : 'Log in'}</a>
        </div>
      </div>
    </header>
    <div class="page wide tp-page" data-crumbs='${esc(crumbs)}'>
      <header class="page-head">
        <div>
          <p class="kicker">Tools · ${esc(tool.kicker)}</p>
          <h1>${esc(tool.fullName)}</h1>
          <p class="lede">${esc(tool.tagline)}</p>
        </div>
        <div class="page-actions">
          <a class="btn primary" href="${esc(tool.route)}">${ic('bolt')} Open ${esc(tool.name)}</a>
          <a class="btn ghost" href="#/tools">All tools</a>
        </div>
      </header>

      <section class="tp-hero">
        <div class="tp-hero-copy">
          <span class="tp-pill">${ic(tool.icon)} Free · Browser-based · No uploads</span>
          <h2>${esc(tool.tagline)}</h2>
          <p>${esc(tool.summary)}</p>
          <ul class="tp-highlights">${tool.highlights.map((h) => `<li>${ic('check')}${esc(h)}</li>`).join('')}</ul>
          <div class="tp-hero-actions">
            <a class="btn primary" href="${esc(tool.route)}">Open ${esc(tool.name)}</a>
            <a class="btn ghost" href="#/tools">See all tools</a>
          </div>
        </div>
        <div class="tp-hero-art tp-art-${theme}">${panelFor(tool)}</div>
      </section>

      <div class="tp-two-col">
        <section class="tp-card">
          <div class="tp-card-head"><span class="tp-card-kicker">Features</span><h2>What ${esc(tool.name)} does</h2></div>
          <div class="tp-feature-grid">
            ${tool.features.map((f, i) => `<article class="tp-feature"><span class="tp-feature-num">0${i + 1}</span><h3>${esc(f.title)}</h3><p>${esc(f.desc)}</p></article>`).join('')}
          </div>
        </section>
        <div class="tp-side-stack">
          <section class="tp-card">
            <div class="tp-card-head"><span class="tp-card-kicker">Included</span><h2>Inside ${esc(tool.name)}</h2></div>
            <div class="tp-chips">
              ${tool.included.map((item) => (item.href ? `<a class="tp-chip" href="${esc(item.href)}">${ic('arrowRight')}${esc(item.label)}</a>` : `<span class="tp-chip">${esc(item.label)}</span>`)).join('')}
            </div>
          </section>
          <section class="tp-card">
            <div class="tp-card-head"><span class="tp-card-kicker">Best for</span><h2>Who it helps</h2></div>
            <ul class="tp-best">${tool.bestFor.map((b) => `<li>${ic('check')}${esc(b)}</li>`).join('')}</ul>
          </section>
        </div>
      </div>

      <section class="tp-card tp-steps-card">
        <div class="tp-card-head"><span class="tp-card-kicker">How it works</span><h2>Four simple steps</h2></div>
        <ol class="tp-steps">
          ${tool.steps.map((s, i) => `<li><span class="tp-step-num">${i + 1}</span><div><b>${esc(s.title)}</b><p>${esc(s.desc)}</p></div></li>`).join('')}
        </ol>
      </section>

      <div class="tp-two-col tp-faq-col">
        <section class="tp-card">
          <div class="tp-card-head"><span class="tp-card-kicker">Questions</span><h2>Common questions</h2></div>
          <div class="tp-faqs">
            ${tool.faqs.map((f, i) => `<details class="tp-faq"${i === 0 ? ' open' : ''}><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}
          </div>
        </section>
        <section class="tp-card tp-privacy-card">
          <span class="tp-privacy-ico">${ic('shield')}</span>
          <h2>Private by design</h2>
          <p>${esc(tool.name)} runs in your browser. Your files, text, and settings stay on your device unless you choose to save them to an account or share them with a link.</p>
          <ul class="tp-best">
            <li>${ic('check')}No file uploads to a server</li>
            <li>${ic('check')}Works as a guest with no login</li>
            <li>${ic('check')}Optional account only for syncing</li>
          </ul>
        </section>
      </div>

      ${related.length ? `
      <section class="tp-related">
        <div class="tp-card-head"><span class="tp-card-kicker">Related tools</span><h2>More from QuikTools</h2></div>
        <div class="tp-related-grid">
          ${related.map((r) => `<a class="tp-related-card" href="#/tools/${esc(r.slug)}"><span class="tp-related-ico">${ic(r.icon)}</span><div><b>${esc(r.name)}</b><small>${esc(r.tagline)}</small></div><span class="tp-related-go">${ic('arrowRight')}</span></a>`).join('')}
        </div>
      </section>` : ''}

      <div class="tp-bottom-cta">
        <div><h2>Try ${esc(tool.name)} now</h2><p>Open the tool and start in this browser tab. No install and no upload.</p></div>
        <a class="btn primary" href="${esc(tool.route)}">Open ${esc(tool.name)}</a>
      </div>
    </div>`;
  }

  function handles(view) {
    return view === 'tools';
  }

  function mount(route, app) {
    const C = catalog();
    if (!C || !app) return;
    const slug = route && route.sub ? String(route.sub) : '';
    const tool = slug ? C.bySlug[slug] : null;
    if (!tool) {
      if (typeof window !== 'undefined') window.__qdJumpLandingTools = true;
      location.replace('#/');
      return;
    }
    app.innerHTML = detailHtml(tool);
    app.querySelectorAll('[data-tp-all-tools], a[href="#/tools"]').forEach((lnk) => {
      lnk.addEventListener('click', () => {
        if (typeof window !== 'undefined') window.__qdJumpLandingTools = true;
      });
    });
    window.scrollTo(0, 0);
  }

  return { handles, mount, landingSectionsHtml };
})();

if (typeof window !== 'undefined') window.ToolsShowcaseUI = ToolsShowcaseUI;
