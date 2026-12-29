/* Shared harness types. Keep this file free of DOM-only APIs so workers can import it. */

export type SlotId = 'chat' | 'vision' | 'imggen' | 'voice';
export type RuntimeKind = 'builtin' | 'webllm' | 'transformers' | 'onnx';
export type ModelTask = 'chat' | 'vision_bg' | 'vision_inpaint' | 'vision_upscale' | 'image_gen' | 'voice_asr' | 'embedding';
export type ModelCategory = 'lite' | 'standard' | 'advanced' | 'specialist';
export type ModelModality = 'text' | 'image' | 'audio';
export type DeviceTier = 'low' | 'mid' | 'high';
export type BackendKind = 'webgpu' | 'wasm' | 'chrome-prompt-api';

export interface ModelManifest {
  id: string;
  displayName: string;
  version: string;
  task: ModelTask;
  category?: ModelCategory;
  family?: string;
  parameterCountB?: number;
  runtime: RuntimeKind;
  compatibleRuntimes?: RuntimeKind[];
  artifactLocation?: string;
  artifactFormat?: 'mlc-webgpu' | 'onnx' | 'chrome-builtin';
  quantisation?: string;
  downloadBytes: number;
  estimatedRuntimeMemoryMB: number;
  defaultContextTokens?: number;
  modalities?: ModelModality[];
  supportsToolCalling: boolean;
  backends: BackendKind[];
  minDeviceTier: DeviceTier;
  minRamGB?: number;
  recRamGB?: number;
  minBufferMB?: number;
  intendedUse?: string;
  recommendedRequirements?: string;
  license?: string;
  minRuntimeVersion?: string;
  integrity?: Record<string, string>;
  experimental?: boolean;
  recommended?: boolean;
  languagesLabel?: string;
  capabilityLabel?: string;
  accuracyScore?: number;
  speedScore?: number;
  /** ONNX model id used when this model cannot run (no WebGPU, WASM-only mode, OOM). */
  fallbackModelId?: string;
  /** Short human note shown in the Models & Storage modal. */
  note?: string;
}

export type SlotState =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'running'
  | 'unloading'
  | 'offloaded'
  | 'recovering'
  | 'failed';

export type LoadingState =
  | 'CHECKING_CACHE'
  | 'CACHE_HIT'
  | 'DOWNLOADING'
  | 'VERIFYING'
  | 'LOADING_FROM_CACHE'
  | 'INITIALIZING_GPU'
  | 'READY'
  | 'ERROR';

export type ModelState =
  | 'NOT_DOWNLOADED'
  | 'CHECKING_STORAGE'
  | 'CACHE_MISS'
  | 'DOWNLOADING'
  | 'VERIFYING'
  | 'CACHE_VERIFIED'
  | 'LOADING_FROM_CACHE'
  | 'INITIALIZING_GPU'
  | 'READY'
  | 'STORAGE_WARNING'
  | 'ERROR';

export type OnboardingState =
  | 'NOT_SHOWN'
  | 'SHOWN'
  | 'DISMISSED'
  | 'COMPLETED'
  | 'STORAGE_WARNING';

export interface ModelLoadDiagnostics {
  origin: string;
  modelId: string;
  modelVersion: string;
  artifactUrls: string[];
  cacheBackend: 'cache' | 'indexeddb' | 'none';
  cacheHit: boolean;
  cachedArtifactCount: number;
  estimatedStorageUsage: number;
  storageQuota: number;
  persisted: boolean | null;
  actualBytesDownloaded: number;
  cachedBytesRead: number;
  initDurationMs: number;
  gpuInitDurationMs: number;
  loadState: LoadingState;
  lastError?: string;
  updatedAt: string;
}

export interface RuntimeSnapshot {
  slot: SlotId;
  desiredModelId: string | null;
  loadedModelId: string | null;
  state: SlotState;
  loadState?: LoadingState;
  cacheHit?: boolean;
  actualBytesDownloaded?: number;
  percent: number;
  stage: string;
  device: string;
  detail: string;
}

export type PrivacyMode = 'air-gapped' | 'local-first' | 'connected';
export type WebSearchMode = 'auto' | 'on' | 'off';
export interface WebCitation {
  index: number;
  title: string;
  url: string;
  domain: string;
  provider?: string;
  snippet?: string;
}
export type PermissionLevel = 'read' | 'write_local' | 'destructive' | 'external_network';

export interface ToolCallFunction {
  name: string;
  arguments: string;
}
export interface ToolCall {
  id: string;
  type: 'function';
  function: ToolCallFunction;
}
export interface ToolInvocation {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}
export interface ToolSchema {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface RollingSummary {
  text: string;
  protectedFacts: Record<string, unknown>;
  updatedAt: string;
  coveredUpTo: number;
}

export type ArtifactKind =
  | 'invoice'
  | 'document'
  | 'spreadsheet'
  | 'image'
  | 'pdf'
  | 'zip'
  | 'generated_image'
  | 'web'
  | 'extract';

export interface ArtifactCard {
  id: string;
  kind: ArtifactKind;
  title: string;
  subtitle?: string;
  openRoute?: string;
  downloadName?: string;
  mime?: string;
  url?: string;
  text?: string;
  dataUrl?: string;
  /** Original user prompt, used by the Regenerate button. */
  regeneratePrompt?: string;
}

export interface ToolActivityStep {
  label: string;
  status: 'running' | 'done' | 'error' | 'blocked' | 'confirm';
  detail?: string;
}

export interface StoredArtifact {
  id: string;
  kind: ArtifactKind;
  title: string;
  subtitle?: string;
  openRoute?: string;
  downloadName?: string;
  mime?: string;
  text?: string;
  dataUrl?: string;
  url?: string;
  regeneratePrompt?: string;
  createdAt: string;
}

export interface StoredMessage {
  role: 'user' | 'assistant';
  text?: string;
  prompt?: string;
  context?: string;
  attachments?: AttachmentManifestEntry[];
  mode?: string;
  modelLabel?: string;
  activity?: ToolActivityStep[];
  artifacts?: StoredArtifact[];
  /** Live web lookup citation chips shown under the reply. */
  sources?: WebCitation[];
  /** Subtle inline note when live web lookup failed (answered locally). */
  webNote?: string;
  widget?: unknown;
  streaming?: boolean;
  at: string;
}

export interface ConversationRecord {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: StoredMessage[];
  summary?: RollingSummary;
}

export interface ChatSettings {
  modelId?: string;
  preferDevice?: string;
  length?: string;
  tone?: string;
  creativity?: string;
  privacyMode?: PrivacyMode;
  webConfirm?: boolean;
  localAi?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ToolAuditEntry {
  id: string;
  at: string;
  tool: string;
  permission: PermissionLevel;
  status: 'ok' | 'error' | 'blocked' | 'denied' | 'confirm_required';
  detail?: string;
  /** Short stable hash of the tool arguments; raw arguments are never stored. */
  argsHash?: string;
  /** Wall time of the tool call in milliseconds. */
  durationMs?: number;
  /** Tool hook profile that was active for this call. */
  profile?: 'minimal' | 'standard' | 'strict';
  /** Machine-readable error code for failed or blocked calls. */
  errorCode?: string;
}

export interface AuthState {
  isLoggedIn: boolean;
  userId: string | null;
  mode: 'user' | 'guest' | 'local';
}

export interface AttachmentManifestEntry {
  id: string;
  name: string;
  type: string;
  size: number;
  kind: 'pdf' | 'csv' | 'xlsx' | 'text' | 'image' | 'other';
  pages?: number;
  rows?: number;
  columns?: string[];
  width?: number;
  height?: number;
  ocrPages?: number[];
  thumbUrl?: string;
  error?: string;
}

export interface AttachmentChunk {
  attachmentId: string;
  source: string;
  page?: number;
  text: string;
  tokens?: string[];
}

export interface AttachmentRecord {
  manifest: AttachmentManifestEntry;
  chunks: AttachmentChunk[];
  /** Raw text for CSV/XLSX/txt querying. */
  text?: string;
  rows?: string[][];
  file?: Blob;
}
