/* Experimental local image generation tool. Runs SD Turbo on the GPU alone. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { ArtifactCard } from '../types';
import type { ImageGenArgs } from './schemas';
import { imageGenCreateSchema } from './schemas';
import type { ToolContext } from './runtime';
import type { ToolDef, ToolResult } from './types';
import { newId, safeFileName } from '../util/misc';

export const IMAGEGEN_MODEL_ID = 'Xenova/sd-turbo';

export async function imageGenCreate(args: ImageGenArgs, ctx: ToolContext): Promise<ToolResult> {
  const scheduler = ctx.runtime.scheduler;
  const cached = await scheduler.isCached(IMAGEGEN_MODEL_ID);
  if (ctx.privacyMode === 'air-gapped' && !cached) {
    return {
      ok: false,
      summary: `The image model (${IMAGEGEN_MODEL_ID}) is not cached in this browser. Air-gapped mode blocks the one-time model download. Use Local-first once to download it, then Air-gapped works offline.`,
      error: 'air_gapped',
    };
  }
  if (!ctx.confirmed) {
    const sizeText = cached ? 'The model is already cached on this device.' : 'The model (SD Turbo, about 2.1 GB) downloads once into this browser cache.';
    return {
      ok: false,
      summary: 'Waiting for experimental image generation confirmation.',
      needsConfirmation: {
        title: 'Generate an image on this device? (Experimental)',
        message: `Experimental: local image generation is slow and needs WebGPU. ${sizeText} It runs fully on this device and nothing is uploaded. The GPU is used alone, so the chat model leaves GPU memory while it runs (its cached files stay).`,
        confirmLabel: 'Generate image',
      },
    };
  }
  const prompt = args.prompt.trim();
  const width = args.width || 512;
  const height = args.height || 512;
  const steps = args.steps || 2;
  ctx.onStep?.({ label: 'Freeing the GPU for image generation', status: 'running' });
  await scheduler.prepareExclusiveSlot('imggen');
  ctx.onStep?.({ label: cached ? 'Waking the cached image model' : 'Downloading the image model once', status: 'running' });
  ctx.onStep?.({ label: `Generating ${width}×${height} on WebGPU (${steps} step${steps === 1 ? '' : 's'})`, status: 'running' });
  try {
    const res = (await scheduler.runTask('imggen', {
      modelId: IMAGEGEN_MODEL_ID,
      runtime: 'transformers',
      preferDevice: 'webgpu',
      payload: {
        prompt,
        negativePrompt: args.negativePrompt || '',
        width,
        height,
        steps,
        timeoutMs: 240000,
      },
      timeoutMs: 260000,
      signal: ctx.signal,
      onProgress: (p) => {
        ctx.onStep?.({ label: 'Loading the image model', status: 'running', detail: p.percent ? `${Math.round(p.percent)}%` : undefined });
      },
      onStatus: () => { /* progress comes from onProgress */ },
    })) as { dataUrl?: string; mime?: string; bytes?: number; width?: number; height?: number; steps?: number } | null;
    if (!res || typeof res.dataUrl !== 'string' || !res.dataUrl.startsWith('data:image/')) {
      throw new Error('The image model did not return an image.');
    }
    // Image generation is exclusive: release the GPU as soon as the job ends.
    void scheduler.offload('imggen', 'exclusive');
    const outW = Number(res.width) || width;
    const outH = Number(res.height) || height;
    const bytes = Number(res.bytes) || Math.round((res.dataUrl.length * 3) / 4);
    const artifact: ArtifactCard = {
      id: newId('art_gen'),
      kind: 'generated_image',
      title: prompt.length > 64 ? `${prompt.slice(0, 61)}…` : prompt,
      subtitle: `${outW}×${outH} · ${steps} step${steps === 1 ? '' : 's'} · SD Turbo · experimental, on this device`,
      downloadName: `${safeFileName(prompt.slice(0, 40), 'image')}-${Date.now()}.png`,
      mime: res.mime || 'image/png',
      dataUrl: res.dataUrl,
      regeneratePrompt: prompt,
    };
    const summary = `Generated a ${outW}×${outH} image on this device with SD Turbo (experimental). The prompt was: "${prompt.slice(0, 120)}". The image is shown as a card below and can be downloaded. The GPU is released after generation.`;
    return {
      ok: true,
      summary,
      data: { width: outW, height: outH, steps, bytes, model: IMAGEGEN_MODEL_ID, experimental: true, prompt },
      artifacts: [artifact],
      steps: [summary],
    };
  } catch (err: any) {
    void scheduler.offload('imggen', 'exclusive');
    const raw = String(err?.message || err || 'Image generation failed.');
    const message = /webgpu/i.test(raw) || err?.code === 'webgpu'
      ? 'Image generation needs WebGPU. This browser or device does not offer it.'
      : raw;
    ctx.onStep?.({ label: 'Image generation failed', status: 'error', detail: message });
    return { ok: false, summary: `Image generation failed: ${message}`, error: message };
  }
}

export const IMAGEGEN_TOOLS: ToolDef[] = [
  {
    name: 'image_gen.create',
    description: 'Experimental: generate a new image from a text prompt on this device with SD Turbo (WebGPU, exclusive GPU use, about 2.1 GB model). Use only when the user asks to create, draw or generate a new image or illustration. Returns a generated image card.',
    permission: 'write_local',
    executionLocation: 'browser',
    domains: ['image_gen'],
    experimental: true,
    composite: true,
    aliases: ['generate image', 'create image', 'draw', 'text to image', 'make a picture', 'illustration'],
    pipeline: ['Confirm experimental use', 'Free the GPU (offload chat model)', 'Generate locally on WebGPU', 'Release the GPU', 'Show image card'],
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Clear description of the image to create' },
        negativePrompt: { type: 'string', description: 'Things to avoid (optional)' },
        width: { type: 'integer', description: 'Width 256-1024, multiple of 8 (default 512)' },
        height: { type: 'integer', description: 'Height 256-1024, multiple of 8 (default 512)' },
        steps: { type: 'integer', description: 'Steps 1-8 (default 2 for SD Turbo)' },
      },
      required: ['prompt'],
      additionalProperties: false,
    },
    zod: imageGenCreateSchema,
    execute: (args, ctx) => imageGenCreate(args as ImageGenArgs, ctx),
  },
];
