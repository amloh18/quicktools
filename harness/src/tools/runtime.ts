/* Runtime services shared by tools and the agent loop. index.ts creates the concrete object. */
import type { ArtifactCard, AttachmentRecord, PrivacyMode, ToolActivityStep, ToolAuditEntry } from '../types';
import type { QuiktoolsResourceScheduler } from '../models/scheduler';
import type { ToolHookProfile } from './hooks';
import type { SavedSession, SaveSessionInput } from '../storage/memory';

export interface HarnessMetricsSink {
  record(kind: string, name: string, data?: { ms?: number; value?: number; ok?: boolean }): void;
}

/** Session memory subset used by the agent loop and slash commands. */
export interface SessionMemoryLike {
  list(): Promise<SavedSession[]>;
  save(input: SaveSessionInput): Promise<SavedSession>;
  getActive(): Promise<SavedSession | null>;
  setActive(id: string | null): Promise<void>;
  remove(id: string): Promise<boolean>;
  find?(query: string): Promise<SavedSession | null>;
}

export interface HarnessRuntime {
  scheduler: QuiktoolsResourceScheduler;
  getAttachments(): AttachmentRecord[];
  findAttachment(id: string): AttachmentRecord | null;
  addAttachments(records: AttachmentRecord[]): void;
  getPrivacyMode(): PrivacyMode;
  navigate(route: string): void;
  toast(message: string, kind?: 'info' | 'warn' | 'error' | 'ok'): void;
  registerArtifacts(artifacts: ArtifactCard[]): void;
  audit?: (entry: ToolAuditEntry) => void;
  getWorkspaceSummary(): string;
  getCurrentModule(): string;
  /** Active tool hook profile (minimal | standard | strict). Defaults to standard. */
  getHookProfile?: () => ToolHookProfile;
  /** Local-only metrics sink (counts and timings, no identifiers). */
  metrics?: HarnessMetricsSink;
  /** Local session memory for /save, /resume and pre-compaction snapshots. */
  memory?: SessionMemoryLike;
}

export interface ToolContext {
  runtime: HarnessRuntime;
  signal: AbortSignal;
  privacyMode: PrivacyMode;
  confirmed: boolean;
  requestId: string;
  attachments: AttachmentRecord[];
  onStep?: (step: ToolActivityStep) => void;
  /** Latest user message in the active chat turn (used by writing tools when no text argument is given). */
  userText?: string;
  /** Context box text supplied to the chat turn. */
  contextText?: string;
  /** Stream partial answer text to the chat bubble. */
  onDelta?: (text: string) => void;
}
