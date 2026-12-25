#!/usr/bin/env node
/* Validator: required governance and architecture docs exist, internal links resolve,
   and generated docs match their source (COMMANDS-QUICK-REF.md). */
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const errors = [];

const REQUIRED = [
  'README.md',
  'SECURITY.md',
  'CONTRIBUTING.md',
  'CODE_OF_CONDUCT.md',
  'CHANGELOG.md',
  'AGENTS.md',
  'COMMANDS-QUICK-REF.md',
  'docs/HARNESS_ARCHITECTURE.md',
  'docs/TOOL_AUTHORING.md',
  'docs/EVALUATION.md',
  'docs/PRIVACY_THREAT_MODEL.md',
  'docs/SKILLS.md',
  'docs/RUNBOOK.md',
  'harness/test/README.md',
  '.github/workflows/ci.yml',
];

for (const file of REQUIRED) {
  if (!existsSync(join(root, file))) errors.push(`missing required file: ${file}`);
}

const MD_FILES = REQUIRED.filter((f) => f.endsWith('.md') && existsSync(join(root, f)));
for (const file of MD_FILES) {
  const text = readFileSync(join(root, file), 'utf8');
  const base = dirname(join(root, file));
  for (const m of text.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const href = m[1];
    if (!href || /^(https?:|mailto:|tel:|#)/i.test(href)) continue;
    if (href.startsWith('data:')) continue;
    const clean = href.split('#')[0].split('?')[0];
    if (!clean) continue;
    const target = clean.startsWith('/') ? join(root, clean.slice(1)) : resolve(base, clean);
    if (!existsSync(target)) errors.push(`${file}: broken local link "${href}"`);
  }
}

// Generated commands document must match the registry.
try {
  execFileSync(process.execPath, [join(root, 'scripts/harness/gen-commands-doc.mjs'), '--check'], { cwd: root, stdio: 'pipe' });
} catch (err) {
  errors.push(`COMMANDS-QUICK-REF.md is out of date: ${String(err.stderr || err.message || '').trim()}`);
}

if (errors.length) {
  for (const e of errors) console.error(`error ${e}`);
  console.error(`\nDocs validation failed: ${errors.length} problem(s).`);
  process.exit(1);
}
console.log(`Docs OK: ${REQUIRED.length} required files present, local links resolve, generated docs match.`);
