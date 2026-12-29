#!/usr/bin/env node
/* Validator: tool registry, domain routing table, aliases, hooks and skills stay consistent.
   Run after `npm run build:harness`. Fails with exit code 1 on any error. */
import * as H from '../../harness/dist/harness.test.mjs';

const errors = [];
const warnings = [];

const toolGroups = {
  CORE_TOOLS: H.CORE_TOOLS,
  PDF_EXTRA_TOOLS: H.PDF_EXTRA_TOOLS,
  FILE_TOOLS: H.FILE_TOOLS,
  TEXT_TOOLS: H.TEXT_TOOLS,
  WRITING_TOOLS: H.WRITING_TOOLS,
  IMAGE_TOOLS: H.IMAGE_TOOLS,
  WEB_TOOLS: H.WEB_TOOLS,
  IMAGEGEN_TOOLS: H.IMAGEGEN_TOOLS,
  SHEET_TOOLS: H.SHEET_TOOLS,
  DOCGEN_TOOLS: H.DOCGEN_TOOLS,
  INTENT_TOOLS: H.INTENT_TOOLS,
};

const all = [];
const seenNames = new Map();
const aliasOwner = new Map();
const PERMISSIONS = new Set(['read', 'write_local', 'destructive', 'external_network']);
const NAME_RE = /^[a-z][a-z0-9_]*(?:\.[a-z0-9_]+)?$/;

for (const [group, list] of Object.entries(toolGroups)) {
  if (!Array.isArray(list) || !list.length) {
    errors.push(`${group}: tool list is missing or empty`);
    continue;
  }
  for (const tool of list) {
    if (!tool || typeof tool !== 'object') { errors.push(`${group}: contains a non-object tool`); continue; }
    const name = String(tool.name || '');
    if (!name) { errors.push(`${group}: tool without a name`); continue; }
    if (seenNames.has(name)) errors.push(`duplicate tool name "${name}" in ${seenNames.get(name)} and ${group}`);
    seenNames.set(name, group);
    all.push(tool);

    if (name !== 'tools.discover' && !NAME_RE.test(name)) errors.push(`${name}: name must be lowercase with dots or underscores`);
    if (typeof tool.description !== 'string' || tool.description.trim().length < 12) errors.push(`${name}: description is too short`);
    if (typeof tool.description === 'string' && tool.description.length > 420) warnings.push(`${name}: description is longer than 420 characters`);
    if (!tool.parameters || typeof tool.parameters !== 'object' || tool.parameters.type !== 'object') errors.push(`${name}: parameters must be a JSON schema object`);
    if (!tool.zod) errors.push(`${name}: missing Zod schema`);
    if (typeof tool.execute !== 'function') errors.push(`${name}: missing execute function`);
    if (!PERMISSIONS.has(tool.permission)) errors.push(`${name}: unknown permission "${tool.permission}"`);
    if (!Array.isArray(tool.domains) || !tool.domains.length) errors.push(`${name}: at least one domain is required`);
    if (!tool.outputSchema && !tool.executionLocation) warnings.push(`${name}: no executionLocation or outputSchema metadata`);
    const shape = tool.zod && typeof tool.zod.shape === 'object' ? tool.zod.shape : null;
    if (shape && tool.parameters && tool.parameters.properties && typeof tool.parameters.properties === 'object') {
      const props = new Set(Object.keys(tool.parameters.properties));
      for (const key of Object.keys(shape)) {
        if (!props.has(key)) errors.push(`${name}: Zod field "${key}" is missing from the parameters schema`);
      }
      for (const key of props) {
        if (!(key in shape)) errors.push(`${name}: parameters property "${key}" is missing from the Zod schema`);
      }
      for (const key of tool.parameters.required || []) {
        if (!(key in shape)) errors.push(`${name}: required parameter "${key}" is missing from the Zod schema`);
      }
    }

    for (const alias of tool.aliases || []) {
      const key = String(alias).toLowerCase().trim();
      if (!key) { errors.push(`${name}: empty alias`); continue; }
      if (key.length < 2) errors.push(`${name}: alias "${alias}" is too short`);
      if (aliasOwner.has(key) && aliasOwner.get(key) !== name) errors.push(`alias "${alias}" is used by both "${aliasOwner.get(key)}" and "${name}"`);
      aliasOwner.set(key, name);
    }
  }
}

const registry = new H.ToolRegistry(all);
if (!registry.has('tools.discover')) errors.push('registry is missing the tools.discover meta-tool');

const routed = new Set();
const DOMAIN_IDS = Object.keys(H.DOMAIN_TOOLS);
for (const domain of DOMAIN_IDS) {
  if (!H.DOMAIN_LABELS[domain]) errors.push(`DOMAIN_LABELS is missing domain "${domain}"`);
  for (const name of H.DOMAIN_TOOLS[domain]) {
    routed.add(name);
    if (!registry.has(name)) errors.push(`DOMAIN_TOOLS.${domain} references missing tool "${name}"`);
  }
}
for (const domain of Object.keys(H.DOMAIN_LABELS)) {
  if (!H.DOMAIN_TOOLS[domain]) errors.push(`DOMAIN_LABELS.${domain} has no DOMAIN_TOOLS entry`);
}
for (const tool of all) {
  if (!routed.has(tool.name)) warnings.push(`tool "${tool.name}" is not listed in any DOMAIN_TOOLS domain (only reachable through tools.discover)`);
}
// tools.discover is a meta-tool appended to every routed tool list by the loop.

// Skills registry validation.
for (const problem of H.validateSkills(H.SKILLS)) errors.push(`skill: ${problem}`);
if (H.SKILLS.length < 4) errors.push('expected at least 4 skills in the registry');

// Hooks / privacy constants.
if (!Array.isArray(H.TOOL_HOOK_PROFILES) || H.TOOL_HOOK_PROFILES.join(',') !== 'minimal,standard,strict') {
  errors.push('TOOL_HOOK_PROFILES must be minimal, standard, strict');
}
for (const profile of H.TOOL_HOOK_PROFILES) {
  const limits = H.HOOK_LIMITS[profile];
  if (!limits || !(limits.timeoutMs > 0) || !(limits.maxArgsBytes > 0) || !(limits.maxSummaryChars > 0)) errors.push(`HOOK_LIMITS.${profile} is incomplete`);
}
if (!Array.isArray(H.PRIVACY_MODES) || H.PRIVACY_MODES.length !== 3) errors.push('PRIVACY_MODES must have 3 modes');

for (const w of warnings) console.log(`warn  ${w}`);
for (const e of errors) console.error(`error ${e}`);
if (errors.length) {
  console.error(`\nRegistry validation failed: ${errors.length} error(s), ${warnings.length} warning(s).`);
  process.exit(1);
}
console.log(`Registry OK: ${all.length} tools, ${DOMAIN_IDS.length} domains, ${H.SKILLS.length} skills, ${aliasOwner.size} aliases (${warnings.length} warning(s)).`);
