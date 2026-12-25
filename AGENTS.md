# AGENTS.md — instructions for coding agents

This repository is the QuikTools web app and its in-browser AI harness. Read this file before you change code.

## What this project is

- A static browser app (`index.html`, `js/`, `css/`) plus a small Node API (`server/`).
- `harness/` is TypeScript that builds into committed bundles in `harness/dist/` (`harness.js`, worker scripts, and `harness.test.mjs` for Node tests).
- Local AI runs in dedicated Web Workers (WebLLM on WebGPU, Transformers.js / ONNX Runtime Web on WebGPU or WASM). All user data stays on the device.

## Non-negotiable rules

1. **No uploads, no telemetry.** Never send chats, files, workspace data, or diagnostics to a server. Diagnostics and metrics are local and contain no identifiers.
2. **Rebuild after TypeScript changes.** Run `npm run build:harness`; `harness/dist` is committed and CI checks it.
3. **Run the checks before you finish:**
   ```bash
   npm run typecheck:harness && npm run build:harness && npm run test:harness && npm run validate:harness && npm run check:app && npm run eval:harness
   ```
   Or `npm run release:check`.
4. **Never commit secrets or personal paths.** `.env` is local only. `.env.example` has placeholders.
5. **Keep the privacy modes honest.** `air-gapped` blocks and hides every external-network tool. `local-first` asks for confirmation. Do not weaken `tools/permissions.ts` or the air-gapped checks in the loop.
6. **Tool schemas are strict.** Zod schemas reject unknown keys. If you add a tool, follow [docs/TOOL_AUTHORING.md](docs/TOOL_AUTHORING.md) and run the registry validator.
7. **Prompt rules go into skills.** Add or change a skill in `harness/src/agent/skills.ts`, not an always-on system prompt block.
8. **Do not move the mouse or control the user's desktop.** For UI changes, say what you verified and what you did not view.

## Where to look

| Task | Start here |
| --- | --- |
| Agent behavior, tool calling, budgets | `harness/src/agent/loop.ts` |
| System prompt and skills | `harness/src/agent/system-prompt.ts`, `harness/src/agent/skills.ts` |
| Slash commands and session memory | `harness/src/agent/commands.ts`, `harness/src/storage/memory.ts` |
| Add or fix a tool | `harness/src/tools/`, [docs/TOOL_AUTHORING.md](docs/TOOL_AUTHORING.md) |
| Tool hooks and audit fields | `harness/src/tools/hooks.ts` |
| Domain routing and tool ranking | `harness/src/tools/domains.ts` |
| Model scheduler and cache | `harness/src/models/scheduler.ts`, `harness/src/models/storage-health.ts` |
| Context budget and attachments | `harness/src/context/` |
| Storage and migrations | `harness/src/storage/schema.ts`, `harness/src/storage/user-data-store.ts` |
| Diagnostics and metrics | `harness/src/diagnostics/` |
| Local AI chat UI | `js/tools/local-ai.js` |
| Node API, headers, auth | `server/index.js`, `server/web-tools.js`, `nginx.conf` |
| Evals and tests | `harness/evals/golden.json`, `harness/test/` |

## Checks that must pass

| Command | What it proves |
| --- | --- |
| `npm run typecheck:harness` | TypeScript types for harness and workers |
| `npm run build:harness` | Browser bundles and test bundle build |
| `npm run check:built` | Committed `harness/dist` matches a fresh build |
| `npm run test:harness` | Unit and contract tests (`node --test`) |
| `npm run validate:harness` | Registry, docs, secrets, headers, app checks |
| `npm run check:app` | App shell, source hygiene, Node server, Docker and nginx checks |
| `npm run eval:harness` | Golden routing and tool-choice evals |
| `npm run doc:commands` | Regenerate [COMMANDS-QUICK-REF.md](COMMANDS-QUICK-REF.md) after tool changes |

## Production practices

- **App shell**: `index.html` has a skip link, `<noscript>` notice and loads `js/core/resilience.js` first. Errors stay local (`sessionStorage` reference only); no telemetry.
- **No inline scripts or `eval`**: the CSP forbids them. Use external JS files and event listeners. `npm run check:app` fails on violations.
- **API logs and errors**: structured JSON logs carry an `X-Request-Id`, method, path (never the query string, cookies or body), status and time. Unknown `/api` routes return JSON 404; bad JSON returns 400.
- **Headers in nginx**: nginx does not inherit `add_header` into a location that sets its own. Repeat all six security headers in every such location; `check-headers` enforces this.
- **Containers**: `Dockerfile` runs as `node` with a `HEALTHCHECK` on `/api/health`; compose uses `init: true`, a stop grace period and log rotation.
- **Dependencies**: browser libraries load from `harness/vendor/`, not npm. Do not add server dependencies for them. Run `npm audit --omit=dev` when you change dependencies.
- **Untrusted HTML**: `server/web-tools.js` rejects pathologically nested or wide HTML before parsing (`isUnsafeHtml`). Keep that guard when you touch the fetch/reader path.

## Architecture and runbooks

- [docs/HARNESS_ARCHITECTURE.md](docs/HARNESS_ARCHITECTURE.md)
- [docs/PRIVACY_THREAT_MODEL.md](docs/PRIVACY_THREAT_MODEL.md)
- [docs/SKILLS.md](docs/SKILLS.md)
- [docs/EVALUATION.md](docs/EVALUATION.md)
- [docs/RUNBOOK.md](docs/RUNBOOK.md)
- [docs/TOOL_AUTHORING.md](docs/TOOL_AUTHORING.md)
- [harness/test/README.md](harness/test/README.md)
