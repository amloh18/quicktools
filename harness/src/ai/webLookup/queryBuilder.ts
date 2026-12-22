/* Follow-up topic stitcher, query sanitizer and deterministic intent router.
   Privacy: only the sanitized query, ticker, city or pasted URL leaves the browser. */
import type { PrivacyMode, WebSearchMode } from '../../types';
import type { CoinInfo, FxPair, LookupQuery, WebLookupCategory } from './types';

export const COINS: CoinInfo[] = [
  { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', binance: 'BTC' },
  { id: 'ethereum', symbol: 'ETH', name: 'Ethereum', binance: 'ETH' },
  { id: 'solana', symbol: 'SOL', name: 'Solana', binance: 'SOL' },
  { id: 'cardano', symbol: 'ADA', name: 'Cardano', binance: 'ADA' },
  { id: 'dogecoin', symbol: 'DOGE', name: 'Dogecoin', binance: 'DOGE' },
  { id: 'ripple', symbol: 'XRP', name: 'XRP', binance: 'XRP' },
  { id: 'binancecoin', symbol: 'BNB', name: 'BNB', binance: 'BNB' },
  { id: 'polkadot', symbol: 'DOT', name: 'Polkadot', binance: 'DOT' },
  { id: 'litecoin', symbol: 'LTC', name: 'Litecoin', binance: 'LTC' },
  { id: 'tron', symbol: 'TRX', name: 'TRON', binance: 'TRX' },
  { id: 'chainlink', symbol: 'LINK', name: 'Chainlink', binance: 'LINK' },
  { id: 'avalanche-2', symbol: 'AVAX', name: 'Avalanche', binance: 'AVAX' },
  { id: 'shiba-inu', symbol: 'SHIB', name: 'Shiba Inu', binance: 'SHIB' },
  { id: 'stellar', symbol: 'XLM', name: 'Stellar', binance: 'XLM' },
  { id: 'the-open-network', symbol: 'TON', name: 'Toncoin', binance: 'TON' },
  { id: 'monero', symbol: 'XMR', name: 'Monero', binance: 'XMR' },
  { id: 'bitcoin-cash', symbol: 'BCH', name: 'Bitcoin Cash', binance: 'BCH' },
  { id: 'arbitrum', symbol: 'ARB', name: 'Arbitrum', binance: 'ARB' },
  { id: 'optimism', symbol: 'OP', name: 'Optimism', binance: 'OP' },
  { id: 'sui', symbol: 'SUI', name: 'Sui', binance: 'SUI' },
  { id: 'near', symbol: 'NEAR', name: 'NEAR Protocol', binance: 'NEAR' },
  { id: 'cosmos', symbol: 'ATOM', name: 'Cosmos', binance: 'ATOM' },
  { id: 'aptos', symbol: 'APT', name: 'Aptos', binance: 'APT' },
  { id: 'filecoin', symbol: 'FIL', name: 'Filecoin', binance: 'FIL' },
  { id: 'internet-computer', symbol: 'ICP', name: 'Internet Computer', binance: 'ICP' },
  { id: 'hedera-hashgraph', symbol: 'HBAR', name: 'Hedera', binance: 'HBAR' },
  { id: 'vechain', symbol: 'VET', name: 'VeChain', binance: 'VET' },
  { id: 'uniswap', symbol: 'UNI', name: 'Uniswap', binance: 'UNI' },
  { id: 'ethereum-classic', symbol: 'ETC', name: 'Ethereum Classic', binance: 'ETC' },
  { id: 'pepe', symbol: 'PEPE', name: 'Pepe', binance: 'PEPE' },
  { id: 'injective-protocol', symbol: 'INJ', name: 'Injective', binance: 'INJ' },
  { id: 'sei-network', symbol: 'SEI', name: 'Sei', binance: 'SEI' },
  { id: 'celestia', symbol: 'TIA', name: 'Celestia', binance: 'TIA' },
  { id: 'aave', symbol: 'AAVE', name: 'Aave', binance: 'AAVE' },
  { id: 'maker', symbol: 'MKR', name: 'Maker', binance: 'MKR' },
  { id: 'algorand', symbol: 'ALGO', name: 'Algorand', binance: 'ALGO' },
  { id: 'fantom', symbol: 'FTM', name: 'Fantom', binance: 'FTM' },
  { id: 'render-token', symbol: 'RNDR', name: 'Render', binance: 'RNDR' },
  { id: 'immutable-x', symbol: 'IMX', name: 'Immutable', binance: 'IMX' },
  { id: 'the-graph', symbol: 'GRT', name: 'The Graph', binance: 'GRT' },
  { id: 'fetch-ai', symbol: 'FET', name: 'Fetch.ai', binance: 'FET' },
  { id: 'kaspa', symbol: 'KAS', name: 'Kaspa', binance: 'KAS' },
  { id: 'bonk', symbol: 'BONK', name: 'Bonk', binance: 'BONK' },
  { id: 'crypto-com-chain', symbol: 'CRO', name: 'Cronos', binance: 'CRO' },
  { id: 'tether', symbol: 'USDT', name: 'Tether', binance: 'USDT' },
  { id: 'usd-coin', symbol: 'USDC', name: 'USD Coin', binance: 'USDC' },
];

/** Ambiguous ticker words (e.g. LINK, DOT) only match in uppercase or with a $ sign. */
const AMBIGUOUS_TICKERS = new Set(['OP', 'TON', 'SUI', 'NEAR', 'ATOM', 'APT', 'FIL', 'ICP', 'VET', 'UNI', 'ETC', 'SEI', 'TIA', 'MKR', 'FET', 'KAS', 'CRO', 'ADA', 'LINK', 'DOT', 'ARB', 'GRT', 'IMX']);

export const CURRENCY_CODES = [
  'USD', 'EUR', 'GBP', 'INR', 'JPY', 'AUD', 'CAD', 'CHF', 'CNY', 'SGD', 'AED', 'NZD', 'SEK', 'NOK', 'DKK',
  'PLN', 'CZK', 'HUF', 'RON', 'BGN', 'TRY', 'ZAR', 'BRL', 'MXN', 'KRW', 'HKD', 'THB', 'MYR', 'IDR', 'PHP',
  'ILS', 'ISK', 'CLP', 'COP', 'PEN', 'ARS', 'EGP', 'NGN', 'PKR', 'BDT', 'LKR', 'NPR', 'SAR', 'QAR', 'KWD',
  'BHD', 'OMR', 'RUB', 'UAH', 'VND', 'TWD',
];
const CURRENCY_SET = new Set(CURRENCY_CODES);

const LIVE_SIGNAL_RE = /\b(latest|today|today's|tonight|current(ly)?|right now|now|live|recent(ly)?|this (week|month|year)|news|headlines?|breaking|weather|forecast|temperature|rain(ing)?|humid(ity)?|price|prices|rate|rates|exchange|convert|market ?cap|24h|stats?|statistics|score|results?|winner|won|happened|going on|update[ds]?|release[ds]?|2025|2026|2027)\b/i;

const EXPLAIN_RE = /\b(what is|what are|what was|what's|who is|who was|who's|define|definition|meaning of|explain|tell me about|tell me the history)\b/i;

const LOCAL_TASK_RE = /\b(create|make|generate|build|draft|write|compose|rewrite|fix|translate|summari[sz]e|extract|convert (this|it|the) (text|file|document|pdf)|format|proofread|improve|edit)\b[^.?!]{0,60}\b(invoice|bill|payslip|salary slip|offer letter|joining letter|letter|agreement|nda|contract|policy|memo|notice|checklist|handover|proposal|resume|report|minutes|email|signature|document|doc|pdf|spreadsheet|sheet|excel|csv|table|rows?|columns?|text|paragraph|essay|post|message|summary|notes?)\b/i;

const NEWS_RE = /\b(news|headlines?|current events|what'?s going on|what happened|latest updates?|breaking|top stories)\b/i;
const DETAILS_RE = /\b(details?|summari[sz]e|summary|explain|what happened|tell me more|in depth|full story|read (it|the article|the page)|breakdown|overview)\b/i;
const RESEARCH_RE = /\b(paper|papers|research|study|studies|journal|arxiv|scholar|preprint|academic|published|lancet|nature|science|citations?|research paper)\b/i;
const TECH_RE = /\b(ai|a\.i\.|llm|llms|model|models|startup|tech|developer|dev|programming|framework|library|releases?|released|github|open.?source|hacker news|api|software|webgpu|wasm|webassembly|javascript|typescript|python|rust|golang|react|vue|kubernetes|docker|chip|gpu|nvidia|openai|anthropic|llama|qwen|gemini|claude|chatgpt|mcp|agent|agents)\b/i;
const WEATHER_RE = /\b(weather|temperature|forecast|rain|raining|humidity|wind|windy|snow|sunny|climate)\b/i;

const RELATIVE_START_RE = /^(what about|how about|and\s+(what|how)|what of|same for|tell me (more|the latest|latest)|any (news|updates?|latest)|latest (stats|statistics|news|numbers|price|updates?|data)|what happened|what'?s going on|what'?s new|more details|more info|explain (more|it)|summar(y|ize|ise) (it|that|this)|in (inr|usd|eur|gbp|jpy|aud|cad|aed|[a-z]{3})\b|what is it|how much is (it|that)|price\??|stats\??|news\??|updates\??|details\??|and\?*$)/i;

const FOLLOW_UP_CURRENCY_RE = /\b(?:in|to|into)\s+([A-Za-z]{3})\b/i;

/** Remove personal data and noise from the text sent to public providers. */
export function sanitizeQuery(raw: string): string {
  let s = String(raw || '');
  // URLs are handled separately by the URL reader; strip them from the search text.
  s = s.replace(/https?:\/\/[^\s<>"')]+/gi, ' ');
  // Emails, phone numbers, long IDs/account/card numbers, @handles.
  s = s.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, ' ');
  s = s.replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, ' ');
  s = s.replace(/\b\d{9,}\b/g, ' ');
  s = s.replace(/(^|\s)@[A-Za-z0-9_]{2,}/g, ' ');
  s = s.replace(/[\u0000-\u001f\u007f]/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  s = s.replace(/^[,.!?;:'"-]+|[,.!?;:'"-]+$/g, '').trim();
  if (s.length > 180) s = s.slice(0, 180).trimEnd();
  return s;
}

export function extractUrl(text: string): string | undefined {
  const m = /https?:\/\/[^\s<>"')]+/i.exec(String(text || ''));
  if (!m) return undefined;
  try {
    const u = new URL(m[0]);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

export function isFollowUpPrompt(text: string): boolean {
  const t = String(text || '').trim();
  if (!t) return false;
  if (extractUrl(t)) return false;
  if (RELATIVE_START_RE.test(t)) return true;
  const words = t.replace(/[?!.,]/g, ' ').split(/\s+/).filter(Boolean);
  // Short continuation like "latest stats", "Bitcoin?", "in INR?"
  if (words.length <= 4 && /\b(latest|stats?|news|now|today|price|rate|updates?|more|inr|usd|eur|why|how|when)\b/i.test(t)) return true;
  return false;
}

/** Pull the main subject from a previous user message. */
export function extractSubject(text: string): string {
  let s = String(text || '').trim();
  s = s.replace(/https?:\/\/[^\s<>"')]+/gi, ' ');
  s = s.replace(/^(hey|hi|hello|ok|okay|so|now|please|pls)\b[\s,]+/i, '');
  s = s.replace(/^(tell me|show me|give me|do you know|can you (tell|show|give|explain)( me)?|what (is|are|'s|was)|who (is|was)|how (is|are|does|did|about))\s+(the\s+)?/i, '');
  s = s.replace(/^(latest|current|today'?s|live|recent)\s+/i, '');
  s = s.replace(/\s+(news|updates?|price|prices|rate|rates|stats?|statistics|market cap|today|right now|now|headlines?)\s*$/i, '');
  s = s.replace(/[?!.]+$/g, '').trim();
  return s.slice(0, 90);
}

/** Stitch a short/relative follow-up with the active subject from previous user messages. */
export function stitchFollowUp(text: string, previousUserMessages: string[] = []): { text: string; isFollowUp: boolean } {
  const raw = String(text || '').trim();
  if (!raw || !previousUserMessages.length || !isFollowUpPrompt(raw)) return { text: raw, isFollowUp: false };
  let subject = '';
  for (let i = previousUserMessages.length - 1; i >= 0; i--) {
    const prev = String(previousUserMessages[i] || '').trim();
    if (!prev) continue;
    // Skip a previous message that was itself only a relative follow-up with no subject.
    if (RELATIVE_START_RE.test(prev) && prev.split(/\s+/).length <= 4) continue;
    const cand = extractSubject(prev);
    if (cand && cand.length > 1) { subject = cand; break; }
  }
  if (!subject) return { text: raw, isFollowUp: false };

  const cur = raw.replace(/^(and|so|ok(ay)?|now|please)[\s,]+/i, '').trim();
  // Currency-only follow-up: "what about in INR?" / "in EUR" / "to USD"
  const curOnly = FOLLOW_UP_CURRENCY_RE.exec(cur);
  if (curOnly && /^(what about|how about|and|in|to|into)|\b(in|to|into)\s+[a-z]{3}\b/i.test(raw)) {
    const code = curOnly[1]!.toUpperCase();
    if (CURRENCY_SET.has(code) && !/\b(to|in|into)\s+[a-z]{3}\b/i.test(subject)) {
      const merged = /^(what about|how about|and)/i.test(cur) ? `${subject} in ${code}` : `${subject} ${cur}`;
      return { text: merged.trim(), isFollowUp: true };
    }
  }
  const cleanedCur = cur.replace(/^(any)\s+/i, '').replace(/^what'?s$/i, 'news');
  const merged = /\b(news|updates?|stats?|statistics|latest|details?|happened|going on)\b/i.test(cleanedCur)
    ? `${subject} ${cleanedCur}`
    : `${subject} ${cleanedCur}`;
  return { text: merged.replace(/\s+/g, ' ').trim(), isFollowUp: true };
}

export function findCoin(text: string): CoinInfo | undefined {
  const s = String(text || '');
  const low = s.toLowerCase();
  // Full names first (longest match).
  const byName = [...COINS].sort((a, b) => b.name.length - a.name.length).find((c) => new RegExp(`\\b${c.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(low));
  if (byName) return byName;
  // "bitcoin cash" etc. handled above. Now tickers.
  for (const c of COINS) {
    const sym = c.symbol;
    const re = new RegExp(`(?:\\$${sym}\\b|\\b${sym}\\b)`, AMBIGUOUS_TICKERS.has(sym) ? '' : 'i');
    if (AMBIGUOUS_TICKERS.has(sym)) {
      if (new RegExp(`(?:\\$${sym}\\b|\\b${sym}\\b)`).test(s)) return c;
    } else if (re.test(s)) {
      // Avoid common-word collisions for 2-3 letter tickers in lowercase prose.
      if (sym.length <= 3 && new RegExp(`\\b${sym}\\b`).test(s) && !/\$\w|\b(price|rate|coin|crypto|ticker|usd|inr|stats?|market)\b/i.test(s)) {
        continue;
      }
      return c;
    }
  }
  return undefined;
}

export function findFxPair(text: string): FxPair | undefined {
  const raw = String(text || '');
  const amountMatch = /\b(\d[\d,]*(?:\.\d+)?)\s*(?:[A-Za-z]{3}|dollars?|euros?|pounds?|rupees?)\b/i.exec(raw);
  const amount = amountMatch ? Number(amountMatch[1]!.replace(/,/g, '')) : undefined;
  // Standard pair: "USD to INR", "100 EUR in USD", "usd/inr", "convert USD into INR".
  const re = /\b([A-Za-z]{3})\s*(?:to|into|in|\/|→|->|versus|vs\.?)\s*([A-Za-z]{3})\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const base = m[1]!.toUpperCase();
    const quote = m[2]!.toUpperCase();
    if (base !== quote && CURRENCY_SET.has(base) && CURRENCY_SET.has(quote)) return { base, quote, amount: Number.isFinite(amount) && amount! > 0 ? amount : undefined };
  }
  // Reversed phrasing: "exchange rate INR for USD"? Only accept explicit "rate <BASE> <QUOTE>" style.
  const compact = /\b(?:rate|convert|exchange)\b[^A-Za-z]{0,6}([A-Za-z]{3})[^A-Za-z]{1,6}([A-Za-z]{3})\b/i.exec(raw);
  if (compact) {
    const base = compact[1]!.toUpperCase();
    const quote = compact[2]!.toUpperCase();
    if (base !== quote && CURRENCY_SET.has(base) && CURRENCY_SET.has(quote)) return { base, quote, amount: Number.isFinite(amount) && amount! > 0 ? amount : undefined };
  }
  return undefined;
}

export function findWeatherCity(text: string): string | undefined {
  const s = String(text || '');
  if (!WEATHER_RE.test(s)) return undefined;
  const patterns = [
    /\b(?:weather|forecast|temperature|rain|raining|humidity|wind)\s+(?:today\s+|right now\s+|now\s+)?(?:in|for|at|of)\s+([A-Za-z][A-Za-z'’.-]+(?:\s+[A-Za-z][A-Za-z'’.-]+){0,2})/i,
    /\b(?:in|for|at)\s+([A-Z][A-Za-z'’.-]+(?:\s+[A-Z][A-Za-z'’.-]+){0,2})\s+(?:weather|forecast|temperature|rain|humidity)\b/,
    /\b(?:weather|forecast)\s+(?:today\s+|now\s+)?([A-Z][A-Za-z'’.-]+(?:\s+[A-Z][A-Za-z'’.-]+){0,2})\b/,
  ];
  for (const re of patterns) {
    const m = re.exec(s);
    if (!m) continue;
    let city = m[1]!.replace(/\b(today|now|tomorrow|this week|please|currently|right now|weather|forecast)\b/gi, '').replace(/\s+/g, ' ').trim();
    if (city && !/^(the|a|an|it|there|here|today|now|tomorrow)$/i.test(city)) return city.slice(0, 60);
  }
  return undefined;
}

export function looksLikeLocalTask(text: string): boolean {
  return LOCAL_TASK_RE.test(String(text || ''));
}

export function asksForNews(text: string): boolean {
  return NEWS_RE.test(String(text || ''));
}

/** Deterministic category router. */
export function detectCategory(text: string): WebLookupCategory {
  const s = String(text || '');
  if (extractUrl(s)) return 'url';
  if (findFxPair(s) && !/\bcoin|crypto|bitcoin|ethereum/i.test(s)) return 'fx';
  if (findCoin(s) && (LIVE_SIGNAL_RE.test(s) || /\b(bitcoin|ethereum|solana|dogecoin|cardano|xrp|bnb|usdt|usdc)\b/i.test(s) || /\$[A-Za-z]{2,5}\b/.test(s))) return 'crypto';
  if (findWeatherCity(s)) return 'weather';
  if (RESEARCH_RE.test(s)) return 'research';
  if (asksForNews(s) && !TECH_RE.test(s.replace(/\b(ai|api)\b/gi, ''))) return 'news';
  if (TECH_RE.test(s)) {
    if (EXPLAIN_RE.test(s) && !LIVE_SIGNAL_RE.test(s)) return 'general';
    return 'tech';
  }
  if (asksForNews(s)) return 'news';
  return 'general';
}

export interface BuildLookupQueryOptions {
  webMode?: WebSearchMode;
  privacyMode?: PrivacyMode;
  requiresWeb?: boolean;
}

/** Merge follow-ups, detect category and sanitize the provider query. */
export function buildLookupQuery(text: string, history: string[] = [], opts: BuildLookupQueryOptions = {}): LookupQuery {
  const original = String(text || '').trim();
  const stitchedInfo = stitchFollowUp(original, history);
  const stitched = stitchedInfo.text;
  const url = extractUrl(stitched) || extractUrl(original);
  const category: WebLookupCategory = url ? 'url' : detectCategory(stitched);
  const asksNews = asksForNews(stitched) || /\bwhat'?s going on\b/i.test(stitched);
  const asksDetails = DETAILS_RE.test(original) || DETAILS_RE.test(stitched);
  const coin = category === 'crypto' ? findCoin(stitched) : undefined;
  const fx = category === 'fx' ? findFxPair(stitched) : undefined;
  const city = category === 'weather' ? findWeatherCity(stitched) : undefined;
  // Query sent to search providers: remove the URL and filler words, then sanitize personal data.
  const query = url ? '' : sanitizeQuery(stitched);
  void opts;
  return {
    original,
    stitched,
    query,
    url,
    category,
    isFollowUp: stitchedInfo.isFollowUp,
    asksNews,
    asksDetails,
    coin,
    fx,
    city,
  };
}

/**
 * Privacy + toggle gate. Air-gapped always blocks web lookup.
   `Off` never fetches. `On` checks live data for any question. `Auto` fetches when
   the prompt needs live facts or is a general knowledge question.
 */
export function shouldUseWebLookup(
  text: string,
  opts: { webMode?: WebSearchMode; privacyMode?: PrivacyMode; history?: string[] } = {},
): boolean {
  const webMode: WebSearchMode = opts.webMode || 'auto';
  const privacy = opts.privacyMode || 'local-first';
  if (privacy === 'air-gapped' || webMode === 'off') return false;
  const raw = String(text || '').trim();
  if (!raw) return false;
  const merged = stitchFollowUp(raw, opts.history || []);
  const stitched = merged.text;
  const url = extractUrl(raw) || extractUrl(stitched);
  if (url) return true;
  const local = looksLikeLocalTask(raw) || looksLikeLocalTask(stitched);
  const explicitSignal = LIVE_SIGNAL_RE.test(stitched) || Boolean(findWeatherCity(stitched)) || Boolean(findCoin(stitched) && /\b(price|rate|stats?|market|value|worth|trading|chart|how much|coin|crypto|ticker|usd|inr)\b/i.test(stitched));
  const fxPair = findFxPair(stitched);
  if (local && !explicitSignal && !fxPair) return false;
  if (webMode === 'on') return true;
  if (fxPair) return true;
  if (explicitSignal) return true;
  if (NEWS_RE.test(stitched) || RESEARCH_RE.test(stitched) || TECH_RE.test(stitched)) return true;
  // Short follow-ups inherit the previous topic's web need.
  if (merged.isFollowUp) {
    const prev = (opts.history || []).slice(-1)[0] || '';
    if (prev && (LIVE_SIGNAL_RE.test(prev) || NEWS_RE.test(prev) || RESEARCH_RE.test(prev) || TECH_RE.test(prev) || Boolean(findCoin(prev) || findWeatherCity(prev) || findFxPair(prev)))) return true;
    if (detectCategory(stitched) !== 'general') return true;
  }
  // General knowledge questions (what is / who is / explain / tell me about) use Wikipedia.
  if (EXPLAIN_RE.test(stitched) && !/^\/|\b(this|that|it|above|below)\b/i.test(stitched)) return true;
  // A question mark with a named subject (not local task text) benefits from the Wikipedia fallback.
  if (/\?$/.test(raw) && raw.split(/\s+/).length >= 3 && /[A-Z][a-z]{2,}/.test(raw)) return true;
  return false;
}
