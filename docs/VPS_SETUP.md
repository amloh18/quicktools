# QuickDoc tools — VPS setup guide

This guide takes a fresh Ubuntu VPS to a working QuickDoc deployment with:

- guest sessions (no account required)
- passkey signup and sign-in (WebAuthn)
- workspace sync stored in PostgreSQL on your VPS
- the official-form catalogue served from `/api/forms`
- an authenticated ingestion API for your document agent

The app is a static SPA. The only server-side pieces are `server/index.js`, PostgreSQL, and nginx as the TLS reverse proxy.

```
Internet ──► nginx :443 ──► static files (HTML/CSS/JS)
                    └────► /api/  ──► Node :8080 ──► PostgreSQL :5432
```

Replace `quickdoc.example.com` everywhere below with your real domain.

---

## 1. Before you start

| Need | Notes |
| --- | --- |
| Ubuntu 22.04 or 24.04 | Debian 12 works the same way |
| A domain | An `A` (and optional `AAAA`) record pointing at the VPS |
| 1 GB RAM | 2 GB is comfortable; PostgreSQL and Node are light |
| Root or sudo | All commands below assume `sudo` |
| Ports 80 and 443 open | Certbot needs 80 for the HTTP challenge |

Passkeys **require HTTPS** in production. `localhost` is the only exception. Do not launch passkeys on a bare IP address.

---

## 2. DNS and firewall

Point DNS first:

```text
quickdoc.example.com.  A  203.0.113.10
```

Then allow SSH, HTTP and HTTPS:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
sudo ufw status
```

Wait until `dig +short quickdoc.example.com` returns the VPS address before running Certbot.

---

## 3. Install Node.js and PostgreSQL

```bash
sudo apt update
sudo apt install -y curl ca-certificates gnupg postgresql postgresql-contrib nginx git

# Node 22 LTS (Node 24 also works)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v
```

Create the database and a dedicated role. Choose a long password and keep it out of shell history:

```bash
sudo -u postgres psql <<'SQL'
CREATE ROLE quickdoc LOGIN PASSWORD 'replace-with-a-long-password';
CREATE DATABASE quickdoc OWNER quickdoc;
SQL
```

Confirm it works:

```bash
psql 'postgres://quickdoc:replace-with-a-long-password@127.0.0.1:5432/quickdoc' -c 'select version();'
```

---

## 4. Put the app on the server

From your workstation:

```bash
rsync -av --delete \
  --exclude node_modules --exclude .git --exclude .env \
  /path/to/DocumentGenerator/ root@203.0.113.10:/srv/quickdoc/
```

Or clone your repository on the server:

```bash
sudo mkdir -p /srv/quickdoc
sudo chown "$USER":"$USER" /srv/quickdoc
git clone <your-repo-url> /srv/quickdoc
cd /srv/quickdoc
```

Install production dependencies:

```bash
cd /srv/quickdoc
npm ci --omit=dev
```

---

## 5. Configure environment

```bash
cd /srv/quickdoc
cp .env.example .env
openssl rand -hex 32      # copy this into AGENT_TOKEN
nano .env
```

A production file looks like this:

```dotenv
DATABASE_URL=postgres://quickdoc:replace-with-a-long-password@127.0.0.1:5432/quickdoc
PORT=8080

RP_ID=quickdoc.example.com
RP_ORIGIN=https://quickdoc.example.com
RP_NAME=QuickDoc tools

COOKIE_SECURE=1
TRUST_PROXY=1

SESSION_DAYS=180
GUEST_DAYS=30
CHALLENGE_MINUTES=10
MAX_WORKSPACE_MB=20

AGENT_TOKEN=paste-the-openssl-output-here
AGENT_CHECK_HOURS=24

# nginx serves the static files in this setup.
SERVE_STATIC=0
```

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `PORT` | Node listen port; nginx proxies `/api/` here |
| `RP_ID` | Registrable domain only — **no scheme, no port** |
| `RP_ORIGIN` | Exact browser origin, including `https://` |
| `COOKIE_SECURE` | `1` behind TLS; `0` only for local HTTP |
| `TRUST_PROXY` | `1` when nginx sets `X-Forwarded-*` |
| `SESSION_DAYS` | Passkey account session lifetime |
| `GUEST_DAYS` | Guest session lifetime, slid forward on use |
| `MAX_WORKSPACE_MB` | JSON body ceiling (logos/signatures are data URLs) |
| `AGENT_TOKEN` | Bearer token for the document-agent API; empty disables it |
| `AGENT_CHECK_HOURS` | Default staleness window returned to the agent |
| `SERVE_STATIC` | `0` when nginx serves files; `1` for a single-process setup |
| `APP_ORIGIN` | Optional extra allowed origin, same value as `RP_ORIGIN` |
| `COOKIE_DOMAIN` | Optional; leave unset for a single hostname |

Lock the file down:

```bash
chmod 600 .env
```

---

## 6. Create the schema and seed the official form registry

```bash
cd /srv/quickdoc
npm run migrate
```

Expected output:

```text
Schema applied.
Forms seeded: 20 new form(s), 47 new set link(s).
Registry: { forms: 20, links: 47, sources: 27 }
```

Re-running is safe. It adds anything missing and leaves existing rows, versions and agent updates alone. To seed without re-applying the schema:

```bash
npm run seed:forms
```

---

## 7. Run the API with systemd

Create `/etc/systemd/system/quickdoc.service`:

```ini
[Unit]
Description=QuickDoc tools API
After=network.target postgresql.service
Wants=postgresql.service

[Service]
Type=simple
User=www-data
Group=www-data
WorkingDirectory=/srv/quickdoc
EnvironmentFile=/srv/quickdoc/.env
ExecStart=/usr/bin/node server/index.js
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/srv/quickdoc
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
```

The service runs as `www-data`, so that user must be able to read the app and the environment file:

```bash
sudo chown -R www-data:www-data /srv/quickdoc
sudo chmod 600 /srv/quickdoc/.env
```

Start it:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now quickdoc
sudo systemctl status quickdoc --no-pager
curl -s http://127.0.0.1:8080/api/health
```

`/api/health` should return `{"ok":true,...}`. If it does not, read `journalctl -u quickdoc -n 80 --no-pager`.

---

## 8. Configure nginx

Create `/etc/nginx/sites-available/quickdoc`:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name quickdoc.example.com;

    root /srv/quickdoc;
    index index.html;

    # Workspaces include logos and signatures as data URLs.
    client_max_body_size 24m;

    # API is never cached and never served from the SPA fallback.
    location /api/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
        add_header Cache-Control "no-store" always;
    }

    # Versioned app assets can be cached hard.
    location ~* \.(css|js)$ {
        try_files $uri =404;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    location / {
        try_files $uri $uri/ /index.html;
        add_header Cache-Control "no-cache";
    }

    gzip on;
    gzip_types text/css application/javascript application/json text/plain text/xml image/svg+xml;
}
```

Enable it and reload:

```bash
sudo ln -s /etc/nginx/sites-available/quickdoc /etc/nginx/sites-enabled/quickdoc
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

At this point `http://quickdoc.example.com` should load the app. Guest workspaces should already save — check the rail footer says “Saved … · VPS”.

---

## 9. Enable HTTPS (required for passkeys)

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d quickdoc.example.com
sudo certbot renew --dry-run
```

Certbot adds the TLS listener and redirect. Confirm:

- `https://quickdoc.example.com` loads
- `https://quickdoc.example.com/api/health` returns `ok`
- the browser shows a valid certificate

If you changed `RP_ORIGIN` or `COOKIE_SECURE`, restart Node:

```bash
sudo systemctl restart quickdoc
```

### Passkey settings checklist

- [ ] `RP_ID` is `quickdoc.example.com` — no scheme, no path, no port
- [ ] `RP_ORIGIN` is exactly `https://quickdoc.example.com`
- [ ] the site is visited on that exact hostname, not the IP
- [ ] `COOKIE_SECURE=1`
- [ ] the server clock is correct (`timedatectl`)

A mismatch produces “The passkey domain does not match this site” in the account dialog.

---

## 10. Smoke-test the API

Health:

```bash
curl -s https://quickdoc.example.com/api/health
```

Guest session (writes cookies to `/tmp/qd-cookies`):

```bash
curl -s -c /tmp/qd-cookies -X POST https://quickdoc.example.com/api/session/guest
curl -s -b /tmp/qd-cookies https://quickdoc.example.com/api/me
```

Save and read a workspace:

```bash
curl -s -b /tmp/qd-cookies \
  -H 'Content-Type: application/json' \
  -X PUT https://quickdoc.example.com/api/workspace \
  -d '{"data":{"v":1,"docs":[]},"baseRevision":null}'

curl -s -b /tmp/qd-cookies https://quickdoc.example.com/api/workspace
```

Public form catalogue:

```bash
curl -s 'https://quickdoc.example.com/api/forms?service=immigration&set=student-visa'
```

Agent API (replace the token):

```bash
curl -s \
  -H "Authorization: Bearer $AGENT_TOKEN" \
  'https://quickdoc.example.com/api/agent/forms?staleHours=24' | head -c 800
```

If the last command returns `503 agent_token_not_configured`, `AGENT_TOKEN` is empty. If it returns `401`, the bearer token is wrong.

---

## 11. Backups

Everything that matters is in PostgreSQL: accounts, credentials, guest sessions and workspaces. The static app can be redeployed from git.

```bash
sudo mkdir -p /var/backups/quickdoc
sudo chown postgres:postgres /var/backups/quickdoc
```

Create `/usr/local/bin/quickdoc-backup`:

```bash
#!/usr/bin/env bash
set -euo pipefail
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
sudo -u postgres pg_dump --format=custom quickdoc \
  > "/var/backups/quickdoc/quickdoc-${STAMP}.dump"
find /var/backups/quickdoc -name 'quickdoc-*.dump' -mtime +30 -delete
```

```bash
sudo chmod 750 /usr/local/bin/quickdoc-backup
```

Cron it nightly:

```cron
15 2 * * * root /usr/local/bin/quickdoc-backup
```

Copy backups off the VPS. A backup that only exists on the same disk is not a backup.

Restore into a fresh database:

```bash
sudo -u postgres createdb quickdoc_restore
sudo -u postgres pg_restore --dbname=quickdoc_restore /var/backups/quickdoc/quickdoc-YYYYMMDDTHHMMSSZ.dump
```

---

## 12. Maintenance

Prune expired guests, sessions and challenges:

```bash
cd /srv/quickdoc
sudo -u www-data npm run prune
```

Cron:

```cron
30 3 * * * www-data cd /srv/quickdoc && npm run prune >> /var/log/quickdoc-prune.log 2>&1
```

Deploy an update:

```bash
cd /srv/quickdoc
sudo -u www-data git pull
sudo -u www-data npm ci --omit=dev
sudo -u www-data npm run migrate
sudo systemctl restart quickdoc
sudo systemctl reload nginx
```

When you change any CSS or JS file, bump the `?v=` query string in `index.html` (for example `20261105k` → `20261106a`) so browsers fetch the new files instead of the immutable cached copies.

Logs:

```bash
journalctl -u quickdoc -f
tail -f /var/log/nginx/access.log
tail -f /var/log/nginx/error.log
```

---

## 13. Docker alternative (optional)

Use this only if you prefer containers to systemd. It runs PostgreSQL and the Node server, with Node serving both the API and static files.

`Dockerfile`:

```dockerfile
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
USER node
EXPOSE 8080
CMD ["node", "server/index.js"]
```

`docker-compose.yml`:

```yaml
services:
  db:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: quickdoc
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: quickdoc
    volumes:
      - quickdoc-db:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U quickdoc"]
      interval: 10s
      timeout: 3s
      retries: 10

  app:
    build: .
    restart: unless-stopped
    depends_on:
      db:
        condition: service_healthy
    env_file: .env
    environment:
      DATABASE_URL: postgres://quickdoc:${POSTGRES_PASSWORD}@db:5432/quickdoc
      SERVE_STATIC: "1"
    ports:
      - "127.0.0.1:8080:8080"

volumes:
  quickdoc-db:
```

```bash
printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)" >> .env
docker compose up -d --build
docker compose exec app npm run migrate
```

Then point nginx at `127.0.0.1:8080` and keep `SERVE_STATIC=1`. The Node server refuses to serve `/server`, `/docs`, `/node_modules`, `.git`, `.env` and `package*.json`.

---

## 14. Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `DATABASE_URL is missing` | `.env` is not next to `package.json`, or systemd cannot read it; check `EnvironmentFile` and permissions |
| `Database is reachable but the schema is missing` | Run `npm run migrate` |
| Account dialog says local mode | `/api/me` failed; check nginx `/api/` proxy and `systemctl status quickdoc` |
| `Passkey domain does not match` | `RP_ID`/`RP_ORIGIN` do not match the address bar; fix `.env`, restart Node |
| Passkey prompt never appears | Site is not HTTPS, or the browser blocks WebAuthn in private mode |
| `413 workspace_too_large` | Raise `MAX_WORKSPACE_MB` and nginx `client_max_body_size` |
| `409` on save | Optimistic-concurrency conflict; the SPA reconciles automatically. If it repeats, a second tab is writing constantly |
| Guest data disappears after 30 days | Guests expire by design; create a passkey to keep the workspace |
| Agent endpoints return 503 | Set `AGENT_TOKEN` in `.env` and restart |
| Form changes do not appear immediately | `/api/forms` is cached for 1 minute; reload after the cache expires |

---

## 15. Security notes

- **No passwords.** Only WebAuthn public keys are stored. There is no password reset flow to attack.
- **Session cookies** are HttpOnly, SameSite=Lax, and Secure in production. Token hashes, not tokens, are stored in PostgreSQL.
- **Agent token** is server-side only. Never put it in the SPA, a public repo, or a browser request.
- **Workspace data can contain personal information** (names, addresses, salaries). Treat database dumps as sensitive, encrypt backups at rest, and restrict SSH access.
- **Government forms are never submitted or mirrored.** QuickDoc stores links and metadata only. Users complete official forms on the authority’s own site.
- Keep the OS and Node patched. `npm audit` on every dependency upgrade.

---

## 16. Dokploy & Hermes Deployment (Production Setup)

On the Morigrid VPS (`morigridlabs`, `192.168.1.8`), QuickDoc is deployed via **Dokploy**:

- **Service Name:** `quickdoc-fullapp-qvrlxi`
- **Domain:** `https://quickdocs.morigrid.com` (proxied by Dokploy Traefik v3.6.7 with automatic Let's Encrypt TLS)
- **Database:** PostgreSQL on `dokploy-postgres` container (`quickdoc` database)
- **Deployment Webhook:** Automatic on Git push to `main` via Dokploy API
- **Hermes Telegram Bot Integration:**
  - Skill file: `~/.hermes/skills/quickdoc/SKILL.md` (see [Hermes Skill Doc](HERMES_SKILL.md))
  - CLI operations: `~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py` (see [Hermes Integration Guide](HERMES_TELEGRAM_INTEGRATION.md))
  - Database updates made through Hermes are applied directly to PostgreSQL with zero downtime and take effect across all guided sets within 60 seconds.
