/* Pure-free, keyless, browser-CORS providers for live web lookup.
   - 6 second AbortController timeout per request
   - 3 minute in-memory response cache
   - No api.duckduckgo.com (browser CORS fails), no s.jina.ai (needs a key)
   - Wikipedia requests use plain GET with NO custom headers (avoids Firefox preflight) */
import type { WebCitation } from '../../types';
import type { CoinInfo, FxPair, LookupQuery, ProviderOutcome, WebLookupCategory } from './types';
import { COINS, asksForNews, extractUrl } from './queryBuilder';

export const WEB_TIMEOUT_MS = 6000;
export const WEB_CACHE_TTL_MS = 3 * 60 * 1000;
export const GDELT_THROTTLE_MS = 5000;
export const JINA_NEWS_TIMEOUT_MS = 4000;

const cache = new Map<string, { at: number; value: unknown }>();
let lastGdeltAt = 0;

export function clearWebCache(): void {
  cache.clear();
}

export function resetWebLookupState(): void {
  cache.clear();
  lastGdeltAt = 0;
}

export function cacheSize(): number {
  return cache.size;
}

function nowMs(): number {
  return Date.now();
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isAbortError(err: unknown): boolean {
  const e = err as { name?: string; code?: string };
  return Boolean(e && (e.name === 'AbortError' || e.code === 'ABORT_ERR'));
}

interface FetchOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  cacheKey?: string;
  ttlMs?: number;
  /** Skip the cache read (still writes a fresh result). */
  bypassCache?: boolean;
}

async function fetchRaw(url: string, opts: FetchOptions, parse: 'json' | 'text'): Promise<unknown> {
  const timeoutMs = opts.timeoutMs || WEB_TIMEOUT_MS;
  const key = opts.cacheKey || `${parse}:${url}`;
  const ttl = opts.ttlMs ?? WEB_CACHE_TTL_MS;
  const cached = cache.get(key);
  if (!opts.bypassCache && cached && nowMs() - cached.at < ttl) return cached.value;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, Math.max(200, timeoutMs));
  const onExternalAbort = (): void => { try { controller.abort(); } catch { /* ignore */ } };
  if (opts.signal) {
    if (opts.signal.aborted) { clearTimeout(timer); throw new Error('aborted'); }
    opts.signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  try {
    // Plain GET, no custom headers, no cookies, no referrer: avoids CORS preflight issues.
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    const value = parse === 'json' ? await res.json() : await res.text();
    cache.set(key, { at: nowMs(), value });
    return value;
  } catch (err) {
    if (timedOut) { const e = new Error('timeout'); e.name = 'TimeoutError'; throw e; }
    if (isAbortError(err) && !(opts.signal && opts.signal.aborted)) { const e = new Error('timeout'); e.name = 'TimeoutError'; throw e; }
    throw err;
  } finally {
    clearTimeout(timer);
    if (opts.signal) opts.signal.removeEventListener('abort', onExternalAbort);
  }
}

export function fetchJson(url: string, opts: FetchOptions = {}): Promise<unknown> {
  return fetchRaw(url, opts, 'json');
}

export function fetchText(url: string, opts: FetchOptions = {}): Promise<string> {
  return fetchRaw(url, opts, 'text').then((v) => String(v || ''));
}

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function clip(s: string, max: number): string {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function stripTags(s: string): string {
  return String(s || '').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#039;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}

function errText(err: unknown): string {
  const e = err as { message?: string; name?: string };
  if (e && (e.name === 'TimeoutError' || /timeout/i.test(String(e.message || '')))) return 'timed out';
  return clip(String((e && e.message) || err || 'failed'), 120);
}

function sourceOf(title: string, url: string, provider: string, snippet?: string): Omit<WebCitation, 'index'> {
  return { title: clip(title || hostOf(url) || url, 140), url, domain: hostOf(url) || provider, provider, snippet: snippet ? clip(snippet, 280) : undefined };
}

function markdownTrim(md: string, maxChars: number): string {
  let s = String(md || '').replace(/\r\n/g, '\n');
  // Remove image markdown and repeated blank lines to keep tokens for facts.
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
  s = s.replace(/\n{3,}/g, '\n\n').trim();
  if (s.length > maxChars) s = `${s.slice(0, maxChars).trimEnd()}…`;
  return s;
}

/* ------------------------------ URL reader (Jina) ------------------------------ */

export async function readUrlProvider(url: string, opts: { smallModel?: boolean; signal?: AbortSignal; timeoutMs?: number } = {}): Promise<ProviderOutcome> {
  const domain = hostOf(url) || 'page';
  const statusLabel = `Reading ${domain}...`;
  const maxChars = opts.smallModel ? 1600 : 3200;
  try {
    const md = await fetchText(`https://r.jina.ai/${url}`, { timeoutMs: opts.timeoutMs || WEB_TIMEOUT_MS, signal: opts.signal });
    const body = markdownTrim(md, maxChars);
    if (!body) {
      return { ok: false, provider: 'Jina Reader', statusLabel, lines: [], sources: [], error: 'empty page' };
    }
    const heading = /^#\s+(.+)$/m.exec(body);
    const title = heading ? heading[1]!.trim() : domain;
    return {
      ok: true,
      provider: 'Jina Reader',
      statusLabel,
      lines: [`[1] Page: ${clip(title, 120)} — ${url}\n${body}`],
      sources: [sourceOf(title, url, 'Jina Reader', body.slice(0, 200))],
    };
  } catch (err) {
    return { ok: false, provider: 'Jina Reader', statusLabel, lines: [], sources: [], error: errText(err) };
  }
}

/* ------------------------------ Crypto ------------------------------ */

function compactMoney(n: number): string {
  if (!Number.isFinite(n)) return 'n/a';
  const abs = Math.abs(n);
  if (abs >= 1e12) return `${(n / 1e12).toFixed(2)} trillion`;
  if (abs >= 1e9) return `${(n / 1e9).toFixed(2)} billion`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(2)} million`;
  return n.toFixed(2);
}

function priceStr(n: number): string {
  if (!Number.isFinite(n)) return 'n/a';
  if (n >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (n >= 1) return n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  return n.toPrecision(6).replace(/0+$/, '').replace(/\.$/, '');
}

export async function cryptoProvider(coin: CoinInfo, opts: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<ProviderOutcome> {
  const statusLabel = `Fetching live ${coin.name} stats...`;
  const cgUrl = `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(coin.id)}&vs_currencies=usd,inr&include_market_cap=true&include_24hr_vol=true&include_24hr_change=true`;
  const cgPage = `https://www.coingecko.com/en/coins/${coin.id}`;
  try {
    const json = await fetchJson(cgUrl, { signal: opts.signal, timeoutMs: opts.timeoutMs || WEB_TIMEOUT_MS }) as Record<string, Record<string, number>>;
    const row = json && json[coin.id];
    if (row && typeof row.usd === 'number') {
      const parts = [
        `Price: $${priceStr(row.usd)} USD`,
        typeof row.inr === 'number' ? `₹${priceStr(row.inr)} INR` : '',
        typeof row.usd_market_cap === 'number' ? `Market cap: $${compactMoney(row.usd_market_cap)}` : '',
        typeof row.usd_24h_vol === 'number' ? `24h volume: $${compactMoney(row.usd_24h_vol)}` : '',
        typeof row.usd_24h_change === 'number' ? `24h change: ${row.usd_24h_change >= 0 ? '+' : ''}${row.usd_24h_change.toFixed(2)}%` : '',
      ].filter(Boolean);
      return {
        ok: true,
        provider: 'CoinGecko',
        statusLabel,
        lines: [`[1] ${coin.name} (${coin.symbol}) live market data — CoinGecko (${cgPage})\n${parts.join(' · ')}`],
        sources: [sourceOf(`${coin.name} (${coin.symbol}) price`, cgPage, 'CoinGecko', parts.join(' · '))],
      };
    }
    throw new Error('missing coin data');
  } catch (cgErr) {
    // Automatic Binance fallback on 429 or any failure.
    const bUrl = `https://api.binance.com/api/v3/ticker/24hr?symbol=${coin.binance}USDT`;
    const bPage = `https://www.binance.com/en/trade/${coin.binance}_USDT`;
    try {
      const json = await fetchJson(bUrl, { signal: opts.signal, timeoutMs: opts.timeoutMs || WEB_TIMEOUT_MS }) as Record<string, string>;
      const last = Number(json.lastPrice);
      if (!Number.isFinite(last)) throw new Error('missing ticker data');
      const change = Number(json.priceChangePercent);
      const high = Number(json.highPrice);
      const low = Number(json.lowPrice);
      const quoteVol = Number(json.quoteVolume);
      const parts = [
        `Price: $${priceStr(last)} USDT`,
        Number.isFinite(change) ? `24h change: ${change >= 0 ? '+' : ''}${change.toFixed(2)}%` : '',
        Number.isFinite(quoteVol) ? `24h volume: $${compactMoney(quoteVol)}` : '',
        Number.isFinite(high) && Number.isFinite(low) ? `24h high/low: $${priceStr(high)} / $${priceStr(low)}` : '',
        'Source: Binance fallback ticker',
      ].filter(Boolean);
      return {
        ok: true,
        provider: 'Binance',
        statusLabel,
        lines: [`[1] ${coin.name} (${coin.symbol}) live market data — Binance (${bPage})\n${parts.join(' · ')}`],
        sources: [sourceOf(`${coin.name} (${coin.symbol}) price`, bPage, 'Binance', parts.join(' · '))],
      };
    } catch (bErr) {
      return { ok: false, provider: 'CoinGecko/Binance', statusLabel, lines: [], sources: [], error: `${errText(cgErr)}; fallback: ${errText(bErr)}` };
    }
  }
}

/* ------------------------------ FX (Frankfurter) ------------------------------ */

export async function fxProvider(pair: FxPair, opts: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<ProviderOutcome> {
  const { base, quote } = pair;
  const statusLabel = `Checking ${base} to ${quote} exchange rate...`;
  const apiUrl = `https://api.frankfurter.dev/v2/rate/${encodeURIComponent(base)}/${encodeURIComponent(quote)}`;
  try {
    const json = await fetchJson(apiUrl, { signal: opts.signal, timeoutMs: opts.timeoutMs || WEB_TIMEOUT_MS }) as Record<string, unknown>;
    let rate = NaN;
    if (typeof json.rate === 'number') rate = json.rate;
    else if (typeof json.conversion_rate === 'number') rate = json.conversion_rate;
    else if (typeof json.result === 'number') rate = json.result;
    else if (json.rates && typeof json.rates === 'object') {
      const r = (json.rates as Record<string, unknown>)[quote];
      if (typeof r === 'number') rate = r;
    }
    if (!Number.isFinite(rate)) throw new Error('missing rate');
    const date = String(json.date || json.time || new Date().toISOString().slice(0, 10));
    const amount = pair.amount && pair.amount > 0 ? pair.amount : 1;
    const converted = amount * rate;
    const line = `${amount} ${base} = ${converted.toLocaleString('en-US', { maximumFractionDigits: 4 })} ${quote} (1 ${base} = ${rate.toLocaleString('en-US', { maximumFractionDigits: 6 })} ${quote}, rate date ${date})`;
    const srcUrl = 'https://www.frankfurter.dev/';
    return {
      ok: true,
      provider: 'Frankfurter',
      statusLabel,
      lines: [`[1] Live exchange rate — Frankfurter (ECB data, ${srcUrl})\n${line}`],
      sources: [sourceOf(`${base} → ${quote} exchange rate`, srcUrl, 'Frankfurter', line)],
    };
  } catch (err) {
    return { ok: false, provider: 'Frankfurter', statusLabel, lines: [], sources: [], error: errText(err) };
  }
}

/* ------------------------------ Weather (Open-Meteo) ------------------------------ */

const WMO: Record<number, string> = {
  0: 'clear sky', 1: 'mainly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'depositing rime fog',
  51: 'light drizzle', 53: 'moderate drizzle', 55: 'dense drizzle', 56: 'light freezing drizzle', 57: 'dense freezing drizzle',
  61: 'slight rain', 63: 'moderate rain', 65: 'heavy rain', 66: 'light freezing rain', 67: 'heavy freezing rain',
  71: 'slight snowfall', 73: 'moderate snowfall', 75: 'heavy snowfall', 77: 'snow grains',
  80: 'slight rain showers', 81: 'moderate rain showers', 82: 'violent rain showers', 85: 'slight snow showers', 86: 'heavy snow showers',
  95: 'thunderstorm', 96: 'thunderstorm with slight hail', 99: 'thunderstorm with heavy hail',
};

export async function weatherProvider(city: string, opts: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<ProviderOutcome> {
  const statusLabel = `Fetching weather for ${clip(city, 40)}...`;
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`;
  try {
    const geo = await fetchJson(geoUrl, { signal: opts.signal, timeoutMs: opts.timeoutMs || WEB_TIMEOUT_MS }) as { results?: Array<{ latitude: number; longitude: number; name: string; country?: string; admin1?: string }> };
    const hit = geo && Array.isArray(geo.results) ? geo.results[0] : undefined;
    if (!hit) throw new Error('place not found');
    const place = [hit.name, hit.admin1, hit.country].filter(Boolean).join(', ');
    const fUrl = `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}&current_weather=true&daily=temperature_2m_max,temperature_2m_min&timezone=auto`;
    const f = await fetchJson(fUrl, { signal: opts.signal, timeoutMs: opts.timeoutMs || WEB_TIMEOUT_MS }) as {
      current_weather?: { temperature?: number; windspeed?: number; weathercode?: number; time?: string };
      daily?: { time?: string[]; temperature_2m_max?: number[]; temperature_2m_min?: number[] };
      current_weather_units?: { temperature?: string; windspeed?: string };
      daily_units?: { temperature_2m_max?: string };
    };
    const cur = f.current_weather || {};
    const d = f.daily || {};
    const tempUnit = (f.current_weather_units && f.current_weather_units.temperature) || '°C';
    const windUnit = (f.current_weather_units && f.current_weather_units.windspeed) || 'km/h';
    const parts: string[] = [];
    if (typeof cur.temperature === 'number') {
      const code = typeof cur.weathercode === 'number' ? cur.weathercode : undefined;
      parts.push(`Now: ${cur.temperature}${tempUnit}, ${code != null ? (WMO[code] || 'unknown sky') : 'conditions n/a'}${typeof cur.windspeed === 'number' ? `, wind ${cur.windspeed} ${windUnit}` : ''}${cur.time ? ` (at ${cur.time})` : ''}`);
    }
    const times = Array.isArray(d.time) ? d.time : [];
    const maxs = Array.isArray(d.temperature_2m_max) ? d.temperature_2m_max : [];
    const mins = Array.isArray(d.temperature_2m_min) ? d.temperature_2m_min : [];
    for (let i = 0; i < Math.min(times.length, 3); i++) {
      if (typeof maxs[i] === 'number' && typeof mins[i] === 'number') parts.push(`${times[i]}: max ${maxs[i]}${tempUnit} / min ${mins[i]}${tempUnit}`);
    }
    if (!parts.length) throw new Error('no weather data');
    const srcUrl = `https://open-meteo.com/en/docs?latitude=${hit.latitude}&longitude=${hit.longitude}`;
    return {
      ok: true,
      provider: 'Open-Meteo',
      statusLabel,
      lines: [`[1] Weather for ${place} — Open-Meteo (${srcUrl})\n${parts.join(' · ')}`],
      sources: [sourceOf(`Weather for ${place}`, 'https://open-meteo.com/', 'Open-Meteo', parts.join(' · '))],
    };
  } catch (err) {
    return { ok: false, provider: 'Open-Meteo', statusLabel, lines: [], sources: [], error: errText(err) };
  }
}

/* ------------------------------ GDELT news ------------------------------ */

interface GdeltArticle {
  url?: string;
  title?: string;
  seendate?: string;
  domain?: string;
  language?: string;
  sourcecountry?: string;
}

function formatGdeltDate(seendate?: string): string {
  const s = String(seendate || '');
  const m = /^(\d{4})(\d{2})(\d{2})T?(\d{2})?(\d{2})?/.exec(s);
  if (!m) return s || 'recent';
  return `${m[1]}-${m[2]}-${m[3]}${m[4] ? ` ${m[4]}:${m[5] || '00'} UTC` : ''}`;
}

export async function gdeltNewsProvider(
  topic: string,
  opts: { signal?: AbortSignal; timeoutMs?: number; readTop?: boolean; smallModel?: boolean } = {},
): Promise<ProviderOutcome> {
  const statusLabel = 'Checking latest news via GDELT...';
  const q = clip(topic || 'world news', 120).replace(/["()]/g, ' ').replace(/\s+/g, ' ').trim() || 'world news';
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(q)}&mode=artlist&maxrecords=5&sort=datedesc&format=json`;
  try {
    // Throttle: at most 1 GDELT request per 5 seconds.
    const wait = Math.max(0, GDELT_THROTTLE_MS - (nowMs() - lastGdeltAt));
    if (wait > 0) await delay(Math.min(wait, GDELT_THROTTLE_MS));
    if (opts.signal && opts.signal.aborted) throw new Error('aborted');
    lastGdeltAt = nowMs();
    const text = await fetchText(url, { timeoutMs: opts.timeoutMs || WEB_TIMEOUT_MS, signal: opts.signal, cacheKey: `gdelt:${q}` });
    let json: { articles?: GdeltArticle[] } | null = null;
    try { json = JSON.parse(text) as { articles?: GdeltArticle[] }; } catch { json = null; }
    const articles = (json && Array.isArray(json.articles) ? json.articles : []).filter((a) => a && a.url && a.title).slice(0, 5);
    if (!articles.length) throw new Error('no articles found');
    const lines = articles.map((a, i) => {
      const u = String(a.url);
      const when = formatGdeltDate(a.seendate);
      return `[${i + 1}] ${clip(String(a.title), 160)} — ${a.domain || hostOf(u)} (${when})\nURL: ${u}`;
    });
    // Optional: read the top article when the user asked for details/summary (4s cap, never fails the provider).
    if (opts.readTop && articles[0]?.url) {
      try {
        const md = await fetchText(`https://r.jina.ai/${String(articles[0]!.url)}`, { timeoutMs: JINA_NEWS_TIMEOUT_MS, signal: opts.signal });
        const trimmed = markdownTrim(md, 1000);
        if (trimmed) lines.push(`Details from [1] (top article excerpt):\n${trimmed}`);
      } catch { /* optional enrichment */ }
    }
    return {
      ok: true,
      provider: 'GDELT',
      statusLabel,
      lines,
      sources: articles.map((a) => sourceOf(String(a.title), String(a.url), 'GDELT', `${a.domain || ''} ${formatGdeltDate(a.seendate)}`.trim())),
    };
  } catch (err) {
    return { ok: false, provider: 'GDELT', statusLabel, lines: [], sources: [], error: errText(err) };
  }
}

/* ------------------------------ Hacker News (Algolia) ------------------------------ */

export async function hnProvider(query: string, opts: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<ProviderOutcome> {
  const statusLabel = `Checking Hacker News for ${clip(query, 40)}...`;
  const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=5`;
  try {
    const json = await fetchJson(url, { signal: opts.signal, timeoutMs: opts.timeoutMs || WEB_TIMEOUT_MS }) as { hits?: Array<{ objectID?: string; title?: string; url?: string | null; points?: number; num_comments?: number; created_at?: string; author?: string }> };
    const hits = (json && Array.isArray(json.hits) ? json.hits : []).filter((h) => h && h.title).slice(0, 5);
    if (!hits.length) throw new Error('no stories found');
    const items = hits.map((h) => {
      const id = String(h.objectID || '');
      const link = h.url && /^https?:\/\//i.test(h.url) ? h.url : `https://news.ycombinator.com/item?id=${id}`;
      const date = String(h.created_at || '').slice(0, 10);
      return { title: String(h.title), link, date, points: Number(h.points) || 0, comments: Number(h.num_comments) || 0, author: h.author || '' };
    });
    const lines = items.map((it, i) => `[${i + 1}] ${clip(it.title, 160)} — ${it.points} points, ${it.comments} comments (HN, ${it.date})\nURL: ${it.link}`);
    return {
      ok: true,
      provider: 'Hacker News',
      statusLabel,
      lines,
      sources: items.map((it) => sourceOf(it.title, it.link, 'Hacker News', `${it.points} points · ${it.comments} comments`)),
    };
  } catch (err) {
    return { ok: false, provider: 'Hacker News', statusLabel, lines: [], sources: [], error: errText(err) };
  }
}

/* ------------------------------ OpenAlex research ------------------------------ */

export async function openAlexProvider(query: string, opts: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<ProviderOutcome> {
  const statusLabel = `Searching research papers for ${clip(query, 40)}...`;
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=4`;
  try {
    const json = await fetchJson(url, { signal: opts.signal, timeoutMs: opts.timeoutMs || WEB_TIMEOUT_MS }) as { results?: Array<Record<string, unknown>> };
    const rows = (json && Array.isArray(json.results) ? json.results : []).slice(0, 4);
    if (!rows.length) throw new Error('no papers found');
    const papers = rows.map((w) => {
      const title = clip(String(w.title || w.display_name || 'Untitled paper'), 170);
      const year = w.publication_year || '';
      const doi = typeof w.doi === 'string' ? w.doi : '';
      const primary = (w.primary_location || {}) as Record<string, unknown>;
      const srcObj = (primary.source || {}) as Record<string, unknown>;
      const venue = String(srcObj.display_name || '');
      const link = doi || String(primary.landing_page_url || w.id || 'https://openalex.org/');
      const authorships = Array.isArray(w.authorships) ? (w.authorships as Array<{ author?: { display_name?: string } }>) : [];
      const authors = authorships.slice(0, 3).map((a) => (a.author && a.author.display_name) || '').filter(Boolean).join(', ');
      const cited = Number(w.cited_by_count) || 0;
      return { title, year, venue, link, authors, cited };
    });
    const lines = papers.map((p, i) => `[${i + 1}] ${p.title} (${p.year || 'n.d.'}) — ${p.venue || 'journal n/a'}${p.authors ? `; authors: ${p.authors}` : ''}; cited ${p.cited} times\nURL: ${p.link}`);
    return {
      ok: true,
      provider: 'OpenAlex',
      statusLabel,
      lines,
      sources: papers.map((p) => sourceOf(p.title, p.link, 'OpenAlex', `${p.year || ''} ${p.venue || ''}`.trim())),
    };
  } catch (err) {
    return { ok: false, provider: 'OpenAlex', statusLabel, lines: [], sources: [], error: errText(err) };
  }
}

/* ------------------------------ Wikipedia fallback ------------------------------ */

export async function wikipediaProvider(query: string, opts: { smallModel?: boolean; signal?: AbortSignal; timeoutMs?: number } = {}): Promise<ProviderOutcome> {
  const q = clip(query, 140);
  const statusLabel = `Looking up ${clip(q, 40)} on Wikipedia...`;
  // Plain GET, NO custom headers (avoids Firefox CORS preflight failure).
  const searchUrl = `https://en.wikipedia.org/w/api.php?origin=*&action=query&list=search&srlimit=3&format=json&srsearch=${encodeURIComponent(q)}`;
  try {
    const json = await fetchJson(searchUrl, { signal: opts.signal, timeoutMs: opts.timeoutMs || WEB_TIMEOUT_MS }) as { query?: { search?: Array<{ title?: string; snippet?: string; wordcount?: number }> } };
    const hits = (json && json.query && Array.isArray(json.query.search) ? json.query.search : []).filter((h) => h && h.title).slice(0, 3);
    if (!hits.length) throw new Error('no results found');
    const top = hits[0]!;
    const topTitle = String(top.title);
    const topUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(topTitle.replace(/ /g, '_'))}`;
    let extract = '';
    try {
      const sum = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topTitle.replace(/ /g, '_'))}`, { signal: opts.signal, timeoutMs: opts.timeoutMs || WEB_TIMEOUT_MS }) as { title?: string; extract?: string; description?: string; content_urls?: { desktop?: { page?: string } } };
      extract = clip(String((sum && sum.extract) || ''), opts.smallModel ? 620 : 1000);
    } catch { /* search result still usable */ }
    const lines: string[] = [];
    lines.push(`[1] ${topTitle} — Wikipedia (${topUrl})${extract ? `\n${extract}` : ''}`);
    hits.slice(1).forEach((h, i) => {
      const t = String(h.title || '');
      const u = `https://en.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, '_'))}`;
      lines.push(`[${i + 2}] ${t} — ${stripTags(String(h.snippet || ''))}\nURL: ${u}`);
    });
    const sources: Array<Omit<WebCitation, 'index'>> = [{ title: topTitle, url: topUrl, domain: 'en.wikipedia.org', provider: 'Wikipedia', snippet: extract ? clip(extract, 240) : undefined }];
    hits.slice(1).forEach((h) => {
      const t = String(h.title || '');
      sources.push(sourceOf(t, `https://en.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, '_'))}`, 'Wikipedia', stripTags(String(h.snippet || ''))));
    });
    return { ok: true, provider: 'Wikipedia', statusLabel, lines, sources };
  } catch (err) {
    return { ok: false, provider: 'Wikipedia', statusLabel, lines: [], sources: [], error: errText(err) };
  }
}

/* ------------------------------ Routing ------------------------------ */

export interface ProviderRunResult {
  ok: boolean;
  category: WebLookupCategory;
  outcomes: ProviderOutcome[];
  statusLabels: string[];
  sources: WebCitation[];
  facts: string[];
  errors: string[];
}

type ProviderJob = { label: string; run: () => Promise<ProviderOutcome> };

function planJobs(lq: LookupQuery, opts: { smallModel?: boolean; signal?: AbortSignal; timeoutMs?: number }): ProviderJob[] {
  const base = { signal: opts.signal, timeoutMs: opts.timeoutMs };
  const jobs: ProviderJob[] = [];
  const coin = lq.coin || undefined;
  const fx = lq.fx || undefined;
  const city = lq.city || undefined;
  const query = lq.query || lq.stitched;

  if (lq.category === 'url' && lq.url) {
    jobs.push({ label: `Reading ${hostOf(lq.url) || 'page'}...`, run: () => readUrlProvider(lq.url!, { smallModel: opts.smallModel, ...base }) });
    return jobs;
  }
  if (lq.category === 'crypto' && coin) {
    jobs.push({ label: `Fetching live ${coin.name} stats...`, run: () => cryptoProvider(coin, base) });
    if (lq.asksNews) jobs.push({ label: 'Checking latest news via GDELT...', run: () => gdeltNewsProvider(`${coin.name} news`, { ...base, readTop: lq.asksDetails, smallModel: opts.smallModel }) });
    return jobs;
  }
  if (lq.category === 'fx' && fx) {
    jobs.push({ label: `Checking ${fx.base} to ${fx.quote} exchange rate...`, run: () => fxProvider(fx, base) });
    if (lq.asksNews) jobs.push({ label: 'Checking latest news via GDELT...', run: () => gdeltNewsProvider(`${fx.base} ${fx.quote} news`, base) });
    return jobs;
  }
  if (lq.category === 'weather' && city) {
    jobs.push({ label: `Fetching weather for ${clip(city, 40)}...`, run: () => weatherProvider(city, base) });
    return jobs;
  }
  if (lq.category === 'news') {
    // Topic: strip generic news words for a cleaner GDELT query.
    const topic = query.replace(/\b(latest|news|headlines?|today|current|what'?s going on|what happened|top stories|any|updates?|about|tell me|give me|show me)\b/gi, ' ').replace(/\s+/g, ' ').trim() || 'world news';
    jobs.push({ label: 'Checking latest news via GDELT...', run: () => gdeltNewsProvider(topic, { ...base, readTop: lq.asksDetails, smallModel: opts.smallModel }) });
    return jobs;
  }
  if (lq.category === 'research') {
    jobs.push({ label: `Searching research papers for ${clip(query, 40)}...`, run: () => openAlexProvider(query, base) });
    jobs.push({ label: `Looking up ${clip(query, 40)} on Wikipedia...`, run: () => wikipediaProvider(query, { smallModel: opts.smallModel, ...base }) });
    return jobs;
  }
  if (lq.category === 'tech') {
    jobs.push({ label: `Checking Hacker News for ${clip(query, 40)}...`, run: () => hnProvider(query, base) });
    jobs.push({ label: `Looking up ${clip(query, 40)} on Wikipedia...`, run: () => wikipediaProvider(query, { smallModel: opts.smallModel, ...base }) });
    return jobs;
  }
  jobs.push({ label: `Looking up ${clip(query, 40)} on Wikipedia...`, run: () => wikipediaProvider(query, { smallModel: opts.smallModel, ...base }) });
  return jobs;
}

/** Run the planned providers in parallel, assign citation numbers and merge results. */
export async function runProviderJobs(lq: LookupQuery, opts: { smallModel?: boolean; signal?: AbortSignal; timeoutMs?: number; onLabel?: (label: string) => void } = {}): Promise<ProviderRunResult> {
  const jobs = planJobs(lq, opts);
  const statusLabels = jobs.map((j) => j.label);
  // Emit the live activity lines before the network work starts.
  statusLabels.forEach((label) => { try { opts.onLabel?.(label); } catch { /* ignore UI errors */ } });
  const settled = await Promise.allSettled(jobs.map((j) => j.run()));
  const outcomes: ProviderOutcome[] = settled.map((s, i) => (
    s.status === 'fulfilled'
      ? s.value
      : { ok: false, provider: jobs[i]!.label, statusLabel: jobs[i]!.label, lines: [], sources: [], error: errText(s.reason) }
  ));
  const sources: WebCitation[] = [];
  const facts: string[] = [];
  const errors: string[] = [];
  let okCount = 0;
  for (const outcome of outcomes) {
    if (!outcome.ok) { if (outcome.error) errors.push(`${outcome.provider}: ${outcome.error}`); continue; }
    okCount += 1;
    const offset = sources.length;
    const block = outcome.lines.map((line, i) => {
      // Re-number local [n] references so citation numbers stay globally consistent.
      return line.replace(/^\[(\d+)\]/, (_m, n) => `[${Number(n) + offset || i + 1 + offset}]`);
    }).join('\n');
    facts.push(block);
    outcome.sources.forEach((s) => sources.push({ ...s, index: sources.length + 1 }));
  }
  return { ok: okCount > 0, category: lq.category, outcomes, statusLabels, sources, facts, errors };
}

export { COINS, asksForNews, extractUrl };
