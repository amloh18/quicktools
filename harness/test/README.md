# Harness test coverage map

Tests run with Node's built-in runner against `harness/dist/harness.test.mjs`:

```bash
npm run build:harness
npm run test:harness
node --test harness/test/phase2.test.mjs   # one file
```

## Files by area

| File | Area | What it covers |
| --- | --- | --- |
| `phase1.test.mjs` | Context, storage, manifests | Token budgets, BM25, untrusted wrapping, protected facts, guest vs signed-in stores, prefs boundary, legacy manifests, error codes |
| `phase2.test.mjs` | Agent core | Loose JSON parsing, tool-call adapters, strict Zod schemas, permission gate, air-gapped hiding, fast path, domain router, registry discover, ZIP, CSV, escaping |
| `phase3.test.mjs` | Plugins and workflows | Composite workflow behavior and registration |
| `phase4.test.mjs` | Workspace and docs | Document blueprints, patches, placeholders, export validation |
| `phase5.test.mjs` | Compatibility and web tools | Browser and model compatibility, web helper logic |
| `phase6.test.mjs` | Documents and sheets | Spreadsheet model, formulas, undo, mascot state |
| `phase7.test.mjs` | Generation engines | Layout solvers, charts, diagrams, exporters |
| `phase8.test.mjs` | Docgen | Outline, blocks, slides, patches, receipts |
| `phase9.test.mjs` | Models and tools | Cache verification, registry metadata, adapter execution |
| `phase10.test.mjs` | Spreadsheets | Sheet session, imports, formulas, exports |
| `phase11.test.mjs` | Docgen flows | Orchestrator, materialization, overflow rescue |
| `phase12.test.mjs` | Model lifecycle | First download vs cached reload, quota failure, storage health, eviction reconciliation |
| `phase13.test.mjs` | Hooks, skills, memory, diagnostics | Tool hooks and caps, skill selection, slash commands, session memory, schema migration, doctor report, metrics, loop budgets |
| `phase14.test.mjs` | Security | Untrusted input fixtures, prompt-injection wrapping, attachment manifest escaping, header consistency, air-gapped no-network guarantee, audit redaction |
| `phase15.test.mjs` | Scheduler contracts | Worker crash recovery to fallback, generation timeout, stop and abort, error codes |
| `phase16.test.mjs` | Evals | Golden routing/tool ranking in-process and the eval script thresholds |
| `phase17.test.mjs` | App and server hardening | Static app checks, nginx header inheritance, HTML shell accessibility, dependency hygiene, untrusted-HTML parser guard |

## Rules for new tests

- Test behavior, not implementation details.
- Security tests must assert the failure is blocked, not just that an error message exists.
- Add routing or tool-choice cases to `harness/evals/golden.json` as well when the change affects routing.
- Keep tests offline. Do not call the network or real model downloads.
- Use a fake model runtime and fake scheduler for agent loops, as in `phase13.test.mjs`.

Related docs: [EVALUATION.md](../../docs/EVALUATION.md), [TOOL_AUTHORING.md](../../docs/TOOL_AUTHORING.md), [HARNESS_ARCHITECTURE.md](../../docs/HARNESS_ARCHITECTURE.md).
