/* Local-only metrics ring buffer. No network, no identifiers: counts and timings only. */

export interface MetricEvent {
  at: string;
  kind: string;
  name: string;
  ms?: number;
  value?: number;
  ok?: boolean;
}

export interface MetricsSummary {
  total: number;
  windowMs: number;
  turns: number;
  turnErrors: number;
  avgTurnMs: number;
  toolCalls: number;
  toolErrors: number;
  toolErrorRate: number;
  avgToolMs: number;
  fallbacks: number;
  commands: number;
  lastEventAt: string | null;
  perTool: Record<string, { calls: number; errors: number; avgMs: number }>;
  recent: MetricEvent[];
}

export class MetricsRing {
  private events: MetricEvent[] = [];

  constructor(private capacity = 500) {}

  record(kind: string, name: string, data: { ms?: number; value?: number; ok?: boolean } = {}): void {
    const event: MetricEvent = { at: new Date().toISOString(), kind: String(kind), name: String(name) };
    if (typeof data.ms === 'number' && Number.isFinite(data.ms)) event.ms = Math.max(0, Math.round(data.ms));
    if (typeof data.value === 'number' && Number.isFinite(data.value)) event.value = data.value;
    if (typeof data.ok === 'boolean') event.ok = data.ok;
    this.events.push(event);
    if (this.events.length > this.capacity) this.events = this.events.slice(-this.capacity);
  }

  clear(): void {
    this.events = [];
  }

  export(): MetricEvent[] {
    return this.events.map((e) => ({ ...e }));
  }

  summary(): MetricsSummary {
    const events = this.events;
    const turns = events.filter((e) => e.kind === 'turn');
    const tools = events.filter((e) => e.kind === 'tool');
    const toolErrors = tools.filter((e) => e.ok === false).length;
    const turnMs = turns.map((e) => e.ms || 0);
    const toolMs = tools.map((e) => e.ms || 0);
    const perTool: Record<string, { calls: number; errors: number; avgMs: number }> = {};
    tools.forEach((e) => {
      const bucket = perTool[e.name] || { calls: 0, errors: 0, avgMs: 0 };
      const prevTotal = bucket.avgMs * bucket.calls;
      bucket.calls += 1;
      if (e.ok === false) bucket.errors += 1;
      bucket.avgMs = Math.round((prevTotal + (e.ms || 0)) / bucket.calls);
      perTool[e.name] = bucket;
    });
    const timestamps = events.map((e) => Date.parse(e.at)).filter((n) => Number.isFinite(n));
    const windowMs = timestamps.length ? Math.max(0, Math.max(...timestamps) - Math.min(...timestamps)) : 0;
    return {
      total: events.length,
      windowMs,
      turns: turns.length,
      turnErrors: turns.filter((e) => e.ok === false).length,
      avgTurnMs: turns.length ? Math.round(turnMs.reduce((a, b) => a + b, 0) / turns.length) : 0,
      toolCalls: tools.length,
      toolErrors,
      toolErrorRate: tools.length ? Math.round((toolErrors / tools.length) * 1000) / 1000 : 0,
      avgToolMs: tools.length ? Math.round(toolMs.reduce((a, b) => a + b, 0) / tools.length) : 0,
      fallbacks: events.filter((e) => e.kind === 'fallback').length,
      commands: events.filter((e) => e.kind === 'command').length,
      lastEventAt: events.length ? events[events.length - 1]!.at : null,
      perTool,
      recent: events.slice(-30).map((e) => ({ ...e })),
    };
  }
}
