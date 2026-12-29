/* ============================================================
   QuickDoc tools — VPS API
   Guest sessions, passkey accounts, workspace sync and the
   official-form registry used by the document agent.
   ============================================================ */
'use strict';

const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const QDSeo = require('../js/core/seo-routes');
const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require('@simplewebauthn/server');
const { query, pool, withTransaction } = require('./db');
const { prune } = require('./prune');
const { mergeWorkspace } = require('./workspace-merge');
const { createWebToolHandlers } = require('./web-tools');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT || 8080);
const RP_ID = process.env.RP_ID || 'localhost';
const RP_ORIGIN = (process.env.RP_ORIGIN || `http://localhost:${PORT}`).replace(/\/+$/, '');
const RP_NAME = process.env.RP_NAME || 'QuikTools';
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
const TEAM_INVITE_DAYS = Math.max(1, Number(process.env.TEAM_INVITE_DAYS || 7));
const TEAM_MAX_MEMBERS = Math.max(2, Number(process.env.TEAM_MAX_MEMBERS || 50));
const TEAM_PRESENCE_MS = 30000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validUuid = (value) => typeof value === 'string' && UUID_RE.test(value);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', String(process.env.TRUST_PROXY || '0') === '0' ? false : 1);
/* Content Security Policy shared by the API and the server-rendered app.
   Third-party origins: Google AdSense (after consent), Google Fonts (after
   consent), and the jsDelivr / Hugging Face model and library downloads used
   by the local AI and document engines. */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.adtrafficquality.google https://cdn.jsdelivr.net",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' blob: data: https:",
  "frame-src 'self' blob: data: https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.adtrafficquality.google",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/* Clients send at most a small JSON body everywhere except workspace sync and
   share creation, which have their own larger limits below. Keeping the default
   small stops an anonymous 20 MB parse on the first endpoint it reaches. */
const smallJson = express.json({ limit: '256kb' });
const workspaceJson = express.json({ limit: `${MAX_WORKSPACE_MB}mb` });
const shareJson = express.json({ limit: '12mb' });
app.use((req, res, next) => {
  if (req.method === 'PUT' && req.path === '/api/workspace') return next();
  if (req.method === 'POST' && req.path === '/api/shares') return next();
  return smallJson(req, res, next);
});

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', CSP);
  if (COOKIE_SECURE) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});

/* Request IDs and structured access logs. Logs contain method, path (never the
   query string, cookies or body) and timings only. */
app.use((req, res, next) => {
  const startedMs = Date.now();
  const incoming = String(req.get('x-request-id') || '').slice(0, 64);
  const requestId = /^[A-Za-z0-9._-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  if (req.path.startsWith('/api')) res.setHeader('Cache-Control', 'no-store');
  res.on('finish', () => {
    const isApi = req.path.startsWith('/api');
    if (!isApi && res.statusCode < 400 && req.method === 'GET') return;
    writeLog(res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info', {
      requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      ms: Date.now() - startedMs,
    });
  });
  next();
});

/* ---------------- helpers ---------------- */
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const randomId = (prefix) => prefix + crypto.randomBytes(18).toString('base64url');
const days = (n) => `${n} days`;
const nowIso = () => new Date().toISOString();
/** One JSON object per line. Never pass secrets, query strings or message bodies. */
function writeLog(level, fields) {
  const line = `${JSON.stringify({ at: nowIso(), level, ...fields })}\n`;
  if (level === 'error' || level === 'warn') process.stderr.write(line);
  else process.stdout.write(line);
}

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

/* ---------------- passwords ---------------- */
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64, maxmem: 64 * 1024 * 1024 };

function scryptAsync(password, salt, params) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, params.keylen, { N: params.N, r: params.r, p: params.p, maxmem: params.maxmem }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

function scryptText(salt, key) {
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return scryptText(salt, await scryptAsync(password, salt, SCRYPT));
}

// Verified against a throwaway hash when the email is unknown so a wrong
// address costs the same time as a wrong password.
const DUMMY_PASSWORD_HASH = (() => {
  const salt = crypto.randomBytes(16);
  const options = { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: SCRYPT.maxmem };
  return scryptText(salt, crypto.scryptSync(crypto.randomBytes(24).toString('hex'), salt, SCRYPT.keylen, options));
})();

async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const params = {
    N: Number(parts[1]),
    r: Number(parts[2]),
    p: Number(parts[3]),
    keylen: 0,
    maxmem: SCRYPT.maxmem,
  };
  if (!Number.isInteger(params.N) || !Number.isInteger(params.r) || !Number.isInteger(params.p)) return false;
  const salt = Buffer.from(parts[4], 'base64url');
  const expected = Buffer.from(parts[5], 'base64url');
  if (!salt.length || !expected.length) return false;
  params.keylen = expected.length;
  const key = await scryptAsync(password, salt, params);
  return key.length === expected.length && crypto.timingSafeEqual(key, expected);
}

function validPassword(value) {
  const password = String(value == null ? '' : value);
  return password.length >= 8 && password.length <= 200 ? password : '';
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
  if (String(req.get('sec-fetch-site') || '').toLowerCase() === 'cross-site') return fail(res, 403, 'bad_origin');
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
      if (buckets.size >= 20000) buckets.delete(buckets.keys().next().value);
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

app.use('/api/auth/register/options', rateLimit('register', 20, 600000));
app.use('/api/auth', rateLimit('auth', 40, 600000));
app.use('/api/session/guest', rateLimit('guest', 30, 600000));

/* Web tools: SSRF-hardened page fetch and web search (top 5 results). */
const webToolHandlers = createWebToolHandlers(process.env);
app.get('/api/search', rateLimit('websearch', 30, 600000), webToolHandlers.search);
app.post('/api/fetch', rateLimit('webfetch', 30, 600000), webToolHandlers.fetch);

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

async function workspaceRow(ownerKind, ownerId) {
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

async function workspaceFor(session) {
  const ownerKind = session.kind;
  const ownerId = session.kind === 'user' ? session.user_id : session.guest_id;
  return workspaceRow(ownerKind, ownerId);
}

/* ---------------- shared team workspaces ---------------- */
async function teamsForUser(userId) {
  const result = await query(
    `select t.id, t.name, t.owner_id, t.created_at, t.updated_at,
            m.role,
            coalesce(nullif(u.display_name, ''), u.email) as owner_name,
            (select count(*)::int from team_members c where c.team_id = t.id) as member_count,
            coalesce(w.revision, 0) as revision, w.updated_at as ws_updated_at
       from team_members m
       join teams t on t.id = m.team_id
       join users u on u.id = t.owner_id
       left join workspaces w on w.owner_kind = 'team' and w.owner_id = t.id::text
      where m.user_id = $1
      order by t.updated_at desc, t.name asc`,
    [userId]
  );
  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    role: row.role,
    ownerId: row.owner_id,
    ownerName: row.owner_name || 'Owner',
    memberCount: Number(row.member_count || 0),
    revision: Number(row.revision || 0),
    updatedAt: row.ws_updated_at || row.updated_at,
    createdAt: row.created_at,
  }));
}

function teamView(row) {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    ownerId: row.owner_id,
    memberCount: Number(row.member_count || 0),
    revision: Number(row.revision || 0),
    updatedAt: row.ws_updated_at || row.updated_at,
    createdAt: row.created_at,
  };
}

async function teamById(teamId) {
  const result = await query('select * from teams where id = $1', [teamId]);
  return result.rows[0] || null;
}

async function teamAccess(req, res, teamId, opts = {}) {
  if (!req.session || req.session.kind !== 'user') {
    fail(res, 401, 'sign_in_required');
    return null;
  }
  if (!validUuid(teamId)) {
    fail(res, 404, 'team_not_found');
    return null;
  }
  const result = await query(
    `select t.id, t.name, t.owner_id, t.created_at, t.updated_at, m.role
       from teams t
       left join team_members m on m.team_id = t.id and m.user_id = $2
      where t.id = $1`,
    [teamId, req.session.user_id]
  );
  const row = result.rows[0];
  if (!row || !row.role) {
    fail(res, 404, 'team_not_found');
    return null;
  }
  if (opts.owner && row.role !== 'owner') {
    fail(res, 403, 'not_owner');
    return null;
  }
  if (opts.write && row.role === 'viewer') {
    fail(res, 403, 'read_only');
    return null;
  }
  return {
    id: row.id,
    name: row.name,
    ownerId: row.owner_id,
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function resolveWorkspaceTarget(req, res, rawTeamId, opts = {}) {
  const teamId = typeof rawTeamId === 'string' ? rawTeamId.trim() : '';
  if (teamId) {
    const team = await teamAccess(req, res, teamId, { write: opts.write });
    if (!team) return null;
    return { ownerKind: 'team', ownerId: team.id, team };
  }
  if (req.session.kind === 'user') {
    return { ownerKind: 'user', ownerId: req.session.user_id, team: null };
  }
  return { ownerKind: 'guest', ownerId: req.session.guest_id, team: null };
}

/* Presence is in memory: one VPS Node process owns it. */
const teamPresence = new Map();

function presenceMap(teamId) {
  if (!teamPresence.has(teamId)) teamPresence.set(teamId, new Map());
  return teamPresence.get(teamId);
}

function presenceList(teamId) {
  const now = Date.now();
  const map = teamPresence.get(teamId);
  if (!map) return [];
  const out = [];
  for (const [userId, entry] of map) {
    if (now - entry.at > TEAM_PRESENCE_MS) {
      map.delete(userId);
      continue;
    }
    out.push({
      userId: entry.userId,
      name: entry.name,
      role: entry.role,
      docId: entry.docId || '',
      at: new Date(entry.at).toISOString(),
      ...(entry.cursor ? { cursor: entry.cursor } : {}),
    });
  }
  if (!map.size) teamPresence.delete(teamId);
  return out;
}

function presenceRemove(teamId, userId) {
  const map = teamPresence.get(teamId);
  if (!map) return;
  if (userId) map.delete(userId);
  else map.clear();
  if (!map.size) teamPresence.delete(teamId);
}

function cleanPresence() {
  const cutoff = Date.now() - TEAM_PRESENCE_MS;
  for (const [teamId, map] of teamPresence) {
    for (const [userId, entry] of map) if (entry.at < cutoff) map.delete(userId);
    if (!map.size) teamPresence.delete(teamId);
  }
}
setInterval(cleanPresence, 60000).unref();

/* Server-Sent Events push presence and live cursors to open tabs. */
const teamStreams = new Map();

function broadcastTeam(teamId, event, payload) {
  const set = teamStreams.get(teamId);
  if (!set || !set.size) return;
  const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const stream of set) {
    try { stream.write(frame); } catch { set.delete(stream); }
  }
}

function closeTeamStreams(teamId) {
  const set = teamStreams.get(teamId);
  if (!set) return;
  for (const stream of set) {
    try { stream.end(); } catch { /* already closed */ }
  }
  teamStreams.delete(teamId);
}

/* ---------------- client country ---------------- */
const GEO_TTL_MS = 24 * 3600000;
const GEO_MISS_TTL_MS = 3600000;
const GEO_COUNTRIES = new Set(['IN', 'US', 'GB', 'CA', 'AU', 'AE', 'SG', 'DE', 'NZ']);
const geoCache = new Map();

function normalizeIp(value) {
  const ip = String(value || '').trim().replace(/^::ffff:/i, '');
  return /^[0-9a-f.:]+$/i.test(ip) ? ip : '';
}

function privateIp(ip) {
  if (!ip) return true;
  if (ip === '::1' || ip === '::') return true;
  if (/^(fe80|fc|fd)/i.test(ip)) return true;
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!v4) return false;
  const a = Number(v4[1]);
  const b = Number(v4[2]);
  return a === 0 || a === 10 || a === 127
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 100 && b >= 64 && b <= 127);
}

function clientIp(req) {
  const chain = [req.ip, ...String(req.get('x-forwarded-for') || '').split(',')]
    .map(normalizeIp)
    .filter(Boolean);
  return chain.find((ip) => !privateIp(ip)) || chain[0] || '';
}

function localeCountry(req) {
  const header = String(req.get('accept-language') || '');
  for (const part of header.split(',')) {
    const tag = part.split(';')[0].trim();
    const match = tag.match(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*-([a-z]{2})$/i);
    if (match) return match[1].toUpperCase();
  }
  return '';
}

app.get('/api/geo', rateLimit('geo', 90, 600000), async (req, res) => {
  const ip = clientIp(req);
  const cached = ip ? geoCache.get(ip) : null;
  if (cached && cached.until > Date.now()) {
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return res.json({ country: cached.country, source: cached.source });
  }

  let country = '';
  let source = 'none';
  if (ip && !privateIp(ip)) {
    try {
      const response = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country_code`, {
        signal: AbortSignal.timeout(2500),
        headers: { Accept: 'application/json' },
      });
      if (response.ok) {
        const data = await response.json();
        const code = String((data && data.country_code) || '').toUpperCase();
        if (data && data.success !== false && GEO_COUNTRIES.has(code)) {
          country = code;
          source = 'ip';
        }
      }
    } catch { /* the lookup is best-effort; fall back to the language hint */ }
  }
  if (!country) {
    const code = localeCountry(req);
    if (GEO_COUNTRIES.has(code)) {
      country = code;
      source = 'locale';
    }
  }

  if (ip) {
    geoCache.set(ip, { country, source, until: Date.now() + (country ? GEO_TTL_MS : GEO_MISS_TTL_MS) });
    if (geoCache.size > 5000) geoCache.delete(geoCache.keys().next().value);
  }
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.json({ country, source });
});

/* regions come from the database so new countries are added on the VPS,
   not by shipping a new frontend */
app.get('/api/regions', rateLimit('regions', 120, 600000), async (req, res, next) => {
  try {
    const result = await query(
      `select code, name, short_name, flag, user_region, target_region, sort_order
         from regions where active = true
        order by sort_order, name`
    );
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({
      regions: result.rows.map((row) => ({
        code: row.code,
        name: row.name,
        short: row.short_name || row.name,
        flag: row.flag,
        user: row.user_region,
        target: row.target_region,
        sort: row.sort_order,
      })),
    });
  } catch (err) {
    if (err.code === '42P01') return res.json({ regions: [] });
    next(err);
  }
});

/* ---------------- health and session ---------------- */
app.get('/api/health', rateLimit('health', 120, 60000), async (req, res) => {
  try {
    await query('select 1');
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, time: nowIso() });
  } catch (err) {
    res.status(503).json({ ok: false, error: 'db_unavailable' });
  }
});

/* public client config: ad slots come from server env, never from the database */
app.get('/api/config', (req, res) => {
  const env = process.env;
  const script = String(env.GOOGLE_ADS_SCRIPT || env.GOOGLE_ADS_LINK || env.ADSENSE_SCRIPT || '').trim();
  let client = String(env.GOOGLE_ADS_CLIENT || env.ADSENSE_CLIENT || 'ca-pub-1184207247928913').trim();
  if (!client && script) {
    const match = /[?&]client=([^&]+)/.exec(script);
    if (match) client = decodeURIComponent(match[1]);
  }
  const slots = {
    rail: String(env.GOOGLE_ADS_SLOT_RAIL || env.ADSENSE_SLOT_RAIL || '').trim(),
    page: String(env.GOOGLE_ADS_SLOT_PAGE || env.ADSENSE_SLOT_PAGE || '').trim(),
  };
  res.set('Cache-Control', 'no-store');
  res.json({
    ads: {
      client,
      script: script || (client ? `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}` : ''),
      slots,
    },
  });
});

app.get('/api/me', async (req, res, next) => {
  try {
    const session = await loadSession(req);
    if (!session) return fail(res, 401, 'no_session');
    const workspace = await workspaceFor(session);
    let auth = null;
    let teams = [];
    if (session.kind === 'user') {
      const result = await query(
        `select (select count(*)::int from webauthn_credentials where user_id = $1) as passkeys,
                (password_hash is not null) as has_password
           from users where id = $1`,
        [session.user_id]
      );
      auth = result.rowCount
        ? { passkeys: Number(result.rows[0].passkeys || 0), password: Boolean(result.rows[0].has_password) }
        : { passkeys: 0, password: false };
      teams = await teamsForUser(session.user_id);
    }
    res.json({
      ...mePayload(session),
      auth,
      teams,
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
      return res.json({ ...mePayload(existing), teams: [], workspace: { revision: workspace.revision, updatedAt: workspace.updatedAt } });
    }
    const guest = await createGuestSession(res);
    res.status(201).json({
      mode: 'guest',
      user: null,
      guest: { id: guest.guestId },
      teams: [],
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
    const target = await resolveWorkspaceTarget(req, res, req.query.team);
    if (!target) return;
    const workspace = await workspaceRow(target.ownerKind, target.ownerId);
    res.json({
      data: workspace.data,
      revision: workspace.revision,
      updatedAt: workspace.updatedAt,
      mode: target.team ? 'team' : req.session.kind,
      ...(target.team ? { team: { id: target.team.id, name: target.team.name, role: target.team.role } } : {}),
    });
  } catch (err) {
    next(err);
  }
});

app.put('/api/workspace', requireSession, workspaceJson, async (req, res, next) => {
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
    const target = await resolveWorkspaceTarget(req, res, body.teamId || req.query.team, { write: true });
    if (!target) return;
    const ownerKind = target.ownerKind;
    const ownerId = target.ownerId;
    const baseRevision = Number.isFinite(Number(body.baseRevision)) && body.baseRevision !== null && body.baseRevision !== ''
      ? Number(body.baseRevision)
      : null;

    let updated;
    let merged = false;
    let mergedData = null;

    if (ownerKind === 'team') {
      const incomingUpdatedAt = typeof body.updatedAt === 'string' ? body.updatedAt : '';
      const outcome = await withTransaction(async (client) => {
        await client.query(
          `insert into workspaces (owner_kind, owner_id, data) values ('team', $1, '{}'::jsonb)
           on conflict (owner_kind, owner_id) do nothing`,
          [ownerId]
        );
        const current = await client.query(
          `select data, revision, updated_at from workspaces
            where owner_kind = 'team' and owner_id = $1 for update`,
          [ownerId]
        );
        const row = current.rows[0];
        const currentRevision = Number(row.revision);
        const currentData = row.data && typeof row.data === 'object' && !Array.isArray(row.data) ? row.data : {};
        const empty = Object.keys(currentData).length === 0;
        const matches = baseRevision !== null && baseRevision === currentRevision;
        const shouldMerge = !matches && !empty;
        let nextData = data;
        if (shouldMerge) {
          nextData = mergeWorkspace(currentData, data, row.updated_at, incomingUpdatedAt || nowIso());
        }
        const saved = await client.query(
          `update workspaces
              set data = $1, revision = revision + 1, updated_at = now()
            where owner_kind = 'team' and owner_id = $2
            returning revision, updated_at`,
          [JSON.stringify(nextData), ownerId]
        );
        return {
          revision: Number(saved.rows[0].revision),
          updatedAt: saved.rows[0].updated_at,
          merged: shouldMerge,
          data: shouldMerge ? nextData : null,
        };
      });
      updated = { rows: [outcome] };
      merged = outcome.merged;
      mergedData = outcome.data;
    } else if (baseRevision === null) {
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

    if (req.session.kind === 'guest') {
      await query(
        `update guests set last_seen_at = now(), expires_at = now() + $2::interval where id = $1`,
        [req.session.guest_id, days(GUEST_DAYS)]
      ).catch(() => {});
      await query(
        `update sessions set expires_at = now() + $2::interval where token_hash = $1 and kind = 'guest'`,
        [req.session.token_hash, days(GUEST_DAYS)]
      ).catch(() => {});
    } else {
      await query('update users set last_seen_at = now() where id = $1', [req.session.user_id]).catch(() => {});
    }

    res.json({
      ok: true,
      revision: Number(updated.rows[0].revision),
      updatedAt: updated.rows[0].updatedAt || updated.rows[0].updated_at,
      merged,
      ...(merged ? { data: mergedData } : {}),
    });
  } catch (err) {
    next(err);
  }
});

/* ---------------- teams ---------------- */
function teamName(value) {
  return String(value == null ? '' : value).trim().replace(/\s+/g, ' ').slice(0, 80);
}

app.get('/api/teams', requireSession, async (req, res, next) => {
  try {
    if (req.session.kind !== 'user') return fail(res, 401, 'sign_in_required');
    res.json({ teams: await teamsForUser(req.session.user_id) });
  } catch (err) {
    next(err);
  }
});

app.post('/api/teams', requireSession, rateLimit('teamcreate', 30, 600000), async (req, res, next) => {
  try {
    if (req.session.kind !== 'user') return fail(res, 401, 'sign_in_required');
    const name = teamName(req.body && req.body.name);
    if (!name) return fail(res, 400, 'team_name_required');
    const userId = req.session.user_id;
    const team = await withTransaction(async (client) => {
      const inserted = await client.query(
        `insert into teams (name, owner_id) values ($1, $2) returning *`,
        [name, userId]
      );
      const row = inserted.rows[0];
      await client.query(
        `insert into team_members (team_id, user_id, role, invited_by) values ($1, $2, 'owner', $2)`,
        [row.id, userId]
      );
      await client.query(
        `insert into workspaces (owner_kind, owner_id, data) values ('team', $1, '{}'::jsonb)
         on conflict (owner_kind, owner_id) do nothing`,
        [row.id]
      );
      return row;
    });
    res.status(201).json({
      team: {
        id: team.id,
        name: team.name,
        role: 'owner',
        ownerId: team.owner_id,
        memberCount: 1,
        revision: 0,
        updatedAt: team.updated_at,
        createdAt: team.created_at,
      },
    });
  } catch (err) {
    next(err);
  }
});

app.patch('/api/teams/:id', requireSession, async (req, res, next) => {
  try {
    const access = await teamAccess(req, res, req.params.id, { owner: true });
    if (!access) return;
    const name = teamName(req.body && req.body.name);
    if (!name) return fail(res, 400, 'team_name_required');
    const updated = await query(
      `update teams set name = $2, updated_at = now() where id = $1 returning *`,
      [access.id, name]
    );
    const row = updated.rows[0];
    res.json({ team: { id: row.id, name: row.name, role: 'owner', ownerId: row.owner_id, createdAt: row.created_at, updatedAt: row.updated_at } });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/teams/:id', requireSession, async (req, res, next) => {
  try {
    const access = await teamAccess(req, res, req.params.id, { owner: true });
    if (!access) return;
    await withTransaction(async (client) => {
      await client.query(`delete from workspaces where owner_kind = 'team' and owner_id = $1`, [access.id]);
      await client.query('delete from teams where id = $1', [access.id]);
    });
    presenceRemove(access.id);
    closeTeamStreams(access.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.get('/api/teams/:id/members', requireSession, async (req, res, next) => {
  try {
    const access = await teamAccess(req, res, req.params.id);
    if (!access) return;
    const result = await query(
      `select m.user_id, m.role, m.joined_at,
              coalesce(nullif(u.display_name, ''), u.email) as name, u.email
         from team_members m
         join users u on u.id = m.user_id
        where m.team_id = $1
        order by case m.role when 'owner' then 0 when 'editor' then 1 else 2 end, m.joined_at asc`,
      [access.id]
    );
    res.json({
      members: result.rows.map((row) => ({
        userId: row.user_id,
        name: row.name,
        email: row.email,
        role: row.role,
        joinedAt: row.joined_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

app.patch('/api/teams/:id/members/:userId', requireSession, async (req, res, next) => {
  try {
    const access = await teamAccess(req, res, req.params.id, { owner: true });
    if (!access) return;
    const role = req.body && req.body.role;
    if (role !== 'editor' && role !== 'viewer') return fail(res, 400, 'invalid_role');
    const targetId = req.params.userId;
    if (!validUuid(targetId)) return fail(res, 404, 'member_not_found');
    const current = await query(
      'select role from team_members where team_id = $1 and user_id = $2',
      [access.id, targetId]
    );
    if (!current.rowCount) return fail(res, 404, 'member_not_found');
    if (current.rows[0].role === 'owner' || targetId === access.ownerId) {
      return fail(res, 400, 'cannot_change_owner');
    }
    await query(
      'update team_members set role = $3 where team_id = $1 and user_id = $2',
      [access.id, targetId, role]
    );
    const liveEntry = teamPresence.get(access.id) && teamPresence.get(access.id).get(targetId);
    if (liveEntry) {
      liveEntry.role = role;
      liveEntry.at = Date.now();
      broadcastTeam(access.id, 'presence', { online: presenceList(access.id) });
    }
    res.json({ ok: true, role });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/teams/:id/members/:userId', requireSession, async (req, res, next) => {
  try {
    const access = await teamAccess(req, res, req.params.id);
    if (!access) return;
    const targetId = req.params.userId;
    if (!validUuid(targetId)) return fail(res, 404, 'member_not_found');
    const self = req.session.user_id === targetId;
    if (access.role !== 'owner' && !self) return fail(res, 403, 'not_owner');
    const current = await query(
      'select role from team_members where team_id = $1 and user_id = $2',
      [access.id, targetId]
    );
    if (!current.rowCount) return fail(res, 404, 'member_not_found');
    if (current.rows[0].role === 'owner' || targetId === access.ownerId) {
      return fail(res, 400, 'owner_cannot_leave');
    }
    await query('delete from team_members where team_id = $1 and user_id = $2', [access.id, targetId]);
    presenceRemove(access.id, targetId);
    broadcastTeam(access.id, 'presence', { online: presenceList(access.id) });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

function inviteView(row) {
  const expired = new Date(row.expires_at) <= new Date();
  const usedUp = Number(row.uses) >= Number(row.max_uses);
  return {
    token: row.token,
    role: row.role,
    label: row.label || '',
    uses: Number(row.uses || 0),
    maxUses: Number(row.max_uses || 0),
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at || null,
    active: !row.revoked_at && !expired && !usedUp,
  };
}

function inviteProblem(row) {
  if (!row) return { status: 404, error: 'invite_not_found' };
  if (row.revoked_at) return { status: 410, error: 'invite_revoked' };
  if (new Date(row.expires_at) <= new Date()) return { status: 410, error: 'invite_expired' };
  if (Number(row.uses) >= Number(row.max_uses)) return { status: 410, error: 'invite_limit' };
  return null;
}

app.post('/api/teams/:id/invites', requireSession, async (req, res, next) => {
  try {
    const access = await teamAccess(req, res, req.params.id, { owner: true });
    if (!access) return;
    const role = req.body && req.body.role === 'viewer' ? 'viewer' : 'editor';
    const label = String((req.body && req.body.label) || '').trim().slice(0, 80);
    const token = randomId('inv_');
    const inserted = await query(
      `insert into team_invites (token, team_id, role, created_by, label, expires_at)
       values ($1, $2, $3, $4, $5, now() + $6::interval)
       returning *`,
      [token, access.id, role, req.session.user_id, label, days(TEAM_INVITE_DAYS)]
    );
    res.status(201).json({ invite: inviteView(inserted.rows[0]) });
  } catch (err) {
    next(err);
  }
});

app.get('/api/teams/:id/invites', requireSession, async (req, res, next) => {
  try {
    const access = await teamAccess(req, res, req.params.id, { owner: true });
    if (!access) return;
    const result = await query(
      `select * from team_invites where team_id = $1 order by created_at desc limit 50`,
      [access.id]
    );
    res.json({ invites: result.rows.map(inviteView) });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/teams/invites/:token', requireSession, async (req, res, next) => {
  try {
    if (req.session.kind !== 'user') return fail(res, 401, 'sign_in_required');
    const token = String(req.params.token || '');
    const found = await query(
      `select i.*, m.role as my_role
         from team_invites i
         left join team_members m on m.team_id = i.team_id and m.user_id = $2
        where i.token = $1`,
      [token, req.session.user_id]
    );
    if (!found.rowCount) return fail(res, 404, 'invite_not_found');
    if (found.rows[0].my_role !== 'owner') return fail(res, 403, 'not_owner');
    await query('update team_invites set revoked_at = now() where token = $1', [token]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.get('/api/teams/invite/:token', rateLimit('inviteview', 120, 600000), async (req, res, next) => {
  try {
    const token = String(req.params.token || '');
    const found = await query(
      `select i.*, t.name as team_name, t.id as team_pk,
              coalesce(nullif(u.display_name, ''), u.email) as owner_name,
              (select count(*)::int from team_members c where c.team_id = t.id) as member_count
         from team_invites i
         join teams t on t.id = i.team_id
         join users u on u.id = t.owner_id
        where i.token = $1`,
      [token]
    );
    const row = found.rows[0];
    const problem = inviteProblem(row);
    if (problem) return fail(res, problem.status, problem.error);
    const session = await loadSession(req).catch(() => null);
    let joined = false;
    if (session && session.kind === 'user') {
      const member = await query(
        'select 1 from team_members where team_id = $1 and user_id = $2',
        [row.team_pk, session.user_id]
      );
      joined = member.rowCount > 0;
    }
    res.json({
      team: {
        id: row.team_pk,
        name: row.team_name,
        ownerName: row.owner_name,
        memberCount: Number(row.member_count || 0),
      },
      role: row.role,
      label: row.label || '',
      expiresAt: row.expires_at,
      joined,
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/teams/invite/:token/accept', requireSession, async (req, res, next) => {
  try {
    if (req.session.kind !== 'user') return fail(res, 401, 'sign_in_required');
    const token = String(req.params.token || '');
    const userId = req.session.user_id;
    const outcome = await withTransaction(async (client) => {
      const found = await client.query(
        `select i.*, t.name as team_name
           from team_invites i
           join teams t on t.id = i.team_id
          where i.token = $1
          for update of i`,
        [token]
      );
      const row = found.rows[0];
      if (!row) return { problem: { status: 404, error: 'invite_not_found' } };
      const problem = inviteProblem(row);
      if (problem) return { problem };
      const member = await client.query(
        'select role from team_members where team_id = $1 and user_id = $2',
        [row.team_id, userId]
      );
      if (member.rowCount) {
        return {
          alreadyMember: true,
          team: { id: row.team_id, name: row.team_name, role: member.rows[0].role },
        };
      }
      const count = await client.query(
        'select count(*)::int as count from team_members where team_id = $1',
        [row.team_id]
      );
      if (Number(count.rows[0].count) >= TEAM_MAX_MEMBERS) {
        return { problem: { status: 409, error: 'team_full' } };
      }
      await client.query(
        `insert into team_members (team_id, user_id, role, invited_by)
         values ($1, $2, $3, $4)`,
        [row.team_id, userId, row.role, row.created_by]
      );
      await client.query(
        'update team_invites set uses = uses + 1 where token = $1',
        [token]
      );
      await client.query(
        `insert into workspaces (owner_kind, owner_id, data) values ('team', $1, '{}'::jsonb)
         on conflict (owner_kind, owner_id) do nothing`,
        [row.team_id]
      );
      return {
        alreadyMember: false,
        team: { id: row.team_id, name: row.team_name, role: row.role },
      };
    });
    if (outcome.problem) return fail(res, outcome.problem.status, outcome.problem.error);
    res.json({ ok: true, team: outcome.team, alreadyMember: outcome.alreadyMember });
  } catch (err) {
    next(err);
  }
});

app.post('/api/teams/:id/presence', requireSession, async (req, res, next) => {
  try {
    const access = await teamAccess(req, res, req.params.id);
    if (!access) return;
    const session = req.session;
    const name = (session.display_name && String(session.display_name).trim())
      || (session.email ? String(session.email).split('@')[0] : 'Member');
    const docId = String((req.body && req.body.docId) || '').slice(0, 90);
    presenceMap(access.id).set(session.user_id, {
      userId: session.user_id,
      name: name.slice(0, 60),
      role: access.role,
      docId,
      at: Date.now(),
    });
    const ws = await query(
      `select revision, updated_at from workspaces where owner_kind = 'team' and owner_id = $1`,
      [access.id]
    );
    const online = presenceList(access.id);
    broadcastTeam(access.id, 'presence', { online });
    res.json({
      teamId: access.id,
      online,
      revision: ws.rowCount ? Number(ws.rows[0].revision) : 0,
      updatedAt: ws.rowCount ? ws.rows[0].updated_at : nowIso(),
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/teams/:id/cursor', requireSession, async (req, res, next) => {
  try {
    const access = await teamAccess(req, res, req.params.id);
    if (!access) return;
    const body = req.body || {};
    const x = Number(body.x);
    const y = Number(body.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return fail(res, 400, 'invalid_cursor');
    const session = req.session;
    const name = ((session.display_name && String(session.display_name).trim())
      || (session.email ? String(session.email).split('@')[0] : 'Member')).slice(0, 60);
    const docId = String(body.docId || '').slice(0, 90);
    const map = presenceMap(access.id);
    const isNew = !map.has(session.user_id);
    const existing = map.get(session.user_id) || {
      userId: session.user_id,
      name,
      role: access.role,
      docId: '',
      at: Date.now(),
    };
    const now = Date.now();
    existing.at = now;
    existing.role = access.role;
    existing.cursor = {
      x: Math.min(1, Math.max(0, x)),
      y: Math.min(1, Math.max(0, y)),
      docId,
      at: now,
    };
    map.set(session.user_id, existing);
    broadcastTeam(access.id, 'cursor', {
      userId: session.user_id,
      name: existing.name,
      role: access.role,
      x: existing.cursor.x,
      y: existing.cursor.y,
      docId,
      at: now,
    });
    if (isNew) broadcastTeam(access.id, 'presence', { online: presenceList(access.id) });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.get('/api/teams/:id/live', requireSession, async (req, res, next) => {
  try {
    const access = await teamAccess(req, res, req.params.id);
    if (!access) return;
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    if (!teamStreams.has(access.id)) teamStreams.set(access.id, new Set());
    const set = teamStreams.get(access.id);
    set.add(res);
    res.write(`event: presence\ndata: ${JSON.stringify({ online: presenceList(access.id) })}\n\n`);
    const beat = setInterval(() => {
      try { res.write(': ping\n\n'); } catch { /* closed */ }
    }, 20000);
    if (beat.unref) beat.unref();
    req.on('close', () => {
      clearInterval(beat);
      set.delete(res);
      if (!set.size) teamStreams.delete(access.id);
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

    /* No user row is written here. The account is created only after the
       passkey attestation verifies (see /api/auth/register/verify), so an
       abandoned or failed sign-up cannot reserve an email address. */
    const user = (await query('select * from users where email = $1', [email])).rows[0] || null;
    if (user) {
      const creds = await query('select count(*)::int as count from webauthn_credentials where user_id = $1', [user.id]);
      if (creds.rows[0].count > 0) return fail(res, 409, 'account_exists');
    }

    const existing = user
      ? await query(
        `select credential_id, transports from webauthn_credentials where user_id = $1`,
        [user.id]
      )
      : { rows: [] };

    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID: RP_ID,
      userID: crypto.randomBytes(16),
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
        user ? user.id : null,
        JSON.stringify({ email, displayName }),
        `${CHALLENGE_MINUTES} minutes`,
      ]
    );
    setChallengeCookie(res, challengeId);
    res.json({ options, user: { email, displayName } });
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
    const payload = challenge.payload && typeof challenge.payload === 'object' ? challenge.payload : {};
    const email = validEmail(payload.email);
    const displayName = String(payload.displayName || '').trim().slice(0, 80) || (email ? email.split('@')[0] : '');
    if (!email) return fail(res, 400, 'challenge_expired');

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

    /* The address is not proven by an email round-trip yet. This step only
       makes sure the row appears after a verified passkey, never before. */
    let user = (await query('select * from users where email = $1', [email])).rows[0];
    if (user) {
      const creds = await query('select count(*)::int as count from webauthn_credentials where user_id = $1', [user.id]);
      if (creds.rows[0].count > 0) return fail(res, 409, 'account_exists');
      user = (await query(
        'update users set display_name = $2, updated_at = now() where id = $1 and display_name = $3 returning *',
        [user.id, displayName, user.display_name]
      )).rows[0] || user;
    } else {
      const inserted = await query(
        'insert into users (email, display_name) values ($1, $2) on conflict (email) do nothing returning *',
        [email, displayName]
      ).catch((err) => {
        if (err && err.code === '23505') return { rows: [] };
        throw err;
      });
      if (!inserted.rows.length) return fail(res, 409, 'account_exists');
      user = inserted.rows[0];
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

    res.json(await userAuthResponse(req, res, user));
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

    res.json(await userAuthResponse(req, res, {
      id: stored.user_id,
      email: stored.email,
      display_name: stored.display_name,
    }));
  } catch (err) {
    next(err);
  }
});

/* ---------------- email + password ---------------- */
async function userAuthResponse(req, res, user) {
  const guestId = req.session && req.session.kind === 'guest' ? req.session.guest_id : null;
  await upgradeSession(req, res, user.id, guestId);
  const auth = await query(
    `select (select count(*)::int from webauthn_credentials where user_id = $1) as passkeys,
            (password_hash is not null) as has_password
       from users where id = $1`,
    [user.id]
  );
  await query('update users set last_seen_at = now() where id = $1', [user.id]).catch(() => {});
  const workspace = await workspaceFor({ kind: 'user', user_id: user.id });
  const teams = await teamsForUser(user.id);
  return {
    ok: true,
    mode: 'user',
    user: { id: user.id, email: user.email, displayName: user.display_name },
    guest: null,
    teams,
    auth: {
      passkeys: Number((auth.rows[0] && auth.rows[0].passkeys) || 0),
      password: Boolean(auth.rows[0] && auth.rows[0].has_password),
    },
    serverTime: nowIso(),
    workspace: { revision: workspace.revision, updatedAt: workspace.updatedAt },
  };
}

app.post('/api/auth/password/register', requireSession, async (req, res, next) => {
  try {
    const email = validEmail(req.body && req.body.email);
    const password = validPassword(req.body && req.body.password);
    if (!email) return fail(res, 400, 'invalid_email');
    if (!password) return fail(res, 400, 'weak_password');
    const displayName = String((req.body && req.body.displayName) || '').trim().slice(0, 80) || email.split('@')[0];
    const passwordHash = await hashPassword(password);

    let user = (await query('select id, password_hash from users where email = $1', [email])).rows[0];
    if (user) {
      if (user.password_hash) return fail(res, 409, 'account_exists');
      const creds = await query('select count(*)::int as count from webauthn_credentials where user_id = $1', [user.id]);
      // An account that already has a passkey must be linked from inside that
      // session, otherwise anyone who knows the email could set a password.
      if (creds.rows[0].count > 0) return fail(res, 409, 'account_exists');
      user = (await query(
        `update users set display_name = $2, password_hash = $3, updated_at = now()
          where id = $1
          returning *`,
        [user.id, displayName, passwordHash]
      )).rows[0];
    } else {
      try {
        user = (await query(
          `insert into users (email, display_name, password_hash)
           values ($1, $2, $3)
           returning *`,
          [email, displayName, passwordHash]
        )).rows[0];
      } catch (err) {
        if (err.code === '23505') return fail(res, 409, 'account_exists');
        throw err;
      }
    }

    res.json(await userAuthResponse(req, res, user));
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/password/login', rateLimit('pwlogin', 25, 600000), async (req, res, next) => {
  try {
    const email = validEmail(req.body && req.body.email);
    const password = String((req.body && req.body.password) || '').slice(0, 400);
    if (!email || !password) return fail(res, 401, 'invalid_credentials');
    const user = (await query('select * from users where email = $1', [email])).rows[0];
    let ok = false;
    if (user && user.password_hash) ok = await verifyPassword(password, user.password_hash);
    else await verifyPassword(password, DUMMY_PASSWORD_HASH);
    if (!ok) return fail(res, 401, 'invalid_credentials');

    res.json(await userAuthResponse(req, res, user));
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/password/change', rateLimit('pwchange', 20, 600000), requireSession, async (req, res, next) => {
  try {
    if (req.session.kind !== 'user') return fail(res, 400, 'not_a_user');
    const nextPassword = validPassword(req.body && req.body.password);
    if (!nextPassword) return fail(res, 400, 'weak_password');
    const current = String((req.body && req.body.current) || '').slice(0, 400);
    const user = (await query('select id, password_hash from users where id = $1', [req.session.user_id])).rows[0];
    if (!user) return fail(res, 401, 'no_session');
    if (user.password_hash) {
      const ok = await verifyPassword(current, user.password_hash);
      if (!ok) return fail(res, 403, 'invalid_credentials');
    }
    const passwordHash = await hashPassword(nextPassword);
    await query('update users set password_hash = $2, updated_at = now() where id = $1', [user.id, passwordHash]);
    res.json({ ok: true, auth: { password: true } });
  } catch (err) {
    next(err);
  }
});

/* ---------------- shared links, comments and signatures ---------------- */
const SHARE_DAYS = Math.max(1, Number(process.env.SHARE_DAYS || 30));

function shareOwner(req) {
  const session = req.session;
  if (!session) return null;
  const id = session.kind === 'user' ? session.user_id : session.guest_id;
  return id ? { kind: session.kind, id } : null;
}

function isShareOwner(session, row) {
  if (!session || !row) return false;
  const id = session.kind === 'user' ? session.user_id : session.guest_id;
  return session.kind === row.owner_kind && id === row.owner_id;
}

function shareState(row) {
  if (row.status !== 'active') return { ok: false, status: 410, error: 'share_revoked' };
  if (new Date(row.expires_at) <= new Date()) return { ok: false, status: 410, error: 'share_expired' };
  return { ok: true };
}

async function loadShareRow(token) {
  const result = await query('select * from shares where token = $1', [String(token || '')]);
  return result.rows[0] || null;
}

async function shareEvents(token) {
  const result = await query(
    `select id, kind, author, body, data, created_at
       from share_events where token = $1
      order by created_at asc, id asc`,
    [token]
  );
  return result.rows.map((row) => ({
    id: String(row.id),
    kind: row.kind,
    author: row.author,
    body: row.body,
    data: row.data || {},
    at: row.created_at,
  }));
}

function shareView(row, owner) {
  const settings = row.settings || {};
  return {
    token: row.token,
    kind: row.kind,
    title: (row.doc && (row.doc.subject || row.doc.refNo)) || 'Document',
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    message: settings.message || '',
    hasPassword: Boolean(settings.passwordHash),
    owner: owner || false,
  };
}

/* resolve a share for a request: owner sessions skip the password,
   everyone else needs the header when the link is protected */
async function authorizeShare(req, res, row) {
  const state = shareState(row);
  if (!state.ok) { fail(res, state.status, state.error); return null; }
  const settings = row.settings || {};
  if (settings.passwordHash) {
    const session = await loadSession(req).catch(() => null);
    if (!isShareOwner(session, row)) {
      // The password arrives only in a header, never in the URL (it would end up
      // in access logs and browser history). New shares use scrypt; old shares
      // with a single SHA-256 digest still open.
      const given = String(req.get('x-share-password') || '');
      if (!given) {
        res.status(401).json({ error: 'password_required', requiresPassword: true });
        return null;
      }
      const ok = String(settings.passwordHash).startsWith('scrypt$')
        ? await verifyPassword(given, settings.passwordHash)
        : timingSafeEqualText(sha256(given), settings.passwordHash);
      if (!ok) {
        res.status(401).json({ error: 'password_required', requiresPassword: true });
        return null;
      }
    }
  }
  return row;
}

app.post('/api/shares', requireSession, rateLimit('sharecreate', 60, 600000), shareJson, async (req, res, next) => {
  try {
    const body = req.body || {};
    const kind = body.kind === 'sign' ? 'sign' : 'view';
    const doc = body.doc;
    const workspace = body.workspace;
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return fail(res, 400, 'invalid_document');
    if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace)) return fail(res, 400, 'invalid_workspace');
    if (kind === 'sign' && !(Array.isArray(doc.signatureFields) && doc.signatureFields.length)) {
      return fail(res, 400, 'signature_fields_required');
    }
    const raw = JSON.stringify({ doc, workspace });
    if (Buffer.byteLength(raw) > 12 * 1024 * 1024) return fail(res, 413, 'share_too_large');
    const password = String(body.password || '').slice(0, 120);
    const owner = shareOwner(req);
    const active = await query(
      `select count(*)::int as count from shares
        where owner_kind = $1 and owner_id = $2 and status = 'active' and expires_at > now()`,
      [owner.kind, owner.id]
    );
    if (Number(active.rows[0].count) >= 100) return fail(res, 429, 'share_limit_reached');
    const token = randomId('shr_');
    const settings = {
      passwordHash: password ? await hashPassword(password) : '',
      message: String(body.message || '').slice(0, 600),
    };
    const inserted = await query(
      `insert into shares (token, kind, owner_kind, owner_id, workspace, doc, settings, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7, now() + $8::interval)
       returning token, kind, created_at, expires_at`,
      [token, kind, owner.kind, owner.id, JSON.stringify(workspace), JSON.stringify(doc), JSON.stringify(settings), days(SHARE_DAYS)]
    );
    const row = inserted.rows[0];
    res.status(201).json({ token: row.token, kind: row.kind, createdAt: row.created_at, expiresAt: row.expires_at });
  } catch (err) {
    next(err);
  }
});

app.get('/api/shares', requireSession, async (req, res, next) => {
  try {
    const owner = shareOwner(req);
    const result = await query(
      `select s.token, s.kind, s.status, s.created_at, s.expires_at, s.doc,
              (select count(*) from share_events e where e.token = s.token and e.kind = 'comment') as comments,
              (select count(*) from share_events e where e.token = s.token and e.kind = 'signature') as signatures
         from shares s
        where s.owner_kind = $1 and s.owner_id = $2
        order by s.created_at desc
        limit 100`,
      [owner.kind, owner.id]
    );
    res.json({
      shares: result.rows.map((row) => ({
        token: row.token,
        kind: row.kind,
        status: row.status,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
        docId: row.doc && row.doc.id,
        title: (row.doc && (row.doc.subject || row.doc.refNo)) || 'Document',
        comments: Number(row.comments || 0),
        signatures: Number(row.signatures || 0),
      })),
    });
  } catch (err) {
    next(err);
  }
});

app.get('/api/shares/:token', rateLimit('shareopen', 180, 600000), async (req, res, next) => {
  try {
    const row = await loadShareRow(req.params.token);
    if (!row) return fail(res, 404, 'share_not_found');
    const authorized = await authorizeShare(req, res, row);
    if (!authorized) return;
    const session = await loadSession(req).catch(() => null);
    const events = await shareEvents(row.token);
    res.json({
      share: shareView(row, isShareOwner(session, row)),
      doc: row.doc,
      workspace: row.workspace,
      comments: events.filter((e) => e.kind === 'comment'),
      signatures: events.filter((e) => e.kind === 'signature'),
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/shares/:token/comments', rateLimit('sharecomment', 120, 600000), async (req, res, next) => {
  try {
    const row = await loadShareRow(req.params.token);
    if (!row) return fail(res, 404, 'share_not_found');
    if (!(await authorizeShare(req, res, row))) return;
    const author = String((req.body && req.body.author) || 'Reviewer').trim().slice(0, 80) || 'Reviewer';
    const text = String((req.body && req.body.body) || '').trim();
    if (!text) return fail(res, 400, 'comment_required');
    if (text.length > 4000) return fail(res, 413, 'comment_too_long');
    const page = Math.max(0, Math.round(Number(req.body.page) || 0));
    const inserted = await query(
      `insert into share_events (token, kind, author, body, data)
       values ($1, 'comment', $2, $3, $4)
       returning id, created_at`,
      [row.token, author, text, JSON.stringify({ page })]
    );
    res.status(201).json({
      comment: { id: String(inserted.rows[0].id), kind: 'comment', author, body: text, data: { page }, at: inserted.rows[0].created_at },
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/shares/:token/sign', rateLimit('sharesign', 60, 600000), async (req, res, next) => {
  try {
    const row = await loadShareRow(req.params.token);
    if (!row) return fail(res, 404, 'share_not_found');
    if (!(await authorizeShare(req, res, row))) return;
    if (row.kind !== 'sign') return fail(res, 400, 'not_a_signature_request');
    const body = req.body || {};
    const fieldId = String(body.fieldId || '');
    const signer = String(body.signer || '').trim().slice(0, 120);
    const signature = String(body.signature || '');
    if (!fieldId || !signer) return fail(res, 400, 'signer_and_field_required');
    if (!/^data:image\/(png|jpeg);base64,/.test(signature)) return fail(res, 400, 'invalid_signature');
    if (Buffer.byteLength(signature) > 2 * 1024 * 1024) return fail(res, 413, 'signature_too_large');
    const fields = Array.isArray(row.doc.signatureFields) ? row.doc.signatureFields : [];
    const field = fields.find((f) => f.id === fieldId);
    if (!field) return fail(res, 404, 'signature_field_not_found');
    if (field.signed) return fail(res, 409, 'already_signed');
    const at = nowIso();
    const nextFields = fields.map((f) => (f.id === fieldId ? {
      ...f, signed: true, signer, signedAt: at, signature,
    } : f));
    const nextDoc = { ...row.doc, signatureFields: nextFields };
    await query('update shares set doc = $1, updated_at = now() where token = $2', [JSON.stringify(nextDoc), row.token]);
    const inserted = await query(
      `insert into share_events (token, kind, author, body, data)
       values ($1, 'signature', $2, $3, $4)
       returning id, created_at`,
      [row.token, signer, field.label || 'Signature', JSON.stringify({ fieldId, signature, signedAt: at })]
    );
    res.status(201).json({
      field: nextFields.find((f) => f.id === fieldId),
      signature: { id: String(inserted.rows[0].id), kind: 'signature', author: signer, body: field.label || 'Signature', data: { fieldId, signature, signedAt: at }, at: inserted.rows[0].created_at },
    });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/shares/:token', requireSession, async (req, res, next) => {
  try {
    const row = await loadShareRow(req.params.token);
    if (!row) return fail(res, 404, 'share_not_found');
    if (!isShareOwner(req.session, row)) return fail(res, 403, 'not_owner');
    await query(`update shares set status = 'revoked', updated_at = now() where token = $1`, [row.token]);
    res.json({ ok: true });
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
      const rawLinks = Array.isArray(raw.links)
        ? raw.links
        : (metaInput && Array.isArray(metaInput.links) ? metaInput.links : []);
      const links = rawLinks.slice(0, 50).map((link) => {
        if (!link) return null;
        const u = safeHttpsUrl(link.url);
        const l = String(link.label || '').trim().slice(0, 100);
        if (!u || !l) return null;
        const item = { label: l, url: u };
        if (link.target) item.target = String(link.target).trim().toUpperCase().slice(0, 16);
        if (link.origin || link.country) item.origin = String(link.origin || link.country).trim().toUpperCase().slice(0, 16);
        if (link.country) item.country = String(link.country).trim().toUpperCase().slice(0, 16);
        if (link.notes) item.notes = String(link.notes).trim().slice(0, 300);
        return item;
      }).filter(Boolean);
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

/* ---------------- public documentation ---------------- */
const PUBLIC_DOCS = [
  { slug: 'guide', title: 'User Guide', category: 'Guides', file: 'docs/guide.md', summary: 'Getting started with QuikTools document generation, PDF, image, and Local AI workflows.' },
  { slug: 'local-ai-architecture', title: 'Local AI Architecture', category: 'AI & Harness', file: 'docs/LOCAL_AI_ARCHITECTURE.md', summary: 'How WebLLM, Transformers.js, Chrome Built-in AI, and browser storage work on-device.' },
  { slug: 'harness-architecture', title: 'Harness Architecture', category: 'AI & Harness', file: 'docs/HARNESS_ARCHITECTURE.md', summary: 'In-browser agent loop, resource scheduler, context budget, and worker isolation.' },
  { slug: 'document-agent', title: 'Document Agent', category: 'AI & Harness', file: 'docs/DOCUMENT_AGENT.md', summary: 'Conversational document creation, structured schemas, and live preview editing.' },
  { slug: 'docgen-progress', title: 'Document Generation Progress', category: 'AI & Harness', file: 'docs/DOCGEN_IMPLEMENTATION_PROGRESS.md', summary: 'Implementation notes for flow, certificate, and slide document engines.' },
  { slug: 'tool-authoring', title: 'Tool Authoring', category: 'AI & Harness', file: 'docs/TOOL_AUTHORING.md', summary: 'Adding strict Zod-validated tools, domain routing, and registry checks.' },
  { slug: 'skills', title: 'Skills Registry', category: 'AI & Harness', file: 'docs/SKILLS.md', summary: 'Modular prompt rules and domain skills loaded on demand.' },
  { slug: 'evaluation', title: 'Evaluation & Benchmarks', category: 'AI & Harness', file: 'docs/EVALUATION.md', summary: 'Golden routing evals, tool-choice checks, and regression gates.' },
  { slug: 'commands-quick-ref', title: 'Commands Quick Reference', category: 'Reference', file: 'COMMANDS-QUICK-REF.md', summary: 'Complete reference of slash commands and registered agent tools.' },
  { slug: 'privacy-threat-model', title: 'Privacy Threat Model', category: 'Security & Ops', file: 'docs/PRIVACY_THREAT_MODEL.md', summary: 'Air-gapped vs local-first guarantees, zero telemetry, and data boundaries.' },
  { slug: 'runbook', title: 'Operations Runbook', category: 'Security & Ops', file: 'docs/RUNBOOK.md', summary: 'Production deployment, health checks, database migrations, and troubleshooting.' },
  { slug: 'vps-setup', title: 'VPS Setup Guide', category: 'Security & Ops', file: 'docs/VPS_SETUP.md', summary: 'Nginx, TLS, systemd/Docker, and environment configuration.' },
  { slug: 'hermes-skill', title: 'Hermes Skill', category: 'Integrations', file: 'docs/HERMES_SKILL.md', summary: 'Hermes skill integration specification.' },
  { slug: 'hermes-telegram', title: 'Hermes Telegram Integration', category: 'Integrations', file: 'docs/HERMES_TELEGRAM_INTEGRATION.md', summary: 'Connecting Hermes workflows with Telegram.' },
  { slug: 'readme', title: 'Project Overview (README)', category: 'Reference', file: 'README.md', summary: 'Repository overview, scripts, and local development setup.' },
  { slug: 'changelog', title: 'Changelog', category: 'Reference', file: 'CHANGELOG.md', summary: 'Release history and notable changes.' },
  { slug: 'security', title: 'Security Policy', category: 'Security & Ops', file: 'SECURITY.md', summary: 'Vulnerability reporting and security practices.' },
  { slug: 'contributing', title: 'Contributing', category: 'Reference', file: 'CONTRIBUTING.md', summary: 'Contribution guidelines and code quality checks.' },
  { slug: 'code-of-conduct', title: 'Code of Conduct', category: 'Reference', file: 'CODE_OF_CONDUCT.md', summary: 'Community standards and expectations.' },
];
const PUBLIC_DOC_BY_SLUG = new Map(PUBLIC_DOCS.map((d) => [d.slug, d]));

app.get('/api/docs', (req, res) => {
  res.json({
    docs: PUBLIC_DOCS.map((d) => ({
      slug: d.slug,
      title: d.title,
      category: d.category,
      file: d.file,
      summary: d.summary,
    })),
  });
});

app.get('/api/docs/:slug', (req, res, next) => {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const doc = PUBLIC_DOC_BY_SLUG.get(slug);
  if (!doc) return fail(res, 404, 'doc_not_found');
  try {
    const fullPath = path.join(ROOT, doc.file);
    const markdown = fs.readFileSync(fullPath, 'utf8');
    return res.json({
      slug: doc.slug,
      title: doc.title,
      category: doc.category,
      file: doc.file,
      summary: doc.summary,
      markdown,
    });
  } catch (err) {
    return next(err);
  }
});

/* ---------------- static app (local development) ---------------- */
if (SERVE_STATIC) {
  /* Only the browser app is public. Source, tests, server code, tooling
     files and dot-folders are never served as static files. */
  const blocked = /^\/(server|src|node_modules|scripts|\.github|\.freebuff|\.cloud-attachments|harness\/(?:src|test|vendor|evals|build\.mjs)|package(?:-lock)?\.json|Dockerfile|docker-compose\.yml|nginx\.conf|(?:README|CHANGELOG|CONTRIBUTING|SECURITY|CODE_OF_CONDUCT|AGENTS)\.md|LICENSE\.txt|tsconfig(?:\.worker)?\.json)|\/\.[^/]|^\/\./;
  app.use((req, res, next) => {
    if (blocked.test(req.path)) return res.status(404).end();
    return next();
  });
  app.use(express.static(ROOT, { index: 'index.html', maxAge: 0 }));
  let cachedIndexHtml = null;
  function readIndexHtml() {
    if (!cachedIndexHtml || process.env.NODE_ENV !== 'production') {
      cachedIndexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    }
    return cachedIndexHtml;
  }
  app.get('*', (req, res, next) => {
    /* A request that looks like a file (logo.png, app.js, data.json) is a real
       404 when the file is missing. It must never fall back to HTML. */
    if (/\.[a-z0-9]{1,8}$/i.test(req.path)) return next();
    if (!req.accepts('html')) return next();
    try {
      const meta = QDSeo.resolveSeoMeta(req.path);
      const html = QDSeo.injectIntoHtml(readIndexHtml(), req.path);
      res.status(meta.notFound ? 404 : 200);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      return res.send(html);
    } catch (err) {
      return res.sendFile(path.join(ROOT, 'index.html'));
    }
  });
}

app.use('/api', (req, res) => fail(res, 404, 'not_found'));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err && err.type === 'entity.too.large') return fail(res, 413, 'workspace_too_large');
  if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) return fail(res, 400, 'invalid_json');
  console.error(JSON.stringify({
    at: nowIso(),
    level: 'error',
    requestId: req.requestId || '',
    method: req.method,
    path: req.path,
    message: String(err && err.message ? err.message : err).slice(0, 500),
    stack: err && err.stack ? String(err.stack).split('\n').slice(0, 6).join('\n') : '',
  }));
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

function checkProductionConfig() {
  const warnings = [];
  if (!COOKIE_SECURE) warnings.push('COOKIE_SECURE is not 1; session cookies will not be Secure.');
  if (!/^https:\/\//.test(RP_ORIGIN)) warnings.push('RP_ORIGIN is not https; passkeys need HTTPS in production.');
  if (!AGENT_TOKEN) warnings.push('AGENT_TOKEN is not set; agent endpoints are disabled.');
  else if (/replace|change-me|placeholder/i.test(AGENT_TOKEN)) warnings.push('AGENT_TOKEN looks like a placeholder; generate a random token with openssl rand -hex 32.');
  for (const warning of warnings) console.warn(JSON.stringify({ at: nowIso(), level: 'warn', message: warning }));
}

if (process.env.NODE_ENV === 'production') checkProductionConfig();

const server = app.listen(PORT, () => {
  writeLog('info', { message: `QuikTools API on :${PORT} — rpID=${RP_ID} origin=${RP_ORIGIN}` });
  if (!AGENT_TOKEN) console.warn('AGENT_TOKEN is not set; agent endpoints are disabled.');
  verifyDatabase();
});
/* Keep Node's header timeout above the keep-alive timeout so idle sockets cannot
   race with the proxy (nginx reads with a 60 s timeout). */
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
server.requestTimeout = 60000;

const pruneTimer = setInterval(() => {
  prune().then((result) => {
    if (result.sessions || result.guests || result.workspaces || result.challenges) {
      writeLog('info', { message: 'Pruned expired rows', result });
    }
  }).catch((err) => console.warn('Prune failed:', err.message));
}, 3600000);
pruneTimer.unref();

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  writeLog('info', { message: `${signal} received, closing server.` });
  clearInterval(pruneTimer);
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
  if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
  setTimeout(() => {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    process.exit(1);
  }, 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  console.error(JSON.stringify({ at: nowIso(), level: 'error', message: 'Unhandled rejection', detail: String(reason && reason.message ? reason.message : reason).slice(0, 500) }));
});
process.on('uncaughtException', (err) => {
  console.error(JSON.stringify({ at: nowIso(), level: 'error', message: 'Uncaught exception', detail: String(err && err.message ? err.message : err).slice(0, 500), stack: err && err.stack ? String(err.stack).split('\n').slice(0, 6).join('\n') : '' }));
  shutdown('uncaughtException');
});

module.exports = app;
