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

  const countryApi = () => (window.QDCountry && typeof window.QDCountry.get === 'function' ? window.QDCountry : null);
  const countryCode = () => { const c = countryApi(); return c ? c.get() : ''; };
  const countryName = () => { const c = countryApi(); return c ? c.meta().name : 'global'; };
  const targetCode = () => { const c = countryApi(); return c && typeof c.target === 'function' ? c.target() : ''; };
  const targetName = () => { const c = countryApi(); return c ? c.targetMeta().name : 'any country'; };
  const targetMeta = (code) => {
    const c = countryApi();
    return c ? c.targetMeta(code) : { code: '', name: 'Any country', short: 'any country', flag: '🌐' };
  };
  const usesTarget = (service) => !!service && (service.id === 'immigration' || service.id === 'travel');
  const journeyVisible = (journey, serviceId) => {
    const c = countryApi();
    if (!c) return true;
    if (!c.matches(journey)) return false;
    if (serviceId !== 'immigration') return true;
    return typeof c.matchesTarget === 'function' ? c.matchesTarget(journey) : true;
  };
  const journeysOf = (service) => (service && Array.isArray(service.journeys) ? service.journeys : [])
    .filter((journey) => journeyVisible(journey, service.id));

  /* A rotating sample of guided sets for the landing page. Picked once
     per page load so a background sync does not reshuffle the shelf. */
  const featuredCache = { key: '', list: [] };
  function featuredSets(count = 6) {
    const key = countryCode() + '>' + targetCode();
    if (featuredCache.key !== key) {
      const pool = [];
      services().forEach((service) => {
        if (service.soon) return;
        journeysOf(service).forEach((journey) => {
          if (!journey.template) return;
          pool.push({
            service: service.id,
            serviceLabel: service.label,
            icon: service.icon || 'docs',
            id: journey.id,
            label: journey.label,
            note: journey.note || '',
            docs: (journey.docs || []).length,
            targets: Array.isArray(journey.targets) ? journey.targets.length : 0,
          });
        });
      });
      for (let i = pool.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const list = [];
      const seen = new Set();
      pool.forEach((set) => {
        if (seen.has(set.service)) return;
        seen.add(set.service);
        list.push(set);
      });
      pool.forEach((set) => { if (!list.includes(set)) list.push(set); });
      featuredCache.key = key;
      featuredCache.list = list;
    }
    return featuredCache.list.slice(0, count);
  }

  const COUNTRY_LINK_WORDS = {
    IN: ['india', 'indian', 'passport seva', 'crs'],
    US: ['united states', 'usa', 'u.s.', 'state.gov', 'uscis'],
    GB: ['united kingdom', 'uk', 'britain', 'gov.uk'],
    CA: ['canada', 'canadian', 'ircc'],
    AU: ['australia', 'australian', 'homeaffairs'],
    AE: ['uae', 'united arab emirates', 'dubai'],
    SG: ['singapore', 'ica.gov.sg'],
    DE: ['germany', 'german', 'make-it-in-germany'],
    NZ: ['new zealand', 'nz'],
    IE: ['ireland', 'irish', 'irishimmigration'],
    NL: ['netherlands', 'holland', 'dutch', 'ind.nl'],
    FR: ['france', 'french', 'france-visas'],
    EU: ['schengen', 'europe', 'european union'],
    JP: ['japan', 'japanese', 'mofa'],
    CH: ['switzerland', 'swiss', 'ch.ch'],
    ES: ['spain', 'spanish', 'espana'],
    IT: ['italy', 'italian', 'italia'],
    PT: ['portugal', 'portuguese', 'vistos'],
    SE: ['sweden', 'swedish', 'migrationsverket'],
    SA: ['saudi', 'saudi arabia', 'mofa'],
    QA: ['qatar', 'moi'],
    MY: ['malaysia', 'malaysian'],
    TH: ['thailand', 'thai'],
    PL: ['poland', 'polish'],
    AT: ['austria', 'austrian'],
    BE: ['belgium', 'belgian'],
    ZA: ['south africa', 'south african'],
    KR: ['korea', 'korean', 'south korea'],
    BR: ['brazil', 'brazilian'],
    MX: ['mexico', 'mexican'],
  };
  /* Country-level links outrank bloc-level ones, so a Germany target
     picks the German portal before the EU and Schengen pages. */
  const REGION_LINK_WORDS = {
    DE: ['schengen', 'europe', 'european union'],
    FR: ['schengen', 'europe', 'european union'],
    NL: ['schengen', 'europe', 'european union'],
    IE: ['europe', 'european union'],
    ES: ['schengen', 'europe', 'european union'],
    IT: ['schengen', 'europe', 'european union'],
    PT: ['schengen', 'europe', 'european union'],
    SE: ['schengen', 'europe', 'european union'],
    AT: ['schengen', 'europe', 'european union'],
    BE: ['schengen', 'europe', 'european union'],
    PL: ['schengen', 'europe', 'european union'],
  };
  function linkRank(link, prefer, origin) {
    const tCode = String(prefer || '').toUpperCase();
    const oCode = String(origin || countryCode() || '').toUpperCase();
    const lTarget = String((link && (link.target || link.targetCountry)) || '').toUpperCase();
    const lOrigin = String((link && (link.origin || link.originCountry || link.country)) || '').toUpperCase();
    const label = String((link && link.label) || '').toLowerCase();

    // 0. Exact bilateral match: origin + target specified and both match!
    if (lTarget && lOrigin && lTarget === tCode && lOrigin === oCode) return 0;

    // 1. Exact target country match
    if (lTarget && lTarget === tCode) return 1;

    // 2. Exact origin country match (for home-country issuing papers)
    if (lOrigin && lOrigin === oCode) return 2;

    // 3. Keyword / text match against target country
    const targetWords = COUNTRY_LINK_WORDS[tCode] || (tCode ? [tCode.toLowerCase()] : []);
    if (targetWords.some((word) => label.includes(word))) return 3;

    // 4. Keyword / text match against origin country
    const originWords = COUNTRY_LINK_WORDS[oCode] || (oCode ? [oCode.toLowerCase()] : []);
    if (originWords.some((word) => label.includes(word))) return 4;

    // 5. Regional / bloc match (e.g. EU / Schengen for Germany/France/etc.)
    const regWords = REGION_LINK_WORDS[tCode] || REGION_LINK_WORDS[oCode] || [];
    if (regWords.some((word) => label.includes(word))) return 5;

    return 6;
  }

  const docsOf = (pack) => (pack && Array.isArray(pack.docIds) ? pack.docIds : [])
    .map((id) => ws.docs.find((d) => d.id === id))
    .filter(Boolean);
  const seedForms = () => (window.QD_OFFICIAL_FORMS && typeof window.QD_OFFICIAL_FORMS === 'object') ? window.QD_OFFICIAL_FORMS : {};
  const seedSetForms = () => (window.QD_SET_FORMS && typeof window.QD_SET_FORMS === 'object') ? window.QD_SET_FORMS : {};
  const liveForms = () => (Array.isArray(window.QD_LIVE_FORMS) ? window.QD_LIVE_FORMS : []);
  const httpsUrl = (value) => (/^https:\/\//i.test(String(value || '')) ? String(value) : '');

  function normalizeForm(form, prefer, origin) {
    if (!form || !form.id) return null;
    const tCode = String(prefer || (form.serviceId && usesTarget(serviceById(form.serviceId)) ? targetCode() : '')).toUpperCase();
    const oCode = String(origin || countryCode() || '').toUpperCase();
    const links = (Array.isArray(form.links) ? form.links : [])
      .filter((l) => l && httpsUrl(l.url))
      .map((l) => ({
        label: String(l.label || 'Official site'),
        url: httpsUrl(l.url),
        target: String(l.target || l.targetCountry || '').toUpperCase(),
        origin: String(l.origin || l.originCountry || l.country || '').toUpperCase(),
        country: String(l.country || l.origin || '').toUpperCase(),
        notes: String(l.notes || ''),
      }))
      .sort((a, b) => linkRank(a, tCode, oCode) - linkRank(b, tCode, oCode));

    const local = (form.jurisdiction === 'MULTI' || !form.jurisdiction || links.some((l) => l.target === tCode || l.origin === oCode)) && links.length ? links[0].url : '';
    const url = local || httpsUrl(form.url) || (links[0] && links[0].url) || '';
    if (!url) return null;
    return {
      id: String(form.id),
      label: String(form.label || 'Official form'),
      authority: String(form.authority || 'Official source'),
      url,
      jurisdiction: String(form.jurisdiction || ''),
      notes: String(form.notes || ''),
      category: form.category || 'application',
      links: links.length ? links : [{ label: 'Official site', url }],
    };
  }

  function formById(id, prefer, origin) {
    const live = liveForms().find((f) => f && f.id === id);
    const found = normalizeForm(live, prefer, origin) || normalizeForm({ ...(seedForms()[id] || {}), id }, prefer, origin);
    return found;
  }

  /* Official forms come from the hosted catalogue when it answers, and
     from the bundled registry on a plane or a first visit. */
  function journeyForms(service, journey, prefer) {
    if (!service || !journey) return [];
    const chosen = prefer || (usesTarget(service) ? targetCode() : '');
    const origin = countryCode();
    const live = liveForms()
      .filter((f) => f && f.serviceId === service.id && f.setId === journey.id)
      .sort((a, b) => (+a.position || 0) - (+b.position || 0))
      .map((form) => normalizeForm(form, chosen, origin))
      .filter(Boolean);
    if (live.length) return live;
    return (seedSetForms()[service.id + '/' + journey.id] || [])
      .map((id) => formById(id, chosen, origin))
      .filter(Boolean);
  }

  const packTarget = (pack) => {
    if (!pack || !usesTarget(serviceById(pack.service))) return '';
    return String(pack.target || targetCode() || '').toUpperCase();
  };

  const formsOf = (pack) => (Array.isArray(pack && pack.forms) ? pack.forms : [])
    .map((stored) => {
      const prefer = packTarget(pack);
      const origin = countryCode();
      const current = formById(stored.id, prefer, origin) || normalizeForm(stored, prefer, origin);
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

  /* ---------- guided-set scenes ----------
     Each set gets its own animated stage: Pip on a poolside lounger for a
     holiday, behind a calculator for tax, under a mortarboard for a student
     visa. Backdrop, Pip and foreground are separate layers, so the desk or
     the lounger can sit in front of Pip's feet and make the pose read. */
  const HOME_FG = {
    key: `<g class="ss-home-prop">
      <circle class="ss-stroke" cx="92" cy="140" r="12"/>
      <path class="ss-stroke" d="M104 140h34v10M126 140v8"/>
      <path class="ss-stroke" d="M112 146h10M120 146h6"/>
    </g>`,
    boxes: `<g class="ss-home-prop">
      <rect class="ssf-a" x="58" y="118" width="42" height="36" rx="3"/>
      <rect class="ssf-c" x="98" y="130" width="34" height="24" rx="3"/>
      <path class="ss-stroke" d="M79 118v36M58 133h42M115 130v24M98 141h34"/>
    </g>`,
    suitcase: `<g class="ss-home-prop">
      <rect class="ssf-a" x="62" y="120" width="46" height="34" rx="7"/>
      <path class="ss-stroke" d="M75 120v-9h20v9M75 120v34M62 134h46"/>
    </g>`,
  };

  const SCENE_BACK = {
    pool: () => `
      <circle class="ss-sun" cx="52" cy="40" r="18"/>
      <g class="ss-cloud ss-cloud-a"><ellipse cx="128" cy="32" rx="24" ry="8"/><ellipse cx="148" cy="27" rx="15" ry="6"/></g>
      <g class="ss-cloud ss-cloud-b"><ellipse cx="236" cy="48" rx="18" ry="6"/></g>
      <g class="ss-palm">
        <path class="ss-stroke" d="M262 124c-3-32 7-56 5-76"/>
        <path class="ss-stroke" d="M268 50c-14-10-29-8-40 2M268 50c14-11 30-9 42 1M268 50c-5-16 3-28 13-34M268 50c-14 5-21 15-21 27"/>
      </g>
      <path class="ssf-b" d="M0 120h320v60H0z"/>
      <g class="ss-stroke ss-waves">
        <path d="M-24 132q16-7 32 0t32 0 32 0 32 0 32 0 32 0 32 0 32 0 32 0 32 0"/>
        <path d="M-8 148q16-7 32 0t32 0 32 0 32 0 32 0 32 0 32 0 32 0 32 0 32 0"/>
        <path d="M-24 164q16-7 32 0t32 0 32 0 32 0 32 0 32 0 32 0 32 0 32 0 32 0"/>
      </g>
      <ellipse class="ssf-d" cx="70" cy="126" rx="64" ry="16"/>
      <g class="ss-umbrella">
        <path class="ss-stroke" d="M286 126V64"/>
        <path class="ssf-a" d="M246 66c0-22 18-38 40-38s40 16 40 38c-13-8-27-8-40 0-13-8-27-8-40 0Z"/>
        <path class="ss-stroke" d="M286 28v-8"/>
      </g>
      <path class="ssf-e" d="M236 140l20-50c2-6 9-9 15-7l7 2c6 3 9 10 6 16l-26 41z"/>`,
    tax: () => `
      <g class="ss-window">
        <rect class="ssf-b" x="26" y="24" width="86" height="62" rx="7"/>
        <path class="ss-stroke" d="M69 24v62M26 55h86"/>
      </g>
      <g class="ss-shelf">
        <path class="ss-stroke" d="M238 56h58"/>
        <rect class="ssf-a" x="242" y="38" width="8" height="18" rx="1"/>
        <rect class="ssf-b" x="252" y="32" width="8" height="24" rx="1"/>
        <rect class="ssf-c" x="262" y="42" width="8" height="14" rx="1"/>
        <rect class="ssf-d" x="272" y="28" width="8" height="28" rx="1"/>
      </g>
      <g class="ss-coins">
        <ellipse class="ssf-c" cx="52" cy="124" rx="17" ry="5"/>
        <path class="ssf-c" d="M35 114h34v10H35z"/>
        <ellipse class="ssf-c" cx="52" cy="114" rx="17" ry="5"/>
        <path class="ssf-c" d="M35 106h34v8H35z"/>
        <ellipse class="ssf-c" cx="52" cy="106" rx="17" ry="5"/>
      </g>
      <g class="ss-receipt-bg">
        <path class="ss-stroke" d="M250 136V82c0-10 12-10 12-20 0-8-8-9-8-14"/>
        <rect class="ss-soft" x="248" y="38" width="24" height="26" rx="3"/>
        <path class="ss-stroke" d="M253 46h14M253 52h10"/>
      </g>
      <g class="ss-plant">
        <path class="ss-stroke" d="M206 136v-16"/>
        <path class="ssf-b" d="M206 120c-12 0-18-8-18-16 10 0 18 6 18 16Z"/>
        <path class="ssf-b" d="M206 124c11 0 17-8 17-16-10 0-17 6-17 16Z"/>
      </g>`,
    study: () => `
      <g class="ss-window">
        <path class="ssf-b" d="M40 90V58a22 22 0 0 1 44 0v32z"/>
        <path class="ss-stroke" d="M62 36v54M40 64h44"/>
      </g>
      <circle class="ss-sun" cx="272" cy="40" r="13"/>
      <g class="ss-shelf">
        <path class="ss-stroke" d="M214 96h82"/>
        <rect class="ssf-a" x="220" y="76" width="9" height="20" rx="1"/>
        <rect class="ssf-c" x="231" y="70" width="9" height="26" rx="1"/>
        <rect class="ssf-b" x="242" y="80" width="9" height="16" rx="1"/>
        <rect class="ssf-d" x="253" y="72" width="9" height="24" rx="1"/>
      </g>
      <g class="ss-pennant">
        <path class="ss-stroke" d="M120 24q40 22 80 0"/>
        <path class="ssf-a" d="M132 30l12 10-14 6z"/>
        <path class="ssf-c" d="M156 38l12 10-14 6z"/>
        <path class="ssf-b" d="M180 40l12 10-14 6z"/>
      </g>
      <path class="ssf-d" d="M0 140h320v40H0z"/>`,
    office: () => `
      <g class="ss-window">
        <rect class="ssf-b" x="26" y="26" width="92" height="66" rx="7"/>
        <path class="ss-stroke" d="M26 56h92M72 26v66"/>
        <path class="ssf-soft" d="M34 84v-12h10v12zM52 84v-18h12v18zM74 84v-10h10v10zM90 84v-16h10v16z"/>
      </g>
      <g class="ss-clock">
        <circle class="ss-soft" cx="268" cy="52" r="20"/>
        <circle class="ss-stroke" cx="268" cy="52" r="20"/>
        <path class="ss-stroke" d="M268 52v-9M268 52h6"/>
      </g>
      <g class="ss-plant">
        <path class="ss-stroke" d="M232 136v-18"/>
        <path class="ssf-b" d="M232 118c-14 0-20-9-20-18 11 0 20 7 20 18Z"/>
        <path class="ssf-b" d="M232 124c12 0 19-9 19-18-11 0-19 7-19 18Z"/>
        <path class="ssf-d" d="M222 134h20l-3 8h-14z"/>
      </g>`,
    flight: () => `
      <circle class="ss-sun" cx="262" cy="42" r="15"/>
      <g class="ss-cloud ss-cloud-a"><ellipse cx="84" cy="44" rx="28" ry="10"/><ellipse cx="106" cy="37" rx="18" ry="8"/></g>
      <g class="ss-cloud ss-cloud-b"><ellipse cx="208" cy="72" rx="22" ry="7"/><ellipse cx="226" cy="68" rx="14" ry="5"/></g>
      <path class="ss-stroke ss-path" d="M36 120C96 62 214 58 288 72" stroke-dasharray="4 8"/>
      <g class="ss-plane">
        <path class="ssf-a" d="M276 70l-26 12 7 5 24-6 10 9 5-3-5-12 9-8z"/>
      </g>
      <path class="ssf-b" d="M0 150c40-26 74-26 114 0z"/>
      <path class="ssf-d" d="M0 150h320v30H0z"/>`,
    family: () => `
      <path class="ssf-d" d="M0 142h320v38H0z"/>
      <path class="ssf-e" d="M38 132V86l46-32 46 32v46z"/>
      <path class="ssf-a" d="M28 90l56-40 56 40-4 8-52-36-52 36z"/>
      <rect class="ssf-b" x="70" y="106" width="17" height="26" rx="2"/>
      <rect class="ssf-c" x="98" y="92" width="17" height="17" rx="2"/>
      <circle class="ss-sun" cx="278" cy="36" r="14"/>
      <path class="ssf-b" d="M238 142c0-14 10-22 22-22s22 8 22 22z"/>
      <g class="ss-hearts-bg">
        <path class="ssf-a" d="M250 62c-4-5-12-1-10 5 1 4 10 10 10 10s9-6 10-10c2-6-6-10-10-5Z"/>
        <path class="ssf-a" d="M290 92c-3-4-9-1-8 4 1 3 8 7 8 7s7-4 8-7c1-5-5-8-8-4Z"/>
      </g>`,
    home: () => `
      <path class="ssf-d" d="M0 146h320v34H0z"/>
      <path class="ssf-e" d="M28 136V84l54-36 54 36v52z"/>
      <path class="ssf-a" d="M18 88l64-42 64 42-4 8-60-38-60 38z"/>
      <rect class="ssf-b" x="84" y="104" width="18" height="32" rx="2"/>
      <rect class="ssf-c" x="110" y="94" width="16" height="16" rx="2"/>
      <g class="ss-tree">
        <path class="ss-stroke" d="M282 142v-24"/>
        <circle class="ssf-b" cx="282" cy="98" r="19"/>
        <circle class="ssf-b" cx="268" cy="108" r="12"/>
        <circle class="ssf-b" cx="296" cy="108" r="12"/>
      </g>
      <g class="ss-fence">
        <path class="ss-stroke" d="M206 142v-14M218 142v-14M230 142v-14M242 142v-14M254 142v-14"/>
        <path class="ss-stroke" d="M202 134h56"/>
      </g>`,
    clock: () => `
      <g class="ss-clock-big">
        <circle class="ss-soft" cx="82" cy="72" r="42"/>
        <circle class="ss-stroke" cx="82" cy="72" r="42"/>
        <g class="ssf-ink" opacity=".35">
          <circle cx="82" cy="38" r="1.8"/><circle cx="82" cy="106" r="1.8"/><circle cx="48" cy="72" r="1.8"/><circle cx="116" cy="72" r="1.8"/>
          <circle cx="58" cy="48" r="1.5"/><circle cx="106" cy="48" r="1.5"/><circle cx="58" cy="96" r="1.5"/><circle cx="106" cy="96" r="1.5"/>
        </g>
        <g class="ss-hand-hour"><path class="ss-stroke" d="M82 72V50"/></g>
        <g class="ss-hand-min"><path class="ss-stroke" d="M82 72h24"/></g>
        <circle class="ssf-a" cx="82" cy="72" r="4"/>
      </g>
      <g class="ss-calendar">
        <rect class="ss-soft" x="226" y="34" width="62" height="62" rx="7"/>
        <path class="ssf-a" d="M226 48h62v-7a7 7 0 0 0-7-7h-48a7 7 0 0 0-7 7z"/>
        <path class="ss-stroke" d="M240 48v48M254 48v48M268 48v48M226 62h62M226 76h62"/>
      </g>
      <path class="ssf-d" d="M0 138h320v42H0z"/>`,
    passport: () => `
      <g class="ss-globe">
        <circle class="ssf-b" cx="248" cy="62" r="36"/>
        <circle class="ss-stroke" cx="248" cy="62" r="36"/>
        <ellipse class="ss-stroke" cx="248" cy="62" rx="15" ry="36"/>
        <path class="ss-stroke" d="M212 62h72M218 44h60M218 80h60"/>
      </g>
      <g class="ss-shelf">
        <path class="ss-stroke" d="M28 96h76"/>
        <rect class="ssf-a" x="34" y="76" width="9" height="20" rx="1"/>
        <rect class="ssf-c" x="45" y="70" width="9" height="26" rx="1"/>
        <rect class="ssf-b" x="56" y="80" width="9" height="16" rx="1"/>
      </g>
      <path class="ssf-d" d="M0 138h320v42H0z"/>`,
    custom: () => `
      <g class="ss-sparkles">
        <path class="ssf-a" d="M60 40l3 8 8 3-8 3-3 8-3-8-8-3 8-3z"/>
        <path class="ssf-c" d="M258 36l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>
        <path class="ssf-b" d="M286 96l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/>
        <path class="ssf-a" d="M42 116l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/>
      </g>
      <path class="ss-stroke ss-dash" d="M14 14h292v152H14z" stroke-dasharray="6 9"/>
      <path class="ssf-d" d="M0 140h320v40H0z"/>`,
  };

  const SCENE_FRONT = {
    pool: () => `
      <g class="ss-lounger">
        <path class="ssf-e" d="M128 138h134l-12 18H140z"/>
        <path class="ss-stroke" d="M148 156v12M244 156v12"/>
        <rect class="ssf-c" x="150" y="132" width="92" height="9" rx="4.5"/>
      </g>
      <g class="ss-table">
        <rect class="ssf-e" x="62" y="144" width="30" height="5" rx="2.5"/>
        <path class="ss-stroke" d="M77 149v15M68 164h18"/>
        <g class="ss-drink">
          <path class="ssf-c" d="M68 128h18l-2 16H70z"/>
          <path class="ss-stroke" d="M80 128l5-16"/>
          <circle class="ssf-a" cx="70" cy="126" r="4"/>
          <circle class="ssf-a" cx="77" cy="124" r="2.5"/>
        </g>
      </g>
      <path class="ss-stroke ss-ripple" d="M112 136q10-5 20 0M106 146q10-5 20 0"/>`,
    tax: () => `
      <rect class="ssf-d" x="0" y="136" width="320" height="44"/>
      <path class="ss-stroke" d="M0 136h320"/>
      <g class="ss-calc">
        <rect class="ssf-ink" x="120" y="116" width="80" height="48" rx="9" opacity=".12"/>
        <rect class="ssf-e" x="120" y="110" width="80" height="50" rx="9"/>
        <rect class="ssf-a" x="130" y="117" width="60" height="14" rx="3"/>
        <rect class="ss-screen-line" x="135" y="122" width="30" height="5" rx="2.5"/>
        <g class="ssf-ink" opacity=".35">
          <circle cx="136" cy="141" r="3"/><circle cx="149" cy="141" r="3"/><circle cx="162" cy="141" r="3"/><circle cx="175" cy="141" r="3"/><circle cx="188" cy="141" r="3"/>
          <circle cx="136" cy="152" r="3"/><circle cx="149" cy="152" r="3"/><circle cx="162" cy="152" r="3"/><circle cx="175" cy="152" r="3"/><circle cx="188" cy="152" r="3"/>
        </g>
        <circle class="ss-paw" cx="127" cy="114" r="6.5"/>
        <circle class="ss-paw" cx="193" cy="114" r="6.5"/>
      </g>
      <g class="ss-pencil">
        <rect class="ssf-c" x="214" y="142" width="46" height="7" rx="3.5" transform="rotate(-7 237 145)"/>
        <path class="ssf-ink" d="M258 139l10 3-10 4z" transform="rotate(-7 237 145)" opacity=".5"/>
      </g>
      <g class="ss-receipt">
        <rect class="ss-soft" x="198" y="40" width="24" height="34" rx="2"/>
        <path class="ss-stroke" d="M203 48h14M203 55h10M203 62h14"/>
        <path class="ss-stroke" d="M210 74c-4 12 2 18-4 28"/>
      </g>`,
    study: () => `
      <path class="ssf-d" d="M0 140h320v40H0z"/>
      <g class="ss-book-stack">
        <rect class="ssf-a" x="34" y="150" width="66" height="12" rx="3"/>
        <rect class="ssf-b" x="40" y="138" width="58" height="12" rx="3"/>
        <rect class="ssf-c" x="28" y="126" width="50" height="12" rx="3"/>
        <path class="ss-stroke" d="M42 132h20M46 144h18M40 156h22"/>
      </g>
      <g class="ss-notebook" transform="rotate(-6 246 152)">
        <rect class="ss-soft" x="208" y="138" width="76" height="28" rx="4"/>
        <path class="ss-stroke" d="M218 146h56M218 153h42M218 160h50"/>
      </g>
      <g class="ss-pencil">
        <rect class="ssf-c" x="206" y="120" width="48" height="6" rx="3" transform="rotate(18 230 123)"/>
        <path class="ssf-a" d="M252 122l8 2-8 4z" transform="rotate(18 230 123)"/>
      </g>`,
    office: () => `
      <rect class="ssf-d" x="0" y="136" width="320" height="44"/>
      <path class="ss-stroke" d="M0 136h320"/>
      <g class="ss-laptop">
        <rect class="ssf-ink" x="116" y="94" width="96" height="56" rx="6" opacity=".12"/>
        <rect class="ssf-e" x="114" y="92" width="96" height="56" rx="6"/>
        <rect class="ssf-b" x="121" y="99" width="82" height="38" rx="3"/>
        <path class="ss-stroke" d="M129 108h44M129 115h56M129 122h32"/>
        <path class="ssf-e" d="M102 154h120l-10 8H112z"/>
        <circle class="ss-paw" cx="140" cy="152" r="6"/>
        <circle class="ss-paw" cx="180" cy="152" r="6"/>
      </g>
      <g class="ss-mug">
        <rect class="ssf-c" x="224" y="140" width="26" height="22" rx="5"/>
        <path class="ss-stroke" d="M250 145h7a6 6 0 0 1 0 12h-7"/>
        <path class="ss-stroke ss-steam" d="M231 134c3-6-3-8 0-14M239 134c3-6-3-8 0-14"/>
      </g>
      <g class="ss-badge">
        <rect class="ssf-a" x="48" y="142" width="30" height="20" rx="3"/>
        <path class="ss-stroke" d="M54 142v-10a9 9 0 0 1 18 0v10"/>
        <path class="ssf-soft" d="M56 148h14v3H56z"/>
      </g>`,
    flight: () => `
      <path class="ssf-e" d="M0 156h320v24H0z"/>
      <g class="ss-suitcase">
        <rect class="ssf-a" x="206" y="128" width="46" height="36" rx="7"/>
        <path class="ss-stroke" d="M219 128v-9h20v9M219 128v36M206 142h46"/>
      </g>
      <g class="ss-ticket" transform="rotate(-7 66 148)">
        <rect class="ss-soft" x="34" y="132" width="64" height="32" rx="4"/>
        <path class="ss-stroke" d="M42 140h34M42 147h24M42 154h44"/>
        <path class="ss-stroke" d="M84 132v32" stroke-dasharray="3 3"/>
      </g>`,
    family: () => `
      <g class="ss-heart-float ss-hf-1"><path class="ssf-a" d="M170 118c-5-6-15-1-13 6 1 5 13 12 13 12s12-7 13-12c2-7-8-12-13-6Z"/></g>
      <g class="ss-heart-float ss-hf-2"><path class="ssf-a" d="M210 100c-4-5-11-1-9 5 1 4 9 9 9 9s8-5 9-9c1-6-5-10-9-5Z"/></g>
      <g class="ss-heart-float ss-hf-3"><path class="ssf-c" d="M132 106c-3-4-9-1-8 4 1 3 8 7 8 7s7-4 8-7c1-5-5-8-8-4Z"/></g>`,
    home: (scene) => `
      <path class="ssf-e" d="M0 156h320v24H0z"/>
      ${HOME_FG[scene.fg] || HOME_FG.key}`,
    clock: () => `
      <rect class="ssf-d" x="0" y="136" width="320" height="44"/>
      <path class="ss-stroke" d="M0 136h320"/>
      <g class="ss-paper-stack">
        <rect class="ss-soft" x="52" y="132" width="62" height="8" rx="3"/>
        <rect class="ss-soft" x="46" y="124" width="62" height="8" rx="3"/>
        <rect class="ssf-c" x="58" y="116" width="62" height="8" rx="3"/>
      </g>
      <g class="ss-hourglass">
        <path class="ss-stroke" d="M238 116h36M238 152h36"/>
        <path class="ssf-a" d="M242 118h28l-14 16z"/>
        <path class="ssf-a" d="M242 150h28l-14-16z"/>
        <path class="ss-stroke" d="M242 118l14 16 14-16M242 150l14-16 14 16"/>
      </g>`,
    passport: () => `
      <g class="ss-passport">
        <rect class="ssf-e" x="82" y="112" width="70" height="46" rx="7"/>
        <rect class="ssf-a" x="82" y="112" width="16" height="46" rx="7"/>
        <rect class="ss-soft" x="102" y="120" width="42" height="30" rx="3"/>
        <circle class="ss-stroke" cx="123" cy="130" r="6"/>
        <path class="ss-stroke" d="M112 144h22"/>
      </g>
      <g class="ss-stamp">
        <rect class="ssf-c" x="258" y="96" width="18" height="12" rx="4"/>
        <path class="ssf-ink" d="M262 108h10v14h-10z" opacity=".35"/>
        <path class="ss-stroke" d="M262 108h10v14h-10z"/>
      </g>
      <g class="ss-stamp-mark">
        <circle class="ssf-a" cx="242" cy="140" r="16" opacity=".4"/>
        <circle class="ss-stroke" cx="242" cy="140" r="16" opacity=".6"/>
        <path class="ss-stroke" d="M234 140h16M242 132v16" opacity=".6"/>
      </g>`,
    custom: () => `
      <g class="ss-sheet" transform="rotate(-4 232 150)">
        <rect class="ss-soft" x="196" y="126" width="80" height="40" rx="4"/>
        <path class="ss-stroke" d="M206 136h44M206 144h58M206 152h36"/>
      </g>
      <g class="ss-pen">
        <rect class="ssf-a" x="56" y="138" width="54" height="7" rx="3.5" transform="rotate(-12 83 141)"/>
        <path class="ssf-ink" d="M108 132l9 2-9 5z" transform="rotate(-12 83 141)" opacity=".45"/>
      </g>`,
  };

  const SET_SCENES = {
    'student-visa': { kind: 'study', hat: 'cap', props: ['docs', 'sparkle'], say: 'Study file, one page at a time.' },
    'work-visa': { kind: 'office', props: ['briefcase', 'check'], say: 'The work file is in order.' },
    'business-visa': { kind: 'flight', props: ['mail', 'briefcase'], say: 'Boarding papers, ready.' },
    'family-visa': { kind: 'family', props: ['heart', 'people'], say: 'Everyone’s papers, together.' },
    pr: { kind: 'home', fg: 'key', props: ['globe', 'award'], say: 'Making a new place home.' },
    extensions: { kind: 'clock', props: ['swap', 'check'], say: 'A little more time, filed.' },
    passport: { kind: 'passport', props: ['stamp', 'plane'], say: 'Fresh pages, stamps ready.' },
    leisure: { kind: 'pool', say: 'Holiday file, almost packed.' },
    'family-visit': { kind: 'family', props: ['mail', 'heart'], say: 'A visit worth the paperwork.' },
    'first-week': { kind: 'home', fg: 'suitcase', props: ['home', 'sparkle'], say: 'The first week, sorted.' },
    'minor-travel': { kind: 'flight', props: ['heart', 'people'], say: 'Safe travels, all signed.' },
    relocation: { kind: 'home', fg: 'boxes', props: ['globe', 'suitcase'], say: 'Boxes, keys and papers.' },
    'in-itr': { kind: 'tax', props: ['rupee', 'docs'], say: 'Every deduction, accounted for.' },
    'in-tds': { kind: 'tax', props: ['docs', 'check'], say: 'Form 16, filed neatly.' },
    'in-gst': { kind: 'tax', props: ['invoice', 'rupee'], say: 'Returns, reconciled.' },
    'us-federal': { kind: 'tax', props: ['star', 'docs'], say: 'Return season, sorted.' },
    'us-freelance': { kind: 'tax', props: ['briefcase', 'rupee'], say: 'Every gig, tallied.' },
    'gb-self-assessment': { kind: 'tax', props: ['clock', 'check'], say: 'Filed before the deadline.' },
    'ca-t1': { kind: 'tax', props: ['docs', 'check'], say: 'T4s and receipts, in order.' },
    'au-individual': { kind: 'tax', props: ['sun', 'docs'], say: 'Income statement, reconciled.' },
    'ae-corporate': { kind: 'tax', props: ['briefcase', 'rupee'], say: 'The corporate file, in order.' },
    'sg-individual': { kind: 'tax', props: ['docs', 'check'], say: 'IR8A, reliefs and receipts.' },
    'de-est': { kind: 'tax', props: ['docs', 'check'], say: 'Wage statement, accounted for.' },
    'nz-ir3': { kind: 'tax', props: ['docs', 'check'], say: 'IR3, balanced and filed.' },
    'job-offer': { kind: 'office', props: ['mail', 'check'], say: 'Offer, contract, paperwork.' },
    onboarding: { kind: 'home', fg: 'key', props: ['people', 'docs'], say: 'Day one, all sorted.' },
    'workplace-letters': { kind: 'office', props: ['award', 'check'], say: 'The employment file, complete.' },
    leave: { kind: 'clock', props: ['home', 'check'], say: 'Time off, approved.' },
    performance: { kind: 'office', props: ['star', 'check'], say: 'Clear goals, fair record.' },
    exit: { kind: 'office', props: ['briefcase', 'check'], say: 'A clean handover, done.' },
  };
  const CUSTOM_SCENE = { kind: 'custom', props: ['sparkle', 'star'], say: 'Your set, your way.' };

  function setScene(id, opts = {}) {
    const scene = SET_SCENES[id] || CUSTOM_SCENE;
    const back = (SCENE_BACK[scene.kind] || SCENE_BACK.custom)(scene);
    const front = (SCENE_FRONT[scene.kind] || SCENE_FRONT.custom)(scene);
    return `
      <div class="set-scene is-${esc(opts.size || 'banner')}" data-scene="${esc(scene.kind)}" aria-hidden="true">
        <span class="ss-halo"></span>
        <svg class="ss-bg" viewBox="0 0 320 180" aria-hidden="true" focusable="false">${back}</svg>
        <span class="ss-pip">${mascotSvg('pet-art')}${scene.hat ? `<span class="ss-hat">${icon(scene.hat)}</span>` : ''}</span>
        ${(scene.props || []).map((name, i) => `<span class="ss-prop ss-p${i + 1}">${icon(name)}</span>`).join('')}
        <svg class="ss-fg" viewBox="0 0 320 180" aria-hidden="true" focusable="false">${front}</svg>
        ${opts.say === false ? '' : `<span class="ss-say">${esc(scene.say)}</span>`}
      </div>`;
  }

  function regionContext(service) {
    const C = countryApi();
    if (!C) return '';
    const user = C.meta();
    const target = targetMeta();
    const showTarget = !service || usesTarget(service);
    const userOpts = C.countries().map((r) => `<option value="${esc(r.code)}" ${r.code === user.code ? 'selected' : ''}>${esc((r.flag ? r.flag + ' ' : '') + r.name)}</option>`).join('');
    const targetOpts = `<option value="">🌐 Any country</option>` + C.targets().map((r) => `<option value="${esc(r.code)}" ${r.code === target.code ? 'selected' : ''}>${esc((r.flag ? r.flag + ' ' : '') + r.name)}</option>`).join('');
    return `
      <div class="guide-context">
        <label class="gcx"><span>Issued in</span>
          <select data-guide-user-region aria-label="Issued in region">${userOpts}</select>
        </label>
        ${showTarget ? `<label class="gcx"><span>Destination</span>
          <select data-guide-target-region aria-label="Destination country">${targetOpts}</select>
        </label>` : ''}
      </div>`;
  }

  /* ---------------- set curator chat ---------------- */
  const chatState = { messages: [], suggestions: [], pending: null, busy: false };

  const DESTINATIONS = {
    CN: { name: 'China', words: ['china', 'chinese', 'beijing', 'shanghai', 'shenzhen', 'guangzhou'], visa: 'https://www.visaforchina.cn/' },
    US: { name: 'the United States', words: ['usa', 'u.s.', 'united states', 'america', 'new york', 'san francisco', 'california'], visa: 'https://ceac.state.gov/genniv/' },
    GB: { name: 'the United Kingdom', words: ['uk', 'u.k.', 'united kingdom', 'britain', 'british', 'england', 'london', 'manchester'], visa: 'https://www.gov.uk/standard-visitor/apply-standard-visitor-visa' },
    CA: { name: 'Canada', words: ['canada', 'canadian', 'toronto', 'vancouver', 'montreal'], visa: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/visit-canada/visitor-visa.html' },
    AU: { name: 'Australia', words: ['australia', 'australian', 'sydney', 'melbourne'], visa: 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/visitor-600' },
    JP: { name: 'Japan', words: ['japan', 'japanese', 'tokyo', 'osaka', 'kyoto'], visa: 'https://www.mofa.go.jp/j_info/visit/visa/' },
    TH: { name: 'Thailand', words: ['thailand', 'thai', 'bangkok', 'phuket'], visa: 'https://www.thaievisa.go.th/' },
    AE: { name: 'the UAE', words: ['uae', 'united arab emirates', 'dubai', 'abu dhabi'], visa: 'https://u.ae/en/information-and-services/visa-and-emirates-id' },
    SG: { name: 'Singapore', words: ['singapore'], visa: 'https://www.ica.gov.sg/enter-transit-depart/entering-singapore' },
    IN: { name: 'India', words: ['india', 'indian', 'delhi', 'mumbai', 'bengaluru', 'bangalore'], visa: 'https://indianvisaonline.gov.in/evisa/tvoa.html' },
    DE: { name: 'Germany', words: ['germany', 'german', 'berlin', 'munich', 'frankfurt'] },
    FR: { name: 'France', words: ['france', 'french', 'paris', 'lyon'] },
    NL: { name: 'the Netherlands', words: ['netherlands', 'holland', 'dutch', 'amsterdam'] },
    IE: { name: 'Ireland', words: ['ireland', 'irish', 'dublin'] },
    NZ: { name: 'New Zealand', words: ['new zealand', 'auckland', 'wellington'] },
    CH: { name: 'Switzerland', words: ['switzerland', 'swiss', 'zurich', 'geneva'] },
    ES: { name: 'Spain', words: ['spain', 'spanish', 'madrid', 'barcelona'] },
    IT: { name: 'Italy', words: ['italy', 'italian', 'rome', 'milan'] },
    PT: { name: 'Portugal', words: ['portugal', 'portuguese', 'lisbon'] },
    SE: { name: 'Sweden', words: ['sweden', 'swedish', 'stockholm'] },
    SA: { name: 'Saudi Arabia', words: ['saudi', 'saudi arabia', 'riyadh', 'jeddah'] },
    QA: { name: 'Qatar', words: ['qatar', 'doha'] },
    MY: { name: 'Malaysia', words: ['malaysia', 'malaysian', 'kuala lumpur'] },
    PL: { name: 'Poland', words: ['poland', 'polish', 'warsaw'] },
    AT: { name: 'Austria', words: ['austria', 'austrian', 'vienna'] },
    BE: { name: 'Belgium', words: ['belgium', 'belgian', 'brussels'] },
    ZA: { name: 'South Africa', words: ['south africa', 'cape town', 'johannesburg'] },
    KR: { name: 'South Korea', words: ['south korea', 'korea', 'korean', 'seoul'] },
    BR: { name: 'Brazil', words: ['brazil', 'brazilian', 'sao paulo', 'rio'] },
    MX: { name: 'Mexico', words: ['mexico', 'mexican', 'mexico city'] },
    EU: { name: 'Europe (Schengen)', words: ['schengen', 'europe', 'european union'] },
  };
  function detectDestination(text) {
    const low = String(text || '').toLowerCase();
    for (const [code, info] of Object.entries(DESTINATIONS)) {
      if (info.words.some((word) => new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(low))) {
        return { code, ...info };
      }
    }
    const C = countryApi();
    if (C && typeof C.targets === 'function') {
      for (const region of C.targets()) {
        const name = String(region.name || '').toLowerCase();
        if (name && low.includes(name)) return { code: region.code, name: region.short || region.name };
      }
    }
    return null;
  }
  function syncTargetFromQuery(dest) {
    if (!dest || !dest.code) return;
    const C = countryApi();
    if (!C || typeof C.setTarget !== 'function') return;
    if (C.target() !== dest.code) C.setTarget(dest.code);
  }
  function detectPurpose(text) {
    const low = String(text || '').toLowerCase();
    if (/\b(study|student|university|college|course|phd|masters?)\b/.test(low)) return { service: 'immigration', journey: 'student-visa', label: 'study' };
    if (/\b(work visa|work permit|job|employment|employer|office)\b/.test(low)) return { service: 'immigration', journey: 'work-visa', label: 'work' };
    if (/\b(business|conference|trade fair|meeting|client|exhibition)\b/.test(low)) return { service: 'immigration', journey: 'business-visa', label: 'business' };
    if (/\b(relocat|moving|move abroad|first week|settle|settling)\b/.test(low)) return { service: 'travel', journey: 'relocation', label: 'relocation' };
    if (/\b(family|parents?|spouse|wife|husband|child|children|relative|visit my)\b/.test(low)) return { service: 'travel', journey: 'family-visit', label: 'family visit' };
    if (/\b(tax|return|refund|self.assessment|income tax)\b/.test(low)) return { service: 'tax', journey: 'tax-return', label: 'tax' };
    if (/\b(holiday|vacation|tourist|tourism|leisure)\b/.test(low)) return { service: 'travel', journey: 'leisure', label: 'holiday' };
    if (/\b(permanent|pr\b|residency)\b/.test(low)) return { service: 'immigration', journey: 'pr', label: 'permanent residency' };
    return null;
  }
  function setById(serviceId, journeyId) {
    const service = serviceById(serviceId);
    const journey = journeyById(service, journeyId);
    return service && journey ? { service, journey } : null;
  }
  function destinationLink(code, purpose) {
    const dest = DESTINATIONS[code];
    if (!dest || !dest.visa) return null;
    const label = purpose && /business/.test(purpose.label) ? `Official business visa page for ${dest.name}` : `Official visa page for ${dest.name}`;
    return { label, url: dest.visa, authority: 'Destination government or authorised visa centre', live: true };
  }
  function localCurator(text) {
    const dest = detectDestination(text);
    const purpose = detectPurpose(text);
    const pendingPurpose = chatState.pending && chatState.pending.purpose ? chatState.pending.purpose : null;
    const wanted = purpose || pendingPurpose || null;
    if (!wanted) {
      if (!chatState.pending && dest) chatState.pending = { dest };
      return {
        reply: dest
          ? `I set your target country to ${dest.name}. Is this a holiday, a family visit, a business trip, study, work or a move?`
          : 'Tell me where you are going and what you plan to do — a holiday, study, work, a family visit or a move.',
        sets: [],
        destination: dest ? dest.code : '',
      };
    }
    const set = setById(wanted.service, wanted.journey);
    if (!set) return { reply: 'I could not find a matching set in the library. You can build one from the templates below.', sets: [] };
    const chosenDest = dest || (chatState.pending && chatState.pending.dest) || null;
    return {
      reply: chosenDest
        ? `Target country set to ${chosenDest.name}. Here is a ${wanted.label} set with the templates in order and official links.`
        : `Here is the closest ${wanted.label} set. It has the usual documents, in order, and you can change the list on the next screen.`,
      sets: [{ serviceId: set.service.id, journeyId: set.journey.id, destination: chosenDest ? chosenDest.code : '' }],
      destination: chosenDest ? chosenDest.code : '',
    };
  }
  function curatorCatalog() {
    const rows = [];
    services().forEach((service) => {
      if (service.soon) return;
      journeysOf(service).forEach((journey) => {
        const docs = journeyDocs(journey).slice(0, 8).map(([type]) => typeDef(type).label).join(', ');
        rows.push(`${service.id}/${journey.id}: ${service.label} — ${journey.label} (${docs})`);
      });
    });
    return rows.join('\n').slice(0, 2600);
  }
  async function aiCurator(text) {
    if (!window.LocalAI || !LocalAI.ask) return null;
    let ready = !!LocalAI.ready;
    if (!ready) {
      try {
        ready = await Promise.race([
          LocalAI.checkOfflineReady(),
          new Promise((resolve) => setTimeout(() => resolve(false), 1200)),
        ]);
      } catch (err) { ready = false; }
    }
    if (!ready) return null;
    const dest = detectDestination(text);
    const catalog = curatorCatalog();
    const prompt = `Available sets:\n${catalog}\n\nUser: ${text}\nIssued in: ${countryName()}\nDestination: ${dest ? dest.name : targetName()}\nReply in exactly two lines:\nREPLY: one short friendly question or answer\nSETS: one or two ids from the list, separated by commas, or NONE`;
    try {
      const raw = await LocalAI.ask(prompt, {
        system: 'You are QuikTools\'s careful document set assistant. Choose only set ids that are in the supplied list. If the user has not said the purpose, ask one short question and answer SETS: NONE. Keep each line short. Never invent an id, link or form.',
        maxTokens: 120,
        timeout: 12000,
      });
      const replyMatch = raw.match(/^\s*REPLY\s*:\s*(.+)$/im);
      const setsMatch = raw.match(/^\s*SETS\s*:\s*(.+)$/im);
      if (!setsMatch) return null;
      const ids = String(setsMatch[1] || '').split(/[,;]+/).map((v) => v.trim()).filter((v) => v && !/^none$/i.test(v));
      const sets = ids.map((id) => {
        const [serviceId, journeyId] = id.split('/');
        const hit = setById(serviceId, journeyId);
        return hit ? { serviceId: hit.service.id, journeyId: hit.journey.id, destination: dest ? dest.code : '' } : null;
      }).filter(Boolean).slice(0, 2);
      if (!replyMatch && !sets.length) return null;
      return { reply: replyMatch ? replyMatch[1].trim() : 'Here are the closest sets I found.', sets };
    } catch (err) { return null; }
  }
  function chatBubbleHtml(message) {
    const avatar = message.role === 'user'
      ? '<span class="guide-chat-avatar is-user" aria-hidden="true">You</span>'
      : `<span class="guide-chat-avatar is-mascot" aria-label="Assistant">${mascotSvg('guide-chat-mascot', '')}</span>`;
    const setsHtml = message.role === 'assistant' && Array.isArray(message.sets) && message.sets.length
      ? `<div class="guide-chat-inline-sets">${message.sets.map(chatSetHtml).join('')}</div>`
      : '';
    return `<div class="guide-chat-msg is-${message.role}">
      ${avatar}
      <div class="guide-chat-bubble">
        <p>${esc(message.text)}</p>
        ${setsHtml}
      </div>
    </div>`;
  }
  function chatSetHtml(item) {
    const hit = setById(item.serviceId, item.journeyId);
    if (!hit) return '';
    const { service, journey } = hit;
    const docs = journeyDocs(journey);
    const dest = item.destination || (usesTarget(service) ? targetCode() : '');
    const forms = journeyForms(service, journey, dest);
    const official = destinationLink(item.destination, { label: journey.label });
    const links = forms.slice(0, 4).map((f) => ({ label: f.label, url: f.url, authority: f.authority }));
    if (official && !links.some((l) => l.url === official.url)) links.push(official);
    return `<article class="guide-chat-set">
      <div class="guide-chat-set-head">
        <span class="guide-chat-set-icon">${icon(service.icon || 'docs')}</span>
        <div><b>${esc(journey.label)}</b><small>${esc(service.label)} · ${docs.length} template${docs.length === 1 ? '' : 's'}${links.length ? ` · ${links.length} official link${links.length === 1 ? '' : 's'}` : ''}</small></div>
      </div>
      <ul>${docs.slice(0, 6).map(([type]) => `<li>${esc(typeDef(type).label)}</li>`).join('')}${docs.length > 6 ? `<li>and ${docs.length - 6} more</li>` : ''}</ul>
      ${links.length ? `<div class="guide-chat-links">${links.map((link) => `<a href="${esc(link.url)}" target="_blank" rel="noopener noreferrer" data-chat-link>${icon('globe')} ${esc(link.label)} <small>↗</small></a>`).join('')}</div>` : '<p class="guide-chat-note">No official portal is listed for this destination yet. Open the set and add the form you need.</p>'}
      <div class="guide-chat-set-foot">
        <span>${docs.length ? 'Templates are ready in your library.' : 'Choose templates on the next screen.'}</span>
        <a class="btn mini primary" href="#/guide/${esc(service.id)}/${esc(journey.id)}">Open set →</a>
      </div>
    </article>`;
  }
  function markChatLinks() {
    if (!document.querySelector('[data-chat-link]')) return;
    document.querySelectorAll('[data-chat-link]').forEach((link) => {
      if (link.dataset.checked) return;
      link.dataset.checked = '1';
      const url = link.getAttribute('href');
      try {
        fetch(url, { method: 'HEAD', mode: 'no-cors', cache: 'no-store' })
          .then(() => { link.classList.add('is-live'); })
          .catch(() => { /* the link still opens in a new tab */ });
      } catch (err) { /* offline: leave the link */ }
    });
  }
  function renderChat() {
    const shell = document.getElementById('guideChatShell');
    if (!shell) return;
    const active = chatState.messages.length > 0 || chatState.busy;
    shell.classList.toggle('is-active', active);
    shell.classList.toggle('is-idle', !active);

    const log = document.getElementById('guideChatLog');
    if (log) {
      log.hidden = !active;
      if (active) {
        const thinkingHtml = chatState.busy
          ? `<div class="guide-chat-msg is-assistant is-thinking">
              <span class="guide-chat-avatar is-mascot" aria-hidden="true">${mascotSvg('guide-chat-mascot', '')}</span>
              <div class="guide-chat-bubble"><p class="guide-chat-thinking"><span class="guide-typing-dots" aria-hidden="true"><i></i><i></i><i></i></span> Checking templates and official links…</p></div>
            </div>`
          : '';
        log.innerHTML = chatState.messages.map(chatBubbleHtml).join('') + thinkingHtml;
        log.scrollTop = log.scrollHeight;
        markChatLinks();
      } else {
        log.innerHTML = '';
      }
    }
    const resetBtn = document.querySelector('[data-action="guide-chat-reset"]');
    if (resetBtn) resetBtn.hidden = !active;
  }
  async function sendChatMessage(value) {
    const text = String(value || '').trim();
    if (!text || chatState.busy) return;
    const dest = detectDestination(text);
    if (dest) syncTargetFromQuery(dest);

    chatState.messages.push({ role: 'user', text: text.slice(0, 500) });
    if (/^(holiday|vacation|tourist|tourism|leisure)$/i.test(text)) {
      chatState.pending = { ...(chatState.pending || {}), purpose: { service: 'travel', journey: 'leisure', label: 'holiday' } };
    }
    const local = localCurator(text);
    chatState.busy = true; chatState.suggestions = [];
    renderChat();
    const input = document.querySelector('[data-guide-chat]');
    if (input) input.value = '';

    const ai = await aiCurator(text);
    const result = ai && (ai.sets.length || !local.sets.length) ? ai : local;
    chatState.busy = false;
    const sets = Array.isArray(result.sets) ? result.sets : [];
    chatState.messages.push({ role: 'assistant', text: result.reply || 'Tell me a little more.', sets });
    chatState.suggestions = sets;
    if (!sets.length) {
      if (dest) chatState.pending = { ...(chatState.pending || {}), dest };
    } else {
      chatState.pending = null;
    }
    renderChat();
  }

  function guideHome() {
    const packs = sortedPacks();
    const isActive = chatState.messages.length > 0 || chatState.busy;
    const tMeta = targetMeta();
    return `
    <div class="page guide-page">
      <section class="guide-chat-shell ${isActive ? 'is-active' : 'is-idle'}" id="guideChatShell" aria-label="Set curator chat">
        <div class="guide-chat-topbar">
          <div class="guide-chat-brand">
            <span class="guide-chat-brand-ico">${mascotSvg('guide-chat-mascot', '')}</span>
            <div>
              <strong>Guided Setup Assistant</strong>
              <small>${tMeta.code ? `${esc(tMeta.flag)} Target: ${esc(tMeta.name)}` : '🌐 Target auto-detected from your query'}</small>
            </div>
          </div>
          <button class="btn mini ghost" type="button" data-action="guide-chat-reset" ${isActive ? '' : 'hidden'}>New chat</button>
        </div>

        <div class="guide-chat-idle-head">
          <div class="guide-hero-pet">${mascotSvg('', "Tell me what we're making.")}</div>
          <p class="kicker">Guided setup</p>
          <h1>What document set are you planning?</h1>
          <p class="lede">Describe your trip, visa, relocation, or tax filing. Your target country sets automatically from your message.</p>
        </div>

        <div class="guide-chat-log" id="guideChatLog" aria-live="polite" ${isActive ? '' : 'hidden'}></div>

        <div class="guide-chat-compose-wrap">
          <div class="guide-chat-compose">
            <textarea rows="1" data-guide-chat placeholder="Message QuikTools — e.g. I am travelling to China for a holiday…" aria-label="Describe the document set you need" autocomplete="off" maxlength="500"></textarea>
            <button class="btn primary guide-chat-send-btn" type="button" data-action="guide-chat-send" aria-label="Send message">
              <span>Ask</span>
              <svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>
            </button>
          </div>

          <div class="guide-chat-tiles" aria-label="Starter suggestions">
            <button type="button" class="guide-chat-tile" data-action="guide-chat-fill" data-chat-text="I am travelling to China for a holiday">
              <span class="gct-ico">${icon('plane')}</span>
              <b>Holiday in China</b>
              <small>Tourist visa letters, itinerary &amp; funds</small>
            </button>
            <button type="button" class="guide-chat-tile" data-action="guide-chat-fill" data-chat-text="I am moving to Singapore for a new job">
              <span class="gct-ico">${icon('briefcase')}</span>
              <b>Work move to Singapore</b>
              <small>Employment pass &amp; first-week pack</small>
            </button>
            <button type="button" class="guide-chat-tile" data-action="guide-chat-fill" data-chat-text="My daughter is starting university in the UK">
              <span class="gct-ico">${icon('cap')}</span>
              <b>Student visa in the UK</b>
              <small>Admission, sponsor &amp; financial proof</small>
            </button>
            <button type="button" class="guide-chat-tile" data-action="guide-chat-fill" data-chat-text="I need a set for my income tax return">
              <span class="gct-ico">${icon('receipt')}</span>
              <b>Income tax return</b>
              <small>Slips, certificates &amp; filing checklist</small>
            </button>
          </div>
        </div>

        <p class="guide-chat-foot">Uses templates in this library and official links. Nothing you type is uploaded.</p>

        <div class="guide-chat-extra">
          ${regionContext(null)}

          ${packs.length ? `
          <section class="guide-block">
            <div class="guide-block-head">
              <div><h2>Continue a set</h2><p>Your progress autosaves locally so you can stop and come back.</p></div>
              <span class="guide-count">${packs.length} set${packs.length === 1 ? '' : 's'}</span>
            </div>
            <div class="guide-pack-list">
              ${packs.slice(0, 4).map(packRow).join('')}
            </div>
          </section>` : ''}

          <p class="guide-self-pick">
            Prefer to pick a set yourself?
            <a href="#/guide/browse">Browse guided sets →</a>
            <span aria-hidden="true">·</span>
            <a href="#/guide/custom">Build a custom set →</a>
          </p>
        </div>
      </section>
    </div>`;
  }

  function browseServicesView() {
    const active = services().filter((s) => !s.soon && journeysOf(s).length);
    const crumbs = JSON.stringify([['#/guide', 'Guided setup'], ['', 'Pick a set yourself']]);
    return `
    <div class="page guide-page" data-crumbs="${esc(crumbs)}">
      <header class="guide-head">
        <span class="guide-head-icon">${icon('docs')}</span>
        <div>
          <p class="kicker">Guided setup</p>
          <h1>Pick a set yourself</h1>
          <p class="lede">Choose a category below, or <a href="#/guide/custom">build a custom set</a> from any templates in the library.</p>
        </div>
      </header>
      ${regionContext(null)}
      <div class="guide-svc-grid">
        ${active.map((s) => guideServiceCard(s)).join('')}
        <a class="guide-svc is-custom-set" href="#/guide/custom">
          <span class="guide-svc-icon">${icon('sparkle')}</span>
          <div class="guide-svc-copy">
            <h3>Build your own set</h3>
            <p>Pick any templates from the library, in any mix, and name the set yourself.</p>
            <span class="guide-svc-meta">Manual create · no chat needed</span>
          </div>
          <span class="guide-svc-arrow">→</span>
        </a>
      </div>
    </div>`;
  }

  function guideServiceCard(service) {
    const journeys = journeysOf(service);
    const total = new Set(journeys.flatMap((j) => journeyDocs(j).map(([type]) => type))).size;
    const destination = service.id === 'immigration' && targetCode() ? ` · for ${targetMeta().name}` : '';
    return `
      <a class="guide-svc" href="#/guide/${esc(service.id)}">
        <span class="guide-svc-icon">${icon(service.icon || 'docs')}</span>
        <div class="guide-svc-copy">
          <h3>${esc(service.label)}</h3>
          <p>${esc(service.note || '')}</p>
          <span class="guide-svc-meta">${journeys.length} set${journeys.length === 1 ? '' : 's'} · ${total} documents${esc(destination)}</span>
        </div>
        <span class="guide-svc-arrow">→</span>
      </a>`;
  }

  function packRow(pack) {
    const p = progress(pack);
    const service = serviceById(pack.service);
    const j = journeyById(service, pack.journey);
    const scope = j ? j.label : 'Custom set';
    const destination = packTarget(pack) ? targetMeta(packTarget(pack)).name : '';
    return `
      <a class="guide-pack-row" href="#/set/${esc(pack.id)}">
        <span class="gpr-ring" style="--pct:${p.pct}"><b>${p.done}/${p.total}</b></span>
        <span class="gpr-copy">
          <b>${esc(pack.label || 'Document set')}</b>
          <small>${service ? esc(service.label) + ' · ' : ''}${esc(scope)}${destination ? ' · ' + esc(destination) : ''} · ${esc(personLabel(pack.personId))}</small>
          <span class="gpr-bar"><i style="width:${p.pct}%"></i></span>
        </span>
        <span class="gpr-go">${p.done === p.total ? 'Open' : 'Resume'} →</span>
      </a>`;
  }

  function serviceView(service) {
    if (!service) return missingView('service');
    const journeys = journeysOf(service);
    const crumbs = JSON.stringify([['#/guide', 'Guided setup'], ['', service.label]]);
    return `
    <div class="page guide-page" data-crumbs="${esc(crumbs)}">
      <header class="guide-head">
        <span class="guide-head-icon">${icon(service.icon || 'docs')}</span>
        <div>
          <p class="kicker">${esc(service.label)}</p>
          <h1>Which set is it?</h1>
          <p class="lede">${esc(service.note || '')} Pick the closest match — you can add or remove documents on the next step, or build a set of your own.</p>
        </div>
      </header>
      ${regionContext(service)}
      <div class="guide-journey-grid">
        ${journeys.map((j) => {
          const docs = journeyDocs(j);
          return `<a class="guide-journey" href="#/guide/${esc(service.id)}/${esc(j.id)}">
            <span class="gj-scene">
              ${setScene(j.id, { size: 'card', say: false })}
              <span class="gj-count">${docs.length}<small>docs</small></span>
            </span>
            <span class="gj-copy">
              <b>${esc(j.label)}</b>
              <p>${esc(j.note || '')}</p>
              <span class="gj-hint">${docs.slice(0, 4).map(([t]) => esc(typeDef(t).label)).join(' · ')}${docs.length > 4 ? ' …' : ''}</span>
            </span>
            <span class="guide-svc-arrow">→</span>
          </a>`;
        }).join('') || `<div class="guide-empty">${mascotScene({ compact: true, title: 'No sets for these regions yet', copy: 'Adjust your region or destination above, or build a set from the library yourself.' })}</div>`}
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
    const prefer = usesTarget(service) ? targetCode() : '';
    const forms = journeyForms(service, journey, prefer);
    const totalItems = docs.length + forms.length;
    const person = ws.team[0] || { id: '', name: '' };
    const savedFor = (type) => ws.docs.filter((d) => d.type === type && d.employeeId === person.id).length;
    const crumbs = JSON.stringify([['#/guide', 'Guided setup'], ['#/guide/' + service.id, service.label], ['', journey.label]]);
    return `
    <div class="page guide-page" data-crumbs="${esc(crumbs)}">
      <header class="guide-head guide-head-scene-row">
        <span class="guide-head-icon">${icon(service.icon || 'docs')}</span>
        <div>
          <p class="kicker">${esc(service.label)} · ${esc(journey.label)}</p>
          <h1>Pick the documents you need.</h1>
          <p class="lede">${esc(journey.note || '')} Everything is ticked by default — untick what does not apply. Quik will put the rest into one set.</p>
        </div>
        <div class="guide-head-scene">${setScene(journey.id)}</div>
      </header>
      ${regionContext(service)}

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
                <small>${forms.length} item${forms.length === 1 ? '' : 's'} you file on a government site · ${esc(prefer ? targetName() : countryName())} links first</small>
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
    const crumbs = JSON.stringify([['#/guide', 'Guided setup'], ['', 'Build your own set']]);

    return `
    <div class="page guide-page" data-crumbs="${esc(crumbs)}">
      <header class="guide-head guide-head-scene-row">
        <span class="guide-head-icon">${icon('sparkle')}</span>
        <div>
          <p class="kicker">Custom set</p>
          <h1>Build a set your way.</h1>
          <p class="lede">Mix documents from any service, name the set, and they open in the editor in this order. ${types.length} templates available.</p>
        </div>
        <div class="guide-head-scene">${setScene('custom')}</div>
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
    <div class="page guide-page pack-page" data-crumbs="${esc(JSON.stringify(crumbs))}">
      <header class="guide-head pack-head">
        <div>
          <p class="kicker">${custom ? 'Custom set' : esc(service.label) + (journey ? ' · ' + esc(journey.label) : '')}${packTarget(pack) ? ' · ' + esc(targetMeta(packTarget(pack)).name) : ''}</p>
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
          <div class="pack-progress-scene">${setScene(custom ? 'custom' : journey.id, { size: 'mini', say: false })}</div>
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

      ${forms.length ? `<p class="pack-form-note">${icon('globe')} Official forms open on the authority’s own site. QuikTools links to them and tracks them in the set — it never asks for or stores your government login.</p>` : ''}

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
      copy: 'It may have been deleted or renamed. Quik can start a fresh one.',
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
    const target = usesTarget(service) ? targetCode() : '';
    const picked = Array.from(document.querySelectorAll('[data-guide-doc]'))
      .filter((input) => input.checked)
      .map((input) => input.value)
      .filter((type) => DOC_TYPES[type]);
    const pickedForms = Array.from(document.querySelectorAll('[data-guide-form]'))
      .filter((input) => input.checked)
      .map((input) => formById(input.value, target, countryCode()))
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
      target,
      docIds: [],
      forms: pickedForms.map((f) => ({
        id: f.id, label: f.label, authority: f.authority, url: f.url,
        notes: f.notes, category: f.category, links: f.links, done: false,
      })),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const destination = target ? targetMeta() : null;
    picked.forEach((type, order) => {
      const doc = makeDoc(type, employeeId, { packId: pack.id, packOrder: order, packDone: false });
      if (ws.prefs.autoRef) doc.refNo = suggestRef(ws, type);
      if (!doc.place) doc.place = ws.brand.city || '';
      if (destination) {
        const defs = typeDef(type).fields || [];
        [['destination', destination.short], ['destinationCountry', destination.short], ['country', destination.name]]
          .forEach(([key, value]) => {
            const field = defs.find((entry) => entry.k === key);
            if (!field) return;
            const current = doc.fields[key];
            if (current === undefined || current === '' || current === field.def) doc.fields[key] = value;
          });
      }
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

  function onChange(target) {
    if (!target || !target.matches) return false;
    const C = countryApi();
    if (C && target.matches('[data-guide-user-region]')) {
      C.set(target.value);
      return true;
    }
    if (C && target.matches('[data-guide-target-region]')) {
      C.setTarget(target.value);
      return true;
    }
    return false;
  }

  function handles(view) { return view === 'guide' || view === 'pack'; }

  function journeyAvailable(serviceId, journeyId) {
    const journey = journeyById(serviceById(serviceId), journeyId);
    return !!journey && journeyVisible(journey, serviceId);
  }

  function mount(route, app) {
    document.removeEventListener('keydown', onGuideKey);
    document.addEventListener('keydown', onGuideKey);
    if (route.view === 'pack') {
      app.innerHTML = packView(route.id);
    } else if (!route.service) {
      app.innerHTML = guideHome();
      renderChat();
    } else if (route.service === 'browse') {
      app.innerHTML = browseServicesView();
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
    if (action === 'guide-chat-send') {
      const input = document.querySelector('[data-guide-chat]');
      sendChatMessage(input ? input.value : '');
      return true;
    }
    if (action === 'guide-chat-fill') {
      const text = el.dataset.chatText || '';
      if (text) sendChatMessage(text);
      return true;
    }
    if (action === 'guide-chat-reset') {
      chatState.messages = [];
      chatState.suggestions = [];
      chatState.pending = null;
      chatState.busy = false;
      renderChat();
      const input = document.querySelector('[data-guide-chat]');
      if (input) input.focus();
      return true;
    }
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

  function onGuideKey(e) {
    if (e.key === 'Enter' && !e.shiftKey && e.target && e.target.matches && e.target.matches('[data-guide-chat]')) {
      e.preventDefault();
      sendChatMessage(e.target.value);
    }
  }

  function onInput(target) {
    if (!target || !target.matches) return false;
    if (target.matches('[data-guide-all]')) { toggleAll(target); return true; }
    if (target.matches('[data-guide-search]')) { filterCustom(target.value); return true; }
    if (target.matches('[data-guide-doc]') || target.matches('[data-guide-form]')) { updateCount(); return true; }
    return false;
  }

  window.GuideUI = { handles, mount, onAction, onInput, onChange, packBar, packRail, packById, docsOf, progress, journeyAvailable, featured: featuredSets, scene: setScene };
})();
