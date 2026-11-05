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
      sub: 'Optional — QuickDoc works fully as a guest. An account just syncs your workspace across devices.',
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

  function handles(view) {
    return view === 'login' || view === 'signup' || view === 'account';
  }

  function mount(route, app) {
    if (route.view === 'account') return mountAccount(app);
    return mountAuth(route.view === 'signup' ? 'signup' : 'login', app);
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
          <a class="auth-brand" href="#/" aria-label="QuickDoc tools home">
            <img class="mark" src="logo.png?v=20261105v9" alt="" width="36" height="36" aria-hidden="true" />
            <strong>QuickDoc<span> tools</span></strong>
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
      location.hash = '#/';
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
          <p class="acct-page-note">Passkeys stay with your device or password manager. QuickDoc only keeps the public key, so there is no secret to leak.</p>
        </div>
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
  }

  return { handles, mount };
})();
