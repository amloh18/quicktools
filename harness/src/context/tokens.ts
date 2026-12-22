/* Cheap token estimator and budget helpers for local models. */

/** Conservative estimate: about 4 characters per token for English, fewer for CJK. */
export function estimateTokens(text: string): number {
  const s = String(text || '');
  if (!s) return 0;
  let wide = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0x2e80 && code <= 0x9fff) wide += 1;
  }
  const rest = s.length - wide;
  return Math.ceil(wide / 1.6 + rest / 4);
}

/** Cut text to at most maxTokens (estimated). Keeps the start and adds an ellipsis. */
export function truncateToTokens(text: string, maxTokens: number): string {
  const s = String(text || '');
  if (maxTokens <= 0) return '';
  if (estimateTokens(s) <= maxTokens) return s;
  // Binary search on characters for the longest prefix within budget.
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (estimateTokens(s.slice(0, mid)) <= Math.max(1, maxTokens - 2)) lo = mid;
    else hi = mid - 1;
  }
  return `${s.slice(0, lo).trimEnd()}…`;
}

/** Keep the end of the text (most recent content) within budget. */
export function truncateTailToTokens(text: string, maxTokens: number): string {
  const s = String(text || '');
  if (maxTokens <= 0) return '';
  if (estimateTokens(s) <= maxTokens) return s;
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (estimateTokens(s.slice(s.length - mid)) <= Math.max(1, maxTokens - 2)) lo = mid;
    else hi = mid - 1;
  }
  return `…${s.slice(s.length - lo).trimStart()}`;
}

/** Context builder budget: 75% of the model context window. */
export function contextBudget(contextTokens: number): number {
  const window = Math.max(1024, Number(contextTokens) || 4096);
  return Math.floor(window * 0.75);
}
