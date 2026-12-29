/* ============================================================
   QuikTools — consent gate for third-party services
   Google AdSense loads with Google Consent Mode defaults set to
   denied (ad storage, ad user data, ad personalisation). Google
   Fonts and personalised ads only start after the visitor agrees.
   The choice is stored in localStorage under qd_consent.
   ============================================================ */
'use strict';

(function () {
  const KEY = 'qd_consent';
  const FONT_URL = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700&display=swap';

  /* Google Consent Mode v2: denied until the visitor accepts. The external
     AdSense script reads this queue when it loads. */
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function gtag() { window.dataLayer.push(arguments); };
  window.gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
  });

  function readChoice() {
    try { return localStorage.getItem(KEY) || ''; } catch (err) { return ''; }
  }

  function writeChoice(value) {
    try { localStorage.setItem(KEY, value); } catch (err) { /* storage blocked */ }
  }

  function allowsAds() {
    return readChoice() === 'granted';
  }

  function grantConsent() {
    window.gtag('consent', 'update', {
      ad_storage: 'granted',
      ad_user_data: 'granted',
      ad_personalization: 'granted',
      analytics_storage: 'denied',
    });
  }

  function loadFonts() {
    if (document.querySelector('link[data-qd-fonts]')) return;
    const pre = document.createElement('link');
    pre.rel = 'preconnect';
    pre.href = 'https://fonts.googleapis.com';
    pre.dataset.qdFonts = '1';
    const preFont = document.createElement('link');
    preFont.rel = 'preconnect';
    preFont.href = 'https://fonts.gstatic.com';
    preFont.crossOrigin = 'anonymous';
    preFont.dataset.qdFonts = '1';
    const sheet = document.createElement('link');
    sheet.rel = 'stylesheet';
    sheet.href = FONT_URL;
    sheet.dataset.qdFonts = '1';
    document.head.append(pre, preFont, sheet);
  }

  function apply(choice, announce) {
    if (choice === 'granted') {
      grantConsent();
      loadFonts();
      if (announce) window.dispatchEvent(new CustomEvent('qd:consent', { detail: { granted: true } }));
    }
  }

  function removeBanner() {
    const el = document.getElementById('qdConsent');
    if (el) el.remove();
  }

  function showBanner() {
    if (document.getElementById('qdConsent')) return;
    const banner = document.createElement('div');
    banner.id = 'qdConsent';
    banner.className = 'qd-consent';
    banner.setAttribute('role', 'dialog');
    banner.setAttribute('aria-label', 'Privacy choices');
    banner.innerHTML = '<p><b>Your choice.</b> QuikTools runs in your browser. To keep it free, the site uses Google AdSense ads. Accept to allow ad cookies, personalised ads and Google Fonts. <a href="#/privacy">Privacy Policy</a></p>'
      + '<div class="qd-consent-actions"><button class="btn mini primary" type="button" data-consent="granted">Accept</button><button class="btn mini" type="button" data-consent="denied">Decline</button></div>';
    document.body.appendChild(banner);
    banner.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-consent]');
      if (!btn) return;
      const choice = btn.dataset.consent;
      writeChoice(choice);
      removeBanner();
      apply(choice, true);
    });
  }

  function boot() {
    const choice = readChoice();
    if (choice === 'granted') {
      apply(choice, false);
      return;
    }
    if (choice === 'denied') return;
    showBanner();
  }

  window.QDConsent = {
    allowsAds,
    choice: readChoice,
    reset() {
      writeChoice('');
      showBanner();
    },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
