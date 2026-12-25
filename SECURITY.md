# Security Policy

## Supported versions

| Version | Supported |
| --- | --- |
| `main` branch and latest release | ✅ |
| Earlier releases | Critical fixes only, best effort |

Security fixes land on `main` first.

## Reporting a vulnerability

Do **not** open a public issue for a security problem.

Use GitHub private vulnerability reporting on this repository: open the **Security** tab, then **Report a vulnerability**. If that button is not available, open a short issue that asks the maintainers for a private channel, and do not include exploit details in the issue.

Please include:

- the affected file, version or commit, and the page or route;
- steps to reproduce from a clean state in a supported browser;
- the expected impact and which trust boundary is crossed;
- whether the attack needs a malicious file, a malicious web page, a malicious model, or only a normal user click;
- any proof-of-concept text with secrets, tokens, and personal data removed.

Expected response:

- **Acknowledgment:** within 48 hours
- **Initial assessment:** within 7 days
- **Fix or mitigation for a confirmed high-impact issue:** target within 14 days
- **Coordinated disclosure:** before a public advisory

## Scope

This policy covers the QuikTools web app, the in-browser harness in `harness/`, the Node API in `server/`, the production config in `nginx.conf`, the install and release scripts in `scripts/`, and the CI workflow in `.github/workflows/`.

Out of scope: reports from a device where the attacker already controls the local browser profile, and dependency issues that do not cross a trust boundary in this repo.

## Security model (short version)

- **Local-first data.** Chats, files, workspace records and session memory live in the browser (session storage for guests, IndexedDB for signed-in users). Model weights live in Cache Storage / IndexedDB.
- **No telemetry.** The harness keeps a local metrics ring buffer with counts and timings only. Nothing is sent to a server.
- **Privacy modes.** `air-gapped` hides and blocks every internet tool; `local-first` asks before each internet request; `connected` allows web tools.
- **Untrusted input.** Text from PDFs, OCR, CSV cells, web pages and file names is wrapped in `<untrusted_data>` before it reaches the model. See [docs/PRIVACY_THREAT_MODEL.md](docs/PRIVACY_THREAT_MODEL.md).
- **Tool gates.** Every tool call passes in-process pre-tool hooks (size cap, blocked keys, air-gapped check), the permission gate (confirmation for destructive and external actions), a hard timeout, a post-tool output cap, and an audit entry with a hash of the arguments (never the raw text).
- **Web proxy.** `/api/search` and `/api/fetch` allow only `http`/`https`, ports 80/443, resolve DNS first and block private, loopback, link-local, CGNAT and metadata ranges, re-check redirects (max 3), cap size at 2 MB and time at 5 seconds, allow only HTML/text/JSON content types, and send no cookies or credentials. See `server/web-tools.js`.

## Operational guidance

### Secrets

- `.env` is gitignored. Never commit real credentials.
- `.env.example` holds placeholders only. Replace `AGENT_TOKEN`, `DATABASE_URL` credentials, and `POSTGRES_PASSWORD` at install time.
- If a secret is committed, rotate it at the issuing provider first, then rewrite history. A plain revert is not enough.
- `npm run validate:harness` runs a secret and personal-path scan over tracked files.

### Supply chain

- GitHub Actions are pinned to full commit SHAs in `.github/workflows/ci.yml`.
- CI uses `npm ci` with the committed `package-lock.json` and least-privilege `permissions: contents: read`.
- Third-party browser libraries are vendored locally in `vendor/` and `harness/vendor/`. Keep their license and version notes when updating them.
- Review dependency updates with `npm audit --omit=dev` and a diff of the lockfile. Browser libraries (`exceljs`, `papaparse`, `hyperformula`) are vendored files, not npm dependencies; do not add them back.
- `linkedom` (with `htmlparser2` and `domutils`) has open CPU advisories with no fixed release. `server/web-tools.js` rejects HTML deeper than 256 levels or wider than 100,000 tags before parsing. Review this guard when you change the reader path.

### Production headers

`server/index.js` and `nginx.conf` send the same Content-Security-Policy and core security headers. Every nginx location that sets its own `add_header` repeats the full six-header set because nginx does not inherit headers into those blocks. `scripts/harness/check-headers.mjs` fails the build on drift. The CSP does not allow `unsafe-inline` or `unsafe-eval` in scripts, and `npm run check:app` fails if code adds inline handlers or `eval`.

### API boundaries

- `/api` responses default to `Cache-Control: no-store`. Unknown `/api` routes return JSON 404 and malformed JSON returns 400, so errors never fall through to HTML.
- State-changing API calls reject `Sec-Fetch-Site: cross-site` and unknown `Origin` values.
- Access logs include a request ID, method, path, status and time only. Query strings, cookies and bodies are never logged.
- Node static serving and nginx block `server/`, `scripts/`, `docs/`, dot-folders, tests, tooling and project Markdown.

## Security resources

- Threat model: [docs/PRIVACY_THREAT_MODEL.md](docs/PRIVACY_THREAT_MODEL.md)
- Runbook: [docs/RUNBOOK.md](docs/RUNBOOK.md)
- OWASP Top 10 for LLM Applications: <https://owasp.org/www-project-top-10-for-large-language-model-applications/>
