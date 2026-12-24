# Quiktools Document & Presentation Engine — Implementation Progress

Last updated: 2026-12-24

## Architecture found

- Browser app: `app.js`, `local-ai.js`, `index.html`, `local-ai.css`.
- TypeScript harness built by `harness/build.mjs` into `harness/dist/harness.js` (browser) and `harness/dist/harness.test.mjs` (Node tests).
- Existing domain router and Zod tool registry: `harness/src/tools/domains.ts`, `tools/adapter.ts`, `tools/registry.ts`, `tools/types.ts`, `agent/loop.ts`.
- Existing right sidebar chrome for document and sheet studios: `.rd-panel`, `.ds-panel`, `.ss-panel`, `.ds-tabs`, `.ds-body`, `.btn mini`, `.ss-note`, `ui/sheet-sidebar.ts`.
- Existing local-first guest/account persistence pattern: `artifacts/sheet-session.ts`.
- Existing document blueprint renderer (`artifacts/document-engine.ts`) stays untouched. The new engine lives separately under `harness/src/docgen/`.

## Phases

| Phase | Status | Notes |
| --- | --- | --- |
| 0. Audit and technical proof | Done | Audited modules above. Local-only measurement, pagination, slide solving, PDF/DOCX/PPTX proof covered by deterministic tests. |
| 1. Shared core | Done | Versioned DocumentIR/DeckIR, engine ID allocator, immutable command bus, revision checks, idempotency, undo/redo, snapshots, whole-node/field/zone locks, manual overrides + reset, theme presets with WCAG sRGB luminance, migration, guest/account persistence. |
| 2. Document engine | Done | A4/Letter/Legal, portrait/landscape, margins, 1–2 columns, headings with keep-with-next, paragraphs with widow/orphan control, bullets, numbers, atomic quotes, dividers, callouts, tables split at row boundaries with repeated headers, image slots, charts, diagrams, canonical page tree, bounded TOC convergence, HTML preview and print-ready pages. |
| 3. Slide engine | Done | 1280×720 16:9 canvas (4:3 supported), 10 archetypes, strict semantic zone schemas, text wrapping/variations/font reduction within readability floors (title ≥ 24 pt, body ≥ 18 pt), overflow diagnostics, speaker notes separate, quality linter warnings only, HTML/SVG preview and print-ready deck. |
| 4. Visual primitives | Done | Charts (bar/line/pie/donut/area) validation + deterministic geometry/SVG; 7 diagram types; icon alias resolver with neutral fallback; smart table contract; aspect-locked media slots, crop math, placeholders and scrim contrast. |
| 5. AI orchestration | Done (deterministic layer) | Exact 14 tool names (4 shared, 5 document, 5 slide), mode gating in router/loop, forgiving middleware before strict Zod validation, atomic batch application, `SUCCESS/WARNING/REJECTED` receipts, max-two-repair helper/gate, deterministic prompt→outline→IR pipeline and non-destructive overflow rescue. Real LLM runs not executed in this environment. |
| 6. Export hardening and tests | Partially done | Direct OOXML DOCX and PPTX compilers, local PDF compiler with print fallback for non-Latin text, DOCX/PPTX/PDF integrity tests, 52-prompt deterministic benchmark. Browser visual QA, cross-browser checks and real local-model benchmark runs remain. |
| UI integration | Done, not browser-verified | Minimal sidebar renderer using existing chrome and `data-dg-*` hooks. Added a sidebar branch and event delegation in `local-ai.js`. No global theme or CSS variable changes. |

## Data schemas

- `DocumentIR`: `schemaVersion`, `documentId`, `revision`, metadata, page setup (preset, orientation, margins, columns), `themeId`, density, TOC flag, header/footer text, ordered sections, normalized maps for sections/blocks/assets.
- `DeckIR`: `schemaVersion`, `deckId`, `revision`, metadata, slide size, `themeId`, density, ordered slides, normalized slides/assets maps.
- Slides contain semantic zones (`contentType`, `content`, optional `locked`, `manualOverride`, geometry override) and `speakerNotes`.
- Blocks: heading, paragraph, bullets, numbers, quote, divider, callout, table, image, chart, diagram.
- Assets: metadata with optional data URL for local use.

## Tool contracts

Shared: `set_theme`, `get_outline_summary`, `inspect_layout`, `request_media_slot`.

Document: `doc_create_outline`, `doc_append_blocks`, `doc_add_table`, `doc_add_visual`, `doc_patch_block`.

Slides: `slide_create_outline`, `slide_create`, `slide_patch_zone`, `slide_split`, `slide_add_visual`.

All tools return a receipt shape with `status`, `revision`, `createdIds`, `updatedIds`, `issues`. Rejected operations do not modify state.

## Rendering, pagination and exports

- Preview/PDF consume the same page tree (documents) or solved slide layout (decks).
- PDF is compiled locally. Latin-1 text produces real PDF bytes; text outside Latin-1 reports `needsPrintFallback: true` with a print-ready HTML route so glyphs are not silently corrupted.
- DOCX uses native OOXML headings, paragraphs, lists, tables, repeated table headers, `cantSplit` rows, `keepNext`, images when data is available. Charts export as native tables with a warning; missing images produce labeled placeholders with warnings.
- PPTX uses native text/shapes, supported native charts with embedded workbook, speaker notes, notes master, and EMU conversion from the 1280×720 canvas.
- Exports report warnings/failures rather than dropping content silently.

## Tests and checks run

- `npm run typecheck:harness` — passed.
- `npm run build:harness` — passed (`harness.js` + 5 workers).
- `npm run test:harness` — **113 passed, 0 failed** (88 existing + 25 new in `harness/test/phase8.test.mjs`).
- `node --check local-ai.js` — passed.
- Deterministic benchmark (`runBenchmark({ includeExports: true })`):
  - 52 prompts, 758 commands, 0 rejected commands, first-try schema success 100%.
  - Unresolved overflow prompts: 0; export failures: 0; parity mismatches: 0; protected content violations: 0.
  - 40 prompts used the expected non-Latin PDF print fallback.
  - 0 tokens because no LLM is used in this benchmark.

## Known limitations and remaining work

- Real local-model benchmark runs (per model) were not run; the prompt set and metrics are ready for a runner.
- Browser visual QA was not done for the new sidebar. Existing chrome classes are reused, but layout/interaction should be checked in the browser.
- Local PDF compiler is Latin-1 only; non-Latin output uses browser print HTML.
- DOCX charts are exported as editable native tables, not native Word charts.
- PPTX/DOCX can reflow in other office apps; pixel-perfect reproduction is not claimed.
- Preview uses the deterministic estimate measurer in Node tests; browser measurement uses Canvas 2D after font readiness.
- No commits were made.
