/* Client-side web lookup orchestrator: privacy/toggle gate → follow-up stitching →
   keyless CORS providers → grounding prompt. No server, no API keys, no BYOK. */
import type { PrivacyMode, WebCitation, WebSearchMode } from '../../types';
import type { LookupQuery, RunWebLookupInput, WebLookupResult } from './types';
import { buildLookupQuery, shouldUseWebLookup, sanitizeQuery, stitchFollowUp, extractUrl, findCoin, findFxPair, findWeatherCity, detectCategory } from './queryBuilder';
import {
  clearWebCache, runProviderJobs, readUrlProvider, cryptoProvider, fxProvider, weatherProvider,
  gdeltNewsProvider, hnProvider, openAlexProvider, wikipediaProvider, resetWebLookupState,
  cacheSize, fetchJson, fetchText, WEB_TIMEOUT_MS, WEB_CACHE_TTL_MS, GDELT_THROTTLE_MS,
} from './providers';
import {
  buildWebGrounding, webTokenBudget, isSmallModel, modelParamsB, todayIso,
  WEB_FALLBACK_NOTE, SMALL_MODEL_TOKEN_CAP, LARGE_MODEL_TOKEN_CAP, UNTRUSTED_WEB_TAG, sanitizeUntrusted, groundingRulesText,
} from './groundingPrompt';

export * from './types';
export {
  buildLookupQuery, shouldUseWebLookup, sanitizeQuery, stitchFollowUp, extractUrl, isFollowUpPrompt,
  extractSubject, findCoin, findFxPair, findWeatherCity, detectCategory, looksLikeLocalTask, asksForNews, COINS, CURRENCY_CODES,
} from './queryBuilder';
export {
  runProviderJobs, readUrlProvider, cryptoProvider, fxProvider, weatherProvider, gdeltNewsProvider,
  hnProvider, openAlexProvider, wikipediaProvider, clearWebCache, resetWebLookupState, cacheSize,
  fetchJson, fetchText, WEB_TIMEOUT_MS, WEB_CACHE_TTL_MS, GDELT_THROTTLE_MS, JINA_NEWS_TIMEOUT_MS,
} from './providers';
export {
  buildWebGrounding, webTokenBudget, isSmallModel, modelParamsB, todayIso,
  WEB_FALLBACK_NOTE, SMALL_MODEL_TOKEN_CAP, LARGE_MODEL_TOKEN_CAP, UNTRUSTED_WEB_TAG, sanitizeUntrusted, groundingRulesText,
} from './groundingPrompt';

export interface WebLookupOutcome {
  attempted: boolean;
  blocked: boolean;
  /** True when at least one live provider returned data. */
  ok: boolean;
  lookup?: LookupQuery;
  result?: WebLookupResult;
  /** Non-empty when every provider failed or timed out. */
  fallbackNote?: string;
  sources: WebCitation[];
  grounding: ReturnType<typeof buildWebGrounding>;
}

export function webLookupAllowed(webMode: WebSearchMode | undefined, privacyMode: PrivacyMode | undefined): boolean {
  if (privacyMode === 'air-gapped') return false;
  return (webMode || 'auto') !== 'off';
}

/** Run the deterministic pre-search grounding pipeline for a user prompt. */
export async function runWebLookup(input: RunWebLookupInput): Promise<WebLookupOutcome> {
  const webMode: WebSearchMode = input.webMode || 'auto';
  const privacyMode: PrivacyMode = input.privacyMode || 'local-first';
  const history = input.history || [];
  const text = String(input.text || '').trim();
  const allowed = webLookupAllowed(webMode, privacyMode) && shouldUseWebLookup(text, { webMode, privacyMode, history });
  if (!allowed) {
    return {
      attempted: false,
      blocked: privacyMode === 'air-gapped' || webMode === 'off',
      ok: false,
      sources: [],
      grounding: buildWebGrounding(null, { modelId: input.modelId, paramB: input.paramB }),
    };
  }
  const lookup = buildLookupQuery(text, history, { webMode, privacyMode });
  // A lookup with no usable query, URL, coin, pair, city or subject cannot call a provider.
  const usable = Boolean(lookup.url || lookup.coin || lookup.fx || lookup.city || lookup.query || lookup.stitched);
  if (!usable) {
    return {
      attempted: false,
      blocked: false,
      ok: false,
      lookup,
      sources: [],
      grounding: buildWebGrounding(null, { modelId: input.modelId, paramB: input.paramB }),
    };
  }
  const smallModel = isSmallModel(input.modelId, input.paramB);
  const run = await runProviderJobs(lookup, { smallModel, signal: input.signal, timeoutMs: WEB_TIMEOUT_MS, onLabel: input.onStatus });
  const result: WebLookupResult = {
    ok: run.ok,
    attempted: true,
    query: lookup.url || lookup.query || lookup.stitched,
    category: lookup.category,
    sources: run.sources,
    facts: run.facts,
    errors: run.errors,
    statusLabels: run.statusLabels,
    doneLabel: run.ok ? `Checked ${run.sources.length} live source${run.sources.length === 1 ? '' : 's'}` : 'Live lookup failed',
  };
  const grounding = buildWebGrounding(result, { modelId: input.modelId, paramB: input.paramB });
  return {
    attempted: true,
    blocked: false,
    ok: result.ok,
    lookup,
    result,
    fallbackNote: result.ok ? undefined : WEB_FALLBACK_NOTE,
    sources: result.sources,
    grounding,
  };
}
