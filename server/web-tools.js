/* ============================================================
   QuikTools web tools: /api/search and /api/fetch
   - SSRF-hardened fetch: http/https only, ports 80/443, DNS resolved and
     checked first (private, loopback, link-local, CGNAT, metadata blocked),
     redirects revalidated (max 3), 5 s timeout, 2 MB cap, HTML/text/json
     allowlist, no cookies or auth, pinned IP to stop DNS rebinding.
   - Search: SearXNG / Brave / Tavily when configured, DuckDuckGo HTML fallback.
     Returns the top 5 results as { title, url, snippet }.
   ============================================================ */
'use strict';

const dns = require('node:dns').promises;
const net = require('node:net');
const http = require('node:http');
const https = require('node:https');
const { parseHTML } = require('linkedom');
const { Readability } = require('@mozilla/readability');

const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 5000;
const MAX_REDIRECTS = 3;
const MAX_RESULTS = 5;
const USER_AGENT = 'QuiktoolsBot/1.0 (+https://thequiktools.com)';
const ALLOWED_TYPES = new Set(['text/html', 'application/xhtml+xml', 'text/plain', 'application/json', 'text/markdown']);

class WebToolError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'WebToolError';
    this.code = code;
    this.userMessage = message || 'The request could not be completed.';
  }
}

/* ----------------------------- IP classification ----------------------------- */

function ipv4ToInt(ip) {
  const parts = String(ip).split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = value * 256 + n;
  }
  return value >>> 0;
}

function inIpv4Cidr(value, cidr) {
  const [base, bitsRaw] = cidr.split('/');
  const baseInt = ipv4ToInt(base);
  const bits = Number(bitsRaw);
  if (baseInt === null || !Number.isFinite(bits) || bits < 0 || bits > 32) return false;
  if (bits === 0) return true;
  const mask = bits === 32 ? 0xffffffff : ((0xffffffff << (32 - bits)) >>> 0);
  return (value & mask) === (baseInt & mask);
}

const BLOCKED_IPV4 = [
  '0.0.0.0/8',        // "this" network
  '10.0.0.0/8',       // RFC1918 private
  '100.64.0.0/10',    // CGNAT
  '127.0.0.0/8',      // loopback
  '169.254.0.0/16',   // link-local + cloud metadata (169.254.169.254)
  '172.16.0.0/12',    // RFC1918 private
  '192.0.0.0/24',     // IETF protocol assignments
  '192.0.2.0/24',     // documentation
  '192.88.99.0/24',   // 6to4 relay
  '192.168.0.0/16',   // RFC1918 private
  '198.18.0.0/15',    // benchmarking
  '198.51.100.0/24',  // documentation
  '203.0.113.0/24',   // documentation
  '224.0.0.0/4',      // multicast
  '240.0.0.0/4',      // reserved
  '255.255.255.255/32',
];

function isPrivateIpv4(ip) {
  const value = ipv4ToInt(ip);
  if (value === null) return true;
  return BLOCKED_IPV4.some((cidr) => inIpv4Cidr(value, cidr));
}

function parseIpv6(ip) {
  let text = String(ip || '').toLowerCase().trim();
  if (text.startsWith('[') && text.endsWith(']')) text = text.slice(1, -1);
  const zone = text.indexOf('%');
  if (zone >= 0) text = text.slice(0, zone);
  if (!text.includes(':')) return null;
  // Dotted IPv4 tail (::ffff:127.0.0.1) → two hextets.
  let tail = [];
  const lastColon = text.lastIndexOf(':');
  const after = text.slice(lastColon + 1);
  if (after.includes('.')) {
    const v4 = ipv4ToInt(after);
    if (v4 === null) return null;
    tail = [(v4 >>> 16) & 0xffff, v4 & 0xffff];
    text = text.slice(0, lastColon + 1) + (text.endsWith('::' + after) ? '' : '0:0');
    // Simpler: rebuild by replacing the dotted part with placeholder hextets.
    text = String(ip || '').toLowerCase().trim().replace(/^\[|\]$/g, '');
    const z = text.indexOf('%');
    if (z >= 0) text = text.slice(0, z);
    const lc = text.lastIndexOf(':');
    text = text.slice(0, lc + 1) + tail.map((h) => h.toString(16)).join(':');
  }
  const doubleIndex = text.indexOf('::');
  let head;
  let rest;
  if (doubleIndex >= 0) {
    if (text.indexOf('::', doubleIndex + 2) >= 0) return null;
    head = text.slice(0, doubleIndex) ? text.slice(0, doubleIndex).split(':') : [];
    rest = text.slice(doubleIndex + 2) ? text.slice(doubleIndex + 2).split(':') : [];
    const missing = 8 - (head.length + rest.length);
    if (missing < 0) return null;
    const parts = [...head, ...Array(missing).fill('0'), ...rest];
    return parts.map((p) => (/^[0-9a-f]{1,4}$/.test(p) ? parseInt(p, 16) : NaN));
  }
  const parts = text.split(':');
  if (parts.length !== 8) return null;
  return parts.map((p) => (/^[0-9a-f]{1,4}$/.test(p) ? parseInt(p, 16) : NaN));
}

function embeddedIpv4(hi, lo) {
  return `${(hi >>> 8) & 255}.${hi & 255}.${(lo >>> 8) & 255}.${lo & 255}`;
}

function isPrivateIpv6(ip) {
  const h = parseIpv6(ip);
  if (!h || h.length !== 8 || h.some((v) => !Number.isFinite(v))) return true;
  // :: and ::1
  if (h.every((v, i) => (i === 7 ? v <= 1 : v === 0))) return true;
  // IPv4-mapped ::ffff:0:0/96
  if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0xffff) {
    return isPrivateIpv4(embeddedIpv4(h[6], h[7]));
  }
  // IPv4-translated ::ffff:0:0:0/96 (h[4] === 0xffff, h[5] === 0)
  if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0xffff && h[5] === 0) {
    return isPrivateIpv4(embeddedIpv4(h[6], h[7]));
  }
  // NAT64 64:ff9b::/96
  if (h[0] === 0x64 && h[1] === 0xff9b && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) {
    return isPrivateIpv4(embeddedIpv4(h[6], h[7]));
  }
  // 6to4 2002::/16
  if (h[0] === 0x2002) return isPrivateIpv4(embeddedIpv4(h[1], h[2]));
  // Teredo 2001:0000::/32
  if (h[0] === 0x2001 && h[1] === 0x0000) return true;
  // Documentation 2001:db8::/32
  if (h[0] === 0x2001 && h[1] === 0x0db8) return true;
  // Discard 100::/64
  if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) return true;
  // Unique local fc00::/7
  if ((h[0] & 0xfe00) === 0xfc00) return true;
  // Link local fe80::/10
  if ((h[0] & 0xffc0) === 0xfe80) return true;
  // Multicast ff00::/8
  if ((h[0] & 0xff00) === 0xff00) return true;
  // Only global unicast 2000::/3 is allowed.
  if (h[0] < 0x2000 || h[0] > 0x3fff) return true;
  return false;
}

/** Returns true when an IP address is private, loopback, reserved or otherwise not allowed. */
function isPrivateIp(ip) {
  const clean = String(ip || '').trim().replace(/^\[|\]$/g, '');
  const family = net.isIP(clean);
  if (family === 4) return isPrivateIpv4(clean);
  if (family === 6) return isPrivateIpv6(clean);
  return true;
}

/* ------------------------------- URL validation ------------------------------- */

function validateUrlSync(raw) {
  let url;
  try {
    url = new URL(String(raw || '').trim());
  } catch {
    return { ok: false, error: 'bad_url', message: 'That is not a valid web address.' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, error: 'bad_scheme', message: 'Only http and https web addresses are allowed.' };
  }
  if (url.username || url.password) {
    return { ok: false, error: 'bad_url', message: 'Web addresses with a user name or password are not allowed.' };
  }
  const port = url.port;
  if (port && port !== '80' && port !== '443') {
    return { ok: false, error: 'bad_port', message: 'Only ports 80 and 443 are allowed.' };
  }
  const hostname = String(url.hostname || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!hostname) return { ok: false, error: 'bad_url', message: 'The web address has no host name.' };
  const blockedNames = ['localhost', 'metadata', 'metadata.google.internal', 'instance-data'];
  if (blockedNames.includes(hostname) || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal') || hostname.endsWith('.home.arpa')) {
    return { ok: false, error: 'blocked_host', message: 'Local and private host names are not allowed.' };
  }
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) return { ok: false, error: 'blocked_host', message: 'Private, local and reserved IP addresses are not allowed.' };
  } else if (!hostname.includes('.')) {
    return { ok: false, error: 'blocked_host', message: 'Single-word host names are not allowed.' };
  }
  return { ok: true, url };
}

/** Validate a URL, then resolve DNS and check every returned address. Throws WebToolError. */
async function validateUrl(raw) {
  const info = validateUrlSync(raw);
  if (!info.ok) throw new WebToolError(info.error, info.message);
  const url = info.url;
  const host = String(url.hostname || '').replace(/^\[|\]$/g, '');
  const literal = net.isIP(host);
  if (literal) {
    if (isPrivateIp(host)) throw new WebToolError('blocked_host', 'Private, local and reserved IP addresses are not allowed.');
    return { url, address: host, family: literal };
  }
  let addrs;
  try {
    addrs = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new WebToolError('dns_failed', 'That website name could not be found.');
  }
  if (!addrs || !addrs.length) throw new WebToolError('dns_failed', 'That website name could not be found.');
  for (const a of addrs) {
    if (isPrivateIp(a.address)) throw new WebToolError('blocked_host', 'That website points to a private or reserved address.');
  }
  return { url, address: addrs[0].address, family: addrs[0].family };
}

/* --------------------------------- HTML tools --------------------------------- */

function decodeEntities(text) {
  return String(text || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try { return String.fromCodePoint(parseInt(hex, 16)); } catch { return ''; }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try { return String.fromCodePoint(Number(dec)); } catch { return ''; }
    });
}

function cleanInline(text) {
  return decodeEntities(text).replace(/\s+/g, ' ').trim();
}

const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'template', 'svg', 'canvas', 'iframe', 'form', 'button', 'select', 'textarea', 'head']);

/* Untrusted pages can be pathologically deep or wide. The DOM parser advisories
   in linkedom/htmlparser2/domutils are CPU issues, so reject such HTML before
   parsing and fall back to plain tag stripping. */
const MAX_HTML_DEPTH = 256;
const MAX_HTML_TAGS = 100000;
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

function isUnsafeHtml(html) {
  const raw = String(html || '');
  if (raw.length > MAX_BYTES * 2) return true;
  const re = /<\/?([a-zA-Z][a-zA-Z0-9:-]*)\b/g;
  let depth = 0;
  let tags = 0;
  let m;
  while ((m = re.exec(raw))) {
    tags += 1;
    if (tags > MAX_HTML_TAGS) return true;
    if (m[0][1] === '/') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (VOID_TAGS.has(m[1].toLowerCase())) continue;
    depth += 1;
    if (depth > MAX_HTML_DEPTH) return true;
  }
  return false;
}

function unsafeHtmlToText(html) {
  return decodeEntities(String(html || '')
    .replace(/<(script|style|noscript|template)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function safeHref(href) {
  const value = String(href || '').trim();
  if (/^https?:\/\//i.test(value) || value.startsWith('mailto:')) return value;
  if (value.startsWith('/')) return value;
  if (value.startsWith('#')) return value;
  return '';
}

function htmlToMarkdown(html) {
  if (!html) return '';
  if (isUnsafeHtml(html)) return unsafeHtmlToText(html);
  let root;
  try {
    const parsed = parseHTML('<!doctype html><html><body></body></html>');
    root = parsed.document.createElement('div');
    root.innerHTML = String(html);
  } catch {
    return cleanInline(String(html).replace(/<[^>]*>/g, ' '));
  }
  function walk(node) {
    if (!node) return '';
    if (node.nodeType === 3) return node.textContent || '';
    if (node.nodeType !== 1) return '';
    const tag = String(node.tagName || '').toLowerCase();
    if (SKIP_TAGS.has(tag)) return '';
    const children = (n) => Array.from(n.childNodes || []).map(walk).join('');
    switch (tag) {
      case 'br': return '\n';
      case 'hr': return '\n\n---\n\n';
      case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6': {
        const level = Number(tag[1]);
        return `\n\n${'#'.repeat(level)} ${cleanInline(children(node))}\n\n`;
      }
      case 'p': return `\n\n${children(node).trim()}\n\n`;
      case 'li': return `\n- ${children(node).trim()}`;
      case 'ul': case 'ol': return `\n${children(node)}\n`;
      case 'blockquote': return `\n\n> ${children(node).trim().replace(/\n+/g, '\n> ')}\n\n`;
      case 'pre': return `\n\n\`\`\`\n${(node.textContent || '').replace(/```/g, "'''").trim()}\n\`\`\`\n\n`;
      case 'code': return `\`${cleanInline(node.textContent || '')}\``;
      case 'strong': case 'b': {
        const t = children(node).trim();
        return t ? `**${t}**` : '';
      }
      case 'em': case 'i': {
        const t = children(node).trim();
        return t ? `*${t}*` : '';
      }
      case 'a': {
        const text = cleanInline(children(node)) || cleanInline(node.getAttribute('title') || '');
        const href = safeHref(node.getAttribute('href'));
        if (!text) return '';
        return href ? `[${text}](${href})` : text;
      }
      case 'img': {
        const alt = cleanInline(node.getAttribute('alt') || '');
        const src = safeHref(node.getAttribute('src'));
        return src && /^https?:\/\//i.test(src) ? `![${alt || 'image'}](${src})` : '';
      }
      case 'tr': {
        const cells = Array.from(node.childNodes || []).filter((c) => c.nodeType === 1 && /^(td|th)$/i.test(c.tagName || ''));
        if (!cells.length) return '';
        return `\n| ${cells.map((c) => cleanInline(c.textContent || '')).join(' | ')} |`;
      }
      case 'table': return `\n${children(node)}\n`;
      case 'div': case 'section': case 'article': case 'main': case 'header': case 'footer': case 'aside': case 'figure': case 'figcaption':
        return `\n${children(node)}\n`;
      default:
        return children(node);
    }
  }
  const md = walk(root);
  return decodeEntities(md)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function markdownToText(markdown) {
  return String(markdown || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`>]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractArticle(html, baseUrl) {
  const raw = String(html || '');
  if (isUnsafeHtml(raw)) {
    const text = unsafeHtmlToText(raw);
    return { title: '', byline: '', excerpt: text.slice(0, 240), markdown: text, text };
  }
  let title = '';
  let byline = '';
  let excerpt = '';
  let markdown = '';
  try {
    const parsed = parseHTML(raw);
    const { document } = parsed;
    title = cleanInline(document.title || '');
    try {
      if (baseUrl && document.head) {
        const base = document.createElement('base');
        base.setAttribute('href', baseUrl);
        document.head.appendChild(base);
      }
    } catch { /* base is optional */ }
    try {
      const reader = new Readability(document, { charThreshold: 120 });
      const article = reader.parse();
      if (article && article.content) {
        title = cleanInline(article.title || '') || title;
        byline = cleanInline(article.byline || '');
        excerpt = cleanInline(article.excerpt || '');
        markdown = htmlToMarkdown(article.content);
      }
    } catch { /* fall back to the whole body */ }
    if (!markdown) {
      const body = document.body || document.documentElement;
      markdown = htmlToMarkdown(body ? body.innerHTML : raw);
      if (!title && body) {
        const h1 = body.querySelector && body.querySelector('h1');
        if (h1) title = cleanInline(h1.textContent || '');
      }
    }
  } catch {
    markdown = htmlToMarkdown(raw);
  }
  if (!excerpt) excerpt = cleanInline(markdownToText(markdown).slice(0, 240));
  return { title, byline, excerpt, markdown, text: markdownToText(markdown) };
}

/* --------------------------------- safe fetch --------------------------------- */

function requestOnce(url, address, family) {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    let settled = false;
    const done = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(overallTimer);
      fn(value);
    };
    const req = lib.request({
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      path: `${url.pathname || '/'}${url.search || ''}`,
      method: 'GET',
      servername: url.protocol === 'https:' ? url.hostname.replace(/^\[|\]$/g, '') : undefined,
      // Pin the connection to the address we validated to stop DNS rebinding.
      lookup: (hostname, options, cb) => {
        if (typeof options === 'function') { cb = options; options = {}; }
        if (options && options.all) return cb(null, [{ address, family }]);
        return cb(null, address, family);
      },
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,text/plain,application/json,text/markdown;q=0.9',
        'Accept-Language': 'en',
        'Accept-Encoding': 'identity',
        Connection: 'close',
      },
      timeout: TIMEOUT_MS,
    }, (res) => {
      const status = Number(res.statusCode) || 0;
      const headers = res.headers || {};
      if (status >= 300 && status < 400 && headers.location) {
        res.resume();
        done(resolve, { status, redirectTo: String(headers.location) });
        return;
      }
      if (status < 200 || status >= 300) {
        res.resume();
        done(resolve, { status, contentType: String(headers['content-type'] || ''), body: Buffer.alloc(0), truncated: false });
        return;
      }
      const contentType = String(headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (contentType && !ALLOWED_TYPES.has(contentType)) {
        res.destroy();
        done(reject, new WebToolError('unsupported_type', `This page is not HTML, text or JSON (${contentType}).`));
        return;
      }
      const chunks = [];
      let size = 0;
      let truncated = false;
      res.on('data', (chunk) => {
        if (truncated) return;
        size += chunk.length;
        if (size > MAX_BYTES) {
          const keep = chunk.length - (size - MAX_BYTES);
          if (keep > 0) chunks.push(chunk.subarray(0, keep));
          truncated = true;
          res.destroy();
          done(resolve, { status, contentType, body: Buffer.concat(chunks), truncated: true });
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => {
        done(resolve, { status, contentType, body: Buffer.concat(chunks), truncated });
      });
      res.on('error', () => {
        if (truncated) return;
        done(reject, new WebToolError('network', 'The page closed the connection early.'));
      });
    });
    const overallTimer = setTimeout(() => {
      try { req.destroy(); } catch { /* ignore */ }
      done(reject, new WebToolError('timeout', 'The page took longer than 5 seconds to answer.'));
    }, TIMEOUT_MS + 250);
    req.on('timeout', () => {
      try { req.destroy(); } catch { /* ignore */ }
      done(reject, new WebToolError('timeout', 'The page took longer than 5 seconds to answer.'));
    });
    req.on('error', (err) => {
      if (err && err.code === 'ENOTFOUND') return done(reject, new WebToolError('dns_failed', 'That website name could not be found.'));
      if (err && (err.code === 'ECONNREFUSED' || err.code === 'EHOSTUNREACH' || err.code === 'ENETUNREACH')) {
        return done(reject, new WebToolError('unreachable', 'That website refused the connection or cannot be reached.'));
      }
      const code = String(err && err.code || '');
      if (code.includes('CERT') || code.includes('TLS') || code.includes('SSL')) {
        return done(reject, new WebToolError('tls_failed', 'The website has a security certificate problem.'));
      }
      done(reject, new WebToolError('network', 'The page could not be loaded.'));
    });
    req.end();
  });
}

/** Fetch a public URL with SSRF checks on every hop. */
async function safeFetch(rawUrl) {
  let current = String(rawUrl || '').trim();
  let redirects = 0;
  for (;;) {
    const checked = await validateUrl(current);
    const result = await requestOnce(checked.url, checked.address, checked.family);
    if (result.redirectTo) {
      redirects += 1;
      if (redirects > MAX_REDIRECTS) throw new WebToolError('too_many_redirects', 'The page redirected too many times (limit 3).');
      let next;
      try {
        next = new URL(result.redirectTo, checked.url).toString();
      } catch {
        throw new WebToolError('bad_redirect', 'The page redirected to an invalid address.');
      }
      current = next;
      continue;
    }
    if (result.status === 0 || result.status >= 400) {
      throw new WebToolError('http_status', `The page answered with status ${result.status}.`);
    }
    return {
      finalUrl: checked.url.toString(),
      contentType: result.contentType || 'text/plain',
      body: result.body,
      truncated: Boolean(result.truncated),
      redirects,
      status: result.status,
    };
  }
}

/* ---------------------------------- search ---------------------------------- */

function cleanResult(item) {
  const title = cleanInline(item && item.title || '').slice(0, 200);
  const url = String(item && item.url || '').trim();
  const snippet = cleanInline(item && item.snippet || '').slice(0, 320);
  if (!title || !url) return null;
  const check = validateUrlSync(url);
  if (!check.ok) return null;
  return { title, url: check.url.toString(), snippet };
}

function finalizeResults(items) {
  const seen = new Set();
  const out = [];
  for (const raw of items || []) {
    const item = cleanResult(raw);
    if (!item) continue;
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    out.push(item);
    if (out.length >= MAX_RESULTS) break;
  }
  return out;
}

function unwrapDuckDuckGoHref(href) {
  const value = String(href || '').trim();
  if (!value) return '';
  let candidate = value;
  if (candidate.startsWith('//')) candidate = `https:${candidate}`;
  try {
    const url = new URL(candidate, 'https://duckduckgo.com/');
    if (/(^|\.)duckduckgo\.com$/i.test(url.hostname) && url.pathname.startsWith('/l/')) {
      const target = url.searchParams.get('uddg');
      if (target) return target;
    }
    if (/(^|\.)duckduckgo\.com$/i.test(url.hostname)) return '';
    return url.toString();
  } catch {
    return '';
  }
}

function parseDuckDuckGoHtml(html) {
  if (isUnsafeHtml(html)) return [];
  let doc;
  try {
    doc = parseHTML(String(html || '')).document;
  } catch {
    return [];
  }
  const items = [];
  const nodes = doc.querySelectorAll('.result');
  nodes.forEach((node) => {
    const link = node.querySelector('a.result__a') || node.querySelector('a[href]');
    if (!link) return;
    const href = unwrapDuckDuckGoHref(link.getAttribute('href'));
    if (!href) return;
    const snippetEl = node.querySelector('.result__snippet');
    items.push({
      title: cleanInline(link.textContent || ''),
      url: href,
      snippet: cleanInline((snippetEl && snippetEl.textContent) || ''),
    });
  });
  return items;
}

async function fetchJsonWithTimeout(url, options, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...(options || {}), signal: controller.signal, redirect: 'follow' });
    if (!res.ok) throw new Error(`Provider answered with status ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url, options, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...(options || {}), signal: controller.signal, redirect: 'follow' });
    if (!res.ok) throw new Error(`Provider answered with status ${res.status}`);
    const text = await res.text();
    return text.slice(0, 1024 * 1024);
  } finally {
    clearTimeout(timer);
  }
}

async function searchWeb(query, env = process.env) {
  const q = String(query || '').trim().slice(0, 200);
  if (!q) throw new WebToolError('empty_query', 'Type something to search for.');
  let lastError = null;

  if (env.SEARXNG_URL) {
    try {
      const base = String(env.SEARXNG_URL).replace(/\/+$/, '');
      const json = await fetchJsonWithTimeout(`${base}/search?q=${encodeURIComponent(q)}&format=json&language=en`, { headers: { Accept: 'application/json', 'User-Agent': USER_AGENT } });
      const results = finalizeResults((json && json.results || []).map((r) => ({ title: r.title, url: r.url, snippet: r.content || r.snippet || '' })));
      if (results.length) return { provider: 'searxng', results };
    } catch (err) {
      lastError = err;
    }
  }
  if (env.BRAVE_SEARCH_API_KEY) {
    try {
      const json = await fetchJsonWithTimeout(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=${MAX_RESULTS}`, {
        headers: { Accept: 'application/json', 'X-Subscription-Token': env.BRAVE_SEARCH_API_KEY },
      });
      const results = finalizeResults((json && json.web && json.web.results || []).map((r) => ({ title: r.title, url: r.url, snippet: r.description || '' })));
      if (results.length) return { provider: 'brave', results };
    } catch (err) {
      lastError = err;
    }
  }
  if (env.TAVILY_API_KEY) {
    try {
      const json = await fetchJsonWithTimeout('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ api_key: env.TAVILY_API_KEY, query: q, max_results: MAX_RESULTS, search_depth: 'basic' }),
      });
      const results = finalizeResults((json && json.results || []).map((r) => ({ title: r.title, url: r.url, snippet: r.content || '' })));
      if (results.length) return { provider: 'tavily', results };
    } catch (err) {
      lastError = err;
    }
  }
  // Fallback: DuckDuckGo HTML endpoint (no API key needed).
  try {
    const html = await fetchTextWithTimeout('https://html.duckduckgo.com/html/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'text/html',
        'User-Agent': 'Mozilla/5.0 (compatible; QuiktoolsBot/1.0; +https://thequiktools.com)',
      },
      body: `q=${encodeURIComponent(q)}&kl=us-en`,
    }, 6000);
    const results = finalizeResults(parseDuckDuckGoHtml(html));
    if (results.length) return { provider: 'duckduckgo', results };
    throw new Error('No search results were returned.');
  } catch (err) {
    lastError = err;
  }
  const hasProvider = Boolean(env.SEARXNG_URL || env.BRAVE_SEARCH_API_KEY || env.TAVILY_API_KEY);
  const message = !hasProvider && lastError
    ? 'Web search has no provider configured. Add SEARXNG_URL, BRAVE_SEARCH_API_KEY or TAVILY_API_KEY to the server environment (the free fallback was blocked).'
    : (lastError ? 'Web search is not available right now.' : 'No search results were found.');
  throw new WebToolError('search_failed', message);
}

/* ------------------------------- express handlers ------------------------------- */

function errorPayload(err) {
  const known = err instanceof WebToolError;
  return {
    status: 200,
    body: {
      ok: false,
      error: known ? err.code : (err && err.code) || 'web_error',
      message: known ? err.userMessage : 'The web request could not be completed.',
    },
  };
}

function createWebToolHandlers(env = process.env) {
  const search = async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const q = String(req.query && req.query.q || '').trim();
    if (!q) return res.status(400).json({ ok: false, error: 'missing_query', message: 'Type something to search for.' });
    if (q.length > 300) return res.status(400).json({ ok: false, error: 'query_too_long', message: 'The search text is too long.' });
    try {
      const out = await searchWeb(q, env);
      return res.json({ ok: true, query: q, provider: out.provider, results: out.results });
    } catch (err) {
      const payload = errorPayload(err);
      const status = err && err.code === 'empty_query' ? 400 : 502;
      return res.status(status).json(payload.body);
    }
  };

  const fetchPage = async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawUrl = String(req.body && req.body.url || '').trim();
    if (!rawUrl) return res.status(400).json({ ok: false, error: 'missing_url', message: 'No web address was given.' });
    if (rawUrl.length > 2000) return res.status(400).json({ ok: false, error: 'bad_url', message: 'The web address is too long.' });
    try {
      const page = await safeFetch(rawUrl);
      const type = String(page.contentType || '').split(';')[0].trim().toLowerCase() || 'text/plain';
      let out;
      if (type === 'text/html' || type === 'application/xhtml+xml') {
        const article = extractArticle(page.body.toString('utf8'), page.finalUrl);
        const clipped = article.markdown.slice(0, 120000);
        out = {
          ok: true,
          url: page.finalUrl,
          contentType: type,
          title: article.title,
          byline: article.byline,
          excerpt: article.excerpt,
          markdown: clipped,
          text: article.text.slice(0, 120000),
          truncated: page.truncated || article.markdown.length > clipped.length,
          bytes: page.body.length,
          redirects: page.redirects,
        };
      } else if (type === 'application/json' || type.endsWith('+json')) {
        let text = page.body.toString('utf8');
        try { text = JSON.stringify(JSON.parse(text), null, 2); } catch { /* keep raw */ }
        const clipped = text.slice(0, 60000);
        out = {
          ok: true,
          url: page.finalUrl,
          contentType: type,
          title: '',
          byline: '',
          excerpt: '',
          markdown: `\`\`\`json\n${clipped}\n\`\`\``,
          text: clipped,
          truncated: page.truncated || text.length > clipped.length,
          bytes: page.body.length,
          redirects: page.redirects,
        };
      } else {
        const text = page.body.toString('utf8').slice(0, 60000);
        out = {
          ok: true,
          url: page.finalUrl,
          contentType: type,
          title: '',
          byline: '',
          excerpt: '',
          markdown: text,
          text,
          truncated: page.truncated || page.body.length > text.length,
          bytes: page.body.length,
          redirects: page.redirects,
        };
      }
      return res.json(out);
    } catch (err) {
      const payload = errorPayload(err);
      const code = err && err.code;
      const status = code === 'bad_url' || code === 'bad_scheme' || code === 'bad_port' || code === 'blocked_host' ? 400
        : code === 'timeout' ? 504
          : code === 'too_large' ? 413
            : code === 'unsupported_type' || code === 'http_status' || code === 'dns_failed' ? 422
              : 502;
      return res.status(status).json(payload.body);
    }
  };

  return { search, fetch: fetchPage };
}

module.exports = {
  isPrivateIp,
  isPrivateIpv4,
  isPrivateIpv6,
  validateUrlSync,
  validateUrl,
  htmlToMarkdown,
  markdownToText,
  extractArticle,
  isUnsafeHtml,
  parseDuckDuckGoHtml,
  safeFetch,
  searchWeb,
  createWebToolHandlers,
  WebToolError,
  MAX_BYTES,
  MAX_REDIRECTS,
  TIMEOUT_MS,
  MAX_RESULTS,
  ALLOWED_TYPES,
};
