# Changelog

All notable changes to QuikTools and its harness are recorded here. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- **App-level checks** (`scripts/harness/check-app.mjs`, `npm run check:app`): checks the HTML shell and accessibility basics, asset references and cache-busting, source hygiene (no `eval`, inline scripts, `console.log` or TODO markers), Node server hardening, Docker health checks and nginx header inheritance. Added to CI and `npm run release:check`.
- **Boot resilience** (`js/core/resilience.js`): local-only error capture plus a readable fallback panel when the app shell fails to start. Added skip-to-content link and `<noscript>` notice.
- **Operations tooling**: `.editorconfig`, `.github/dependabot.yml`, Docker `HEALTHCHECK` and `STOPSIGNAL`, compose `init`, health check, stop grace period and log rotation, and an expanded runbook.
- **Tests**: `harness/test/phase17.test.mjs` covers app checks, nginx header inheritance, shell accessibility, dependency hygiene and the untrusted-HTML parser guard.

### Changed

- **Node API**: structured JSON logs with `X-Request-Id` (never query strings, cookies or bodies), `Cache-Control: no-store` for `/api`, JSON 404 for unknown API routes, 400 for malformed JSON, `sec-fetch-site: cross-site` rejection, request/header/keep-alive timeouts, production config warnings, and cleaner graceful shutdown.
- **nginx**: every location that sets headers now repeats the full security header set (nginx does not inherit them), hides the version (`server_tokens off`), forwards `X-Request-Id`, sets proxy timeouts, adds `gzip_vary` and blocks `scripts`, `harness/evals` and more tooling files.
- **Cloud client**: API calls abort after 20 s and report `timeout` separately from network errors.
- **Dependencies**: removed unused npm packages (`exceljs`, `papaparse`, `hyperformula` are loaded from `harness/vendor/`), cutting production audit findings from 6 to 3.
- **Web reading**: rejects pathologically nested or wide HTML before parsing (`isUnsafeHtml`) as mitigation for the remaining `linkedom`/`htmlparser2`/`domutils` advisories.

### Fixed

- Static serving blocks `scripts/`, `harness/evals/`, `.github/`, `.freebuff/` and project Markdown files in both Node and nginx.
- `/api/health` no longer exposes the WebAuthn RP ID.

## [1.1.0] — 2026-12-25

Production-readiness update for the in-browser harness.

### Added

- **Tool hooks** (`harness/src/tools/hooks.ts`): pre-tool checks (argument size cap, blocked prototype keys, air-gapped block), a hard per-tool timeout linked to the run signal, a post-tool output cap, and a redacted audit entry with a stable argument hash and duration. Profiles: `minimal`, `standard`, `strict`, stored in prefs as `hookProfile`.
- **Skills registry** (`harness/src/agent/skills.ts`): 8 on-demand skills (documents and slides, spreadsheets, writing tools, citations, prompt writing, PDF and scans, image tools, privacy and safety) replace always-on prompt blocks. Selection uses routed domains and message keywords, capped at 3 skills and 900 tokens.
- **Session memory** (`harness/src/storage/memory.ts`): `/save [title]`, `/sessions`, `/resume <n|title>`, `/forget`, and `/memory off`; resumed memory is added to the model context as pinned context, not instructions. Automatic pre-compaction snapshots after 24 history turns.
- **Slash commands** (`harness/src/agent/commands.ts`): `/commands` and `/tools <word>` list or search the live tool catalogue. Generated reference: [COMMANDS-QUICK-REF.md](COMMANDS-QUICK-REF.md).
- **Diagnostics doctor** (`harness/src/diagnostics/doctor.ts`): `QuikHarness.diagnostics.doctor()` and `.report()` check browser support, origin, storage mode and space, persistence grant, model catalogue, model slots, tool registry, hook profile, and skills, then return a copy-pasteable report.
- **Local metrics** (`harness/src/diagnostics/metrics.ts`): ring buffer of turn and tool timings, error counts, and fallbacks. No identifiers, no network.
- **Storage schema versioning** (`harness/src/storage/schema.ts`): versioned envelopes with migration for settings, prefs cache, memory, and stored user blobs. Old plain payloads still load.
- **Run budgets**: whole-turn wall-clock limit (`maxWallMs`, default 180 s), token budget (`maxTotalTokens`, default 12000), and a tool-call cap (`maxToolCalls`, default 10), with clear stop messages.
- **Offline eval harness** (`scripts/harness/eval-harness.mjs`, `harness/evals/golden.json`): routing, top-tool ranking, schema argument validation, and air-gapped gating across 28 golden prompts.
- **Validators** (`scripts/harness/`): registry consistency, docs and link integrity, secret and personal-path scan, header consistency, built-output currency, command doc drift, and a release gate (`npm run release:check`).
- **CI** (`.github/workflows/ci.yml`): typecheck, build, built-output check, JavaScript syntax check, tests, validators, and evals; actions pinned to commit SHAs.
- **Documentation and governance**: [SECURITY.md](SECURITY.md), [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), [AGENTS.md](AGENTS.md), and the docs in [docs/](docs/).
- **Writing tools in chat** (earlier in this cycle): `writing.*` tools and `writing.prompt` run from Local AI chat through harness tool calling.

### Changed

- `toolsForDomains` shares the 10 tool slots across two routed domains and ranks each domain's tools by message relevance.
- Docgen no longer overrides a higher-scoring writing request ("Make a citation for this article").
- Attachment names in the context manifest strip `<`, `>`, and quotes.
- Fast-path help lists the new commands.

### Security

- `nginx.conf` now sends the same Content-Security-Policy as `server/index.js`, plus `Strict-Transport-Security`.
- Audit entries store a short argument hash instead of raw argument text, and redact secrets and e-mail addresses.
- Prompt-injection regression fixtures added for untrusted data handling.

### Fixed

- Guest and signed-in prefs cache read legacy payloads and migrate to the versioned envelope.
- Stored user blobs missing `schemaVersion` migrate instead of losing shape.

## [1.0.0] — 2026-12-19

Initial public baseline: document templates, PDF/image/CSV utilities, Local AI chat with WebLLM and ONNX Runtime Web, tool registry, workspace and privacy modes.
