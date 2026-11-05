/* ============================================================
   QuickDoc tools — guided document sets
   Pick a service (immigration, travel…), choose the set,
   tick the documents you need, then edit them one by one.
   ============================================================ */
'use strict';

(function () {
  const services = () => (Array.isArray(window.QD_GUIDES) ? window.QD_GUIDES : []);
  const serviceById = (id) => services().find((s) => s.id === id) || null;
  const journeyById = (service, id) => (service ? (service.journeys || []).find((j) => j.id === id) : null) || null;
  const packById = (id) => (ws.packs || []).find((p) => p.id === id) || null;

  const docsOf = (pack) => (pack && Array.isArray(pack.docIds) ? pack.docIds : [])
    .map((id) => ws.docs.find((d) => d.id === id))
    .filter(Boolean);
  const seedForms = () => (window.QD_OFFICIAL_FORMS && typeof window.QD_OFFICIAL_FORMS === 'object') ? window.QD_OFFICIAL_FORMS : {};
  const seedSetForms = () => (window.QD_SET_FORMS && typeof window.QD_SET_FORMS === 'object') ? window.QD_SET_FORMS : {};
  const liveForms = () => (Array.isArray(window.QD_LIVE_FORMS) ? window.QD_LIVE_FORMS : []);
  const httpsUrl = (value) => (/^https:\/\//i.test(String(value || '')) ? String(value) : '');

  function normalizeForm(form) {
    if (!form || !form.id) return null;
    const links = (Array.isArray(form.links) ? form.links : [])
      .filter((l) => l && httpsUrl(l.url))
      .map((l) => ({ label: String(l.label || 'Official site'), url: httpsUrl(l.url) }));
    const url = httpsUrl(form.url) || (links[0] && links[0].url) || '';
    if (!url) return null;
    return {
      id: String(form.id),
      label: String(form.label || 'Official form'),
      authority: String(form.authority || 'Official source'),
      url,
      notes: String(form.notes || ''),
      category: form.category || 'application',
      links: links.length ? links : [{ label: 'Official site', url }],
    };
  }

  function formById(id) {
    const live = liveForms().find((f) => f && f.id === id);
    const found = normalizeForm(live) || normalizeForm({ ...(seedForms()[id] || {}), id });
    return found;
  }

  /* Official forms come from the VPS catalogue when it answers, and
     from the bundled registry on a plane or a first visit. */
  function journeyForms(service, journey) {
    if (!service || !journey) return [];
    const live = liveForms()
      .filter((f) => f && f.serviceId === service.id && f.setId === journey.id)
      .sort((a, b) => (+a.position || 0) - (+b.position || 0))
      .map(normalizeForm)
      .filter(Boolean);
    if (live.length) return live;
    return (seedSetForms()[service.id + '/' + journey.id] || []).map(formById).filter(Boolean);
  }

  const formsOf = (pack) => (Array.isArray(pack && pack.forms) ? pack.forms : [])
    .map((stored) => {
      const current = formById(stored.id) || normalizeForm(stored);
      return current ? { ...current, done: Boolean(stored.done) } : null;
    })
    .filter(Boolean);

  const progress = (pack) => {
    const docs = docsOf(pack);
    const forms = formsOf(pack);
    const total = docs.length + forms.length;
    const done = docs.filter((d) => d.packDone).length + forms.filter((f) => f.done).length;
    return {
      total,
      done: Math.min(done, total),
      docs: docs.length,
      forms: forms.length,
      pct: total ? Math.round((done / total) * 100) : 0,
    };
  };
  const sortedPacks = () => (ws.packs || []).slice()
    .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));

  const journeyDocs = (journey) => (journey && Array.isArray(journey.docs) ? journey.docs : [])
    .filter((entry) => entry && DOC_TYPES[entry[0]]);

  /* a small stage of themed props behind each set, so every checklist
     has its own bit of Pip animation without changing the layout */
  const SET_ART = {
    'student-visa': { art: 'study', icons: ['cap', 'docs', 'sparkle'], say: 'Study file, one page at a time.' },
    'work-visa': { art: 'work', icons: ['briefcase', 'brand', 'check'], say: 'The work file is in order.' },
    'business-visa': { art: 'travel', icons: ['plane', 'mail', 'briefcase'], say: 'Boarding papers, ready.' },
    'family-visa': { art: 'family', icons: ['heart', 'people', 'home'], say: 'Everyone’s papers, together.' },
    pr: { art: 'home', icons: ['home', 'globe', 'award'], say: 'Making a new place home.' },
    extensions: { art: 'time', icons: ['clock', 'swap', 'check'], say: 'A little more time, filed.' },
    passport: { art: 'travel', icons: ['passport', 'stamp', 'plane'], say: 'Fresh pages, stamps ready.' },
    leisure: { art: 'travel', icons: ['plane', 'sun', 'image'], say: 'Holiday file, almost packed.' },
    'family-visit': { art: 'family', icons: ['heart', 'home', 'mail'], say: 'A visit worth the paperwork.' },
    'first-week': { art: 'relocate', icons: ['suitcase', 'home', 'sparkle'], say: 'The first week, sorted.' },
    'minor-travel': { art: 'family', icons: ['plane', 'heart', 'people'], say: 'Safe travels, all signed.' },
    relocation: { art: 'relocate', icons: ['suitcase', 'globe', 'home'], say: 'Boxes, keys and papers.' },
  };
  const CUSTOM_ART = { art: 'custom', icons: ['sparkle', 'docs', 'star'], say: 'Your set, your way.' };

  function setArt(id) {
    const art = SET_ART[id] || CUSTOM_ART;
    return `
      <div class="set-art" data-art="${esc(art.art)}" aria-hidden="true">
        <span class="sa-halo"></span>
        ${art.icons.map((name, i) => `<span class="sa-prop sa-prop-${i + 1}">${icon(name)}</span>`).join('')}
        <span class="sa-pip">${mascotSvg('pet-art', art.say)}</span>
      </div>`;
  }

  function guideHome() {
    const active = services().filter((s) => !s.soon && (s.journeys || []).length);
    const soon = services().filter((s) => s.soon);
    const packs = sortedPacks();
    return `
    <div class="page guide-page">
      <header class="guide-hero">
        <div class="guide-hero-pet">${mascotSvg('', "Tell me what we're making and I'll build the set.")}</div>
        <div class="guide-hero-copy">
          <p class="kicker">Guided setup</p>
          <h1>Start with a set,<br />not the template.</h1>
          <p class="lede">Pick what you are doing — a student visa, a first week abroad, a family visit. Pip lists the documents that set usually needs, you tick what applies, and every item opens in the editor in order.</p>
          <div class="guide-hero-points">
            <span><i>1</i> Choose a service</span>
            <span><i>2</i> Choose the set</span>
            <span><i>3</i> Tick the documents</span>
            <span><i>4</i> Edit them one by one</span>
          </div>
        </div>
      </header>

      <a class="guide-custom-banner" href="#/guide/custom">
        <span class="gcb-icon">${icon('sparkle')}</span>
        <span class="gcb-copy">
          <b>Build your own set</b>
          <small>Pick any documents from the library, in any mix, and name the set yourself.</small>
        </span>
        <span class="guide-banner-cta">Start building →</span>
      </a>

      ${packs.length ? `
      <section class="guide-block">
        <div class="guide-block-head">
          <div><h2>Continue a set</h2><p>Pip keeps your place, so you can stop and come back.</p></div>
          <span class="guide-count">${packs.length} set${packs.length === 1 ? '' : 's'}</span>
        </div>
        <div class="guide-pack-list">
          ${packs.slice(0, 4).map(packRow).join('')}
        </div>
      </section>` : ''}

      <section class="guide-block">
        <div class="guide-block-head">
          <div><h2>What are you making?</h2><p>Immigration and travel are ready. Tax, work and HR sets are next.</p></div>
        </div>
        <div class="guide-svc-grid">
          ${active.map((s) => guideServiceCard(s)).join('')}
          ${soon.map((s) => `
            <article class="guide-svc is-soon">
              <span class="guide-svc-icon">${icon(s.icon || 'grid')}</span>
              <div class="guide-svc-copy">
                <h3>${esc(s.label)}</h3>
                <p>${esc(s.note || 'A guided set for this service is coming next.')}</p>
                <span class="guide-soon-pill">Coming next</span>
              </div>
            </article>`).join('')}
        </div>
      </section>

      ${!packs.length ? `<section class="guide-block guide-empty">${mascotScene({
        compact: true,
        center: true,
        title: 'No sets yet',
        copy: 'Choose a service above and Pip will put the checklist together, or build a set from the library yourself. Your edits autosave as you go.',
        actions: '<a class="btn mini" href="#/services">Browse every template</a>',
      })}</section>` : ''}
    </div>`;
  }

  function guideServiceCard(service) {
    const journeys = service.journeys || [];
    const total = new Set(journeys.flatMap((j) => journeyDocs(j).map(([type]) => type))).size;
    return `
      <a class="guide-svc" href="#/guide/${esc(service.id)}">
        <span class="guide-svc-icon">${icon(service.icon || 'docs')}</span>
        <div class="guide-svc-copy">
          <h3>${esc(service.label)}</h3>
          <p>${esc(service.note || '')}</p>
          <span class="guide-svc-meta">${journeys.length} set${journeys.length === 1 ? '' : 's'} · ${total} documents</span>
        </div>
        <span class="guide-svc-arrow">→</span>
      </a>`;
  }

  function packRow(pack) {
    const p = progress(pack);
    const service = serviceById(pack.service);
    const j = journeyById(service, pack.journey);
    const scope = j ? j.label : 'Custom set';
    return `
      <a class="guide-pack-row" href="#/set/${esc(pack.id)}">
        <span class="gpr-ring" style="--pct:${p.pct}"><b>${p.done}/${p.total}</b></span>
        <span class="gpr-copy">
          <b>${esc(pack.label || 'Document set')}</b>
          <small>${service ? esc(service.label) + ' · ' : ''}${esc(scope)} · ${esc(personLabel(pack.personId))}</small>
          <span class="gpr-bar"><i style="width:${p.pct}%"></i></span>
        </span>
        <span class="gpr-go">${p.done === p.total ? 'Open' : 'Resume'} →</span>
      </a>`;
  }

  function serviceView(service) {
    if (!service) return missingView('service');
    const journeys = service.journeys || [];
    return `
    <div class="page guide-page">
      ${guideCrumbs([['#/guide', 'Guided setup'], [null, service.label]])}
      <header class="guide-head">
        <span class="guide-head-icon">${icon(service.icon || 'docs')}</span>
        <div>
          <p class="kicker">${esc(service.label)}</p>
          <h1>Which set is it?</h1>
          <p class="lede">${esc(service.note || '')} Pick the closest match — you can add or remove documents on the next step, or build a set of your own.</p>
        </div>
      </header>
      <div class="guide-journey-grid">
        ${journeys.map((j) => {
          const docs = journeyDocs(j);
          return `<a class="guide-journey" href="#/guide/${esc(service.id)}/${esc(j.id)}">
            <span class="gj-count">${docs.length}<small>docs</small></span>
            <span class="gj-copy">
              <b>${esc(j.label)}</b>
              <p>${esc(j.note || '')}</p>
              <span class="gj-hint">${docs.slice(0, 4).map(([t]) => esc(typeDef(t).label)).join(' · ')}${docs.length > 4 ? ' …' : ''}</span>
            </span>
            <span class="guide-svc-arrow">→</span>
          </a>`;
        }).join('') || `<div class="guide-empty">${mascotScene({ compact: true, title: 'Sets are on the way', copy: 'This service is being written. Try immigration or travel for now.' })}</div>`}
        <a class="guide-journey is-custom" href="#/guide/custom">
          <span class="gj-count gj-count-icon">${icon('sparkle')}</span>
          <span class="gj-copy">
            <b>Build your own set</b>
            <p>Skip the checklist and pick any documents from the library.</p>
            <span class="gj-hint">Name it, tick what you need, edit in order</span>
          </span>
          <span class="guide-svc-arrow">→</span>
        </a>
      </div>
    </div>`;
  }

  function journeyView(service, journey) {
    if (!service || !journey) return missingView('journey');
    const docs = journeyDocs(journey);
    const forms = journeyForms(service, journey);
    const totalItems = docs.length + forms.length;
    const person = ws.team[0] || { id: '', name: '' };
    const savedFor = (type) => ws.docs.filter((d) => d.type === type && d.employeeId === person.id).length;
    return `
    <div class="page guide-page">
      ${setArt(journey.id)}
      ${guideCrumbs([['#/guide', 'Guided setup'], ['#/guide/' + service.id, service.label], [null, journey.label]])}
      <header class="guide-head">
        <span class="guide-head-icon">${icon(service.icon || 'docs')}</span>
        <div>
          <p class="kicker">${esc(service.label)} · ${esc(journey.label)}</p>
          <h1>Pick the documents you need.</h1>
          <p class="lede">${esc(journey.note || '')} Everything is ticked by default — untick what does not apply. Pip will put the rest into one set.</p>
        </div>
      </header>

      <div class="guide-check-layout">
        <section class="guide-check-card">
          <div class="guide-check-head">
            <label class="check"><input type="checkbox" data-guide-all checked /> <span>Select all ${totalItems}</span></label>
            <span class="guide-check-count" data-guide-count>${totalItems} of ${totalItems} selected</span>
          </div>
          <div class="guide-check-list">
            ${docs.map(([type, note]) => {
              const def = typeDef(type);
              const saved = savedFor(type);
              return `<label class="guide-check-row">
                <input type="checkbox" data-guide-doc value="${esc(type)}" checked />
                <span class="gc-ico">${typeIcon(type)}</span>
                <span class="gc-copy">
                  <b>${esc(def.label)}</b>
                  <small>${esc(note || def.desc || '')}</small>
                </span>
                ${saved ? `<span class="gc-saved">${saved} saved</span>` : ''}
              </label>`;
            }).join('')}
            ${forms.length ? `
              <div class="guide-form-head">
                <span>${icon('globe')} Official forms &amp; portals</span>
                <small>${forms.length} item${forms.length === 1 ? '' : 's'} you file on a government site</small>
              </div>
              ${forms.map((form) => `<div class="guide-check-row guide-form-row">
                <input type="checkbox" id="gf-${esc(form.id)}" data-guide-form value="${esc(form.id)}" checked />
                <label class="gc-ico" for="gf-${esc(form.id)}">${icon('globe')}</label>
                <label class="gc-copy" for="gf-${esc(form.id)}">
                  <b>${esc(form.label)}</b>
                  <small>${esc(form.authority)}${form.notes ? ' — ' + esc(form.notes) : ''}</small>
                </label>
                <a class="gc-link" href="${esc(form.url)}" target="_blank" rel="noopener noreferrer">Official site ↗</a>
              </div>`).join('')}
            ` : ''}
          </div>
        </section>

        <aside class="guide-setup-card">
          <div class="guide-setup-pet">${mascotSvg('', "I'll keep the set in order.")}</div>
          <h2>Name your set</h2>
          <p>Documents open one after another in this order. You can come back any time.</p>
          <label class="field"><span>Set name</span>
            <input type="text" data-guide-name value="${esc(journey.label + ' · ' + (person.name || 'Set'))}" />
          </label>
          <label class="field"><span>Who is it for?</span>
            <select data-guide-person>
              ${ws.team.map((p) => `<option value="${p.id}">${esc(p.name || 'Unnamed')}</option>`).join('')}
            </select>
          </label>
          <div class="guide-summary">
            <span><b data-guide-total>${totalItems}</b> selected</span>
            <span>${docs.length} template${docs.length === 1 ? '' : 's'}${forms.length ? ` · ${forms.length} official` : ''}</span>
          </div>
          <button class="btn primary block-btn" type="button" data-action="guide-create" data-service="${esc(service.id)}" data-journey="${esc(journey.id)}">Create set →</button>
          <a class="guide-skip-link" href="#/guide/custom">Or build a custom set →</a>
        </aside>
      </div>
    </div>`;
  }

  function customSetView() {
    const person = ws.team[0] || { id: '', name: '' };
    const order = typeof TYPE_ORDER !== 'undefined' ? TYPE_ORDER : Object.keys(DOC_TYPES);
    const groupList = typeof GROUPS !== 'undefined' ? GROUPS : [];
    const types = order.filter((type) => DOC_TYPES[type]);
    const groups = groupList.map((g) => ({
      id: g.id,
      label: g.label,
      types: types.filter((type) => DOC_TYPES[type].group === g.id),
    })).filter((g) => g.types.length);
    const seen = new Set(groups.map((g) => g.id));
    const rest = types.filter((type) => !seen.has(DOC_TYPES[type].group));
    if (rest.length) groups.push({ id: 'more', label: 'More templates', types: rest });
    const savedFor = (type) => ws.docs.filter((d) => d.type === type && d.employeeId === person.id).length;

    return `
    <div class="page guide-page">
      ${guideCrumbs([['#/guide', 'Guided setup'], [null, 'Build your own set']])}
      <header class="guide-head">
        <span class="guide-head-icon">${icon('sparkle')}</span>
        <div>
          <p class="kicker">Custom set</p>
          <h1>Build a set your way.</h1>
          <p class="lede">Mix documents from any service, name the set, and they open in the editor in this order. ${types.length} templates available.</p>
        </div>
      </header>

      <div class="guide-check-layout">
        <section class="guide-check-card guide-custom-card">
          <div class="guide-check-head">
            <label class="check"><input type="checkbox" data-guide-all /> <span>Select all</span></label>
            <label class="guide-custom-search">
              ${icon('search')}
              <input type="search" data-guide-search placeholder="Search templates…" aria-label="Search templates" />
            </label>
            <span class="guide-check-count" data-guide-count>0 of ${types.length} selected</span>
          </div>
          <div class="guide-check-list guide-custom-list">
            ${groups.map((g) => `
              <details class="guide-custom-group" data-custom-group${g.id === 'immigration' ? ' open' : ''}>
                <summary><span>${esc(g.label)}</span><small>${g.types.length}</small></summary>
                ${g.types.map((type) => {
                  const def = typeDef(type);
                  const saved = savedFor(type);
                  const search = [def.label, type, def.desc || '', g.label].join(' ').toLowerCase();
                  return `<label class="guide-check-row" data-custom-row data-search="${esc(search)}">
                    <input type="checkbox" data-guide-doc value="${esc(type)}" />
                    <span class="gc-ico">${typeIcon(type)}</span>
                    <span class="gc-copy">
                      <b>${esc(def.label)}</b>
                      <small>${esc(def.desc || '')}</small>
                    </span>
                    ${saved ? `<span class="gc-saved">${saved} saved</span>` : ''}
                  </label>`;
                }).join('')}
              </details>`).join('')}
          </div>
        </section>

        <aside class="guide-setup-card">
          <div class="guide-setup-pet">${mascotSvg('', "Name it and I'll keep the order.")}</div>
          <h2>Name your set</h2>
          <p>Documents open one after another in this order. You can come back any time.</p>
          <label class="field"><span>Set name</span>
            <input type="text" data-guide-name placeholder="e.g. Relocation to Singapore" />
          </label>
          <label class="field"><span>Who is it for?</span>
            <select data-guide-person>
              ${ws.team.map((p) => `<option value="${p.id}">${esc(p.name || 'Unnamed')}</option>`).join('')}
            </select>
          </label>
          <div class="guide-summary">
            <span><b data-guide-total>0</b> selected</span>
            <span>${types.length} templates available</span>
          </div>
          <button class="btn primary block-btn" type="button" data-action="guide-create" data-service="custom" data-journey="custom">Create set →</button>
          <a class="guide-skip-link" href="#/services">Browse every template</a>
        </aside>
      </div>
    </div>`;
  }

  function packView(id) {
    const pack = packById(id);
    if (!pack) return missingView('pack');
    const docs = docsOf(pack).slice().sort((a, b) => (+a.packOrder || 0) - (+b.packOrder || 0));
    const forms = formsOf(pack);
    const p = progress(pack);
    const service = serviceById(pack.service);
    const journey = journeyById(service, pack.journey);
    const custom = !journey;
    const next = docs.find((d) => !d.packDone);
    const nextForm = forms.find((f) => !f.done);
    const complete = p.total > 0 && p.done === p.total;
    const crumbs = custom
      ? [['#/guide', 'Guided setup'], ['#/guide/custom', 'Custom set'], [null, pack.label || 'Set']]
      : [['#/guide', 'Guided setup'], ['#/guide/' + service.id, service.label], [null, pack.label || 'Set']];
    const backLink = custom
      ? ['#/guide/custom', 'Build another set →']
      : ['#/guide/' + (service ? service.id : '') + '/' + (journey ? journey.id : ''), 'Use this checklist again →'];
    return `
    <div class="page guide-page pack-page">
      ${setArt(custom ? 'custom' : journey.id)}
      ${guideCrumbs(crumbs)}
      <header class="guide-head pack-head">
        <div>
          <p class="kicker">${custom ? 'Custom set' : esc(service.label) + (journey ? ' · ' + esc(journey.label) : '')}</p>
          <h1>${esc(pack.label || 'Document set')}</h1>
          <p class="lede">${p.total} item${p.total === 1 ? '' : 's'} for ${esc(personLabel(pack.personId))}: ${docs.length} template${docs.length === 1 ? '' : 's'} here${forms.length ? ` and ${forms.length} official form link${forms.length === 1 ? '' : 's'}` : ''}. Edit the documents in order, mark each item done, and the set closes itself at the end.</p>
        </div>
        <div class="pack-actions">
          ${next ? `<a class="btn primary" href="#/doc/${esc(next.id)}">${p.done ? 'Continue with' : 'Edit'} ${esc(typeDef(next.type).label)} →</a>` : (nextForm ? `<a class="btn primary" href="${esc(nextForm.url)}" target="_blank" rel="noopener noreferrer">${p.done ? 'Continue with' : 'Open'} ${esc(nextForm.label)} ↗</a>` : '')}
          ${docs.length ? `<button class="btn" type="button" data-action="pack-print" data-id="${esc(pack.id)}">Print all</button>
          <button class="btn" type="button" data-action="pack-zip" data-id="${esc(pack.id)}">Download ZIP</button>` : ''}
          <button class="btn danger" type="button" data-action="pack-delete" data-id="${esc(pack.id)}">Delete set</button>
        </div>
      </header>

      <section class="pack-progress-card ${complete ? 'is-complete' : ''}">
        <div class="pack-progress-copy">
          <div class="pack-progress-pet">${mascotSvg('', complete ? 'All done. Beautifully filed.' : 'One at a time — I have the list.')}</div>
          <div>
            <b>${p.done} of ${p.total} done</b>
            <small>${complete ? (docs.length ? 'Every item is marked done. Print the set or download the ZIP.' : 'Every official item is marked done.') : `${p.total - p.done} left · last saved ${esc(fmtDate((pack.updatedAt || '').slice(0, 10), 'short'))}`}</small>
          </div>
        </div>
        <div class="pack-progress-track"><i style="width:${p.pct}%"></i></div>
      </section>

      <section class="pack-list">
        ${docs.map((d, i) => `
          <article class="pack-row ${d.packDone ? 'is-done' : ''}">
            <span class="pack-no">${pad(i + 1, 2)}</span>
            <span class="pack-ico">${typeIcon(d.type)}</span>
            <a class="pack-copy" href="#/doc/${esc(d.id)}">
              <b>${esc(docTypeTitle(d))}</b>
              <small>${esc(typeDef(d.type).label)}${d.refNo ? ' · ' + esc(d.refNo) : ''} · ${esc(personLabel(d.employeeId))}</small>
            </a>
            <span class="pack-status ${d.packDone ? 'done' : 'open'}">${d.packDone ? 'Done' : 'Ready'}</span>
            <span class="pack-btns">
              <button class="btn mini ${d.packDone ? 'ghost' : ''}" type="button" data-action="pack-toggle" data-id="${esc(d.id)}">${d.packDone ? 'Reopen' : 'Mark done'}</button>
              <a class="btn mini ghost" href="#/doc/${esc(d.id)}">Edit →</a>
            </span>
          </article>`).join('')}
        ${forms.map((f, i) => `
          <article class="pack-row pack-row-form ${f.done ? 'is-done' : ''}">
            <span class="pack-no">${pad(docs.length + i + 1, 2)}</span>
            <span class="pack-ico is-official">${icon('globe')}</span>
            <a class="pack-copy" href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">
              <b>${esc(f.label)}</b>
              <small>Official · ${esc(f.authority)}</small>
            </a>
            <span class="pack-status ${f.done ? 'done' : 'external'}">${f.done ? 'Done' : 'Official'}</span>
            <span class="pack-btns">
              <button class="btn mini ${f.done ? 'ghost' : ''}" type="button" data-action="pack-form-toggle" data-pack="${esc(pack.id)}" data-form="${esc(f.id)}">${f.done ? 'Reopen' : 'Mark done'}</button>
              <a class="btn mini ghost" href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">Open ↗</a>
            </span>
          </article>`).join('')}
        ${!p.total ? `<div class="guide-empty">${mascotScene({ compact: true, title: 'This set is empty', copy: 'The documents were removed individually. Start a fresh set and they come back in order.' })}</div>` : ''}
      </section>

      ${forms.length ? `<p class="pack-form-note">${icon('globe')} Official forms open on the authority’s own site. QuickDoc links to them and tracks them in the set — it never asks for or stores your government login.</p>` : ''}

      <footer class="pack-foot">
        <a class="guide-skip-link" href="${esc(backLink[0])}">${backLink[1]}</a>
      </footer>
    </div>`;
  }

  function guideCrumbs(items) {
    return `<nav class="guide-crumbs" aria-label="Breadcrumb">${items.map(([href, label], i) => {
      const node = href ? `<a href="${esc(href)}">${esc(label)}</a>` : `<span>${esc(label)}</span>`;
      return (i ? '<i>/</i>' : '') + node;
    }).join('')}</nav>`;
  }

  function missingView(kind) {
    return `<div class="page guide-page">${mascotScene({
      center: true,
      title: kind === 'pack' ? 'That set is gone' : 'That set is not here',
      copy: 'It may have been deleted or renamed. Pip can start a fresh one.',
      actions: '<a class="btn mini" href="#/guide">Back to guided setup</a>',
    })}</div>`;
  }

  /* ---------------- set bar inside the editor ---------------- */
  function packBar(doc) {
    const pack = doc && doc.packId ? packById(doc.packId) : null;
    if (!pack) return '';
    const docs = docsOf(pack).slice().sort((a, b) => (+a.packOrder || 0) - (+b.packOrder || 0));
    const idx = docs.findIndex((d) => d.id === doc.id);
    const p = progress(pack);
    const last = idx === docs.length - 1;
    return `
    <div class="pack-bar ${doc.packDone ? 'is-done' : ''}">
      <a class="pb-back" href="#/set/${esc(pack.id)}" title="Back to the set">← <span>${esc(pack.label || 'Set')}</span></a>
      <span class="pb-pos">${idx + 1} of ${docs.length}</span>
      <span class="pb-track"><i style="width:${p.pct}%"></i></span>
      <span class="pb-done">${p.done} done</span>
      <span class="pb-actions">
        ${doc.packDone ? `<button class="btn mini ghost" type="button" data-action="pack-toggle" data-id="${esc(doc.id)}">Reopen</button>` : ''}
        <button class="btn mini ${doc.packDone ? 'ghost' : 'primary'}" type="button" data-action="pack-next" data-id="${esc(doc.id)}">${doc.packDone ? (last ? 'Finish set' : 'Next document') : (last ? 'Mark done & finish' : 'Mark done & next')} →</button>
      </span>
    </div>`;
  }

  /* the set rail replaces the "related documents" strip for set docs */
  function packRail(doc) {
    const pack = doc && doc.packId ? packById(doc.packId) : null;
    if (!pack) return '';
    const docs = docsOf(pack).slice().sort((a, b) => (+a.packOrder || 0) - (+b.packOrder || 0));
    const forms = formsOf(pack);
    const p = progress(pack);
    const firstOpen = docs.find((d) => !d.packDone);
    return `
    <div class="doc-tiles-wrap pack-rail-wrap">
      <div class="dtr-head">
        <span class="dtr-title">${icon('award')} Set progress</span>
        <small>${esc(pack.label || 'Set')} · ${p.done} of ${p.total} done · <a href="#/set/${esc(pack.id)}">Set overview →</a></small>
      </div>
      <div class="pack-rail-meter" aria-hidden="true"><i style="width:${p.pct}%"></i></div>
      <div class="doc-tiles pack-rail" role="list" aria-label="Set documents">
        ${docs.map((d, i) => {
          const state = d.id === doc.id ? 'Current' : d.packDone ? 'Done' : (firstOpen && d.id === firstOpen.id ? 'Next' : 'Ready');
          return `<a class="doc-tile pack-tile ${d.id === doc.id ? 'is-on' : ''} ${d.packDone ? 'is-done' : ''}" href="#/doc/${esc(d.id)}" role="listitem" title="${esc(docTypeTitle(d))} — ${state}">
            <span class="dt-thumb">${mockDocHtml(d)}<span class="pt-badge">${d.packDone ? '✓' : pad(i + 1, 2)}</span></span>
            <b>${esc(typeDef(d.type).label)}</b>
            <small><span class="pt-state ${d.packDone ? 'done' : state === 'Current' ? 'now' : ''}">${state}</span>${d.refNo ? ' · ' + esc(d.refNo) : ''}</small>
          </a>`;
        }).join('')}
      </div>
      ${forms.length ? `<div class="pack-rail-forms">
        <span>${icon('globe')} Official forms</span>
        ${forms.map((f) => `<a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer" class="${f.done ? 'is-done' : ''}"><b>${f.done ? '✓ ' : ''}${esc(f.label)}</b><small>${esc(f.authority)} ↗</small></a>`).join('')}
      </div>` : ''}
    </div>`;
  }

  /* ---------------- actions ---------------- */
  function createPack(el) {
    const custom = el.dataset.journey === 'custom';
    const service = custom ? null : serviceById(el.dataset.service);
    const journey = custom ? null : journeyById(service, el.dataset.journey);
    if (!custom && (!service || !journey)) { toast('That set is not available.', 'bad'); return; }
    const picked = Array.from(document.querySelectorAll('[data-guide-doc]'))
      .filter((input) => input.checked)
      .map((input) => input.value)
      .filter((type) => DOC_TYPES[type]);
    const pickedForms = Array.from(document.querySelectorAll('[data-guide-form]'))
      .filter((input) => input.checked)
      .map((input) => formById(input.value))
      .filter(Boolean);
    if (!picked.length && !pickedForms.length) { toast('Tick at least one document or official form first.'); return; }
    const nameInput = document.querySelector('[data-guide-name]');
    const personSelect = document.querySelector('[data-guide-person]');
    const employeeId = (personSelect && personSelect.value) || (ws.team[0] || {}).id || '';
    const fallback = custom ? 'My set' : `${journey.label} set`;
    const pack = {
      id: uid('pack'),
      service: custom ? 'custom' : service.id,
      journey: custom ? 'custom' : journey.id,
      label: (nameInput && nameInput.value.trim()) || fallback,
      personId: employeeId,
      docIds: [],
      forms: pickedForms.map((f) => ({
        id: f.id, label: f.label, authority: f.authority, url: f.url,
        notes: f.notes, category: f.category, links: f.links, done: false,
      })),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    picked.forEach((type, order) => {
      const doc = makeDoc(type, employeeId, { packId: pack.id, packOrder: order, packDone: false });
      if (ws.prefs.autoRef) doc.refNo = suggestRef(ws, type);
      if (!doc.place) doc.place = ws.brand.city || '';
      prefillDates(doc);
      ws.docs.push(doc);
      pack.docIds.push(doc.id);
    });
    ws.packs = [...(ws.packs || []), pack];
    ws.activeDocId = pack.docIds[0] || ws.activeDocId;
    scheduleSave();
    const parts = [];
    if (picked.length) parts.push(`${picked.length} document${picked.length === 1 ? '' : 's'}`);
    if (pickedForms.length) parts.push(`${pickedForms.length} official form${pickedForms.length === 1 ? '' : 's'}`);
    toast(`Set ready — ${parts.join(' and ')}.`);
    location.hash = '#/set/' + pack.id;
  }

  function togglePackForm(packId, formId) {
    const pack = packById(packId);
    const form = pack && (pack.forms || []).find((f) => f.id === formId);
    if (!form) return;
    form.done = !form.done;
    pack.updatedAt = new Date().toISOString();
    const y = window.scrollY;
    scheduleSave();
    render();
    window.scrollTo(0, y);
  }

  function togglePackDoc(id) {
    const doc = ws.docs.find((d) => d.id === id);
    if (!doc) return;
    doc.packDone = !doc.packDone;
    doc.updatedAt = new Date().toISOString();
    const pack = packById(doc.packId);
    if (pack) pack.updatedAt = new Date().toISOString();
    const y = window.scrollY;
    scheduleSave();
    render();
    window.scrollTo(0, y);
  }

  function nextInPack(id) {
    const doc = ws.docs.find((d) => d.id === id) || activeDoc();
    if (!doc) return;
    const pack = packById(doc.packId);
    if (!pack) { toast('This document is not in a set.'); return; }
    const docs = docsOf(pack).slice().sort((a, b) => (+a.packOrder || 0) - (+b.packOrder || 0));
    doc.packDone = true;
    doc.updatedAt = new Date().toISOString();
    pack.updatedAt = doc.updatedAt;
    const next = docs.find((d) => d.id !== doc.id && !d.packDone);
    scheduleSave();
    if (next) {
      ws.activeDocId = next.id;
      location.hash = '#/doc/' + next.id;
      toast('Done. Next up: ' + typeDef(next.type).label + '.');
    } else {
      location.hash = '#/set/' + pack.id;
      const leftForms = formsOf(pack).filter((f) => !f.done).length;
      if (leftForms) toast(`Documents done — ${leftForms} official form${leftForms === 1 ? '' : 's'} left in the set.`, 'ok');
      else toast('Set complete — every item is marked done.', 'ok');
    }
  }

  function deletePack(id) {
    const pack = packById(id);
    if (!pack) return;
    const docs = docsOf(pack);
    const formCount = (pack.forms || []).length;
    const what = [docs.length ? `${docs.length} document${docs.length === 1 ? '' : 's'}` : '', formCount ? `${formCount} official link${formCount === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ');
    if (!confirm(`Delete "${pack.label}"${what ? ' with its ' + what : ''}? This cannot be undone.`)) return;
    const ids = new Set(docs.map((d) => d.id));
    ws.docs = ws.docs.filter((d) => !ids.has(d.id));
    ws.packs = (ws.packs || []).filter((p) => p.id !== id);
    selectedIds.clear();
    if (ids.has(ws.activeDocId)) ws.activeDocId = (ws.docs[0] || {}).id || '';
    scheduleSave();
    toast('Set deleted.');
    location.hash = '#/guide';
  }

  function selectableBoxes() {
    return Array.from(document.querySelectorAll('[data-guide-doc], [data-guide-form]'))
      .filter((input) => {
        const row = input.closest('[data-custom-row]');
        return !row || !row.hidden;
      });
  }

  function toggleAll(el) {
    selectableBoxes().forEach((input) => { input.checked = el.checked; });
    updateCount();
  }

  function updateCount() {
    const all = document.querySelector('[data-guide-all]');
    const boxes = selectableBoxes();
    const picked = boxes.filter((b) => b.checked).length;
    if (all) {
      all.checked = picked === boxes.length && boxes.length > 0;
      all.indeterminate = picked > 0 && picked < boxes.length;
    }
    const count = document.querySelector('[data-guide-count]');
    if (count) count.textContent = `${picked} of ${boxes.length} selected`;
    const total = document.querySelector('[data-guide-total]');
    if (total) total.textContent = picked;
  }

  function filterCustom(term) {
    const q = String(term || '').trim().toLowerCase();
    document.querySelectorAll('[data-custom-row]').forEach((row) => {
      const hit = !q || (row.dataset.search || '').includes(q);
      row.hidden = !hit;
    });
    document.querySelectorAll('[data-custom-group]').forEach((group) => {
      const any = Array.from(group.querySelectorAll('[data-custom-row]')).some((row) => !row.hidden);
      group.hidden = !any;
      if (q && any) group.open = true;
    });
    updateCount();
  }

  function handles(view) { return view === 'guide' || view === 'pack'; }

  function mount(route, app) {
    if (route.view === 'pack') {
      app.innerHTML = packView(route.id);
    } else if (!route.service) {
      app.innerHTML = guideHome();
    } else if (route.service === 'custom' || route.journey === 'custom') {
      app.innerHTML = customSetView();
    } else {
      const service = serviceById(route.service);
      if (!service) app.innerHTML = missingView('service');
      else if (!route.journey) app.innerHTML = serviceView(service);
      else {
        const journey = journeyById(service, route.journey);
        app.innerHTML = journey ? journeyView(service, journey) : missingView('journey');
      }
    }
    window.scrollTo(0, 0);
  }

  function onAction(action, el) {
    if (action === 'guide-toggle-all') { toggleAll(el); return true; }
    if (action === 'guide-create') { createPack(el); return true; }
    if (action === 'pack-toggle') { togglePackDoc(el.dataset.id); return true; }
    if (action === 'pack-form-toggle') { togglePackForm(el.dataset.pack, el.dataset.form); return true; }
    if (action === 'pack-next') { nextInPack(el.dataset.id); return true; }
    if (action === 'pack-print') {
      const pack = packById(el.dataset.id);
      if (pack) printDocs(docsOf(pack));
      return true;
    }
    if (action === 'pack-zip') {
      const pack = packById(el.dataset.id);
      if (pack) openExportModal(docsOf(pack));
      return true;
    }
    if (action === 'pack-delete') { deletePack(el.dataset.id); return true; }
    return false;
  }

  function onInput(target) {
    if (!target || !target.matches) return false;
    if (target.matches('[data-guide-all]')) { toggleAll(target); return true; }
    if (target.matches('[data-guide-search]')) { filterCustom(target.value); return true; }
    if (target.matches('[data-guide-doc]') || target.matches('[data-guide-form]')) { updateCount(); return true; }
    return false;
  }

  window.GuideUI = { handles, mount, onAction, onInput, packBar, packRail, packById, docsOf, progress };
})();
