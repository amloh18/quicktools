/* ============================================================
   QuickDoc tools — side panel ad slots
   Ads load only when a publisher id is configured. Configure with
   server env (GOOGLE_ADS_SCRIPT / GOOGLE_ADS_CLIENT and ad unit ids),
   or set window.QUICKDOC_ADS = { script, client, slots } for static hosts.
   ============================================================ */
'use strict';

(function () {
  let config = null;
  let loading = null;

  function normalise(raw) {
    const ads = (raw && raw.ads) || raw || {};
    const slots = ads.slots || {};
    const script = String(ads.script || ads.link || ads.scriptUrl || '').trim();
    let client = String(ads.client || ads.publisher || '').trim();
    if (!client && script) {
      const match = /[?&]client=([^&]+)/.exec(script);
      if (match) client = decodeURIComponent(match[1]);
    }
    return {
      client,
      script: script || (client ? 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(client) : ''),
      slots: {
        rail: String(slots.rail || ads.railSlot || '').trim(),
        page: String(slots.page || ads.pageSlot || '').trim(),
        float: String(slots.float || ads.floatSlot || slots.page || ads.pageSlot || slots.rail || ads.railSlot || '').trim(),
      },
    };
  }

  function consentAllows() {
    return Boolean(window.QDConsent && typeof window.QDConsent.allowsAds === 'function' && window.QDConsent.allowsAds());
  }

  async function loadConfig() {
    if (config) return config;
    let raw = window.QUICKDOC_ADS || null;
    if (!raw && /^https?:$/.test(location.protocol)) {
      try {
        const res = await fetch('/api/config', { headers: { Accept: 'application/json' }, cache: 'no-store' });
        const type = res.headers.get('content-type') || '';
        if (res.ok && type.includes('json')) raw = await res.json();
      } catch (err) { /* static hosting without the API */ }
    }
    const meta = document.querySelector('meta[name="google-ads-client"]');
    if ((!raw || !((raw.ads || raw).client)) && meta && meta.content) {
      raw = Object.assign({}, raw || {}, { client: meta.content });
    }
    config = normalise(raw);
    return config;
  }

  function loadScript(src) {
    if (!src) return Promise.resolve();
    if (document.querySelector('script[data-qd-ads], script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]')) {
      return Promise.resolve();
    }
    if (loading) return loading;
    loading = new Promise((resolve) => {
      const tag = document.createElement('script');
      tag.async = true;
      tag.crossOrigin = 'anonymous';
      tag.dataset.qdAds = '1';
      tag.src = src;
      tag.onload = () => resolve();
      tag.onerror = () => resolve();
      document.head.appendChild(tag);
    });
    return loading;
  }

  function clearSlot(el) {
    /* No fake placeholder boxes: an empty slot stays hidden until a real unit exists. */
    el.innerHTML = '';
    el.hidden = true;
    el.dataset.adState = 'empty';
  }

  function mount(el, cfg) {
    const key = el.dataset.adSlot || 'rail';
    const slot = cfg.slots[key] || (key === 'float' ? (cfg.slots.page || cfg.slots.rail) : '') || '';
    if (!cfg.client || !slot || !consentAllows()) { clearSlot(el); return; }
    el.innerHTML = '';
    el.hidden = false;
    const ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.style.display = 'block';
    ins.dataset.adClient = cfg.client;
    ins.dataset.adSlot = slot;
    ins.dataset.adFormat = 'auto';
    ins.dataset.fullWidthResponsive = 'true';
    el.appendChild(ins);
    el.dataset.adState = 'mounted';
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (err) { /* the script may be blocked */ }
  }

  /* ---------------- bottom floating Google Ad card (less frequent, 5s close delay) ---------------- */
  const FLOAT_KEY = 'qd.float-ad-v1';
  const FLOAT_GAP = 15 * 60 * 1000;
  const FLOAT_DWELL = 45000;
  const CLOSE_DELAY = 5000;
  let floatCard = null;
  let floatTimer = 0;
  let closeTimer = 0;
  let floatWaitTimer = 0;
  let floatClosable = false;

  function loadFloatState() {
    try {
      const raw = JSON.parse(localStorage.getItem(FLOAT_KEY) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch (err) { return {}; }
  }

  function saveFloatState(next) {
    try { localStorage.setItem(FLOAT_KEY, JSON.stringify(next)); } catch (err) { /* storage blocked */ }
  }

  function floatDue() {
    const view = (document.body.dataset.view || '').trim();
    if (!view || ['home', 'login', 'signup', 'share'].includes(view)) return false;
    const state = loadFloatState();
    return !state.last || Date.now() - Number(state.last) > FLOAT_GAP;
  }

  function floatBusy() {
    return Boolean(document.querySelector('.modal-backdrop, .doc-drawer, body.modal-open'));
  }

  function closeFloat() {
    clearTimeout(closeTimer);
    if (!floatCard) return;
    const node = floatCard;
    floatCard = null;
    floatClosable = false;
    node.classList.add('is-out');
    setTimeout(() => node.remove(), 260);
  }

  async function showFloat() {
    if (floatCard || !floatDue() || !consentAllows()) return;
    if (floatBusy()) {
      clearTimeout(floatWaitTimer);
      floatWaitTimer = setTimeout(showFloat, 15000);
      return;
    }
    const cfg = await loadConfig();
    if (!cfg.client || !cfg.slots.float) return;
    if (floatCard || !floatDue() || floatBusy()) return;
    if (cfg.client && cfg.script) await loadScript(cfg.script);

    saveFloatState({ last: Date.now(), seen: Number(loadFloatState().seen || 0) + 1 });
    floatClosable = false;

    const el = document.createElement('aside');
    el.className = 'ad-float';
    el.setAttribute('role', 'complementary');
    el.setAttribute('aria-label', 'Advertisement');
    el.innerHTML = `
      <div class="ad-float-head">
        <span>Sponsored</span>
        <button class="ad-float-close" type="button" aria-label="Close advertisement" data-ad-float-close hidden>×</button>
      </div>
      <div class="ad-slot ad-float-slot" data-ad-slot="float"></div>`;
    document.body.appendChild(el);
    floatCard = el;
    const slotEl = el.querySelector('.ad-float-slot');
    if (slotEl) mount(slotEl, cfg);
    requestAnimationFrame(() => el.classList.add('is-on'));

    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      if (!floatCard) return;
      floatClosable = true;
      const btn = floatCard.querySelector('[data-ad-float-close]');
      if (btn) {
        btn.hidden = false;
        btn.classList.add('is-ready');
      }
    }, CLOSE_DELAY);
  }

  function scheduleFloat() {
    clearTimeout(floatTimer);
    if (floatCard || !floatDue()) return;
    floatTimer = setTimeout(showFloat, FLOAT_DWELL);
  }

  let scheduled = 0;
  async function hydrate() {
    const boxes = Array.from(document.querySelectorAll('.ad-slot[data-ad-slot]'));
    if (!boxes.length) return;
    if (!consentAllows()) { boxes.forEach(clearSlot); return; }
    const cfg = await loadConfig();
    if (cfg.client && cfg.script && (cfg.slots.rail || cfg.slots.page)) await loadScript(cfg.script);
    boxes.forEach((el) => {
      if (el.dataset.adState === 'mounted') return;
      mount(el, cfg);
    });
  }

  function schedule() {
    clearTimeout(scheduled);
    scheduled = setTimeout(hydrate, 60);
  }

  function onConsent(event) {
    if (event && event.detail && event.detail.granted) {
      schedule();
      scheduleFloat();
    }
  }
  window.addEventListener('qd:consent', onConsent);

  function boot() {
    schedule();
    scheduleFloat();
    document.addEventListener('click', (event) => {
      const close = event.target.closest('[data-ad-float-close]');
      if (close && floatClosable) closeFloat();
    }, true);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && floatCard && floatClosable) closeFloat();
    });
    window.addEventListener('hashchange', scheduleFloat);
    if (window.MutationObserver) {
      const app = document.getElementById('app');
      if (app) new MutationObserver(() => schedule()).observe(app, { childList: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.QDAds = { hydrate, refresh: schedule, config: loadConfig };
})();
