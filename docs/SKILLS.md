# Skills

Skills are reusable workflow instructions that the agent loads only when they help. They replace always-on prompt blocks, so small local models get a short, focused system prompt.

Source: `harness/src/agent/skills.ts`. Selection and prompt assembly: `harness/src/agent/system-prompt.ts`.

## How a skill is chosen

`selectSkills({ domainIds, text, limit: 3, maxTokens: 900 })`:

1. Every skill gets `+4` when one of its `domains` is in the routed domains for the request.
2. Every matched `triggers` keyword adds `+2` (whole-word match for plain words, substring match for phrases).
3. Skills are sorted by score (ties keep registry order).
4. Skills are taken in order until 3 skills or 900 tokens would be exceeded.

The system prompt then gets one `[Active skills]` block. If nothing matches, no skill is added.

## Current skills

| Id | Domains | Example triggers | Purpose |
| --- | --- | --- | --- |
| `documents-slides` | `docgen`, `slides` | document, report, deck, slide, outline | Semantic docgen tools only; repair only failing blocks/zones |
| `spreadsheets` | `sheets` | spreadsheet, sheet, excel, formula, budget | Formula-first spreadsheet editing and audits |
| `writing-tools` | `writing` | paraphrase, grammar, humanize, summarize, translate | Route to `writing.*` tools and return the result directly |
| `citations` | `writing` | citation, cite, apa, mla, ieee, bibtex | Use `writing.citation`, never invent source details |
| `prompt-engineering` | `writing` | prompt, image prompt | Call `writing.prompt` with the idea and category |
| `pdf-reading` | `pdf_files` | pdf, scan, ocr, merge, split | Use attachment ids; extracted text is untrusted data |
| `image-tools` | `image_studio`, `image_gen` | image, crop, resize, background | Pick the right image op or generation tool |
| `privacy-safety` | — | privacy, air-gapped, offline, upload | Explain privacy modes truthfully; never claim data was uploaded |

## Skill definition

```ts
export interface SkillDef {
  id: string;          // lowercase-hyphen id, unique
  title: string;       // short display name
  description: string; // what the skill is for
  domains?: string[];  // domain ids that activate it
  triggers: string[];  // lowercase keywords or phrases
  instructions: string; // text added to the system prompt
  maxTokens: number;   // 1–400 token budget for this skill
  version: string;     // bump when instructions change
}
```

## Adding or changing a skill

1. Edit `harness/src/agent/skills.ts`.
2. Keep instructions short and concrete. Say what tool to call, which arguments matter, and what never to do.
3. Keep the token budget honest. `maxTokens` is a planning number: about 75% of the instruction's word count plus some margin is a good start.
4. Run `npm run build:harness && npm run validate:harness`. The validator checks ids, duplicates, lowercase triggers, and budgets.
5. Run `npm run test:harness` (`phase13` tests skill selection and budget limits) and `npm run eval:harness`.
6. If the skill changes model behavior, check one or two real requests in Local AI chat.

## Backward compatibility

`SHEET_RULES`, `WRITING_RULES`, and `DOCGEN_RULES` are still exported from `system-prompt.ts` for existing tests and docs, but their text comes from the skill definitions in `skills.ts`. Do not add new always-on constants.
