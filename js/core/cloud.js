/* ============================================================
   QuickDoc tools — accounts, passkeys and workspace sync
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
    statusText: '',
    auth: null,
    teams: [],
    activeTeamId: '',
    team: null,
    online: [],
    edits: 0,
    mergeNext: false,
    switching: false,
    lostHandling: false,
    pendingRemote: null,
    incomingTimer: 0,
    cursors: {},
    live: null,
    liveRetry: 0,
  };

  const EXTRA_KEYS = {
    invoicing: 'quickdoc-invoicing-v1',
    sessions: 'quickdoc-sessions-v1',
  };

  const API = '/api';
  const DIRTY_KEY = 'quickdoc-cloud-dirty';
  const TEAM_KEY = 'quickdoc-team-v1';
  let settleReady;
  const ready = new Promise((resolve) => { settleReady = resolve; });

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
    const controller = new AbortController();
    const timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : 20000;
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    if (opts.signal) {
      if (opts.signal.aborted) controller.abort();
      else opts.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }
    const init = {
      method: opts.method || 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(opts.headers || {}) },
      signal: controller.signal,
    };
    if (opts.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    let response;
    try {
      response = await fetch(API + pathname, init);
    } catch (err) {
      const timedOut = Boolean(err && err.name === 'AbortError' && !(opts.signal && opts.signal.aborted));
      throw new CloudError(0, timedOut ? 'timeout' : 'network', { detail: timedOut ? 'Request timed out.' : (err && err.message) });
    } finally {
      window.clearTimeout(timer);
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
        sub: state.user && state.user.email ? state.user.email : 'Signed in',
        avatar: initials(name),
        role: 'Signed in',
        org: 'Account',
        meta: 'Signed in',
        pill: 'Signed in',
        tone: 'user',
      };
    }
    if (state.mode === 'guest') {
      return {
        name: 'Guest',
        sub: 'Everything unlocked',
        avatar: 'G',
        role: 'Guest',
        org: 'Guest',
        meta: 'No account',
        pill: 'Guest',
        tone: 'guest',
      };
    }
    return {
      name: 'Local',
      sub: 'Saved on this device',
      avatar: 'L',
      role: 'Local',
      org: 'Local',
      meta: 'This device',
      pill: 'Local',
      tone: 'local',
    };
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function roleLabel(role) {
    return role === 'owner' ? 'Owner' : role === 'editor' ? 'Editor' : 'View only';
  }

  function paintTeam() {
    const team = state.team;
    const readOnly = isReadOnly();
    document.body.classList.toggle('workspace-readonly', readOnly);
    const online = Array.isArray(state.online) ? state.online : [];
    const chip = document.getElementById('teamChip');
    if (chip) {
      if (team) {
        chip.hidden = false;
        const count = online.length ? ` · ${online.length} online` : '';
        chip.innerHTML = `<span class="team-chip-dot" aria-hidden="true"></span><span class="team-chip-copy"><b>${escapeHtml(team.name)}</b><small>${roleLabel(team.role)}${count}</small></span>`;
        chip.title = `Shared workspace: ${team.name}`;
      } else {
        chip.hidden = true;
        chip.innerHTML = '';
      }
    }
    const banner = document.getElementById('teamBanner');
    if (banner) {
      if (readOnly && team) {
        banner.hidden = false;
        banner.innerHTML = `<b>View only</b><span>You are a viewer in ${escapeHtml(team.name)}. Ask the owner for editor access to change documents.</span>`;
      } else {
        banner.hidden = true;
        banner.innerHTML = '';
      }
    }
    paintPresence();
  }

  function paintPresence() {
    const host = document.getElementById('teamLive');
    if (!host) return;
    const team = state.team;
    if (!team) {
      host.hidden = true;
      host.innerHTML = '';
      return;
    }
    const ctx = state.bridge && typeof state.bridge.context === 'function' ? state.bridge.context() : {};
    const docId = ctx && ctx.docId ? ctx.docId : '';
    const online = Array.isArray(state.online) ? state.online : [];
    const selfId = state.user && state.user.id;
    const others = online.filter((p) => p.userId !== selfId);
    const othersHere = docId ? others.filter((p) => p.docId === docId) : [];
    const roleName = roleLabel(team.role);
    let text = 'Only you online';
    if (othersHere.length) {
      const first = escapeHtml(othersHere[0].name);
      text = othersHere.length === 1
        ? `<b>${first}</b> is also on this document`
        : `<b>${first}</b> and ${othersHere.length - 1} more are on this document`;
    } else if (others.length) {
      text = `${others.length} other${others.length === 1 ? '' : 's'} online`;
    }
    const people = others.map((p) => `<span class="team-live-person"><i class="team-live-dot" aria-hidden="true"></i>${escapeHtml(p.name)}</span>`).join('');
    host.hidden = false;
    host.innerHTML = `<span class="team-live-role role-${escapeHtml(team.role)}">${roleName}</span><span class="team-live-text">${text}</span><span class="team-live-people">${people}</span>`;
    paintCursors();
  }

  const CURSOR_COLORS = ['#2563eb', '#7c3aed', '#059669', '#d97706', '#db2777'];
  function cursorColor(userId) {
    let hash = 0;
    const s = String(userId || '');
    for (let i = 0; i < s.length; i += 1) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
    return CURSOR_COLORS[hash % CURSOR_COLORS.length];
  }
  function firstName(name) {
    const raw = String(name || '').trim();
    if (!raw) return 'Member';
    const base = raw.includes('@') ? raw.split('@')[0] : raw;
    return base.split(/[\s._-]+/).filter(Boolean)[0] || 'Member';
  }
  function paintCursors() {
    const host = document.getElementById('teamCursors');
    if (!host) return;
    const team = state.team;
    if (!team) {
      if (host.childElementCount) host.innerHTML = '';
      return;
    }
    const ctx = state.bridge && typeof state.bridge.context === 'function' ? state.bridge.context() : {};
    const docId = ctx && ctx.docId ? ctx.docId : '';
    const selfId = state.user && state.user.id;
    const now = Date.now();
    const seen = new Set();
    Object.entries(state.cursors || {}).forEach(([userId, c]) => {
      if (userId === selfId || !c) return;
      if ((c.docId || '') !== docId) return;
      if (now - (c.at || 0) > 9000) return;
      seen.add(userId);
      let el = host.querySelector(`[data-cursor-user="${userId}"]`);
      if (!el) {
        el = document.createElement('div');
        el.className = 'team-cursor';
        el.dataset.cursorUser = userId;
        const color = cursorColor(userId);
        el.style.setProperty('--cursor-color', color);
        el.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 2.5 20 11l-7.2 1.6L9.6 20 4 2.5Z" fill="${color}" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg><span class="team-cursor-name"></span>`;
        host.appendChild(el);
      }
      const label = el.querySelector('.team-cursor-name');
      const first = firstName(c.name);
      if (label.textContent !== first) label.textContent = first;
      el.style.transform = `translate3d(${Math.round(c.x * window.innerWidth)}px, ${Math.round(c.y * window.innerHeight)}px, 0)`;
    });
    Array.from(host.children).forEach((el) => { if (!seen.has(el.dataset.cursorUser)) el.remove(); });
  }

  function paintChip() {
    if (!state.booted) return false;
    const who = identity();
    const previous = document.body.dataset.cloud;
    document.body.dataset.cloud = who.tone;
    if (previous !== who.tone) {
      window.dispatchEvent(new CustomEvent('qd:cloud', { detail: { mode: state.mode } }));
    }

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
      btn.setAttribute('aria-label', `${who.name} — account`);
      btn.dataset.mode = who.tone;
    }
    const note = document.getElementById('userMenuNote');
    if (note) {
      note.textContent = state.mode === 'user'
        ? 'Signed in. Sets and documents follow you to every device.'
        : state.enabled
          ? 'All features are unlocked. Sign in only to use this workspace on another device.'
          : 'All features are unlocked and saved in this browser.';
    }
    if (state.team) setText('userOrg', state.team.name + ' · ' + roleLabel(state.team.role));
    const reset = document.getElementById('userReset');
    if (reset) reset.hidden = (state.enabled && state.mode === 'user') || !!state.activeTeamId;
    paintTeam();
    return true;
  }

  function initials(name) {
    return String(name || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  }

  function setStatus(text) {
    state.statusText = text;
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
    if (isReadOnly()) {
      setStatus('View only');
      return Promise.resolve(false);
    }
    if (state.saving) {
      state.queued = true;
      return Promise.resolve(false);
    }
    state.saving = true;
    state.queued = false;
    setStatus('Saving…');
    const teamId = state.activeTeamId;
    const editAt = state.edits;
    const body = {
      data: withExtras(snapshot),
      baseRevision: state.mergeNext ? null : baseRevision,
      updatedAt: snapshot.updatedAt || new Date().toISOString(),
    };
    if (teamId) body.teamId = teamId;
    return api('/workspace', { method: 'PUT', body })
      .then((result) => {
        if (teamId !== state.activeTeamId) return true;
        state.revision = Number(result.revision || state.revision);
        state.extrasFp = extraFingerprint();
        if (result.merged && result.data) {
          if (state.edits !== editAt) {
            state.mergeNext = true;
            state.localEdited = true;
            syncStamp();
            return true;
          }
          state.mergeNext = false;
          adoptRemote({ data: result.data, revision: result.revision, updatedAt: result.updatedAt });
          setStatus('Saved ' + new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));
          if (window.toast) window.toast('Merged your changes with your team.', 'ok');
          return true;
        }
        state.mergeNext = false;
        state.localEdited = false;
        clearDirty();
        syncStamp();
        setStatus('Saved ' + new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));
        return true;
      })
      .catch(async (err) => {
        if (teamId !== state.activeTeamId) return false;
        if (err.status === 409 && err.data && err.data.data && attempt < 2) {
          const remote = { data: err.data.data, revision: err.data.revision, updatedAt: err.data.updatedAt };
          if (remoteIsNewer(remote, snapshot)) {
            adoptRemote(remote);
            setStatus('Saved');
            return true;
          }
          state.revision = Number(err.data.revision || 0);
          return pushLocal(snapshot, state.revision, attempt + 1);
        }
        if (err.status === 401 && !teamId && attempt < 1) {
          try {
            const guest = await api('/session/guest', { method: 'POST' });
            state.mode = 'guest';
            state.user = null;
            state.guest = guest.guest || null;
            state.teams = [];
            state.revision = Number((guest.workspace && guest.workspace.revision) || 0);
            state.enabled = true;
            paintChip();
            return pushLocal(snapshot, state.revision, attempt + 1);
          } catch (again) {
            err = again;
          }
        }
        if (err.status === 403 && err.code === 'read_only' && teamId) {
          if (state.team) state.team.role = 'viewer';
          state.localEdited = false;
          state.mergeNext = false;
          clearDirty();
          setStatus('View only');
          paintChip();
          if (window.toast) window.toast('You have view-only access to this workspace.', 'bad');
          return false;
        }
        if (err.status === 404 && teamId) {
          state.localEdited = false;
          if (!state.switching && !state.lostHandling && teamId === state.activeTeamId) {
            await handleTeamLost(err);
          }
          return false;
        }
        if (err.status === 401 && teamId) {
          state.lastError = err.code || 'sign_in_required';
          setStatus('Sign in to sync');
          return false;
        }
        state.lastError = err.code || 'offline';
        setStatus(err.status === 413 ? 'Saved locally — workspace too large' : 'Saved locally');
        if (err.status === 413) {
          if (window.toast) window.toast('This workspace is too large to save online. It is still saved in this browser.', 'bad');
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
  function noteEdit() {
    state.edits += 1;
  }

  function save(snapshot) {
    if (!state.enabled || !snapshot || isReadOnly()) return;
    state.edits += 1;
    markDirty();
    state.latest = snapshot;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      if (isReadOnly()) return;
      pushLocal(state.latest, state.revision);
    }, 700);
  }

  function flushNow(snapshot) {
    const latest = snapshot || (state.bridge && state.bridge.snapshot());
    if (!latest || !state.enabled || isReadOnly()) return Promise.resolve(false);
    clearTimeout(saveTimer);
    return pushLocal(latest, state.revision);
  }

  async function pullWorkspace() {
    if (!state.enabled) return;
    const remote = await api(workspaceUrl(state.activeTeamId));
    const local = state.bridge && state.bridge.snapshot();
    applyRemoteTeam(remote.team);
    if (remoteIsNewer(remote, local)) adoptRemote(remote);
    else if (hasWorkspace(local)) await pushLocal(local, Number(remote.revision || state.revision));
    else { state.revision = Number(remote.revision || 0); syncStamp(); }
  }

  /* ---------------- shared team workspaces ---------------- */
  function isReadOnly() {
    return !!(state.activeTeamId && state.team && state.team.role === 'viewer');
  }

  function workspaceUrl(teamId) {
    return '/workspace' + (teamId ? '?team=' + encodeURIComponent(teamId) : '');
  }

  function clearExtrasLocal() {
    Object.values(EXTRA_KEYS).forEach((key) => {
      try { localStorage.removeItem(key); } catch { /* ignore */ }
    });
    state.extrasFp = extraFingerprint();
  }

  function saveTeamKey() {
    try {
      if (state.activeTeamId) localStorage.setItem(TEAM_KEY, state.activeTeamId);
      else localStorage.removeItem(TEAM_KEY);
    } catch { /* ignore */ }
  }

  function savedTeamKey() {
    try { return localStorage.getItem(TEAM_KEY) || ''; } catch { return ''; }
  }

  function teamEntry(team) {
    if (!team) return null;
    return {
      id: team.id,
      name: team.name,
      role: team.role,
      memberCount: Number(team.memberCount || 0),
    };
  }

  function syncActiveTeam() {
    if (!state.activeTeamId) {
      state.team = null;
      return;
    }
    const found = state.teams.find((t) => t.id === state.activeTeamId);
    if (found) state.team = teamEntry(found);
  }

  function applyRemoteTeam(remoteTeam) {
    if (!remoteTeam) return;
    const base = state.team || {};
    state.team = {
      id: remoteTeam.id || base.id,
      name: remoteTeam.name || base.name,
      role: remoteTeam.role || base.role,
      memberCount: Number.isFinite(Number(remoteTeam.memberCount))
        ? Number(remoteTeam.memberCount)
        : Number(base.memberCount || 0),
    };
  }

  function typingInWorkspace() {
    const active = document.activeElement;
    if (active && active !== document.body) {
      const tag = active.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable) return true;
    }
    const modal = document.getElementById('modalRoot');
    if (modal && modal.innerHTML.trim()) return true;
    return false;
  }

  function applyIncoming(remote) {
    if (!remote || state.saving || state.queued || state.localEdited) return false;
    if (Number(remote.revision || 0) <= state.revision) return false;
    if (typingInWorkspace()) {
      state.pendingRemote = { data: remote.data, revision: remote.revision, updatedAt: remote.updatedAt };
      if (!state.incomingTimer) {
        state.incomingTimer = window.setTimeout(() => {
          state.incomingTimer = 0;
          if (state.pendingRemote) applyIncoming(state.pendingRemote);
        }, 2500);
      }
      return false;
    }
    state.pendingRemote = null;
    adoptRemote(remote);
    if (window.toast) window.toast('Updated with changes from your team.', 'ok');
    return true;
  }

  async function switchTeam(teamId, opts = {}) {
    if (!state.enabled) return false;
    const next = String(teamId || '');
    if (next === state.activeTeamId && !opts.force) return true;
    if (next && !state.teams.some((t) => t.id === next)) return false;
    if (!opts.skipFlush && !isReadOnly()) {
      try { await flushNow(); } catch { /* ignore */ }
    }
    if (saveTimer) clearTimeout(saveTimer);
    stopLive();
    const prevId = state.activeTeamId;
    const prevTeam = state.team;
    const prevOnline = state.online;
    state.switching = true;
    state.activeTeamId = next;
    syncActiveTeam();
    state.online = [];
    state.cursors = {};
    state.pendingRemote = null;
    state.mergeNext = false;
    state.localEdited = false;
    state.edits = 0;
    clearDirty();
    clearExtrasLocal();
    saveTeamKey();
    paintChip();
    try {
      const remote = await api(workspaceUrl(next));
      if (state.activeTeamId !== next) return true;
      applyRemoteTeam(remote.team);
      adoptRemote({ data: remote.data || {}, revision: remote.revision, updatedAt: remote.updatedAt });
    } catch (err) {
      state.activeTeamId = prevId;
      state.team = prevTeam;
      state.online = prevOnline;
      saveTeamKey();
      paintChip();
      if (prevId) startLive(prevId);
      if (window.toast) window.toast(errorMessage(err), 'bad');
      state.switching = false;
      return false;
    }
    state.switching = false;
    if (next) startLive(next);
    setStatus(timeLabel(state.lastSync));
    if (window.toast && !opts.silent) {
      window.toast(state.activeTeamId
        ? 'Switched to ' + (state.team ? state.team.name : 'shared workspace') + '.'
        : 'Switched to your personal workspace.', 'ok');
    }
    return true;
  }

  async function handleTeamLost(err) {
    if (state.lostHandling) return;
    const lostId = state.activeTeamId;
    if (!lostId) return;
    state.lostHandling = true;
    try {
      await switchTeam('', { force: true, skipFlush: true, silent: true });
      if (window.toast) {
        const msg = err && err.code === 'read_only'
          ? 'Your role in this shared workspace changed.'
          : 'This shared workspace is no longer available. You are back on your personal workspace.';
        window.toast(msg, 'bad');
      }
      refreshTeams().catch(() => {});
    } finally {
      state.lostHandling = false;
    }
  }

  function startPolling() {
    if (state.pollTimer) return;
    /* No background polling while the tab is hidden. */
    state.pollTimer = window.setInterval(() => { if (document.visibilityState === 'visible') pollTick(false); }, 6000);
    state.cursorTimer = window.setInterval(() => { if (document.visibilityState === 'visible' && state.activeTeamId) paintCursors(); }, 1500);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && state.enabled) pollTick(true);
    });
  }

  function syncSelfRole() {
    if (!state.user || !state.team) return;
    const selfOnline = state.online.find((p) => p.userId === state.user.id);
    if (selfOnline && selfOnline.role && selfOnline.role !== state.team.role) {
      state.team.role = selfOnline.role;
      paintChip();
      if (window.toast) {
        window.toast(selfOnline.role === 'viewer'
          ? 'Your access changed to view only.'
          : 'Your access changed to ' + roleLabel(selfOnline.role) + '.', 'ok');
      }
    }
  }

  function stopLive() {
    if (state.liveRetry) { clearTimeout(state.liveRetry); state.liveRetry = 0; }
    if (state.live) {
      try { state.live.close(); } catch { /* ignore */ }
      state.live = null;
    }
  }

  function startLive(teamId) {
    stopLive();
    if (!teamId || !state.enabled || typeof EventSource === 'undefined') return;
    const source = new EventSource(API + '/teams/' + encodeURIComponent(teamId) + '/live');
    state.live = source;
    source.addEventListener('presence', (event) => {
      if (state.activeTeamId !== teamId) return;
      try {
        const data = JSON.parse(event.data || '{}');
        state.online = Array.isArray(data.online) ? data.online : [];
        const alive = new Set(state.online.map((p) => p.userId));
        Object.keys(state.cursors || {}).forEach((id) => { if (!alive.has(id)) delete state.cursors[id]; });
        state.online.forEach((p) => {
          if (p.cursor) state.cursors[p.userId] = { ...p.cursor, userId: p.userId, name: p.name, role: p.role };
        });
        syncSelfRole();
        paintTeam();
      } catch { /* ignore a bad frame */ }
    });
    source.addEventListener('cursor', (event) => {
      if (state.activeTeamId !== teamId) return;
      try {
        const data = JSON.parse(event.data || '{}');
        if (!data.userId) return;
        state.cursors[data.userId] = data;
        paintCursors();
      } catch { /* ignore a bad frame */ }
    });
    source.onerror = () => {
      if (state.live !== source) return;
      stopLive();
      if (state.activeTeamId === teamId && state.enabled) {
        state.liveRetry = window.setTimeout(() => {
          state.liveRetry = 0;
          if (state.activeTeamId === teamId && state.enabled) startLive(teamId);
        }, 5000);
      }
    };
    window.setTimeout(() => {
      if (state.activeTeamId === teamId && state.enabled) pollTick(true);
    }, 60);
  }

  async function pollTick(force) {
    if (!state.enabled || state.mode !== 'user') return;
    if (document.hidden && !force) return;
    if (state.switching || state.saving || state.queued) return;
    if (state.activeTeamId) {
      await pollTeam();
      return;
    }
    state.pollCount = (state.pollCount || 0) + 1;
    if (!force && state.pollCount % 3 !== 0) return;
    if (state.localEdited) return;
    const scope = state.activeTeamId;
    try {
      const remote = await api('/workspace');
      if (scope !== state.activeTeamId) return;
      applyIncoming(remote);
    } catch (err) {
      if (err.status === 401) return;
    }
  }

  async function pollTeam() {
    const teamId = state.activeTeamId;
    if (!teamId) return;
    const ctx = state.bridge && typeof state.bridge.context === 'function' ? state.bridge.context() : {};
    let res;
    try {
      res = await api('/teams/' + encodeURIComponent(teamId) + '/presence', {
        method: 'POST',
        body: { docId: (ctx && ctx.docId) || '' },
      });
    } catch (err) {
      if (teamId !== state.activeTeamId) return;
      if (err.status === 404 || err.status === 403) await handleTeamLost(err);
      return;
    }
    if (teamId !== state.activeTeamId) return;
    state.online = Array.isArray(res.online) ? res.online : [];
    syncSelfRole();
    state.online.forEach((p) => {
      if (p.cursor) state.cursors[p.userId] = { ...p.cursor, userId: p.userId, name: p.name, role: p.role };
    });
    paintTeam();
    const remoteRev = Number(res.revision || 0);
    if (remoteRev <= state.revision || state.saving || state.queued || state.localEdited) return;
    try {
      const remote = await api(workspaceUrl(teamId));
      if (teamId !== state.activeTeamId) return;
      applyRemoteTeam(remote.team);
      applyIncoming(remote);
      paintTeam();
    } catch (err) {
      if (err.status === 404 || err.status === 403) await handleTeamLost(err);
    }
  }

  /* ---------------- team API wrappers ---------------- */
  function requireUser() {
    if (state.mode !== 'user') throw new CloudError(401, 'sign_in_required');
  }

  async function refreshTeams() {
    if (!state.enabled || state.mode !== 'user') {
      state.teams = [];
      if (state.activeTeamId) await handleTeamLost({});
      paintChip();
      return state.teams;
    }
    const res = await api('/teams');
    state.teams = Array.isArray(res.teams) ? res.teams : [];
    if (state.activeTeamId) {
      if (!state.teams.some((t) => t.id === state.activeTeamId)) await handleTeamLost({});
      else syncActiveTeam();
    }
    paintChip();
    return state.teams;
  }

  async function createTeam(name, copyCurrent) {
    requireCloud();
    requireUser();
    const res = await api('/teams', { method: 'POST', body: { name } });
    const team = teamEntry(res.team);
    state.teams = [team, ...state.teams.filter((t) => t.id !== team.id)];
    if (copyCurrent) {
      if (!isReadOnly()) await flushNow().catch(() => {});
      const snapshot = state.bridge && state.bridge.snapshot();
      if (saveTimer) clearTimeout(saveTimer);
      state.activeTeamId = team.id;
      state.team = team;
      state.online = [];
      state.pendingRemote = null;
      state.mergeNext = false;
      state.revision = 0;
      state.localEdited = false;
      state.edits = 0;
      clearDirty();
      saveTeamKey();
      paintChip();
      if (snapshot) adoptRemote({ data: withExtras(snapshot), revision: 0, updatedAt: new Date().toISOString() });
      const ok = snapshot ? await pushLocal(snapshot, null) : false;
      startLive(team.id);
      return { team, ok };
    }
    const ok = await switchTeam(team.id);
    return { team, ok };
  }

  async function deleteTeam(teamId) {
    requireCloud();
    requireUser();
    await api('/teams/' + encodeURIComponent(teamId), { method: 'DELETE' });
    state.teams = state.teams.filter((t) => t.id !== teamId);
    if (state.activeTeamId === teamId) {
      await switchTeam('', { force: true, skipFlush: true, silent: true });
      if (window.toast) window.toast('Shared workspace deleted. You are back on your personal workspace.', 'ok');
    }
    paintChip();
    return true;
  }

  async function leaveTeam(teamId) {
    requireCloud();
    requireUser();
    if (!state.user) throw new CloudError(401, 'sign_in_required');
    await api('/teams/' + encodeURIComponent(teamId) + '/members/' + encodeURIComponent(state.user.id), { method: 'DELETE' });
    state.teams = state.teams.filter((t) => t.id !== teamId);
    if (state.activeTeamId === teamId) {
      await switchTeam('', { force: true, skipFlush: true, silent: true });
      if (window.toast) window.toast('You left the shared workspace.', 'ok');
    }
    paintChip();
    return true;
  }

  async function renameTeam(teamId, name) {
    requireCloud();
    requireUser();
    const res = await api('/teams/' + encodeURIComponent(teamId), { method: 'PATCH', body: { name } });
    const updated = res.team || {};
    state.teams = state.teams.map((t) => (t.id === teamId ? { ...t, name: updated.name || t.name } : t));
    if (state.activeTeamId === teamId) syncActiveTeam();
    paintChip();
    return state.teams.find((t) => t.id === teamId);
  }

  async function getMembers(teamId) {
    const res = await api('/teams/' + encodeURIComponent(teamId) + '/members');
    return Array.isArray(res.members) ? res.members : [];
  }

  async function updateMember(teamId, userId, role) {
    const res = await api('/teams/' + encodeURIComponent(teamId) + '/members/' + encodeURIComponent(userId), {
      method: 'PATCH',
      body: { role },
    });
    await refreshTeams().catch(() => {});
    return res;
  }

  async function removeMember(teamId, userId) {
    const res = await api('/teams/' + encodeURIComponent(teamId) + '/members/' + encodeURIComponent(userId), { method: 'DELETE' });
    await refreshTeams().catch(() => {});
    return res;
  }

  async function getInvites(teamId) {
    const res = await api('/teams/' + encodeURIComponent(teamId) + '/invites');
    return Array.isArray(res.invites) ? res.invites : [];
  }

  async function createInvite(teamId, opts = {}) {
    const res = await api('/teams/' + encodeURIComponent(teamId) + '/invites', {
      method: 'POST',
      body: { role: opts.role === 'viewer' ? 'viewer' : 'editor', label: opts.label || '' },
    });
    return res.invite;
  }

  async function revokeInvite(token) {
    return api('/teams/invites/' + encodeURIComponent(token), { method: 'DELETE' });
  }

  async function invitePreview(token) {
    return api('/teams/invite/' + encodeURIComponent(token));
  }

  async function acceptInvite(token) {
    requireCloud();
    requireUser();
    const res = await api('/teams/invite/' + encodeURIComponent(token) + '/accept', { method: 'POST', body: {} });
    await refreshTeams().catch(() => {});
    return res;
  }

  function inviteUrl(token) {
    return location.origin + location.pathname + '#/join/' + encodeURIComponent(token);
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
      return 'This passkey belongs to a different site. Try again on the address you signed up with.';
    }
    if (err.code === 'account_exists') return 'An account already exists for that email. Sign in instead.';
    if (err.code === 'unknown_credential') return 'That passkey is not registered. Create an account or use your password.';
    if (err.code === 'challenge_expired') return 'The passkey prompt timed out. Please try again.';
    if (err.code === 'passkey_unsupported') return 'This browser cannot use passkeys. Sign in with your password instead.';
    if (err.code === 'not_available' || err.code === 'network') {
      return 'Accounts are unavailable right now. Check your connection and try again.';
    }
    if (err.code === 'invalid_email') return 'Enter a valid email address.';
    if (err.code === 'weak_password') return 'Use at least 8 characters for your password.';
    if (err.code === 'invalid_credentials') return 'That email and password do not match.';
    if (err.code === 'rate_limited') return 'Too many attempts. Wait a few minutes and try again.';
    if (err.code === 'sign_in_required') return 'Sign in to use shared workspaces.';
    if (err.code === 'team_not_found') return 'This shared workspace is not available. It may have been deleted, or you were removed.';
    if (err.code === 'not_owner') return 'Only the workspace owner can do that.';
    if (err.code === 'read_only') return 'You have view-only access to this workspace.';
    if (err.code === 'invite_not_found') return 'This invite link is not valid.';
    if (err.code === 'invite_expired') return 'This invite link has expired. Ask the owner for a new link.';
    if (err.code === 'invite_revoked') return 'This invite link was revoked.';
    if (err.code === 'invite_limit') return 'This invite link reached its limit. Ask the owner for a new link.';
    if (err.code === 'team_full') return 'This shared workspace is full.';
    if (err.code === 'owner_cannot_leave') return 'The owner cannot leave the workspace. Delete it instead.';
    if (err.code === 'cannot_change_owner') return 'The owner role cannot be changed.';
    if (err.code === 'team_name_required') return 'Enter a name for the shared workspace.';
    if (err.code === 'invalid_role') return 'Choose editor or viewer.';
    if (err.code === 'member_not_found') return 'That member is no longer in this workspace.';
    if (err.status === 409 && err.code !== 'account_exists') return 'That account already exists.';
    return err.message || 'Something went wrong.';
  }

  /* ---------------- accounts ---------------- */
  function requireCloud() {
    if (!state.enabled) throw new CloudError(0, 'not_available');
  }

  async function finishAuth(result, message) {
    state.activeTeamId = '';
    state.team = null;
    state.online = [];
    state.mergeNext = false;
    state.pendingRemote = null;
    saveTeamKey();
    applyMe(result);
    state.revision = Number((result.workspace && result.workspace.revision) || state.revision);
    state.localEdited = false;
    syncStamp();
    paintChip();
    if (window.toast) window.toast(message, 'ok');
    await pullWorkspace();
    state.bridge && state.bridge.afterAdopt && state.bridge.afterAdopt();
    return result;
  }

  async function passwordSignup(email, name, password) {
    requireCloud();
    const result = await api('/auth/password/register', {
      method: 'POST',
      body: { email, displayName: name, password },
    });
    return finishAuth(result, 'Account created. Your workspace is saved.');
  }

  async function passwordLogin(email, password) {
    requireCloud();
    const result = await api('/auth/password/login', { method: 'POST', body: { email, password } });
    return finishAuth(result, 'Signed in.');
  }

  async function changePassword(current, password) {
    requireCloud();
    const result = await api('/auth/password/change', { method: 'POST', body: { current: current || '', password } });
    await refreshMe();
    paintChip();
    return result;
  }

  async function passkeySignup(email, name) {
    requireCloud();
    if (!supported()) throw new CloudError(0, 'passkey_unsupported');
    const start = await api('/auth/register/options', { method: 'POST', body: { email, displayName: name } });
    const response = await createPasskey(start.options);
    const result = await api('/auth/register/verify', { method: 'POST', body: { response } });
    return finishAuth(result, 'Passkey created. Your workspace is saved.');
  }

  async function passkeyLogin() {
    requireCloud();
    if (!supported()) throw new CloudError(0, 'passkey_unsupported');
    const start = await api('/auth/login/options', { method: 'POST', body: {} });
    const response = await getPasskey(start.options);
    const result = await api('/auth/login/verify', { method: 'POST', body: { response } });
    return finishAuth(result, 'Signed in.');
  }

  async function addPasskey() {
    requireCloud();
    if (!supported()) throw new CloudError(0, 'passkey_unsupported');
    if (!state.user) throw new CloudError(401, 'no_session');
    const start = await api('/auth/register/options', {
      method: 'POST',
      body: { email: state.user.email, displayName: state.user.displayName },
    });
    const response = await createPasskey(start.options);
    await api('/auth/register/verify', { method: 'POST', body: { response } });
    await refreshMe();
    paintChip();
    return true;
  }

  async function refreshMe() {
    const me = await api('/me');
    applyMe(me);
    return me;
  }

  function openAccount() {
    location.hash = state.mode === 'user' ? '#/account' : '#/login';
  }

  async function logout() {
    if (!confirm('Sign out? The workspace stays with your account; this browser will start fresh as a guest.')) return;
    try {
      await api('/auth/logout', { method: 'POST', body: {} });
    } catch { /* the cookie may already be gone */ }
    Object.values(EXTRA_KEYS).forEach((key) => {
      try { localStorage.removeItem(key); } catch { /* ignore */ }
    });
    try { localStorage.removeItem('quickdoc-workspace-v1'); } catch { /* ignore */ }
    try { localStorage.removeItem('quickdoc-session-v1'); } catch { /* ignore */ }
    try { localStorage.removeItem('quickdoc-team-v1'); } catch { /* ignore */ }
    state.mode = 'guest';
    state.user = null;
    state.auth = null;
    stopLive();
    state.teams = [];
    state.activeTeamId = '';
    state.team = null;
    state.online = [];
    state.cursors = {};
    state.mergeNext = false;
    state.pendingRemote = null;
    state.revision = 0;
    state.localEdited = false;
    paintChip();
    if (window.toast) window.toast('Signed out.', 'ok');
    setTimeout(() => { location.hash = '#/'; location.reload(); }, 300);
  }

  function applyMe(me) {
    if (!me) return;
    state.mode = me.mode === 'user' ? 'user' : (me.mode === 'guest' ? 'guest' : 'local');
    state.user = me.user || null;
    state.guest = me.guest || null;
    state.auth = me.auth || null;
    if (Array.isArray(me.teams)) state.teams = me.teams;
    if (state.mode !== 'user') {
      state.teams = [];
      if (state.activeTeamId) {
        state.activeTeamId = '';
        state.team = null;
        state.online = [];
        saveTeamKey();
      }
    } else if (state.activeTeamId) {
      if (!state.teams.some((t) => t.id === state.activeTeamId)) {
        state.activeTeamId = '';
        state.team = null;
        state.online = [];
        saveTeamKey();
      } else {
        syncActiveTeam();
      }
    }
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
  function boot(bridge) {
    return bootInner(bridge).finally(() => settleReady(state));
  }

  async function bootInner(bridge) {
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
      const storedTeam = savedTeamKey();
      state.activeTeamId = storedTeam && state.teams.some((t) => t.id === storedTeam) ? storedTeam : '';
      if (state.activeTeamId) syncActiveTeam();
      else if (storedTeam) saveTeamKey();
      paintChip();
      const remote = await api(workspaceUrl(state.activeTeamId));
      if (state.activeTeamId) {
        applyRemoteTeam(remote.team);
        state.revision = Number(remote.revision || 0);
        state.extrasFp = extraFingerprint();
        const local = bridge.snapshot();
        if (isReadOnly()) {
          state.localEdited = false;
          clearDirty();
          adoptRemote(remote);
        } else if (state.localEdited && hasWorkspace(local)) {
          paintChip();
          await pushLocal(local, Number(remote.revision || 0));
        } else {
          adoptRemote(remote);
        }
      } else {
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
      }
      loadForms();
      startExtrasWatch();
      startPolling();
      if (state.activeTeamId) startLive(state.activeTeamId);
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
      console.info('Cloud sync is off:', err.code || err.message);
      paintChip();
      setStatus('Saved locally');
    }
    return state;
  }

  let extrasTimer = 0;
  function startExtrasWatch() {
    if (extrasTimer) return;
    extrasTimer = window.setInterval(() => {
      if (!state.enabled || isReadOnly()) return;
      const fp = extraFingerprint();
      if (fp !== state.extrasFp) {
        state.extrasFp = fp;
        if (state.bridge) save(state.bridge.snapshot());
      }
    }, 20000);
  }

  /* ---------------- live cursors ---------------- */
  let cursorLastSent = 0;
  let cursorTimer = 0;
  let cursorPending = null;
  let cursorPos = null;

  function queueCursor(x, y) {
    if (!state.activeTeamId || !state.enabled || state.mode !== 'user') return;
    cursorPos = { x, y };
    const now = Date.now();
    const flush = () => {
      cursorTimer = 0;
      if (!cursorPending || !state.activeTeamId) return;
      const teamId = state.activeTeamId;
      const ctx = state.bridge && typeof state.bridge.context === 'function' ? state.bridge.context() : {};
      const body = { x: cursorPending.x, y: cursorPending.y, docId: (ctx && ctx.docId) || '' };
      cursorPending = null;
      cursorLastSent = Date.now();
      api('/teams/' + encodeURIComponent(teamId) + '/cursor', { method: 'POST', body }).catch(() => {});
    };
    cursorPending = { x, y };
    const wait = Math.max(0, 80 - (now - cursorLastSent));
    if (wait === 0) flush();
    else if (!cursorTimer) cursorTimer = window.setTimeout(flush, wait);
  }

  document.addEventListener('pointermove', (event) => {
    if (!state.activeTeamId || !state.enabled) return;
    const x = Math.min(1, Math.max(0, event.clientX / Math.max(1, window.innerWidth)));
    const y = Math.min(1, Math.max(0, event.clientY / Math.max(1, window.innerHeight)));
    queueCursor(x, y);
  }, { passive: true });

  window.addEventListener('hashchange', () => {
    if (state.activeTeamId && cursorPos) queueCursor(cursorPos.x, cursorPos.y);
  });

  /* ---------------- listeners ---------------- */
  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('[data-cloud-action]');
    if (!el) return;
    if (el.dataset.cloudAction === 'open-account') {
      e.preventDefault();
      openAccount();
    }
  });

  window.addEventListener('pagehide', () => {
    if (!state.enabled || !state.bridge || isReadOnly()) return;
    const snapshot = state.bridge.snapshot();
    if (!snapshot) return;
    try {
      fetch(API + '/workspace', {
        method: 'PUT',
        credentials: 'same-origin',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          data: withExtras(snapshot),
          baseRevision: null,
          updatedAt: snapshot.updatedAt || new Date().toISOString(),
          ...(state.activeTeamId ? { teamId: state.activeTeamId } : {}),
        }),
      });
    } catch { /* the last debounced save is already queued */ }
  });

  return {
    boot,
    save,
    noteEdit,
    flushNow,
    pullWorkspace,
    paintChip,
    paintTeam,
    paintPresence,
    paintCursors,
    isReadOnly,
    openAccount,
    ready: () => ready,
    passwordSignup,
    passwordLogin,
    changePassword,
    passkeySignup,
    passkeyLogin,
    addPasskey,
    refreshMe,
    logout,
    errorMessage,
    refreshTeams,
    createTeam,
    switchTeam,
    deleteTeam,
    leaveTeam,
    renameTeam,
    getMembers,
    updateMember,
    removeMember,
    getInvites,
    createInvite,
    revokeInvite,
    invitePreview,
    acceptInvite,
    inviteUrl,
    activeTeam: () => state.team,
    state,
    supported,
  };
})();
