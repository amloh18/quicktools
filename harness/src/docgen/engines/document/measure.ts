/* Text measurement. Uses real loaded font metrics when a canvas is available,
   and a stable deterministic estimator in Node/tests. Layout never depends on the model. */
/* eslint-disable @typescript-eslint/no-explicit-any */

export interface TextMeasurer {
  readonly kind: 'canvas' | 'estimate';
  width(text: string, fontSize: number, weight?: number, family?: string): number;
}

function isWide(ch: string): boolean {
  return /[\u1100-\u11FF\u2E80-\uA4CF\uA960-\uA97F\uAC00-\uD7AF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/.test(ch);
}

function isCombining(ch: string): boolean {
  return /[\u0300-\u036f\u0900-\u0903\u093A-\u094F\u0A81-\u0A83\u0ABC-\u0ACD]/.test(ch) && !/[\u0904-\u0939\u0A85-\u0AB9]/.test(ch);
}

/** Deterministic width estimator (points) for Node and pre-font fallback. */
export function estimateTextWidth(text: string, fontSize: number, weight = 400): number {
  const s = String(text || '');
  let units = 0;
  for (const ch of s) {
    if (ch === '\t') { units += 2; continue; }
    if (ch === ' ') { units += 0.28; continue; }
    if (isCombining(ch)) { units += 0.05; continue; }
    if (isWide(ch)) { units += 1.0; continue; }
    if (/[ilI.,;:'!|]/.test(ch)) { units += 0.26; continue; }
    if (/[mwMW@#%&]/.test(ch)) { units += 0.82; continue; }
    if (/[A-Z]/.test(ch)) { units += 0.64; continue; }
    if (/[0-9]/.test(ch)) { units += 0.54; continue; }
    if (/[a-z]/.test(ch)) { units += 0.49; continue; }
    units += 0.55;
  }
  const weightFactor = weight >= 700 ? 1.06 : weight >= 600 ? 1.03 : 1;
  return units * fontSize * weightFactor;
}

export const ESTIMATE_MEASURER: TextMeasurer = {
  kind: 'estimate',
  width(text: string, fontSize: number, weight = 400): number {
    return estimateTextWidth(text, fontSize, weight);
  },
};

let cachedCanvas: any = null;
let cachedCtx: any = null;

/** Browser measurer backed by Canvas 2D text metrics using the actual loaded font. */
export function createCanvasMeasurer(fallbackFamily = 'sans-serif'): TextMeasurer {
  try {
    const doc = (globalThis as any).document;
    if (!doc || typeof doc.createElement !== 'function') return ESTIMATE_MEASURER;
    if (!cachedCanvas) cachedCanvas = doc.createElement('canvas');
    if (!cachedCtx && typeof cachedCanvas.getContext === 'function') cachedCtx = cachedCanvas.getContext('2d');
    if (!cachedCtx) return ESTIMATE_MEASURER;
  } catch {
    return ESTIMATE_MEASURER;
  }
  const cache = new Map<string, number>();
  return {
    kind: 'canvas',
    width(text: string, fontSize: number, weight = 400, family = fallbackFamily): number {
      const key = `${weight}|${fontSize}|${family}|${text}`;
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      try {
        cachedCtx.font = `${weight} ${fontSize}px ${family}`;
        const w = Number(cachedCtx.measureText(text).width);
        const value = Number.isFinite(w) && w > 0 ? w : estimateTextWidth(text, fontSize, weight);
        if (cache.size > 20000) cache.clear();
        cache.set(key, value);
        return value;
      } catch {
        return estimateTextWidth(text, fontSize, weight);
      }
    },
  };
}

/** Waits for web fonts to load (bounded) before measuring text in the browser. */
export async function waitForFonts(timeoutMs = 2000): Promise<boolean> {
  try {
    const fonts = (globalThis as any).document?.fonts;
    if (!fonts || !fonts.ready) return false;
    await Promise.race([
      fonts.ready,
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
    return true;
  } catch {
    return false;
  }
}

export interface WrappedLine {
  text: string;
  width: number;
}

/** Word-aware wrapping with long-compound-word breaking and preserved blank lines. */
export function wrapText(
  text: string,
  maxWidth: number,
  fontSize: number,
  measurer: TextMeasurer = ESTIMATE_MEASURER,
  weight = 400,
  family?: string,
): WrappedLine[] {
  const safeWidth = Math.max(1, maxWidth);
  const raw = String(text ?? '').replace(/\r\n?/g, '\n');
  const paragraphs = raw.split('\n');
  const out: WrappedLine[] = [];
  paragraphs.forEach((para) => {
    if (para.trim() === '') {
      out.push({ text: '', width: 0 });
      return;
    }
    const words = para.split(/(\s+)/).filter((w) => w !== '');
    let line = '';
    const flush = (): void => {
      const trimmed = line.replace(/\s+$/, '');
      out.push({ text: trimmed, width: measurer.width(trimmed, fontSize, weight, family) });
      line = '';
    };
    const appendWord = (word: string): void => {
      const candidate = line ? `${line}${word}` : word.trimStart();
      if (measurer.width(candidate, fontSize, weight, family) <= safeWidth) {
        line = candidate;
        return;
      }
      if (line.trim()) flush();
      const trimmedWord = word.trimStart();
      if (!trimmedWord) return;
      if (measurer.width(trimmedWord, fontSize, weight, family) <= safeWidth) {
        line = trimmedWord;
        return;
      }
      // Long compound word or URL: break by grapheme.
      let chunk = '';
      for (const ch of trimmedWord) {
        if (chunk && measurer.width(chunk + ch, fontSize, weight, family) > safeWidth) {
          out.push({ text: chunk, width: measurer.width(chunk, fontSize, weight, family) });
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      line = chunk;
    };
    words.forEach((w) => {
      if (/^\s+$/.test(w)) {
        if (line && !line.endsWith(' ')) line += ' ';
        return;
      }
      appendWord(w);
    });
    if (line.trim() || !out.length) flush();
  });
  return out.length ? out : [{ text: '', width: 0 }];
}

/** Reads intrinsic dimensions of an image source (data URL or URL). */
export async function imageDimensions(src: string, timeoutMs = 3000): Promise<{ width: number; height: number } | null> {
  try {
    const ImageCtor = (globalThis as any).Image;
    if (!ImageCtor) return null;
    return await new Promise((resolve) => {
      const img = new ImageCtor();
      let done = false;
      const finish = (val: { width: number; height: number } | null): void => {
        if (done) return;
        done = true;
        resolve(val);
      };
      const timer = setTimeout(() => finish(null), timeoutMs);
      img.onload = () => { clearTimeout(timer); finish({ width: img.naturalWidth || img.width || 0, height: img.naturalHeight || img.height || 0 }); };
      img.onerror = () => { clearTimeout(timer); finish(null); };
      img.src = src;
    });
  } catch {
    return null;
  }
}

export function measurerForBrowser(): TextMeasurer {
  return createCanvasMeasurer();
}
