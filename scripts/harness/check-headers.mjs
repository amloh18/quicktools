#!/usr/bin/env node
/* Validator: nginx.conf and server/index.js send the same Content-Security-Policy
   and the same core security headers. Fails on drift. */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const serverSrc = readFileSync(join(root, 'server/index.js'), 'utf8');
const nginxSrc = readFileSync(join(root, 'nginx.conf'), 'utf8');

const errors = [];

function normalizeCsp(value) {
  return value.split(';').map((part) => part.trim().replace(/\s+/g, ' ')).filter(Boolean).join('; ');
}

function serverCsp() {
  const block = /const CSP = \[([\s\S]*?)\]\.join\('; '\);/.exec(serverSrc);
  if (!block) return null;
  const parts = [...block[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  return parts.length ? normalizeCsp(parts.join('; ')) : null;
}

function nginxCsp() {
  const m = /add_header\s+Content-Security-Policy\s+"([^"]+)"\s+always;/i.exec(nginxSrc);
  return m ? normalizeCsp(m[1]) : null;
}

const sCsp = serverCsp();
const nCsp = nginxCsp();
if (!sCsp) errors.push('server/index.js: could not find the CSP array');
if (!nCsp) errors.push('nginx.conf: missing Content-Security-Policy add_header');
if (sCsp && nCsp && sCsp !== nCsp) {
  errors.push('Content-Security-Policy differs between server/index.js and nginx.conf');
  // Show the first differing directive only (keeps output readable).
  const a = sCsp.split('; ').map((x) => x.trim());
  const b = nCsp.split('; ').map((x) => x.trim());
  const onlyA = a.filter((x) => !b.includes(x));
  const onlyB = b.filter((x) => !a.includes(x));
  if (onlyA.length) errors.push(`  only in server: ${onlyA.slice(0, 4).join(' | ')}`);
  if (onlyB.length) errors.push(`  only in nginx: ${onlyB.slice(0, 4).join(' | ')}`);
}

const csp = sCsp || '';
if (csp) {
  if (/script-src[^;]*'unsafe-eval'/.test(csp)) errors.push("CSP script-src must not allow 'unsafe-eval' (use 'wasm-unsafe-eval' only)");
  if (/script-src[^;]*'unsafe-inline'/.test(csp)) errors.push("CSP script-src must not allow 'unsafe-inline'");
  if (!/object-src 'none'/.test(csp)) errors.push("CSP must set object-src 'none'");
  if (!/frame-ancestors 'none'/.test(csp)) errors.push("CSP must set frame-ancestors 'none'");
  if (!/base-uri 'self'/.test(csp)) errors.push("CSP must set base-uri 'self'");
}

const SERVER_HEADERS = ['X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy', 'Content-Security-Policy', 'Strict-Transport-Security'];
const NGINX_HEADERS = ['X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy', 'Content-Security-Policy', 'Strict-Transport-Security'];
for (const header of SERVER_HEADERS) {
  if (!serverSrc.includes(`res.setHeader('${header}'`)) errors.push(`server/index.js: missing response header ${header}`);
}
for (const header of NGINX_HEADERS) {
  const re = new RegExp(`add_header\\s+${header.replace('-', '\\-')}\\s+"`, 'i');
  if (!re.test(nginxSrc)) errors.push(`nginx.conf: missing add_header ${header}`);
}

// nginx does not inherit server-level add_header directives into a location
// that sets its own add_header. Every such location must repeat all six.
for (const match of nginxSrc.matchAll(/location[^{]*\{([^}]*)\}/g)) {
  const body = match[1];
  if (!/add_header\s+/i.test(body)) continue;
  const label = match[0].split('{')[0].trim().replace(/\s+/g, ' ');
  for (const header of NGINX_HEADERS) {
    const re = new RegExp(`add_header\\s+${header.replace('-', '\\-')}\\s+"`, 'i');
    if (!re.test(body)) errors.push(`nginx.conf: "${label}" sets add_header but omits ${header} (nginx does not inherit it)`);
  }
}

if (errors.length) {
  for (const e of errors) console.error(`error ${e}`);
  console.error(`\nHeader check failed: ${errors.length} problem(s).`);
  process.exit(1);
}
console.log('Header check OK: CSP matches in server and nginx; 6 security headers present in both.');
