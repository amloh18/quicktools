# Runbook

Operational steps for the QuikTools web app, Node API, and local AI harness.

## Quick diagnostics

In the browser console on the QuikTools page:

```js
const h = window.QuikHarness;
await h.diagnostics.report();      // copy-pasteable doctor report
h.diagnostics.metrics();           // local turn/tool metrics
h.diagnostics.hooks();             // active hook profile
await h.diagnostics.audit(20);     // recent tool calls (redacted)
await h.chat.sessions();           // saved local sessions
```

The report covers browser support, origin, storage mode and space, persistence grant, model catalogue, load errors, tool registry, hook profile, and skills.

## Model will not load

1. Check storage space. Doctor warns below 512 MB free.
2. Ask the user to try the recommended smaller model or a Lite model.
3. Check `h.scheduler.getSlotDiagnostics('chat')` for `lastError` and `loadState`.
4. If the GPU ran out of memory or the device was lost, the scheduler retries once on the CPU-safe fallback model. Recovery is rate-limited to one attempt per 45 s.
5. If the worker crashed, the scheduler terminates it, rejects pending work with the `worker` code, and tries the fallback model. A second crash inside 45 s leaves the slot in `failed`.
6. Clearing a corrupted cache: **Models & Storage → Delete** for that model, then download again. Never delete the whole browser profile unless the user asks.

## Storage quota or eviction

- The compatibility check blocks a download when free space is too low.
- If `QuotaExceededError` occurs during download, the load fails with code `quota`, the model is not marked installed, and the slot is `failed`.
- When the browser evicts cached weights, `reconcileCaches()` reports the evicted model and storage health offers `download_full`.
- Persistent storage grant is requested on first download. If denied, a warning explains that models may be evicted.

## A tool fails or looks wrong

1. Run `await h.diagnostics.audit(20)` and find the tool entry: status, detail, `errorCode`, `durationMs`, `profile`.
2. Validation errors mean the model sent bad arguments. Check the schema and the tool description. Add a golden eval case if routing or naming caused it.
3. Timeout errors mean the tool hit the hook profile limit (60 s standard). For slow local models, use the `minimal` profile: `h.diagnostics.setHookProfile('minimal')`.
4. Blocked errors in air-gapped mode are expected for network tools. Do not tell the user to turn off air-gapped mode unless they ask for web access.
5. Reproduce pure logic with `node --test harness/test/<area>.test.mjs`.

## Wrong tool chosen

1. Add the request to `harness/evals/golden.json`.
2. Adjust `DOMAIN_PATTERNS` weights or tool aliases in `harness/src/tools/domains.ts`.
3. Run `npm run build:harness && npm run eval:harness`.
4. Check that `/commands` and `/tools <word>` still list the right names.

## Slash commands and session memory

- `/save [title]` saves a compact summary of the current chat to local memory.
- `/sessions`, `/resume <n>`, `/forget <n>`, `/memory`, `/memory off` manage memory.
- Guests keep memory for the tab session; signed-in users keep memory in IndexedDB.
- Snapshot schema: key `qt_session_memory_v1` inside the user's settings blob, wrapped with `schemaVersion`.

## Web tools fail

- `/api/search` and `/api/fetch` are rate limited (30 requests per 10 minutes per client).
- Blocked URLs (private IPs, non-HTML content types, ports other than 80/443) return a clear error by design.
- Check `webMode` in chat: `auto`, `on`, or `off`. Air-gapped mode always blocks.
- Server logs are the source for proxy failures; never log user query text in tickets.

## Auth and workspace

- Guest sessions are ephemeral and cleared on tab close.
- Signed-in sessions use WebAuthn passkeys and a `httpOnly` cookie.
- If a user reports missing workspace data: confirm they are signed in on the same origin. Data does not move between guest and signed-in stores.
- `npm run prune` removes expired sessions and shares; `npm run migrate` applies database migrations.

## Production operations

### Health and logs

- Health probe: `GET /api/health` returns `200 {"ok":true,...}` when PostgreSQL answers, and `503 {"ok":false,"error":"db_unavailable"}` otherwise. Docker and compose use this probe.
- Every API response has an `X-Request-Id`. nginx forwards its request ID; Node creates one when the header is missing.
- Logs are one JSON object per line: time, level, request ID, method, path (never the query string, cookies or body), status and milliseconds. Use `docker compose logs -f app` or `journalctl -u quiktools -f`.
- `SIGTERM` and `SIGINT` stop the HTTP server, close idle connections, end the database pool, and force exit after 10 s.
- In Docker, `docker compose ps` must show `healthy` for both `db` and `app` before you route traffic.

### Backups and restore

```bash
# Backup (daily cron or managed snapshot)
docker compose exec -T db pg_dump -U quickdoc quickdoc | gzip > quickdoc-$(date +%F).sql.gz
# Restore into an empty database
zcat quickdoc-YYYY-MM-DD.sql.gz | docker compose exec -T db psql -U quickdoc -d quickdoc
```

Test a restore on a staging copy at least once per quarter. Workspace data lives in PostgreSQL; browser-only data (chats, local workspace cache, model caches) is not on the server.

### Dependency security

- Run `npm audit --omit=dev` before release and after lockfile changes.
- Browser libraries live in `harness/vendor/`; do not add `exceljs`, `papaparse` or `hyperformula` back to npm dependencies.
- `linkedom` has open CPU advisories with no fixed release. `server/web-tools.js` blocks deeply nested or very wide HTML before parsing. Keep `npm run test:harness` (phase17) green when you change the reader.
- Dependabot opens weekly npm, Docker and GitHub Actions updates.

### Deploy and rollback

1. Run `npm run release:check` on the commit you plan to deploy.
2. Run `npm run migrate` before starting the new Node process when `server/schema.sql` changed.
3. Restart the app: `sudo systemctl restart quiktools` (VPS) or `docker compose up -d --build` (containers).
4. Check `curl -fsS http://127.0.0.1:8080/api/health`, then load the home page, Local AI chat, one writing tool and one document request.
5. Rollback: deploy the previous commit and restart. Run migrations only forward; keep the backup taken in step 1 when a migration ran.

## Release process

1. Update `CHANGELOG.md`.
2. Bump `HARNESS_VERSION` in `harness/src/index.ts` if harness behavior changed.
3. Run `npm run build:harness` and `npm run doc:commands`.
4. Run `npm run release:check` (typecheck, build, built check, tests, validators, evals).
5. Open a PR. CI runs the same steps.
6. After deploy: check the home page, Local AI chat, one writing tool request, one document request, and `h.diagnostics.report()` in a fresh browser profile.

## Rollback

- App and harness bundles are static files. Redeploy the previous commit or tag.
- Stored data is forward compatible for one schema version: old data migrates up, and `schemaVersion` is preserved. If a rollback must read data written by a newer version, open a read-only check first; do not delete user data.
- Model cache is device-local and independent of app version. A rollback does not require a re-download.

## Security incident

Follow [../SECURITY.md](../SECURITY.md). Rotate exposed secrets first, then rewrite history or redeploy environment values. Keep user data out of public issues.
