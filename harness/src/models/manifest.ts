/* Validated model manifest registry. Every model the harness can load is listed here. */
import type { DeviceTier, ModelManifest, ModelTask } from '../types';

const MB = 1024 * 1024;

export const MODEL_MANIFESTS: ModelManifest[] = [
  {
    id: 'onnx-community/Qwen3-0.6B-ONNX',
    displayName: 'Qwen3 0.6B (Fast · Universal)',
    version: '1.0',
    task: 'chat',
    runtime: 'transformers',
    downloadBytes: 420 * MB,
    estimatedRuntimeMemoryMB: 900,
    defaultContextTokens: 4096,
    supportsToolCalling: false,
    backends: ['webgpu', 'wasm'],
    minDeviceTier: 'low',
    note: 'Runs on CPU (WASM) and WebGPU. Uses the prompt-based tool format.',
  },
  {
    id: 'Qwen3-0.6B-q4f16_1-MLC',
    displayName: 'Qwen3 0.6B Turbo (WebLLM)',
    version: '1.0',
    task: 'chat',
    runtime: 'webllm',
    downloadBytes: 440 * MB,
    estimatedRuntimeMemoryMB: 1050,
    defaultContextTokens: 4096,
    supportsToolCalling: true,
    backends: ['webgpu'],
    minDeviceTier: 'low',
    fallbackModelId: 'onnx-community/Qwen3-0.6B-ONNX',
    note: 'WebGPU-only. Fastest small-model throughput.',
  },
  {
    id: 'onnx-community/Qwen2.5-1.5B-Instruct',
    displayName: 'Qwen2.5 1.5B (CPU / GPU ONNX)',
    version: '1.0',
    task: 'chat',
    runtime: 'transformers',
    downloadBytes: 1024 * MB,
    estimatedRuntimeMemoryMB: 1900,
    defaultContextTokens: 4096,
    supportsToolCalling: false,
    backends: ['webgpu', 'wasm'],
    minDeviceTier: 'mid',
    note: 'Mid-size ONNX model for writing and extraction.',
  },
  {
    id: 'Qwen3-1.7B-q4f16_1-MLC',
    displayName: 'Qwen3 1.7B (WebLLM GPU)',
    version: '1.0',
    task: 'chat',
    runtime: 'webllm',
    downloadBytes: 1126 * MB,
    estimatedRuntimeMemoryMB: 2150,
    defaultContextTokens: 4096,
    supportsToolCalling: true,
    backends: ['webgpu'],
    minDeviceTier: 'mid',
    fallbackModelId: 'onnx-community/Qwen2.5-1.5B-Instruct',
    note: 'Balanced quality and speed.',
  },
  {
    id: 'Qwen2.5-3B-Instruct-q4f16_1-MLC',
    displayName: 'Qwen2.5 3B (WebLLM GPU)',
    version: '1.0',
    task: 'chat',
    runtime: 'webllm',
    downloadBytes: 1945 * MB,
    estimatedRuntimeMemoryMB: 3300,
    defaultContextTokens: 4096,
    supportsToolCalling: true,
    backends: ['webgpu'],
    minDeviceTier: 'mid',
    fallbackModelId: 'onnx-community/Qwen2.5-3B-Instruct',
    note: 'Strong writing and extraction.',
  },
  {
    id: 'Qwen3-4B-q4f16_1-MLC',
    displayName: 'Qwen3 4B Pro (WebLLM GPU)',
    version: '1.0',
    task: 'chat',
    runtime: 'webllm',
    downloadBytes: 2560 * MB,
    estimatedRuntimeMemoryMB: 4100,
    defaultContextTokens: 4096,
    supportsToolCalling: true,
    backends: ['webgpu'],
    minDeviceTier: 'high',
    fallbackModelId: 'onnx-community/Qwen3-4B-ONNX',
    note: 'Deep reasoning on WebGPU.',
  },
  {
    id: 'Qwen2.5-7B-Instruct-q4f16_1-MLC',
    displayName: 'Qwen2.5 7B Flagship (WebLLM)',
    version: '1.0',
    task: 'chat',
    runtime: 'webllm',
    downloadBytes: 4400 * MB,
    estimatedRuntimeMemoryMB: 6400,
    defaultContextTokens: 4096,
    supportsToolCalling: true,
    backends: ['webgpu'],
    minDeviceTier: 'high',
    fallbackModelId: 'onnx-community/Qwen2.5-3B-Instruct',
    note: 'Large model. Needs 12 GB+ RAM and a strong GPU.',
  },

  /* Vision and image generation slots (Phase 3 and Phase 5). */
  {
    id: 'briaai/RMBG-1.4',
    displayName: 'RMBG-1.4 Background Remover',
    version: '1.4',
    task: 'vision_bg',
    runtime: 'transformers',
    downloadBytes: 176 * MB,
    estimatedRuntimeMemoryMB: 520,
    supportsToolCalling: false,
    backends: ['webgpu', 'wasm'],
    minDeviceTier: 'low',
    note: 'Vision background removal. Runs locally.',
  },
  {
    id: 'Xenova/swin2SR-classical-sr-x2-64',
    displayName: 'Swin2SR 2x Upscaler',
    version: '1.0',
    task: 'vision_upscale',
    runtime: 'transformers',
    downloadBytes: 48 * MB,
    estimatedRuntimeMemoryMB: 380,
    supportsToolCalling: false,
    backends: ['webgpu', 'wasm'],
    minDeviceTier: 'low',
    note: 'Vision 2x upscaling. Runs locally.',
  },
  {
    id: 'Xenova/sd-turbo',
    displayName: 'SD Turbo Image Generator',
    version: '1.0',
    task: 'image_gen',
    runtime: 'transformers',
    downloadBytes: 2100 * MB,
    estimatedRuntimeMemoryMB: 4096,
    supportsToolCalling: false,
    backends: ['webgpu', 'wasm'],
    minDeviceTier: 'high',
    experimental: true,
    note: 'Experimental. Uses the GPU alone while it runs.',
  },

  /* Voice ASR / translation slot (Canary 180M Flash only). */
  {
    id: 'istupakov/canary-180m-flash-onnx',
    displayName: 'Canary 180M Flash',
    version: '1.0',
    task: 'voice_asr',
    runtime: 'onnx',
    downloadBytes: 208 * MB,
    estimatedRuntimeMemoryMB: 420,
    supportsToolCalling: false,
    backends: ['webgpu', 'wasm'],
    minDeviceTier: 'low',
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
  return {
    id: def.id,
    displayName: def.label || def.id,
    version: 'legacy',
    task: 'chat',
    runtime,
    downloadBytes: sizeMB * MB,
    estimatedRuntimeMemoryMB: Math.round(sizeMB * 2.1),
    defaultContextTokens: 4096,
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
