/* Aspect-locked media slots: stable placeholder before an asset arrives, deterministic crop math,
   and WCAG-based scrim text colour. No mandatory external image provider. */
import type { MediaAsset, MediaSlot } from '../core/ir';
import { contrastRatio, relativeLuminance, parseHexColor } from '../design/theme';
import { escapeHtml } from '../../util/misc';

export interface MediaBox { x: number; y: number; width: number; height: number }

/** Fits an aspect-locked image in a box, preserving aspect ratio for cover/contain. */
export function fitMediaBox(container: { width: number; height: number }, aspectRatio: number, fit: 'cover' | 'contain'): MediaBox {
  const ratio = Math.max(0.05, aspectRatio || 1);
  const cw = Math.max(1, container.width);
  const ch = Math.max(1, container.height);
  if (fit === 'cover') {
    // Cover fills the entire box; source is cropped.
    return { x: 0, y: 0, width: cw, height: ch };
  }
  const targetRatio = cw / ch;
  if (ratio > targetRatio) {
    const w = cw;
    const h = w / ratio;
    return { x: 0, y: (ch - h) / 2, width: w, height: h };
  }
  const h = ch;
  const w = h * ratio;
  return { x: (cw - w) / 2, y: 0, width: w, height: h };
}

/** Source crop rectangle (normalized 0..1) for an image of imageAspect inside cover boxAspect. */
export function coverCrop(imageAspect: number, boxAspect: number): { x: number; y: number; w: number; h: number } {
  const ia = Math.max(0.05, imageAspect || 1);
  const ba = Math.max(0.05, boxAspect || 1);
  if (Math.abs(ia - ba) < 1e-6) return { x: 0, y: 0, w: 1, h: 1 };
  if (ia > ba) {
    // Image is wider: crop left/right equally.
    const w = ba / ia;
    return { x: (1 - w) / 2, y: 0, w, h: 1 };
  }
  const h = ia / ba;
  return { x: 0, y: (1 - h) / 2, w: 1, h };
}

/** Reserves a stable slot before the asset arrives. Missing assets keep the aspect-locked placeholder. */
export function createMediaSlot(input: Partial<MediaSlot> & { aspectRatio?: number } = {}): MediaSlot {
  const aspect = input.aspectRatio && input.aspectRatio > 0 ? input.aspectRatio : 16 / 9;
  return {
    aspectRatio: aspect,
    fit: input.fit || 'cover',
    ...(input.assetId ? { assetId: input.assetId } : {}),
    ...(input.query ? { query: input.query } : {}),
    ...(input.caption ? { caption: input.caption } : {}),
    loading: input.loading ?? !input.assetId,
  };
}

export function slotHeightForWidth(slot: MediaSlot, width: number): number {
  return Math.max(1, width) / Math.max(0.05, slot.aspectRatio || 1);
}

/** Picks accessible text colour over an arbitrary background/scrim. */
export function scrimTextColor(backgroundHex: string, dark = '#111111', light = '#ffffff'): { color: string; ratio: number } {
  const bg = parseHexColor(backgroundHex) ? backgroundHex : '#7a7a7a';
  const cDark = contrastRatio(bg, dark);
  const cLight = contrastRatio(bg, light);
  const color = cDark >= cLight ? dark : light;
  return { color, ratio: Math.max(cDark, cLight) };
}

/** Blends two hex colours (t=0 → a, t=1 → b). */
export function mixHex(a: string, b: string, t: number): string {
  const ca = parseHexColor(a) || [0, 0, 0];
  const cb = parseHexColor(b) || [255, 255, 255];
  const k = Math.max(0, Math.min(1, t));
  const mix = (i: number) => Math.round(ca[i]! + (cb[i]! - ca[i]!) * k);
  return `#${[0, 1, 2].map((i) => mix(i).toString(16).padStart(2, '0')).join('')}`;
}

export interface MediaSlotHtmlOptions {
  width?: number;
  asset?: MediaAsset | null;
  alt?: string;
}

/** Safe HTML for a preview/export media slot. Always keeps the reserved aspect-ratio box. */
export function renderMediaSlotHtml(slot: MediaSlot, opts: MediaSlotHtmlOptions = {}): string {
  const aspect = Math.max(0.05, slot.aspectRatio || 16 / 9);
  const asset = opts.asset || null;
  const caption = slot.caption ? `<figcaption>${escapeHtml(slot.caption)}</figcaption>` : '';
  if (asset && asset.dataUrl) {
    const objectFit = slot.fit === 'contain' ? 'contain' : 'cover';
    return `<figure class="dg-media" style="aspect-ratio:${aspect.toFixed(4)};margin:0"><img src="${escapeHtml(asset.dataUrl)}" alt="${escapeHtml(opts.alt || asset.alt || slot.query || '')}" style="width:100%;height:100%;object-fit:${objectFit};display:block" loading="lazy" />${caption}</figure>`;
  }
  const label = slot.query ? `Image: ${slot.query}` : 'Image placeholder';
  const state = slot.loading ? 'Loading image…' : 'Image not available';
  return `<figure class="dg-media dg-media-empty" style="aspect-ratio:${aspect.toFixed(4)};margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#f4f4f0;border:1px dashed #c9c5b9;border-radius:6px;color:#6b665b;font:12px/1.4 Arial,sans-serif;text-align:center;padding:8px" data-media-placeholder="true" aria-label="${escapeHtml(label)}"><span>${escapeHtml(label)}</span><small>${escapeHtml(state)}</small>${caption}</figure>`;
}

/** Computes accessible overlay text colour on top of an image using an average dark scrim. */
export function overlayScrim(bgHex: string, scrimStrength = 0.55): { scrim: string; color: string; ratio: number } {
  const scrim = mixHex(bgHex || '#333333', '#000000', scrimStrength);
  const picked = scrimTextColor(scrim);
  return { scrim, color: picked.color, ratio: picked.ratio };
}

export function luminanceFor(hex: string): number {
  return relativeLuminance(hex);
}
