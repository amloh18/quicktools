/* Tool definition, universal ToolRequest/ToolResult contract, and metadata types. */
import type { ZodTypeAny } from 'zod';
import type { ArtifactCard, PermissionLevel } from '../types';
import type { DomainId } from './domains';
import type { ToolContext } from './runtime';

export type ToolExecutionLocation = 'browser' | 'hosted';

export interface ToolConfirmation {
  title: string;
  message: string;
  confirmLabel?: string;
}

export interface ToolInputOption {
  label: string;
  value: string;
}

export type ToolRequest = {
  tool: string;
  arguments: Record<string, unknown>;
};

export type HarnessToolResult = {
  status: 'success' | 'warning' | 'error';
  data?: unknown;
  error?: string;
};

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
  /** The tool already produced the final answer; the agent returns its summary without another model turn. */
  directResponse?: boolean;
}

export interface ToolMetadata {
  id: string;
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  requiredPermissions: PermissionLevel;
  executionLocation: ToolExecutionLocation;
  validationRequirements: string;
  requiresConfirmation: boolean | 'conditional';
}

export interface ToolDef {
  id?: string;
  name: string;
  description: string;
  permission: PermissionLevel;
  domains: DomainId[];
  /** JSON Schema for LLM function calling (input schema). */
  parameters: Record<string, unknown>;
  /** JSON Schema describing structured output data. */
  outputSchema?: Record<string, unknown>;
  executionLocation?: ToolExecutionLocation;
  validationSummary?: string;
  requiresConfirmation?: boolean | 'conditional';
  zod: ZodTypeAny;
  composite?: boolean;
  experimental?: boolean;
  aliases?: string[];
  /** Deterministic internal pipeline length hint for the UI. */
  pipeline?: string[];
  /** Tool mode for the document/deck generator (shared tools show in both modes). */
  docgenMode?: 'shared' | 'document' | 'deck';
  /** Forgiving pre-validation normalizer for safe aliases and value coercion. */
  normalizeArgs?: (raw: unknown) => unknown;
  execute: (args: any, ctx: ToolContext) => Promise<ToolResult>;
}
