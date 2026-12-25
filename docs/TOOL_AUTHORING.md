# Tool Authoring Guide

Every capability the chat can call is a `ToolDef` in `harness/src/tools/`. The registry validates arguments with Zod, applies hooks and permissions, and records an audit entry. This guide shows how to add a tool without breaking those guarantees.

## 1. Pick the file and domain

| Area | File | Domain id |
| --- | --- | --- |
| Workspace, invoices, docs | `core-tools.ts` | `workspace`, `docs` |
| PDF operations | `pdf-tools.ts` | `pdf_files` |
| Text utilities | `text-tools.ts` | `text_tools` |
| Writing and prompts | `writing-tools.ts` | `writing` |
| Image Studio | `image-workflows.ts` | `image_studio` |
| Image generation | `imggen-tools.ts` | `image_gen` |
| Web search and read | `web-tools.ts` | `web` |
| Spreadsheets | `spreadsheet-tools.ts` | `sheets` |
| Structured docs and decks | `docgen-tools.ts` | `docgen`, `slides` |
| Document intents | `intent-tools.ts` | `docs` |

Add the tool name to the matching list in `DOMAIN_TOOLS` in `harness/src/tools/domains.ts`. The registry validator fails when a tool is missing from every domain list.

## 2. Define the contract

```ts
import type { ToolDef, ToolResult } from './types';
import { myToolSchema, type MyToolArgs } from './schemas';

export const MY_TOOLS: ToolDef[] = [
  {
    name: 'myarea.do_thing',
    description: 'One clear sentence that says what the tool does and when to use it (12–420 characters).',
    permission: 'write_local',        // read | write_local | destructive | external_network
    executionLocation: 'browser',      // browser | hosted
    domains: ['workspace'],
    aliases: ['do thing', 'thing action'], // unique, lowercase, no duplicates across tools
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'The text to process.' },
      },
      required: ['text'],
      additionalProperties: false,
    },
    // Strict Zod schema in schemas.ts. Reject unknown keys.
    zod: myToolSchema,
    // Optional forgiving normalizer for safe synonyms (runs before Zod).
    normalizeArgs: (raw) => raw,
    execute: async (args: MyToolArgs, ctx): Promise<ToolResult> => {
      // Check cancellation for long work:
      if (ctx.signal.aborted) return { ok: false, summary: 'Stopped.', error: 'stopped' };
      return { ok: true, summary: `Did the thing for ${args.text.length} characters.` };
    },
  },
];
```

Then register the array in `harness/src/index.ts` (registry list) and in `harness/src/test-exports.ts`.

### Field rules

- **`name`**: one lowercase segment, or `area.action`. Dots separate area and action.
- **`description`**: short, specific, action-first. It goes into the model schema and the `/commands` list.
- **`permission`**:
  - `read` — no changes to user data.
  - `write_local` — changes local session state or produces a new artifact.
  - `destructive` — removes or overwrites user data. Always asks for confirmation first.
  - `external_network` — sends a request off the device. Hidden and blocked in `air-gapped`, confirmed in `local-first`.
- **`parameters`**: JSON Schema for the model. Use exact enum values in the description so small models pick the right one.
- **`zod`**: strict Zod schema. Use `.strict()` or the project convention (see `schemas.ts`).
- **`aliases`**: lowercase words a user may type. Must be unique across the whole registry; the validator checks this.
- **`directResponse: true`** in the tool result ends the turn with `summary` as the final answer (used by writing tools). Use it only when the tool already produced the final text.
- **`needsInput`**: return a short question with options for one clean disambiguation step.
- **`needsConfirmation`**: for workflow-level confirmations (for example bulk actions over 10 rows).
- **`untrusted: true`** with `source`: mark results that contain text from files, web pages, OCR, or the model. The loop wraps them before they go back to the model.

## 3. Limits applied by hooks

| Profile | Timeout | Max argument bytes | Max summary chars |
| --- | --- | --- | --- |
| `minimal` | 120 s | 200000 | 12000 |
| `standard` | 60 s | 64000 | 8000 |
| `strict` | 30 s | 16000 | 4000 |

All profiles block the keys `__proto__`, `constructor`, and `prototype` in arguments. The pre-tool hook also blocks `external_network` tools in `air-gapped` mode. Tools receive an abort signal that fires on timeout or user stop; long-running loops should check `ctx.signal.aborted`.

## 4. Add tests and evals

- Unit test the pure helpers and argument validators in the matching `harness/test/phaseN.test.mjs`.
- Add at least one case to `harness/evals/golden.json` with the expected domains, `topTool` (if the request should rank it first), a tool name, and valid sample arguments.
- Run:
  ```bash
  npm run build:harness && npm run test:harness && npm run validate:harness && npm run eval:harness && npm run doc:commands
  ```

## 5. Checklist

- [ ] Strict Zod schema and JSON schema agree on field names and enums.
- [ ] Tool added to `DOMAIN_TOOLS` and registered in `index.ts` and `test-exports.ts`.
- [ ] Permissions and confirmation flow are correct for the risk level.
- [ ] Long work checks `ctx.signal` and returns a clear error.
- [ ] Untrusted output sets `untrusted: true` and a `source`.
- [ ] Tests, golden eval case, and command doc updated.
- [ ] `npm run validate:harness` and `npm run eval:harness` pass.
