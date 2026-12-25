/* Slash commands handled by the agent itself: /commands, /tools, /save, /sessions,
   /resume, /forget, /memory. These need no model turn and give users deterministic
   control over the tool catalogue and session memory. */
import type { RecentMessage } from '../context/builder';
import type { PrivacyMode } from '../types';
import type { ToolRegistry } from '../tools/registry';
import type { SessionMemoryLike } from '../tools/runtime';
import { DOMAIN_LABELS, type DomainId } from '../tools/domains';
import { extractProtectedFacts, summarizeTurns } from '../context/builder';

export interface AgentSlashCommandResult {
  label: string;
  reply: string;
  kind: 'commands' | 'tools' | 'memory';
  memoryChanged?: boolean;
}

export interface ToolCommand {
  command: string;
  tool: string;
  description: string;
  domain: DomainId;
  permission: string;
}

function firstSentence(text: string, max = 84): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  const end = clean.search(/[.!?](\s|$)/);
  const cut = end > 0 ? clean.slice(0, end + 1) : clean;
  return cut.length > max ? `${cut.slice(0, max - 1)}…` : cut;
}

export function toolCommandName(toolName: string): string {
  return `/${toolName.replace(/\./g, '-').toLowerCase()}`;
}

export function buildToolCommands(registry: ToolRegistry, privacyMode: PrivacyMode = 'local-first'): ToolCommand[] {
  return registry.list()
    .filter((t) => t.name !== 'tools.discover')
    .filter((t) => !(privacyMode === 'air-gapped' && t.permission === 'external_network'))
    .map((t) => ({
      command: toolCommandName(t.name),
      tool: t.name,
      description: firstSentence(t.description),
      domain: (t.domains && t.domains[0]) || 'workspace',
      permission: t.permission,
    }));
}

const MEMORY_HELP = [
  '• /save [title] — save a summary of this chat to local session memory',
  '• /sessions — list saved sessions',
  '• /resume <number|title> — add a saved session back to this chat',
  '• /forget <number|title> — delete a saved session',
  '• /memory — show the active session memory · /memory off — turn it off',
  '• /tools <word> — search the full local tool catalogue',
].join('\n');

export function formatCommandsHelp(registry: ToolRegistry, privacyMode: PrivacyMode = 'local-first'): string {
  const commands = buildToolCommands(registry, privacyMode);
  const lines: string[] = [];
  lines.push(`Local tools and commands (${commands.length} tools).`);
  lines.push('Each tool runs locally; typing /help shows quick studio shortcuts.');
  lines.push('');
  const order = Object.keys(DOMAIN_LABELS) as DomainId[];
  for (const domain of order) {
    const list = commands.filter((c) => c.domain === domain);
    if (!list.length) continue;
    lines.push(`${DOMAIN_LABELS[domain]}:`);
    for (const cmd of list) lines.push(`  ${cmd.command} — ${cmd.description}`);
    lines.push('');
  }
  lines.push('Session and tool commands:');
  lines.push(MEMORY_HELP);
  return lines.join('\n').trim();
}

export const AGENT_COMMAND_HELP = MEMORY_HELP;

async function resolveEntry(memory: SessionMemoryLike, query: string) {
  if (memory.find) return memory.find(query);
  const list = await memory.list();
  if (/^\d+$/.test(query)) return list[Number(query) - 1] || null;
  const lower = query.toLowerCase();
  return list.find((e) => e.id === query || e.id.startsWith(query) || e.title.toLowerCase().includes(lower)) || null;
}

export async function handleAgentSlashCommand(input: {
  text: string;
  history?: RecentMessage[];
  registry: ToolRegistry;
  privacyMode: PrivacyMode;
  memory?: SessionMemoryLike;
}): Promise<AgentSlashCommandResult | null> {
  const raw = String(input.text || '').trim();
  const match = /^\/([a-z][a-z0-9-]*)(?:\s+([\s\S]*))?$/i.exec(raw);
  if (!match) return null;
  const cmd = `/${match[1]!.toLowerCase()}`;
  const rest = String(match[2] || '').trim();
  const memory = input.memory;

  if (cmd === '/commands') {
    return { kind: 'commands', label: 'Commands', reply: formatCommandsHelp(input.registry, input.privacyMode) };
  }

  if (cmd === '/tools') {
    if (!rest) return { kind: 'commands', label: 'Commands', reply: formatCommandsHelp(input.registry, input.privacyMode) };
    const found = input.registry.discover(rest, input.privacyMode);
    if (!found.length) return { kind: 'tools', label: 'Tool search', reply: `No local tools matched "${rest}". Try a simpler word like "pdf", "image", "invoice" or "summarize".` };
    const lines = found.map((t) => `• ${toolCommandName(t.name)} (${t.name}) — ${firstSentence(t.description, 110)}`);
    return { kind: 'tools', label: 'Tool search', reply: `Tools matching "${rest}":\n${lines.join('\n')}` };
  }

  if (cmd === '/save') {
    if (!memory) return { kind: 'memory', label: 'Save session', reply: 'Session memory is not available in this context.' };
    const history = input.history || [];
    if (!history.length) {
      return { kind: 'memory', label: 'Save session', reply: 'Nothing to save yet. Send a message first, then use /save.' };
    }
    const facts = extractProtectedFacts(history);
    const built = summarizeTurns(history, facts);
    const entry = await memory.save({ title: rest || undefined, summary: built.text, facts: built.protectedFacts || facts, messageCount: history.length });
    return {
      kind: 'memory',
      label: 'Saved session',
      reply: `Saved session "${entry.title}" (${entry.messageCount} message${entry.messageCount === 1 ? '' : 's'}). Use /sessions to list saved sessions or /resume to bring it back.`,
      memoryChanged: true,
    };
  }

  if (cmd === '/sessions') {
    if (!memory) return { kind: 'memory', label: 'Saved sessions', reply: 'Session memory is not available in this context.' };
    const list = await memory.list();
    if (!list.length) return { kind: 'memory', label: 'Saved sessions', reply: 'No saved sessions yet. Use /save to save this chat.' };
    const active = await memory.getActive();
    const lines = list.slice(0, 20).map((e, i) => {
      const mark = active && active.id === e.id ? ' (active)' : '';
      const day = String(e.createdAt || '').slice(0, 10);
      return `${i + 1}. ${e.title}${mark} — ${e.messageCount} message${e.messageCount === 1 ? '' : 's'} · ${day}`;
    });
    return { kind: 'memory', label: 'Saved sessions', reply: `Saved sessions:\n${lines.join('\n')}\nUse /resume <number> to add one to this chat.` };
  }

  if (cmd === '/resume') {
    if (!memory) return { kind: 'memory', label: 'Resume session', reply: 'Session memory is not available in this context.' };
    if (!rest) {
      const list = await memory.list();
      const lines = list.slice(0, 20).map((e, i) => `${i + 1}. ${e.title} — ${e.messageCount} message${e.messageCount === 1 ? '' : 's'}`);
      return { kind: 'memory', label: 'Resume session', reply: list.length ? `Pick a session with /resume <number>:\n${lines.join('\n')}` : 'No saved sessions yet. Use /save to save this chat.' };
    }
    const entry = await resolveEntry(memory, rest);
    if (!entry) return { kind: 'memory', label: 'Resume session', reply: `No saved session matches "${rest}". Use /sessions to see saved sessions.` };
    await memory.setActive(entry.id);
    return {
      kind: 'memory',
      label: 'Resumed session',
      reply: `Resumed session "${entry.title}". Its memory is now added to this chat. Structure:\n${entry.summary}`,
      memoryChanged: true,
    };
  }

  if (cmd === '/forget') {
    if (!memory) return { kind: 'memory', label: 'Forget session', reply: 'Session memory is not available in this context.' };
    if (!rest) return { kind: 'memory', label: 'Forget session', reply: 'Tell me which saved session to delete: /forget <number|title>. Use /sessions to list them.' };
    const entry = await resolveEntry(memory, rest);
    if (!entry) return { kind: 'memory', label: 'Forget session', reply: `No saved session matches "${rest}".` };
    await memory.remove(entry.id);
    return { kind: 'memory', label: 'Forgot session', reply: `Deleted saved session "${entry.title}".`, memoryChanged: true };
  }

  if (cmd === '/memory') {
    if (!memory) return { kind: 'memory', label: 'Session memory', reply: 'Session memory is not available in this context.' };
    const arg = rest.toLowerCase();
    if (arg === 'off' || arg === 'clear' || arg === 'none') {
      await memory.setActive(null);
      return { kind: 'memory', label: 'Session memory off', reply: 'Session memory is off for this chat. Saved sessions are kept; use /resume to turn one on.', memoryChanged: true };
    }
    const active = await memory.getActive();
    if (!active) return { kind: 'memory', label: 'Session memory', reply: `No saved session is active for this chat. Use /sessions and /resume <number> to add one.\n\n${MEMORY_HELP}` };
    return { kind: 'memory', label: 'Session memory', reply: `Active session memory: "${active.title}" (${active.messageCount} messages)\n${active.summary}\n\nUse /memory off to remove it from this chat.` };
  }

  return null;
}
