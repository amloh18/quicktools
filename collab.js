/* ============================================================
   QuickDoc tools — private links, review comments and signatures
   The link token is the secret. Nothing here writes to the
   workspace until the owner applies a signed copy or comment.
   ============================================================ */
'use strict';

var QDCollab = (function () {
  const API = '/api';
  const SHARE_KEY = 'quickdoc-reviewer';

  class CollabError extends Error {
    constructor(status, code, data) {
      super(code || 'request_failed');
      this.name = 'CollabError';
      this.status = status;
      this.code = code;
      this.data = data || {};
    }
  }

  async function api(pathname, opts = {}) {
    const headers = { Accept: 'application/json', ...(opts.headers || {}) };
    const init = { method: opts.method || 'GET', credentials: 'same-origin', headers };
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    let response;
    try {
      response = await fetch(API + pathname, init);
    } catch (err) {
      throw new CollabError(0, 'network', { detail: err && err.message });
    }
    const type = response.headers.get('content-type') || '';
    const data = type.includes('application/json') ? await response.json().catch(() => ({})) : {};
    if (!response.ok) throw new CollabError(response.status, data.error || 'request_failed', data);
    return data;
  }

  function tokenOf(value) {
    return String(value || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);
  }

  function urlFor(token) {
    return `${location.origin}${location.pathname}#/share/${tokenOf(token)}`;
  }

  /* only what a read-only render needs: the document, its person and the brand */
  function snapshot(doc, ws) {
    const person = (ws.team || []).find((p) => p.id === doc.employeeId);
    return {
      doc: JSON.parse(JSON.stringify(doc)),
      workspace: JSON.parse(JSON.stringify({
        mode: ws.mode,
        brand: ws.brand,
        team: person ? [person] : [],
      })),
    };
  }

  async function createShare({ doc, ws, kind, password, message }) {
    const pack = snapshot(doc, ws);
    return api('/shares', {
      method: 'POST',
      body: { doc: pack.doc, workspace: pack.workspace, kind: kind || 'view', password: password || '', message: message || '' },
    });
  }

  async function openShare(token, password) {
    return api('/shares/' + encodeURIComponent(tokenOf(token)), {
      headers: password ? { 'x-share-password': password } : {},
    });
  }

  async function listShares() {
    return api('/shares');
  }

  async function revoke(token) {
    return api('/shares/' + encodeURIComponent(tokenOf(token)), { method: 'DELETE' });
  }

  async function comment(token, { author, body, page, password }) {
    return api(`/shares/${encodeURIComponent(tokenOf(token))}/comments`, {
      method: 'POST',
      headers: password ? { 'x-share-password': password } : {},
      body: { author, body, page: page || 0 },
    });
  }

  async function sign(token, { fieldId, signer, signature, password }) {
    return api(`/shares/${encodeURIComponent(tokenOf(token))}/sign`, {
      method: 'POST',
      headers: password ? { 'x-share-password': password } : {},
      body: { fieldId, signer, signature },
    });
  }

  function reviewer() {
    try {
      const saved = JSON.parse(localStorage.getItem(SHARE_KEY) || '{}');
      return { name: saved.name || '', email: saved.email || '' };
    } catch (err) {
      return { name: '', email: '' };
    }
  }

  function rememberReviewer(name, email) {
    try { localStorage.setItem(SHARE_KEY, JSON.stringify({ name, email })); } catch (err) { /* ignore */ }
  }

  /* QR data URL, drawn locally with the vendored encoder */
  function qrDataUrl(text, cellSize = 5, margin = 2) {
    const payload = String(text || '').trim();
    if (!payload || typeof qrcode !== 'function') return '';
    try {
      const qr = qrcode(0, 'M');
      qr.addData(payload);
      qr.make();
      return qr.createDataURL(cellSize, margin);
    } catch (err) {
      return '';
    }
  }

  function describe(err) {
    const code = err && (err.code || err.message);
    if (code === 'password_required') return 'That link needs a password.';
    if (code === 'share_revoked') return 'This link was revoked by the owner.';
    if (code === 'share_expired') return 'This link has expired.';
    if (code === 'share_not_found') return 'This link does not exist.';
    if (code === 'network') return 'The link service is unreachable right now.';
    return 'That did not work. Try again.';
  }

  return {
    CollabError,
    urlFor, snapshot,
    createShare, openShare, listShares, revoke, comment, sign,
    reviewer, rememberReviewer, qrDataUrl, describe,
  };
})();

if (typeof window !== 'undefined') window.QDCollab = QDCollab;
