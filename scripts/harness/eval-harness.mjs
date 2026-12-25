#!/usr/bin/env node
/* Offline eval harness: measures routing, tool ranking, schema validation and
   air-gapped gating against harness/evals/golden.json. Deterministic; no model needed.
   Usage: node scripts/harness/eval-harness.mjs [--json] [--min-route=0.95] [--min-top=0.95] */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as H from '../../harness/dist/harness.test.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const asJson = args.includes('--json');
const threshold = (name, fallback) => {
  const found = args.find((a) => a.startsWith(`--${name}=`));
  const value = found ? Number(found.split('=')[1]) : fallback;
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : fallback;
};
const MIN_ROUTE = threshold('min-route', 0.95);
const MIN_TOP = threshold('min-top', 0.95);
const minCases = Math.max(1, Number(process.env.QT_EVAL_MIN_CASES || 20) || 20);

const cases = JSON.parse(readFileSync(join(root, 'harness/evals/golden.json'), 'utf8'));
const all = [H.CORE_TOOLS, H.PDF_EXTRA_TOOLS, H.FILE_TOOLS, H.TEXT_TOOLS, H.WRITING_TOOLS, H.IMAGE_TOOLS, H.WEB_TOOLS, H.IMAGEGEN_TOOLS, H.SHEET_TOOLS, H.DOCGEN_TOOLS, H.INTENT_TOOLS].flat();
const registry = new H.ToolRegistry(all);
const available = registry.availableNames('local-first');
const availableAir = registry.availableNames('air-gapped');

const results = [];
for (const c of cases) {
  const route = H.routeDomains(c.text, [], 'local-first');
  const domainsOk = !c.expectedDomains || c.expectedDomains.every((d) => route.domains.includes(d));
  const names = H.toolsForDomains(route.domains, 'local-first', available, (name) => H.toolRelevance(registry.get(name), c.text));
  let topOk = true;
  let topActual = null;
  if (c.topTool) {
    topActual = names[0] || null;
    topOk = names[0] === c.topTool;
  }
  let toolOk = true;
  if (c.tool) {
    toolOk = registry.has(c.tool) && names.includes(c.tool);
  }
  let argsOk = true;
  if (c.tool && c.args) {
    const tool = registry.get(c.tool);
    const v = H.validateToolArgs(tool.zod, c.args, tool.normalizeArgs);
    argsOk = v.ok;
  }
  let airOk = true;
  if (c.airGappedHidden) {
    const airRoute = H.routeDomains(c.text, [], 'air-gapped');
    const airNames = H.toolsForDomains(airRoute.domains, 'air-gapped', availableAir, (name) => H.toolRelevance(registry.get(name), c.text));
    airOk = !airNames.includes(c.airGappedHidden) && !availableAir.has(c.airGappedHidden);
  }
  results.push({ id: c.id, text: c.text, route: route.domains, domainsOk, topActual, topOk, toolOk, argsOk, airOk, ok: domainsOk && topOk && toolOk && argsOk && airOk });
}

const total = results.length;
const rate = (pred) => (total ? results.filter(pred).length / total : 0);
const metrics = {
  cases: total,
  route: rate((r) => r.domainsOk),
  topTool: rate((r) => r.topOk),
  toolInjected: rate((r) => r.toolOk),
  argsValid: rate((r) => r.argsOk),
  airGapped: rate((r) => r.airOk),
};

const failures = results.filter((r) => !r.ok);
const report = { generatedAt: new Date().toISOString(), metrics, thresholds: { route: MIN_ROUTE, topTool: MIN_TOP }, failures };

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  for (const f of failures) {
    console.log(`FAIL ${f.id}: domains=${f.domainsOk} topTool=${f.topOk}${f.topActual ? ` (got ${f.topActual})` : ''} tool=${f.toolOk} args=${f.argsOk} air=${f.airOk}`);
  }
  console.log(`Evals: ${total} cases · route ${(metrics.route * 100).toFixed(1)}% · top tool ${(metrics.topTool * 100).toFixed(1)}% · injected ${(metrics.toolInjected * 100).toFixed(1)}% · args ${(metrics.argsValid * 100).toFixed(1)}% · air-gapped ${(metrics.airGapped * 100).toFixed(1)}%`);
}

if (total < Math.max(1, minCases)) {
  console.error(`Eval failed: expected at least ${minCases} golden cases, found ${total}.`);
  process.exit(1);
}
if (metrics.route < MIN_ROUTE || metrics.topTool < MIN_TOP || metrics.toolInjected < 1 || metrics.argsValid < 1 || metrics.airGapped < 1) {
  console.error(`Eval thresholds not met: route >= ${MIN_ROUTE}, topTool >= ${MIN_TOP}, toolInjected = 1, argsValid = 1, airGapped = 1.`);
  process.exit(1);
}
