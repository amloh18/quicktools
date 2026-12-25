# Contributing to QuikTools

Thanks for helping. These steps keep the local harness and the web app safe to change.

## Setup

```bash
npm ci
npm run build:harness
npm run test:harness
```

Node.js 20 or newer is required. No other runtime is needed.

## Required checks before a commit

```bash
npm run typecheck:harness   # TypeScript types (app + workers)
npm run build:harness       # rebuild harness/dist (committed output)
npm run test:harness        # node --test harness/test/*.test.mjs
npm run validate:harness    # registry, docs, secrets, headers, app checks
npm run check:app           # app shell, source hygiene, server, Docker, nginx
npm run eval:harness        # offline routing and tool-choice evals
```

Or run all of them in order:

```bash
npm run release:check
```

CI runs the same checks. `check:built` fails when `harness/src` changed without a matching `harness/dist` rebuild.

## Where things live

| Area | Path |
| --- | --- |
| Agent loop, skills, slash commands | `harness/src/agent/` |
| Tool definitions and registry | `harness/src/tools/` |
| Models, scheduler, cache, storage health | `harness/src/models/` |
| Context builder, attachments and BM25 | `harness/src/context/` |
| User data stores, prefs, session memory, schema | `harness/src/storage/` |
| Diagnostics (doctor, metrics) | `harness/src/diagnostics/` |
| Chat UI | `js/tools/local-ai.js` |
| Node API and auth | `server/` |
| Validators, evals, release gate | `scripts/harness/` |
| Golden eval cases | `harness/evals/golden.json` |
| Tests | `harness/test/` |

## Rules

- **Privacy is a contract.** Do not add remote logging, analytics, or uploads of chat text, files, or workspace records. Diagnostics stay local and hold no identifiers.
- **Rebuild the dist folder.** `harness/dist` is committed. Run `npm run build:harness` and include the result.
- **Add tests for behavior changes.** Put them in the phase file that matches the area, or add a new `phaseN.test.mjs`. See [harness/test/README.md](harness/test/README.md).
- **Tool changes must pass the registry validator.** Add new tools to a `DOMAIN_TOOLS` list, give them a strict Zod schema, a clear permission level, and unique aliases. See [docs/TOOL_AUTHORING.md](docs/TOOL_AUTHORING.md).
- **Prompt rules belong in skills.** Do not add new always-on prompt blocks. Add a skill in `harness/src/agent/skills.ts` and validate it.
- **Keep file sizes reasonable.** New logic should go in a focused module, not into the agent loop or scheduler.
- **Docs.** If behavior, commands, or tool names change, update the matching doc and run `npm run doc:commands` when tools change.
- **Never commit secrets or personal paths.** Use `.env` locally; `.env.example` holds placeholders.

## Pull requests

1. Keep one problem per pull request.
2. Explain what changed and why. Include the checks you ran.
3. If the change affects the UI, say what you viewed in a browser and on which screen size. If you could not check it, say so.
4. Security issues go through [SECURITY.md](SECURITY.md), not a public pull request.

## Code style

TypeScript and modern JavaScript, ES modules in scripts, no new runtime dependencies without a clear reason. Formatting hints are in `.prettierrc`. Markdown rules are in `.markdownlint.json`.
