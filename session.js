/* ============================================================
   QuickDoc tools — demo session
   One small, browser-only session record. It is seeded with
   mock data on first run, kept in localStorage, and updated as
   the workspace is used. There is no server and no account.
   ============================================================ */
'use strict';

const QDSession = (function () {
  const KEY = 'quickdoc-session-v1';
  const WORKSPACE_KEY = 'quickdoc-workspace-v1';
  const INVOICE_KEY = 'quickdoc-invoicing-v1';
  const SNAPSHOT_KEY = 'quickdoc-sessions-v1';

  const LEGACY = {
    session: null,
    workspace: 'ream-workspace-v2',
    invoice: 'ream-invoicing-v1',
    snapshots: 'ream-sessions-v2',
  };

  const MOCK = {
    user: {
      id: 'usr_demo_avery',
      name: 'Avery Chen',
      email: 'avery.chen@northwind.demo',
      role: 'Studio lead',
      plan: 'Demo workspace',
      location: 'Ahmedabad',
    },
    org: {
      id: 'org_northwind',
      name: 'Northwind Design Co.',
      shortName: 'Northwind',
      kind: 'Design studio',
    },
    team: [
      { id: 'usr_demo_mira', name: 'Mira Patel', role: 'Finance' },
      { id: 'usr_demo_jon', name: 'Jon Bell', role: 'Operations' },
      { id: 'usr_demo_sam', name: 'Sam Okafor', role: 'People' },
    ],
  };

  const initials = (name) => String(name || '?')
    .trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

  const clone = (value) => JSON.parse(JSON.stringify(value));

  function seed() {
    const now = new Date().toISOString();
    return {
      v: 1,
      kind: 'demo',
      createdAt: now,
      lastSeenAt: now,
      visits: 0,
      user: { ...clone(MOCK.user), initials: initials(MOCK.user.name) },
      org: clone(MOCK.org),
      team: clone(MOCK.team),
      activity: [
        { id: 'act_welcome', at: now, label: 'Opened the QuickDoc demo workspace', href: '#/' },
      ],
    };
  }

  function read() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || data.kind !== 'demo' || !data.user) return null;
      return data;
    } catch (err) {
      return null;
    }
  }

  function write(session) {
    try { localStorage.setItem(KEY, JSON.stringify(session)); } catch (err) { /* storage may be full */ }
    return session;
  }

  let cached = null;

  function get() {
    if (cached) return cached;
    const found = read();
    cached = found || write(seed());
    return cached;
  }

  function update(patch) {
    const next = { ...get(), ...(patch || {}) };
    cached = write(next);
    return cached;
  }

  function touch(view, label) {
    const session = get();
    const now = new Date().toISOString();
    session.lastSeenAt = now;
    session.visits = (session.visits || 0) + 1;
    if (view) {
      const href = view === 'home' ? '#/' : '#/' + view;
      const last = session.activity[0];
      if (!last || last.href !== href || last.label !== label) {
        session.activity.unshift({
          id: 'act_' + Date.now().toString(36),
          at: now,
          label: label || 'Visited ' + view,
          href,
        });
        session.activity = session.activity.slice(0, 12);
      } else {
        last.at = now;
      }
    }
    cached = write(session);
    return session;
  }

  function reset() {
    [KEY, WORKSPACE_KEY, INVOICE_KEY, SNAPSHOT_KEY].forEach((key) => {
      try { localStorage.removeItem(key); } catch (err) { /* ignore */ }
    });
    cached = null;
    return get();
  }

  function greeting(date) {
    const hour = (date || new Date()).getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  }

  function relative(iso) {
    const then = new Date(iso).getTime();
    if (!Number.isFinite(then)) return '';
    const mins = Math.round((Date.now() - then) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + ' min ago';
    const hours = Math.round(mins / 60);
    if (hours < 24) return hours + ' hr ago';
    const days = Math.round(hours / 24);
    return days === 1 ? 'yesterday' : days + ' days ago';
  }

  return {
    KEY, WORKSPACE_KEY, INVOICE_KEY, SNAPSHOT_KEY, LEGACY,
    MOCK,
    get, update, touch, reset,
    initials, greeting, relative,
  };
})();

if (typeof window !== 'undefined') window.QDSession = QDSession;
