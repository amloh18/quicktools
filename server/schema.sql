-- ============================================================
-- QuickDoc tools — VPS schema
-- Run with: npm run migrate
-- ============================================================

create extension if not exists pgcrypto;

-- Accounts -------------------------------------------------------
create table if not exists users (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique,
  display_name  text not null default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);

-- Email + password sign-in. Accounts created before this column existed
-- keep working with passkeys only.
alter table users add column if not exists password_hash text;

create table if not exists webauthn_credentials (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references users(id) on delete cascade,
  credential_id  text not null unique,
  public_key     bytea not null,
  counter        bigint not null default 0,
  transports     text[] not null default '{}',
  device_type    text not null default 'singleDevice',
  backed_up      boolean not null default false,
  created_at     timestamptz not null default now(),
  last_used_at   timestamptz
);

create index if not exists webauthn_credentials_user_idx
  on webauthn_credentials (user_id);

-- Guests ---------------------------------------------------------
create table if not exists guests (
  id            text primary key,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  expires_at    timestamptz not null
);

create index if not exists guests_expiry_idx on guests (expires_at);

-- Sessions -------------------------------------------------------
create table if not exists sessions (
  token_hash    text primary key,
  kind          text not null check (kind in ('guest', 'user')),
  user_id       uuid references users(id) on delete cascade,
  guest_id      text references guests(id) on delete cascade,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  expires_at    timestamptz not null,
  constraint sessions_owner_check check (
    (kind = 'guest' and guest_id is not null and user_id is null) or
    (kind = 'user' and user_id is not null)
  )
);

create index if not exists sessions_user_idx on sessions (user_id);
create index if not exists sessions_guest_idx on sessions (guest_id);
create index if not exists sessions_expiry_idx on sessions (expires_at);

-- Workspaces -----------------------------------------------------
-- One JSONB document per owner. revision powers optimistic concurrency.
create table if not exists workspaces (
  owner_kind    text not null check (owner_kind in ('guest', 'user')),
  owner_id      text not null,
  data          jsonb not null default '{}'::jsonb,
  revision      bigint not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (owner_kind, owner_id)
);

-- Shared workspaces use owner_kind = 'team' and owner_id = teams.id::text.
alter table workspaces drop constraint if exists workspaces_owner_kind_check;
alter table workspaces
  add constraint workspaces_owner_kind_check check (owner_kind in ('guest', 'user', 'team'));

-- Shared workspaces -----------------------------------------------
-- A team owns one workspace row. Members edit it by role.
create table if not exists teams (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  owner_id      uuid not null references users(id) on delete cascade,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists team_members (
  team_id       uuid not null references teams(id) on delete cascade,
  user_id       uuid not null references users(id) on delete cascade,
  role          text not null check (role in ('owner', 'editor', 'viewer')),
  invited_by    uuid references users(id) on delete set null,
  joined_at     timestamptz not null default now(),
  primary key (team_id, user_id)
);

create index if not exists team_members_user_idx on team_members (user_id);

-- Invite links are secrets. Anyone signed in who opens a live link
-- can join the team with the role on the invite.
create table if not exists team_invites (
  token         text primary key,
  team_id       uuid not null references teams(id) on delete cascade,
  role          text not null check (role in ('editor', 'viewer')),
  created_by    uuid not null references users(id) on delete cascade,
  label         text not null default '',
  uses          integer not null default 0,
  max_uses      integer not null default 25,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  revoked_at    timestamptz
);

create index if not exists team_invites_team_idx
  on team_invites (team_id, created_at desc);

-- WebAuthn challenges -------------------------------------------
-- Short-lived, stored server-side, referenced by an HttpOnly cookie.
create table if not exists webauthn_challenges (
  id            text primary key,
  challenge     text not null,
  kind          text not null check (kind in ('register', 'login')),
  user_id       uuid references users(id) on delete cascade,
  payload       jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null
);

create index if not exists webauthn_challenges_expiry_idx
  on webauthn_challenges (expires_at);

-- Official forms -------------------------------------------------
-- Government forms and official portals that QuickDoc links to but
-- does not generate. The VPS agent keeps these current.
create table if not exists official_forms (
  id               text primary key,
  label            text not null,
  authority        text not null default '',
  url              text not null,
  jurisdiction     text not null default '',
  notes            text not null default '',
  language         text not null default 'en',
  status           text not null default 'active' check (status in ('active', 'changed', 'retired')),
  source_url       text not null default '',
  checksum         text not null default '',
  etag             text not null default '',
  metadata         jsonb not null default '{}'::jsonb,
  first_seen_at    timestamptz not null default now(),
  last_checked_at  timestamptz,
  last_changed_at  timestamptz,
  updated_at       timestamptz not null default now()
);

create table if not exists official_form_sets (
  form_id      text not null references official_forms(id) on delete cascade,
  service_id   text not null,
  set_id       text not null,
  position     integer not null default 0,
  primary key (form_id, service_id, set_id)
);

create index if not exists official_form_sets_lookup_idx
  on official_form_sets (service_id, set_id);

create table if not exists official_form_versions (
  id           bigserial primary key,
  form_id      text not null references official_forms(id) on delete cascade,
  version      integer not null,
  url          text not null,
  label        text not null default '',
  checksum     text not null default '',
  snapshot     jsonb,
  fetched_at   timestamptz not null default now(),
  unique (form_id, version)
);

create table if not exists official_form_sources (
  id               text primary key,
  label            text not null default '',
  base_url         text not null default '',
  domain           text not null default '',
  notes            text not null default '',
  enabled          boolean not null default true,
  last_crawled_at  timestamptz,
  created_at       timestamptz not null default now()
);

-- Regions --------------------------------------------------------
-- Countries and areas the workspace can issue documents in and
-- generate documents for. Edited on the VPS, served to the app.
create table if not exists regions (
  code            text primary key,
  name            text not null,
  short_name      text not null default '',
  flag            text not null default '',
  user_region     boolean not null default false,
  target_region   boolean not null default false,
  sort_order      integer not null default 100,
  active          boolean not null default true,
  updated_at      timestamptz not null default now()
);

create index if not exists regions_active_idx
  on regions (active, sort_order);

-- Shared links, review comments and signatures -------------------
-- A share is an immutable snapshot of one document plus a small
-- event log. The owner can revoke it; expiry is enforced on read.
create table if not exists shares (
  token         text primary key,
  kind          text not null check (kind in ('view', 'sign')),
  owner_kind    text not null check (owner_kind in ('guest', 'user')),
  owner_id      text not null,
  workspace     jsonb not null default '{}'::jsonb,
  doc           jsonb not null,
  settings      jsonb not null default '{}'::jsonb,
  status        text not null default 'active' check (status in ('active', 'revoked')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  expires_at    timestamptz not null default now() + interval '30 days'
);

create index if not exists shares_owner_idx on shares (owner_kind, owner_id);
create index if not exists shares_expiry_idx on shares (expires_at);

create table if not exists share_events (
  id           bigserial primary key,
  token        text not null references shares(token) on delete cascade,
  kind         text not null check (kind in ('comment', 'signature', 'view')),
  author       text not null default '',
  body         text not null default '',
  data         jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);

create index if not exists share_events_token_idx
  on share_events (token, created_at);
