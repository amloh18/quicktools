/* Validated model manifest registry. Every model the harness can load is listed here.
   Chat models are grouped into curated Lite, Standard, and Advanced tiers so users
   never have to understand model formats, quantisation, or hardware wiring. */
import type { DeviceTier, ModelCategory, ModelManifest, ModelTask } from '../types';

const MB = 1024 * 1024;

export const MODEL_CATEGORY_INFO: Record<ModelCategory, { title: string; subtitle: string }> = {
  lite: {
    title: 'Lite (0.6B–2B)',
    subtitle: 'For lighter devices · Tool selection, simple requests, short summaries, text formatting and basic workflows',
  },
  standard: {
    title: 'Standard (3B–4B)',
    subtitle: 'Recommended default where compatible · Document drafting, presentation outlines, structured extraction and multi-step workflows',
  },
  advanced: {
    title: 'Advanced (7B–8B)',
    subtitle: 'Optional for high-memory WebGPU devices · Complex planning, long-form writing and demanding tasks',
  },
  specialist: {
    title: 'Specialist (Voice & Vision)',
    subtitle: 'On-device speech, background removal, upscaling and experimental image tools',
  },
};

export const MODEL_MANIFESTS: ModelManifest[] = [
  /* --------------------------- Lite tier (<= 2B) --------------------------- */
  {
    id: 'onnx-community/Qwen3-0.6B-ONNX',
    displayName: 'Qwen3 0.6B (Fast · Universal)',
    version: '1.0',
    task: 'chat',
    category: 'lite',
    family: 'Qwen3',
    parameterCountB: 0.6,
    runtime: 'transformers',
    compatibleRuntimes: ['transformers', 'onnx'],
    artifactLocation: 'huggingface:onnx-community/Qwen3-0.6B-ONNX',
    artifactFormat: 'onnx',
    quantisation: 'q4f16/q8',
    downloadBytes: 420 * MB,
    estimatedRuntimeMemoryMB: 900,
    defaultContextTokens: 4096,
    modalities: ['text'],
    supportsToolCalling: false,
    backends: ['webgpu', 'wasm'],
    minDeviceTier: 'low',
    minRamGB: 2,
    recRamGB: 4,
    minBufferMB: 256,
    intendedUse: 'Fast tool selection, simple requests, short summaries and reliable CPU/WASM fallback.',
    recommendedRequirements: 'Any modern browser · 2+ GB RAM · Works with or without WebGPU',
    license: 'Apache-2.0',
    minRuntimeVersion: '@huggingface/transformers@3.7.5',
    integrity: { strategy: 'cache-nonzero-and-sri-when-provided' },
    speedScore: 95,
    accuracyScore: 70,
    note: 'Runs on CPU (WASM) and WebGPU. Uses the prompt-based tool format.',
  },
  {
    id: 'Qwen3-0.6B-q4f16_1-MLC',
    displayName: 'Qwen3 0.6B Turbo (WebLLM)',
    version: '1.0',
    task: 'chat',
    category: 'lite',
    family: 'Qwen3',
    parameterCountB: 0.6,
    runtime: 'webllm',
    compatibleRuntimes: ['webllm'],
    artifactLocation: 'mlc-prebuilt:Qwen3-0.6B-q4f16_1-MLC',
    artifactFormat: 'mlc-webgpu',
    quantisation: 'q4f16_1',
    downloadBytes: 440 * MB,
    estimatedRuntimeMemoryMB: 1050,
    defaultContextTokens: 4096,
    modalities: ['text'],
    supportsToolCalling: true,
    backends: ['webgpu'],
    minDeviceTier: 'low',
    minRamGB: 2,
    recRamGB: 4,
    minBufferMB: 256,
    intendedUse: 'Fastest WebGPU throughput for quick formatting, tool routing and simple chats.',
    recommendedRequirements: 'WebGPU browser · 4+ GB RAM',
    license: 'Apache-2.0',
    minRuntimeVersion: '@mlc-ai/web-llm@0.2.79',
    integrity: { strategy: 'webllm-cache-verified' },
    speedScore: 98,
    accuracyScore: 72,
    fallbackModelId: 'onnx-community/Qwen3-0.6B-ONNX',
    note: 'WebGPU-only. Fastest small-model throughput.',
  },
  {
    id: 'onnx-community/Qwen2.5-1.5B-Instruct',
    displayName: 'Qwen2.5 1.5B (CPU / GPU ONNX)',
    version: '1.0',
    task: 'chat',
    category: 'lite',
    family: 'Qwen2.5',
    parameterCountB: 1.5,
    runtime: 'transformers',
    compatibleRuntimes: ['transformers', 'onnx'],
    artifactLocation: 'huggingface:onnx-community/Qwen2.5-1.5B-Instruct',
    artifactFormat: 'onnx',
    quantisation: 'q4f16/q8',
    downloadBytes: 1024 * MB,
    estimatedRuntimeMemoryMB: 1900,
    defaultContextTokens: 4096,
    modalities: ['text'],
    supportsToolCalling: false,
    backends: ['webgpu', 'wasm'],
    minDeviceTier: 'mid',
    minRamGB: 4,
    recRamGB: 8,
    minBufferMB: 512,
    intendedUse: 'Simple workflows, rewriting, short summaries and CPU/GPU flexibility.',
    recommendedRequirements: '4+ GB RAM (8 GB recommended) · WebGPU or CPU WASM',
    license: 'Apache-2.0',
    minRuntimeVersion: '@huggingface/transformers@3.7.5',
    integrity: { strategy: 'cache-nonzero-and-sri-when-provided' },
    speedScore: 80,
    accuracyScore: 78,
    note: 'Mid-size ONNX model for writing and extraction.',
  },
  {
    id: 'Qwen3-1.7B-q4f16_1-MLC',
    displayName: 'Qwen3 1.7B (WebLLM GPU)',
    version: '1.0',
    task: 'chat',
    category: 'lite',
    family: 'Qwen3',
    parameterCountB: 1.7,
    runtime: 'webllm',
    compatibleRuntimes: ['webllm'],
    artifactLocation: 'mlc-prebuilt:Qwen3-1.7B-q4f16_1-MLC',
    artifactFormat: 'mlc-webgpu',
    quantisation: 'q4f16_1',
    downloadBytes: 1126 * MB,
    estimatedRuntimeMemoryMB: 2150,
    defaultContextTokens: 4096,
    modalities: ['text'],
    supportsToolCalling: true,
    backends: ['webgpu'],
    minDeviceTier: 'mid',
    minRamGB: 4,
    recRamGB: 8,
    minBufferMB: 512,
    intendedUse: 'Balanced Lite tier for fast tool use, rewriting, and lightweight workflows.',
    recommendedRequirements: 'WebGPU GPU · 4–8+ GB RAM',
    license: 'Apache-2.0',
    minRuntimeVersion: '@mlc-ai/web-llm@0.2.79',
    integrity: { strategy: 'webllm-cache-verified' },
    speedScore: 86,
    accuracyScore: 81,
    fallbackModelId: 'onnx-community/Qwen2.5-1.5B-Instruct',
    note: 'Balanced quality and speed.',
  },

  /* ------------------------- Standard tier (3B–4B) ------------------------- */
  {
    id: 'Qwen2.5-3B-Instruct-q4f16_1-MLC',
    displayName: 'Qwen2.5 3B (WebLLM GPU)',
    version: '1.0',
    task: 'chat',
    category: 'standard',
    family: 'Qwen2.5',
    parameterCountB: 3.0,
    runtime: 'webllm',
    compatibleRuntimes: ['webllm'],
    artifactLocation: 'mlc-prebuilt:Qwen2.5-3B-Instruct-q4f16_1-MLC',
    artifactFormat: 'mlc-webgpu',
    quantisation: 'q4f16_1',
    downloadBytes: 1945 * MB,
    estimatedRuntimeMemoryMB: 3300,
    defaultContextTokens: 4096,
    modalities: ['text'],
    supportsToolCalling: true,
    backends: ['webgpu'],
    minDeviceTier: 'mid',
    minRamGB: 6,
    recRamGB: 8,
    minBufferMB: 1024,
    recommended: true,
    intendedUse: 'Recommended default · Document creation, presentation outlines, structured extraction and multi-step tool workflows.',
    recommendedRequirements: 'WebGPU laptop/desktop · 8+ GB RAM · ~2.6 GB free browser storage',
    license: 'Qwen-Research / Apache-2.0 compatible',
    minRuntimeVersion: '@mlc-ai/web-llm@0.2.79',
    integrity: { strategy: 'webllm-cache-verified' },
    speedScore: 76,
    accuracyScore: 88,
    fallbackModelId: 'onnx-community/Qwen2.5-3B-Instruct',
    note: 'Strong writing and extraction.',
  },
  {
    id: 'Qwen3-4B-q4f16_1-MLC',
    displayName: 'Qwen3 4B Pro (WebLLM GPU)',
    version: '1.0',
    task: 'chat',
    category: 'standard',
    family: 'Qwen3',
    parameterCountB: 4.0,
    runtime: 'webllm',
    compatibleRuntimes: ['webllm'],
    artifactLocation: 'mlc-prebuilt:Qwen3-4B-q4f16_1-MLC',
    artifactFormat: 'mlc-webgpu',
    quantisation: 'q4f16_1',
    downloadBytes: 2560 * MB,
    estimatedRuntimeMemoryMB: 4100,
    defaultContextTokens: 4096,
    modalities: ['text'],
    supportsToolCalling: true,
    backends: ['webgpu'],
    minDeviceTier: 'high',
    minRamGB: 8,
    recRamGB: 12,
    minBufferMB: 1024,
    intendedUse: 'Higher-accuracy Standard tier for multi-step document, spreadsheet and presentation workflows.',
    recommendedRequirements: 'Strong WebGPU GPU · 8–12+ GB RAM · ~3.3 GB free browser storage',
    license: 'Apache-2.0',
    minRuntimeVersion: '@mlc-ai/web-llm@0.2.79',
    integrity: { strategy: 'webllm-cache-verified' },
    speedScore: 68,
    accuracyScore: 92,
    fallbackModelId: 'onnx-community/Qwen3-4B-ONNX',
    note: 'Deep reasoning on WebGPU.',
  },

  /* ------------------------- Advanced tier (7B–8B) ------------------------- */
  {
    id: 'Qwen2.5-7B-Instruct-q4f16_1-MLC',
    displayName: 'Qwen2.5 7B Flagship (WebLLM)',
    version: '1.0',
    task: 'chat',
    category: 'advanced',
    family: 'Qwen2.5',
    parameterCountB: 7.0,
    runtime: 'webllm',
    compatibleRuntimes: ['webllm'],
    artifactLocation: 'mlc-prebuilt:Qwen2.5-7B-Instruct-q4f16_1-MLC',
    artifactFormat: 'mlc-webgpu',
    quantisation: 'q4f16_1',
    downloadBytes: 4400 * MB,
    estimatedRuntimeMemoryMB: 6400,
    defaultContextTokens: 4096,
    modalities: ['text'],
    supportsToolCalling: true,
    backends: ['webgpu'],
    minDeviceTier: 'high',
    minRamGB: 12,
    recRamGB: 16,
    minBufferMB: 2048,
    intendedUse: 'Optional Advanced tier for long-form content creation, complex planning and demanding transformations.',
    recommendedRequirements: 'Dedicated/high-VRAM WebGPU GPU · 12–16+ GB RAM · ~5.7 GB free storage',
    license: 'Apache-2.0',
    minRuntimeVersion: '@mlc-ai/web-llm@0.2.79',
    integrity: { strategy: 'webllm-cache-verified' },
    speedScore: 52,
    accuracyScore: 96,
    fallbackModelId: 'onnx-community/Qwen2.5-3B-Instruct',
    note: 'Large model. Needs 12 GB+ RAM and a strong GPU.',
  },

  /* ------------- Specialist Vision, Image Gen, and Voice slots ------------- */
  {
    id: 'briaai/RMBG-1.4',
    displayName: 'RMBG-1.4 Background Remover',
    version: '1.4',
    task: 'vision_bg',
    category: 'specialist',
    family: 'Bria RMBG',
    runtime: 'transformers',
    compatibleRuntimes: ['transformers', 'onnx'],
    artifactLocation: 'huggingface:briaai/RMBG-1.4',
    artifactFormat: 'onnx',
    quantisation: 'fp16/q8',
    downloadBytes: 176 * MB,
    estimatedRuntimeMemoryMB: 520,
    modalities: ['image'],
    supportsToolCalling: false,
    backends: ['webgpu', 'wasm'],
    minDeviceTier: 'low',
    intendedUse: 'Removes image backgrounds locally in Image Studio.',
    recommendedRequirements: 'Any modern browser',
    license: 'bria-rmbg-1.4',
    minRuntimeVersion: '@huggingface/transformers@3.7.5',
    note: 'Vision background removal. Runs locally.',
  },
  {
    id: 'Xenova/swin2SR-classical-sr-x2-64',
    displayName: 'Swin2SR 2x Upscaler',
    version: '1.0',
    task: 'vision_upscale',
    category: 'specialist',
    family: 'Swin2SR',
    runtime: 'transformers',
    compatibleRuntimes: ['transformers', 'onnx'],
    artifactLocation: 'huggingface:Xenova/swin2SR-classical-sr-x2-64',
    artifactFormat: 'onnx',
    quantisation: 'fp32/fp16',
    downloadBytes: 48 * MB,
    estimatedRuntimeMemoryMB: 380,
    modalities: ['image'],
    supportsToolCalling: false,
    backends: ['webgpu', 'wasm'],
    minDeviceTier: 'low',
    intendedUse: '2x resolution upscaling locally in Image Studio.',
    recommendedRequirements: 'Any modern browser',
    license: 'Apache-2.0',
    minRuntimeVersion: '@huggingface/transformers@3.7.5',
    note: 'Vision 2x upscaling. Runs locally.',
  },
  {
    id: 'Xenova/sd-turbo',
    displayName: 'SD Turbo Image Generator',
    version: '1.0',
    task: 'image_gen',
    category: 'specialist',
    family: 'Stable Diffusion Turbo',
    runtime: 'transformers',
    compatibleRuntimes: ['transformers', 'onnx'],
    artifactLocation: 'huggingface:Xenova/sd-turbo',
    artifactFormat: 'onnx',
    quantisation: 'fp16/q4',
    downloadBytes: 2100 * MB,
    estimatedRuntimeMemoryMB: 4096,
    modalities: ['image'],
    supportsToolCalling: false,
    backends: ['webgpu', 'wasm'],
    minDeviceTier: 'high',
    minRamGB: 8,
    recRamGB: 12,
    minBufferMB: 1024,
    intendedUse: 'Experimental on-device image generation.',
    recommendedRequirements: 'High-tier WebGPU GPU · 12+ GB RAM',
    license: 'Stability AI Non-Commercial',
    minRuntimeVersion: '@huggingface/transformers@3.7.5',
    experimental: true,
    note: 'Experimental. Uses the GPU alone while it runs.',
  },
  {
    id: 'istupakov/canary-180m-flash-onnx',
    displayName: 'Canary 180M Flash',
    version: '1.0',
    task: 'voice_asr',
    category: 'specialist',
    family: 'Canary',
    parameterCountB: 0.18,
    runtime: 'onnx',
    compatibleRuntimes: ['onnx'],
    artifactLocation: 'huggingface:istupakov/canary-180m-flash-onnx',
    artifactFormat: 'onnx',
    quantisation: 'int8',
    downloadBytes: 208 * MB,
    estimatedRuntimeMemoryMB: 420,
    modalities: ['audio'],
    supportsToolCalling: false,
    backends: ['webgpu', 'wasm'],
    minDeviceTier: 'low',
    intendedUse: 'Fast local speech recognition and translation.',
    recommendedRequirements: 'Any modern browser',
    license: 'CC-BY-4.0',
    minRuntimeVersion: 'onnxruntime-web',
    recommended: true,
    languagesLabel: '4 languages',
    capabilityLabel: 'Translate',
    accuracyScore: 88,
    speedScore: 98,
    note: 'Tiny and instant, runs well on any hardware',
  },
];

const BY_ID = new Map(MODEL_MANIFESTS.map((m) => [m.id, m]));

export function getManifest(id: string | null | undefined): ModelManifest | null {
  if (!id) return null;
  return BY_ID.get(String(id)) || null;
}

export function requireManifest(id: string): ModelManifest {
  const m = BY_ID.get(String(id));
  if (!m) throw new Error(`Unknown model: ${id}`);
  return m;
}

export function manifestsForTask(task: ModelTask): ModelManifest[] {
  return MODEL_MANIFESTS.filter((m) => m.task === task);
}

export function chatManifests(): ModelManifest[] {
  return manifestsForTask('chat');
}

export function manifestsByCategory(category: ModelCategory): ModelManifest[] {
  return MODEL_MANIFESTS.filter((m) => (m.category || (m.task === 'chat' ? 'lite' : 'specialist')) === category);
}

const TIER_RANK: Record<DeviceTier, number> = { low: 0, mid: 1, high: 2 };

export function tierAllows(deviceTier: DeviceTier, minTier: DeviceTier): boolean {
  return TIER_RANK[deviceTier] >= TIER_RANK[minTier];
}

/** Conservative VRAM budget per device tier (MB). */
export const DEVICE_VRAM_BUDGET_MB: Record<DeviceTier, number> = {
  low: 1536,
  mid: 3072,
  high: 6144,
};

/** Build an ad-hoc manifest for a legacy model id that is not in the registry. */
export function manifestFromLegacy(def: {
  id: string;
  engine?: string;
  label?: string;
  sizeMB?: number;
  fallbackId?: string;
}): ModelManifest {
  const runtime = def.engine === 'webllm' || /-MLC$/i.test(def.id) ? 'webllm' : 'transformers';
  const sizeMB = Number(def.sizeMB) || 500;
  const paramMatch = /(\d+(?:\.\d+)?)\s*B/i.exec(`${def.id} ${def.label || ''}`);
  const paramB = paramMatch ? Number(paramMatch[1]) : (sizeMB > 2800 ? 7 : sizeMB > 1400 ? 3 : 1);
  const category: ModelCategory = paramB >= 6.5 ? 'advanced' : paramB >= 2.5 ? 'standard' : 'lite';
  return {
    id: def.id,
    displayName: def.label || def.id,
    version: 'legacy',
    task: 'chat',
    category,
    parameterCountB: paramB,
    runtime,
    compatibleRuntimes: [runtime],
    artifactFormat: runtime === 'webllm' ? 'mlc-webgpu' : 'onnx',
    downloadBytes: sizeMB * MB,
    estimatedRuntimeMemoryMB: Math.round(sizeMB * 2.1),
    defaultContextTokens: 4096,
    modalities: ['text'],
    supportsToolCalling: runtime === 'webllm',
    backends: runtime === 'webllm' ? ['webgpu'] : ['webgpu', 'wasm'],
    minDeviceTier: sizeMB > 2000 ? 'high' : sizeMB > 800 ? 'mid' : 'low',
    fallbackModelId: def.fallbackId,
    note: 'Registered from the Local AI model list.',
  };
}

export function resolveManifest(def: { id: string; engine?: string; label?: string; sizeMB?: number; fallbackId?: string }): ModelManifest {
  return getManifest(def.id) || manifestFromLegacy(def);
}
