/* Tool definition and result types. */
import type { ZodTypeAny } from 'zod';
import type { ArtifactCard, PermissionLevel } from '../types';
import type { DomainId } from './domains';
import type { ToolContext } from './runtime';

export interface ToolConfirmation {
  title: string;
  message: string;
  confirmLabel?: string;
}

export interface ToolInputOption {
  label: string;
  value: string;
}

export interface ToolResult {
  ok: boolean;
  /** Short human summary; also sent back to the model as the tool result. */
  summary: string;
  data?: unknown;
  /** Wrap the result in <untrusted_data> when it returns to the model. */
  untrusted?: boolean;
  source?: string;
  artifacts?: ArtifactCard[];
  needsConfirmation?: ToolConfirmation;
  needsInput?: { question: string; options: ToolInputOption[] };
  steps?: string[];
  error?: string;
}

export interface ToolDef {
  name: string;
  description: string;
  permission: PermissionLevel;
  domains: DomainId[];
  /** JSON Schema for LLM function calling. */
  parameters: Record<string, unknown>;
  zod: ZodTypeAny;
  composite?: boolean;
  experimental?: boolean;
  aliases?: string[];
  /** Deterministic internal pipeline length hint for the UI. */
  pipeline?: string[];
  execute: (args: any, ctx: ToolContext) => Promise<ToolResult>;
}
