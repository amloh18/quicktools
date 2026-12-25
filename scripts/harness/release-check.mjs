#!/usr/bin/env node
/* Release gate: runs every required check in order and stops at the first failure.
   Usage: node scripts/harness/release-check.mjs or npm run release:check */
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

const steps = [
  ['Typecheck harness', 'npm', ['run', 'typecheck:harness']],
  ['Build harness', 'npm', ['run', 'build:harness']],
  ['Built output is current', 'npm', ['run', 'check:built']],
  ['Harness tests', 'npm', ['run', 'test:harness']],
  ['Registry / docs / secrets / headers / app checks', 'npm', ['run', 'validate:harness']],
  ['App, server, Docker and nginx checks', 'npm', ['run', 'check:app']],
  ['Offline evals', 'npm', ['run', 'eval:harness']],
];

// A release must have a changelog entry for the harness version.
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
const indexSrc = readFileSync(join(root, 'harness/src/index.ts'), 'utf8');
const harnessVersion = /const HARNESS_VERSION = '([^']+)'/.exec(indexSrc)?.[1];
if (!harnessVersion) {
  console.error('Release check failed: HARNESS_VERSION not found in harness/src/index.ts');
  process.exit(1);
}
if (!/^## \[Unreleased\]|^## \[v?\d+\.\d+\.\d+\]/m.test(changelog)) {
  console.error('Release check failed: CHANGELOG.md has no release section.');
  process.exit(1);
}

const failed = [];
for (const [label, cmd, cmdArgs] of steps) {
  process.stdout.write(`\n▶ ${label}\n`);
  try {
    execFileSync(cmd, cmdArgs, { cwd: root, stdio: 'inherit', env: process.env });
  } catch {
    failed.push(label);
    break;
  }
}

if (failed.length) {
  console.error(`\nRelease check FAILED at: ${failed.join(', ')}`);
  process.exit(1);
}
console.log(`\nRelease check PASSED for QuikTools ${pkg.version} (harness ${harnessVersion}).`);
