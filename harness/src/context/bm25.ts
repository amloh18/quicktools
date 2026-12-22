/* Fast client-side BM25 ranking over attachment chunks. Pure functions, no DOM. */
import type { AttachmentChunk } from '../types';

const STOP = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'is', 'are', 'was', 'were', 'be', 'been',
  'with', 'as', 'at', 'by', 'from', 'this', 'that', 'these', 'those', 'it', 'its', 'i', 'you', 'we', 'they',
]);

export function tokenize(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u00c0-\u024f\u0900-\u097f]+/g, ' ')
    .split(' ')
    .filter((w) => w.length > 1 && !STOP.has(w));
}

export interface ScoredChunk {
  index: number;
  chunk: AttachmentChunk;
  score: number;
}

export class Bm25Index {
  private docs: string[][] = [];
  private df = new Map<string, number>();
  private avgLen = 1;

  constructor(private readonly chunks: AttachmentChunk[]) {
    let totalLen = 0;
    chunks.forEach((chunk) => {
      const tokens = chunk.tokens && chunk.tokens.length ? chunk.tokens : tokenize(chunk.text);
      chunk.tokens = tokens;
      this.docs.push(tokens);
      totalLen += tokens.length;
      new Set(tokens).forEach((t) => this.df.set(t, (this.df.get(t) || 0) + 1));
    });
    this.avgLen = chunks.length ? totalLen / chunks.length : 1;
  }

  search(query: string, topK = 4): ScoredChunk[] {
    const terms = tokenize(query);
    if (!terms.length || !this.docs.length) {
      // No usable query terms: return the first chunks (opening pages).
      return this.chunks.slice(0, topK).map((chunk, index) => ({ index, chunk, score: 0 }));
    }
    const N = this.docs.length;
    const k1 = 1.4;
    const b = 0.75;
    const scored: ScoredChunk[] = [];
    this.docs.forEach((tokens, index) => {
      const tf = new Map<string, number>();
      tokens.forEach((t) => tf.set(t, (tf.get(t) || 0) + 1));
      let score = 0;
      terms.forEach((term) => {
        const f = tf.get(term) || 0;
        if (!f) return;
        const df = this.df.get(term) || 0;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + b * (tokens.length / this.avgLen))));
      });
      if (score > 0) scored.push({ index, chunk: this.chunks[index]!, score });
    });
    scored.sort((x, y) => y.score - x.score);
    return scored.slice(0, topK);
  }
}

export function rankChunks(chunks: AttachmentChunk[], query: string, topK = 4): ScoredChunk[] {
  return new Bm25Index(chunks).search(query, topK);
}
