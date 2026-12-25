import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as H from '../dist/harness.test.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');

function runScript(script, args = []) {
  return execFileSync(process.execPath, [join('scripts/harness', script), ...args], { cwd: root, encoding: 'utf8' });
}

test('golden eval set is well formed and references real tools', () => {
  const cases = JSON.parse(readFileSync(join(root, 'harness/evals/golden.json'), 'utf8'));
  assert.ok(Array.isArray(cases));
  assert.ok(cases.length >= 20, 'at least 20 golden cases');
  const ids = new Set();
  const registry = new H.ToolRegistry([
    ...H.CORE_TOOLS, ...H.PDF_EXTRA_TOOLS, ...H.FILE_TOOLS, ...H.TEXT_TOOLS, ...H.WRITING_TOOLS,
    ...H.IMAGE_TOOLS, ...H.WEB_TOOLS, ...H.IMAGEGEN_TOOLS, ...H.SHEET_TOOLS, ...H.DOCGEN_TOOLS, ...H.INTENT_TOOLS,
  ].flat());
  for (const c of cases) {
    assert.ok(c.id && typeof c.id === 'string');
    assert.ok(!ids.has(c.id), `duplicate id ${c.id}`);
    ids.add(c.id);
    assert.ok(typeof c.text === 'string' && c.text.length > 3);
    if (c.topTool) assert.ok(registry.has(c.topTool), `${c.id} topTool ${c.topTool} must exist`);
    if (c.tool) assert.ok(registry.has(c.tool), `${c.id} tool ${c.tool} must exist`);
    if (c.airGappedHidden) assert.ok(registry.has(c.airGappedHidden), `${c.id} airGappedHidden ${c.airGappedHidden} must exist`);
  }
});

test('offline eval harness meets routing, tool ranking, schema and air-gap thresholds', () => {
  const out = runScript('eval-harness.mjs', ['--json']);
  const report = JSON.parse(out);
  assert.ok(report.metrics.cases >= 20);
  assert.equal(report.metrics.toolInjected, 1, `all golden tools must be injected: ${JSON.stringify(report.failures)}`);
  assert.equal(report.metrics.argsValid, 1, `all golden args must validate: ${JSON.stringify(report.failures)}`);
  assert.equal(report.metrics.airGapped, 1, `all air-gapped expectations must hold: ${JSON.stringify(report.failures)}`);
  assert.ok(report.metrics.route >= report.thresholds.route, `route ${report.metrics.route} < ${report.thresholds.route}`);
  assert.ok(report.metrics.topTool >= report.thresholds.topTool, `topTool ${report.metrics.topTool} < ${report.thresholds.topTool}`);
  assert.deepEqual(report.failures, []);
});

test('generated command reference matches the built harness', () => {
  const out = runScript('gen-commands-doc.mjs', ['--check']);
  assert.match(out, /in sync|OK|up to date/i);
});

test('registry, docs and built-output validators pass', () => {
  const registryOut = runScript('validate-registry.mjs');
  assert.match(registryOut, /OK|valid/i);
  const docsOut = runScript('validate-docs.mjs');
  assert.match(docsOut, /OK|valid/i);
  const builtOut = runScript('check-built.mjs');
  assert.match(builtOut, /OK|clean|up to date/i);
});

test('command partition covers every registered tool command', () => {
  const registry = new H.ToolRegistry([...H.CORE_TOOLS, ...H.WEB_TOOLS, ...H.WRITING_TOOLS, ...H.SHEET_TOOLS].flat());
  const commands = H.buildToolCommands(registry, 'local-first');
  assert.ok(commands.length >= 10);
  const names = new Set(commands.map((c) => c.command));
  assert.equal(names.size, commands.length, 'command names are unique');
  for (const c of commands) assert.ok(c.command.startsWith('/'), `${c.command} starts with /`);
  const help = H.formatCommandsHelp(registry, 'local-first');
  assert.ok(help.includes('/memory'));
  assert.ok(help.includes('/save'));
  assert.ok(help.includes('/tools'));
});
