/* Client-side web lookup types. Zero server, zero API keys, zero BYOK. */
import type { PrivacyMode, WebCitation, WebSearchMode } from '../../types';

export type { WebCitation, WebSearchMode, PrivacyMode };

export type WebLookupCategory =
  | 'url'
  | 'crypto'
  | 'fx'
  | 'weather'
  | 'news'
  | 'tech'
  | 'research'
  | 'general';

export interface CoinInfo {
  id: string;
  symbol: string;
  name: string;
  /** Binance base asset for the USDT fallback ticker. */
  binance: string;
}

export interface FxPair {
  base: string;
  quote: string;
  amount?: number;
}

export interface LookupQuery {
  original: string;
  /** Original text after follow-up stitching (before sanitizing for providers). */
  stitched: string;
  /** Sanitized query sent to providers (no personal data, <= 180 chars). */
  query: string;
  url?: string;
  category: WebLookupCategory;
  isFollowUp: boolean;
  asksNews: boolean;
  asksDetails: boolean;
  coin?: CoinInfo;
  fx?: FxPair;
  city?: string;
}

export interface ProviderOutcome {
  ok: boolean;
  provider: string;
  statusLabel: string;
  /** Numbered fact lines, ready for the grounding prompt. */
  lines: string[];
  sources: Array<Omit<WebCitation, 'index'>>;
  error?: string;
}

export interface WebLookupResult {
  ok: boolean;
  attempted: true;
  query: string;
  category: WebLookupCategory;
  sources: WebCitation[];
  /** Fact blocks collected from successful providers. */
  facts: string[];
  errors: string[];
  /** Short status labels shown in the UI while fetching. */
  statusLabels: string[];
  /** Short summary of what succeeded. */
  doneLabel: string;
}

export interface RunWebLookupInput {
  text: string;
  history?: string[];
  webMode?: WebSearchMode;
  privacyMode?: PrivacyMode;
  modelId?: string;
  paramB?: number;
  signal?: AbortSignal;
  onStatus?: (line: string) => void;
}
