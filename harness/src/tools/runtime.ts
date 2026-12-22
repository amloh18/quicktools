/* Runtime services shared by tools and the agent loop. index.ts creates the concrete object. */
import type { ArtifactCard, AttachmentRecord, PrivacyMode, ToolActivityStep, ToolAuditEntry } from '../types';
import type { QuiktoolsResourceScheduler } from '../models/scheduler';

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
}

export interface ToolContext {
  runtime: HarnessRuntime;
  signal: AbortSignal;
  privacyMode: PrivacyMode;
  confirmed: boolean;
  requestId: string;
  attachments: AttachmentRecord[];
  onStep?: (step: ToolActivityStep) => void;
}
