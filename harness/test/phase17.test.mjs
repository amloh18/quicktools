import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const require = createRequire(import.meta.url);
const webTools = require('../../server/web-tools.js');

test('app, server, Docker and nginx static checks pass', () => {
  const out = execFileSync(process.execPath, ['scripts/harness/check-app.mjs'], { cwd: root, encoding: 'utf8' });
  assert.match(out, /App checks OK/);
});

test('nginx locations that set headers repeat the full security header set', () => {
  const nginx = readFileSync(join(root, 'nginx.conf'), 'utf8');
  const required = ['X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy', 'Content-Security-Policy', 'Strict-Transport-Security'];
  const blocks = [...nginx.matchAll(/location[^{]*\{([^}]*)\}/g)].map((m) => m[1]).filter((body) => /add_header\s+/i.test(body));
  assert.ok(blocks.length >= 4, 'expected asset, API and llms locations with headers');
  for (const body of blocks) {
    for (const header of required) {
      assert.ok(new RegExp(`add_header\\s+${header}\\s+"`, 'i').test(body), `location with add_header is missing ${header}`);
    }
  }
  assert.match(nginx, /server_tokens\s+off;/);
});

test('HTML shell has skip link, noscript fallback and local resilience script', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  assert.match(html, /class="skip-link" href="#app"/);
  assert.match(html, /<main id="app"/);
  assert.match(html, /<noscript>/);
  assert.match(html, /\/js\/core\/resilience\.js\?v=/);
  assert.ok(html.indexOf('/js/core/resilience.js') < html.indexOf('/js/core/seo-routes.js'));
  assert.ok(!/\son[a-z]+\s*=/i.test(html), 'no inline event handlers in index.html');
});

test('unused packages are not declared as production dependencies', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  for (const name of ['exceljs', 'papaparse', 'hyperformula']) {
    assert.equal(pkg.dependencies[name], undefined, `${name} is loaded from vendor/ and must not be an npm dependency`);
  }
  assert.ok(pkg.scripts['check:app']);
});

test('deeply nested untrusted HTML is rejected before the DOM parser', () => {
  const deep = '<div>'.repeat(400) + '<p>deep text inside</p>' + '</div>'.repeat(400);
  assert.equal(webTools.isUnsafeHtml(deep), true);
  const normal = '<!doctype html><html><head><title>Local AI notes</title></head><body><article><h1>Heading</h1><p>This paragraph has enough words for a reader view to keep it.</p></article></body></html>';
  assert.equal(webTools.isUnsafeHtml(normal), false);

  const result = webTools.extractArticle(deep, 'https://example.com/page');
  assert.ok(result.text.includes('deep text inside'));
  assert.ok(result.text.length < deep.length);
  assert.ok(!result.text.includes('<div'));
  assert.equal(webTools.htmlToMarkdown(deep).includes('<div'), false);
  assert.deepEqual(webTools.parseDuckDuckGoHtml(deep), []);

  const ok = webTools.extractArticle(normal, 'https://example.com/page');
  assert.equal(ok.title, 'Local AI notes');
  assert.ok(ok.markdown.includes('Heading'));
  assert.ok(ok.markdown.includes('enough words'));

  const huge = '<p>x</p>'.repeat(70000);
  assert.equal(webTools.isUnsafeHtml(huge), true);
});
