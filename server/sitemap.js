/* ============================================================
   Build sitemap.xml from js/core/seo-routes.js so the sitemap
   can never drift from the routes that actually have metadata.
   Run with: npm run sitemap
   ============================================================ */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const QDSeo = require('../js/core/seo-routes');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'sitemap.xml');
const today = new Date().toISOString().slice(0, 10);

const PRIORITY = (p) => {
  if (p === '/') return '1.0';
  if (p.split('/').filter(Boolean).length === 1) return '0.9';
  if (p.startsWith('/tools/')) return '0.7';
  return '0.6';
};

const seen = new Set();
const urls = [];
Object.values(QDSeo.ROUTE_META).forEach((meta) => {
  if (!meta || meta.indexable === false || !meta.path) return;
  if (seen.has(meta.path)) return;
  seen.add(meta.path);
  urls.push(meta.path);
});

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const body = urls.map((p) => {
  const loc = p === '/' ? `${QDSeo.SITE_URL}/` : `${QDSeo.SITE_URL}${p}`;
  return `  <url>\n    <loc>${esc(loc)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${PRIORITY(p)}</priority>\n  </url>`;
}).join('\n');

const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
fs.writeFileSync(OUT, xml);
console.log(`sitemap.xml written: ${urls.length} URLs, lastmod ${today}`);
