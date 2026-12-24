/* ============================================================
   QuickDoc tools — sign in, sign up and account
   A full-page auth surface: Pip on the left, the form on the right.
   Passwords are the default; passkeys are offered next to them.
   ============================================================ */
'use strict';

var AuthUI = (() => {
  const COPY = {
    login: {
      title: 'Welcome back.',
      sub: 'Sign in to open the same sets and documents on this device.',
      cta: 'Sign in',
      passkey: 'Sign in with a passkey',
      fine: 'No password needed — the passkey finds the account saved for this site.',
    },
    signup: {
      title: 'Create your account.',
      sub: 'Optional — QuikTools works fully as a guest. An account just syncs your workspace across devices.',
      cta: 'Create account',
      passkey: 'Create an account with a passkey',
      fine: 'Passkeys use Face ID, Touch ID, Windows Hello or a security key.',
    },
  };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  const teamUI = { selectedId: '', lastInvite: null };
  const JOIN_KEY = 'quickdoc-join-pending';

  function handles(view) {
    return view === 'login' || view === 'signup' || view === 'account' || view === 'join';
  }

  function mount(route, app) {
    if (route.view === 'account') return mountAccount(app);
    if (route.view === 'join') return mountJoin(route.sub, app);
    return mountAuth(route.view === 'signup' ? 'signup' : 'login', app);
  }

  function teamRoleLabel(role) {
    return role === 'owner' ? 'Owner' : role === 'editor' ? 'Editor' : 'View only';
  }

  function fmtExpiry(value) {
    const d = value ? new Date(value) : null;
    if (!d || Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch { /* fall through to the old copy path */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch { return false; }
  }

  async function readyForAuth() {
    await Promise.race([
      Cloud.ready(),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
    if (!Cloud.state.enabled) throw { code: 'not_available' };
  }

  /* ---------------- sign in / sign up ---------------- */
  function mountAuth(mode, app) {
    const copy = COPY[mode];
    const isSignup = mode === 'signup';

    app.innerHTML = `
      <section class="auth-page">
        <div class="auth-art">
          <a class="auth-brand" href="#/" aria-label="QuikTools home">
            <img class="mark" src="/assets/logo.png?v=20261105v9" alt="" width="36" height="36" aria-hidden="true" />
            <strong>Quik<span>Tools</span></strong>
          </a>
          <div class="auth-stage">
            <span class="auth-paper auth-paper-a" aria-hidden="true"><i></i><i></i><i></i></span>
            <span class="auth-paper auth-paper-b" aria-hidden="true"><i></i><i></i><i></i></span>
            <span class="auth-orbit" aria-hidden="true"></span>
            <div class="auth-pip">${mascotSvg('pet-hero auth-pet', isSignup
              ? 'Hi. I will keep everything in order.'
              : 'Welcome back. I kept your place.')}</div>
          </div>
          <div class="auth-art-copy">
            <h1>Every document,<br />one quiet place.</h1>
            <p>Build a set, fill it in order, and come back to it wherever you are.</p>
            <ul class="auth-points">
              <li>${icon('layers')}<span>Guided sets for visas, work and travel</span></li>
              <li>${icon('shield')}<span>Passkeys or a password — your choice</span></li>
              <li>${icon('sparkle')}<span>One workspace on every device</span></li>
            </ul>
          </div>
        </div>

        <div class="auth-panel">
          <div class="auth-card">
            <div class="auth-switch" role="tablist" aria-label="Account access">
              <a href="#/login" role="tab" aria-selected="${!isSignup}">Sign in</a>
              <a href="#/signup" role="tab" aria-selected="${isSignup}">Create account</a>
            </div>
            <h2>${copy.title}</h2>
            <p class="auth-sub">${copy.sub}</p>

            <form class="auth-form" novalidate>
              ${isSignup ? `
              <label class="field auth-field"><span>Your name</span>
                <input name="name" autocomplete="name" maxlength="80" placeholder="Avery Chen" />
              </label>` : ''}
              <label class="field auth-field"><span>Email</span>
                <input name="email" type="email" autocomplete="email" inputmode="email" required placeholder="you@example.com" />
              </label>
              <label class="field auth-field"><span>Password</span>
                <input name="password" type="password" autocomplete="${isSignup ? 'new-password' : 'current-password'}" minlength="8" maxlength="200" required placeholder="${isSignup ? 'At least 8 characters' : 'Your password'}" />
              </label>
              ${isSignup ? `
              <label class="field auth-field"><span>Confirm password</span>
                <input name="confirm" type="password" autocomplete="new-password" required placeholder="Repeat your password" />
              </label>` : ''}
              <p class="auth-error" role="alert" hidden></p>
              <button class="btn primary block-btn auth-submit" type="submit">${copy.cta} →</button>
            </form>

            <div class="auth-divider"><span>or</span></div>
            <button class="btn block-btn auth-passkey" type="button">${icon('fingerprint')}<span>${copy.passkey}</span></button>
            <p class="auth-fine">${copy.fine}</p>
          </div>
          <p class="auth-guest">Just looking? <a href="#/">Continue as a guest</a> — every feature works without an account.</p>
        </div>
      </section>`;

    const form = app.querySelector('.auth-form');
    const error = app.querySelector('.auth-error');
    const submit = app.querySelector('.auth-submit');
    const passkey = app.querySelector('.auth-passkey');
    const inputs = Array.from(form.querySelectorAll('input'));

    const showError = (message) => {
      error.textContent = message;
      error.hidden = !message;
    };

    const setBusy = (busy) => {
      inputs.forEach((input) => { input.disabled = busy; });
      submit.disabled = busy;
      passkey.disabled = busy;
      submit.textContent = busy ? 'Please wait…' : `${copy.cta} →`;
    };

    const done = () => {
      if (window.Cloud && window.Cloud.flushNow) window.Cloud.flushNow().catch(() => {});
      let pending = '';
      try {
        pending = localStorage.getItem(JOIN_KEY) || '';
        if (pending) localStorage.removeItem(JOIN_KEY);
      } catch { /* ignore */ }
      location.hash = pending ? '#/join/' + encodeURIComponent(pending) : '#/';
    };

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      showError('');
      const email = (form.elements.email.value || '').trim();
      const password = form.elements.password.value || '';
      const name = isSignup ? (form.elements.name.value || '').trim() : '';
      const confirm = isSignup ? (form.elements.confirm.value || '') : '';

      if (!email) return showError('Enter your email address.');
      if (password.length < 8) return showError('Use at least 8 characters for your password.');
      if (isSignup && password !== confirm) return showError('The two passwords do not match.');
      if (!window.Cloud) return showError('Accounts are unavailable right now.');

      setBusy(true);
      try {
        await readyForAuth();
        if (isSignup) await Cloud.passwordSignup(email, name, password);
        else await Cloud.passwordLogin(email, password);
        done();
      } catch (err) {
        setBusy(false);
        showError(Cloud.errorMessage(err));
      }
    });

    passkey.addEventListener('click', async () => {
      showError('');
      if (!window.Cloud) return showError('Accounts are unavailable right now.');
      if (!Cloud.supported()) return showError(Cloud.errorMessage({ code: 'passkey_unsupported' }));
      const email = (form.elements.email.value || '').trim();
      const name = isSignup ? (form.elements.name.value || '').trim() : '';
      if (isSignup && !email) return showError('Enter your email address first.');

      setBusy(true);
      try {
        await readyForAuth();
        if (isSignup) await Cloud.passkeySignup(email, name);
        else await Cloud.passkeyLogin();
        done();
      } catch (err) {
        setBusy(false);
        showError(Cloud.errorMessage(err));
      }
    });
  }

  /* ---------------- signed-in account ---------------- */
  async function mountAccount(app) {
    if (window.Cloud && Cloud.ready) await Cloud.ready();
    if (location.hash.indexOf('#/account') !== 0) return;
    if (!window.Cloud || !Cloud.state || Cloud.state.mode !== 'user') {
      location.replace('#/login');
      return;
    }
    const user = Cloud.state.user || {};
    const auth = Cloud.state.auth || {};
    const name = user.displayName || user.email || 'Account';
    const avatar = String(name).trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || 'Q';
    const methods = [
      auth.password ? 'Password' : '',
      auth.passkeys ? `${auth.passkeys} passkey${auth.passkeys === 1 ? '' : 's'}` : '',
    ].filter(Boolean);

    let teams = [];
    try { teams = await Cloud.refreshTeams(); } catch (err) { teams = Array.isArray(Cloud.state.teams) ? Cloud.state.teams : []; }
    if (location.hash.indexOf('#/account') !== 0) return;
    if (!teamUI.selectedId || !teams.some((t) => t.id === teamUI.selectedId)) {
      teamUI.selectedId = Cloud.state.activeTeamId && teams.some((t) => t.id === Cloud.state.activeTeamId)
        ? Cloud.state.activeTeamId
        : (teams[0] ? teams[0].id : '');
      teamUI.lastInvite = null;
    }
    const selected = teams.find((t) => t.id === teamUI.selectedId) || null;
    let members = [];
    let invites = [];
    if (selected) {
      try { members = await Cloud.getMembers(selected.id); } catch { members = []; }
      if (selected.role === 'owner') {
        try { invites = await Cloud.getInvites(selected.id); } catch { invites = []; }
      }
    }
    if (location.hash.indexOf('#/account') !== 0) return;

    app.innerHTML = `
      <section class="page account-page">
        <div class="acct-page-card">
          <div class="acct-page-head">
            <span class="acct-page-avatar">${esc(avatar)}</span>
            <div>
              <p class="kicker">Your account</p>
              <h1>${esc(name)}</h1>
              <p class="acct-page-email">${esc(user.email || '')}</p>
            </div>
            <span class="acct-page-pill">Signed in</span>
          </div>

          <div class="acct-page-grid">
            <div><small>Sign-in</small><b>${esc(methods.join(' + ') || 'Password')}</b></div>
            <div><small>Passkeys</small><b>${auth.passkeys ? esc(String(auth.passkeys)) : 'None yet'}</b></div>
            <div><small>Last saved</small><b>${esc(Cloud.state.lastSync ? Cloud.state.lastSync.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'Just now')}</b></div>
          </div>

          <div class="acct-page-actions">
            <button class="btn primary" type="button" data-account-action="sync">${icon('cloud')}<span>Save now</span></button>
            ${auth.passkeys ? '' : `<button class="btn" type="button" data-account-action="passkey">${icon('fingerprint')}<span>Add a passkey</span></button>`}
            <a class="btn ghost" href="#/guide">Open guided sets</a>
            <button class="btn danger" type="button" data-account-action="logout">Sign out</button>
          </div>
          <details class="acct-pass">
            <summary>${auth.password ? 'Change password' : 'Add a password'}</summary>
            <form class="acct-pass-form" novalidate>
              ${auth.password ? `<label class="field"><span>Current password</span><input name="current" type="password" autocomplete="current-password" required /></label>` : ''}
              <label class="field"><span>New password</span><input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="200" required placeholder="At least 8 characters" /></label>
              <label class="field"><span>Confirm new password</span><input name="confirm" type="password" autocomplete="new-password" required /></label>
              <p class="auth-error" role="alert" hidden></p>
              <button class="btn mini primary" type="submit">${auth.password ? 'Update password' : 'Set password'}</button>
            </form>
          </details>
          <p class="acct-page-note">Passkeys stay with your device or password manager. QuikTools only keeps the public key, so there is no secret to leak. <a href="#/terms">Terms &amp; Privacy</a></p>
        </div>
        ${sharedWorkspaceHtml(teams, selected, members, invites)}
      </section>`;

    app.querySelector('[data-account-action="sync"]').addEventListener('click', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const ok = await Cloud.flushNow();
        if (window.toast) window.toast(ok ? 'Workspace saved.' : 'Nothing new to save.', ok ? 'ok' : '');
      } finally {
        button.disabled = false;
      }
    });

    const passkey = app.querySelector('[data-account-action="passkey"]');
    if (passkey) {
      passkey.addEventListener('click', async () => {
        passkey.disabled = true;
        try {
          await Cloud.addPasskey();
          if (window.toast) window.toast('Passkey added.', 'ok');
          mountAccount(app);
        } catch (err) {
          if (window.toast) window.toast(Cloud.errorMessage(err), 'bad');
        } finally {
          passkey.disabled = false;
        }
      });
    }

    app.querySelector('[data-account-action="logout"]').addEventListener('click', () => Cloud.logout());

    const passForm = app.querySelector('.acct-pass-form');
    if (passForm) {
      passForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const errorEl = passForm.querySelector('.auth-error');
        const show = (message) => { if (errorEl) { errorEl.textContent = message; errorEl.hidden = !message; } };
        show('');
        const current = passForm.elements.current ? (passForm.elements.current.value || '') : '';
        const password = passForm.elements.password.value || '';
        const confirmPw = passForm.elements.confirm.value || '';
        if (password.length < 8) return show('Use at least 8 characters for your password.');
        if (password !== confirmPw) return show('The two passwords do not match.');
        if (auth.password && !current) return show('Enter your current password.');
        const submit = passForm.querySelector('button[type="submit"]');
        if (submit) submit.disabled = true;
        try {
          await Cloud.changePassword(current, password);
          if (window.toast) window.toast(auth.password ? 'Password updated.' : 'Password added.', 'ok');
          mountAccount(app);
        } catch (err) {
          if (submit) submit.disabled = false;
          show(err && err.code === 'invalid_credentials' ? 'The current password is not correct.' : Cloud.errorMessage(err));
        }
      });
    }

    bindTeamEvents(app);
  }

  /* ---------------- shared workspaces card ---------------- */
  function sharedWorkspaceHtml(teams, selected, members, invites) {
    const activeId = Cloud.state.activeTeamId;
    const list = teams.length
      ? `<ul class="team-list">${teams.map((t) => {
        const active = activeId === t.id;
        return `<li class="team-row${t.id === teamUI.selectedId ? ' is-selected' : ''}">
          <button type="button" class="team-row-main" data-team-action="select" data-id="${esc(t.id)}">
            <span class="team-row-icon" aria-hidden="true">${esc(String(t.name || 'T').trim().slice(0, 1).toUpperCase())}</span>
            <span class="team-row-copy">
              <b>${esc(t.name)}</b>
              <small>${teamRoleLabel(t.role)} · ${esc(String(t.memberCount))} member${Number(t.memberCount) === 1 ? '' : 's'}${active ? ' · Open now' : ''}</small>
            </span>
          </button>
          <span class="team-row-actions">
            ${active ? '' : `<button type="button" class="btn mini" data-team-action="open" data-id="${esc(t.id)}">Open</button>`}
            <button type="button" class="btn mini ghost" data-team-action="select" data-id="${esc(t.id)}">Manage</button>
          </span>
        </li>`;
      }).join('')}</ul>`
      : '<p class="team-empty">No shared workspaces yet. Create one below to work with other people.</p>';

    return `
      <div class="acct-page-card team-page" id="teamSection">
        <div class="team-head">
          <p class="kicker">Shared workspaces</p>
          <h2>Work together</h2>
          <p class="acct-page-email">Share documents, sets and invoices with your team. If two people save at the same time, their changes merge.</p>
        </div>
        <div class="team-layout">
          <div class="team-left">
            ${list}
            <form class="team-create-form" data-team-form="create" novalidate>
              <label class="field"><span>New shared workspace</span>
                <input name="name" maxlength="80" placeholder="Team name" required />
              </label>
              <label class="team-check"><input type="checkbox" name="copy" /> <span>Copy my current workspace into it</span></label>
              <p class="auth-error" role="alert" hidden></p>
              <button class="btn primary" type="submit">Create workspace</button>
            </form>
          </div>
          <div class="team-right">${selected ? teamPanelHtml(selected, members, invites) : ''}</div>
        </div>
      </div>`;
  }

  function teamPanelHtml(team, members, invites) {
    const active = Cloud.state.activeTeamId === team.id;
    const isOwner = team.role === 'owner';
    const membersHtml = members.length
      ? members.map((m) => {
        const self = Cloud.state.user && Cloud.state.user.id === m.userId;
        const canEdit = isOwner && m.role !== 'owner';
        return `<li class="team-member" data-user-id="${esc(m.userId)}">
          <span class="team-row-icon small" aria-hidden="true">${esc(String(m.name || m.email || '?').trim().slice(0, 1).toUpperCase())}</span>
          <span class="team-member-copy">
            <b>${esc(m.name)}${self ? ' (you)' : ''}</b>
            <small>${esc(m.email)}</small>
          </span>
          ${canEdit ? `<select class="team-role-select" data-member-role="${esc(m.userId)}" aria-label="Role for ${esc(m.name)}">
              <option value="editor"${m.role === 'editor' ? ' selected' : ''}>Editor</option>
              <option value="viewer"${m.role === 'viewer' ? ' selected' : ''}>View only</option>
            </select>
            <button type="button" class="btn mini danger" data-team-action="remove-member" data-id="${esc(m.userId)}" data-name="${esc(m.name)}">Remove</button>`
            : `<span class="team-role-pill role-${esc(m.role)}">${teamRoleLabel(m.role)}</span>`}
        </li>`;
      }).join('')
      : '<li class="team-empty">No members to show.</li>';

    const lastInvite = teamUI.lastInvite && teamUI.lastInvite.teamId === team.id ? teamUI.lastInvite : null;
    const inviteBox = lastInvite ? `
      <div class="team-invite-new">
        <p class="team-invite-title">New ${teamRoleLabel(lastInvite.role).toLowerCase()} link — share it with your team</p>
        <div class="team-invite-copy">
          <input type="text" readonly value="${esc(Cloud.inviteUrl(lastInvite.token))}" aria-label="Invite link" />
          <button type="button" class="btn mini primary" data-team-action="copy-invite" data-token="${esc(lastInvite.token)}">Copy link</button>
        </div>
        <small>Anyone with an account who opens this link can join as ${teamRoleLabel(lastInvite.role).toLowerCase()}. It expires ${esc(fmtExpiry(lastInvite.expiresAt))}.</small>
      </div>` : '';
    const invitesHtml = isOwner ? `
      <div class="team-block">
        <h4>Invite links</h4>
        <form class="team-invite-form" data-team-form="invite" data-team-id="${esc(team.id)}" novalidate>
          <label class="field"><span>Role</span>
            <select name="role"><option value="editor">Editor</option><option value="viewer">View only</option></select>
          </label>
          <label class="field"><span>Label (optional)</span><input name="label" maxlength="80" placeholder="For example: Design team" /></label>
          <button class="btn mini primary" type="submit">Create invite link</button>
        </form>
        ${inviteBox}
        ${invites.length ? `<ul class="team-invite-list">${invites.map((inv) => `
          <li class="team-invite-row${inv.active ? '' : ' is-inactive'}">
            <span class="team-invite-info">
              <b>${esc(inv.label || 'Invite link')}</b>
              <small>${teamRoleLabel(inv.role)} · ${esc(String(inv.uses))}/${esc(String(inv.maxUses))} used · ${inv.revokedAt ? 'Revoked' : inv.active ? 'Expires ' + esc(fmtExpiry(inv.expiresAt)) : 'Expired'}</small>
            </span>
            ${inv.active ? `<button type="button" class="btn mini" data-team-action="copy-invite" data-token="${esc(inv.token)}">Copy</button>
              <button type="button" class="btn mini danger" data-team-action="revoke-invite" data-token="${esc(inv.token)}">Revoke</button>` : ''}
          </li>`).join('')}</ul>` : ''}
      </div>` : '';

    return `
      <div class="team-panel" data-team-panel="${esc(team.id)}">
        <div class="team-panel-head">
          <div>
            <h3>${esc(team.name)}</h3>
            <p class="team-panel-sub"><span class="team-role-pill role-${esc(team.role)}">${teamRoleLabel(team.role)}</span>${active ? ' <span class="team-now">Open now</span>' : ''}</p>
          </div>
          <div class="team-panel-actions">
            ${active
              ? '<button type="button" class="btn mini" data-team-action="open-personal">Open my workspace</button>'
              : `<button type="button" class="btn mini primary" data-team-action="open" data-id="${esc(team.id)}">Open workspace</button>`}
          </div>
        </div>

        ${isOwner ? `
        <div class="team-block">
          <h4>Name</h4>
          <form class="team-rename-form" data-team-form="rename" data-team-id="${esc(team.id)}" novalidate>
            <input name="name" maxlength="80" value="${esc(team.name)}" aria-label="Workspace name" required />
            <button class="btn mini" type="submit">Save name</button>
          </form>
        </div>` : ''}

        <div class="team-block">
          <h4>Members (${esc(String(members.length))})</h4>
          <ul class="team-members">${membersHtml}</ul>
        </div>

        ${invitesHtml}

        <div class="team-block team-danger-block">
          ${isOwner
            ? `<button type="button" class="btn mini danger" data-team-action="delete-team" data-id="${esc(team.id)}" data-name="${esc(team.name)}">Delete shared workspace</button>
               <small>The workspace and every document in it are deleted for all members.</small>`
            : `<button type="button" class="btn mini danger" data-team-action="leave-team" data-id="${esc(team.id)}" data-name="${esc(team.name)}">Leave workspace</button>
               <small>You will lose access to its documents.</small>`}
        </div>
      </div>`;
  }

  function bindTeamEvents(app) {
    const section = app.querySelector('#teamSection');
    if (!section) return;
    const remount = () => { if (location.hash.indexOf('#/account') === 0) mountAccount(app); };
    const run = async (button, fn, okMessage) => {
      if (button) button.disabled = true;
      try {
        const result = await fn();
        if (window.toast && okMessage) window.toast(okMessage, 'ok');
        return result;
      } catch (err) {
        if (window.toast) window.toast(Cloud.errorMessage(err), 'bad');
        return null;
      } finally {
        if (button) button.disabled = false;
      }
    };

    section.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-team-action]');
      if (!button) return;
      const action = button.dataset.teamAction;
      const id = button.dataset.id || '';
      const panel = button.closest('[data-team-panel]');
      const teamId = panel ? panel.dataset.teamPanel : '';
      if (action === 'select') {
        teamUI.selectedId = id;
        teamUI.lastInvite = null;
        remount();
        return;
      }
      if (action === 'open') {
        const ok = await run(button, () => Cloud.switchTeam(id), '');
        if (ok !== null) remount();
        return;
      }
      if (action === 'open-personal') {
        const ok = await run(button, () => Cloud.switchTeam(''), '');
        if (ok !== null) remount();
        return;
      }
      if (action === 'copy-invite') {
        const copied = await copyText(Cloud.inviteUrl(button.dataset.token));
        if (window.toast) window.toast(copied ? 'Invite link copied.' : 'Could not copy. Select the link and copy it.', copied ? 'ok' : 'bad');
        return;
      }
      if (action === 'revoke-invite') {
        if (!confirm('Revoke this invite link? People who have not joined yet can no longer use it.')) return;
        const ok = await run(button, () => Cloud.revokeInvite(button.dataset.token), 'Invite link revoked.');
        if (ok !== null) {
          if (teamUI.lastInvite && teamUI.lastInvite.token === button.dataset.token) teamUI.lastInvite = null;
          remount();
        }
        return;
      }
      if (action === 'remove-member') {
        if (!confirm(`Remove ${button.dataset.name || 'this member'} from the shared workspace?`)) return;
        const ok = await run(button, () => Cloud.removeMember(teamId, id), 'Member removed.');
        if (ok !== null) remount();
        return;
      }
      if (action === 'leave-team') {
        if (!confirm(`Leave "${button.dataset.name || 'this workspace'}"? You will lose access to its documents.`)) return;
        const ok = await run(button, () => Cloud.leaveTeam(id), '');
        if (ok !== null) { teamUI.selectedId = ''; teamUI.lastInvite = null; remount(); }
        return;
      }
      if (action === 'delete-team') {
        if (!confirm(`Delete "${button.dataset.name || 'this workspace'}"? All documents in it are deleted for every member. This cannot be undone.`)) return;
        const ok = await run(button, () => Cloud.deleteTeam(id), '');
        if (ok !== null) { teamUI.selectedId = ''; teamUI.lastInvite = null; remount(); }
        return;
      }
    });

    section.addEventListener('change', async (event) => {
      const select = event.target.closest('[data-member-role]');
      if (!select) return;
      const panel = select.closest('[data-team-panel]');
      if (!panel) return;
      select.disabled = true;
      try {
        await Cloud.updateMember(panel.dataset.teamPanel, select.dataset.memberRole, select.value);
        if (window.toast) window.toast('Member role updated.', 'ok');
        remount();
      } catch (err) {
        select.disabled = false;
        if (window.toast) window.toast(Cloud.errorMessage(err), 'bad');
      }
    });

    section.addEventListener('submit', async (event) => {
      const form = event.target.closest('[data-team-form]');
      if (!form) return;
      event.preventDefault();
      const kind = form.dataset.teamForm;
      const errorEl = form.querySelector('.auth-error');
      const show = (message) => { if (errorEl) { errorEl.textContent = message; errorEl.hidden = !message; } };
      show('');
      if (kind === 'create') {
        const name = String(form.elements.name.value || '').trim();
        if (!name) return show('Enter a name for the shared workspace.');
        const copy = !!(form.elements.copy && form.elements.copy.checked);
        const button = form.querySelector('button[type="submit"]');
        if (button) button.disabled = true;
        try {
          const res = await Cloud.createTeam(name, copy);
          teamUI.selectedId = res.team.id;
          teamUI.lastInvite = null;
          if (window.toast) window.toast(copy ? 'Shared workspace created with a copy of your workspace.' : 'Shared workspace created.', 'ok');
          remount();
        } catch (err) {
          if (button) button.disabled = false;
          show(Cloud.errorMessage(err));
        }
        return;
      }
      if (kind === 'rename') {
        const teamId = form.dataset.teamId;
        const name = String(form.elements.name.value || '').trim();
        if (!name) return show('Enter a name for the shared workspace.');
        const button = form.querySelector('button[type="submit"]');
        if (button) button.disabled = true;
        try {
          await Cloud.renameTeam(teamId, name);
          if (window.toast) window.toast('Workspace renamed.', 'ok');
          remount();
        } catch (err) {
          if (button) button.disabled = false;
          show(Cloud.errorMessage(err));
        }
        return;
      }
      if (kind === 'invite') {
        const teamId = form.dataset.teamId;
        const role = form.elements.role.value === 'viewer' ? 'viewer' : 'editor';
        const label = String(form.elements.label.value || '').trim();
        const button = form.querySelector('button[type="submit"]');
        if (button) button.disabled = true;
        try {
          const invite = await Cloud.createInvite(teamId, { role, label });
          teamUI.lastInvite = { ...invite, teamId };
          await copyText(Cloud.inviteUrl(invite.token)).catch(() => false);
          if (window.toast) window.toast('Invite link created and copied.', 'ok');
          remount();
        } catch (err) {
          if (button) button.disabled = false;
          show(Cloud.errorMessage(err));
        }
      }
    });
  }

  /* ---------------- join a shared workspace ---------------- */
  async function mountJoin(token, app) {
    if (window.Cloud && Cloud.ready) await Cloud.ready();
    const hashAtMount = location.hash;
    app.innerHTML = `
      <section class="page join-page">
        <div class="team-join-card">
          <p class="kicker">Shared workspace</p>
          <h1>Checking invite…</h1>
          <p class="lede">One moment.</p>
        </div>
      </section>`;
    if (!window.Cloud || !token) return;
    let info;
    try {
      info = await Cloud.invitePreview(token);
    } catch (err) {
      if (location.hash !== hashAtMount) return;
      app.innerHTML = `
        <section class="page join-page">
          <div class="team-join-card">
            <p class="kicker">Shared workspace</p>
            <h1>Invite not available</h1>
            <p class="lede">${esc(Cloud.errorMessage(err))}</p>
            <div class="team-join-actions"><a class="btn primary" href="#/">Go to QuikTools</a></div>
          </div>
        </section>`;
      return;
    }
    if (location.hash !== hashAtMount) return;
    const team = info.team || {};
    const roleText = info.role === 'viewer' ? 'View only' : 'Editor';
    const signedIn = Cloud.state.mode === 'user';
    const joined = Boolean(info.joined);
    const expiresText = fmtExpiry(info.expiresAt);
    app.innerHTML = `
      <section class="page join-page">
        <div class="team-join-card">
          <p class="kicker">Shared workspace invite</p>
          <h1>${esc(team.name || 'Shared workspace')}</h1>
          <p class="lede">${esc(team.ownerName || 'The owner')} invited you to work together on this shared workspace.</p>
          <div class="team-join-meta">
            <div><small>Access</small><b>${roleText}</b></div>
            <div><small>Members</small><b>${esc(String(team.memberCount || 1))}</b></div>
            ${expiresText ? `<div><small>Link expires</small><b>${esc(expiresText)}</b></div>` : ''}
          </div>
          ${joined ? '<p class="team-join-note">You are already a member of this workspace.</p>' : ''}
          <p class="auth-error" role="alert" hidden></p>
          <div class="team-join-actions">
            ${signedIn
              ? `<button class="btn primary" type="button" data-join-action="accept">${joined ? 'Open shared workspace' : 'Join workspace'}</button>`
              : `<button class="btn primary" type="button" data-join-action="signin">Sign in to join</button>
                 <a class="btn" href="#/signup" data-join-action="signup">Create an account</a>`}
            <a class="btn ghost" href="#/">Not now</a>
          </div>
          ${signedIn ? '' : '<p class="team-join-note">Sign in or create an account first. This invite is kept for you until you finish.</p>'}
        </div>
      </section>`;

    const errorEl = app.querySelector('.auth-error');
    const show = (message) => { if (errorEl) { errorEl.textContent = message; errorEl.hidden = !message; } };
    const remember = () => { try { localStorage.setItem(JOIN_KEY, token); } catch { /* ignore */ } };

    const signin = app.querySelector('[data-join-action="signin"]');
    if (signin) signin.addEventListener('click', () => { remember(); location.hash = '#/login'; });
    const signup = app.querySelector('[data-join-action="signup"]');
    if (signup) signup.addEventListener('click', remember);

    const accept = app.querySelector('[data-join-action="accept"]');
    if (accept) {
      accept.addEventListener('click', async () => {
        show('');
        accept.disabled = true;
        try {
          await readyForAuth();
          const res = await Cloud.acceptInvite(token);
          const switched = await Cloud.switchTeam(res.team.id);
          if (window.toast) window.toast(res.alreadyMember ? 'Opening ' + res.team.name + '…' : 'You joined ' + res.team.name + '.', 'ok');
          if (switched) location.hash = '#/';
          else {
            accept.disabled = false;
            if (window.toast) window.toast('Joined. Open it from Account → Shared workspaces.', 'ok');
          }
        } catch (err) {
          accept.disabled = false;
          show(Cloud.errorMessage(err));
        }
      });
    }
  }

  return { handles, mount };
})();
