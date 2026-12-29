#!/usr/bin/env node
/* Static production-readiness checks for the browser app, Node API, Docker and deploy config.
   Zero dependencies; safe to run in CI. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const errors = [];
const notes = [];
let checks = 0;
const check = (ok, message) => { checks += 1; if (!ok) errors.push(message); };
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const html = read('index.html');

/* ---------------- index.html shell ---------------- */
check(/<html lang="[a-z]{2}/i.test(html), 'index.html: missing <html lang>');
for (const [name, pattern] of [
  ['viewport', /<meta name="viewport" content="width=device-width, initial-scale=1/],
  ['description', /<meta name="description" content="[^"]{50,}/],
  ['canonical', /<link rel="canonical" href="https:\/\/howbowdat\.com\//],
  ['og:title', /<meta property="og:title"/],
  ['twitter:card', /<meta name="twitter:card" content="summary_large_image"/],
  ['theme-color', /<meta name="theme-color"/],
  ['robots', /<meta name="robots" content="index/],
]) check(pattern.test(html), `index.html: missing or weak ${name} meta`);

check(/class="skip-link" href="#app"/.test(html), 'index.html: missing skip-to-content link');
check(/<h2>Frequently asked questions<\/h2>/.test(html), 'index.html: missing FAQ section');
check(/<footer class="site-footer"/.test(html), 'index.html: missing site footer');
check(/adsbygoogle\.js\?client=ca-pub-/.test(html), 'index.html: missing static AdSense loader script');
check(/href="\/privacy"/.test(html), 'index.html: missing privacy policy link');
check(/<main id="app"/.test(html), 'index.html: missing <main id="app"> landmark');
check(/<noscript>/.test(html), 'index.html: missing <noscript> fallback message');
check(/id="toast"[^>]*role="status"[^>]*aria-live="polite"|id="toast"[^>]*aria-live="polite"/.test(html), 'index.html: toast is missing aria-live');
check(/\/js\/core\/resilience\.js/.test(html), 'index.html: resilience.js is not loaded');
check(html.indexOf('/js/core/resilience.js') < html.indexOf('/js/core/seo-routes.js'), 'index.html: resilience.js must load before app scripts');

/* No inline handlers or inline scripts (CSP blocks them). JSON-LD is data, not script. */
const inlineHandlers = html.match(/\son[a-z]+\s*=/gi) || [];
check(inlineHandlers.length === 0, `index.html: inline event handlers break CSP: ${inlineHandlers.slice(0, 3).join(', ')}`);
const scriptTags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
for (const [, attrs, body] of scriptTags) {
  if (/type="application\/ld\+json"/i.test(attrs)) {
    try { JSON.parse(body); } catch { errors.push('index.html: JSON-LD block is not valid JSON'); checks += 1; }
    continue;
  }
  check(/\bsrc="/.test(attrs), 'index.html: inline <script> block found (CSP blocks inline scripts)');
  check(/\b(defer|async)\b/.test(attrs), `index.html: script without defer/async: ${attrs.slice(0, 80)}`);
}
check(!/javascript:/i.test(html), 'index.html: javascript: URL found');

/* Local asset references must exist and CSS/JS must be cache-busted with ?v=. */
const localRefs = [...html.matchAll(/\b(?:src|href)="(\/[^"#]*?)"/g)].map((m) => m[1]);
for (const ref of localRefs) {
  if (!/\.(?:css|js|png|jpe?g|webp|svg|ico|woff2?|ttf|json|webmanifest)(?:\?|$)/i.test(ref)) continue;
  const clean = ref.split('?')[0];
  check(existsSync(join(root, clean.slice(1))), `index.html: referenced asset does not exist: ${clean}`);
  if (/\.(?:css|js)$/i.test(clean)) {
    check(/\?v=/.test(ref), `index.html: asset URL has no cache-busting ?v=: ${clean}`);
  }
}

/* Every css/js file is referenced (workers are loaded dynamically). */
const referenced = new Set(localRefs.map((r) => r.split('?')[0].slice(1)));
const workerAllow = new Set(['js/tools/ai-worker.js']);
const visible = (f) => !f.startsWith('.');
const cssFiles = readdirSync(join(root, 'css')).filter((f) => f.endsWith('.css') && visible(f)).map((f) => `css/${f}`);
check(cssFiles.every((f) => referenced.has(f)), `css files not loaded by index.html: ${cssFiles.filter((f) => !referenced.has(f)).join(', ')}`);
const jsFiles = ['js/core', 'js/tools'].flatMap((dir) => readdirSync(join(root, dir)).filter((f) => f.endsWith('.js') && visible(f)).map((f) => `${dir}/${f}`));
const unusedJs = jsFiles.filter((f) => !referenced.has(f) && !workerAllow.has(f));
check(unusedJs.length === 0, `js files not loaded by index.html: ${unusedJs.join(', ')}`);

/* ---------------- JavaScript source hygiene ---------------- */
const sourceFiles = [];
function walk(dir) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'vendor' || entry.name.startsWith('.')) continue;
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walk(rel);
    else if (/\.(?:js|mjs|ts)$/.test(entry.name)) sourceFiles.push(rel);
  }
}
for (const dir of ['js', 'server', 'harness/src']) walk(dir);
// CLI scripts print to the terminal on purpose; request-handling code must not.
const CONSOLE_CLI = new Set(['server/migrate.js', 'server/prune.js', 'server/sitemap.js']);
for (const file of sourceFiles) {
  const src = readFileSync(join(root, file), 'utf8');
  check(!/(^|[^A-Za-z0-9_])eval\s*\(/.test(src) && !/new Function\s*\(/.test(src), `${file}: uses eval or new Function (CSP blocks it)`);
  if (!CONSOLE_CLI.has(file)) check(!/\bconsole\.log\s*\(/.test(src), `${file}: uses console.log (use the structured logger or remove)`);
  check(!/\b(TODO|FIXME|HACK)\b/.test(src), `${file}: contains TODO/FIXME/HACK`);
}
notes.push(`${sourceFiles.length} source files scanned for eval, console.log and TODO markers`);

/* ---------------- cloud client resilience ---------------- */
const cloud = read('js/core/cloud.js');
check(/AbortController/.test(cloud) && /timeout/.test(cloud), 'js/core/cloud.js: API requests need an AbortController timeout');

/* ---------------- Node server hardening ---------------- */
const server = read('server/index.js');
check(/app\.get\('\/api\/health'/.test(server), 'server/index.js: missing /api/health route');
check(!/rpdId|rpId: RP_ID/.test(server.match(/app\.get\('\/api\/health'[\s\S]*?\n\}\);/)?.[0] || ''), 'server/index.js: /api/health should not expose RP_ID');
check(/X-Request-Id/.test(server) && /requestId/.test(server), 'server/index.js: missing request IDs for logs');
check(/entity\.parse\.failed/.test(server), 'server/index.js: error handler must turn malformed JSON into 400');
check(/app\.use\('\/api',\s*\(req, res\)\s*=>/.test(server), 'server/index.js: missing JSON 404 for unknown /api routes');
check(/sec-fetch-site/.test(server), 'server/index.js: sameOrigin should reject sec-fetch-site: cross-site');
check(/keepAliveTimeout/.test(server) && /headersTimeout/.test(server), 'server/index.js: set keepAliveTimeout and headersTimeout');
check(/unhandledRejection/.test(server) && /uncaughtException/.test(server), 'server/index.js: add process-level error handlers');
const blocked = /const blocked = \/(.+)\/;/.exec(server);
check(Boolean(blocked), 'server/index.js: static blocked-path guard not found');
if (blocked) {
  for (const part of ['server', 'scripts', 'harness\\/(?:src|test|vendor|evals', 'node_modules']) {
    check(blocked[1].includes(part), `server/index.js: static guard should block ${part.replace(/\\\\/g, '')}`);
  }
}
check(/Cache-Control', 'no-store'/.test(server), 'server/index.js: /api responses must default to Cache-Control: no-store');

/* ---------------- Docker ---------------- */
const dockerfile = read('Dockerfile');
check(/^FROM node:\d+/m.test(dockerfile), 'Dockerfile: pin a Node base image');
check(/USER node/.test(dockerfile), 'Dockerfile: run as a non-root user');
check(/HEALTHCHECK/.test(dockerfile), 'Dockerfile: missing HEALTHCHECK');
check(/STOPSIGNAL SIGTERM/.test(dockerfile), 'Dockerfile: missing STOPSIGNAL SIGTERM');
check(/NODE_ENV=production/.test(dockerfile), 'Dockerfile: set NODE_ENV=production');
const ignore = read('.dockerignore');
check(/^\.env$/m.test(ignore) && /node_modules/.test(ignore), '.dockerignore: must exclude .env and node_modules');
const compose = read('docker-compose.yml');
check(/healthcheck:/.test(compose), 'docker-compose.yml: missing healthcheck');
check(/init:\s*true/.test(compose), 'docker-compose.yml: app should run with init: true for signal handling');
check(/stop_grace_period/.test(compose), 'docker-compose.yml: set stop_grace_period');
check(/logging:/.test(compose), 'docker-compose.yml: set log rotation');
check(/NODE_ENV:\s*"?production"?/.test(compose), 'docker-compose.yml: set NODE_ENV=production');

/* ---------------- nginx hardening ---------------- */
const nginx = read('nginx.conf');
check(/server_tokens\s+off;/.test(nginx), 'nginx.conf: hide the nginx version (server_tokens off)');
check(/gzip_vary\s+on;/.test(nginx), 'nginx.conf: add gzip_vary on');
check(/X-Request-Id/.test(nginx), 'nginx.conf: forward X-Request-Id to Node');
check(/proxy_connect_timeout/.test(nginx) && /proxy_send_timeout/.test(nginx), 'nginx.conf: set proxy connect/send timeouts');
for (const part of ['scripts', 'evals']) {
  check(new RegExp(`^\\s*location[^\\n]*\\(.*${part}`, 'm').test(nginx), `nginx.conf: block /${part} from static serving`);
}

/* ---------------- editor and dependency automation ---------------- */
check(existsSync(join(root, '.editorconfig')), '.editorconfig is missing');
check(existsSync(join(root, '.github/dependabot.yml')), '.github/dependabot.yml is missing');

if (errors.length) {
  for (const e of errors) console.error(`error ${e}`);
  console.error(`\nApp checks failed: ${errors.length} problem(s).`);
  process.exit(1);
}
for (const note of notes) console.log(`note  ${note}`);
console.log(`App checks OK: ${checks} checks passed (app shell, source hygiene, server, Docker, nginx, tooling).`);
