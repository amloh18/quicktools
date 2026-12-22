/* Permission gate: checks a tool's permission level against the active Privacy Mode. */
import type { PermissionLevel, PrivacyMode } from '../types';

export interface PermissionDecision {
  allowed: boolean;
  needsConfirm?: { title: string; message: string; confirmLabel?: string };
  reason?: string;
}

export function checkPermission(
  level: PermissionLevel,
  mode: PrivacyMode,
  opts: { confirmed?: boolean; sessionAllowed?: boolean } = {},
): PermissionDecision {
  if (level === 'read' || level === 'write_local') return { allowed: true };

  if (level === 'destructive') {
    if (opts.confirmed) return { allowed: true };
    return {
      allowed: false,
      needsConfirm: {
        title: 'Confirm this action',
        message: 'This action can remove or overwrite data. Continue only if you are sure.',
        confirmLabel: 'Continue',
      },
    };
  }

  // external_network
  if (mode === 'air-gapped') {
    return { allowed: false, reason: 'Air-gapped mode is on. All internet tools are blocked.' };
  }
  if (mode === 'connected') return { allowed: true };
  // local-first (default): explicit confirmation for every external request.
  if (opts.confirmed || opts.sessionAllowed) return { allowed: true };
  return {
    allowed: false,
    needsConfirm: {
      title: 'Allow an internet request?',
      message: 'This request sends only the search query or URL to the Quiktools web proxy. Your chats, files and workspace records stay on this device.',
      confirmLabel: 'Allow this request',
    },
  };
}

export function isExternalToolHidden(tool: { permission: PermissionLevel }, mode: PrivacyMode): boolean {
  return mode === 'air-gapped' && tool.permission === 'external_network';
}
