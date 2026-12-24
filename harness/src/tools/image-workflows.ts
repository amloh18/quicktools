/* Image Studio composite workflow + tool definition.
   Classical operations use Canvas only in the browser:
   crop, resize, stitch, compress, strip_metadata, erase_object.
   AI operations go through the vision worker with the resource scheduler:
   remove_bg (briaai/RMBG-1.4) and upscale (Xenova/swin2SR-classical-sr-x2-64).
   Every operation is non-destructive: the original attachment is never modified. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { ArtifactCard, AttachmentRecord } from '../types';
import type { ToolContext } from './runtime';
import type { ToolDef, ToolResult } from './types';
import type { ImageBatchArgs, ImageProcessArgs } from './schemas';
import { imageBatchSchema, imageStudioProcessSchema } from './schemas';
import { aspectCropRect, fitDimensions } from '../context/attachment-utils';
import { base64ToBytes, blobToDataUrl, bytesToBase64, bytesToDataUrl, dataUrlToBlob, newId, safeFileName, zipStore } from '../util/misc';

const OP_LABELS: Record<ImageProcessArgs['op'], string> = {
  crop: 'Crop',
  resize: 'Resize',
  stitch: 'Stitch',
  compress: 'Compress',
  convert: 'Convert format',
  thumbnail: 'Thumbnail',
  strip_metadata: 'Strip metadata',
  remove_bg: 'Remove background',
  erase_object: 'Erase object',
  upscale: 'Upscale 2×',
};

const VISION_TASKS: Partial<Record<ImageProcessArgs['op'], { modelId: string; task: string; sizeMB: number }>> = {
  remove_bg: { modelId: 'briaai/RMBG-1.4', task: 'remove_bg', sizeMB: 44 },
  upscale: { modelId: 'Xenova/swin2SR-classical-sr-x2-64', task: 'upscale', sizeMB: 48 },
};

/* ------------------------------- canvas helpers ------------------------------- */

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function ctx2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('Canvas is not available in this browser.');
  return g;
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('The image could not be encoded.'));
    }, mime, quality);
  });
}

async function loadBitmap(blob: Blob): Promise<{ width: number; height: number; source: CanvasImageSource; close: () => void }> {
  try {
    const bitmap = await createImageBitmap(blob);
    return { width: bitmap.width, height: bitmap.height, source: bitmap, close: () => { try { bitmap.close(); } catch { /* ignore */ } } };
  } catch {
    // Fallback for browsers without createImageBitmap for this format.
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('The image could not be decoded.'));
        el.src = url;
      });
      return { width: img.naturalWidth, height: img.naturalHeight, source: img, close: () => URL.revokeObjectURL(url) };
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
  }
}

function drawFitted(g: CanvasRenderingContext2D, source: CanvasImageSource, w: number, h: number, dx: number, dy: number): void {
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, dx, dy, w, h);
}

/* --------------------------- classical erase fill --------------------------- */
/* Deterministic neighbour diffusion fill (no AI model): the region starts from the
   average ring colour and relaxes towards its surroundings, keeping the outside fixed. */
export async function eraseRegionFill(canvas: HTMLCanvasElement, regionNorm: { x: number; y: number; w: number; h: number }): Promise<void> {
  const g = ctx2d(canvas);
  const W = canvas.width;
  const H = canvas.height;
  const rx = Math.max(0, Math.min(W - 1, Math.round(regionNorm.x * W)));
  const ry = Math.max(0, Math.min(H - 1, Math.round(regionNorm.y * H)));
  const rw = Math.max(1, Math.min(W - rx, Math.round(regionNorm.w * W)));
  const rh = Math.max(1, Math.min(H - ry, Math.round(regionNorm.h * H)));
  const image = g.getImageData(0, 0, W, H);
  const orig = image.data;
  // Sample a ring around the region for the starting colour.
  let sr = 0; let sg = 0; let sb = 0; let n = 0;
  const ring = 2;
  for (let y = Math.max(0, ry - ring); y < Math.min(H, ry + rh + ring); y++) {
    for (let x = Math.max(0, rx - ring); x < Math.min(W, rx + rw + ring); x++) {
      if (x >= rx && x < rx + rw && y >= ry && y < ry + rh) continue;
      const i = (y * W + x) * 4;
      sr += orig[i]!; sg += orig[i + 1]!; sb += orig[i + 2]!; n += 1;
    }
  }
  const avgR = n ? sr / n : 128;
  const avgG = n ? sg / n : 128;
  const avgB = n ? sb / n : 128;
  const cur = new Float32Array(rw * rh * 3);
  for (let j = 0; j < rh; j++) {
    for (let i = 0; i < rw; i++) {
      const k = (j * rw + i) * 3;
      cur[k] = avgR; cur[k + 1] = avgG; cur[k + 2] = avgB;
    }
  }
  const sample = (x: number, y: number, out: Float32Array, k: number): void => {
    if (x < rx || x >= rx + rw || y < ry || y >= ry + rh) {
      const p = (Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))) * 4;
      out[k] = orig[p]!; out[k + 1] = orig[p + 1]!; out[k + 2] = orig[p + 2]!;
    } else {
      const q = ((y - ry) * rw + (x - rx)) * 3;
      out[k] = cur[q]!; out[k + 1] = cur[q + 1]!; out[k + 2] = cur[q + 2]!;
    }
  };
  const next = new Float32Array(cur.length);
  const passes = 28;
  const neighbors = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
  const tmp = new Float32Array(3);
  for (let pass = 0; pass < passes; pass++) {
    for (let j = 0; j < rh; j++) {
      for (let i = 0; i < rw; i++) {
        const k = (j * rw + i) * 3;
        let r = 0; let gg = 0; let b = 0;
        for (const [dx, dy] of neighbors) {
          sample(rx + i + dx, ry + j + dy, tmp, 0);
          r += tmp[0]!; gg += tmp[1]!; b += tmp[2]!;
        }
        next[k] = r / 4; next[k + 1] = gg / 4; next[k + 2] = b / 4;
      }
    }
    cur.set(next);
  }
  for (let j = 0; j < rh; j++) {
    for (let i = 0; i < rw; i++) {
      const p = ((ry + j) * W + (rx + i)) * 4;
      const k = (j * rw + i) * 3;
      orig[p] = Math.round(cur[k]!);
      orig[p + 1] = Math.round(cur[k + 1]!);
      orig[p + 2] = Math.round(cur[k + 2]!);
      orig[p + 3] = 255;
    }
  }
  g.putImageData(image, 0, 0);
}

/* ------------------------------ classical ops ------------------------------ */

export interface RenderedImage {
  blob: Blob;
  width: number;
  height: number;
  mime: string;
  note: string;
}

export async function runClassicalOp(op: ImageProcessArgs['op'], sources: Blob[], args: ImageProcessArgs): Promise<RenderedImage> {
  if (op === 'stitch') {
    if (sources.length < 2) throw new Error('Stitching needs at least two images.');
    const items = [] as Array<{ w: number; h: number; source: CanvasImageSource; close: () => void }>;
    try {
      for (const blob of sources) {
        const bmp = await loadBitmap(blob);
        items.push({ w: bmp.width, h: bmp.height, source: bmp.source, close: bmp.close });
      }
      const direction = args.direction || 'vertical';
      const gap = 8;
      const totalW = direction === 'horizontal' ? items.reduce((s, it) => s + it.w, 0) + gap * (items.length - 1) : Math.max(...items.map((it) => it.w));
      const totalH = direction === 'horizontal' ? Math.max(...items.map((it) => it.h)) : items.reduce((s, it) => s + it.h, 0) + gap * (items.length - 1);
      const canvas = makeCanvas(totalW, totalH);
      const g = ctx2d(canvas);
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, canvas.width, canvas.height);
      let cursor = 0;
      for (const it of items) {
        if (direction === 'horizontal') {
          drawFitted(g, it.source, it.w, it.h, cursor, Math.round((totalH - it.h) / 2));
          cursor += it.w + gap;
        } else {
          drawFitted(g, it.source, it.w, it.h, Math.round((totalW - it.w) / 2), cursor);
          cursor += it.h + gap;
        }
      }
      const blob = await canvasToBlob(canvas, 'image/png');
      return { blob, width: canvas.width, height: canvas.height, mime: 'image/png', note: `${items.length} images, ${direction}` };
    } finally {
      items.forEach((it) => it.close());
    }
  }
  const srcBlob = sources[0];
  if (!srcBlob) throw new Error('Attach an image first.');
  const bmp = await loadBitmap(srcBlob);
  try {
    const { width: W, height: H, source } = bmp;
    if (op === 'crop') {
      let rect = { x: 0, y: 0, w: W, h: H };
      if (args.aspect) rect = aspectCropRect(W, H, args.aspect);
      else if (args.region) {
        rect = {
          x: Math.round(args.region.x * W),
          y: Math.round(args.region.y * H),
          w: Math.max(1, Math.round(args.region.w * W)),
          h: Math.max(1, Math.round(args.region.h * H)),
        };
      } else if (args.width && args.height) {
        rect = aspectCropRect(W, H, args.width / args.height);
      } else {
        // Default: trim 10% from each side.
        rect = { x: Math.round(W * 0.1), y: Math.round(H * 0.1), w: Math.max(1, Math.round(W * 0.8)), h: Math.max(1, Math.round(H * 0.8)) };
      }
      const canvas = makeCanvas(rect.w, rect.h);
      const g = ctx2d(canvas);
      g.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
      const blob = await canvasToBlob(canvas, 'image/png');
      return { blob, width: canvas.width, height: canvas.height, mime: 'image/png', note: args.aspect ? `aspect ${args.aspect}` : 'pixels cropped' };
    }
    if (op === 'resize') {
      let targetW = args.width || 0;
      let targetH = args.height || 0;
      if (!targetW && !targetH) targetW = 1024;
      let outW: number;
      let outH: number;
      if (targetW && targetH) { outW = targetW; outH = targetH; }
      else {
        const fit = fitDimensions(W, H, targetW || undefined, targetH || undefined, true);
        outW = fit.width; outH = fit.height;
      }
      const canvas = makeCanvas(outW, outH);
      const g = ctx2d(canvas);
      drawFitted(g, source, outW, outH, 0, 0);
      const blob = await canvasToBlob(canvas, 'image/png');
      return { blob, width: outW, height: outH, mime: 'image/png', note: `${W}×${H} → ${outW}×${outH}` };
    }
    if (op === 'compress') {
      const mime = 'image/jpeg';
      const canvas = makeCanvas(W, H);
      const g = ctx2d(canvas);
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, W, H);
      drawFitted(g, source, W, H, 0, 0);
      const targetBytes = args.maxKB ? args.maxKB * 1024 : 0;
      let quality = Math.max(0.1, Math.min(1, args.quality ?? 0.85));
      let blob = await canvasToBlob(canvas, mime, quality);
      if (targetBytes && blob.size > targetBytes) {
        // Binary search on quality, then downscale if quality alone cannot reach the target.
        let lo = 0.2;
        let hi = quality;
        let best = blob;
        for (let i = 0; i < 6; i++) {
          const mid = (lo + hi) / 2;
          const attempt = await canvasToBlob(canvas, mime, mid);
          if (attempt.size <= targetBytes) { best = attempt; lo = mid; } else { hi = mid; }
        }
        blob = best;
        let scale = 0.85;
        let curW = W;
        let curH = H;
        for (let step = 0; step < 4 && blob.size > targetBytes; step++) {
          curW = Math.max(32, Math.round(curW * scale));
          curH = Math.max(32, Math.round(curH * scale));
          const small = makeCanvas(curW, curH);
          const sg = ctx2d(small);
          sg.fillStyle = '#ffffff';
          sg.fillRect(0, 0, curW, curH);
          drawFitted(sg, source, curW, curH, 0, 0);
          lo = 0.3; hi = 0.8;
          blob = await canvasToBlob(small, mime, hi);
          for (let i = 0; i < 5; i++) {
            const mid = (lo + hi) / 2;
            const attempt = await canvasToBlob(small, mime, mid);
            if (attempt.size <= targetBytes) { blob = attempt; lo = mid; } else { hi = mid; }
          }
          scale = Math.max(0.6, scale - 0.12);
        }
        return {
          blob,
          width: blob.size <= targetBytes && curW !== W ? curW : W,
          height: blob.size <= targetBytes && curH !== H ? curH : H,
          mime,
          note: `${Math.max(1, Math.round(blob.size / 1024))} KB (target ${args.maxKB} KB, quality ${quality.toFixed(2)} → ${Math.round(quality * 100) / 100})`,
        };
      }
      return {
        blob, width: W, height: H, mime,
        note: `${Math.max(1, Math.round(blob.size / 1024))} KB · quality ${Math.round(quality * 100)}%`,
      };
    }
    if (op === 'convert' || op === 'thumbnail') {
      const fmt = (args.format || (op === 'thumbnail' ? 'webp' : 'webp')).toLowerCase();
      const mime = fmt === 'jpg' || fmt === 'jpeg' ? 'image/jpeg' : fmt === 'png' ? 'image/png' : 'image/webp';
      let outW = W;
      let outH = H;
      if (op === 'thumbnail' && !args.width && !args.height) {
        const fit = fitDimensions(W, H, 320, 320, true);
        outW = fit.width;
        outH = fit.height;
      } else if (args.width || args.height) {
        const fit = fitDimensions(W, H, args.width || undefined, args.height || undefined, true);
        outW = fit.width;
        outH = fit.height;
      }
      const canvas = makeCanvas(outW, outH);
      const g = ctx2d(canvas);
      if (mime === 'image/jpeg') {
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, outW, outH);
      }
      drawFitted(g, source, outW, outH, 0, 0);
      const quality = Math.max(0.1, Math.min(1, args.quality ?? 0.88));
      const blob = await canvasToBlob(canvas, mime, mime === 'image/png' ? undefined : quality);
      return {
        blob,
        width: outW,
        height: outH,
        mime,
        note: `${fmt.toUpperCase()} · ${outW}×${outH}`,
      };
    }
    if (op === 'strip_metadata') {
      // Redrawing on a fresh canvas drops EXIF, GPS, XMP and comments.
      const canvas = makeCanvas(W, H);
      const g = ctx2d(canvas);
      drawFitted(g, source, W, H, 0, 0);
      const blob = await canvasToBlob(canvas, 'image/png');
      return { blob, width: W, height: H, mime: 'image/png', note: 'EXIF, GPS and XMP removed' };
    }
    if (op === 'erase_object') {
      const region = args.region || { x: 0.36, y: 0.32, w: 0.28, h: 0.3 };
      const canvas = makeCanvas(W, H);
      const g = ctx2d(canvas);
      g.drawImage(source, 0, 0);
      await eraseRegionFill(canvas, region);
      const blob = await canvasToBlob(canvas, 'image/png');
      return { blob, width: W, height: H, mime: 'image/png', note: 'local patch fill (classic, no AI)' };
    }
    throw new Error(`Unsupported operation: ${op}`);
  } finally {
    bmp.close();
  }
}

/* ------------------------------ vision worker ------------------------------ */

async function runVisionOp(op: 'remove_bg' | 'upscale', sourceBlob: Blob, ctx: ToolContext): Promise<{ blob: Blob; note: string }> {
  const task = VISION_TASKS[op]!;
  const scheduler = ctx.runtime.scheduler;
  const cached = await scheduler.isCached(task.modelId);
  if (ctx.privacyMode === 'air-gapped' && !cached) {
    throw new Error(`The vision model ${task.modelId} is not cached in this browser. Air-gapped mode blocks model downloads. Open Image Studio with another privacy mode once to cache it, or switch to Local-first.`);
  }
  const bytes = new Uint8Array(await sourceBlob.arrayBuffer());
  const imageDataUrl = `data:${sourceBlob.type || 'image/png'};base64,${bytesToBase64(bytes)}`;
  ctx.onStep?.({
    label: cached ? `${OP_LABELS[op]}: waking the local vision model` : `${OP_LABELS[op]}: downloading the vision model (${task.sizeMB} MB, once)`,
    status: 'running',
  });
  await scheduler.prepareVisionSlot();
  const res = (await scheduler.runTask('vision', {
    modelId: task.modelId,
    runtime: 'transformers',
    preferDevice: 'webgpu',
    payload: { task: task.task, imageDataUrl, timeoutMs: 180000 },
    signal: ctx.signal,
    onProgress: (p) => {
      ctx.onStep?.({ label: `${OP_LABELS[op]}: loading vision model`, status: 'running', detail: p.percent ? `${Math.round(p.percent)}%` : undefined });
    },
    onStatus: () => { /* stage text comes from progress */ },
  })) as { dataUrl?: string; mime?: string; bytes?: number } | null;
  if (!res || typeof res.dataUrl !== 'string' || !res.dataUrl.startsWith('data:image/')) {
    throw new Error('The vision model did not return an image.');
  }
  const blob = await dataUrlToBlob(res.dataUrl);
  return { blob, note: 'processed on this device' };
}

/* ------------------------------- workflow ------------------------------- */

function pickSources(args: ImageProcessArgs, ctx: ToolContext): AttachmentRecord[] {
  const images = ctx.attachments.filter((a) => a.manifest.kind === 'image' && a.file);
  const resolve = (id: string): AttachmentRecord | null => {
    const found = images.find((a) => a.manifest.id === id) || images.find((a) => a.manifest.name === id);
    if (found) return found;
    const any = ctx.attachments.find((a) => a.manifest.id === id || a.manifest.name === id);
    return any && any.manifest.kind === 'image' ? any : null;
  };
  if (args.op === 'stitch') {
    if (args.attachmentIds && args.attachmentIds.length) {
      return args.attachmentIds.map((id) => resolve(id)).filter((a): a is AttachmentRecord => Boolean(a));
    }
    if (args.attachmentId) {
      const one = resolve(args.attachmentId);
      return one ? [one] : [];
    }
    return images;
  }
  if (args.attachmentId) {
    const one = resolve(args.attachmentId);
    return one ? [one] : [];
  }
  return images.slice(0, 1);
}

export async function imageStudioProcess(args: ImageProcessArgs, ctx: ToolContext): Promise<ToolResult> {
  const op = args.op;
  const label = OP_LABELS[op];
  let sources: AttachmentRecord[];
  try {
    sources = pickSources(args, ctx);
  } catch (err) {
    return { ok: false, summary: 'Could not read the attachment.', error: String((err as Error)?.message || err) };
  }
  if (!sources.length) {
    return {
      ok: false,
      summary: 'No image is attached. Attach an image with the + Attach button, then try again.',
      error: 'no_image',
      needsInput: {
        question: 'Which image should I edit? Attach a file first.',
        options: [
          { label: 'Open Image Studio', value: 'open_image_studio' },
          { label: 'Cancel', value: 'cancel' },
        ],
      },
    };
  }
  if (op === 'stitch' && sources.length < 2) {
    return { ok: false, summary: 'Stitching needs at least two attached images.', error: 'need_two_images' };
  }
  if (op === 'erase_object' && !args.region) {
    // Deterministic default region; mention it so the reply is transparent.
    args = { ...args, region: { x: 0.36, y: 0.32, w: 0.28, h: 0.3 } };
  }
  const vision = VISION_TASKS[op];
  if (vision) {
    const cached = await ctx.runtime.scheduler.isCached(vision.modelId);
    if (!cached && ctx.privacyMode !== 'air-gapped' && !ctx.confirmed) {
      return {
        ok: false,
        summary: 'Waiting for model download confirmation.',
        needsConfirmation: {
          title: `Download the vision model once? (${vision.sizeMB} MB)`,
          message: `${label} uses the local model ${vision.modelId}. It downloads once into this browser's cache, runs fully on this device, and is reused later. Downloaded files stay cached when the model is unloaded.`,
          confirmLabel: 'Download and run',
        },
      };
    }
  }
  const primary = sources[0]!;
  const baseName = (primary.manifest.name || 'image').replace(/\.[^.]+$/, '') || 'image';
  const regenPrompt = `Use image_studio.process op=${op} on ${primary.manifest.name}${args.aspect ? ` aspect ${args.aspect}` : ''}.`;
  ctx.onStep?.({ label: vision ? `${label} (local vision model)` : `${label} (Canvas, local)`, status: 'running' });
  try {
    let blob: Blob;
    let width: number;
    let height: number;
    let mime: string;
    let note: string;
    if (vision) {
      const out = await runVisionOp(op as 'remove_bg' | 'upscale', primary.file!, ctx);
      blob = out.blob;
      note = out.note;
      mime = blob.type || 'image/png';
      const bmp = await loadBitmap(blob);
      width = bmp.width;
      height = bmp.height;
      bmp.close();
    } else {
      const out = await runClassicalOp(op, sources.map((s) => s.file!), args);
      blob = out.blob;
      width = out.width;
      height = out.height;
      mime = out.mime;
      note = out.note;
    }
    const ext = mime.includes('jpeg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
    const dataUrl = blob.size <= 3_500_000 ? await blobToDataUrl(blob) : undefined;
    const sizeKB = Math.max(1, Math.round(blob.size / 1024));
    const artifact: ArtifactCard = {
      id: newId('art_img'),
      kind: 'image',
      title: `${label}: ${primary.manifest.name}`,
      subtitle: `${width}×${height} · ${sizeKB} KB${note ? ` · ${note}` : ''}`,
      downloadName: `${baseName}-${op}.${ext}`,
      mime,
      dataUrl,
      regeneratePrompt: regenPrompt,
    };
    const dims = primary.manifest.width && primary.manifest.height ? `${primary.manifest.width}×${primary.manifest.height}` : `${width}×${height}`;
    const summary = `${label} finished for ${primary.manifest.name} (${dims} → ${width}×${height}, ${sizeKB} KB). The original image is unchanged. Saved as "${artifact.downloadName}".`;
    return {
      ok: true,
      summary,
      data: { op, width, height, bytes: blob.size, mime, downloadName: artifact.downloadName, original: primary.manifest.name, note },
      artifacts: [artifact],
      steps: [summary],
    };
  } catch (err) {
    const message = String((err as Error)?.message || err || 'The image operation failed.');
    ctx.onStep?.({ label: `${label} failed`, status: 'error', detail: message });
    return { ok: false, summary: `${label} failed: ${message}`, error: message };
  }
}

export async function imageStudioBatch(args: ImageBatchArgs, ctx: ToolContext): Promise<ToolResult> {
  const images = ctx.attachments.filter((a) => a.manifest.kind === 'image' && a.file);
  const selected = args.attachmentIds && args.attachmentIds.length
    ? args.attachmentIds.map((id) => images.find((a) => a.manifest.id === id || a.manifest.name === id)).filter((a): a is AttachmentRecord => Boolean(a))
    : images;
  if (!selected.length) {
    return { ok: false, summary: 'No images are attached. Attach one or more images first.', error: 'no_images' };
  }
  const fmt = (args.format || 'webp').toLowerCase();
  const mime = fmt === 'jpg' || fmt === 'jpeg' ? 'image/jpeg' : fmt === 'png' ? 'image/png' : 'image/webp';
  const ext = fmt === 'jpg' || fmt === 'jpeg' ? 'jpg' : fmt === 'png' ? 'png' : 'webp';
  const quality = Math.max(0.1, Math.min(1, args.quality ?? 0.86));
  const createZip = args.createZip !== false && (selected.length > 1 || Boolean(args.createZip));
  const zipEntries: Array<{ name: string; data: Uint8Array }> = [];
  const artifacts: ArtifactCard[] = [];
  const used = new Set<string>();

  for (const att of selected) {
    const bmp = await loadBitmap(att.file!);
    try {
      const W = bmp.width;
      const H = bmp.height;
      let outW = W;
      let outH = H;
      if (args.width || args.height) {
        const fit = fitDimensions(W, H, args.width || undefined, args.height || undefined, true);
        outW = fit.width;
        outH = fit.height;
      }
      const canvas = makeCanvas(outW, outH);
      const g = ctx2d(canvas);
      if (mime === 'image/jpeg') {
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, outW, outH);
      }
      drawFitted(g, bmp.source, outW, outH, 0, 0);
      let blob = await canvasToBlob(canvas, mime, mime === 'image/png' ? undefined : quality);
      if (args.maxKB && blob.size > args.maxKB * 1024 && mime !== 'image/png') {
        let lo = 0.25; let hi = quality;
        for (let i = 0; i < 5; i++) {
          const mid = (lo + hi) / 2;
          const attempt = await canvasToBlob(canvas, mime, mid);
          if (attempt.size <= args.maxKB * 1024) { blob = attempt; lo = mid; } else { hi = mid; }
        }
      }
      const stem = safeFileName((att.manifest.name || 'image').replace(/\.[^.]+$/, '') || 'image');
      let outName = `${stem}.${ext}`;
      if (used.has(outName)) outName = `${stem}-${zipEntries.length + 1}.${ext}`;
      used.add(outName);
      zipEntries.push({ name: outName, data: new Uint8Array(await blob.arrayBuffer()) });
      if (!createZip && artifacts.length < 6) {
        artifacts.push({
          id: newId('art_img'),
          kind: 'image',
          title: outName,
          subtitle: `${outW}×${outH} · ${Math.max(1, Math.round(blob.size / 1024))} KB`,
          downloadName: outName,
          mime,
          dataUrl: blob.size <= 3_500_000 ? await blobToDataUrl(blob) : undefined,
        });
      }
    } finally {
      bmp.close();
    }
  }

  ctx.onStep?.({ label: `Processed ${zipEntries.length} image(s) to ${ext.toUpperCase()}`, status: 'done' });
  if (createZip) {
    const zip = zipStore(zipEntries);
    const zipFile = safeFileName((args.zipName || `images-${ext}-${zipEntries.length}`).replace(/\.zip$/i, '')) + '.zip';
    artifacts.push({
      id: newId('art_img_zip'),
      kind: 'zip',
      title: `Batch images (${zipEntries.length} ${ext.toUpperCase()})`,
      subtitle: `${Math.max(1, Math.round(zip.length / 1024))} KB · ZIP`,
      downloadName: zipFile,
      mime: 'application/zip',
      dataUrl: bytesToDataUrl(zip, 'application/zip'),
    });
    return {
      ok: true,
      summary: `Converted and processed ${zipEntries.length} image(s) to ${ext.toUpperCase()}${args.width || args.height ? ` (${args.width || 'auto'}×${args.height || 'auto'})` : ''} locally and packed them into "${zipFile}".`,
      data: { count: zipEntries.length, format: ext, zipBytes: zip.length, downloadName: zipFile },
      artifacts,
    };
  }
  return {
    ok: true,
    summary: `Processed ${zipEntries.length} image(s) to ${ext.toUpperCase()} locally.`,
    data: { count: zipEntries.length, format: ext },
    artifacts,
  };
}

export const IMAGE_TOOLS: ToolDef[] = [
  {
    name: 'image_studio.process',
    description: 'Edit an attached image locally without changing the original. Ops: crop (aspect "16:9" or region), resize (width/height), convert (format webp/jpeg/png with optional width/height), thumbnail (320px WebP or custom size), stitch (two or more images, horizontal/vertical), compress (quality or maxKB), strip_metadata (remove EXIF/GPS), erase_object (region to fill), remove_bg (local AI background removal), upscale (local 2x AI upscale). Returns an image artifact for preview and download.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['image_studio'],
    parameters: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['crop', 'resize', 'stitch', 'compress', 'convert', 'thumbnail', 'strip_metadata', 'remove_bg', 'erase_object', 'upscale'] },
        attachmentId: { type: 'string' },
        attachmentIds: { type: 'array', items: { type: 'string' } },
        width: { type: 'integer' },
        height: { type: 'integer' },
        aspect: { type: 'string', description: 'Width:height ratio, for example 16:9 or 1:1' },
        format: { type: 'string', enum: ['png', 'jpeg', 'jpg', 'webp'], description: 'Output image format for convert/thumbnail' },
        quality: { type: 'number', description: 'Quality 0.1-1' },
        maxKB: { type: 'integer', description: 'Target maximum file size in KB' },
        region: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' } }, required: ['x', 'y', 'w', 'h'] },
        direction: { type: 'string', enum: ['horizontal', 'vertical'] },
      },
      required: ['op'],
      additionalProperties: false,
    },
    zod: imageStudioProcessSchema,
    composite: true,
    aliases: ['remove background', 'crop image', 'resize image', 'compress image', 'convert image', 'webp', 'thumbnail', 'upscale image', 'stitch images', 'erase object', 'strip exif'],
    pipeline: ['Check attached image', 'Process on this device', 'Create preview + download card'],
    execute: (args, ctx) => imageStudioProcess(args as ImageProcessArgs, ctx),
  },
  {
    name: 'image_studio.batch',
    description: 'Batch process multiple attached images locally in the browser: resize, convert format (webp/jpeg/png), compress, and pack into a downloadable ZIP.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['image_studio'],
    composite: true,
    aliases: ['batch images', 'convert images to webp', 'resize images zip'],
    pipeline: ['Process each image in browser', 'Optional ZIP packaging', 'Return artifact'],
    parameters: {
      type: 'object',
      properties: {
        attachmentIds: { type: 'array', items: { type: 'string' }, description: 'Optional image attachment ids/names (defaults to all attached images)' },
        format: { type: 'string', enum: ['png', 'jpeg', 'jpg', 'webp'], description: 'Target image format (default webp)' },
        width: { type: 'integer', description: 'Target max width in pixels' },
        height: { type: 'integer', description: 'Target max height in pixels' },
        quality: { type: 'number', description: 'Quality 0.1-1' },
        maxKB: { type: 'integer', description: 'Optional max KB per image' },
        createZip: { type: 'boolean', description: 'Pack outputs into a ZIP file (default true for multiple images)' },
        zipName: { type: 'string', description: 'Optional ZIP filename' },
      },
      additionalProperties: false,
    },
    zod: imageBatchSchema,
    execute: (args, ctx) => imageStudioBatch(args as ImageBatchArgs, ctx),
  },
];

export { base64ToBytes };
