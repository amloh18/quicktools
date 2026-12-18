'use strict';

const { query, pool } = require('./db');

async function prune() {
  const sessions = await query(
    `delete from sessions
      where expires_at < now() - interval '7 days'`
  );
  const guests = await query(
    `delete from guests
      where expires_at < now() - interval '7 days'
        and not exists (select 1 from sessions s where s.guest_id = guests.id)`
  );
  const workspaces = await query(
    `delete from workspaces w
      where w.owner_kind = 'guest'
        and not exists (select 1 from guests g where g.id = w.owner_id)`
  );
  const challenges = await query(
    `delete from webauthn_challenges where expires_at < now()`
  );
  const shares = await query(
    `delete from shares where expires_at < now() - interval '30 days'`
  );
  const teamWorkspaces = await query(
    `delete from workspaces w
      where w.owner_kind = 'team'
        and not exists (select 1 from teams t where t.id::text = w.owner_id)`
  );
  const invites = await query(
    `delete from team_invites
      where expires_at < now() - interval '30 days'`
  );
  return {
    sessions: sessions.rowCount,
    guests: guests.rowCount,
    workspaces: workspaces.rowCount + teamWorkspaces.rowCount,
    challenges: challenges.rowCount,
    shares: shares.rowCount,
    invites: invites.rowCount,
  };
}

if (require.main === module) {
  prune()
    .then((result) => {
      console.log('Pruned:', result);
      return pool.end();
    })
    .catch(async (err) => {
      console.error('Prune failed:', err.message);
      await pool.end().catch(() => {});
      process.exit(1);
    });
}

module.exports = { prune };
