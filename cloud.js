/* ============================================================
   QuickDoc tools — accounts, passkeys and VPS sync
   A guest session starts automatically. Signing up adds a
   passkey and moves the guest workspace onto the account.
   localStorage stays as the offline cache.
   ============================================================ */
'use strict';

var Cloud = (function () {
  const state = {
    booted: false,
    enabled: false,
    mode: 'local',
    user: null,
    guest: null,
    revision: 0,
    bridge: null,
    saving: false,
    queued: false,
    localEdited: false,
    extrasFp: '',
    lastSync: null,
    lastError: '',
    modalView: 'start',
    modalDraft: { email: '', name: '' },
    modalError: '',
    busy: false,
  };

  const EXTRA_KEYS = {
    invoicing: 'quickdoc-invoicing-v1',
    sessions: 'quickdoc-sessions-v1',
  };

  const API = '/api';
  const DIRTY_KEY = 'quickdoc-cloud-dirty';

  function markDirty() {
    state.localEdited = true;
    try { localStorage.setItem(DIRTY_KEY, new Date().toISOString()); } catch { /* ignore */ }
  }

  function clearDirty() {
    try { localStorage.removeItem(DIRTY_KEY); } catch { /* ignore */ }
  }

  function wasDirty() {
    try { return !!localStorage.getItem(DIRTY_KEY); } catch { return false; }
  }

  class CloudError extends Error {
    constructor(status, code, data) {
      super(code || 'request_failed');
      this.name = 'CloudError';
      this.status = status;
      this.code = code;
      this.data = data || {};
    }
  }

  async function api(pathname, opts = {}) {
    const init = {
      method: opts.method || 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(opts.headers || {}) },
    };
    if (opts.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    let response;
    try {
      response = await fetch(API + pathname, init);
    } catch (err) {
      throw new CloudError(0, 'network', { detail: err && err.message });
    }
    const type = response.headers.get('content-type') || '';
    if (!type.includes('application/json')) {
      throw new CloudError(response.status, 'not_available');
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new CloudError(response.status, data.error || 'request_failed', data);
    return data;
  }

  /* ---------------- status chrome ---------------- */
  function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function timeLabel(date) {
    if (!date) return 'Not synced yet';
    return 'Synced ' + date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  }

  function identity() {
    if (state.mode === 'user') {
      const name = (state.user && (state.user.displayName || state.user.email)) || 'Account';
      return {
        name,
        sub: state.user && state.user.email ? state.user.email : 'Passkey account',
        avatar: initials(name),
        role: 'Passkey account',
        org: 'VPS workspace',
        meta: state.lastError ? 'Sync paused' : timeLabel(state.lastSync),
        pill: 'Synced',
        tone: 'user',
      };
    }
    if (state.mode === 'guest') {
      return {
        name: 'Guest session',
        sub: 'No passkey yet',
        avatar: 'G',
        role: 'Guest session',
        org: state.enabled ? 'VPS guest workspace' : 'This device only',
        meta: state.lastError ? 'Offline — saved locally' : timeLabel(state.lastSync),
        pill: 'Guest',
        tone: 'guest',
      };
    }
    return {
      name: 'Local session',
      sub: 'Not connected to a VPS',
      avatar: 'L',
      role: 'Local session',
      org: 'This browser only',
      meta: 'Local save',
      pill: 'Local',
      tone: 'local',
    };
  }

  function paintChip() {
    if (!state.booted) return false;
    const who = identity();
    document.body.dataset.cloud = who.tone;

    setText('accountAvatar', who.avatar);
    setText('accountName', who.name);
    setText('accountState', who.meta);

    setText('userAvatar', who.avatar);
    setText('userAvatarMenu', who.avatar);
    setText('userName', who.name);
    setText('userNameMenu', who.name);
    setText('userRole', who.sub);
    setText('userEmail', state.mode === 'user' ? who.sub : 'No account yet');
    setText('userOrg', who.org);
    setText('userVisits', who.meta);

    const btn = document.getElementById('accountBtn');
    if (btn) {
      btn.setAttribute('aria-label', `${who.name} — account and sync`);
      btn.dataset.mode = who.tone;
    }
    const note = document.getElementById('userMenuNote');
    if (note) {
      note.textContent = state.enabled
        ? 'Workspace synced to your VPS. Passkeys protect the account.'
        : 'The VPS API is not reachable. Data stays in this browser.';
    }
    const reset = document.getElementById('userReset');
    if (reset) reset.hidden = state.enabled && state.mode === 'user';
    return true;
  }

  function initials(name) {
    return String(name || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  }

  function setStatus(text) {
    setText('saveState', text);
    paintChip();
  }

  function syncStamp() {
    state.lastSync = new Date();
    state.lastError = '';
    paintChip();
  }

  /* ---------------- workspace extras (invoices, snapshots) ---------------- */
  function readExtras() {
    const extras = {};
    Object.entries(EXTRA_KEYS).forEach(([name, key]) => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') extras[name] = parsed;
      } catch { /* ignore a broken local store */ }
    });
    return extras;
  }

  function writeExtras(data) {
    if (!data || typeof data !== 'object') return;
    Object.entries(EXTRA_KEYS).forEach(([name, key]) => {
      if (data[name] === undefined) return;
      try {
        localStorage.setItem(key, JSON.stringify(data[name]));
      } catch { /* storage may be full */ }
    });
  }

  function extraFingerprint() {
    const source = JSON.stringify(readExtras());
    let hash = 2166136261;
    for (let i = 0; i < source.length; i += 1) {
      hash ^= source.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return source.length + ':' + (hash >>> 0).toString(36);
  }

  function withExtras(snapshot) {
    const extras = readExtras();
    if (!Object.keys(extras).length) return snapshot;
    return { ...snapshot, __extras: extras };
  }

  function stripExtras(data) {
    if (!data || typeof data !== 'object') return data;
    if (data.__extras) writeExtras(data.__extras);
    const clean = { ...data };
    delete clean.__extras;
    return clean;
  }

  /* ---------------- reconciliation ---------------- */
  function hasWorkspace(data) {
    if (!data || typeof data !== 'object') return false;
    if (Array.isArray(data.docs) && data.docs.length) return true;
    if (Array.isArray(data.packs) && data.packs.length) return true;
    if (Array.isArray(data.team) && data.team.length) return true;
    return false;
  }

  function remoteIsNewer(remote, local) {
    if (!remote || !hasWorkspace(remote.data)) return false;
    if (!hasWorkspace(local)) return true;
    if (state.localEdited) {
      const remoteTime = Date.parse((remote.data && remote.data.updatedAt) || remote.updatedAt || 0) || 0;
      const localTime = Date.parse(local.updatedAt || 0) || 0;
      return remoteTime > localTime + 1000;
    }
    return true;
  }

  function adoptRemote(remote) {
    const clean = stripExtras(remote.data);
    state.revision = Number(remote.revision || 0);
    state.localEdited = false;
    clearDirty();
    state.extrasFp = extraFingerprint();
    if (state.bridge && clean) {
      state.bridge.adopt(clean);
      state.bridge.afterAdopt && state.bridge.afterAdopt();
    }
    syncStamp();
  }

  function pushLocal(snapshot, baseRevision, attempt = 0) {
    if (!state.enabled || !snapshot) return Promise.resolve(false);
    if (state.saving) {
      state.queued = true;
      return Promise.resolve(false);
    }
    state.saving = true;
    state.queued = false;
    setStatus('Saving to VPS…');
    return api('/workspace', {
      method: 'PUT',
      body: { data: withExtras(snapshot), baseRevision },
    })
      .then((result) => {
        state.revision = Number(result.revision || state.revision);
        state.extrasFp = extraFingerprint();
        state.localEdited = false;
        clearDirty();
        syncStamp();
        setStatus('Saved ' + new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) + ' · VPS');
        return true;
      })
      .catch(async (err) => {
        if (err.status === 409 && err.data && err.data.data && attempt < 2) {
          const remote = { data: err.data.data, revision: err.data.revision, updatedAt: err.data.updatedAt };
          if (remoteIsNewer(remote, snapshot)) {
            adoptRemote(remote);
            setStatus('Synced from VPS');
            return true;
          }
          state.revision = Number(err.data.revision || 0);
          return pushLocal(snapshot, state.revision, attempt + 1);
        }
        if (err.status === 401 && attempt < 1) {
          try {
            const guest = await api('/session/guest', { method: 'POST' });
            state.mode = 'guest';
            state.user = null;
            state.guest = guest.guest || null;
            state.revision = Number((guest.workspace && guest.workspace.revision) || 0);
            state.enabled = true;
            paintChip();
            return pushLocal(snapshot, state.revision, attempt + 1);
          } catch (again) {
            err = again;
          }
        }
        state.lastError = err.code || 'offline';
        setStatus(err.status === 413 ? 'Local only — workspace too large' : 'Saved locally · VPS offline');
        if (err.status === 413) {
          if (window.toast) window.toast('The VPS rejected the workspace because it is too large. It is still saved in this browser.', 'bad');
        }
        return false;
      })
      .finally(() => {
        state.saving = false;
        if (state.queued) {
          state.queued = false;
          const latest = state.bridge && state.bridge.snapshot();
          if (latest) save(latest);
        }
      });
  }

  let saveTimer = 0;
  function save(snapshot) {
    if (!state.enabled || !snapshot) return;
    markDirty();
    state.latest = snapshot;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      pushLocal(state.latest, state.revision);
    }, 700);
  }

  function flushNow(snapshot) {
    const latest = snapshot || (state.bridge && state.bridge.snapshot());
    if (!latest || !state.enabled) return Promise.resolve(false);
    clearTimeout(saveTimer);
    return pushLocal(latest, state.revision);
  }

  async function pullWorkspace() {
    if (!state.enabled) return;
    const remote = await api('/workspace');
    const local = state.bridge && state.bridge.snapshot();
    if (remoteIsNewer(remote, local)) adoptRemote(remote);
    else if (hasWorkspace(local)) await pushLocal(local, Number(remote.revision || state.revision));
    else { state.revision = Number(remote.revision || 0); syncStamp(); }
  }

  /* ---------------- WebAuthn ---------------- */
  function supported() {
    return !!(window.PublicKeyCredential && navigator.credentials && (window.isSecureContext || location.hostname === 'localhost'));
  }

  function b64urlToBytes(value) {
    const str = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
    const padded = str + '='.repeat((4 - (str.length % 4)) % 4);
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }

  function bytesToB64url(value) {
    const bytes = value instanceof Uint8Array ? value : new Uint8Array(value || []);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function registrationJson(credential) {
    const r = credential.response;
    return {
      id: credential.id,
      rawId: bytesToB64url(new Uint8Array(credential.rawId)),
      type: credential.type,
      authenticatorAttachment: credential.authenticatorAttachment || undefined,
      clientExtensionResults: credential.getClientExtensionResults(),
      response: {
        clientDataJSON: bytesToB64url(new Uint8Array(r.clientDataJSON)),
        attestationObject: bytesToB64url(new Uint8Array(r.attestationObject)),
        transports: typeof r.getTransports === 'function' ? r.getTransports() : [],
      },
    };
  }

  function authenticationJson(credential) {
    const r = credential.response;
    return {
      id: credential.id,
      rawId: bytesToB64url(new Uint8Array(credential.rawId)),
      type: credential.type,
      authenticatorAttachment: credential.authenticatorAttachment || undefined,
      clientExtensionResults: credential.getClientExtensionResults(),
      response: {
        clientDataJSON: bytesToB64url(new Uint8Array(r.clientDataJSON)),
        authenticatorData: bytesToB64url(new Uint8Array(r.authenticatorData)),
        signature: bytesToB64url(new Uint8Array(r.signature)),
        userHandle: r.userHandle ? bytesToB64url(new Uint8Array(r.userHandle)) : undefined,
      },
    };
  }

  async function createPasskey(options) {
    const publicKey = {
      ...options,
      challenge: b64urlToBytes(options.challenge),
      user: { ...options.user, id: b64urlToBytes(options.user.id) },
      excludeCredentials: (options.excludeCredentials || []).map((item) => ({
        ...item,
        id: b64urlToBytes(item.id),
      })),
    };
    const credential = await navigator.credentials.create({ publicKey });
    if (!credential) throw new CloudError(0, 'no_credential');
    return registrationJson(credential);
  }

  async function getPasskey(options) {
    const publicKey = {
      ...options,
      challenge: b64urlToBytes(options.challenge),
      allowCredentials: (options.allowCredentials || []).map((item) => ({
        ...item,
        id: b64urlToBytes(item.id),
      })),
    };
    const credential = await navigator.credentials.get({ publicKey });
    if (!credential) throw new CloudError(0, 'no_credential');
    return authenticationJson(credential);
  }

  function errorMessage(err) {
    if (!err) return 'Something went wrong.';
    if (err.name === 'NotAllowedError' || err.code === 'no_credential') {
      return 'The passkey prompt was cancelled or timed out.';
    }
    if (err.name === 'SecurityError') {
      return 'The passkey domain does not match this site. Check RP_ID and RP_ORIGIN on the server.';
    }
    if (err.code === 'account_exists') return 'An account already exists for that email. Use Sign in instead.';
    if (err.code === 'unknown_credential') return 'That passkey is not registered on this VPS. Create an account first.';
    if (err.code === 'challenge_expired') return 'The passkey prompt timed out. Please try again.';
    if (err.code === 'not_available' || err.code === 'network') {
      return 'The VPS API is not reachable. Check that /api is proxied and the server is running.';
    }
    if (err.code === 'invalid_email') return 'Enter a valid email address.';
    if (err.code === 'rate_limited') return 'Too many attempts. Wait a minute and try again.';
    if (err.status === 409 && err.code !== 'account_exists') return 'That account already exists.';
    return err.message || 'Something went wrong.';
  }

  /* ---------------- account modal ---------------- */
  function accountModal(view, message) {
    state.modalView = view || 'start';
    state.modalError = message || '';
    const who = identity();
    const error = state.modalError ? `<p class="acct-error">${escapeHtml(state.modalError)}</p>` : '';
    let body = '';

    if (state.mode === 'user' && state.modalView === 'start') {
      body = `
        <div class="acct-status is-user">
          <span class="acct-avatar">${escapeHtml(who.avatar)}</span>
          <div>
            <b>${escapeHtml(who.name)}</b>
            <small>${escapeHtml(state.user.email || '')}</small>
          </div>
          <span class="acct-pill">Passkey</span>
        </div>
        <div class="acct-grid">
          <div><small>Workspace</small><b>${state.enabled ? 'Saved on your VPS' : 'This device only'}</b></div>
          <div><small>Last sync</small><b>${escapeHtml(state.lastError ? 'Paused' : timeLabel(state.lastSync))}</b></div>
        </div>
        <p class="acct-note">Passkeys stay on this device or in your password manager. QuickDoc only stores the public key, so there is no password to leak.</p>
        <div class="acct-actions">
          <button class="btn" type="button" data-cloud-action="account-sync">Sync now</button>
          <a class="btn ghost" href="#/guide">Open guided sets</a>
          <button class="btn danger" type="button" data-cloud-action="account-logout">Sign out</button>
        </div>`;
    } else if (state.modalView === 'signup') {
      body = `
        <button class="acct-back" type="button" data-cloud-action="account-back">← Back</button>
        <h3>Create your passkey</h3>
        <p class="acct-lede">Your guest documents move to this account. The next prompt uses Face ID, Touch ID, Windows Hello or a security key.</p>
        <form class="acct-form" data-cloud-form="signup">
          <label class="field"><span>Email</span>
            <input type="email" name="email" autocomplete="email" required value="${escapeAttr(state.modalDraft.email)}" placeholder="you@example.com" />
          </label>
          <label class="field"><span>Your name</span>
            <input name="name" autocomplete="name" maxlength="80" value="${escapeAttr(state.modalDraft.name)}" placeholder="Avery Chen" />
          </label>
          ${error}
          <button class="btn primary block-btn" type="submit" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Waiting for passkey…' : 'Create passkey →'}</button>
        </form>
        <p class="acct-fine">By creating an account you agree that your workspace is stored on this QuickDoc server. You can sign out and delete local copies at any time.</p>`;
    } else if (state.modalView === 'signin') {
      body = `
        <button class="acct-back" type="button" data-cloud-action="account-back">← Back</button>
        <h3>Sign in with a passkey</h3>
        <p class="acct-lede">Use the passkey saved for this site. The browser will ask for Face ID, Touch ID, Windows Hello or your security key.</p>
        ${error}
        <button class="btn primary block-btn" type="button" data-cloud-action="account-passkey-login" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Waiting for passkey…' : 'Use a passkey →'}</button>
        <p class="acct-fine">No email needed. Discoverable passkeys find the right account for this site.</p>`;
    } else {
      body = `
        <div class="acct-status is-guest">
          <span class="acct-avatar">G</span>
          <div>
            <b>Guest session</b>
            <small>${state.enabled ? 'Saved to a guest workspace on this VPS' : 'Saved in this browser only'}</small>
          </div>
          <span class="acct-pill">Guest</span>
        </div>
        <p class="acct-lede">Guests can create documents, sets and invoices immediately. A passkey keeps the same workspace on every device and protects it from anyone else using this browser.</p>
        <div class="acct-grid">
          <div><small>Account</small><b>None yet</b></div>
          <div><small>Storage</small><b>${state.enabled ? 'VPS + this device' : 'This device'}</b></div>
        </div>
        <div class="acct-actions">
          <button class="btn primary" type="button" data-cloud-action="account-signup">Create a passkey</button>
          <button class="btn" type="button" data-cloud-action="account-signin">I have a passkey</button>
        </div>
        <p class="acct-fine">${state.enabled
          ? 'Signing in on another device replaces that device’s guest workspace with your account workspace.'
          : 'Start the API and set RP_ID / RP_ORIGIN to enable VPS sync and passkeys. The guide is in docs/VPS_SETUP.md.'}</p>`;
      if (!state.enabled && state.lastError) {
        body += `<p class="acct-error">${escapeHtml(errorMessage({ code: state.lastError }))}</p>`;
      }
    }

    const html = `
      <div class="acct">
        <div class="acct-head">
          <span class="acct-icon" aria-hidden="true">${typeof icon === 'function' ? icon('award') : ''}</span>
          <div>
            <p class="kicker">Account &amp; sync</p>
            <h2>${state.mode === 'user' ? 'Your account' : 'Keep this workspace'}</h2>
          </div>
          <button class="icon-btn" type="button" data-action="close-modal" aria-label="Close">${typeof icon === 'function' ? icon('close') : '✕'}</button>
        </div>
        ${body}
        <p class="acct-foot">${state.enabled ? `QuickDoc VPS · ${escapeHtml(location.host)}` : 'Local mode · VPS API unavailable'}</p>
      </div>`;
    openAccountModal(html);
  }

  function openAccountModal(html) {
    if (typeof window.openModal === 'function') {
      window.openModal(html, 'account-modal');
    }
  }

  function openAccount() {
    state.modalView = 'start';
    state.modalError = '';
    state.busy = false;
    accountModal('start');
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function escapeAttr(value) { return escapeHtml(value); }

  function busy(isBusy) {
    state.busy = isBusy;
    const buttons = document.querySelectorAll('.account-modal .btn');
    buttons.forEach((btn) => { btn.disabled = isBusy; });
  }

  async function doSignup(email, name) {
    state.modalDraft = { email, name };
    if (!supported()) {
      accountModal('signup', 'Passkeys need HTTPS (or localhost) and a modern browser.');
      return;
    }
    if (!email) {
      accountModal('signup', 'Enter an email address first.');
      return;
    }
    state.busy = true;
    busy(true);
    try {
      if (!state.enabled) {
        throw new CloudError(0, 'not_available');
      }
      const start = await api('/auth/register/options', { method: 'POST', body: { email, displayName: name } });
      const response = await createPasskey(start.options);
      const result = await api('/auth/register/verify', { method: 'POST', body: { response } });
      applyMe(result);
      state.revision = Number((result.workspace && result.workspace.revision) || state.revision);
      state.localEdited = false;
      state.busy = false;
      syncStamp();
      if (typeof window.closeModal === 'function') window.closeModal();
      if (window.toast) window.toast('Passkey created — this workspace now syncs to your account.', 'ok');
      paintChip();
      await pullWorkspace();
      state.bridge && state.bridge.afterAdopt && state.bridge.afterAdopt();
    } catch (err) {
      state.busy = false;
      busy(false);
      state.modalDraft = { email, name };
      accountModal('signup', errorMessage(err));
    }
  }

  async function doLogin() {
    if (!supported()) {
      accountModal('signin', 'Passkeys need HTTPS (or localhost) and a modern browser.');
      return;
    }
    state.busy = true;
    busy(true);
    try {
      if (!state.enabled) throw new CloudError(0, 'not_available');
      const start = await api('/auth/login/options', { method: 'POST', body: {} });
      const response = await getPasskey(start.options);
      const result = await api('/auth/login/verify', { method: 'POST', body: { response } });
      applyMe(result);
      state.revision = Number((result.workspace && result.workspace.revision) || state.revision);
      state.localEdited = false;
      state.busy = false;
      syncStamp();
      if (typeof window.closeModal === 'function') window.closeModal();
      if (window.toast) window.toast('Signed in. Pulling your workspace from the VPS.', 'ok');
      paintChip();
      await pullWorkspace();
      state.bridge && state.bridge.afterAdopt && state.bridge.afterAdopt();
    } catch (err) {
      state.busy = false;
      busy(false);
      accountModal('signin', errorMessage(err));
    }
  }

  async function logout() {
    if (!confirm('Sign out? This removes this account’s local copy from this browser. Your documents stay on the VPS.')) return;
    try {
      await api('/auth/logout', { method: 'POST', body: {} });
    } catch { /* the cookie may already be gone */ }
    Object.values(EXTRA_KEYS).forEach((key) => {
      try { localStorage.removeItem(key); } catch { /* ignore */ }
    });
    try { localStorage.removeItem('quickdoc-workspace-v1'); } catch { /* ignore */ }
    try { localStorage.removeItem('quickdoc-session-v1'); } catch { /* ignore */ }
    if (typeof window.closeModal === 'function') window.closeModal();
    state.mode = 'guest';
    state.user = null;
    state.revision = 0;
    state.localEdited = false;
    paintChip();
    if (window.toast) window.toast('Signed out. Starting a fresh guest workspace.', 'ok');
    setTimeout(() => location.reload(), 300);
  }

  function applyMe(me) {
    if (!me) return;
    state.mode = me.mode === 'user' ? 'user' : (me.mode === 'guest' ? 'guest' : 'local');
    state.user = me.user || null;
    state.guest = me.guest || null;
    if (me.workspace && Number.isFinite(Number(me.workspace.revision))) {
      state.revision = Number(me.workspace.revision);
    }
    paintChip();
  }

  /* ---------------- forms hydration ---------------- */
  async function loadForms() {
    try {
      const data = await api('/forms');
      if (Array.isArray(data.forms)) {
        window.QD_LIVE_FORMS = data.forms;
        if (/^#\/(guide|set|pack)/.test(location.hash) && typeof window.render === 'function') {
          window.render();
        }
      }
    } catch { /* the static registry still works */ }
  }

  /* ---------------- boot ---------------- */
  async function boot(bridge) {
    state.bridge = bridge;
    state.booted = true;
    state.localEdited = wasDirty();
    paintChip();
    if (!/^https?:$/.test(location.protocol)) {
      state.mode = 'local';
      paintChip();
      return state;
    }
    try {
      let me;
      try {
        me = await api('/me');
      } catch (err) {
        if (err.status !== 401) throw err;
        me = await api('/session/guest', { method: 'POST' });
      }
      state.enabled = true;
      applyMe(me);
      const remote = await api('/workspace');
      state.revision = Number(remote.revision || 0);
      state.extrasFp = extraFingerprint();
      const local = bridge.snapshot();
      if (remoteIsNewer(remote, local)) {
        adoptRemote(remote);
      } else if (hasWorkspace(local)) {
        await pushLocal(local, state.revision);
      } else {
        syncStamp();
      }
      loadForms();
      startExtrasWatch();
      window.addEventListener('online', () => {
        if (state.enabled) {
          state.lastError = '';
          flushNow();
        }
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && state.enabled && state.lastError) {
          state.lastError = '';
          flushNow();
        }
      });
      setStatus(state.enabled ? timeLabel(state.lastSync) : 'Saved locally');
    } catch (err) {
      state.enabled = false;
      state.mode = 'local';
      state.lastError = err.code || 'not_available';
      console.info('QuickDoc VPS sync is off:', err.code || err.message);
      paintChip();
      setStatus('Saved locally');
    }
    return state;
  }

  let extrasTimer = 0;
  function startExtrasWatch() {
    if (extrasTimer) return;
    extrasTimer = window.setInterval(() => {
      if (!state.enabled) return;
      const fp = extraFingerprint();
      if (fp !== state.extrasFp) {
        state.extrasFp = fp;
        if (state.bridge) save(state.bridge.snapshot());
      }
    }, 20000);
  }

  /* ---------------- listeners ---------------- */
  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('[data-cloud-action]');
    if (!el) return;
    const action = el.dataset.cloudAction;
    if (action === 'open-account') { e.preventDefault(); openAccount(); return; }
    if (action === 'account-signup') { e.preventDefault(); accountModal('signup'); return; }
    if (action === 'account-signin') { e.preventDefault(); accountModal('signin'); return; }
    if (action === 'account-back') { e.preventDefault(); accountModal('start'); return; }
    if (action === 'account-passkey-login') { e.preventDefault(); doLogin(); return; }
    if (action === 'account-sync') {
      e.preventDefault();
      if (!state.enabled) { if (window.toast) window.toast('The VPS API is not reachable from this page.', 'bad'); return; }
      flushNow().then((ok) => { if (ok && window.toast) window.toast('Workspace synced.', 'ok'); });
      return;
    }
    if (action === 'account-logout') { e.preventDefault(); logout(); }
  });

  document.addEventListener('submit', (e) => {
    const form = e.target.closest && e.target.closest('[data-cloud-form="signup"]');
    if (!form) return;
    e.preventDefault();
    const email = (form.elements.email && form.elements.email.value || '').trim();
    const name = (form.elements.name && form.elements.name.value || '').trim();
    doSignup(email, name);
  });

  window.addEventListener('pagehide', () => {
    if (!state.enabled || !state.bridge) return;
    const snapshot = state.bridge.snapshot();
    if (!snapshot) return;
    try {
      fetch(API + '/workspace', {
        method: 'PUT',
        credentials: 'same-origin',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: withExtras(snapshot), baseRevision: null }),
      });
    } catch { /* the last debounced save is already queued */ }
  });

  return {
    boot,
    save,
    flushNow,
    pullWorkspace,
    paintChip,
    openAccount,
    state,
    supported,
  };
})();
