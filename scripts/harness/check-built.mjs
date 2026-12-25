#!/usr/bin/env node
/* Validator: committed harness/dist output matches a fresh build of harness/src.
   Catches the case where TypeScript changed but the browser bundle was not rebuilt. */
import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const dist = join(root, 'harness/dist');

function hashDir() {
  const out = {};
  for (const name of readdirSync(dist).sort()) {
    if (!/\.(js|mjs)$/.test(name)) continue;
    out[name] = createHash('sha256').update(readFileSync(join(dist, name))).digest('hex');
  }
  return out;
}

const before = hashDir();
execFileSync(process.execPath, [join(root, 'harness/build.mjs')], { cwd: root, stdio: 'pipe' });
const after = hashDir();

const changed = [];
for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
  if (before[name] !== after[name]) changed.push(name);
}
if (changed.length) {
  console.error(`Built check failed: harness/dist was out of date and changed after rebuild: ${changed.join(', ')}`);
  console.error('Run "npm run build:harness" and commit the result.');
  process.exit(1);
}
console.log(`Built check OK: ${Object.keys(after).length} dist files match a fresh build.`);
