/* ============================================================
   QuickDoc tools — VPS API
   Guest sessions, passkey accounts, workspace sync and the
   official-form registry used by the document agent.
   ============================================================ */
'use strict';

const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require('@simplewebauthn/server');
const { query, pool } = require('./db');
const { prune } = require('./prune');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT || 8080);
const RP_ID = process.env.RP_ID || 'localhost';
const RP_ORIGIN = (process.env.RP_ORIGIN || `http://localhost:${PORT}`).replace(/\/+$/, '');
const RP_NAME = process.env.RP_NAME || 'QuickDoc tools';
const EXPECTED_ORIGINS = Array.from(new Set([RP_ORIGIN, process.env.APP_ORIGIN].filter(Boolean)));
const COOKIE_SECURE = String(process.env.COOKIE_SECURE ?? (RP_ORIGIN.startsWith('https:') ? '1' : '0')) === '1';
const COOKIE_DOMAIN = process.env.COOKIE_DOMAIN || undefined;
const SESSION_DAYS = Math.max(1, Number(process.env.SESSION_DAYS || 180));
const GUEST_DAYS = Math.max(1, Number(process.env.GUEST_DAYS || 30));
const CHALLENGE_MINUTES = Math.max(1, Number(process.env.CHALLENGE_MINUTES || 10));
const MAX_WORKSPACE_MB = Math.max(1, Number(process.env.MAX_WORKSPACE_MB || 20));
const AGENT_TOKEN = process.env.AGENT_TOKEN || '';
const AGENT_CHECK_HOURS = Math.max(1, Number(process.env.AGENT_CHECK_HOURS || 24));
const SERVE_STATIC = String(process.env.SERVE_STATIC ?? '1') !== '0';
const SESSION_COOKIE = 'qd_session';
const CHALLENGE_COOKIE = 'qd_chal';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', String(process.env.TRUST_PROXY || '0') === '0' ? false : 1);
app.use(express.json({ limit: `${MAX_WORKSPACE_MB}mb` }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

/* ---------------- helpers ---------------- */
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const randomId = (prefix) => prefix + crypto.randomBytes(18).toString('base64url');
const days = (n) => `${n} days`;
const nowIso = () => new Date().toISOString();

function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((part) => {
    const at = part.indexOf('=');
    if (at < 0) return;
    const key = part.slice(0, at).trim();
    if (!key) return;
    let value = part.slice(at + 1).trim();
    try { value = decodeURIComponent(value); } catch { /* keep raw */ }
    out[key] = value;
  });
  return out;
}

function cookieOptions(maxAgeMs) {
  return {
    httpOnly: true,
    secure: COOKIE_SECURE,
    sameSite: 'lax',
    path: '/',
    domain: COOKIE_DOMAIN,
    maxAge: maxAgeMs,
  };
}

function setSessionCookie(res, token, sessionDays) {
  res.cookie(SESSION_COOKIE, token, cookieOptions(sessionDays * 86400000));
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: COOKIE_SECURE, sameSite: 'lax', path: '/', domain: COOKIE_DOMAIN });
}

function setChallengeCookie(res, id) {
  res.cookie(CHALLENGE_COOKIE, id, {
    ...cookieOptions(CHALLENGE_MINUTES * 60000),
    path: '/api/auth',
  });
}

function clearChallengeCookie(res) {
  res.clearCookie(CHALLENGE_COOKIE, { httpOnly: true, secure: COOKIE_SECURE, sameSite: 'lax', path: '/api/auth', domain: COOKIE_DOMAIN });
}

function fail(res, status, error, extra) {
  return res.status(status).json({ error, ...(extra || {}) });
}

function validEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : '';
}

function validId(value, max = 80) {
  return typeof value === 'string' && value.length <= max && /^[a-z0-9][a-z0-9._:-]*$/i.test(value);
}

function safeHttpsUrl(value) {
  if (typeof value !== 'string' || value.length > 2000) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

function timingSafeEqualText(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function sameOrigin(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next();
  if (EXPECTED_ORIGINS.includes(origin)) return next();
  try {
    const parsed = new URL(origin);
    if (parsed.host === req.get('host')) return next();
  } catch { /* fall through */ }
  return fail(res, 403, 'bad_origin');
}

app.use('/api', sameOrigin);

/* very small in-memory limiter for session and auth endpoints */
const buckets = new Map();
function rateLimit(name, max, windowMs) {
  return (req, res, next) => {
    const key = `${name}:${req.ip}`;
    const now = Date.now();
    const bucket = buckets.get(key);
    if (!bucket || bucket.reset < now) {
      buckets.set(key, { count: 1, reset: now + windowMs });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > max) return fail(res, 429, 'rate_limited');
    return next();
  };
}
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) if (bucket.reset < now) buckets.delete(key);
}, 600000).unref();

app.use('/api/auth', rateLimit('auth', 40, 600000));
app.use('/api/session/guest', rateLimit('guest', 30, 600000));

/* ---------------- sessions ---------------- */
async function loadSession(req) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token) return null;
  const tokenHash = sha256(token);
  const result = await query(
    `select s.token_hash, s.kind, s.user_id, s.guest_id, s.expires_at,
            u.email, u.display_name, g.expires_at as guest_expires_at
       from sessions s
       left join users u on u.id = s.user_id
       left join guests g on g.id = s.guest_id
      where s.token_hash = $1 and s.expires_at > now()
      limit 1`,
    [tokenHash]
  );
  if (!result.rowCount) return null;
  const session = result.rows[0];
  if (session.kind === 'guest' && (!session.guest_expires_at || new Date(session.guest_expires_at) <= new Date())) {
    await query('delete from sessions where token_hash = $1', [tokenHash]).catch(() => {});
    return null;
  }
  query('update sessions set last_seen_at = now() where token_hash = $1', [tokenHash]).catch(() => {});
  return session;
}

async function requireSession(req, res, next) {
  try {
    const session = await loadSession(req);
    if (!session) return fail(res, 401, 'no_session');
    req.session = session;
    return next();
  } catch (err) {
    return next(err);
  }
}

async function createGuestSession(res) {
  const guestId = randomId('gst_');
  const token = randomId('s_');
  await query(
    `insert into guests (id, expires_at) values ($1, now() + $2::interval)`,
    [guestId, days(GUEST_DAYS)]
  );
  await query(
    `insert into workspaces (owner_kind, owner_id, data)
     values ('guest', $1, '{}'::jsonb)
     on conflict do nothing`,
    [guestId]
  );
  await query(
    `insert into sessions (token_hash, kind, guest_id, expires_at)
     values ($1, 'guest', $2, now() + $3::interval)`,
    [sha256(token), guestId, days(GUEST_DAYS)]
  );
  setSessionCookie(res, token, GUEST_DAYS);
  return { kind: 'guest', guestId };
}

async function createUserSession(res, userId) {
  const token = randomId('s_');
  await query(
    `insert into sessions (token_hash, kind, user_id, expires_at)
     values ($1, 'user', $2, now() + $3::interval)`,
    [sha256(token), userId, days(SESSION_DAYS)]
  );
  setSessionCookie(res, token, SESSION_DAYS);
}

/* guest -> user, keeping the workspace and device session */
async function upgradeSession(req, res, userId, guestId) {
  const existing = req.session;
  if (existing && existing.kind === 'guest') {
    await query(
      `update sessions
          set kind = 'user', user_id = $1, guest_id = null,
              expires_at = now() + $2::interval, last_seen_at = now()
        where token_hash = $3`,
      [userId, days(SESSION_DAYS), existing.token_hash]
    );
    await adoptGuestWorkspace(userId, existing.guest_id);
    return;
  }
  if (existing && existing.kind === 'user' && existing.user_id === userId) {
    await query(
      `update sessions set expires_at = now() + $1::interval, last_seen_at = now()
        where token_hash = $2`,
      [days(SESSION_DAYS), existing.token_hash]
    );
    return;
  }
  if (existing) {
    await query('delete from sessions where token_hash = $1', [existing.token_hash]).catch(() => {});
    if (existing.kind === 'guest') await adoptGuestWorkspace(userId, existing.guest_id);
  }
  await createUserSession(res, userId);
}

async function adoptGuestWorkspace(userId, guestId) {
  if (!guestId) return;
  await query(
    `insert into workspaces (owner_kind, owner_id, data, revision, created_at, updated_at)
     select 'user', $1, data, revision, created_at, updated_at
       from workspaces
      where owner_kind = 'guest' and owner_id = $2
     on conflict (owner_kind, owner_id) do nothing`,
    [userId, guestId]
  );
  await query(
    `update workspaces uw
        set data = gw.data, revision = uw.revision + 1, updated_at = now()
       from workspaces gw
      where uw.owner_kind = 'user' and uw.owner_id = $1
        and gw.owner_kind = 'guest' and gw.owner_id = $2
        and coalesce(jsonb_array_length(uw.data->'docs'), 0) = 0
        and gw.data <> '{}'::jsonb`,
    [userId, guestId]
  );
  await query(
    `delete from workspaces where owner_kind = 'guest' and owner_id = $1`,
    [guestId]
  ).catch(() => {});
}

function mePayload(session) {
  return {
    mode: session.kind,
    user: session.kind === 'user'
      ? { id: session.user_id, email: session.email, displayName: session.display_name }
      : null,
    guest: session.kind === 'guest'
      ? { id: session.guest_id, expiresAt: session.guest_expires_at }
      : null,
    serverTime: nowIso(),
  };
}

async function workspaceFor(session) {
  const ownerKind = session.kind;
  const ownerId = session.kind === 'user' ? session.user_id : session.guest_id;
  const result = await query(
    `select data, revision, updated_at
       from workspaces
      where owner_kind = $1 and owner_id = $2`,
    [ownerKind, ownerId]
  );
  if (result.rowCount) {
    return {
      ownerKind,
      ownerId,
      data: result.rows[0].data,
      revision: Number(result.rows[0].revision),
      updatedAt: result.rows[0].updated_at,
    };
  }
  const inserted = await query(
    `insert into workspaces (owner_kind, owner_id, data)
     values ($1, $2, '{}'::jsonb)
     on conflict (owner_kind, owner_id) do nothing
     returning data, revision, updated_at`,
    [ownerKind, ownerId]
  );
  if (inserted.rowCount) {
    return {
      ownerKind,
      ownerId,
      data: inserted.rows[0].data,
      revision: Number(inserted.rows[0].revision),
      updatedAt: inserted.rows[0].updated_at,
    };
  }
  const again = await query(
    `select data, revision, updated_at from workspaces where owner_kind = $1 and owner_id = $2`,
    [ownerKind, ownerId]
  );
  return {
    ownerKind,
    ownerId,
    data: again.rows[0].data,
    revision: Number(again.rows[0].revision),
    updatedAt: again.rows[0].updated_at,
  };
}

/* ---------------- health and session ---------------- */
app.get('/api/health', async (req, res) => {
  try {
    await query('select 1');
    res.json({ ok: true, time: nowIso(), rpId: RP_ID });
  } catch (err) {
    res.status(503).json({ ok: false, error: 'db_unavailable' });
  }
});

app.get('/api/me', async (req, res, next) => {
  try {
    const session = await loadSession(req);
    if (!session) return fail(res, 401, 'no_session');
    const workspace = await workspaceFor(session);
    res.json({
      ...mePayload(session),
      workspace: {
        revision: workspace.revision,
        updatedAt: workspace.updatedAt,
        empty: !workspace.data || Object.keys(workspace.data).length === 0,
      },
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/session/guest', async (req, res, next) => {
  try {
    const existing = await loadSession(req);
    if (existing) {
      const workspace = await workspaceFor(existing);
      return res.json({ ...mePayload(existing), workspace: { revision: workspace.revision, updatedAt: workspace.updatedAt } });
    }
    const guest = await createGuestSession(res);
    res.status(201).json({
      mode: 'guest',
      user: null,
      guest: { id: guest.guestId },
      workspace: { revision: 0, updatedAt: nowIso(), empty: true },
      serverTime: nowIso(),
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/logout', async (req, res, next) => {
  try {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token) await query('delete from sessions where token_hash = $1', [sha256(token)]);
    clearSessionCookie(res);
    clearChallengeCookie(res);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

/* ---------------- workspace sync ---------------- */
app.get('/api/workspace', requireSession, async (req, res, next) => {
  try {
    const workspace = await workspaceFor(req.session);
    res.json({
      data: workspace.data,
      revision: workspace.revision,
      updatedAt: workspace.updatedAt,
      mode: req.session.kind,
    });
  } catch (err) {
    next(err);
  }
});

app.put('/api/workspace', requireSession, async (req, res, next) => {
  try {
    const body = req.body || {};
    const data = body.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return fail(res, 400, 'invalid_workspace');
    }
    const size = Buffer.byteLength(JSON.stringify(data));
    if (size > MAX_WORKSPACE_MB * 1024 * 1024) {
      return fail(res, 413, 'workspace_too_large', { limitMb: MAX_WORKSPACE_MB });
    }
    const ownerKind = req.session.kind;
    const ownerId = ownerKind === 'user' ? req.session.user_id : req.session.guest_id;
    const baseRevision = Number.isFinite(Number(body.baseRevision)) ? Number(body.baseRevision) : null;

    let updated;
    if (baseRevision === null) {
      updated = await query(
        `insert into workspaces (owner_kind, owner_id, data, revision)
         values ($1, $2, $3, 1)
         on conflict (owner_kind, owner_id)
         do update set data = excluded.data, revision = workspaces.revision + 1, updated_at = now()
         returning revision, updated_at`,
        [ownerKind, ownerId, JSON.stringify(data)]
      );
    } else {
      updated = await query(
        `update workspaces
            set data = $1, revision = revision + 1, updated_at = now()
          where owner_kind = $2 and owner_id = $3 and revision = $4
          returning revision, updated_at`,
        [JSON.stringify(data), ownerKind, ownerId, baseRevision]
      );
      if (!updated.rowCount) {
        const current = await query(
          `select data, revision, updated_at from workspaces where owner_kind = $1 and owner_id = $2`,
          [ownerKind, ownerId]
        );
        if (!current.rowCount) {
          updated = await query(
            `insert into workspaces (owner_kind, owner_id, data, revision)
             values ($1, $2, $3, 1)
             on conflict (owner_kind, owner_id)
             do update set data = excluded.data, revision = workspaces.revision + 1, updated_at = now()
             returning revision, updated_at`,
            [ownerKind, ownerId, JSON.stringify(data)]
          );
        } else if (Number(current.rows[0].revision) !== baseRevision) {
          return res.status(409).json({
            error: 'conflict',
            revision: Number(current.rows[0].revision),
            updatedAt: current.rows[0].updated_at,
            data: current.rows[0].data,
          });
        } else {
          updated = await query(
            `update workspaces
                set data = $1, revision = revision + 1, updated_at = now()
              where owner_kind = $2 and owner_id = $3 and revision = $4
              returning revision, updated_at`,
            [JSON.stringify(data), ownerKind, ownerId, baseRevision]
          );
          if (!updated.rowCount) return fail(res, 409, 'conflict');
        }
      }
    }

    if (ownerKind === 'guest') {
      await query(
        `update guests set last_seen_at = now(), expires_at = now() + $2::interval where id = $1`,
        [ownerId, days(GUEST_DAYS)]
      ).catch(() => {});
      await query(
        `update sessions set expires_at = now() + $2::interval where token_hash = $1 and kind = 'guest'`,
        [req.session.token_hash, days(GUEST_DAYS)]
      ).catch(() => {});
    } else {
      await query('update users set last_seen_at = now() where id = $1', [ownerId]).catch(() => {});
    }

    res.json({
      ok: true,
      revision: Number(updated.rows[0].revision),
      updatedAt: updated.rows[0].updated_at,
    });
  } catch (err) {
    next(err);
  }
});

/* ---------------- passkeys ---------------- */
function credentialToJson(row) {
  return {
    id: row.credential_id,
    publicKey: new Uint8Array(row.public_key),
    counter: Number(row.counter),
    transports: Array.isArray(row.transports) ? row.transports : [],
  };
}

app.post('/api/auth/register/options', requireSession, async (req, res, next) => {
  try {
    const email = validEmail(req.body && req.body.email);
    if (!email) return fail(res, 400, 'invalid_email');
    const displayName = String((req.body && req.body.displayName) || '').trim().slice(0, 80) || email.split('@')[0];

    let user = (await query('select * from users where email = $1', [email])).rows[0];
    if (user) {
      const creds = await query('select count(*)::int as count from webauthn_credentials where user_id = $1', [user.id]);
      if (creds.rows[0].count > 0) return fail(res, 409, 'account_exists');
      await query('update users set display_name = $2, updated_at = now() where id = $1', [user.id, displayName]);
      user = { ...user, display_name: displayName };
    } else {
      user = (await query(
        `insert into users (email, display_name) values ($1, $2) returning *`,
        [email, displayName]
      )).rows[0];
    }

    const existing = await query(
      `select credential_id, transports from webauthn_credentials where user_id = $1`,
      [user.id]
    );

    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID: RP_ID,
      userID: Buffer.from(user.id.replace(/-/g, ''), 'hex'),
      userName: email,
      userDisplayName: displayName,
      attestationType: 'none',
      excludeCredentials: existing.rows.map((row) => ({
        id: row.credential_id,
        transports: row.transports || [],
      })),
      authenticatorSelection: {
        residentKey: 'required',
        userVerification: 'required',
      },
      timeout: 120000,
    });

    const challengeId = randomId('chl_');
    await query(
      `insert into webauthn_challenges (id, challenge, kind, user_id, payload, expires_at)
       values ($1, $2, 'register', $3, $4, now() + $5::interval)`,
      [
        challengeId,
        options.challenge,
        user.id,
        JSON.stringify({ email, displayName }),
        `${CHALLENGE_MINUTES} minutes`,
      ]
    );
    setChallengeCookie(res, challengeId);
    res.json({ options, user: { id: user.id, email, displayName } });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/register/verify', requireSession, async (req, res, next) => {
  try {
    const challengeId = parseCookies(req.headers.cookie)[CHALLENGE_COOKIE];
    const response = req.body && req.body.response;
    if (!challengeId || !response) return fail(res, 400, 'missing_challenge');
    const found = await query(
      `select * from webauthn_challenges
        where id = $1 and kind = 'register' and expires_at > now()`,
      [challengeId]
    );
    await query('delete from webauthn_challenges where id = $1', [challengeId]).catch(() => {});
    clearChallengeCookie(res);
    if (!found.rowCount) return fail(res, 400, 'challenge_expired');
    const challenge = found.rows[0];
    const user = (await query('select * from users where id = $1', [challenge.user_id])).rows[0];
    if (!user) return fail(res, 400, 'unknown_user');

    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response,
        expectedChallenge: challenge.challenge,
        expectedOrigin: EXPECTED_ORIGINS,
        expectedRPID: RP_ID,
        requireUserVerification: true,
      });
    } catch (err) {
      return fail(res, 400, 'verification_failed', { detail: err.message });
    }
    if (!verification.verified || !verification.registrationInfo) {
      return fail(res, 400, 'verification_failed');
    }

    const info = verification.registrationInfo;
    const credential = info.credential;
    if (!credential || !credential.id || !credential.publicKey) {
      return fail(res, 400, 'unsupported_authenticator');
    }

    const saved = await query(
      `insert into webauthn_credentials
         (user_id, credential_id, public_key, counter, transports, device_type, backed_up, last_used_at)
       values ($1, $2, $3, $4, $5, $6, $7, now())
       on conflict (credential_id) do update
         set public_key = excluded.public_key,
             counter = excluded.counter,
             transports = excluded.transports,
             device_type = excluded.device_type,
             backed_up = excluded.backed_up,
             last_used_at = now()
         where webauthn_credentials.user_id = excluded.user_id
       returning id`,
      [
        user.id,
        credential.id,
        Buffer.from(credential.publicKey),
        Number(credential.counter || 0),
        Array.isArray(credential.transports) ? credential.transports : [],
        info.credentialDeviceType || 'singleDevice',
        Boolean(info.credentialBackedUp),
      ]
    );
    if (!saved.rowCount) return fail(res, 409, 'credential_exists');

    await upgradeSession(req, res, user.id, req.session.kind === 'guest' ? req.session.guest_id : null);
    const workspace = await workspaceFor({ kind: 'user', user_id: user.id });
    res.json({
      ok: true,
      mode: 'user',
      user: { id: user.id, email: user.email, displayName: user.display_name },
      guest: null,
      serverTime: nowIso(),
      workspace: { revision: workspace.revision, updatedAt: workspace.updatedAt },
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/login/options', rateLimit('login', 30, 600000), async (req, res, next) => {
  try {
    const options = await generateAuthenticationOptions({
      rpID: RP_ID,
      allowCredentials: [],
      userVerification: 'required',
      timeout: 120000,
    });
    const challengeId = randomId('chl_');
    await query(
      `insert into webauthn_challenges (id, challenge, kind, payload, expires_at)
       values ($1, $2, 'login', '{}'::jsonb, now() + $3::interval)`,
      [challengeId, options.challenge, `${CHALLENGE_MINUTES} minutes`]
    );
    setChallengeCookie(res, challengeId);
    res.json({ options });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/login/verify', rateLimit('login', 30, 600000), async (req, res, next) => {
  try {
    const challengeId = parseCookies(req.headers.cookie)[CHALLENGE_COOKIE];
    const response = req.body && req.body.response;
    if (!challengeId || !response || !response.id) return fail(res, 400, 'missing_challenge');
    const found = await query(
      `select * from webauthn_challenges
        where id = $1 and kind = 'login' and expires_at > now()`,
      [challengeId]
    );
    await query('delete from webauthn_challenges where id = $1', [challengeId]).catch(() => {});
    clearChallengeCookie(res);
    if (!found.rowCount) return fail(res, 400, 'challenge_expired');

    const credResult = await query(
      `select c.*, u.email, u.display_name
         from webauthn_credentials c
         join users u on u.id = c.user_id
        where c.credential_id = $1`,
      [response.id]
    );
    if (!credResult.rowCount) return fail(res, 400, 'unknown_credential');
    const stored = credResult.rows[0];

    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: found.rows[0].challenge,
        expectedOrigin: EXPECTED_ORIGINS,
        expectedRPID: RP_ID,
        credential: credentialToJson(stored),
        requireUserVerification: true,
      });
    } catch (err) {
      return fail(res, 400, 'verification_failed', { detail: err.message });
    }
    if (!verification.verified) return fail(res, 400, 'verification_failed');

    await query(
      `update webauthn_credentials
          set counter = $2, last_used_at = now(), device_type = $3, backed_up = $4
        where credential_id = $1`,
      [
        stored.credential_id,
        Number(verification.authenticationInfo.newCounter || 0),
        verification.authenticationInfo.credentialDeviceType || stored.device_type,
        Boolean(verification.authenticationInfo.credentialBackedUp),
      ]
    );
    await query('update users set last_seen_at = now() where id = $1', [stored.user_id]).catch(() => {});

    const guestId = req.session && req.session.kind === 'guest' ? req.session.guest_id : null;
    await upgradeSession(req, res, stored.user_id, guestId);
    const workspace = await workspaceFor({ kind: 'user', user_id: stored.user_id });
    res.json({
      ok: true,
      mode: 'user',
      user: { id: stored.user_id, email: stored.email, displayName: stored.display_name },
      guest: null,
      serverTime: nowIso(),
      workspace: { revision: workspace.revision, updatedAt: workspace.updatedAt },
    });
  } catch (err) {
    next(err);
  }
});

/* ---------------- official forms (public) ---------------- */
function formPublic(row) {
  const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
  return {
    id: row.id,
    label: row.label,
    authority: row.authority,
    url: row.url,
    jurisdiction: row.jurisdiction,
    notes: row.notes,
    language: row.language,
    status: row.status,
    category: meta.category || 'application',
    links: Array.isArray(meta.links) ? meta.links : [],
    serviceId: row.service_id,
    setId: row.set_id,
    position: Number(row.position || 0),
    lastCheckedAt: row.last_checked_at,
    lastChangedAt: row.last_changed_at,
    updatedAt: row.updated_at,
  };
}

app.get('/api/forms', async (req, res, next) => {
  try {
    const service = typeof req.query.service === 'string' ? req.query.service : null;
    const set = typeof req.query.set === 'string' ? req.query.set : null;
    const result = await query(
      `select f.*, m.service_id, m.set_id, m.position
         from official_forms f
         join official_form_sets m on m.form_id = f.id
        where f.status = 'active'
          and ($1::text is null or m.service_id = $1)
          and ($2::text is null or m.set_id = $2)
        order by m.service_id, m.set_id, m.position, f.label`,
      [service, set]
    );
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json({ forms: result.rows.map(formPublic), checkedAt: nowIso() });
  } catch (err) {
    next(err);
  }
});

/* ---------------- official forms (agent) ---------------- */
function requireAgent(req, res, next) {
  if (!AGENT_TOKEN) return fail(res, 503, 'agent_token_not_configured');
  const header = String(req.get('authorization') || '');
  const token = header.replace(/^Bearer\s+/i, '');
  if (!timingSafeEqualText(token, AGENT_TOKEN)) return fail(res, 401, 'unauthorized');
  return next();
}

app.get('/api/agent/forms', requireAgent, async (req, res, next) => {
  try {
    const staleHours = Math.max(1, Number(req.query.staleHours || AGENT_CHECK_HOURS));
    const result = await query(
      `select f.*,
              coalesce(json_agg(json_build_object(
                'serviceId', m.service_id,
                'setId', m.set_id,
                'position', m.position
              ) order by m.service_id, m.set_id, m.position)
                filter (where m.form_id is not null), '[]'::json) as sets,
              (select count(*)::int from official_form_versions v where v.form_id = f.id) as version_count,
              (select max(v.version) from official_form_versions v where v.form_id = f.id) as latest_version
         from official_forms f
         left join official_form_sets m on m.form_id = f.id
        group by f.id
        order by f.last_checked_at nulls first, f.updated_at asc`
    );
    const cutoff = Date.now() - staleHours * 3600000;
    const forms = result.rows.map((row) => ({
      id: row.id,
      label: row.label,
      authority: row.authority,
      url: row.url,
      jurisdiction: row.jurisdiction,
      notes: row.notes,
      language: row.language,
      status: row.status,
      sourceUrl: row.source_url,
      checksum: row.checksum,
      etag: row.etag,
      metadata: row.metadata,
      sets: row.sets,
      versionCount: row.version_count,
      latestVersion: row.latest_version,
      firstSeenAt: row.first_seen_at,
      lastCheckedAt: row.last_checked_at,
      lastChangedAt: row.last_changed_at,
      stale: !row.last_checked_at || new Date(row.last_checked_at).getTime() < cutoff,
      staleHours,
    }));
    const sources = await query(`select * from official_form_sources order by label`);
    res.json({
      checkedAt: nowIso(),
      staleHours,
      forms,
      sources: sources.rows.map((s) => ({
        id: s.id,
        label: s.label,
        baseUrl: s.base_url,
        domain: s.domain,
        notes: s.notes,
        enabled: s.enabled,
        lastCrawledAt: s.last_crawled_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/agent/forms', requireAgent, async (req, res, next) => {
  try {
    const incoming = req.body && req.body.forms;
    if (!Array.isArray(incoming) || !incoming.length) return fail(res, 400, 'no_forms');
    if (incoming.length > 500) return fail(res, 413, 'too_many_forms');

    let created = 0;
    let updated = 0;
    let versions = 0;

    for (const raw of incoming) {
      if (!raw || !validId(raw.id)) return fail(res, 400, 'invalid_form_id');
      const label = String(raw.label || '').trim().slice(0, 200);
      const url = safeHttpsUrl(raw.url);
      if (!label || !url) return fail(res, 400, 'invalid_form', { id: raw.id });
      const authority = String(raw.authority || '').slice(0, 160);
      const jurisdiction = String(raw.jurisdiction || '').slice(0, 32);
      const notes = String(raw.notes || '').slice(0, 1200);
      const language = String(raw.language || 'en').slice(0, 16);
      const status = ['active', 'changed', 'retired'].includes(raw.status) ? raw.status : 'active';
      const sourceUrl = safeHttpsUrl(raw.sourceUrl) || url;
      const checksum = String(raw.checksum || '').slice(0, 128) || sha256(`${label}\n${url}`);
      const etag = String(raw.etag || '').slice(0, 300);
      const metaInput = raw.metadata && typeof raw.metadata === 'object' && !Array.isArray(raw.metadata) ? raw.metadata : {};
      const links = Array.isArray(raw.links)
        ? raw.links.slice(0, 12).map((link) => ({
            label: String((link && link.label) || '').slice(0, 80),
            url: safeHttpsUrl(link && link.url),
          })).filter((link) => link.label && link.url)
        : [];
      const metadata = { ...metaInput, links };

      const existing = (await query('select * from official_forms where id = $1', [raw.id])).rows[0];
      const changed = !existing
        || existing.checksum !== checksum
        || existing.url !== url
        || existing.label !== label
        || existing.status !== status;

      await query(
        `insert into official_forms
           (id, label, authority, url, jurisdiction, notes, language, status,
            source_url, checksum, etag, metadata, last_checked_at, last_changed_at, updated_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, now(), now(), now())
         on conflict (id) do update
           set label = excluded.label,
               authority = excluded.authority,
               url = excluded.url,
               jurisdiction = excluded.jurisdiction,
               notes = excluded.notes,
               language = excluded.language,
               status = excluded.status,
               source_url = excluded.source_url,
               checksum = excluded.checksum,
               etag = excluded.etag,
               metadata = excluded.metadata,
               last_checked_at = now(),
               last_changed_at = case when $13 then now() else official_forms.last_changed_at end,
               updated_at = now()`,
        [
          raw.id, label, authority, url, jurisdiction, notes, language, status,
          sourceUrl, checksum, etag, JSON.stringify(metadata), changed,
        ]
      );
      if (!existing) created += 1; else updated += 1;

      if (changed) {
        const nextVersion = await query(
          `select coalesce(max(version), 0) + 1 as version from official_form_versions where form_id = $1`,
          [raw.id]
        );
        await query(
          `insert into official_form_versions (form_id, version, url, label, checksum, snapshot)
           values ($1, $2, $3, $4, $5, $6)`,
          [
            raw.id,
            Number(nextVersion.rows[0].version),
            url,
            label,
            checksum,
            JSON.stringify({ links, metadata }),
          ]
        );
        versions += 1;
      }

      if (Array.isArray(raw.sets)) {
        await query('delete from official_form_sets where form_id = $1', [raw.id]);
        for (let i = 0; i < raw.sets.length && i < 50; i += 1) {
          const link = raw.sets[i] || {};
          if (!validId(link.serviceId) || !validId(link.setId)) continue;
          await query(
            `insert into official_form_sets (form_id, service_id, set_id, position)
             values ($1, $2, $3, $4)
             on conflict (form_id, service_id, set_id) do nothing`,
            [raw.id, link.serviceId, link.setId, Number(link.position ?? i) | 0]
          );
        }
      }
    }

    res.json({ ok: true, created, updated, versions, count: incoming.length, checkedAt: nowIso() });
  } catch (err) {
    next(err);
  }
});

app.post('/api/agent/sources', requireAgent, async (req, res, next) => {
  try {
    const rows = Array.isArray(req.body && req.body.sources) ? req.body.sources : [];
    if (!rows.length) return fail(res, 400, 'no_sources');
    let saved = 0;
    for (const raw of rows.slice(0, 200)) {
      if (!raw || !validId(raw.id)) continue;
      const baseUrl = safeHttpsUrl(raw.baseUrl);
      if (!baseUrl) continue;
      await query(
        `insert into official_form_sources (id, label, base_url, domain, notes, enabled)
         values ($1,$2,$3,$4,$5,$6)
         on conflict (id) do update
           set label = excluded.label,
               base_url = excluded.base_url,
               domain = excluded.domain,
               notes = excluded.notes,
               enabled = excluded.enabled`,
        [
          raw.id,
          String(raw.label || '').slice(0, 160),
          baseUrl,
          String(raw.domain || new URL(baseUrl).hostname).slice(0, 200),
          String(raw.notes || '').slice(0, 500),
          raw.enabled !== false,
        ]
      );
      saved += 1;
    }
    res.json({ ok: true, saved });
  } catch (err) {
    next(err);
  }
});

app.post('/api/agent/sources/:id/crawled', requireAgent, async (req, res, next) => {
  try {
    const result = await query(
      `update official_form_sources set last_crawled_at = now() where id = $1 returning id`,
      [req.params.id]
    );
    if (!result.rowCount) return fail(res, 404, 'unknown_source');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

/* ---------------- static app (local development) ---------------- */
if (SERVE_STATIC) {
  const blocked = /^\/(server|docs|node_modules|\.git|\.env|package(?:-lock)?\.json)/;
  app.use((req, res, next) => {
    if (blocked.test(req.path)) return res.status(404).end();
    return next();
  });
  app.use(express.static(ROOT, { index: 'index.html', maxAge: 0 }));
  app.get('*', (req, res, next) => {
    if (!req.accepts('html')) return next();
    res.sendFile(path.join(ROOT, 'index.html'));
  });
}

app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') return fail(res, 413, 'workspace_too_large');
  console.error(new Date().toISOString(), req.method, req.originalUrl, err && err.stack ? err.stack : err);
  if (res.headersSent) return next(err);
  return fail(res, 500, 'server_error');
});

/* ---------------- boot ---------------- */
async function verifyDatabase() {
  try {
    await query('select 1');
    const ready = await query(`select to_regclass('public.users') as users, to_regclass('public.official_forms') as forms`);
    if (!ready.rows[0].users) {
      console.warn('Database is reachable but the schema is missing. Run: npm run migrate');
    }
  } catch (err) {
    console.warn('Database check failed:', err.message);
  }
}

const server = app.listen(PORT, () => {
  console.log(`QuickDoc API on :${PORT} — rpID=${RP_ID} origin=${RP_ORIGIN}`);
  if (!AGENT_TOKEN) console.warn('AGENT_TOKEN is not set; agent endpoints are disabled.');
  verifyDatabase();
});

const pruneTimer = setInterval(() => {
  prune().then((result) => {
    if (result.sessions || result.guests || result.workspaces || result.challenges) {
      console.log('Pruned expired rows:', result);
    }
  }).catch((err) => console.warn('Prune failed:', err.message));
}, 3600000);
pruneTimer.unref();

function shutdown(signal) {
  console.log(`${signal} received, closing server.`);
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

module.exports = app;
