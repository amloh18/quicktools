# Evaluation

The harness has two kinds of checks:

1. **Unit and contract tests** in `harness/test/` (`npm run test:harness`). They prove the code does what it says under known inputs.
2. **Offline evals** in `harness/evals/golden.json` (`npm run eval:harness`). They measure whether routing and tool ranking still send real user requests to the right tools.

## Running evals

```bash
npm run build:harness
npm run eval:harness
node scripts/harness/eval-harness.mjs --json
```

The eval needs no model and no network. It runs against `harness/dist/harness.test.mjs`.

Thresholds (defaults):

| Metric | Threshold | Meaning |
| --- | --- | --- |
| route | 0.95 | Expected domains are in the top routed domains |
| topTool | 0.95 | Expected tool is ranked first for the message (when `topTool` is set) |
| toolInjected | 1.0 | Expected tool is present in the injected schema list |
| argsValid | 1.0 | Sample arguments pass the tool's Zod schema |
| airGapped | 1.0 | External tools are hidden in air-gapped mode |

Override with `--min-route=0.9 --min-top=0.9`. The eval exits 1 below a threshold, so it can gate a release and CI.

## Case format

```json
{
  "id": "paraphrase-formal",
  "text": "Paraphrase this in a formal tone: The update makes the app faster.",
  "expectedDomains": ["writing"],
  "topTool": "writing.paraphrase",
  "tool": "writing.paraphrase",
  "args": { "mode": "formal" },
  "airGappedHidden": "web.search"
}
```

- `expectedDomains` — every listed domain must appear in the routed domains.
- `topTool` — the message should rank this tool first after domain routing and relevance ranking.
- `tool` — this tool must be in the injected tool list (and exist in the registry).
- `args` — sample arguments must pass the strict Zod schema.
- `airGappedHidden` — the named tool must be absent from routing, schemas and available names in air-gapped mode.

## Adding cases

Add cases whenever you:

- change a routing pattern or weight in `tools/domains.ts`;
- add or rename a tool or alias;
- change `toolRelevance`;
- fix a routing bug (for example a request that went to docgen instead of writing).

Use real user phrasing, not keyword lists. Keep each case independent. The current set covers writing tools and the Prompt Generator, PDF operations, Image Studio, image generation, invoicing, spreadsheets, text tools, structured documents, slide decks, and web gating.

## Real-model checks

Golden evals are deterministic. When you change a prompt, a skill, or the schema format, also run a manual check with a real local model in the Local AI chat for a few representative requests: one writing request, one spreadsheet request, one document request, one citation, and one request that should answer without a tool. Record what you saw.

Do not add network calls or API keys to evals. The harness is local-first.

## Related validators

`npm run validate:harness` runs:

- `validate-registry.mjs` — tool metadata, domains, aliases, hooks, skills;
- `validate-docs.mjs` — required docs, local links, generated command doc;
- `check-secrets.mjs` — secrets and personal paths;
- `check-headers.mjs` — CSP and security headers match in Node and nginx.

`npm run check:built` confirms `harness/dist` matches a fresh build. `npm run release:check` runs every check in order.
