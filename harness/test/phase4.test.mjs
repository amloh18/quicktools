import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { WEB_TOOLS, ToolRegistry, CORE_TOOLS, IMAGE_TOOLS, webSearchSchema, webReadUrlSchema, checkPermission, isExternalToolHidden } from '../dist/harness.test.mjs';

const require = createRequire(import.meta.url);
const wt = require('../../server/web-tools.js');

test('SSRF: private, loopback, link-local, metadata and CGNAT addresses are blocked', () => {
  for (const ip of ['127.0.0.1', '127.8.9.10', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '192.0.2.5']) {
    assert.equal(wt.isPrivateIp(ip), true, `${ip} should be blocked`);
  }
  for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '172.32.0.1', '100.128.0.1', '2606:4700:4700::1111', '2001:4860:4860::8888']) {
    assert.equal(wt.isPrivateIp(ip), false, `${ip} should be allowed`);
  }
});

test('SSRF: IPv6 private, mapped, NAT64 and 6to4 addresses are blocked', () => {
  for (const ip of ['::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', 'ff02::1', '2001:db8::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:169.254.169.254', '64:ff9b::7f00:1', '2002:7f00:1::1', '2002:a9fe:a9fe::1', '2001::1']) {
    assert.equal(wt.isPrivateIp(ip), true, `${ip} should be blocked`);
  }
  assert.equal(wt.isPrivateIp('::ffff:8.8.8.8'), false);
  assert.equal(wt.isPrivateIp('64:ff9b::808:808'), false);
});

test('SSRF: URL validation limits scheme, port, credentials and host names', () => {
  const bad = [
    ['file:///etc/passwd', 'bad_scheme'],
    ['gopher://example.com/', 'bad_scheme'],
    ['javascript:alert(1)', 'bad_scheme'],
    ['https://example.com:8443/', 'bad_port'],
    ['http://example.com:22/', 'bad_port'],
    ['https://user:pass@example.com/', 'bad_url'],
    ['http://localhost/', 'blocked_host'],
    ['http://foo.localhost/', 'blocked_host'],
    ['http://printer.local/', 'blocked_host'],
    ['http://service.internal/', 'blocked_host'],
    ['http://metadata.google.internal/', 'blocked_host'],
    ['http://127.0.0.1/', 'blocked_host'],
    ['http://[::1]/', 'blocked_host'],
    ['http://169.254.169.254/latest/meta-data/', 'blocked_host'],
    ['http://intranet/', 'blocked_host'],
    ['not a url', 'bad_url'],
  ];
  for (const [url, code] of bad) {
    const res = wt.validateUrlSync(url);
    assert.equal(res.ok, false, `${url} should be rejected`);
    assert.equal(res.error, code, `${url} error code`);
  }
  for (const url of ['https://example.com/page?q=1', 'http://example.com:80/', 'https://example.com:443/a', 'http://8.8.8.8/']) {
    assert.equal(wt.validateUrlSync(url).ok, true, `${url} should be allowed`);
  }
});

test('SSRF: validateUrl rejects private IP literals and resolves DNS before fetch', async () => {
  await assert.rejects(() => wt.validateUrl('http://127.0.0.1/secret'), (err) => err.code === 'blocked_host');
  await assert.rejects(() => wt.validateUrl('http://[::1]/'), (err) => err.code === 'blocked_host');
  await assert.rejects(() => wt.validateUrl('http://localhost/'), (err) => err.code === 'blocked_host');
});

test('HTML → Markdown keeps structure and drops scripts', () => {
  const html = '<h1>Title &amp; More</h1><script>alert(1)</script><p>Hello <strong>bold</strong> and <a href="https://example.com/x">a link</a>.</p><ul><li>One</li><li>Two</li></ul><pre><code>const a = 1;</code></pre>';
  const md = wt.htmlToMarkdown(html);
  assert.match(md, /^# Title & More/m);
  assert.ok(!md.includes('alert(1)'));
  assert.match(md, /\*\*bold\*\*/);
  assert.match(md, /\[a link\]\(https:\/\/example\.com\/x\)/);
  assert.match(md, /- One/);
  assert.match(md, /```/);
  assert.ok(!md.includes('<script'));
});

test('extractArticle uses Readability and falls back to full body', () => {
  const para = 'This is a detailed paragraph about local AI tools and why browser based processing matters for privacy. '.repeat(12);
  const html = `<html><head><title>Local AI Guide</title></head><body><nav>Menu Home About</nav><article><h1>Local AI Guide</h1><p>${para}</p><p>${para}</p></article><footer>Footer links</footer></body></html>`;
  const art = wt.extractArticle(html, 'https://example.com/guide');
  assert.ok(art.title.includes('Local AI'));
  assert.ok(art.markdown.length > 100);
  assert.ok(!art.markdown.includes('Footer links'));
  assert.ok(art.text.length > 50);
  const small = wt.extractArticle('<html><body><p>tiny</p></body></html>', 'https://example.com/');
  assert.match(small.markdown, /tiny/);
});

test('DuckDuckGo HTML parser unwraps redirect links and limits results', () => {
  const rows = Array.from({ length: 8 }, (_, i) => `<div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=${encodeURIComponent(`https://example${i}.com/page`)}&amp;rut=abc">Result ${i}</a><a class="result__snippet">Snippet number ${i} &amp; more</a></div>`).join('');
  const html = `<html><body>${rows}<div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=${encodeURIComponent('http://127.0.0.1/internal')}">Private</a></div></body></html>`;
  const parsed = wt.parseDuckDuckGoHtml(html);
  assert.ok(parsed.length >= 8);
  assert.equal(wt.parseDuckDuckGoHtml(html)[0].url, 'https://example0.com/page');
  assert.equal(parsed[0].snippet, 'Snippet number 0 & more');
  const final = [];
  const seen = new Set();
  for (const raw of parsed) {
    if (!wt.validateUrlSync(raw.url).ok) continue;
    if (seen.has(raw.url)) continue;
    seen.add(raw.url);
    final.push(raw);
    if (final.length >= 5) break;
  }
  assert.equal(final.length, 5);
  assert.ok(final.every((r) => !r.url.includes('127.0.0.1')));
});

test('web tools are registered, external and hidden in Air-gapped', () => {
  const registry = new ToolRegistry([...CORE_TOOLS, ...IMAGE_TOOLS, ...WEB_TOOLS]);
  const tool = WEB_TOOLS.find((t) => t.name === 'web.search');
  assert.ok(tool);
  assert.equal(tool.permission, 'external_network');
  assert.equal(WEB_TOOLS.length, 2);
  assert.equal(registry.knownNames().has('web.read_url'), true);
  assert.equal(isExternalToolHidden(tool, 'air-gapped'), true);
  assert.equal(isExternalToolHidden(tool, 'local-first'), false);
  assert.equal(registry.specsFor(['web.search', 'web.read_url'], 'air-gapped').schemas.length, 0);
  assert.equal(registry.specsFor(['web.search', 'web.read_url'], 'local-first').schemas.length, 2);
  assert.equal(checkPermission('external_network', 'air-gapped').allowed, false);
  assert.ok(checkPermission('external_network', 'local-first').needsConfirm);
  assert.equal(checkPermission('external_network', 'connected').allowed, true);
  assert.equal(webSearchSchema.safeParse({ query: 'latest node release' }).success, true);
  assert.equal(webSearchSchema.safeParse({ query: 'x', extra: 1 }).success, false);
  assert.equal(webReadUrlSchema.safeParse({ url: 'https://example.com' }).success, true);
});

test('web tool definitions use strict schemas and mark nothing runnable without network', async () => {
  const tool = WEB_TOOLS.find((t) => t.name === 'web.search');
  const ctx = { privacyMode: 'air-gapped', signal: new AbortController().signal, attachments: [], runtime: {} };
  const res = await tool.execute({ query: 'test' }, ctx);
  assert.equal(res.ok, false);
  assert.match(res.summary, /Air-gapped/);
  const read = WEB_TOOLS.find((t) => t.name === 'web.read_url');
  const res2 = await read.execute({ url: 'https://example.com' }, ctx);
  assert.equal(res2.ok, false);
  const res3 = await read.execute({ url: 'ftp://example.com' }, { ...ctx, privacyMode: 'connected' });
  assert.equal(res3.ok, false);
  assert.match(res3.summary, /http and https/);
});
