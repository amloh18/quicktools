# Harness Architecture

The harness is the in-browser system that turns a user message into a safe, local result. It has three tiers and a set of cross-cutting guards.

## Three tiers

```text
User message
   │
   ├─ Slash command?  (/commands, /tools, /save, /sessions, /resume, /forget, /memory) ──► deterministic reply, 0 model tokens
   │
   ├─ Tier 1: Fast path (matchFastPath) ───────────────────────────────► direct route or tool, 0 model tokens
   │
   ├─ Tier 2: Composite workflows (invoice, bulk docs, image batch) ────► one model call to fill fields, deterministic steps
   │
   └─ Tier 3: Domain router
        ├─ Live web grounding (only if privacy mode allows and Web pill is not off)
        ├─ routeDomains() → 1–2 domains → ranked tool schemas (max 10) + tools.discover
        ├─ Skills loaded on demand from domains + message keywords (max 3, max 900 tokens)
        ├─ Projected context: system prompt + schemas + workspace manifest + session memory
        │                    + rolling summary/protected facts + BM25 attachment excerpts + recent turns
        └─ Model reasoning turns (max 4, tool calls per turn max 3, self-corrections max 1)
             └─ <tool_call> or native function tools → Zod validation → hooks → permission gate
                → timed execution → post-tool cap → audit entry → tool result back to model
```

Loop code: `harness/src/agent/loop.ts`. The loop also enforces whole-turn limits: wall time (`maxWallMs`, default 180 s), estimated tokens (`maxTotalTokens`, default 12000), and tool calls (`maxToolCalls`, default 10). When a limit is hit it stops with a plain message.

## Tool layer

- `tools/registry.ts`: Zod-validated registry, metadata, `specsFor`, keyword `discover`, and `executeRequest`.
- `tools/domains.ts`: domain list, labels, routing patterns, `toolRelevance`, and `toolsForDomains` (round-robin across two domains, ranked by relevance).
- `tools/hooks.ts`: pre-tool checks, hard timeout, post-tool summary cap, audit entry builder, redaction, argument hashing. Profiles `minimal | standard | strict` set the limits. The active profile comes from `prefs` key `hookProfile` through `runtime.getHookProfile()`.
- `tools/permissions.ts`: privacy mode gate (`air-gapped`, `local-first`, `connected`).
- `tools/writing-tools.ts`: the writing tools and the Prompt Generator, each running the local chat model with a focused instruction set and returning a direct response.
- `tools/adapter.ts`: loose JSON parser, native tool-call adapter, strict argument validation, schema-to-prompt text.

## Prompt and skills

`agent/system-prompt.ts` builds the system prompt: base role, tool rules, selected skills, security rules, style. Rules that used to be fixed blocks now live in `agent/skills.ts`. Only skills that match the routed domains or message keywords are added.

## Context and memory

- `context/builder.ts`: token-budgeted context. Fixed sections are capped by share of the model context window: system prompt, tool schemas, workspace manifest, rolling summary and protected facts, resumed session memory, BM25 attachment excerpts, recent messages, final user turn and web grounding. Untrusted content is wrapped.
- `storage/memory.ts`: session memory stored in the user's own data store under one versioned settings key. Supports manual saves, resume, forget, and automatic pre-compaction snapshots after 24 history turns.
- `storage/schema.ts`: `{ schemaVersion, data }` envelope with migration from legacy payloads for settings, prefs cache, memory, and stored user blobs.

## Models and storage

- `models/manifest.ts`: model catalogue with tiers, runtime, integrity data, fallback id.
- `models/compatibility.ts`: browser, device, storage and RAM checks before a download.
- `models/scheduler.ts`: per-slot model lifecycle (checking → download or cache load → verify → initialize → ready → running → offloaded/failed), worker management, GPU lock, idle offload, recovery to the CPU-safe fallback model on OOM, device loss or worker crash (45 s cooldown), cache metadata, abort and stop.
- `models/storage-health.ts`: recovery actions and onboarding state.

## Diagnostics

- `diagnostics/doctor.ts`: checks browser support, origin, storage mode, quota, persistence, model catalogue, load diagnostics, tool registry, hook profile, and skills. Returns a report that users can copy for support.
- `diagnostics/metrics.ts`: local ring buffer of turn and tool timings, error counts, and fallbacks. No identifiers.
- `harness/src/index.ts` exposes `window.QuikHarness`: `diagnostics.doctor()`, `diagnostics.report()`, `diagnostics.metrics()`, `diagnostics.audit()`, `diagnostics.hooks()`, `diagnostics.setHookProfile()`, plus `chat.saveSession()`, `chat.sessions()`, `chat.resumeSession()`, and `chat.forgetSession()`.

## UI entry points

- `js/tools/local-ai.js`: the Local AI chat, setup flow, model switching, and sidebar.
- `harness/src/ui/`: activity and artifact rendering, confirm dialogs, storage modal, privacy pill, sidebars.
- The harness is loaded as `harness/dist/harness.js`; workers are `llm.worker.js`, `onnx.worker.js`, `vision.worker.js`, `imggen.worker.js`, `voice.worker.js`.

## Security layers at a glance

1. Input wrapping (`<untrusted_data>`) plus system rules that treat wrapped text as data.
2. Routed tool list + unknown tool rejection + strict Zod schemas.
3. Pre-tool hooks (size, unsafe keys, air-gapped) and the permission gate.
4. Timed execution with abort signals; post-tool output cap.
5. Audit log with redacted summary, argument hash, duration, profile, error code.
6. CSP and security headers in Node and nginx; SSRF-hardened web proxy with rate limits.

See [PRIVACY_THREAT_MODEL.md](PRIVACY_THREAT_MODEL.md) for the threat list.
