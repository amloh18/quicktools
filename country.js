/* ============================================================
   QuickDoc tools — regions
   Two choices: the region issuing documents and the destination
   they are generated for. The list is served by the VPS from the
   regions table; the bundled list keeps static hosting working.
   ============================================================ */
'use strict';

(function () {
  const KEY = 'quickdoc-country-v1';
  const TARGET_KEY = 'quickdoc-target-country-v1';
  const DEFAULT = 'IN';

  const FALLBACK = [
    { code: 'IN', name: 'India', short: 'India', flag: '🇮🇳', user: true, target: false, sort: 10 },
    { code: 'US', name: 'United States', short: 'the United States', flag: '🇺🇸', user: true, target: true, sort: 20 },
    { code: 'GB', name: 'United Kingdom', short: 'the United Kingdom', flag: '🇬🇧', user: true, target: true, sort: 30 },
    { code: 'CA', name: 'Canada', short: 'Canada', flag: '🇨🇦', user: true, target: true, sort: 40 },
    { code: 'AU', name: 'Australia', short: 'Australia', flag: '🇦🇺', user: true, target: true, sort: 50 },
    { code: 'AE', name: 'United Arab Emirates', short: 'the UAE', flag: '🇦🇪', user: true, target: true, sort: 60 },
    { code: 'SG', name: 'Singapore', short: 'Singapore', flag: '🇸🇬', user: true, target: true, sort: 70 },
    { code: 'DE', name: 'Germany', short: 'Germany', flag: '🇩🇪', user: true, target: true, sort: 80 },
    { code: 'NZ', name: 'New Zealand', short: 'New Zealand', flag: '🇳🇿', user: true, target: true, sort: 90 },
    { code: 'IE', name: 'Ireland', short: 'Ireland', flag: '🇮🇪', user: false, target: true, sort: 100 },
    { code: 'NL', name: 'Netherlands', short: 'the Netherlands', flag: '🇳🇱', user: false, target: true, sort: 110 },
    { code: 'FR', name: 'France', short: 'France', flag: '🇫🇷', user: false, target: true, sort: 120 },
    { code: 'EU', name: 'Europe (Schengen)', short: 'Europe', flag: '🇪🇺', user: false, target: true, sort: 130 },
    { code: 'JP', name: 'Japan', short: 'Japan', flag: '🇯🇵', user: true, target: true, sort: 140 },
    { code: 'CH', name: 'Switzerland', short: 'Switzerland', flag: '🇨🇭', user: true, target: true, sort: 150 },
    { code: 'ES', name: 'Spain', short: 'Spain', flag: '🇪🇸', user: false, target: true, sort: 160 },
    { code: 'IT', name: 'Italy', short: 'Italy', flag: '🇮🇹', user: false, target: true, sort: 170 },
    { code: 'PT', name: 'Portugal', short: 'Portugal', flag: '🇵🇹', user: false, target: true, sort: 180 },
    { code: 'SE', name: 'Sweden', short: 'Sweden', flag: '🇸🇪', user: false, target: true, sort: 190 },
    { code: 'SA', name: 'Saudi Arabia', short: 'Saudi Arabia', flag: '🇸🇦', user: true, target: true, sort: 200 },
    { code: 'QA', name: 'Qatar', short: 'Qatar', flag: '🇶🇦', user: true, target: true, sort: 210 },
    { code: 'MY', name: 'Malaysia', short: 'Malaysia', flag: '🇲🇾', user: true, target: true, sort: 220 },
    { code: 'TH', name: 'Thailand', short: 'Thailand', flag: '🇹🇭', user: false, target: true, sort: 230 },
    { code: 'CN', name: 'China', short: 'China', flag: '🇨🇳', user: false, target: true, sort: 235 },
    { code: 'PL', name: 'Poland', short: 'Poland', flag: '🇵🇱', user: false, target: true, sort: 240 },
    { code: 'AT', name: 'Austria', short: 'Austria', flag: '🇦🇹', user: false, target: true, sort: 250 },
    { code: 'BE', name: 'Belgium', short: 'Belgium', flag: '🇧🇪', user: false, target: true, sort: 260 },
    { code: 'ZA', name: 'South Africa', short: 'South Africa', flag: '🇿🇦', user: true, target: true, sort: 270 },
    { code: 'KR', name: 'South Korea', short: 'South Korea', flag: '🇰🇷', user: false, target: true, sort: 280 },
    { code: 'BR', name: 'Brazil', short: 'Brazil', flag: '🇧🇷', user: true, target: true, sort: 290 },
    { code: 'MX', name: 'Mexico', short: 'Mexico', flag: '🇲🇽', user: true, target: true, sort: 300 },
  ];

  const up = (value) => String(value || '').toUpperCase();
  let regions = FALLBACK.slice();
  let byCode = new Map(regions.map((region) => [region.code, region]));
  const state = { booted: false, code: '', source: '', target: '', targetSource: '' };

  const userRegion = (code) => {
    const region = byCode.get(up(code));
    return !!(region && region.user);
  };
  const targetRegion = (code) => {
    const region = byCode.get(up(code));
    return !!(region && region.target);
  };
  const defaultMeta = () => byCode.get(DEFAULT) || regions.find((region) => region.user) || FALLBACK[0];

  function normalizeRegion(row) {
    const code = up(row && row.code);
    if (!code) return null;
    return {
      code,
      name: String(row.name || code),
      short: String(row.short || row.short_name || row.name || code),
      flag: String(row.flag || ''),
      user: row.user !== undefined ? Boolean(row.user) : Boolean(row.user_region),
      target: row.target !== undefined ? Boolean(row.target) : Boolean(row.target_region),
      sort: Number(row.sort !== undefined ? row.sort : row.sort_order) || 100,
    };
  }

  async function loadRegions() {
    try {
      const response = await fetch('/api/regions', {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      });
      if (!response.ok) return;
      const data = await response.json();
      const list = (Array.isArray(data && data.regions) ? data.regions : [])
        .map(normalizeRegion)
        .filter(Boolean);
      if (!list.length) return;
      regions = list.sort((a, b) => a.sort - b.sort);
      byCode = new Map(regions.map((region) => [region.code, region]));
    } catch { /* offline or static hosting: keep the bundled list */ }
  }

  function stored(key, valid) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return '';
      const data = JSON.parse(raw);
      const code = up(data && data.code);
      return valid(code) ? code : '';
    } catch {
      return '';
    }
  }

  function persist(key, code) {
    try {
      localStorage.setItem(key, JSON.stringify({ code, savedAt: new Date().toISOString() }));
    } catch { /* ignore */ }
  }

  function announce() {
    window.dispatchEvent(new CustomEvent('qd:country', {
      detail: { code: state.code, source: state.source, target: state.target },
    }));
  }

  function announceTarget() {
    window.dispatchEvent(new CustomEvent('qd:target', {
      detail: { code: state.target, source: state.targetSource, user: state.code },
    }));
  }

  function applyUser(code, source) {
    state.code = userRegion(code) ? up(code) : (userRegion(DEFAULT) ? DEFAULT : (regions.find((r) => r.user) || FALLBACK[0]).code);
    state.source = source || state.source || 'default';
  }

  function applyTarget(code, source) {
    state.target = targetRegion(code) ? up(code) : '';
    state.targetSource = source || state.targetSource || '';
  }

  function localeCode() {
    const tags = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language || ''];
    for (const tag of tags) {
      const match = String(tag || '').match(/[-_]([A-Za-z]{2})$/);
      if (match && userRegion(match[1])) return up(match[1]);
    }
    return '';
  }

  async function detectUser() {
    let detected = '';
    let source = 'ip';
    try {
      const response = await fetch('/api/geo', {
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      });
      if (response.ok) {
        const data = await response.json();
        if (userRegion(data && data.country)) detected = up(data.country);
        else if (data && data.source === 'locale') source = 'locale';
      }
    } catch { /* offline or an older server: use the browser language */ }

    if (!detected) {
      const local = localeCode();
      if (local) {
        detected = local;
        source = 'locale';
      }
    }
    return { detected, source };
  }

  async function boot() {
    if (state.booted) return state.code;
    state.booted = true;
    await loadRegions();

    const saved = stored(KEY, userRegion);
    if (saved) {
      applyUser(saved, 'saved');
    } else {
      const { detected, source } = await detectUser();
      applyUser(detected || DEFAULT, detected ? source : 'default');
    }

    const savedTarget = stored(TARGET_KEY, targetRegion);
    if (savedTarget) applyTarget(savedTarget, 'saved');

    announce();
    announceTarget();
    return state.code;
  }

  function set(code) {
    if (!userRegion(code)) return state.code;
    applyUser(code, 'manual');
    persist(KEY, state.code);
    announce();
    return state.code;
  }

  function setTarget(code) {
    const next = up(code);
    if (next && !targetRegion(next)) return state.target;
    applyTarget(next, 'manual');
    persist(TARGET_KEY, state.target);
    announceTarget();
    return state.target;
  }

  function reset() {
    try {
      localStorage.removeItem(KEY);
      localStorage.removeItem(TARGET_KEY);
    } catch { /* ignore */ }
    state.booted = false;
    return state.code;
  }

  const get = () => state.code || stored(KEY, userRegion) || DEFAULT;
  const target = () => state.target || '';

  const meta = (code) => byCode.get(up(code || get())) || defaultMeta();

  function targetMeta(code) {
    const value = code === undefined ? target() : up(code);
    if (!value) {
      return { code: '', name: 'Any country', short: 'any country', flag: '🌐', user: false, target: true, sort: 0 };
    }
    return byCode.get(value) || { code: value, name: value, short: value, flag: '', user: false, target: true, sort: 100 };
  }

  function matches(journey) {
    const list = journey && journey.countries;
    if (!Array.isArray(list) || !list.length) return true;
    return list.map(up).includes(get());
  }

  function matchesTarget(journey) {
    const list = journey && journey.targets;
    if (!Array.isArray(list) || !list.length) return true;
    if (!target()) return true;
    return list.map(up).includes(target());
  }

  function sourceNote() {
    if (state.source === 'manual') return `Chosen on this device · sets follow ${meta().short}`;
    if (state.source === 'saved') return `Saved on this device · sets follow ${meta().short}`;
    if (state.source === 'ip') return `Detected from your network · sets for ${meta().short}`;
    if (state.source === 'locale') return `From your browser language · sets for ${meta().short}`;
    return `Region not detected · showing sets for ${meta().short}`;
  }

  function targetNote() {
    if (!target()) return 'No destination chosen · every supported country is listed';
    return `Documents are generated for ${targetMeta().short}`;
  }

  window.QDCountry = {
    KEY, TARGET_KEY,
    boot, get, set, setTarget, reset,
    target, matches, matchesTarget,
    meta, targetMeta, sourceNote, targetNote,
    state,
    label: () => meta().name,
    countries: () => regions.filter((region) => region.user),
    targets: () => regions.filter((region) => region.target),
    codes: () => regions.filter((region) => region.user).map((region) => region.code),
  };
})();
